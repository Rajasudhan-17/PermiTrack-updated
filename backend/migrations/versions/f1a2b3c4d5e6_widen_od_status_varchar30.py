"""widen od.status column from VARCHAR(20) to VARCHAR(30) for EVENT_COORDINATOR_APPROVED

Revision ID: f1a2b3c4d5e6
Revises: e1f2a3b4c5d6
Create Date: 2026-12-13 12:30:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "f1a2b3c4d5e6"
down_revision = "e1f2a3b4c5d6"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("od", schema=None) as batch_op:
        batch_op.alter_column(
            "status",
            existing_type=sa.String(length=20),
            type_=sa.String(length=30),
            existing_nullable=False,
        )


def downgrade():
    bind = op.get_bind()
    long_rows = int(
        bind.execute(sa.text("SELECT COUNT(*) FROM od WHERE LENGTH(status) > 20")).scalar() or 0
    )

    if long_rows > 0:
        raise RuntimeError(
            f"Cannot safely downgrade od.status to VARCHAR(20): {long_rows} row(s) exceed 20 characters."
        )

    with op.batch_alter_table("od", schema=None) as batch_op:
        batch_op.alter_column(
            "status",
            existing_type=sa.String(length=30),
            type_=sa.String(length=20),
            existing_nullable=False,
        )
