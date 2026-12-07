"""Keep full device ids and the upstream service key out of logs (02_데이터구조 §8-1, 04 §6-3)."""

import logging
import re
import sys
from urllib.parse import unquote_plus

DEVICE_ID_HINT_LEN = 8

# `key=value` pairs in a URL, query string or free text. The key is judged after percent-decoding
# and lower-casing, so `device%5Fid=`, `DEVICE_ID=` and `%64evice_id=` are all caught (F-B02).
_PAIR = re.compile(r"(?P<pre>^|[?&;\s\"'(,])(?P<key>[^=&?;\s\"'(),#]+)=(?P<val>[^&;\s\"'#]*)")
DEVICE_ID_KEY = "device_id"
SERVICE_KEY_KEY = "servicekey"


def device_hint(device_id: str) -> str:
    return device_id[:DEVICE_ID_HINT_LEN]


def _mask_pair(match: re.Match[str]) -> str:
    key = unquote_plus(match["key"]).strip().lower()
    if key == DEVICE_ID_KEY:
        value = f"{match['val'][:DEVICE_ID_HINT_LEN]}..."
    elif key == SERVICE_KEY_KEY:
        value = "[redacted]"
    else:
        return match[0]
    return f"{match['pre']}{match['key']}={value}"


def mask_secrets(text: str) -> str:
    """Mask device id values (first 8 chars kept) and serviceKey values in a log line or URL.

    '...?device_id=5f0c2a8e-1b7d-...' -> '...?device_id=5f0c2a8e...'
    """
    return _PAIR.sub(_mask_pair, text)


class RedactingFilter(logging.Filter):
    """Rewrites log arguments, the message and exception text that may hold a URL.

    uvicorn's access log prints the request path with its query (`device_id=`); httpx logs the
    upstream URL, which carries `serviceKey=`; an exception message can quote either (F-B07).
    """

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(
                mask_secrets(str(a)) if isinstance(a, str) or _is_url(a) else a for a in record.args
            )
        if isinstance(record.msg, str):
            record.msg = mask_secrets(record.msg)
        if record.args and record.name not in _STRUCTURED_ARGS:
            # The key may sit in the format string and the value in an argument
            # ("device_id=%s", id): judge the rendered line and keep the masked text.
            try:
                rendered = record.getMessage()
            except (TypeError, ValueError):
                rendered = None
            if rendered is not None and (masked := mask_secrets(rendered)) != rendered:
                record.msg, record.args = masked, None
        if record.exc_info and record.exc_info[0] is not None and not record.exc_text:
            # Formatters reuse exc_text when it is set, so the traceback is printed masked.
            record.exc_text = logging.Formatter().formatException(record.exc_info)
        if record.exc_text:
            record.exc_text = mask_secrets(record.exc_text)
        return True


def _is_url(value: object) -> bool:
    return type(value).__name__ == "URL"  # httpx.URL, without importing httpx here


# uvicorn's AccessFormatter unpacks record.args, so those stay a tuple (masked item by item).
_STRUCTURED_ARGS = frozenset({"uvicorn.access"})
_FILTER = RedactingFilter()
APP_LOGGER = "busnow"
# Logger filters only see records created on that exact logger, so every app logger is listed.
APP_LOGGERS = (
    APP_LOGGER,
    "busnow.errors",
    "busnow.alerts",
    "busnow.alerts.notifier",
    "busnow.timing",
)
REDACTED_LOGGERS = ("uvicorn.access", "uvicorn.error", "httpx", "httpcore", *APP_LOGGERS)
LOG_FORMAT = "%(levelname)s:     %(name)s - %(message)s"


class _AppHandler(logging.StreamHandler):
    """Marker type so configure_app_logging() installs its handler only once."""


def install_log_filters() -> None:
    for name in REDACTED_LOGGERS:
        logger = logging.getLogger(name)
        if _FILTER not in logger.filters:
            logger.addFilter(_FILTER)


def configure_app_logging(level: str = "INFO", name: str = APP_LOGGER) -> None:
    """Make `busnow.*` INFO logs visible under uvicorn's default logging config (F-B10).

    uvicorn configures only its own loggers, so app records reached no handler. When the root
    logger has no handler we attach a stderr handler (with the redacting filter) to `busnow`;
    when root is configured (`--log-config`, pytest) records propagate there instead.
    """
    logger = logging.getLogger(name)
    logger.setLevel(level.upper())
    ours = [h for h in logger.handlers if isinstance(h, _AppHandler)]
    if logging.getLogger().handlers:
        for handler in ours:  # root took over: avoid printing every line twice
            logger.removeHandler(handler)
        return
    if not ours:
        handler = _AppHandler(sys.stderr)
        handler.setFormatter(logging.Formatter(LOG_FORMAT))
        handler.addFilter(_FILTER)
        logger.addHandler(handler)
