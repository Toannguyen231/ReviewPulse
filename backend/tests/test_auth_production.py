"""Authentication boundary checks. No network requests to email or identity providers."""

import time
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import MagicMock, Mock

import httpx
import pytest

from app import auth, mailer, storage


CREDENTIALS = {"email": "shop@example.com", "password": "local-test-password"}
OTHER = {"email": "invited@example.com", "password": "local-test-password"}


def bearer(response):
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


@pytest.fixture
def resend(monkeypatch):
    monkeypatch.setenv("RESEND_API_KEY", "offline-mail-test")
    monkeypatch.setenv("SMTP_FROM", "notify@example.com")
    send = Mock(return_value=httpx.Response(200, request=httpx.Request("POST", "https://example.com")))
    monkeypatch.setattr(mailer.httpx, "post", send)
    return send


def test_admin_requires_explicit_user_id_and_fresh_sign_in(client, monkeypatch):
    owner_id = client.get("/api/auth/me").json()["id"]
    monkeypatch.setenv("ADMIN_EMAILS", CREDENTIALS["email"])
    with storage._connect() as db:
        db.execute("UPDATE users SET role = 'admin', plan = 'business' WHERE id = ?", (owner_id,))
    storage.init_db()
    old = client.post("/api/auth/login", json=CREDENTIALS).json()["user"]
    assert old["role"] == "user" and old["plan"] == "free"
    monkeypatch.setenv("ADMIN_USER_ID", owner_id)
    assert client.get("/api/auth/me").json()["role"] == "user"
    assert client.get("/api/admin/overview").status_code == 403
    owner = bearer(client.post("/api/auth/login", json=CREDENTIALS))
    assert client.get("/api/auth/me", headers=owner).json()["role"] == "admin"
    monkeypatch.delenv("ADMIN_USER_ID")
    assert client.get("/api/admin/overview", headers=owner).status_code == 403


def test_extension_scope_cannot_reach_billing_reports_admin_or_repair(client, monkeypatch):
    monkeypatch.setenv("ADMIN_USER_ID", client.get("/api/auth/me").json()["id"])
    owner = bearer(client.post("/api/auth/login", json=CREDENTIALS))
    pair = client.post("/api/auth/extension-code", headers=owner).json()
    paired = client.post("/api/auth/extension-exchange", json={"code": pair["code"]})
    password = client.post("/api/auth/login", json={**CREDENTIALS, "for_extension": True})
    for response in (paired, password):
        headers = bearer(response)
        assert response.json()["user"]["role"] == "user"
        assert client.get("/api/auth/me", headers=headers).json()["role"] == "user"
        assert client.get("/api/quota", headers=headers).status_code == 200
        for path in ("admin/overview", "billing/overview", "sessions", "alerts/config"):
            assert client.get("/api/" + path, headers=headers).status_code == 403
        assert client.post("/api/auth/extension-code", headers=headers).status_code == 403
        analysis = client.post("/api/analyze/extension", headers=headers, json={
            "reviews": [{"rating": 2, "comment": "Vải áo mỏng, dễ bị rách ở đường chỉ."}],
        })
        assert analysis.status_code == 200
        assert client.post("/api/auth/logout", headers=headers).status_code == 204
        assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_production_requires_verified_signup_and_never_returns_otp(client, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("REQUIRE_EMAIL_OTP")
    providers = client.get("/api/auth/providers").json()
    assert providers["require_signup_otp"] and not providers["email_signup_enabled"]
    assert not providers["email_delivery_enabled"]
    assert client.post("/api/auth/register", json=OTHER).status_code == 503
    for purpose in ("reset", "register"):
        response = client.post("/api/auth/send-otp", json={"email": OTHER["email"], "purpose": purpose})
        assert response.status_code == 503 and "otp_code" not in response.text
    assert client.post("/api/auth/login", json=CREDENTIALS).status_code == 200


def test_invited_signups_require_otp_even_when_registration_was_open(client, monkeypatch, resend):
    monkeypatch.setenv("SIGNUP_ALLOWED_EMAILS", " Invited@Example.com , partner@example.com")
    monkeypatch.setattr(auth.secrets, "randbelow", lambda _: 841913)
    assert client.get("/api/auth/providers").json()["signup_by_invitation"]
    assert client.post("/api/auth/register", json=OTHER).status_code == 400
    banned = {**OTHER, "email": "outside@example.com"}
    assert client.post("/api/auth/register", json=banned).status_code == 403
    assert client.post("/api/auth/send-otp", json={"email": banned["email"], "purpose": "register"}).status_code == 403
    assert not resend.called
    res = client.post("/api/auth/send-otp", json={"email": OTHER["email"], "purpose": "register"})
    assert res.status_code == 200 and "841913" not in res.text
    args = resend.call_args
    assert args.args[0] == "https://api.resend.com/emails"
    assert not args.kwargs["follow_redirects"]
    assert args.kwargs["json"]["to"] == [OTHER["email"]]
    assert "841913" in args.kwargs["json"]["text"] and "841913" not in args.kwargs["json"]["subject"]
    assert client.post("/api/auth/register", json={**OTHER, "otp_code": "841913"}).status_code == 201
    assert client.post("/api/auth/login", json=CREDENTIALS).status_code == 200


def test_failed_mail_invalidates_code_and_hides_provider_details(client, monkeypatch, resend, caplog):
    monkeypatch.setenv("REQUIRE_EMAIL_OTP", "true")
    monkeypatch.setattr(auth.secrets, "randbelow", lambda _: 172349)
    resend.side_effect = httpx.ConnectError("provider-secret-value")
    response = client.post("/api/auth/send-otp", json={"email": OTHER["email"], "purpose": "register"})
    assert response.status_code == 502
    for value in ("172349", "provider-secret-value", OTHER["email"]):
        assert value not in response.text and value not in caplog.text
    assert client.post("/api/auth/register", json={**OTHER, "otp_code": "172349"}).status_code == 400


@pytest.mark.parametrize("port", [465, 587])
def test_smtp_delivery_requires_tls_without_real_transport(client, port, monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "mail.example.com")
    monkeypatch.setenv("SMTP_PORT", str(port))
    monkeypatch.setenv("SMTP_USER", "service@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "test-not-a-secret")
    smtp, smtp_ssl = MagicMock(), MagicMock()
    monkeypatch.setattr(mailer.smtplib, "SMTP", smtp)
    monkeypatch.setattr(mailer.smtplib, "SMTP_SSL", smtp_ssl)
    result = client.post("/api/auth/send-otp", json={"email": OTHER["email"], "purpose": "register"})
    assert result.status_code == 200 and "otp_code" not in result.text
    factory = smtp_ssl if port == 465 else smtp
    server = factory.return_value
    if port == 465:
        assert factory.call_args.kwargs["context"].check_hostname and not smtp.called
    else:
        assert server.starttls.call_args.kwargs["context"].check_hostname and not smtp_ssl.called
        assert server.method_calls[0][0] == "starttls"
    server.login.assert_called_once()
    assert server.send_message.call_args.args[0]["To"] == OTHER["email"]


def test_reset_anonymous_response_and_all_pending_pair_codes_revoked(client, monkeypatch, resend):
    monkeypatch.setattr(auth.secrets, "randbelow", lambda _: 918321)
    pairing = client.post("/api/auth/extension-code").json()["code"]
    reset = {"email": CREDENTIALS["email"], "purpose": "reset"}
    unknown = client.post("/api/auth/send-otp", json={**reset, "email": OTHER["email"]})
    result = client.post("/api/auth/send-otp", json=reset)
    assert unknown.json() == result.json() and resend.call_count == 1
    data = {"email": reset["email"], "otp_code": "918321", "new_password": "new-shop-password"}
    assert client.post("/api/auth/reset-password", json=data).status_code == 200
    assert client.post("/api/auth/reset-password", json=data).status_code == 400
    assert client.post("/api/auth/extension-exchange", json={"code": pairing}).status_code == 401
    assert client.get("/api/auth/me").status_code == 401


def test_codes_are_single_use_under_concurrency_and_expire():
    key = ("register_otp", OTHER["email"], "fake-digest")
    storage.store_verification_code(*key, int(time.time()) - 1)
    assert not storage.consume_otp_code(*key)
    storage.store_verification_code(*key, int(time.time()) + 600)
    with ThreadPoolExecutor(max_workers=4) as pool:
        assert sum(pool.map(lambda _: storage.consume_otp_code(*key), range(4))) == 1


def test_legacy_google_user_recovery_requires_mailbox_confirmation(client, monkeypatch, resend):
    legacy = storage.create_user(OTHER["email"], "!google-oauth-only")
    monkeypatch.setattr(auth.secrets, "randbelow", lambda _: 472875)
    assert client.post("/api/auth/send-otp", json={"email": OTHER["email"], "purpose": "reset"}).status_code == 200
    assert resend.call_count == 1
    data = {"email": OTHER["email"], "otp_code": "472875", "new_password": OTHER["password"]}
    assert client.post("/api/auth/reset-password", json=data).json()["user"]["id"] == legacy["id"]
    assert client.post("/api/auth/login", json=OTHER).status_code == 200


def test_oauth_requires_verified_google_subject_and_no_implicit_link(client, monkeypatch):
    cid = "test.apps.googleusercontent.com"
    monkeypatch.setenv("GOOGLE_CLIENT_ID", cid)
    claims = {"sub": "unique-google-owner", "aud": cid, "iss": "https://accounts.google.com",
              "email_verified": True, "email": "new@gmail.com"}

    def attempt(**override):
        monkeypatch.setattr(auth, "verify_google_id_token", lambda *args: {**claims, **override})
        return client.post("/api/auth/google", json={"credential": "offline-test-token"})

    for bad in ({"sub": ""}, {"aud": "different"}, {"email": "untrusted@example.com"}, {"email_verified": False}):
        assert attempt(**bad).status_code == 401
    assert attempt(email=CREDENTIALS["email"], hd="example.com").status_code == 409
    monkeypatch.setenv("SIGNUP_ALLOWED_EMAILS", OTHER["email"])
    assert attempt().status_code == 403
    monkeypatch.setenv("SIGNUP_ALLOWED_EMAILS", claims["email"])
    created = attempt()
    assert created.status_code == 200 and created.json()["user"]["role"] == "user"
    assert attempt(sub="different-user").status_code == 409
    monkeypatch.setenv("SIGNUP_ALLOWED_EMAILS", OTHER["email"])
    assert attempt().json()["user"]["id"] == created.json()["user"]["id"]

    # Pre-migration Google-only account (!google-oauth-only, google_sub IS NULL) upgrades cleanly on next Google login
    legacy_google = storage.create_user("legacy.owner@gmail.com", "!google-oauth-only")
    assert legacy_google is not None
    monkeypatch.setenv("ADMIN_USER_ID", legacy_google["id"])
    upgraded = attempt(email="legacy.owner@gmail.com", sub="legacy-google-sub-001")
    assert upgraded.status_code == 200
    assert upgraded.json()["user"]["id"] == legacy_google["id"]
    assert upgraded.json()["user"]["role"] == "admin"
    # Once bound to legacy-google-sub-001, a different sub for that email must still be rejected
    assert attempt(email="legacy.owner@gmail.com", sub="attacker-sub-999").status_code == 403
    monkeypatch.delenv("SIGNUP_ALLOWED_EMAILS")
    assert attempt(email="legacy.owner@gmail.com", sub="attacker-sub-999").status_code == 409

def test_remember_device_only_extends_revocable_extension_session(client):
    before = int(time.time())
    for extension in (False, True):
        response = client.post("/api/auth/login", json={
            **CREDENTIALS, "for_extension": extension, "remember_device": True,
        })
        headers = bearer(response)
        lifetime = 7 * 86400 if extension else auth.TOKEN_LIFETIME
        expiry = response.json()["expires_at"]
        assert before + lifetime <= expiry <= int(time.time()) + lifetime
        assert client.post("/api/auth/logout", headers=headers).status_code == 204
        assert client.get("/api/auth/me", headers=headers).status_code == 401
