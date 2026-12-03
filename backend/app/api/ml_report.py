from statistics import median

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.api.time_window import to_utc
from app.database import get_db
from app.models.asset import Asset
from app.models.prediction_warning import PredictionWarning
from app.models.work_order import WorkOrder
from app.schemas.ml_report import ReportOutcomeFilter, WarningReport, WarningReportItem, WarningReportSummary
from app.services.warning_outcomes import warning_lead_minutes


router = APIRouter(prefix="/api/v1/dashboard", tags=["Dashboard"])


@router.get("/ml-report", response_model=WarningReport)
def get_ml_report(
    outcome: ReportOutcomeFilter | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    warnings = (
        select(
            PredictionWarning.id,
            PredictionWarning.asset_id,
            Asset.name.label("asset_name"),
            PredictionWarning.occurred_at,
            PredictionWarning.forecast_until,
            PredictionWarning.score,
            PredictionWarning.threshold,
            PredictionWarning.model_version,
            WorkOrder.id.label("work_order_id"),
            WorkOrder.outcome,
            WorkOrder.failure_occurred_at,
        )
        .select_from(PredictionWarning)
        .join(Asset, Asset.id == PredictionWarning.asset_id)
        .outerjoin(WorkOrder, WorkOrder.prediction_warning_id == PredictionWarning.id)
        .subquery()
    )
    pending = warnings.c.outcome.is_(None)
    confirmed_in_window = and_(
        warnings.c.outcome == "confirmed_failure",
        warnings.c.failure_occurred_at > warnings.c.occurred_at,
        warnings.c.failure_occurred_at <= warnings.c.forecast_until,
    )
    total_warnings, outcomes_pending = db.execute(
        select(func.count(), func.count().filter(pending)).select_from(warnings)
    ).one()
    lead_times = [
        lead
        for issued, deadline, failed in db.execute(
            select(warnings.c.occurred_at, warnings.c.forecast_until, warnings.c.failure_occurred_at)
            .where(confirmed_in_window)
        )
        if (lead := warning_lead_minutes(issued, deadline, failed)) is not None
    ]

    query = select(warnings)
    if outcome is not None:
        query = query.where(pending if outcome == "pending" else warnings.c.outcome == outcome)
    total = db.scalar(select(func.count()).select_from(query.subquery())) if outcome else total_warnings
    rows = db.execute(
        query.order_by(warnings.c.occurred_at.desc(), warnings.c.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return WarningReport(
        items=[
            WarningReportItem(
                id=row.id,
                asset_id=row.asset_id,
                asset_name=row.asset_name,
                occurred_at=to_utc(row.occurred_at),
                forecast_until=to_utc(row.forecast_until),
                score=row.score,
                threshold=row.threshold,
                model_version=row.model_version,
                work_order_id=row.work_order_id,
                outcome=row.outcome,
                failure_occurred_at=to_utc(row.failure_occurred_at) if row.failure_occurred_at is not None else None,
                warning_lead_minutes=warning_lead_minutes(row.occurred_at, row.forecast_until, row.failure_occurred_at)
                if row.outcome == "confirmed_failure" else None,
            )
            for row in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size,
        summary=WarningReportSummary(
            total_warnings=total_warnings,
            outcomes_pending=outcomes_pending,
            failures_in_forecast=len(lead_times),
            median_warning_minutes=round(median(lead_times), 2) if lead_times else None,
        ),
    )
