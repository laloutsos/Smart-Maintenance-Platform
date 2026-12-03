from sqlalchemy.orm import Session

from app.models.alert import Alert
from app.models.asset import Asset
from app.models.work_order import WorkOrder


SUMMARY_URL = "/api/v1/dashboard/summary"


def test_dashboard_summary_returns_zero_counts_for_empty_database(client):
    response = client.get(SUMMARY_URL)

    assert response.status_code == 200, response.text
    assert response.json() == {
        "total_assets": 0,
        "operational_assets": 0,
        "active_alerts": 0,
        "open_work_orders": 0,
    }


def test_dashboard_summary_counts_records_beyond_the_first_page(client, asset_id, database):
    with Session(database) as session:
        asset_statuses = ["active"] * 100 + ["ONLINE"] * 2 + ["maintenance"] * 4
        session.add_all(
            Asset(name=f"Pump {index}", asset_type="Pump", location="Workshop", status=status)
            for index, status in enumerate(asset_statuses)
        )

        alert_statuses = ["open"] * 101 + ["in_progress"] * 3 + ["resolved"] * 2
        session.add_all(
            Alert(
                asset_id=asset_id, sensor="temperature", value=85, threshold=80,
                message="High temperature", status=status,
            )
            for status in alert_statuses
        )

        order_statuses = ["open"] * 102 + ["in_progress"] * 3 + ["completed", "cancelled"]
        session.add_all(
            WorkOrder(
                asset_id=asset_id, title="Inspect pump", description="Check bearings", status=status,
            )
            for status in order_statuses
        )
        session.commit()

    for endpoint in ("assets", "alerts", "work-orders"):
        page = client.get(f"/api/v1/{endpoint}/", params={"page_size": 100})
        assert page.status_code == 200, page.text
        assert len(page.json()["items"]) == 100

    response = client.get(SUMMARY_URL)

    assert response.status_code == 200, response.text
    assert response.json() == {
        "total_assets": 107,
        "operational_assets": 103,
        "active_alerts": 104,
        "open_work_orders": 105,
    }


    for endpoint, parameter, summary_key, statuses in (
        ("assets", "operational_only", "operational_assets", {"active", "online"}),
        ("alerts", "active_only", "active_alerts", {"open", "in_progress"}),
        ("work-orders", "open_only", "open_work_orders", {"open", "in_progress"}),
    ):
        result = client.get(
            f"/api/v1/{endpoint}/",
            params={parameter: "true", "page": 2, "page_size": 100},
        )
        assert result.status_code == 200, result.text
        assert result.json()["total"] == response.json()[summary_key]
        assert len(result.json()["items"]) == response.json()[summary_key] - 100
        assert all(item["status"].lower() in statuses for item in result.json()["items"])
