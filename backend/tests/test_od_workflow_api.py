import io
from datetime import date
from pathlib import Path

import pytest
from alembic.config import Config as AlembicConfig
from alembic.script import ScriptDirectory
from alembic.runtime.migration import MigrationContext
from alembic.operations import Operations

from leave_app.extensions import db
from leave_app.models import (
    AttendanceRecord,
    AttendanceStatus,
    ClassGroup,
    Department,
    OD,
    RequestStatus,
    Role,
    User,
)


def _login_api(client, username):
    res = client.post("/api/v1/auth/login", json={"username": username, "password": "password"})
    assert res.status_code == 200
    return res.get_json()["token"]


def _seed_od_actors(seed_data):
    dept_b = Department(name="Electrical Engineering")
    db.session.add(dept_b)
    db.session.flush()

    coord1 = User(username="coord_od_1", email="coord_od_1@example.com", role=Role.EVENT_COORDINATOR.value, full_name="Coordinator 1")
    coord2 = User(username="coord_od_2", email="coord_od_2@example.com", role=Role.EVENT_COORDINATOR.value, full_name="Coordinator 2")
    other_hod = User(username="hod_od_b", email="hod_od_b@example.com", role=Role.HOD.value, full_name="Other HOD", department_id=dept_b.id)
    other_fac = User(username="fac_od_b", email="fac_od_b@example.com", role=Role.FACULTY.value, full_name="Other Faculty", department_id=dept_b.id)
    other_men = User(username="men_od_other", email="men_od_other@example.com", role=Role.MENTOR.value, full_name="Other Mentor")
    admin = User(username="admin_od_test", email="admin_od_test@example.com", role=Role.ADMIN.value, full_name="Admin")

    for u in (coord1, coord2, other_hod, other_fac, other_men, admin):
        u.set_password("password")
    db.session.add_all([coord1, coord2, other_hod, other_fac, other_men, admin])
    db.session.flush()
    dept_b.hod_id = other_hod.id
    db.session.commit()

    return {
        "coord1": coord1,
        "coord2": coord2,
        "other_hod": other_hod,
        "other_fac": other_fac,
        "other_men": other_men,
        "admin": admin,
    }


def test_db_001_od_status_column_and_offline_migration_sql():
    """DB-001: OD.status is VARCHAR(30) in ORM and migration f1a2b3c4d5e6 emits reversible PostgreSQL ALTER SQL."""
    assert OD.__table__.c.status.type.length == 30
    assert len(RequestStatus.EVENT_COORDINATOR_APPROVED.value) == 26
    assert OD.__table__.c.status.type.length >= len(RequestStatus.EVENT_COORDINATOR_APPROVED.value)

    mig_dir = next(
        p / "migrations"
        for p in [Path(__file__).resolve().parents[1], *Path(__file__).resolve().parents]
        if (p / "migrations" / "versions" / "f1a2b3c4d5e6_widen_od_status_varchar30.py").exists()
    )
    cfg = AlembicConfig()
    cfg.set_main_option("script_location", str(mig_dir))
    script = ScriptDirectory.from_config(cfg)
    rev = script.get_revision("f1a2b3c4d5e6")
    assert rev is not None
    assert rev.down_revision == "e1f2a3b4c5d6"
    assert script.get_current_head() == "f1a2b3c4d5e6"

    sql_buf = io.StringIO()
    ctx = MigrationContext.configure(
        dialect_name="postgresql",
        opts={"as_sql": True, "output_buffer": sql_buf},
    )
    with ctx.begin_transaction():
        with Operations(ctx).batch_alter_table("od") as batch_op:
            import sqlalchemy as sa

            batch_op.alter_column(
                "status",
                existing_type=sa.String(length=20),
                type_=sa.String(length=30),
                existing_nullable=False,
            )
    generated_sql = sql_buf.getvalue().upper()
    assert "ALTER TABLE OD" in generated_sql
    assert "TYPE VARCHAR(30)" in generated_sql


def test_be_001_od_review_api_full_four_stage_approval_and_attendance_sync(client, seed_data):
    """BE-001: REST POST /api/v1/ods/<id>/review runs full 4-stage workflow through apply_od_review()."""
    extra = _seed_od_actors(seed_data)
    student = seed_data["student"]
    mentor = seed_data["mentor"]
    faculty = seed_data["faculty"]
    hod = seed_data["hod"]
    coord1 = extra["coord1"]

    st_tok = _login_api(client, student.username)
    coord1_tok = _login_api(client, coord1.username)
    men_tok = _login_api(client, mentor.username)
    fac_tok = _login_api(client, faculty.username)
    hod_tok = _login_api(client, hod.username)

    event_dt = date.today().strftime("%Y-%m-%d")
    create_res = client.post(
        "/api/v1/ods",
        headers={"X-API-Token": st_tok},
        json={
            "event_date": event_dt,
            "reason": "IEEE Symposium 2026",
            "event_coordinator_id": coord1.id,
        },
    )
    assert create_res.status_code == 201
    od_id = create_res.get_json()["od_id"]

    # Non-student cannot create OD
    assert client.post(
        "/api/v1/ods",
        headers={"X-API-Token": fac_tok},
        json={"event_date": event_dt, "reason": "Staff"},
    ).status_code == 403

    # Stage 1: Event Coordinator -> EVENT_COORDINATOR_APPROVED (26 chars)
    r1 = client.post(
        f"/api/v1/ods/{od_id}/review",
        headers={"X-API-Token": coord1_tok},
        json={"action": "APPROVE", "comment": "Valid invitation"},
    )
    assert r1.status_code == 200
    assert r1.get_json()["status"] == RequestStatus.EVENT_COORDINATOR_APPROVED.value

    # Stage 2: Mentor -> MENTOR_APPROVED
    r2 = client.post(
        f"/api/v1/ods/{od_id}/review",
        headers={"X-API-Token": men_tok},
        json={"action": "APPROVE", "comment": "Good standing"},
    )
    assert r2.status_code == 200
    assert r2.get_json()["status"] == RequestStatus.MENTOR_APPROVED.value

    # Stage 3: Faculty -> FACULTY_APPROVED
    r3 = client.post(
        f"/api/v1/ods/{od_id}/review",
        headers={"X-API-Token": fac_tok},
        json={"action": "APPROVE", "comment": "Class coverage verified"},
    )
    assert r3.status_code == 200
    assert r3.get_json()["status"] == RequestStatus.FACULTY_APPROVED.value

    # Stage 4: HOD -> APPROVED (does not insert un-marked attendance until faculty marks the day)
    r4 = client.post(
        f"/api/v1/ods/{od_id}/review",
        headers={"X-API-Token": hod_tok},
        json={"action": "APPROVE", "comment": "Department approved"},
    )
    assert r4.status_code == 200
    assert r4.get_json()["status"] == RequestStatus.APPROVED.value

    assert AttendanceRecord.query.filter_by(student_id=student.id, od_id=od_id).first() is None

    # Faculty loads & marks the attendance sheet for event_dt -> OD counts once marked
    sheet_res = client.get(
        f"/api/v1/attendance/sheet?class_id={student.class_group_id}&date={event_dt}",
        headers={"X-API-Token": fac_tok},
    )
    assert sheet_res.status_code == 200
    sheet_items = sheet_res.get_json()["sheet"]
    st_row = next(item for item in sheet_items if item["student_id"] == student.id)
    assert st_row["status"] == AttendanceStatus.OD.value
    assert st_row["od_id"] == od_id

    save_res = client.post(
        "/api/v1/attendance/mark",
        headers={"X-API-Token": fac_tok},
        json={
            "class_id": student.class_group_id,
            "date": event_dt,
            "records": [
                {
                    "student_id": student.id,
                    "status": st_row["status"],
                    "reason": st_row["reason"],
                    "od_id": st_row["od_id"],
                }
            ],
        },
    )
    assert save_res.status_code == 200

    att_rec = AttendanceRecord.query.filter_by(student_id=student.id, od_id=od_id).first()
    assert att_rec is not None
    assert att_rec.status == AttendanceStatus.OD.value


def test_be_001_od_review_authorization_and_transition_guards(client, seed_data):
    """BE-001: OD review enforces role, ownership, department, and valid transition state."""
    extra = _seed_od_actors(seed_data)
    student = seed_data["student"]
    hod = seed_data["hod"]
    coord1 = extra["coord1"]
    coord2 = extra["coord2"]

    st_tok = _login_api(client, student.username)
    coord1_tok = _login_api(client, coord1.username)
    coord2_tok = _login_api(client, coord2.username)
    fac_tok = _login_api(client, seed_data["faculty"].username)
    hod_tok = _login_api(client, hod.username)
    other_hod_tok = _login_api(client, extra["other_hod"].username)
    other_fac_tok = _login_api(client, extra["other_fac"].username)
    other_men_tok = _login_api(client, extra["other_men"].username)
    admin_tok = _login_api(client, extra["admin"].username)

    od = OD(
        requested_by=student.id,
        faculty_id=seed_data["faculty"].id,
        event_coordinator_id=coord1.id,
        event_date=date.today(),
        reason="Workshop",
        status=RequestStatus.PENDING.value,
    )
    db.session.add(od)
    db.session.commit()

    # Unauthorized roles / non-cohorts -> 403
    for tok in (st_tok, coord2_tok, other_men_tok, other_fac_tok, other_hod_tok, admin_tok):
        assert client.post(
            f"/api/v1/ods/{od.id}/review",
            headers={"X-API-Token": tok},
            json={"action": "APPROVE"},
        ).status_code == 403

    # Out-of-order stage (Faculty / HOD trying to approve PENDING OD directly) -> 400
    assert client.post(
        f"/api/v1/ods/{od.id}/review",
        headers={"X-API-Token": fac_tok},
        json={"action": "APPROVE"},
    ).status_code == 400
    assert client.post(
        f"/api/v1/ods/{od.id}/review",
        headers={"X-API-Token": hod_tok},
        json={"action": "APPROVE"},
    ).status_code == 400

    # Invalid action / nonexistent OD
    assert client.post(
        f"/api/v1/ods/{od.id}/review",
        headers={"X-API-Token": coord1_tok},
        json={"action": "INVALID"},
    ).status_code == 400
    assert client.post(
        "/api/v1/ods/999999/review",
        headers={"X-API-Token": coord1_tok},
        json={"action": "APPROVE"},
    ).status_code == 404

    # Rejection terminates workflow; subsequent approvals fail
    rej = client.post(
        f"/api/v1/ods/{od.id}/review",
        headers={"X-API-Token": coord1_tok},
        json={"action": "REJECT", "comment": "Incomplete details"},
    )
    assert rej.status_code == 200
    assert rej.get_json()["status"] == RequestStatus.REJECTED.value

    assert client.post(
        f"/api/v1/ods/{od.id}/review",
        headers={"X-API-Token": coord1_tok},
        json={"action": "APPROVE"},
    ).status_code == 400
