"""In-memory TTL cache with single-flight, a size cap and negative caching.

The upstream dev account allows ~1,000 calls per operation per day. Many app clients polling the
same route every 15s must collapse into one upstream call per TTL window, including requests that
arrive while the first call is still in flight. "Not found" answers and empty search results are
kept briefly too, so repeating them does not spend the quota (docs/04 §14-2), and the number of
entries is capped (least recently used first out, docs/04 §14-4).
"""

import asyncio
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from app.errors import NotFound
from app.timing import record_cache


@dataclass(frozen=True)
class _Negative:
    """A cached NotFound. A fresh exception is raised on every hit (tracebacks are not shared)."""

    message: str


class TtlCache:
    def __init__(
        self,
        clock: Callable[[], float] = time.monotonic,
        prune_above: int = 1024,
        max_entries: int | None = None,
    ) -> None:
        self._clock = clock
        self._prune_above = prune_above
        self._max_entries = max_entries
        self._values: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._inflight: dict[str, asyncio.Future[Any]] = {}

    async def get_or_load(
        self,
        key: str,
        ttl_s: float,
        loader: Callable[[], Awaitable[Any]],
        *,
        negative_ttl_s: float | None = None,
        empty_ttl_s: float | None = None,
    ) -> Any:
        """Cached value for `key`, or one shared `loader()` call.

        negative_ttl_s: also keep a NotFound from the loader this long (other errors never cached).
        empty_ttl_s: keep an empty list this long instead of `ttl_s`.
        """
        hit = self._fresh(key)
        if hit is not None:
            record_cache("hit")
            return _unwrap(hit[1])

        pending = self._inflight.get(key)
        if pending is not None:
            record_cache("join")
            return await asyncio.shield(pending)

        record_cache("miss")
        future: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
        self._inflight[key] = future
        try:
            value = await loader()
        except NotFound as exc:
            if negative_ttl_s is not None:
                self._store(key, negative_ttl_s, _Negative(exc.message))
            _fail(future, exc)
            raise
        except BaseException as exc:
            _fail(future, exc)
            raise
        else:
            empty = isinstance(value, list) and not value
            self._store(key, empty_ttl_s if empty and empty_ttl_s is not None else ttl_s, value)
            future.set_result(value)
            return value
        finally:
            self._inflight.pop(key, None)

    def peek(self, key: str) -> Any:
        """The cached value if present and fresh, else None. Never loads; NotFound reads as None."""
        hit = self._fresh(key)
        if hit is None or isinstance(hit[1], _Negative):
            return None
        return hit[1]

    def _fresh(self, key: str) -> tuple[float, Any] | None:
        hit = self._values.get(key)
        if hit is None or hit[0] <= self._clock():
            return None
        self._values.move_to_end(key)  # most recently used last
        return hit

    def _store(self, key: str, ttl_s: float, value: Any) -> None:
        self._values[key] = (self._clock() + ttl_s, value)
        self._values.move_to_end(key)
        if len(self._values) > self._prune_above:
            self._prune()
        if self._max_entries is not None and len(self._values) > self._max_entries:
            self._prune()
            while len(self._values) > self._max_entries:
                self._values.popitem(last=False)  # least recently used

    def _prune(self) -> None:
        """Drop expired entries so time-slotted keys cannot pile up forever."""
        now = self._clock()
        for key in [k for k, (expires, _) in self._values.items() if expires <= now]:
            del self._values[key]

    def __len__(self) -> int:
        return len(self._values)

    def clear(self) -> None:
        self._values.clear()


def _unwrap(value: Any) -> Any:
    if isinstance(value, _Negative):
        raise NotFound(value.message)
    return value


def _fail(future: asyncio.Future[Any], exc: BaseException) -> None:
    future.set_exception(exc)
    # Mark retrieved so an exception nobody else awaited is not logged as "never retrieved".
    future.exception()
