"""Verification stage, latency P1 (06 SEC-30~33): gzip, Server-Timing and the timing log.

Added by the test agent. Known deviations are `xfail(strict=True)` with the finding id of
docs/07_검증결과.md §12; they turn red once fixed — then drop the marker.
"""

import gzip
import json
import logging
import re

import pytest

from tests.conftest import DEVICE
from tests.test_alerts import R472, body, stops_with_eta
from tests.test_security_validation import assert_envelope

GZ = {"accept-encoding": "gzip"}
SERVER_TIMING = re.compile(
    r'^app;dur=\d+\.\d, upstream;dur=\d+\.\d;desc="\d+"(, cache;desc="(hit|miss|join)")?$'
)


def timing_ok(response) -> None:
    header = response.headers.get("server-timing")
    assert header is not None, response.request.url
    assert SERVER_TIMING.fullmatch(header), header


# --- SEC-30 Server-Timing / timing log carry nothing sensitive --------------------------------


REQUESTS = [
    ("GET", "/health", None),
    ("GET", "/routes?q=472", None),
    ("GET", f"/routes/{R472}", None),
    ("GET", f"/routes/{R472}/path", None),
    ("GET", f"/routes/{R472}/buses", None),
    ("GET", "/routes/990000011/buses", None),  # 502
    ("GET", "/routes/990000099", None),  # 404
    ("GET", "/nope", None),  # 404 no route
    ("PUT", f"/routes/{R472}", None),  # 405
    ("GET", "/routes?q=%3Cscript%3E", None),  # 422
    ("GET", f"/alerts?device_id={DEVICE}", None),
    ("GET", "/stops?q=%EA%B0%95%EB%82%A8%EC%97%AD", None),
    ("GET", "/stops/991000001/arrivals?ars_id=90001", None),
    ("POST", "/alerts", b"x" * 4096),  # 413
]


@pytest.mark.parametrize(("method", "path", "content"), REQUESTS)
async def test_server_timing_has_only_fixed_names_and_numbers__SEC30(
    dummy_api, method, path, content
):
    response = await dummy_api.request(method, path, content=content, headers=GZ)
    timing_ok(response)
    header = response.headers["server-timing"]
    for leak in (DEVICE, DEVICE[:8], R472, "990000", "991000", "472", "%", "?", "/"):
        assert leak not in header


async def test_timing_log_has_template_not_path_or_query__SEC30(dummy_app, dummy_api, caplog):
    caplog.set_level(logging.INFO, logger="busnow.timing")
    for method, path, content in REQUESTS:
        await dummy_api.request(method, path, content=content)
    await dummy_api.get(f"/alerts?device%5Fid={DEVICE}")
    lines = [r.getMessage() for r in caplog.records if r.name == "busnow.timing"]
    assert len(lines) == len(REQUESTS) + 1  # one line per request
    text = "\n".join(lines)
    for leak in (DEVICE, DEVICE[:8], "강남역", "%EA", "script", "ars_id", "device_id", "q="):
        assert leak not in text
    assert "route=/routes/{route_id}/path" in text
    assert "route=-" in text  # unmatched path is not echoed
    for line in lines:
        assert re.fullmatch(
            r"timing method=[A-Z]+ route=(-|/[a-z_{}/]*) status=\d{3} app_ms=\d+\.\d "
            r"upstream_ms=\d+\.\d upstream_calls=\d+ cache=hit:\d+,miss:\d+,join:\d+",
            line,
        ), line


# --- SEC-31 gzip and errors / body limit -------------------------------------------------------


async def test_large_responses_are_gzipped_and_identical__SEC31(dummy_api):
    for path in (f"/routes/{R472}", f"/routes/{R472}/path"):
        plain = await dummy_api.get(path, headers={"accept-encoding": "identity"})
        packed = await dummy_api.get(path, headers=GZ)
        assert packed.headers["content-encoding"] == "gzip"
        assert "accept-encoding" in packed.headers["vary"].lower()
        assert "accept-encoding" in plain.headers["vary"].lower()  # caches keep them apart
        assert "content-encoding" not in plain.headers
        assert packed.json() == plain.json()  # httpx decodes
        assert packed.headers["x-content-type-options"] == "nosniff"
        timing_ok(packed)


@pytest.mark.parametrize(
    ("method", "path", "content", "status"),
    [
        ("GET", "/nope", None, 404),
        ("PUT", f"/routes/{R472}", None, 405),
        ("GET", "/routes?q=%3Cx", None, 422),
        ("GET", "/routes/990000011/buses", None, 502),
        ("POST", "/alerts", b"x" * 4096, 413),
    ],
)
async def test_error_responses_are_small_plain_envelopes__SEC31(
    dummy_api, method, path, content, status
):
    response = await dummy_api.request(method, path, content=content, headers=GZ)
    assert response.status_code == status
    assert "content-encoding" not in response.headers
    assert response.headers["x-content-type-options"] == "nosniff"
    assert_envelope(response)


async def test_compressed_request_bodies_are_not_inflated__SEC31(dummy_api):
    """Request decompression is not supported: a gzip 'bomb' is judged by its compressed size."""
    bomb = gzip.compress(b"\x00" * 5_000_000)
    assert len(bomb) > 1024
    response = await dummy_api.post(
        "/alerts",
        content=bomb,
        headers={"content-type": "application/json", "content-encoding": "gzip"},
    )
    assert (response.status_code, response.json()["code"]) == (413, "PAYLOAD_TOO_LARGE")
    small = gzip.compress(json.dumps({"a": 1}).encode())
    response = await dummy_api.post(
        "/alerts",
        content=small,
        headers={"content-type": "application/json", "content-encoding": "gzip"},
    )
    assert 400 <= response.status_code < 500
    assert_envelope(response)


@pytest.mark.xfail(
    strict=True,
    reason="F-B13 (낮음): Starlette GZipMiddleware compresses when Accept-Encoding is 'gzip;q=0' "
    "(RFC 9110: q=0 means not acceptable)",
)
async def test_gzip_q0_is_respected__SEC31(dummy_api):
    response = await dummy_api.get(f"/routes/{R472}/path", headers={"accept-encoding": "gzip;q=0"})
    assert "content-encoding" not in response.headers


# --- SEC-32 compression side channels (BREACH-type) ------------------------------------------


async def test_compressed_responses_hold_no_secret_next_to_reflected_input__SEC32(
    dummy_app, dummy_api
):
    """BREACH needs a secret and attacker-controlled input in the same compressed body. The only
    per-client value is device_id; it is never in a response (SEC-11). Compressed bodies (≥1 KB)
    are route/stop data that do not echo the request."""
    stop_id, seq, _ = (await stops_with_eta(dummy_app, R472, 400, 1500))[0]
    created = (await dummy_api.post("/alerts", json=body(stop_id, seq))).json()
    probes = [
        f"/alerts?device_id={DEVICE}",
        f"/alerts/{created['id']}?device_id={DEVICE}",
        "/stops?q=%EA%B0%95%EB%82%A8%EC%97%AD",
        "/routes?q=47",
        f"/routes/{R472}",
    ]
    for path in probes:
        response = await dummy_api.get(path, headers=GZ)
        assert DEVICE not in response.text
        assert DEVICE[8:] not in response.text
    search = await dummy_api.get("/routes?q=4", headers=GZ)
    assert all(r["name"] != "4" for r in search.json())  # results, not the query, are returned
