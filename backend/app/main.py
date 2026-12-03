from fastapi import FastAPI
from app.api.assets import router as assets_router
from app.api.dashboard import router as dashboard_router
from app.api.failure_predictions import router as failure_predictions_router
from app.api.ml_report import router as ml_report_router
from app.api.measurements import router as measurements_router
from app.api.timeline import router as timeline_router
from app.api.alerts import router as alerts_router
from app.api.work_orders import router as work_orders_router
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="SmartMaintain API",
    description="IoT Predictive Maintenance Platform",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(dashboard_router)
app.include_router(ml_report_router)
app.include_router(assets_router)
app.include_router(measurements_router)
app.include_router(failure_predictions_router)
app.include_router(timeline_router)
app.include_router(alerts_router)
app.include_router(work_orders_router)

@app.get("/")
def root():
    return {
        "message": "Welcome to SmartMaintain API"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }
