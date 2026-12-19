"""Send one-time codes via Resend HTTPS or SMTP with mandatory TLS."""

from __future__ import annotations

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from pathlib import Path
from typing import Literal

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException

logger = logging.getLogger("reviewpulse.mailer")

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / ".env")
load_dotenv(PROJECT_ROOT / ".env")

_PLACEHOLDERS = {
    "your_gmail_here",
    "your_email@gmail.com",
    "your_app_password_here",
    "replace_me",
}


def is_production_env() -> bool:
    return bool(
        os.getenv("APP_ENV", "").strip().lower() == "production"
        or os.getenv("RENDER", "").strip()
        or os.getenv("DATABASE_URL", "").strip()
    )


def get_smtp_config() -> dict[str, str | int] | None:
    user = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASSWORD", "").strip()
    if not user or not password:
        return None
    if user.lower() in _PLACEHOLDERS or password.lower() in _PLACEHOLDERS:
        return None
    host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip() or "smtp.gmail.com"
    raw_port = os.getenv("SMTP_PORT", "587").strip() or "587"
    try:
        port = int(raw_port)
    except ValueError:
        return None
    if not 1 <= port <= 65535:
        return None
    sender = os.getenv("SMTP_FROM", "").strip() or user
    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "sender": sender,
    }


def is_smtp_configured() -> bool:
    return get_smtp_config() is not None


def is_email_delivery_enabled() -> bool:
    if os.getenv("RESEND_API_KEY", "").strip():
        return bool(os.getenv("SMTP_FROM", "").strip())
    return is_smtp_configured()


def signup_allowed_emails() -> set[str]:
    return {value.strip().casefold() for value in os.getenv("SIGNUP_ALLOWED_EMAILS", "").split(",")
            if value.strip()}


def is_signup_otp_required() -> bool:
    if signup_allowed_emails():
        return True
    raw = os.getenv("REQUIRE_EMAIL_OTP", "").strip().lower()
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    return is_production_env() or is_email_delivery_enabled()


def get_google_client_id() -> str:
    cid = os.getenv("GOOGLE_CLIENT_ID", "").strip()
    if cid.lower() in ("", "your_google_client_id_here", "replace_me"):
        return ""
    return cid


def send_otp_email(
    to_email: str,
    code: str,
    purpose: Literal["register", "reset"],
) -> None:
    """One-time codes never appear in logs, API responses or mail subjects."""
    if not is_email_delivery_enabled():
        raise HTTPException(503, "Dịch vụ gửi mã qua email chưa sẵn sàng.")
    action = "đăng ký tài khoản" if purpose == "register" else "khôi phục mật khẩu"
    subject = f"ReviewPulse VN · Xác nhận {action}"
    body = (
        f"Mã xác nhận {action} ReviewPulse VN của bạn là {code}.\n\n"
        "Mã chỉ dùng được một lần trong 10 phút. Không chia sẻ mã với bất kỳ ai.\n"
        "Nếu bạn không yêu cầu thao tác này, hãy bỏ qua thư này."
    )
    key = os.getenv("RESEND_API_KEY", "").strip()
    try:
        if key:
            result = httpx.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {key}"},
                json={"from": os.environ["SMTP_FROM"].strip(), "to": [to_email],
                      "subject": subject, "text": body},
                timeout=12, follow_redirects=False, trust_env=False,
            )
            result.raise_for_status()
            return

        cfg = get_smtp_config()
        if not cfg:
            raise ValueError("SMTP unavailable")
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = str(cfg["sender"])
        msg["To"] = to_email
        msg.set_content(body)
        host, port = str(cfg["host"]), int(cfg["port"])
        context = ssl.create_default_context()
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=12, context=context)
        else:
            server = smtplib.SMTP(host, port, timeout=12)
        with server:
            if port != 465:
                server.starttls(context=context)
            server.login(str(cfg["user"]), str(cfg["password"]))
            server.send_message(msg)
    except (httpx.HTTPError, OSError, ValueError, RuntimeError) as exc:
        logger.warning("OTP delivery failed (%s)", type(exc).__name__)
        raise HTTPException(502, "Không thể gửi mã xác thực. Vui lòng thử lại sau.") from None
