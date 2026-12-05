"""Stop search and stop board in dummy mode (docs/02 §10-3, §10-6-5)."""

import asyncio
from datetime import datetime

import pytest

from app.clock import KST
from app.sources.dummy.catalog import STANDALONE_NUMBER_RANGE

AT_0810 = datetime(2026, 12, 3, 8, 10, tzinfo=KST)
GAP_IDS = {
    "991000255", "991000257", "991000262", "991000264", "991000065", "991000317", "991000350",
    "991000367", "991000377",
}  # fmt: skip


async def search(api, q):
    return await api.get("/stops", params={"q": q})


def brief(stops):
    return [(s["ars_id"], s["name"], s["direction"]) for s in stops]


def order(board):
    return [(r["route"]["name"], r["stop_seq"], r["status"]) for r in board["rows"]]


# --- search --------------------------------------------------------------------------------------


async def test_search_by_stop_number(dummy_api):
    r = await search(dummy_api, "90001")
    assert r.status_code == 200
    (stop,) = r.json()
    assert stop == {
        "id": "991000001",
        "ars_id": "90001",
        "name": "서울역버스환승센터",
        "position": {"lat": 37.5543, "lng": 126.9727},
        "direction": "남대문로교회",
        "routes": [
            {"id": "990000005", "name": "05", "type": "circular"},
            {"id": "990000002", "name": "470", "type": "trunk"},
            {"id": "990000008", "name": "6001", "type": "airport"},
            {"id": "990000006", "name": "9401", "type": "express"},
        ],
        "route_count": 4,
    }


async def test_search_gangnam_four_same_name_stops(dummy_api):
    stops = (await search(dummy_api, "강남역")).json()
    assert [(s["id"], s["ars_id"], s["direction"]) for s in stops] == [
        ("991000013", "90013", "강남공원"),
        ("991000037", "90037", "선릉사거리"),
        ("991000179", "90179", "역삼동시장"),
        ("991000191", "90191", "양재동파출소"),
    ]
    assert [[r["name"] for r in s["routes"]] for s in stops] == [
        ["472", "9401"], ["472", "9401"], ["4712"], ["4712"],
    ]  # fmt: skip
    assert stops[0]["position"] == {"lat": 37.4979, "lng": 127.0276}
    assert stops[2]["position"] is None  # 4712 seq 11: missing-position rule


@pytest.mark.parametrize("q", ["서울역", "서울 역", " 서울역 "])
async def test_search_seoul_station_prefix_matches(dummy_api, q):
    stops = (await search(dummy_api, q)).json()
    assert [s["ars_id"] for s in stops] == ["90001", "90127", "90288"]
    assert {s["name"] for s in stops} == {"서울역버스환승센터"}


async def test_search_order_exact_then_prefix(dummy_api):
    stops = (await search(dummy_api, "광화문")).json()
    assert [s["name"] for s in stops] == ["광화문", "광화문광장임시정류장", "광화문북측"]
    standalone = stops[1]
    assert standalone["routes"] == [] and standalone["route_count"] == 0
    assert standalone["direction"] is None


async def test_search_includes_stops_without_ars_number(dummy_api):
    stops = (await search(dummy_api, "양재동")).json()
    assert len(stops) == 8
    missing = {s["id"] for s in stops if s["ars_id"] is None}
    assert missing == {"991000177", "991000195"}
    # A null ARS sorts after the numbered stop of the same name.
    names = [(s["name"], s["ars_id"]) for s in stops]
    assert names.index(("양재동아파트", "90193")) < names.index(("양재동아파트", None))


@pytest.mark.parametrize("q", ["99999", "없는정류장", "마포역", "ㄱㄴ", "E01", "90998"])
async def test_search_empty_results(dummy_api, q):
    r = await search(dummy_api, q)
    assert r.status_code == 200 and r.json() == []


async def test_search_by_number_ignores_stops_without_ars(dummy_api):
    assert (await search(dummy_api, "90177")).json() == []
    assert len((await search(dummy_api, "90900")).json()) == 1


async def test_search_ignores_spaces_inside_the_query(dummy_api):
    assert len((await search(dummy_api, "양재 동")).json()) == 8


@pytest.mark.parametrize(
    ("q", "message"),
    [
        ("9000", "q: stop number must be 5 digits"),
        ("472", "q: stop number must be 5 digits"),
        ("123456", "q: stop number must be 5 digits"),
        ("9 0 0 0", "q: stop number must be 5 digits"),
        ("역", "q: too short"),
        ("ㄱ", "q: too short"),
        ("a", "q: too short"),
        ("a-b", "q: invalid characters"),
        ("!!", "q: invalid characters"),
        ("강남\u3000역", "q: invalid characters"),  # full-width space
        ("강남\t역", "q: invalid characters"),
        ("９００１２", "q: invalid characters"),
        ("가" * 21, "q: invalid characters"),
        ("   ", "q: invalid characters"),
        ("", "q: invalid length"),
        ("가" * 41, "q: invalid length"),
    ],
)
async def test_search_validation(dummy_api, q, message):
    r = await search(dummy_api, q)
    assert r.status_code == 422
    assert r.json() == {"code": "VALIDATION_ERROR", "message": message}


async def test_search_missing_q(dummy_api):
    r = await dummy_api.get("/stops")
    assert r.status_code == 422 and r.json()["message"] == "q: required"


async def test_search_never_returns_gap_or_failing_ids(dummy_api):
    seen = set()
    queries = ["입구", "사거리", "센터", "시장", "공원", "강남", "종로", "공덕", "마포", "선릉"]
    for q in queries:
        r = await search(dummy_api, q)
        seen |= {s["id"] for s in r.json()}
    for number in range(90001, 90400):
        r = await search(dummy_api, str(number))
        seen |= {s["id"] for s in r.json()}
    assert seen and not (seen & GAP_IDS)
    assert not ({"991000998", "991000999", "991000363"} & seen)


# --- board ---------------------------------------------------------------------------------------


async def board(api, stop_id, **params):
    return await api.get(f"/stops/{stop_id}/arrivals", params=params)


async def test_board_seoul_station_0810_matches_docs(dummy_api):
    r = await board(dummy_api, "991000001")
    assert r.status_code == 200
    data = r.json()
    assert data["fetched_at"] == "2026-12-03T08:10:00+09:00"
    assert data["stop"] == (await search(dummy_api, "90001")).json()[0]
    expected = [("05", 1, "ok"), ("470", 42, "ok"), ("6001", 9, "ok"), ("9401", 11, "ok")]
    assert order(data) == expected
    etas = [
        (r["first"]["eta_seconds"], r["first"]["stops_away"], r["second"]["eta_seconds"])
        for r in data["rows"]
    ]
    assert etas == [(0, 0, 480), (413, 4, 2213), (299, 3, 899), (323, 4, 803)]
    first = data["rows"][0]
    assert first["direction"] == "남대문시장" and first["error_code"] is None
    assert first["service_status"] == "running"
    assert first["route"]["first_bus_time"] == "05:30"
    assert first["first"]["plate_no"] == "서울75사2520" and first["first"]["low_floor"] is True


async def test_board_jongno3ga_mixed_states(dummy_api, clock):
    data = (await board(dummy_api, "991000247")).json()
    assert data["stop"]["direction"] == "인사동삼거리"
    assert order(data) == [("05", 20, "ok"), ("1711", 13, "ok"), ("N47", 21, "ok")]
    assert [r["service_status"] for r in data["rows"]] == ["running", "ended", "ended"]
    assert data["rows"][2]["route"]["first_bus_time"] == "23:30"
    assert data["rows"][2]["route"]["type"] == "night"

    clock.set(datetime(2026, 12, 3, 23, 33, tzinfo=KST))
    data = (await board(dummy_api, "991000247")).json()
    assert order(data) == [("05", 20, "ok"), ("N47", 21, "ok"), ("1711", 13, "ok")]
    r05, n47, r1711 = data["rows"]
    assert r05["first"]["eta_seconds"] == 34 and r05["first"]["is_last_bus"] is True
    assert r05["first"]["message"] == "곧 도착" and r05["second"] is None
    assert (n47["first"]["eta_seconds"], n47["second"]["eta_seconds"]) == (2038, 3238)
    assert r1711["first"] is None and r1711["service_status"] == "ended"


async def test_board_partial_failure_and_flaky_slot(dummy_api, clock):
    data = (await board(dummy_api, "991000022")).json()
    assert order(data) == [("472", 18, "ok"), ("E03", 5, "ok"), ("E01", 1, "error")]
    e01 = data["rows"][2]
    assert e01 == {
        "route": {
            "id": "990000011", "name": "E01", "type": "other", "start_stop_name": "",
            "end_stop_name": "", "first_bus_time": None, "last_bus_time": None,
            "interval_min": None,
        },
        "stop_seq": 1, "direction": None, "status": "error", "error_code": "UPSTREAM_UNAVAILABLE",
        "service_status": "unknown", "first": None, "second": None,
    }  # fmt: skip
    assert [r["name"] for r in data["stop"]["routes"]] == ["472"]
    assert data["stop"]["route_count"] == 1

    clock.set(datetime(2026, 12, 3, 8, 10, 45, tzinfo=KST))
    data = (await board(dummy_api, "991000022")).json()
    assert order(data) == [("472", 18, "ok"), ("E01", 1, "error"), ("E03", 5, "error")]
    assert data["rows"][2]["error_code"] == "UPSTREAM_UNAVAILABLE"


async def test_board_quota_row(dummy_api):
    data = (await board(dummy_api, "991000028")).json()
    assert order(data) == [("472", 24, "ok"), ("E03", 15, "ok"), ("E02", 1, "error")]
    assert data["rows"][2]["error_code"] == "UPSTREAM_QUOTA"


async def test_board_flaky_only_stop_fails_whole_in_failing_slot(dummy_api, clock):
    ok = await board(dummy_api, "991000363")
    assert ok.status_code == 200 and order(ok.json()) == [("E03", 1, "ok")]
    clock.set(datetime(2026, 12, 3, 8, 10, 45, tzinfo=KST))
    failed = await board(dummy_api, "991000363")
    assert failed.status_code == 502
    assert failed.json()["code"] == "UPSTREAM_UNAVAILABLE"


@pytest.mark.parametrize(
    ("stop_id", "status", "code"),
    [
        ("991000998", 502, "UPSTREAM_UNAVAILABLE"),
        ("991000999", 503, "UPSTREAM_QUOTA"),
        ("991999999", 404, "NOT_FOUND"),
        ("991000255", 404, "NOT_FOUND"),
    ],
)
async def test_board_error_stops(dummy_api, stop_id, status, code):
    r = await board(dummy_api, stop_id)
    assert r.status_code == status and r.json()["code"] == code
    if status == 404:
        assert r.json()["message"] == "stop not found"


async def test_board_stop_without_routes(dummy_api):
    data = (await board(dummy_api, "991000900")).json()
    assert data["rows"] == []
    assert data["stop"]["route_count"] == 0 and data["stop"]["routes"] == []
    assert data["stop"]["ars_id"] == "90900"


async def test_board_circular_route_once(dummy_api):
    data = (await board(dummy_api, "991000001")).json()
    assert [r["stop_seq"] for r in data["rows"] if r["route"]["name"] == "05"] == [1]


async def test_board_suspended_and_night_only_stops(dummy_api):
    suspended = (await board(dummy_api, "991000338")).json()
    assert [(r["route"]["name"], r["service_status"], r["first"]) for r in suspended["rows"]] == [
        ("1711", "ended", None)
    ]
    night = (await board(dummy_api, "991000297")).json()
    assert night["rows"][0]["route"]["name"] == "N47"
    assert night["rows"][0]["service_status"] == "ended"


async def test_board_stop_without_ars(dummy_api):
    data = (await board(dummy_api, "991000177")).json()
    assert data["stop"]["ars_id"] is None and data["stop"]["name"] == "양재동아파트"
    assert len(data["rows"]) == 1


@pytest.mark.parametrize(
    ("path", "params", "message"),
    [
        ("/stops/abc/arrivals", {}, "stop_id: invalid format"),
        ("/stops/９９/arrivals", {}, "stop_id: invalid format"),
        ("/stops/1234567890123/arrivals", {}, "stop_id: invalid format"),
        ("/stops/991000001/arrivals", {"ars_id": "1234"}, "ars_id: invalid format"),
        ("/stops/991000001/arrivals", {"ars_id": "９００01"}, "ars_id: invalid format"),
        ("/stops/991000001/arrivals", {"ars_id": "90001 "}, "ars_id: invalid format"),
    ],
)
async def test_board_validation(dummy_api, path, params, message):
    r = await dummy_api.get(path, params=params)
    assert r.status_code == 422
    assert r.json() == {"code": "VALIDATION_ERROR", "message": message}


async def test_board_ars_hint_is_ignored_in_dummy(dummy_api):
    plain = (await board(dummy_api, "991000001")).json()
    hinted = (await board(dummy_api, "991000001", ars_id="12345")).json()
    assert plain == hinted


async def test_board_rows_equal_per_route_arrivals_everywhere(dummy_app, dummy_api, clock):
    """NFR-22: every row of every board = the per-route arrival endpoint at the same instant."""
    index = dummy_app.state.bus_service.source.stop_index
    for at in (AT_0810, datetime(2026, 12, 3, 23, 33, tzinfo=KST)):
        clock.set(at)
        for stop_id in index.stop_ids():
            r = await board(dummy_api, stop_id)
            if r.status_code != 200:
                continue
            for row in r.json()["rows"]:
                if row["status"] != "ok":
                    continue
                single = await dummy_api.get(
                    f"/routes/{row['route']['id']}/stops/{stop_id}/arrivals",
                    params={"seq": row["stop_seq"]},
                )
                assert single.status_code == 200, (stop_id, row["route"]["name"])
                body = single.json()
                assert (row["first"], row["second"]) == (body["first"], body["second"])
                assert row["service_status"] == body["service_status"]


async def test_route_details_and_boards_never_show_gap_ids(dummy_app, dummy_api):
    index = dummy_app.state.bus_service.source.stop_index
    assert not (set(index.stop_ids()) & GAP_IDS)
    for n in range(1, 14):
        r = await dummy_api.get(f"/routes/{990000000 + n}")
        if r.status_code == 200:
            assert not ({s["id"] for s in r.json()["stops"]} & GAP_IDS)


async def test_every_route_stop_has_a_board_row(dummy_api):
    """Each (route, seq) on a route detail shows up on that stop's board (except loop ends)."""
    for n in range(1, 14):
        detail = await dummy_api.get(f"/routes/{990000000 + n}")
        if detail.status_code != 200:
            continue
        route = detail.json()
        stops = route["stops"]
        for stop in stops:
            if stop["seq"] == len(stops) and stop["id"] == stops[0]["id"]:
                continue
            data = (await board(dummy_api, stop["id"])).json()
            keys = {(r["route"]["id"], r["stop_seq"]) for r in data.get("rows", [])}
            if data.get("rows") is not None:
                assert (route["route"]["id"], stop["seq"]) in keys


def test_stop_number_ranges_do_not_overlap(dummy_app):
    index = dummy_app.state.bus_service.source.stop_index
    numbers = sorted(int(s) - 991000000 for s in index.stop_ids())
    route_numbers = [n for n in numbers if n not in STANDALONE_NUMBER_RANGE]
    assert max(route_numbers) < STANDALONE_NUMBER_RANGE.start
    assert 900 in numbers and 998 not in numbers and 999 not in numbers


# --- cache ---------------------------------------------------------------------------------------


async def test_board_is_computed_once_per_slot_for_all_clients(dummy_app, dummy_api, clock):
    source = dummy_app.state.bus_service.source
    calls = []
    original = source.stop_board

    async def counting(stop_id, hint):
        calls.append(stop_id)
        await asyncio.sleep(0)
        return await original(stop_id, hint)

    source.stop_board = counting
    results = await asyncio.gather(*(board(dummy_api, "991000001") for _ in range(10)))
    assert all(r.status_code == 200 for r in results) and len(calls) == 1
    await board(dummy_api, "991000001", ars_id="90001")  # the hint shares the same entry
    assert len(calls) == 1
    clock.advance(15)
    later = await board(dummy_api, "991000001")
    assert len(calls) == 2 and later.json()["fetched_at"] == "2026-12-03T08:10:15+09:00"


async def test_whole_failures_are_not_cached(dummy_app, dummy_api):
    source = dummy_app.state.bus_service.source
    calls = []
    original = source.stop_board

    async def counting(stop_id, hint):
        calls.append(stop_id)
        return await original(stop_id, hint)

    source.stop_board = counting
    for _ in range(3):
        assert (await board(dummy_api, "991000998")).status_code == 502
    assert len(calls) == 3


async def test_search_is_cached_by_normalized_query(dummy_app, dummy_api):
    source = dummy_app.state.bus_service.source
    calls = []
    original = source.search_stops

    async def counting(kind, norm):
        calls.append((kind, norm))
        return await original(kind, norm)

    source.search_stops = counting
    for q in ["서울역", "서울 역", " 서울역"]:
        await search(dummy_api, q)
    assert calls == [("name", "서울역")]


async def test_alert_can_be_registered_from_a_board_row(dummy_api):
    data = (await board(dummy_api, "991000001")).json()
    row = next(r for r in data["rows"] if r["route"]["name"] == "6001")
    r = await dummy_api.post(
        "/alerts",
        json={
            "device_id": "5f0c2a8e-1b7d-4c3e-9a61-2d8f4b7e0c19",
            "route_id": row["route"]["id"],
            "stop_id": data["stop"]["id"],
            "stop_seq": row["stop_seq"],
            "minutes_before": 3,
        },
    )
    assert r.status_code == 201
    assert r.json()["last_eta_seconds"] == row["first"]["eta_seconds"] == 299
