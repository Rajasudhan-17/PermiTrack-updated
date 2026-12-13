from datetime import date
from io import BytesIO

from leave_app.extensions import db
from leave_app.models import ClassGroup, Department, Leave, OD, RequestStatus, Role, User


def _login_api(client, username):
    res = client.post("/api/v1/auth/login", json={"username": username, "password": "password"})
    assert res.status_code == 200
    return res.get_json()["token"]


def _login_ssr(client, username):
    res = client.post("/login", data={"username": username, "password": "password"})
    assert res.status_code == 302


def _setup_multi_department_matrix():
    dept_a = Department(name="Computer Science")
    dept_b = Department(name="Mechanical Engineering")
    db.session.add_all([dept_a, dept_b])
    db.session.flush()

    hod_a = User(username="hod_a", email="hod_a@example.com", role=Role.HOD.value, full_name="HOD A")
    hod_b = User(username="hod_b", email="hod_b@example.com", role=Role.HOD.value, full_name="HOD B", department_id=dept_b.id)
    hod_unassigned = User(username="hod_unassigned", email="hod_u@example.com", role=Role.HOD.value, full_name="HOD Unassigned")

    fac_a1 = User(username="fac_a1", email="fac_a1@example.com", role=Role.FACULTY.value, full_name="Fac A1", department_id=dept_a.id)
    fac_a2 = User(username="fac_a2", email="fac_a2@example.com", role=Role.FACULTY.value, full_name="Fac A2", department_id=dept_a.id)
    fac_b1 = User(username="fac_b1", email="fac_b1@example.com", role=Role.FACULTY.value, full_name="Fac B1", department_id=dept_b.id)
    fac_unassigned = User(username="fac_u", email="fac_u@example.com", role=Role.FACULTY.value, full_name="Fac Unassigned", department_id=dept_a.id)

    men_a1 = User(username="men_a1", email="men_a1@example.com", role=Role.MENTOR.value, full_name="Men A1", department_id=dept_a.id)
    men_a2 = User(username="men_a2", email="men_a2@example.com", role=Role.MENTOR.value, full_name="Men A2", department_id=dept_a.id)
    men_unassigned = User(username="men_u", email="men_u@example.com", role=Role.MENTOR.value, full_name="Men Unassigned", department_id=dept_a.id)

    coord_1 = User(username="coord_1", email="coord_1@example.com", role=Role.EVENT_COORDINATOR.value, full_name="Coord 1")
    coord_2 = User(username="coord_2", email="coord_2@example.com", role=Role.EVENT_COORDINATOR.value, full_name="Coord 2")
    admin = User(username="sys_admin_authz", email="admin_authz@example.com", role=Role.ADMIN.value, full_name="Admin")

    all_staff = [
        hod_a, hod_b, hod_unassigned,
        fac_a1, fac_a2, fac_b1, fac_unassigned,
        men_a1, men_a2, men_unassigned,
        coord_1, coord_2, admin,
    ]
    for u in all_staff:
        u.set_password("password")
    db.session.add_all(all_staff)
    db.session.flush()

    dept_a.hod_id = hod_a.id
    dept_b.hod_id = hod_b.id

    cg_a1 = ClassGroup(department_id=dept_a.id, year=2, section="A", faculty_id=fac_a1.id)
    cg_a2 = ClassGroup(department_id=dept_a.id, year=2, section="B", faculty_id=fac_a2.id)
    cg_b1 = ClassGroup(department_id=dept_b.id, year=2, section="A", faculty_id=fac_b1.id)
    db.session.add_all([cg_a1, cg_a2, cg_b1])
    db.session.flush()

    st_a1 = User(
        username="st_a1", email="st_a1@example.com", role=Role.STUDENT.value, full_name="Student A1",
        register_number="A001", department_id=dept_a.id, class_group_id=cg_a1.id, mentor_id=men_a1.id, faculty_id=fac_a1.id,
    )
    st_a2 = User(
        username="st_a2", email="st_a2@example.com", role=Role.STUDENT.value, full_name="Student A2",
        register_number="A002", department_id=dept_a.id, class_group_id=cg_a2.id, mentor_id=men_a2.id, faculty_id=fac_a2.id,
    )
    st_b1 = User(
        username="st_b1", email="st_b1@example.com", role=Role.STUDENT.value, full_name="Student B1",
        register_number="B001", department_id=dept_b.id, class_group_id=cg_b1.id, mentor_id=men_a2.id, faculty_id=fac_b1.id,
    )
    for st in (st_a1, st_a2, st_b1):
        st.set_password("password")
    db.session.add_all([st_a1, st_a2, st_b1])
    db.session.commit()

    return {
        "dept_a": dept_a, "dept_b": dept_b,
        "hod_a": hod_a, "hod_b": hod_b, "hod_unassigned": hod_unassigned,
        "fac_a1": fac_a1, "fac_a2": fac_a2, "fac_b1": fac_b1, "fac_unassigned": fac_unassigned,
        "men_a1": men_a1, "men_a2": men_a2, "men_unassigned": men_unassigned,
        "coord_1": coord_1, "coord_2": coord_2, "admin": admin,
        "cg_a1": cg_a1, "cg_a2": cg_a2, "cg_b1": cg_b1,
        "st_a1": st_a1, "st_a2": st_a2, "st_b1": st_b1,
    }


def test_sec_002_od_and_leave_proof_authorization_matrix(client, app, tmp_path):
    """SEC-002: Verify OD and Leave proof downloads enforce strict ownership, assignment, and dept boundaries."""
    od_dir = tmp_path / "od_proofs"
    lv_dir = tmp_path / "leave_proofs"
    od_dir.mkdir()
    lv_dir.mkdir()
    app.config["STORAGE_BACKEND"] = "local"
    app.config["LOCAL_UPLOAD_ROOT"] = str(tmp_path)
    app.config["OD_UPLOAD_FOLDER"] = str(od_dir)
    app.config["LEAVE_UPLOAD_FOLDER"] = str(lv_dir)

    ctx = _setup_multi_department_matrix()

    st_a1_token = _login_api(client, ctx["st_a1"].username)
    st_a2_token = _login_api(client, ctx["st_a2"].username)
    coord1_token = _login_api(client, ctx["coord_1"].username)
    coord2_token = _login_api(client, ctx["coord_2"].username)
    men1_token = _login_api(client, ctx["men_a1"].username)
    men2_token = _login_api(client, ctx["men_a2"].username)
    fac1_token = _login_api(client, ctx["fac_a1"].username)
    fac2_token = _login_api(client, ctx["fac_a2"].username)
    hod_a_token = _login_api(client, ctx["hod_a"].username)
    hod_b_token = _login_api(client, ctx["hod_b"].username)
    admin_token = _login_api(client, ctx["admin"].username)

    od = OD(
        requested_by=ctx["st_a1"].id,
        faculty_id=ctx["fac_a1"].id,
        event_coordinator_id=ctx["coord_1"].id,
        event_date=date.today(),
        reason="Symposium Proof Test",
        status=RequestStatus.PENDING.value,
    )
    lv = Leave(
        requested_by=ctx["st_a1"].id,
        start_date=date.today(),
        end_date=date.today(),
        reason="Medical Proof Test",
        status=RequestStatus.PENDING.value,
    )
    db.session.add_all([od, lv])
    db.session.commit()

    # Student uploads real PDF proof files via owner endpoints
    res_up_od = client.post(
        f"/api/v1/ods/{od.id}/proof",
        headers={"X-API-Token": st_a1_token},
        data={"proof": (BytesIO(b"%PDF-1.4\n%test\n"), "od.pdf")},
        content_type="multipart/form-data",
    )
    assert res_up_od.status_code == 200

    res_up_lv = client.post(
        f"/api/v1/leaves/{lv.id}/proof",
        headers={"X-API-Token": st_a1_token},
        data={"proof": (BytesIO(b"%PDF-1.4\n%test\n"), "lv.pdf")},
        content_type="multipart/form-data",
    )
    assert res_up_lv.status_code == 200

    # Authorized OD proof viewers
    for tok in (st_a1_token, coord1_token, men1_token, fac1_token, hod_a_token, admin_token):
        assert client.get(f"/api/v1/ods/{od.id}/proof", headers={"X-API-Token": tok}).status_code == 200

    # Unauthorized OD proof viewers -> 403 (cross-student, cross-coordinator, cross-mentor, cross-faculty, cross-dept HOD)
    for tok in (st_a2_token, coord2_token, men2_token, fac2_token, hod_b_token):
        assert client.get(f"/api/v1/ods/{od.id}/proof", headers={"X-API-Token": tok}).status_code == 403

    # Authorized Leave proof viewers
    for tok in (st_a1_token, men1_token, fac1_token, hod_a_token, admin_token):
        assert client.get(f"/api/v1/leaves/{lv.id}/proof", headers={"X-API-Token": tok}).status_code == 200

    # Unauthorized Leave proof viewers -> 403
    for tok in (st_a2_token, coord1_token, men2_token, fac2_token, hod_b_token):
        assert client.get(f"/api/v1/leaves/{lv.id}/proof", headers={"X-API-Token": tok}).status_code == 403


def test_sec_003_student_directory_detail_and_profile_no_global_fallback(client, app):
    """SEC-003: Unassigned staff receive 0/empty instead of global student fallback; detail enforces cohort boundaries."""
    ctx = _setup_multi_department_matrix()

    st_a1_token = _login_api(client, ctx["st_a1"].username)
    fac_a1_token = _login_api(client, ctx["fac_a1"].username)
    fac_a2_token = _login_api(client, ctx["fac_a2"].username)
    fac_un_token = _login_api(client, ctx["fac_unassigned"].username)
    men_a1_token = _login_api(client, ctx["men_a1"].username)
    men_un_token = _login_api(client, ctx["men_unassigned"].username)
    hod_a_token = _login_api(client, ctx["hod_a"].username)
    hod_b_token = _login_api(client, ctx["hod_b"].username)
    hod_un_token = _login_api(client, ctx["hod_unassigned"].username)
    coord1_token = _login_api(client, ctx["coord_1"].username)
    admin_token = _login_api(client, ctx["admin"].username)

    # Unassigned Faculty / Mentor / HOD must NEVER fall back to all department/system students
    for tok in (fac_un_token, men_un_token, hod_un_token):
        dir_res = client.get("/api/v1/students", headers={"X-API-Token": tok})
        assert dir_res.status_code == 200
        assert dir_res.get_json() == []

        prof_res = client.get("/api/v1/profile", headers={"X-API-Token": tok})
        assert prof_res.status_code == 200
        assert prof_res.get_json()["assigned_students_count"] == 0

    # Assigned scopes return exact cohorts only
    fac_a1_ids = {s["id"] for s in client.get("/api/v1/students", headers={"X-API-Token": fac_a1_token}).get_json()}
    assert fac_a1_ids == {ctx["st_a1"].id}

    men_a1_ids = {s["id"] for s in client.get("/api/v1/students", headers={"X-API-Token": men_a1_token}).get_json()}
    assert men_a1_ids == {ctx["st_a1"].id}

    hod_a_ids = {s["id"] for s in client.get("/api/v1/students", headers={"X-API-Token": hod_a_token}).get_json()}
    assert hod_a_ids == {ctx["st_a1"].id, ctx["st_a2"].id}
    assert client.get("/api/v1/profile", headers={"X-API-Token": hod_a_token}).get_json()["assigned_students_count"] == 2

    hod_b_ids = {s["id"] for s in client.get("/api/v1/students", headers={"X-API-Token": hod_b_token}).get_json()}
    assert hod_b_ids == {ctx["st_b1"].id}

    admin_ids = {s["id"] for s in client.get("/api/v1/students", headers={"X-API-Token": admin_token}).get_json()}
    assert admin_ids == {ctx["st_a1"].id, ctx["st_a2"].id, ctx["st_b1"].id}

    # Student and Event Coordinator cannot access directory or detail
    assert client.get("/api/v1/students", headers={"X-API-Token": st_a1_token}).status_code == 403
    assert client.get("/api/v1/students", headers={"X-API-Token": coord1_token}).status_code == 403
    assert client.get(f"/api/v1/students/{ctx['st_a1'].id}/detail", headers={"X-API-Token": coord1_token}).status_code == 403

    # Detail access matrix for st_a1
    for tok in (fac_a1_token, men_a1_token, hod_a_token, admin_token):
        assert client.get(f"/api/v1/students/{ctx['st_a1'].id}/detail", headers={"X-API-Token": tok}).status_code == 200
    for tok in (st_a1_token, fac_a2_token, fac_un_token, men_un_token, hod_b_token, hod_un_token):
        assert client.get(f"/api/v1/students/{ctx['st_a1'].id}/detail", headers={"X-API-Token": tok}).status_code == 403


def test_sec_003_attendance_api_and_ssr_cohort_boundaries(client, app):
    """SEC-003: REST and SSR attendance routes enforce strict class-group and department boundaries."""
    ctx = _setup_multi_department_matrix()
    today_str = date.today().strftime("%Y-%m-%d")

    fac_a1_token = _login_api(client, ctx["fac_a1"].username)
    fac_a2_token = _login_api(client, ctx["fac_a2"].username)
    hod_a_token = _login_api(client, ctx["hod_a"].username)
    hod_b_token = _login_api(client, ctx["hod_b"].username)

    # REST attendance sheet/mark cross-class & cross-department restrictions
    assert client.get(
        f"/api/v1/attendance/sheet?class_id={ctx['cg_a1'].id}&date={today_str}",
        headers={"X-API-Token": fac_a1_token},
    ).status_code == 200
    assert client.get(
        f"/api/v1/attendance/sheet?class_id={ctx['cg_a2'].id}&date={today_str}",
        headers={"X-API-Token": fac_a1_token},
    ).status_code == 403
    assert client.get(
        f"/api/v1/attendance/sheet?class_id={ctx['cg_b1'].id}&date={today_str}",
        headers={"X-API-Token": hod_a_token},
    ).status_code == 403
    assert client.post(
        "/api/v1/attendance/mark",
        headers={"X-API-Token": fac_a2_token},
        json={"class_id": ctx["cg_a1"].id, "date": today_str, "records": []},
    ).status_code == 403
    assert client.post(
        "/api/v1/attendance/mark",
        headers={"X-API-Token": hod_b_token},
        json={"class_id": ctx["cg_a1"].id, "date": today_str, "records": []},
    ).status_code == 403

    # SSR /attendance/mark and /attendance/history checks
    _login_ssr(client, ctx["fac_a1"].username)
    assert client.get(f"/attendance/mark?class_id={ctx['cg_a1'].id}").status_code == 200
    assert client.get(f"/attendance/mark?class_id={ctx['cg_a2'].id}").status_code == 403
    assert client.post(
        "/attendance/mark",
        data={"class_id": str(ctx["cg_a2"].id), "date": today_str, f"status_{ctx['st_a2'].id}": "ABSENT"},
    ).status_code == 403

    assert client.get(f"/attendance/history?student_id={ctx['st_a1'].id}").status_code == 200
    assert client.get(f"/attendance/history?student_id={ctx['st_a2'].id}").status_code == 403
    assert client.get(f"/attendance/history?student_id={ctx['st_b1'].id}").status_code == 403
    client.post("/logout")

    _login_ssr(client, ctx["coord_1"].username)
    assert client.get(f"/attendance/history?student_id={ctx['st_a1'].id}").status_code == 403
    client.post("/logout")

    _login_ssr(client, ctx["hod_b"].username)
    assert client.get(f"/attendance/mark?class_id={ctx['cg_a1'].id}").status_code == 403
    assert client.get(f"/attendance/history?student_id={ctx['st_a1'].id}").status_code == 403
    assert client.get(f"/attendance/history?student_id={ctx['st_b1'].id}").status_code == 200
