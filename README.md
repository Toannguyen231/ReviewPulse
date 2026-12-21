# ReviewPulse VN (v2.1 — Production Ready)

Hệ thống **Phân Tích Đánh Giá (Review) & Điểm Yếu Đối Thủ trên Sàn TMĐT Việt Nam** (Shopee / TikTok Shop / Lazada / Tiki) theo phong cách Dashboard SaaS kiểu **Metric.vn**, xây dựng trên kiến trúc **Hybrid AI** để tối ưu chi phí token, bảo mật đa tài khoản, ẩn model nội bộ và sẵn sàng thu phí thuê bao.

> Xem [DEPLOY.md](DEPLOY.md) để triển khai lên **Render + Neon PostgreSQL + Vercel**, cấu hình **Google Sign-In**, **Email OTP (Resend/SMTP)**, **Quản trị viên (`ADMIN_USER_ID`)** và đối soát chuyển khoản.

---

## 1. Kiến trúc Hybrid AI

Toàn bộ luồng AI và thống kê đều tuân thủ nguyên tắc tách bạch:

1. **Python thuần (`cleaner.py`, `aggregator.py`, `ai_service.py`)**:
   - Đọc `.csv` / `.xlsx` ngay trên RAM (hỗ trợ UTF-8, tiếng Việt và tên cột đa dạng) hoặc văn bản dán trực tiếp.
   - Lọc bỏ bình luận rác/cày xu (`nhận xu`, `mang tính chất minh họa`, `< 8` ký tự, lặp ký tự vô nghĩa, trùng lặp); riêng đánh giá dài (`>= 85` ký tự) có nhận xét thực tế phía sau câu mở đầu cày xu vẫn được giữ lại.
   - **Tự đếm 100%** số lượng, `%`, phân bổ sao, rủi ro theo SKU/phân loại hàng, xu hướng theo tuần/tháng, cảnh báo biến động (`spike_alerts`), `defect_counts` ảnh lỗi và điểm chấm mô tả `before_score` / `after_score`. **AI không bao giờ tự đếm số.**
2. **Gemini (`google-genai` SDK — ẩn tên model nội bộ với người dùng thường)**:
   - Nội bộ máy chủ chạy `GEMINI_MODEL` (mặc định `gemini-3.5-flash-lite`), nhưng mọi giao diện và API công khai chỉ hiển thị thương hiệu **`Gemini`** (hoặc **`Bộ phân tích tiêu chuẩn`** khi dùng chế độ dự phòng).
   - Phân loại từng lô **35 bình luận** bằng **Structured JSON Output (Pydantic Schema)**.
   - Viết lại trang sản phẩm (`AI Listing Rewriter`) và đọc trực tiếp ảnh review đã làm sạch EXIF/pixel (`Multimodal Vision`).
   - Luôn có **Bộ phân tích tiêu chuẩn cục bộ** dự phòng nếu chưa cấu hình `GEMINI_API_KEY`, chạm trần ngân sách `GEMINI_DAILY_CALL_LIMIT` hoặc khi shop hết lượt ngày.

---

## 2. 10 phân hệ trên Dashboard (SaaS + Billing + Owner Admin)

1. **Tổng quan sản phẩm (VOC Dashboard)**: Điểm sức khỏe VOC (0–100), phân bổ 5→1 sao, cảnh báo rủi ro theo SKU/phân loại hàng, 4 thẻ KPI, biểu đồ cột ngang/Donut tương tác, **biểu đồ xu hướng lỗi theo tuần/tháng & cảnh báo tăng đột biến**, báo cáo đề xuất hành động, xuất CSV/Markdown và bảng trích dẫn gốc.
2. **Nạp & Quét dữ liệu**: Kéo-thả CSV/Excel (`.csv`, `.xlsx`, tối đa 5 MB / 3.000 đánh giá) hoặc dán bình luận thực tế của shop. Toàn bộ nút/tệp dữ liệu mẫu đồ chơi đã được gỡ khỏi giao diện người dùng.
3. **So sánh đối thủ**: Chọn 2 báo cáo đã lưu (*SP của shop vs Đối thủ*) để đối chiếu điểm VOC, `%` tiêu cực, biểu đồ cột ghép và rút ra cơ hội đánh thẳng vào điểm yếu đối thủ.
4. **Soi ảnh lỗi (Vision)**: Kéo-thả ảnh `.png`/`.jpg`/`.webp` (tối đa 6 ảnh x 5 MB, tự động nén/lọc EXIF bằng Pillow), hỗ trợ **`Ctrl + V` dán ảnh chụp màn hình trực tiếp**.
5. **Tối ưu mô tả & CSKH (AI Listing Rewriter)**: Chấm điểm mô tả trước/sau, chỉ ra điểm yếu, tạo tiêu đề SEO, 5 gạch đầu dòng chốt đơn, toàn bộ mô tả copy 1-click, 3 cặp FAQ và bộ kịch bản trả lời đánh giá 1–2 sao.
6. **Cảnh báo Bot & DB (Telegram / Webhook)**: Lưu phiên phân tích, ngưỡng cảnh báo và nhật ký riêng theo tài khoản trong SQLite hoặc PostgreSQL; hỗ trợ gửi thật qua Telegram Bot / HTTPS Webhook hoặc chạy mô phỏng (`dry_run`).
7. **Kho báo cáo đã lưu**: Tự đồng bộ lịch sử của shop với máy chủ (`GET /api/sessions`, `DELETE /api/sessions/{id}`), tìm kiếm tên sản phẩm, mở lại hoặc chuyển sang So sánh đối thủ.
8. **Chrome Extension (v2.2, Manifest V3)**: Đăng nhập bằng Email/Mật khẩu hoặc **Mã kết nối 1 lần 8 ký tự** (hỗ trợ tài khoản Google, token phạm vi hẹp `scope=extension`), thanh gom nổi Shadow DOM và tự lật trang an toàn.
9. **Gói & Thanh toán (`BillingView` — dành cho chủ shop)**: Hiển thị gói hiện tại (`FREE` / `PRO` / `BUSINESS`), hạn mức ngày, chọn kỳ hạn 1–12 tháng, tạo mã đơn chuyển khoản duy nhất `RP...` và theo dõi trạng thái đối soát.
10. **Quản trị hệ thống (`AdminConsoleView` — chỉ hiển thị cho `ADMIN_USER_ID`)**: Thống kê tổng shop, số shop trả phí, doanh thu đã đối soát, MRR ước tính, ngân sách gọi Gemini toàn hệ thống; đối soát duyệt/từ chối đơn chuyển khoản kèm mã giao dịch ngân hàng duy nhất; cấp/đổi gói, mở/khóa tài khoản, cấp lại quota ngày, cấu hình tài khoản ngân hàng & bảng giá và tra cứu nhật ký kiểm toán (`admin_audit`).

---

## 3. Cấu trúc thư mục

```text
reviewpulse-vn/
├── .env.example
├── .gitignore
├── README.md
├── CHATGPT_HANDOFF.md              # Tài liệu & prompt bàn giao nhanh cho ChatGPT
├── sample_shopee_reviews.csv       # 80 đánh giá Shopee tiếng Việt chân thực
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── schemas.py              # Pydantic v2 schemas cho API & Gemini JSON output
│   │   ├── cleaner.py              # Đọc CSV/Excel & lọc bình luận rác/cày xu
│   │   ├── ai_service.py           # Gemini batch, Listing Rewriter, Multimodal Vision + Demo Mock
│   │   ├── aggregator.py           # Đếm số liệu, % và xu hướng tuần/tháng + spike alerts
│   │   ├── auth.py                 # Đăng ký, Argon2id, JWT và thu hồi phiên
│   │   ├── limits.py               # Hạn mức theo tài khoản và IP, đặt lại theo giờ Việt Nam
│   │   ├── storage.py              # SQLite hoặc PostgreSQL, phân quyền theo user_id
│   │   ├── alerts.py               # Định dạng bản tin & gửi Telegram / HTTPS Webhook (chống SSRF)
│   │   └── main.py                 # FastAPI app (sync, NDJSON stream, REST endpoints)
│   └── tests/
│       ├── conftest.py             # Dữ liệu và tài khoản tạm
│       ├── test_accounts.py        # JWT, hai shop, cô lập báo cáo và cấu hình
│       ├── test_limits.py          # 10 kiểm thử giới hạn, đồng thời và Demo Mock
│       ├── test_pipeline.py        # 12 unit/integration tests (SQLite tạm, 0 token Gemini)
│       └── test_cors.py            # 3 kiểm thử cấu hình CORS
├── frontend/
│   ├── package.json
│   ├── vite.config.ts              # Proxy /api -> http://127.0.0.1:8000
│   ├── public/
│   │   └── mock-shop.html          # Trang Shopee giả lập (24 review, 4 trang, lọc sao)
│   └── src/
│       ├── api.ts                  # Client gọi toàn bộ API + xuất CSV/Markdown
│       ├── useDailyQuota.ts        # Đồng bộ lượt còn lại với backend
│       ├── types.ts                # TypeScript interfaces khớp backend
│       ├── index.css               # Design tokens (Light BI, Fira Sans / Fira Code)
│       ├── main.tsx
│       ├── App.tsx                 # Điều phối 8 phân hệ Dashboard
│       ├── utils/
│       │   └── analytics.ts        # Điểm sức khỏe VOC, phân bổ sao, rủi ro SKU, mẫu CSKH
│       └── components/
│           ├── AppShell.tsx                # Sidebar + Topbar kiểu Metric.vn
│           ├── QuotaCard.tsx              # Lượt AI còn lại trong Sidebar
│           ├── DataIngestionPanel.tsx      # Nạp CSV/Excel, dán text, tiến độ NDJSON
│           ├── ProductIntelligenceStrip.tsx# Header sản phẩm, điểm VOC, phân bổ sao, SKU
│           ├── KpiCards.tsx                # 4 thẻ KPI tổng quan
│           ├── ChartsSection.tsx           # Biểu đồ nhóm lỗi & cảm xúc (click-to-filter)
│           ├── TrendChartSection.tsx       # Biểu đồ xu hướng tuần/tháng & cảnh báo đột biến
│           ├── ActionPlanSection.tsx       # Điểm yếu / điểm mạnh / đề xuất hành động
│           ├── EvidenceTable.tsx           # Bảng trích dẫn gốc + tab review rác đã lọc
│           ├── CompetitorCompareView.tsx   # So sánh đối đầu SP A vs Đối thủ B
│           ├── VisionAnalyzerView.tsx      # Soi ảnh lỗi Multimodal Vision + Ctrl+V
│           ├── OptimizerView.tsx           # AI Listing Rewriter + Checklist & CSKH 1-2 sao
│           ├── AuthGate.tsx                # Đăng ký, đăng nhập và xác minh phiên
│           ├── AlertsView.tsx              # Cấu hình Telegram/Webhook và nhật ký riêng
│           ├── HistoryView.tsx             # Kho báo cáo đã lưu
│           └── ExtensionGuideView.tsx      # Hướng dẫn cài đặt Chrome Extension v2.2
└── chrome-extension/
    ├── manifest.json               # Manifest V3
    ├── settings.js                 # Kiểm tra URL dùng chung cho popup và service worker
    ├── background.js               # Service worker gửi review đến Backend URL đã lưu
    ├── extractor.js                # Bộ đọc DOM 3 tầng cho sàn TMĐT VN
    ├── collector_widget.js         # Thanh gom nổi Shadow DOM + tự lật trang an toàn
    ├── popup.html / popup.css / popup.js
    └── icons/                      # icon16.png, icon48.png, icon128.png
```

---

## 4. Hướng dẫn chạy trên Windows (PowerShell)

Mở PowerShell ở thư mục gốc dự án cho mỗi phần.

### Backend (FastAPI + Python 3.13)
```powershell
Set-Location backend
# Chạy hai lệnh tiếp theo khi chưa có môi trường Python.
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
- API chạy tại: `http://localhost:8000` (Swagger UI: `http://localhost:8000/docs`).
- Nếu dùng uv, có thể tạo môi trường bằng `uv venv --python 3.13 .venv` rồi chạy `uv pip install --python .venv\Scripts\python.exe -r requirements.txt`.

### Frontend (React 18 + Vite + TypeScript + Tailwind v4)
```powershell
Set-Location frontend
npm install
npm run dev
```
- Mở trình duyệt tại: `http://localhost:5173`.

### Cấu hình Gemini API
Sao chép `backend\.env.example` thành `backend\.env` và điền key từ [Google AI Studio](https://aistudio.google.com/):
```env
GEMINI_API_KEY=your_real_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
PORT=8000
```

> **Bảo mật:** Không commit hoặc gửi file `backend/.env` và `backend/data/reviewpulse.db` lên GitHub / AI bên ngoài.

---

## 5. Cài đặt Chrome Extension (v2.2)
1. Mở `chrome://extensions` (hoặc `edge://extensions`), bật **Developer mode**.
2. Nhấn **Load unpacked** và trỏ vào thư mục `reviewpulse-vn/chrome-extension`.
3. Nhấn **Cấu hình** trong popup. Khi chạy local, giữ nguyên Backend URL `http://127.0.0.1:8000` và Frontend URL `http://localhost:5173`. Nếu đã cài bản cũ, bấm **Reload** trong trang quản lý tiện ích rồi tải lại trang sản phẩm.
4. Khi thử với hai tên miền riêng, nhập hai URL HTTPS theo bảng ở mục 7. Bấm **Lưu cấu hình** và kiểm tra đúng tên miền Backend trước khi cấp quyền. Nếu từ chối, cấu hình cũ được giữ nguyên. Xóa cả hai ô rồi lưu để về localhost.
5. Đăng ký tài khoản trên Dashboard rồi đăng nhập cùng tài khoản trong popup. Kiểm tra tên miền Backend trước khi nhập mật khẩu.
6. Trên máy cá nhân, có thể chọn **Ghi nhớ ReviewPulse trên máy này trong 7 ngày** trước khi đăng nhập hoặc dán mã kết nối. Shopee dùng phiên đang mở trong cùng hồ sơ trình duyệt.
7. Mở mục Đánh giá trên sản phẩm. **Phân tích nhanh** lấy đánh giá theo thứ tự đang hiển thị và dừng khi đủ số đánh giá riêng biệt theo gói, hoặc sớm hơn nếu đã đến cuối. **Gom toàn bộ** tiếp tục theo bộ lọc hiện tại đến khi nhận diện được trang cuối. Để gom từ đầu, mở trang 1. Một báo cáo từ tiện ích nhận tối đa 10.000 đánh giá và 6 MiB dữ liệu gửi lên.
8. Mỗi trang được lưu trên thiết bị cùng vị trí và bộ lọc. Nếu gặp xác minh, tự hoàn tất trên sàn. Nếu đã đóng Chrome, mở lại cùng hồ sơ trình duyệt và đăng nhập cùng tài khoản ReviewPulse. Trong tiện ích chọn **Mở sản phẩm đang gom**, mở bộ lọc cũ rồi bấm **Tiếp tục** trên thanh gom. Khi xác định được vị trí cũ, tiện ích tiếp tục gom. Nếu giao diện sàn thay đổi hoặc chạm giới hạn, bạn có thể bấm **Phân tích ngay** để gửi giỏ hiện có. Nút **Xóa** bỏ giỏ đã lưu.

---

## 6. Kiểm thử & Build
- Backend gồm **55+ kiểm thử tự động** (pipeline, CORS, phân tách tài khoản, hạn mức đồng thời, bảo mật xác thực Google/OTP/Extension scope, và đối soát thanh toán/quản trị). Chạy từ thư mục gốc:
  ```powershell
  cd backend
  .\.venv\Scripts\python.exe -m pytest tests -v
  ```
- Frontend chạy `tsc -b && vite build`:
  ```powershell
  cd frontend
  npm run build
  ```
- Kiểm thử Chrome Extension (popup và service worker bằng API Chrome mô phỏng):
  ```powershell
  node --test tests/extension.test.cjs tests/page_guard.test.cjs
  ```

## 7. Cấu hình Giai đoạn 1

### Đặt địa chỉ kết nối

Thay các tên miền minh họa bên dưới bằng địa chỉ thực tế của bạn. Chỉ điền giao thức, tên miền và cổng nếu có. Bỏ `/api`, đường dẫn, tham số và dấu `#`.

| Nơi đặt | Biến hoặc ô nhập | Khi chạy trên máy | Ví dụ khi tách tên miền |
| --- | --- | --- | --- |
| Backend · `backend/.env` hoặc Render | `ALLOWED_ORIGINS` | Bỏ qua để dùng localhost và 127.0.0.1 cổng 5173 | `https://shop.example.com,https://demo.example.com` |
| Frontend · `frontend/.env.local` hoặc Vercel | `VITE_API_BASE_URL` | Để trống để Vite chuyển tiếp `/api` đến cổng 8000 | `https://api.example.com` |
| Popup | Backend URL | `http://127.0.0.1:8000` | `https://api.example.com` |
| Popup | Frontend URL | `http://localhost:5173` | `https://shop.example.com` |

- Khi đã đặt `ALLOWED_ORIGINS`, danh sách mới thay thế mặc định. Đặt chuỗi rỗng để tắt truy cập khác origin qua CORS. Không dùng `*`. Khởi động lại backend sau khi đổi. Xem [CORS trong FastAPI](https://fastapi.tiangolo.com/tutorial/cors/).
- Khởi động lại Vite khi đổi biến local. Trên Vercel, build lại sau khi đổi biến. [Vite đưa các biến có tiền tố VITE_ vào mã trình duyệt](https://vite.dev/guide/env-and-mode). Giữ khóa Gemini ở backend. Để trống `GEMINI_API_KEY` khi thử Demo Mock.
- Popup lưu vào `chrome.storage.local`. Tiện ích dùng [quyền truy cập tên miền tùy chọn của Chrome](https://developer.chrome.com/docs/extensions/reference/api/permissions) cho API HTTPS. Chỉ nhập địa chỉ máy chủ bạn tin cậy vì đánh giá sẽ được gửi đến đó.

### Kiểm tra container tại máy

Chạy hai lệnh sau ở thư mục gốc có `Dockerfile` và `sample_shopee_reviews.csv`. Ví dụ dùng cổng 18080 để tránh ảnh hưởng backend local đang chạy trên cổng 8000.

```powershell
docker build -t reviewpulse-vn:demo .
docker run --rm -p 127.0.0.1:18080:10000 -e PORT=10000 -e ALLOWED_ORIGINS=http://localhost:5173 reviewpulse-vn:demo
```

Trong cửa sổ PowerShell khác, chạy `Invoke-RestMethod http://127.0.0.1:18080/api/health`. Kiểm tra `status=ok`, `sample_available=false`, `ai_configured=false` và `model=Gemini` (tên model nội bộ được giữ kín ở backend). Để thử frontend gọi thẳng container, chạy các lệnh sau từ thư mục gốc trong cửa sổ đó.

```powershell
Set-Location frontend
$env:VITE_API_BASE_URL = "http://127.0.0.1:18080"
npm run dev -- --port 5173 --strictPort
```

Mở `http://localhost:5173`, đăng ký tài khoản thử rồi dán đánh giá sản phẩm thực tế, kiểm tra biểu đồ, tab So sánh, Vision, Tối ưu, Cảnh báo và Gói dịch vụ. Nếu thử extension cùng container, điền cổng **18080** cho Backend URL. Dừng từng lệnh bằng Ctrl+C. Đóng cửa sổ PowerShell để lần chạy tiếp theo dùng lại Vite proxy mặc định.

### Tệp cấu hình đã chuẩn bị

- **Render** dùng [render.yaml](render.yaml) và [Dockerfile](Dockerfile) ở gốc dự án. [Blueprint](https://render.com/docs/blueprint-spec) chọn Docker, gói Free, Singapore, kiểm tra `/api/health`, tắt tự triển khai khi có commit và yêu cầu nhập `ALLOWED_ORIGINS` cùng `DATABASE_URL`. Render sinh khóa `JWT_SECRET_KEY` cho dịch vụ mới. Tạo dịch vụ vẫn sẽ triển khai lần đầu. `.dockerignore` chỉ đưa mã backend, danh sách thư viện và CSV mẫu vào quá trình build.
- **Vercel** dùng [frontend/vercel.json](frontend/vercel.json). Chọn Root Directory là `frontend`, đặt `VITE_API_BASE_URL`, cài bằng `npm ci`, build bằng `npm run build` và xuất `dist`. [Cấu hình Vercel](https://vercel.com/docs/project-configuration/vercel-json) phục vụ trực tiếp cả `/?session=...` và `/mock-shop.html`.
- **Giới hạn hiện tại** — [Render Free dùng hệ thống tệp tạm](https://render.com/docs/free). SQLite có thể mất dữ liệu khi dịch vụ ngủ, khởi động lại hoặc triển khai lại. Container ví dụ cũng mất dữ liệu khi dừng. Chưa dùng dữ liệu thật của shop.

## 8. Tài khoản và cơ sở dữ liệu

### Chạy tại máy

1. Dừng backend cũ trước khi nâng cấp. Sao lưu `backend/data/reviewpulse.db` nếu đã có dữ liệu. Trong thư mục `backend`, chạy `uv pip install --python .venv\Scripts\python.exe -r requirements.txt` để cập nhật thư viện.
2. Để trống `DATABASE_URL` để dùng SQLite. Khi chạy lần đầu, ứng dụng tự tạo bảng. Ba bảng SQLite cũ chưa có chủ sở hữu được đổi tên thành `legacy_analysis_sessions`, `legacy_alert_settings` và `legacy_alert_logs`. Dữ liệu cũ vẫn ở trong tệp và không hiển thị cho bất kỳ tài khoản mới nào. Không tự động gán chủ hoặc chép sang PostgreSQL.
3. Chạy backend và frontend như mục 4. Chọn **Đăng ký**, điền email và mật khẩu 12–128 ký tự. Khi thành công, ứng dụng đăng nhập ngay. Nút **Đăng xuất** nằm cạnh email ở cuối Sidebar. Chưa có chế độ khách.
4. Mỗi tab Dashboard có phiên riêng trong `sessionStorage`. Khi tải lại, ứng dụng xác minh phiên qua `/api/auth/me`. Báo cáo tải từ backend theo từng nhóm 6, tối đa 100 báo cáo mới nhất mỗi shop. Bộ nhớ `localStorage` của bản cũ không được đọc hoặc tự xóa.
5. Extension đăng nhập riêng và lưu phiên trong [chrome.storage.session](https://developer.chrome.com/docs/extensions/reference/api/storage). Đăng xuất hoặc đổi địa chỉ sẽ xóa giỏ gom và kết quả tạm của phiên tiện ích. Nếu tab Dashboard mới yêu cầu đăng nhập, dùng đúng tài khoản đã phân tích. Khi dùng chung máy, đăng xuất cả Dashboard và tiện ích.

### PostgreSQL và JWT

- Đặt hai biến bên dưới trong `backend/.env` hoặc phần biến môi trường của backend. Lấy chuỗi kết nối PostgreSQL từ nhà cung cấp, giữ nguyên các tham số TLS. Khi có `DATABASE_URL` mà kết nối lỗi, backend dừng khởi động để tránh ghi nhầm sang SQLite.
- Dùng database riêng cho ứng dụng. Tài khoản kết nối phải tạo được schema `reviewpulse` và các bảng bên trong. Ứng dụng chỉ truy vấn schema này. Nếu dùng Supabase, giữ `reviewpulse` ngoài danh sách schema công khai và không cấp quyền cho `anon` hay `authenticated`. Xem [hướng dẫn bảo vệ Data API](https://supabase.com/docs/guides/api/securing-your-api).
- Tạo khóa riêng bằng lệnh sau từ thư mục `backend`, lưu kết quả vào `JWT_SECRET_KEY`. Dùng cùng khóa cho mọi tiến trình của cùng dịch vụ. Không đưa hai biến này vào frontend, popup hoặc Git.

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
```

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=require
JWT_SECRET_KEY=
```

- PostgreSQL, Render và `APP_ENV=production` yêu cầu khóa tối thiểu 32 byte. Với SQLite local nếu bỏ trống, backend sinh khóa tạm và người dùng cần đăng nhập lại khi backend khởi động lại.
- Mật khẩu được băm bằng [Argon2id](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). JWT dùng [PyJWT](https://pyjwt.readthedocs.io/en/stable/api.html) với HS256, có thời hạn 60 phút. Đăng xuất thu hồi phiên hiện tại ở server. Cấu hình Telegram và Webhook nằm trong cơ sở dữ liệu dưới dạng có thể đọc được để backend gửi tin. Giữ kín thông tin kết nối và bản sao lưu.
- `POST /api/auth/register` và `POST /api/auth/login` nhận JSON gồm `email`, `password`. Kết quả gồm `access_token`, `token_type`, `expires_at` và `user`. Gửi `Authorization: Bearer <access_token>` khi gọi API riêng, kể cả `GET /api/auth/me` và `POST /api/auth/logout`. Chỉ đăng ký, đăng nhập, health và sample-preview là API công khai.
- `DELETE /api/alerts/config` đặt lại cấu hình kênh của shop, giữ nhật ký. Các thao tác liên quan báo cáo không thuộc shop trả 404. Người chưa đăng nhập hoặc có phiên hết hạn nhận 401.

### Kiểm chứng với hai shop

Tạo hai tài khoản thử A và B. Chạy bộ mẫu bằng A, lưu cấu hình cảnh báo giả và chọn mô phỏng. Ghi lại mã báo cáo trong kết quả API. Khi đăng nhập B, kho báo cáo và nhật ký ban đầu phải trống. Mở `/?session=<mã của A>` bằng B phải báo không tìm thấy. Đăng nhập lại A để xác nhận báo cáo vẫn còn.

Bộ pytest ở mục 6 tự kiểm tra thêm xóa chéo, viết lại mô tả, cảnh báo, giới hạn lưu trữ và thu hồi JWT. Mặc định pytest dùng SQLite tạm và bỏ qua `DATABASE_URL`. Để thử PostgreSQL, đặt riêng `REVIEWPULSE_TEST_DATABASE_URL` trong PowerShell trước khi chạy pytest. Dùng database thử nghiệm riêng có quyền tạo schema. Mỗi ca tự tạo và dọn schema ngẫu nhiên. Dùng kết nối trực tiếp cho kiểm thử. Không trỏ biến này vào dữ liệu thật.

## 9. Hạn mức AI và giới hạn yêu cầu

Backend tự tạo bảng `usage_counters` khi khởi động. Không cần cài thêm thư viện. Các tiến trình phải kết nối cùng cơ sở dữ liệu và dùng cùng `JWT_SECRET_KEY`. Các ngưỡng nằm trong [limits.py](backend/app/limits.py).

| Gói | Giá niêm yết / 30 ngày | Phân tích review / ngày | Vision + Listing Rewrite / ngày | Tối đa review hợp lệ / báo cáo Gemini |
| --- | ---: | ---: | ---: | ---: |
| **FREE** | **0 đ** | 5 | 3 | 70 |
| **PRO** | **199.000 đ** | 12 | 8 | 140 |
| **BUSINESS** | **499.000 đ** | 25 | 15 | 210 |

Các lượt được cấp lại lúc **00:00 theo giờ Việt Nam (UTC+7)**. Ví dụ, nếu shop dùng Vision 2 lần và viết lại mô tả 1 lần, cả hai công cụ sẽ chuyển sang Demo Mock cho đến nửa đêm. Shop vẫn còn đủ 5 lượt phân tích nếu chưa chạy báo cáo nào.

- Khi đã xác thực, gọi `GET /api/quota` để xem `analysis`, `tools` (mỗi nhóm có `limit`, `used`, `remaining`) và `resets_at`. Sidebar lấy lại dữ liệu sau mỗi thao tác AI, khi cửa sổ được chọn lại và khi sang ngày mới. Đổi thiết bị, đăng nhập lại hay xóa báo cáo đều giữ nguyên số lượt đã dùng.
- Backend giữ một lượt ngay trước khi bắt đầu xử lý bằng Gemini. Bộ đếm được cập nhật có điều kiện trong một câu lệnh SQL để tránh trừ trùng lượt cuối. Một báo cáo có thể gọi Gemini nhiều lần để phân loại từng lô và tổng hợp, nhưng chỉ trừ một lượt. Nếu Gemini gặp lỗi sau khi đã giữ lượt, hệ thống vẫn tính lượt đó và trả kết quả dự phòng.
- Thiếu key, hết lượt hoặc đầu vào vượt ngưỡng xử lý bằng Gemini thì dùng Demo Mock, không gọi Gemini và không trừ thêm lượt. Lỗi xác thực, dữ liệu bị từ chối và thao tác xem báo cáo cũng không trừ lượt ngày. Kết quả có `mode` và `mode_note`. Python vẫn lọc, đếm và chấm điểm.
- Python đếm và thống kê toàn bộ dữ liệu đã nhận. Gemini phân loại một mẫu từ các nhóm sao, tối đa 70 / 140 / 210 đánh giá hợp lệ lần lượt cho Free / Pro / Business, đồng thời chịu giới hạn ký tự và ngân sách ngày. Python phân loại phần còn lại bằng quy tắc. Báo cáo ghi số đánh giá Gemini phân loại thành công và phạm vi giỏ đã gom. Khi hết lượt hoặc Gemini bị gián đoạn, hệ thống vẫn trả thống kê bằng Python.

### Giới hạn theo phút

Năm API AI (`/api/analyze/sync`, `/api/analyze/stream`, `/api/analyze/extension`, `/api/vision/analyze`, `/api/listing/rewrite`) cộng chung tối đa **15 yêu cầu/tài khoản** và **60 yêu cầu/IP** mỗi phút, kể cả Demo Mock. Đăng ký và đăng nhập có bộ đếm riêng, lần lượt là 5 và 15 yêu cầu/IP/phút. Các bộ đếm này chuyển sang phút mới ở giây 00. Khi vượt ngưỡng, chờ số giây trong [HTTP 429 và Retry-After](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429) rồi gửi lại. Yêu cầu bị chặn không tiêu tốn lượt ngày.

Ứng dụng dùng địa chỉ client do Uvicorn cung cấp và lưu mã HMAC của IP vào bảng đếm. Khi triển khai sau reverse proxy, đặt `FORWARDED_ALLOW_IPS` trong môi trường của tiến trình Uvicorn theo danh sách địa chỉ hoặc dải mạng proxy đáng tin cậy do nhà cung cấp xác nhận. Không đặt `*`. Nếu thiếu cấu hình, nhiều shop có thể bị tính chung IP của proxy. Xem [cấu hình proxy của Uvicorn](https://uvicorn.dev/settings/#http). Bộ đếm hết hạn được dọn khi ghi lần tiếp theo.

Hạn mức này tính theo tài khoản. Người tạo nhiều tài khoản có thể dùng nhiều suất. Trước khi mở đăng ký công khai, hãy kiểm tra ngân sách và giới hạn chung của dự án Gemini theo [khuyến nghị quản lý chi phí dịch vụ bên ngoài của OWASP](https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/).

### Kiểm tra mà không tốn token

Từ thư mục `backend`, chạy `.\.venv\Scripts\python.exe -m pytest tests/test_limits.py -q`. Các bài kiểm thử thay thế bốn hàm gọi Gemini bằng hàm cục bộ và kiểm tra cả số lần gọi. Trong đó có tình huống 8 yêu cầu gửi đồng thời cho 3 lượt dùng chung. Để tự thử Dashboard, để trống `GEMINI_API_KEY`, đăng nhập tài khoản mới và chạy mẫu. Sidebar phải giữ nguyên 5/5 và 3/3 khi chạy Demo Mock.

## 10. Triển khai và kiểm tra trên Internet

- Làm theo [8 bước trong DEPLOY.md](DEPLOY.md) để lấy URL Render và Vercel, kết nối Neon, kiểm tra proxy, tách dữ liệu hai shop, thử Chrome Extension và đặt ngân sách Gemini.
- Có thể kiểm tra các URL công khai bằng [scripts/check_deploy.py](scripts/check_deploy.py) từ môi trường Python của backend. Công cụ chỉ dùng GET và OPTIONS. Vẫn cần kiểm tra lưu trữ, IP, đăng nhập và quyền Chrome trên môi trường triển khai.
