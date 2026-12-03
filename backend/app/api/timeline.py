from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Integer, func, literal, select, union_all
from sqlalchemy.orm import Session

from app.api.time_window import TimeWindow, to_utc
from app.database import get_db
from app.models.alert import Alert
from app.models.asset import Asset
from app.models.prediction_warning import PredictionWarning
from app.models.work_order import WorkOrder
from app.schemas.timeline import TimelineEvent, TimelineEventType, TimelineResponse, TimelineWarning


router = APIRouter(prefix="/api/v1/assets/{asset_id}/timeline", tags=["Asset Timeline"])


@router.get("/", response_model=TimelineResponse)
def get_asset_timeline(
    asset_id: int,
    time_window: TimeWindow,
    event_type: TimelineEventType | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if db.get(Asset, asset_id) is None:
        raise HTTPException(status_code=404, detail="Asset not found")

    alerts = select(
        Alert.message.label("title"),
        Alert.id.label("alert_id"),
        literal(None, type_=Integer).label("work_order_id"),
        literal(None, type_=Integer).label("warning_id"),
        literal("alert_detected").label("event_type"),
        Alert.detected_at.label("occurred_at"),
    ).where(Alert.asset_id == asset_id)

    orders = select(
        WorkOrder.title,
        WorkOrder.alert_id,
        WorkOrder.id.label("work_order_id"),
        literal(None, type_=Integer).label("warning_id"),
    ).where(WorkOrder.asset_id == asset_id)

    failures = orders.add_columns(
        literal("confirmed_failure").label("event_type"),
        WorkOrder.failure_occurred_at.label("occurred_at"),
    ).where(
        WorkOrder.outcome == "confirmed_failure",
        WorkOrder.failure_occurred_at.is_not(None),
    )

    completions = orders.add_columns(
        literal("maintenance_completed").label("event_type"),
        WorkOrder.completed_at.label("occurred_at"),
    ).where(WorkOrder.status == "completed", WorkOrder.completed_at.is_not(None))

    warnings = (
        select(
            literal("Elevated failure risk").label("title"),
            literal(None, type_=Integer).label("alert_id"),
            WorkOrder.id.label("work_order_id"),
            PredictionWarning.id.label("warning_id"),
            literal("prediction_warning").label("event_type"),
            PredictionWarning.occurred_at.label("occurred_at"),
        )
        .select_from(PredictionWarning)
        .outerjoin(WorkOrder, WorkOrder.prediction_warning_id == PredictionWarning.id)
        .where(PredictionWarning.asset_id == asset_id)
    )
    sources = {
        "alert_detected": alerts,
        "confirmed_failure": failures,
        "maintenance_completed": completions,
        "prediction_warning": warnings,
    }
    events = (sources[event_type] if event_type else union_all(*sources.values())).subquery()
    query = select(events)
    start, end = time_window
    if start is not None:
        query = query.where(events.c.occurred_at >= start)
    if end is not None:
        query = query.where(events.c.occurred_at <= end)

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    source_id = func.coalesce(events.c.warning_id, events.c.work_order_id, events.c.alert_id)
    rows = db.execute(
        query.order_by(events.c.occurred_at.desc(), events.c.event_type, source_id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    warning_ids = [row.warning_id for row in rows if row.warning_id is not None]
    warning_details = {}
    if warning_ids:
        details = db.execute(
            select(PredictionWarning, WorkOrder.failure_occurred_at)
            .outerjoin(WorkOrder, WorkOrder.prediction_warning_id == PredictionWarning.id)
            .where(PredictionWarning.id.in_(warning_ids))
        ).all()
        for warning, failed_at in details:
            occurred_at = to_utc(warning.occurred_at)
            forecast_until = to_utc(warning.forecast_until)
            failure_time = to_utc(failed_at) if failed_at is not None else None
            lead = None
            if failure_time is not None and occurred_at < failure_time <= forecast_until:
                lead = round((failure_time - occurred_at).total_seconds() / 60, 2)
            warning_details[warning.id] = TimelineWarning(
                id=warning.id,
                measured_at=to_utc(warning.measured_at),
                forecast_until=forecast_until,
                score=warning.score,
                threshold=warning.threshold,
                model_version=warning.model_version,
                warning_lead_minutes=lead,
            )

    return TimelineResponse(
        items=[
            TimelineEvent(
                id=f"{row.event_type}:{row.warning_id or row.work_order_id or row.alert_id}",
                event_type=row.event_type,
                occurred_at=to_utc(row.occurred_at),
                title=row.title,
                alert_id=row.alert_id,
                work_order_id=row.work_order_id,
                prediction_warning=warning_details.get(row.warning_id),
            )
            for row in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size,
    )
