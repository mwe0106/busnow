"""Upstream quota protection and cache limits (docs/04 §14, 07 F-B11·F-B12).

Live mode with respx: nothing leaves the machine. The recorded getStationByUid answer for stop
number 23813 lists one stop, 122000606.
"""

import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
import respx

from app.cache import TtlCache
from app.config import Mode, Settings
from app.errors import NotFound
from app.main import create_app
from app.seoulbus.client import CallPriority, UsageCounter
from tests.conftest import empty, ok

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"
BASE = "http://ws.bus.go.kr/api/rest/"
UID = BASE + "stationinfo/getStationByUid"
STOP = "122000606"
ARS = "23813"
OTHER_STOP = "100000001"


def uid_body() -> str:
    data = json.loads((FIXTURES / "stationinfo__getStationByUid__arsId-23813.json").read_text())
    return data["body"]


class LiveApi:
    def __init__(self, **overrides: object) -> None:
        settings = {"mode": Mode.LIVE, "service_key": "TESTKEY", "alert_tick_s": 0, **overrides}
        self.http = httpx.AsyncClient()
        self.app = create_app(Settings(**settings), http=self.http)

    async def __aenter__(self) -> httpx.AsyncClient:
        await self.http.__aenter__()
        self._lifespan = self.app.router.lifespan_context(self.app)
        await self._lifespan.__aenter__()
        self.api = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=self.app), base_url="http://t"
        )
        return self.api

    async def __aexit__(self, *exc: object) -> None:
        await self.api.aclose()
        await self._lifespan.__aexit__(*exc)
        await self.http.__aexit__(*exc)


def board(api: httpx.AsyncClient, stop_id: str = STOP, hint: str | None = ARS):
    params = {"ars_id": hint} if hint else {}
    return api.get(f"/stops/{stop_id}/arrivals", params=params)


def assert_quota(response: httpx.Response) -> None:
    assert response.status_code == 503
    assert response.json()["code"] == "UPSTREAM_QUOTA"
    assert "TESTKEY" not in response.text


# --- daily budget guard (§14-1) -------------------------------------------------------------------


@respx.mock
async def test_budget_reached_answers_quota_without_calling_upstream():
    upstream = respx.get(url__startswith=UID).mock(
        return_value=httpx.Response(200, text=uid_body())
    )
    async with LiveApi(upstream_daily_budget=2, ttl_realtime_s=0) as api:
        assert (await board(api)).status_code == 200
        assert (await board(api)).status_code == 200
        for _ in range(5):
            assert_quota(await board(api))
        health = (await api.get("/health")).json()
    assert upstream.call_count == 2
    # The guard counts exactly what /health reports.
    assert health["upstream_calls"] == {"stationinfo/getStationByUid": 2}


@respx.mock
async def test_cached_answers_keep_being_served_after_the_budget_is_spent():
    upstream = respx.get(url__startswith=UID).mock(
        return_value=httpx.Response(200, text=uid_body())
    )
    async with LiveApi(upstream_daily_budget=1) as api:
        first = await board(api)
        assert first.status_code == 200
        for _ in range(5):
            again = await board(api)
            assert again.status_code == 200
            assert again.json() == first.json()
        assert_quota(await api.get("/stops", params={"q": "23814"}))  # needs a new call
    assert upstream.call_count == 1


@respx.mock
async def test_search_is_cut_off_before_the_realtime_share():
    upstream = respx.get(url__startswith=UID).mock(
        return_value=httpx.Response(200, text=uid_body())
    )
    async with LiveApi(upstream_daily_budget=5, upstream_search_budget=2, ttl_realtime_s=0) as api:
        assert (await api.get("/stops", params={"q": "23813"})).status_code == 200
        assert (await api.get("/stops", params={"q": "23814"})).status_code == 200
        for n in range(23815, 23825):  # a client walking through stop numbers
            assert_quota(await api.get("/stops", params={"q": str(n)}))
        # Same operation, but the boards still have their share: 5 - 2 = 3 calls.
        for _ in range(3):
            assert (await board(api)).status_code == 200
        assert_quota(await board(api))
        cached = await api.get("/stops", params={"q": "23813"})
    assert cached.status_code == 200  # cached search answers are still served
    assert upstream.call_count == 5


@respx.mock
async def test_name_and_route_search_spend_the_search_budget():
    names = respx.get(url__startswith=BASE + "stationinfo/getStationByName").mock(
        return_value=httpx.Response(200, text=empty())
    )
    routes = respx.get(url__startswith=BASE + "busRouteInfo/getBusRouteList").mock(
        return_value=httpx.Response(200, text=empty())
    )
    async with LiveApi(upstream_search_budget=1) as api:
        assert (await api.get("/stops", params={"q": "강남역"})).status_code == 200
        assert_quota(await api.get("/stops", params={"q": "서울역"}))
        assert (await api.get("/routes", params={"q": "472"})).status_code == 200
        assert_quota(await api.get("/routes", params={"q": "470"}))
    assert names.call_count == 1
    assert routes.call_count == 1


@respx.mock
async def test_zero_budget_blocks_every_call():
    upstream = respx.get(url__startswith=BASE).mock(return_value=httpx.Response(200, text=empty()))
    async with LiveApi(upstream_daily_budget=0) as api:
        assert_quota(await board(api))
        assert_quota(await api.get("/routes", params={"q": "472"}))
        health = (await api.get("/health")).json()
    assert upstream.call_count == 0
    assert health["upstream_calls"] == {}


@respx.mock
async def test_blocked_timetable_leaves_service_status_unknown():
    route_id = "100100073"
    respx.get(url__startswith=BASE + "busRouteInfo/getRouteInfo").mock(
        return_value=httpx.Response(200, text=ok([{"busRouteId": route_id, "busRouteNm": "472"}]))
    )
    respx.get(url__startswith=BASE + "busRouteInfo/getStaionByRoute").mock(
        return_value=httpx.Response(200, text=ok([]))
    )
    respx.get(url__startswith=BASE + "buspos/getBusPosByRtid").mock(
        return_value=httpx.Response(200, text=empty())
    )
    async with LiveApi(upstream_daily_budget=1) as api:
        assert (await api.get(f"/routes/{route_id}")).status_code == 200  # spends getRouteInfo
        buses = await api.get(f"/routes/{route_id}/buses")
    assert buses.status_code == 200
    assert buses.json()["service_status"] == "unknown"


def test_usage_counter_resets_on_a_new_kst_day(caplog):
    now = [datetime(2026, 12, 5, 14, 0, tzinfo=UTC)]  # 23:00 KST
    usage = UsageCounter(now=lambda: now[0])
    spend = {"daily_budget": 2, "search_budget": 1}
    caplog.set_level(logging.WARNING, logger="busnow.upstream")
    assert usage.try_spend("op", CallPriority.SEARCH, **spend)
    assert not usage.try_spend("op", CallPriority.SEARCH, **spend)
    assert not usage.try_spend("op", CallPriority.SEARCH, **spend)
    assert usage.try_spend("op", CallPriority.NORMAL, **spend)
    assert not usage.try_spend("op", CallPriority.NORMAL, **spend)
    assert usage.snapshot() == {"day": "2026-12-05", "calls": {"op": 2}}
    # One warning per operation and priority per day, naming no request values.
    warnings = [r for r in caplog.records if r.name == "busnow.upstream"]
    assert len(warnings) == 2
    now[0] += timedelta(hours=1)  # 00:00 KST next day
    assert usage.try_spend("op", CallPriority.SEARCH, **spend)
    assert usage.snapshot() == {"day": "2026-12-06", "calls": {"op": 1}}


# --- negative cache (§14-2) -----------------------------------------------------------------------


@respx.mock
async def test_route_not_found_is_cached_briefly():
    upstream = respx.get(url__startswith=BASE + "busRouteInfo/getRouteInfo").mock(
        return_value=httpx.Response(200, text=empty())
    )
    async with LiveApi() as api:
        for _ in range(10):
            r = await api.get("/routes/123456789")
            assert r.status_code == 404
            assert r.json() == {"code": "NOT_FOUND", "message": "route not found"}
    assert upstream.call_count == 1


@respx.mock
async def test_negative_ttl_zero_turns_the_negative_cache_off():
    upstream = respx.get(url__startswith=BASE + "busRouteInfo/getRouteInfo").mock(
        return_value=httpx.Response(200, text=empty())
    )
    async with LiveApi(ttl_negative_s=0) as api:
        for _ in range(3):
            assert (await api.get("/routes/123456789")).status_code == 404
    assert upstream.call_count == 3


@respx.mock
async def test_empty_stop_number_search_is_cached_briefly():
    upstream = respx.get(url__startswith=UID).mock(return_value=httpx.Response(200, text=empty()))
    async with LiveApi() as api:
        for _ in range(10):
            r = await api.get("/stops", params={"q": "99999"})
            assert r.status_code == 200
            assert r.json() == []
    assert upstream.call_count == 1


# --- stop number owners in the stop directory (§14-3) ---------------------------------------------


@respx.mock
async def test_wrong_hint_is_turned_away_after_one_call_and_teaches_the_real_stop():
    upstream = respx.get(url__startswith=UID).mock(
        return_value=httpx.Response(200, text=uid_body())
    )
    async with LiveApi() as api:
        for _ in range(10):
            assert (await board(api, OTHER_STOP)).status_code == 404
        assert upstream.call_count == 1
        # The answer named 122000606: it now resolves with no hint at all.
        learned = await board(api, STOP, hint=None)
    assert learned.status_code == 200
    assert learned.json()["stop"]["ars_id"] == ARS
    assert upstream.call_count == 2


@respx.mock
async def test_wrong_hint_does_not_poison_the_right_one():
    upstream = respx.get(url__startswith=UID).mock(
        return_value=httpx.Response(200, text=uid_body())
    )
    async with LiveApi() as api:
        assert (await board(api, OTHER_STOP)).status_code == 404
        assert (await board(api, STOP)).status_code == 200
        assert (await board(api, OTHER_STOP)).status_code == 404
    assert upstream.call_count == 2


@respx.mock
async def test_empty_owner_list_is_kept_only_for_the_negative_ttl():
    upstream = respx.get(url__startswith=UID).mock(return_value=httpx.Response(200, text=empty()))
    async with LiveApi() as api:
        for _ in range(5):
            assert (await board(api, OTHER_STOP, hint="99999")).status_code == 404
    assert upstream.call_count == 1

    upstream.reset()
    async with LiveApi(ttl_negative_s=0) as api:
        for _ in range(3):
            assert (await board(api, OTHER_STOP, hint="99999")).status_code == 404
    assert upstream.call_count == 3


# --- TtlCache size cap and negative entries (§14-2, §14-4) ----------------------------------------


def counting_loader(values: list[str]):
    async def load():
        values.append("x")
        return len(values)

    return load


async def test_cache_size_cap_evicts_least_recently_used():
    cache = TtlCache(max_entries=3)
    calls: list[str] = []
    for key in "abc":
        await cache.get_or_load(key, 60, counting_loader(calls))
    await cache.get_or_load("a", 60, counting_loader(calls))  # touch a: b is now oldest
    await cache.get_or_load("d", 60, counting_loader(calls))
    assert len(cache) == 3
    assert cache.peek("b") is None
    assert cache.peek("a") is not None
    assert cache.peek("d") is not None
    assert len(calls) == 4


async def test_cache_cap_drops_expired_entries_before_fresh_ones():
    now = [0.0]
    cache = TtlCache(clock=lambda: now[0], max_entries=2)
    calls: list[str] = []
    await cache.get_or_load("short", 5, counting_loader(calls))
    await cache.get_or_load("long", 60, counting_loader(calls))
    await cache.get_or_load("short", 5, counting_loader(calls))  # most recently used, but...
    now[0] = 10.0  # ...expired now
    await cache.get_or_load("new", 60, counting_loader(calls))
    assert cache.peek("long") is not None
    assert cache.peek("new") is not None
    assert len(cache) == 2


async def test_cache_cap_keeps_single_flight():
    cache = TtlCache(max_entries=1)
    calls = 0

    async def load():
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return calls

    results = await asyncio.gather(*(cache.get_or_load("k", 15, load) for _ in range(10)))
    assert results == [1] * 10
    assert calls == 1


async def test_not_found_is_cached_only_with_a_negative_ttl():
    now = [0.0]
    cache = TtlCache(clock=lambda: now[0])
    attempts = 0

    async def load():
        nonlocal attempts
        attempts += 1
        raise NotFound("route not found")

    for _ in range(3):
        with pytest.raises(NotFound):
            await cache.get_or_load("plain", 60, load)
    assert attempts == 3

    attempts = 0
    for _ in range(3):
        with pytest.raises(NotFound, match="route not found"):
            await cache.get_or_load("neg", 60, load, negative_ttl_s=5)
    assert attempts == 1
    assert cache.peek("neg") is None  # peek never reports a cached NotFound as a value
    now[0] = 6.0
    with pytest.raises(NotFound):
        await cache.get_or_load("neg", 60, load, negative_ttl_s=5)
    assert attempts == 2


async def test_empty_results_use_the_short_ttl():
    now = [0.0]
    cache = TtlCache(clock=lambda: now[0])
    loads = 0

    async def load_empty():
        nonlocal loads
        loads += 1
        return []

    await cache.get_or_load("e", 86400, load_empty, empty_ttl_s=5)
    now[0] = 4.0
    await cache.get_or_load("e", 86400, load_empty, empty_ttl_s=5)
    assert loads == 1
    now[0] = 6.0
    await cache.get_or_load("e", 86400, load_empty, empty_ttl_s=5)
    assert loads == 2
