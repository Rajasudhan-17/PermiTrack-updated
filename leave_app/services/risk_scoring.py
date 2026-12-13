from datetime import timedelta
from sqlalchemy import and_, case, func, or_
from ..extensions import db
from ..models import Leave, OD, RequestStatus, utcnow


def build_risk_context(user_ids):
    """
    Precompute risk metrics for a batch of student user IDs in at most 2 SQL queries.
    Returns {user_id: {"emergency_count": int, "approved_leave_days": int, "approved_od_count": int, "od_count_30d": int}}.
    """
    ids = [uid for uid in set(user_ids or []) if uid is not None]
    if not ids:
        return {}

    now = utcnow()
    thirty_days_ago = now - timedelta(days=30)
    thirty_days_ago_date = thirty_days_ago.date()
    ninety_days_ago_date = (now - timedelta(days=90)).date()

    context = {
        uid: {
            "emergency_count": 0,
            "approved_leave_days": 0,
            "approved_od_count": 0,
            "od_count_30d": 0,
        }
        for uid in ids
    }

    leave_rows = (
        db.session.query(
            Leave.requested_by,
            Leave.is_emergency,
            Leave.applied_on,
            Leave.status,
            Leave.start_date,
            Leave.end_date,
        )
        .filter(
            Leave.requested_by.in_(ids),
            or_(
                Leave.applied_on >= thirty_days_ago,
                and_(
                    Leave.status == RequestStatus.APPROVED.value,
                    Leave.start_date >= ninety_days_ago_date,
                ),
            ),
        )
        .all()
    )
    for req_by, is_emergency, applied_on, status, start_date, end_date in leave_rows:
        entry = context.get(req_by)
        if not entry:
            continue
        if is_emergency and applied_on is not None and applied_on >= thirty_days_ago:
            entry["emergency_count"] += 1
        if status == RequestStatus.APPROVED.value and start_date is not None and start_date >= ninety_days_ago_date:
            entry["approved_leave_days"] += (end_date - start_date).days + 1

    od_rows = (
        db.session.query(
            OD.requested_by,
            func.coalesce(func.sum(case((OD.status == RequestStatus.APPROVED.value, 1), else_=0)), 0),
            func.coalesce(func.sum(case((OD.event_date >= thirty_days_ago_date, 1), else_=0)), 0),
        )
        .filter(
            OD.requested_by.in_(ids),
            OD.event_date >= ninety_days_ago_date,
        )
        .group_by(OD.requested_by)
        .all()
    )
    for req_by, approved_cnt, recent_cnt in od_rows:
        entry = context.get(req_by)
        if not entry:
            continue
        entry["approved_od_count"] = int(approved_cnt or 0)
        entry["od_count_30d"] = int(recent_cnt or 0)

    return context


def _finalize_risk(score, reasons):
    score = min(score, 100)
    if score >= 50:
        level = "High"
    elif score >= 20:
        level = "Medium"
    else:
        level = "Low"
    return score, level, reasons


def _apply_cumulative_absence_risk(score, reasons, total_absence):
    if total_absence > 15:
        score += 30
        reasons.append(f"Cumulative absences ({total_absence} days in 90 days) risk dropping attendance below 80%")
    elif total_absence > 8:
        score += 15
        reasons.append(f"Cumulative absences ({total_absence} days in 90 days) risk dropping attendance below 90%")
    return score


def calculate_leave_risk(leave, risk_context=None):
    """
    Evaluates risk score (0-100) and returns (score, level, reasons) for a leave request.
    """
    user = leave.requester
    if not user:
        return 0, "Low", ["No requester found"]

    if risk_context is None:
        risk_context = build_risk_context([user.id])

    metrics = risk_context.get(user.id) or {
        "emergency_count": 0,
        "approved_leave_days": 0,
        "approved_od_count": 0,
    }

    score = 0
    reasons = []

    emergency_count = metrics["emergency_count"]
    if emergency_count >= 3:
        score += 35
        reasons.append(f"High frequency of emergency leaves ({emergency_count} in last 30 days)")
    elif emergency_count == 2:
        score += 15
        reasons.append("Frequent emergency leaves (2 in last 30 days)")

    req_days = (leave.end_date - leave.start_date).days + 1
    total_absence = metrics["approved_leave_days"] + metrics["approved_od_count"] + req_days
    score = _apply_cumulative_absence_risk(score, reasons, total_absence)

    if req_days > 5:
        score += 15
        reasons.append(f"Long duration request ({req_days} days)")

    return _finalize_risk(score, reasons)


def calculate_od_risk(od, risk_context=None):
    """
    Evaluates risk score (0-100) and returns (score, level, reasons) for an OD request.
    """
    user = od.requester
    if not user:
        return 0, "Low", ["No requester found"]

    if risk_context is None:
        risk_context = build_risk_context([user.id])

    metrics = risk_context.get(user.id) or {
        "approved_leave_days": 0,
        "approved_od_count": 0,
        "od_count_30d": 0,
    }

    score = 0
    reasons = []

    total_absence = metrics["approved_leave_days"] + metrics["approved_od_count"] + 1  # current OD is 1 day
    score = _apply_cumulative_absence_risk(score, reasons, total_absence)

    od_count_this_month = metrics["od_count_30d"]
    if od_count_this_month >= 5:
        score += 40
        reasons.append(f"Excessive monthly OD requests ({od_count_this_month} requests in last 30 days)")
    elif od_count_this_month >= 3:
        score += 20
        reasons.append(f"High monthly OD requests ({od_count_this_month} requests in last 30 days)")

    return _finalize_risk(score, reasons)
