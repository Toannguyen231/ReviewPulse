"""End-to-end quota and rate checks. Substitute all four Gemini network calls."""

import json
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app import ai_service, limits, storage
from app.main import app

REVIEW = "Vải quá mỏng, chỉ bị bung hết."
LISTING = {"product_title": "Áo polo cotton", "current_description": "Áo đẹp giá rẻ"}
SAMPLE = {"sample_case": "packaging_crush"}
START = datetime(2026, 12, 19, 23, 59, 42, tzinfo=limits.VIETNAM)


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    def set_time(value):
        monkeypatch.setattr(limits, "_now", lambda: value)
    set_time(START)
    return set_time


@pytest.fixture
def live(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-offline-test-key")
    calls = {}
    for name in ("classify_batch", "generate_action_report", "rewrite_listing", "analyze_vision"):
        demo = getattr(ai_service, name + "_demo")
        calls[name] = Mock(side_effect=lambda *args, fn=demo: fn(*args[:-2]))
        monkeypatch.setattr(ai_service, name + "_gemini", calls[name])
    return calls


def quota(client):
    res = client.get("/api/quota")
    assert res.status_code == 200 and res.headers["cache-control"] == "no-store"
    return res.json()


def report(client, kind, raw=REVIEW):
    if kind == "extension":
        res = client.post("/api/analyze/extension", json={
            "reviews": [{"comment": line} for line in raw.splitlines()],
        })
    else:
        res = client.post("/api/analyze/" + kind, data={"raw_text": raw})
    assert res.status_code == 200
    if kind == "stream":
        return json.loads(res.text.splitlines()[-1])["data"]
    return res.json()


def test_reports_share_three_weekly_across_batches_endpoints_and_sessions(client, live):
    q0 = quota(client)
    assert q0["reset_period"] == "weekly"
    assert q0["analysis"] == {"limit": 3, "used": 0, "remaining": 3}
    batch = "\n".join(f"{REVIEW} Đơn {i}" for i in range(ai_service.BATCH_SIZE + 1))
    first = report(client, "sync", batch)
    assert first["mode"] == "gemini_live" and first["batch_count"] == 2
    assert quota(client)["analysis"]["remaining"] == 2
    assert client.delete("/api/sessions/" + first["session_id"]).status_code == 200
    assert report(client, "extension")["mode"] == "gemini_live"
    assert report(client, "sync")["mode"] == "gemini_live"

    login = client.post("/api/auth/login", json={
        "email": "shop@example.com", "password": "LocalTest!Pass2026",
    })
    client.headers["Authorization"] = "Bearer " + login.json()["access_token"]
    storage.init_db()
    for kind in ("stream", "sync", "extension"):
        result = report(client, kind)
        assert result["mode"] == "demo_mock" and "hết lượt" in result["mode_note"]
        assert result["kpis"]["valid_reviews"] == 1
    assert live["classify_batch"].call_count == 4
    assert live["generate_action_report"].call_count == 3
    assert quota(client)["analysis"] == {"limit": 3, "used": 3, "remaining": 0}
    assert quota(client)["tools"]["remaining"] == 2


def test_vision_listing_share_two_weekly_and_preserve_python_results(client, live):
    def vision():
        return client.post("/api/vision/analyze", data=SAMPLE).json()

    def listing():
        return client.post("/api/listing/rewrite", json=LISTING).json()

    assert vision()["mode"] == "gemini_live"
    assert listing()["mode"] == "gemini_live"
    assert quota(client)["tools"] == {"limit": 2, "used": 2, "remaining": 0}
    a, b = vision(), listing()
    for result in (a, b):
        assert result["mode"] == "demo_mock" and "hết lượt" in result["mode_note"]
    assert sum(a["defect_counts"].values()) == len(a["findings"]) > 0
    assert b["rewrite"]["after_score"] > b["rewrite"]["before_score"]
    assert live["analyze_vision"].call_count == 1
    assert live["rewrite_listing"].call_count == 1
    assert report(client, "sync")["mode"] == "gemini_live"


def test_independent_shops_weekly_free_monday_reset_and_daily_pro_midnight(client, live, clock):
    sid = report(client, "sync")["session_id"]
    client.post("/api/listing/rewrite", json=LISTING)
    with TestClient(app) as other:
        token = other.post("/api/auth/register", json={
            "email": "other@example.com", "password": "GammaVault!Key2026",
        }).json()["access_token"]
        other.headers["Authorization"] = "Bearer " + token
        assert other.post("/api/listing/rewrite", json={"session_id": sid}).status_code == 404
        assert quota(other)["analysis"]["remaining"] == 3
        assert quota(other)["tools"]["remaining"] == 2
        assert quota(other)["reset_period"] == "weekly"

        # Upgrade `other` to Pro -> switches immediately to daily reset at 00:00 UTC+7
        other_id = other.get("/api/auth/me").json()["id"]
        with storage._connect() as db:
            db.execute("UPDATE users SET plan='pro', plan_expires_at=? WHERE id=?", (int(START.timestamp()) + 86400 * 30, other_id))
        assert report(other, "sync")["mode"] == "gemini_live"
        q_pro = quota(other)
        assert q_pro["reset_period"] == "daily"
        assert q_pro["resets_at"] == "2026-12-20T00:00:00+07:00"
        assert q_pro["analysis"] == {"limit": 12, "used": 1, "remaining": 11}

        # START is Sat 2026-12-19 23:59:42+07:00; +18s is Sun 00:00 -> Pro resets, Free does NOT
        used = quota(client)
        assert used["analysis"]["remaining"] == 2 and used["tools"]["remaining"] == 1
        assert used["reset_period"] == "weekly"
        assert used["resets_at"] == "2026-12-21T00:00:00+07:00"

        clock(START + timedelta(seconds=18))
        assert quota(other)["analysis"]["remaining"] == 12
        assert quota(client)["analysis"]["remaining"] == 2
        assert quota(client)["tools"]["remaining"] == 1

        # Advance to Monday 2026-12-21 00:00:00+07:00 -> Free weekly quota resets cleanly
        clock(START + timedelta(days=1, seconds=18))
        assert quota(client)["analysis"]["remaining"] == 3
        assert quota(client)["tools"]["remaining"] == 2
        assert report(client, "extension")["mode"] == "gemini_live"
        assert quota(client)["analysis"]["remaining"] == 2


def test_missing_key_or_invalid_request_is_free(client, monkeypatch):
    before = quota(client)
    assert report(client, "sync")["mode"] == "demo_mock"
    assert client.post("/api/listing/rewrite", json=LISTING).json()["mode"] == "demo_mock"
    assert client.post("/api/vision/analyze", data=SAMPLE).json()["mode"] == "demo_mock"
    monkeypatch.setenv("GEMINI_API_KEY", "fake-offline-test-key")
    assert client.post("/api/analyze/sync", data={"raw_text": "ok"}).status_code == 400
    stream = client.post("/api/analyze/stream", data={"raw_text": "ok"})
    assert json.loads(stream.text.splitlines()[-1])["type"] == "error"
    assert client.post("/api/vision/analyze").status_code == 400
    assert client.post("/api/listing/rewrite", json={"target_platform": "unknown"}).status_code == 422
    assert before["gemini_available"] is False
    assert quota(client) == {**before, "gemini_available": True}


def test_oversized_analysis_samples_rows_while_tools_keep_their_input_limits(client, live, monkeypatch):
    monkeypatch.setattr(limits, "MAX_LIVE_REVIEWS", 1)
    monkeypatch.setattr(limits, "MAX_LIVE_CHARS", 100)
    res = report(client, "extension", REVIEW + "\nGói hàng bị móp méo quá nhiều.")
    assert res["mode"] == "gemini_live" and res["kpis"]["valid_reviews"] == 2
    assert len(res["reviews"]) == 2 and res["gemini_reviews"] == 1
    res = client.post("/api/vision/analyze", data={**SAMPLE, "review_comments": REVIEW * 10})
    assert res.json()["mode"] == "demo_mock"
    assert client.post("/api/listing/rewrite", json={**LISTING, "product_title": REVIEW * 10}).json()["mode"] == "demo_mock"
    assert not live["analyze_vision"].called and not live["rewrite_listing"].called
    assert quota(client)["analysis"]["used"] == 1 and quota(client)["tools"]["used"] == 0


def test_failed_attempt_stops_remaining_gemini_calls_and_refunds_slot(client, live):
    live["classify_batch"].side_effect = RuntimeError("sensitive provider details")
    batch = "\n".join(f"{REVIEW} Đơn {i}" for i in range(ai_service.BATCH_SIZE + 1))
    res = report(client, "sync", batch)
    assert res["mode"] == "demo_mock" and "sensitive" not in res["mode_note"]
    assert live["classify_batch"].call_count == 1
    assert not live["generate_action_report"].called
    assert quota(client)["analysis"]["used"] == 0
    live["analyze_vision"].side_effect = RuntimeError("offline")
    assert client.post("/api/vision/analyze", data=SAMPLE).json()["mode"] == "demo_mock"
    assert quota(client)["tools"]["used"] == 0


def test_concurrent_requests_cannot_spend_the_same_allowance(client, live):
    barrier = Barrier(6)

    def request(i):
        barrier.wait(timeout=10)
        if i % 2:
            res = client.post("/api/listing/rewrite", json=LISTING)
        else:
            res = client.post("/api/vision/analyze", data=SAMPLE)
        assert res.status_code == 200
        return res.json()["mode"]

    with ThreadPoolExecutor(max_workers=6) as pool:
        modes = list(pool.map(request, range(6)))
    assert modes.count("gemini_live") == 2 and modes.count("demo_mock") == 4
    assert live["rewrite_listing"].call_count + live["analyze_vision"].call_count == 2
    assert quota(client)["tools"]["remaining"] == 0


def test_ip_limit_across_shops_ignores_untrusted_headers(client, live, monkeypatch, clock):
    monkeypatch.setattr(limits, "AI_PER_IP", 1)
    assert report(client, "extension")["mode"] == "gemini_live"
    with TestClient(app) as other:
        token = other.post("/api/auth/register", json={
            "email": "shop2@example.com", "password": "GammaVault!Key2026",
        }).json()["access_token"]
        other.headers["Authorization"] = "Bearer " + token
        blocked = other.post("/api/listing/rewrite", json=LISTING, headers={
            "X-Forwarded-For": "192.0.2.1", "X-Real-IP": "192.0.2.1",
        })
        assert blocked.status_code == 429 and blocked.headers["retry-after"] == "18"
        assert not live["rewrite_listing"].called and quota(other)["tools"]["used"] == 0
        clock(START + timedelta(seconds=18))
        assert other.post("/api/listing/rewrite", json=LISTING).status_code == 200


def test_user_limit_across_ips_including_demo(client, monkeypatch):
    monkeypatch.setattr(limits, "AI_PER_SHOP", 1)
    assert report(client, "sync")["mode"] == "demo_mock"
    with TestClient(app, client=("192.0.2.2", 42000)) as second_device:
        second_device.headers["Authorization"] = client.headers["Authorization"]
        blocked = second_device.post("/api/vision/analyze", data=SAMPLE)
        assert blocked.status_code == 429 and blocked.headers["retry-after"] == "18"
        assert quota(second_device)["analysis"]["used"] == 0


def test_auth_has_separate_ip_limits(client, monkeypatch):
    monkeypatch.setattr(limits, "AUTH_PER_IP", {"/api/auth/register": 1, "/api/auth/login": 1})
    for path in ("/api/auth/register", "/api/auth/login"):
        if path.endswith("login"):
            assert client.post(path, json={}).status_code == 422
        blocked = client.post(path, json={})
        assert blocked.status_code == 429 and blocked.headers["retry-after"] == "18"
    assert report(client, "sync")["mode"] == "demo_mock"


def test_pilot_capacity_and_owner_budget_ceiling(client, monkeypatch):
    # Default project ceiling (1500 calls/day) supports the first ~50 customers while capping worst-case spend.
    assert limits.project_limit() == 1500
    monkeypatch.setenv("GEMINI_DAILY_CALL_LIMIT", "500")
    monkeypatch.setattr(storage, "runtime_gemini_limit_override", lambda: 1500)
    assert limits.project_limit() == 500
    for plan, expected in (("free", 11), ("pro", 68), ("business", 190)):
        cap = limits.plan_limits(plan)
        batches = (cap["max_reviews"] + ai_service.BATCH_SIZE - 1) // ai_service.BATCH_SIZE
        assert cap["analysis"] * (1 + batches) + cap["tools"] == expected


@pytest.mark.parametrize("kind", ["sync", "stream"])
def test_sample_preserves_every_row_in_uploaded_reports(client, live, monkeypatch, kind):
    monkeypatch.setattr(limits, "MAX_LIVE_REVIEWS", 2)
    result = report(client, kind, "\n".join(f"{REVIEW} Đơn {i}" for i in range(9)))
    assert result["gemini_reviews"] == 2 and len(result["reviews"]) == 9
    assert sum(item["count"] for item in result["sentiments"]) == 9


@pytest.mark.parametrize(("plan", "expected"), [("free", 50), ("pro", 140), ("business", 210)])
def test_large_collection_counts_all_rows_and_only_transmits_the_plan_sample(client, live, plan, expected):
    shop_id = client.get("/api/auth/me").json()["id"]
    with storage._connect() as db:
        db.execute("UPDATE users SET plan=?, plan_expires_at=? WHERE id=?", (plan, int(time.time()) + 86400, shop_id))
    collection = {
        "collection_id": "00000000-0000-4000-8000-000000000001", "collection_mode": "all",
        "first_page": 1, "last_page": 400, "collection_filter": "Tất cả", "collection_finished": True,
        "reviews": [{"rating": i % 5 + 1, "comment": f"{REVIEW} Đơn {i}"} for i in range(4000)],
    }
    response = client.post("/api/analyze/extension", json=collection)
    assert response.status_code == 200
    result = response.json()
    assert result["kpis"]["total_reviews"] == len(result["reviews"]) == 4000
    assert result["collection_finished"] is True and result["last_page"] == 400
    assert result["collection_filter"] == "Tất cả"
    assert result["rating_counts"] == {str(star): 800 for star in range(1, 6)}
    sent = [row for call in live["classify_batch"].call_args_list for row in call.args[0]]
    assert len(sent) == result["gemini_reviews"] == quota(client)["max_reviews"] == expected
    assert {r["rating"] for r in sent} == set(range(1, 6))
    context = live["generate_action_report"].call_args.args[0]
    assert context["total_reviews"] == 4000
    assert not any(p.get("sample_quotes") for p in context["pain_points"])
    assert not any(p.get("sample_quotes") or p.get("quotes") for p in context["praise_points"])
    # Retry after a lost response with exactly the same collection ID.
    replay = client.post("/api/analyze/extension", json=collection).json()
    assert replay["session_id"] == result["session_id"]
    assert live["generate_action_report"].call_count == quota(client)["analysis"]["used"] == 1
    assert client.get("/api/sessions/" + result["session_id"]).json()["gemini_reviews"] == expected

def test_overlapping_final_submit_reserves_one_report(client, live):
    from threading import Event

    started, release = Event(), Event()
    generate = live["generate_action_report"].side_effect

    def wait_for_second_request(*args):
        started.set()
        assert release.wait(10)
        return generate(*args)

    live["generate_action_report"].side_effect = wait_for_second_request
    payload = {"collection_id": "00000000-0000-4000-8000-000000000002", "reviews": [{"comment": REVIEW}]}
    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(client.post, "/api/analyze/extension", json=payload)
        try:
            assert started.wait(10)
            assert client.post("/api/analyze/extension", json=payload).status_code == 409
        finally:
            release.set()
        assert first.result().status_code == 200
    assert live["classify_batch"].call_count == quota(client)["analysis"]["used"] == 1
