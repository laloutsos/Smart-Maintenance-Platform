import json
import os
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy import create_engine, event
from sqlalchemy.pool import StaticPool

# Bootstrap with SQLite even if an application database URL is configured.
with patch.dict(os.environ, {"DATABASE_URL": "sqlite+pysqlite://"}):
    from app.database import Base, get_db
    from app.main import app


def create_test_database():
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    return engine


def telemetry_message(asset_id, readings):
    return SimpleNamespace(
        topic=f"smartmaintain/assets/{asset_id}/telemetry",
        payload=json.dumps(readings).encode("utf-8"),
    )



def demo_failure_model():
    from app.services.failure_features import FEATURE_COLUMNS
    from app.services.failure_prediction import FailureModel

    return FailureModel(
        name="Fixture logistic regression",
        horizon_minutes=120,
        threshold=0.8,
        intercept=0.0,
        terms={
            name: {
                "mean": 0.0,
                "scale": 1.0,
                "coefficient": 0.2 if name == "temperature_c_change_60m" else 0.0,
            }
            for name in FEATURE_COLUMNS
        },
    )
