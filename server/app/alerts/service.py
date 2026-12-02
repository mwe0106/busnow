"""Arrival alerts: registration checks, owner-scoped reads, evaluation (02 §4-7 ~ §4-10)."""

import asyncio
import contextlib
import logging
import uuid
from collections.abc import Iterable
from datetime import datetime, timedelta

from app.alerts.notifier import Notifier
from app.alerts.store import AlertRecord, AlertStore
from app.clock import Clock, iso_kst
from app.config import Settings
from app.errors import (
    AlertCapacity,
    AlertDuplicate,
    AlertLimit,
    AlertNotInService,
    AlertTooSoon,
    ApiError,
    NotFound,
)
from app.log_safety import device_hint
from app.schemas import AlertCreate, AlertList, AlertStatus, StopArrivals
from app.service import BusService
from app.sources.base import BusDataSource

logger = logging.getLogger("busnow.alerts")

MAX_LISTED = 50

StopKey = tuple[str, str, int]


class AlertService:
    def __init__(
        self,
        settings: Settings,
        store: AlertStore,
        buses: BusService,
        source: BusDataSource,
        clock: Clock,
        notifier: Notifier,
    ) -> None:
        self._settings = settings
        self._store = store
        self._buses = buses
        self._source = source
        self._clock = clock
        self._notifier = notifier
        self._lock = asyncio.Lock()

    @property
    def store(self) -> AlertStore:
        return self._store

    # --- commands / queries ---

    async def create(self, request: AlertCreate) -> AlertRecord:
        """Checks run in the documented order; the first failure wins."""
        async with self._lock:
            # 3. route exists (error routes raise their own error here)
            detail = await self._buses.route_detail(request.route_id)
            # 4. the stop is that seq of this route
            stop = next((s for s in detail.stops if s.seq == request.stop_seq), None)
            if stop is None or stop.id != request.stop_id:
                raise NotFound("stop not found on route")
            now = self._clock.now()
            self._store.purge(now, self._retention)
            # 5. one active alert per device and stop
            if self._store.find_active(request.device_id, request.route_id, request.stop_seq):
                raise AlertDuplicate("an active alert already exists for this stop")
            # 6. per-device limit
            limit = self._settings.alert_max_active_per_device
            if self._store.active_count(request.device_id) >= limit:
                raise AlertLimit(f"at most {limit} active alerts per device")
            # 7. global capacity
            if len(self._store) >= self._settings.alert_max_stored:
                raise AlertCapacity("alert storage is full")
            # 8-9. a bus is coming, and not too soon (fresh data, no cache)
            arrivals = await self._source.stop_arrivals(
                request.route_id, request.stop_id, request.stop_seq
            )
            eta = arrivals.first.eta_seconds if arrivals.first else None
            if eta is None:
                raise AlertNotInService("no approaching bus for this stop")
            threshold = request.minutes_before * 60
            if eta <= threshold:
                raise AlertTooSoon(f"first bus eta {eta}s <= {threshold}s")

            alert = AlertRecord(
                id=str(uuid.uuid4()),
                device_id=request.device_id,
                route_id=request.route_id,
                route_name=detail.route.name,
                stop_id=stop.id,
                stop_seq=stop.seq,
                stop_name=stop.name,
                ars_id=stop.ars_id,
                minutes_before=request.minutes_before,
                status=AlertStatus.ACTIVE,
                created_at=now,
                expires_at=now + timedelta(minutes=self._settings.alert_ttl_min),
                last_checked_at=now,
                last_eta_seconds=eta,
            )
            self._store.add(alert)
            logger.info(
                "alert created id=%s route_id=%s stop_seq=%s device=%s...",
                alert.id,
                alert.route_id,
                alert.stop_seq,
                device_hint(alert.device_id),
            )
            return alert

    async def list_for_device(self, device_id: str) -> AlertList:
        await self.evaluate_alerts(device_id=device_id)
        now = self._clock.now()
        self._store.purge(now, self._retention)
        alerts = [
            a for a in self._store.for_device(device_id) if a.status is not AlertStatus.CANCELLED
        ]
        alerts.sort(key=lambda a: (a.created_at, a.id), reverse=True)
        return AlertList(
            device_id_hint=device_hint(device_id),
            fetched_at=iso_kst(now),
            alerts=[a.to_api() for a in alerts[:MAX_LISTED]],
        )

    async def get(self, alert_id: str, device_id: str) -> AlertRecord:
        alert = self._owned(alert_id, device_id)
        if alert.is_active:
            await self.evaluate_alerts(alert_ids={alert_id})
        return alert

    async def cancel(self, alert_id: str, device_id: str) -> None:
        async with self._lock:
            alert = self._owned(alert_id, device_id)
            if alert.status is AlertStatus.CANCELLED:
                return
            now = self._clock.now()
            alert.status = AlertStatus.CANCELLED
            alert.cancelled_at = now
            alert.ended_at = alert.ended_at or now
            # F-B01: keep only the newest few cancelled alerts per device so create→cancel
            # loops cannot fill the global capacity (04 §5-3).
            self._store.trim_cancelled(device_id, self._settings.alert_max_active_per_device)

    # --- evaluation ---

    async def evaluate_alerts(
        self,
        now: datetime | None = None,
        *,
        device_id: str | None = None,
        alert_ids: Iterable[str] | None = None,
    ) -> int:
        """Evaluate active alerts at `now` (default: the clock). Returns how many triggered.

        Each (route, stop, seq) is computed once per call, straight from the data source.
        """
        async with self._lock:
            now = now or self._clock.now()
            wanted = set(alert_ids) if alert_ids is not None else None
            targets = [
                a
                for a in self._store.active()
                if (device_id is None or a.device_id == device_id)
                and (wanted is None or a.id in wanted)
            ]
            results: dict[StopKey, StopArrivals | None] = {}
            triggered = 0
            for alert in targets:
                key = (alert.route_id, alert.stop_id, alert.stop_seq)
                if key not in results:
                    results[key] = await self._fetch(key)
                if await self._judge(alert, results[key], now):
                    triggered += 1
            self._store.purge(now, self._retention)
            return triggered

    async def run_forever(self, tick_s: float) -> None:
        """Background loop started by the app lifespan."""
        while True:
            await asyncio.sleep(tick_s)
            try:
                await self.evaluate_alerts()
            except Exception:  # keep the loop alive whatever happens
                logger.exception("alert evaluation failed")

    async def _fetch(self, key: StopKey) -> StopArrivals | None:
        try:
            return await self._source.stop_arrivals(*key)
        except ApiError as exc:
            logger.warning("alert evaluation skipped route_id=%s code=%s", key[0], exc.code)
            return None

    async def _judge(
        self, alert: AlertRecord, arrivals: StopArrivals | None, now: datetime
    ) -> bool:
        if arrivals is not None:
            eta = arrivals.first.eta_seconds if arrivals.first else None
            alert.last_eta_seconds = eta
            alert.last_checked_at = now
            if eta is not None and eta <= alert.minutes_before * 60:
                alert.status = AlertStatus.TRIGGERED
                alert.triggered_at = now
                alert.ended_at = now
                try:
                    await self._notifier.send(alert)
                except Exception:
                    # At most once: the alert stays triggered even if delivery failed.
                    logger.exception("notifier failed for alert id=%s", alert.id)
                return True
        if now >= alert.expires_at:
            alert.status = AlertStatus.EXPIRED
            alert.ended_at = now
        return False

    # --- helpers ---

    @property
    def _retention(self) -> timedelta:
        return timedelta(hours=self._settings.alert_retention_h)

    def _owned(self, alert_id: str, device_id: str) -> AlertRecord:
        alert = self._store.get(alert_id)
        if alert is None or alert.device_id != device_id:
            # Same answer for "missing" and "someone else's" so ids cannot be probed.
            raise NotFound("alert not found")
        return alert


async def cancel_task(task: asyncio.Task[None] | None) -> None:
    if task is None:
        return
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task
