"""Static dummy dataset: routes, stops and paths (02_데이터구조 §5-2 ~ §5-5)."""

import re
from collections import Counter

import pytest

from app.schemas import RouteType
from app.sources.dummy.catalog import Rule, Shape
from app.sources.dummy.network import build_network

NETWORK = build_network()
TIMETABLED = [n for n in NETWORK.values() if n.stop_count]
SEOUL_LAT = (37.40, 37.72)
SEOUL_LNG = (126.76, 127.20)


def by_name(name: str):
    return next(n for n in NETWORK.values() if n.spec.name == name)


def test_thirteen_routes_with_reserved_ids():
    assert sorted(NETWORK) == [str(990000000 + r) for r in range(1, 14)]
    assert NETWORK["990000001"].spec.name == "472"
    assert NETWORK["990000009"].spec.type is RouteType.NIGHT


def test_route_type_mix_meets_scenario_minimums():
    visible = Counter(n.spec.type for n in NETWORK.values() if n.spec.searchable)
    assert visible[RouteType.TRUNK] >= 2
    assert visible[RouteType.BRANCH] >= 2
    for kind in (RouteType.CIRCULAR, RouteType.EXPRESS, RouteType.VILLAGE, RouteType.AIRPORT):
        assert visible[kind] >= 1
    assert visible[RouteType.NIGHT] >= 1


def test_stop_counts():
    counts = {n.spec.name: n.stop_count for n in TIMETABLED}
    assert counts["470"] >= 120
    assert counts["강남01"] <= 10
    assert counts["472"] == 41


def test_stop_ids_follow_global_numbering():
    stops = NETWORK["990000001"].api_stops()
    assert (stops[0].id, stops[0].ars_id) == ("991000005", "90005")
    assert stops[20].id == "991000025"
    assert stops[40].id == "991000045"
    for network in TIMETABLED:
        for stop in network.api_stops():
            assert re.fullmatch(r"991\d{6}", stop.id)
            assert stop.ars_id is None or re.fullmatch(r"9\d{4}", stop.ars_id)


@pytest.mark.parametrize("network", TIMETABLED, ids=lambda n: n.spec.name)
def test_seq_is_contiguous_and_turning_point(network):
    stops = network.api_stops()
    assert [s.seq for s in stops] == list(range(1, len(stops) + 1))
    turning = [s.seq for s in stops if s.is_turning_point]
    if network.spec.shape is Shape.ROUND_TRIP:
        assert turning == [(len(stops) + 1) // 2]
        assert stops[0].direction == network.spec.end_stop_name
        assert stops[-1].direction == network.spec.start_stop_name
    else:
        assert turning == []


@pytest.mark.parametrize("network", TIMETABLED, ids=lambda n: n.spec.name)
def test_coordinates_inside_seoul(network):
    for node in network.stops:
        assert SEOUL_LAT[0] <= node.point[0] <= SEOUL_LAT[1]
        assert SEOUL_LNG[0] <= node.point[1] <= SEOUL_LNG[1]
    for p in network.path_points():
        assert SEOUL_LAT[0] <= p.lat <= SEOUL_LAT[1]
        assert SEOUL_LNG[0] <= p.lng <= SEOUL_LNG[1]


def test_circular_route_closes_on_the_same_stop():
    route = by_name("05")
    stops = route.api_stops()
    assert stops[0].id == stops[-1].id == "991000001"
    points = route.path_points()
    assert points[0] == points[-1]


def test_shared_stops_are_shared_between_routes():
    ids = {n.spec.name: {s.seq: s.id for s in n.api_stops()} for n in TIMETABLED}
    assert ids["470"][42] == ids["05"][1] == ids["9401"][11] == ids["6001"][9] == "991000001"
    assert ids["05"][7] == ids["6001"][10] == "991000002"
    assert ids["05"][22] == ids["470"][68] == "991000003"
    assert ids["05"][14] == ids["6001"][11] == "991000004"


def test_return_direction_is_opposite_side():
    stops = by_name("472").api_stops()
    out, back = stops[1], stops[39]  # seq 2 and seq 40 (= opposite of seq 2)
    assert out.name == back.name and out.id != back.id
    assert back.position.lat == pytest.approx(out.position.lat + 0.0002)
    assert back.position.lng == pytest.approx(out.position.lng + 0.0002)


def test_missing_fields_on_4712_only():
    stops = by_name("4712").api_stops()
    assert {s.seq for s in stops if s.ars_id is None} == {9, 18, 27}
    assert {s.seq for s in stops if s.position is None} == {11, 22, 33}
    for network in TIMETABLED:
        if network.spec.name != "4712":
            assert all(s.ars_id and s.position for s in network.api_stops())


@pytest.mark.parametrize("network", TIMETABLED, ids=lambda n: n.spec.name)
def test_path_contains_stops_with_two_to_five_points_between(network):
    points = [(p.lat, p.lng) for p in network.path_points()]
    index = 0
    previous = None
    for node in network.stops:
        index = points.index(node.point, index)
        if previous is not None:
            assert 2 <= index - previous - 1 <= 5
        previous = index


@pytest.mark.parametrize("network", TIMETABLED, ids=lambda n: n.spec.name)
def test_timing_constants_in_range(network):
    assert all(15 <= d <= 30 for d in network.dwell)
    assert all(60 <= t <= 120 for t in network.travel)
    assert network.trip_seconds == sum(network.dwell) + sum(network.travel)


def test_hidden_routes_and_rules():
    hidden = {n.spec.name for n in NETWORK.values() if not n.spec.searchable}
    assert hidden == {"E01", "E02", "E03"}
    assert by_name("1711").spec.rule is Rule.SUSPENDED
    assert by_name("7147").spec.rule is Rule.LAST_BUS_DEMO


def test_stop_names_unique_within_direction():
    for network in TIMETABLED:
        turning = network.turning_seq or network.stop_count
        names = [s.name for s in network.stops[: turning - 1]]
        assert len(names) == len(set(names)), network.spec.name
