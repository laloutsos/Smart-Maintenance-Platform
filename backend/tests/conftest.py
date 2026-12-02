from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.support import app, create_test_database, get_db
from app.models.alert import Alert


@pytest.fixture
def database():
    engine = create_test_database()
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture
def client(database):
    def get_test_db():
        with Session(database, autoflush=False) as session:
            yield session

    with patch.dict(app.dependency_overrides, {get_db: get_test_db}):
        with TestClient(app) as client:
            yield client


@pytest.fixture
def make_asset(client):
    def create(name="Test pump", asset_type="Pump", location="Workshop"):
        response = client.post(
            "/api/v1/assets/",
            json={"name": name, "asset_type": asset_type, "location": location},
        )
        assert response.status_code == 201, response.text
        return response.json()["id"]

    return create


@pytest.fixture
def asset_id(make_asset):
    return make_asset()


@pytest.fixture
def alert_id(database, asset_id):
    # Alerts normally enter through MQTT and have no create endpoint.
    with Session(database) as session:
        alert = Alert(
            asset_id=asset_id,
            sensor="temperature",
            value=82,
            threshold=80,
            message="High temperature detected",
            severity="warning",
        )
        session.add(alert)
        session.commit()
        return alert.id
