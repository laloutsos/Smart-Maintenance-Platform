from typing import Literal

from pydantic import AwareDatetime, BaseModel

from app.schemas.work_order import WorkOrderOutcome


ReportOutcomeFilter = Literal["pending", "confirmed_failure", "preventive_maintenance", "no_fault_found"]


class WarningReportSummary(BaseModel):
    total_warnings: int
    outcomes_pending: int
    failures_in_forecast: int
    median_warning_minutes: float | None


class WarningReportItem(BaseModel):
    id: int
    asset_id: int
    asset_name: str
    occurred_at: AwareDatetime
    forecast_until: AwareDatetime
    score: float
    threshold: float
    model_version: str
    work_order_id: int | None
    outcome: WorkOrderOutcome | None
    failure_occurred_at: AwareDatetime | None
    warning_lead_minutes: float | None


class WarningReport(BaseModel):
    items: list[WarningReportItem]
    total: int
    page: int
    page_size: int
    total_pages: int
    summary: WarningReportSummary
