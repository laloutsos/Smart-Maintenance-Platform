from datetime import datetime, timedelta, timezone
from math import isfinite

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.time_window import to_utc
from app.models.asset import Asset
from app.models.prediction_warning import PredictionWarning
from app.models.sensor_measurement import SensorMeasurement
from app.services.failure_features import LOOKBACK_STEPS, SAMPLE_INTERVAL, Reading, sample_bucket
from app.services.failure_prediction import FailureModel, get_failure_model


SUPPORTED_ASSET_TYPES = {"pump", "centrifugal pump"}
TELEMETRY_STALE_AFTER = timedelta(minutes=5)


def sensor_values(reading: SensorMeasurement) -> Reading:
    return reading.temperature_c, reading.vibration_mm_s, reading.power_kw


def sample_history(db: Session, latest: SensorMeasurement, measured_at: datetime) -> list[Reading]:
    current_bucket = sample_bucket(measured_at)
    first_bucket = current_bucket - LOOKBACK_STEPS * SAMPLE_INTERVAL
    rows = db.scalars(
        select(SensorMeasurement)
        .where(
            SensorMeasurement.asset_id == latest.asset_id,
            SensorMeasurement.measured_at >= first_bucket,
            SensorMeasurement.measured_at < current_bucket,
        )
        .order_by(SensorMeasurement.measured_at, SensorMeasurement.id)
    )
    # The last reading in each complete bucket approximates the training cadence.
    by_bucket = {sample_bucket(to_utc(row.measured_at)): sensor_values(row) for row in rows}
    if len(by_bucket) != LOOKBACK_STEPS:
        return []
    return [*by_bucket.values(), sensor_values(latest)]


def score_measurement(
    db: Session, model: FailureModel, measurement: SensorMeasurement, measured_at: datetime,
) -> float | None:
    window = sample_history(db, measurement, measured_at)
    if not window or not all(isfinite(value) for reading in window for value in reading):
        return None
    try:
        score = model.score(window)
    except ArithmeticError:
        return None
    return score if isfinite(score) else None


def record_prediction_warning(db: Session, asset: Asset, measurement: SensorMeasurement) -> None:
    if asset.asset_type.casefold() not in SUPPORTED_ASSET_TYPES:
        return
    model = get_failure_model()
    if model is None:
        return

    measured_at = to_utc(measurement.measured_at)
    as_of = datetime.now(timezone.utc)
    if not timedelta() <= as_of - measured_at < TELEMETRY_STALE_AFTER:
        return
    latest_id = db.scalar(
        select(SensorMeasurement.id)
        .where(SensorMeasurement.asset_id == asset.id, SensorMeasurement.measured_at <= as_of)
        .order_by(SensorMeasurement.measured_at.desc(), SensorMeasurement.id.desc())
        .limit(1)
    )
    if latest_id != measurement.id:
        return

    score = score_measurement(db, model, measurement, measured_at)
    if score is None:
        return

    previous = db.scalar(
        select(PredictionWarning)
        .where(PredictionWarning.asset_id == asset.id)
        .order_by(PredictionWarning.occurred_at.desc())
        .limit(1)
    )
    if previous is not None:
        latest_warning_time = to_utc(previous.last_seen_at)
        if measured_at <= latest_warning_time:
            return

        if previous.ended_at is None:
            same_episode = (
                previous.model_version == model.version
                and measured_at - latest_warning_time < TELEMETRY_STALE_AFTER
            )
            if score >= model.threshold and same_episode:
                previous.last_seen_at = measured_at
                return
            previous.ended_at = min(as_of, latest_warning_time + TELEMETRY_STALE_AFTER)
            previous.last_seen_at = measured_at

    if score >= model.threshold:
        db.add(PredictionWarning(
            asset_id=asset.id,
            occurred_at=as_of,
            measured_at=measured_at,
            last_seen_at=measured_at,
            forecast_until=measured_at + timedelta(minutes=model.horizon_minutes),
            score=score,
            threshold=model.threshold,
            model_version=model.version,
        ))
