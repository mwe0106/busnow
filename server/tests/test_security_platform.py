"""Verification stage: logs, methods, CORS, configuration and inventory.

06 SEC-09·SEC-12 (no key / full device id in logs), SEC-16 (methods), SEC-17 (CORS), SEC-18 (debug,
hidden routes, docs exposure). Known deviations are `xfail(strict=True)` with the finding id of
docs/07_검증결과.md.
"""

import logging

import httpx
import pytest

from app.alerts.notifier import LogNotifier
from app.config import Mode, Settings
from app.log_safety import RedactingFilter, mask_secrets
from app.main import create_app
from tests.conftest import DEVICE
from tests.test_alerts import R472, body, stops_with_eta

FAKE_KEY = "TESTKEY-DO-NOT-LOG"


# --- SEC-09 / SEC-12 logs -----------------------------------------------------------------------


async def test_full_flow_logs_have_no_full_device_id_or_key__SEC09_SEC12(clock, caplog):
    """Search → detail → buses → arrivals → register → trigger → list → cancel → 500."""
    caplog.set_level(logging.DEBUG)
    settings = Settings(mode=Mode.DUMMY, alert_tick_s=0, service_key=FAKE_KEY)
    app = create_app(settings, clock=clock, notifier=LogNotifier())
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        await api.get("/routes", params={"q": "47"})
        await api.get(f"/routes/{R472}")
        await api.get(f"/routes/{R472}/buses")
        stop_id, seq, eta = (await stops_with_eta(app, R472, 400, 1500))[0]
        await api.get(f"/routes/{R472}/stops/{stop_id}/arrivals", params={"seq": seq})
        created = (await api.post("/alerts", json=body(stop_id, seq))).json()
        await api.get("/alerts", params={"device_id": DEVICE})
        clock.advance(eta - 120)
        assert await app.state.alert_service.evaluate_alerts(clock.now()) == 1
        await api.get(f"/alerts/{created['id']}", params={"device_id": DEVICE})
        await api.delete(f"/alerts/{created['id']}", params={"device_id": DEVICE})

        async def boom(_query):
            raise RuntimeError(f"internal path /srv/app.py device={DEVICE}")

        app.state.bus_service.source.search_routes = boom
        response = await api.get("/routes", params={"q": "9"})
        assert response.json() == {"code": "INTERNAL", "message": "internal error"}
    assert "alert triggered" in caplog.text  # the notifier did log
    assert "5f0c2a8e" in caplog.text  # with the 8-char hint
    assert FAKE_KEY not in caplog.text
    assert DEVICE not in "\n".join(
        r.getMessage() for r in caplog.records if r.name.startswith("busnow.alerts")
    )


@pytest.mark.xfail(
    strict=True,
    reason="F-B07: an unhandled exception's text is logged verbatim (busnow.errors), so a "
    "device id "
    "inside an exception message reaches the log; no RedactingFilter on busnow.* loggers",
)
async def test_unhandled_error_log_is_redacted__SEC12(dummy_app, dummy_api, caplog):
    caplog.set_level(logging.DEBUG)

    async def boom(_query):
        raise RuntimeError(f"GET /alerts?device_id={DEVICE}")

    dummy_app.state.bus_service.source.search_routes = boom
    await dummy_api.get("/routes", params={"q": "9"})
    assert DEVICE not in caplog.text


def access_record(target: str) -> logging.LogRecord:
    return logging.LogRecord(
        "uvicorn.access", logging.INFO, __file__, 1, '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:5000", "DELETE", target, "1.1", 204), None,
    )  # fmt: skip


@pytest.mark.parametrize(
    "target",
    [
        f"/alerts/{DEVICE}?device_id={DEVICE}",
        f"/alerts?x=1&device_id={DEVICE}&y=2",
        f"/alerts?device_id={DEVICE}#frag",
        f"/alerts?DEVICE_ID=1&device_id={DEVICE}",
    ],
)
def test_access_log_masks_device_id_query__SEC12(target):
    record = access_record(target)
    RedactingFilter().filter(record)
    line = record.getMessage()
    assert f"device_id={DEVICE}" not in line
    assert "device_id=5f0c2a8e..." in line


@pytest.mark.xfail(
    strict=True,
    reason="F-B02: a percent-encoded key (device%5Fid=) is accepted by the API but not "
    "masked in the "
    "access log",
)
def test_access_log_masks_percent_encoded_key__SEC12():
    record = access_record(f"/alerts?device%5Fid={DEVICE}")
    RedactingFilter().filter(record)
    assert DEVICE not in record.getMessage()


async def test_percent_encoded_key_is_accepted_by_the_api(dummy_api):
    """Context for F-B02: the API decodes the key, so the request succeeds."""
    response = await dummy_api.get(f"/alerts?device%5Fid={DEVICE}")
    assert response.status_code == 200


def test_mask_secrets_handles_encoded_service_key__SEC09():
    line = "GET http://ws.bus.go.kr/api?busRouteId=1&ServiceKey=abc%2Bdef%3D%3D&x=1"
    masked = mask_secrets(line)
    assert "abc%2Bdef" not in masked and "[redacted]" in masked


# --- SEC-16 methods -----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "allow"),
    [
        ("PUT", f"/routes/{R472}", "GET"),
        ("PATCH", f"/routes/{R472}", "GET"),
        ("DELETE", f"/routes/{R472}", "GET"),
        ("POST", f"/routes/{R472}/buses", "GET"),
        ("POST", "/health", "GET"),
        ("TRACE", "/health", "GET"),
    ],
)
async def test_method_not_allowed_with_allow_header__SEC16(dummy_api, method, path, allow):
    response = await dummy_api.request(method, path)
    assert response.status_code == 405
    assert response.json() == {"code": "METHOD_NOT_ALLOWED", "message": "method not allowed"}
    assert set(response.headers["allow"].split(", ")) == set(allow.split(", "))


@pytest.mark.parametrize(
    ("method", "path", "allow"),
    [
        ("PUT", f"/alerts/{DEVICE}", "GET, DELETE"),
        ("PATCH", f"/alerts/{DEVICE}", "GET, DELETE"),
        ("PUT", "/alerts", "GET, POST"),
    ],
)
async def test_method_not_allowed_on_shared_paths__SEC16(dummy_api, method, path, allow):
    response = await dummy_api.request(method, path)
    assert response.status_code == 405
    assert response.json()["code"] == "METHOD_NOT_ALLOWED"


@pytest.mark.xfail(
    strict=True,
    reason="F-B09 (낮음): on paths with two routes the Allow header lists only the first route's "
    "method (/alerts → 'POST', /alerts/{id} → 'GET')",
)
@pytest.mark.parametrize(
    ("path", "allow"), [(f"/alerts/{DEVICE}", {"GET", "DELETE"}), ("/alerts", {"GET", "POST"})]
)
async def test_allow_header_lists_every_method__SEC16(dummy_api, path, allow):
    response = await dummy_api.request("PUT", path)
    assert set(response.headers["allow"].split(", ")) == allow


async def test_unknown_paths_are_not_found__SEC16(dummy_api):
    for path in ("/admin", "/alerts/x/y", "/routes/1/stops", "/.env", "/debug"):
        response = await dummy_api.get(path)
        assert response.status_code == 404, path
        assert response.json()["code"] == "NOT_FOUND"


# --- SEC-17 CORS --------------------------------------------------------------------------------


async def test_no_cors_headers_for_foreign_origin__SEC17(dummy_api):
    preflight = await dummy_api.options(
        "/alerts",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "DELETE"},
    )
    simple = await dummy_api.get("/health", headers={"Origin": "https://evil.example"})
    for response in (preflight, simple):
        assert not any(h.lower().startswith("access-control-") for h in response.headers)


# --- SEC-18 configuration and inventory ---------------------------------------------------------


def test_debug_is_off__SEC18(dummy_app):
    assert dummy_app.debug is False


async def test_docs_are_public_as_decided_in_04__SEC18(dummy_api):
    """04 §6-3: /docs, /redoc, /openapi.json stay public (same content as contract/openapi.json)."""
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert (await dummy_api.get(path)).status_code == 200
    spec = (await dummy_api.get("/openapi.json")).text
    assert "serviceKey" not in spec and "/srv/" not in spec and "/home/" not in spec


@pytest.mark.parametrize("q", ["E", "E0", "E01", "e0", "0", "1", "11", "13", "9900", "99", "-"])
async def test_hidden_error_routes_never_listed__SEC18(dummy_api, q):
    response = await dummy_api.get("/routes", params={"q": q})
    assert response.status_code == 200
    ids = {r["id"] for r in response.json()}
    assert not ids & {"990000011", "990000012", "990000013"}


async def test_search_results_capped_at_50__SEC15(dummy_app, dummy_api):
    response = await dummy_api.get("/routes", params={"q": "1"})
    assert len(response.json()) <= 50
    listing = await dummy_api.get("/alerts", params={"device_id": DEVICE})
    assert len(listing.json()["alerts"]) <= 50


@pytest.mark.xfail(
    strict=True, reason="F-B08 (낮음, 권고): X-Content-Type-Options: nosniff is not set"
)
async def test_nosniff_header__SEC18(dummy_api):
    response = await dummy_api.get("/health")
    assert response.headers.get("x-content-type-options") == "nosniff"
