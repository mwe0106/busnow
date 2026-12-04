from fastapi import APIRouter, Response, status

from app.deps import AlertServiceDep
from app.routers.common import (
    UPSTREAM_502,
    VALIDATION,
    AlertId,
    DeviceId,
    errors,
)
from app.schemas import Alert, AlertCreate, AlertList

router = APIRouter(tags=["alerts"])


@router.post(
    "/alerts",
    status_code=status.HTTP_201_CREATED,
    response_model=Alert,
    responses=errors(
        _404="NOT_FOUND: route, or stop at that seq",
        _409="ALERT_DUPLICATE, ALERT_LIMIT, ALERT_NOT_IN_SERVICE or ALERT_TOO_SOON",
        _413="PAYLOAD_TOO_LARGE: body over 1024 bytes",
        _422=VALIDATION,
        _502=UPSTREAM_502,
        _503="ALERT_CAPACITY, UPSTREAM_QUOTA or REPLAY_MISS",
    ),
)
async def create_alert(body: AlertCreate, alerts: AlertServiceDep, response: Response) -> Alert:
    alert = await alerts.create(body)
    response.headers["Location"] = f"/alerts/{alert.id}"
    return alert.to_api()


@router.get("/alerts", response_model=AlertList, responses=errors(_422=VALIDATION))
async def list_alerts(alerts: AlertServiceDep, device_id: DeviceId) -> AlertList:
    return await alerts.list_for_device(device_id)


@router.get(
    "/alerts/{alert_id}",
    response_model=Alert,
    responses=errors(_404="NOT_FOUND: no such alert for this device", _422=VALIDATION),
)
async def get_alert(alerts: AlertServiceDep, alert_id: AlertId, device_id: DeviceId) -> Alert:
    return (await alerts.get(alert_id, device_id)).to_api()


@router.delete(
    "/alerts/{alert_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses=errors(_404="NOT_FOUND: no such alert for this device", _422=VALIDATION),
)
async def cancel_alert(alerts: AlertServiceDep, alert_id: AlertId, device_id: DeviceId) -> Response:
    await alerts.cancel(alert_id, device_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
