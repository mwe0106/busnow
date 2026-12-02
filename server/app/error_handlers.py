"""Every 4xx/5xx leaves as {code, message} (02_데이터구조 §4-9)."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.errors import ApiError, ErrorBody

logger = logging.getLogger("busnow.errors")

# Short, input-free reasons for pydantic error types.
REASONS = {
    "missing": "required",
    "extra_forbidden": "unknown field",
    "string_pattern_mismatch": "invalid format",
    "string_too_short": "invalid length",
    "string_too_long": "invalid length",
    "string_type": "must be a string",
    "int_type": "must be an integer",
    "int_parsing": "must be an integer",
    "int_from_float": "must be an integer",
    "greater_than_equal": "out of range",
    "less_than_equal": "out of range",
    "json_invalid": "invalid JSON",
    "model_attributes_type": "must be a JSON object",
    "dict_type": "must be a JSON object",
    "invalid_characters": "invalid characters",
}
LOCATION_PREFIXES = {"body", "query", "path", "header", "cookie"}


def _json(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status, content=ErrorBody(code=code, message=message).model_dump()
    )


def validation_message(exc: RequestValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "invalid request"
    first = errors[0]
    loc = [str(p) for p in first.get("loc", ()) if str(p) not in LOCATION_PREFIXES]
    field = ".".join(loc) or "body"
    reason = REASONS.get(first.get("type", ""), "invalid value")
    return f"{field}: {reason}"[:200]


async def api_error_handler(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    return _json(exc.status_code, exc.code, exc.message)


async def validation_error_handler(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    return _json(422, "VALIDATION_ERROR", validation_message(exc))


async def http_error_handler(_: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    if exc.status_code == 404:
        return _json(404, "NOT_FOUND", "path not found")
    if exc.status_code == 405:
        response = _json(405, "METHOD_NOT_ALLOWED", "method not allowed")
        if exc.headers and "Allow" in exc.headers:
            response.headers["Allow"] = exc.headers["Allow"]
        return response
    return _json(exc.status_code, f"HTTP_{exc.status_code}", "request failed")


async def unhandled_error_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("unhandled error", exc_info=exc)
    return _json(500, "INTERNAL", "internal error")


def install_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, api_error_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_error_handler)
    app.add_exception_handler(Exception, unhandled_error_handler)
