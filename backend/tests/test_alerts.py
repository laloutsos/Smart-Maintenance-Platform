def test_alert_update_rejects_an_invalid_status(client, alert_id):
    url = f"/api/v1/alerts/{alert_id}"

    assert client.patch(url, json={"status": "completed"}).status_code == 422
    assert client.get(url).json()["status"] == "open"


def test_reading_or_updating_unknown_alert_returns_404(client):
    url = "/api/v1/alerts/999"

    assert client.get(url).status_code == 404
    assert client.patch(url, json={"status": "resolved"}).status_code == 404
