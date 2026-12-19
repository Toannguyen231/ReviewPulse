"""Test only against a temporary SQLite file or a dedicated PostgreSQL test schema."""
import os
import secrets
import sys
import uuid
from pathlib import Path

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
TEST_URL = os.getenv("REVIEWPULSE_TEST_DATABASE_URL", "")
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
os.environ["REVIEWPULSE_TEST_FIXTURES"] = "1"
for name in ("RENDER", "APP_ENV", "ALLOWED_ORIGINS", "DATABASE_URL", "GEMINI_API_KEY",
             "GEMINI_MODEL", "GOOGLE_CLIENT_ID", "ADMIN_USER_ID", "ADMIN_EMAILS",
             "SIGNUP_ALLOWED_EMAILS", "RESEND_API_KEY", "SMTP_FROM", "SMTP_USER", "SMTP_PASSWORD",
             "PAYMENT_WEBHOOK_SECRET", "GEMINI_DAILY_CALL_LIMIT"):
    os.environ.pop(name, None)
from app.main import app  # noqa: E402
from app import storage  # noqa: E402


@pytest.fixture(autouse=True)
def isolated_database(tmp_path, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("JWT_SECRET_KEY", secrets.token_urlsafe(48))
    monkeypatch.setenv("REVIEWPULSE_DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "")
    monkeypatch.setenv("SMTP_USER", "")
    monkeypatch.setenv("SMTP_PASSWORD", "")
    monkeypatch.setenv("REQUIRE_EMAIL_OTP", "false")
    if not TEST_URL:
        storage.init_db()
        yield
        return

    schema = "rp_test_" + uuid.uuid4().hex
    with psycopg.connect(TEST_URL, autocommit=True) as conn:
        try:
            monkeypatch.setenv("DATABASE_URL", TEST_URL)
            monkeypatch.setattr(storage, "POSTGRES_SCHEMA", schema)
            storage.init_db()
            tables = conn.execute(
                "SELECT tablename FROM pg_tables WHERE schemaname = %s", (schema,)
            ).fetchall()
            assert {row[0] for row in tables} == {
                "users", "auth_sessions", "analysis_sessions", "alert_settings", "alert_logs",
                "usage_counters", "verification_codes", "billing_settings", "billing_orders", "admin_audit",
                "system_settings", "promo_codes", "promo_redemptions",
            }
            yield
        finally:
            conn.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema)))


@pytest.fixture
def client():
    with TestClient(app) as api:
        response = api.post("/api/auth/register", json={
            "email": "shop@example.com", "password": "local-test-password",
        })
        assert response.status_code == 201, response.text
        api.headers["Authorization"] = "Bearer " + response.json()["access_token"]
        yield api
