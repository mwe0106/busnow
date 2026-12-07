from datetime import datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Mode(StrEnum):
    LIVE = "live"  # call ws.bus.go.kr
    RECORD = "record"  # call ws.bus.go.kr and save each response as a fixture
    REPLAY = "replay"  # never call upstream; serve saved fixtures only
    DUMMY = "dummy"  # deterministic generated data, never calls upstream


MAX_DUMMY_WARMUP_S = 120
MAX_DUMMY_DELAY_MS = 10_000


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="BUSNOW_", env_file=".env", extra="ignore")

    mode: Mode = Mode.DUMMY

    # --- real data (live / record / replay) ---
    # data.go.kr key. Either the "Decoding" or "Encoding" variant works (see seoulbus.client).
    service_key: str = ""
    upstream_base_url: str = "http://ws.bus.go.kr/api/rest"
    upstream_timeout_s: float = 8.0
    fixture_dir: Path = Path(__file__).resolve().parent.parent / "fixtures"

    # Cache TTLs. Realtime data refreshes every 15s on the app side; static data rarely changes.
    ttl_realtime_s: int = 15
    ttl_static_s: int = 24 * 60 * 60

    # Not-found answers and empty search results (docs/04 §14-2).
    ttl_negative_s: int = Field(default=5 * 60, ge=0)
    # Shared response cache size; least recently used entries go first (docs/04 §14-4).
    cache_max_entries: int = Field(default=1000, ge=1)

    # Dev account limit per operation per day (data.go.kr). Used for /health reporting only.
    daily_quota_per_operation: int = 1000
    # live/record: upstream calls allowed per operation per KST day before answering
    # UPSTREAM_QUOTA without calling (cached answers keep being served). Search calls have their
    # own lower cap so they cannot eat the realtime share (docs/04 §14-1).
    upstream_daily_budget: int = Field(default=900, ge=0)
    upstream_search_budget: int = Field(default=300, ge=0)

    # --- dummy mode only ---
    # Start the dummy clock at this instant (naive values are read as KST).
    dummy_now: datetime | None = None
    dummy_clock: Literal["flow", "frozen"] = "flow"
    dummy_warmup_s: float = 0  # delay every response until N seconds after startup
    dummy_delay_ms: int = 0  # extra delay on every response

    # --- alerts ---
    alert_tick_s: float = 30  # evaluation loop period; 0 disables the loop
    alert_ttl_min: int = 30
    alert_max_active_per_device: int = 5
    alert_max_stored: int = 10_000
    alert_retention_h: int = 24

    # --- HTTP ---
    max_body_bytes: int = 1024

    # --- responses (docs/04 §15-2) ---
    # Route path simplification tolerance in metres; 0 keeps every (rounded, de-duplicated) point.
    path_simplify_m: float = Field(default=1.0, ge=0, le=50)

    # --- logging ---
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"  # busnow.*

    @field_validator("log_level", mode="before")
    @classmethod
    def _upper_log_level(cls, value: object) -> object:
        return value.upper() if isinstance(value, str) else value

    @field_validator("dummy_warmup_s")
    @classmethod
    def _clamp_warmup(cls, value: float) -> float:
        return min(max(value, 0), MAX_DUMMY_WARMUP_S)

    @field_validator("dummy_delay_ms")
    @classmethod
    def _clamp_delay(cls, value: int) -> int:
        return min(max(value, 0), MAX_DUMMY_DELAY_MS)


def get_settings() -> Settings:
    return Settings()
