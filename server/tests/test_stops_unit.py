"""Pure stop rules (app/stopboard.py), real-data row mapping and fixture file names."""

import json
from pathlib import Path

import pytest

from app.errors import UpstreamAuth, UpstreamQuota, UpstreamUnavailable
from app.schemas import (
    Arrival,
    RouteSummary,
    RouteType,
    ServiceStatus,
    StopBoard,
    StopBoardRow,
    StopBoardRowStatus,
    StopRouteRef,
    StopSummary,
)
from app.seoulbus import normalize
from app.seoulbus.fixtures import FixtureStore, fixture_name
from app.sources.dummy.catalog import Shape
from app.sources.dummy.stops import StopEntry
from app.sources.stop_directory import StopDirectory
from app.stopboard import (
    MAX_BOARD_ROWS,
    DirectionCandidate,
    StopQueryKind,
    classify_stop_query,
    finalize_board,
    natural_key,
    representative_direction,
    route_refs,
    sort_stop_results,
    stop_match_grade,
)

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"


# --- natural order, refs, direction --------------------------------------------------------------


def test_natural_route_order_matches_docs_example():
    names = ["강남01", "N47", "E03", "9401", "6001", "4712", "1711", "472", "470", "E01", "05"]
    expected = ["05", "470", "472", "1711", "4712", "6001", "9401", "E01", "E03", "N47", "강남01"]
    assert sorted(names, key=natural_key) == expected


def test_natural_order_details():
    assert sorted(["05", "5"], key=natural_key) == ["5", "05"]
    assert sorted(["N47", "n13", "N8"], key=natural_key) == ["N8", "n13", "N47"]
    assert sorted(["100", "99", "9A", "9"], key=natural_key) == ["9", "9A", "99", "100"]
    assert sorted(["", "1"], key=natural_key) == ["1", ""]
    # Full-width digits are not numbers here (ASCII only, like every other server check).
    assert natural_key("１")[0] == 1


def test_route_refs_dedupes_orders_and_caps_at_five():
    refs = [
        StopRouteRef(id=str(i), name=n, type=RouteType.TRUNK)
        for i, n in enumerate(["N47", "472", "05", "472", "9401", "1711", "강남01", "6001"])
    ]
    shown, count = route_refs(refs)
    assert count == 8  # distinct ids, even when two share a name
    assert [r.name for r in shown] == ["05", "472", "472", "1711", "6001"]
    same_id = [StopRouteRef(id="1", name="472", type=RouteType.TRUNK)] * 3
    assert route_refs(same_id)[1] == 1


def test_representative_direction_majority_then_route_order():
    c = DirectionCandidate
    assert representative_direction([]) is None
    assert representative_direction([c("472", "1", 41, None)]) is None
    majority = [c("05", "5", 1, "A"), c("472", "1", 3, "B"), c("9401", "6", 2, "B")]
    assert representative_direction(majority) == "B"
    tie = [c("9401", "6", 2, "Z"), c("472", "1", 3, "Y"), c("05", "5", 9, "X")]
    assert representative_direction(tie) == "X"  # 05 comes first in natural order


# --- query classification and search order -------------------------------------------------------


def test_classify_stop_query():
    assert classify_stop_query("90001") == (StopQueryKind.ARS, "90001")
    assert classify_stop_query("900 01") == (StopQueryKind.ARS, "90001")
    assert classify_stop_query("서울 역") == (StopQueryKind.NAME, "서울역")
    assert classify_stop_query("A1") == (StopQueryKind.NAME, "A1")


def _summary(stop_id, name, ars):
    return StopSummary(
        id=stop_id, ars_id=ars, name=name, position=None, direction=None, routes=None,
        route_count=None,
    )  # fmt: skip


def test_search_sort_grade_name_ars_id_and_cap():
    assert stop_match_grade("강남 역", "강남역") == 0
    assert stop_match_grade("강남역입구", "강남역") == 1
    assert stop_match_grade("신강남역", "강남역") == 2
    assert stop_match_grade("Gangnam", "gang") == 1
    stops = [
        _summary("3", "신강남역", "10003"),
        _summary("2", "강남역입구", "10002"),
        _summary("12", "강남역", None),
        _summary("11", "강남역", "10009"),
        _summary("10", "강남역", "10001"),
        _summary("9", "강남역", None),
    ]
    ordered = sort_stop_results(stops, "강남역")
    assert [s.id for s in ordered] == ["10", "11", "9", "12", "2", "3"]
    many = [_summary(str(i), f"역{i:03d}", None) for i in range(40)]
    assert len(sort_stop_results(many, "역")) == 30


# --- finalize_board ------------------------------------------------------------------------------


def _route(name, rid):
    return RouteSummary(
        id=rid, name=name, type=RouteType.TRUNK, start_stop_name="", end_stop_name=""
    )


ARR = Arrival(message="", eta_seconds=60, stops_away=1, plate_no=None, is_last_bus=False)


def _row(name, rid, seq=1, *, first=True, error=None):
    return StopBoardRow(
        route=_route(name, rid),
        stop_seq=seq,
        direction=None,
        status=StopBoardRowStatus.ERROR if error else StopBoardRowStatus.OK,
        error_code=error,
        service_status=ServiceStatus.UNKNOWN if error else ServiceStatus.RUNNING,
        first=ARR if first and not error else None,
        second=None,
    )


def _board(rows):
    stop = StopSummary(
        id="1", ars_id=None, name="s", position=None, direction=None, routes=[], route_count=0
    )
    return StopBoard(stop=stop, fetched_at="2026-12-03T08:10:00+09:00", rows=rows)


def test_finalize_orders_by_group_then_route_then_seq():
    rows = [
        _row("E01", "11", error="UPSTREAM_UNAVAILABLE"),
        _row("N47", "9", first=False),
        _row("472", "1", seq=30),
        _row("1711", "10", first=False),
        _row("472", "1", seq=9),
        _row("05", "5"),
    ]
    out = finalize_board(_board(rows)).rows
    assert [(r.route.name, r.stop_seq) for r in out] == [
        ("05", 1), ("472", 9), ("472", 30), ("1711", 1), ("N47", 1), ("E01", 1),
    ]  # fmt: skip


def test_finalize_empty_board_is_fine():
    assert finalize_board(_board([])).rows == []


@pytest.mark.parametrize(
    ("codes", "error"),
    [
        (["UPSTREAM_UNAVAILABLE", "UPSTREAM_QUOTA"], UpstreamQuota),
        (["UPSTREAM_UNAVAILABLE", "UPSTREAM_AUTH"], UpstreamAuth),
        (["REPLAY_MISS", "UPSTREAM_UNAVAILABLE"], UpstreamUnavailable),
        (["SOMETHING_NEW"], UpstreamUnavailable),
    ],
)
def test_all_rows_failed_becomes_whole_error_with_priority(codes, error):
    rows = [_row(f"E0{i}", str(i), error=c) for i, c in enumerate(codes)]
    with pytest.raises(error):
        finalize_board(_board(rows))


def test_finalize_caps_rows_and_logs(caplog):
    rows = [_row(str(i), str(i)) for i in range(MAX_BOARD_ROWS + 5)]
    with caplog.at_level("WARNING", logger="busnow.stops"):
        out = finalize_board(_board(rows)).rows
    assert len(out) == MAX_BOARD_ROWS
    assert out[-1].route.name == str(MAX_BOARD_ROWS - 1)
    assert "trimmed" in caplog.text


# --- dummy: a round-trip route passing one stop twice (02 §10-4-2, not in the dataset) -----------


def test_round_trip_route_twice_at_one_stop_gives_a_row_per_seq():
    from app.sources.dummy.network import build_network
    from app.sources.dummy.stops import board_rows

    network = build_network()["990000001"]  # 472
    node = network.stops[8]
    entry = StopEntry(stop_id=node.stop_id, ars_id=None, name=node.name, position=None)
    entry.calls = [(network, 9), (network, 33)]  # pretend one stop id at both seqs
    rows = board_rows(entry, 1_796_253_000, flaky_failed=False)
    assert [(r.stop_seq, r.direction) for r in rows] == [(9, "신촌역"), (33, "개포동차고지")]
    assert entry.summary().route_count == 1
    assert network.spec.shape is Shape.ROUND_TRIP


# --- real data rows ------------------------------------------------------------------------------


UID_ROW = json.loads(
    json.loads(
        (FIXTURES / "stationinfo__getStationByUid__arsId-23813.json").read_text(encoding="utf-8")
    )["body"]
)["msgBody"]["itemList"][0]


def test_real_board_row_mapping_from_recording():
    first, second = normalize.arrivals(UID_ROW)
    assert first is not None and first.eta_seconds == 1890 and first.stops_away == 8
    assert first.vehicle_id == "123060860" and first.plate_no is None
    assert second is not None and second.eta_seconds == 3508 and second.stops_away == 21
    route = normalize.board_route_summary(UID_ROW, None)
    assert (route.id, route.name, route.type) == ("100100509", "6020", RouteType.AIRPORT)
    assert (route.first_bus_time, route.last_bus_time, route.interval_min) == ("04:00", "20:10", 60)
    assert route.start_stop_name == "" and route.end_stop_name == ""
    assert normalize.stop_seq(UID_ROW) == 56
    assert normalize.ars_id(UID_ROW) == "23813"


def test_both_congestion_spellings_are_read():
    base = {"arrmsg1": "3분후[2번째 전]", "traTime1": "180", "vehId1": "1"}
    stop_wide = {**base, "rerdieDiv1": "4", "rerideNum1": "5"}
    per_route = {**base, "rerdie_Div1": "4", "reride_Num1": "3"}
    assert normalize.arrival(stop_wide, 1).congestion.value == "crowded"
    assert normalize.arrival(per_route, 1).congestion.value == "relaxed"
    assert normalize.arrival({**base, "rerdieDiv1": "2", "rerideNum1": "5"}, 1).congestion == (
        "unknown"
    )


def test_placeholder_vehicle_and_bad_identifiers():
    row = {**UID_ROW, "vehId1": "0", "arrmsg1": "출발대기"}
    first, second = normalize.arrivals(row)
    assert first is not None and first.eta_seconds == 3508  # second pulled forward
    assert second is None
    assert normalize.stop_seq({"staOrd": "0"}) is None
    assert normalize.stop_seq({"staOrd": "501"}) is None
    assert normalize.stop_seq({"staOrd": "x"}) is None
    assert normalize.stop_route_ref({"rtNm": "1"}) is None
    for bad in ("", "0", "-", "1234", "123456", "12a45"):
        assert normalize.ars_id({"arsId": bad}) is None


def test_stop_directory_merges_expires_and_caps():
    now = [0.0]
    directory = StopDirectory(ttl_s=10, max_entries=2, clock=lambda: now[0])
    directory.remember("1", ars_id="11111", name="a")
    directory.remember("1", direction="b", ars_id=None)
    known = directory.get("1")
    assert known.ars_id == "11111" and known.name == "a" and known.direction == "b"
    directory.remember("2", name="x")
    directory.remember("3", name="y")
    assert len(directory) == 2 and directory.get("1") is None
    now[0] = 11
    assert directory.get("3") is None
    directory.remember("", name="ignored")
    assert directory.get("") is None


# --- fixture names -------------------------------------------------------------------------------


def test_fixture_names_do_not_collide_for_hangul_queries():
    queries = ["강남역", "서울역", "종로역", "강남 역", "강남_역", "a b", "a_b", "a%20b", "___"]
    names = {fixture_name("stationinfo/getStationByName", {"stSrch": q}) for q in queries}
    assert len(names) == len(queries)
    assert (
        fixture_name("stationinfo/getStationByName", {"stSrch": "강남역"})
        == "stationinfo__getStationByName__stSrch-%EA%B0%95%EB%82%A8%EC%97%AD.json"
    )


def test_fixture_names_use_safe_ascii_only_and_keep_ascii_names():
    import re

    name = fixture_name("x/y", {"q": "한글 /..\\:*?"})
    assert re.fullmatch(r"[0-9A-Za-z_.%-]+", name)
    assert "/" not in name and "\\" not in name
    assert (
        fixture_name("arrive/getArrInfoByRoute", {"stId": "1", "busRouteId": "2", "ord": "3"})
        == "arrive__getArrInfoByRoute__busRouteId-2__ord-3__stId-1.json"
    )


def test_every_committed_fixture_is_at_its_current_name():
    for file in FIXTURES.glob("*.json"):
        data = json.loads(file.read_text(encoding="utf-8"))
        assert file.name == fixture_name(data["operation"], data["params"])


def test_store_round_trips_hangul_params(tmp_path):
    store = FixtureStore(tmp_path)
    store.save("op/a", {"q": "강남역"}, 200, "A")
    store.save("op/a", {"q": "서울역"}, 200, "B")
    assert store.load("op/a", {"q": "강남역"}).body == "A"
    assert store.load("op/a", {"q": "서울역"}).body == "B"
