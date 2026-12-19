"""Deployment settings must keep local Vite working without opening arbitrary origins."""

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app, get_allowed_origins  # noqa: E402


def test_local_default_and_explicit_empty(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ALLOWED_ORIGINS", raising=False)
    assert get_allowed_origins() == ["http://localhost:5173", "http://127.0.0.1:5173"]
    monkeypatch.setenv("ALLOWED_ORIGINS", "")
    assert get_allowed_origins() == []


def test_production_origins_replace_defaults(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(
        "ALLOWED_ORIGINS",
        " https://shop.example.com/, , https://bi.example.com:8443, https://shop.example.com ",
    )
    assert get_allowed_origins() == ["https://shop.example.com", "https://bi.example.com:8443"]
    for invalid in ("*", "https://*.example.com", "null", "https://shop.example.com/api"):
        monkeypatch.setenv("ALLOWED_ORIGINS", invalid)
        with pytest.raises(ValueError, match="ALLOWED_ORIGINS"):
            get_allowed_origins()


def test_preflight_only_for_configured_origins() -> None:
    client = TestClient(app)
    headers = {
        "Access-Control-Request-Method": "DELETE",
        "Access-Control-Request-Headers": "authorization,content-type",
    }
    for origin in get_allowed_origins():
        response = client.options("/api/sessions/example", headers={**headers, "Origin": origin})
        assert response.status_code == 200
        assert response.headers["access-control-allow-origin"] == origin
    denied = client.options("/api/sessions/example", headers={**headers, "Origin": "null"})
    assert denied.status_code == 400
    assert "access-control-allow-origin" not in denied.headers
