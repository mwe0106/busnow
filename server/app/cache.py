"""In-memory TTL cache with single-flight.

The upstream dev account allows ~1,000 calls per operation per day. Many app clients polling the
same route every 15s must collapse into one upstream call per TTL window, including requests that
arrive while the first call is still in flight.
"""

import asyncio
import time
from collections.abc import Awaitable, Callable
from typing import Any


class TtlCache:
    def __init__(
        self, clock: Callable[[], float] = time.monotonic, prune_above: int = 1024
    ) -> None:
        self._clock = clock
        self._prune_above = prune_above
        self._values: dict[str, tuple[float, Any]] = {}
        self._inflight: dict[str, asyncio.Future[Any]] = {}

    async def get_or_load(
        self, key: str, ttl_s: float, loader: Callable[[], Awaitable[Any]]
    ) -> Any:
        hit = self._values.get(key)
        if hit is not None and hit[0] > self._clock():
            return hit[1]

        pending = self._inflight.get(key)
        if pending is not None:
            return await asyncio.shield(pending)

        future: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
        self._inflight[key] = future
        try:
            value = await loader()
        except BaseException as exc:
            future.set_exception(exc)
            # Mark retrieved so an exception nobody else awaited is not logged as "never retrieved".
            future.exception()
            raise
        else:
            self._values[key] = (self._clock() + ttl_s, value)
            if len(self._values) > self._prune_above:
                self._prune()
            future.set_result(value)
            return value
        finally:
            self._inflight.pop(key, None)

    def peek(self, key: str) -> Any:
        """The cached value if present and fresh, else None. Never loads."""
        hit = self._values.get(key)
        return hit[1] if hit is not None and hit[0] > self._clock() else None

    def _prune(self) -> None:
        """Drop expired entries so time-slotted keys cannot pile up forever."""
        now = self._clock()
        for key in [k for k, (expires, _) in self._values.items() if expires <= now]:
            del self._values[key]

    def __len__(self) -> int:
        return len(self._values)

    def clear(self) -> None:
        self._values.clear()
