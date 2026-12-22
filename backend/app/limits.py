"""Per-minute request limits and shop quotas for live Gemini attempts."""

from __future__ import annotations

import hmac
import os
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel

from . import storage
from .ai_service import BATCH_SIZE, is_ai_configured
from .auth import AuthSession, CurrentShop, signing_key

VIETNAM = timezone(timedelta(hours=7))
DAILY_LIMITS = {"analysis": 5, "tools": 3}
PLAN_DAILY_LIMITS: dict[str, dict[str, int]] = {
    "free": {"analysis": 5, "tools": 3},
    "pro": {"analysis": 12, "tools": 8},
    "business": {"analysis": 25, "tools": 15},
}
AI_PER_IP = 60
AI_PER_SHOP = 15
AUTH_PER_IP = {
    "/api/auth/register": 5,
    "/api/auth/login": 15,
    "/api/auth/google": 15,
    "/api/auth/send-otp": 5,
    "/api/auth/reset-password": 5,
    "/api/auth/extension-exchange": 10,
    "/api/auth/extension-code": 15,
    "/api/account/profile": 20,
    "/api/account/change-password": 5,
    "/api/account/sessions/revoke": 20,
    "/api/account/sessions/revoke-others": 10,
    "/api/account/delete": 5,
    "/api/billing/orders": 15,
    "/api/billing/redeem-code": 10,
    "/api/billing/preview-code": 20,
    "/api/alerts/test": 15,
}
AI_ROUTES = {
    "/api/analyze/sync", "/api/analyze/stream", "/api/analyze/extension",
    "/api/vision/analyze", "/api/listing/rewrite",
}
# A single report can otherwise trigger an unbounded number of Gemini calls.
MAX_LIVE_REVIEWS = 10 * BATCH_SIZE
MAX_LIVE_CHARS = 120_000


class Allowance(BaseModel):
    limit: int
    used: int
    remaining: int


class DailyQuota(BaseModel):
    max_reviews: int
    gemini_available: bool
    plan: Literal["free", "pro", "business"] = "free"
    plan_expires_at: int = 0
    analysis: Allowance
    tools: Allowance
    resets_at: datetime


def _now() -> datetime:
    return datetime.now(VIETNAM)


def _next_midnight(now: datetime) -> datetime:
    return (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)


def next_midnight_timestamp() -> int:
    return int(_next_midnight(_now()).timestamp())


def plan_limits(plan: str) -> dict[str, int]:
    reviews = {"free": min(MAX_LIVE_REVIEWS, 70), "pro": min(MAX_LIVE_REVIEWS, 140),
               "business": min(MAX_LIVE_REVIEWS, 210)}
    return {
        **PLAN_DAILY_LIMITS.get(plan, DAILY_LIMITS),
        "max_reviews": reviews.get(plan, reviews["free"]),
        "max_chars": MAX_LIVE_CHARS * (2 if plan == "business" else 1),
    }


def project_limit() -> int:
    try:
        value = int(os.getenv("GEMINI_DAILY_CALL_LIMIT", "1500"))
    except ValueError:
        return 0
    env_cap = value if 0 <= value <= 2_000_000_000 else 0
    if env_cap == 0:
        return 0
    override = storage.runtime_gemini_limit_override()
    if override >= 0:
        return min(override, env_cap)
    return env_cap


def project_budget() -> dict[str, int]:
    used, limit = storage.project_calls(next_midnight_timestamp()), project_limit()
    return {"limit": limit, "used": used, "remaining": max(0, limit - used)}


def _resolve_user_plan(user_id: str) -> tuple[Literal["free", "pro", "business"], int]:
    user = storage.get_user_by_id(user_id)
    if not user:
        return "free", 0
    raw = str(user.get("plan") or "free")
    plan: Literal["free", "pro", "business"] = (
        raw if raw in ("free", "pro", "business") else "free"  # type: ignore[assignment]
    )
    return plan, int(user.get("plan_expires_at") or 0)


def daily_quota(user_id: str) -> DailyQuota:
    plan, expires_at = _resolve_user_plan(user_id)
    caps = plan_limits(plan)
    reset = _next_midnight(_now())
    counts = storage.read_daily_usage(user_id, int(reset.timestamp()))

    def allowance(scope: str) -> Allowance:
        used, limit = counts.get(scope, 0), caps[scope]
        return Allowance(limit=limit, used=used, remaining=max(0, limit - used))

    return DailyQuota(
        max_reviews=caps["max_reviews"],
        gemini_available=is_ai_configured() and project_budget()["remaining"] > 0,
        plan=plan,
        plan_expires_at=expires_at,
        analysis=allowance("analysis"),
        tools=allowance("tools"),
        resets_at=reset,
    )


def reserve_ai(
    user_id: str, scope: Literal["analysis", "tools"], *, chars: int, reviews: int = 0,
) -> str | None:
    """Return a fallback reason, or reserve one live attempt before any SDK call."""
    if not is_ai_configured():
        return "Đang dùng bộ phân tích tiêu chuẩn. Bạn không bị trừ lượt Gemini."
    plan, _ = _resolve_user_plan(user_id)
    caps = plan_limits(plan)
    max_reviews, max_chars = caps["max_reviews"], caps["max_chars"]
    if reviews > max_reviews or chars > max_chars:
        threshold = f"{max_reviews} đánh giá" if reviews > max_reviews else f"{max_chars} ký tự"
        return (f"Dữ liệu vượt giới hạn {threshold} mỗi lượt của gói {plan.upper()}. "
                "Hệ thống phân tích tiêu chuẩn và không trừ lượt Gemini.")
    now = _now()
    calls = 1 + (reviews + BATCH_SIZE - 1) // BATCH_SIZE if scope == "analysis" else 1
    decision = storage.reserve_ai_usage(
        scope, user_id, int(_next_midnight(now).timestamp()), caps[scope], project_limit(), calls,
    )
    if decision == "admitted":
        return None
    if decision == "project":
        return ("Hệ thống đã chạm giới hạn Gemini trong ngày. "
                "Kết quả dùng bộ phân tích tiêu chuẩn và không trừ lượt của shop.")
    label = "phân tích Gemini" if scope == "analysis" else "Vision và viết lại mô tả"
    return (
        f"Đã hết lượt {label} hôm nay của gói {plan.upper()}. "
        "Hệ thống dùng bộ phân tích tiêu chuẩn (nâng cấp gói hoặc chờ cấp lại lúc 00:00 UTC+7)."
    )


def _check_minute(scope: str, subject: str, limit: int) -> None:
    now = int(_now().timestamp())
    end = now - now % 60 + 60
    if not storage.reserve_usage(scope, subject, now, end, limit):
        wait = end - now
        raise HTTPException(
            429, f"Quá nhiều yêu cầu. Vui lòng thử lại sau {wait} giây.",
            headers={"Retry-After": str(wait)},
        )


def check_ip_limit(request: Request) -> None:
    # Uvicorn resolves trusted proxies. Never read client-supplied forwarding headers here.
    path = request.scope["path"].removeprefix(request.scope.get("root_path", ""))
    if path in AUTH_PER_IP:
        scope, limit = path, AUTH_PER_IP[path]
    elif path in AI_ROUTES:
        scope, limit = "ai_ip", AI_PER_IP
    else:
        return
    address = request.client.host if request.client else "unknown"
    subject = hmac.digest(signing_key().encode(), address.encode(), "sha256").hex()
    _check_minute(scope, subject, limit)


def _limited_shop(shop: CurrentShop) -> AuthSession:
    _check_minute("ai_shop", shop.id, AI_PER_SHOP)
    return shop


LimitedShop = Annotated[AuthSession, Depends(_limited_shop)]
