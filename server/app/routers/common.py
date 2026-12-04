"""Shared OpenAPI error declarations and path/query parameter types."""

from typing import Annotated, Any

from fastapi import Path, Query

from app.errors import ErrorBody
from app.validation import NUMERIC_ID_PATTERN, UUID_V4_PATTERN


def errors(**described: str) -> dict[int | str, dict[str, Any]]:
    """{status: description} -> FastAPI `responses` using the ErrorBody model."""
    return {int(code[1:]): {"model": ErrorBody, "description": d} for code, d in described.items()}


VALIDATION = "VALIDATION_ERROR: malformed path, query or body"
UPSTREAM_502 = "UPSTREAM_AUTH or UPSTREAM_UNAVAILABLE"
UPSTREAM_503 = "UPSTREAM_QUOTA or REPLAY_MISS"

RouteId = Annotated[
    str, Path(pattern=NUMERIC_ID_PATTERN, description="Route id (busRouteId), ASCII digits")
]
StopId = Annotated[str, Path(pattern=NUMERIC_ID_PATTERN, description="Stop id (stId)")]
AlertId = Annotated[str, Path(pattern=UUID_V4_PATTERN, description="Alert id (UUID v4)")]
DeviceId = Annotated[
    str, Query(pattern=UUID_V4_PATTERN, description="Device id (UUID v4) that owns the alerts")
]
