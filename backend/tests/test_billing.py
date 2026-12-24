"""Manual transfer accounting and owner-only operations, without external payments."""

import sqlite3
import time
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient

from app import storage
from app.limits import next_midnight_timestamp
from app.main import app

OWNER = {"email": "owner@example.com", "password": "VaultAdmin!Key2026"}
SETTINGS = {
    "payments_enabled": True, "bank_id": "TEST", "account_no": "TEST112233",
    "account_name": "Tài khoản thử nghiệm", "pro_price_vnd": 149000, "business_price_vnd": 399000,
}
PRO = {"target_plan": "pro", "months": 1, "expected_amount_vnd": 149000}
BIZ = {"target_plan": "business", "months": 1, "expected_amount_vnd": 399000}
APPROVAL = {"action": "approve", "confirmed_amount_vnd": 149000, "transaction_ref": "TEST-REF-01"}
REJECTION = {"action": "reject", "note": "Đã hủy theo đề nghị của shop."}
SETTINGS_URL = "/api/admin/billing-settings"
BILLING = "/api/billing/overview"
ORDERS = "/api/billing/orders"
OVERVIEW = "/api/admin/overview"
USERS = "/api/admin/users"
RECONCILE = "/api/admin/orders"
AUDIT = "/api/admin/audit"


@pytest.fixture
def owner(monkeypatch):
    # No Gemini endpoint is called. The checkout guard only checks the presence of configuration.
    monkeypatch.setenv("GEMINI_API_KEY", "offline-billing-tests-only")
    monkeypatch.setenv("GEMINI_DAILY_CALL_LIMIT", "500")
    with TestClient(app) as api:
        signup = api.post("/api/auth/register", json=OWNER)
        assert signup.status_code == 201
        monkeypatch.setenv("ADMIN_USER_ID", signup.json()["user"]["id"])
        login = api.post("/api/auth/login", json=OWNER).json()
        assert login["user"]["role"] == "admin"
        api.headers["Authorization"] = "Bearer " + login["access_token"]
        yield api


def order_path(shop, body=PRO):
    res = shop.post(ORDERS, json=body)
    assert res.status_code == 201, res.text
    return RECONCILE + "/" + res.json()["order_code"]


def test_only_owner_can_manage_billing_and_shops(client, owner, monkeypatch):
    uid = client.get("/api/auth/me").json()["id"]
    for url in (OVERVIEW, USERS, RECONCILE, AUDIT):
        assert client.get(url).status_code == 403
        assert owner.get(url).status_code == 200
    for url, payload in (
        (USERS + "/" + uid, {"plan": "pro"}), (RECONCILE + "/RP123", APPROVAL),
        (SETTINGS_URL, SETTINGS),
    ):
        assert client.post(url, json=payload).status_code == 403
    assert owner.post(USERS + "/" + uid, json={"role": "admin"}).status_code == 422
    owner_id = owner.get("/api/auth/me").json()["id"]
    assert owner.post(USERS + "/" + owner_id, json={"is_active": False}).status_code == 409
    assert owner.post("/api/billing/sepay-webhook", json={}).status_code == 404
    assert owner.get(AUDIT).json() == []
    assert "password_hash" not in owner.get(USERS).text
    assert "internal_gemini_model" not in owner.get(OVERVIEW).text
    monkeypatch.delenv("ADMIN_USER_ID")
    assert owner.get(OVERVIEW).status_code == 403


def test_default_off_validate_recipient_quote_and_isolate_billing(client, owner):
    billing = client.get(BILLING).json()
    assert not billing["payments_enabled"] and not billing["account_no"] and not billing["account_name"]
    assert billing["term_days"] == 30
    assert billing["plans"]["free"]["analysis"] == 3
    assert billing["plans"]["free"]["tools"] == 2
    assert billing["plans"]["free"]["max_reviews"] == 50
    assert billing["plans"]["free"]["reset_days"] == 7
    assert billing["plans"]["pro"]["reset_days"] == 1
    assert billing["credit_pack_credits"] == 30
    assert billing["credit_pack_days"] == 180
    assert client.post(ORDERS, json=PRO).status_code == 409
    for change in ({"account_no": ""}, {"account_name": " "}, {"bank_id": "https://invalid"},
                   {"pro_price_vnd": 1}, {"business_price_vnd": 149000}):
        invalid = owner.post(SETTINGS_URL, json={**SETTINGS, **change})
        assert invalid.status_code == 422 and SETTINGS["account_no"] not in invalid.text
    assert owner.post(SETTINGS_URL, json=SETTINGS).status_code == 200
    assert owner.post(ORDERS, json=PRO).status_code == 409
    for change in ({"user_id": "other"}, {"amount_vnd": 1}, {"months": 0}, {"months": True},
                   {"target_plan": "free"}, {"months": 13}, {"status": "approved"}):
        assert client.post(ORDERS, json={**PRO, **change}).status_code == 422
    assert client.post(ORDERS, json={**PRO, "expected_amount_vnd": 1}).status_code == 409
    path = order_path(client)
    assert client.post(ORDERS, json=BIZ).status_code == 409
    assert client.post(path, json=APPROVAL).status_code == 403
    assert owner.get(BILLING).json()["orders"] == []
    assert owner.get(RECONCILE + "?status=pending").json()[0]["amount_vnd"] == 149000
    assert owner.post(SETTINGS_URL, json={**SETTINGS, "account_no": "TEST9988"}).status_code == 409
    paused = {**SETTINGS, "pro_price_vnd": 175000, "payments_enabled": False}
    assert owner.post(SETTINGS_URL, json=paused).status_code == 200
    assert SETTINGS["account_no"] not in client.get(BILLING).text
    assert owner.get(BILLING).json()["account_no"] == SETTINGS["account_no"]
    assert client.post(ORDERS, json=PRO).status_code == 409
    assert owner.post(SETTINGS_URL, json={**paused, "payments_enabled": True}).status_code == 200
    pending = client.get(BILLING).json()["orders"][0]
    assert pending["amount_vnd"] == 149000 and pending["account_no"] == SETTINGS["account_no"]
    assert "vietqr_url" not in pending
    assert owner.post(path, json=REJECTION).status_code == 200
    assert owner.post(path, json=REJECTION).status_code == 200
    assert owner.post(path, json=APPROVAL).status_code == 409
    assert client.get(BILLING).json()["current_plan"] == "free"
    assert client.get(BILLING).json()["orders"][0]["note"] == REJECTION["note"]
    assert client.post(ORDERS, json=PRO).status_code == 409
    assert owner.get(OVERVIEW).json()["approved_revenue_vnd"] == 0


def test_exact_amount_unique_reference_renewal_and_expiry(client, owner):
    owner.post(SETTINGS_URL, json=SETTINGS).raise_for_status()
    path = order_path(client)
    for invalid in ({"action": "approve"}, {"action": "reject"},
                    {**APPROVAL, "transaction_ref": "???"}):
        assert owner.post(path, json=invalid).status_code == 422
    for amount in (148999, 149001):
        assert owner.post(path, json={**APPROVAL, "confirmed_amount_vnd": amount}).status_code == 409
    assert client.get("/api/quota").json()["plan"] == "free"
    before = int(time.time())
    assert owner.post(path, json=APPROVAL).status_code == 200
    assert owner.post(path, json=REJECTION).status_code == 409
    after = client.get("/api/quota").json()
    assert after["plan"] == "pro" and after["analysis"]["limit"] == 12
    assert before + 30 * 86400 <= after["plan_expires_at"] <= int(time.time()) + 30 * 86400
    renewal = order_path(client, {**PRO, "months": 2, "expected_amount_vnd": 298000})
    repeat = {**APPROVAL, "confirmed_amount_vnd": 298000, "transaction_ref": "test-ref-01"}
    assert owner.post(renewal, json=repeat).status_code == 409
    assert owner.get(OVERVIEW).json()["pending_orders"] == 1
    assert owner.post(renewal, json={**repeat, "transaction_ref": "TEST-REF-02"}).status_code == 200
    assert client.get(BILLING).json()["plan_expires_at"] == after["plan_expires_at"] + 60 * 86400
    stats = owner.get(OVERVIEW).json()
    assert stats["active_paid_users"] == stats["pro_users"] == 1
    assert stats["estimated_mrr_vnd"] == 149000 and stats["approved_revenue_vnd"] == 447000
    audit = owner.get(AUDIT)
    assert len(audit.json()) == 3
    for sensitive in (SETTINGS["account_no"], SETTINGS["account_name"], APPROVAL["transaction_ref"]):
        assert sensitive not in audit.text
    assert APPROVAL["transaction_ref"] not in client.get(BILLING).text

    # Pro shop CAN upgrade directly to Business with prorated remaining Pro days
    upgrade_biz = order_path(client, BIZ)
    upgrade_start = int(time.time())
    assert owner.post(upgrade_biz, json={**APPROVAL, "transaction_ref": "TEST-REF-UPG",
                                         "confirmed_amount_vnd": 399000}).status_code == 200
    upgraded = client.get("/api/quota").json()
    assert upgraded["plan"] == "business"
    # ~90 Pro days prorated by 149/399 (~33.6 days) + 30 new Business days => ~63.6 days
    expected_min = upgrade_start + 60 * 86400
    expected_max = upgrade_start + 66 * 86400
    assert expected_min <= upgraded["plan_expires_at"] <= expected_max
    # Active Business shop CANNOT downgrade to Pro while Business is active
    assert client.post(ORDERS, json=PRO).status_code == 409

    uid = client.get("/api/auth/me").json()["id"]
    with storage._connect() as db:
        db.execute("UPDATE users SET plan_expires_at=? WHERE id=?", (int(time.time()) - 1, uid))
    assert client.get(BILLING).json()["current_plan"] == "free"
    expired_quota = client.get("/api/quota").json()
    assert expired_quota["analysis"]["limit"] == 3
    assert expired_quota["reset_period"] == "weekly"
    assert owner.get(OVERVIEW).json()["estimated_mrr_vnd"] == 0
    business = order_path(client, BIZ)
    assert owner.post(business, json={**APPROVAL, "transaction_ref": "TEST-REF-03",
                                     "confirmed_amount_vnd": 399000}).status_code == 200
    assert client.get("/api/quota").json()["plan"] == "business"


def test_parallel_retries_cannot_double_charge_or_grant(client, owner):
    owner.post(SETTINGS_URL, json=SETTINGS).raise_for_status()
    barrier = Barrier(4)

    def submit(_):
        barrier.wait(timeout=10)
        return order_path(client)

    with ThreadPoolExecutor(max_workers=4) as pool:
        paths = list(pool.map(submit, range(4)))
    assert len(set(paths)) == 1
    assert len(owner.get(RECONCILE).json()) == 1

    def confirm(_):
        barrier.wait(timeout=10)
        return owner.post(paths[0], json=APPROVAL).status_code

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert list(pool.map(confirm, range(4))) == [200] * 4
    expiry = client.get(BILLING).json()["plan_expires_at"]
    assert 29 * 86400 < expiry - time.time() <= 30 * 86400
    assert owner.get(OVERVIEW).json()["approved_revenue_vnd"] == 149000
    assert len(owner.get(AUDIT).json()) == 2


def test_grant_reset_lock_revoke_and_audit(client, owner):
    uid = client.get("/api/auth/me").json()["id"]
    target = USERS + "/" + uid
    assert owner.post(target, json={"plan": "business", "duration_days": 31}).json() == {"updated": True}
    assert client.get("/api/quota").json()["plan"] == "business"
    assert owner.get(OVERVIEW).json()["active_paid_users"] == 0
    reset = next_midnight_timestamp()
    assert storage.reserve_ai_usage("tools", uid, reset, 3, 20, 1) == "admitted"
    users = owner.get(USERS + "?search=shop").json()
    assert len(users) == 1 and users[0]["tools_used_today"] == 1
    assert owner.post(target, json={"reset_daily_quota": True}).status_code == 200
    assert client.get("/api/quota").json()["tools"]["used"] == 0
    assert owner.get(OVERVIEW).json()["project_budget"]["used"] == 1
    assert owner.post(target, json={"is_active": False}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    assert owner.post(target, json={"is_active": True}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401
    logs = owner.get(AUDIT).json()
    assert len(logs) == 4 and all(event["actor_email"] == OWNER["email"] for event in logs)
    assert all(event["target"] == "shop@example.com" for event in logs)


def test_billing_pauses_without_gemini_but_owner_can_reconcile(client, owner, monkeypatch):
    owner.post(SETTINGS_URL, json=SETTINGS).raise_for_status()
    monkeypatch.setenv("GEMINI_API_KEY", "")
    assert not client.get(BILLING).json()["checkout_available"]
    assert client.post(ORDERS, json=PRO).status_code == 409
    monkeypatch.setenv("GEMINI_API_KEY", "offline-billing-tests-only")
    assert client.get(BILLING).json()["checkout_available"]
    path = order_path(client)
    monkeypatch.setenv("GEMINI_DAILY_CALL_LIMIT", "0")
    assert not client.get(BILLING).json()["checkout_available"]
    assert owner.post(path, json=APPROVAL).status_code == 200
    assert client.post(ORDERS, json=PRO).status_code == 409
    assert len(client.get(BILLING).json()["orders"]) == 1


def test_approval_rolls_back_when_audit_cannot_be_written(client, owner, monkeypatch):
    owner.post(SETTINGS_URL, json=SETTINGS).raise_for_status()
    path = order_path(client)

    def fail_audit(*args):
        raise storage.BillingConflict("Simulated audit write failure")

    with monkeypatch.context() as patch:
        patch.setattr(storage, "_audit", fail_audit)
        assert owner.post(path, json=APPROVAL).status_code == 409
    assert client.get(BILLING).json()["current_plan"] == "free"
    assert owner.get(OVERVIEW).json()["approved_revenue_vnd"] == 0
    assert owner.get(RECONCILE).json()[0]["status"] == "pending"
    assert owner.get(RECONCILE).json()[0]["transaction_ref"] is None
    assert len(owner.get(AUDIT).json()) == 1
    assert owner.post(path, json=APPROVAL).status_code == 200


def test_concurrent_single_bank_transfer_across_shops(client, owner):
    owner.post(SETTINGS_URL, json=SETTINGS).raise_for_status()
    with TestClient(app) as second:
        signup = second.post("/api/auth/register", json={
            "email": "other-shop@example.com", "password": "SecondTest!Pass2026",
        })
        second.headers["Authorization"] = "Bearer " + signup.json()["access_token"]
        paths = [order_path(client), order_path(second)]
        barrier = Barrier(2)

        def confirm(path):
            barrier.wait(timeout=10)
            return owner.post(path, json=APPROVAL).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(confirm, paths))
        assert sorted(statuses) == [200, 409]
        for i, shop in enumerate((client, second)):
            response = shop.get(BILLING)
            assert response.json()["current_plan"] == ("pro" if statuses[i] == 200 else "free")
            assert "transaction_ref" not in response.text
            assert paths[1 - i].split("/")[-1] not in response.text
            assert len(response.json()["orders"]) == 1
    recorded = owner.get(RECONCILE + "?status=approved").json()
    assert len(recorded) == 1 and recorded[0]["transaction_ref"] == APPROVAL["transaction_ref"]
    assert owner.get(OVERVIEW).json()["approved_revenue_vnd"] == 149000


def test_migrating_earlier_billing_settings_does_not_enable_payments():
    with closing(sqlite3.connect(":memory:")) as conn:
        conn.row_factory = sqlite3.Row
        conn.executescript("""
            CREATE TABLE billing_settings (
                id INTEGER PRIMARY KEY, bank_id TEXT, account_no TEXT, account_name TEXT,
                pro_price_vnd INTEGER, business_price_vnd INTEGER, updated_at TEXT);
            INSERT INTO billing_settings VALUES (1,'TEST','ABC123','SHOP TEST',160000,450000,'before');
            CREATE TABLE billing_orders (
                order_code TEXT PRIMARY KEY, user_id TEXT, user_email TEXT, target_plan TEXT,
                amount_vnd INTEGER, months INTEGER, status TEXT, created_at TEXT, processed_at TEXT, note TEXT);
            INSERT INTO billing_orders VALUES (
                'RP123456','shop1','shop@example.com','pro',160000,1,'pending','before','','');
        """)
        db = storage.Database(conn)
        for _ in range(2):
            storage._init_billing(db, "INTEGER PRIMARY KEY AUTOINCREMENT")
        settings = storage._billing_settings(db)
        assert settings["payments_enabled"] is False
        assert settings["account_no"] == "ABC123" and settings["pro_price_vnd"] == 160000
        old = conn.execute("SELECT * FROM billing_orders WHERE order_code='RP123456'").fetchone()
        assert old["transaction_ref"] is None and not old["account_no"]
        assert old["status"] == "pending"


def test_giftcode_activation_single_use_and_zero_fake_revenue(client, owner):
    assert client.get("/api/admin/promos").status_code == 403
    assert client.post("/api/admin/promos", json={
        "code": "SHOPEE7", "kind": "gift_plan", "target_plan": "pro",
        "duration_days": 7, "max_uses": 1, "valid_days": 14,
    }).status_code == 403

    created = owner.post("/api/admin/promos", json={
        "code": "shopee7", "kind": "gift_plan", "target_plan": "pro",
        "duration_days": 7, "max_uses": 1, "valid_days": 14, "description": "Trial 7 ngay",
    })
    assert created.status_code == 201 and created.json()["code"] == "SHOPEE7"
    assert owner.get(OVERVIEW).json()["active_promos"] == 1

    preview = client.post("/api/billing/preview-code", json={"code": "shopee7"})
    assert preview.status_code == 200 and preview.json()["duration_days"] == 7

    # Owner cannot redeem shop giftcodes
    assert owner.post("/api/billing/redeem-code", json={"code": "SHOPEE7"}).status_code == 409

    # Pausing code blocks redemption until re-enabled
    assert owner.post("/api/admin/promos/SHOPEE7/toggle", json={"is_active": False}).status_code == 200
    assert client.post("/api/billing/redeem-code", json={"code": "SHOPEE7"}).status_code == 409
    assert owner.post("/api/admin/promos/SHOPEE7/toggle", json={"is_active": True}).status_code == 200

    redeemed = client.post("/api/billing/redeem-code", json={"code": "SHOPEE7"})
    assert redeemed.status_code == 200 and redeemed.json()["activated_plan"] == "pro"
    assert client.get("/api/quota").json()["plan"] == "pro"
    # Giftcode must never inflate cash revenue or paid MRR
    stats = owner.get(OVERVIEW).json()
    assert stats["approved_revenue_vnd"] == 0 and stats["estimated_mrr_vnd"] == 0
    assert stats["active_promos"] == 0
    # Second redemption by same shop or another shop fails
    assert client.post("/api/billing/redeem-code", json={"code": "SHOPEE7"}).status_code == 409


def test_discount_voucher_checkout_and_release_on_rejection(client, owner):
    owner.post(SETTINGS_URL, json=SETTINGS).raise_for_status()
    voucher = owner.post("/api/admin/promos", json={
        "code": "LAUNCH20", "kind": "discount_pct", "target_plan": "pro",
        "discount_pct": 20, "max_uses": 1, "valid_days": 30,
    })
    assert voucher.status_code == 201

    # Quote mismatch without discount is rejected when promo_code is supplied
    assert client.post(ORDERS, json={**PRO, "promo_code": "LAUNCH20"}).status_code == 409

    # 149,000 * 20% = 29,800 discount -> 119,200 VND expected
    discounted = client.post(ORDERS, json={
        "target_plan": "pro", "months": 1, "expected_amount_vnd": 119200, "promo_code": "launch20",
    })
    assert discounted.status_code == 201
    order = discounted.json()
    assert order["amount_vnd"] == 119200 and order["discount_vnd"] == 29800 and order["promo_code"] == "LAUNCH20"
    assert owner.get(OVERVIEW).json()["pending_amount_vnd"] == 119200

    # Rejecting the unpaid order releases the voucher so the shop can re-order
    path = RECONCILE + "/" + order["order_code"]
    assert owner.post(path, json=REJECTION).status_code == 200
    assert owner.get("/api/admin/promos").json()[0]["used_count"] == 0

    reordered = client.post(ORDERS, json={
        "target_plan": "pro", "months": 1, "expected_amount_vnd": 119200, "promo_code": "LAUNCH20",
    })
    assert reordered.status_code == 201
    path2 = RECONCILE + "/" + reordered.json()["order_code"]
    assert owner.post(path2, json={
        "action": "approve", "confirmed_amount_vnd": 119200, "transaction_ref": "VOUCHER-REF-01",
    }).status_code == 200
    assert owner.get(OVERVIEW).json()["approved_revenue_vnd"] == 119200


def test_runtime_system_controls_banner_crm_notes_and_14d_series(client, owner):
    assert client.get("/api/admin/system-settings").status_code == 403
    saved = owner.post("/api/admin/system-settings", json={
        "registration_open": False,
        "daily_gemini_limit": 0,
        "banner_enabled": True,
        "banner_tone": "promo",
        "banner_title": "Uu dai ra mat",
        "banner_message": "Nhap SHOPEE7 de nhan 7 ngay Pro mien phi.",
    })
    assert saved.status_code == 200

    # Registration is closed for new signups while existing shop remains authenticated
    providers = client.get("/api/auth/providers").json()
    assert providers["registration_open"] is False and providers["email_signup_enabled"] is False
    assert client.post("/api/auth/register", json={
        "email": "blocked-new@example.com", "password": "BlockedTest!Pass2026",
    }).status_code == 403

    # Runtime Gemini limit = 0 pauses checkout and sets project budget limit to 0
    ov = owner.get(OVERVIEW).json()
    assert ov["project_budget"]["limit"] == 0
    assert ov["registration_open"] is False and ov["banner_enabled"] is True
    assert len(ov["daily_series"]) == 14
    assert not client.get(BILLING).json()["checkout_available"]

    # Logged-in shop sees announcement banner
    banner = client.get("/api/system/announcement").json()
    assert banner["enabled"] is True and banner["tone"] == "promo"

    # Internal CRM note is saved for Admin, never exposed to shop or written raw into audit log
    uid = client.get("/api/auth/me").json()["id"]
    secret_note = "Khach VIP nhom Shopee hen gia han"
    assert owner.post(USERS + "/" + uid, json={"admin_note": secret_note}).status_code == 200
    listed = owner.get(USERS + "?plan_filter=free&sort_by=usage").json()
    assert len(listed) == 1 and listed[0]["admin_note"] == secret_note
    assert secret_note not in client.get("/api/auth/me").text
    assert secret_note not in owner.get(AUDIT).text


def test_admin_full_shop_account_management(client, owner):
    # Non-admin cannot access any new admin user endpoints
    assert client.post(USERS, json={
        "email": "nope@example.com", "password": "StrongShop!Pass2026",
    }).status_code == 403

    # 1. Admin creates a new Pro shop directly (bypassing OTP)
    created = owner.post(USERS, json={
        "email": "created.shop@example.com",
        "password": "InitialShop!Pass2026",
        "plan": "pro",
        "duration_days": 14,
        "admin_note": "Created by owner",
    })
    assert created.status_code == 201
    new_user = created.json()
    uid = new_user["id"]
    assert new_user["email"] == "created.shop@example.com"
    assert new_user["plan"] == "pro" and new_user["plan_expires_at"] > 0

    # Duplicate email returns 409
    assert owner.post(USERS, json={
        "email": "created.shop@example.com", "password": "AnotherShop!Pass2026",
    }).status_code == 409

    # Created shop can log in and save an analysis report
    login = client.post("/api/auth/login", json={
        "email": "created.shop@example.com", "password": "InitialShop!Pass2026",
    })
    assert login.status_code == 200
    shop_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    analyzed = client.post("/api/analyze/extension", headers=shop_headers, json={
        "product_title": "Ao thun test admin",
        "source_url": "https://shopee.vn/product/1/2",
        "marketplace_rating": 4.8,
        "marketplace_rating_count": "2,1k",
        "reviews": [{"rating": 1, "comment": "Dong goi bi rach vo hop, vai mong hon mo ta."}],
    })
    assert analyzed.status_code == 200
    assert analyzed.json()["marketplace_rating"] == 4.8
    assert analyzed.json()["marketplace_rating_count"] == "2,1k"
    session_id = analyzed.json()["session_id"]

    # 2. Admin inspects full shop detail (reports, orders, active sessions)
    detail = owner.get(f"{USERS}/{uid}/detail")
    assert detail.status_code == 200
    body = detail.json()
    assert body["user"]["active_sessions"] >= 1
    assert len(body["reports"]) == 1 and body["reports"][0]["session_id"] == session_id

    # 3. Admin deletes a specific report belonging to the shop
    assert owner.delete(f"{USERS}/{uid}/reports/{session_id}").status_code == 200
    assert len(owner.get(f"{USERS}/{uid}/detail").json()["reports"]) == 0

    # 4. Admin force-revokes sessions -> old token immediately stops working
    revoked = owner.post(f"{USERS}/{uid}/revoke-sessions")
    assert revoked.status_code == 200 and revoked.json()["revoked_sessions"] >= 1
    assert client.get("/api/auth/me", headers=shop_headers).status_code == 401

    # 5. Admin resets shop password -> old password fails, new password works
    reset = owner.post(f"{USERS}/{uid}/reset-password", json={"new_password": "BrandNew!Shop9876"})
    assert reset.status_code == 200
    assert client.post("/api/auth/login", json={
        "email": "created.shop@example.com", "password": "InitialShop!Pass2026",
    }).status_code == 401
    assert client.post("/api/auth/login", json={
        "email": "created.shop@example.com", "password": "BrandNew!Shop9876",
    }).status_code == 200

    # 6. Admin cannot delete self or a shop with approved paid orders
    owner_id = owner.get("/api/auth/me").json()["id"]
    assert owner.delete(f"{USERS}/{owner_id}").status_code == 409

    # Shop without approved orders CAN be deleted permanently
    assert owner.delete(f"{USERS}/{uid}").status_code == 200
    assert owner.get(f"{USERS}/{uid}/detail").status_code == 404

    # Shop with approved order is protected (returns 409) to preserve accounting records
    owner.post(SETTINGS_URL, json=SETTINGS).raise_for_status()
    paid_order = client.post(ORDERS, json=PRO)
    assert paid_order.status_code == 201
    code = paid_order.json()["order_code"]
    assert owner.post(f"{RECONCILE}/{code}", json={
        "action": "approve", "confirmed_amount_vnd": 149000, "transaction_ref": "ACC-KEEP-01",
    }).status_code == 200
    paid_uid = client.get("/api/auth/me").json()["id"]
    assert owner.delete(f"{USERS}/{paid_uid}").status_code == 409

    # 7. Admin detail view MUST succeed (HTTP 200) for a shop with approved billing orders and expose transaction_ref
    paid_detail = owner.get(f"{USERS}/{paid_uid}/detail")
    assert paid_detail.status_code == 200
    paid_orders = paid_detail.json()["orders"]
    assert len(paid_orders) == 1 and paid_orders[0]["transaction_ref"] == "ACC-KEEP-01"

    # 8. Extending a paid Pro shop with a same-plan giftcode preserves MRR; Business giftcode cannot wipe paid Pro
    assert owner.post("/api/admin/promos", json={
        "code": "EXTPRO7", "kind": "gift_plan", "target_plan": "pro", "duration_days": 7, "max_uses": 5,
    }).status_code == 201
    assert owner.post("/api/admin/promos", json={
        "code": "SHORTBIZ3", "kind": "gift_plan", "target_plan": "business", "duration_days": 3, "max_uses": 5,
    }).status_code == 201
    assert client.post("/api/billing/redeem-code", json={"code": "SHORTBIZ3"}).status_code == 409
    assert client.post("/api/billing/redeem-code", json={"code": "EXTPRO7"}).status_code == 200
    stats_after_bonus = owner.get(OVERVIEW).json()
    assert stats_after_bonus["active_paid_users"] == 1
    assert stats_after_bonus["estimated_mrr_vnd"] == 149000
