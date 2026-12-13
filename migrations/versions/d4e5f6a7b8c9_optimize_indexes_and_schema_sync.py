"""optimize indexes remove duplicates and sync attendance schema

Revision ID: d4e5f6a7b8c9
Revises: 8e8cb37db266
Create Date: 2026-12-12 21:25:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "d4e5f6a7b8c9"
down_revision = "8e8cb37db266"
branch_labels = None
depends_on = None


def _index_names(bind, inspector, table_name):
    names = {idx["name"] for idx in inspector.get_indexes(table_name) if idx.get("name")}
    if bind.dialect.name == "sqlite":
        rows = bind.execute(sa.text(f'PRAGMA index_list("{table_name}")')).fetchall()
        for row in rows:
            names.add(row[1])
    return names


def _create_index_if_missing(bind, inspector, name, table_name, columns):
    if name not in _index_names(bind, inspector, table_name):
        op.create_index(name, table_name, columns, unique=False)


def _drop_index_if_present(bind, inspector, name, table_name):
    if name in _index_names(bind, inspector, table_name):
        op.drop_index(name, table_name=table_name)


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "user" in tables:
        user_cols = {col["name"] for col in inspector.get_columns("user")}
        if "notifications_read_at" not in user_cols:
            with op.batch_alter_table("user", schema=None) as batch_op:
                batch_op.add_column(sa.Column("notifications_read_at", sa.DateTime(), nullable=True))

        _create_index_if_missing(bind, inspector, "ix_user_mentor_id", "user", ["mentor_id"])
        _create_index_if_missing(bind, inspector, "ix_user_lower_username", "user", [sa.text("lower(username)")])
        _create_index_if_missing(bind, inspector, "ix_user_lower_email", "user", [sa.text("lower(email)")])
        _create_index_if_missing(
            bind, inspector, "ix_user_lower_register_number", "user", [sa.text("lower(register_number)")]
        )

    if "api_token" in tables:
        _drop_index_if_present(bind, inspector, "ix_api_token_hashed_token", "api_token")

    if "leave" in tables:
        _create_index_if_missing(
            bind, inspector, "ix_leave_status_start_end", "leave", ["status", "start_date", "end_date"]
        )

    if "od" in tables:
        _create_index_if_missing(bind, inspector, "ix_od_status_event_date", "od", ["status", "event_date"])
        _create_index_if_missing(
            bind, inspector, "ix_od_event_coordinator_status", "od", ["event_coordinator_id", "status"]
        )

    if "attendance_record" not in tables:
        op.create_table(
            "attendance_record",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("student_id", sa.Integer(), nullable=False),
            sa.Column("class_group_id", sa.Integer(), nullable=False),
            sa.Column("date", sa.Date(), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("leave_id", sa.Integer(), nullable=True),
            sa.Column("od_id", sa.Integer(), nullable=True),
            sa.Column("marked_by", sa.Integer(), nullable=False),
            sa.Column("marked_on", sa.DateTime(), nullable=False),
            sa.CheckConstraint(
                "status in ('PRESENT', 'ABSENT', 'LEAVE', 'OD')",
                name="ck_attendance_status_valid",
            ),
            sa.ForeignKeyConstraint(["class_group_id"], ["class_group.id"]),
            sa.ForeignKeyConstraint(["leave_id"], ["leave.id"]),
            sa.ForeignKeyConstraint(["marked_by"], ["user.id"]),
            sa.ForeignKeyConstraint(["od_id"], ["od.id"]),
            sa.ForeignKeyConstraint(["student_id"], ["user.id"]),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("student_id", "date", name="uq_attendance_student_date"),
        )
        op.create_index("ix_attendance_class_date", "attendance_record", ["class_group_id", "date"], unique=False)
        op.create_index("ix_attendance_student_status", "attendance_record", ["student_id", "status"], unique=False)
    else:
        _drop_index_if_present(bind, inspector, "ix_attendance_student_date", "attendance_record")
        _create_index_if_missing(bind, inspector, "ix_attendance_class_date", "attendance_record", ["class_group_id", "date"])
        _create_index_if_missing(bind, inspector, "ix_attendance_student_status", "attendance_record", ["student_id", "status"])


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "attendance_record" in tables:
        _create_index_if_missing(
            bind, inspector, "ix_attendance_student_date", "attendance_record", ["student_id", "date"]
        )

    if "od" in tables:
        _drop_index_if_present(bind, inspector, "ix_od_event_coordinator_status", "od")
        _drop_index_if_present(bind, inspector, "ix_od_status_event_date", "od")

    if "leave" in tables:
        _drop_index_if_present(bind, inspector, "ix_leave_status_start_end", "leave")

    if "api_token" in tables:
        _create_index_if_missing(bind, inspector, "ix_api_token_hashed_token", "api_token", ["hashed_token"])

    if "user" in tables:
        _drop_index_if_present(bind, inspector, "ix_user_lower_register_number", "user")
        _drop_index_if_present(bind, inspector, "ix_user_lower_email", "user")
        _drop_index_if_present(bind, inspector, "ix_user_lower_username", "user")
        _drop_index_if_present(bind, inspector, "ix_user_mentor_id", "user")
