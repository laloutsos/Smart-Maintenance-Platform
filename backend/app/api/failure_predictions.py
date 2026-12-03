from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.assets import utc_now
from app.api.time_window import to_utc
from app.database import get_db
from app.models.asset import Asset
from app.models.sensor_measurement import SensorMeasurement
from app.services.failure_prediction import FailureModel, get_failure_model
from app.services.prediction_warnings import SUPPORTED_ASSET_TYPES, TELEMETRY_STALE_AFTER, score_measurement


router = APIRouter(prefix="/api/v1/assets", tags=["Failure Predictions"])


class FailurePrediction(BaseModel):
    status: Literal["ready", "unsupported_asset", "model_unavailable", "insufficient_history", "stale"]
    model: str | None = None
    horizon_minutes: int | None = None
    measured_at: AwareDatetime | None = None
    forecast_until: AwareDatetime | None = None
    score: float | None = None
    threshold: float | None = None
    elevated: bool | None = None


@router.get("/{asset_id}/failure-prediction", response_model=FailurePrediction)
def get_failure_prediction(
    asset_id: int,
    model: Annotated[FailureModel | None, Depends(get_failure_model)],
    db: Session = Depends(get_db),
):
    asset = db.get(Asset, asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail="Asset not found")
    if asset.asset_type.casefold() not in SUPPORTED_ASSET_TYPES:
        return FailurePrediction(status="unsupported_asset")
    if model is None:
        return FailurePrediction(status="model_unavailable")

    as_of = utc_now()
    latest = db.scalar(
        select(SensorMeasurement)
        .where(SensorMeasurement.asset_id == asset_id, SensorMeasurement.measured_at <= as_of)
        .order_by(SensorMeasurement.measured_at.desc(), SensorMeasurement.id.desc())
        .limit(1)
    )
    metadata = {"model": model.name, "horizon_minutes": model.horizon_minutes}
    if latest is None:
        return FailurePrediction(status="insufficient_history", **metadata)

    measured_at = to_utc(latest.measured_at)
    if as_of - measured_at >= TELEMETRY_STALE_AFTER:
        return FailurePrediction(status="stale", measured_at=measured_at, **metadata)

    score = score_measurement(db, model, latest, measured_at)
    if score is None:
        return FailurePrediction(status="insufficient_history", measured_at=measured_at, **metadata)
    return FailurePrediction(
        status="ready",
        measured_at=measured_at,
        forecast_until=measured_at + timedelta(minutes=model.horizon_minutes),
        score=score,
        threshold=model.threshold,
        elevated=score >= model.threshold,
        **metadata,
    )
