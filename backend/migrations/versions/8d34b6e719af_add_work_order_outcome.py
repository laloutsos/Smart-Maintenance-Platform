"""Add maintenance outcome and failure time to work orders."""

from alembic import op
import sqlalchemy as sa

revision = "8d34b6e719af"
down_revision = "702f16ab49ec"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("work_orders", sa.Column("outcome", sa.String(length=24), nullable=True))
    op.add_column("work_orders", sa.Column("failure_occurred_at", sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint(
        "ck_work_orders_outcome",
        "work_orders",
        "outcome IN ('confirmed_failure', 'preventive_maintenance', 'no_fault_found')",
    )
    op.create_check_constraint(
        "ck_work_orders_failure_time_outcome",
        "work_orders",
        "failure_occurred_at IS NULL OR (outcome IS NOT NULL AND outcome = 'confirmed_failure')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_work_orders_failure_time_outcome", "work_orders", type_="check")
    op.drop_constraint("ck_work_orders_outcome", "work_orders", type_="check")
    op.drop_column("work_orders", "failure_occurred_at")
    op.drop_column("work_orders", "outcome")
