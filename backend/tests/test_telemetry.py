import pytest
from sqlalchemy.orm import sessionmaker

from app.services import mqtt_subscriber
from app.services.anomaly_detector import detect_anomalies
from tests.support import telemetry_message


BASELINE = {"temperature_c": 80, "vibration_mm_s": 5, "power_kw": 8}


@pytest.mark.parametrize(
    ("readings", "expected"),
    [
        (BASELINE, []),
        ({**BASELINE, "temperature_c": 90}, [("temperature", "warning", 80)]),
        ({**BASELINE, "temperature_c": 95}, [("temperature", "high", 90)]),
        (
            {"temperature_c": 96, "vibration_mm_s": 6.5, "power_kw": 8.5},
            [("temperature", "critical", 95), ("vibration", "high", 6), ("power", "warning", 8)],
        ),
    ],
)
def test_threshold_boundaries(readings, expected):
    anomalies = detect_anomalies(readings)
    assert [(item["sensor"], item["severity"], item["threshold"]) for item in anomalies] == expected


@pytest.fixture
def publish(database, monkeypatch):
    monkeypatch.setattr(mqtt_subscriber, "SessionLocal", sessionmaker(bind=database))

    def publish_to_asset(asset_id, **readings):
        mqtt_subscriber.on_message(None, None, telemetry_message(asset_id, {**BASELINE, **readings}))

    return publish_to_asset


def test_ingestion_groups_alerts_escalates_orders_and_reopens_a_new_incident(client, asset_id, publish):
    alert_url = "/api/v1/alerts/"
    orders_url = "/api/v1/work-orders/"
    publish(asset_id, temperature_c=85)
    alert = client.get(alert_url).json()["items"][0]
    assert alert["severity"] == "warning"
    assert client.get(orders_url).json()["total"] == 0

    publish(asset_id, temperature_c=93)
    order = client.get(orders_url, params={"alert_id": alert["id"]}).json()["items"][0]
    assert order["priority"] == "high"

    publish(asset_id, temperature_c=98)
    publish(asset_id, temperature_c=85)
    grouped = client.get(alert_url, params={"asset_id": asset_id, "severity": "critical"}).json()
    assert grouped["total"] == 1
    assert grouped["items"][0]["id"] == alert["id"]
    assert grouped["items"][0]["occurrence_count"] == 4
    assert client.get(orders_url).json()["total"] == 1
    assert client.get(f"{orders_url}{order['id']}").json()["priority"] == "critical"

    updated = client.patch(f"{alert_url}{alert['id']}", json={"status": "in_progress"})
    assert updated.json()["status"] == "in_progress"
    assert client.get(alert_url, params={"status": "in_progress"}).json()["total"] == 1
    assert client.patch(f"{alert_url}{alert['id']}", json={"status": "resolved"}).status_code == 200

    publish(asset_id, temperature_c=98)
    fresh = client.get(alert_url, params={"status": "open"}).json()["items"][0]
    assert fresh["id"] != alert["id"] and fresh["occurrence_count"] == 1
    assert client.get(orders_url).json()["total"] == 2
    assert client.get(f"/api/v1/assets/{asset_id}/measurements/").json()["total"] == 5


def test_unknown_asset_or_malformed_payload_does_not_store_measurements(client, asset_id, publish):
    publish(asset_id, temperature_c="invalid")
    publish(999, temperature_c=98)

    assert client.get(f"/api/v1/assets/{asset_id}/measurements/").json()["total"] == 0
    assert client.get("/api/v1/alerts/").json()["total"] == 0
    assert client.get("/api/v1/work-orders/").json()["total"] == 0
