"""Short-lived JWT bearer tokens, Google OAuth Sign-In, Email OTP & Password Reset."""

from __future__ import annotations

import hmac
import os
import re
import secrets
import time
from functools import partial
from threading import BoundedSemaphore
from typing import Annotated, Literal

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, TypeAdapter, ValidationError, model_validator

from . import storage
from .schemas import PlatformChoice
from .mailer import (
    get_google_client_id,
    is_email_delivery_enabled,
    is_production_env,
    is_signup_otp_required,
    is_smtp_configured,
    send_otp_email,
    signup_allowed_emails,
)

router = APIRouter(prefix="/api/auth", tags=["Tài khoản"])
_bearer = HTTPBearer(auto_error=False)
_hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1, type=Type.ID)
_hash_slots = BoundedSemaphore(3)
_dummy_hash = _hasher.hash(secrets.token_urlsafe(32))
_local_key = secrets.token_urlsafe(48)

ISSUER = "reviewpulse-vn"
AUDIENCE = "reviewpulse-api"
TOKEN_LIFETIME = 60 * 60
OTP_LIFETIME = 10 * 60
EXT_CODE_LIFETIME = 3 * 60
PAIR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
EXTENSION_ROUTES = {
    ("GET", "/api/auth/me"), ("POST", "/api/auth/logout"),
    ("GET", "/api/quota"), ("POST", "/api/analyze/extension"),
    ("POST", "/api/alerts/monitor-check"), ("DELETE", "/api/alerts/watchlist"),
}
_email_adapter = TypeAdapter(EmailStr)


def signing_key() -> str:
    key = os.getenv("JWT_SECRET_KEY", "").strip()
    if not key and not is_production_env():
        return _local_key
    if len(key.encode()) < 32:
        raise RuntimeError("Cần đặt JWT_SECRET_KEY ngẫu nhiên, tối thiểu 32 byte.")
    return key


def _hash_verification_code(scope: str, raw_code: str) -> str:
    payload = f"{scope}:{raw_code.strip()}".encode("utf-8")
    return hmac.digest(signing_key().encode("utf-8"), payload, "sha256").hex()


def identity_hashes_for_user(email: str, google_sub: str | None = None) -> list[str]:
    """Opaque HMAC digests for anti-abuse continuity across self-delete/re-signup without keeping PII."""
    hashes = [_hash_verification_code("id_email", email.strip().casefold())]
    if google_sub and str(google_sub).strip():
        hashes.append(_hash_verification_code("id_gsub", str(google_sub).strip()))
    return hashes


_WEAK_PASSWORD_FRAGMENTS = (
    "123456",
    "654321",
    "qwerty",
    "asdfgh",
    "zxcvbn",
    "password",
    "matkhau",
    "reviewpulse",
    "admin123",
    "iloveyou",
)


def _validate_password_policy(password: str, *, email: str = "") -> None:
    if not 12 <= len(password) <= 128 or not password.strip() or password != password.strip():
        raise HTTPException(
            422,
            "Mật khẩu cần từ 12 đến 128 ký tự và không chứa khoảng trắng thừa ở đầu hoặc cuối.",
        )
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in password):
        raise HTTPException(422, "Mật khẩu không được chứa ký tự điều khiển.")
    has_upper = any("A" <= ch <= "Z" for ch in password)
    has_lower = any("a" <= ch <= "z" for ch in password)
    has_digit = any(ch.isdigit() for ch in password)
    has_special = any(not ch.isalnum() and not ch.isspace() for ch in password)
    if not (has_upper and has_lower and has_digit and has_special):
        raise HTTPException(
            422,
            "Mật khẩu cần tối thiểu 12 ký tự gồm đủ chữ HOA, chữ thường, chữ số và ký tự đặc biệt (ví dụ !@#$%).",
        )
    lowered = password.casefold()
    if re.search(r"(.)\1{3,}", lowered):
        raise HTTPException(
            422,
            "Mật khẩu không được chứa 4 ký tự giống nhau liên tiếp.",
        )
    if any(frag in lowered for frag in _WEAK_PASSWORD_FRAGMENTS):
        raise HTTPException(
            422,
            "Mật khẩu chứa chuỗi quá phổ biến dễ bị đoán. Vui lòng chọn cụm ký tự khó hơn.",
        )
    if email:
        local_part = email.split("@", 1)[0].strip().casefold()
        local_alnum = re.sub(r"[^a-z0-9]", "", local_part)
        if len(local_alnum) >= 4 and local_alnum in re.sub(r"[^a-z0-9]", "", lowered):
            raise HTTPException(
                422,
                "Mật khẩu không được chứa tên email đăng nhập của bạn.",
            )


def validate_and_normalize_email(raw_email: str) -> str:
    try:
        return str(_email_adapter.validate_python(raw_email.strip())).casefold()
    except ValidationError as exc:
        raise HTTPException(422, "Địa chỉ email không hợp lệ.") from exc


def parse_device_label(user_agent: str | None) -> str:
    """Safely map untrusted User-Agent headers onto a compact allowlisted label."""
    ua = (user_agent or "").lower()
    if "edg/" in ua or "edge/" in ua:
        browser = "Edge"
    elif "firefox/" in ua:
        browser = "Firefox"
    elif "chrome/" in ua or "chromium/" in ua:
        browser = "Chrome"
    elif "safari/" in ua:
        browser = "Safari"
    else:
        browser = "Trình duyệt web"

    if "windows" in ua:
        os_name = "Windows"
    elif "android" in ua:
        os_name = "Android"
    elif "iphone" in ua or "ipad" in ua or "ios" in ua:
        os_name = "iOS"
    elif "mac os x" in ua or "macintosh" in ua:
        os_name = "macOS"
    elif "linux" in ua:
        os_name = "Linux"
    else:
        os_name = ""

    return f"{browser} · {os_name}" if os_name else browser


def session_ref_for_jti(jti: str) -> str:
    """Opaque HMAC-derived session identifier so raw JWT `jti` values never leave the server."""
    return hmac.digest(
        signing_key().encode("utf-8"),
        f"session_ref:{jti}".encode("utf-8"),
        "sha256",
    ).hex()[:24]


def verify_password_constant_time(stored_hash: str, candidate: str) -> bool:
    if len(candidate) > 128:
        return False
    is_argon = stored_hash.startswith("$argon2")
    target = stored_hash if is_argon else _dummy_hash
    try:
        with _hash_slots:
            _hasher.verify(target, candidate)
    except (VerificationError, InvalidHashError):
        return False
    return is_argon


def hash_password_checked(password: str, *, email: str = "") -> str:
    _validate_password_policy(password, email=email)
    with _hash_slots:
        return _hasher.hash(password)


def verify_google_id_token(credential: str, client_id: str) -> dict[str, object]:
    """Cryptographically verify a Google Identity Services ID token against GOOGLE_CLIENT_ID."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token as google_id_token

    return google_id_token.verify_oauth2_token(
        credential,
        partial(google_requests.Request(), timeout=8),
        audience=client_id,
    )


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: SecretStr
    for_extension: bool = False
    remember_device: bool = False


class RegisterCredentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: SecretStr
    otp_code: str = ""
    display_name: str = Field(default="", max_length=80)
    primary_platform: PlatformChoice = "Shopee"
    industry: str = Field(default="", max_length=60)
    contact_phone: str = Field(default="", max_length=20)

    @model_validator(mode="after")
    def clean_profile_fields(self) -> "RegisterCredentials":
        self.display_name = self.display_name.strip()
        self.industry = self.industry.strip()
        self.contact_phone = self.contact_phone.strip()
        for value in (self.display_name, self.industry, self.contact_phone):
            if any(ord(ch) < 32 or ord(ch) == 127 for ch in value):
                raise ValueError("Thông tin không được chứa ký tự điều khiển.")
        if self.contact_phone and not re.fullmatch(r"[0-9+\-\s()]{8,20}", self.contact_phone):
            raise ValueError("Số điện thoại liên hệ không hợp lệ.")
        return self


class GoogleLoginInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    credential: SecretStr


class SendOtpInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    purpose: Literal["register", "reset"]


class SendOtpResponse(BaseModel):
    sent: bool = True
    delivery: Literal["email"] = "email"
    expires_in: int = OTP_LIFETIME
    message: str


class ResetPasswordInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    otp_code: str
    new_password: SecretStr


class ExtensionPairCodeResponse(BaseModel):
    code: str
    expires_in: int


class ExtensionExchangeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: SecretStr
    remember_device: bool = False


class AuthProvidersResponse(BaseModel):
    google_enabled: bool
    google_client_id: str
    smtp_configured: bool
    require_signup_otp: bool
    email_delivery_enabled: bool
    email_signup_enabled: bool
    signup_by_invitation: bool
    registration_open: bool = True


class Shop(BaseModel):
    id: str
    email: str
    display_name: str = ""
    role: Literal["user", "admin"] = "user"
    plan: Literal["free", "pro", "business"] = "free"
    plan_expires_at: int = 0
    credit_balance: int = 0
    credit_expires_at: int = 0


class AuthSession(Shop):
    jti: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: int
    user: Shop


def _issue_token_for_user(
    user: dict[str, object],
    *,
    extension: bool = False,
    signed_in: bool = False,
    remember_device: bool = False,
    device_label: str = "",
) -> TokenResponse:
    user_id = str(user["id"])
    email = str(user["email"])
    display_name = str(user.get("display_name") or "")
    if not user.get("is_active"):
        raise HTTPException(403, "Tài khoản này đã bị tạm khóa.")
    role = "admin" if signed_in and not extension and user.get("role") == "admin" else "user"
    raw_plan = str(user.get("plan") or "free")
    plan: Literal["free", "pro", "business"] = (
        raw_plan if raw_plan in ("free", "pro", "business") else "free"  # type: ignore[assignment]
    )
    plan_expires_at = int(user.get("plan_expires_at") or 0)
    credit_balance = int(user.get("credit_balance") or 0)
    credit_expires_at = int(user.get("credit_expires_at") or 0)

    now = int(time.time())
    expires_at = now + (7 * 86400 if extension and remember_device else TOKEN_LIFETIME)
    jti = secrets.token_urlsafe(24)
    scope = "extension" if extension else "dashboard"
    token = jwt.encode(
        {
            "iss": ISSUER,
            "aud": AUDIENCE,
            "sub": user_id,
            "jti": jti,
            "iat": now,
            "exp": expires_at,
            "scope": scope,
            "owner": role == "admin",
        },
        signing_key(),
        algorithm="HS256",
    )
    if not storage.start_auth_session(
        user_id,
        jti,
        expires_at,
        str(user["password_hash"]),
        scope=scope,
        device_label=device_label,
    ):
        raise _unauthorized()
    return TokenResponse(
        access_token=token,
        expires_at=expires_at,
        user=Shop(
            id=user_id,
            email=email,
            display_name=display_name,
            role=role,
            plan=plan,
            plan_expires_at=plan_expires_at,
            credit_balance=credit_balance,
            credit_expires_at=credit_expires_at,
        ),
    )


def issue_rotated_token_for_user(
    user: dict[str, object], *, keep_admin: bool, device_label: str,
) -> TokenResponse:
    return _issue_token_for_user(user, signed_in=keep_admin, device_label=device_label)


def _unauthorized() -> HTTPException:
    return HTTPException(
        401,
        "Vui lòng đăng nhập lại.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def current_shop(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> AuthSession:
    if not credentials:
        raise _unauthorized()
    try:
        claims = jwt.decode(
            credentials.credentials,
            signing_key(),
            algorithms=["HS256"],
            issuer=ISSUER,
            audience=AUDIENCE,
            options={"require": ["exp", "iat", "sub", "jti", "iss", "aud", "scope"]},
        )
    except jwt.InvalidTokenError:
        raise _unauthorized() from None
    if claims["scope"] not in ("extension", "dashboard"):
        raise _unauthorized()
    path = request.scope["path"].removeprefix(request.scope.get("root_path", ""))
    if claims["scope"] == "extension" and (request.method, path) not in EXTENSION_ROUTES:
        raise HTTPException(403, "Phiên tiện ích không có quyền thực hiện thao tác này.")
    user = storage.session_user(claims["sub"], claims["jti"])
    if not user:
        raise _unauthorized()
    owner = claims["scope"] == "dashboard" and claims.get("owner") is True and user["role"] == "admin"
    return AuthSession(
        id=str(user["id"]),
        email=str(user["email"]),
        display_name=str(user.get("display_name") or ""),
        role="admin" if owner else "user",
        plan=user["plan"],
        plan_expires_at=int(user.get("plan_expires_at") or 0),
        credit_balance=int(user.get("credit_balance") or 0),
        credit_expires_at=int(user.get("credit_expires_at") or 0),
        jti=claims["jti"],
    )


CurrentShop = Annotated[AuthSession, Depends(current_shop)]


def current_admin(shop: CurrentShop) -> AuthSession:
    if shop.role != "admin":
        raise HTTPException(403, "Chức năng này chỉ dành cho Quản trị viên hệ thống.")
    return shop


CurrentAdmin = Annotated[AuthSession, Depends(current_admin)]


@router.get("/providers", response_model=AuthProvidersResponse)
def auth_providers() -> AuthProvidersResponse:
    client_id = get_google_client_id()
    email_delivery = is_email_delivery_enabled()
    otp_required = is_signup_otp_required()
    reg_open = storage.is_registration_open()
    return AuthProvidersResponse(
        google_enabled=bool(client_id),
        google_client_id=client_id,
        smtp_configured=is_smtp_configured(),
        require_signup_otp=otp_required,
        email_delivery_enabled=email_delivery,
        email_signup_enabled=reg_open and (email_delivery or not otp_required),
        signup_by_invitation=bool(signup_allowed_emails()),
        registration_open=reg_open,
    )


def _signup_permitted(email: str) -> bool:
    if not storage.is_registration_open():
        return False
    allowed = signup_allowed_emails()
    return not allowed or email in allowed


def _require_email_signup(email: str) -> None:
    if not storage.is_registration_open():
        raise HTTPException(403, "Hệ thống đang tạm khóa đăng ký tài khoản mới.")
    if not _signup_permitted(email):
        raise HTTPException(403, "Đăng ký hiện chỉ dành cho địa chỉ email được mời.")
    if is_signup_otp_required() and not is_email_delivery_enabled():
        raise HTTPException(503, "Đăng ký qua email hiện chưa khả dụng.")


def _deliver_code(
    email: str, purpose: Literal["register", "reset"], user_id: str = "",
) -> None:
    code = f"{secrets.randbelow(1_000_000):06d}"
    kind = f"{purpose}_otp"
    digest = _hash_verification_code(f"{kind}:{email}", code)
    storage.store_verification_code(kind, email, digest, int(time.time()) + OTP_LIFETIME, user_id)
    try:
        send_otp_email(email, code, purpose)
    except HTTPException:
        storage.revoke_otp_code(kind, email, digest)
        if purpose != "reset":
            raise


@router.post("/send-otp", response_model=SendOtpResponse)
def send_otp(data: SendOtpInput, background_tasks: BackgroundTasks) -> SendOtpResponse:
    email = data.email.casefold()
    if data.purpose == "register":
        _require_email_signup(email)
    if not is_email_delivery_enabled():
        raise HTTPException(503, "Dịch vụ gửi mã qua email chưa sẵn sàng.")

    # Separate per-address OTP scopes by purpose so register requests cannot block password resets.
    now = int(time.time())
    end = now - now % 3600 + 3600
    otp_scope = f"otp_mail:{data.purpose}"
    subject = _hash_verification_code(otp_scope, email)
    if not storage.reserve_usage(otp_scope, subject, now, end, 5):
        raise HTTPException(429, "Đã đạt giới hạn gửi thư. Vui lòng thử lại sau.",
                            headers={"Retry-After": str(end - now)})
    user = storage.find_user(email)
    if data.purpose == "reset":
        # Return the same public response regardless of existence, lock state or delivery result.
        if user and user["is_active"] and user["allow_password_reset"]:
            background_tasks.add_task(_deliver_code, email, "reset", user["id"])
        return SendOtpResponse(message=(
            "Nếu địa chỉ này hỗ trợ đặt lại mật khẩu, bạn sẽ nhận được mã khôi phục "
            "có hiệu lực 10 phút. Nếu đã đăng ký với Google, hãy đăng nhập bằng Google."
        ))

    if user:
        raise HTTPException(409, "Email đã được đăng ký. Vui lòng đăng nhập.")
    _deliver_code(email, "register")
    return SendOtpResponse(message="Mã xác thực đã được gửi qua email, có hiệu lực 10 phút.")


@router.post("/register", status_code=201)
def register(data: RegisterCredentials, request: Request) -> TokenResponse:
    email = data.email.casefold()
    _require_email_signup(email)
    password = data.password.get_secret_value()
    _validate_password_policy(password, email=email)

    otp_clean = re.sub(r"\s+", "", data.otp_code or "")
    if is_signup_otp_required() or otp_clean:
        if not re.fullmatch(r"\d{6}", otp_clean):
            raise HTTPException(
                400,
                "Vui lòng nhập mã xác thực OTP 6 chữ số đã gửi tới email của bạn.",
            )
        expected_hash = _hash_verification_code(f"register_otp:{email}", otp_clean)
        if not storage.consume_otp_code("register_otp", email, expected_hash):
            raise HTTPException(
                400,
                "Mã xác thực OTP không đúng, đã quá số lần thử hoặc đã hết hạn.",
            )

    with _hash_slots:
        password_hash = _hasher.hash(password)
    created = storage.create_user(
        email,
        password_hash,
        display_name=data.display_name,
        primary_platform=data.primary_platform,
        industry=data.industry,
        contact_phone=data.contact_phone,
        identity_hashes=identity_hashes_for_user(email),
    )
    if not created:
        raise HTTPException(409, "Email đã được đăng ký. Vui lòng đăng nhập.")
    return _issue_token_for_user(
        created,
        device_label=parse_device_label(request.headers.get("user-agent")),
    )


@router.post("/login")
def login(data: Credentials, request: Request) -> TokenResponse:
    email_key = data.email.casefold()
    now = int(time.time())
    window_end = now - now % 300 + 300
    email_subject = _hash_verification_code("login_email", email_key)
    if not storage.reserve_usage("login_email", email_subject, now, window_end, 15):
        raise HTTPException(
            429,
            "Tài khoản này đang thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ít phút.",
            headers={"Retry-After": str(window_end - now)},
        )
    user = storage.find_user(email_key)
    password = data.password.get_secret_value()
    invalid = HTTPException(401, "Email hoặc mật khẩu không đúng.")
    stored_hash = str(user.get("password_hash", "")) if user else ""
    if not verify_password_constant_time(stored_hash, password) or not user:
        raise invalid
    if not user.get("is_active", True):
        raise HTTPException(403, "Tài khoản này đã bị tạm khóa. Vui lòng liên hệ Quản trị viên.")
    return _issue_token_for_user(
        user,
        extension=data.for_extension,
        signed_in=True,
        remember_device=data.remember_device,
        device_label=parse_device_label(request.headers.get("user-agent")),
    )


@router.post("/google", response_model=TokenResponse)
def google_login(data: GoogleLoginInput, request: Request) -> TokenResponse:
    client_id = get_google_client_id()
    if not client_id:
        raise HTTPException(
            503,
            "Tính năng đăng nhập bằng Google hiện chưa khả dụng.",
        )
    raw_token = data.credential.get_secret_value().strip()
    if not raw_token or len(raw_token) > 16384:
        raise HTTPException(401, "Không nhận được mã xác thực từ Google.")

    try:
        claims = verify_google_id_token(raw_token, client_id)
    except Exception:
        raise HTTPException(
            401,
            "Xác thực Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.",
        ) from None

    issuer = str(claims.get("iss", ""))
    try:
        email = _email_adapter.validate_python(claims.get("email")).casefold()
    except ValidationError:
        raise HTTPException(401, "Địa chỉ email Google không hợp lệ.") from None
    subject = claims.get("sub")
    hosted = claims.get("hd")
    if (
        issuer not in ("accounts.google.com", "https://accounts.google.com")
        or claims.get("aud") != client_id
        or not isinstance(subject, str) or not subject.strip() or len(subject) > 255
        or claims.get("email_verified") is not True
        or not (email.endswith("@gmail.com") or (isinstance(hosted, str) and hosted.strip()))
    ):
        raise HTTPException(
            401,
            "Hãy dùng Gmail hoặc Google Workspace đã xác minh, hoặc đăng nhập bằng email.",
        )

    allowed = _signup_permitted(email)
    user = storage.find_or_create_oauth_user(
        email,
        subject,
        allow_signup=allowed,
        identity_hashes=identity_hashes_for_user(email, subject),
    )
    if not user:
        if not storage.is_registration_open():
            raise HTTPException(403, "Hệ thống đang tạm khóa đăng ký tài khoản mới.")
        if not allowed:
            raise HTTPException(403, "Đăng ký hiện chỉ dành cho địa chỉ email được mời.")
        raise HTTPException(409, "Email đã có tài khoản khác. Hãy thử đăng nhập bằng mật khẩu hoặc chọn Quên mật khẩu.")
    if not user.get("is_active", True):
        raise HTTPException(403, "Tài khoản này đã bị tạm khóa. Vui lòng liên hệ Quản trị viên.")
    return _issue_token_for_user(
        user,
        signed_in=True,
        device_label=parse_device_label(request.headers.get("user-agent")),
    )


@router.post("/reset-password", response_model=TokenResponse)
def reset_password(data: ResetPasswordInput, request: Request) -> TokenResponse:
    email = data.email.casefold()
    new_password = data.new_password.get_secret_value()
    _validate_password_policy(new_password, email=email)

    otp_clean = re.sub(r"\s+", "", data.otp_code or "")
    if not re.fullmatch(r"\d{6}", otp_clean):
        raise HTTPException(400, "Mã xác thực OTP phải gồm đúng 6 chữ số.")

    expected_hash = _hash_verification_code(f"reset_otp:{email}", otp_clean)
    if not storage.consume_otp_code("reset_otp", email, expected_hash):
        raise HTTPException(
            400,
            "Mã xác thực OTP không đúng, đã quá số lần thử hoặc đã hết hạn.",
        )

    with _hash_slots:
        password_hash = _hasher.hash(new_password)
    updated = storage.update_user_password(email, password_hash)
    if not updated:
        raise HTTPException(400, "Không thể đặt lại mật khẩu cho địa chỉ email này.")
    if not updated.get("is_active", True):
        raise HTTPException(403, "Tài khoản này đã bị tạm khóa. Vui lòng liên hệ Quản trị viên.")
    return _issue_token_for_user(
        updated,
        device_label=parse_device_label(request.headers.get("user-agent")),
    )


@router.post("/extension-code", response_model=ExtensionPairCodeResponse)
def create_extension_pair_code(shop: CurrentShop) -> ExtensionPairCodeResponse:
    raw = "".join(secrets.choice(PAIR_ALPHABET) for _ in range(8))
    formatted = f"{raw[:4]}-{raw[4:]}"
    code_hash = _hash_verification_code("ext_pair", raw)
    expires_at = int(time.time()) + EXT_CODE_LIFETIME
    storage.store_verification_code(
        "ext_pair",
        code_hash,
        code_hash,
        expires_at,
        user_id=shop.id,
    )
    return ExtensionPairCodeResponse(code=formatted, expires_in=EXT_CODE_LIFETIME)


@router.post("/extension-exchange", response_model=TokenResponse)
def exchange_extension_pair_code(data: ExtensionExchangeInput, request: Request) -> TokenResponse:
    normalized = re.sub(r"[^A-Z0-9]", "", data.code.get_secret_value().upper())
    if len(normalized) != 8:
        raise HTTPException(401, "Mã kết nối Extension phải gồm 8 ký tự (ví dụ: ABCD-2345).")
    code_hash = _hash_verification_code("ext_pair", normalized)
    user = storage.consume_extension_pair_code(code_hash)
    if not user:
        raise HTTPException(401, "Mã kết nối Extension không đúng, đã dùng hoặc đã hết hạn.")
    return _issue_token_for_user(
        user,
        extension=True,
        remember_device=data.remember_device,
        device_label=parse_device_label(request.headers.get("user-agent")),
    )


@router.get("/me", response_model=Shop)
def me(shop: CurrentShop) -> Shop:
    return Shop(
        id=shop.id,
        email=shop.email,
        display_name=shop.display_name,
        role=shop.role,
        plan=shop.plan,
        plan_expires_at=shop.plan_expires_at,
        credit_balance=shop.credit_balance,
        credit_expires_at=shop.credit_expires_at,
    )


@router.post("/logout", status_code=204)
def logout(shop: CurrentShop) -> Response:
    storage.end_auth_session(shop.id, shop.jti)
    return Response(status_code=204)
