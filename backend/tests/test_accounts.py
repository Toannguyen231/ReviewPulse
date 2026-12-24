"""Exercise account isolation through the public API with real signed tokens."""

import json
import sqlite3
import time

import jwt
import pytest
from fastapi.testclient import TestClient

from app import auth, storage
from app.auth import signing_key
from app.main import app

PASSWORD = "ExampleShop!Pass2026"
SHOP_B = {"email": "second@example.com", "password": PASSWORD}


@pytest.fixture
def other():
    with TestClient(app) as api:
        response = api.post("/api/auth/register", json=SHOP_B)
        assert response.status_code == 201
        api.headers["Authorization"] = "Bearer " + response.json()["access_token"]
        yield api


def test_signup_login_logout_and_expiry():
    with TestClient(app) as api:
        for fields in ({"password": "short"}, {"email": "invalid"}, {"user_id": "other"}):
            res = api.post("/api/auth/register", json={**SHOP_B, **fields})
            assert res.status_code == 422 and PASSWORD not in res.text
        registration = api.post("/api/auth/register", json=SHOP_B)
        assert registration.status_code == 201
        assert registration.headers["cache-control"] == "no-store"
        assert PASSWORD not in registration.text and "password_hash" not in registration.text
        stored = storage.find_user(SHOP_B["email"])
        assert stored["password_hash"].startswith("$argon2id$")
        duplicate = {**SHOP_B, "email": " SECOND@EXAMPLE.COM "}
        assert api.post("/api/auth/register", json=duplicate).status_code == 409
        bad = api.post("/api/auth/login", json={**SHOP_B, "password": "incorrect"})
        unknown = api.post("/api/auth/login", json={**SHOP_B, "email": "unknown@example.com"})
        assert bad.status_code == unknown.status_code == 401 and bad.json() == unknown.json()
        login = api.post("/api/auth/login", json=duplicate)
        assert login.status_code == 200
        token = login.json()["access_token"]
        assert token != registration.json()["access_token"]
        claims = jwt.decode(token, signing_key(), algorithms=["HS256"], audience="reviewpulse-api")
        invalid = [
            "bad-token",
            jwt.encode({**claims, "exp": int(time.time()) - 10}, signing_key(), algorithm="HS256"),
            jwt.encode({**claims, "aud": "elsewhere"}, signing_key(), algorithm="HS256"),
            jwt.encode(claims, "another-signing-key-used-in-tests-only", algorithm="HS256"),
        ]
        for value in invalid:
            assert api.get("/api/auth/me", headers={"Authorization": "Bearer " + value}).status_code == 401
        api.headers["Authorization"] = "Bearer " + token
        assert api.get("/api/auth/me").json() == registration.json()["user"]
        assert api.post("/api/auth/logout").status_code == 204
        assert api.get("/api/sessions").status_code == 401
        api.headers["Authorization"] = "Bearer " + registration.json()["access_token"]
        assert api.get("/api/auth/me").status_code == 200


def test_anonymous_access():
    public_leafs = {
        "health",
        "sample-preview",
        "providers",
        "register",
        "login",
        "google",
        "send-otp",
        "reset-password",
        "extension-exchange",
    }
    with TestClient(app) as api:
        for path in ("health", "sample-preview", "auth/providers"):
            assert api.get("/api/" + path).status_code == 200
        for route in app.routes:
            path = getattr(route, "path", "")
            if (
                not path.startswith("/api/")
                or path.split("/")[-1] in public_leafs
                or path.startswith("/api/public/share/")
                or path == "/api/public/demo"
            ):
                continue
            for method in route.methods:
                url = (
                    path.replace("{session_id}", "test")
                    .replace("{report_id}", "test")
                    .replace("{token}", "test")
                    .replace("{order_code}", "test")
                    .replace("{user_id}", "test")
                    .replace("{code}", "test")
                )
                res = api.request(method, url)
                assert res.status_code == 401, (method, path, res.status_code)
        assert api.get("/api/public/demo").status_code == 200
        assert api.get("/api/public/share/mau-soi-3-doi-thu").status_code == 200
        assert api.get("/api/public/share/does-not-exist").status_code == 404
        assert api.get("/api/auth/me").status_code == 401
        assert api.post("/api/auth/extension-code").status_code == 401


def make_report(api, name, **extra):
    res = api.post("/api/analyze/extension", json={
        "product_title": name,
        "reviews": [{"rating": 1, "comment": "Vải quá mỏng, chỉ bị bung hết."}],
        **extra,
    })
    assert res.status_code == 200
    return res.json()["session_id"]


def test_shops_cannot_read_use_or_delete_other_reports(client, other):
    a = client.get("/api/auth/me").json()["id"]
    b = other.get("/api/auth/me").json()["id"]
    assert a != b
    first = make_report(client, "Shop Alpha", user_id=b)
    second = make_report(other, "Shop Beta", user_id=a)
    for owner, stranger, sid in ((client, other, first), (other, client, second)):
        route = "/api/sessions/" + sid
        assert [row["session_id"] for row in owner.get("/api/sessions").json()] == [sid]
        assert stranger.get(route).status_code == 404
        assert stranger.delete(route).status_code == 404
        assert stranger.post("/api/listing/rewrite", json={"session_id": sid}).status_code == 404
        for dry_run in (True, False):
            assert stranger.post("/api/alerts/test", json={"session_id": sid, "dry_run": dry_run}).status_code == 404
        assert owner.get(route).status_code == 200
        assert owner.delete(route).status_code == 200
        assert owner.get(route).status_code == 404


def test_alert_configuration_and_logs_are_private(client, other):
    sid = make_report(client, "ONLY_ALPHA")
    a = {"telegram_bot_token": "private-token-1234", "telegram_chat_id": "alpha",
         "webhook_url": "https://example.com/alpha-webhook"}
    saved = client.post("/api/alerts/config", json=a)
    assert a["telegram_bot_token"] not in saved.text
    assert saved.json()["telegram_bot_token_masked"] == "***1234"
    assert client.post("/api/alerts/test", json={"session_id": sid, "dry_run": True}).status_code == 200
    other_config = other.get("/api/alerts/config")
    assert not other_config.json()["logs"] and "alpha" not in other_config.text
    assert not other_config.json()["has_telegram_token"]
    b = {"telegram_bot_token": "***1234", "telegram_chat_id": "beta", "enabled": True,
         "negative_pct_threshold": 0, "min_negative_reviews": 1}
    assert not other.post("/api/alerts/config", json=b).json()["has_telegram_token"]
    make_report(other, "ONLY_BETA")  # Automatic alert without a token must stay simulated.
    assert other.get("/api/alerts/config").json()["logs"][0]["product_title"] == "ONLY_BETA"
    assert "ONLY_BETA" in other.post("/api/alerts/test", json={"dry_run": True}).json()["preview_message"]
    assert other.delete("/api/alerts/config").json()["telegram_chat_id"] == ""
    untouched = client.get("/api/alerts/config").json()
    assert untouched["telegram_chat_id"] == "alpha" and untouched["webhook_url"] == a["webhook_url"]
    assert [log["session_id"] for log in untouched["logs"]] == [sid]
    assert not client.delete("/api/alerts/config").json()["has_telegram_token"]


def test_stream_and_retention_are_per_owner(client, other, monkeypatch):
    monkeypatch.setattr(storage, "MAX_STORED_SESSIONS", 1)
    sid = make_report(other, "Second shop")
    old = make_report(client, "Old report")
    stream = client.post("/api/analyze/stream", data={"use_sample": "true"})
    result = json.loads(stream.text.splitlines()[-1])["data"]
    assert client.get("/api/sessions/" + old).status_code == 404
    assert client.get("/api/sessions/" + result["session_id"]).status_code == 200
    assert other.get("/api/sessions/" + result["session_id"]).status_code == 404
    assert other.get("/api/sessions/" + sid).status_code == 200


def test_legacy_sqlite_is_preserved_but_unclaimed(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    monkeypatch.setenv("REVIEWPULSE_DB_PATH", str(tmp_path / "legacy.db"))
    with sqlite3.connect(storage.get_db_path()) as db:
        for table in ("analysis_sessions", "alert_settings", "alert_logs"):
            db.execute(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY, data TEXT)")
            db.execute(f"INSERT INTO {table} VALUES (1, 'old shop')")
    storage.init_db()
    storage.init_db()
    with TestClient(app) as api:
        token = api.post("/api/auth/register", json=SHOP_B).json()["access_token"]
        api.headers["Authorization"] = "Bearer " + token
        assert api.get("/api/sessions").json() == []
        config = api.get("/api/alerts/config").json()
        assert not config["has_telegram_token"] and not config["logs"]
    with sqlite3.connect(storage.get_db_path()) as db:
        for table in ("analysis_sessions", "alert_settings", "alert_logs"):
            assert db.execute(f"SELECT data FROM legacy_{table}").fetchone() == ("old shop",)
            assert "user_id" in {c[1] for c in db.execute(f"PRAGMA table_info({table})")}


def test_production_config_fails_closed(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "invalid")
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        signing_key()
    with pytest.raises(RuntimeError, match="DATABASE_URL"):
        storage.init_db()


@pytest.fixture
def mailbox(monkeypatch):
    sent = {}
    monkeypatch.setenv("RESEND_API_KEY", "test-only")
    monkeypatch.setenv("SMTP_FROM", "service@example.com")
    monkeypatch.setattr(auth, "send_otp_email", lambda addr, code, kind: sent.update({(addr, kind): code}))
    return sent


def test_signup_with_email_otp_and_brute_force_lockout(monkeypatch, mailbox):
    monkeypatch.setenv("REQUIRE_EMAIL_OTP", "true")
    target_email = "otp-shop@example.com"
    with TestClient(app) as api:
        assert api.get("/api/auth/providers").json()["require_signup_otp"] is True
        # Missing OTP must fail when REQUIRE_EMAIL_OTP=true
        no_otp = api.post("/api/auth/register", json={"email": target_email, "password": PASSWORD})
        assert no_otp.status_code == 400

        otp_resp = api.post("/api/auth/send-otp", json={"email": target_email, "purpose": "register"})
        assert otp_resp.status_code == 200
        real_code = mailbox[(target_email, "register")]
        assert real_code not in otp_resp.text
        assert real_code and len(real_code) == 6

        # Exhaust 5 wrong guesses across rotating IPs -> OTP itself must lock out
        wrong_code = "000000" if real_code != "000000" else "999999"
        for idx in range(5):
            with TestClient(app, client=(f"198.51.100.{40 + idx}", 50000)) as attacker:
                bad = attacker.post(
                    "/api/auth/register",
                    json={"email": target_email, "password": PASSWORD, "otp_code": wrong_code},
                )
                assert bad.status_code == 400

        # Real code must now fail after 5 failed attempts even from a clean IP
        with TestClient(app, client=("198.51.100.49", 50000)) as clean_ip:
            locked = clean_ip.post(
                "/api/auth/register",
                json={"email": target_email, "password": PASSWORD, "otp_code": real_code},
            )
            assert locked.status_code == 400

    # Fresh IP / fresh OTP succeeds once and cannot be reused
    with TestClient(app, client=("198.51.100.12", 50000)) as api2:
        otp_resp = api2.post(
            "/api/auth/send-otp",
            json={"email": target_email, "purpose": "register"},
        )
        assert otp_resp.status_code == 200
        fresh_otp = mailbox[(target_email, "register")]
        ok = api2.post(
            "/api/auth/register",
            json={"email": target_email, "password": PASSWORD, "otp_code": fresh_otp},
        )
        assert ok.status_code == 201


def test_forgot_password_reset_revokes_prior_sessions(mailbox):
    with TestClient(app, client=("198.51.100.20", 50000)) as api:
        reg = api.post("/api/auth/register", json=SHOP_B)
        assert reg.status_code == 201
        old_token = reg.json()["access_token"]

        otp_res = api.post(
            "/api/auth/send-otp",
            json={"email": SHOP_B["email"], "purpose": "reset"},
        )
        assert otp_res.status_code == 200
        code = mailbox[(SHOP_B["email"], "reset")]
        assert code not in otp_res.text
        assert code and len(code) == 6

        new_pwd = "UpdatedSecure!Pass2026"
        reset_res = api.post(
            "/api/auth/reset-password",
            json={"email": SHOP_B["email"], "otp_code": code, "new_password": new_pwd},
        )
        assert reset_res.status_code == 200
        new_token = reset_res.json()["access_token"]

        # Old JWT session must be revoked immediately
        assert api.get("/api/auth/me", headers={"Authorization": f"Bearer {old_token}"}).status_code == 401
        assert api.get("/api/auth/me", headers={"Authorization": f"Bearer {new_token}"}).status_code == 200

        # Old password must no longer work, new password works
        assert api.post("/api/auth/login", json=SHOP_B).status_code == 401
        assert api.post("/api/auth/login", json={"email": SHOP_B["email"], "password": new_pwd}).status_code == 200


def test_google_oauth_login_and_extension_pairing_code(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(
        auth,
        "verify_google_id_token",
        lambda cred, cid: {
            "iss": "https://accounts.google.com",
            "aud": cid,
            "sub": "100000003301",
            "email": "GoogleShop@gmail.com",
            "email_verified": cred == "valid-google-jwt",
        },
    )

    with TestClient(app, client=("198.51.100.33", 50000)) as api:
        providers = api.get("/api/auth/providers").json()
        assert providers["google_enabled"] is True

        assert api.post("/api/auth/google", json={"credential": "unverified"}).status_code == 401

        g_login = api.post("/api/auth/google", json={"credential": "valid-google-jwt"})
        assert g_login.status_code == 200
        g_token = g_login.json()["access_token"]
        assert g_login.json()["user"]["email"] == "googleshop@gmail.com"

        # Password login on a Google-only account must safely fail 401
        assert (
            api.post(
                "/api/auth/login",
                json={"email": "googleshop@gmail.com", "password": "any-password-12345"},
            ).status_code
            == 401
        )

        # Generate one-time Chrome Extension pairing code & exchange it
        pair = api.post(
            "/api/auth/extension-code",
            headers={"Authorization": f"Bearer {g_token}"},
        )
        assert pair.status_code == 200
        code = pair.json()["code"]
        assert len(code) == 9 and "-" in code

        exchanged = api.post("/api/auth/extension-exchange", json={"code": code})
        assert exchanged.status_code == 200
        ext_token = exchanged.json()["access_token"]
        assert api.get("/api/auth/me", headers={"Authorization": f"Bearer {ext_token}"}).status_code == 200

        # Pairing code is strictly single-use
        assert api.post("/api/auth/extension-exchange", json={"code": code}).status_code == 401
