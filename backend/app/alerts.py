"""Alert digest formatter and safe Telegram / HTTPS Webhook delivery."""

from __future__ import annotations

import ipaddress
import re
import socket
from collections import Counter
from typing import Any
from urllib.parse import urlparse, urlunparse

import httpx

from .schemas import AlertLogItem, AnalysisResult
from .storage import add_alert_log

_TELEGRAM_TOKEN_RE = re.compile(r"^[A-Za-z0-9:_-]{8,120}$")
_TELEGRAM_CHAT_ID_RE = re.compile(r"^[A-Za-z0-9@_-]{1,64}$")


def is_valid_telegram_token(token: str) -> bool:
    return bool(_TELEGRAM_TOKEN_RE.fullmatch(token.strip()))


def is_valid_telegram_chat_id(chat_id: str) -> bool:
    return bool(_TELEGRAM_CHAT_ID_RE.fullmatch(chat_id.strip()))


def _is_public_global_ip(raw_ip: str) -> bool:
    try:
        ip = ipaddress.ip_address(raw_ip)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return bool(
        ip.is_global
        and not ip.is_private
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_reserved
        and not ip.is_multicast
        and not ip.is_unspecified
    )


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


def _resolve_safe_webhook_target(raw_url: str) -> tuple[bool, str, str, str]:
    """Validate webhook URL against SSRF (including CGNAT/IPv4-mapped/ports) and return pinned IP."""
    url = (raw_url or "").strip()
    if not url:
        return False, "Chưa nhập địa chỉ kết nối nhận cảnh báo.", "", ""
    if len(url) > 512 or any(ch.isspace() or ord(ch) < 32 for ch in url):
        return False, "Địa chỉ Webhook URL không hợp lệ.", "", ""
    parsed = urlparse(url)
    if parsed.scheme.lower() != "https":
        return False, "Webhook URL bắt buộc sử dụng giao thức HTTPS để đảm bảo an toàn.", "", ""
    if parsed.username or parsed.password:
        return False, "Webhook URL không được chứa thông tin xác thực trong đường dẫn.", "", ""
    if parsed.port not in (None, 443):
        return False, "Webhook URL chỉ hỗ trợ cổng HTTPS tiêu chuẩn (443).", "", ""
    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname or hostname in ("localhost", "localhost.localdomain") or hostname.endswith(".local"):
        return False, "Không cho phép gửi cảnh báo tới địa chỉ nội bộ.", "", ""

    try:
        ipaddress.ip_address(hostname)
        if not _is_public_global_ip(hostname):
            return False, "Không cho phép gửi cảnh báo tới dải IP nội bộ hoặc không công khai.", "", ""
        return True, "", hostname, hostname
    except ValueError:
        try:
            infos = socket.getaddrinfo(hostname, 443, proto=socket.IPPROTO_TCP)
        except socket.gaierror:
            return False, "Không thể phân giải tên miền Webhook URL.", "", ""
        if not infos:
            return False, "Không tìm thấy địa chỉ máy chủ cho Webhook URL.", "", ""
        pinned_ip = ""
        for info in infos:
            candidate = str(info[4][0])
            if not _is_public_global_ip(candidate):
                return False, "Tên miền webhook trỏ về địa chỉ IP nội bộ không được phép.", "", ""
            if not pinned_ip:
                pinned_ip = candidate
        return True, "", pinned_ip, hostname


def _validate_safe_webhook_url(raw_url: str) -> tuple[bool, str]:
    ok, err, _, _ = _resolve_safe_webhook_target(raw_url)
    return ok, err


def _post_pinned_webhook(webhook_url: str, pinned_ip: str, hostname: str, payload: dict[str, Any]) -> httpx.Response:
    """Connect directly to the validated IP with TLS SNI & Host header to prevent DNS rebinding."""
    parsed = urlparse(webhook_url)
    ip_host = f"[{pinned_ip}]" if ":" in pinned_ip else pinned_ip
    pinned_url = urlunparse(("https", ip_host, parsed.path or "/", parsed.params, parsed.query, ""))
    with httpx.Client(timeout=8.0, follow_redirects=False, trust_env=False) as client:
        req = client.build_request(
            "POST",
            pinned_url,
            json=payload,
            headers={"Host": hostname},
            extensions={"sni_hostname": hostname},
        )
        return client.send(req)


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
        if not is_valid_telegram_token(token) or not is_valid_telegram_chat_id(chat_id):
            detail = "Định dạng Telegram Bot Token hoặc Chat ID không hợp lệ."
            log = add_alert_log(
                user_id=user_id,
                session_id=result.session_id,
                product_title=title,
                channel=channel,
                status="failed",
                summary_text=detail,
            )
            return "failed", detail, log
        try:
            with httpx.Client(timeout=8.0, follow_redirects=False, trust_env=False) as client:
                resp = client.post(
                    f"https://api.telegram.org/bot{token}/sendMessage",
                    json={"chat_id": chat_id, "text": digest},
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
    is_safe, err_msg, pinned_ip, hostname = _resolve_safe_webhook_target(webhook_url)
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
        resp = _post_pinned_webhook(
            webhook_url,
            pinned_ip,
            hostname,
            {"text": digest, "content": digest},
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
