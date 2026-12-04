"""Dummy buses and arrivals as pure functions of time (02_데이터구조 §5-6, §5-7)."""

import re
from datetime import datetime

import pytest

from app.clock import KST
from app.schemas import Congestion, ServiceStatus
from app.sources.dummy import simulation as sim
from app.sources.dummy.network import build_network
from tests.conftest import SNAPSHOT

NETWORK = build_network()
E = int(SNAPSHOT.timestamp())
PLATE = re.compile(r"^서울7\d사\d{4}$")


def route(name: str):
    return next(n for n in NETWORK.values() if n.spec.name == name)


def at(hhmm: str, day: int = 3) -> int:
    h, m = map(int, hhmm.split(":"))
    return int(datetime(2026, 12, day, h, m, tzinfo=KST).timestamp())


def test_same_time_gives_same_result_even_with_a_new_network():
    other = build_network()
    for network in NETWORK.values():
        if not network.stop_count:
            continue
        twin = other[network.spec.route_id]
        assert sim.buses_at(network, E) == sim.buses_at(twin, E)
        for seq in (1, network.stop_count // 2, network.stop_count):
            assert sim.arrivals_at(network, seq, E) == sim.arrivals_at(twin, seq, E)


@pytest.mark.parametrize(
    ("name", "low", "high"),
    [
        ("472", 3, 8),
        ("470", 3, 8),
        ("4712", 3, 8),
        ("05", 3, 8),
        ("9401", 3, 8),
        ("강남01", 3, 8),
        ("6001", 3, 8),
        ("E03", 3, 8),
    ],
)
def test_bus_count_at_snapshot(name, low, high):
    network = route(name)
    assert low <= len(sim.buses_at(network, E)) <= high
    assert sim.service_status(network, E) is ServiceStatus.RUNNING


def test_last_bus_demo_has_exactly_one_last_bus():
    buses = sim.buses_at(route("7147"), E)
    assert len(buses) == 1 and buses[0].is_last_bus
    assert sim.service_status(route("7147"), E) is ServiceStatus.RUNNING


@pytest.mark.parametrize("name", ["N47", "1711"])
def test_ended_routes_have_no_buses(name):
    assert sim.buses_at(route(name), E) == []
    assert sim.service_status(route(name), E) is ServiceStatus.ENDED


def test_night_route_runs_past_midnight():
    assert 3 <= len(sim.buses_at(route("N47"), at("00:30"))) <= 8
    assert len(sim.buses_at(route("470"), at("00:30"))) >= 1
    running = {
        n.spec.name for n in NETWORK.values() if n.stop_count and sim.buses_at(n, at("03:00"))
    }
    assert running == {"N47", "7147"}


def test_state_variety_across_the_dataset_at_snapshot():
    buses = [b for n in NETWORK.values() if n.stop_count for b in sim.buses_at(n, E)]
    assert {b.congestion for b in buses} == set(Congestion)
    assert {b.at_stop for b in buses} == {True, False}
    assert {b.low_floor for b in buses} == {True, False}
    assert any(b.is_last_bus for b in buses)
    for bus in buses:
        assert bus.plate_no is None or PLATE.match(bus.plate_no)
        assert re.fullmatch(r"9\d{8}", bus.vehicle_id)


def test_472_has_one_bus_without_plate_and_one_without_position():
    buses = sim.buses_at(route("472"), E)
    assert sum(b.plate_no is None for b in buses) >= 1
    assert sum(b.position is None for b in buses) >= 1


def test_buses_sorted_by_stop_seq_and_move_within_15_seconds():
    network = route("472")
    now = sim.buses_at(network, E)
    later = sim.buses_at(network, E + 15)
    assert [b.stop_seq for b in now] == sorted(b.stop_seq for b in now)
    before = {b.vehicle_id: (b.stop_seq, b.position, b.at_stop) for b in now}
    after = {b.vehicle_id: (b.stop_seq, b.position, b.at_stop) for b in later}
    assert any(before[v] != after[v] for v in before.keys() & after.keys())


def test_some_bus_passes_the_turning_point_during_the_day():
    network = route("472")
    turning = network.turning_seq
    seen = any(
        b.stop_seq == turning for t in range(E, E + 3600, 15) for b in sim.buses_at(network, t)
    )
    assert seen


def test_bus_on_segment_sits_between_its_stops():
    network = route("05")
    for bus in sim.buses_at(network, E):
        if bus.at_stop or bus.position is None:
            continue
        a = network.stops[bus.stop_seq - 1].point
        b = network.stops[bus.stop_seq].point
        lo, hi = sorted((a[0], b[0]))
        assert lo - 0.0002 <= bus.position.lat <= hi + 0.0002


def test_arrivals_first_and_second_at_middle_stop():
    first, second = sim.arrivals_at(route("472"), 30, E)
    assert first is not None and second is not None
    assert 0 <= first.eta_seconds <= second.eta_seconds <= 7200
    assert first.stops_away >= 0


def test_arrivals_match_bus_list():
    network = route("472")
    buses = {b.vehicle_id: b for b in sim.buses_at(network, E)}
    for seq in range(2, network.stop_count + 1):
        for arrival in sim.arrivals_at(network, seq, E):
            if arrival is None or arrival.vehicle_id not in buses:
                continue
            bus = buses[arrival.vehicle_id]
            assert arrival.plate_no == bus.plate_no
            assert arrival.congestion == bus.congestion
            assert arrival.low_floor == bus.low_floor
            assert arrival.is_last_bus == bus.is_last_bus
            assert arrival.stops_away == (0 if bus.stop_seq == seq else seq - bus.stop_seq)


def test_last_bus_only_ahead_of_the_bus_and_nothing_behind():
    network = route("7147")
    bus = sim.buses_at(network, E)[0]
    ahead = next(s for s in range(bus.stop_seq + 1, network.stop_count + 1))
    first, second = sim.arrivals_at(network, ahead, E)
    assert first is not None and first.is_last_bus and second is None
    if bus.stop_seq > 1:
        assert sim.arrivals_at(network, 1, E) == (None, None)


@pytest.mark.parametrize("name", ["1711", "N47"])
def test_no_arrivals_when_ended(name):
    network = route(name)
    for seq in range(1, network.stop_count + 1):
        assert sim.arrivals_at(network, seq, E) == (None, None)


def test_arriving_soon_and_at_stop():
    network = route("472")
    found_zero = found_soon = False
    for t in range(E, E + 600, 5):
        for seq in range(2, network.stop_count + 1):
            first, _ = sim.arrivals_at(network, seq, t)
            if first is None:
                continue
            if first.stops_away == 0:
                found_zero = first.eta_seconds == 0 and first.message == "곧 도착"
            elif first.eta_seconds < 60:
                found_soon = first.message == "곧 도착"
        if found_zero and found_soon:
            break
    assert found_zero and found_soon


def test_return_side_stop_is_served_by_bus_before_turning_point():
    network = route("472")
    turning = network.turning_seq
    seq = turning + 2
    candidates = [
        (b.stop_seq, a)
        for t in range(E, E + 1800, 30)
        for b in sim.buses_at(network, t)
        for a in [sim.arrivals_at(network, seq, t)[0]]
        if a is not None and a.vehicle_id == b.vehicle_id and b.stop_seq < turning
    ]
    assert candidates


def test_message_format():
    assert sim.arrival_message(192, 2) == "3분12초후[2번째 전]"
    assert sim.arrival_message(30, 1) == "곧 도착"
    assert sim.arrival_message(500, 0) == "곧 도착"


def test_alert_demo_window_exists_on_05_and_472():
    for name in ("05", "472"):
        network = route(name)
        etas = [
            first.eta_seconds
            for seq in range(1, network.stop_count + 1)
            for first in [sim.arrivals_at(network, seq, E)[0]]
            if first is not None
        ]
        assert any(180 < eta <= 360 for eta in etas), name
