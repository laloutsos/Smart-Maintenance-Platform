from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from app.api.time_window import to_utc
from app.services.status_groups import OPERATIONAL_ASSET_STATUSES
from app.database import get_db
from app.models.alert import Alert
from app.models.asset import Asset
from app.models.prediction_warning import PredictionWarning
from app.models.sensor_measurement import SensorMeasurement
from app.models.work_order import WorkOrder
from app.schemas.asset import (
    AssetCreate,
    AssetListResponse,
    AssetReadResponse,
    AssetResponse,
    TelemetryStatus,
)
from app.schemas.maintenance_history import MaintenanceHistoryEntry, MaintenanceHistoryResponse
from app.services.prediction_warnings import TELEMETRY_STALE_AFTER


MEASUREMENT_WINDOW_HOURS = 24

router = APIRouter(
    prefix="/api/v1/assets",
    tags=["Assets"]
)



def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def latest_measurement_at(as_of: datetime):
    return (
        select(SensorMeasurement.measured_at)
        .where(
            SensorMeasurement.asset_id == Asset.id,
            SensorMeasurement.measured_at <= as_of,
        )
        .order_by(SensorMeasurement.measured_at.desc())
        .limit(1)
        .correlate(Asset)
        .scalar_subquery()
    )


def asset_with_telemetry(
    asset: Asset, last_measured_at: datetime | None, as_of: datetime,
) -> AssetReadResponse:
    telemetry_status = "no_readings"
    if last_measured_at is not None:
        last_measured_at = to_utc(last_measured_at)
        telemetry_status = "recent" if as_of - last_measured_at < TELEMETRY_STALE_AFTER else "stale"

    return AssetReadResponse(
        **AssetResponse.model_validate(asset).model_dump(),
        telemetry=TelemetryStatus(status=telemetry_status, last_measured_at=last_measured_at),
    )


# CREATE
@router.post(
    "/",
    response_model=AssetResponse,
    status_code=status.HTTP_201_CREATED
)
def create_asset(
    asset: AssetCreate,
    db: Session = Depends(get_db)
):
    new_asset = Asset(
        name=asset.name,
        asset_type=asset.asset_type,
        location=asset.location
    )

    db.add(new_asset)
    db.commit()
    db.refresh(new_asset)

    return new_asset


# READ ALL - Pagination, Filtering and Search
@router.get(
    "/",
    response_model=AssetListResponse
)
def get_assets(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    asset_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    operational_only: bool = False,
    search: str | None = Query(default=None),
    db: Session = Depends(get_db)
):
    query = db.query(Asset)

    if operational_only:
        query = query.filter(func.lower(Asset.status).in_(OPERATIONAL_ASSET_STATUSES))

    # Filter by asset type
    if asset_type:
        query = query.filter(
            Asset.asset_type.ilike(asset_type)
        )

    # Filter by status
    if status_filter:
        query = query.filter(
            Asset.status.ilike(status_filter)
        )

    # Search by name or location
    if search and search.strip():
        search_term = f"%{search.strip()}%"

        query = query.filter(
            or_(
                Asset.name.ilike(search_term),
                Asset.location.ilike(search_term)
            )
        )

    # Count total matching records before pagination
    total = query.count()

    # Calculate pagination
    offset = (page - 1) * page_size

    as_of = utc_now()
    rows = (
        query.add_columns(latest_measurement_at(as_of))
        .order_by(Asset.id.asc())
        .offset(offset)
        .limit(page_size)
        .all()
    )

    total_pages = (total + page_size - 1) // page_size

    return AssetListResponse(
        items=[asset_with_telemetry(asset, measured_at, as_of) for asset, measured_at in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )


# READ ONE
@router.get(
    "/{asset_id}",
    response_model=AssetReadResponse
)
def get_asset(
    asset_id: int,
    db: Session = Depends(get_db)
):
    as_of = utc_now()
    row = db.query(Asset, latest_measurement_at(as_of)).filter(Asset.id == asset_id).one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")

    asset, measured_at = row
    return asset_with_telemetry(asset, measured_at, as_of)


def measurement_within_window(
    measurement: SensorMeasurement | None, completed_at: datetime
) -> SensorMeasurement | None:
    if measurement is None:
        return None

    measured_at = measurement.measured_at
    if completed_at.tzinfo is not None:
        completed_at = completed_at.astimezone(timezone.utc)
        measured_at = measured_at.astimezone(timezone.utc)
    if abs(measured_at - completed_at) <= timedelta(hours=MEASUREMENT_WINDOW_HOURS):
        return measurement
    return None


@router.get("/{asset_id}/maintenance-history/", response_model=MaintenanceHistoryResponse)
def get_maintenance_history(
    asset_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if db.get(Asset, asset_id) is None:
        raise HTTPException(status_code=404, detail="Asset not found")

    completed_orders = db.query(WorkOrder).select_from(WorkOrder).filter(
        WorkOrder.asset_id == asset_id,
        WorkOrder.status == "completed",
        WorkOrder.completed_at.is_not(None),
    )
    total = completed_orders.count()

    # Find the adjacent readings for each order using the asset/time index.
    readings = (
        select(SensorMeasurement.id)
        .where(SensorMeasurement.asset_id == WorkOrder.asset_id)
        .correlate(WorkOrder)
        .limit(1)
    )
    before_id = (
        readings.where(SensorMeasurement.measured_at <= WorkOrder.completed_at)
        .order_by(SensorMeasurement.measured_at.desc(), SensorMeasurement.id.desc())
        .scalar_subquery()
    )
    after_id = (
        readings.where(SensorMeasurement.measured_at > WorkOrder.completed_at)
        .order_by(SensorMeasurement.measured_at, SensorMeasurement.id)
        .scalar_subquery()
    )
    before = aliased(SensorMeasurement)
    after = aliased(SensorMeasurement)
    rows = (
        completed_orders.add_columns(before, after)
        .outerjoin(before, before.id == before_id)
        .outerjoin(after, after.id == after_id)
        .order_by(WorkOrder.completed_at.desc(), WorkOrder.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return MaintenanceHistoryResponse(
        items=[
            MaintenanceHistoryEntry(
                work_order=order,
                measurement_before=measurement_within_window(previous, order.completed_at),
                measurement_after=measurement_within_window(following, order.completed_at),
            )
            for order, previous, following in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=(total + page_size - 1) // page_size,
        measurement_window_hours=MEASUREMENT_WINDOW_HOURS,
    )


# UPDATE
@router.put(
    "/{asset_id}",
    response_model=AssetResponse
)
def update_asset(
    asset_id: int,
    asset_data: AssetCreate,
    db: Session = Depends(get_db)
):
    asset = db.get(Asset, asset_id)

    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found"
        )

    asset.name = asset_data.name
    asset.asset_type = asset_data.asset_type
    asset.location = asset_data.location

    db.commit()
    db.refresh(asset)

    return asset


# DELETE
@router.delete(
    "/{asset_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
def delete_asset(
    asset_id: int,
    db: Session = Depends(get_db)
):
    asset = db.get(Asset, asset_id, with_for_update=True)

    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found"
        )

    for model, records in (
        (SensorMeasurement, "sensor measurements"),
        (Alert, "alerts"),
        (PredictionWarning, "ML warnings"),
        (WorkOrder, "work orders"),
    ):
        if db.query(model.id).filter(model.asset_id == asset_id).first() is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Cannot delete an asset with existing {records}",
            )

    db.delete(asset)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if getattr(error.orig, "sqlstate", None) == "23503":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete an asset with linked records",
            ) from error
        raise

    return Response(status_code=status.HTTP_204_NO_CONTENT)