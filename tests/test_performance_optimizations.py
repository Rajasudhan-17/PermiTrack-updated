import os
import sys
import threading
from contextlib import contextmanager
from datetime import date, timedelta
from unittest.mock import patch

import pytest
from flask_migrate import downgrade as alembic_downgrade
from flask_migrate import stamp as alembic_stamp
from flask_migrate import upgrade as alembic_upgrade
from sqlalchemy import event, inspect, text
from werkzeug.datastructures import MultiDict

from leave_app import create_app
from leave_app.extensions import db
from leave_app.models import (
    APIToken,
    AttendanceRecord,
    AttendanceStatus,
    ClassGroup,
    Department,
    EmailQueue,
    EmailStatus,
    Leave,
    OD,
    RequestStatus,
    Role,
    User,
    WorkerLease,
    utcnow,
)
from leave_app.services.attendance import (
    get_bulk_student_attendance_summaries,
    get_student_attendance_summary,
    sync_attendance_for_approved_leave,
)
from leave_app.services.emailing import process_email_queue, queue_email
from leave_app.services.reports import build_report_filters, csv_response_content, query_report_rows
from leave_app.services.risk_scoring import build_risk_context, calculate_leave_risk, calculate_od_risk


@contextmanager
def capture_sql_queries():
    executed = []

    def before_cursor_execute(conn, cursor, statement, parameters, context, executemany):
        normalized = " ".join(statement.split())
        if not normalized.upper().startswith(("BEGIN", "SAVEPOINT", "RELEASE")):
            executed.append(normalized)

    event.listen(db.engine, "before_cursor_execute", before_cursor_execute)
    try:
        yield executed
    finally:
        event.remove(db.engine, "before_cursor_execute", before_cursor_execute)


def _create_user_with_token(client, *, username, email, role, register_number=None, dept_id=None, class_group_id=None, mentor_id=None, faculty_id=None, full_name=None):
    user = User(
        username=username,
        email=email,
        role=role,
        full_name=full_name or username,
        register_number=register_number,
        department_id=dept_id,
        class_group_id=class_group_id,
        mentor_id=mentor_id,
        faculty_id=faculty_id,
    )
    user.set_password("password")
    db.session.add(user)
    db.session.flush()
    return user


def _login_token(client, identifier):
    resp = client.post("/api/v1/auth/login", json={"username": identifier, "password": "password"})
    assert resp.status_code == 200
    return resp.get_json()["token"]


def _seed_large_cohort(seed_data, count=30):
    dept = seed_data["dept"]
    faculty = seed_data["faculty"]
    mentor = seed_data["mentor"]
    cg1 = seed_data["class_group"]
    cg2 = ClassGroup(department_id=dept.id, year=3, section="B", faculty_id=faculty.id)
    db.session.add(cg2)
    db.session.flush()

    students = []
    today = date.today()
    for i in range(count):
        cg = cg1 if i % 2 == 0 else cg2
        st = User(
            username=f"cohort_st_{i:03d}",
            email=f"cohort_{i:03d}@example.com",
            role=Role.STUDENT.value,
            full_name=f"Cohort Student {i:03d}",
            register_number=f"310624205{i:03d}",
            department_id=dept.id,
            class_group_id=cg.id,
            mentor_id=mentor.id,
            faculty_id=faculty.id,
        )
        st.password_hash = seed_data["student"].password_hash
        db.session.add(st)
        students.append(st)
    db.session.flush()

    # Leave half with 0 records and half with varied leaves, ODs, and attendance
    for idx, st in enumerate(students[: count // 2]):
        db.session.add(
            Leave(
                requested_by=st.id,
                start_date=today - timedelta(days=idx + 1),
                end_date=today - timedelta(days=idx + 1),
                reason=f"Leave {idx}",
                status=RequestStatus.APPROVED.value if idx % 2 == 0 else RequestStatus.PENDING.value,
            )
        )
        db.session.add(
            OD(
                requested_by=st.id,
                faculty_id=faculty.id,
                event_date=today - timedelta(days=idx + 2),
                reason=f"OD {idx}",
                status=RequestStatus.APPROVED.value if idx % 3 == 0 else RequestStatus.PENDING.value,
            )
        )
        db.session.add(
            AttendanceRecord(
                student_id=st.id,
                class_group_id=st.class_group_id,
                date=today - timedelta(days=1),
                status=AttendanceStatus.PRESENT.value,
                marked_by=faculty.id,
            )
        )
        if idx % 3 == 0:
            # Direct faculty-marked OD not linked to an OD request
            db.session.add(
                AttendanceRecord(
                    student_id=st.id,
                    class_group_id=st.class_group_id,
                    date=today,
                    status=AttendanceStatus.OD.value,
                    od_id=None,
                    marked_by=faculty.id,
                    reason="Direct Symposium OD",
                )
            )
    db.session.commit()
    return students


def test_student_directory_eliminates_n_plus_1_and_handles_zero_records(client, seed_data):
    cohort = _seed_large_cohort(seed_data, count=30)
    faculty = seed_data["faculty"]
    token = _login_token(client, faculty.username)

    with capture_sql_queries() as queries:
        res = client.get("/api/v1/students", headers={"X-API-Token": token})

    assert res.status_code == 200
    rows = res.get_json()
    assert len(rows) == 31  # 30 seeded cohort + 1 fixture student
    # Constant query count independent of cohort size (auth + students + att bulk + leaves bulk + ods bulk <= 6)
    assert len(queries) <= 6, f"Expected <= 6 queries, executed {len(queries)}: {queries}"

    by_id = {row["id"]: row for row in rows}
    # Student 0 has 1 leave, 1 OD row + 1 direct attendance OD = 2 ODs, 2 attendance days (1 Present + 1 OD = 100%)
    first_st = by_id[cohort[0].id]
    assert first_st["leaves_count"] == 1
    assert first_st["ods_count"] == 2
    assert first_st["attendance"]["total_working_days"] == 2
    assert first_st["attendance"]["present_days"] == 1
    assert first_st["attendance"]["od_days"] == 1
    assert first_st["attendance"]["percentage"] == 100.0

    # Student 20 has 0 records across leaves, ODs, and attendance
    zero_st = by_id[cohort[20].id]
    assert zero_st["leaves_count"] == 0
    assert zero_st["ods_count"] == 0
    assert zero_st["attendance"] == {
        "total_working_days": 0,
        "present_days": 0,
        "absent_days": 0,
        "leave_days": 0,
        "od_days": 0,
        "percentage": 100.0,
    }


def test_dashboard_profile_and_admin_stats_use_consolidated_queries(client, seed_data):
    student = seed_data["student"]
    faculty = seed_data["faculty"]
    admin = _create_user_with_token(client, username="sysadmin", email="sysadmin@example.com", role=Role.ADMIN.value)
    db.session.commit()

    student_token = _login_token(client, student.username)
    faculty_token = _login_token(client, faculty.username)
    admin_token = _login_token(client, admin.username)

    with capture_sql_queries() as q_admin_dash:
        r_admin_dash = client.get("/api/v1/dashboard", headers={"X-API-Token": admin_token})
    assert r_admin_dash.status_code == 200
    assert len(q_admin_dash) <= 3, f"Admin dashboard ran {len(q_admin_dash)} queries: {q_admin_dash}"
    assert r_admin_dash.get_json()["admin_user_count"] == 5

    with capture_sql_queries() as q_admin_stats:
        r_admin_stats = client.get("/api/v1/admin/stats", headers={"X-API-Token": admin_token})
    assert r_admin_stats.status_code == 200
    assert len(q_admin_stats) <= 3, f"Admin stats ran {len(q_admin_stats)} queries: {q_admin_stats}"
    stats = r_admin_stats.get_json()
    assert stats["total_users"] == 5
    assert stats["total_students"] == 1
    assert stats["total_faculty"] == 1
    assert stats["total_departments"] == 1
    assert stats["total_classes"] == 1

    # Add a leave and direct attendance OD for student and check live dashboard & profile counts
    today = date.today()
    db.session.add(
        Leave(
            requested_by=student.id,
            start_date=today,
            end_date=today,
            reason="Medical",
            status=RequestStatus.APPROVED.value,
        )
    )
    db.session.add(
        AttendanceRecord(
            student_id=student.id,
            class_group_id=student.class_group_id,
            date=today,
            status=AttendanceStatus.OD.value,
            od_id=None,
            marked_by=faculty.id,
        )
    )
    db.session.commit()

    with capture_sql_queries() as q_st_dash:
        r_st_dash = client.get("/api/v1/dashboard", headers={"X-API-Token": student_token})
    assert r_st_dash.status_code == 200
    assert len(q_st_dash) <= 4, f"Student dashboard ran {len(q_st_dash)} queries: {q_st_dash}"
    st_dash = r_st_dash.get_json()
    assert st_dash["applied_leaves_count"] == 1
    assert st_dash["applied_ods_count"] == 1
    assert st_dash["attendance"]["od_days"] == 1

    with capture_sql_queries() as q_st_prof:
        r_st_prof = client.get("/api/v1/profile", headers={"X-API-Token": student_token})
    assert r_st_prof.status_code == 200
    assert len(q_st_prof) <= 5, f"Student profile ran {len(q_st_prof)} queries: {q_st_prof}"
    st_prof = r_st_prof.get_json()
    assert st_prof["total_leaves"] == 1
    assert st_prof["approved_leaves"] == 1
    assert st_prof["department"] == "Engineering"
    assert st_prof["mentor_name"] == "Student Mentor"
    assert st_prof["faculty_advisor"] == "Class Faculty"

    with capture_sql_queries() as q_fac_prof:
        r_fac_prof = client.get("/api/v1/profile", headers={"X-API-Token": faculty_token})
    assert r_fac_prof.status_code == 200
    assert len(q_fac_prof) <= 6, f"Faculty profile ran {len(q_fac_prof)} queries: {q_fac_prof}"


def test_pending_queue_risk_batch_scoring_eliminates_n_plus_1(client, seed_data):
    cohort = _seed_large_cohort(seed_data, count=12)
    mentor = seed_data["mentor"]
    faculty = seed_data["faculty"]
    mentor_token = _login_token(client, mentor.username)

    today = date.today()
    created_leaves = []
    created_ods = []
    for i, st in enumerate(cohort):
        lv = Leave(
            requested_by=st.id,
            start_date=today + timedelta(days=i + 1),
            end_date=today + timedelta(days=i + 1 + (i % 6)),
            reason=f"Pending leave {i}",
            is_emergency=(i % 2 == 0),
            status=RequestStatus.PENDING.value,
        )
        od = OD(
            requested_by=st.id,
            faculty_id=faculty.id,
            event_date=today + timedelta(days=i + 10),
            reason=f"Pending OD {i}",
            status=RequestStatus.PENDING.value,
        )
        db.session.add(lv)
        db.session.add(od)
        created_leaves.append(lv)
        created_ods.append(od)
    db.session.commit()

    with capture_sql_queries() as queries:
        res = client.get("/api/v1/pending", headers={"X-API-Token": mentor_token})
    assert res.status_code == 200
    body = res.get_json()
    assert len(body["pending_leaves"]) >= 12
    assert len(body["pending_ods"]) >= 12
    # Constant query count: auth + pending leaves + pending ods + 2 batch risk queries <= 7
    assert len(queries) <= 7, f"Expected <= 7 queries for batched /pending, executed {len(queries)}: {queries}"

    # Verify batch risk scores match single-item computation identically
    risk_ctx = build_risk_context([l.requested_by for l in created_leaves] + [o.requested_by for o in created_ods])
    by_leave_id = {item["id"]: item["risk"] for item in body["pending_leaves"]}
    for lv in created_leaves:
        s, lvl, rs = calculate_leave_risk(lv)
        bs, blvl, brs = calculate_leave_risk(lv, risk_context=risk_ctx)
        assert (s, lvl, rs) == (bs, blvl, brs)
        assert by_leave_id[lv.id] == {"score": s, "level": lvl, "reasons": rs}


def test_reports_date_range_filters_and_zero_n_plus_1_export(app, seed_data):
    student = seed_data["student"]
    # Boundary dates around September and December (year wrap)
    db.session.add_all(
        [
            Leave(requested_by=student.id, start_date=date(2026, 8, 31), end_date=date(2026, 8, 31), reason="Aug31", status=RequestStatus.APPROVED.value),
            Leave(requested_by=student.id, start_date=date(2026, 9, 1), end_date=date(2026, 9, 2), reason="Sep01", status=RequestStatus.APPROVED.value),
            Leave(requested_by=student.id, start_date=date(2026, 9, 30), end_date=date(2026, 9, 30), reason="Sep30", status=RequestStatus.PENDING.value),
            Leave(requested_by=student.id, start_date=date(2026, 10, 1), end_date=date(2026, 10, 1), reason="Oct01", status=RequestStatus.APPROVED.value),
            Leave(requested_by=student.id, start_date=date(2026, 12, 31), end_date=date(2026, 12, 31), reason="Dec31", status=RequestStatus.APPROVED.value),
            OD(requested_by=student.id, event_date=date(2026, 12, 15), reason="DecOD", status=RequestStatus.APPROVED.value),
            OD(requested_by=student.id, event_date=date(2027, 1, 1), reason="JanOD", status=RequestStatus.APPROVED.value),
        ]
    )
    db.session.commit()

    sep_filters = build_report_filters(MultiDict({"request_type": "leave", "month": "2026-09"}))
    with capture_sql_queries() as q_sep:
        sep_rows = query_report_rows(sep_filters)
        sep_csv = csv_response_content(sep_rows, sep_filters)
    assert len(q_sep) == 1, f"Expected 1 query including CSV formatting, got {len(q_sep)}: {q_sep}"
    assert [r.reason for r in sep_rows] == ["Sep30", "Sep01"] or {r.reason for r in sep_rows} == {"Sep01", "Sep30"}
    assert "Sep01" in sep_csv and "Aug31" not in sep_csv and "Oct01" not in sep_csv

    dec_od_filters = build_report_filters(MultiDict({"request_type": "od", "month": "2026-12"}))
    with capture_sql_queries() as q_dec:
        dec_rows = query_report_rows(dec_od_filters)
        dec_csv = csv_response_content(dec_rows, dec_od_filters)
    assert len(q_dec) == 1
    assert [r.reason for r in dec_rows] == ["DecOD"]
    assert "DecOD" in dec_csv and "JanOD" not in dec_csv


def test_sync_attendance_for_approved_leave_bulk_queries(app, seed_data):
    student = seed_data["student"]
    faculty = seed_data["faculty"]
    start = date.today() - timedelta(days=5)
    # Mark only 2 days inside the 5-day range; the remaining 3 un-marked days must stay un-marked
    for offset in (0, 1):
        db.session.add(
            AttendanceRecord(
                student_id=student.id,
                class_group_id=student.class_group_id,
                date=start + timedelta(days=offset),
                status=AttendanceStatus.ABSENT.value,
                marked_by=faculty.id,
            )
        )
    leave = Leave(
        requested_by=student.id,
        approved_by=faculty.id,
        start_date=start,
        end_date=start + timedelta(days=4),  # 5-day leave
        reason="Recovery",
        status=RequestStatus.APPROVED.value,
    )
    db.session.add(leave)
    db.session.commit()
    # Trigger attribute load before capture so SQLAlchemy expiration doesn't skew SELECT count
    _ = (leave.id, leave.requested_by, leave.reason, leave.approved_by, leave.start_date, leave.end_date)

    with capture_sql_queries() as queries:
        sync_attendance_for_approved_leave(leave)

    # 1 bulk range AttendanceRecord select (no per-day SELECT loop, and no insert for un-marked dates)
    select_count = sum(1 for q in queries if q.upper().startswith("SELECT"))
    assert select_count <= 2, f"Expected <= 2 SELECTs, got {select_count}: {queries}"
    summary = get_student_attendance_summary(student.id)
    assert summary["total"] == 2
    assert summary["leave"] == 2


def test_admin_endpoints_and_notifications_constant_queries(client, seed_data):
    _seed_large_cohort(seed_data, count=10)
    admin = _create_user_with_token(client, username="admin2", email="admin2@example.com", role=Role.ADMIN.value)
    d2 = Department(name="Information Technology")
    db.session.add(d2)
    db.session.flush()
    db.session.add(ClassGroup(department_id=d2.id, year=2, section="B", faculty_id=seed_data["faculty"].id))
    db.session.commit()

    admin_token = _login_token(client, admin.username)

    with capture_sql_queries() as q_depts:
        r_depts = client.get("/api/v1/admin/departments", headers={"X-API-Token": admin_token})
    assert r_depts.status_code == 200
    assert len(r_depts.get_json()) == 2
    assert len(q_depts) <= 4

    with capture_sql_queries() as q_classes:
        r_classes = client.get("/api/v1/admin/classes", headers={"X-API-Token": admin_token})
    assert r_classes.status_code == 200
    assert len(r_classes.get_json()) == 3
    assert len(q_classes) <= 3

    with capture_sql_queries() as q_users:
        r_users = client.get("/api/v1/admin/users", headers={"X-API-Token": admin_token})
    assert r_users.status_code == 200
    assert len(r_users.get_json()) >= 15
    assert len(q_users) <= 2

    with capture_sql_queries() as q_leaves:
        r_leaves = client.get("/api/v1/admin/all-leaves", headers={"X-API-Token": admin_token})
    assert r_leaves.status_code == 200
    assert len(r_leaves.get_json()) >= 5
    assert len(q_leaves) <= 2

    with capture_sql_queries() as q_ods:
        r_ods = client.get("/api/v1/admin/all-ods", headers={"X-API-Token": admin_token})
    assert r_ods.status_code == 200
    assert len(r_ods.get_json()) >= 5
    assert len(q_ods) <= 2

    student_ids = [u["id"] for u in r_users.get_json() if u["role"] == Role.STUDENT.value]
    with capture_sql_queries() as q_assign:
        r_assign = client.post(
            "/api/v1/admin/assign-mentor",
            headers={"X-API-Token": admin_token},
            json={"student_ids": student_ids, "mentor_id": seed_data["mentor"].id},
        )
    assert r_assign.status_code == 200
    assert sum(1 for q in q_assign if q.upper().startswith("SELECT")) <= 4


def test_app_runs_without_redis_and_returns_fresh_data_across_mutations(app, client, seed_data, tmp_path):
    # Verify application starts cleanly even when the redis package is unavailable and REDIS_URL is unset
    no_redis_db = tmp_path / "no_redis_startup.db"
    with patch.dict(sys.modules, {"redis": None}):
        standalone_app = create_app(
            {
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{no_redis_db}",
                "AUTO_CREATE_TABLES": True,
            }
        )
    assert "REDIS_URL" not in standalone_app.config
    with standalone_app.app_context():
        db.session.remove()
        db.engine.dispose()

    student1 = seed_data["student"]
    student2 = _create_user_with_token(
        client,
        username="student_two",
        email="student2@example.com",
        role=Role.STUDENT.value,
        dept_id=seed_data["dept"].id,
        class_group_id=seed_data["class_group"].id,
        mentor_id=seed_data["mentor"].id,
        faculty_id=seed_data["faculty"].id,
    )
    mentor = seed_data["mentor"]
    faculty = seed_data["faculty"]
    admin = _create_user_with_token(client, username="admin_fresh", email="admin_fresh@example.com", role=Role.ADMIN.value)
    db.session.commit()

    t1 = _login_token(client, student1.username)
    t2 = _login_token(client, student2.username)
    t_men = _login_token(client, mentor.username)
    t_fac = _login_token(client, faculty.username)
    t_adm = _login_token(client, admin.username)

    # Profile isolation across users
    r1 = client.get("/api/v1/profile", headers={"X-API-Token": t1})
    r2 = client.get("/api/v1/profile", headers={"X-API-Token": t2})
    assert r1.status_code == 200 and r1.get_json()["username"] == student1.username
    assert r2.status_code == 200 and r2.get_json()["username"] == student2.username

    # OD submission immediately updates profile & dashboard counts (no stale cache)
    res_od = client.post(
        "/api/v1/ods",
        headers={"X-API-Token": t1},
        json={"event_date": date.today().strftime("%Y-%m-%d"), "reason": "Hackathon"},
    )
    assert res_od.status_code == 201
    assert client.get("/api/v1/profile", headers={"X-API-Token": t1}).get_json()["total_ods"] == 1
    assert client.get("/api/v1/dashboard", headers={"X-API-Token": t1}).get_json()["applied_ods_count"] == 1
    assert client.get("/api/v1/profile", headers={"X-API-Token": t2}).get_json()["total_ods"] == 0

    # Attendance mark immediately updates student directory & attendance stats
    r_mark = client.post(
        "/api/v1/attendance/mark",
        headers={"X-API-Token": t_fac},
        json={
            "class_id": seed_data["class_group"].id,
            "date": date.today().strftime("%Y-%m-%d"),
            "records": [{"student_id": student1.id, "status": "PRESENT"}],
        },
    )
    assert r_mark.status_code == 200
    st_list = client.get("/api/v1/students", headers={"X-API-Token": t_fac}).get_json()
    st1_row = next(s for s in st_list if s["id"] == student1.id)
    assert st1_row["attendance"]["present_days"] == 1

    # Admin creates a new student -> faculty profile and admin stats reflect immediately
    r_new = client.post(
        "/api/v1/admin/users",
        headers={"X-API-Token": t_adm},
        json={
            "full_name": "New Student",
            "username": "new_stu_live",
            "email": "new_stu_live@example.com",
            "password": "password",
            "role": Role.STUDENT.value,
            "register_number": "310624209999",
            "department_id": seed_data["dept"].id,
            "class_group_id": seed_data["class_group"].id,
        },
    )
    assert r_new.status_code == 201
    assert client.get("/api/v1/profile", headers={"X-API-Token": t_fac}).get_json()["assigned_students_count"] == 3
    assert client.get("/api/v1/admin/stats", headers={"X-API-Token": t_adm}).get_json()["total_students"] == 3

    # Leave submission -> mentor reject -> admin approve override -> profile & notifications stay accurate
    r_lv = client.post(
        "/api/v1/leaves",
        headers={"X-API-Token": t1},
        json={
            "start_date": (date.today() + timedelta(days=5)).strftime("%Y-%m-%d"),
            "end_date": (date.today() + timedelta(days=5)).strftime("%Y-%m-%d"),
            "reason": "Family event",
        },
    )
    assert r_lv.status_code == 201
    leave_id = r_lv.get_json()["leave_id"]

    r_rev = client.post(
        f"/api/v1/leaves/{leave_id}/review",
        headers={"X-API-Token": t_men},
        json={"action": "REJECT", "comment": "Not permitted"},
    )
    assert r_rev.status_code == 200
    leaves_after_reject = client.get("/api/v1/leaves", headers={"X-API-Token": t1}).get_json()
    assert next(l for l in leaves_after_reject if l["id"] == leave_id)["status"] == RequestStatus.REJECTED.value

    r_adm_rev = client.post(
        f"/api/v1/admin/leaves/{leave_id}/review",
        headers={"X-API-Token": t_adm},
        json={"action": "APPROVE", "comment": "Approved on appeal"},
    )
    assert r_adm_rev.status_code == 200
    assert client.get("/api/v1/profile", headers={"X-API-Token": t1}).get_json()["approved_leaves"] == 1
    assert client.get("/api/v1/notifications", headers={"X-API-Token": t1}).status_code == 200
    assert client.post("/api/v1/notifications/mark_read", headers={"X-API-Token": t1}).status_code == 200

    # Blocking user rejects existing token immediately on DB auth check
    r_block = client.post(f"/api/v1/admin/users/{student1.id}/toggle-block", headers={"X-API-Token": t_adm})
    assert r_block.status_code == 200
    assert client.get("/api/v1/profile", headers={"X-API-Token": t1}).status_code == 401


def test_alembic_index_migration_upgrade_and_downgrade(tmp_path):
    db_file = tmp_path / "migration_verify.db"
    db_uri = f"sqlite:///{db_file}"
    migrations_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "migrations"))

    mig_app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": db_uri,
            "AUTO_CREATE_TABLES": False,
        }
    )

    with mig_app.app_context():
        db.create_all()
        # Simulate pre-optimization Supabase state at revision 8e8cb37db266:
        # remove new indexes/worker_lease table and include the two redundant indexes that existed previously.
        db.session.execute(text("DROP TABLE IF EXISTS worker_lease"))
        drop_pre = [
            "ix_user_mentor_id",
            "ix_user_lower_username",
            "ix_user_lower_email",
            "ix_user_lower_register_number",
            "ix_leave_status_start_end",
            "ix_od_status_event_date",
            "ix_od_event_coordinator_status",
            "ix_attendance_student_status",
        ]
        for idx_name in drop_pre:
            db.session.execute(text(f"DROP INDEX IF EXISTS {idx_name}"))
        db.session.execute(text("CREATE INDEX IF NOT EXISTS ix_api_token_hashed_token ON api_token (hashed_token)"))
        db.session.execute(text("CREATE INDEX IF NOT EXISTS ix_attendance_student_date ON attendance_record (student_id, date)"))
        db.session.commit()
        db.session.remove()
        db.engine.dispose()

        alembic_stamp(directory=migrations_dir, revision="8e8cb37db266")
        alembic_upgrade(directory=migrations_dir, revision="head")

        inspector = inspect(db.engine)
        # PRAGMA index_list returns all SQLite indexes including expression indexes
        user_indexes = {row[1] for row in db.session.execute(text('PRAGMA index_list("user")')).fetchall()}
        leave_indexes = {idx["name"] for idx in inspector.get_indexes("leave")}
        od_indexes = {idx["name"] for idx in inspector.get_indexes("od")}
        token_indexes = {idx["name"] for idx in inspector.get_indexes("api_token")}
        att_indexes = {idx["name"] for idx in inspector.get_indexes("attendance_record")}
        lease_indexes = {idx["name"] for idx in inspector.get_indexes("worker_lease")}

        assert "worker_lease" in inspector.get_table_names()
        assert "ix_worker_lease_expires_at" in lease_indexes
        assert "ix_user_mentor_id" in user_indexes
        assert "ix_user_lower_username" in user_indexes
        assert "ix_user_lower_email" in user_indexes
        assert "ix_user_lower_register_number" in user_indexes
        assert "ix_leave_status_start_end" in leave_indexes
        assert "ix_od_status_event_date" in od_indexes
        assert "ix_od_event_coordinator_status" in od_indexes
        assert "ix_attendance_student_status" in att_indexes
        assert "ix_api_token_hashed_token" not in token_indexes
        assert "ix_attendance_student_date" not in att_indexes

        # Verify reversible downgrade back to baseline 8e8cb37db266
        alembic_downgrade(directory=migrations_dir, revision="8e8cb37db266")
        inspector_down = inspect(db.engine)
        user_indexes_down = {row[1] for row in db.session.execute(text('PRAGMA index_list("user")')).fetchall()}
        assert "worker_lease" not in inspector_down.get_table_names()
        assert "ix_user_mentor_id" not in user_indexes_down
        assert "ix_user_lower_username" not in user_indexes_down
        assert "ix_api_token_hashed_token" in {idx["name"] for idx in inspector_down.get_indexes("api_token")}
        assert "ix_attendance_student_date" in {idx["name"] for idx in inspector_down.get_indexes("attendance_record")}

        # Re-upgrade cleanly
        alembic_upgrade(directory=migrations_dir, revision="head")
        assert "worker_lease" in inspect(db.engine).get_table_names()
        db.session.remove()
        db.engine.dispose()


def test_email_worker_single_leader_and_postgres_leases(app, seed_data, tmp_path):
    import subprocess
    import time
    import leave_app.services.scheduler as sched_mod

    backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    worker_script = (
        "import sys, time; "
        f"sys.path.insert(0, {backend_dir!r}); "
        "from leave_app.services.scheduler import _try_acquire_local_worker_lock; "
        "got = _try_acquire_local_worker_lock(); "
        "print('FIRST=' + str(got), flush=True); "
        "print('SECOND=' + str(_try_acquire_local_worker_lock()), flush=True); "
        "time.sleep(2.5 if got else 0)"
    )
    p1 = subprocess.Popen([sys.executable, "-c", worker_script], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    time.sleep(0.5)
    p2 = subprocess.Popen([sys.executable, "-c", worker_script], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    out2, err2 = p2.communicate(timeout=10)
    out1, err1 = p1.communicate(timeout=10)

    assert "FIRST=True" in out1, f"Primary worker failed to acquire lock: {out1} {err1}"
    assert "SECOND=False" in out1, f"Duplicate lock call inside primary worker should be False: {out1}"
    assert "FIRST=False" in out2, f"Secondary worker must not acquire lock while primary holds it: {out2} {err2}"

    # Verify PostgreSQL-backed distributed lease grants exclusivity, renews, expires, and releases cleanly
    assert sched_mod.acquire_distributed_lease("email_queue_worker", owner_id="pod-a:7:1", ttl_seconds=120) is True
    assert sched_mod.acquire_distributed_lease("email_queue_worker", owner_id="pod-b:7:1", ttl_seconds=120) is False
    assert sched_mod.acquire_distributed_lease("email_queue_worker", owner_id="pod-a:7:1", ttl_seconds=120) is True

    # Simulate lease expiration -> another instance reclaims cleanly
    lease_row = db.session.get(WorkerLease, "email_queue_worker")
    assert lease_row is not None
    lease_row.expires_at = utcnow() - timedelta(seconds=10)
    db.session.commit()
    assert sched_mod.acquire_distributed_lease("email_queue_worker", owner_id="pod-b:7:1", ttl_seconds=120) is True

    # Explicit release allows a new worker to take ownership immediately
    sched_mod.release_distributed_lease("email_queue_worker", owner_id="pod-b:7:1")
    assert sched_mod.acquire_distributed_lease("email_queue_worker", owner_id="pod-c:7:1", ttl_seconds=120) is True

    # Verify daily summary scheduler runs at most once across simulated instances per lease window
    db.session.add(
        OD(
            requested_by=seed_data["student"].id,
            faculty_id=seed_data["faculty"].id,
            event_date=date.today(),
            reason="Symposium",
            status=RequestStatus.MENTOR_APPROVED.value,
        )
    )
    db.session.commit()
    prev_mail_mode = app.config.get("MAIL_DELIVERY_MODE")
    app.config["MAIL_DELIVERY_MODE"] = "queue"
    try:
        before_count = db.session.query(EmailQueue).count()
        assert sched_mod.run_scheduled_daily_summary(owner_id="sched-pod-a", ttl_seconds=3600) is True
        assert sched_mod.run_scheduled_daily_summary(owner_id="sched-pod-b", ttl_seconds=3600) is False
        after_count = db.session.query(EmailQueue).count()
        assert after_count == before_count + 1
    finally:
        app.config["MAIL_DELIVERY_MODE"] = prev_mail_mode

    # Verify two concurrent email-worker threads cannot claim/send the same queued email twice
    conc_db = tmp_path / "concurrent_email_claim.db"
    conc_app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": f"sqlite:///{conc_db}",
            "SQLALCHEMY_ENGINE_OPTIONS": {"connect_args": {"check_same_thread": False, "timeout": 15}},
            "MAIL_DELIVERY_MODE": "queue",
            "AUTO_CREATE_TABLES": True,
        }
    )
    with conc_app.app_context():
        db.create_all()
        queue_email("Race Check", ["race@example.com"], "Deliver once")

    send_calls = []
    send_lock = threading.Lock()
    barrier = threading.Barrier(2)

    def slow_send(subject, recipients, body):
        time.sleep(0.08)
        with send_lock:
            send_calls.append((subject, list(recipients)))

    def run_worker():
        with conc_app.app_context():
            barrier.wait(timeout=5)
            process_email_queue(limit=5)
            db.session.remove()

    with patch("leave_app.services.emailing.send_email_now", side_effect=slow_send):
        t_a = threading.Thread(target=run_worker)
        t_b = threading.Thread(target=run_worker)
        t_a.start()
        t_b.start()
        t_a.join(timeout=5)
        t_b.join(timeout=5)

    assert len(send_calls) == 1
    with conc_app.app_context():
        final_row = db.session.query(EmailQueue).filter_by(subject="Race Check").one()
        assert final_row.status == EmailStatus.SENT.value
        db.session.remove()
        db.engine.dispose()


def test_supabase_pooler_uri_normalization_and_engine_pool_options():
    from config import build_engine_options, normalize_database_uri

    pooler_raw = "postgres://postgres.wilbjxwwoituormvslxj:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
    normalized_pooler = normalize_database_uri(pooler_raw)
    assert normalized_pooler.startswith("postgresql://postgres.wilbjxwwoituormvslxj:secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres")
    assert "pgbouncer=" not in normalized_pooler
    assert "sslmode=require" in normalized_pooler

    prod_pooler_opts = build_engine_options(normalized_pooler, "production")
    assert prod_pooler_opts == {
        "pool_pre_ping": True,
        "pool_recycle": 300,
        "pool_size": 5,
        "max_overflow": 10,
        "pool_timeout": 30,
    }

    direct_raw = "postgresql://postgres:secret@db.wilbjxwwoituormvslxj.supabase.co:5432/postgres"
    normalized_direct = normalize_database_uri(direct_raw)
    assert "sslmode=require" in normalized_direct
    direct_opts = build_engine_options(normalized_direct, "production")
    assert direct_opts["pool_recycle"] == 1800
    assert direct_opts["pool_size"] == 5
    assert direct_opts["max_overflow"] == 10
