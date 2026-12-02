"""Replay the committed real recordings (server/fixtures/) through the API."""

import httpx

from app.config import Mode, Settings
from app.main import create_app


async def test_real_route_search_recording():
    app = create_app(Settings(mode=Mode.REPLAY))  # default fixture_dir = server/fixtures
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as api,
    ):
        response = await api.get("/routes", params={"q": "472"})
    assert response.status_code == 200
    route = response.json()[0]
    assert route["id"] == "100100075"
    assert route["name"] == "472"
    assert route["type"] == "trunk"
    assert route["first_bus_time"] == "04:10"
    assert route["interval_min"] == 9
