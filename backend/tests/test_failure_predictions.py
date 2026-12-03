from datetime import datetime, timedelta, timezone
from math import exp

import pytest

from app.api import failure_predictions
from app.services.failure_prediction import get_failure_model
from tests.support import app, demo_failure_model


NOW = datetime(2026, 12, 2, 12, 2, tzinfo=timezone.utc)


@pytest.fixture
def fitted_model(monkeypatch):
    model = demo_failure_model()
    monkeypatch.setitem(app.dependency_overrides, get_failure_model, lambda: model)
    monkeypatch.setattr(failure_predictions, "utc_now", lambda: NOW)
    return model


def post_reading(client, asset_id, measured_at, temperature=60):
    response = client.post(
        f"/api/v1/assets/{asset_id}/measurements/",
        json={
            "measured_at": measured_at.isoformat(),
            "temperature_c": temperature,
            "vibration_mm_s": 2.0,
            "power_kw": 4.0,
        },
    )
    assert response.status_code == 201


def test_forecast_uses_latest_complete_history_and_ignores_future_readings(client, asset_id, fitted_model):
    for step in range(12, 0, -1):
        post_reading(client, asset_id, NOW - timedelta(minutes=step * 5))
    post_reading(client, asset_id, NOW - timedelta(seconds=5), temperature=65)
    post_reading(client, asset_id, NOW, temperature=70)
    post_reading(client, asset_id, NOW + timedelta(minutes=5), temperature=150)

    response = client.get(f"/api/v1/assets/{asset_id}/failure-prediction")

    assert response.status_code == 200
    forecast = response.json()
    assert forecast["status"] == "ready"
    assert forecast["score"] == pytest.approx(1 / (1 + exp(-2)))
    assert forecast["threshold"] == fitted_model.threshold
    assert forecast["elevated"] is True
    assert forecast["measured_at"] == "2026-12-02T12:02:00Z"
    assert forecast["forecast_until"] == "2026-12-02T14:02:00Z"


def test_forecast_waits_for_a_reading_in_each_bucket(client, asset_id, fitted_model):
    for step in range(13):
        if step != 6:
            post_reading(client, asset_id, NOW - timedelta(minutes=step * 5))

    response = client.get(f"/api/v1/assets/{asset_id}/failure-prediction")

    assert response.status_code == 200
    assert response.json()["status"] == "insufficient_history"
    assert response.json()["score"] is None


def test_forecast_reports_stale_and_unsupported_equipment(client, asset_id, make_asset, fitted_model):
    post_reading(client, asset_id, NOW - timedelta(minutes=5))
    assert client.get(f"/api/v1/assets/{asset_id}/failure-prediction").json()["status"] == "stale"

    fan = make_asset("Service fan", "Fan")
    assert client.get(f"/api/v1/assets/{fan}/failure-prediction").json()["status"] == "unsupported_asset"
    assert client.get("/api/v1/assets/9999/failure-prediction").status_code == 404


def test_forecast_reports_missing_model(client, asset_id, monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, get_failure_model, lambda: None)

    assert client.get(f"/api/v1/assets/{asset_id}/failure-prediction").json()["status"] == "model_unavailable"
