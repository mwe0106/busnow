"""Stop search and board against the committed real recordings (server/fixtures/stationinfo__*)."""

import json
from collections.abc import AsyncIterator

import httpx
import pytest

from app.config import Mode, Settings
from app.main import create_app
from app.seoulbus.fixtures import FixtureStore
from tests.conftest import ok


@pytest.fixture
async def replay() -> AsyncIterator[httpx.AsyncClient]:
    app = create_app(Settings(mode=Mode.REPLAY, alert_tick_s=0))  # default dir = server/fixtures
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        yield api


async def test_name_search_recording(replay):
    r = await replay.get("/stops", params={"q": "강남역"})
    assert r.status_code == 200
    stops = r.json()
    assert len(stops) == 27
    first = stops[0]
    assert first == {
        "id": "122000606",
        "ars_id": "23813",
        "name": "강남역",
        "position": {"lat": 37.4985037086, "lng": 127.0300921798},
        "direction": None,
        "routes": None,
        "route_count": None,
    }
    # Server order (exact, prefix, contains), not upstream order.
    grades = [
        0 if s["name"] == "강남역" else 1 if s["name"].startswith("강남역") else 2 for s in stops
    ]
    assert grades == sorted(grades)
    exact = [s for s in stops if s["name"] == "강남역"]
    assert [s["ars_id"] for s in exact] == sorted(s["ars_id"] for s in exact)
    # Placeholder stop numbers ("미정차" stops) become null.
    assert any(s["ars_id"] is None for s in stops)
    assert all(s["ars_id"] is None or len(s["ars_id"]) == 5 for s in stops)


async def test_spaced_query_hits_the_same_recording(replay):
    r = await replay.get("/stops", params={"q": " 강남 역 "})
    assert r.status_code == 200 and len(r.json()) == 27


async def test_stop_number_search_recording(replay):
    r = await replay.get("/stops", params={"q": "23813"})
    assert r.status_code == 200
    assert r.json() == [
        {
            "id": "122000606",
            "ars_id": "23813",
            "name": "강남역",
            "position": {"lat": 37.4985037086, "lng": 127.0300921798},
            "direction": "역삼역",
            "routes": [{"id": "100100509", "name": "6020", "type": "airport"}],
            "route_count": 1,
        }
    ]


async def test_board_recording_with_hint(replay):
    r = await replay.get("/stops/122000606/arrivals", params={"ars_id": "23813"})
    assert r.status_code == 200
    data = r.json()
    assert data["stop"]["direction"] == "역삼역" and data["stop"]["route_count"] == 1
    (row,) = data["rows"]
    assert row["route"] == {
        "id": "100100509",
        "name": "6020",
        "type": "airport",
        "start_stop_name": "",
        "end_stop_name": "",
        "first_bus_time": "04:00",
        "last_bus_time": "20:10",
        "interval_min": 60,
    }
    assert (row["stop_seq"], row["direction"], row["status"], row["error_code"]) == (
        56,
        "역삼역",
        "ok",
        None,
    )
    assert row["service_status"] == "running"
    assert row["first"] == {
        "message": "31분후[8번째 전]",
        "eta_seconds": 1890,
        "stops_away": 8,
        "plate_no": None,
        "is_last_bus": False,
        "vehicle_id": "123060860",
        "congestion": "unknown",
        "low_floor": False,
    }
    assert row["second"]["eta_seconds"] == 3508 and row["second"]["stops_away"] == 21


async def test_board_after_search_needs_no_hint(replay):
    assert (await replay.get("/stops/122000606/arrivals")).status_code == 404
    await replay.get("/stops", params={"q": "강남역"})
    r = await replay.get("/stops/122000606/arrivals")
    assert r.status_code == 200 and len(r.json()["rows"]) == 1


async def test_hint_for_another_stop_is_404(replay):
    r = await replay.get("/stops/999999999/arrivals", params={"ars_id": "23813"})
    assert r.status_code == 404 and r.json()["message"] == "stop not found"


async def test_unrecorded_stop_number_is_replay_miss(replay):
    r = await replay.get("/stops/121900198/arrivals", params={"ars_id": "22859"})
    assert r.status_code == 503 and r.json()["code"] == "REPLAY_MISS"


# --- synthetic upstream answers ------------------------------------------------------------------


async def _api(tmp_path, entries):
    store = FixtureStore(tmp_path)
    for operation, params, body in entries:
        store.save(operation, params, 200, body)
    return create_app(Settings(mode=Mode.REPLAY, fixture_dir=tmp_path, alert_tick_s=0))


def _uid_row(**overrides):
    row = {
        "stId": "100", "stNm": "가정류장", "arsId": "11111", "busRouteId": "1", "rtNm": "472",
        "routeType": "3", "staOrd": "5", "adirection": "신촌", "nxtStn": "나정류장",
        "firstTm": "0400", "lastTm": "2300", "term": "10", "arrmsg1": "운행종료",
        "arrmsg2": "운행종료", "vehId1": "0", "vehId2": "0", "gpsX": "127.0", "gpsY": "37.5",
    }  # fmt: skip
    return {**row, **overrides}


async def _get(app, path, **params):
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        return await api.get(path, params=params)


async def test_ended_rows_bad_rows_and_other_stops_in_one_answer(tmp_path):
    rows = [
        _uid_row(),
        _uid_row(busRouteId="2", rtNm="N13", staOrd="7", arrmsg1="5분후[2번째 전]", vehId1="9",
                 traTime1="300", nxtStn="다정류장"),
        _uid_row(busRouteId="", rtNm="broken"),
        _uid_row(busRouteId="3", staOrd="x"),
        _uid_row(stId="200", busRouteId="4", rtNm="777"),
    ]  # fmt: skip
    app = await _api(tmp_path, [("stationinfo/getStationByUid", {"arsId": "11111"}, ok(rows))])
    r = await _get(app, "/stops/100/arrivals", ars_id="11111")
    assert r.status_code == 200
    data = r.json()
    assert [
        (x["route"]["name"], x["route"]["type"], x["service_status"]) for x in data["rows"]
    ] == [
        ("N13", "night", "running"),
        ("472", "trunk", "ended"),
    ]
    assert data["stop"]["route_count"] == 2
    assert data["stop"]["direction"] in {"나정류장", "다정류장"}
    assert data["stop"]["direction"] == "나정류장"  # tie -> 472 comes first in natural order


async def test_all_rows_broken_is_502_not_an_empty_board(tmp_path):
    rows = [_uid_row(staOrd=""), _uid_row(busRouteId="")]
    app = await _api(tmp_path, [("stationinfo/getStationByUid", {"arsId": "11111"}, ok(rows))])
    r = await _get(app, "/stops/100/arrivals", ars_id="11111")
    assert r.status_code == 502 and r.json()["code"] == "UPSTREAM_UNAVAILABLE"


async def test_stop_without_number_from_route_detail_is_502(tmp_path):
    from tests.conftest import ROUTE_ITEM

    station = {"seq": "1", "station": "300", "arsId": "0", "stationNm": "번호없음"}
    app = await _api(
        tmp_path,
        [
            ("busRouteInfo/getRouteInfo", {"busRouteId": "100100073"}, ok(ROUTE_ITEM)),
            ("busRouteInfo/getStaionByRoute", {"busRouteId": "100100073"}, ok([station])),
        ],
    )
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        assert (await api.get("/routes/100100073")).status_code == 200
        r = await api.get("/stops/300/arrivals")
    assert r.status_code == 502 and r.json()["code"] == "UPSTREAM_UNAVAILABLE"


async def test_known_stop_with_no_rows_now_is_an_empty_board(tmp_path):
    from tests.conftest import empty

    app = await _api(
        tmp_path,
        [
            ("stationinfo/getStationByName", {"stSrch": "가정류장"},
             ok([{"stId": "100", "stNm": "가정류장", "arsId": "11111",
                  "tmX": "127", "tmY": "37.5"}])),
            ("stationinfo/getStationByUid", {"arsId": "11111"}, empty()),
        ],
    )  # fmt: skip
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        assert len((await api.get("/stops", params={"q": "가정류장"})).json()) == 1
        board = await api.get("/stops/100/arrivals")
        unknown = await api.get("/stops/101/arrivals", params={"ars_id": "11111"})
        number = await api.get("/stops", params={"q": "11111"})
    assert board.status_code == 200
    assert board.json()["rows"] == [] and board.json()["stop"]["route_count"] == 0
    assert unknown.status_code == 404
    assert number.json() == []


async def test_upstream_failure_of_the_board_call_is_a_whole_error(tmp_path):
    message = "LIMITED NUMBER OF SERVICE REQUESTS EXCEEDS"
    body = json.dumps({"msgHeader": {"headerCd": "7", "headerMsg": message}})
    app = await _api(tmp_path, [("stationinfo/getStationByUid", {"arsId": "11111"}, body)])
    r = await _get(app, "/stops/100/arrivals", ars_id="11111")
    assert r.status_code == 503 and r.json()["code"] == "UPSTREAM_QUOTA"
