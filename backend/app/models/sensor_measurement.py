from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    func
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SensorMeasurement(Base):
    __tablename__ = "sensor_measurements"

    __table_args__ = (
        CheckConstraint(
            "vibration_mm_s >= 0",
            name="ck_sensor_measurements_vibration_nonnegative"
        ),
        CheckConstraint(
            "power_kw >= 0",
            name="ck_sensor_measurements_power_nonnegative"
        ),
        Index(
            "ix_sensor_measurements_asset_measured_at",
            "asset_id",
            "measured_at"
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True
    )

    asset_id: Mapped[int] = mapped_column(
        ForeignKey("assets.id", ondelete="RESTRICT"),
        nullable=False
    )

    temperature_c: Mapped[float] = mapped_column(
        Float,
        nullable=False
    )

    vibration_mm_s: Mapped[float] = mapped_column(
        Float,
        nullable=False
    )

    power_kw: Mapped[float] = mapped_column(
        Float,
        nullable=False
    )

    measured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )