from datetime import datetime
from flask import current_app
from sqlalchemy import and_, case, func
from ..extensions import db
from ..models import (
    AttendanceRecord,
    AttendanceStatus,
    ClassGroup,
    Leave,
    OD,
    RequestStatus,
    Role,
    User,
    utcnow,
)
from .audit import log_audit_event


def get_attendance_sheet(class_group_id, date_obj):
    """
    Fetches student roster for a class and target date, auto-filling attendance status
    and student reasons for any approved Leaves or ODs.
    """
    students = (
        User.query.filter_by(class_group_id=class_group_id, _role=Role.STUDENT.value)
        .order_by(User.register_number.asc(), User.full_name.asc(), User.username.asc())
        .all()
    )
    if not students:
        return []

    student_ids = [s.id for s in students]

    existing_records = {
        r.student_id: r
        for r in AttendanceRecord.query.filter_by(class_group_id=class_group_id, date=date_obj).all()
    }

    # Query approved leaves overlapping date_obj for students in this class
    approved_leaves = (
        Leave.query.filter(
            Leave.status == RequestStatus.APPROVED.value,
            Leave.start_date <= date_obj,
            Leave.end_date >= date_obj,
            Leave.requested_by.in_(student_ids),
        ).all()
    )
    leave_map = {l.requested_by: l for l in approved_leaves}

    # Query approved ODs matching date_obj for students in this class
    approved_ods = (
        OD.query.filter(
            OD.status == RequestStatus.APPROVED.value,
            OD.event_date == date_obj,
            OD.requested_by.in_(student_ids),
        ).all()
    )
    od_map = {o.requested_by: o for o in approved_ods}

    sheet = []
    for student in students:
        record = existing_records.get(student.id)
        approved_leave = leave_map.get(student.id)
        approved_od = od_map.get(student.id)

        if record:
            status = record.status
            reason = record.reason or ""
            leave_id = record.leave_id
            od_id = record.od_id
            is_auto = bool(record.leave_id or record.od_id)
        elif approved_leave:
            status = AttendanceStatus.LEAVE.value
            reason = f"Approved Leave: {approved_leave.reason}"
            leave_id = approved_leave.id
            od_id = None
            is_auto = True
        elif approved_od:
            status = AttendanceStatus.OD.value
            reason = f"Approved OD: {approved_od.reason}"
            leave_id = None
            od_id = approved_od.id
            is_auto = True
        else:
            status = AttendanceStatus.PRESENT.value
            reason = ""
            leave_id = None
            od_id = None
            is_auto = False

        sheet.append(
            {
                "student": student,
                "status": status,
                "reason": reason,
                "leave_id": leave_id,
                "od_id": od_id,
                "is_auto": is_auto,
                "approved_leave": approved_leave,
                "approved_od": approved_od,
                "existing_record": record,
            }
        )

    return sheet


def save_attendance_sheet(class_group_id, date_obj, records_data, marker_user):
    """
    Bulk saves/updates attendance records for a class group on a given date.
    records_data: dict of {student_id: {"status": str, "reason": str, "leave_id": int|None, "od_id": int|None}}
    """
    students = User.query.filter_by(class_group_id=class_group_id, _role=Role.STUDENT.value).all()
    student_ids = {s.id for s in students}

    existing_records = {
        r.student_id: r
        for r in AttendanceRecord.query.filter_by(class_group_id=class_group_id, date=date_obj).all()
    }

    count = 0
    for student_id, data in records_data.items():
        if student_id not in student_ids:
            continue

        status = data.get("status", AttendanceStatus.PRESENT.value)
        if status not in [s.value for s in AttendanceStatus]:
            status = AttendanceStatus.PRESENT.value

        reason = (data.get("reason") or "").strip()
        leave_id = data.get("leave_id")
        od_id = data.get("od_id")

        record = existing_records.get(student_id)
        if record:
            record.status = status
            record.reason = reason
            record.leave_id = leave_id
            record.od_id = od_id
            record.marked_by = marker_user.id
            record.marked_on = utcnow()
        else:
            record = AttendanceRecord(
                student_id=student_id,
                class_group_id=class_group_id,
                date=date_obj,
                status=status,
                reason=reason,
                leave_id=leave_id,
                od_id=od_id,
                marked_by=marker_user.id,
                marked_on=utcnow(),
            )
            db.session.add(record)
        count += 1

    db.session.commit()
    log_audit_event(
        "ATTENDANCE_MARKED",
        details=f"ClassGroup ID: {class_group_id}, Date: {date_obj}, Marker: {marker_user.username}, Records: {count}",
    )
    return count


def sync_attendance_for_approved_leave(leave):
    """
    When a leave request is approved by HOD, automatically updates any existing
    attendance records for the student within the leave date range, or creates them if missing.
    """
    student_id = leave.requested_by
    leave_id = leave.id
    leave_reason = leave.reason
    approved_by = leave.approved_by
    start_date = leave.start_date
    end_date = leave.end_date

    student = db.session.get(User, student_id)
    existing_by_date = {
        r.date: r
        for r in AttendanceRecord.query.filter(
            AttendanceRecord.student_id == student_id,
            AttendanceRecord.date >= start_date,
            AttendanceRecord.date <= end_date,
        ).all()
    }
    current_date = start_date
    updated = False
    while current_date <= end_date:
        record = existing_by_date.get(current_date)
        if record:
            record.status = AttendanceStatus.LEAVE.value
            record.reason = f"Approved Leave: {leave_reason}"
            record.leave_id = leave_id
            updated = True
        elif student and student.class_group_id:
            record = AttendanceRecord(
                student_id=student.id,
                class_group_id=student.class_group_id,
                date=current_date,
                status=AttendanceStatus.LEAVE.value,
                reason=f"Approved Leave: {leave_reason}",
                leave_id=leave_id,
                marked_by=approved_by or student_id,
                marked_on=utcnow(),
            )
            db.session.add(record)
            updated = True
        current_date = current_date.fromordinal(current_date.toordinal() + 1)

    if updated:
        db.session.commit()


def sync_attendance_for_approved_od(od):
    """
    When an OD request is approved by HOD, automatically updates any existing
    attendance record for the student on the event date, or creates one if missing.
    """
    record = AttendanceRecord.query.filter_by(
        student_id=od.requested_by, date=od.event_date
    ).first()
    if record:
        record.status = AttendanceStatus.OD.value
        record.reason = f"Approved OD: {od.reason}"
        record.od_id = od.id
    else:
        student = db.session.get(User, od.requested_by)
        if student and student.class_group_id:
            record = AttendanceRecord(
                student_id=student.id,
                class_group_id=student.class_group_id,
                date=od.event_date,
                status=AttendanceStatus.OD.value,
                reason=f"Approved OD: {od.reason}",
                od_id=od.id,
                marked_by=od.approved_by or od.requested_by,
                marked_on=utcnow(),
            )
            db.session.add(record)
    db.session.commit()


def _empty_attendance_summary():
    return {
        "total": 0,
        "present": 0,
        "absent": 0,
        "leave": 0,
        "od": 0,
        "percentage": 100.0,
    }


def _finalize_attendance_summary(present, absent, leave, od):
    total = present + absent + leave + od
    if total == 0:
        return _empty_attendance_summary()
    effective_present = present + od
    return {
        "total": total,
        "present": present,
        "absent": absent,
        "leave": leave,
        "od": od,
        "percentage": round((effective_present / total) * 100.0, 1),
    }


def get_bulk_student_attendance_summaries(student_ids, include_direct_od_counts=False):
    """
    Calculates attendance statistics for a batch of students using grouped SQL aggregation.
    When include_direct_od_counts=True, returns (summaries_by_id, direct_od_counts_by_id).
    """
    ids = [sid for sid in set(student_ids or []) if sid is not None]
    summaries = {sid: _empty_attendance_summary() for sid in ids}
    direct_od_counts = {sid: 0 for sid in ids}

    if not ids:
        return (summaries, direct_od_counts) if include_direct_od_counts else summaries

    raw_counts = {sid: {} for sid in ids}
    chunk_size = 500
    for start in range(0, len(ids), chunk_size):
        chunk = ids[start : start + chunk_size]
        rows = (
            db.session.query(
                AttendanceRecord.student_id,
                AttendanceRecord.status,
                func.count(AttendanceRecord.id),
                func.coalesce(
                    func.sum(
                        case(
                            (
                                and_(
                                    AttendanceRecord.status == AttendanceStatus.OD.value,
                                    AttendanceRecord.od_id.is_(None),
                                ),
                                1,
                            ),
                            else_=0,
                        )
                    ),
                    0,
                ),
            )
            .filter(AttendanceRecord.student_id.in_(chunk))
            .group_by(AttendanceRecord.student_id, AttendanceRecord.status)
            .all()
        )
        for sid, status, cnt, direct_od_cnt in rows:
            raw_counts[sid][status] = int(cnt or 0)
            if direct_od_cnt:
                direct_od_counts[sid] += int(direct_od_cnt or 0)

    for sid, status_map in raw_counts.items():
        summaries[sid] = _finalize_attendance_summary(
            status_map.get(AttendanceStatus.PRESENT.value, 0),
            status_map.get(AttendanceStatus.ABSENT.value, 0),
            status_map.get(AttendanceStatus.LEAVE.value, 0),
            status_map.get(AttendanceStatus.OD.value, 0),
        )

    return (summaries, direct_od_counts) if include_direct_od_counts else summaries


def get_student_attendance_summary(student_id):
    """
    Calculates attendance statistics for a single student using database SQL aggregation.
    """
    if student_id is None:
        return _empty_attendance_summary()
    return get_bulk_student_attendance_summaries([student_id]).get(student_id, _empty_attendance_summary())
