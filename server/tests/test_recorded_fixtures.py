"""Replay the committed real recordings (server/fixtures/) through the API."""

import httpx

from app.config import Mode, Settings
from app.main import create_app


async def test_real_route_search_recording():
    app = create_app(Settings(mode=Mode.REPLAY))  # default fixture_dir = server/fixtures
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        response = await api.get("/routes", params={"q": "472"})
    assert response.status_code == 200
    route = response.json()[0]
    assert route["id"] == "100100075"
    assert route["name"] == "472"
    assert route["type"] == "trunk"
    assert route["first_bus_time"] == "04:10"
    assert route["interval_min"] == 9


async def _replay(path: str, **params):
    app = create_app(Settings(mode=Mode.REPLAY, alert_tick_s=0))
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        return await api.get(path, params=params)


async def test_real_route_detail_marks_turning_stop_from_transyn():
    response = await _replay("/routes/100100075")
    assert response.status_code == 200
    stops = response.json()["stops"]
    assert len(stops) == 75
    turning = [s for s in stops if s["is_turning_point"]]
    assert [(s["seq"], s["name"]) for s in turning] == [(37, "연세로.문학의거리")]
    assert all(s["position"] is not None for s in stops)


async def test_real_buses_and_path():
    buses = (await _replay("/routes/100100075/buses")).json()
    assert buses["service_status"] == "running" and len(buses["buses"]) == 24
    assert all(b["position"] is not None and b["stop_seq"] >= 1 for b in buses["buses"])
    path = (await _replay("/routes/100100075/path")).json()
    # 1,451 recorded points; the API sends the 1 m simplification (docs/04 §15-2, §15-5).
    assert 300 <= len(path["points"]) < 1451


def test_placeholder_second_bus_is_none():
    from app.seoulbus.normalize import arrivals

    first, second = arrivals(
        {
            "arrmsg1": "1분59초후[1번째 전]",
            "exps1": "117",
            "vehId1": "107012106",
            "plainNo1": "서울74사1621",
            "arrmsg2": "출발대기",
            "exps2": "0",
            "vehId2": "0",
            "plainNo2": " ",
        }
    )
    assert first is not None and first.eta_seconds == 117 and first.stops_away == 1
    assert second is None
