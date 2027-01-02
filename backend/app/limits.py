"""Per-minute request limits and shop quotas for live Gemini attempts."""

from __future__ import annotations

import hmac
import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel

from . import storage
from .ai_service import BATCH_SIZE, is_ai_configured
from .auth import AuthSession, CurrentShop, signing_key

VIETNAM = timezone(timedelta(hours=7))
# Free plan uses a 7-day (weekly, resets Monday 00:00 UTC+7) cycle; Pro & Business reset daily at 00:00 UTC+7.
DAILY_LIMITS = {"analysis": 3, "tools": 2}
PLAN_DAILY_LIMITS: dict[str, dict[str, int]] = {
    "free": {"analysis": 3, "tools": 2},
    "pro": {"analysis": 12, "tools": 8},
    "business": {"analysis": 25, "tools": 15},
}
PLAN_RESET_PERIOD: dict[str, Literal["daily", "weekly"]] = {
    "free": "weekly",
    "pro": "daily",
    "business": "daily",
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
    "/api/assistant/chat": 25,
    "/api/alerts/monitor-check": 30,
}
AI_ROUTES = {
    "/api/analyze/sync", "/api/analyze/stream", "/api/analyze/extension",
    "/api/vision/analyze", "/api/vision/analyze-urls", "/api/listing/rewrite",
    "/api/market/analyze",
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
    credit_balance: int = 0
    credit_expires_at: int = 0
    reset_period: Literal["daily", "weekly"] = "daily"
    analysis: Allowance
    tools: Allowance
    resets_at: datetime


@dataclass
class AiReservation:
    admitted: bool
    source: Literal["none", "daily", "credit"]
    reason: str | None
    user_id: str
    scope: Literal["analysis", "tools"]
    expires_at: int
    now_ts: int
    refunded: bool = False


def _now() -> datetime:
    return datetime.now(VIETNAM)


def _next_midnight(now: datetime) -> datetime:
    return (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)


def _next_monday(now: datetime) -> datetime:
    days_ahead = 7 - now.weekday()
    return (now + timedelta(days=days_ahead)).replace(hour=0, minute=0, second=0, microsecond=0)


def _plan_reset_period(plan: str) -> Literal["daily", "weekly"]:
    return PLAN_RESET_PERIOD.get(plan, "weekly")


def _plan_reset_at(now: datetime, plan: str) -> datetime:
    return _next_monday(now) if _plan_reset_period(plan) == "weekly" else _next_midnight(now)


def next_midnight_timestamp() -> int:
    return int(_next_midnight(_now()).timestamp())


def plan_limits(plan: str, *, has_credits: bool = False) -> dict[str, int]:
    reviews = {
        "free": min(MAX_LIVE_REVIEWS, 140 if has_credits else 50),
        "pro": min(MAX_LIVE_REVIEWS, 140),
        "business": min(MAX_LIVE_REVIEWS, 210),
    }
    return {
        **PLAN_DAILY_LIMITS.get(plan, DAILY_LIMITS),
        "max_reviews": reviews.get(plan, reviews["free"]),
        "max_chars": MAX_LIVE_CHARS * (2 if plan == "business" else 1),
        "reset_days": 7 if _plan_reset_period(plan) == "weekly" else 1,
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


def _resolve_user_entitlements(
    user_id: str, *, now_ts: int | None = None,
) -> tuple[Literal["free", "pro", "business"], int, int, int]:
    user = storage.get_user_by_id(user_id)
    if not user:
        return "free", 0, 0, 0
    raw = str(user.get("plan") or "free")
    plan: Literal["free", "pro", "business"] = (
        raw if raw in ("free", "pro", "business") else "free"  # type: ignore[assignment]
    )
    plan_expires_at = int(user.get("plan_expires_at") or 0)
    credit_balance, credit_expires_at = storage.effective_credit_balance(
        int(user.get("credit_balance") or 0),
        int(user.get("credit_expires_at") or 0),
        now_ts=now_ts,
    )
    return plan, plan_expires_at, credit_balance, credit_expires_at


def user_has_active_credits(user_id: str) -> bool:
    now_ts = int(_now().timestamp())
    _, _, credit_balance, _ = _resolve_user_entitlements(user_id, now_ts=now_ts)
    return credit_balance > 0


def daily_quota(user_id: str) -> DailyQuota:
    now = _now()
    now_ts = int(now.timestamp())
    plan, expires_at, credit_balance, credit_expires_at = _resolve_user_entitlements(
        user_id, now_ts=now_ts,
    )
    caps = plan_limits(plan, has_credits=credit_balance > 0)
    reset_period = _plan_reset_period(plan)
    reset = _plan_reset_at(now, plan)
    counts = storage.read_daily_usage(user_id, int(reset.timestamp()))

    def allowance(scope: str) -> Allowance:
        used, limit = counts.get(scope, 0), caps[scope]
        return Allowance(limit=limit, used=used, remaining=max(0, limit - used))

    return DailyQuota(
        max_reviews=caps["max_reviews"],
        gemini_available=is_ai_configured() and project_budget()["remaining"] > 0,
        plan=plan,
        plan_expires_at=expires_at,
        credit_balance=credit_balance,
        credit_expires_at=credit_expires_at,
        reset_period=reset_period,
        analysis=allowance("analysis"),
        tools=allowance("tools"),
        resets_at=reset,
    )


def reserve_ai_slot(
    user_id: str, scope: Literal["analysis", "tools"], *, chars: int, reviews: int = 0,
) -> AiReservation:
    """Reserve 1 live AI unit (periodic plan quota first, then unexpired credit_balance)."""
    now = _now()
    now_ts = int(now.timestamp())
    midnight_ts = int(_next_midnight(now).timestamp())

    if not is_ai_configured():
        return AiReservation(
            admitted=False,
            source="none",
            reason="Đang dùng bộ phân tích tiêu chuẩn. Bạn không bị trừ lượt AI.",
            user_id=user_id,
            scope=scope,
            expires_at=midnight_ts,
            now_ts=now_ts,
        )
    plan, _, credit_balance, _ = _resolve_user_entitlements(user_id, now_ts=now_ts)
    caps = plan_limits(plan, has_credits=credit_balance > 0)
    reset_period = _plan_reset_period(plan)
    shop_expires_at = int(_plan_reset_at(now, plan).timestamp())
    max_reviews, max_chars = caps["max_reviews"], caps["max_chars"]
    if reviews > max_reviews or chars > max_chars:
        threshold = f"{max_reviews} đánh giá" if reviews > max_reviews else f"{max_chars} ký tự"
        return AiReservation(
            admitted=False,
            source="none",
            reason=(
                f"Dữ liệu vượt giới hạn {threshold} mỗi lượt của gói {plan.upper()}. "
                "Hệ thống phân tích tiêu chuẩn và không trừ lượt AI."
            ),
            user_id=user_id,
            scope=scope,
            expires_at=shop_expires_at,
            now_ts=now_ts,
        )
    calls = 1 + (reviews + BATCH_SIZE - 1) // BATCH_SIZE if scope == "analysis" else 1
    decision = storage.reserve_ai_usage(
        scope,
        user_id,
        shop_expires_at,
        caps[scope],
        project_limit(),
        calls,
        now_ts=now_ts,
        allow_credits=True,
        project_expires_at=midnight_ts,
    )
    if decision == "admitted":
        return AiReservation(
            admitted=True,
            source="daily",
            reason=None,
            user_id=user_id,
            scope=scope,
            expires_at=shop_expires_at,
            now_ts=now_ts,
        )
    if decision == "admitted_credit":
        return AiReservation(
            admitted=True,
            source="credit",
            reason=None,
            user_id=user_id,
            scope=scope,
            expires_at=shop_expires_at,
            now_ts=now_ts,
        )
    if decision == "project":
        return AiReservation(
            admitted=False,
            source="none",
            reason=(
                "Hệ thống đã chạm giới hạn Gemini trong ngày. "
                "Kết quả dùng bộ phân tích tiêu chuẩn và không trừ lượt của shop."
            ),
            user_id=user_id,
            scope=scope,
            expires_at=shop_expires_at,
            now_ts=now_ts,
        )
    label = "phân tích AI" if scope == "analysis" else "công cụ AI (Soi đối thủ, Soi ảnh & Viết mô tả)"
    if reset_period == "weekly":
        reason = (
            f"Đã hết lượt {label} trong 7 ngày của gói {plan.upper()} và số dư lượt mua lẻ. "
            "Hệ thống dùng bộ phân tích tiêu chuẩn (mua Gói Lẻ 99k/30 lượt, nâng cấp gói hoặc chờ cấp mới vào 00:00 Thứ 2 UTC+7)."
        )
    else:
        reason = (
            f"Đã hết lượt {label} hôm nay của gói {plan.upper()} và số dư lượt mua lẻ. "
            "Hệ thống dùng bộ phân tích tiêu chuẩn (mua Gói Lẻ 99k/30 lượt, nâng cấp gói hoặc chờ cấp lại lúc 00:00 UTC+7)."
        )
    return AiReservation(
        admitted=False,
        source="none",
        reason=reason,
        user_id=user_id,
        scope=scope,
        expires_at=shop_expires_at,
        now_ts=now_ts,
    )


def refund_ai_slot(reservation: AiReservation) -> bool:
    """Refund 1 reserved daily turn or credit if live AI execution fails."""
    if not reservation.admitted or reservation.refunded or reservation.source == "none":
        return False
    reservation.refunded = True
    return storage.refund_ai_usage(
        reservation.scope,
        reservation.user_id,
        reservation.expires_at,
        reservation.source,
        now_ts=reservation.now_ts,
    )


def reserve_ai(
    user_id: str, scope: Literal["analysis", "tools"], *, chars: int, reviews: int = 0,
) -> str | None:
    """Backwards-compatible wrapper returning fallback reason or None when admitted."""
    return reserve_ai_slot(user_id, scope, chars=chars, reviews=reviews).reason


def _check_minute(scope: str, subject: str, limit: int) -> None:
    now = int(_now().timestamp())
    end = now - now % 60 + 60
    if not storage.reserve_usage(scope, subject, now, end, limit):
        wait = end - now
        raise HTTPException(
            429, f"Quá nhiều yêu cầu. Vui lòng thử lại sau {wait} giây.",
            headers={"Retry-After": str(wait)},
        )


def _daily_register_ip_limit() -> int:
    raw = os.getenv("MAX_REGISTRATIONS_PER_IP_DAY", "15").strip()
    try:
        value = int(raw)
    except ValueError:
        return 15
    return max(1, min(10_000, value))


def check_ip_limit(request: Request) -> None:
    # Uvicorn resolves trusted proxies. Never read client-supplied forwarding headers here.
    path = request.scope["path"].removeprefix(request.scope.get("root_path", ""))
    if path in AUTH_PER_IP:
        scope, limit = path, AUTH_PER_IP[path]
    elif path in AI_ROUTES:
        scope, limit = "ai_ip", AI_PER_IP
    elif path.startswith("/api/public/share/") or path == "/api/public/demo":
        scope, limit = "public_share_ip", 60
    elif path.startswith("/api/shares/"):
        scope, limit = "shares_write_ip", 30
    else:
        return
    address = request.client.host if request.client else "unknown"
    subject = hmac.digest(signing_key().encode(), address.encode(), "sha256").hex()
    _check_minute(scope, subject, limit)
    if path == "/api/auth/register":
        now = int(_now().timestamp())
        day_end = next_midnight_timestamp()
        if not storage.reserve_usage("register_ip_day", subject, now, day_end, _daily_register_ip_limit()):
            wait = max(60, day_end - now)
            raise HTTPException(
                429,
                "Địa chỉ mạng này đã đạt giới hạn đăng ký tài khoản trong ngày. Vui lòng thử lại sau.",
                headers={"Retry-After": str(wait)},
            )


def _limited_shop(shop: CurrentShop) -> AuthSession:
    _check_minute("ai_shop", shop.id, AI_PER_SHOP)
    return shop


LimitedShop = Annotated[AuthSession, Depends(_limited_shop)]
