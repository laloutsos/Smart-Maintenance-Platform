from datetime import datetime, timezone

import pytest
from sqlalchemy.orm import Session

from app.models.alert import Alert
from app.models.work_order import WorkOrder


@pytest.fixture
def timeline_records(database, asset_id, make_asset):
    other_asset_id = make_asset("Cooling fan")
    failure_time = datetime(2024, 6, 11, 9, tzinfo=timezone.utc)
    detection_time = datetime(2024, 6, 11, 10, tzinfo=timezone.utc)
    completion_time = datetime(2024, 6, 11, 12, tzinfo=timezone.utc)

    with Session(database) as session:
        alert = Alert(
            asset_id=asset_id, sensor="temperature", value=95, threshold=90,
            message="High temperature", detected_at=detection_time, status="resolved",
        )
        other_alert = Alert(
            asset_id=other_asset_id, sensor="vibration", value=8, threshold=7,
            message="High vibration", detected_at=detection_time,
        )
        session.add_all([alert, other_alert])
        session.flush()

        repair = WorkOrder(
            asset_id=asset_id, alert_id=alert.id, title="Replace bearing", description="Repair",
            status="completed", outcome="confirmed_failure", failure_occurred_at=failure_time,
            completed_at=completion_time,
        )
        service = WorkOrder(
            asset_id=asset_id, title="Clean filter", description="Service",
            status="completed", outcome="preventive_maintenance", completed_at=completion_time,
        )
        undated_failure = WorkOrder(
            asset_id=asset_id, title="Inspect pump", description="Investigation",
            status="in_progress", outcome="confirmed_failure",
        )
        other_repair = WorkOrder(
            asset_id=other_asset_id, alert_id=other_alert.id, title="Balance fan", description="Repair",
            status="completed", outcome="confirmed_failure", failure_occurred_at=failure_time,
            completed_at=completion_time,
        )
        session.add_all([repair, service, undated_failure, other_repair])
        session.commit()
        return alert.id, repair.id, service.id


def test_timeline_orders_and_paginates_events_from_one_asset(client, asset_id, timeline_records):
    alert_id, repair_id, service_id = timeline_records
    url = f"/api/v1/assets/{asset_id}/timeline/"

    first = client.get(url, params={"page_size": 2})
    assert first.status_code == 200, first.text
    page = first.json()
    assert page["total"] == 4 and page["total_pages"] == 2
    assert [item["id"] for item in page["items"]] == [
        f"maintenance_completed:{service_id}", f"maintenance_completed:{repair_id}",
    ]
    assert page["items"][0]["alert_id"] is None
    assert page["items"][1]["alert_id"] == alert_id
    assert page["items"][1]["occurred_at"] == "2024-06-11T12:00:00Z"

    second = client.get(url, params={"page": 2, "page_size": 2})
    assert second.status_code == 200, second.text
    assert second.json()["items"] == [
        {
            "id": f"alert_detected:{alert_id}", "event_type": "alert_detected",
            "occurred_at": "2024-06-11T10:00:00Z", "title": "High temperature",
            "alert_id": alert_id, "work_order_id": None, "prediction_warning": None,
        },
        {
            "id": f"confirmed_failure:{repair_id}", "event_type": "confirmed_failure",
            "occurred_at": "2024-06-11T09:00:00Z", "title": "Replace bearing",
            "alert_id": alert_id, "work_order_id": repair_id, "prediction_warning": None,
        },
    ]


def test_timeline_time_bounds_are_inclusive(client, asset_id, timeline_records):
    response = client.get(f"/api/v1/assets/{asset_id}/timeline/", params={
        "start_at": "2024-06-11T11:00:00+02:00",
        "end_at": "2024-06-11T10:00:00Z",
    })

    assert response.status_code == 200, response.text
    assert response.json()["total"] == 2
    assert [item["event_type"] for item in response.json()["items"]] == [
        "alert_detected", "confirmed_failure",
    ]


def test_timeline_distinguishes_empty_history_from_missing_asset(client, asset_id):
    response = client.get(f"/api/v1/assets/{asset_id}/timeline/")
    assert response.status_code == 200, response.text
    assert response.json()["items"] == []
    assert response.json()["total"] == response.json()["total_pages"] == 0
    assert client.get("/api/v1/assets/999/timeline/").status_code == 404


@pytest.mark.parametrize("route", ["timeline", "measurements"])
@pytest.mark.parametrize("params", [
    {"start_at": "2024-06-11T10:00:00"},
    {"start_at": "2024-06-11T11:00:00Z", "end_at": "2024-06-11T10:00:00Z"},
], ids=["missing-timezone", "reversed-range"])
def test_historical_routes_reject_invalid_time_windows(client, asset_id, route, params):
    response = client.get(f"/api/v1/assets/{asset_id}/{route}/", params=params)
    assert response.status_code == 422, response.text
