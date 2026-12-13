from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
import filecmp

from leave_app.extensions import db
from leave_app.models import (
    APIToken,
    AttendanceRecord,
    AttendanceStatus,
    EmailQueue,
    EmailStatus,
    Leave,
    LoginAttempt,
    OD,
    OTPToken,
    RequestStatus,
    Role,
    User,
    utcnow,
)
from leave_app.services.emailing import process_email_queue
from leave_app.services.scheduler import purge_expired_auth_artifacts, queue_daily_summary_emails
from leave_app.services.workflows import submit_leave_request


def test_be_003_leave_overlap_includes_mentor_approved(app, seed_data):
    """BE-003: MENTOR_APPROVED leaves must block overlapping duplicate leave submissions."""
    student = seed_data["student"]
    start = date.today() + timedelta(days=5)
    end = start + timedelta(days=2)

    db.session.add(
        Leave(
            requested_by=student.id,
            approved_by=seed_data["faculty"].id,
            start_date=start,
            end_date=end,
            reason="Initial approved by mentor",
            status=RequestStatus.MENTOR_APPROVED.value,
        )
    )
    db.session.commit()

    ok, leave, err = submit_leave_request(student, start + timedelta(days=1), end, "Duplicate", False)
    assert ok is False
    assert leave is None
    assert "overlapping" in err[0].lower()


def test_be_004_email_queue_orphan_recovery_and_retry_cap(app):
    """BE-004: Stale SENDING email rows are recovered and attempts >= EMAIL_MAX_RETRIES are not retried forever."""
    now = utcnow()
    stale = EmailQueue(
        subject="Orphaned Mail",
        recipients='["student@example.com"]',
        body="Should recover",
        status=EmailStatus.SENDING.value,
        attempts=1,
        available_at=now - timedelta(minutes=10),
    )
    exhausted = EmailQueue(
        subject="Dead Letter Mail",
        recipients='["student@example.com"]',
        body="Should stay dead-lettered",
        status=EmailStatus.FAILED.value,
        attempts=app.config.get("EMAIL_MAX_RETRIES", 5),
        available_at=now - timedelta(minutes=1),
    )
    db.session.add_all([stale, exhausted])
    db.session.commit()

    processed = process_email_queue(limit=10)
    assert processed == 1

    db.session.refresh(stale)
    db.session.refresh(exhausted)
    assert stale.status == EmailStatus.SENT.value
    assert exhausted.status == EmailStatus.FAILED.value
    assert exhausted.attempts == app.config.get("EMAIL_MAX_RETRIES", 5)


def test_scheduler_daily_summary_queries_mentor_approved_for_faculty(app, seed_data):
    """Daily summary for faculty counts MENTOR_APPROVED items, not PENDING."""
    student = seed_data["student"]
    faculty = seed_data["faculty"]
    db.session.query(EmailQueue).delete()
    db.session.commit()

    db.session.add(
        Leave(
            requested_by=student.id,
            start_date=date.today(),
            end_date=date.today(),
            reason="Still with mentor",
            status=RequestStatus.PENDING.value,
        )
    )
    db.session.commit()

    app.config["MAIL_DELIVERY_MODE"] = "queue"
    queue_daily_summary_emails()
    assert EmailQueue.query.filter(EmailQueue.recipients.contains(faculty.email)).count() == 0

    Leave.query.update({"status": RequestStatus.MENTOR_APPROVED.value})
    db.session.commit()
    queue_daily_summary_emails()
    queued = EmailQueue.query.filter(EmailQueue.recipients.contains(faculty.email)).all()
    assert len(queued) == 1
    assert "0 OD request(s) and 1 leave request(s)" in queued[0].body


def test_safe_staff_deletion_preserves_student_records(client, seed_data):
    """Deleting a Faculty or Mentor must nullify approver/marker FKs and keep student Leave/OD/Attendance history."""
    student = seed_data["student"]
    faculty = seed_data["faculty"]
    mentor = seed_data["mentor"]

    admin = User(username="admin_safe_del", email="admin_safe_del@example.com", role=Role.ADMIN.value, full_name="Admin Safe")
    admin.set_password("password")
    db.session.add(admin)
    db.session.commit()

    leave = Leave(
        requested_by=student.id,
        approved_by=faculty.id,
        start_date=date.today(),
        end_date=date.today(),
        reason="Preserve me",
        status=RequestStatus.APPROVED.value,
    )
    od = OD(
        requested_by=student.id,
        faculty_id=faculty.id,
        approved_by=mentor.id,
        event_date=date.today(),
        reason="Preserve OD",
        status=RequestStatus.APPROVED.value,
    )
    att = AttendanceRecord(
        student_id=student.id,
        class_group_id=student.class_group_id,
        date=date.today(),
        status=AttendanceStatus.PRESENT.value,
        marked_by=faculty.id,
    )
    db.session.add_all([leave, od, att])
    db.session.commit()

    leave_id, od_id, att_id = leave.id, od.id, att.id
    adm_tok = client.post("/api/v1/auth/login", json={"username": admin.username, "password": "password"}).get_json()["token"]
    res = client.delete(f"/api/v1/admin/users/{faculty.id}", headers={"X-API-Token": adm_tok})
    assert res.status_code == 200

    # Student academic history survives intact; nullable FKs cleared and NOT NULL marked_by transferred to acting admin
    assert db.session.get(Leave, leave_id) is not None
    assert db.session.get(Leave, leave_id).approved_by is None
    assert db.session.get(OD, od_id) is not None
    assert db.session.get(OD, od_id).faculty_id is None
    assert db.session.get(AttendanceRecord, att_id) is not None
    assert db.session.get(AttendanceRecord, att_id).marked_by == admin.id


def test_expired_token_and_otp_cleanup(app, seed_data):
    """purge_expired_auth_artifacts removes stale tokens/OTPs/attempts while retaining valid records."""
    student = seed_data["student"]
    now = utcnow()

    valid_tok = APIToken(user_id=student.id, hashed_token="a" * 64, expires_at=now + timedelta(hours=12), is_revoked=False)
    expired_tok = APIToken(user_id=student.id, hashed_token="b" * 64, expires_at=now - timedelta(hours=1), is_revoked=False)
    old_revoked_tok = APIToken(
        user_id=student.id, hashed_token="c" * 64, created_at=now - timedelta(days=10), expires_at=now + timedelta(hours=1), is_revoked=True
    )

    valid_otp = OTPToken(user_id=student.id, otp="111111", expires_at=now + timedelta(minutes=10), is_used=False)
    expired_otp = OTPToken(user_id=student.id, otp="222222", expires_at=now - timedelta(minutes=5), is_used=False)

    old_attempt = LoginAttempt(
        key="old|127.0.0.1", username="old", ip_address="127.0.0.1", attempt_count=2,
        window_started_at=now - timedelta(days=10), last_attempt_at=now - timedelta(days=10), locked_until=None,
    )
    active_attempt = LoginAttempt(
        key="active|127.0.0.1", username="active", ip_address="127.0.0.1", attempt_count=5,
        window_started_at=now, last_attempt_at=now, locked_until=now + timedelta(minutes=10),
    )

    db.session.add_all([valid_tok, expired_tok, old_revoked_tok, valid_otp, expired_otp, old_attempt, active_attempt])
    db.session.commit()

    counts = purge_expired_auth_artifacts(retention_days=7)
    assert counts["api_tokens"] == 2
    assert counts["otp_tokens"] == 1
    assert counts["login_attempts"] == 1

    assert db.session.query(APIToken).count() == 1
    assert db.session.query(OTPToken).count() == 1
    assert db.session.query(LoginAttempt).count() == 1


def test_be_005_invalid_leave_proof_returns_400(client, seed_data):
    """BE-005: Invalid leave proof file upload returns 400 instead of silently ignoring failure."""
    student = seed_data["student"]
    tok = client.post("/api/v1/auth/login", json={"username": student.username, "password": "password"}).get_json()["token"]
    res = client.post(
        "/api/v1/leaves",
        headers={"X-API-Token": tok},
        data={
            "start_date": date.today().strftime("%Y-%m-%d"),
            "end_date": date.today().strftime("%Y-%m-%d"),
            "reason": "Fever",
            "proof": (BytesIO(b"MZ_executable"), "malware.exe"),
        },
        content_type="multipart/form-data",
    )
    assert res.status_code == 400
    assert Leave.query.filter_by(requested_by=student.id).count() == 0


def test_source_tree_parity_backend_and_frontend():
    """Source tree parity: mirrored backend/root and frontend/src/root src trees must stay identical."""
    repo_root = next(
        p for p in Path(__file__).resolve().parents
        if (p / "backend").is_dir() and (p / "frontend").is_dir()
    )
    pairs = [
        ("backend/leave_app", "leave_app"),
        ("backend/tests", "tests"),
        ("backend/migrations/versions", "migrations/versions"),
        ("frontend/src", "src"),
    ]
    for a_rel, b_rel in pairs:
        pa, pb = repo_root / a_rel, repo_root / b_rel
        fa = {p.relative_to(pa).as_posix() for p in pa.rglob("*") if p.is_file() and "__pycache__" not in p.parts}
        fb = {p.relative_to(pb).as_posix() for p in pb.rglob("*") if p.is_file() and "__pycache__" not in p.parts}
        assert fa == fb, f"File set mismatch between {a_rel} and {b_rel}: {fa ^ fb}"
        for rel in sorted(fa):
            assert filecmp.cmp(pa / rel, pb / rel, shallow=False), f"Content drift in {a_rel}/{rel} vs {b_rel}/{rel}"
