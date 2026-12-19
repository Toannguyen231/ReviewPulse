# Tài Liệu Bàn Giao Dự Án ReviewPulse VN cho ChatGPT

File này giúp bạn chuyển tiếp toàn bộ ngữ cảnh dự án **ReviewPulse VN (v2.0)** sang ChatGPT để tiếp tục phát triển mà không phải giải thích lại từ đầu.

## Trạng thái hiện tại sau Giai đoạn 4

- Đã có [hướng dẫn triển khai](DEPLOY.md) theo thứ tự GitHub, Neon, Render, Vercel, proxy, kiểm tra hai tài khoản, Extension và Gemini. Không có thao tác phát hành công khai hoặc cấu hình tài khoản cloud trong lần bàn giao này.
- [scripts/check_deploy.py](scripts/check_deploy.py) kiểm tra API, CORS, xác thực, URL trong bản build Vite và trang sản phẩm mẫu. Đã thử bằng FastAPI và bản build phục vụ ở hai cổng localhost, với dữ liệu tạm. Cờ `--expect-key` kiểm tra trạng thái cấu hình, không gửi yêu cầu Gemini.
- Khi có URL thật, xác minh sáu bảng trong Neon, IP sau proxy Render, tính riêng tư của hai shop và quyền truy cập hostname trong Chrome. Đăng ký hiện công khai. Trước khi bật key trả phí, cần đánh giá quyền đăng ký và hạn mức toàn dự án.

## Lịch sử Giai đoạn 3

- Xem [mục 9 của README](README.md#9-hạn-mức-ai-và-giới-hạn-yêu-cầu). Mỗi shop có 5 lượt phân tích và 3 lượt dùng chung Vision/Listing Rewrite mỗi ngày theo giờ Việt Nam. Hết lượt dùng Demo Mock. `GET /api/quota` cấp số liệu cho Sidebar.
- `backend/app/limits.py` áp dụng giới hạn theo phút cho IP và tài khoản. `storage.py` dùng chung bảng `usage_counters` trên SQLite và PostgreSQL. Mỗi tác vụ được giữ lượt trước khi gọi Gemini, kể cả khi nhà cung cấp trả lỗi. Không trừ lượt nếu thiếu key hoặc phải dùng Demo Mock ngay từ đầu.
- Đã thử SQLite và PostgreSQL 17 với các hàm Gemini mô phỏng cục bộ. Chưa triển khai Internet. Giai đoạn 4 cần kiểm tra địa chỉ IP thật sau proxy, giới hạn toàn dự án Gemini và kết nối Extension với tên miền thật.

## Lịch sử Giai đoạn 2

- Xem [mục 8 của README](README.md#8-tài-khoản-và-cơ-sở-dữ-liệu). Backend dùng Argon2id, JWT ngắn hạn và bảng phiên có thể thu hồi. `GET /api/health`, `GET /api/sample-preview`, đăng ký và đăng nhập cho phép truy cập công khai. Các API nghiệp vụ yêu cầu Bearer token.
- `storage.py` chọn SQLite khi `DATABASE_URL` trống hoặc PostgreSQL với schema riêng `reviewpulse`. Ba bảng cũ chưa có chủ sở hữu nằm riêng dưới tên `legacy_*` khi nâng cấp SQLite. Đã bỏ `SESSION_STORE` và lịch sử chung trong localStorage. Không lấy chủ shop từ dữ liệu người dùng gửi.
- Frontend có `AuthGate`, đăng xuất ở Sidebar, truy vấn báo cáo theo tài khoản. Popup đăng nhập riêng bằng cùng tài khoản. Không truyền JWT qua URL.
- Kiểm thử hai shop bằng SQLite và PostgreSQL 17 tạm, Chrome API mô phỏng và Dashboard thật trên localhost.

## Lịch sử Giai đoạn 1

- Xem [mục 7 của README](README.md#7-cấu-hình-giai-đoạn-1) để cấu hình `ALLOWED_ORIGINS`, `VITE_API_BASE_URL`, popup, Docker, Render và Vercel. Các phần dưới ghi lại trạng thái bản bàn giao gốc trước Giai đoạn 1.
- Đã tách mã bằng React.lazy, kiểm tra cả 8 tab với backend Docker chạy Demo Mock. Build không còn cảnh báo 500 kB. Pytest có thêm 3 kiểm thử CORS bên cạnh 12 kiểm thử gốc. Chạy `node --test tests/extension.test.cjs` để kiểm tra popup và service worker với API Chrome mô phỏng.
- Chưa triển khai lên Internet hoặc thử cấp quyền trên Chrome với domain thật. Chỉ dùng dữ liệu mẫu. Khi bắt đầu Giai đoạn 2, cần kiểm tra quyền sở hữu ở cả SQLite/PostgreSQL, `SESSION_STORE`, localStorage, extension, các API dùng `session_id` và cấu hình cảnh báo. Giai đoạn 3 sẽ bổ sung quota trước khi mở thử nghiệm nhiều shop.

---

## 1. Prompt mẫu copy-paste gửi cho ChatGPT (đính kèm file ZIP)

> Hãy đọc file `reviewpulse-vn-chatgpt-handoff.zip` mình đính kèm (đặc biệt là `CHATGPT_HANDOFF.md` và `README.md`). Đây là ứng dụng web full-stack **ReviewPulse VN (v2.0)** — Hệ thống Phân Tích Đánh Giá (Review) & Điểm Yếu Đối Thủ trên Sàn TMĐT Việt Nam (Shopee / TikTok Shop), đã hoàn thiện cả Backend FastAPI, Frontend React kiểu Metric.vn, SQLite, Bot Telegram/Webhook, AI Listing Rewriter, Multimodal Gemini Vision và Chrome Extension Manifest V3.
>
> **Yêu cầu bắt buộc khi bạn sửa hoặc thêm code:**
> 1. Giữ nguyên SDK **`google-genai`** (`from google import genai; from google.genai import types`) và model **`gemini-3.5-flash-lite`** (không dùng `google-generativeai` cũ hay `gemini-2.5-flash-lite`).
> 2. Giữ nguyên nguyên tắc **Hybrid AI**: Python luôn tự đếm số liệu, `%`, xu hướng tuần/tháng, cảnh báo biến động và chấm điểm `before_score`/`after_score`. Mọi hàm AI đều phải có chế độ Demo Mock tiếng Việt dự phòng khi thiếu `GEMINI_API_KEY`.
> 3. Giữ nguyên **Design System UI/UX Pro Max**: Light Mode BI (`#F8FAFC`, `#FFFFFF`, `#1E40AF`, `#D97706`, `#DC2626`), font `Fira Sans` + `Fira Code` (`font-mono-num` / `tabular-nums`), chỉ dùng icon SVG từ `lucide-react` — **không dùng emoji trong giao diện**.
> 4. Không thêm thư viện nặng nếu chưa hỏi trước; giữ tương thích với `pytest` (`12 passed`) và `npm run build`.
>
> Trước tiên hãy xác nhận bạn đã nắm cấu trúc dự án, rồi giúp mình làm tiếp: **[ĐIỀN YÊU CẦU TIẾP THEO CỦA BẠN Ở ĐÂY]**

---

## 2. Kiến trúc & Quy tắc bất biến (Must-keep Rules)

- **Stack thực tế:**
  - **Backend:** Python 3.13, FastAPI, Pydantic v2, `google-genai`, `pandas`, `openpyxl`, `httpx`, `python-dotenv`, SQLite stdlib (`sqlite3`).
  - **Frontend:** React 18, Vite 6, TypeScript 5.7, Tailwind CSS v4 (`@tailwindcss/vite`), Recharts 2.15, `lucide-react`.
  - **Chrome Extension:** Manifest V3 (`activeTab`, `scripting`, `storage`, `host_permissions` localhost `:8000`).
- **Môi trường Windows của máy người dùng:**
  - Phải gọi Python 3.13 bằng `backend\.venv\Scripts\python.exe` (lệnh `py` mặc định là Python 3.15 thiếu wheel).
  - Đường dẫn workspace chứa ký tự tiếng Việt (`căng`), nhớ bọc dấu ngoặc kép trong PowerShell.
- **Lưu ý bảo mật API / SSRF:**
  - Gói ZIP này **không chứa** `backend/.env`, `backend/data/*.db`, `.venv/`, `node_modules/` hay `dist/`.
  - `alerts.py` chặn webhook không phải `https://`, `localhost` và dải IP nội bộ.
  - Key Gemini dạng `AQ.` dùng trực tiếp `genai.Client(api_key=...)` (không bật `vertexai=True`).
- **Các nhãn chuẩn (`ISSUE_CATEGORIES` trong `backend/app/schemas.py`):**
  1. `Chất lượng sản phẩm`
  2. `Kích cỡ / Form dáng`
  3. `Đóng gói & Bảo quản`
  4. `Mô tả không đúng thực tế`
  5. `Giao hàng & Vận chuyển`
  6. `Tư vấn & CSKH`
  7. `Giá cả`
  8. `Khác`
- **Trạng thái kiểm tra gần nhất trước khi đóng gói:**
  - Backend: `12/12 passed` (`pytest tests -v`, chạy trên SQLite tạm qua `REVIEWPULSE_DB_PATH` và tắt Gemini live).
  - Frontend: `npm run build` (`tsc -b && vite build`) thành công mã `0`.
  - Audit emoji: `0` emoji trong `frontend/src` và `backend/app`.
  - Cảnh báo nhỏ đã biết: Vite cảnh báo chunk JS > `500 kB` (do Recharts gộp chung) — chưa bật code-splitting.

---

## 3. Bản đồ File & Toàn bộ API Endpoints

### File quan trọng
- `backend/app/main.py`: FastAPI entry point, CORS, in-memory cache + đồng bộ SQLite + auto-alert check.
- `backend/app/schemas.py`: Toàn bộ Pydantic schema cho API và Gemini Structured Output.
- `backend/app/cleaner.py`: Đọc CSV/Excel in-memory + lọc rác/cày xu thông minh.
- `backend/app/aggregator.py`: Tính KPI, nhóm lỗi/khen, cảm xúc, xu hướng tuần/tháng (`weekly`, `monthly`, `spike_alerts`).
- `backend/app/ai_service.py`: Phân loại batch 35 review, AI Listing Rewriter (`score_listing_python`), Multimodal Gemini Vision (`_make_png_bytes` cho sample presets + `types.Part.from_bytes`).
- `backend/app/storage.py`: SQLite (`analysis_sessions`, `alert_settings`, `alert_logs`).
- `backend/app/alerts.py`: Format digest tiếng Việt + gửi Telegram Bot / HTTPS Webhook.
- `frontend/src/App.tsx` & `frontend/src/components/AppShell.tsx`: App shell 8 tab kiểu Metric.vn.
- `frontend/src/utils/analytics.ts`: Hàm tính điểm VOC, phân bổ sao, rủi ro SKU, mẫu CSKH 1–2 sao (đã căn chỉnh đúng `ISSUE_CATEGORIES`).
- `chrome-extension/`: `manifest.json`, `background.js`, `extractor.js`, `collector_widget.js`, `popup.*`.

### Danh sách API Endpoints (13 routes)
| Method | Path | Chức năng |
| --- | --- | --- |
| `GET` | `/api/health` | Kiểm tra trạng thái backend, `ai_configured`, model đang dùng |
| `GET` | `/api/sample-preview` | Xem trước 5 dòng đầu của `sample_shopee_reviews.csv` |
| `POST` | `/api/analyze/sync` | Phân tích đồng bộ (file CSV/Excel, `raw_text` hoặc `use_sample=true`) |
| `POST` | `/api/analyze/stream` | Phân tích trả tiến độ dạng NDJSON stream theo từng bước |
| `POST` | `/api/analyze/extension` | Nhận mảng review từ Chrome Extension, lưu session và trả `session_id` |
| `GET` | `/api/sessions` | Danh sách lịch sử phiên phân tích từ SQLite (mới nhất trước) |
| `GET` | `/api/sessions/{session_id}` | Lấy chi tiết 1 phiên phân tích (RAM -> fallback SQLite) |
| `DELETE` | `/api/sessions/{session_id}` | Xóa 1 phiên khỏi RAM và SQLite |
| `POST` | `/api/listing/rewrite` | Chấm điểm & viết lại tiêu đề SEO, 5 bullets, mô tả đầy đủ, FAQ |
| `POST` | `/api/vision/analyze` | Phân tích tối đa 6 ảnh review (`.png`/`.jpg`/`.webp`) hoặc `sample_case` |
| `GET` | `/api/alerts/config` | Lấy cấu hình Telegram/Webhook (token đã che) & 15 log gần nhất |
| `POST` | `/api/alerts/config` | Cập nhật cấu hình cảnh báo vào SQLite |
| `POST` | `/api/alerts/test` | Gửi thử cảnh báo thật (`dry_run=false`) hoặc mô phỏng (`dry_run=true`) |

*(Lưu ý: Extension `chrome-extension/` phụ thuộc trực tiếp vào `POST /api/analyze/extension` và `GET /api/sessions/{session_id}` — giữ tương thích ngược khi chỉnh sửa.)*

---

## 4. Gợi ý hướng phát triển tiếp theo

1. **Tối ưu bundle Frontend (code-splitting):** dùng `React.lazy` / `Suspense` cho các tab nặng chứa Recharts (`CompetitorCompareView`, `TrendChartSection`) để xóa cảnh báo chunk `> 500 kB`.
2. **Xác thực người dùng & Đa cửa hàng (Multi-shop Workspace):** thêm đăng nhập JWT/Supabase Auth để mỗi chủ shop quản lý kho báo cáo, ngưỡng Bot và lịch sử riêng.
3. **Theo dõi định kỳ & so sánh giữa các lần quét (Snapshot Diff):** lưu nhiều lần quét của cùng 1 URL sản phẩm để đo xem sau khi sửa mô tả/đóng gói, tỷ lệ 1–2 sao có giảm thật không.
4. **Đưa lên Internet (Deploy MVP):** Backend FastAPI lên Render / Fly.io / Railway (chuyển SQLite sang PostgreSQL hoặc volume bền vững); Frontend React lên Cloudflare Pages / Vercel.
5. **Kiểm thử Live E2E:** Test `Chrome Extension v1.1` trên trang Shopee thực tế và test `Gemini Vision` bằng ảnh chụp review thực tế.
