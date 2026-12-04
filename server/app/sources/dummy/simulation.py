"""Time -> state pure functions for the dummy dataset (02_데이터구조 §5-6, §5-7).

Inputs are a RouteNetwork and an integer Unix time `e`. No randomness, no hash(), no dict-order
dependence: the same (route, e) always gives the same buses and arrivals.
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from app.clock import KST
from app.schemas import Arrival, Bus, Congestion, LatLng, ServiceStatus
from app.sources.dummy.catalog import MISSING_BUS_FIELDS_ROUTE, Rule
from app.sources.dummy.network import RouteNetwork

DAY_SECONDS = 24 * 60 * 60
MAX_ETA_SECONDS = 7200
PENDING_TRIPS = 2

CONGESTION_CYCLE = (
    Congestion.RELAXED,
    Congestion.RELAXED,
    Congestion.RELAXED,
    Congestion.NORMAL,
    Congestion.NORMAL,
    Congestion.NORMAL,
    Congestion.CROWDED,
    Congestion.CROWDED,
    Congestion.VERY_CROWDED,
    Congestion.UNKNOWN,
)


def _minutes(hhmm: str) -> int:
    return int(hhmm[:2]) * 60 + int(hhmm[3:5])


def kst_date(e: int) -> date:
    return datetime.fromtimestamp(e, KST).date()


def _midnight(day: date) -> int:
    return int(datetime(day.year, day.month, day.day, tzinfo=KST).timestamp())


@dataclass(frozen=True)
class ServiceDay:
    """One operating day D: departures dep_k = first + k * headway, k = 0..last_k."""

    day: date
    first: int  # F (Unix seconds)
    headway: int  # H (seconds)
    last_k: int  # K

    def departure(self, k: int) -> int:
        return self.first + k * self.headway

    def end(self, trip_seconds: int) -> int:
        """Moment the last bus of the day reaches the terminus and disappears."""
        return self.departure(self.last_k) + trip_seconds


@dataclass(frozen=True)
class Trip:
    k: int
    departure: int
    day: date
    is_last: bool


def service_days(network: RouteNetwork, e: int) -> list[ServiceDay]:
    """Operating days D-1 and D (KST) around `e` for a timetabled route."""
    spec = network.spec
    last_time = spec.last_bus_time or spec.internal_last_bus_time
    if spec.first_bus_time is None or last_time is None or not spec.headway_min:
        return []
    first_min, last_min = _minutes(spec.first_bus_time), _minutes(last_time)
    headway = spec.headway_min * 60
    today = kst_date(e)
    days = []
    for day in (today - timedelta(days=1), today):
        first = _midnight(day) + first_min * 60
        last = _midnight(day) + last_min * 60
        if last_min < first_min:  # runs past midnight
            last += DAY_SECONDS
        days.append(ServiceDay(day, first, headway, (last - first) // headway))
    return days


def visible_trips(network: RouteNetwork, e: int) -> list[Trip]:
    """Trips on the road at `e`: departure <= e < departure + T."""
    rule = network.spec.rule
    trip_seconds = network.trip_seconds
    if rule is Rule.LAST_BUS_DEMO:
        departure = e - (e % trip_seconds)
        return [Trip(0, departure, kst_date(departure), is_last=True)]
    if rule not in (Rule.NORMAL, Rule.FLAKY):
        return []
    trips = []
    for sd in service_days(network, e):
        if e < sd.first:
            continue
        k_hi = min(sd.last_k, (e - sd.first) // sd.headway)
        k_lo = max(0, (e - trip_seconds - sd.first) // sd.headway + 1)
        trips.extend(
            Trip(k, sd.departure(k), sd.day, is_last=k == sd.last_k) for k in range(k_lo, k_hi + 1)
        )
    return trips


def pending_trips(network: RouteNetwork, e: int) -> list[Trip]:
    """Up to two not-yet-departed trips of operating days that have already started."""
    if network.spec.rule not in (Rule.NORMAL, Rule.FLAKY):
        return []
    trips: list[Trip] = []
    for sd in service_days(network, e):
        if not sd.first <= e < sd.end(network.trip_seconds):
            continue
        k = (e - sd.first) // sd.headway + 1
        while k <= sd.last_k and len(trips) < PENDING_TRIPS * 2:
            trips.append(Trip(k, sd.departure(k), sd.day, is_last=k == sd.last_k))
            k += 1
    return sorted(trips, key=lambda t: t.departure)[:PENDING_TRIPS]


def service_status(network: RouteNetwork, e: int) -> ServiceStatus:
    rule = network.spec.rule
    if rule is Rule.SUSPENDED:
        return ServiceStatus.ENDED
    if rule is Rule.LAST_BUS_DEMO:
        return ServiceStatus.RUNNING
    for sd in service_days(network, e):
        if sd.first <= e < sd.end(network.trip_seconds):
            return ServiceStatus.RUNNING
    return ServiceStatus.ENDED


# --- per-bus attributes -------------------------------------------------------------------------


def vehicle_id(r: int, trip: Trip) -> str:
    return f"9{r:02d}{trip.day.day % 2}{trip.k:05d}"


def plate_no(r: int, trip: Trip) -> str | None:
    if r == MISSING_BUS_FIELDS_ROUTE and trip.k % 7 == 3:
        return None
    return f"서울7{r % 10}사{1000 + r * 300 + trip.k:04d}"


def congestion(r: int, trip: Trip, stop_seq: int) -> Congestion:
    return CONGESTION_CYCLE[(7 * trip.k + stop_seq // 5 + r) % len(CONGESTION_CYCLE)]


def low_floor(r: int, trip: Trip) -> bool:
    return (trip.k + r) % 3 != 0


def _bus(network: RouteNetwork, trip: Trip, e: int) -> Bus:
    r = network.spec.r
    elapsed = e - trip.departure
    seq = network.stop_index_at(elapsed)
    since_arrival = elapsed - network.offsets[seq - 1]
    dwell = network.dwell[seq - 1]
    at_stop = since_arrival < dwell or seq == network.stop_count
    if at_stop:
        point = network.stops[seq - 1].point
    else:
        point = network.point_on_segment(seq, (since_arrival - dwell) / network.travel[seq - 1])
    hide_position = r == MISSING_BUS_FIELDS_ROUTE and trip.k % 7 == 5
    return Bus(
        vehicle_id=vehicle_id(r, trip),
        plate_no=plate_no(r, trip),
        stop_seq=seq,
        at_stop=at_stop,
        position=None if hide_position else LatLng(lat=point[0], lng=point[1]),
        low_floor=low_floor(r, trip),
        congestion=congestion(r, trip, seq),
        is_last_bus=trip.is_last,
    )


def buses_at(network: RouteNetwork, e: int) -> list[Bus]:
    """Buses on the road at `e`, ordered by stop_seq."""
    buses = [_bus(network, trip, e) for trip in visible_trips(network, e)]
    return sorted(buses, key=lambda b: (b.stop_seq, b.vehicle_id))


# --- arrivals ----------------------------------------------------------------------------------


def arrival_message(eta: int, stops_away: int) -> str:
    if stops_away == 0 or eta < 60:
        return "곧 도착"
    return f"{eta // 60}분{eta % 60}초후[{stops_away}번째 전]"


def arrivals_at(network: RouteNetwork, seq: int, e: int) -> tuple[Arrival | None, Arrival | None]:
    """First and second bus to reach stop `seq`, consistent with buses_at(network, e)."""
    r = network.spec.r
    stop_offset = network.offsets[seq - 1]
    candidates: list[tuple[int, str, Arrival]] = []

    for trip in visible_trips(network, e):
        bus = _bus(network, trip, e)
        if not (bus.stop_seq < seq or (bus.stop_seq == seq and bus.at_stop)):
            continue
        at_this_stop = bus.stop_seq == seq
        eta = 0 if at_this_stop else max(0, trip.departure + stop_offset - e)
        stops_away = 0 if at_this_stop else seq - bus.stop_seq
        candidates.append((eta, bus.vehicle_id, _arrival(bus, eta, stops_away)))

    for trip in pending_trips(network, e):
        eta = trip.departure + stop_offset - e
        upcoming = Bus(
            vehicle_id=vehicle_id(r, trip),
            plate_no=plate_no(r, trip),
            stop_seq=1,
            at_stop=False,
            position=None,
            low_floor=low_floor(r, trip),
            congestion=Congestion.UNKNOWN,
            is_last_bus=trip.is_last,
        )
        candidates.append((eta, upcoming.vehicle_id, _arrival(upcoming, eta, seq)))

    candidates = [c for c in candidates if c[0] <= MAX_ETA_SECONDS]
    candidates.sort(key=lambda c: (c[0], c[1]))
    picked = [c[2] for c in candidates[:2]] + [None, None]
    return picked[0], picked[1]


def _arrival(bus: Bus, eta: int, stops_away: int) -> Arrival:
    return Arrival(
        message=arrival_message(eta, stops_away),
        eta_seconds=eta,
        stops_away=stops_away,
        plate_no=bus.plate_no,
        is_last_bus=bus.is_last_bus,
        vehicle_id=bus.vehicle_id,
        congestion=bus.congestion,
        low_floor=bus.low_floor,
    )
