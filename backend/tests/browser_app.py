"""Isolated API server for the Playwright suite."""

from threading import Lock

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from tests.support import app, create_test_database, demo_failure_model, get_db, telemetry_message
from app.schemas.sensor_measurement import SensorMeasurementCreate
from app.services import mqtt_subscriber, prediction_warnings
from app.services.failure_prediction import get_failure_model


database = create_test_database()
# The in-memory SQLite engine shares one connection across requests.
database_lock = Lock()


def test_session():
    return Session(database, autoflush=False)


def get_test_db():
    with database_lock, test_session() as session:
        yield session


app.dependency_overrides[get_db] = get_test_db
mqtt_subscriber.SessionLocal = test_session
app.dependency_overrides[get_failure_model] = demo_failure_model
prediction_warnings.get_failure_model = demo_failure_model

browser_app = FastAPI()
browser_app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:4173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@browser_app.post("/__tests__/reset", status_code=status.HTTP_204_NO_CONTENT)
def reset():
    global database
    with database_lock:
        previous_database = database
        database = create_test_database()
        previous_database.dispose()


@browser_app.post("/__tests__/telemetry/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def publish_telemetry(asset_id: int, measurement: SensorMeasurementCreate):
    message = telemetry_message(asset_id, measurement.model_dump(mode="json", exclude_none=True))
    with database_lock:
        mqtt_subscriber.on_message(None, None, message)


browser_app.mount("/", app)
