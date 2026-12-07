"""Endpoints in dummy mode (FixedClock at 2026-12-03 08:10 KST)."""

import httpx
import pytest

from app.config import Mode, Settings
from app.main import create_app
from tests.conftest import SNAPSHOT

R472 = "990000001"


async def test_health_reports_dummy_mode_and_injected_time(dummy_api):
    body = (await dummy_api.get("/health")).json()
    assert body["mode"] == "dummy"
    assert body["upstream_calls"] == {}
    assert body["usage_day"] == "2026-12-03"
    assert body["server_time"] == "2026-12-03T08:10:00+09:00"


def test_default_mode_is_dummy(monkeypatch):
    monkeypatch.delenv("BUSNOW_MODE", raising=False)
    assert Settings(_env_file=None).mode is Mode.DUMMY


@pytest.mark.parametrize(
    ("q", "names"),
    [
        ("47", ["470", "472", "N47", "4712", "7147"]),
        ("n", ["N47"]),
        ("N", ["N47"]),
        ("강남", ["강남01"]),
        ("472", ["472"]),
        ("71", ["1711", "4712", "7147"]),
        ("9999", []),
        ("ABC", []),
        ("E0", []),
        ("ㄱ", []),
    ],
)
async def test_search(dummy_api, q, names):
    response = await dummy_api.get("/routes", params={"q": q})
    assert response.status_code == 200
    assert [r["name"] for r in response.json()] == names


async def test_search_trims_query(dummy_api):
    response = await dummy_api.get("/routes", params={"q": " 472 "})
    assert [r["name"] for r in response.json()] == ["472"]


async def test_route_detail(dummy_api):
    body = (await dummy_api.get(f"/routes/{R472}")).json()
    assert body["route"] == {
        "id": R472,
        "name": "472",
        "type": "trunk",
        "start_stop_name": "개포동차고지",
        "end_stop_name": "신촌역",
        "first_bus_time": "04:10",
        "last_bus_time": "23:20",
        "interval_min": 10,
    }
    assert len(body["stops"]) == 41
    assert body["stops"][20]["is_turning_point"] is True


async def test_village_route_has_null_timetable_fields(dummy_api):
    route = (await dummy_api.get("/routes/990000007")).json()["route"]
    assert route["last_bus_time"] is None and route["interval_min"] is None


async def test_path(dummy_api):
    # The API sends the 1 m simplification of the dummy path (docs/04 §15-2, §15-5): never more
    # points than the source, and every stop still lies on the path.
    from app.path_compact import max_deviation_m
    from app.schemas import LatLng
    from app.sources.dummy.network import build_network

    body = (await dummy_api.get(f"/routes/{R472}/path")).json()
    assert body["route_id"] == R472
    network = build_network()[R472]
    points = [LatLng(**p) for p in body["points"]]
    assert 41 < len(points) <= len(network.path_points())
    stops = [LatLng(lat=n.point[0], lng=n.point[1]) for n in network.stops]
    assert max_deviation_m(stops, points) <= 1.1


async def test_buses(dummy_api):
    body = (await dummy_api.get(f"/routes/{R472}/buses")).json()
    assert body["service_status"] == "running"
    assert body["fetched_at"] == "2026-12-03T08:10:00+09:00"
    assert 3 <= len(body["buses"]) <= 8
    assert set(body["buses"][0]) == {
        "vehicle_id", "plate_no", "stop_seq", "at_stop", "position", "low_floor",
        "congestion", "is_last_bus",
    }  # fmt: skip


async def test_suspended_route_is_ended(dummy_api):
    body = (await dummy_api.get("/routes/990000010/buses")).json()
    assert body["service_status"] == "ended" and body["buses"] == []


async def test_arrivals(dummy_api):
    detail = (await dummy_api.get(f"/routes/{R472}")).json()
    stop = detail["stops"][29]
    body = (
        await dummy_api.get(f"/routes/{R472}/stops/{stop['id']}/arrivals", params={"seq": 30})
    ).json()
    assert body["service_status"] == "running"
    assert body["stop_seq"] == 30
    for key in ("vehicle_id", "congestion", "low_floor"):
        assert key in body["first"]


async def test_arrivals_ended_route_both_null(dummy_api):
    detail = (await dummy_api.get("/routes/990000010")).json()
    stop = detail["stops"][3]
    body = (
        await dummy_api.get(f"/routes/990000010/stops/{stop['id']}/arrivals", params={"seq": 4})
    ).json()
    assert body["service_status"] == "ended"
    assert body["first"] is None and body["second"] is None


@pytest.mark.parametrize(
    "path",
    [
        "/routes/990000099",
        "/routes/990000099/path",
        "/routes/990000099/buses",
        "/routes/990000099/stops/991000005/arrivals?seq=1",
        f"/routes/{R472}/stops/991999999/arrivals?seq=1",  # wrong stop for that seq
        f"/routes/{R472}/stops/991000005/arrivals?seq=99",  # seq beyond the route
    ],
)
async def test_not_found(dummy_api, path):
    response = await dummy_api.get(path)
    assert response.status_code == 404
    assert response.json()["code"] == "NOT_FOUND"


@pytest.mark.parametrize(
    ("route_id", "status", "code"),
    [("990000011", 502, "UPSTREAM_UNAVAILABLE"), ("990000012", 503, "UPSTREAM_QUOTA")],
)
@pytest.mark.parametrize("suffix", ["", "/path", "/buses", "/stops/991000001/arrivals?seq=1"])
async def test_error_routes_fail_everywhere(dummy_api, route_id, status, code, suffix):
    response = await dummy_api.get(f"/routes/{route_id}{suffix}")
    assert response.status_code == status
    assert response.json()["code"] == code


async def test_flaky_route_fails_in_one_of_four_slots(dummy_app, dummy_api, clock):
    base = (int(SNAPSHOT.timestamp()) // 60) * 60  # slot index divisible by 4
    detail = (await dummy_api.get("/routes/990000013")).json()
    stop = detail["stops"][4]
    outcomes = []
    for slot in range(8):
        clock.set(SNAPSHOT.fromtimestamp(base + slot * 15 + 1, SNAPSHOT.tzinfo))
        buses = await dummy_api.get("/routes/990000013/buses")
        arrivals = await dummy_api.get(
            f"/routes/990000013/stops/{stop['id']}/arrivals", params={"seq": 5}
        )
        assert buses.status_code == arrivals.status_code
        outcomes.append(buses.status_code)
        assert (await dummy_api.get("/routes/990000013")).status_code == 200
        assert (await dummy_api.get("/routes/990000013/path")).status_code == 200
    assert outcomes == [200, 200, 200, 502] * 2


async def test_realtime_cache_follows_the_injected_clock(dummy_api, clock):
    first = (await dummy_api.get(f"/routes/{R472}/buses")).json()
    clock.advance(5)  # same 15-second slot -> cached
    assert (await dummy_api.get(f"/routes/{R472}/buses")).json() == first
    clock.advance(15)  # next slot -> recomputed
    later = (await dummy_api.get(f"/routes/{R472}/buses")).json()
    assert later["fetched_at"] != first["fetched_at"]


async def test_dummy_now_setting_starts_clock():
    settings = Settings(
        mode=Mode.DUMMY,
        dummy_now="2026-12-03T08:10:00+09:00",
        dummy_clock="frozen",
        alert_tick_s=0,
    )
    app = create_app(settings)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        body = (await api.get("/health")).json()
    assert body["server_time"] == "2026-12-03T08:10:00+09:00"
