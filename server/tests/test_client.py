import json

import httpx
import pytest
import respx

from app.config import Mode, Settings
from app.errors import UpstreamAuth, UpstreamQuota, UpstreamUnavailable
from app.seoulbus.client import SeoulBusClient, parse_body
from app.seoulbus.fixtures import FixtureStore
from tests.conftest import ROUTE_ITEM, empty, ok

URL = "http://ws.bus.go.kr/api/rest/busRouteInfo/getBusRouteList"


def test_parse_list_single_dict_and_empty():
    assert parse_body(200, ok([{"a": "1"}, {"a": "2"}])) == [{"a": "1"}, {"a": "2"}]
    assert parse_body(200, ok({"a": "1"})) == [{"a": "1"}]
    assert parse_body(200, empty()) == []


def test_parse_xml_body():
    xml = (
        "<ServiceResult><msgHeader><headerCd>0</headerCd><headerMsg>ok</headerMsg></msgHeader>"
        "<msgBody><itemList><busRouteNm>472</busRouteNm></itemList>"
        "<itemList><busRouteNm>4720</busRouteNm></itemList></msgBody></ServiceResult>"
    )
    assert parse_body(200, xml) == [{"busRouteNm": "472"}, {"busRouteNm": "4720"}]


def test_gateway_401_is_auth_error():
    body = json.dumps(
        {"error": "Unauthorized", "message": "유효하지 않은 서비스키입니다", "status": 401}
    )
    with pytest.raises(UpstreamAuth):
        parse_body(401, body)


def test_quota_message_is_quota_error():
    xml = (
        "<OpenAPI_ServiceResponse><cmmMsgHeader>"
        "<returnAuthMsg>LIMITED NUMBER OF SERVICE REQUESTS EXCEEDS ERROR.</returnAuthMsg>"
        "</cmmMsgHeader></OpenAPI_ServiceResponse>"
    )
    with pytest.raises(UpstreamQuota):
        parse_body(200, xml)


def test_unknown_header_code_is_unavailable():
    body = json.dumps({"msgHeader": {"headerCd": "1", "headerMsg": "시스템 에러"}})
    with pytest.raises(UpstreamUnavailable):
        parse_body(200, body)


@pytest.mark.parametrize(
    ("key", "expected_in_url"),
    [
        ("abc+def/ghi==", "serviceKey=abc%2Bdef%2Fghi%3D%3D&"),  # Decoding key: encode once
        ("abc%2Bdef%2Fghi%3D%3D", "serviceKey=abc%2Bdef%2Fghi%3D%3D&"),  # Encoding key: as is
    ],
)
@respx.mock
async def test_service_key_is_encoded_exactly_once(key, expected_in_url):
    route = respx.get(url__startswith=URL).mock(return_value=httpx.Response(200, text=ok([])))
    async with httpx.AsyncClient() as http:
        client = SeoulBusClient(Settings(mode=Mode.LIVE, service_key=key), http)
        await client.items("busRouteInfo/getBusRouteList", strSrch="472")
    sent = str(route.calls.last.request.url)
    assert expected_in_url in sent
    assert "resultType=json" in sent
    assert client.usage.snapshot()["calls"] == {"busRouteInfo/getBusRouteList": 1}


@respx.mock
async def test_record_mode_saves_fixture_without_key(tmp_path):
    respx.get(url__startswith=URL).mock(return_value=httpx.Response(200, text=ok([ROUTE_ITEM])))
    settings = Settings(mode=Mode.RECORD, service_key="secret-key", fixture_dir=tmp_path)
    async with httpx.AsyncClient() as http:
        await SeoulBusClient(settings, http).items("busRouteInfo/getBusRouteList", strSrch="472")
    files = list(tmp_path.iterdir())
    assert len(files) == 1
    assert "secret-key" not in files[0].read_text(encoding="utf-8")
    assert FixtureStore(tmp_path).load("busRouteInfo/getBusRouteList", {"strSrch": "472"})


async def test_missing_key_is_auth_error():
    async with httpx.AsyncClient() as http:
        client = SeoulBusClient(Settings(mode=Mode.LIVE, service_key=""), http)
        with pytest.raises(UpstreamAuth):
            await client.items("busRouteInfo/getBusRouteList", strSrch="472")


@respx.mock
async def test_network_error_is_unavailable():
    respx.get(url__startswith=URL).mock(side_effect=httpx.ConnectTimeout("timeout"))
    async with httpx.AsyncClient() as http:
        client = SeoulBusClient(Settings(mode=Mode.LIVE, service_key="k"), http)
        with pytest.raises(UpstreamUnavailable):
            await client.items("busRouteInfo/getBusRouteList", strSrch="472")
