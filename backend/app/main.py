
from fastapi import FastAPI

from app.api.assets import router as assets_router

app = FastAPI(
    title="SmartMaintain API",
    description="IoT Predictive Maintenance Platform",
    version="1.0.0"
)

app.include_router(assets_router)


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
