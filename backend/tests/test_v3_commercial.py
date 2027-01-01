"""v3.0 commercialization test suite: Credit Pack, smart quota/refund, Admin idempotency,
gift_credits promos, legacy SQLite migration, and Public Share links with cross-tenant isolation.
"""

from concurrent.futures import ThreadPoolExecutor
import sqlite3
from threading import Barrier
import time
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app import ai_service, limits, storage
from app.main import app

OWNER = {"email": "owner-v3@example.com", "password": "VaultAdmin!Key2026"}
SETTINGS = {
    "payments_enabled": True,
    "bank_id": "MB",
    "account_no": "0988112233",
    "account_name": "NGUYEN VAN TEST",
    "pro_price_vnd": 199000,
    "business_price_vnd": 499000,
    "credit_pack_price_vnd": 99000,
}
REVIEW = "Vải mỏng dễ xù lông, giặt một lần đã bai cổ áo."
LISTING = {"product_title": "Áo thun cotton 250GSM", "current_description": "Áo đẹp giá rẻ"}
SAMPLE_VISION = {"sample_case": "packaging_crush"}


@pytest.fixture
def owner(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "offline-v3-tests-only")
    monkeypatch.setenv("GEMINI_DAILY_CALL_LIMIT", "500")
    with TestClient(app) as api:
        signup = api.post("/api/auth/register", json=OWNER)
        assert signup.status_code == 201
        monkeypatch.setenv("ADMIN_USER_ID", signup.json()["user"]["id"])
        login = api.post("/api/auth/login", json=OWNER).json()
        assert login["user"]["role"] == "admin"
        api.headers["Authorization"] = "Bearer " + login["access_token"]
        yield api


@pytest.fixture
def other():
    with TestClient(app) as api:
        signup = api.post(
            "/api/auth/register",
            json={"email": "other-v3@example.com", "password": "SecondVault!Key2026"},
        )
        assert signup.status_code == 201
        api.headers["Authorization"] = "Bearer " + signup.json()["access_token"]
        yield api


@pytest.fixture
def live(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "offline-v3-tests-only")
    calls = {}
    for name in (
        "classify_batch",
        "generate_action_report",
        "rewrite_listing",
        "analyze_vision",
        "generate_market_playbook",
    ):
        demo = getattr(ai_service, name + "_demo")
        calls[name] = Mock(side_effect=lambda *args, fn=demo: fn(*args[:-2]))
        monkeypatch.setattr(ai_service, name + "_gemini", calls[name])
    return calls


def _quota(api):
    res = api.get("/api/quota")
    assert res.status_code == 200
    return res.json()


def _create_session(api, title="Áo thun Cotton 250GSM", sku_tag="own_shop"):
    res = api.post(
        "/api/analyze/extension",
        json={
            "product_title": title,
            "source_url": "https://shopee.vn/ao-thun-250gsm-i.111.222",
            "reviews": [
                {
                    "author": "khach_bi_mat_01",
                    "rating": 1,
                    "variant": "Đen, L",
                    "comment": "Vải mỏng dễ xù lông sau lần giặt đầu tiên, hộp móp méo.",
                },
                {
                    "author": "khach_bi_mat_02",
                    "rating": 2,
                    "variant": "Trắng, M",
                    "comment": "Bảng size bị lệch, mặc bị rộng tay áo nhiều quá.",
                },
                {
                    "author": "khach_bi_mat_03",
                    "rating": 5,
                    "variant": "Đen, M",
                    "comment": "Giao hàng nhanh, nhân viên tư vấn nhiệt tình.",
                },
            ],
        },
    )
    assert res.status_code == 200, res.text
    sid = res.json()["session_id"]
    if sku_tag:
        assert api.post(f"/api/sessions/{sid}/tag", json={"sku_tag": sku_tag}).status_code == 200
    return sid


# ---------------------------------------------------------------------------
# 1. Credit Pack Orders, Admin Idempotency, Direct Grant & Giftcode Credits
# ---------------------------------------------------------------------------

def test_credit_pack_order_idempotent_approval_and_accounting(client, owner):
    assert owner.post("/api/admin/billing-settings", json=SETTINGS).status_code == 200

    # Wrong quote rejected
    bad_quote = client.post(
        "/api/billing/orders",
        json={"target_plan": "credit_pack", "months": 1, "expected_amount_vnd": 50000},
    )
    assert bad_quote.status_code == 409

    # Create 1 Credit Pack order (99,000 VND / 30 credits / 180 days)
    created = client.post(
        "/api/billing/orders",
        json={"target_plan": "credit_pack", "months": 1, "expected_amount_vnd": 99000},
    )
    assert created.status_code == 201, created.text
    order = created.json()
    assert order["target_plan"] == "credit_pack"
    assert order["amount_vnd"] == 99000
    assert order["credits_granted"] == 30

    # Parallel Admin approvals with same transaction_ref MUST be idempotent (never double-grant)
    barrier = Barrier(4)
    approval = {
        "action": "approve",
        "confirmed_amount_vnd": 99000,
        "transaction_ref": "FT2026CREDIT01",
    }

    def approve_once(_):
        barrier.wait(timeout=10)
        return owner.post(f"/api/admin/orders/{order['order_code']}", json=approval).status_code

    before = int(time.time())
    with ThreadPoolExecutor(max_workers=4) as pool:
        codes = list(pool.map(approve_once, range(4)))
    assert codes == [200, 200, 200, 200]

    # Verify exact 30 credits granted (~180 days) and Pro-tier max_reviews unlocked
    q = _quota(client)
    assert q["plan"] == "free"
    assert q["credit_balance"] == 30
    assert before + 179 * 86400 <= q["credit_expires_at"] <= int(time.time()) + 181 * 86400
    assert q["max_reviews"] == 140

    # Accounting: counted in approved_revenue_vnd & credit_pack_revenue_vnd, NOT in MRR
    stats = owner.get("/api/admin/overview").json()
    assert stats["approved_revenue_vnd"] == 99000
    assert stats["credit_pack_revenue_vnd"] == 99000
    assert stats["credit_pack_users"] == 1
    assert stats["estimated_mrr_vnd"] == 0

    # Even an active Business shop CAN still purchase a Credit Pack with discount voucher
    uid = client.get("/api/auth/me").json()["id"]
    assert owner.post(f"/api/admin/users/{uid}", json={"plan": "business", "duration_days": 30}).status_code == 200
    assert owner.post(
        "/api/admin/promos",
        json={
            "code": "PACK20",
            "kind": "discount_pct",
            "target_plan": "credit_pack",
            "discount_pct": 20,
            "max_uses": 10,
            "valid_days": 30,
        },
    ).status_code == 201
    discounted = client.post(
        "/api/billing/orders",
        json={
            "target_plan": "credit_pack",
            "months": 2,
            "expected_amount_vnd": 158400,
            "promo_code": "PACK20",
        },
    )
    assert discounted.status_code == 201, discounted.text
    order2 = discounted.json()
    assert order2["credits_granted"] == 60
    assert order2["discount_vnd"] == 39600
    assert owner.post(
        f"/api/admin/orders/{order2['order_code']}",
        json={"action": "approve", "confirmed_amount_vnd": 158400, "transaction_ref": "FT2026CREDIT02"},
    ).status_code == 200
    assert _quota(client)["credit_balance"] == 90


def test_admin_direct_credit_grant_and_gift_credits_promo(client, owner):
    uid = client.get("/api/auth/me").json()["id"]

    # Direct credit grant via Admin Console
    res = owner.post(f"/api/admin/users/{uid}", json={"add_credits": 15, "credit_days": 90})
    assert res.status_code == 200
    q1 = _quota(client)
    assert q1["credit_balance"] == 15

    # Giftcode tặng lượt lẻ (gift_credits)
    created = owner.post(
        "/api/admin/promos",
        json={
            "code": "TANG30LUOT",
            "kind": "gift_credits",
            "target_plan": "credit_pack",
            "credit_amount": 30,
            "duration_days": 180,
            "max_uses": 5,
            "valid_days": 30,
            "description": "Quà tặng mở bán v3.0",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["credit_amount"] == 30

    preview = client.post("/api/billing/preview-code", json={"code": "TANG30LUOT"})
    assert preview.status_code == 200
    assert preview.json()["kind"] == "gift_credits"
    assert preview.json()["credit_amount"] == 30

    redeem = client.post("/api/billing/redeem-code", json={"code": "TANG30LUOT"})
    assert redeem.status_code == 200, redeem.text
    body = redeem.json()
    assert body["kind"] == "gift_credits"
    assert body["credits_added"] == 30
    assert body["credit_balance"] == 45
    assert _quota(client)["credit_balance"] == 45

    # Re-redeeming same code by same shop MUST fail
    again = client.post("/api/billing/redeem-code", json={"code": "TANG30LUOT"})
    assert again.status_code == 409

    # Audit log captures direct credit grant
    audit = owner.get("/api/admin/audit").json()
    assert any(row["action"] == "Cập nhật shop" and "Lượt lẻ +15" in row["detail"] for row in audit)


# ---------------------------------------------------------------------------
# 2. Smart Quota Deduction, Expiry, Failure Refund & Concurrency Guard
# ---------------------------------------------------------------------------

def test_smart_deduction_daily_first_then_credit_and_expiry(client, owner, live):
    uid = client.get("/api/auth/me").json()["id"]
    assert owner.post(f"/api/admin/users/{uid}", json={"add_credits": 2, "credit_days": 180}).status_code == 200

    # Weekly Free analysis quota (3) spent first -> credit_balance stays 2
    for _ in range(3):
        r = client.post("/api/analyze/sync", data={"raw_text": REVIEW})
        assert r.status_code == 200 and r.json()["mode"] == "gemini_live"
    q_after_a = _quota(client)
    assert q_after_a["reset_period"] == "weekly"
    assert q_after_a["analysis"] == {"limit": 3, "used": 3, "remaining": 0}
    assert q_after_a["credit_balance"] == 2

    # 4th analysis automatically spends 1 credit -> balance becomes 1
    r4 = client.post("/api/analyze/sync", data={"raw_text": REVIEW})
    assert r4.status_code == 200 and r4.json()["mode"] == "gemini_live"
    assert _quota(client)["credit_balance"] == 1

    # Weekly Free tool quota (2) spent first -> credit_balance stays 1
    for _ in range(2):
        t = client.post("/api/listing/rewrite", json=LISTING)
        assert t.status_code == 200 and t.json()["mode"] == "gemini_live"
    assert _quota(client)["tools"] == {"limit": 2, "used": 2, "remaining": 0}
    assert _quota(client)["credit_balance"] == 1

    # 3rd tool spends the final credit -> balance becomes 0, max_reviews returns to 50
    t3_live = client.post("/api/vision/analyze", data=SAMPLE_VISION)
    assert t3_live.status_code == 200 and t3_live.json()["mode"] == "gemini_live"
    q_zero = _quota(client)
    assert q_zero["credit_balance"] == 0
    assert q_zero["max_reviews"] == 50

    # Next request falls back cleanly to demo_mock
    t4 = client.post("/api/listing/rewrite", json=LISTING)
    assert t4.status_code == 200 and t4.json()["mode"] == "demo_mock"

    # Expired credits MUST be ignored and never spent
    with storage._connect() as db:
        db.execute(
            "UPDATE users SET credit_balance=?, credit_expires_at=? WHERE id=?",
            (50, int(time.time()) - 10, uid),
        )
    q_exp = _quota(client)
    assert q_exp["credit_balance"] == 0 and q_exp["max_reviews"] == 50
    r_exp = client.post("/api/analyze/sync", data={"raw_text": REVIEW})
    assert r_exp.status_code == 200 and r_exp.json()["mode"] == "demo_mock"


def test_failed_ai_never_deducts_credit_balance(client, owner, live):
    uid = client.get("/api/auth/me").json()["id"]
    assert owner.post(f"/api/admin/users/{uid}", json={"add_credits": 3, "credit_days": 180}).status_code == 200

    # Exhaust weekly Free analysis (3) & weekly tool (2) first
    for _ in range(3):
        assert client.post("/api/analyze/sync", data={"raw_text": REVIEW}).json()["mode"] == "gemini_live"
    for _ in range(2):
        assert client.post("/api/listing/rewrite", json=LISTING).json()["mode"] == "gemini_live"
    assert _quota(client)["credit_balance"] == 3

    # Failing analysis while spending credit MUST refund credit_balance back to 3
    live["classify_batch"].side_effect = RuntimeError("upstream timeout")
    failed_analysis = client.post("/api/analyze/sync", data={"raw_text": REVIEW}).json()
    assert failed_analysis["mode"] == "demo_mock"
    assert _quota(client)["credit_balance"] == 3

    # Failing listing rewrite while spending credit MUST refund credit_balance back to 3
    live["rewrite_listing"].side_effect = RuntimeError("upstream timeout")
    failed_tool = client.post("/api/listing/rewrite", json=LISTING).json()
    assert failed_tool["mode"] == "demo_mock"
    assert _quota(client)["credit_balance"] == 3


def test_concurrent_credit_spend_never_goes_negative(client, owner, live):
    uid = client.get("/api/auth/me").json()["id"]
    assert owner.post(f"/api/admin/users/{uid}", json={"add_credits": 2, "credit_days": 180}).status_code == 200
    # Exhaust 2 weekly Free tool slots first
    for _ in range(2):
        assert client.post("/api/listing/rewrite", json=LISTING).json()["mode"] == "gemini_live"
    assert _quota(client)["tools"]["remaining"] == 0
    assert _quota(client)["credit_balance"] == 2

    barrier = Barrier(6)

    def race(_):
        barrier.wait(timeout=10)
        res = client.post("/api/listing/rewrite", json=LISTING)
        assert res.status_code == 200
        return res.json()["mode"]

    with ThreadPoolExecutor(max_workers=6) as pool:
        modes = list(pool.map(race, range(6)))

    assert modes.count("gemini_live") == 2
    assert modes.count("demo_mock") == 4
    assert _quota(client)["credit_balance"] == 0


def test_legacy_sqlite_check_constraints_migrated_for_v3(tmp_path, monkeypatch):
    """Existing v2 SQLite DBs had strict CHECK constraints on billing_orders & promo_codes.
    Verify storage.init_db() upgrades them transparently without losing rows."""
    monkeypatch.setenv("DATABASE_URL", "")
    db_file = tmp_path / "legacy_v2.db"
    monkeypatch.setenv("REVIEWPULSE_DB_PATH", str(db_file))
    with sqlite3.connect(db_file) as db:
        db.executescript(
            """
            CREATE TABLE users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE billing_orders (
                order_code TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                user_email TEXT NOT NULL DEFAULT '',
                target_plan TEXT NOT NULL CHECK (target_plan IN ('pro', 'business')),
                amount_vnd INTEGER NOT NULL CHECK (amount_vnd > 0),
                months INTEGER NOT NULL DEFAULT 1 CHECK (months BETWEEN 1 AND 12),
                status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
                created_at TEXT NOT NULL,
                processed_at TEXT NOT NULL DEFAULT '',
                processed_by TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                bank_id TEXT NOT NULL DEFAULT '',
                account_no TEXT NOT NULL DEFAULT '',
                account_name TEXT NOT NULL DEFAULT '',
                transaction_ref TEXT UNIQUE,
                promo_code TEXT NOT NULL DEFAULT '',
                discount_vnd INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE promo_codes (
                code TEXT PRIMARY KEY,
                kind TEXT NOT NULL CHECK (kind IN ('gift_plan', 'discount_pct')),
                target_plan TEXT NOT NULL CHECK (target_plan IN ('pro', 'business', 'any')),
                duration_days INTEGER NOT NULL DEFAULT 7,
                discount_pct INTEGER NOT NULL DEFAULT 0,
                max_uses INTEGER NOT NULL DEFAULT 50,
                used_count INTEGER NOT NULL DEFAULT 0,
                expires_at INTEGER NOT NULL DEFAULT 0,
                is_active INTEGER NOT NULL DEFAULT 1,
                description TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u-legacy', 'legacy@example.com', 'hash', '2026-01-01T00:00:00+00:00');
            INSERT INTO billing_orders (order_code, user_id, user_email, target_plan, amount_vnd, months, status, created_at)
            VALUES ('RPLEG001', 'u-legacy', 'legacy@example.com', 'pro', 199000, 1, 'approved', '2026-01-02T00:00:00+00:00');
            """
        )

    storage.init_db()

    # Legacy row preserved AND new credit_pack / gift_credits inserts succeed
    with sqlite3.connect(db_file) as db:
        assert db.execute("SELECT COUNT(*) FROM billing_orders WHERE order_code='RPLEG001'").fetchone()[0] == 1
        db.execute(
            """INSERT INTO billing_orders
               (order_code, user_id, target_plan, amount_vnd, months, credits_granted, status, created_at)
               VALUES ('RPNEW001', 'u-legacy', 'credit_pack', 99000, 1, 30, 'pending', '2026-12-01T00:00:00+00:00')"""
        )
        db.execute(
            """INSERT INTO promo_codes
               (code, kind, target_plan, duration_days, credit_amount, discount_pct, created_at)
               VALUES ('LEGCREDIT', 'gift_credits', 'credit_pack', 180, 30, 0, '2026-12-01T00:00:00+00:00')"""
        )


# ---------------------------------------------------------------------------
# 3. Public Share Links (/share/<token>), Sanitization & Anti-IDOR Isolation
# ---------------------------------------------------------------------------

def test_public_share_session_lifecycle_privacy_and_idor(client, other, owner, live):
    # Configure private Telegram secrets on Shop A to ensure zero leakage
    client.post(
        "/api/alerts/config",
        json={
            "enabled": True,
            "channel": "telegram",
            "telegram_bot_token": "999999:SUPER_SECRET_TG_TOKEN",
            "telegram_chat_id": "-10099887766",
            "webhook_url": "https://hooks.internal.example/secret-path",
        },
    )
    sid_main = _create_session(client, title="Sản phẩm công khai Alpha", sku_tag="own_shop")
    _create_session(client, title="Báo cáo bí mật khác của Shop Alpha")
    owner_uid = client.get("/api/auth/me").json()["id"]

    # Initially not shared
    st0 = client.get(f"/api/shares/session/{sid_main}")
    assert st0.status_code == 200 and st0.json()["shared"] is False

    # Shop B (stranger) CANNOT inspect, create, or delete share for Shop A's session
    assert other.get(f"/api/shares/session/{sid_main}").status_code == 404
    assert other.post(f"/api/shares/session/{sid_main}", json={}).status_code == 404
    assert other.delete(f"/api/shares/session/{sid_main}").status_code == 404

    # Shop A enables share link
    enabled = client.post(f"/api/shares/session/{sid_main}", json={"regenerate": False})
    assert enabled.status_code == 200, enabled.text
    share_data = enabled.json()
    assert share_data["shared"] is True
    token = share_data["share_token"]
    assert token.startswith("rp_") and share_data["share_path"] == f"/share/{token}"

    # Unauthenticated visitor opens /api/public/share/{token}
    with TestClient(app) as anon:
        pub = anon.get(f"/api/public/share/{token}")
        assert pub.status_code == 200, pub.text
        assert pub.headers.get("cache-control") == "no-store"
        body = pub.json()
        assert body["kind"] == "session"
        assert body["is_demo"] is False
        assert body["view_count"] == 1
        assert body["session_report"]["product_title"] == "Sản phẩm công khai Alpha"
        assert len(body["session_report"]["pain_points"]) > 0
        assert len(body["session_report"]["reviews"]) > 0

        # Strict privacy sanitization check: ZERO shop PII or internal metadata leaked
        raw = pub.text
        for forbidden in (
            "shop@example.com",
            owner_uid,
            sid_main,
            "own_shop",
            "khach_bi_mat_01",
            "SUPER_SECRET_TG_TOKEN",
            "-10099887766",
            "hooks.internal.example",
            "Báo cáo bí mật khác của Shop Alpha",
        ):
            assert forbidden not in raw, f"Sensitive data leaked in public share: {forbidden}"

        # Second visit increments view_count
        pub2 = anon.get(f"/api/public/share/{token}")
        assert pub2.status_code == 200 and pub2.json()["view_count"] == 2

    # Regenerating rotates token and immediately invalidates old token
    rotated = client.post(f"/api/shares/session/{sid_main}", json={"regenerate": True})
    assert rotated.status_code == 200
    new_token = rotated.json()["share_token"]
    assert new_token != token
    with TestClient(app) as anon:
        assert anon.get(f"/api/public/share/{token}").status_code == 404
        assert anon.get(f"/api/public/share/{new_token}").status_code == 200

    # Shop B still cannot revoke Shop A's share, but Admin CAN revoke it
    assert other.delete(f"/api/shares/session/{sid_main}").status_code == 404
    revoked_by_admin = owner.delete(f"/api/shares/session/{sid_main}")
    assert revoked_by_admin.status_code == 200 and revoked_by_admin.json()["shared"] is False
    with TestClient(app) as anon:
        assert anon.get(f"/api/public/share/{new_token}").status_code == 404

    # Re-enable and verify deleting the session cascades to remove public share
    re_enabled = client.post(f"/api/shares/session/{sid_main}", json={}).json()
    assert client.delete(f"/api/sessions/{sid_main}").status_code == 200
    with TestClient(app) as anon:
        assert anon.get(f"/api/public/share/{re_enabled['share_token']}").status_code == 404


def test_public_share_market_report_and_demo_showcase(client, other):
    # Built-in /api/public/demo and showcase slug both work anonymously without login
    with TestClient(app) as anon:
        for path in ("/api/public/demo", "/api/public/share/mau-soi-3-doi-thu", "/api/public/share/demo"):
            demo = anon.get(path)
            assert demo.status_code == 200, path
            assert demo.headers.get("cache-control") == "no-store"
            demo_body = demo.json()
            assert demo_body["is_demo"] is True and demo_body["kind"] == "market"
            assert demo_body["market_report"]["competitor_count"] == 3
            demo_pb = demo_body["market_report"]["playbook"]
            assert len(demo_pb["shopee_cover_angles"]) == 4
            assert all(a["slide_slot"] and a["designer_brief"] for a in demo_pb["shopee_cover_angles"])
            assert len(demo_pb["tiktok_video_hooks"]) == 3
            assert all(h["on_screen_text"] and h["cta_line"] and h["compliance_note"] for h in demo_pb["tiktok_video_hooks"])
            assert len(demo_pb["root_cause_clusters"]) >= 4
            assert len(demo_pb["live_objection_battlecard"]) >= 4
            assert len(demo_pb["execution_roadmap"]) >= 3
            assert len(demo_pb["product_sourcing_checklist"]) >= 3
        assert anon.get("/api/public/share/invalid token!").status_code == 404

    # Real 3-competitor Market Research report -> persist -> share -> verify -> revoke
    sids = [
        _create_session(client, title="Đối thủ 1 - Bình giữ nhiệt"),
        _create_session(client, title="Đối thủ 2 - Bình giữ nhiệt"),
        _create_session(client, title="Đối thủ 3 - Bình giữ nhiệt"),
    ]
    market_res = client.post(
        "/api/market/analyze",
        json={
            "session_ids": sids,
            "niche_name": "Bình giữ nhiệt Inox 304",
            "target_channel": "Cả hai sàn",
        },
    )
    assert market_res.status_code == 200, market_res.text
    market_pb = market_res.json()["playbook"]
    assert len(market_pb["root_cause_clusters"]) >= 1
    assert len(market_pb["live_objection_battlecard"]) >= 1
    assert len(market_pb["execution_roadmap"]) >= 3
    assert all(a["slide_slot"] and a["designer_brief"] for a in market_pb["shopee_cover_angles"])
    assert all(h["on_screen_text"] and h["cta_line"] and h["compliance_note"] for h in market_pb["tiktok_video_hooks"])
    report_id = market_res.json()["report_id"]
    assert report_id

    # Cross-tenant IDOR check on market share
    assert other.get(f"/api/shares/market/{report_id}").status_code == 404
    assert other.post(f"/api/shares/market/{report_id}", json={}).status_code == 404
    assert other.delete(f"/api/shares/market/{report_id}").status_code == 404

    # Enable & fetch publicly without auth
    shared = client.post(f"/api/shares/market/{report_id}", json={}).json()
    assert shared["shared"] is True and shared["kind"] == "market"
    owner_uid = client.get("/api/auth/me").json()["id"]

    with TestClient(app) as anon:
        pub = anon.get(f"/api/public/share/{shared['share_token']}")
        assert pub.status_code == 200, pub.text
        data = pub.json()
        assert data["kind"] == "market"
        assert data["market_report"]["niche_name"] == "Bình giữ nhiệt Inox 304"
        assert data["market_report"]["competitor_count"] == 3
        assert len(data["market_report"]["playbook"]["shopee_cover_angles"]) >= 1
        assert len(data["market_report"]["playbook"]["tiktok_video_hooks"]) >= 1
        for secret in ("shop@example.com", owner_uid, report_id, sids[0]):
            assert secret not in pub.text

    # Disable share -> anonymous visitor gets 404
    off = client.delete(f"/api/shares/market/{report_id}")
    assert off.status_code == 200 and off.json()["shared"] is False
    with TestClient(app) as anon:
        assert anon.get(f"/api/public/share/{shared['share_token']}").status_code == 404
