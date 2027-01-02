"""Alert digest formatter and safe Telegram / HTTPS Webhook delivery."""

from __future__ import annotations

import hashlib
import ipaddress
import re
import socket
import unicodedata
from collections import Counter
from typing import Any
from urllib.parse import urlparse, urlunparse

import httpx

from .schemas import AlertLogItem, AnalysisResult, MonitorReviewItem
from .storage import add_alert_log

_TELEGRAM_TOKEN_RE = re.compile(r"^[A-Za-z0-9:_-]{8,120}$")
_TELEGRAM_CHAT_ID_RE = re.compile(r"^[A-Za-z0-9@_-]{1,64}$")
_VN_NEGATION_PREFIX_RE = re.compile(
    r"(?:(?:không|ko|k|chưa|chẳng|chả)\s+(?:bị|có|phải|hề|thấy|đến nỗi)?\s*$|"
    r"(?:không|ko|k|chưa|chẳng|chả)\s+(?:bị|có|phải|hề|thấy|đến nỗi)?(?:\s+[^\s.,;!?]+){1,3}\s+(?:hay|hoặc|và)\s*$)",
    re.IGNORECASE | re.UNICODE,
)


def find_urgent_keyword_matches(
    result: AnalysisResult,
    keywords: list[str] | None,
) -> list[dict[str, Any]]:
    """Detect high-risk 'fire alarm' review keywords while ignoring negated praise like 'không bị vỡ'."""
    clean_kws = [
        " ".join(str(k or "").strip().lower().split())
        for k in (keywords or [])
        if str(k or "").strip()
    ]
    if not clean_kws:
        return []

    compiled = [
        (kw, re.compile(rf"(?<!\w){re.escape(kw)}(?!\w)", re.IGNORECASE | re.UNICODE))
        for kw in clean_kws
    ]

    matches: list[dict[str, Any]] = []
    for rev in result.reviews:
        # Skip purely positive 5-star reviews to prevent praise false positives
        if rev.sentiment == "positive" and rev.rating == 5:
            continue
        text = " ".join((rev.comment or "").split())
        if not text:
            continue
        hit_kws: list[str] = []
        for kw, pattern in compiled:
            for m in pattern.finditer(text):
                prefix = text[max(0, m.start() - 48) : m.start()]
                if _VN_NEGATION_PREFIX_RE.search(prefix):
                    continue
                hit_kws.append(kw)
                break
        if hit_kws:
            quote = (rev.key_quote or text).strip().replace("\n", " ")
            if len(quote) > 160:
                quote = quote[:157].rstrip() + "..."
            matches.append(
                {
                    "review_id": rev.review_id,
                    "rating": rev.rating,
                    "variant": (rev.variant or "").strip(),
                    "keywords": hit_kws,
                    "quote": quote,
                }
            )
    return matches


def is_valid_telegram_token(token: str) -> bool:
    return bool(_TELEGRAM_TOKEN_RE.fullmatch(token.strip()))


def is_valid_telegram_chat_id(chat_id: str) -> bool:
    return bool(_TELEGRAM_CHAT_ID_RE.fullmatch(chat_id.strip()))


_NON_PUBLIC_EXTRA_NETS = (
    ipaddress.ip_network("100.64.0.0/10"),    # CGNAT (RFC 6598)
    ipaddress.ip_network("192.0.0.0/24"),     # IETF Protocol Assignments
    ipaddress.ip_network("64:ff9b::/96"),     # Well-Known NAT64 (RFC 6052)
    ipaddress.ip_network("64:ff9b:1::/48"),   # Local-Use NAT64 (RFC 8215)
    ipaddress.ip_network("2002::/16"),        # 6to4
    ipaddress.ip_network("2001::/32"),        # Teredo
    ipaddress.ip_network("100::/64"),         # Discard-Only
)


def _is_public_global_ip(raw_ip: str) -> bool:
    try:
        ip = ipaddress.ip_address(raw_ip)
    except ValueError:
        return False
    if any(ip in net for net in _NON_PUBLIC_EXTRA_NETS):
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
        if any(ip in net for net in _NON_PUBLIC_EXTRA_NETS):
            return False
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


def format_alert_digest(
    result: AnalysisResult,
    urgent_matches: list[dict[str, Any]] | None = None,
) -> str:
    """Build a structured, zero-emoji Vietnamese VOC alert message purely in Python."""
    title = result.product_title.strip() or "Báo cáo phân tích sản phẩm"
    k = result.kpis
    header = (
        "[CẢNH BÁO VOC] [KHẨN - TỪ KHÓA CHÁY NHÀ] ReviewPulse VN"
        if urgent_matches
        else "[CẢNH BÁO VOC] ReviewPulse VN"
    )
    lines = [
        header,
        f"Sản phẩm: {title}",
        f"Tổng review: {k.total_reviews} (Hợp lệ sau lọc: {k.valid_reviews})",
        f"Tỷ lệ tiêu cực: {k.negative_pct:.1f}% ({k.negative_count} đánh giá tiêu cực)",
        f"Lỗi nghiêm trọng nhất (#1): {k.top_pain_point} ({k.top_pain_point_count} lượt - {k.top_pain_point_pct:.1f}%)",
    ]

    if urgent_matches:
        unique_kws: list[str] = []
        for m in urgent_matches:
            for kw in m.get("keywords", []):
                if kw not in unique_kws:
                    unique_kws.append(kw)
        lines.append(
            f"Từ khóa rủi ro cao phát hiện ({len(urgent_matches)} review): {', '.join(unique_kws)}"
        )
        for idx, m in enumerate(urgent_matches[:3], start=1):
            meta_parts = []
            if m.get("rating") is not None:
                meta_parts.append(f"{m['rating']} sao")
            if m.get("variant"):
                meta_parts.append(str(m["variant"]))
            meta = f" ({' · '.join(meta_parts)})" if meta_parts else ""
            kws_str = ", ".join(m.get("keywords", []))
            lines.append(f"  [KHẨN {idx}] [{kws_str}]{meta}: \"{m['quote']}\"")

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

    if neg_quotes and not urgent_matches:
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
    if len(url) > 512 or "\\" in url or any(ch.isspace() or ord(ch) < 32 for ch in url):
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


def compute_monitor_review_hash(item: MonitorReviewItem) -> str:
    """Stable fingerprint for incremental review monitoring across periodic checks."""
    rid = (item.review_id or "").strip()
    if rid:
        raw = f"id:{rid}"
    else:
        parts = [
            unicodedata.normalize("NFC", str(val or "")).strip().lower()
            for val in (item.author, item.comment, item.rating or "", item.variant)
        ]
        normalized = "|".join(" ".join(p.split()) for p in parts)
        raw = f"txt:{normalized}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def find_urgent_matches_in_monitor_reviews(
    reviews: list[MonitorReviewItem],
    keywords: list[str] | None,
) -> list[dict[str, Any]]:
    """Detect high-risk keywords in newly discovered monitor reviews while ignoring Vietnamese negations."""
    clean_kws = [
        " ".join(str(k or "").strip().lower().split())
        for k in (keywords or [])
        if str(k or "").strip()
    ]
    if not clean_kws:
        return []

    compiled = [
        (kw, re.compile(rf"(?<!\w){re.escape(kw)}(?!\w)", re.IGNORECASE | re.UNICODE))
        for kw in clean_kws
    ]

    matches: list[dict[str, Any]] = []
    for idx, rev in enumerate(reviews):
        if rev.rating == 5:
            continue
        text = " ".join((rev.comment or "").split())
        if not text:
            continue
        hit_kws: list[str] = []
        for kw, pattern in compiled:
            for m in pattern.finditer(text):
                prefix = text[max(0, m.start() - 48) : m.start()]
                if _VN_NEGATION_PREFIX_RE.search(prefix):
                    continue
                hit_kws.append(kw)
                break
        if hit_kws:
            quote = text if len(text) <= 160 else text[:157].rstrip() + "..."
            matches.append(
                {
                    "index": idx,
                    "review_id": rev.review_id,
                    "rating": rev.rating,
                    "variant": (rev.variant or "").strip(),
                    "keywords": hit_kws,
                    "quote": quote,
                }
            )
    return matches


def format_monitor_alert_digest(
    product_title: str,
    source_url: str,
    new_low_star: list[MonitorReviewItem],
    urgent_matches: list[dict[str, Any]],
    total_new: int,
) -> str:
    """Build a concise Vietnamese alert for newly discovered reviews from Extension Watchlist."""
    title = (product_title or "").strip() or "Sản phẩm đang theo dõi"
    header = (
        "[THEO DÕI ĐỊNH KỲ] [KHẨN - REVIEW MỚI] ReviewPulse VN"
        if urgent_matches
        else "[THEO DÕI ĐỊNH KỲ] Đánh giá 1-2 sao mới - ReviewPulse VN"
    )
    summary_parts = [f"{total_new} đánh giá mới"]
    if new_low_star:
        summary_parts.append(f"{len(new_low_star)} đánh giá 1-2 sao")
    if urgent_matches:
        summary_parts.append(f"{len(urgent_matches)} trúng từ khóa khẩn")

    lines = [
        header,
        f"Sản phẩm: {title}",
        f"Phát hiện: {' · '.join(summary_parts)}",
    ]

    shown_quotes: set[str] = set()
    if urgent_matches:
        unique_kws: list[str] = []
        for m in urgent_matches:
            for kw in m.get("keywords", []):
                if kw not in unique_kws:
                    unique_kws.append(kw)
        lines.append(f"Từ khóa cháy nhà: {', '.join(unique_kws)}")
        for idx, m in enumerate(urgent_matches[:3], start=1):
            meta_parts = []
            if m.get("rating") is not None:
                meta_parts.append(f"{m['rating']} sao")
            if m.get("variant"):
                meta_parts.append(str(m["variant"]))
            meta = f" ({' · '.join(meta_parts)})" if meta_parts else ""
            kws_str = ", ".join(m.get("keywords", []))
            q = str(m.get("quote", ""))
            shown_quotes.add(q.lower())
            lines.append(f"  [KHẨN {idx}] [{kws_str}]{meta}: \"{q}\"")

    remaining_low = []
    for rev in new_low_star:
        text = " ".join((rev.comment or "").split())
        if not text:
            continue
        q = text if len(text) <= 160 else text[:157].rstrip() + "..."
        if q.lower() in shown_quotes:
            continue
        shown_quotes.add(q.lower())
        remaining_low.append((rev, q))
        if len(remaining_low) >= 3:
            break

    if remaining_low:
        lines.append("Đánh giá 1-2 sao mới ghi nhận:")
        for idx, (rev, q) in enumerate(remaining_low, start=1):
            meta_parts = []
            if rev.rating is not None:
                meta_parts.append(f"{rev.rating} sao")
            if rev.variant:
                meta_parts.append(rev.variant)
            meta = f" ({' · '.join(meta_parts)})" if meta_parts else ""
            lines.append(f"  {idx}.{meta} \"{q}\"")

    clean_url = (source_url or "").strip()
    if clean_url.startswith("https://") and len(clean_url) <= 500:
        lines.append(f"Link: {clean_url}")

    return "\n".join(lines)


def _deliver_text_alert(
    user_id: str,
    session_id: str,
    product_title: str,
    digest: str,
    settings: dict[str, Any],
    dry_run: bool = False,
) -> tuple[str, str, AlertLogItem]:
    """Deliver a pre-formatted alert text via Telegram Bot or SSRF-safe HTTPS Webhook."""
    channel = settings.get("channel", "telegram")
    title = product_title.strip() or "Báo cáo phân tích sản phẩm"

    if dry_run:
        log = add_alert_log(
            user_id=user_id,
            session_id=session_id,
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
                session_id=session_id,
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
                session_id=session_id,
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
                    session_id=session_id,
                    product_title=title,
                    channel=channel,
                    status="sent",
                    summary_text=digest,
                )
                return "sent", "Đã gửi cảnh báo thành công qua Telegram Bot.", log
            detail = f"Telegram trả về mã lỗi HTTP {resp.status_code}."
            log = add_alert_log(
                user_id=user_id,
                session_id=session_id,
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
                session_id=session_id,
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
            session_id=session_id,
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
                session_id=session_id,
                product_title=title,
                channel=channel,
                status="sent",
                summary_text=digest,
            )
            return "sent", "Đã gửi cảnh báo thành công tới HTTPS Webhook.", log
        detail = f"Webhook trả về HTTP {resp.status_code}."
        log = add_alert_log(
            user_id=user_id,
            session_id=session_id,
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
            session_id=session_id,
            product_title=title,
            channel=channel,
            status="failed",
            summary_text=f"{detail} | {digest}",
        )
        return "failed", detail, log


def send_monitor_alert(
    user_id: str,
    product_title: str,
    digest: str,
    settings: dict[str, Any],
) -> tuple[str, str, AlertLogItem]:
    """Send a periodic watchlist alert through the shop's configured Telegram/Webhook channel."""
    return _deliver_text_alert(
        user_id=user_id,
        session_id="monitor",
        product_title=product_title,
        digest=digest,
        settings=settings,
        dry_run=False,
    )


def send_or_simulate_alert(
    user_id: str,
    result: AnalysisResult,
    settings: dict[str, Any],
    dry_run: bool = False,
    urgent_matches: list[dict[str, Any]] | None = None,
) -> tuple[str, str, AlertLogItem]:
    """Send alert via Telegram/HTTPS Webhook or record a dry-run simulation."""
    digest = format_alert_digest(result, urgent_matches=urgent_matches)
    title = result.product_title.strip() or "Báo cáo phân tích sản phẩm"
    return _deliver_text_alert(
        user_id=user_id,
        session_id=result.session_id,
        product_title=title,
        digest=digest,
        settings=settings,
        dry_run=dry_run,
    )
