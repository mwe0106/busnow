"""Existing dummy expectations stay the same after the stop search round (docs/02 §10-6-6).

tests/golden/dummy_before_stops.json was generated from the dummy code *before* stop aliases,
the 1711 anchor change and the stop-only data were added. Realtime values must match exactly;
static stop data may differ only in the documented places.
"""

import json
from datetime import datetime
from pathlib import Path

import pytest

from app.clock import KST
from app.sources.dummy import simulation
from app.sources.dummy.network import build_network

GOLDEN = json.loads(
    (Path(__file__).parent / "golden" / "dummy_before_stops.json").read_text(encoding="utf-8")
)
TIMES = {
    "08:10": datetime(2026, 12, 3, 8, 10, tzinfo=KST),
    "00:30": datetime(2026, 12, 3, 0, 30, tzinfo=KST),
    "23:33": datetime(2026, 12, 3, 23, 33, tzinfo=KST),
}
R1711 = "990000010"
N47 = "990000009"
# (route id, seq) -> (owner stop id, gap id) from docs/02 §10-6-1.
ALIASES = {
    ("990000006", 6): ("991000009", "991000255"),
    ("990000006", 8): ("991000013", "991000257"),
    ("990000006", 14): ("991000037", "991000262"),
    ("990000006", 16): ("991000041", "991000264"),
    ("990000002", 20): ("991000025", "991000065"),
    (N47, 21): ("991000247", "991000317"),
    (R1711, 13): ("991000247", "991000350"),
    ("990000013", 5): ("991000022", "991000367"),
    ("990000013", 15): ("991000028", "991000377"),
}
CHANGED_1711_SEQS = set(range(10, 17))


@pytest.fixture(scope="module")
def networks():
    return build_network()


def dump(model):
    return None if model is None else model.model_dump(mode="json")


@pytest.mark.parametrize("label", list(TIMES))
def test_realtime_values_are_unchanged(networks, label):
    e = int(TIMES[label].timestamp())
    expected = GOLDEN["realtime"][label]
    assert sorted(networks) == sorted(expected)
    for route_id, network in networks.items():
        before = expected[route_id]
        assert simulation.service_status(network, e).value == before["service_status"], route_id
        assert [dump(b) for b in simulation.buses_at(network, e)] == before["buses"], route_id
        arrivals = [
            [dump(a) for a in simulation.arrivals_at(network, seq, e)]
            for seq in range(1, network.stop_count + 1)
        ]
        assert arrivals == before["arrivals"], route_id


def test_static_data_is_unchanged_outside_documented_changes(networks):
    for route_id, network in networks.items():
        before = GOLDEN["static"][route_id]
        stops = [dump(s) for s in network.api_stops()]
        assert len(stops) == len(before["stops"]), route_id
        for now, old in zip(stops, before["stops"], strict=True):
            seq = old["seq"]
            if (route_id, seq) in ALIASES:
                continue
            if route_id == R1711:
                # Only names, coordinates of seq 10..16 and the direction text may change.
                assert now["id"] == old["id"] and now["ars_id"] == old["ars_id"]
                if seq not in CHANGED_1711_SEQS:
                    assert now["name"] == old["name"] and now["position"] == old["position"]
                continue
            assert now == old, (route_id, seq)
        if route_id != R1711:
            assert dump(network.summary()) == before["summary"], route_id
            assert [dump(p) for p in network.path_points()] == before["path"], route_id


def _all_old_ids() -> set[str]:
    return {s["id"] for r in GOLDEN["static"].values() for s in r["stops"]}


def test_non_alias_stop_ids_and_ars_are_unchanged(networks):
    gaps = {gap for _, gap in ALIASES.values()}
    now = {s.id: s.ars_id for n in networks.values() for s in n.api_stops()}
    old = {s["id"]: s["ars_id"] for r in GOLDEN["static"].values() for s in r["stops"]}
    assert set(now) == set(old) - gaps
    for stop_id, ars in now.items():
        assert old[stop_id] == ars, stop_id


def test_aliases_take_the_owner_stop_and_keep_coordinates(networks):
    for (route_id, seq), (owner_id, _gap) in ALIASES.items():
        stop = networks[route_id].api_stops()[seq - 1]
        assert stop.id == owner_id
        old = GOLDEN["static"][route_id]["stops"][seq - 1]
        if route_id != R1711:
            assert dump(stop.position) == old["position"]
            assert stop.direction == old["direction"]
            assert stop.is_turning_point == old["is_turning_point"]
        owner = next(s for n in networks.values() for s in n.api_stops() if s.id == owner_id)
        assert stop.name == owner.name and stop.ars_id == owner.ars_id
        assert dump(stop.position) == dump(owner.position)
    n47 = networks[N47].api_stops()[20]
    assert GOLDEN["static"][N47]["stops"][20]["name"] == "종로3가역" and n47.name == "종로3가"


def test_1711_documented_changes(networks):
    network = networks[R1711]
    assert network.summary().end_stop_name == "종로3가"
    stops = network.api_stops()
    assert stops[10].name == "홍제역" and dump(stops[10].position) == {
        "lat": 37.589,
        "lng": 126.9437,
    }
    assert stops[12].id == "991000247" and stops[12].name == "종로3가"
    assert stops[12].is_turning_point
    assert [s.direction for s in stops[:12]] == ["종로3가"] * 12
    assert len(stops) == 25


def test_gap_ids_are_not_in_old_data_of_other_routes():
    # Sanity of the alias table itself: every gap id existed before at exactly that seq.
    for (route_id, seq), (_owner, gap) in ALIASES.items():
        assert GOLDEN["static"][route_id]["stops"][seq - 1]["id"] == gap
    assert {gap for _, gap in ALIASES.values()} <= _all_old_ids()
