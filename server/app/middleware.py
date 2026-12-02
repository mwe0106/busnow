"""Pure ASGI middleware: security headers, request body limit, dummy-mode latency injection."""

import asyncio
import json
import time
from collections.abc import Awaitable, Callable
from typing import Any

from app.errors import ErrorBody

Scope = dict[str, Any]
Message = dict[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]
ASGIApp = Callable[[Scope, Receive, Send], Awaitable[None]]
Sleep = Callable[[float], Awaitable[None]]


SECURITY_HEADERS: tuple[tuple[bytes, bytes], ...] = ((b"x-content-type-options", b"nosniff"),)


class SecurityHeadersMiddleware:
    """Adds `X-Content-Type-Options: nosniff` to every HTTP response (F-B08)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers") or [])
                present = {name.lower() for name, _ in headers}
                headers += [(k, v) for k, v in SECURITY_HEADERS if k not in present]
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)


async def send_error(send: Send, status: int, code: str, message: str) -> None:
    body = json.dumps(ErrorBody(code=code, message=message).model_dump()).encode()
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode()),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


class BodySizeLimitMiddleware:
    """Rejects bodies over `max_bytes` with 413 before routing or validation.

    The decision is made on the bytes actually received (chunked bodies included). A declared
    Content-Length over the limit is rejected early without reading.
    """

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        declared = dict(scope.get("headers") or []).get(b"content-length")
        if declared is not None and declared.isdigit() and int(declared) > self.max_bytes:
            await self._reject(send)
            return

        chunks: list[bytes] = []
        size = 0
        more = True
        while more:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            size += len(chunk)
            if size > self.max_bytes:
                await self._reject(send)
                return
            chunks.append(chunk)
            more = message.get("more_body", False)

        body = b"".join(chunks)
        replayed = False

        async def replay() -> Message:
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)

    async def _reject(self, send: Send) -> None:
        await send_error(
            send, 413, "PAYLOAD_TOO_LARGE", f"request body exceeds {self.max_bytes} bytes"
        )


class DummyLatencyMiddleware:
    """Delays every HTTP response: the remaining warm-up time plus a fixed delay.

    `elapsed` returns seconds since app startup; `sleep` is injectable for tests.
    """

    def __init__(
        self,
        app: ASGIApp,
        warmup_s: float,
        delay_ms: int,
        elapsed: Callable[[], float],
        sleep: Sleep = asyncio.sleep,
    ) -> None:
        self.app = app
        self.warmup_s = warmup_s
        self.delay_ms = delay_ms
        self.elapsed = elapsed
        self.sleep = sleep

    def delay_seconds(self) -> float:
        remaining = max(self.warmup_s - self.elapsed(), 0.0)
        return remaining + self.delay_ms / 1000

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            delay = self.delay_seconds()
            if delay > 0:
                await self.sleep(delay)
        await self.app(scope, receive, send)


class StartupTimer:
    """Seconds since the app (re)started; reset from the lifespan."""

    def __init__(self) -> None:
        self._origin = time.monotonic()

    def reset(self) -> None:
        self._origin = time.monotonic()

    def __call__(self) -> float:
        return time.monotonic() - self._origin
