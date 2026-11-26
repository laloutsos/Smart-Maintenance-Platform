from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class SensorMeasurementCreate(BaseModel):
    temperature_c: float = Field(allow_inf_nan=False)
    vibration_mm_s: float = Field(ge=0, allow_inf_nan=False)
    power_kw: float = Field(ge=0, allow_inf_nan=False)
    measured_at: datetime | None = None


class SensorMeasurementResponse(BaseModel):
    id: int
    asset_id: int
    temperature_c: float
    vibration_mm_s: float
    power_kw: float
    measured_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SensorMeasurementListResponse(BaseModel):
    items: list[SensorMeasurementResponse]
    total: int
    page: int
    page_size: int
    total_pages: int