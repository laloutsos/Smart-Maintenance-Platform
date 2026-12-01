"""Add diagnosis and intervention to work orders."""

from alembic import op
import sqlalchemy as sa

revision = "702f16ab49ec"
down_revision = "53cf976d1c76"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("work_orders", sa.Column("diagnosis", sa.Text(), nullable=True))
    op.add_column("work_orders", sa.Column("intervention", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("work_orders", "intervention")
    op.drop_column("work_orders", "diagnosis")
