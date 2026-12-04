"""Delivery of triggered alerts. V1 logs; V2 swaps in an FCM implementation."""

import logging
from typing import Protocol

from app.alerts.store import AlertRecord
from app.log_safety import device_hint

logger = logging.getLogger("busnow.alerts.notifier")


class Notifier(Protocol):
    async def send(self, alert: AlertRecord) -> None: ...


class LogNotifier:
    async def send(self, alert: AlertRecord) -> None:
        logger.info(
            "alert triggered id=%s route_id=%s stop_seq=%s device=%s...",
            alert.id,
            alert.route_id,
            alert.stop_seq,
            device_hint(alert.device_id),
        )
