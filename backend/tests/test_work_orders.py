from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import Session

from app.models.work_order import WorkOrder


WORK_ORDERS_URL = "/api/v1/work-orders/"
FAILURE_TIME = "2024-06-11T09:30:00Z"


@pytest.fixture
def work_order_url(client, asset_id):
    response = client.post(
        WORK_ORDERS_URL,
        json={"asset_id": asset_id, "title": "Check pump", "description": "Inspect the drive."},
    )
    assert response.status_code == 201, response.text
    return f"{WORK_ORDERS_URL}{response.json()['id']}"


def test_only_one_work_order_can_be_created_for_an_alert(client, asset_id, alert_id):
    payload = {
        "asset_id": asset_id,
        "alert_id": alert_id,
        "title": "Inspect overheating",
        "description": "Check the cooling circuit.",
    }

    created = client.post(WORK_ORDERS_URL, json=payload)
    assert created.status_code == 201, created.text
    assert created.json()["alert_id"] == alert_id

    duplicate = client.post(WORK_ORDERS_URL, json={**payload, "title": "Duplicate order"})
    assert duplicate.status_code == 409, duplicate.text

    listing = client.get(WORK_ORDERS_URL, params={"alert_id": alert_id})
    assert listing.status_code == 200, listing.text
    assert listing.json()["total"] == 1
    assert [order["id"] for order in listing.json()["items"]] == [created.json()["id"]]


def test_completion_without_outcome_still_works(client, work_order_url):
    response = client.patch(work_order_url, json={"status": "completed"})

    assert response.status_code == 200, response.text
    order = response.json()
    assert order["completed_at"]
    assert order["outcome"] is None
    assert order["failure_occurred_at"] is None


def test_confirmed_failure_is_saved_and_appears_in_asset_history(client, asset_id, work_order_url):
    response = client.patch(work_order_url, json={
        "status": "completed",
        "outcome": "confirmed_failure",
        "failure_occurred_at": FAILURE_TIME,
    })

    assert response.status_code == 200, response.text
    order = response.json()
    assert order["outcome"] == "confirmed_failure"
    # SQLite stores the time without a timezone suffix.
    assert order["failure_occurred_at"] == "2024-06-11T09:30:00"

    notes = client.patch(work_order_url, json={"status": "completed", "diagnosis": "Loose belt"})
    assert notes.status_code == 200, notes.text
    assert notes.json()["completed_at"] == order["completed_at"]
    assert notes.json()["failure_occurred_at"] == order["failure_occurred_at"]

    history = client.get(f"/api/v1/assets/{asset_id}/maintenance-history/")
    assert history.status_code == 200, history.text
    assert history.json()["items"][0]["work_order"] == notes.json()


@pytest.mark.parametrize(
    ("outcome", "failure_time"),
    [
        ("no_fault_found", FAILURE_TIME),
        ("confirmed_failure", "2024-06-11T09:30:00"),
        ("confirmed_failure", "2999-01-01T00:00:00Z"),
    ],
    ids=["outcome-without-failure", "missing-timezone", "future-failure"],
)
def test_invalid_failure_time_leaves_the_order_unchanged(client, work_order_url, outcome, failure_time):
    before = client.get(work_order_url).json()

    response = client.patch(work_order_url, json={
        "status": "completed",
        "outcome": outcome,
        "failure_occurred_at": failure_time,
    })

    assert response.status_code == 422, response.text
    assert client.get(work_order_url).json() == before


def test_recorded_failure_cannot_be_later_than_a_past_completion(client, work_order_url, database):
    completed_at = datetime(2024, 6, 11, 9, tzinfo=timezone.utc)
    with Session(database) as session:
        order = session.get(WorkOrder, int(work_order_url.rsplit("/", 1)[1]))
        order.status = "completed"
        order.completed_at = completed_at
        session.commit()

    response = client.patch(work_order_url, json={
        "status": "completed",
        "outcome": "confirmed_failure",
        "failure_occurred_at": (completed_at + timedelta(minutes=30)).isoformat(),
    })

    assert response.status_code == 422, response.text
    assert client.get(work_order_url).json()["failure_occurred_at"] is None


def test_changing_outcome_clears_the_previous_failure_time(client, work_order_url):
    failure = client.patch(work_order_url, json={
        "status": "completed",
        "outcome": "confirmed_failure",
        "failure_occurred_at": FAILURE_TIME,
    })
    assert failure.status_code == 200, failure.text

    response = client.patch(work_order_url, json={
        "status": "completed",
        "outcome": "preventive_maintenance",
    })

    assert response.status_code == 200, response.text
    assert response.json()["outcome"] == "preventive_maintenance"
    assert response.json()["failure_occurred_at"] is None
    assert response.json()["completed_at"] == failure.json()["completed_at"]


def test_work_order_rejects_an_alert_from_another_asset(client, alert_id, make_asset):
    other = make_asset("Cooling fan")

    response = client.post(WORK_ORDERS_URL, json={
        "asset_id": other,
        "alert_id": alert_id,
        "title": "Check fan",
        "description": "Inspect airflow.",
    })

    assert response.status_code == 400, response.text
    assert client.get(WORK_ORDERS_URL).json()["total"] == 0


def test_work_order_listing_combines_asset_priority_and_status(client, asset_id, make_asset):
    other = make_asset("Cooling fan")
    for equipment_id, title, priority in [
        (asset_id, "Replace belt", "high"),
        (asset_id, "Inspect pulley", "medium"),
        (other, "Inspect fan", "high"),
    ]:
        response = client.post(WORK_ORDERS_URL, json={
            "asset_id": equipment_id, "title": title, "description": "Inspection", "priority": priority,
        })
        assert response.status_code == 201, response.text

    response = client.get(WORK_ORDERS_URL, params={
        "asset_id": asset_id, "priority": "high", "status": "open", "page_size": 1,
    })

    assert response.status_code == 200, response.text
    assert response.json()["total"] == 1
    assert [order["title"] for order in response.json()["items"]] == ["Replace belt"]
