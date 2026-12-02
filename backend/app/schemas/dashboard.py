from pydantic import BaseModel


class DashboardSummary(BaseModel):
    total_assets: int
    operational_assets: int
    active_alerts: int
    open_work_orders: int
