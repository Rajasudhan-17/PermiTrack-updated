import os

from flask import Flask
from flask_login import current_user
from flask_cors import CORS
from dotenv import load_dotenv

load_dotenv(override=True)

from config import Config, parse_cors_origins, refresh_runtime_config_values

from .blueprints import register_blueprints
from .commands import register_commands
from .extensions import db, login_manager, mail, migrate
from .security import register_security
from .services.scheduler import register_scheduler
from .services.uploads import configure_uploads
from .services.workflows import pending_counts_for_user, status_badge


def create_app(test_config=None):
    is_vercel = os.environ.get("VERCEL") == "1"
    app = Flask(
        __name__,
        instance_relative_config=True,
        instance_path="/tmp/instance" if is_vercel else None,
        template_folder="../templates",
        static_folder="../static",
    )
    app.config.from_object(Config)
    if is_vercel:
        app.config["PROPAGATE_EXCEPTIONS"] = True

    if test_config:
        app.config.update(test_config)
    else:
        app.config.from_pyfile("local_config.py", silent=True)

    if app.config.get("TESTING"):
        app.config["ENV_NAME"] = "testing"
        if not test_config or "CSRF_ENABLED" not in test_config:
            app.config["CSRF_ENABLED"] = False
        if not test_config or "LOGIN_RATE_LIMIT_ENABLED" not in test_config:
            app.config["LOGIN_RATE_LIMIT_ENABLED"] = False
        if not test_config or "SESSION_COOKIE_SECURE" not in test_config:
            app.config["SESSION_COOKIE_SECURE"] = False
        if not test_config or "REMEMBER_COOKIE_SECURE" not in test_config:
            app.config["REMEMBER_COOKIE_SECURE"] = False

    refresh_runtime_config_values(app)

    os.makedirs(app.instance_path, exist_ok=True)
    configure_uploads(app)

    db.init_app(app)
    migrate.init_app(app, db)
    mail.init_app(app)
    login_manager.init_app(app)

    cors_origins, has_wildcard = parse_cors_origins(app.config.get("CORS_ALLOWED_ORIGINS", ""))
    if has_wildcard:
        cors_origins = "*"
        cors_credentials = False
    else:
        cors_credentials = True

    app_env = str(app.config.get("ENV_NAME") or os.environ.get("APP_ENV") or "").strip().lower()
    if app_env == "production" and not app.config.get("TESTING", False):
        Config.validate_runtime(app)

    CORS(
        app,
        resources={r"/*": {"origins": cors_origins}},
        supports_credentials=cors_credentials,
        allow_headers=["Content-Type", "X-API-Token", "X-Active-Role", "Authorization", "X-CSRF-Token"],
        methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
        max_age=86400,
    )

    register_security(app)

    from . import models  # noqa: F401

    register_blueprints(app)
    register_template_helpers(app)
    register_legacy_routes(app)
    register_commands(app)
    # Automatically create missing database tables and auto-migrate missing columns on startup
    with app.app_context():
        if app.config.get("AUTO_CREATE_TABLES", True) and not app.config.get("TESTING"):
            try:
                db.create_all()
                from sqlalchemy import inspect, text
                inspector = inspect(db.engine)
                tables = inspector.get_table_names()
                if "user" in tables:
                    cols = {c["name"] for c in inspector.get_columns("user")}
                    with db.engine.connect() as conn:
                        if "notifications_read_at" not in cols:
                            conn.execute(text('ALTER TABLE "user" ADD COLUMN notifications_read_at TIMESTAMP NULL;'))
                        if "api_token" not in cols:
                            conn.execute(text('ALTER TABLE "user" ADD COLUMN api_token VARCHAR(255) NULL;'))
                        if "token_expires_at" not in cols:
                            conn.execute(text('ALTER TABLE "user" ADD COLUMN token_expires_at TIMESTAMP NULL;'))
                        if "is_blocked" not in cols:
                            conn.execute(text('ALTER TABLE "user" ADD COLUMN is_blocked BOOLEAN NOT NULL DEFAULT FALSE;'))
                        if "version_id" not in cols:
                            conn.execute(text('ALTER TABLE "user" ADD COLUMN version_id INTEGER NOT NULL DEFAULT 1;'))
                        conn.commit()
            except Exception as exc:
                app.logger.warning("Automatic table creation / schema migration on startup failed or skipped: %s", exc)

    register_scheduler(app)
    return app


def register_template_helpers(app):
    @app.context_processor
    def inject_template_helpers():
        pending_leave_count, pending_od_count = pending_counts_for_user(current_user)
        from .services.risk_scoring import calculate_leave_risk, calculate_od_risk
        
        def risk_badge_class(level):
            if level == "High":
                return "danger"
            elif level == "Medium":
                return "warning text-dark"
            return "success"

        return {
            "pending_leave_count": pending_leave_count,
            "pending_od_count": pending_od_count,
            "status_badge": status_badge,
            "calculate_leave_risk": calculate_leave_risk,
            "calculate_od_risk": calculate_od_risk,
            "risk_badge_class": risk_badge_class,
        }


def register_legacy_routes(app):
    app.add_url_rule("/initdb", endpoint="legacy_initdb", view_func=app.view_functions["admin.initdb"])
    app.add_url_rule("/admin_all_ods", endpoint="legacy_admin_all_ods", view_func=app.view_functions["admin.admin_all_ods"])
