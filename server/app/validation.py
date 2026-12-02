"""Input formats shared by routers and request models (02_데이터구조 §8-1)."""

import re

from pydantic_core import PydanticCustomError

NUMERIC_ID_PATTERN = r"^[0-9]{1,12}$"  # ASCII only: \d also matches full-width digits
UUID_V4_PATTERN = r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
SEARCH_QUERY_PATTERN = r"^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ-]{1,20}$"
SEQ_QUERY_PATTERN = r"^[0-9]{1,3}$"  # raw query text before int conversion (F-B06)

_SEARCH_QUERY = re.compile(SEARCH_QUERY_PATTERN)
_SEQ_QUERY = re.compile(SEQ_QUERY_PATTERN)


def check_search_query(value: str) -> str:
    """Trim, then allow digits, latin letters, Hangul (incl. jamo while typing) and '-'."""
    trimmed = value.strip()
    if not _SEARCH_QUERY.fullmatch(trimmed):
        raise PydanticCustomError("invalid_characters", "invalid characters")
    return trimmed


def check_seq_text(value: object) -> object:
    """Only plain ASCII digits reach int conversion: no '1_0', '+10', ' 10', '10.0', '１０'."""
    if isinstance(value, str) and not _SEQ_QUERY.fullmatch(value):
        raise PydanticCustomError("int_parsing", "must be an integer")
    return value
