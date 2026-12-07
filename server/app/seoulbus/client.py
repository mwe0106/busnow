"""Thin client for the Seoul city bus open API (ws.bus.go.kr).

Responsibilities:
- attach the data.go.kr service key (Decoding or Encoding variant),
- request JSON, but also accept XML bodies,
- turn the upstream message header into either a list of item dicts or an ApiError,
- count calls per operation per KST day (dev accounts get ~1,000 per operation) and refuse to
  call once the daily budget is spent (docs/04 §14-1),
- record / replay raw responses (see fixtures.py).

It returns raw upstream items. Field mapping into the app's schema lives in normalize.py.
"""

import json
import logging
import re
import time
import xml.etree.ElementTree as ET
from collections import Counter
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Any
from urllib.parse import quote, unquote, urlencode

import httpx

from app.config import Mode, Settings
from app.errors import ApiError, ReplayMiss, UpstreamAuth, UpstreamQuota, UpstreamUnavailable
from app.seoulbus.fixtures import FixtureStore
from app.timing import record_upstream

KST = timedelta(hours=9)

logger = logging.getLogger("busnow.upstream")


class CallPriority(StrEnum):
    """Which daily budget an upstream call spends (docs/04 §14-1)."""

    NORMAL = "normal"  # boards, buses, arrivals, route detail/path, timetables
    SEARCH = "search"  # route search, stop name search, stop number search


# Upstream header codes. "0" is success; "4" is "no result" and means an empty list, not an error.
OK_CODES = {"0"}
EMPTY_CODES = {"4"}
AUTH_PATTERN = re.compile(
    r"SERVICE.?KEY|서비스\s*키|인증|등록되지 않은|Unauthorized", re.IGNORECASE
)
QUOTA_PATTERN = re.compile(r"LIMITED NUMBER|EXCEEDS|초과|Too Many", re.IGNORECASE)


class UsageCounter:
    """Upstream calls per operation per KST day: what /health shows and what the budget checks."""

    def __init__(self, now: Callable[[], datetime] = lambda: datetime.now(UTC)) -> None:
        self._now = now
        self._day = ""
        self._counts: Counter[str] = Counter()
        self._search: Counter[str] = Counter()
        self._warned: set[tuple[str, CallPriority]] = set()

    def _today(self) -> str:
        return (self._now() + KST).strftime("%Y-%m-%d")

    def _roll(self) -> None:
        today = self._today()
        if today != self._day:
            self._day, self._counts, self._search = today, Counter(), Counter()
            self._warned = set()

    def add(self, operation: str, priority: CallPriority = CallPriority.NORMAL) -> None:
        self._roll()
        self._counts[operation] += 1
        if priority is CallPriority.SEARCH:
            self._search[operation] += 1

    def try_spend(
        self, operation: str, priority: CallPriority, *, daily_budget: int, search_budget: int
    ) -> bool:
        """Count one call if the budget allows it. No await in between: safe under asyncio."""
        self._roll()
        allowed = self._counts[operation] < daily_budget and (
            priority is not CallPriority.SEARCH or self._search[operation] < search_budget
        )
        if allowed:
            self.add(operation, priority)
        elif (operation, priority) not in self._warned:
            self._warned.add((operation, priority))
            logger.warning(
                "daily upstream budget reached: %s (%s), answering UPSTREAM_QUOTA until %s ends",
                operation,
                priority.value,
                self._day,
            )
        return allowed

    def snapshot(self) -> dict[str, Any]:
        if self._today() != self._day:
            return {"day": self._today(), "calls": {}}
        return {"day": self._day, "calls": dict(self._counts)}


class SeoulBusClient:
    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        self._settings = settings
        self._http = http
        self._fixtures = FixtureStore(settings.fixture_dir)
        self.usage = UsageCounter()

    async def items(
        self, operation: str, /, *, priority: CallPriority = CallPriority.NORMAL, **params: str
    ) -> list[dict[str, Any]]:
        """Call `operation` (e.g. "busRouteInfo/getBusRouteList") and return its item list.

        `priority` picks the daily budget the call spends in live/record (docs/04 §14-1).

        Error messages never carry the request URL or the service key (they reach API responses
        and logs), even when the upstream echoes the key back in its error body.
        """
        try:
            return await self._items(operation, params, priority)
        except ApiError as exc:
            exc.message = redact_key(exc.message, self._settings.service_key)
            raise

    async def _items(
        self, operation: str, params: dict[str, str], priority: CallPriority
    ) -> list[dict[str, Any]]:
        mode = self._settings.mode
        if mode is Mode.REPLAY:
            recorded = self._fixtures.load(operation, params)
            if recorded is None:
                raise ReplayMiss(f"no fixture for {operation} {params}")
            return parse_body(recorded.status, recorded.body)

        status, body = await self._fetch(operation, params, priority)
        if mode is Mode.RECORD:
            self._fixtures.save(operation, params, status, body)
        return parse_body(status, body)

    async def _fetch(
        self, operation: str, params: dict[str, str], priority: CallPriority
    ) -> tuple[int, str]:
        key = self._settings.service_key
        if not key:
            raise UpstreamAuth("BUSNOW_SERVICE_KEY is not set")
        query = {**params, "resultType": "json"}
        base = f"{self._settings.upstream_base_url}/{operation}"
        # An Encoding key is already percent-encoded; encoding it again breaks it. A Decoding key
        # must be encoded exactly once. Build the query string by hand so both work.
        encoded_key = key if "%" in key else urlencode({"k": key})[2:]
        url = f"{base}?serviceKey={encoded_key}&{urlencode(query)}"
        if not self.usage.try_spend(
            operation,
            priority,
            daily_budget=self._settings.upstream_daily_budget,
            search_budget=self._settings.upstream_search_budget,
        ):
            raise UpstreamQuota(f"daily upstream budget reached: {operation}")
        started = time.perf_counter()
        try:
            response = await self._http.get(url, timeout=self._settings.upstream_timeout_s)
        except httpx.HTTPError as exc:
            # `from None`: the chained httpx error would carry the URL, which holds the key.
            raise UpstreamUnavailable(f"{operation}: {type(exc).__name__}") from None
        finally:
            record_upstream((time.perf_counter() - started) * 1000)
        return response.status_code, response.text


def redact_key(text: str, key: str) -> str:
    """Remove every spelling of the service key from `text`."""
    if not key:
        return text
    spellings = {key, quote(key, safe=""), unquote(key), quote(unquote(key), safe="")}
    for spelling in sorted(spellings, key=len, reverse=True):
        if len(spelling) >= 4:
            text = text.replace(spelling, "[redacted]")
    return text


def parse_body(status: int, body: str) -> list[dict[str, Any]]:
    text = body.strip()
    payload = _parse_xml(text) if text.startswith("<") else _parse_json(text)

    # Gateway-level failures (bad key, quota) come back before the bus API itself answers.
    if status >= 400 or "msgHeader" not in payload:
        message = _first_message(payload) or f"HTTP {status}"
        raise _classify(message, status)

    header = payload.get("msgHeader") or {}
    code = str(header.get("headerCd", ""))
    message = str(header.get("headerMsg", ""))
    if code in EMPTY_CODES:
        return []
    if code not in OK_CODES:
        raise _classify(f"headerCd={code} {message}", status)

    item_list = (payload.get("msgBody") or {}).get("itemList")
    if item_list is None:
        return []
    if isinstance(item_list, dict):  # a single item is not wrapped in a list
        return [item_list]
    return list(item_list)


def _classify(message: str, status: int) -> Exception:
    if status in (401, 403) or AUTH_PATTERN.search(message):
        return UpstreamAuth(message)
    if status == 429 or QUOTA_PATTERN.search(message):
        return UpstreamQuota(message)
    return UpstreamUnavailable(message)


def _parse_json(text: str) -> dict[str, Any]:
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise UpstreamUnavailable(f"unparseable body: {text[:120]!r}") from exc
    if not isinstance(data, dict):
        raise UpstreamUnavailable("unexpected body shape")
    return data


def _parse_xml(text: str) -> dict[str, Any]:
    """Convert <ServiceResult> (or a gateway error document) into the JSON shape."""
    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        raise UpstreamUnavailable(f"unparseable body: {text[:120]!r}") from exc

    def flat(element: ET.Element) -> dict[str, str]:
        return {child.tag: (child.text or "").strip() for child in element}

    header = root.find("msgHeader")
    if header is None:  # e.g. OpenAPI_ServiceResponse/cmmMsgHeader from the gateway
        return {"error": " ".join(t.strip() for t in root.itertext() if t.strip())}
    body = root.find("msgBody")
    items = [flat(item) for item in body.findall("itemList")] if body is not None else []
    return {"msgHeader": flat(header), "msgBody": {"itemList": items}}


def _first_message(payload: dict[str, Any]) -> str:
    for key in ("message", "error", "returnAuthMsg", "errMsg"):
        if payload.get(key):
            return str(payload[key])
    header = payload.get("comMsgHeader") or {}
    return str(header.get("errMsg") or header.get("returnReasonCode") or "")
