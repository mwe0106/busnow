"""Arrival alerts: registration order, transitions, ownership (02_데이터구조 §4-7 ~ §4-10)."""

import asyncio
import json
from datetime import timedelta

import httpx
import pytest

from app.config import Mode, Settings
from app.errors import UpstreamUnavailable
from app.main import create_app
from app.schemas import StopArrivals
from tests.conftest import DEVICE, OTHER_DEVICE, SNAPSHOT, RecordingNotifier

R472 = "990000001"


async def stops_with_eta(app, route_id: str, low: int, high: int) -> list[tuple[str, int, int]]:
    """(stop_id, seq, first eta) for stops whose first bus eta is in (low, high]."""
    source = app.state.bus_service.source
    detail = await source.route_detail(route_id)
    found = []
    for stop in detail.stops:
        arrivals = await source.stop_arrivals(route_id, stop.id, stop.seq)
        eta = arrivals.first.eta_seconds if arrivals.first else None
        if eta is not None and low < eta <= high:
            found.append((stop.id, stop.seq, eta))
    return found


def body(stop_id: str, seq: int, minutes: int = 3, device: str = DEVICE, route: str = R472):
    return {
        "device_id": device,
        "route_id": route,
        "stop_id": stop_id,
        "stop_seq": seq,
        "minutes_before": minutes,
    }


async def register(api, app, minutes: int = 3, device: str = DEVICE):
    stop_id, seq, eta = (await stops_with_eta(app, R472, minutes * 60 + 60, 1500))[0]
    response = await api.post("/alerts", json=body(stop_id, seq, minutes, device))
    assert response.status_code == 201, response.text
    return response.json(), eta


async def test_register_success(dummy_app, dummy_api):
    alert, eta = await register(dummy_api, dummy_app)
    assert alert["status"] == "active"
    assert alert["route_name"] == "472"
    assert alert["last_eta_seconds"] == eta
    assert alert["created_at"] == "2026-12-03T08:10:00+09:00"
    assert alert["expires_at"] == "2026-12-03T08:40:00+09:00"
    assert alert["last_checked_at"] == alert["created_at"]
    assert alert["triggered_at"] is None and alert["cancelled_at"] is None
    assert "device_id" not in alert
    single = await dummy_api.get(f"/alerts/{alert['id']}", params={"device_id": DEVICE})
    assert single.json()["id"] == alert["id"]


async def test_location_header(dummy_app, dummy_api):
    stop_id, seq, _ = (await stops_with_eta(dummy_app, R472, 300, 1500))[0]
    response = await dummy_api.post("/alerts", json=body(stop_id, seq))
    assert response.headers["location"] == f"/alerts/{response.json()['id']}"


@pytest.mark.parametrize(
    "change",
    [
        {"stop_seq": "10"},
        {"stop_seq": 10.0},
        {"minutes_before": True},
        {"minutes_before": 0},
        {"minutes_before": 31},
        {"device_id": "not-a-uuid"},
        {"device_id": "5F0C2A8E-1B7D-4C3E-9A61-2D8F4B7E0C19"},  # upper case
        {"route_id": "９９０"},  # full-width digits
        {"extra": 1},
    ],
)
async def test_schema_violations_are_422(dummy_api, change):
    payload = {**body("991000014", 10), **change}
    response = await dummy_api.post("/alerts", json=payload)
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


async def test_missing_field_names_it(dummy_api):
    payload = body("991000014", 10)
    del payload["minutes_before"]
    response = await dummy_api.post("/alerts", json=payload)
    assert response.json() == {"code": "VALIDATION_ERROR", "message": "minutes_before: required"}


async def test_body_size_checked_before_schema(dummy_api):
    payload = json.dumps({**body("991000014", 10), "pad": "x" * 2000})
    response = await dummy_api.post(
        "/alerts", content=payload, headers={"content-type": "application/json"}
    )
    assert response.status_code == 413
    assert response.json()["code"] == "PAYLOAD_TOO_LARGE"


@pytest.mark.parametrize(
    ("route", "stop_id", "seq", "status", "code"),
    [
        ("990000099", "991000005", 1, 404, "NOT_FOUND"),
        ("990000011", "991999999", 1, 502, "UPSTREAM_UNAVAILABLE"),  # route error before stop
        ("990000012", "991999999", 1, 503, "UPSTREAM_QUOTA"),
        (R472, "991999999", 10, 404, "NOT_FOUND"),  # stop id is not that seq
        (R472, "991000014", 99, 404, "NOT_FOUND"),  # seq beyond the route
    ],
)
async def test_route_and_stop_checks(dummy_api, route, stop_id, seq, status, code):
    response = await dummy_api.post("/alerts", json=body(stop_id, seq, route=route))
    assert response.status_code == status
    assert response.json()["code"] == code


async def test_duplicate_then_limit_then_order(dummy_app, dummy_api):
    stops = await stops_with_eta(dummy_app, R472, 240, 7200)
    assert len(stops) >= 6
    first = await dummy_api.post("/alerts", json=body(stops[0][0], stops[0][1]))
    assert first.status_code == 201
    duplicate = await dummy_api.post("/alerts", json=body(stops[0][0], stops[0][1]))
    assert duplicate.json()["code"] == "ALERT_DUPLICATE"
    for stop_id, seq, _ in stops[1:5]:
        assert (await dummy_api.post("/alerts", json=body(stop_id, seq))).status_code == 201
    over = await dummy_api.post("/alerts", json=body(stops[5][0], stops[5][1]))
    assert (over.status_code, over.json()["code"]) == (409, "ALERT_LIMIT")
    # Limit (step 6) is checked before "not in service" (step 8): suspended route 1711.
    detail = (await dummy_api.get("/routes/990000010")).json()
    stop = detail["stops"][2]
    suspended = await dummy_api.post("/alerts", json=body(stop["id"], 3, route="990000010"))
    assert suspended.json()["code"] == "ALERT_LIMIT"
    # Another device is unaffected.
    other = await dummy_api.post(
        "/alerts", json=body(stops[5][0], stops[5][1], device=OTHER_DEVICE)
    )
    assert other.status_code == 201


async def test_not_in_service(dummy_api):
    detail = (await dummy_api.get("/routes/990000010")).json()
    stop = detail["stops"][2]
    response = await dummy_api.post("/alerts", json=body(stop["id"], 3, route="990000010"))
    assert (response.status_code, response.json()["code"]) == (409, "ALERT_NOT_IN_SERVICE")


async def test_too_soon(dummy_app, dummy_api):
    stop_id, seq, eta = (await stops_with_eta(dummy_app, R472, 0, 1700))[0]
    response = await dummy_api.post("/alerts", json=body(stop_id, seq, minutes=30))
    assert (response.status_code, response.json()["code"]) == (409, "ALERT_TOO_SOON")
    assert response.json()["message"] == f"first bus eta {eta}s <= 1800s"


async def test_capacity(clock, notifier):
    app = create_app(Settings(mode=Mode.DUMMY, alert_tick_s=0, alert_max_stored=1), clock=clock)
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        await register(api, app)
        stop_id, seq, _ = (await stops_with_eta(app, R472, 240, 7200))[-1]
        response = await api.post("/alerts", json=body(stop_id, seq, device=OTHER_DEVICE))
    assert (response.status_code, response.json()["code"]) == (503, "ALERT_CAPACITY")


async def test_flaky_route_registration_fails_in_bad_slot(dummy_app, dummy_api, clock):
    base = (int(SNAPSHOT.timestamp()) // 60) * 60
    clock.set(SNAPSHOT.fromtimestamp(base + 3 * 15 + 1, SNAPSHOT.tzinfo))
    detail = (await dummy_api.get("/routes/990000013")).json()
    stop = detail["stops"][10]
    response = await dummy_api.post("/alerts", json=body(stop["id"], 11, route="990000013"))
    assert (response.status_code, response.json()["code"]) == (502, "UPSTREAM_UNAVAILABLE")


async def test_triggers_once_when_eta_reaches_threshold(dummy_app, dummy_api, clock, notifier):
    alert, eta = await register(dummy_api, dummy_app)
    service = dummy_app.state.alert_service
    assert await service.evaluate_alerts(clock.now()) == 0
    now = clock.advance(eta - 180)  # buses run on schedule, so eta is now 180 s
    assert await service.evaluate_alerts(now) == 1
    record = service.store.get(alert["id"])
    assert record.status.value == "triggered"
    assert record.last_eta_seconds <= 180
    assert notifier.sent == [alert["id"]]
    clock.advance(30)
    assert await service.evaluate_alerts(clock.now()) == 0
    assert notifier.sent == [alert["id"]]  # never twice
    shown = (await dummy_api.get(f"/alerts/{alert['id']}", params={"device_id": DEVICE})).json()
    assert shown["status"] == "triggered"
    assert shown["triggered_at"] == record.to_api().triggered_at


async def test_list_evaluates_immediately(dummy_app, dummy_api, clock, notifier):
    alert, eta = await register(dummy_api, dummy_app)
    clock.advance(eta - 100)
    listed = (await dummy_api.get("/alerts", params={"device_id": DEVICE})).json()
    assert listed["alerts"][0]["status"] == "triggered"
    assert notifier.sent == [alert["id"]]


def stub_arrivals(app, monkeypatch, *, eta: int | None = None, error: bool = False):
    source = app.state.bus_service.source

    async def fake(route_id: str, stop_id: str, seq: int) -> StopArrivals:
        if error:
            raise UpstreamUnavailable("stubbed outage")
        first = None
        if eta is not None:
            first = {"message": "", "eta_seconds": eta, "stops_away": 5, "plate_no": None,
                     "is_last_bus": False}  # fmt: skip
        return StopArrivals.model_validate(
            {
                "route_id": route_id,
                "stop_id": stop_id,
                "stop_seq": seq,
                "fetched_at": "",
                "first": first,
                "second": None,
            }  # fmt: skip
        )

    monkeypatch.setattr(source, "stop_arrivals", fake)


async def test_expires_after_30_minutes(dummy_app, dummy_api, clock, notifier, monkeypatch):
    alert, _ = await register(dummy_api, dummy_app)
    stub_arrivals(dummy_app, monkeypatch, eta=5000)
    service = dummy_app.state.alert_service
    clock.advance(29 * 60 + 59)
    await service.evaluate_alerts(clock.now())
    assert service.store.get(alert["id"]).status.value == "active"
    clock.advance(1)
    await service.evaluate_alerts(clock.now())
    record = service.store.get(alert["id"])
    assert record.status.value == "expired"
    assert record.last_eta_seconds == 5000
    assert notifier.sent == []


async def test_trigger_wins_over_expiry(dummy_app, dummy_api, clock, monkeypatch):
    alert, _ = await register(dummy_api, dummy_app)
    stub_arrivals(dummy_app, monkeypatch, eta=60)
    clock.advance(31 * 60)
    await dummy_app.state.alert_service.evaluate_alerts(clock.now())
    assert dummy_app.state.alert_service.store.get(alert["id"]).status.value == "triggered"


async def test_source_error_keeps_state_until_expiry(dummy_app, dummy_api, clock, monkeypatch):
    alert, eta = await register(dummy_api, dummy_app)
    stub_arrivals(dummy_app, monkeypatch, error=True)
    service = dummy_app.state.alert_service
    clock.advance(60)
    await service.evaluate_alerts(clock.now())
    record = service.store.get(alert["id"])
    assert record.status.value == "active"
    assert record.last_eta_seconds == eta  # untouched
    assert record.to_api().last_checked_at == "2026-12-03T08:10:00+09:00"
    clock.advance(30 * 60)
    await service.evaluate_alerts(clock.now())
    assert record.status.value == "expired"


async def test_no_eta_does_not_trigger(dummy_app, dummy_api, clock, monkeypatch):
    alert, _ = await register(dummy_api, dummy_app)
    stub_arrivals(dummy_app, monkeypatch, eta=None)
    service = dummy_app.state.alert_service
    clock.advance(30)
    await service.evaluate_alerts(clock.now())
    record = service.store.get(alert["id"])
    assert record.status.value == "active" and record.last_eta_seconds is None


async def test_cancel_is_idempotent_and_hidden_from_list(dummy_app, dummy_api, clock):
    alert, _ = await register(dummy_api, dummy_app)
    url = f"/alerts/{alert['id']}"
    clock.advance(10)
    first = await dummy_api.delete(url, params={"device_id": DEVICE})
    assert first.status_code == 204 and first.content == b""
    again = await dummy_api.delete(url, params={"device_id": DEVICE})
    assert again.status_code == 204
    shown = (await dummy_api.get(url, params={"device_id": DEVICE})).json()
    assert shown["status"] == "cancelled"
    assert shown["cancelled_at"] == "2026-12-03T08:10:10+09:00"
    listed = (await dummy_api.get("/alerts", params={"device_id": DEVICE})).json()
    assert listed["alerts"] == []


async def test_triggered_can_be_cancelled(dummy_app, dummy_api, clock):
    alert, eta = await register(dummy_api, dummy_app)
    clock.advance(eta - 100)
    await dummy_app.state.alert_service.evaluate_alerts(clock.now())
    response = await dummy_api.delete(f"/alerts/{alert['id']}", params={"device_id": DEVICE})
    assert response.status_code == 204
    assert dummy_app.state.alert_service.store.get(alert["id"]).status.value == "cancelled"


async def test_other_device_sees_404(dummy_app, dummy_api):
    alert, _ = await register(dummy_api, dummy_app)
    url = f"/alerts/{alert['id']}"
    for method in ("GET", "DELETE"):
        response = await dummy_api.request(method, url, params={"device_id": OTHER_DEVICE})
        assert (response.status_code, response.json()["code"]) == (404, "NOT_FOUND")
    unknown = "0b8e4f6a-3c2d-4e1f-8a7b-9c6d5e4f3a21"
    response = await dummy_api.get(f"/alerts/{unknown}", params={"device_id": DEVICE})
    assert response.status_code == 404
    listed = (await dummy_api.get("/alerts", params={"device_id": OTHER_DEVICE})).json()
    assert listed["alerts"] == []
    assert dummy_app.state.alert_service.store.get(alert["id"]).status.value == "active"


async def test_list_order_hint_and_retention(dummy_app, dummy_api, clock):
    stops = await stops_with_eta(dummy_app, R472, 400, 7200)
    ids = []
    for stop_id, seq, _ in stops[:2]:
        ids.append((await dummy_api.post("/alerts", json=body(stop_id, seq))).json()["id"])
        clock.advance(1)
    listed = (await dummy_api.get("/alerts", params={"device_id": DEVICE})).json()
    assert listed["device_id_hint"] == DEVICE[:8]
    assert [a["id"] for a in listed["alerts"]] == ids[::-1]  # newest first
    # Both end (trigger or expire) within the next hour; 24 h later they are purged.
    clock.advance(3600)
    await dummy_app.state.alert_service.evaluate_alerts(clock.now())
    assert len((await dummy_api.get("/alerts", params={"device_id": DEVICE})).json()["alerts"]) == 2
    clock.advance(timedelta(hours=24).total_seconds())
    listed = (await dummy_api.get("/alerts", params={"device_id": DEVICE})).json()
    assert listed["alerts"] == []
    assert len(dummy_app.state.alert_service.store) == 0


@pytest.mark.parametrize("params", [{}, {"device_id": "abc"}, {"device_id": DEVICE.upper()}])
async def test_list_requires_valid_device_id(dummy_api, params):
    response = await dummy_api.get("/alerts", params=params)
    assert (response.status_code, response.json()["code"]) == (422, "VALIDATION_ERROR")


async def test_alert_id_must_be_uuid(dummy_api):
    response = await dummy_api.get("/alerts/123", params={"device_id": DEVICE})
    assert response.status_code == 422


async def test_background_loop_evaluates(clock):
    notifier = RecordingNotifier()
    app = create_app(Settings(mode=Mode.DUMMY, alert_tick_s=0.01), clock=clock, notifier=notifier)
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        alert, eta = await register(api, app)
        clock.advance(eta - 100)
        for _ in range(100):
            if notifier.sent:
                break
            await asyncio.sleep(0.01)
    assert notifier.sent == [alert["id"]]


async def test_log_notifier_masks_device_id(dummy_settings, clock, caplog):
    app = create_app(dummy_settings, clock=clock)  # default LogNotifier
    transport = httpx.ASGITransport(app=app)
    caplog.set_level("INFO", logger="busnow")
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        alert, eta = await register(api, app)
        clock.advance(eta - 100)
        await app.state.alert_service.evaluate_alerts(clock.now())
    triggered = [r for r in caplog.records if r.name == "busnow.alerts.notifier"]
    assert len(triggered) == 1
    text = triggered[0].getMessage()
    assert alert["id"] in text and "device=5f0c2a8e..." in text
    assert all(DEVICE not in r.getMessage() for r in caplog.records)
