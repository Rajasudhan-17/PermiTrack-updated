import logging
import os
import socket
import sys
import tempfile
import threading
import time
import uuid
from datetime import timedelta
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError, OperationalError, ProgrammingError
from ..extensions import db
from ..models import APIToken, ClassGroup, Leave, LoginAttempt, OD, OTPToken, RequestStatus, Role, User, WorkerLease, utcnow
from .emailing import send_email, process_email_queue


logger = logging.getLogger(__name__)
_worker_lock_handle = None
_worker_started = False
_worker_start_mutex = threading.Lock()
_PROCESS_INSTANCE_ID = f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:8]}"


def _try_acquire_local_worker_lock():
    """Ensure only one worker process on this host runs the embedded email poller."""
    global _worker_lock_handle
    if _worker_lock_handle is not None:
        return False

    lock_path = os.path.join(tempfile.gettempdir(), "permitrack_email_worker.lock")
    try:
        fh = open(lock_path, "a+")
        fh.seek(0)
        if os.name == "nt":
            import msvcrt

            msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        _worker_lock_handle = fh
        return True
    except OSError:
        try:
            fh.close()
        except Exception:
            pass
        return False


def _lease_table_missing(exc):
    msg = str(exc).lower()
    return "worker_lease" in msg and ("no such table" in msg or "does not exist" in msg or "doesn't exist" in msg)


def acquire_distributed_lease(lease_name, owner_id=None, ttl_seconds=120):
    """
    Atomically acquire or renew a PostgreSQL-backed lease row.
    Safe across multiple Render instances, Gunicorn workers, and PgBouncer Transaction Pooler.
    """
    owner = owner_id or f"{_PROCESS_INSTANCE_ID}:{threading.get_ident()}"
    now = utcnow()
    new_expires = now + timedelta(seconds=max(int(ttl_seconds), 30))

    try:
        updated = (
            db.session.query(WorkerLease)
            .filter(
                WorkerLease.lease_name == lease_name,
                or_(WorkerLease.owner_id == owner, WorkerLease.expires_at <= now),
            )
            .update(
                {
                    "owner_id": owner,
                    "expires_at": new_expires,
                    "updated_at": now,
                },
                synchronize_session=False,
            )
        )
        if updated:
            db.session.commit()
            return True

        existing = db.session.query(WorkerLease.lease_name).filter_by(lease_name=lease_name).first()
        if existing:
            db.session.rollback()
            return False

        bind = db.session.get_bind()
        dialect_name = bind.dialect.name if bind is not None else ""
        if dialect_name == "postgresql":
            from sqlalchemy.dialects.postgresql import insert as pg_insert

            stmt = (
                pg_insert(WorkerLease)
                .values(lease_name=lease_name, owner_id=owner, expires_at=new_expires, updated_at=now)
                .on_conflict_do_nothing(index_elements=["lease_name"])
            )
            res = db.session.execute(stmt)
            db.session.commit()
            return bool(res.rowcount)
        if dialect_name == "sqlite":
            from sqlalchemy.dialects.sqlite import insert as sqlite_insert

            stmt = (
                sqlite_insert(WorkerLease)
                .values(lease_name=lease_name, owner_id=owner, expires_at=new_expires, updated_at=now)
                .on_conflict_do_nothing(index_elements=["lease_name"])
            )
            res = db.session.execute(stmt)
            db.session.commit()
            return bool(res.rowcount)

        db.session.add(
            WorkerLease(lease_name=lease_name, owner_id=owner, expires_at=new_expires, updated_at=now)
        )
        db.session.commit()
        return True
    except IntegrityError:
        db.session.rollback()
        return False
    except (OperationalError, ProgrammingError) as exc:
        db.session.rollback()
        if _lease_table_missing(exc):
            logger.warning("worker_lease table is missing; run Alembic migrations. Skipping lease '%s'.", lease_name)
            return False
        raise


def release_distributed_lease(lease_name, owner_id=None):
    """Release a held PostgreSQL lease on clean worker shutdown."""
    owner = owner_id or f"{_PROCESS_INSTANCE_ID}:{threading.get_ident()}"
    try:
        db.session.query(WorkerLease).filter_by(lease_name=lease_name, owner_id=owner).delete(
            synchronize_session=False
        )
        db.session.commit()
    except (OperationalError, ProgrammingError):
        db.session.rollback()


def queue_daily_summary_emails():
    faculties = User.query.filter_by(_role=Role.FACULTY.value).all()
    hods = User.query.filter_by(_role=Role.HOD.value).all()

    faculty_ids = [f.id for f in faculties]
    pending_ods_by_fac = {}
    pending_leaves_by_fac = {}
    if faculty_ids:
        pending_ods_by_fac = dict(
            db.session.query(OD.faculty_id, func.count(OD.id))
            .filter(OD.faculty_id.in_(faculty_ids), OD.status == RequestStatus.MENTOR_APPROVED.value)
            .group_by(OD.faculty_id)
            .all()
        )
        pending_leaves_by_fac = dict(
            db.session.query(ClassGroup.faculty_id, func.count(Leave.id))
            .join(User, User.class_group_id == ClassGroup.id)
            .join(Leave, Leave.requested_by == User.id)
            .filter(ClassGroup.faculty_id.in_(faculty_ids), Leave.status == RequestStatus.MENTOR_APPROVED.value)
            .group_by(ClassGroup.faculty_id)
            .all()
        )

    for faculty in faculties:
        pending_ods = int(pending_ods_by_fac.get(faculty.id, 0) or 0)
        pending_leaves = int(pending_leaves_by_fac.get(faculty.id, 0) or 0)
        if pending_ods or pending_leaves:
            send_email(
                "Daily Pending Applications",
                [faculty.email],
                (
                    f"Hello {faculty.full_name or faculty.username},\n\n"
                    f"You have {pending_ods} OD request(s) and {pending_leaves} leave request(s) pending review."
                ),
            )

    hod_dept_ids = list({h.department_id for h in hods if h.department_id})
    pending_ods_by_dept = {}
    pending_leaves_by_dept = {}
    if hod_dept_ids:
        pending_ods_by_dept = dict(
            db.session.query(User.department_id, func.count(OD.id))
            .join(OD, OD.requested_by == User.id)
            .filter(User.department_id.in_(hod_dept_ids), OD.status == RequestStatus.FACULTY_APPROVED.value)
            .group_by(User.department_id)
            .all()
        )
        pending_leaves_by_dept = dict(
            db.session.query(User.department_id, func.count(Leave.id))
            .join(Leave, Leave.requested_by == User.id)
            .filter(User.department_id.in_(hod_dept_ids), Leave.status == RequestStatus.FACULTY_APPROVED.value)
            .group_by(User.department_id)
            .all()
        )

    for hod in hods:
        pending_ods = int(pending_ods_by_dept.get(hod.department_id, 0) or 0) if hod.department_id else 0
        pending_leaves = int(pending_leaves_by_dept.get(hod.department_id, 0) or 0) if hod.department_id else 0
        if pending_ods or pending_leaves:
            send_email(
                "Daily Pending Applications",
                [hod.email],
                (
                    f"Hello {hod.full_name or hod.username},\n\n"
                    f"You have {pending_ods} OD request(s) and {pending_leaves} leave request(s) waiting for your review."
                ),
            )


def purge_expired_auth_artifacts(retention_days=7):
    """Purge expired/revoked APIToken rows, used/expired OTPToken rows, and stale LoginAttempt rows."""
    now = utcnow()
    cutoff = now - timedelta(days=retention_days)

    deleted_tokens = (
        db.session.query(APIToken)
        .filter((APIToken.expires_at < now) | ((APIToken.is_revoked == True) & (APIToken.created_at < cutoff)))
        .delete(synchronize_session=False)
    )
    deleted_otps = (
        db.session.query(OTPToken)
        .filter((OTPToken.expires_at < now) | ((OTPToken.is_used == True) & (OTPToken.expires_at < cutoff)))
        .delete(synchronize_session=False)
    )
    deleted_attempts = (
        db.session.query(LoginAttempt)
        .filter(
            (LoginAttempt.locked_until.is_(None) & (LoginAttempt.last_attempt_at < cutoff))
            | (LoginAttempt.locked_until < now - timedelta(days=1))
        )
        .delete(synchronize_session=False)
    )
    db.session.commit()
    return {
        "api_tokens": int(deleted_tokens or 0),
        "otp_tokens": int(deleted_otps or 0),
        "login_attempts": int(deleted_attempts or 0),
    }


def run_scheduled_auth_cleanup(owner_id=None, ttl_seconds=21600):
    """Execute expired token/OTP cleanup only on the coordinator holding the PostgreSQL lease."""
    if not acquire_distributed_lease("auth_artifact_cleanup", owner_id=owner_id, ttl_seconds=ttl_seconds):
        return False
    purge_expired_auth_artifacts()
    return True


def run_scheduled_daily_summary(owner_id=None, ttl_seconds=3600):
    """Run daily summary queuing only if this instance acquires the PostgreSQL coordinator lease."""
    if not acquire_distributed_lease("daily_summary_emails", owner_id=owner_id, ttl_seconds=ttl_seconds):
        return False
    queue_daily_summary_emails()
    db.session.commit()
    return True


def _worker_timing_config(app):
    default_base = 60 if app.config.get("MAIL_DELIVERY_MODE", "queue") == "sync" else 30
    try:
        base_interval = max(10, int(os.environ.get("EMAIL_WORKER_INTERVAL_SECONDS", default_base)))
    except ValueError:
        base_interval = default_base
    try:
        max_idle_interval = max(base_interval, int(os.environ.get("EMAIL_WORKER_MAX_IDLE_SECONDS", 300)))
    except ValueError:
        max_idle_interval = 300
    return base_interval, max_idle_interval


def run_email_worker_loop(app, once=False):
    """Run the PostgreSQL-coordinated email queue polling loop (used by dedicated worker CLI)."""
    base_interval, max_idle_interval = _worker_timing_config(app)
    owner_id = f"{_PROCESS_INSTANCE_ID}:{threading.get_ident()}"
    idle_interval = base_interval

    try:
        while True:
            processed = 0
            try:
                with app.app_context():
                    if acquire_distributed_lease("email_worker", owner_id=owner_id, ttl_seconds=idle_interval + 60):
                        processed = process_email_queue()
                    run_scheduled_auth_cleanup(owner_id=owner_id)
            except Exception as exc:
                app.logger.error("Error in background email queue processor: %s", exc)
            if once:
                return processed
            if processed > 0:
                idle_interval = base_interval
            else:
                idle_interval = min(idle_interval * 2, max_idle_interval)
            time.sleep(idle_interval)
    finally:
        if not once:
            try:
                with app.app_context():
                    release_distributed_lease("email_worker", owner_id=owner_id)
            except Exception:
                pass


def start_email_worker(app):
    global _worker_started
    with _worker_start_mutex:
        if _worker_started or not _try_acquire_local_worker_lock():
            app.logger.info("Skipping duplicate email queue poller in worker process %s.", os.getpid())
            return
        _worker_started = True

    def worker():
        time.sleep(5)
        run_email_worker_loop(app, once=False)

    thread = threading.Thread(target=worker, daemon=True, name="permitrack-email-worker")
    thread.start()


def _is_non_serving_cli_invocation():
    argv0 = (sys.argv[0] if sys.argv else "").lower()
    args_lower = [a.lower() for a in sys.argv[1:]]
    if "pytest" in argv0 or "alembic" in argv0:
        return True
    if os.environ.get("FLASK_RUN_FROM_CLI") == "true" and not any(a == "run" for a in args_lower):
        return True
    return False


def register_scheduler(app):
    enabled = os.environ.get("ENABLE_EMBEDDED_EMAIL_WORKER", "true").strip().lower() not in {
        "0",
        "false",
        "no",
        "off",
    }
    is_main_process = os.environ.get("WERKZEUG_RUN_MAIN") == "true" or not app.debug
    if enabled and not app.config.get("TESTING") and not _is_non_serving_cli_invocation() and is_main_process:
        start_email_worker(app)

