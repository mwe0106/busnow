"""Every 4xx/5xx leaves as {code, message} (02_데이터구조 §4-9)."""

import logging
from collections.abc import Iterable, Iterator

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.routing import BaseRoute, get_route_path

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
    "stop_number_length": "stop number must be 5 digits",
    "too_short": "too short",
}
LOCATION_PREFIXES = {"body", "query", "path", "header", "cookie"}


def _json(status: int, code: str, message: str) -> JSONResponse:
    # nosniff is also set here because the 500 handler runs outside the user middleware stack.
    return JSONResponse(
        status_code=status,
        content=ErrorBody(code=code, message=message).model_dump(),
        headers={"X-Content-Type-Options": "nosniff"},
    )


def _leaf_routes(routes: Iterable[BaseRoute]) -> Iterator[BaseRoute]:
    """Flatten included routers (FastAPI wraps them; our routers are included without prefix)."""
    for route in routes:
        nested = getattr(route, "original_router", None)
        if nested is not None:
            yield from _leaf_routes(nested.routes)
        else:
            yield route


def allowed_methods(request: Request) -> list[str]:
    """Methods of every route on this path (Starlette reports only the first route's, F-B09)."""
    path = get_route_path(request.scope)
    methods: set[str] = set()
    for route in _leaf_routes(request.app.router.routes):
        regex = getattr(route, "path_regex", None)
        if regex is not None and regex.match(path):
            methods |= set(getattr(route, "methods", None) or ())
    return sorted(methods)


def validation_message(exc: RequestValidationError) -> str:
    errors = exc.errors()
    if not errors:
        return "invalid request"
    first = errors[0]
    if first.get("type") == "json_invalid":
        field = "body"  # loc holds a byte offset here, not a field name
    else:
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


async def http_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    if exc.status_code == 404:
        return _json(404, "NOT_FOUND", "path not found")
    if exc.status_code == 405:
        response = _json(405, "METHOD_NOT_ALLOWED", "method not allowed")
        methods = allowed_methods(request)
        if methods:
            response.headers["Allow"] = ", ".join(methods)
        elif exc.headers and "Allow" in exc.headers:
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
