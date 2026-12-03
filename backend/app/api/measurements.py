from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.time_window import TimeWindow, to_utc
from app.database import get_db
from app.models.asset import Asset
from app.models.sensor_measurement import SensorMeasurement
from app.schemas.sensor_measurement import (
    SensorMeasurementCreate,
    SensorMeasurementResponse,
    SensorMeasurementListResponse
)


router = APIRouter(
    prefix="/api/v1/assets/{asset_id}/measurements",
    tags=["Sensor Measurements"]
)


@router.post(
    "/",
    response_model=SensorMeasurementResponse,
    status_code=status.HTTP_201_CREATED
)
def create_measurement(
    asset_id: int,
    measurement_data: SensorMeasurementCreate,
    db: Session = Depends(get_db)
):
    asset = db.get(Asset, asset_id)

    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found"
        )

    measurement = SensorMeasurement(
        asset_id=asset_id,
        temperature_c=measurement_data.temperature_c,
        vibration_mm_s=measurement_data.vibration_mm_s,
        power_kw=measurement_data.power_kw
    )

    if measurement_data.measured_at is not None:
        measured_at = measurement_data.measured_at
        measurement.measured_at = to_utc(measured_at) if measured_at.tzinfo is not None else measured_at

    db.add(measurement)
    db.commit()
    db.refresh(measurement)

    return measurement


@router.get(
    "/",
    response_model=SensorMeasurementListResponse
)
def get_measurements(
    asset_id: int,
    time_window: TimeWindow,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    order: Literal["asc", "desc"] = Query(default="desc"),
    db: Session = Depends(get_db)
):
    asset = db.get(Asset, asset_id)

    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Asset not found"
        )

    query = db.query(SensorMeasurement).filter(
        SensorMeasurement.asset_id == asset_id
    )

    start, end = time_window
    if start is not None:
        query = query.filter(SensorMeasurement.measured_at >= start)
    if end is not None:
        query = query.filter(SensorMeasurement.measured_at <= end)

    ordering = (SensorMeasurement.measured_at.asc(), SensorMeasurement.id.asc())
    if order == "desc":
        ordering = (SensorMeasurement.measured_at.desc(), SensorMeasurement.id.desc())

    total = query.count()
    offset = (page - 1) * page_size
    measurements = (
        query
        .order_by(*ordering)
        .offset(offset)
        .limit(page_size)
        .all()
    )

    total_pages = (total + page_size - 1) // page_size

    return SensorMeasurementListResponse(
        items=measurements,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )
