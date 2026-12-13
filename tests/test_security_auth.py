import hashlib
from datetime import timedelta

import pytest

from leave_app import create_app
from leave_app.extensions import db
from leave_app.models import APIToken, OTPToken, User, utcnow
from leave_app.services.auth_security import clear_failed_logins, clear_failed_otps


def test_sec_001_password_hash_cannot_be_used_as_password(client, seed_data):
    """SEC-001: Stored scrypt/pbkdf2 hash string must never authenticate as plaintext password."""
    student = seed_data["student"]
    stored_hash = student.password_hash
    assert stored_hash and stored_hash != "password"

    res = client.post(
        "/api/v1/auth/login",
        json={"username": student.username, "password": stored_hash},
    )
    assert res.status_code == 401
    assert "token" not in (res.get_json() or {})

    # Legitimate password still works
    res_ok = client.post(
        "/api/v1/auth/login",
        json={"username": student.username, "password": "password"},
    )
    assert res_ok.status_code == 200


def test_sec_004_legacy_user_api_token_column_rejected_and_blocked_user_denied(client, seed_data):
    """SEC-004: User.api_token fallback is removed; only unexpired non-revoked APIToken rows work."""
    student = seed_data["student"]
    raw_legacy = "legacy_token_secret_123456"
    student.api_token = hashlib.sha256(raw_legacy.encode("utf-8")).hexdigest()
    student.token_expires_at = utcnow() + timedelta(hours=1)
    db.session.commit()

    # Raw legacy token must be rejected when no matching APIToken row exists
    res_raw = client.get("/api/v1/profile", headers={"X-API-Token": raw_legacy})
    assert res_raw.status_code == 401

    # Submitting the stored hash itself must also fail
    res_hash = client.get("/api/v1/profile", headers={"X-API-Token": student.api_token})
    assert res_hash.status_code == 401

    # Blocked users cannot obtain new tokens or keep active sessions
    student.is_blocked = True
    db.session.commit()
    res_blocked_login = client.post(
        "/api/v1/auth/login",
        json={"username": student.username, "password": "password"},
    )
    assert res_blocked_login.status_code == 403
    assert "token" not in (res_blocked_login.get_json() or {})


def test_sec_005_rest_rejects_session_cookie_and_query_token_and_logout_requires_post(client, seed_data):
    """SEC-005: REST requires X-API-Token header (no cookie fallback or query token); SSR logout is POST-only."""
    student = seed_data["student"]

    # Log in via SSR form so Flask-Login session cookie is populated
    res_ssr = client.post(
        "/login",
        data={"username": student.username, "password": "password"},
    )
    assert res_ssr.status_code == 302

    # Calling REST endpoint using only the session cookie must be rejected
    res_cookie_only = client.get("/api/v1/dashboard")
    assert res_cookie_only.status_code == 401

    # Log in via API to obtain real API token
    res_api = client.post(
        "/api/v1/auth/login",
        json={"username": student.username, "password": "password"},
    )
    assert res_api.status_code == 200
    token = res_api.get_json()["token"]

    # Passing API token in URL query string must be rejected
    res_query = client.get(f"/api/v1/dashboard?token={token}")
    assert res_query.status_code == 401

    # Passing X-API-Token header succeeds
    res_header = client.get("/api/v1/dashboard", headers={"X-API-Token": token})
    assert res_header.status_code == 200

    # SSR GET /logout must not log out the user (rejected by POST-only auth route / catch-all 404/405)
    res_get_logout = client.get("/logout")
    assert res_get_logout.status_code in (404, 405)
    assert client.get("/login").status_code == 302  # Still logged in via SSR session

    # SSR POST /logout still works and clears SSR session
    res_post_logout = client.post("/logout")
    assert res_post_logout.status_code == 302
    assert client.get("/login").status_code == 200  # Now logged out


def test_sec_005_cors_wildcard_never_credentialed(seed_data):
    """SEC-005: Wildcard CORS in non-prod cannot issue Access-Control-Allow-Credentials: true."""
    wildcard_app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        "CORS_ALLOWED_ORIGINS": "*",
    })
    client = wildcard_app.test_client()
    res = client.get("/healthz", headers={"Origin": "https://evil.example.com"})
    assert res.headers.get("Access-Control-Allow-Credentials") != "true"

    explicit_app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        "CORS_ALLOWED_ORIGINS": "https://permitackfrontend.vercel.app",
    })
    explicit_client = explicit_app.test_client()
    res_allowed = explicit_client.get("/healthz", headers={"Origin": "https://permitackfrontend.vercel.app"})
    assert res_allowed.headers.get("Access-Control-Allow-Origin") == "https://permitackfrontend.vercel.app"
    assert res_allowed.headers.get("Access-Control-Allow-Credentials") == "true"

    res_disallowed = explicit_client.get("/healthz", headers={"Origin": "https://evil.example.com"})
    assert res_disallowed.headers.get("Access-Control-Allow-Origin") != "https://evil.example.com"


def test_sec_006_otp_rate_limiting_enumeration_and_token_revocation(client, app, seed_data):
    """SEC-006: Recovery does not enumerate emails, throttles brute-force/resends, and revokes active tokens."""
    app.config["LOGIN_RATE_LIMIT_ENABLED"] = True
    app.config["LOGIN_RATE_LIMIT_MAX_ATTEMPTS"] = 3
    app.config["RECOVERY_RATE_LIMIT_MAX_ATTEMPTS"] = 3
    app.config["LOGIN_RATE_LIMIT_WINDOW_SECONDS"] = 60

    student = seed_data["student"]
    clear_failed_logins(student.username, "127.0.0.1")
    clear_failed_otps(student.username, "127.0.0.1")

    # Obtain an active API token before password reset
    login_res = client.post("/api/v1/auth/login", json={"username": student.username, "password": "password"})
    assert login_res.status_code == 200
    pre_reset_token = login_res.get_json()["token"]
    assert client.get("/api/v1/dashboard", headers={"X-API-Token": pre_reset_token}).status_code == 200

    # Forgot-password responses for missing vs existing users must be identical and omit raw/masked email
    fake_res = client.post("/api/v1/auth/forgot-password", json={"identifier": "nobody_here"})
    real_res = client.post("/api/v1/auth/forgot-password", json={"identifier": student.username})
    assert fake_res.status_code == 200
    assert real_res.status_code == 200
    assert fake_res.get_json() == real_res.get_json()
    assert "email" not in real_res.get_json()
    assert "masked_email" not in real_res.get_json()

    # Recovery resend throttling kicks in after threshold
    client.post("/api/v1/auth/forgot-password", json={"identifier": student.username})
    client.post("/api/v1/auth/forgot-password", json={"identifier": student.username})
    locked_recovery = client.post("/api/v1/auth/forgot-password", json={"identifier": student.username})
    assert locked_recovery.status_code == 429

    # Wrong OTP brute-force lockout kicks in after threshold
    otp_row = OTPToken.query.filter_by(user_id=student.id, is_used=False).first()
    assert otp_row is not None
    for _ in range(3):
        bad = client.post(
            "/api/v1/auth/verify-otp",
            json={"identifier": student.username, "otp": "000000", "new_password": "newpassword123"},
        )
        assert bad.status_code == 400
        assert "not found" not in bad.get_json()["message"].lower()

    locked_otp = client.post(
        "/api/v1/auth/verify-otp",
        json={"identifier": student.username, "otp": otp_row.otp, "new_password": "newpassword123"},
    )
    assert locked_otp.status_code == 429

    # Clearing OTP lockout lets legitimate reset succeed and revokes active APIToken rows
    clear_failed_otps(student.username, "127.0.0.1")
    ok_reset = client.post(
        "/api/v1/auth/verify-otp",
        json={"identifier": student.username, "otp": otp_row.otp, "new_password": "newpassword123"},
    )
    assert ok_reset.status_code == 200

    # Pre-reset API token must now be revoked
    assert client.get("/api/v1/dashboard", headers={"X-API-Token": pre_reset_token}).status_code == 401


def test_sec_007_production_startup_validates_secret_cors_and_hides_tracebacks():
    """SEC-007: Non-testing production boot enforces Config.validate_runtime() and api/index.py hides tracebacks."""
    with pytest.raises(RuntimeError, match="Production configuration error"):
        create_app({
            "TESTING": False,
            "ENV_NAME": "production",
            "SECRET_KEY": "local-dev-secret",
            "CORS_ALLOWED_ORIGINS": "*",
            "SQLALCHEMY_DATABASE_URI": "postgresql://user:pass@localhost/db",
            "SESSION_COOKIE_SECURE": True,
            "MAIL_BACKEND": "smtp",
            "MAIL_USERNAME": "u",
            "MAIL_PASSWORD": "p",
        })

    import importlib.util
    from pathlib import Path

    index_path = next(
        p / "api" / "index.py"
        for p in Path(__file__).resolve().parents
        if (p / "api" / "index.py").exists()
    )
    spec = importlib.util.spec_from_file_location("vercel_api_index", index_path)
    vercel_entry = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(vercel_entry)

    wrapper = vercel_entry.WSGIWrapper()
    wrapper._error = "Traceback (most recent call last):\n  Secret details"
    captured = {}

    def start_response(status, headers):
        captured["status"] = status
        captured["headers"] = headers

    body = b"".join(wrapper({}, start_response)).decode("utf-8")
    assert captured["status"].startswith("500")
    assert "Traceback" not in body
    assert "Secret details" not in body
