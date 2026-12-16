from datetime import datetime, timezone

from flask import current_app
from sqlalchemy import func, select
from sqlalchemy.orm.exc import StaleDataError

from ..extensions import db
from ..models import ClassGroup, Leave, OD, RequestStatus, Role, User
from .emailing import send_email
from .email_templates import (
    _format_date_range,
    _format_ist_timestamp,
    build_application_decision_email,
)
from .audit import log_audit_event
from .authz import (
    can_view_leave_proof,
    can_access_student,
    is_hod_for_user,
)


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def get_form_value(form, key, cast=str):
    values = [value for value in form.getlist(key) if value not in (None, "")]
    if not values:
        return None

    raw_value = values[-1]
    if cast is int:
        try:
            return int(raw_value)
        except (TypeError, ValueError):
            return None
    if cast is str:
        return raw_value
    return cast(raw_value)


def get_assigned_faculty_for_user(user):
    if user.class_group and user.class_group.faculty_id:
        return user.class_group.faculty_id
    if user.faculty_id:
        return user.faculty_id
    return None


def can_review_leave(user, leave):
    applicant = leave.requester
    if not applicant:
        return False
    if user.role == Role.MENTOR.value:
        return (
            leave.status == RequestStatus.PENDING.value
            and applicant.mentor_id == user.id
        )
    if user.role == Role.FACULTY.value:
        fac_id = get_assigned_faculty_for_user(applicant)
        return (
            leave.status == RequestStatus.MENTOR_APPROVED.value
            and (fac_id == user.id or (applicant.class_group and applicant.class_group.faculty_id == user.id))
        )
    if user.role == Role.HOD.value:
        return leave.status == RequestStatus.FACULTY_APPROVED.value and is_hod_for_user(user, applicant)
    return False


def can_review_od(user, od):
    applicant = od.requester
    if not applicant:
        return False
    if user.role == Role.EVENT_COORDINATOR.value:
        return od.status == RequestStatus.PENDING.value and (od.event_coordinator_id == user.id or not od.event_coordinator_id)
    if user.role == Role.MENTOR.value:
        return (
            od.status in (RequestStatus.EVENT_COORDINATOR_APPROVED.value, RequestStatus.PENDING.value)
            and applicant.mentor_id == user.id
        )
    if user.role == Role.FACULTY.value:
        fac_id = od.faculty_id or get_assigned_faculty_for_user(applicant)
        return (
            od.status == RequestStatus.MENTOR_APPROVED.value
            and (fac_id == user.id or (applicant.class_group and applicant.class_group.faculty_id == user.id))
        )
    if user.role == Role.HOD.value:
        return od.status == RequestStatus.FACULTY_APPROVED.value and is_hod_for_user(user, applicant)
    return False


def status_badge(status):
    mapping = {
        RequestStatus.PENDING.value: "warning",
        RequestStatus.EVENT_COORDINATOR_APPROVED.value: "info",
        RequestStatus.MENTOR_APPROVED.value: "info",
        RequestStatus.FACULTY_APPROVED.value: "info",
        RequestStatus.APPROVED.value: "success",
        RequestStatus.REJECTED.value: "danger",
    }
    return mapping.get(status, "secondary")


def pending_counts_for_user(user):
    pending_leave_count = 0
    pending_od_count = 0

    if not user.is_authenticated:
        return pending_leave_count, pending_od_count

    if user.role == Role.EVENT_COORDINATOR.value:
        pending_leave_count = 0
        pending_od_count = int(
            db.session.query(func.count(OD.id))
            .filter(
                (OD.event_coordinator_id == user.id) | (OD.event_coordinator_id.is_(None)),
                OD.status == RequestStatus.PENDING.value,
            )
            .scalar()
            or 0
        )
    elif user.role == Role.MENTOR.value:
        leave_subq = (
            db.session.query(func.count(Leave.id))
            .join(User, User.id == Leave.requested_by)
            .filter(User.mentor_id == user.id, Leave.status == RequestStatus.PENDING.value)
            .scalar_subquery()
        )
        od_subq = (
            db.session.query(func.count(OD.id))
            .join(User, User.id == OD.requested_by)
            .filter(
                User.mentor_id == user.id,
                OD.status.in_([RequestStatus.PENDING.value, RequestStatus.EVENT_COORDINATOR_APPROVED.value]),
            )
            .scalar_subquery()
        )
        pending_leave_count, pending_od_count = (
            int(v or 0) for v in db.session.query(leave_subq, od_subq).one()
        )
    elif user.role == Role.FACULTY.value:
        class_group_subq = select(ClassGroup.id).where(ClassGroup.faculty_id == user.id)
        leave_subq = (
            db.session.query(func.count(Leave.id))
            .join(User, User.id == Leave.requested_by)
            .filter(
                (User.faculty_id == user.id) | (User.class_group_id.in_(class_group_subq)),
                Leave.status == RequestStatus.MENTOR_APPROVED.value,
            )
            .scalar_subquery()
        )
        od_subq = (
            db.session.query(func.count(OD.id))
            .join(User, User.id == OD.requested_by)
            .filter(
                (OD.faculty_id == user.id) | (User.faculty_id == user.id) | (User.class_group_id.in_(class_group_subq)),
                OD.status == RequestStatus.MENTOR_APPROVED.value,
            )
            .scalar_subquery()
        )
        pending_leave_count, pending_od_count = (
            int(v or 0) for v in db.session.query(leave_subq, od_subq).one()
        )
    elif user.role == Role.HOD.value:
        dept_id = user.department_id or (user.department.id if user.department else None)
        if dept_id:
            leave_subq = (
                db.session.query(func.count(Leave.id))
                .join(User, User.id == Leave.requested_by)
                .filter(User.department_id == dept_id, Leave.status == RequestStatus.FACULTY_APPROVED.value)
                .scalar_subquery()
            )
            od_subq = (
                db.session.query(func.count(OD.id))
                .join(User, User.id == OD.requested_by)
                .filter(User.department_id == dept_id, OD.status == RequestStatus.FACULTY_APPROVED.value)
                .scalar_subquery()
            )
            pending_leave_count, pending_od_count = (
                int(v or 0) for v in db.session.query(leave_subq, od_subq).one()
            )

    return pending_leave_count, pending_od_count


def leave_proof_access_allowed(user, leave):
    return can_view_leave_proof(user, leave)


def student_history_access_allowed(user, student):
    return can_access_student(user, student, allow_event_coordinator=True, require_student_role=False)



def build_leave_conflict_snapshot(leave):
    requester = leave.requester
    class_group_id = requester.class_group_id if requester else None
    if not class_group_id:
        return {
            "count": 0,
            "level": "low",
            "message": "No class assignment available for conflict analysis.",
        }

    leave_count = (
        Leave.query.join(User, User.id == Leave.requested_by)
        .filter(
            User.class_group_id == class_group_id,
            Leave.id != leave.id,
            Leave.status.in_(
                [
                    RequestStatus.PENDING.value,
                    RequestStatus.MENTOR_APPROVED.value,
                    RequestStatus.FACULTY_APPROVED.value,
                    RequestStatus.APPROVED.value,
                ]
            ),
            Leave.start_date <= leave.end_date,
            Leave.end_date >= leave.start_date,
        )
        .count()
    )
    od_count = (
        OD.query.join(User, User.id == OD.requested_by)
        .filter(
            User.class_group_id == class_group_id,
            OD.status.in_(
                [
                    RequestStatus.PENDING.value,
                    RequestStatus.EVENT_COORDINATOR_APPROVED.value,
                    RequestStatus.MENTOR_APPROVED.value,
                    RequestStatus.FACULTY_APPROVED.value,
                    RequestStatus.APPROVED.value,
                ]
            ),
            OD.event_date >= leave.start_date,
            OD.event_date <= leave.end_date,
        )
        .count()
    )

    total_conflicts = leave_count + od_count
    threshold = current_app.config.get("FACULTY_CONFLICT_THRESHOLD", 3)
    if total_conflicts >= threshold:
        message = f"High conflict: {total_conflicts} other absence(s) overlap this period."
        level = "high"
    elif total_conflicts > 0:
        message = f"Watchlist: {total_conflicts} other absence(s) overlap this period."
        level = "medium"
    else:
        message = "No overlapping absences detected for this class."
        level = "low"

    return {"count": total_conflicts, "level": level, "message": message}


def build_leave_conflicts(leaves):
    return {leave.id: build_leave_conflict_snapshot(leave) for leave in leaves}


def supports_row_locking():
    engine = db.session.get_bind()
    return engine is not None and engine.dialect.name != "sqlite"


def locked_scalar(statement):
    if supports_row_locking():
        statement = statement.with_for_update()
    return db.session.execute(statement).scalar_one_or_none()


def lock_user(user_id):
    return locked_scalar(select(User).where(User.id == user_id))


def lock_leave(leave_id):
    return locked_scalar(select(Leave).where(Leave.id == leave_id))


def lock_od(od_id):
    return locked_scalar(select(OD).where(OD.id == od_id))


def notify_leave_submission(leave, applicant):
    reviewer = db.session.get(User, leave.approved_by) if leave.approved_by else None
    if not reviewer or not reviewer.email:
        return

    send_email(
        "New Leave Request Submitted",
        [reviewer.email],
        (
            f"Hello {reviewer.full_name or reviewer.username},\n\n"
            f"{applicant.full_name or applicant.username} submitted a leave request from "
            f"{leave.start_date} to {leave.end_date}.\n\n"
            f"Reason: {leave.reason}\n"
            f"Emergency: {'Yes' if leave.is_emergency else 'No'}\n"
        ),
    )


def submit_leave_request(user, start_date, end_date, reason, is_emergency):
    try:
        locked_user = lock_user(user.id)
        if not locked_user:
            return False, None, ("Unable to load your account details. Please try again.", "danger")

        if getattr(locked_user, "is_blocked", False):
            db.session.rollback()
            return False, None, ("You have been blocked from applying for Leave and OD.", "danger")

        overlapping_leave = Leave.query.filter(
            Leave.requested_by == locked_user.id,
            Leave.status.in_(
                [
                    RequestStatus.PENDING.value,
                    RequestStatus.MENTOR_APPROVED.value,
                    RequestStatus.FACULTY_APPROVED.value,
                    RequestStatus.APPROVED.value,
                ]
            ),
            Leave.start_date <= end_date,
            Leave.end_date >= start_date,
        ).first()
        if overlapping_leave:
            db.session.rollback()
            return False, None, ("You already have a leave request overlapping this period.", "warning")

        if locked_user.role == Role.STUDENT.value and not locked_user.mentor_id:
            db.session.rollback()
            return False, None, ("No mentor is assigned to your account yet. Please contact the HOD/Admin.", "danger")

        requested_days = (end_date - start_date).days + 1

        leave = Leave(
            requested_by=locked_user.id,
            approved_by=locked_user.mentor_id if locked_user.role == Role.STUDENT.value else get_assigned_faculty_for_user(locked_user),
            start_date=start_date,
            end_date=end_date,
            reason=reason,
            is_emergency=is_emergency,
            status=RequestStatus.PENDING.value,
        )
        db.session.add(leave)
        db.session.commit()
        log_audit_event("LEAVE_REQUESTED", leave)
        return True, leave, None
    except StaleDataError:
        db.session.rollback()
        return False, None, ("Your account was updated by another request. Please try again.", "warning")
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Failed to submit leave request.")
        return False, None, ("Unable to submit the leave request right now. Please try again.", "danger")


def apply_leave_review(leave_id, reviewer_id, action, comment):
    try:
        reviewer = db.session.get(User, reviewer_id)
        leave = db.session.get(Leave, leave_id)
        if not reviewer or not leave:
            db.session.rollback()
            return False, ("Leave request not found.", "danger")

        applicant = lock_user(leave.requested_by)
        leave = lock_leave(leave_id)
        if not applicant or not leave:
            db.session.rollback()
            return False, ("Leave request or applicant could not be locked.", "danger")

        leave.requester = applicant
        if not can_review_leave(reviewer, leave):
            db.session.rollback()
            return False, ("This leave request is no longer available for your review.", "warning")

        decision_dt = utcnow()
        reviewer_dept = (
            (reviewer.department.name if getattr(reviewer, "department", None) else None)
            or (applicant.department.name if getattr(applicant, "department", None) else None)
        )
        reviewer_role_label = (reviewer.role or "reviewer").upper().replace("_", " ")
        reviewer_sub = (
            f"{reviewer_role_label} - {reviewer_dept}"
            if reviewer_dept
            else reviewer_role_label
        )
        leave_type_label = "Emergency Leave" if leave.is_emergency else "Academic Leave"
        leave_year = (leave.applied_on.year if getattr(leave, "applied_on", None) else decision_dt.year)

        email_subject = None
        email_recipients = []
        email_body = None
        email_html = None

        if action == "APPROVE":
            if reviewer.role == Role.MENTOR.value:
                leave.status = RequestStatus.MENTOR_APPROVED.value
                leave.approved_by = reviewer.id
                flash_message = "Leave approved by mentor and forwarded to the Faculty."
                flash_category = "success"
            elif reviewer.role == Role.FACULTY.value:
                leave.status = RequestStatus.FACULTY_APPROVED.value
                leave.approved_by = reviewer.id
                flash_message = "Leave approved by faculty and forwarded to the HOD."
                flash_category = "success"
            elif reviewer.role == Role.HOD.value:
                leave.status = RequestStatus.APPROVED.value
                leave.approved_by = reviewer.id
                if applicant.email:
                    email_recipients = [applicant.email.strip()]
                    email_subject, email_body, email_html = build_application_decision_email(
                        kind="leave",
                        app_id=leave.id,
                        student_name=applicant.full_name or applicant.username,
                        duration_text=_format_date_range(leave.start_date, leave.end_date),
                        approved=True,
                        roll_number=getattr(applicant, "register_number", None) or applicant.username,
                        request_type=leave_type_label,
                        reason=leave.reason,
                        reviewer_name=reviewer.full_name or reviewer.username,
                        reviewer_subtitle=reviewer_sub,
                        decision_timestamp=_format_ist_timestamp(decision_dt),
                        year=leave_year,
                        comment=comment,
                    )
                flash_message = "Leave fully approved and leave balance updated."
                flash_category = "success"
            else:
                db.session.rollback()
                return False, ("Your role is not authorized to approve leaves.", "danger")
        else:
            leave.status = RequestStatus.REJECTED.value
            leave.approved_by = reviewer.id
            if applicant.email:
                email_recipients = [applicant.email.strip()]
                email_subject, email_body, email_html = build_application_decision_email(
                    kind="leave",
                    app_id=leave.id,
                    student_name=applicant.full_name or applicant.username,
                    duration_text=_format_date_range(leave.start_date, leave.end_date),
                    approved=False,
                    roll_number=getattr(applicant, "register_number", None) or applicant.username,
                    request_type=leave_type_label,
                    reason=leave.reason,
                    reviewer_name=reviewer.full_name or reviewer.username,
                    reviewer_subtitle=reviewer_sub,
                    decision_timestamp=_format_ist_timestamp(decision_dt),
                    year=leave_year,
                    comment=comment,
                )
            flash_message = "Leave request rejected."
            flash_category = "warning"

        leave.review_comment = comment
        leave.reviewed_on = decision_dt
        db.session.commit()
        log_audit_event(
            f"LEAVE_REVIEW_{action}",
            leave,
            details=f"Reviewer: {reviewer.username} (Role: {reviewer.role}), Comment: {comment or ''}",
            actor_id=reviewer.id,
        )

        if leave.status == RequestStatus.APPROVED.value:
            from .attendance import sync_attendance_for_approved_leave
            try:
                sync_attendance_for_approved_leave(leave)
            except Exception as exc:
                current_app.logger.exception("Failed to sync attendance for approved leave %s: %s", leave.id, exc)

        if email_subject and email_recipients and email_body is not None:
            try:
                send_email(email_subject, email_recipients, email_body, html_body=email_html, immediate=True)
            except Exception as exc:
                current_app.logger.exception(
                    "Failed to send leave review email for leave %s: %s", leave_id, exc
                )

        return True, (flash_message, flash_category)
    except StaleDataError:
        db.session.rollback()
        return False, ("This leave request was updated by another reviewer. Please refresh and try again.", "warning")
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Failed to review leave request %s", leave_id)
        return False, ("Unable to save this leave review right now. Please try again.", "danger")


def apply_od_review(od_id, reviewer_id, action, comment):
    try:
        reviewer = db.session.get(User, reviewer_id)
        od = db.session.get(OD, od_id)
        if not reviewer or not od:
            db.session.rollback()
            return False, ("OD request not found.", "danger")

        applicant = lock_user(od.requested_by)
        od = lock_od(od_id)
        if not applicant or not od:
            db.session.rollback()
            return False, ("OD request or applicant could not be locked.", "danger")

        od.requester = applicant
        if not can_review_od(reviewer, od):
            db.session.rollback()
            return False, ("This OD request is no longer available for your review.", "warning")

        decision_dt = utcnow()
        reviewer_dept = (
            (reviewer.department.name if getattr(reviewer, "department", None) else None)
            or (applicant.department.name if getattr(applicant, "department", None) else None)
        )
        reviewer_role_label = (reviewer.role or "reviewer").upper().replace("_", " ")
        reviewer_sub = (
            f"{reviewer_role_label} - {reviewer_dept}"
            if reviewer_dept
            else reviewer_role_label
        )
        od_year = (od.applied_on.year if getattr(od, "applied_on", None) else decision_dt.year)

        email_subject = None
        email_recipients = []
        email_body = None
        email_html = None

        if action == "APPROVE":
            if reviewer.role == Role.EVENT_COORDINATOR.value:
                od.status = RequestStatus.EVENT_COORDINATOR_APPROVED.value
                od.approved_by = reviewer.id
                flash_message = "OD approved by event coordinator and forwarded to the Mentor."
                flash_category = "success"
            elif reviewer.role == Role.MENTOR.value:
                od.status = RequestStatus.MENTOR_APPROVED.value
                od.approved_by = reviewer.id
                flash_message = "OD approved by mentor and forwarded to the Faculty."
                flash_category = "success"
            elif reviewer.role == Role.FACULTY.value:
                od.status = RequestStatus.FACULTY_APPROVED.value
                od.approved_by = reviewer.id
                flash_message = "OD approved by faculty and forwarded to the HOD."
                flash_category = "success"
            elif reviewer.role == Role.HOD.value:
                od.status = RequestStatus.APPROVED.value
                od.approved_by = reviewer.id
                if applicant.email:
                    email_recipients = [applicant.email.strip()]
                    email_subject, email_body, email_html = build_application_decision_email(
                        kind="od",
                        app_id=od.id,
                        student_name=applicant.full_name or applicant.username,
                        duration_text=_format_date_range(od.event_date),
                        approved=True,
                        roll_number=getattr(applicant, "register_number", None) or applicant.username,
                        request_type="On Duty (OD)",
                        reason=od.reason,
                        reviewer_name=reviewer.full_name or reviewer.username,
                        reviewer_subtitle=reviewer_sub,
                        decision_timestamp=_format_ist_timestamp(decision_dt),
                        year=od_year,
                        comment=comment,
                    )
                flash_message = "OD fully approved."
                flash_category = "success"
            else:
                db.session.rollback()
                return False, ("Your role is not authorized to approve ODs.", "danger")
        else:
            od.status = RequestStatus.REJECTED.value
            od.approved_by = reviewer.id
            if applicant.email:
                email_recipients = [applicant.email.strip()]
                email_subject, email_body, email_html = build_application_decision_email(
                    kind="od",
                    app_id=od.id,
                    student_name=applicant.full_name or applicant.username,
                    duration_text=_format_date_range(od.event_date),
                    approved=False,
                    roll_number=getattr(applicant, "register_number", None) or applicant.username,
                    request_type="On Duty (OD)",
                    reason=od.reason,
                    reviewer_name=reviewer.full_name or reviewer.username,
                    reviewer_subtitle=reviewer_sub,
                    decision_timestamp=_format_ist_timestamp(decision_dt),
                    year=od_year,
                    comment=comment,
                )
            flash_message = "OD request rejected."
            flash_category = "warning"

        od.review_comment = comment
        od.reviewed_on = decision_dt
        db.session.commit()
        log_audit_event(
            f"OD_REVIEW_{action}",
            od,
            details=f"Reviewer: {reviewer.username} (Role: {reviewer.role}), Comment: {comment or ''}",
            actor_id=reviewer.id,
        )

        if od.status == RequestStatus.APPROVED.value:
            from .attendance import sync_attendance_for_approved_od
            try:
                sync_attendance_for_approved_od(od)
            except Exception as exc:
                current_app.logger.exception("Failed to sync attendance for approved OD %s: %s", od.id, exc)

        if email_subject and email_recipients and email_body is not None:
            try:
                send_email(email_subject, email_recipients, email_body, html_body=email_html, immediate=True)
            except Exception as exc:
                current_app.logger.exception(
                    "Failed to send OD review email for OD %s: %s", od_id, exc
                )

        return True, (flash_message, flash_category)
    except StaleDataError:
        db.session.rollback()
        return False, ("This OD request was updated by another reviewer. Please refresh and try again.", "warning")
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Failed to review OD request %s", od_id)
        return False, ("Unable to save this OD review right now. Please try again.", "danger")
