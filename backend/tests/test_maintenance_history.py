from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.work_order import WorkOrder


def test_history_is_paged_and_uses_nearest_readings_for_the_same_asset(client, asset_id, make_asset, database):
    other = make_asset("Fan")
    with Session(database) as session:
        orders = [
            WorkOrder(
                asset_id=asset_id, title="Earlier service", description="Completed",
                status="completed", completed_at=datetime(2024, 6, 8, 12, tzinfo=timezone.utc),
            ),
            WorkOrder(
                asset_id=asset_id, title="Recent service", description="Completed",
                status="completed", completed_at=datetime(2024, 6, 11, 12, tzinfo=timezone.utc),
            ),
            WorkOrder(asset_id=asset_id, title="Pending service", description="Open", status="open"),
        ]
        session.add_all(orders)
        session.commit()

    def post_reading(equipment_id, timestamp):
        response = client.post(
            f"/api/v1/assets/{equipment_id}/measurements/",
            json={"temperature_c": 70, "vibration_mm_s": 2, "power_kw": 3, "measured_at": timestamp},
        )
        assert response.status_code == 201, response.text
        return response.json()["id"]

    post_reading(asset_id, "2024-06-11T11:00:00Z")
    before = post_reading(asset_id, "2024-06-11T12:00:00Z")
    after = post_reading(asset_id, "2024-06-12T12:00:00Z")
    post_reading(asset_id, "2024-06-12T13:00:00Z")
    post_reading(other, "2024-06-11T12:01:00Z")

    url = f"/api/v1/assets/{asset_id}/maintenance-history/"
    response = client.get(url, params={"page_size": 1})
    assert response.status_code == 200, response.text
    page = response.json()
    assert page["total"] == 2 and page["total_pages"] == 2
    assert page["measurement_window_hours"] == 24
    entry = page["items"][0]
    assert entry["work_order"]["title"] == "Recent service"
    assert entry["measurement_before"]["id"] == before
    assert entry["measurement_after"]["id"] == after

    earlier = client.get(url, params={"page": 2, "page_size": 1}).json()["items"][0]
    assert earlier["work_order"]["title"] == "Earlier service"
    assert earlier["measurement_before"] is None and earlier["measurement_after"] is None
