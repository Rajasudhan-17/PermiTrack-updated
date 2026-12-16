import pytest
from datetime import date, timedelta
from leave_app.models import (
    AttendanceRecord,
    AttendanceStatus,
    ClassGroup,
    Department,
    Leave,
    OD,
    RequestStatus,
    Role,
    User,
    utcnow,
)
from leave_app.extensions import db
from leave_app.services.attendance import (
    get_attendance_sheet,
    get_student_attendance_summary,
    save_attendance_sheet,
    sync_attendance_for_approved_leave,
    sync_attendance_for_approved_od,
)
from leave_app.services.workflows import apply_leave_review, apply_od_review


def test_attendance_auto_detect_leave_and_od_reason(app):
    """Verify attendance sheet automatically detects approved leaves & ODs with student reasons."""
    with app.app_context():
        dept = Department(name="CSE Attendance Dept")
        db.session.add(dept)
        db.session.commit()

        faculty = User(username="fac_att", email="fac_att@example.com", _role=Role.FACULTY.value, department_id=dept.id)
        hod = User(username="hod_att", email="hod_att@example.com", _role=Role.HOD.value, department_id=dept.id)
        faculty.set_password("Pass123!")
        hod.set_password("Pass123!")
        db.session.add_all([faculty, hod])
        db.session.commit()

        dept.hod_id = hod.id
        cg = ClassGroup(department_id=dept.id, year=3, section="A", faculty_id=faculty.id)
        db.session.add(cg)
        db.session.commit()

        student1 = User(
            username="student_leave_att",
            email="s1_att@example.com",
            _role=Role.STUDENT.value,
            department_id=dept.id,
            class_group_id=cg.id,
            register_number="REG001",
        )
        student2 = User(
            username="student_od_att",
            email="s2_att@example.com",
            _role=Role.STUDENT.value,
            department_id=dept.id,
            class_group_id=cg.id,
            register_number="REG002",
        )
        student1.set_password("Pass123!")
        student2.set_password("Pass123!")
        db.session.add_all([student1, student2])
        db.session.commit()

        target_date = date(2026, 10, 15)

        # Create approved Leave for Student 1
        approved_leave = Leave(
            requested_by=student1.id,
            start_date=target_date,
            end_date=target_date,
            reason="Fever and Doctor Consultation",
            status=RequestStatus.APPROVED.value,
            approved_by=hod.id,
        )

        # Create approved OD for Student 2
        approved_od = OD(
            requested_by=student2.id,
            event_date=target_date,
            reason="National Level Robotics Contest",
            status=RequestStatus.APPROVED.value,
            approved_by=hod.id,
        )
        db.session.add_all([approved_leave, approved_od])
        db.session.commit()

        # Load attendance sheet for target date
        sheet = get_attendance_sheet(cg.id, target_date)
        assert len(sheet) == 2

        item1 = next(i for i in sheet if i["student"].id == student1.id)
        item2 = next(i for i in sheet if i["student"].id == student2.id)

        # Check Student 1 auto-detected Leave and reason
        assert item1["status"] == AttendanceStatus.LEAVE.value
        assert "Approved Leave: Fever and Doctor Consultation" in item1["reason"]
        assert item1["is_auto"] is True

        # Check Student 2 auto-detected OD and reason
        assert item2["status"] == AttendanceStatus.OD.value
        assert "Approved OD: National Level Robotics Contest" in item2["reason"]
        assert item2["is_auto"] is True


def test_save_attendance_sheet_and_sync(app):
    """Verify saving attendance sheet and real-time synchronization on HOD approval."""
    with app.app_context():
        dept = Department(name="ECE Attendance Dept")
        db.session.add(dept)
        db.session.commit()

        faculty = User(username="fac_ece", email="fac_ece@example.com", _role=Role.FACULTY.value, department_id=dept.id)
        hod = User(username="hod_ece", email="hod_ece@example.com", _role=Role.HOD.value, department_id=dept.id)
        faculty.set_password("Pass123!")
        hod.set_password("Pass123!")
        db.session.add_all([faculty, hod])
        db.session.commit()

        dept.hod_id = hod.id
        cg = ClassGroup(department_id=dept.id, year=2, section="B", faculty_id=faculty.id)
        db.session.add(cg)
        db.session.commit()

        student = User(
            username="student_sync",
            email="s_sync@example.com",
            _role=Role.STUDENT.value,
            department_id=dept.id,
            class_group_id=cg.id,
            register_number="REG003",
        )
        student.set_password("Pass123!")
        db.session.add(student)
        db.session.commit()

        target_date = date(2026, 11, 20)

        # Save initial attendance (marked as PRESENT)
        records_data = {
            student.id: {
                "status": AttendanceStatus.PRESENT.value,
                "reason": "",
                "leave_id": None,
                "od_id": None,
            }
        }
        count = save_attendance_sheet(cg.id, target_date, records_data, faculty)
        assert count == 1

        rec = AttendanceRecord.query.filter_by(student_id=student.id, date=target_date).first()
        assert rec is not None
        assert rec.status == AttendanceStatus.PRESENT.value

        # Create leave that gets HOD approved
        leave = Leave(
            requested_by=student.id,
            start_date=target_date,
            end_date=target_date,
            reason="Family Function",
            status=RequestStatus.FACULTY_APPROVED.value,
        )
        db.session.add(leave)
        db.session.commit()

        # Approve leave as HOD -> triggers sync_attendance_for_approved_leave
        success, (msg, cat) = apply_leave_review(leave.id, hod.id, "APPROVE", "Approved by HOD")
        assert success is True

        # Verify real-time attendance record sync
        db.session.refresh(rec)
        assert rec.status == AttendanceStatus.LEAVE.value
        assert "Approved Leave: Family Function" in rec.reason

        # Summary check
        summary = get_student_attendance_summary(student.id)
        assert summary["total"] == 1
        assert summary["leave"] == 1


def test_approved_leave_and_od_do_not_count_until_attendance_marked(app):
    """Approved Leave/OD must not create working days or affect attendance % until faculty marks attendance."""
    with app.app_context():
        dept = Department(name="IT Marking Rule Dept")
        db.session.add(dept)
        db.session.commit()

        faculty = User(username="fac_rule", email="fac_rule@example.com", _role=Role.FACULTY.value, department_id=dept.id)
        hod = User(username="hod_rule", email="hod_rule@example.com", _role=Role.HOD.value, department_id=dept.id)
        faculty.set_password("Pass123!")
        hod.set_password("Pass123!")
        db.session.add_all([faculty, hod])
        db.session.commit()

        dept.hod_id = hod.id
        cg = ClassGroup(department_id=dept.id, year=2, section="A", faculty_id=faculty.id)
        db.session.add(cg)
        db.session.commit()

        student = User(
            username="student_rule",
            email="student_rule@example.com",
            _role=Role.STUDENT.value,
            department_id=dept.id,
            class_group_id=cg.id,
            register_number="REG901",
        )
        student.set_password("Pass123!")
        db.session.add(student)
        db.session.commit()

        # Day 1 is marked Present; Days 2 and 3 have NO marked attendance yet
        day1 = date(2026, 12, 1)
        day2 = date(2026, 12, 2)
        day3 = date(2026, 12, 3)

        save_attendance_sheet(
            cg.id,
            day1,
            {student.id: {"status": AttendanceStatus.PRESENT.value, "reason": "", "leave_id": None, "od_id": None}},
            faculty,
        )

        leave = Leave(
            requested_by=student.id,
            start_date=day2,
            end_date=day2,
            reason="Medical appointment",
            status=RequestStatus.FACULTY_APPROVED.value,
        )
        od = OD(
            requested_by=student.id,
            event_date=day3,
            reason="Symposium presentation",
            status=RequestStatus.FACULTY_APPROVED.value,
        )
        db.session.add_all([leave, od])
        db.session.commit()

        # Approve both Leave and OD through workflow
        ok_leave, _ = apply_leave_review(leave.id, hod.id, "APPROVE", "Approved")
        ok_od, _ = apply_od_review(od.id, hod.id, "APPROVE", "Approved")
        assert ok_leave is True
        assert ok_od is True

        # Un-marked Day 2 & Day 3 MUST NOT be auto-inserted or counted yet
        assert AttendanceRecord.query.filter_by(student_id=student.id).count() == 1
        summary_before = get_student_attendance_summary(student.id)
        assert summary_before["total"] == 1
        assert summary_before["present"] == 1
        assert summary_before["leave"] == 0
        assert summary_before["od"] == 0
        assert summary_before["percentage"] == 100.0

        # When faculty opens the sheet for Day 2 & Day 3, Leave/OD are pre-filled and counted ONLY once marked
        sheet_day2 = get_attendance_sheet(cg.id, day2)
        assert sheet_day2[0]["status"] == AttendanceStatus.LEAVE.value
        assert sheet_day2[0]["is_auto"] is True
        save_attendance_sheet(
            cg.id,
            day2,
            {
                student.id: {
                    "status": sheet_day2[0]["status"],
                    "reason": sheet_day2[0]["reason"],
                    "leave_id": sheet_day2[0]["leave_id"],
                    "od_id": None,
                }
            },
            faculty,
        )

        summary_after_leave_marked = get_student_attendance_summary(student.id)
        assert summary_after_leave_marked["total"] == 2
        assert summary_after_leave_marked["present"] == 1
        assert summary_after_leave_marked["leave"] == 1
        assert summary_after_leave_marked["od"] == 0
        assert summary_after_leave_marked["percentage"] == 50.0

        sheet_day3 = get_attendance_sheet(cg.id, day3)
        assert sheet_day3[0]["status"] == AttendanceStatus.OD.value
        assert sheet_day3[0]["is_auto"] is True
        save_attendance_sheet(
            cg.id,
            day3,
            {
                student.id: {
                    "status": sheet_day3[0]["status"],
                    "reason": sheet_day3[0]["reason"],
                    "leave_id": None,
                    "od_id": sheet_day3[0]["od_id"],
                }
            },
            faculty,
        )

        summary_after_od_marked = get_student_attendance_summary(student.id)
        assert summary_after_od_marked["total"] == 3
        assert summary_after_od_marked["present"] == 1
        assert summary_after_od_marked["leave"] == 1
        assert summary_after_od_marked["od"] == 1
        assert summary_after_od_marked["percentage"] == 66.7


def test_student_calendar_and_leave_journey_timeline_api(client, seed_data):
    """Verify student calendar endpoint and multi-stage Flipkart-style timeline metadata in /api/v1/leaves."""
    student = seed_data["student"]
    mentor = seed_data["mentor"]
    faculty = seed_data["faculty"]
    hod = seed_data["hod"]

    day_present = date(2026, 12, 10)
    day_absent = date(2026, 12, 11)
    save_attendance_sheet(
        student.class_group_id,
        day_present,
        {student.id: {"status": AttendanceStatus.PRESENT.value, "reason": "", "leave_id": None, "od_id": None}},
        faculty,
    )
    save_attendance_sheet(
        student.class_group_id,
        day_absent,
        {student.id: {"status": AttendanceStatus.ABSENT.value, "reason": "Uninformed", "leave_id": None, "od_id": None}},
        faculty,
    )

    leave = Leave(
        requested_by=student.id,
        start_date=date(2026, 12, 14),
        end_date=date(2026, 12, 15),
        reason="Medical Rest",
        status=RequestStatus.PENDING.value,
    )
    db.session.add(leave)
    db.session.commit()

    # Mentor approves, Faculty rejects -> timeline must reflect both decisions accurately
    ok1, _ = apply_leave_review(leave.id, mentor.id, "APPROVE", "Looks genuine")
    ok2, _ = apply_leave_review(leave.id, faculty.id, "REJECT", "Attach prescription")
    assert ok1 is True
    assert ok2 is True

    tok_res = client.post("/api/v1/auth/login", json={"username": student.username, "password": "password"})
    token = tok_res.get_json()["token"]

    cal_res = client.get("/api/v1/attendance/my-calendar", headers={"X-API-Token": token})
    assert cal_res.status_code == 200
    cal_records = cal_res.get_json()["records"]
    assert [r["date"] for r in cal_records] == ["2026-12-10", "2026-12-11"]
    assert [r["status"] for r in cal_records] == ["PRESENT", "ABSENT"]

    leaves_res = client.get("/api/v1/leaves", headers={"X-API-Token": token})
    assert leaves_res.status_code == 200
    items = leaves_res.get_json()
    assert len(items) == 1
    item = items[0]
    assert "Rejected by" in item["current_stage_label"]
    steps = {s["key"]: s for s in item["timeline"]}
    assert steps["submitted"]["state"] == "completed"
    assert steps["mentor"]["state"] == "approved"
    assert steps["mentor"]["comment"] == "Looks genuine"
    assert steps["faculty"]["state"] == "rejected"
    assert steps["faculty"]["comment"] == "Attach prescription"
    assert steps["hod"]["state"] == "cancelled"
