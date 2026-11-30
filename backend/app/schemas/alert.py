from datetime import datetime
from pydantic import BaseModel, ConfigDict
from typing import Literal

class AlertResponse(BaseModel):
    id: int
    asset_id: int
    sensor: str
    value: float
    threshold: float
    message: str
    severity: str
    status: str
    detected_at: datetime
    last_seen_at: datetime
    occurrence_count: int

    model_config = ConfigDict(from_attributes=True)


class AlertListResponse(BaseModel):
    items: list[AlertResponse]
    total: int
    page: int
    page_size: int
    total_pages: int

class AlertUpdate(BaseModel):
    status: Literal["open", "in_progress", "resolved"]