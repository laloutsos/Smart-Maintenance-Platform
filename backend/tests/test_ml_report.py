from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.prediction_warning import PredictionWarning
from app.models.work_order import WorkOrder


REPORT_URL = "/api/v1/dashboard/ml-report"


def test_report_has_empty_summary_without_warnings(client):
    response = client.get(REPORT_URL)
    assert response.status_code == 200
    assert response.json()["items"] == []
    assert response.json()["summary"] == {
        "total_warnings": 0,
        "outcomes_pending": 0,
        "failures_in_forecast": 0,
        "median_warning_minutes": None,
    }


def test_report_counts_whole_history_and_uses_only_confirmed_failures_in_window(client, database, asset_id):
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    cases = (
        (None, None, False),
        (None, None, True),
        ("preventive_maintenance", None, True),
        ("confirmed_failure", 75, True),
        ("confirmed_failure", 120, True),
        ("confirmed_failure", 125, True),
        ("confirmed_failure", None, True),
    )
    with Session(database) as db:
        for index, (outcome, minutes, with_order) in enumerate(cases):
            issued = start + timedelta(days=index)
            warning = PredictionWarning(
                asset_id=asset_id,
                occurred_at=issued,
                measured_at=issued,
                forecast_until=issued + timedelta(hours=2),
                last_seen_at=issued,
                score=0.95,
                threshold=0.8,
                model_version="fixture-v1",
            )
            db.add(warning)
            db.flush()
            if with_order:
                db.add(WorkOrder(
                    asset_id=asset_id,
                    prediction_warning_id=warning.id,
                    title="Inspect pump",
                    description="Record the outcome",
                    outcome=outcome,
                    failure_occurred_at=issued + timedelta(minutes=minutes) if minutes is not None else None,
                ))
        db.commit()

    report = client.get(REPORT_URL, params={"page_size": 2})
    assert report.status_code == 200, report.text
    data = report.json()
    assert data["total"] == len(cases)
    assert data["total_pages"] == 4
    assert [item["warning_lead_minutes"] for item in data["items"]] == [None, None]
    assert data["items"][0]["threshold"] == 0.8
    assert data["summary"] == {
        "total_warnings": 7,
        "outcomes_pending": 2,
        "failures_in_forecast": 2,
        "median_warning_minutes": 97.5,
    }

    confirmed = client.get(REPORT_URL, params={"outcome": "confirmed_failure"}).json()
    assert confirmed["total"] == 4
    assert [item["warning_lead_minutes"] for item in confirmed["items"]] == [None, None, 120, 75]
    pending = client.get(REPORT_URL, params={"outcome": "pending"}).json()
    assert pending["summary"] == data["summary"]
    assert pending["total"] == 2
    assert pending["items"][0]["work_order_id"] is not None
    assert pending["items"][1]["work_order_id"] is None
