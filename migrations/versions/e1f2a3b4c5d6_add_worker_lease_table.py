"""add worker_lease table for postgres distributed worker coordination

Revision ID: e1f2a3b4c5d6
Revises: d4e5f6a7b8c9
Create Date: 2026-12-13 11:20:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "e1f2a3b4c5d6"
down_revision = "d4e5f6a7b8c9"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "worker_lease" not in tables:
        op.create_table(
            "worker_lease",
            sa.Column("lease_name", sa.String(length=64), nullable=False),
            sa.Column("owner_id", sa.String(length=128), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.PrimaryKeyConstraint("lease_name"),
        )
        op.create_index("ix_worker_lease_expires_at", "worker_lease", ["expires_at"], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "worker_lease" in tables:
        existing = {idx["name"] for idx in inspector.get_indexes("worker_lease") if idx.get("name")}
        if "ix_worker_lease_expires_at" in existing:
            op.drop_index("ix_worker_lease_expires_at", table_name="worker_lease")
        op.drop_table("worker_lease")
