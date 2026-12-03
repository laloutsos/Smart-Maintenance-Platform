from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class WorkOrder(Base):
    __tablename__ = "work_orders"

    __table_args__ = (
        UniqueConstraint("prediction_warning_id", name="uq_work_orders_prediction_warning_id"),
        CheckConstraint(
            "alert_id IS NULL OR prediction_warning_id IS NULL", name="ck_work_orders_single_source",
        ),
        CheckConstraint(
            "priority IN ('low', 'medium', 'high', 'critical')",
            name="ck_work_orders_priority"
        ),
        CheckConstraint(
            "status IN ('open', 'in_progress', 'completed', 'cancelled')",
            name="ck_work_orders_status"
        ),
        CheckConstraint(
            "outcome IN ('confirmed_failure', 'preventive_maintenance', 'no_fault_found')",
            name="ck_work_orders_outcome"
        ),
        CheckConstraint(
            "failure_occurred_at IS NULL OR (outcome IS NOT NULL AND outcome = 'confirmed_failure')",
            name="ck_work_orders_failure_time_outcome"
        ),
        UniqueConstraint(
            "alert_id",
            name="uq_work_orders_alert_id"
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True
    )

    asset_id: Mapped[int] = mapped_column(
        ForeignKey("assets.id", ondelete="RESTRICT"),
        nullable=False
    )

    alert_id: Mapped[int | None] = mapped_column(
        ForeignKey("alerts.id", ondelete="RESTRICT"),
        nullable=True
    )

    prediction_warning_id: Mapped[int | None] = mapped_column(
        ForeignKey("prediction_warnings.id", name="fk_work_orders_prediction_warning_id", ondelete="RESTRICT"),
        nullable=True,
    )

    title: Mapped[str] = mapped_column(
        String(150),
        nullable=False
    )

    description: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    priority: Mapped[str] = mapped_column(
        String(20),
        default="medium",
        nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(20),
        default="open",
        nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    diagnosis: Mapped[str | None] = mapped_column(Text, nullable=True)
    intervention: Mapped[str | None] = mapped_column(Text, nullable=True)

    outcome: Mapped[str | None] = mapped_column(String(24), nullable=True)
    failure_occurred_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )