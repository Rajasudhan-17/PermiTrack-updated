from datetime import date, timedelta

from leave_app.extensions import db
from leave_app.models import APIToken, Department, Leave, OD, RequestStatus, Role, User, utcnow
from leave_app.services.workflows import build_leave_conflict_snapshot


def _login_token(client, username, password="password"):
    res = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200
    return res.get_json()["token"]


def test_api_change_password_revokes_all_active_api_tokens(client, seed_data):
    """Part A #1: Password change revokes every active APIToken across devices and clears legacy token columns."""
    student = seed_data["student"]
    t1 = _login_token(client, student.username)
    t2 = _login_token(client, student.username)

    assert client.get("/api/v1/profile", headers={"X-API-Token": t1}).status_code == 200
    assert client.get("/api/v1/profile", headers={"X-API-Token": t2}).status_code == 200

    res = client.post(
        "/api/v1/auth/change-password",
        headers={"X-API-Token": t1},
        json={"old_password": "password", "new_password": "newpass123", "confirm_password": "newpass123"},
    )
    assert res.status_code == 200

    # Both active tokens must immediately be rejected with 401
    assert client.get("/api/v1/profile", headers={"X-API-Token": t1}).status_code == 401
    assert client.get("/api/v1/profile", headers={"X-API-Token": t2}).status_code == 401

    db.session.refresh(student)
    assert student.api_token is None
    assert student.token_expires_at is None
    assert APIToken.query.filter_by(user_id=student.id, is_revoked=False).count() == 0

    # Old password rejected, new password issues fresh active token
    assert client.post("/api/v1/auth/login", json={"username": student.username, "password": "password"}).status_code == 401
    t3 = _login_token(client, student.username, password="newpass123")
    assert client.get("/api/v1/profile", headers={"X-API-Token": t3}).status_code == 200


def test_api_admin_create_user_blank_register_number_and_case_uniqueness(client, seed_data):
    """Part A #3: Multiple students without register_number store NULL instead of '' and avoid 500 collisions."""
    admin = User(username="admin_staging_check", email="admin_staging_check@example.com", role=Role.ADMIN.value, full_name="Staging Admin")
    admin.set_password("password")
    db.session.add(admin)
    db.session.commit()
    admin_tok = _login_token(client, admin.username)

    res1 = client.post(
        "/api/v1/admin/users",
        headers={"X-API-Token": admin_tok},
        json={
            "full_name": "No Reg Student One",
            "username": "noreg_one",
            "email": "noreg1@example.com",
            "password": "password",
            "role": "student",
            "register_number": "",
        },
    )
    assert res1.status_code == 201

    res2 = client.post(
        "/api/v1/admin/users",
        headers={"X-API-Token": admin_tok},
        json={
            "full_name": "No Reg Student Two",
            "username": "noreg_two",
            "email": "noreg2@example.com",
            "password": "password",
            "role": "student",
            "register_number": "   ",
        },
    )
    assert res2.status_code == 201

    u1 = db.session.get(User, res1.get_json()["user_id"])
    u2 = db.session.get(User, res2.get_json()["user_id"])
    assert u1.register_number is None
    assert u2.register_number is None

    # Non-blank register_number still enforces case-insensitive uniqueness cleanly via HTTP 400
    res3 = client.post(
        "/api/v1/admin/users",
        headers={"X-API-Token": admin_tok},
        json={
            "full_name": "Reg Student",
            "username": "reg_one",
            "email": "reg1@example.com",
            "password": "password",
            "role": "student",
            "register_number": "310624ABC01",
        },
    )
    assert res3.status_code == 201

    res_dup = client.post(
        "/api/v1/admin/users",
        headers={"X-API-Token": admin_tok},
        json={
            "full_name": "Dup Reg Student",
            "username": "reg_two",
            "email": "reg2@example.com",
            "password": "password",
            "role": "student",
            "register_number": "310624abc01",
        },
    )
    assert res_dup.status_code == 400


def test_api_notifications_unread_uses_review_timestamp(client, seed_data):
    """Part A #4: Student notifications show unread after approval/rejection even if mark_read ran post-apply."""
    student = seed_data["student"]
    mentor = seed_data["mentor"]

    t_apply = utcnow() - timedelta(hours=2)
    t_read = utcnow() - timedelta(hours=1)
    t_review = utcnow() - timedelta(minutes=5)

    leave = Leave(
        requested_by=student.id,
        start_date=date.today() + timedelta(days=5),
        end_date=date.today() + timedelta(days=6),
        reason="Workshop leave",
        status=RequestStatus.APPROVED.value,
        applied_on=t_apply,
        reviewed_on=t_review,
        approved_by=mentor.id,
    )
    od = OD(
        requested_by=student.id,
        event_date=date.today() + timedelta(days=7),
        reason="Symposium OD",
        status=RequestStatus.EVENT_COORDINATOR_APPROVED.value,
        applied_on=t_apply,
        reviewed_on=t_review,
    )
    student.notifications_read_at = t_read
    db.session.add_all([leave, od])
    db.session.commit()

    stu_tok = _login_token(client, student.username)
    res = client.get("/api/v1/notifications", headers={"X-API-Token": stu_tok})
    assert res.status_code == 200
    items = {item["id"]: item for item in res.get_json()}

    assert items[f"leave-{leave.id}"]["unread"] is True
    assert items[f"od-{od.id}"]["unread"] is True

    # Calling mark_read flips unread to False cleanly
    assert client.post("/api/v1/notifications/mark_read", headers={"X-API-Token": stu_tok}).status_code == 200
    res2 = client.get("/api/v1/notifications", headers={"X-API-Token": stu_tok})
    items2 = {item["id"]: item for item in res2.get_json()}
    assert items2[f"leave-{leave.id}"]["unread"] is False
    assert items2[f"od-{od.id}"]["unread"] is False


def test_build_leave_conflict_snapshot_includes_mentor_approved_and_ec_od(app, seed_data):
    """Part A #5: build_leave_conflict_snapshot includes MENTOR_APPROVED leaves and EC/Mentor-approved ODs."""
    student = seed_data["student"]
    class_group = seed_data["class_group"]
    dept = seed_data["dept"]

    mates = []
    for idx in range(3):
        mate = User(
            username=f"mate_{idx}",
            email=f"mate_{idx}@example.com",
            role=Role.STUDENT.value,
            department_id=dept.id,
            class_group_id=class_group.id,
            full_name=f"Mate {idx}",
        )
        mate.set_password("password")
        mates.append(mate)
    db.session.add_all(mates)
    db.session.flush()

    target_day = date.today() + timedelta(days=10)
    target_leave = Leave(
        requested_by=student.id,
        start_date=target_day,
        end_date=target_day + timedelta(days=1),
        reason="Target leave",
        status=RequestStatus.PENDING.value,
    )
    mate_leave = Leave(
        requested_by=mates[0].id,
        start_date=target_day,
        end_date=target_day,
        reason="Mentor approved leave",
        status=RequestStatus.MENTOR_APPROVED.value,
    )
    mate_od_ec = OD(
        requested_by=mates[1].id,
        event_date=target_day,
        reason="EC approved OD",
        status=RequestStatus.EVENT_COORDINATOR_APPROVED.value,
    )
    mate_od_mentor = OD(
        requested_by=mates[2].id,
        event_date=target_day + timedelta(days=1),
        reason="Mentor approved OD",
        status=RequestStatus.MENTOR_APPROVED.value,
    )
    db.session.add_all([target_leave, mate_leave, mate_od_ec, mate_od_mentor])
    db.session.commit()

    snapshot = build_leave_conflict_snapshot(target_leave)
    assert snapshot["count"] == 3
    assert snapshot["level"] == "high"
