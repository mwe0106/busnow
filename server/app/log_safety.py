"""Keep full device ids and the upstream service key out of logs (02_데이터구조 §8-1)."""

import logging
import re

DEVICE_ID_HINT_LEN = 8
_DEVICE_ID_QUERY = re.compile(r"(device_id=)([^&\s\"]{0,8})[^&\s\"]*")
_SERVICE_KEY_QUERY = re.compile(r"(serviceKey=)[^&\s\"]*", re.IGNORECASE)


def device_hint(device_id: str) -> str:
    return device_id[:DEVICE_ID_HINT_LEN]


def mask_device_ids(text: str) -> str:
    """'...?device_id=5f0c2a8e-1b7d-...' -> '...?device_id=5f0c2a8e...'"""
    return _DEVICE_ID_QUERY.sub(lambda m: f"{m.group(1)}{m.group(2)}...", text)


def mask_secrets(text: str) -> str:
    """Mask device ids and serviceKey query values in a log line or URL."""
    return _SERVICE_KEY_QUERY.sub(r"\1[redacted]", mask_device_ids(text))


class RedactingFilter(logging.Filter):
    """Rewrites log arguments that may hold a URL.

    uvicorn's access log prints the request path with its query (`device_id=`); httpx logs the
    upstream URL, which carries `serviceKey=`.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(
                mask_secrets(str(a)) if isinstance(a, str) or _is_url(a) else a for a in record.args
            )
        if isinstance(record.msg, str):
            record.msg = mask_secrets(record.msg)
        return True


def _is_url(value: object) -> bool:
    return type(value).__name__ == "URL"  # httpx.URL, without importing httpx here


_FILTER = RedactingFilter()
REDACTED_LOGGERS = ("uvicorn.access", "uvicorn.error", "httpx", "httpcore")


def install_log_filters() -> None:
    for name in REDACTED_LOGGERS:
        logger = logging.getLogger(name)
        if _FILTER not in logger.filters:
            logger.addFilter(_FILTER)
