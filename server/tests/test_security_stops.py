"""Verification stage, stop lookup round: /stops and /stops/{id}/arrivals (06 SEC-25~27).

Added by the test agent. Known deviations are `xfail(strict=True)` with the finding id of
docs/07_검증결과.md §10 (F-B11, F-B12); they turn red once fixed — then drop the marker.
"""

import json
import re
from datetime import datetime
from pathlib import Path

import httpx
import pytest
import respx

from app.clock import KST, FixedClock
from app.config import Mode, Settings
from app.main import create_app
from tests.test_security_validation import assert_envelope

NIGHT = datetime(2026, 12, 3, 23, 33, tzinfo=KST)
HIDDEN = {"990000011", "990000012", "990000013"}
FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"
UPSTREAM = "http://ws.bus.go.kr/api/rest/stationinfo/getStationByUid"


@pytest.fixture
async def night_api():
    app = create_app(Settings(mode=Mode.DUMMY, alert_tick_s=0), clock=FixedClock(NIGHT))
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, raise_app_exceptions=False), base_url="http://t"
        ) as api,
    ):
        yield app, api


# --- SEC-25 stop search input -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("q", "message"),
    [
        ("９００１", "q: invalid characters"),  # full-width digits
        ("강　남", "q: invalid characters"),
        ("강 남", "q: invalid characters"),
        ("강남역;", "q: invalid characters"),
        ("강-남", "q: invalid characters"),
        ("강남\n역", "q: invalid characters"),
        ("<script>", "q: invalid characters"),
        ("' OR 1=1", "q: invalid characters"),
        ("\U0001f68c", "q: invalid characters"),
        ("가" * 21, "q: invalid characters"),
        ("   ", "q: invalid characters"),
        ("a" * 41, "q: invalid length"),
        ("", "q: invalid length"),
        ("9000", "q: stop number must be 5 digits"),
        ("900011", "q: stop number must be 5 digits"),
        ("472", "q: stop number must be 5 digits"),
        ("9 0 0 0", "q: stop number must be 5 digits"),
        ("역", "q: too short"),
        ("a", "q: too short"),
    ],
)
async def test_stop_query_rejected_without_echo__SEC25(night_api, q, message):
    _, api = night_api
    response = await api.get("/stops", params={"q": q})
    assert response.status_code == 422
    assert assert_envelope(response) == {"code": "VALIDATION_ERROR", "message": message}
    if q.strip():
        assert q.strip() not in response.json()["message"]


# Leading/trailing Unicode spaces (\u3000, \u00a0) are trimmed like in the app (JS trim()); inside
# the query only the half-width space is allowed.
@pytest.mark.parametrize(
    "q",
    [
        "90001",
        "9 0 0 0 1",
        " 90001 ",
        "\t강남역\n",
        "90001\u3000",
        "\u00a0강남역",
        "ㄱㄴ",
        "ab",
        "서울 역",
    ],
)
async def test_stop_query_accepted__SEC25(night_api, q):
    _, api = night_api
    assert (await api.get("/stops", params={"q": q})).status_code == 200


async def test_search_results_are_capped_and_hide_error_routes__SEC25(night_api):
    _, api = night_api
    for q in ["역", "90", "정류장", "공덕역", "서울역", "강남역", "광화문", "종로", "앞", "입구"]:
        response = await api.get("/stops", params={"q": q})
        if response.status_code != 200:
            continue
        stops = response.json()
        assert len(stops) <= 30
        for s in stops:
            assert s["id"] not in {"991000998", "991000999"}
            assert s["routes"] is None or len(s["routes"]) <= 5
            assert not HIDDEN & {r["id"] for r in s["routes"] or []}


# --- SEC-27 board id and ars_id hint ------------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "message"),
    [
        ("/stops/abc/arrivals", "stop_id: invalid format"),
        ("/stops/%EF%BC%99%EF%BC%99/arrivals", "stop_id: invalid format"),
        ("/stops/1234567890123/arrivals", "stop_id: invalid format"),
        ("/stops/991000001%0A/arrivals", "stop_id: invalid format"),
        ("/stops/991000001/arrivals?ars_id=9000", "ars_id: invalid format"),
        ("/stops/991000001/arrivals?ars_id=900011", "ars_id: invalid format"),
        (
            "/stops/991000001/arrivals?ars_id=%EF%BC%99%EF%BC%90%EF%BC%90%EF%BC%90%EF%BC%91",
            "ars_id: invalid format",
        ),
        ("/stops/991000001/arrivals?ars_id=90001%0A", "ars_id: invalid format"),
        ("/stops/991000001/arrivals?ars_id=", "ars_id: invalid format"),
        ("/stops/991000001/arrivals?ars_id=9000a", "ars_id: invalid format"),
    ],
)
async def test_board_params_rejected__SEC27(night_api, path, message):
    _, api = night_api
    response = await api.get(path)
    assert response.status_code == 422
    assert assert_envelope(response)["message"] == message


async def test_board_hint_never_changes_the_answer_in_dummy__SEC27(night_api):
    _, api = night_api
    bodies = {
        (await api.get("/stops/991000001/arrivals", params=p)).text
        for p in ({}, {"ars_id": "90001"}, {"ars_id": "12345"})
    }
    assert len(bodies) == 1


@pytest.mark.parametrize(
    ("stop_id", "status", "code"),
    [
        ("991000777", 404, "NOT_FOUND"),
        ("991000998", 502, "UPSTREAM_UNAVAILABLE"),
        ("991000999", 503, "UPSTREAM_QUOTA"),
    ],
)
async def test_board_error_stops_use_the_envelope__SEC27(night_api, stop_id, status, code):
    _, api = night_api
    response = await api.get(f"/stops/{stop_id}/arrivals")
    assert response.status_code == status
    body = assert_envelope(response)
    assert body["code"] == code
    assert stop_id not in body["message"]
    assert response.headers["x-content-type-options"] == "nosniff"


async def test_partial_failure_rows_and_no_route_stop__SEC27(night_api):
    _, api = night_api
    partial = (await api.get("/stops/991000022/arrivals")).json()
    statuses = {(r["route"]["name"], r["status"], r["error_code"]) for r in partial["rows"]}
    assert ("E01", "error", "UPSTREAM_UNAVAILABLE") in statuses
    assert any(s == "ok" for _, s, _ in statuses)
    assert len(partial["rows"]) <= 80
    empty = await api.get("/stops/991000900/arrivals")
    assert (empty.status_code, empty.json()["rows"], empty.json()["stop"]["route_count"]) == (
        200,
        [],
        0,
    )


async def test_board_methods__SEC27(night_api):
    _, api = night_api
    for method in ("POST", "PUT", "DELETE", "PATCH"):
        response = await api.request(method, "/stops/991000001/arrivals")
        assert response.status_code == 405
        assert response.headers["allow"] == "GET"
    assert (await api.post("/stops")).headers["allow"] == "GET"


# --- SEC-26 abuse: request volume -----------------------------------------------------------------


@pytest.mark.xfail(
    strict=True,
    reason="F-B11 (낮음): every distinct valid stop query (and route query) is cached for 24 h "
    "with no size cap; TtlCache only prunes expired entries, so distinct queries grow memory",
)
async def test_search_cache_has_a_size_cap__SEC26(night_api):
    app, api = night_api
    for i in range(1500):
        await api.get("/stops", params={"q": f"{10000 + i}"})
    assert len(app.state.bus_service._cache) <= 1100


def recorded_uid_body() -> str:
    data = json.loads((FIXTURES / "stationinfo__getStationByUid__arsId-23813.json").read_text())
    return data["body"]


async def live_app():
    http = httpx.AsyncClient()
    app = create_app(
        Settings(mode=Mode.LIVE, service_key="TESTKEY-DO-NOT-LOG", alert_tick_s=0), http=http
    )
    return app, http


@respx.mock
async def test_board_upstream_calls_are_shared_per_slot__SEC26():
    """Right hint: 10 requests in one slot → one upstream call (NFR-19)."""
    route = respx.get(url__startswith=UPSTREAM).mock(
        return_value=httpx.Response(200, text=recorded_uid_body())
    )
    app, http = await live_app()
    async with (
        http,
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        for _ in range(10):
            r = await api.get("/stops/122000606/arrivals", params={"ars_id": "23813"})
            assert r.status_code == 200
    assert route.call_count == 1


@pytest.mark.xfail(
    strict=True,
    reason="F-B12 (중간, live 전환 전): a hint that points at another stop answers 404, which is "
    "not cached, so repeating one request spends one upstream getStationByUid call each time "
    "(the same daily quota the boards and ARS search use)",
)
@respx.mock
async def test_wrong_hint_does_not_spend_quota_on_every_request__SEC26():
    route = respx.get(url__startswith=UPSTREAM).mock(
        return_value=httpx.Response(200, text=recorded_uid_body())
    )
    app, http = await live_app()
    async with (
        http,
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        for _ in range(10):
            r = await api.get("/stops/100000001/arrivals", params={"ars_id": "23813"})
            assert r.status_code == 404
    assert route.call_count <= 1


@respx.mock
async def test_live_board_logs_and_errors_carry_no_key__SEC26(caplog):
    respx.get(url__startswith=UPSTREAM).mock(
        return_value=httpx.Response(500, text="echo serviceKey=TESTKEY-DO-NOT-LOG")
    )
    caplog.set_level("DEBUG")
    app, http = await live_app()
    async with (
        http,
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        r = await api.get("/stops/122000606/arrivals", params={"ars_id": "23813"})
        s = await api.get("/stops", params={"q": "23813"})
    for response in (r, s):
        assert response.status_code >= 500
        assert "TESTKEY" not in response.text
    assert "TESTKEY-DO-NOT-LOG" not in caplog.text
    assert re.search(r"serviceKey=TESTKEY", caplog.text) is None
