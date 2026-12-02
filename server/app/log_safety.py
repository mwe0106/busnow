"""Keep full device ids out of logs (02_데이터구조 §8-1)."""

import logging
import re

DEVICE_ID_HINT_LEN = 8
_DEVICE_ID_QUERY = re.compile(r"(device_id=)([^&\s\"]{0,8})[^&\s\"]*")


def device_hint(device_id: str) -> str:
    return device_id[:DEVICE_ID_HINT_LEN]


def mask_device_ids(text: str) -> str:
    """'...?device_id=5f0c2a8e-1b7d-...' -> '...?device_id=5f0c2a8e...'"""
    return _DEVICE_ID_QUERY.sub(lambda m: f"{m.group(1)}{m.group(2)}...", text)


class DeviceIdRedactingFilter(logging.Filter):
    """Rewrites uvicorn access log arguments (the request path carries device_id as a query)."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(
                mask_device_ids(a) if isinstance(a, str) else a for a in record.args
            )
        if isinstance(record.msg, str):
            record.msg = mask_device_ids(record.msg)
        return True


_FILTER = DeviceIdRedactingFilter()


def install_access_log_filter(logger_name: str = "uvicorn.access") -> None:
    logger = logging.getLogger(logger_name)
    if _FILTER not in logger.filters:
        logger.addFilter(_FILTER)
