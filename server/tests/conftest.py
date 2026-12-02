"""Synthetic upstream responses shaped like ws.bus.go.kr's JSON output.

Real recorded fixtures (server/fixtures/) come from the record-fixtures workflow. Tests use these
hand-written ones so they do not depend on what a recording happened to capture.
"""

import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import httpx
import pytest

from app.config import Mode, Settings
from app.main import create_app
from app.seoulbus.fixtures import FixtureStore

ROUTE_ID = "100100073"
STOP_IDS = ["101000001", "101000002", "101000003", "101000004"]


def ok(items: Any) -> str:
    header = {"headerCd": "0", "headerMsg": "정상적으로 처리되었습니다.", "itemCount": 0}
    return json.dumps({"msgHeader": header, "msgBody": {"itemList": items}}, ensure_ascii=False)


def empty() -> str:
    header = {"headerCd": "4", "headerMsg": "결과가 없습니다.", "itemCount": 0}
    return json.dumps({"msgHeader": header, "msgBody": {"itemList": None}}, ensure_ascii=False)


ROUTE_ITEM = {
    "busRouteId": ROUTE_ID,
    "busRouteNm": "472",
    "routeType": "3",
    "stStationNm": "개포동",
    "edStationNm": "신촌오거리",
    "firstBusTm": "20261202040000",
    "lastBusTm": "20261202223000",
    "term": "6",
    "trnstnid": STOP_IDS[2],
}

STATIONS = [
    {
        "seq": str(i + 1),
        "station": sid,
        "arsId": f"2300{i}",
        "stationNm": f"정류장{i + 1}",
        "gpsX": f"127.0{i}",
        "gpsY": f"37.5{i}",
        "direction": "신촌오거리",
    }
    for i, sid in enumerate(STOP_IDS)
]

POSITIONS = [
    {
        "vehId": "111",
        "plainNo": "서울74사1234",
        "sectOrd": "3",
        "stopFlag": "0",
        "gpsX": "127.02",
        "gpsY": "37.52",
        "busType": "1",
        "congetion": "4",
        "islastyn": "0",
    },
    {
        "vehId": "222",
        "plainNo": "서울74사5678",
        "sectOrd": "1",
        "stopFlag": "1",
        "gpsX": "0",
        "gpsY": "0",
        "busType": "0",
        "congetion": "0",
        "islastyn": "1",
    },
]

ARRIVAL = {
    "arrmsg1": "3분12초후[2번째 전]",
    "arrmsg2": "곧 도착",
    "plainNo1": "서울74사1234",
    "plainNo2": "서울74사5678",
    "isLast1": "0",
    "isLast2": "1",
}

UPSTREAM: list[tuple[str, dict[str, str], str]] = [
    (
        "busRouteInfo/getBusRouteList",
        {"strSrch": "472"},
        ok(
            [
                {**ROUTE_ITEM, "busRouteId": "100100999", "busRouteNm": "4720"},
                ROUTE_ITEM,
            ]
        ),
    ),
    ("busRouteInfo/getBusRouteList", {"strSrch": "없는노선"}, empty()),
    ("busRouteInfo/getRouteInfoItem", {"busRouteId": ROUTE_ID}, ok(ROUTE_ITEM)),  # single → dict
    ("busRouteInfo/getRouteInfoItem", {"busRouteId": "999"}, empty()),
    ("busRouteInfo/getStaionsByRouteList", {"busRouteId": ROUTE_ID}, ok(list(reversed(STATIONS)))),
    (
        "busRouteInfo/getRoutePathList",
        {"busRouteId": ROUTE_ID},
        ok(
            [
                {"no": "2", "gpsX": "127.01", "gpsY": "37.51"},
                {"no": "1", "gpsX": "127.00", "gpsY": "37.50"},
            ]
        ),
    ),
    ("buspos/getBusPosByRtidList", {"busRouteId": ROUTE_ID}, ok(POSITIONS)),
    (
        "arrive/getArrInfoByRouteList",
        {"stId": STOP_IDS[3], "busRouteId": ROUTE_ID, "ord": "4"},
        ok([ARRIVAL]),
    ),
]


@pytest.fixture
def fixture_dir(tmp_path: Path) -> Path:
    store = FixtureStore(tmp_path)
    for operation, params, body in UPSTREAM:
        store.save(operation, params, 200, body)
    return tmp_path


@pytest.fixture
async def api(fixture_dir: Path) -> AsyncIterator[httpx.AsyncClient]:
    app = create_app(Settings(mode=Mode.REPLAY, fixture_dir=fixture_dir))
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://test") as client,
    ):
        yield client
