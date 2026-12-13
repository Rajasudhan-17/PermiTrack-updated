from datetime import date

from leave_app.extensions import db
from leave_app.models import Leave, OD, RequestStatus, Role, User


def _login_api(client, username):
    res = client.post("/api/v1/auth/login", json={"username": username, "password": "password"})
    assert res.status_code == 200
    return res.get_json()["token"]


def test_be_002_backward_compatible_pagination_and_search(client, seed_data):
    """BE-002: Student directory and Admin list endpoints support SQL LIMIT/OFFSET pagination & search while staying flat-list backward compatible."""
    dept = seed_data["dept"]
    cg = seed_data["class_group"]
    faculty = seed_data["faculty"]
    mentor = seed_data["mentor"]

    admin = User(username="admin_pg", email="admin_pg@example.com", role=Role.ADMIN.value, full_name="Admin PG")
    admin.set_password("password")
    db.session.add(admin)

    extra_students = []
    for i in range(15):
        st = User(
            username=f"pg_student_{i:02d}",
            email=f"pg_student_{i:02d}@example.com",
            role=Role.STUDENT.value,
            full_name=f"Page Student {i:02d}",
            register_number=f"PGREG{i:03d}",
            department_id=dept.id,
            class_group_id=cg.id,
            faculty_id=faculty.id,
            mentor_id=mentor.id,
        )
        st.set_password("password")
        extra_students.append(st)
    db.session.add_all(extra_students)
    db.session.flush()

    for idx, st in enumerate(extra_students[:7]):
        db.session.add(
            Leave(
                requested_by=st.id,
                start_date=date.today(),
                end_date=date.today(),
                reason=f"Paginated leave {idx}",
                status=RequestStatus.PENDING.value,
            )
        )
        db.session.add(
            OD(
                requested_by=st.id,
                faculty_id=faculty.id,
                event_date=date.today(),
                reason=f"Paginated OD {idx}",
                status=RequestStatus.PENDING.value,
            )
        )
    db.session.commit()

    fac_tok = _login_api(client, faculty.username)
    adm_tok = _login_api(client, admin.username)

    # 1. Unpaginated /api/v1/students preserves flat list + X-Total-Count header
    unpag = client.get("/api/v1/students", headers={"X-API-Token": fac_tok})
    assert unpag.status_code == 200
    assert isinstance(unpag.get_json(), list)
    assert len(unpag.get_json()) == 16
    assert int(unpag.headers.get("X-Total-Count", 0)) == 16

    # 2. Paginated /api/v1/students returns items + metadata
    pag = client.get("/api/v1/students?page=2&per_page=5&search=Page Student", headers={"X-API-Token": fac_tok})
    assert pag.status_code == 200
    body = pag.get_json()
    assert len(body["items"]) == 5
    assert body["pagination"] == {"page": 2, "per_page": 5, "total": 15, "pages": 3}
    assert int(pag.headers.get("X-Total-Count", 0)) == 15

    # 3. Admin users, leaves, and ODs support paginated mode & server search
    u_pag = client.get("/api/v1/admin/users?page=1&per_page=6&role=student", headers={"X-API-Token": adm_tok})
    assert u_pag.status_code == 200
    u_body = u_pag.get_json()
    assert len(u_body["items"]) == 6
    assert u_body["pagination"]["total"] == 16

    l_pag = client.get("/api/v1/admin/all-leaves?page=1&per_page=4&search=Paginated leave 3", headers={"X-API-Token": adm_tok})
    assert l_pag.status_code == 200
    assert l_pag.get_json()["pagination"]["total"] == 1

    o_pag = client.get("/api/v1/admin/all-ods?page=1&per_page=4", headers={"X-API-Token": adm_tok})
    assert o_pag.status_code == 200
    assert len(o_pag.get_json()["items"]) == 4
    assert o_pag.get_json()["pagination"]["total"] == 7


def test_fe_009_authenticated_admin_reports_api_and_csv_sanitization(client, seed_data):
    """FE-009: Authenticated /api/v1/admin/reports streams CSV/PDF and neutralizes CSV formulas."""
    student = seed_data["student"]
    admin = User(username="admin_rep", email="admin_rep@example.com", role=Role.ADMIN.value, full_name="Admin Rep")
    admin.set_password("password")
    db.session.add(admin)
    db.session.add(
        Leave(
            requested_by=student.id,
            start_date=date.today(),
            end_date=date.today(),
            reason="=CMD('calc')",
            status=RequestStatus.PENDING.value,
        )
    )
    db.session.commit()

    st_tok = _login_api(client, student.username)
    adm_tok = _login_api(client, admin.username)

    assert client.get("/api/v1/admin/reports?format=csv", headers={"X-API-Token": st_tok}).status_code == 403

    csv_res = client.get("/api/v1/admin/reports?format=csv", headers={"X-API-Token": adm_tok})
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.content_type
    csv_text = csv_res.get_data(as_text=True)
    assert "'=CMD('calc')" in csv_text

    pdf_res = client.get("/api/v1/admin/reports?format=pdf", headers={"X-API-Token": adm_tok})
    assert pdf_res.status_code == 200
    assert "application/pdf" in pdf_res.content_type
    assert pdf_res.data.startswith(b"%PDF-1.4")
