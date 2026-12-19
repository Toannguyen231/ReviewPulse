"""Read-only ReviewPulse deployment checks. Run with the backend Python environment."""

import argparse
import re
from urllib.parse import urlsplit

import httpx


def origin(value: str) -> str:
    value = value.strip().rstrip("/")
    if re.fullmatch(r"https?://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?", value):
        url = urlsplit(value)
        if url.scheme == "https" or url.hostname in {"127.0.0.1", "localhost"}:
            if url.port != 0:
                return value
    raise argparse.ArgumentTypeError("Cần URL gốc HTTPS, bỏ đường dẫn và /api. HTTP chỉ dùng tại máy.")


def require(ok: bool, message: str) -> None:
    if not ok:
        raise ValueError(message)


def check(client: httpx.Client, api: str, web: str, expect_key: bool) -> None:
    def request(url: str, status: int, *, method: str = "GET", **headers: str) -> httpx.Response:
        response = client.request(method, url, headers=headers)
        require(
            response.status_code == status,
            f"{method} {url} trả HTTP {response.status_code}, cần {status}.",
        )
        return response

    health = request(api + "/api/health", 200, Origin=web)
    require(
        health.headers.get("access-control-allow-origin") == web,
        "Kiểm tra ALLOWED_ORIGINS trên Render và lưu lại với Save and deploy.",
    )
    data = health.json()
    require(
        isinstance(data, dict) and data.get("status") == "ok" and data.get("sample_available") is False,
        "Backend chưa sẵn sàng hoặc đang bật dữ liệu mẫu thử nghiệm (REVIEWPULSE_TEST_FIXTURES).",
    )
    require(
        data.get("model") == "Gemini",
        "Kiểm tra phản hồi /api/health (tên model công khai phải là 'Gemini').",
    )
    require(
        data.get("ai_configured") is expect_key,
        f"Kiểm tra GEMINI_API_KEY trên Render. Lần này cần ai_configured={expect_key}.",
    )
    print(f"[OK] Backend sẵn sàng, ẩn tên model nội bộ & tắt dữ liệu mẫu. ai_configured={expect_key}")

    providers = request(api + "/api/auth/providers", 200, Origin=web)
    pdata = providers.json()
    require(
        isinstance(pdata, dict)
        and isinstance(pdata.get("google_enabled"), bool)
        and isinstance(pdata.get("require_signup_otp"), bool)
        and providers.headers.get("cache-control") == "no-store",
        "Kiểm tra /api/auth/providers và Cache-Control.",
    )
    print(
        f"[OK] Cấu hình đăng nhập sẵn sàng (google_enabled={pdata['google_enabled']}, "
        f"require_signup_otp={pdata['require_signup_otp']})"
    )

    for source, status in ((web, 200), ("https://outside.invalid", 400)):
        preflight = request(
            api + "/api/analyze/stream",
            status,
            method="OPTIONS",
            Origin=source,
            **{
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        expected = web if source == web else None
        require(
            preflight.headers.get("access-control-allow-origin") == expected,
            "Phản hồi CORS không khớp với danh sách cho phép.",
        )
    print("[OK] CORS cho phép Dashboard và từ chối origin ngoài danh sách")

    for protected in ("/api/quota", "/api/admin/overview"):
        resp = request(api + protected, 401, Origin=web)
        require(
            resp.headers.get("cache-control") == "no-store"
            and resp.headers.get("access-control-allow-origin") == web,
            f"Kiểm tra Cache-Control và CORS của {protected}.",
        )
    print("[OK] API riêng & Quản trị yêu cầu xác thực JWT và trả no-store")

    page = request(web + "/", 200)
    entry = re.search(r'<script\b[^>]*\bsrc=["\'](/assets/index-[\w-]+\.js)["\']', page.text)
    require(
        "ReviewPulse VN" in page.text and entry is not None,
        "Không thấy bản build Vite. Kiểm tra Root Directory, domain và quyền truy cập Vercel.",
    )
    app_js = request(web + entry.group(1), 200)
    require(
        f'"{api}"' in app_js.text or f"'{api}'" in app_js.text,
        "Bản build không chứa đúng URL API. Sửa VITE_API_BASE_URL rồi Redeploy Production.",
    )
    require(
        "gemini-3.5-flash-lite" not in app_js.text,
        "Bản build Frontend không được chứa tên model nội bộ.",
    )
    mock_probe = client.get(web + "/mock-shop.html")
    require(
        "24 review, 6 review/trang" not in mock_probe.text,
        "Trang thử nghiệm mock-shop.html không được xuất hiện trên bản Production.",
    )
    print("[OK] Bản build Dashboard chứa đúng URL backend, không lộ model nội bộ và không chứa trang mẫu")


def main() -> int:
    parser = argparse.ArgumentParser(description="Kiểm tra bản triển khai bằng GET và OPTIONS.")
    parser.add_argument("--api", required=True, type=origin, help="URL gốc Render")
    parser.add_argument("--web", required=True, type=origin, help="URL gốc Vercel")
    parser.add_argument(
        "--expect-key",
        action="store_true",
        help="Kỳ vọng backend đã cấu hình GEMINI_API_KEY (không gọi tốn token Gemini).",
    )
    args = parser.parse_args()
    try:
        with httpx.Client(timeout=90, follow_redirects=False, trust_env=False) as client:
            check(client, args.api, args.web, args.expect_key)
    except (ValueError, httpx.HTTPError, httpx.InvalidURL) as exc:
        print(f"[LỖI] {exc}")
        return 1
    print("Tiếp theo, kiểm tra Neon, quyền Quản trị (ADMIN_USER_ID), thanh toán và Extension theo DEPLOY.md.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
