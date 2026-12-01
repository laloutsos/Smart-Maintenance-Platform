from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class WorkOrderCreate(BaseModel):
    asset_id: int = Field(gt=0)
    alert_id: int | None = Field(default=None, gt=0)

    title: str = Field(min_length=3, max_length=150)
    description: str = Field(min_length=1)

    priority: Literal["low", "medium", "high", "critical"] = "medium"


class WorkOrderResponse(BaseModel):
    id: int
    asset_id: int
    alert_id: int | None

    title: str
    description: str

    priority: str
    status: str

    created_at: datetime
    completed_at: datetime | None
    diagnosis: str | None = None
    intervention: str | None = None

    model_config = ConfigDict(from_attributes=True)


class WorkOrderListResponse(BaseModel):
    items: list[WorkOrderResponse]
    total: int
    page: int
    page_size: int
    total_pages: int

class WorkOrderUpdate(BaseModel):
    status: Literal[
        "open",
        "in_progress",
        "completed",
        "cancelled"
    ]
    diagnosis: str | None = Field(default=None, max_length=4000)
    intervention: str | None = Field(default=None, max_length=4000)

    @field_validator("diagnosis", "intervention")
    @classmethod
    def normalize_note(cls, value: str | None) -> str | None:
        return (value.strip() or None) if value is not None else None
