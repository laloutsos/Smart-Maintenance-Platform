from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.models.prediction_warning import PredictionWarning
from app.services import mqtt_subscriber, prediction_warnings
from tests.support import demo_failure_model, telemetry_message


def test_ingestion_records_contiguous_elevated_readings_as_one_warning(client, database, asset_id, monkeypatch):
    monkeypatch.setattr(mqtt_subscriber, "SessionLocal", sessionmaker(bind=database))
    monkeypatch.setattr(prediction_warnings, "get_failure_model", demo_failure_model)
    url = f"/api/v1/assets/{asset_id}/measurements/"
    anchor = datetime.now(timezone.utc) - timedelta(minutes=1)
    baseline = {"temperature_c": 60, "power_kw": 4, "vibration_mm_s": 2}
    for step in range(12, 0, -1):
        measured_at = anchor - timedelta(minutes=step * 5)
        assert client.post(url, json={**baseline, "measured_at": measured_at.isoformat()}).status_code == 201

    def publish(second, temperature):
        readings = {
            **baseline,
            "temperature_c": temperature,
            "measured_at": (anchor + timedelta(seconds=second)).isoformat(),
        }
        mqtt_subscriber.on_message(None, None, telemetry_message(asset_id, readings))

    publish(0, 75)
    publish(1, 76)
    publish(0, 60)  # Delayed packet cannot close the active warning.
    with Session(database) as db:
        rows = db.scalars(select(PredictionWarning)).all()
        assert len(rows) == 1
        assert rows[0].ended_at is None
        assert rows[0].model_version == demo_failure_model().version

    publish(2, 60)
    publish(3, 75)
    with Session(database) as db:
        rows = db.scalars(select(PredictionWarning).order_by(PredictionWarning.occurred_at)).all()
        assert len(rows) == 2
        assert rows[0].ended_at is not None
        assert rows[1].ended_at is None


def test_timeline_links_the_warning_order_and_calculates_lead_time(client, database, asset_id, make_asset):
    issued = datetime(2024, 6, 11, 10, 0, tzinfo=timezone.utc)
    with Session(database) as db:
        warning = PredictionWarning(
            asset_id=asset_id,
            occurred_at=issued,
            measured_at=issued,
            last_seen_at=issued,
            forecast_until=issued + timedelta(hours=2),
            score=0.95,
            threshold=0.8,
            model_version=demo_failure_model().version,
        )
        db.add(warning)
        db.flush()
        warning_id = warning.id
        db.commit()

    order = {
        "asset_id": asset_id,
        "prediction_warning_id": warning_id,
        "title": "Investigate the warning",
        "description": "Check the pump bearings.",
    }
    unrelated = make_asset("Another pump")
    assert client.post("/api/v1/work-orders/", json={**order, "asset_id": unrelated}).status_code == 400
    created = client.post("/api/v1/work-orders/", json=order)
    assert created.status_code == 201
    assert client.post("/api/v1/work-orders/", json=order).status_code == 409
    order_id = created.json()["id"]

    response = client.patch(
        f"/api/v1/work-orders/{order_id}",
        json={
            "status": "completed",
            "outcome": "confirmed_failure",
            "failure_occurred_at": (issued + timedelta(minutes=75)).isoformat(),
        },
    )
    assert response.status_code == 200
    timeline = client.get(f"/api/v1/assets/{asset_id}/timeline/", params={"event_type": "prediction_warning"}).json()
    assert timeline["total"] == 1
    event = timeline["items"][0]
    assert event["id"] == f"prediction_warning:{warning_id}"
    assert event["work_order_id"] == order_id
    assert event["prediction_warning"]["warning_lead_minutes"] == 75
    assert event["prediction_warning"]["forecast_until"] == "2024-06-11T12:00:00Z"

    exact = client.get(f"/api/v1/assets/{asset_id}/timeline/", params={"warning_id": warning_id})
    assert exact.status_code == 200 and exact.json()["items"] == [event]
    other_asset = client.get(f"/api/v1/assets/{unrelated}/timeline/", params={"warning_id": warning_id})
    assert other_asset.status_code == 200 and other_asset.json()["items"] == []
