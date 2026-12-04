"""Error envelope, input validation, body limit, latency injection, log safety."""

import logging

import httpx
import pytest
import respx

from app.config import Mode, Settings
from app.errors import ApiError, UpstreamUnavailable
from app.log_safety import RedactingFilter, mask_secrets
from app.main import create_app
from app.seoulbus.client import SeoulBusClient
from tests.conftest import DEVICE

# --- {code, message} everywhere --------------------------------------------------------------


@pytest.mark.parametrize(
    ("q", "message"),
    [
        ("47!", "q: invalid characters"),
        ("   ", "q: invalid characters"),
        ("<script>", "q: invalid characters"),
        ("1" * 21, "q: invalid length"),
        ("", "q: invalid length"),
        ("４７", "q: invalid characters"),  # full-width digits
    ],
)
async def test_search_query_validation(dummy_api, q, message):
    response = await dummy_api.get("/routes", params={"q": q})
    assert response.status_code == 422
    assert response.json() == {"code": "VALIDATION_ERROR", "message": message}


async def test_search_query_required(dummy_api):
    response = await dummy_api.get("/routes")
    assert response.json() == {"code": "VALIDATION_ERROR", "message": "q: required"}


@pytest.mark.parametrize("q", ["472", "N47", "강남01", "ㄱ", "a-b", "가"])
async def test_search_query_allowed(dummy_api, q):
    assert (await dummy_api.get("/routes", params={"q": q})).status_code == 200


@pytest.mark.parametrize(
    "path",
    [
        "/routes/abc",
        "/routes/1234567890123",
        "/routes/%EF%BC%99%EF%BC%99",  # full-width digits
        "/routes/990000001/stops/991000014/arrivals?seq=0",
        "/routes/990000001/stops/991000014/arrivals?seq=501",
        "/routes/990000001/stops/991000014/arrivals?seq=abc",
        "/routes/990000001/stops/991000014/arrivals",
    ],
)
async def test_path_and_query_validation(dummy_api, path):
    response = await dummy_api.get(path)
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "VALIDATION_ERROR"
    assert set(body) == {"code", "message"}


async def test_unknown_path_is_not_found(dummy_api):
    response = await dummy_api.get("/nope")
    assert response.status_code == 404
    assert response.json() == {"code": "NOT_FOUND", "message": "path not found"}


async def test_method_not_allowed(dummy_api):
    response = await dummy_api.delete("/routes")
    assert response.status_code == 405
    assert response.json() == {"code": "METHOD_NOT_ALLOWED", "message": "method not allowed"}


async def test_unhandled_error_is_fixed_500(dummy_app, dummy_api, monkeypatch):
    async def boom(_query):
        raise RuntimeError("secret internals /srv/app.py")

    monkeypatch.setattr(dummy_app.state.bus_service.source, "search_routes", boom)
    response = await dummy_api.get("/routes", params={"q": "472"})
    assert response.status_code == 500
    assert response.json() == {"code": "INTERNAL", "message": "internal error"}


async def test_invalid_json_body(dummy_api):
    response = await dummy_api.post(
        "/alerts", content=b"{not json", headers={"content-type": "application/json"}
    )
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


async def test_non_object_body(dummy_api):
    response = await dummy_api.post("/alerts", json=[1, 2])
    assert response.status_code == 422


# --- body size limit (actual bytes) ----------------------------------------------------------


async def test_body_at_limit_passes_size_check(dummy_api):
    payload = b'{"pad":"' + b"x" * (1024 - 10) + b'"}'
    assert len(payload) == 1024
    response = await dummy_api.post(
        "/alerts", content=payload, headers={"content-type": "application/json"}
    )
    assert response.status_code == 422  # reached validation: not too large


async def test_chunked_body_over_limit_is_413(dummy_api):
    async def chunks():
        for _ in range(5):
            yield b"x" * 300

    response = await dummy_api.post(
        "/alerts", content=chunks(), headers={"content-type": "application/json"}
    )
    assert "content-length" not in response.request.headers
    assert response.status_code == 413
    assert response.json()["code"] == "PAYLOAD_TOO_LARGE"


async def test_lying_content_length_is_still_caught(dummy_app):
    """Content-Length claims 10 bytes; the actual body is larger."""
    sent: list[dict] = []
    body = b"x" * 2000

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/alerts",
        "raw_path": b"/alerts",
        "query_string": b"",
        "root_path": "",
        "headers": [(b"content-type", b"application/json"), (b"content-length", b"10")],
        "server": ("test", 80),
        "client": ("test", 1),
        "state": {},
    }
    await dummy_app(scope, receive, send)
    assert sent[0]["status"] == 413


# --- dummy latency ---------------------------------------------------------------------------


def test_latency_settings_are_clamped():
    settings = Settings(mode=Mode.DUMMY, dummy_warmup_s=500, dummy_delay_ms=-5)
    assert settings.dummy_warmup_s == 120
    assert settings.dummy_delay_ms == 0
    assert Settings(dummy_delay_ms=99_999).dummy_delay_ms == 10_000


async def latency_app(clock, **settings):
    slept: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        slept.append(seconds)

    app = create_app(
        Settings(mode=Mode.DUMMY, alert_tick_s=0, **settings), clock=clock, sleep=fake_sleep
    )
    return app, slept


async def test_warmup_delays_every_response_by_remaining_time(clock):
    app, slept = await latency_app(clock, dummy_warmup_s=40, dummy_delay_ms=250)
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        assert (await api.get("/health")).status_code == 200
        assert (await api.get("/nope")).status_code == 404
    assert len(slept) == 2
    for seconds in slept:
        assert 40.0 < seconds <= 40.25 + 0.001


async def test_no_latency_without_settings_or_outside_dummy(clock):
    app, slept = await latency_app(clock)
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        await api.get("/health")
    assert slept == []


# --- log safety ------------------------------------------------------------------------------


def test_mask_secrets():
    line = f'GET /alerts?device_id={DEVICE}&x=1 serviceKey=abc%2Bdef "HTTP/1.1"'
    masked = mask_secrets(line)
    assert DEVICE not in masked
    assert "device_id=5f0c2a8e...&x=1" in masked
    assert "abc%2Bdef" not in masked and "serviceKey=[redacted]" in masked


def test_access_log_filter_masks_device_id():
    record = logging.LogRecord(
        "uvicorn.access", logging.INFO, __file__, 1, '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:5000", "GET", f"/alerts?device_id={DEVICE}", "1.1", 200), None,
    )  # fmt: skip
    RedactingFilter().filter(record)
    assert DEVICE not in record.getMessage()
    assert "device_id=5f0c2a8e..." in record.getMessage()


def test_filters_installed_on_uvicorn_and_httpx_loggers(dummy_app):
    for name in ("uvicorn.access", "httpx"):
        assert any(isinstance(f, RedactingFilter) for f in logging.getLogger(name).filters)


# --- service key never leaks -----------------------------------------------------------------

KEY = "TESTKEY-DO-NOT-LOG+/="
URL = "http://ws.bus.go.kr/api/rest/busRouteInfo/getBusRouteList"


@respx.mock
async def test_upstream_error_message_does_not_carry_key(caplog):
    echoed = f'{{"message": "bad key serviceKey={KEY} TESTKEY-DO-NOT-LOG%2B%2F%3D"}}'
    respx.get(url__startswith=URL).mock(return_value=httpx.Response(500, text=echoed))
    caplog.set_level(logging.DEBUG)
    async with httpx.AsyncClient() as http:
        client = SeoulBusClient(Settings(mode=Mode.LIVE, service_key=KEY), http)
        with pytest.raises(ApiError) as raised:
            await client.items("busRouteInfo/getBusRouteList", strSrch="472")
    assert "TESTKEY-DO-NOT-LOG" not in raised.value.message
    assert "[redacted]" in raised.value.message
    assert "TESTKEY-DO-NOT-LOG" not in caplog.text


@respx.mock
async def test_network_error_does_not_chain_url():
    respx.get(url__startswith=URL).mock(side_effect=httpx.ConnectError("boom"))
    async with httpx.AsyncClient() as http:
        client = SeoulBusClient(Settings(mode=Mode.LIVE, service_key=KEY), http)
        with pytest.raises(UpstreamUnavailable) as raised:
            await client.items("busRouteInfo/getBusRouteList", strSrch="472")
    assert raised.value.__cause__ is None
    assert "TESTKEY" not in raised.value.message and "serviceKey" not in raised.value.message


@respx.mock
async def test_live_api_error_response_and_logs_have_no_key(caplog):
    respx.get(url__startswith="http://ws.bus.go.kr").mock(
        return_value=httpx.Response(502, text=f"upstream echoed serviceKey={KEY}")
    )
    caplog.set_level(logging.DEBUG)
    async with httpx.AsyncClient() as http:
        app = create_app(Settings(mode=Mode.LIVE, service_key=KEY, alert_tick_s=0), http=http)
        transport = httpx.ASGITransport(app=app)
        async with (
            app.router.lifespan_context(app),
            httpx.AsyncClient(transport=transport, base_url="http://t") as api,
        ):
            response = await api.get("/routes", params={"q": "472"})
    assert response.status_code == 502
    assert "TESTKEY" not in response.text
    assert "TESTKEY" not in caplog.text
