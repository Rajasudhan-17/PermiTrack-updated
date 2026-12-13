import io
import os
import subprocess
import sys
from datetime import date
from pathlib import Path
from unittest.mock import patch

import pytest
import yaml

from leave_app import create_app
from leave_app.extensions import db
from leave_app.models import OD, RequestStatus, Role, User


def _repo_root():
    return next(
        p for p in Path(__file__).resolve().parents
        if (p / "backend").is_dir() and (p / "render.yaml").exists()
    )


def _login_token(client, username):
    res = client.post("/api/v1/auth/login", json={"username": username, "password": "password"})
    assert res.status_code == 200
    return res.get_json()["token"]


def _prod_base_config(**overrides):
    cfg = {
        "TESTING": False,
        "ENV_NAME": "production",
        "AUTO_CREATE_TABLES": False,
        "SECRET_KEY": "staging-test-secret-key-at-least-32-chars",
        "CORS_ALLOWED_ORIGINS": "https://permitackfrontend.vercel.app",
        "SQLALCHEMY_DATABASE_URI": "postgresql://user:pass@localhost:5432/staging_db",
        "SESSION_COOKIE_SECURE": True,
        "MAIL_DELIVERY_MODE": "queue",
        "MAIL_BACKEND": "brevo_api",
        "BREVO_API_KEY": "super-secret-brevo-key-value",
        "MAIL_DEFAULT_SENDER": "noreply@staging.example",
        "STORAGE_BACKEND": "s3",
        "STORAGE_BUCKET": "staging-bucket",
        "STORAGE_REGION": "ap-southeast-1",
        "STORAGE_ACCESS_KEY_ID": "super-secret-access-key-id",
        "STORAGE_SECRET_ACCESS_KEY": "super-secret-secret-key-value",
    }
    cfg.update(overrides)
    return cfg


def test_stg_001_render_blueprint_configuration_and_cli_worker(app):
    """STG-001: render.yaml defines web + dedicated worker in Singapore with queue mail, /healthz, and S3 storage."""
    repo_root = _repo_root()
    blueprint = yaml.safe_load((repo_root / "render.yaml").read_text(encoding="utf-8"))
    services = {svc["name"]: svc for svc in blueprint["services"]}

    assert "permitrack-backend" in services
    assert "permitrack-email-worker" in services

    web = services["permitrack-backend"]
    worker = services["permitrack-email-worker"]

    assert web["type"] == "web"
    assert web["region"] == "singapore"
    assert web["rootDir"] == "backend"
    assert web["healthCheckPath"] == "/healthz"
    assert "gunicorn" in web["startCommand"]

    assert worker["type"] == "worker"
    assert worker["region"] == "singapore"
    assert worker["rootDir"] == "backend"
    assert worker["startCommand"] == "flask --app app run-email-worker"
    assert "run-email-worker" in app.cli.commands

    for svc in (web, worker):
        env_map = {item["key"]: item for item in svc["envVars"]}
        assert "REDIS_URL" not in env_map
        assert env_map["APP_ENV"]["value"] == "production"
        assert env_map["AUTO_CREATE_TABLES"]["value"] == "false"
        assert env_map["ENABLE_EMBEDDED_EMAIL_WORKER"]["value"] == "false"
        assert env_map["MAIL_DELIVERY_MODE"]["value"] == "queue"
        assert env_map["MAIL_BACKEND"]["value"] == "brevo_api"
        assert env_map["STORAGE_BACKEND"]["value"] == "s3"
        assert env_map["CORS_ALLOWED_ORIGINS"]["value"] == "https://permitackfrontend.vercel.app"
        for secret_key in ("DATABASE_URL", "BREVO_API_KEY", "MAIL_DEFAULT_SENDER", "STORAGE_BUCKET", "STORAGE_REGION", "STORAGE_ACCESS_KEY_ID", "STORAGE_SECRET_ACCESS_KEY"):
            assert env_map[secret_key].get("sync") is False


def test_stg_002_streaming_protected_proof_download_and_authz(client, app, seed_data, monkeypatch):
    """STG-002: Proof downloads stream from private object storage without 302 redirect or credential leakage."""
    student = seed_data["student"]
    dept = seed_data["dept"]
    other_student = User(
        username="other_stg002",
        email="other_stg002@example.com",
        role=Role.STUDENT.value,
        department_id=dept.id,
        class_group_id=seed_data["class_group"].id,
    )
    other_student.set_password("password")
    db.session.add(other_student)
    db.session.commit()

    payload = b"%PDF-1.4\n" + (b"A" * 140000) + b"\n%%EOF\n"
    bucket_store = {}
    stream_stats = {"iter_calls": 0, "closed": False, "get_object_calls": 0}

    class FakeStreamingBody:
        def __init__(self, data):
            self._data = data

        def iter_chunks(self, chunk_size=65536):
            for offset in range(0, len(self._data), chunk_size):
                stream_stats["iter_calls"] += 1
                yield self._data[offset : offset + chunk_size]

        def close(self):
            stream_stats["closed"] = True

    class FakeS3Client:
        def upload_fileobj(self, fileobj, Bucket, Key, ExtraArgs=None):
            bucket_store[(Bucket, Key)] = (fileobj.read(), (ExtraArgs or {}).get("ContentType"))

        def head_object(self, Bucket, Key):
            if (Bucket, Key) not in bucket_store:
                raise RuntimeError("Missing")
            return {"ContentLength": len(bucket_store[(Bucket, Key)][0])}

        def get_object(self, Bucket, Key):
            stream_stats["get_object_calls"] += 1
            data, ctype = bucket_store[(Bucket, Key)]
            return {
                "Body": FakeStreamingBody(data),
                "ContentType": ctype,
                "ContentLength": len(data),
            }

        def generate_presigned_url(self, *args, **kwargs):
            raise AssertionError("Presigned redirect URL must not be generated for protected streaming downloads")

    monkeypatch.setitem(app.config, "STORAGE_BACKEND", "s3")
    monkeypatch.setitem(app.config, "STORAGE_BUCKET", "staging-private-bucket")
    monkeypatch.setitem(app.config, "STORAGE_PREFIX", "permitrack")

    stu_tok = _login_token(client, student.username)
    other_tok = _login_token(client, other_student.username)

    with patch("leave_app.services.uploads.object_storage_client", return_value=FakeS3Client()):
        res_create = client.post(
            "/api/v1/ods",
            headers={"X-API-Token": stu_tok},
            data={
                "event_date": date.today().strftime("%Y-%m-%d"),
                "reason": "Streaming Proof Test",
                "proof": (io.BytesIO(payload), "proof.pdf"),
            },
            content_type="multipart/form-data",
        )
        assert res_create.status_code == 201
        od_id = res_create.get_json()["od_id"]

        # Unauthorized cross-student download is rejected BEFORE touching object storage
        res_forbidden = client.get(f"/api/v1/ods/{od_id}/proof", headers={"X-API-Token": other_tok})
        assert res_forbidden.status_code == 403
        assert stream_stats["get_object_calls"] == 0

        # Authorized student receives streamed bytes directly with HTTP 200 (no 302 redirect)
        res_dl = client.get(f"/api/v1/ods/{od_id}/proof", headers={"X-API-Token": stu_tok})
        assert res_dl.status_code == 200
        assert "Location" not in res_dl.headers
        assert res_dl.headers.get("Content-Type", "").startswith("application/pdf")
        assert res_dl.headers.get("Content-Disposition", "").startswith('inline; filename="')
        assert res_dl.headers.get("Cache-Control") == "private, no-store"
        assert res_dl.headers.get("X-Content-Type-Options") == "nosniff"
        assert res_dl.get_data() == payload
        assert stream_stats["iter_calls"] >= 3  # 140KB streamed in multiple <=64KB chunks
        assert stream_stats["closed"] is True


def test_stg_002_production_storage_runtime_validation(tmp_path, monkeypatch):
    """STG-002: Production runtime rejects local/incomplete object storage while dev local storage works."""
    monkeypatch.setenv("ENABLE_EMBEDDED_EMAIL_WORKER", "false")

    # 1. Production + local storage fails
    with pytest.raises(RuntimeError, match="local filesystem storage"):
        create_app(_prod_base_config(STORAGE_BACKEND="local"))

    # 2. Production + valid S3 passes (even without custom endpoint URL)
    with patch("leave_app.register_scheduler"):
        s3_app = create_app(_prod_base_config(STORAGE_BACKEND="s3"))
        assert s3_app.config["STORAGE_BACKEND"] == "s3"

    # 3. Missing bucket fails without leaking secrets
    with pytest.raises(RuntimeError) as exc_bucket:
        create_app(_prod_base_config(STORAGE_BUCKET="", AWS_S3_BUCKET=""))
    assert "STORAGE_BUCKET" in str(exc_bucket.value)
    assert "super-secret" not in str(exc_bucket.value)

    # 4. Missing access key fails without leaking secrets
    with pytest.raises(RuntimeError) as exc_ak:
        create_app(_prod_base_config(STORAGE_ACCESS_KEY_ID=""))
    assert "STORAGE_ACCESS_KEY_ID" in str(exc_ak.value)
    assert "super-secret" not in str(exc_ak.value)

    # 5. Missing secret key fails without leaking secrets
    with pytest.raises(RuntimeError) as exc_sk:
        create_app(_prod_base_config(STORAGE_SECRET_ACCESS_KEY=""))
    assert "STORAGE_SECRET_ACCESS_KEY" in str(exc_sk.value)
    assert "super-secret" not in str(exc_sk.value)

    # 6. Missing region fails
    with pytest.raises(RuntimeError, match="STORAGE_REGION"):
        create_app(_prod_base_config(STORAGE_REGION="", AWS_REGION=""))

    # 7. OCI/Supabase require STORAGE_ENDPOINT_URL, and pass when provided
    with pytest.raises(RuntimeError, match="STORAGE_ENDPOINT_URL"):
        create_app(_prod_base_config(STORAGE_BACKEND="supabase", STORAGE_ENDPOINT_URL=""))
    with patch("leave_app.register_scheduler"):
        supa_app = create_app(
            _prod_base_config(
                STORAGE_BACKEND="supabase",
                STORAGE_ENDPOINT_URL="https://example.supabase.co/storage/v1/s3",
            )
        )
        assert supa_app.config["STORAGE_BACKEND"] == "supabase"

    # 8. Development + local storage continues working cleanly
    dev_db = tmp_path / "dev_local.db"
    with patch("leave_app.register_scheduler"):
        dev_app = create_app(
            {
                "TESTING": False,
                "ENV_NAME": "development",
                "AUTO_CREATE_TABLES": False,
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{dev_db}",
                "STORAGE_BACKEND": "local",
                "LOCAL_UPLOAD_ROOT": str(tmp_path / "uploads"),
            }
        )
        assert dev_app.config["STORAGE_BACKEND"] == "local"


def test_stg_004_pytest_discovery_root_and_backend_no_collision():
    """STG-004: Both root pytest (no path arg) and backend pytest collect cleanly without import mismatch."""
    repo_root = _repo_root()
    assert (repo_root / "pytest.ini").exists()
    assert (repo_root / "backend" / "pytest.ini").exists()

    root_collect = subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-q"],
        cwd=str(repo_root),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert root_collect.returncode == 0, root_collect.stdout + root_collect.stderr
    assert "import file mismatch" not in (root_collect.stdout + root_collect.stderr)

    backend_collect = subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-q"],
        cwd=str(repo_root / "backend"),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert backend_collect.returncode == 0, backend_collect.stdout + backend_collect.stderr
    assert "import file mismatch" not in (backend_collect.stdout + backend_collect.stderr)
