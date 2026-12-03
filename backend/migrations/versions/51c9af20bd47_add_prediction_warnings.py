"""Save model warning episodes and link their work orders."""

from alembic import op
import sqlalchemy as sa


revision = "51c9af20bd47"
down_revision = "8d34b6e719af"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "prediction_warnings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("asset_id", sa.Integer(), sa.ForeignKey("assets.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("forecast_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("threshold", sa.Float(), nullable=False),
        sa.Column("model_version", sa.String(64), nullable=False),
        sa.UniqueConstraint("asset_id", "occurred_at", name="uq_prediction_warnings_asset_occurred_at"),
    )
    op.add_column("work_orders", sa.Column("prediction_warning_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_work_orders_prediction_warning_id", "work_orders", "prediction_warnings",
        ["prediction_warning_id"], ["id"], ondelete="RESTRICT",
    )
    op.create_unique_constraint("uq_work_orders_prediction_warning_id", "work_orders", ["prediction_warning_id"])
    op.create_check_constraint(
        "ck_work_orders_single_source", "work_orders", "alert_id IS NULL OR prediction_warning_id IS NULL",
    )


def downgrade() -> None:
    op.drop_constraint("ck_work_orders_single_source", "work_orders", type_="check")
    op.drop_constraint("uq_work_orders_prediction_warning_id", "work_orders", type_="unique")
    op.drop_constraint("fk_work_orders_prediction_warning_id", "work_orders", type_="foreignkey")
    op.drop_column("work_orders", "prediction_warning_id")
    op.drop_table("prediction_warnings")
