"""Regression tests for live KOC QA audit fixes."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.aggregator import aggregate_market_sessions
from app.ai_service import rewrite_listing_demo
from app.assistant import answer_support_chat
from app.main import app
from app.schemas import (
    ActionReportOutput,
    AnalysisResult,
    AssistantChatRequest,
    CategoryStat,
    EnrichedReview,
    FilteredSpamItem,
    KpiSummary,
    ListingRewriteRequest,
    SentimentStat,
)
from app.storage import init_db


def test_assistant_tiktok_scan_question_routes_to_extension_not_pricing() -> None:
    req = AssistantChatRequest(message="Làm sao quét đánh giá trên TikTok Shop?")
    reply, mode, actions, _ = answer_support_chat(
        req,
        result=None,
        plan="free",
        allow_gemini=False,
    )
    assert mode == "guide_fallback"
    assert "tiện ích" in reply.lower() or "extension" in reply.lower()
    action_tabs = [a.tab for a in actions]
    assert "extension" in action_tabs
    assert "billing" not in action_tabs


def test_assistant_pricing_question_still_routes_to_billing() -> None:
    req = AssistantChatRequest(message="Bảng giá Gói Lẻ 99k như thế nào?")
    reply, mode, actions, _ = answer_support_chat(
        req,
        result=None,
        plan="free",
        allow_gemini=False,
    )
    assert mode == "guide_fallback"
    assert "99.000" in reply
    assert any(a.tab == "billing" for a in actions)


def test_rewrite_listing_demo_uses_product_title_and_pain_points() -> None:
    req = ListingRewriteRequest(
        product_title="Serum Vitamin C 15%",
        current_description="Serum dưỡng ẩm sáng da cho mọi loại da.",
        target_platform="Shopee",
        top_pain_points=["Đóng gói & Bảo quản", "Chất lượng sản phẩm"],
        top_praise_points=["Giao hàng & Vận chuyển"],
    )
    out = rewrite_listing_demo(req)
    assert "Serum Vitamin C 15%" in out.optimized_title
    joined_bullets = " ".join(out.hook_bullets).lower()
    assert "đóng gói" in joined_bullets or "chống sốc" in joined_bullets
    assert "thành phần" in joined_bullets or "chất liệu" in joined_bullets
    assert len(out.faq_items) >= 2
    joined_all = f"{out.full_description} {' '.join(f.answer for f in out.faq_items)}".lower()
    # Must never fabricate discount or fixed return window promises
    assert "giảm giá 50%" not in joined_all
    assert "hoàn tiền 100% trong 30 ngày" not in joined_all


def _make_sample_session(title: str, spam_count: int) -> AnalysisResult:
    return AnalysisResult(
        product_title=title,
        mode="demo_mock",
        mode_note="",
        model_name="Bộ phân tích tiêu chuẩn",
        batch_count=1,
        batch_size=35,
        kpis=KpiSummary(
            total_reviews=2 + spam_count,
            valid_reviews=2,
            spam_filtered_count=spam_count,
            spam_filtered_pct=round(spam_count / (2 + spam_count) * 100, 1),
            negative_count=1,
            negative_pct=50.0,
            top_pain_point="Chất lượng sản phẩm",
            top_pain_point_count=1,
            top_pain_point_pct=50.0,
        ),
        pain_points=[
            CategoryStat(
                category="Chất lượng sản phẩm",
                count=1,
                percentage=50.0,
                quotes=["Bị ngả màu vàng sậm"],
            )
        ],
        praise_points=[],
        sentiments=[
            SentimentStat(key="negative", label="Tiêu cực", count=1, percentage=50.0),
            SentimentStat(key="positive", label="Tích cực", count=1, percentage=50.0),
        ],
        action_report=ActionReportOutput(
            top_weaknesses_summary=["Ngả màu"],
            top_strengths_summary=["Thấm nhanh"],
            recommendations=[],
        ),
        reviews=[
            EnrichedReview(
                review_id="R001",
                rating=1,
                comment="Bị ngả màu vàng sậm",
                sentiment="negative",
                categories=["Chất lượng sản phẩm"],
                key_quote="Bị ngả màu vàng sậm",
            ),
            EnrichedReview(
                review_id="R002",
                rating=5,
                comment="Thấm nhanh không bết rít",
                sentiment="positive",
                categories=["Chất lượng sản phẩm"],
                key_quote="Thấm nhanh không bết rít",
            ),
        ],
        filtered_spam=[
            FilteredSpamItem(
                review_id=f"S{i}",
                rating=5,
                comment="Ok",
                reason="Nội dung quá ngắn (< 8 ký tự)",
            )
            for i in range(spam_count)
        ],
    )


def test_market_aggregator_llm_context_includes_spam_and_valid_counts() -> None:
    s1 = _make_sample_session("Serum A", spam_count=2)
    s2 = _make_sample_session("Serum B", spam_count=1)
    agg = aggregate_market_sessions([s1, s2])
    assert agg["total_reviews"] == 7
    assert agg["total_valid_reviews"] == 4
    assert agg["total_spam_filtered"] == 3
    llm_ctx = agg["_llm_context"]
    assert llm_ctx["total_reviews"] == 7
    assert llm_ctx["total_valid_reviews"] == 4
    assert llm_ctx["total_spam_filtered"] == 3


def test_analyze_stream_honors_explicit_and_auto_derived_product_title(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("REVIEWPULSE_DB_PATH", str(tmp_path / "qa_titles.db"))
    monkeypatch.setenv("REQUIRE_EMAIL_OTP", "false")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    init_db()

    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={
                "email": "qa-title@example.com",
                "password": "SerumVault#91x!",
                "display_name": "QA Title Shop",
            },
        )
        assert reg.status_code == 201
        token = reg.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # 1. Explicit title supplied
        r1 = client.post(
            "/api/analyze/stream",
            headers=headers,
            data={
                "raw_text": "[1 sao] Vòi pump bị rỉ serum đổ ra hộp ngoài.\n[5 sao] Thấm nhanh không bết rít, rất thích.",
                "product_title": "Serum B5 Shop A",
            },
        )
        assert r1.status_code == 200
        events1 = [json.loads(line) for line in r1.text.splitlines() if line.strip()]
        res1 = next(e["data"] for e in events1 if e.get("type") == "result")
        assert res1["product_title"] == "Serum B5 Shop A"

        # 2. Blank title -> auto-derived from first review
        r2 = client.post(
            "/api/analyze/stream",
            headers=headers,
            data={
                "raw_text": "[2 sao] Serum Vitamin C bị oxy hóa ngả vàng sậm khi mới mở nắp.\n[5 sao] Da sáng đều màu sau 3 tuần dùng.",
            },
        )
        assert r2.status_code == 200
        events2 = [json.loads(line) for line in r2.text.splitlines() if line.strip()]
        res2 = next(e["data"] for e in events2 if e.get("type") == "result")
        assert res2["product_title"].startswith("Dán nhanh: Serum Vitamin C")
