from fastapi import FastAPI
from app.api.assets import router as assets_router
from app.api.measurements import router as measurements_router
from app.api.alerts import router as alerts_router

app = FastAPI(
    title="SmartMaintain API",
    description="IoT Predictive Maintenance Platform",
    version="1.0.0"
)

app.include_router(assets_router)
app.include_router(measurements_router)
app.include_router(alerts_router)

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
