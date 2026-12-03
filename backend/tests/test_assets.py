from datetime import datetime, timedelta, timezone

import pytest

from app.api import assets


def test_delete_asset_without_history(client, asset_id):
    asset_url = f"/api/v1/assets/{asset_id}"

    response = client.delete(asset_url)

    assert response.status_code == 204, response.text
    assert response.content == b""
    assert client.get(asset_url).status_code == 404


def assert_asset_is_protected(client, asset_id, linked_records):
    asset_url = f"/api/v1/assets/{asset_id}"

    response = client.delete(asset_url)

    assert response.status_code == 409, response.text
    assert response.json()["detail"] == f"Cannot delete an asset with existing {linked_records}"
    assert client.get(asset_url).status_code == 200


def test_delete_asset_preserves_linked_measurement(client, asset_id):
    measurements_url = f"/api/v1/assets/{asset_id}/measurements/"
    created = client.post(
        measurements_url,
        json={"temperature_c": 72, "vibration_mm_s": 1.5, "power_kw": 4.2},
    )
    assert created.status_code == 201, created.text

    assert_asset_is_protected(client, asset_id, "sensor measurements")
    items = client.get(measurements_url).json()["items"]
    assert [measurement["id"] for measurement in items] == [created.json()["id"]]


def test_delete_asset_preserves_linked_alert(client, asset_id, alert_id):
    assert_asset_is_protected(client, asset_id, "alerts")
    assert client.get(f"/api/v1/alerts/{alert_id}").status_code == 200


def test_delete_asset_preserves_linked_work_order(client, asset_id):
    created = client.post(
        "/api/v1/work-orders/",
        json={"asset_id": asset_id, "title": "Check pump", "description": "Inspect the drive."},
    )
    assert created.status_code == 201, created.text

    assert_asset_is_protected(client, asset_id, "work orders")
    assert client.get(f"/api/v1/work-orders/{created.json()['id']}").status_code == 200


def test_inventory_search_filters_and_pagination(client, make_asset):
    first = make_asset("Water pump", "Pump", "North line")
    second = make_asset("Pressure pump", "Pump", "South line")
    make_asset("Cooling fan", "Fan", "South line")

    page = client.get("/api/v1/assets/", params={"search": "PUMP", "page": 2, "page_size": 1})
    assert page.status_code == 200, page.text
    assert page.json()["total"] == 2
    assert page.json()["total_pages"] == 2
    assert [asset["id"] for asset in page.json()["items"]] == [second]

    filtered = client.get(
        "/api/v1/assets/",
        params={"search": "north", "asset_type": "pump", "status": "active"},
    )
    assert [asset["id"] for asset in filtered.json()["items"]] == [first]


def test_asset_edit_keeps_identity_and_updates_search(client, asset_id):
    response = client.put(
        f"/api/v1/assets/{asset_id}",
        json={"name": "  Rebuilt pump  ", "asset_type": "Motor", "location": "Line 2"},
    )
    assert response.status_code == 200, response.text
    assert response.json() == {
        "id": asset_id,
        "name": "Rebuilt pump",
        "asset_type": "Motor",
        "location": "Line 2",
        "status": "active",
    }
    assert client.get("/api/v1/assets/", params={"search": "Workshop"}).json()["total"] == 0
    assert client.get("/api/v1/assets/", params={"search": "Line 2"}).json()["total"] == 1


def test_asset_rejects_blank_fields(client, asset_id):
    invalid = {"name": "   ", "asset_type": "Pump", "location": "Line 1"}

    assert client.post("/api/v1/assets/", json=invalid).status_code == 422
    assert client.put(f"/api/v1/assets/{asset_id}", json=invalid).status_code == 422
    assert client.get(f"/api/v1/assets/{asset_id}").json()["name"] == "Test pump"


@pytest.fixture
def telemetry_time(monkeypatch):
    now = datetime(2026, 1, 10, 12, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(assets, "utc_now", lambda: now)
    return now


def post_reading(client, asset_id, measured_at):
    result = client.post(
        f"/api/v1/assets/{asset_id}/measurements/",
        json={
            "temperature_c": 72,
            "vibration_mm_s": 1.5,
            "power_kw": 4.2,
            "measured_at": measured_at.isoformat(),
        },
    )
    assert result.status_code == 201, result.text


def test_asset_telemetry_without_readings(client, asset_id):
    response = client.get(f"/api/v1/assets/{asset_id}")
    assert response.status_code == 200
    assert response.json()["telemetry"] == {"status": "no_readings", "last_measured_at": None}
    assert client.get("/api/v1/assets/9999").status_code == 404


@pytest.mark.parametrize(("seconds_old", "expected_status"), [
    (299, "recent"),
    (300, "stale"),
    (301, "stale"),
])
def test_asset_telemetry_at_five_minute_boundary(client, asset_id, telemetry_time, seconds_old, expected_status):
    when = telemetry_time - timedelta(seconds=seconds_old)
    post_reading(client, asset_id, when.astimezone(timezone(timedelta(hours=2))))

    response = client.get(f"/api/v1/assets/{asset_id}")
    assert response.status_code == 200
    assert response.json()["telemetry"] == {
        "status": expected_status,
        "last_measured_at": when.isoformat().replace("+00:00", "Z"),
    }


def test_asset_list_telemetry_uses_each_assets_latest_observed_time(client, make_asset, telemetry_time):
    active = make_asset("North pump")
    inactive = make_asset("South pump")
    empty = make_asset("East pump")
    recent = telemetry_time - timedelta(minutes=1)
    old = telemetry_time - timedelta(minutes=30)
    post_reading(client, active, recent)
    post_reading(client, active, old)
    post_reading(client, inactive, old)
    post_reading(client, inactive, telemetry_time + timedelta(days=1))

    response = client.get("/api/v1/assets/", params={"search": "pump"})
    assert response.status_code == 200
    telemetry = {asset["id"]: asset["telemetry"] for asset in response.json()["items"]}
    assert telemetry == {
        active: {"status": "recent", "last_measured_at": recent.isoformat().replace("+00:00", "Z")},
        inactive: {"status": "stale", "last_measured_at": old.isoformat().replace("+00:00", "Z")},
        empty: {"status": "no_readings", "last_measured_at": None},
    }

    post_reading(client, inactive, recent)
    page = client.get("/api/v1/assets/", params={"page": 2, "page_size": 1}).json()
    assert page["total"] == 3
    assert [item["id"] for item in page["items"]] == [inactive]
    assert page["items"][0]["telemetry"]["status"] == "recent"
