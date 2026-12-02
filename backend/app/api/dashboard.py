from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.alert import Alert
from app.models.asset import Asset
from app.models.work_order import WorkOrder
from app.schemas.dashboard import DashboardSummary


router = APIRouter(prefix="/api/v1/dashboard", tags=["Dashboard"])

OPERATIONAL_ASSET_STATUSES = ("active", "online")
OPEN_STATUSES = ("open", "in_progress")


@router.get("/summary", response_model=DashboardSummary)
def get_dashboard_summary(db: Session = Depends(get_db)):
    assets = (
        select(
            func.count().label("total_assets"),
            func.count()
            .filter(func.lower(Asset.status).in_(OPERATIONAL_ASSET_STATUSES))
            .label("operational_assets"),
        )
        .select_from(Asset)
        .subquery()
    )
    active_alerts = (
        select(func.count())
        .select_from(Alert)
        .where(func.lower(Alert.status).in_(OPEN_STATUSES))
        .scalar_subquery()
    )
    open_work_orders = (
        select(func.count())
        .select_from(WorkOrder)
        .where(func.lower(WorkOrder.status).in_(OPEN_STATUSES))
        .scalar_subquery()
    )

    counts = db.execute(select(
        assets.c.total_assets,
        assets.c.operational_assets,
        active_alerts.label("active_alerts"),
        open_work_orders.label("open_work_orders"),
    )).mappings().one()

    return DashboardSummary(**counts)
