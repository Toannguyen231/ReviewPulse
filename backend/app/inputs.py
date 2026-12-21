"""Bound request sizes before multipart parsing. Normalize untrusted review and image data."""

from __future__ import annotations

import io
import os
from threading import BoundedSemaphore
from typing import Any
from urllib.parse import urlsplit

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from .cleaner import MAX_ROWS

_image_slot = BoundedSemaphore(1)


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
