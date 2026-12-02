from enum import StrEnum
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Mode(StrEnum):
    LIVE = "live"  # call ws.bus.go.kr
    RECORD = "record"  # call ws.bus.go.kr and save each response as a fixture
    REPLAY = "replay"  # never call upstream; serve saved fixtures only


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="BUSNOW_", env_file=".env", extra="ignore")

    # data.go.kr key. Either the "Decoding" or "Encoding" variant works (see seoulbus.client).
    service_key: str = ""
    mode: Mode = Mode.REPLAY
    upstream_base_url: str = "http://ws.bus.go.kr/api/rest"
    upstream_timeout_s: float = 8.0
    fixture_dir: Path = Path(__file__).resolve().parent.parent / "fixtures"

    # Cache TTLs. Realtime data refreshes every 15s on the app side; static data rarely changes.
    ttl_realtime_s: int = 15
    ttl_static_s: int = 24 * 60 * 60

    # Dev account limit per operation per day (data.go.kr). Used for /health reporting only.
    daily_quota_per_operation: int = 1000


def get_settings() -> Settings:
    return Settings()
