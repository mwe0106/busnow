"""Latency P1: gzip responses, compact route paths, Server-Timing (docs/04 §15)."""

import asyncio
import gzip
import logging
import re
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI, Response

from app.config import Mode, Settings
from app.main import create_app
from app.path_compact import (
    compact_path,
    drop_consecutive_duplicates,
    max_deviation_m,
    round_points,
    simplify,
)
from app.schemas import LatLng
from app.sources.dummy.network import build_network
from tests.conftest import DEVICE, ROUTE_ITEM, STATIONS, ok

R472 = "990000001"
SERVER_TIMING = re.compile(
    r'^app;dur=\d+\.\d, upstream;dur=\d+\.\d;desc="\d+"(, cache;desc="(hit|miss|join)")?$'
)
FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"
RECORDED = ["100100075", "100100022", "100100290"]
# 1 m tolerance + rounding to 6 decimals (at most ~0.06 m per axis).
ON_PATH_M = 1.1


def P(lat: float, lng: float) -> LatLng:  # noqa: N802
    return LatLng(lat=lat, lng=lng)


async def _client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://test") as client,
    ):
        yield client


@pytest.fixture
async def sized_api(dummy_settings, clock) -> AsyncIterator[httpx.AsyncClient]:
    """Dummy app plus test-only routes: a body of exactly N bytes, and one that crashes."""
    app = create_app(dummy_settings, clock=clock)

    @app.get("/_test/size/{n}")
    async def sized(n: int) -> Response:
        return Response(b"x" * n, media_type="application/json")

    @app.get("/_test/crash")
    async def crash() -> None:
        raise RuntimeError("boom device_id=" + DEVICE)

    async for client in _client(app):
        yield client


async def _get_without_accept_encoding(client: httpx.AsyncClient, url: str) -> httpx.Response:
    request = client.build_request("GET", url)
    del request.headers["accept-encoding"]
    return await client.send(request)


# --- BL-01 gzip -------------------------------------------------------------------------------


@pytest.mark.parametrize(("size", "compressed"), [(1023, False), (1024, True), (5000, True)])
async def test_gzip_starts_at_1kb(sized_api, size, compressed):
    response = await sized_api.get(f"/_test/size/{size}", headers={"Accept-Encoding": "gzip"})
    assert response.status_code == 200
    assert response.content == b"x" * size  # httpx decodes
    assert (response.headers.get("content-encoding") == "gzip") is compressed
    assert response.headers["x-content-type-options"] == "nosniff"
    if compressed:
        assert response.headers["vary"] == "Accept-Encoding"
        assert int(response.headers["content-length"]) < size
    else:
        assert "vary" not in response.headers
        assert response.headers["content-length"] == str(size)


async def test_large_response_is_gzipped_with_same_body(dummy_api):
    plain = await dummy_api.get(f"/routes/{R472}", headers={"Accept-Encoding": "identity"})
    zipped = await dummy_api.get(f"/routes/{R472}", headers={"Accept-Encoding": "gzip"})
    assert plain.headers.get("content-encoding") is None
    assert zipped.headers["content-encoding"] == "gzip"
    assert zipped.headers["vary"] == "Accept-Encoding"
    assert zipped.headers["x-content-type-options"] == "nosniff"
    assert zipped.headers["content-type"] == "application/json"
    assert int(zipped.headers["content-length"]) < len(plain.content) / 3
    assert zipped.content == plain.content


async def test_raw_gzip_bytes_are_valid(dummy_api):
    async with dummy_api.stream(
        "GET", f"/routes/{R472}/path", headers={"Accept-Encoding": "gzip"}
    ) as response:
        wire = b"".join([chunk async for chunk in response.aiter_raw()])
    plain = await dummy_api.get(f"/routes/{R472}/path", headers={"Accept-Encoding": "identity"})
    assert gzip.decompress(wire) == plain.content


async def test_no_accept_encoding_gets_the_original(dummy_api):
    response = await _get_without_accept_encoding(dummy_api, f"/routes/{R472}")
    assert "accept-encoding" not in response.request.headers
    assert response.headers.get("content-encoding") is None
    assert response.headers["vary"] == "Accept-Encoding"  # >= 1 KB: caches must key on it
    assert response.json()["route"]["id"] == R472


async def test_small_responses_are_not_compressed(dummy_api):
    response = await dummy_api.get("/health", headers={"Accept-Encoding": "gzip"})
    assert response.headers.get("content-encoding") is None
    assert response.headers["x-content-type-options"] == "nosniff"


async def _arrivals_url(client: httpx.AsyncClient, seq: int = 30) -> str:
    stop = (await client.get(f"/routes/{R472}")).json()["stops"][seq - 1]
    return f"/routes/{R472}/stops/{stop['id']}/arrivals?seq={seq}"


async def test_realtime_values_do_not_depend_on_compression(dummy_api):
    for url in (f"/routes/{R472}/buses", await _arrivals_url(dummy_api)):
        plain = await dummy_api.get(url, headers={"Accept-Encoding": "identity"})
        zipped = await dummy_api.get(url, headers={"Accept-Encoding": "gzip"})
        assert plain.status_code == zipped.status_code == 200
        assert plain.json() == zipped.json()


@pytest.mark.parametrize(
    ("method", "url", "status", "code"),
    [
        ("GET", "/nope", 404, "NOT_FOUND"),
        ("GET", "/routes/990000099", 404, "NOT_FOUND"),
        ("PUT", "/routes", 405, "METHOD_NOT_ALLOWED"),
        ("GET", "/routes/abc", 422, "VALIDATION_ERROR"),
        ("GET", "/_test/crash", 500, "INTERNAL"),
    ],
)
async def test_error_responses_keep_format_and_nosniff(sized_api, method, url, status, code):
    response = await sized_api.request(method, url, headers={"Accept-Encoding": "gzip"})
    assert response.status_code == status
    assert response.json()["code"] == code
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers.get("content-encoding") is None
    if status != 500:  # built outside the user middleware (docs/04 §15-1)
        assert SERVER_TIMING.match(response.headers["server-timing"])


async def test_413_keeps_nosniff_and_server_timing(dummy_api):
    response = await dummy_api.post(
        "/alerts", content=b"{" + b" " * 2000 + b"}", headers={"Accept-Encoding": "gzip"}
    )
    assert response.status_code == 413
    assert response.json()["code"] == "PAYLOAD_TOO_LARGE"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers.get("content-encoding") is None
    assert SERVER_TIMING.match(response.headers["server-timing"])


# --- BL-02 path compaction (unit) --------------------------------------------------------------


def test_round_points_to_6_decimals():
    assert round_points([P(37.12345678901, 127.98765432109)]) == [P(37.123457, 127.987654)]


def test_drop_consecutive_duplicates_only():
    a, b = P(37.5, 127.0), P(37.6, 127.1)
    assert drop_consecutive_duplicates([a, a, b, b, a]) == [a, b, a]


def test_simplify_keeps_short_paths_and_ends():
    a, b = P(37.5, 127.0), P(37.5, 127.001)
    assert simplify([], 1.0) == []
    assert simplify([a], 1.0) == [a]
    assert simplify([a, b], 1.0) == [a, b]
    # Collinear middle points go; start and end stay.
    line = [P(37.5, 127.0 + i * 0.0001) for i in range(20)]
    assert simplify(line, 1.0) == [line[0], line[-1]]
    assert simplify(line, 0) == line


def test_simplify_tolerance_in_metres():
    # 1e-5 deg latitude ~ 1.11 m; 5e-6 deg ~ 0.56 m.
    start, end = P(37.5, 127.0), P(37.5, 127.001)
    far, near = P(37.50001, 127.0005), P(37.500005, 127.0005)
    assert simplify([start, far, end], 1.0) == [start, far, end]
    assert simplify([start, near, end], 1.0) == [start, end]


def test_simplify_closed_ring_keeps_its_shape():
    ring = [P(37.5, 127.0), P(37.5, 127.01), P(37.51, 127.01), P(37.51, 127.0), P(37.5, 127.0)]
    assert simplify(ring, 1.0) == ring


def test_compact_path_combines_the_steps():
    a = P(37.1234561, 127.0)
    raw = [a, P(37.1234562, 127.0), P(37.124, 127.0), P(37.125, 127.0)]
    assert compact_path(raw, 1.0) == [P(37.123456, 127.0), P(37.125, 127.0)]


@pytest.mark.parametrize("route_id", sorted(build_network()))
def test_dummy_paths_shrink_and_keep_shape(route_id):
    network = build_network()[route_id]
    original = network.path_points()
    compact = compact_path(original, 1.0)
    assert len(compact) <= len(original)
    if not original:  # error-reproduction routes have no path
        return
    assert compact[0] == round_points(original[:1])[0]
    assert compact[-1] == round_points(original[-1:])[0]
    if len(original) > 1:
        assert max_deviation_m(original, compact) <= ON_PATH_M
        stops = [P(*node.point) for node in network.stops]
        assert max_deviation_m(stops, compact) <= ON_PATH_M


# --- BL-02 through the API -------------------------------------------------------------------


@pytest.fixture
async def replay_pair() -> AsyncIterator[tuple[httpx.AsyncClient, httpx.AsyncClient]]:
    """Recorded fixtures; the second app keeps every rounded point (tolerance 0)."""
    simple = create_app(Settings(mode=Mode.REPLAY, fixture_dir=FIXTURES, alert_tick_s=0))
    full = create_app(
        Settings(mode=Mode.REPLAY, fixture_dir=FIXTURES, alert_tick_s=0, path_simplify_m=0)
    )
    async for a in _client(simple):
        async for b in _client(full):
            yield a, b


@pytest.mark.parametrize("route_id", RECORDED)
async def test_recorded_paths_shrink_within_1m(replay_pair, route_id):
    simple_api, full_api = replay_pair
    simple = (await simple_api.get(f"/routes/{route_id}/path")).json()
    full = (await full_api.get(f"/routes/{route_id}/path")).json()
    assert set(simple) == {"route_id", "points"} and simple["route_id"] == route_id
    compact = [LatLng(**p) for p in simple["points"]]
    dense = [LatLng(**p) for p in full["points"]]
    assert len(compact) < len(dense) / 2
    assert compact[0] == dense[0] and compact[-1] == dense[-1]
    assert max_deviation_m(dense, compact) <= 1.0 + 1e-6
    for p in dense:  # 6 decimals at most
        assert round(p.lat, 6) == p.lat and round(p.lng, 6) == p.lng

    detail = (await simple_api.get(f"/routes/{route_id}")).json()
    stops = [LatLng(**s["position"]) for s in detail["stops"] if s["position"]]
    # Stops are not on the recorded path exactly; simplification adds at most the tolerance.
    assert max_deviation_m(stops, compact) <= max_deviation_m(stops, dense) + ON_PATH_M


# --- BL-03 Server-Timing -----------------------------------------------------------------------


async def test_server_timing_reports_cache_miss_then_hit(dummy_api):
    first = await dummy_api.get(f"/routes/{R472}/path")
    second = await dummy_api.get(f"/routes/{R472}/path")
    assert SERVER_TIMING.match(first.headers["server-timing"])
    assert first.headers["server-timing"].endswith('upstream;dur=0.0;desc="0", cache;desc="miss"')
    assert second.headers["server-timing"].endswith('cache;desc="hit"')


async def test_server_timing_without_cache_lookup(dummy_api):
    header = (await dummy_api.get("/health")).headers["server-timing"]
    assert SERVER_TIMING.match(header) and "cache" not in header


async def test_server_timing_reports_single_flight_join(dummy_app, dummy_api, monkeypatch):
    source = dummy_app.state.bus_service.source
    original = source.route_detail
    entered, release = asyncio.Event(), asyncio.Event()

    async def slow(route_id: str):
        entered.set()
        await release.wait()
        return await original(route_id)

    monkeypatch.setattr(source, "route_detail", slow)
    first = asyncio.create_task(dummy_api.get(f"/routes/{R472}"))
    second = asyncio.create_task(dummy_api.get(f"/routes/{R472}"))
    await asyncio.wait_for(entered.wait(), 1)
    await asyncio.sleep(0.05)  # let the second request reach the cache and join
    release.set()
    outcomes = sorted(
        r.headers["server-timing"].rsplit('"', 2)[-2] for r in await asyncio.gather(first, second)
    )
    assert outcomes == ["join", "miss"]


@pytest.fixture
async def live_api() -> AsyncIterator[httpx.AsyncClient]:
    """Live mode against a mock transport: nothing leaves the machine."""
    route_id = ROUTE_ITEM["busRouteId"]

    async def upstream(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(0.01)
        if request.url.path.endswith("getRouteInfo"):
            return httpx.Response(200, text=ok(ROUTE_ITEM))
        if request.url.path.endswith("getStaionByRoute"):
            return httpx.Response(200, text=ok(STATIONS))
        return httpx.Response(500)

    http = httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    settings = Settings(mode=Mode.LIVE, service_key="SECRETKEY123", alert_tick_s=0)
    app = create_app(settings, http=http)
    async for client in _client(app):
        client.headers["x-route"] = route_id
        yield client
    await http.aclose()


async def test_server_timing_counts_upstream_calls(live_api, caplog):
    route_id = live_api.headers["x-route"]
    caplog.set_level(logging.INFO, logger="busnow.timing")
    response = await live_api.get(f"/routes/{route_id}")
    assert response.status_code == 200
    header = response.headers["server-timing"]
    assert SERVER_TIMING.match(header)
    match = re.search(r'upstream;dur=(\d+\.\d);desc="(\d+)"', header)
    assert match and float(match[1]) >= 20 and match[2] == "2"
    assert header.endswith('cache;desc="miss"')
    for secret in ("SECRETKEY123", route_id, "getRouteInfo", "serviceKey"):
        assert secret not in header
    again = (await live_api.get(f"/routes/{route_id}")).headers["server-timing"]
    assert 'upstream;dur=0.0;desc="0", cache;desc="hit"' in again
    logs = [r.getMessage() for r in caplog.records if r.name == "busnow.timing"]
    assert "upstream_calls=2 " in logs[0] and "SECRETKEY123" not in "\n".join(logs)


async def test_header_and_log_hold_no_query_or_device_id(dummy_api, caplog):
    arrivals = await _arrivals_url(dummy_api)
    stop_id = arrivals.split("/")[4]
    caplog.set_level(logging.INFO, logger="busnow.timing")
    caplog.clear()
    responses = [
        await dummy_api.get("/alerts", params={"device_id": DEVICE}),
        await dummy_api.get("/routes", params={"q": "4712"}),
        await dummy_api.get(arrivals),
    ]
    logs = [r.getMessage() for r in caplog.records if r.name == "busnow.timing"]
    assert len(logs) == len(responses)  # one line per request
    for response in responses:
        assert response.status_code == 200
        assert SERVER_TIMING.match(response.headers["server-timing"])
    text = "\n".join(logs + [r.headers["server-timing"] for r in responses])
    for leaked in (DEVICE, DEVICE[:8], "device_id", "4712", "q=", "seq=", R472, stop_id):
        assert leaked not in text
    assert "route=/alerts " in logs[0]
    assert "route=/routes " in logs[1]
    assert "route=/routes/{route_id}/stops/{stop_id}/arrivals status=200" in logs[2]


async def test_unmatched_and_crashing_requests_are_logged(sized_api, caplog):
    caplog.set_level(logging.INFO, logger="busnow.timing")
    await sized_api.get("/nope?device_id=" + DEVICE)
    await sized_api.get("/_test/crash")
    logs = [r.getMessage() for r in caplog.records if r.name == "busnow.timing"]
    assert "route=- status=404" in logs[0] and DEVICE[:8] not in logs[0]
    assert "route=/_test/crash status=500" in logs[1]
