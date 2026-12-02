from pydantic import BaseModel, Field


class ErrorBody(BaseModel):
    code: str = Field(description="Stable machine-readable error code, e.g. NOT_FOUND")
    message: str = Field(description="One-line English developer message. Never shown to users")


class ApiError(Exception):
    """Error surfaced to the app with a stable machine-readable code."""

    status_code = 500
    code = "INTERNAL"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message[:200]


class NotFound(ApiError):
    status_code = 404
    code = "NOT_FOUND"


class ValidationFailed(ApiError):
    status_code = 422
    code = "VALIDATION_ERROR"


class PayloadTooLarge(ApiError):
    status_code = 413
    code = "PAYLOAD_TOO_LARGE"


class MethodNotAllowed(ApiError):
    status_code = 405
    code = "METHOD_NOT_ALLOWED"


class InternalError(ApiError):
    status_code = 500
    code = "INTERNAL"


class UpstreamAuth(ApiError):
    """Service key missing, not registered yet, or wrong encoding."""

    status_code = 502
    code = "UPSTREAM_AUTH"


class UpstreamQuota(ApiError):
    status_code = 503
    code = "UPSTREAM_QUOTA"


class UpstreamUnavailable(ApiError):
    status_code = 502
    code = "UPSTREAM_UNAVAILABLE"


class ReplayMiss(ApiError):
    """Replay mode and no recorded fixture for this request."""

    status_code = 503
    code = "REPLAY_MISS"


class AlertTooSoon(ApiError):
    status_code = 409
    code = "ALERT_TOO_SOON"


class AlertNotInService(ApiError):
    status_code = 409
    code = "ALERT_NOT_IN_SERVICE"


class AlertLimit(ApiError):
    status_code = 409
    code = "ALERT_LIMIT"


class AlertDuplicate(ApiError):
    status_code = 409
    code = "ALERT_DUPLICATE"


class AlertCapacity(ApiError):
    status_code = 503
    code = "ALERT_CAPACITY"
