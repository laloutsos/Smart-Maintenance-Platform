from datetime import datetime

from pydantic import BaseModel

from app.schemas.sensor_measurement import SensorMeasurementResponse
from app.schemas.work_order import WorkOrderResponse


class CompletedWorkOrderResponse(WorkOrderResponse):
    completed_at: datetime


class MaintenanceHistoryEntry(BaseModel):
    work_order: CompletedWorkOrderResponse
    measurement_before: SensorMeasurementResponse | None
    measurement_after: SensorMeasurementResponse | None


class MaintenanceHistoryResponse(BaseModel):
    items: list[MaintenanceHistoryEntry]
    total: int
    page: int
    page_size: int
    total_pages: int
    measurement_window_hours: int
