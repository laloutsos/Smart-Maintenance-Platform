from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.services.status_groups import OPEN_STATUSES
from app.database import get_db
from app.models.alert import Alert
from app.schemas.alert import AlertResponse, AlertListResponse

from app.schemas.alert import (
    AlertResponse,
    AlertListResponse,
    AlertUpdate
)




router = APIRouter(
    prefix="/api/v1/alerts",
    tags=["Alerts"]
)


@router.get("/", response_model=AlertListResponse)
def get_alerts(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    asset_id: int | None = Query(None, ge=1),
    severity: str | None = None,
    alert_status: str | None = Query(None, alias="status"),
    active_only: bool = False,
    db: Session = Depends(get_db)
):
    query = db.query(Alert)

    # Filter by asset
    if asset_id is not None:
        query = query.filter(Alert.asset_id == asset_id)

    # Filter by severity
    if severity is not None:
        query = query.filter(Alert.severity == severity)

    if active_only:
        query = query.filter(func.lower(Alert.status).in_(OPEN_STATUSES))

    # Filter by status
    if alert_status is not None:
        query = query.filter(Alert.status == alert_status)

    # Count total matching alerts
    total = query.count()

    # Apply pagination and sorting
    alerts = (
        query
        .order_by(Alert.detected_at.desc(), Alert.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    total_pages = (total + page_size - 1) // page_size

    return AlertListResponse(
        items=alerts,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )


@router.get("/{alert_id}", response_model=AlertResponse)
def get_alert(
    alert_id: int,
    db: Session = Depends(get_db)
):
    alert = db.get(Alert, alert_id)

    if alert is None:
        raise HTTPException(
            status_code=404,
            detail="Alert not found"
        )

    return alert

@router.patch("/{alert_id}", response_model=AlertResponse)
def update_alert(
    alert_id: int,
    alert_data: AlertUpdate,
    db: Session = Depends(get_db)
):
    alert = db.get(Alert, alert_id)

    if alert is None:
        raise HTTPException(
            status_code=404,
            detail="Alert not found"
        )

    alert.status = alert_data.status

    db.commit()
    db.refresh(alert)

    return alert