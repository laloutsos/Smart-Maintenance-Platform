from datetime import datetime

from app.api.time_window import to_utc


def warning_lead_minutes(
    occurred_at: datetime, forecast_until: datetime, failure_occurred_at: datetime | None,
) -> float | None:
    if failure_occurred_at is None:
        return None

    issued = to_utc(occurred_at)
    failed = to_utc(failure_occurred_at)
    if issued < failed <= to_utc(forecast_until):
        return round((failed - issued).total_seconds() / 60, 2)
    return None
