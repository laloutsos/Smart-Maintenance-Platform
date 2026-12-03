import pytest


def test_health_endpoint(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "healthy"}


def test_readings_are_ordered_paginated_and_scoped_to_equipment(client, asset_id, make_asset):
    other = make_asset("Fan")
    url = f"/api/v1/assets/{asset_id}/measurements/"
    readings = {"temperature_c": 72, "vibration_mm_s": 1.5, "power_kw": 4.2}
    for hour in (12, 9, 15):
        response = client.post(url, json={**readings, "measured_at": f"2024-06-11T{hour:02d}:00:00Z"})
        assert response.status_code == 201, response.text
    assert client.post(f"/api/v1/assets/{other}/measurements/", json=readings).status_code == 201

    response = client.get(url, params={"page": 1, "page_size": 2})
    assert response.status_code == 200, response.text
    page = response.json()
    assert page["total"] == 3 and page["total_pages"] == 2
    assert [item["asset_id"] for item in page["items"]] == [asset_id, asset_id]
    assert [item["measured_at"][11:13] for item in page["items"]] == ["15", "12"]
    assert client.get(url, params={"page": 2, "page_size": 2}).json()["items"][0]["measured_at"][11:13] == "09"


@pytest.mark.parametrize("invalid", [{"vibration_mm_s": -1}, {"power_kw": -1}, {"temperature_c": "NaN"}])
def test_invalid_readings_are_rejected(client, asset_id, invalid):
    url = f"/api/v1/assets/{asset_id}/measurements/"
    readings = {"temperature_c": 72, "vibration_mm_s": 1.5, "power_kw": 4.2}
    assert client.post(url, json={**readings, **invalid}).status_code == 422
    assert client.get(url).json()["total"] == 0


def test_readings_for_unknown_asset_return_404(client):
    url = "/api/v1/assets/999/measurements/"
    assert client.get(url).status_code == 404
    assert client.post(url, json={"temperature_c": 72, "vibration_mm_s": 1, "power_kw": 3}).status_code == 404


def test_readings_can_be_requested_around_a_historical_event(client, asset_id, make_asset):
    other_asset_id = make_asset("Cooling fan")
    url = f"/api/v1/assets/{asset_id}/measurements/"
    readings = {"temperature_c": 72, "vibration_mm_s": 1.5, "power_kw": 4.2}
    timestamps = [
        "2024-06-11T08:00:00Z",
        "2024-06-11T11:00:00+02:00",
        "2024-06-11T10:00:00Z",
        "2024-06-11T11:00:00Z",
        "2024-06-11T12:00:00Z",
    ]
    for timestamp in timestamps:
        created = client.post(url, json={**readings, "measured_at": timestamp})
        assert created.status_code == 201, created.text
    other = client.post(
        f"/api/v1/assets/{other_asset_id}/measurements/",
        json={**readings, "measured_at": "2024-06-11T09:00:00Z"},
    )
    assert other.status_code == 201, other.text

    window = {"start_at": "2024-06-11T11:00:00+02:00", "end_at": "2024-06-11T11:00:00Z"}
    response = client.get(url, params={**window, "order": "asc", "page_size": 2})
    assert response.status_code == 200, response.text
    page = response.json()
    assert page["total"] == 3 and page["total_pages"] == 2
    assert [item["asset_id"] for item in page["items"]] == [asset_id, asset_id]
    assert [item["measured_at"][11:13] for item in page["items"]] == ["09", "10"]

    last = client.get(url, params={**window, "order": "asc", "page": 2, "page_size": 2})
    assert [item["measured_at"][11:13] for item in last.json()["items"]] == ["11"]
    latest = client.get(url, params={"end_at": "2024-06-11T10:00:00Z", "page_size": 1})
    assert latest.json()["items"][0]["measured_at"][11:13] == "10"
