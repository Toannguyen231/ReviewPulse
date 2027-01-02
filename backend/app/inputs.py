"""Bound request sizes before multipart parsing. Normalize untrusted review and image data."""

from __future__ import annotations

import io
import ipaddress
import os
import re
import socket
from pathlib import Path
from threading import BoundedSemaphore
from typing import Any
from urllib.parse import urlparse, urlsplit, urlunparse

import httpx
from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .cleaner import MAX_ROWS

_image_slot = BoundedSemaphore(1)

REVIEW_IMAGE_CDN_SUFFIXES: tuple[str, ...] = (
    "susercontent.com",
    "shopee.vn",
    "shopeemobile.com",
    "tiktokcdn.com",
    "tiktokcdn-us.com",
    "tiktokcdn-eu.com",
    "ibyteimg.com",
    "byteimg.com",
    "ttwstatic.com",
    "slatic.net",
    "lzdcdn.com",
    "lazcdn.com",
    "alicdn.com",
    "tikicdn.com",
)
_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def production() -> bool:
    return os.getenv("APP_ENV", "").strip().lower() == "production" or bool(os.getenv("RENDER", ""))


def test_inputs() -> bool:
    return os.getenv("REVIEWPULSE_TEST_FIXTURES") == "1" and not production()


class BodyLimit:
    """Reject oversized requests before materializing JSON, form data or file contents."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] != "POST":
            await self.app(scope, receive, send)
            return
        path = scope["path"].removeprefix(scope.get("root_path", ""))
        max_size = 64 * 1024
        if path == "/api/vision/analyze":
            max_size = 31 * 1024 * 1024
        elif path.startswith("/api/analyze/"):
            max_size = 6 * 1024 * 1024
        elif path == "/api/listing/rewrite":
            max_size = 1024 * 1024
        error = "Dữ liệu gửi lên quá lớn. Vui lòng chia nhỏ dữ liệu."
        declared = dict(scope["headers"]).get(b"content-length", b"0")
        if not declared.isdigit() or len(declared) > 12 or int(declared) > max_size:
            await JSONResponse({"detail": error}, status_code=413)(scope, receive, send)
            return
        received = 0

        async def bounded_receive():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > max_size:
                raise HTTPException(413, error)
            return message

        await self.app(scope, bounded_receive, send)


def validate_rows(rows: list[dict[str, Any]], max_rows: int = MAX_ROWS) -> list[dict[str, Any]]:
    if len(rows) > max_rows:
        raise HTTPException(413, f"Mỗi báo cáo hỗ trợ tối đa {max_rows} đánh giá.")
    seen: set[str] = set()
    for index, row in enumerate(rows):
        if any("\x00" in v for v in row.values() if isinstance(v, str)):
            raise HTTPException(400, "Dữ liệu chứa ký tự không hợp lệ.")
        # Exported pages sometimes restart their review numbering at 1.
        rid = str(row["review_id"])
        if rid in seen:
            rid = f"{rid}-{index + 1}"
            while rid in seen:
                rid += "-"
            row["review_id"] = rid
        seen.add(rid)
    return rows


def source_link(value: str) -> str:
    # Avoid storing credentials, tracking parameters or fragment tokens from a marketplace tab.
    try:
        url = urlsplit(value.strip())
        if url.scheme in {"http", "https"} and url.hostname and url.username is None and not (
            "\\" in value or "\x00" in value
        ):
            return url._replace(query="", fragment="").geturl()
    except ValueError:
        pass
    return ""


def clean_image(data: bytes) -> bytes:
    """Decode actual pixels, apply orientation, strip metadata and limit provider payload."""
    with _image_slot:
        try:
            with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as source:
                if source.width * source.height > 16_000_000:
                    raise HTTPException(413, "Mỗi ảnh tối đa 16 megapixel.")
                if getattr(source, "is_animated", False):
                    raise HTTPException(400, "Vui lòng dùng ảnh tĩnh PNG, JPEG hoặc WebP.")
                source.thumbnail((1920, 1920))
                rgb = ImageOps.exif_transpose(source).convert("RGB")
                buf = io.BytesIO()
                rgb.save(buf, format="JPEG", quality=85)
                return buf.getvalue()
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError, ValueError):
            raise HTTPException(400, "Dữ liệu ảnh không hợp lệ. Hãy kiểm tra tệp PNG, JPEG hoặc WebP.") from None


def sanitize_upload_filename(raw_name: str | None, fallback_index: int) -> str:
    """Return a clean display filename without path traversal or control characters."""
    fallback = f"anh_{fallback_index}.jpg"
    if not raw_name:
        return fallback
    base = Path(str(raw_name)).name.strip()
    cleaned = _SAFE_FILENAME_RE.sub("_", base).strip("._")
    if not cleaned:
        return fallback
    return cleaned[:64]


def _is_allowed_review_image_host(hostname: str) -> bool:
    host = (hostname or "").strip().lower().rstrip(".")
    if not host:
        return False
    return any(host == suffix or host.endswith(f".{suffix}") for suffix in REVIEW_IMAGE_CDN_SUFFIXES)


def sanitize_review_image_url(value: str) -> str:
    """Allow only clean HTTPS URLs hosted on verified Vietnamese e-commerce image CDNs."""
    raw = (value or "").strip()
    if not raw or len(raw) > 512 or any(ch.isspace() or ord(ch) < 32 for ch in raw) or "\\" in raw:
        return ""
    try:
        parsed = urlparse(raw)
    except ValueError:
        return ""
    if parsed.scheme.lower() != "https":
        return ""
    if parsed.username is not None or parsed.password is not None:
        return ""
    if parsed.port not in (None, 443):
        return ""
    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not _is_allowed_review_image_host(hostname):
        return ""
    if not parsed.path or parsed.path == "/":
        return ""
    return urlunparse(("https", hostname, parsed.path, "", parsed.query, ""))


def sanitize_review_image_list(values: list[str] | None, limit: int = 4) -> list[str]:
    if not values:
        return []
    cleaned: list[str] = []
    seen: set[str] = set()
    for raw in values:
        url = sanitize_review_image_url(raw)
        if url and url not in seen:
            seen.add(url)
            cleaned.append(url)
            if len(cleaned) >= limit:
                break
    return cleaned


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


def fetch_safe_review_image(raw_url: str, max_bytes: int = 5 * 1024 * 1024) -> bytes:
    """Download a review image from an allowlisted marketplace CDN with DNS IP pinning & size cap."""
    url = sanitize_review_image_url(raw_url)
    if not url:
        raise HTTPException(
            400,
            "Chỉ hỗ trợ tải ảnh trực tiếp từ máy chủ ảnh chính thức của Shopee, TikTok Shop, Lazada hoặc Tiki.",
        )
    parsed = urlparse(url)
    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    try:
        infos = socket.getaddrinfo(hostname, 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise HTTPException(400, "Không thể kết nối tới máy chủ ảnh đánh giá.") from None
    if not infos:
        raise HTTPException(400, "Không tìm thấy địa chỉ máy chủ ảnh đánh giá.")

    pinned_ip = ""
    for info in infos:
        candidate = str(info[4][0])
        if not _is_public_global_ip(candidate):
            raise HTTPException(400, "Địa chỉ máy chủ ảnh không hợp lệ.")
        if not pinned_ip:
            pinned_ip = candidate

    ip_host = f"[{pinned_ip}]" if ":" in pinned_ip else pinned_ip
    pinned_url = urlunparse(("https", ip_host, parsed.path or "/", "", parsed.query, ""))
    buf = bytearray()
    try:
        with httpx.Client(timeout=10.0, follow_redirects=False, trust_env=False) as client:
            req = client.build_request(
                "GET",
                pinned_url,
                headers={
                    "Host": hostname,
                    "Accept": "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                },
                extensions={"sni_hostname": hostname},
            )
            with client.send(req, stream=True) as resp:
                if resp.status_code != 200:
                    raise HTTPException(400, f"Ảnh đánh giá không còn khả dụng trên sàn (HTTP {resp.status_code}).")
                declared_len = resp.headers.get("content-length", "").strip()
                if declared_len.isdigit() and int(declared_len) > max_bytes:
                    raise HTTPException(413, "Ảnh đánh giá vượt quá giới hạn 5 MB.")
                for chunk in resp.iter_bytes(65_536):
                    if not chunk:
                        continue
                    buf.extend(chunk)
                    if len(buf) > max_bytes:
                        raise HTTPException(413, "Ảnh đánh giá vượt quá giới hạn 5 MB.")
    except HTTPException:
        raise
    except httpx.HTTPError:
        raise HTTPException(400, "Không thể tải ảnh đánh giá từ sàn. Bạn có thể tải ảnh về máy rồi dán Ctrl + V.") from None

    if not buf:
        raise HTTPException(400, "Ảnh đánh giá tải về bị rỗng.")
    return bytes(buf)
