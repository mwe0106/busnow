from fastapi import Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel


class ErrorBody(BaseModel):
    code: str
    message: str


class ApiError(Exception):
    """Error surfaced to the app with a stable machine-readable code."""

    status_code = 500
    code = "INTERNAL"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class NotFound(ApiError):
    status_code = 404
    code = "NOT_FOUND"


class UpstreamAuth(ApiError):
    """Service key missing, not registered yet, or wrong encoding."""

    status_code = 502
    code = "UPSTREAM_AUTH"


class UpstreamQuota(ApiError):
    status_code = 503
    code = "UPSTREAM_QUOTA"


class UpstreamUnavailable(ApiError):
    status_code = 502
    code = "UPSTREAM_UNAVAILABLE"


class ReplayMiss(ApiError):
    """Replay mode and no recorded fixture for this request."""

    status_code = 503
    code = "REPLAY_MISS"


async def api_error_handler(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    body = ErrorBody(code=exc.code, message=exc.message)
    return JSONResponse(status_code=exc.status_code, content=body.model_dump())
