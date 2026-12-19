"""Alert digest formatter and safe Telegram / HTTPS Webhook delivery."""

from __future__ import annotations

import ipaddress
import socket
from collections import Counter
from typing import Any
from urllib.parse import urlparse

import httpx

from .schemas import AlertLogItem, AnalysisResult
from .storage import add_alert_log


def _find_top_risk_variant(result: AnalysisResult) -> tuple[str, int, int] | None:
    totals: Counter[str] = Counter()
    negs: Counter[str] = Counter()
    for r in result.reviews:
        variant = (r.variant or "").strip()
        if not variant:
            continue
        totals[variant] += 1
        if r.sentiment == "negative" or (r.rating is not None and r.rating <= 2):
            negs[variant] += 1
    if not negs:
        return None
    top_variant, neg_cnt = negs.most_common(1)[0]
    return top_variant, neg_cnt, totals[top_variant]


def format_alert_digest(result: AnalysisResult) -> str:
    """Build a structured, zero-emoji Vietnamese VOC alert message purely in Python."""
    title = result.product_title.strip() or "Báo cáo phân tích sản phẩm"
    k = result.kpis
    lines = [
        "[CẢNH BÁO VOC] ReviewPulse VN",
        f"Sản phẩm: {title}",
        f"Tổng review: {k.total_reviews} (Hợp lệ sau lọc: {k.valid_reviews})",
        f"Tỷ lệ tiêu cực: {k.negative_pct:.1f}% ({k.negative_count} đánh giá tiêu cực)",
        f"Lỗi nghiêm trọng nhất (#1): {k.top_pain_point} ({k.top_pain_point_count} lượt - {k.top_pain_point_pct:.1f}%)",
    ]

    top_variant = _find_top_risk_variant(result)
    if top_variant is not None:
        v_name, v_neg, v_total = top_variant
        lines.append(f"Phân loại hàng (SKU) rủi ro cao: {v_name} ({v_neg}/{v_total} review tiêu cực)")

    neg_quotes: list[str] = []
    for r in result.reviews:
        if r.sentiment == "negative" and r.key_quote:
            q = r.key_quote.strip().replace("\n", " ")
            if q not in neg_quotes:
                neg_quotes.append(q)
            if len(neg_quotes) >= 2:
                break

    if neg_quotes:
        lines.append("Trích dẫn khách hàng nguyên văn:")
        for idx, quote in enumerate(neg_quotes, start=1):
            lines.append(f"  {idx}. \"{quote}\"")

    if result.trends.spike_alerts:
        lines.append(f"Xu hướng bất thường: {result.trends.spike_alerts[0]}")

    return "\n".join(lines)


def _validate_safe_webhook_url(raw_url: str) -> tuple[bool, str]:
    url = (raw_url or "").strip()
    if not url:
        return False, "Chưa nhập Webhook URL."
    parsed = urlparse(url)
    if parsed.scheme.lower() != "https":
        return False, "Webhook URL bắt buộc sử dụng giao thức HTTPS để đảm bảo an toàn."
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname or hostname in ("localhost", "localhost.localdomain"):
        return False, "Không cho phép gửi webhook tới địa chỉ localhost / nội bộ."
    try:
        ip = ipaddress.ip_address(hostname)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False, "Không cho phép gửi webhook tới dải IP nội bộ."
    except ValueError:
        # Domain name — check resolved IP addresses to prevent basic SSRF
        try:
            infos = socket.getaddrinfo(hostname, 443, proto=socket.IPPROTO_TCP)
            for info in infos:
                resolved = ipaddress.ip_address(info[4][0])
                if (
                    resolved.is_private
                    or resolved.is_loopback
                    or resolved.is_link_local
                    or resolved.is_reserved
                    or resolved.is_multicast
                ):
                    return False, "Tên miền webhook trỏ về địa chỉ IP nội bộ không được phép."
        except socket.gaierror:
            return False, "Không thể phân giải tên miền Webhook URL."
    return True, ""


def send_or_simulate_alert(
    user_id: str,
    result: AnalysisResult,
    settings: dict[str, Any],
    dry_run: bool = False,
) -> tuple[str, str, AlertLogItem]:
    """Send alert via Telegram/HTTPS Webhook or record a dry-run simulation."""
    channel = settings.get("channel", "telegram")
    digest = format_alert_digest(result)
    title = result.product_title.strip() or "Báo cáo phân tích sản phẩm"

    if dry_run:
        log = add_alert_log(
            user_id=user_id,
            session_id=result.session_id,
            product_title=title,
            channel=channel,
            status="simulated",
            summary_text=digest,
        )
        return (
            "simulated",
            "Đã tạo bản tin cảnh báo mô phỏng và lưu vào nhật ký (không gửi ra mạng).",
            log,
        )

    if channel == "telegram":
        token = str(settings.get("telegram_bot_token", "")).strip()
        chat_id = str(settings.get("telegram_chat_id", "")).strip()
        if not token or not chat_id:
            log = add_alert_log(
                user_id=user_id,
                session_id=result.session_id,
                product_title=title,
                channel=channel,
                status="simulated",
                summary_text=digest,
            )
            return (
                "simulated",
                "Chưa cấu hình đầy đủ Telegram Bot Token hoặc Chat ID nên hệ thống chỉ lưu bản mô phỏng.",
                log,
            )
        try:
            resp = httpx.post(
                f"https://api.telegram.org/bot{token}/sendMessage",
                json={"chat_id": chat_id, "text": digest},
                timeout=8.0,
            )
            if resp.status_code == 200:
                log = add_alert_log(
                    user_id=user_id,
                    session_id=result.session_id,
                    product_title=title,
                    channel=channel,
                    status="sent",
                    summary_text=digest,
                )
                return "sent", "Đã gửi cảnh báo thành công qua Telegram Bot.", log
            detail = f"Telegram trả về mã lỗi HTTP {resp.status_code}."
            log = add_alert_log(
                user_id=user_id,
                session_id=result.session_id,
                product_title=title,
                channel=channel,
                status="failed",
                summary_text=f"{detail} | {digest}",
            )
            return "failed", detail, log
        except httpx.HTTPError:
            detail = "Không thể kết nối Telegram API."
            log = add_alert_log(
                user_id=user_id,
                session_id=result.session_id,
                product_title=title,
                channel=channel,
                status="failed",
                summary_text=f"{detail} | {digest}",
            )
            return "failed", detail, log

    # Webhook HTTPS channel
    webhook_url = str(settings.get("webhook_url", "")).strip()
    is_safe, err_msg = _validate_safe_webhook_url(webhook_url)
    if not is_safe:
        log = add_alert_log(
            user_id=user_id,
            session_id=result.session_id,
            product_title=title,
            channel=channel,
            status="failed",
            summary_text=err_msg,
        )
        return "failed", err_msg, log

    try:
        resp = httpx.post(
            webhook_url,
            json={"text": digest, "content": digest},
            timeout=8.0,
        )
        if 200 <= resp.status_code < 300:
            log = add_alert_log(
                user_id=user_id,
                session_id=result.session_id,
                product_title=title,
                channel=channel,
                status="sent",
                summary_text=digest,
            )
            return "sent", "Đã gửi cảnh báo thành công tới HTTPS Webhook.", log
        detail = f"Webhook trả về HTTP {resp.status_code}."
        log = add_alert_log(
            user_id=user_id,
            session_id=result.session_id,
            product_title=title,
            channel=channel,
            status="failed",
            summary_text=f"{detail} | {digest}",
        )
        return "failed", detail, log
    except httpx.HTTPError:
        detail = "Không thể kết nối Webhook URL."
        log = add_alert_log(
            user_id=user_id,
            session_id=result.session_id,
            product_title=title,
            channel=channel,
            status="failed",
            summary_text=f"{detail} | {digest}",
        )
        return "failed", detail, log
