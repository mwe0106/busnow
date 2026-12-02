from tests.conftest import ROUTE_ID, STOP_IDS


async def test_search_puts_exact_match_first(api):
    response = await api.get("/routes", params={"q": "472"})
    assert response.status_code == 200
    names = [r["name"] for r in response.json()]
    assert names == ["472", "4720"]
    first = response.json()[0]
    assert first["type"] == "trunk"
    assert first["first_bus_time"] == "04:00"
    assert first["interval_min"] == 6


async def test_search_no_result_is_empty_list(api):
    response = await api.get("/routes", params={"q": "없는노선"})
    assert response.status_code == 200
    assert response.json() == []


async def test_route_detail_orders_stops_and_marks_turning_point(api):
    response = await api.get(f"/routes/{ROUTE_ID}")
    assert response.status_code == 200
    body = response.json()
    assert body["route"]["name"] == "472"
    assert [s["seq"] for s in body["stops"]] == [1, 2, 3, 4]
    assert [s["is_turning_point"] for s in body["stops"]] == [False, False, True, False]
    assert body["stops"][0]["position"] == {"lat": 37.5, "lng": 127.0}


async def test_unknown_route_is_404(api):
    response = await api.get("/routes/999")
    assert response.status_code == 404
    assert response.json()["code"] == "NOT_FOUND"


async def test_path_is_ordered_by_point_number(api):
    response = await api.get(f"/routes/{ROUTE_ID}/path")
    assert [p["lat"] for p in response.json()["points"]] == [37.5, 37.51]


async def test_buses_are_normalized(api):
    response = await api.get(f"/routes/{ROUTE_ID}/buses")
    assert response.status_code == 200
    buses = response.json()["buses"]
    assert [b["vehicle_id"] for b in buses] == ["222", "111"]  # sorted by stop_seq
    at_stop, running = buses
    assert at_stop["at_stop"] is True and at_stop["position"] is None  # (0,0) rejected
    assert at_stop["is_last_bus"] is True
    assert running["low_floor"] is True
    assert running["congestion"] == "normal"


async def test_arrivals(api):
    response = await api.get(f"/routes/{ROUTE_ID}/stops/{STOP_IDS[3]}/arrivals", params={"seq": 4})
    assert response.status_code == 200
    body = response.json()
    assert body["first"]["eta_seconds"] == 192
    assert body["first"]["stops_away"] == 2
    assert body["second"]["eta_seconds"] == 0
    assert body["second"]["is_last_bus"] is True
    # Fields added in 0.2.0 fall back to defaults when upstream does not send them.
    assert body["first"]["vehicle_id"] is None
    assert body["first"]["congestion"] == "unknown"
    assert body["first"]["low_floor"] is False
    assert body["service_status"] == "running"


async def test_replay_miss_is_503(api):
    response = await api.get("/routes/123/buses")
    assert response.status_code == 503
    assert response.json()["code"] == "REPLAY_MISS"


async def test_route_id_must_be_numeric(api):
    response = await api.get("/routes/abc/buses")
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


async def test_health_reports_mode(api):
    body = (await api.get("/health")).json()
    assert body["mode"] == "replay"
    assert body["daily_quota_per_operation"] == 1000
    assert body["server_time"].endswith("+09:00")


async def test_buses_report_service_status(api):
    body = (await api.get(f"/routes/{ROUTE_ID}/buses")).json()
    assert body["service_status"] == "running"
    assert body["fetched_at"].endswith("+09:00")
