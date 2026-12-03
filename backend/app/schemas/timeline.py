from typing import Literal

from pydantic import AwareDatetime, BaseModel


TimelineEventType = Literal["alert_detected", "confirmed_failure", "maintenance_completed", "prediction_warning"]


class TimelineWarning(BaseModel):
    id: int
    measured_at: AwareDatetime
    forecast_until: AwareDatetime
    score: float
    threshold: float
    model_version: str
    warning_lead_minutes: float | None = None


class TimelineEvent(BaseModel):
    id: str
    event_type: TimelineEventType
    occurred_at: AwareDatetime
    title: str
    alert_id: int | None
    work_order_id: int | None
    prediction_warning: TimelineWarning | None = None


class TimelineResponse(BaseModel):
    items: list[TimelineEvent]
    total: int
    page: int
    page_size: int
    total_pages: int
