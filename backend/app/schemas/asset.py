
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class AssetCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=100)
    asset_type: str = Field(min_length=1, max_length=50)
    location: str = Field(min_length=1, max_length=100)


class AssetResponse(BaseModel):
    id: int
    name: str
    asset_type: str
    location: str
    status: str

    model_config = ConfigDict(from_attributes=True)


class TelemetryStatus(BaseModel):
    status: Literal["recent", "stale", "no_readings"]
    last_measured_at: AwareDatetime | None


class AssetReadResponse(AssetResponse):
    telemetry: TelemetryStatus


class AssetListResponse(BaseModel):
    items: list[AssetReadResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
