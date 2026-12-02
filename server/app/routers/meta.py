from fastapi import APIRouter

from app.clock import iso_kst
from app.deps import BusServiceDep, ClockDep, SettingsDep
from app.schemas import Health

router = APIRouter(tags=["meta"])


@router.get("/health", response_model=Health)
async def health(svc: BusServiceDep, settings: SettingsDep, clock: ClockDep) -> Health:
    usage = svc.source.usage_snapshot()
    return Health(
        status="ok",
        mode=settings.mode.value,
        usage_day=usage["day"],
        upstream_calls=usage["calls"],
        daily_quota_per_operation=settings.daily_quota_per_operation,
        server_time=iso_kst(clock.now()),
    )
