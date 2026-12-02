"""Verification stage: path/query validation and the error envelope (06 SEC-01, SEC-02, SEC-05).

Added by the test agent. Product code is not changed here; known deviations are `xfail(strict=True)`
and listed in docs/07_검증결과.md (F-xx ids in the reasons).
"""

import re

import pytest

from tests.conftest import DEVICE

R472 = "990000001"
STOP = "991000014"  # seq 10 of 472
LEAK = re.compile(r"Traceback|File \"|/srv/|/home/|\.py\b|serviceKey|BUSNOW_|pydantic|starlette")


def assert_envelope(response) -> dict:
    """Every 4xx/5xx is exactly {code, message}: short, no stack, no paths, no FastAPI `detail`."""
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert set(body) == {"code", "message"}, body
    assert isinstance(body["code"], str) and re.fullmatch(r"[A-Z_0-9]+", body["code"])
    assert len(body["message"]) <= 200
    assert not LEAK.search(response.text), response.text
    return body


# --- SEC-01 path parameters --------------------------------------------------------------------


@pytest.mark.parametrize(
    "route_id",
    [
        "abc",
        "1234567890123",  # 13 digits
        "-1",
        "1.5",
        "0x1F",
        "%EF%BC%91%EF%BC%92%EF%BC%93",  # １２３ full-width
        "%EF%BC%91",  # １
        "%D9%A1%D9%A2",  # Arabic-Indic digits ١٢
        "990000001%0A",  # trailing newline ($ must not match before \n)
        "990000001%20",
        "1'%20OR%20'1'%3D'1",
        "%3Cscript%3E",
        "99000000１",  # mixed ASCII + full-width
    ],
)
async def test_path_route_id_rejected__SEC01(dummy_api, route_id):
    response = await dummy_api.get(f"/routes/{route_id}")
    assert response.status_code == 422
    body = assert_envelope(response)
    assert body == {"code": "VALIDATION_ERROR", "message": "route_id: invalid format"}


@pytest.mark.parametrize("stop_id", ["abc", "%EF%BC%99", "9910000141234", "-5"])
async def test_path_stop_id_rejected__SEC01(dummy_api, stop_id):
    response = await dummy_api.get(f"/routes/{R472}/stops/{stop_id}/arrivals", params={"seq": 10})
    assert response.status_code == 422
    assert assert_envelope(response)["message"] == "stop_id: invalid format"


@pytest.mark.parametrize(
    "alert_id",
    [
        DEVICE.upper(),  # upper-case uuid
        "6ba7b810-9dad-11d1-80b4-00c04fd430c8",  # uuid v1
        "00000000-0000-0000-0000-000000000000",  # nil uuid (not v4)
        DEVICE[:-1],
        DEVICE + "0",
        "%3Cscript%3E",
    ],
)
async def test_path_alert_id_rejected__SEC01(dummy_api, alert_id):
    response = await dummy_api.get(f"/alerts/{alert_id}", params={"device_id": DEVICE})
    assert response.status_code == 422
    assert assert_envelope(response)["message"] == "alert_id: invalid format"


async def test_very_long_path_is_422_not_500__SEC01(dummy_api):
    response = await dummy_api.get("/routes/" + "1" * 9000)
    assert response.status_code == 422
    assert_envelope(response)


@pytest.mark.xfail(
    strict=True,
    reason="F-B03: a trailing slash answers 307 with an empty body and a Location built from Host",
)
async def test_trailing_slash_is_not_found_envelope__SEC01(dummy_api):
    response = await dummy_api.get("/routes/", headers={"host": "evil.example"})
    assert response.status_code == 404
    assert_envelope(response)


# --- SEC-02 query parameters --------------------------------------------------------------------


@pytest.mark.parametrize(
    "q",
    [
        "   ",
        "1" * 21,
        "47\x00",
        "47;",
        "47'",
        "4\t7",  # control character inside the query
        "4\n7",
        "\U0001f68c",  # emoji
        "47%",
        "47*",
        "<b>47</b>",
        "Ｅ",  # full-width latin
    ],
)
async def test_query_q_rejected_without_echo__SEC02(dummy_api, q):
    response = await dummy_api.get("/routes", params={"q": q})
    assert response.status_code == 422
    body = assert_envelope(response)
    assert body["code"] == "VALIDATION_ERROR"
    assert body["message"].startswith("q: ")
    if q.strip():
        assert q.strip() not in body["message"]  # the raw input is never reflected


async def test_query_jamo_is_allowed_and_empty__SEC02(dummy_api):
    response = await dummy_api.get("/routes", params={"q": "ㄱ"})
    assert (response.status_code, response.json()) == (200, [])


async def test_query_q_leading_control_chars_are_trimmed__SEC02(dummy_api):
    """Accepted behavior: str.strip() removes \\t\\n around the query (04 §6-2 "trim 후")."""
    response = await dummy_api.get("/routes", params={"q": "\t472\n"})
    assert [r["name"] for r in response.json()] == ["472"]


@pytest.mark.parametrize("seq", ["0", "501", "1e3", "true", "", "-1", "１０", "10.5", "abc"])
async def test_query_seq_rejected__SEC02(dummy_api, seq):
    response = await dummy_api.get(f"/routes/{R472}/stops/{STOP}/arrivals?seq={seq}")
    assert response.status_code == 422
    assert assert_envelope(response)["message"].startswith("seq: ")


@pytest.mark.xfail(
    strict=True,
    reason="F-B06: lax int parsing accepts '1_0' as 10 (also '+10', ' 10', '10.0'); "
    "range still holds",
)
@pytest.mark.parametrize("seq", ["1_0", "%2B10", "%2010", "10.0"])
async def test_query_seq_only_canonical_digits__SEC02(dummy_api, seq):
    response = await dummy_api.get(f"/routes/{R472}/stops/{STOP}/arrivals?seq={seq}")
    assert response.status_code == 422


@pytest.mark.parametrize(
    "query",
    [
        "",
        "?device_id=",
        f"?device_id={DEVICE.upper()}",
        f"?device_id={DEVICE[:35]}",
        "?device_id=6ba7b810-9dad-11d1-80b4-00c04fd430c8",
        f"?device_id={DEVICE}&device_id=not-a-uuid",
    ],
)
async def test_query_device_id_rejected__SEC02(dummy_api, query):
    response = await dummy_api.get(f"/alerts{query}")
    assert response.status_code == 422
    body = assert_envelope(response)
    assert body["message"] in {"device_id: required", "device_id: invalid format"}
    assert DEVICE not in response.text and DEVICE.upper() not in response.text


async def test_duplicate_device_id_uses_last_value__SEC02(dummy_api):
    """Accepted (07 수용 위험): repeated keys → FastAPI takes the last value.

    No cross-device effect: the caller still has to know the id it sends last."""
    response = await dummy_api.get(f"/alerts?device_id=not-a-uuid&device_id={DEVICE}")
    assert response.status_code == 200
    assert response.json()["device_id_hint"] == DEVICE[:8]


# --- SEC-05 error envelope sweep ----------------------------------------------------------------

BAD_REQUESTS = [
    ("GET", "/nope", None),
    ("GET", "/routes/abc", None),
    ("GET", "/routes?q=%3Cscript%3E", None),
    ("GET", "/routes", None),
    ("GET", f"/routes/{R472}/stops/{STOP}/arrivals", None),
    ("GET", "/routes/990000099", None),
    ("GET", "/routes/990000011/buses", None),
    ("GET", "/routes/990000012/buses", None),
    ("PUT", f"/routes/{R472}", None),
    ("POST", "/health", None),
    ("POST", "/alerts", b"{not json"),
    ("POST", "/alerts", b"[]"),
    ("POST", "/alerts", b"null"),
    ("POST", "/alerts", b'"text"'),
    ("POST", "/alerts", b"x" * 2048),
    ("GET", f"/alerts/{DEVICE}?device_id={DEVICE}", None),
]


@pytest.mark.parametrize(("method", "path", "content"), BAD_REQUESTS)
async def test_every_error_uses_the_envelope__SEC05(dummy_api, method, path, content):
    headers = {"content-type": "application/json"} if content is not None else {}
    response = await dummy_api.request(method, path, content=content, headers=headers)
    assert 400 <= response.status_code < 600
    assert_envelope(response)
    assert "detail" not in response.json()


@pytest.mark.xfail(
    strict=True,
    reason="F-B04: invalid-JSON message names a byte offset as the field ('1: invalid JSON')",
)
async def test_invalid_json_message_names_body__SEC05(dummy_api):
    response = await dummy_api.post(
        "/alerts", content=b"{bad", headers={"content-type": "application/json"}
    )
    assert response.json()["message"] == "body: invalid JSON"


@pytest.mark.xfail(
    strict=True,
    reason="F-B05: 404 messages echo request ids (04 §6-1: message has no input values)",
)
@pytest.mark.parametrize(
    "path",
    [
        f"/alerts/{DEVICE}?device_id={DEVICE}",
        f"/routes/{R472}/stops/{STOP}/arrivals?seq=11",
    ],
)
async def test_not_found_message_has_no_input_values__SEC05(dummy_api, path):
    response = await dummy_api.get(path)
    assert response.status_code == 404
    message = response.json()["message"]
    assert DEVICE not in message and STOP not in message and R472 not in message
