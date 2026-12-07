"""Per-request stage timing for `Server-Timing` and the `busnow.timing` log (docs/04 §15-3).

TimingMiddleware starts a RequestTiming for each HTTP request; the upstream client and the cache
record into it through a ContextVar. Outside a request (the alert loop) recording is a no-op.
"""

from contextvars import ContextVar, Token
from dataclasses import dataclass, field
from typing import Literal

CacheOutcome = Literal["hit", "miss", "join"]
# Summary precedence: one miss makes the request a miss.
_SUMMARY_ORDER: tuple[CacheOutcome, ...] = ("miss", "join", "hit")


@dataclass
class RequestTiming:
    upstream_ms: float = 0.0
    upstream_calls: int = 0
    cache: dict[str, int] = field(default_factory=lambda: {"hit": 0, "miss": 0, "join": 0})

    def cache_summary(self) -> CacheOutcome | None:
        """miss if anything missed, else join if anything joined, else hit; None if no lookup."""
        for outcome in _SUMMARY_ORDER:
            if self.cache[outcome]:
                return outcome
        return None

    def header(self, app_ms: float) -> str:
        """Only fixed names, numbers and fixed words: never ids, queries or secrets."""
        parts = [
            f"app;dur={app_ms:.1f}",
            f'upstream;dur={self.upstream_ms:.1f};desc="{self.upstream_calls}"',
        ]
        summary = self.cache_summary()
        if summary is not None:
            parts.append(f'cache;desc="{summary}"')
        return ", ".join(parts)

    def log_fields(self) -> str:
        cache = ",".join(f"{k}:{v}" for k, v in self.cache.items())
        return (
            f"upstream_ms={self.upstream_ms:.1f} upstream_calls={self.upstream_calls} cache={cache}"
        )


_current: ContextVar[RequestTiming | None] = ContextVar("busnow_request_timing", default=None)


def start() -> tuple[RequestTiming, Token[RequestTiming | None]]:
    timing = RequestTiming()
    return timing, _current.set(timing)


def finish(token: Token[RequestTiming | None]) -> None:
    _current.reset(token)


def record_upstream(elapsed_ms: float) -> None:
    timing = _current.get()
    if timing is not None:
        timing.upstream_ms += elapsed_ms
        timing.upstream_calls += 1


def record_cache(outcome: CacheOutcome) -> None:
    timing = _current.get()
    if timing is not None:
        timing.cache[outcome] += 1
