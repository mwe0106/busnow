"""Backend fixes for the first verification round (docs/07 F-B01 ~ F-B10, 04 §11)."""

import io
import logging

import httpx
import pytest

from app.config import Mode, Settings
from app.log_safety import RedactingFilter, configure_app_logging, mask_secrets
from app.main import create_app
from tests.conftest import DEVICE
from tests.test_alerts import R472, body, stops_with_eta

STOP = "991000014"  # seq 10 of 472
HINT = DEVICE[:8]


# --- F-B01 cancelled alerts per device ---------------------------------------------------------


async def test_cancelled_alerts_are_trimmed_per_device__F_B01(clock):
    settings = Settings(mode=Mode.DUMMY, alert_tick_s=0, alert_max_stored=100)
    app = create_app(settings, clock=clock)
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        stops = await stops_with_eta(app, R472, 400, 7200)
        ids = []
        for i in range(12):
            stop_id, seq, _ = stops[i % len(stops)]
            created = await api.post("/alerts", json=body(stop_id, seq))
            assert created.status_code == 201, created.text
            ids.append(created.json()["id"])
            clock.advance(1)
            await api.delete(f"/alerts/{ids[-1]}", params={"device_id": DEVICE})
        store = app.state.alert_service.store
        assert len(store) == settings.alert_max_active_per_device
        oldest = await api.get(f"/alerts/{ids[0]}", params={"device_id": DEVICE})
        assert oldest.json() == {"code": "NOT_FOUND", "message": "alert not found"}
        newest = await api.get(f"/alerts/{ids[-1]}", params={"device_id": DEVICE})
        assert newest.json()["status"] == "cancelled"


# --- F-B02 / F-B07 / F-B10 logs ----------------------------------------------------------------


@pytest.mark.parametrize(
    "key", ["device%5Fid", "device%5fid", "DEVICE_ID", "Device_Id", "%64evice_id", "device_i%64"]
)
def test_mask_catches_encoded_and_cased_keys__F_B02(key):
    masked = mask_secrets(f"/alerts?x=1&{key}={DEVICE}&y=2")
    assert DEVICE not in masked
    assert f"{key}={HINT}..." in masked
    assert masked.endswith("&y=2")


def test_mask_leaves_other_pairs_alone__F_B02():
    line = f"/alerts/{DEVICE}?route_id=990000001&seq=10"
    assert mask_secrets(line) == line  # alert ids in paths are not device ids


def test_mask_service_key_variants():
    for key in ("serviceKey", "SERVICEKEY", "service%4Bey"):
        masked = mask_secrets(f"http://h/api?{key}=SECRET%2B1&busRouteId=1")
        assert "SECRET" not in masked and "[redacted]" in masked


def test_exception_traceback_is_masked__F_B07():
    try:
        raise RuntimeError(f"GET /alerts?device_id={DEVICE}")
    except RuntimeError:
        record = logging.getLogger("busnow.errors").makeRecord(
            "busnow.errors", logging.ERROR, __file__, 1, "unhandled error", (), _exc_info()
        )
    RedactingFilter().filter(record)
    text = logging.Formatter().format(record)
    assert DEVICE not in text
    assert f"device_id={HINT}..." in text


def _exc_info():
    import sys

    return sys.exc_info()


async def test_app_logger_messages_are_masked__F_B07(dummy_app, caplog):
    caplog.set_level(logging.INFO)
    logging.getLogger("busnow.alerts").warning("debug dump device_id=%s", DEVICE)
    assert DEVICE not in caplog.text
    assert f"device_id={HINT}..." in caplog.text


@pytest.fixture
def bare_root():
    """A throwaway app logger; tests empty the root handlers to mimic uvicorn's defaults."""
    name = "busnow-logtest"
    yield name
    logger = logging.getLogger(name)
    logger.handlers.clear()
    logger.setLevel(logging.NOTSET)


def test_app_logging_gets_a_masked_handler_without_root_config__F_B10(bare_root, monkeypatch):
    monkeypatch.setattr(logging.getLogger(), "handlers", [])  # pytest adds its own per phase
    configure_app_logging("info", name=bare_root)
    configure_app_logging("INFO", name=bare_root)  # idempotent
    logger = logging.getLogger(bare_root)
    assert logger.level == logging.INFO
    assert len(logger.handlers) == 1
    stream = io.StringIO()
    logger.handlers[0].setStream(stream)
    logger.getChild("alerts").info("alert triggered device_id=%s", DEVICE)
    output = stream.getvalue()
    assert "INFO:" in output and f"{bare_root}.alerts" in output
    assert "alert triggered" in output and DEVICE not in output


def test_app_logging_defers_to_configured_root__F_B10(bare_root, monkeypatch):
    monkeypatch.setattr(logging.getLogger(), "handlers", [])
    configure_app_logging("INFO", name=bare_root)
    assert len(logging.getLogger(bare_root).handlers) == 1
    monkeypatch.setattr(logging.getLogger(), "handlers", [logging.NullHandler()])
    configure_app_logging("WARNING", name=bare_root)
    logger = logging.getLogger(bare_root)
    assert logger.handlers == [] and logger.level == logging.WARNING


def test_log_level_setting__F_B10(monkeypatch):
    monkeypatch.setenv("BUSNOW_LOG_LEVEL", "debug")
    assert Settings().log_level == "DEBUG"
    assert Settings(_env_file=None).log_level == "DEBUG"
    monkeypatch.delenv("BUSNOW_LOG_LEVEL")
    assert Settings(_env_file=None).log_level == "INFO"


def test_create_app_sets_busnow_level__F_B10():
    create_app(Settings(mode=Mode.DUMMY, alert_tick_s=0, log_level="WARNING"))
    assert logging.getLogger("busnow").level == logging.WARNING
    create_app(Settings(mode=Mode.DUMMY, alert_tick_s=0))
    assert logging.getLogger("busnow").level == logging.INFO


# --- F-B03 trailing slash ----------------------------------------------------------------------


@pytest.mark.parametrize(("method", "path"), [("GET", "/routes/"), ("POST", "/alerts/")])
async def test_trailing_slash_is_404_without_location__F_B03(dummy_api, method, path):
    response = await dummy_api.request(method, path, headers={"host": "evil.example"})
    assert response.status_code == 404
    assert response.json() == {"code": "NOT_FOUND", "message": "path not found"}
    assert "location" not in response.headers


# --- F-B05 fixed 404 messages ------------------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "message"),
    [
        ("/routes/990000099", "route not found"),
        ("/routes/990000099/path", "route not found"),
        (f"/routes/{R472}/stops/{STOP}/arrivals?seq=11", "stop not found on route"),
        (f"/alerts/{DEVICE}?device_id={DEVICE}", "alert not found"),
    ],
)
async def test_not_found_messages_are_fixed__F_B05(dummy_api, path, message):
    response = await dummy_api.get(path)
    assert response.json() == {"code": "NOT_FOUND", "message": message}


async def test_alert_wrong_stop_message_is_fixed__F_B05(dummy_api):
    response = await dummy_api.post("/alerts", json=body(STOP, 11))
    assert response.json() == {"code": "NOT_FOUND", "message": "stop not found on route"}


# --- F-B06 seq ---------------------------------------------------------------------------------


@pytest.mark.parametrize("seq", ["10", "010"])
async def test_seq_plain_digits_accepted__F_B06(dummy_api, seq):
    response = await dummy_api.get(f"/routes/{R472}/stops/{STOP}/arrivals?seq={seq}")
    assert response.status_code == 200
    assert response.json()["stop_seq"] == 10


@pytest.mark.parametrize(
    ("seq", "message"),
    [
        ("1_0", "seq: must be an integer"),
        ("%2B10", "seq: must be an integer"),
        ("10.0", "seq: must be an integer"),
        ("1000", "seq: must be an integer"),
        ("0", "seq: out of range"),
        ("501", "seq: out of range"),
    ],
)
async def test_seq_messages__F_B06(dummy_api, seq, message):
    response = await dummy_api.get(f"/routes/{R472}/stops/{STOP}/arrivals?seq={seq}")
    assert response.json() == {"code": "VALIDATION_ERROR", "message": message}


# --- F-B08 nosniff -----------------------------------------------------------------------------


async def test_nosniff_on_every_kind_of_response__F_B08(dummy_app, dummy_api):
    async def boom(_query):
        raise RuntimeError("boom")

    responses = [
        await dummy_api.get("/health"),
        await dummy_api.get("/nope"),
        await dummy_api.get("/routes/abc"),
        await dummy_api.put("/health"),
        await dummy_api.post(
            "/alerts", content=b"x" * 4096, headers={"content-type": "application/json"}
        ),
    ]
    dummy_app.state.bus_service.source.search_routes = boom
    responses.append(await dummy_api.get("/routes", params={"q": "9"}))
    assert [r.status_code for r in responses] == [200, 404, 422, 405, 413, 500]
    for response in responses:
        assert response.headers.get_list("x-content-type-options") == ["nosniff"]


# --- F-B09 Allow and HEAD ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "allow"),
    [("/alerts", "GET, POST"), (f"/alerts/{DEVICE}", "DELETE, GET"), ("/health", "GET")],
)
async def test_allow_header_exact__F_B09(dummy_api, path, allow):
    response = await dummy_api.request("PATCH", path)
    assert response.status_code == 405
    assert response.headers["allow"] == allow


@pytest.mark.parametrize("path", ["/health", f"/routes/{R472}"])
async def test_head_is_not_supported_and_allow_says_so__F_B09(dummy_api, path):
    """04 §6-3 decision: no HEAD; Allow lists exactly the supported methods."""
    response = await dummy_api.head(path)
    assert response.status_code == 405
    assert response.headers["allow"] == "GET"
