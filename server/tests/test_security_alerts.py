"""Verification stage: alert body strictness, ownership, exposure and abuse limits.

06 SEC-03 (mass assignment), SEC-04 (size boundary), SEC-10 (BOLA), SEC-11 (device id exposure),
SEC-13 (alert id randomness), SEC-14 (limits). Known deviations are `xfail(strict=True)` with the
finding id of docs/07_검증결과.md.
"""

import asyncio
import json
import re
import uuid
from datetime import timedelta

import httpx
import pytest

from app.config import Mode, Settings
from app.main import create_app
from app.schemas import AlertStatus
from tests.conftest import DEVICE, OTHER_DEVICE
from tests.test_alerts import R472, body, register, stops_with_eta

UUID_V4 = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")


async def app_client(clock, **settings):
    app = create_app(Settings(mode=Mode.DUMMY, alert_tick_s=0, **settings), clock=clock)
    return app, httpx.ASGITransport(app=app)


# --- SEC-03 strict body: the client cannot choose status, id or times ------------------------


@pytest.mark.parametrize(
    "extra",
    [
        {"status": "triggered"},
        {"id": "11111111-1111-4111-8111-111111111111"},
        {"created_at": "2026-12-03T08:00:00+09:00"},
        {"expires_at": "2099-01-01T00:00:00+09:00"},
        {"triggered_at": None},
        {"last_eta_seconds": 0},
        {"route_name": "<b>x</b>"},
        {"device_id_hint": "x"},
    ],
)
async def test_server_owned_fields_are_rejected__SEC03(dummy_app, dummy_api, extra):
    stop_id, seq, _ = (await stops_with_eta(dummy_app, R472, 400, 1500))[0]
    response = await dummy_api.post("/alerts", json={**body(stop_id, seq), **extra})
    assert (response.status_code, response.json()["code"]) == (422, "VALIDATION_ERROR")
    assert response.json()["message"] == f"{next(iter(extra))}: unknown field"
    assert len(dummy_app.state.alert_service.store) == 0


@pytest.mark.parametrize(
    "change",
    [
        {"stop_seq": True},
        {"stop_seq": 0},
        {"stop_seq": 501},
        {"stop_seq": None},
        {"minutes_before": -1},
        {"minutes_before": 3.5},
        {"minutes_before": "3"},
        {"minutes_before": 3.0},
        {"minutes_before": [3]},
        {"minutes_before": {"$gt": 0}},
        {"route_id": 990000001},  # number instead of string
        {"route_id": "990000001\n"},
        {"stop_id": "991000014 "},
        {"device_id": None},
    ],
)
async def test_type_and_range_violations__SEC03(dummy_api, change):
    response = await dummy_api.post("/alerts", json={**body("991000014", 10), **change})
    assert (response.status_code, response.json()["code"]) == (422, "VALIDATION_ERROR")


@pytest.mark.parametrize(
    "raw",
    [
        b"[]",
        b"null",
        b'"string"',
        b"123",
        b"{",
        b'{"device_id":' * 30 + b"1" + b"}" * 30,  # deep nesting under the size limit
    ],
)
async def test_non_object_bodies__SEC03(dummy_api, raw):
    response = await dummy_api.post(
        "/alerts", content=raw, headers={"content-type": "application/json"}
    )
    assert (response.status_code, response.json()["code"]) == (422, "VALIDATION_ERROR")


async def test_text_plain_body_is_422__SEC03(dummy_api):
    """T-A3: a non-JSON content type is answered with 422 (04 chose no 415)."""
    payload = json.dumps(body("991000014", 10))
    response = await dummy_api.post(
        "/alerts", content=payload, headers={"content-type": "text/plain"}
    )
    assert (response.status_code, response.json()["code"]) == (422, "VALIDATION_ERROR")


async def test_repeated_json_key_does_not_bypass_validation__SEC03(dummy_api):
    raw = (
        b'{"device_id":"' + DEVICE.encode() + b'","device_id":"x","route_id":"990000001",'
        b'"stop_id":"991000014","stop_seq":10,"minutes_before":3}'
    )
    response = await dummy_api.post(
        "/alerts", content=raw, headers={"content-type": "application/json"}
    )
    assert response.json() == {"code": "VALIDATION_ERROR", "message": "device_id: invalid format"}


# --- SEC-04 size boundary -----------------------------------------------------------------------


def padded(size: int) -> bytes:
    """A valid alert body padded with an unknown field to exactly `size` bytes."""
    base = json.dumps({**body("991000014", 10), "pad": ""}, separators=(",", ":")).encode()
    fill = size - len(base)
    assert fill >= 0
    return base[:-2] + b"x" * fill + b'"}'


@pytest.mark.parametrize(("size", "status"), [(1024, 422), (1025, 413), (4096, 413)])
async def test_size_boundary_before_validation__SEC04(dummy_api, size, status):
    raw = padded(size)
    assert len(raw) == size
    response = await dummy_api.post(
        "/alerts", content=raw, headers={"content-type": "application/json"}
    )
    assert response.status_code == status
    expected = "PAYLOAD_TOO_LARGE" if status == 413 else "VALIDATION_ERROR"
    assert response.json()["code"] == expected


async def test_large_chunked_body_stops_reading_early__SEC04(dummy_api):
    """10 KB without Content-Length: rejected once the limit is crossed, not after reading all."""
    produced: list[int] = []

    async def chunks():
        for i in range(10):
            produced.append(i)
            yield b"x" * 1024

    response = await dummy_api.post(
        "/alerts", content=chunks(), headers={"content-type": "application/json"}
    )
    assert (response.status_code, response.json()["code"]) == (413, "PAYLOAD_TOO_LARGE")
    assert len(produced) < 10, produced


async def test_oversize_get_body_is_also_limited__SEC04(dummy_api):
    response = await dummy_api.request("GET", "/health", content=b"x" * 5000)
    assert response.status_code == 413


# --- SEC-10 ownership (BOLA) and SEC-11 exposure ----------------------------------------------


async def test_other_device_cannot_read_delete_or_list__SEC10(dummy_app, dummy_api):
    alert, _ = await register(dummy_api, dummy_app)
    path = f"/alerts/{alert['id']}"
    for method in ("GET", "DELETE"):
        response = await dummy_api.request(method, path, params={"device_id": OTHER_DEVICE})
        assert (response.status_code, response.json()["code"]) == (404, "NOT_FOUND")
    listing = (await dummy_api.get("/alerts", params={"device_id": OTHER_DEVICE})).json()
    assert listing["alerts"] == []
    mine = (await dummy_api.get(path, params={"device_id": DEVICE})).json()
    assert mine["status"] == "active"  # B's DELETE changed nothing
    assert dummy_app.state.alert_service.store.get(alert["id"]).cancelled_at is None


async def test_missing_and_foreign_alerts_are_indistinguishable__SEC10(dummy_app, dummy_api):
    alert, _ = await register(dummy_api, dummy_app)
    missing_id = str(uuid.uuid4())
    for method in ("GET", "DELETE"):
        foreign = await dummy_api.request(
            method, f"/alerts/{alert['id']}", params={"device_id": OTHER_DEVICE}
        )
        missing = await dummy_api.request(
            method, f"/alerts/{missing_id}", params={"device_id": OTHER_DEVICE}
        )
        assert foreign.status_code == missing.status_code == 404
        assert foreign.json()["code"] == missing.json()["code"]
        assert foreign.json()["message"].replace(alert["id"], "<id>") == missing.json()[
            "message"
        ].replace(missing_id, "<id>")
        assert set(foreign.headers) == set(missing.headers)


async def test_device_id_never_in_responses__SEC11(dummy_app, dummy_api):
    alert, _ = await register(dummy_api, dummy_app)
    texts = [json.dumps(alert)]
    texts.append((await dummy_api.get(f"/alerts/{alert['id']}", params={"device_id": DEVICE})).text)
    listing = await dummy_api.get("/alerts", params={"device_id": DEVICE})
    texts.append(listing.text)
    texts.append(
        (await dummy_api.get(f"/alerts/{uuid.uuid4()}", params={"device_id": DEVICE})).text
    )
    duplicate = await dummy_api.post(
        "/alerts", json=body(alert["stop_id"], alert["stop_seq"])
    )  # 409
    texts.append(duplicate.text)
    for text in texts:
        assert DEVICE not in text
        assert DEVICE[8:] not in text  # not even the tail
    assert listing.json()["device_id_hint"] == DEVICE[:8]


# --- SEC-13 alert ids -------------------------------------------------------------------------


async def test_alert_ids_are_random_v4__SEC13(clock):
    app, transport = await app_client(clock, alert_max_active_per_device=1000)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        stops = await stops_with_eta(app, R472, 120, 7200)
        ids = []
        for i in range(100):
            device = str(uuid.UUID(int=i + 1, version=4))
            stop_id, seq, _ = stops[i % len(stops)]
            response = await api.post("/alerts", json=body(stop_id, seq, minutes=1, device=device))
            assert response.status_code == 201, response.text
            ids.append(response.json()["id"])
    assert len(set(ids)) == 100
    assert all(UUID_V4.match(i) for i in ids)
    assert len({i[:8] for i in ids}) > 90  # not sequential / time based


# --- SEC-14 abuse limits -----------------------------------------------------------------------


async def test_triggered_and_expired_do_not_count_toward_limit__SEC14(clock):
    app, transport = await app_client(clock, alert_max_active_per_device=2)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        stops = await stops_with_eta(app, R472, 400, 1500)
        a = (await api.post("/alerts", json=body(*stops[0][:2]))).json()
        b = (await api.post("/alerts", json=body(*stops[1][:2]))).json()
        full = await api.post("/alerts", json=body(*stops[2][:2]))
        assert full.json()["code"] == "ALERT_LIMIT"
        store = app.state.alert_service.store
        store.get(a["id"]).status = AlertStatus.TRIGGERED
        store.get(b["id"]).status = AlertStatus.EXPIRED
        again = await api.post("/alerts", json=body(*stops[2][:2]))
        assert again.status_code == 201


async def test_cancel_frees_the_slot_and_allows_same_stop_again__SEC14(dummy_app, dummy_api):
    alert, _ = await register(dummy_api, dummy_app)
    await dummy_api.delete(f"/alerts/{alert['id']}", params={"device_id": DEVICE})
    again = await dummy_api.post("/alerts", json=body(alert["stop_id"], alert["stop_seq"]))
    assert again.status_code == 201


async def test_concurrent_registrations_respect_the_device_limit__SEC14(dummy_app, dummy_api):
    stops = await stops_with_eta(dummy_app, R472, 400, 7200)
    assert len(stops) >= 8
    responses = await asyncio.gather(
        *(dummy_api.post("/alerts", json=body(s, q)) for s, q, _ in stops[:8])
    )
    codes = sorted(r.status_code for r in responses)
    assert codes.count(201) == 5
    assert all(r.json()["code"] == "ALERT_LIMIT" for r in responses if r.status_code == 409)


async def test_concurrent_duplicates_create_one__SEC14(dummy_app, dummy_api):
    stop_id, seq, _ = (await stops_with_eta(dummy_app, R472, 400, 1500))[0]
    responses = await asyncio.gather(
        *(dummy_api.post("/alerts", json=body(stop_id, seq)) for _ in range(5))
    )
    assert sorted(r.status_code for r in responses) == [201, 409, 409, 409, 409]


async def test_retention_purge_frees_capacity__SEC14(clock):
    app, transport = await app_client(clock, alert_max_stored=1)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        alert, _ = await register(api, app)
        await api.delete(f"/alerts/{alert['id']}", params={"device_id": DEVICE})
        stops = await stops_with_eta(app, R472, 400, 7200)
        blocked = await api.post("/alerts", json=body(*stops[-1][:2], device=OTHER_DEVICE))
        assert blocked.json()["code"] == "ALERT_CAPACITY"
        clock.advance(timedelta(hours=24).total_seconds())
        stops = await stops_with_eta(app, R472, 400, 7200)
        freed = await api.post("/alerts", json=body(*stops[-1][:2], device=OTHER_DEVICE))
        assert freed.status_code == 201, freed.text


@pytest.mark.xfail(
    strict=True,
    reason="F-B01: cancelled alerts stay counted for 24 h, so ONE device can fill global capacity "
    "by create→cancel loops (the 5-per-device limit does not bound it)",
)
async def test_one_device_cannot_exhaust_global_capacity__SEC14(clock):
    app, transport = await app_client(clock, alert_max_stored=10)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://t") as api,
    ):
        stops = await stops_with_eta(app, R472, 400, 7200)
        for i in range(10):
            stop_id, seq, _ = stops[i % len(stops)]
            created = await api.post("/alerts", json=body(stop_id, seq))
            assert created.status_code == 201
            await api.delete(f"/alerts/{created.json()['id']}", params={"device_id": DEVICE})
        other = await api.post("/alerts", json=body(*stops[0][:2], device=OTHER_DEVICE))
        assert other.status_code == 201, other.json()
