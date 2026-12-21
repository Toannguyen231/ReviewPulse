"""Automated tests for ReviewPulse VN Hybrid AI pipeline & FastAPI endpoints."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_ROOT.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.aggregator import aggregate_results  # noqa: E402
from app.ai_service import _make_png_bytes, classify_batch_demo  # noqa: E402
from app.cleaner import filter_spam_reviews, parse_csv_path, parse_raw_text  # noqa: E402
from app.main import app  # noqa: E402


def test_sample_csv_has_exact_80_rows() -> None:
    rows = parse_csv_path(PROJECT_ROOT / "sample_shopee_reviews.csv")
    assert len(rows) == 80
    assert all("comment" in r and "review_id" in r for r in rows)


def test_spam_filter_and_python_counts() -> None:
    rows = parse_csv_path(PROJECT_ROOT / "sample_shopee_reviews.csv")
    valid, spam = filter_spam_reviews(rows)
    assert len(spam) >= 12
    assert len(valid) + len(spam) == 80

    classified = {item.review_id: item for item in classify_batch_demo(valid)}
    agg = aggregate_results(len(rows), valid, spam, classified)
    assert agg["kpis"]["total_reviews"] == 80
    assert agg["kpis"]["valid_reviews"] == len(valid)
    assert agg["kpis"]["spam_filtered_count"] == len(spam)
    assert sum(s["count"] for s in agg["sentiments"]) == len(valid)
    assert len(agg["pain_points"]) > 0
    assert len(agg["praise_points"]) > 0


def test_health_endpoint(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["sample_available"] is True


def test_analyze_sync_sample(client: TestClient) -> None:
    resp = client.post("/api/analyze/sync", data={"use_sample": "true"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["kpis"]["total_reviews"] == 80
    assert data["kpis"]["spam_filtered_count"] + data["kpis"]["valid_reviews"] == 80
    assert len(data["action_report"]["recommendations"]) >= 1
    assert len(data["reviews"]) == data["kpis"]["valid_reviews"]


def test_analyze_sync_uploaded_csv_and_raw_text(client: TestClient) -> None:
    csv_bytes = (
        "rating,comment\n"
        "1,Shop gói hàng quá ẩu rách túi bẩn áo\n"
        "5,Hình ảnh mang tính chất nhận xu\n"
        "5,Áo form đẹp vải mát sẽ ủng hộ tiếp\n"
    ).encode("utf-8")
    resp = client.post(
        "/api/analyze/sync",
        files={"file": ("test.csv", csv_bytes, "text/csv")},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["kpis"]["total_reviews"] == 3
    assert data["kpis"]["spam_filtered_count"] == 1
    assert data["kpis"]["valid_reviews"] == 2

    raw_text = "[1 sao] Giao hàng chậm quá 5 ngày mới tới\n[5 sao] Đóng gói rất kỹ càng thơm tho\nok"
    parsed = parse_raw_text(raw_text)
    assert len(parsed) == 3
    resp_text = client.post("/api/analyze/sync", data={"raw_text": raw_text})
    assert resp_text.status_code == 200
    assert resp_text.json()["kpis"]["spam_filtered_count"] == 1


def test_analyze_stream_ndjson_progress(client: TestClient) -> None:
    resp = client.post("/api/analyze/stream", data={"use_sample": "true"})
    assert resp.status_code == 200
    events = [json.loads(line) for line in resp.text.splitlines() if line.strip()]
    assert len(events) >= 4
    steps = [e.get("step") for e in events if e.get("type") == "progress"]
    assert "cleaning" in steps
    assert "batch" in steps
    assert "counting" in steps
    assert "report" in steps
    assert events[-1]["type"] == "result"
    assert events[-1]["data"]["kpis"]["total_reviews"] == 80


def test_extension_analyze_and_session_retrieval(client: TestClient) -> None:
    payload = {
        "product_title": "Áo Polo Nam Cá Sấu - Shop Đối Thủ",
        "source_url": "http://localhost:5173/mock-shop.html",
        "reviews": [
            {
                "rating": 1,
                "author": "khach_01",
                "variant": "Polo Đen - Size L",
                "created_at": "2026-12-01",
                "comment": "Áo form nhỏ hơn bảng size, mình 55kg lấy L vẫn chật vai.",
            },
            {
                "rating": 2,
                "author": "khach_02",
                "variant": "Polo Trắng - Size M",
                "created_at": "2026-12-02",
                "comment": "Shop gói hàng quá ẩu, bọc 1 lớp nilon rách túi bẩn áo.",
            },
            {
                "rating": 5,
                "author": "khach_03",
                "variant": "Polo Xanh - Size L",
                "created_at": "2026-12-03",
                "comment": "Hình ảnh mang tính chất nhận xu thôi ạ.",
            },
            {
                "rating": 5,
                "author": "khach_04",
                "variant": "Polo Đen - Size M",
                "created_at": "2026-12-04",
                "comment": "Vải dày dặn mát rượi, đứng form đẹp, giao hàng rất nhanh.",
            },
        ],
    }

    resp = client.post("/api/analyze/extension", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["session_id"] != ""
    assert data["product_title"] == payload["product_title"]
    assert data["source_url"] == payload["source_url"]
    assert data["kpis"]["total_reviews"] == 4
    assert data["kpis"]["spam_filtered_count"] == 1
    assert data["kpis"]["valid_reviews"] == 3

    sess_resp = client.get(f"/api/sessions/{data['session_id']}")
    assert sess_resp.status_code == 200
    assert sess_resp.json()["kpis"] == data["kpis"]

    missing_resp = client.get("/api/sessions/nonexistent")
    assert missing_resp.status_code == 404


def test_smart_coin_filter_keeps_long_substantive_review() -> None:
    sample_rows = [
        {
            "review_id": "C1",
            "rating": 5,
            "comment": "Hình ảnh mang tính chất nhận xu thôi ạ",
        },
        {
            "review_id": "C2",
            "rating": 5,
            "comment": "Hình ảnh mang tính chất nhận xu thôi nha mọi người, mình mới nhận chưa mở ra xem nhưng vẫn cho shop 5 sao trước ạ",
        },
        {
            "review_id": "C3",
            "rating": 5,
            "comment": "Hình ảnh mang tính chất nhận xu. Mua cho bố mặc nên chọn size to nhất, mặc thoáng mát rộng rãi, dùng suốt một buổi chiều mà chỉ mất 1/4 vạch pin, quạt êm.",
        },
    ]
    valid, spam = filter_spam_reviews(sample_rows)
    valid_ids = [r["review_id"] for r in valid]
    spam_ids = [r["review_id"] for r in spam]
    assert "C1" in spam_ids
    assert "C2" in spam_ids
    assert "C3" in valid_ids


def test_time_series_trends_on_sample(client: TestClient) -> None:
    resp = client.post("/api/analyze/sync", data={"use_sample": "true"})
    assert resp.status_code == 200
    data = resp.json()
    trends = data["trends"]
    assert trends["has_dates"] is True
    assert trends["parsed_date_count"] == data["kpis"]["valid_reviews"]
    assert len(trends["weekly"]) >= 5
    assert len(trends["monthly"]) == 2
    assert all("period" in pt and "negative_pct" in pt for pt in trends["weekly"])


def test_sqlite_persistence_and_session_list_delete(client: TestClient) -> None:
    resp = client.post("/api/analyze/sync", data={"use_sample": "true"})
    assert resp.status_code == 200
    sid = resp.json()["session_id"]
    assert sid != ""

    list_resp = client.get("/api/sessions")
    assert list_resp.status_code == 200
    listed_ids = [item["session_id"] for item in list_resp.json()]
    assert sid in listed_ids

    # A fresh client reads the stored report with the same authenticated account.
    with TestClient(app, headers={"Authorization": client.headers["Authorization"]}) as fresh:
        db_get = fresh.get(f"/api/sessions/{sid}")
    assert db_get.status_code == 200
    assert db_get.json()["session_id"] == sid
    assert db_get.json()["trends"]["has_dates"] is True

    del_resp = client.delete(f"/api/sessions/{sid}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True

    missing_after_delete = client.get(f"/api/sessions/{sid}")
    assert missing_after_delete.status_code == 404


def test_ai_listing_rewriter_endpoint(client: TestClient) -> None:
    resp = client.post(
        "/api/listing/rewrite",
        json={
            "product_title": "Áo Polo Nam Cotton Cá Sấu",
            "current_description": "Áo polo nam đẹp giá rẻ chất ổn.",
            "target_platform": "Shopee",
            "top_pain_points": ["Kích cỡ / Form dáng", "Đóng gói & Bảo quản"],
            "top_praise_points": ["Chất lượng sản phẩm"],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["mode"] == "demo_mock"
    rw = body["rewrite"]
    assert rw["after_score"] > rw["before_score"]
    assert len(rw["hook_bullets"]) >= 4
    assert len(rw["faq_items"]) >= 2
    assert rw["optimized_title"] != ""
    assert rw["full_description"] != ""


def test_vision_analyze_and_alert_simulation(client: TestClient) -> None:
    # 1. Sample defect case
    sample_resp = client.post(
        "/api/vision/analyze",
        data={"sample_case": "packaging_crush"},
    )
    assert sample_resp.status_code == 200
    s_data = sample_resp.json()
    assert len(s_data["findings"]) == 1
    assert sum(s_data["defect_counts"].values()) == len(s_data["findings"])

    # 2. Uploaded valid in-memory PNG bytes
    png_bytes = _make_png_bytes(32, 32, (220, 38, 38), (254, 226, 226))
    upload_resp = client.post(
        "/api/vision/analyze",
        files=[("files", ("bung_chi_co_ao.png", png_bytes, "image/png"))],
        data={"review_comments": "Bung đường chỉ cổ áo ngay lần đầu mặc"},
    )
    assert upload_resp.status_code == 200
    u_data = upload_resp.json()
    assert len(u_data["findings"]) == 1
    assert sum(u_data["defect_counts"].values()) == len(u_data["findings"])
    assert u_data["findings"][0]["detected_category"] == "Chất lượng sản phẩm"

    # 3. Alert config + dry-run simulation
    cfg_resp = client.post(
        "/api/alerts/config",
        json={
            "enabled": True,
            "channel": "telegram",
            "telegram_bot_token": "123456:SECRETTOKEN",
            "telegram_chat_id": "99887766",
            "webhook_url": "",
            "negative_pct_threshold": 20.0,
            "min_negative_reviews": 2,
        },
    )
    assert cfg_resp.status_code == 200
    assert cfg_resp.json()["has_telegram_token"] is True
    assert cfg_resp.json()["telegram_bot_token_masked"].startswith("***")

    test_resp = client.post("/api/alerts/test", json={"session_id": "", "dry_run": True})
    assert test_resp.status_code == 200
    t_data = test_resp.json()
    assert t_data["status"] == "simulated"
    assert "[CẢNH BÁO VOC]" in t_data["preview_message"]

    after_cfg = client.get("/api/alerts/config")
    assert after_cfg.status_code == 200
    assert len(after_cfg.json()["logs"]) >= 1
    assert after_cfg.json()["logs"][0]["status"] == "simulated"


def test_security_hardening_ssrf_headers_and_cleaner_accuracy(client: TestClient) -> None:
    from app.alerts import _validate_safe_webhook_url
    from app.cleaner import _find_column, _safe_rating, RATING_ALIASES, parse_raw_text

    # 1. API security headers present
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.headers.get("x-frame-options") == "DENY"
    assert health.headers.get("x-content-type-options") == "nosniff"
    assert health.headers.get("content-security-policy") == "default-src 'none'; frame-ancestors 'none'"

    # 2. SSRF blocks CGNAT, IPv4-mapped IPv6, custom ports, and URL credentials
    for bad_url in (
        "https://100.64.0.1/hook",
        "https://[::ffff:100.64.0.1]/hook",
        "https://127.0.0.1/hook",
        "https://user:pass@example.com/hook",
        "https://example.com:8443/hook",
        "http://example.com/hook",
    ):
        ok, _ = _validate_safe_webhook_url(bad_url)
        assert ok is False, f"Expected SSRF rejection for {bad_url}"

    # 3. Telegram path-injection token rejected on save
    bad_tg = client.post("/api/alerts/config", json={
        "enabled": True,
        "channel": "telegram",
        "telegram_bot_token": "123456:abc/../../getMe?x=1",
        "telegram_chat_id": "99887766",
    })
    assert bad_tg.status_code == 400

    # 4. Strict rating parsing & false-positive spam prevention
    assert _safe_rating("0.5") is None
    assert _safe_rating("10") is None
    assert _safe_rating("4.8") == 5
    assert _safe_rating("2 sao") == 2
    assert parse_raw_text("[0 sao] Sản phẩm tệ quá")[0]["rating"] is None
    assert _find_column(["địa điểm", "bình luận"], RATING_ALIASES) is None

    valid, spam = filter_spam_reviews([
        {"review_id": "FP1", "rating": 2, "comment": "Đánh giá nhận xét: áo bị bung chỉ ở vai khá nhiều"},
        {"review_id": "FP2", "rating": 2, "comment": "Giao chậm....."},
        {"review_id": "FP3", "rating": 1, "comment": "Chưa mặc thử nhưng đường may bung hết chỉ, vải mỏng tang"},
    ])
    assert [r["review_id"] for r in valid] == ["FP1", "FP2", "FP3"]
    assert spam == []


def test_glued_shopee_username_date_cleaning_and_multi_industry_ranking() -> None:
    from app.schemas import ClassifiedItem

    raw_rows = [
        {"review_id": "STUB1", "rating": 5, "created_at": "", "comment": "nancy12932025-07-18"},
        {"review_id": "STUB2", "rating": 1, "created_at": "", "comment": "71w338i_782025-08-15"},
        {"review_id": "STUB3", "rating": 5, "created_at": "", "comment": "phuongduc20012026-07-21"},
        {
            "review_id": "REAL1",
            "rating": 1,
            "created_at": "",
            "comment": "onnhdng2362025-07-09 09:33Hôi mùi cao su và bị trơn trượt, chất lượng rất tệ",
        },
        {
            "review_id": "REAL2",
            "rating": 2,
            "created_at": "",
            "comment": "n*****m2024-07-25 Đúng với mô tả: sai loại, nhắn tin dặn dò shop rồi mà vẫn giao sai",
        },
        {
            "review_id": "PROSE1",
            "rating": 2,
            "created_at": "",
            "comment": "Ngày 2025-07-18 đặt pin dự phòng nhưng sạc không vào và pin yếu tụt rất nhanh",
        },
    ]

    valid, spam = filter_spam_reviews(raw_rows)
    assert [s["review_id"] for s in spam] == ["STUB1", "STUB2", "STUB3"]
    assert all("chỉ chấm sao" in s["reason"] for s in spam)

    valid_by_id = {r["review_id"]: r for r in valid}
    assert set(valid_by_id.keys()) == {"REAL1", "REAL2", "PROSE1"}
    assert valid_by_id["REAL1"]["created_at"] == "2025-07-09"
    assert valid_by_id["REAL1"]["comment"].startswith("Hôi mùi cao su")
    assert valid_by_id["REAL2"]["created_at"] == "2024-07-25"
    assert valid_by_id["REAL2"]["comment"].startswith("Đúng với mô tả: sai loại")
    # Normal Vietnamese prose starting with "Ngày 2025-07-18" must NOT be stripped
    assert valid_by_id["PROSE1"]["comment"].startswith("Ngày 2025-07-18")

    # Multi-industry demo classification must map yoga mat / electronics defects accurately (not 'Khác')
    classified_demo = {item.review_id: item for item in classify_batch_demo(valid)}
    assert "Chất lượng sản phẩm" in classified_demo["REAL1"].categories
    assert "Chất lượng sản phẩm" in classified_demo["PROSE1"].categories
    assert "Khác" not in classified_demo["REAL2"].categories

    # Actionable pain points take precedence over 'Khác' for #1 Pain Point KPI
    synthetic_rows = [
        {"review_id": f"K{i}", "rating": 1, "comment": "Rất thất vọng về trải nghiệm mua này"}
        for i in range(4)
    ] + [
        {"review_id": "Q1", "rating": 1, "comment": "Thảm mùi hôi và trơn trượt quá"},
        {"review_id": "Q2", "rating": 1, "comment": "Thảm nhanh xẹp lún sau vài buổi tập"},
    ]
    synthetic_classified = {
        f"K{i}": ClassifiedItem(
            review_id=f"K{i}",
            sentiment="negative",
            categories=["Khác"],
            key_quote="Rất thất vọng",
            summary_point="Chê chung chung",
        )
        for i in range(4)
    }
    synthetic_classified["Q1"] = ClassifiedItem(
        review_id="Q1",
        sentiment="negative",
        categories=["Chất lượng sản phẩm"],
        key_quote="Thảm mùi hôi và trơn trượt quá",
        summary_point="Lỗi chất lượng",
    )
    synthetic_classified["Q2"] = ClassifiedItem(
        review_id="Q2",
        sentiment="negative",
        categories=["Chất lượng sản phẩm"],
        key_quote="Thảm nhanh xẹp lún",
        summary_point="Lỗi chất lượng",
    )
    agg = aggregate_results(len(synthetic_rows), synthetic_rows, [], synthetic_classified)
    assert agg["kpis"]["top_pain_point"] == "Chất lượng sản phẩm"
    assert agg["kpis"]["top_pain_point_count"] == 2
