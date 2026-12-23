"""Security, isolation, and functional tests for User Profile & Account Settings."""

import json

from fastapi.testclient import TestClient

from app import auth, storage
from app.main import app
from app.schemas import PromoCodeCreateInput

PASSWORD = "LocalTest!Pass2026"
SHOP_B = {"email": "second-account@example.com", "password": PASSWORD}


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _make_report(api: TestClient, title: str, headers: dict[str, str] | None = None) -> str:
    res = api.post(
        "/api/analyze/extension",
        headers=headers,
        json={
            "product_title": title,
            "reviews": [{"rating": 1, "comment": "Chất liệu mỏng, giao hàng bị móp hộp."}],
        },
    )
    assert res.status_code == 200
    return res.json()["session_id"]


def test_profile_fetch_update_and_validation(client):
    me_before = client.get("/api/auth/me").json()
    assert me_before["display_name"] == ""

    profile = client.get("/api/account/profile")
    assert profile.status_code == 200
    body = profile.json()
    assert body["email"] == me_before["email"]
    assert body["auth_provider"] == "password"
    assert body["primary_platform"] == "Shopee"
    assert "password_hash" not in profile.text
    assert "google_sub" not in profile.text
    assert "admin_note" not in profile.text

    updated = client.post(
        "/api/account/profile",
        json={
            "display_name": "  Shop An Nhiên  ",
            "primary_platform": "TikTok Shop",
            "industry": "Thời trang nữ",
            "contact_phone": "0901 234 567",
        },
    )
    assert updated.status_code == 200
    data = updated.json()
    assert data["display_name"] == "Shop An Nhiên"
    assert data["primary_platform"] == "TikTok Shop"
    assert data["industry"] == "Thời trang nữ"
    assert data["contact_phone"] == "0901 234 567"
    assert client.get("/api/auth/me").json()["display_name"] == "Shop An Nhiên"

    for invalid_payload in (
        {"display_name": "Valid", "primary_platform": "InvalidMall", "industry": "", "contact_phone": ""},
        {"display_name": "Bad\nName", "primary_platform": "Shopee", "industry": "", "contact_phone": ""},
        {"display_name": "Shop", "primary_platform": "Shopee", "industry": "", "contact_phone": "abc-not-phone"},
        {"display_name": "Shop", "primary_platform": "Shopee", "industry": "", "contact_phone": "", "role": "admin"},
        {"display_name": "Shop", "primary_platform": "Shopee", "industry": "", "contact_phone": "", "plan": "business"},
    ):
        bad = client.post("/api/account/profile", json=invalid_payload)
        assert bad.status_code == 422, invalid_payload


def test_change_password_rotates_token_and_revokes_other_sessions(client, monkeypatch):
    email = client.get("/api/auth/me").json()["email"]
    owner_id = client.get("/api/auth/me").json()["id"]
    monkeypatch.setenv("ADMIN_USER_ID", owner_id)

    # Sign in fresh as admin on current device + another browser + extension + pending pair code
    admin_login = client.post(
        "/api/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0) Edg/130.0.0.0"},
    )
    assert admin_login.status_code == 200
    admin_token = admin_login.json()["access_token"]
    assert admin_login.json()["user"]["role"] == "admin"

    other_web = client.post(
        "/api/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/130.0.0.0"},
    ).json()["access_token"]
    ext_token = client.post(
        "/api/auth/login",
        json={"email": email, "password": PASSWORD, "for_extension": True},
    ).json()["access_token"]
    pair_code = client.post("/api/auth/extension-code", headers=_auth_header(admin_token)).json()["code"]

    # Wrong current password -> 401
    wrong = client.post(
        "/api/account/change-password",
        headers=_auth_header(admin_token),
        json={"current_password": "wrong-password-123", "new_password": "brand-new-secure-password"},
    )
    assert wrong.status_code == 401

    # Weak new password -> 422 and never echoes secret
    weak_secret = "short"
    weak = client.post(
        "/api/account/change-password",
        headers=_auth_header(admin_token),
        json={"current_password": PASSWORD, "new_password": weak_secret},
    )
    assert weak.status_code == 422 and weak_secret not in weak.text and PASSWORD not in weak.text

    # Same password -> 400
    same = client.post(
        "/api/account/change-password",
        headers=_auth_header(admin_token),
        json={"current_password": PASSWORD, "new_password": PASSWORD},
    )
    assert same.status_code == 400

    # Valid change rotates JWT, preserves admin role, revokes everything else
    new_pw = "RotatedStrong!Pass2026"
    rotated = client.post(
        "/api/account/change-password",
        headers={**_auth_header(admin_token), "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Edg/130.0.0.0"},
        json={"current_password": PASSWORD, "new_password": new_pw},
    )
    assert rotated.status_code == 200
    assert new_pw not in rotated.text and PASSWORD not in rotated.text
    new_token = rotated.json()["access_token"]
    assert rotated.json()["user"]["role"] == "admin"

    assert client.get("/api/auth/me", headers=_auth_header(admin_token)).status_code == 401
    assert client.get("/api/auth/me", headers=_auth_header(other_web)).status_code == 401
    assert client.get("/api/auth/me", headers=_auth_header(ext_token)).status_code == 401
    assert client.post("/api/auth/extension-exchange", json={"code": pair_code}).status_code == 401

    assert client.get("/api/auth/me", headers=_auth_header(new_token)).status_code == 200
    assert client.get("/api/admin/overview", headers=_auth_header(new_token)).status_code == 200
    assert client.post("/api/auth/login", json={"email": email, "password": PASSWORD}).status_code == 401
    assert client.post("/api/auth/login", json={"email": email, "password": new_pw}).status_code == 200


def test_session_management_privacy_and_revocation(client):
    email = client.get("/api/auth/me").json()["email"]
    second_web = client.post(
        "/api/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/132.0"},
    ).json()["access_token"]
    ext_token = client.post(
        "/api/auth/login",
        json={"email": email, "password": PASSWORD, "for_extension": True},
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0"},
    ).json()["access_token"]
    pair_code = client.post("/api/auth/extension-code").json()["code"]

    resp = client.get("/api/account/sessions")
    assert resp.status_code == 200
    sessions = resp.json()
    assert len(sessions) == 3
    assert "jti" not in resp.text

    current_item = next(s for s in sessions if s["is_current"])
    ext_item = next(s for s in sessions if s["scope"] == "extension")
    web_other = next(s for s in sessions if s["scope"] == "dashboard" and not s["is_current"])
    assert "Firefox" in web_other["device_label"]
    assert "Chrome" in ext_item["device_label"]

    # Cannot revoke current session via session-revoke endpoint
    assert client.post(
        "/api/account/sessions/revoke",
        json={"session_ref": current_item["session_ref"]},
    ).status_code == 400

    # Revoke extension session selectively
    assert client.post(
        "/api/account/sessions/revoke",
        json={"session_ref": ext_item["session_ref"]},
    ).status_code == 200
    assert client.get("/api/auth/me", headers=_auth_header(ext_token)).status_code == 401
    assert client.get("/api/auth/me", headers=_auth_header(second_web)).status_code == 200

    # Revoke remaining other sessions and pending extension pair codes
    revoked = client.post("/api/account/sessions/revoke-others")
    assert revoked.status_code == 200
    assert revoked.json()["revoked_sessions"] == 1
    assert client.get("/api/auth/me", headers=_auth_header(second_web)).status_code == 401
    assert client.post("/api/auth/extension-exchange", json={"code": pair_code}).status_code == 401
    assert client.get("/api/auth/me").status_code == 200


def test_cross_tenant_isolation_and_extension_scope_blocked(client):
    with TestClient(app) as api_b:
        reg_b = api_b.post("/api/auth/register", json=SHOP_B)
        assert reg_b.status_code == 201
        token_b = reg_b.json()["access_token"]
        headers_b = _auth_header(token_b)

        b_report = _make_report(api_b, "Shop B Private", headers=headers_b)
        b_sessions = api_b.get("/api/account/sessions", headers=headers_b).json()
        b_ref = b_sessions[0]["session_ref"]

        # Shop A cannot revoke Shop B's session or touch Shop B's report
        assert client.post("/api/account/sessions/revoke", json={"session_ref": b_ref}).status_code == 404
        assert api_b.get("/api/auth/me", headers=headers_b).status_code == 200
        assert client.delete("/api/account/reports").json()["deleted_reports"] == 0
        assert api_b.get(f"/api/sessions/{b_report}", headers=headers_b).status_code == 200

        # Extension scope MUST get 403 on every /api/account/* route
        ext_token = api_b.post(
            "/api/auth/login",
            json={**SHOP_B, "for_extension": True},
        ).json()["access_token"]
        ext_headers = _auth_header(ext_token)
        for method, path, body in (
            ("GET", "/api/account/profile", None),
            ("POST", "/api/account/profile", {"display_name": "Hack"}),
            ("POST", "/api/account/change-password", {"current_password": PASSWORD, "new_password": "new-password-123"}),
            ("GET", "/api/account/sessions", None),
            ("POST", "/api/account/sessions/revoke", {"session_ref": b_ref}),
            ("POST", "/api/account/sessions/revoke-others", None),
            ("GET", "/api/account/export", None),
            ("DELETE", "/api/account/reports", None),
            ("POST", "/api/account/delete", {"confirm_email": SHOP_B["email"], "current_password": PASSWORD}),
        ):
            res = api_b.request(method, path, headers=ext_headers, json=body)
            assert res.status_code == 403, (method, path, res.status_code)


def test_export_and_clear_reports_keep_secrets_hidden(client):
    sid = _make_report(client, "Báo cáo Xuất Dữ Liệu")
    raw_token = "987654321:secret-bot-token-abcd"
    client.post(
        "/api/alerts/config",
        json={
            "enabled": True,
            "channel": "telegram",
            "telegram_bot_token": raw_token,
            "telegram_chat_id": "12345678",
        },
    )
    export_res = client.get("/api/account/export")
    assert export_res.status_code == 200
    assert export_res.headers["cache-control"] == "no-store"
    assert "attachment" in export_res.headers["content-disposition"]
    assert raw_token not in export_res.text
    assert "password_hash" not in export_res.text
    assert "google_sub" not in export_res.text
    assert "jti" not in export_res.text
    assert "admin_note" not in export_res.text
    payload = json.loads(export_res.text)
    assert payload["alerts"]["telegram_bot_token_masked"] == "***abcd"
    assert [r["session_id"] for r in payload["reports"]] == [sid]

    cleared = client.delete("/api/account/reports")
    assert cleared.status_code == 200
    assert cleared.json()["deleted_reports"] == 1
    assert client.get("/api/sessions").json() == []


def test_self_delete_protections_and_promo_refund(client, monkeypatch):
    email = client.get("/api/auth/me").json()["email"]
    user_id = client.get("/api/auth/me").json()["id"]

    # Wrong confirmation email -> 400
    assert client.post(
        "/api/account/delete",
        json={"confirm_email": "wrong@example.com", "current_password": PASSWORD},
    ).status_code == 400

    # Wrong password -> 401
    assert client.post(
        "/api/account/delete",
        json={"confirm_email": email, "current_password": "incorrect-password"},
    ).status_code == 401

    # Admin cannot self-delete
    monkeypatch.setenv("ADMIN_USER_ID", user_id)
    assert client.post(
        "/api/account/delete",
        json={"confirm_email": email, "current_password": PASSWORD},
    ).status_code == 409
    monkeypatch.delenv("ADMIN_USER_ID")

    # Account with approved order cannot self-delete
    with storage._connect() as db:
        db.execute(
            """INSERT INTO billing_orders (
                   order_code, user_id, user_email, target_plan, amount_vnd, months,
                   status, created_at, processed_at, note, bank_id, account_no, account_name
               ) VALUES ('RP-APPROVED1', ?, ?, 'pro', 199000, 1, 'approved', '2026-01-01', '2026-01-01', '', 'BIDV', '123', 'TEST')""",
            (user_id, email),
        )
    assert client.get("/api/account/profile").json()["has_approved_orders"] is True
    assert client.post(
        "/api/account/delete",
        json={"confirm_email": email, "current_password": PASSWORD},
    ).status_code == 409

    # Regular user with pending promo order CAN delete and refunds promo used_count
    monkeypatch.setenv("ADMIN_USER_ID", user_id)
    storage.admin_create_promo_code(
        user_id,
        PromoCodeCreateInput(
            code="SAVE20",
            kind="discount_pct",
            target_plan="pro",
            discount_pct=20,
            max_uses=5,
            valid_days=30,
        ),
    )
    monkeypatch.delenv("ADMIN_USER_ID")
    with TestClient(app, client=("198.51.100.77", 50000)) as api_b:
        reg_b = api_b.post("/api/auth/register", json=SHOP_B).json()
        b_id = reg_b["user"]["id"]
        b_headers = _auth_header(reg_b["access_token"])
        with storage._connect() as db:
            db.execute(
                """INSERT INTO billing_orders (
                       order_code, user_id, user_email, target_plan, amount_vnd, months,
                       status, created_at, processed_at, note, bank_id, account_no, account_name, promo_code, discount_vnd
                   ) VALUES ('RP-PEND1', ?, ?, 'pro', 159200, 1, 'pending', '2026-01-01', '', '', 'BIDV', '123', 'TEST', 'SAVE20', 39800)""",
                (b_id, SHOP_B["email"]),
            )
            db.execute("UPDATE promo_codes SET used_count = 1 WHERE code = 'SAVE20'")

        deleted = api_b.post(
            "/api/account/delete",
            headers=b_headers,
            json={"confirm_email": SHOP_B["email"], "current_password": PASSWORD},
        )
        assert deleted.status_code == 200
        assert api_b.get("/api/auth/me", headers=b_headers).status_code == 401
        assert storage.get_user_by_id(b_id) is None
        with storage._connect() as db:
            row = db.execute("SELECT used_count FROM promo_codes WHERE code = 'SAVE20'").fetchone()
            assert row["used_count"] == 0


def test_google_user_cannot_change_password_but_can_self_delete(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-google-acct.apps.googleusercontent.com")
    monkeypatch.setattr(
        auth,
        "verify_google_id_token",
        lambda cred, cid: {
            "iss": "https://accounts.google.com",
            "aud": cid,
            "sub": "google-acct-sub-999",
            "email": "google.acct@gmail.com",
            "email_verified": True,
        },
    )
    with TestClient(app, client=("198.51.100.88", 50000)) as api:
        login = api.post("/api/auth/google", json={"credential": "valid-jwt"}).json()
        headers = _auth_header(login["access_token"])

        assert api.get("/api/account/profile", headers=headers).json()["auth_provider"] == "google"
        assert api.post(
            "/api/account/change-password",
            headers=headers,
            json={"current_password": "anything-123456", "new_password": "new-password-123456"},
        ).status_code == 400

        deleted = api.post(
            "/api/account/delete",
            headers=headers,
            json={"confirm_email": "google.acct@gmail.com"},
        )
        assert deleted.status_code == 200
        assert api.get("/api/auth/me", headers=headers).status_code == 401


def test_account_rate_limits_change_password_and_delete(client):
    email = client.get("/api/auth/me").json()["email"]
    statuses = [
        client.post(
            "/api/account/change-password",
            json={"current_password": "wrong-password-123", "new_password": "another-strong-password"},
        ).status_code
        for _ in range(6)
    ]
    assert 429 in statuses

    with TestClient(app, client=("198.51.100.91", 50000)) as api_b:
        reg_b = api_b.post("/api/auth/register", json=SHOP_B).json()
        b_headers = _auth_header(reg_b["access_token"])
        del_statuses = [
            api_b.post(
                "/api/account/delete",
                headers=b_headers,
                json={"confirm_email": email, "current_password": "wrong"},
            ).status_code
            for _ in range(6)
        ]
        assert 429 in del_statuses


def test_register_with_shop_profile_persists_and_validates():
    with TestClient(app, client=("198.51.100.94", 50000)) as api:
        for invalid in (
            {"primary_platform": "InvalidMall"},
            {"contact_phone": "abc-123"},
            {"display_name": "Bad\nShop"},
            {"role": "admin"},
        ):
            res = api.post(
                "/api/auth/register",
                json={"email": "bad-profile@example.com", "password": PASSWORD, **invalid},
            )
            assert res.status_code == 422 and PASSWORD not in res.text

        created = api.post(
            "/api/auth/register",
            json={
                "email": "onboarded@example.com",
                "password": PASSWORD,
                "display_name": "  Shop Minh Anh Official  ",
                "primary_platform": "TikTok Shop",
                "industry": "Mỹ phẩm & Làm đẹp",
                "contact_phone": "0908 111 222",
            },
        )
        assert created.status_code == 201
        body = created.json()
        assert body["user"]["display_name"] == "Shop Minh Anh Official"
        profile = api.get("/api/account/profile", headers=_auth_header(body["access_token"])).json()
        assert profile["display_name"] == "Shop Minh Anh Official"
        assert profile["primary_platform"] == "TikTok Shop"
        assert profile["industry"] == "Mỹ phẩm & Làm đẹp"
        assert profile["contact_phone"] == "0908 111 222"


def test_strong_password_policy_rejects_weak_inputs():
    email = "merchandiser@example.com"
    weak_candidates = [
        "Short!1a",               # too short
        "alllowercase!2026",      # missing uppercase
        "ALLUPPERCASE!2026",      # missing lowercase
        "NoDigitsHere!Abc",       # missing digit
        "NoSpecialChar2026",      # missing special char
        "Aaaa1239!ShopKey",       # 4 repeated chars
        "MyPassword!2026",        # common weak fragment
        "Merchandiser!2026",      # contains email prefix
        " ValidStrong!2026 ",     # leading/trailing spaces
    ]
    for idx, weak_pw in enumerate(weak_candidates):
        with TestClient(app, client=(f"198.51.100.{120 + idx}", 50000)) as api:
            res = api.post(
                "/api/auth/register",
                json={"email": email, "password": weak_pw},
            )
            assert res.status_code == 422, (weak_pw, res.status_code, res.text)
            assert weak_pw not in res.text
    with TestClient(app, client=("198.51.100.140", 50000)) as api:
        ok = api.post(
            "/api/auth/register",
            json={"email": email, "password": "VungChac#Shop99!"},
        )
        assert ok.status_code == 201


