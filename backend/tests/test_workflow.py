from datetime import date, timedelta
from leave_app.extensions import db
from leave_app.models import Leave, RequestStatus, User, Role
from leave_app.services.workflows import submit_leave_request, apply_leave_review


def test_leave_approval_workflow(app, seed_data):
    student = seed_data["student"]
    mentor = seed_data["mentor"]
    faculty = seed_data["faculty"]
    hod = seed_data["hod"]

    # 1. Student submits a leave request for 3 days
    start_date = date.today()
    end_date = start_date + timedelta(days=2)  # inclusive count is 3 days

    success, leave, error = submit_leave_request(
        student, start_date, end_date, "Medical issues", is_emergency=False
    )
    assert success is True
    assert leave is not None
    assert leave.status == RequestStatus.PENDING.value

    # 2. Mentor reviews and approves
    success, flash_res = apply_leave_review(
        leave.id, mentor.id, "APPROVE", "Recommended by mentor"
    )
    assert success is True
    assert leave.status == RequestStatus.MENTOR_APPROVED.value

    # 3. Faculty reviews and approves
    success, flash_res = apply_leave_review(
        leave.id, faculty.id, "APPROVE", "Forwarded by faculty advisor"
    )
    assert success is True
    assert leave.status == RequestStatus.FACULTY_APPROVED.value

    # 4. HOD reviews and approves
    success, flash_res = apply_leave_review(
        leave.id, hod.id, "APPROVE", "HOD Approved"
    )
    assert success is True
    assert leave.status == RequestStatus.APPROVED.value


def test_leave_rejection_workflow(app, seed_data):
    student = seed_data["student"]
    mentor = seed_data["mentor"]

    # 1. Student submits a leave request for 2 days
    start_date = date.today()
    end_date = start_date + timedelta(days=1)

    success, leave, error = submit_leave_request(
        student, start_date, end_date, "Family function", is_emergency=False
    )
    assert success is True
    assert leave.status == RequestStatus.PENDING.value

    # 2. Mentor reviews and rejects
    success, flash_res = apply_leave_review(
        leave.id, mentor.id, "REJECT", "Not recommended"
    )
    assert success is True
    assert leave.status == RequestStatus.REJECTED.value


def test_od_approval_workflow(app, seed_data):
    from leave_app.models import OD
    from leave_app.services.workflows import apply_od_review

    student = seed_data["student"]
    mentor = seed_data["mentor"]
    faculty = seed_data["faculty"]
    hod = seed_data["hod"]

    # In conftest.py, we created a class group which has faculty as advisor.
    # We will create an event coordinator user for this test.
    coordinator = User(
        username="event_coord",
        email="coord@example.com",
        role=Role.EVENT_COORDINATOR.value,
        full_name="Event Coordinator",
    )
    coordinator.set_password("password")
    db.session.add(coordinator)
    db.session.commit()

    # 1. Create OD request
    od = OD(
        requested_by=student.id,
        faculty_id=faculty.id,
        event_coordinator_id=coordinator.id,
        event_date=date.today(),
        reason= "Coding Contest",
        status=RequestStatus.PENDING.value,
    )
    db.session.add(od)
    db.session.commit()

    # 2. Event Coordinator reviews and approves
    success, flash_res = apply_od_review(od.id, coordinator.id, "APPROVE", "Valid participation")
    assert success is True
    assert od.status == RequestStatus.EVENT_COORDINATOR_APPROVED.value

    # 3. Mentor reviews and approves
    success, flash_res = apply_od_review(od.id, mentor.id, "APPROVE", "Mentor approved")
    assert success is True
    assert od.status == RequestStatus.MENTOR_APPROVED.value

    # 4. Faculty reviews and approves
    success, flash_res = apply_od_review(od.id, faculty.id, "APPROVE", "Faculty approved")
    assert success is True
    assert od.status == RequestStatus.FACULTY_APPROVED.value

    # 5. HOD reviews and approves (final stage)
    success, flash_res = apply_od_review(od.id, hod.id, "APPROVE", "HOD approved")
    assert success is True
    assert od.status == RequestStatus.APPROVED.value


def test_od_rejection_workflow(app, seed_data):
    from leave_app.models import OD
    from leave_app.services.workflows import apply_od_review

    student = seed_data["student"]
    faculty = seed_data["faculty"]

    coordinator = User(
        username="event_coord2",
        email="coord2@example.com",
        role=Role.EVENT_COORDINATOR.value,
        full_name="Event Coordinator 2",
    )
    coordinator.set_password("password")
    db.session.add(coordinator)
    db.session.commit()

    od = OD(
        requested_by=student.id,
        faculty_id=faculty.id,
        event_coordinator_id=coordinator.id,
        event_date=date.today(),
        reason="Workshop",
        status=RequestStatus.PENDING.value,
    )
    db.session.add(od)
    db.session.commit()

    # Event Coordinator reviews and rejects
    success, flash_res = apply_od_review(od.id, coordinator.id, "REJECT", "No proof found")
    assert success is True
    assert od.status == RequestStatus.REJECTED.value


def test_single_final_email_policy_and_html_template(app, seed_data, monkeypatch):
    from leave_app.models import EmailQueue, OD
    from leave_app.services import emailing
    from leave_app.services.workflows import apply_od_review

    app.config["MAIL_DELIVERY_MODE"] = "queue"
    EmailQueue.query.delete()
    db.session.commit()

    sent_messages = []

    def fake_send_now(subject, recipients, body, html_body=None):
        sent_messages.append({"subject": subject, "recipients": recipients, "body": body, "html": html_body})

    monkeypatch.setattr(emailing, "send_email_now", fake_send_now)

    student = seed_data["student"]
    mentor = seed_data["mentor"]
    faculty = seed_data["faculty"]
    hod = seed_data["hod"]

    # Leave submission + intermediate mentor/faculty approvals produce zero emails
    start_date = date.today() + timedelta(days=5)
    end_date = start_date + timedelta(days=1)
    ok, leave, _ = submit_leave_request(student, start_date, end_date, "Conference", False)
    assert ok is True
    assert len(sent_messages) == 0 and EmailQueue.query.count() == 0

    assert apply_leave_review(leave.id, mentor.id, "APPROVE", "OK")[0] is True
    assert len(sent_messages) == 0 and EmailQueue.query.count() == 0

    assert apply_leave_review(leave.id, faculty.id, "APPROVE", "OK")[0] is True
    assert len(sent_messages) == 0 and EmailQueue.query.count() == 0

    # Final HOD approval sends exactly 1 styled white-lavender HTML email immediately
    assert apply_leave_review(leave.id, hod.id, "APPROVE", "Granted")[0] is True
    assert len(sent_messages) == 1
    approved_mail = sent_messages[0]
    assert "Approved" in approved_mail["subject"]
    assert approved_mail["recipients"] == [student.email]
    assert approved_mail["html"] is not None
    assert "Application Details" in approved_mail["html"]
    assert "/static/logo.png" in approved_mail["html"]
    assert "<svg" not in approved_mail["html"]
    assert "Please review the remark below" not in approved_mail["html"]
    assert "#172B78" in approved_mail["html"]
    assert "APPROVED" in approved_mail["html"]
    assert "Academic Leave" in approved_mail["html"]
    assert "Conference" in approved_mail["html"]
    assert "View Application Details" in approved_mail["html"]

    # OD intermediate stages produce zero additional emails; rejection sends 1 email
    sent_messages.clear()

    od = OD(
        requested_by=student.id,
        faculty_id=faculty.id,
        event_date=date.today() + timedelta(days=8),
        reason="Robotics Expo",
        status=RequestStatus.PENDING.value,
    )
    db.session.add(od)
    db.session.commit()

    assert apply_od_review(od.id, mentor.id, "APPROVE", "OK")[0] is True
    assert len(sent_messages) == 0 and EmailQueue.query.count() == 0

    assert apply_od_review(od.id, faculty.id, "REJECT", "Missing invite")[0] is True
    assert len(sent_messages) == 1
    rej_mail = sent_messages[0]
    assert "Rejected" in rej_mail["subject"]
    assert "REJECTED" in rej_mail["html"]
    assert "Robotics Expo" in rej_mail["html"]


def test_forgot_password_otp_sends_immediately_and_resets_password(app, client, seed_data, monkeypatch):
    import re
    from leave_app.services import emailing

    app.config["MAIL_DELIVERY_MODE"] = "queue"
    sent_messages = []

    def fake_send_now(subject, recipients, body, html_body=None):
        sent_messages.append({"subject": subject, "recipients": recipients, "body": body, "html": html_body})

    monkeypatch.setattr(emailing, "send_email_now", fake_send_now)
    student = seed_data["student"]

    # Request OTP via API
    res = client.post("/api/v1/auth/forgot-password", json={"identifier": student.username})
    assert res.status_code == 200
    assert len(sent_messages) == 1
    msg = sent_messages[0]
    assert msg["recipients"] == [student.email]
    assert "Password Reset OTP" in msg["body"] or "reset the password" in msg["body"]
    assert msg["html"] is not None and "#172B78" in msg["html"] and "/static/logo.png" in msg["html"]

    match = re.search(r"OTP Code:\s*(\d{6})", msg["body"])
    assert match is not None
    otp_code = match.group(1)

    # Verify OTP and set a new password
    reset_res = client.post(
        "/api/v1/auth/verify-otp",
        json={
            "email_or_username": student.username,
            "otp": otp_code,
            "new_password": "NewSecurePassword123",
        },
    )
    assert reset_res.status_code == 200

    # Old password fails, new password succeeds
    old_login = client.post("/api/v1/auth/login", json={"username": student.username, "password": "password"})
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"username": student.username, "password": "NewSecurePassword123"},
    )
    assert new_login.status_code == 200


def test_all_enterprise_notification_variants_and_xss_escaping(app):
    from leave_app.services.email_templates import NOTIFICATION_VARIANTS, build_notification_email

    with app.app_context():
        assert len(NOTIFICATION_VARIANTS) == 11
        for variant_key, meta in NOTIFICATION_VARIANTS.items():
            subject, text_body, html_body = build_notification_email(
                variant=variant_key,
                subject=f"Test {meta['category']}",
                recipient_name="Student <script>alert(1)</script>",
                intro_prefix="Status update: ",
                intro_highlight=meta["badge"],
                intro_suffix=" in PermiTrack.",
                rows=[
                    {"icon": "user", "icon_color": "#2563EB", "label": "Reference", "value": "REF-101"},
                ],
                notice_lines=["Automated institutional notice."],
            )
            assert subject == f"Test {meta['category']}"
            assert meta["badge"] in text_body
            assert "#172B78" in html_body
            assert "/static/logo.png" in html_body
            assert "<svg" not in html_body
            assert "<script>" not in html_body
            assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_body

