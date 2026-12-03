"""Sensor feature definitions shared by training and live inference."""

from datetime import datetime, timedelta
from statistics import fmean

SAMPLE_MINUTES = 5
SAMPLE_INTERVAL = timedelta(minutes=SAMPLE_MINUTES)
LOOKBACK_STEPS = 60 // SAMPLE_MINUTES
SENSORS = ("temperature_c", "vibration_mm_s", "power_kw")
FEATURE_COLUMNS = [
    f"{sensor}_{statistic}"
    for sensor in SENSORS
    for statistic in ("current", "mean_60m", "change_60m")
]
Reading = tuple[float, float, float]


def sample_bucket(timestamp: datetime) -> datetime:
    return timestamp.replace(second=0, microsecond=0) - timedelta(minutes=timestamp.minute % SAMPLE_MINUTES)


def features_for_window(window: list[Reading]) -> list[float]:
    features = []
    for values in zip(*window, strict=True):
        features.extend((values[-1], round(fmean(values), 4), round(values[-1] - values[0], 4)))
    return features
