from datetime import timedelta

from flask import current_app
from sqlalchemy import func, or_
from sqlalchemy.exc import OperationalError, ProgrammingError

from ..extensions import db
from ..models import LoginAttempt, User, utcnow


def find_user_for_login(identifier):
    """Case-insensitive user lookup across username, email, and register_number."""
    cleaned = (identifier or "").strip()
    if not cleaned:
        return None
    lower_ident = cleaned.lower()
    return User.query.filter(
        or_(
            func.lower(User.username) == lower_ident,
            func.lower(User.email) == lower_ident,
            func.lower(User.register_number) == lower_ident,
        )
    ).first()


def login_rate_limit_key(username, ip_address):
    normalized_username = (username or "").strip().lower()
    normalized_ip = ip_address or "unknown"
    return f"{normalized_username}|{normalized_ip}"


def _otp_rate_limit_key(identifier, ip_address):
    normalized_identifier = (identifier or "").strip().lower()
    normalized_ip = ip_address or "unknown"
    return f"otp|{normalized_identifier}|{normalized_ip}"


def _recovery_rate_limit_key(identifier, ip_address):
    normalized_identifier = (identifier or "").strip().lower()
    normalized_ip = ip_address or "unknown"
    return f"recovery|{normalized_identifier}|{normalized_ip}"


def _login_attempt_table_missing(exc):
    error_text = str(exc).lower()
    return "no such table: login_attempt" in error_text or "doesn't exist" in error_text and "login_attempt" in error_text


def _safe_get_login_attempt(key):
    try:
        return db.session.get(LoginAttempt, key)
    except (OperationalError, ProgrammingError) as exc:
        db.session.rollback()
        if _login_attempt_table_missing(exc):
            current_app.logger.warning(
                "Login rate limit storage is unavailable because the login_attempt table is missing; continuing without it."
            )
            return None
        raise


def _check_rate_limit(key):
    if not current_app.config.get("LOGIN_RATE_LIMIT_ENABLED", True):
        return True, None

    attempt = _safe_get_login_attempt(key)
    if not attempt:
        return True, None

    now = utcnow()
    if attempt.locked_until and attempt.locked_until > now:
        return False, attempt.locked_until

    window_seconds = current_app.config["LOGIN_RATE_LIMIT_WINDOW_SECONDS"]
    if (now - attempt.window_started_at).total_seconds() > window_seconds:
        db.session.delete(attempt)
        db.session.commit()
        return True, None

    return True, None


def _increment_rate_limit(key, username, ip_address, max_attempts=None, window_seconds=None, missing_msg="login_attempt table is missing"):
    if not current_app.config.get("LOGIN_RATE_LIMIT_ENABLED", True):
        return

    now = utcnow()
    attempt = _safe_get_login_attempt(key)
    effective_window = window_seconds or current_app.config["LOGIN_RATE_LIMIT_WINDOW_SECONDS"]
    effective_max = max_attempts or current_app.config["LOGIN_RATE_LIMIT_MAX_ATTEMPTS"]

    if not attempt:
        attempt = LoginAttempt(
            key=key,
            username=(username or "").strip().lower()[:80],
            ip_address=ip_address or "unknown",
            attempt_count=0,
            window_started_at=now,
            last_attempt_at=now,
        )
        db.session.add(attempt)

    if (now - attempt.window_started_at).total_seconds() > effective_window:
        attempt.attempt_count = 0
        attempt.window_started_at = now
        attempt.locked_until = None

    attempt.attempt_count += 1
    attempt.last_attempt_at = now

    if attempt.attempt_count >= effective_max:
        attempt.locked_until = now + timedelta(seconds=effective_window)

    try:
        db.session.commit()
    except (OperationalError, ProgrammingError) as exc:
        db.session.rollback()
        if _login_attempt_table_missing(exc):
            current_app.logger.warning("Skipping rate-limit persistence because %s.", missing_msg)
            return
        raise


def _clear_rate_limit(key, missing_msg="login_attempt table is missing"):
    if not current_app.config.get("LOGIN_RATE_LIMIT_ENABLED", True):
        return

    attempt = _safe_get_login_attempt(key)
    if not attempt:
        return

    db.session.delete(attempt)
    try:
        db.session.commit()
    except (OperationalError, ProgrammingError) as exc:
        db.session.rollback()
        if _login_attempt_table_missing(exc):
            current_app.logger.warning("Skipping rate-limit cleanup because %s.", missing_msg)
            return
        raise


def login_allowed(username, ip_address):
    return _check_rate_limit(login_rate_limit_key(username, ip_address))


def register_failed_login(username, ip_address):
    _increment_rate_limit(
        login_rate_limit_key(username, ip_address),
        username,
        ip_address,
        missing_msg="the login_attempt table is missing",
    )


def clear_failed_logins(username, ip_address):
    _clear_rate_limit(
        login_rate_limit_key(username, ip_address),
        missing_msg="the login_attempt table is missing",
    )


def otp_allowed(email, ip_address):
    return _check_rate_limit(_otp_rate_limit_key(email, ip_address))


def register_failed_otp(email, ip_address):
    _increment_rate_limit(
        _otp_rate_limit_key(email, ip_address),
        email,
        ip_address,
        missing_msg="the login_attempt table is missing",
    )


def clear_failed_otps(email, ip_address):
    _clear_rate_limit(
        _otp_rate_limit_key(email, ip_address),
        missing_msg="the login_attempt table is missing",
    )


def recovery_allowed(identifier, ip_address):
    """Throttle password-reset recovery requests per normalized identifier and IP."""
    return _check_rate_limit(_recovery_rate_limit_key(identifier, ip_address))


def register_recovery_request(identifier, ip_address):
    """Record a password-reset recovery request and lock after the configured threshold."""
    max_attempts = int(current_app.config.get("RECOVERY_RATE_LIMIT_MAX_ATTEMPTS", 3))
    window_seconds = int(current_app.config.get("RECOVERY_RATE_LIMIT_WINDOW_SECONDS", current_app.config["LOGIN_RATE_LIMIT_WINDOW_SECONDS"]))
    _increment_rate_limit(
        _recovery_rate_limit_key(identifier, ip_address),
        identifier,
        ip_address,
        max_attempts=max_attempts,
        window_seconds=window_seconds,
        missing_msg="the login_attempt table is missing",
    )

