from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, HTTPException, Query
from pydantic import AwareDatetime


def to_utc(timestamp: datetime) -> datetime:
    if timestamp.tzinfo is None:
        return timestamp.replace(tzinfo=timezone.utc)
    return timestamp.astimezone(timezone.utc)


def get_time_window(
    start_at: Annotated[AwareDatetime | None, Query(description="Inclusive start of the time window")] = None,
    end_at: Annotated[AwareDatetime | None, Query(description="Inclusive end of the time window")] = None,
) -> tuple[datetime | None, datetime | None]:
    start = to_utc(start_at) if start_at is not None else None
    end = to_utc(end_at) if end_at is not None else None
    if start is not None and end is not None and start > end:
        raise HTTPException(status_code=422, detail="start_at must be on or before end_at")
    return start, end


TimeWindow = Annotated[tuple[datetime | None, datetime | None], Depends(get_time_window)]
