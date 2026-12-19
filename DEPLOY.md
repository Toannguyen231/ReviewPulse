# Đưa ReviewPulse VN lên Internet

**Giai đoạn 4 · Hướng dẫn cho lần triển khai đầu tiên**

Làm lần lượt từ 1 đến 8. Sau mỗi bước, kiểm tra dòng **Đạt khi**. Phần thử IP ở bước 5 cần hai tài khoản tạo ở bước 6. Bắt đầu với dữ liệu mẫu, để trống khóa Gemini và tắt gửi cảnh báo thật. Bạn có thể dùng ngay hai tên miền HTTPS do Render và Vercel cấp.

[1. GitHub](#1-chuẩn-bị-mã-nguồn-trên-github) · [2. Neon](#2-tạo-postgresql-miễn-phí-trên-neon) · [3. Render](#3-tạo-backend-trên-render) · [4. Vercel](#4-đưa-frontend-lên-vercel-và-nối-cors) · [5. Proxy và CORS](#5-kiểm-tra-proxy-https-và-cors) · [6. Hai shop](#6-thử-hai-shop-và-kiểm-tra-dữ-liệu-lưu-bền) · [7. Extension](#7-thử-chrome-extension-trên-tên-miền-thật) · [8. Gemini](#8-giới-hạn-chi-phí-và-bật-gemini-sau-cùng)

| Thành phần | Nơi chạy | Kết nối |
| --- | --- | --- |
| Dashboard React | Vercel | Trình duyệt gọi thẳng API trên Render |
| Chrome Extension | Máy của từng shop | Popup và service worker gọi cùng API, mở Dashboard trên Vercel |
| API FastAPI | Render | Xác thực shop, giữ hạn mức, gọi Neon và Gemini |
| PostgreSQL | Neon | Chỉ backend có chuỗi kết nối |

**Chọn gói trước khi tạo dịch vụ**

- [Neon Free](https://neon.com/docs/introduction/plans) có PostgreSQL miễn phí. Theo tài liệu lúc kiểm tra, mỗi dự án được 100 CU-giờ tính toán mỗi tháng và 1 GB lưu trữ PostgreSQL. Xem lại **Usage** trong console trước khi mời thêm shop.
- [Render Free](https://render.com/docs/free) phù hợp để thử. Dịch vụ ngủ sau 15 phút không có lưu lượng, lần mở sau có thể mất khoảng một phút. Render khuyến cáo tránh dùng gói này cho production. Khi cần dịch vụ luôn sẵn sàng, chọn gói trả phí phù hợp trong Blueprint và kiểm tra chi phí trước khi áp dụng.
- [Điều khoản Vercel, mục 4](https://vercel.com/legal/terms) giới hạn Hobby ở mục đích cá nhân hoặc phi thương mại. Dùng Hobby cho bài thử cá nhân đủ điều kiện. Với sản phẩm dành cho khách hàng thương mại, chọn gói phù hợp như Pro. Không mặc định việc cho dùng thử miễn phí sẽ đủ điều kiện Hobby.

## 1. Chuẩn bị mã nguồn trên GitHub

1. Giải nén bản Giai đoạn 4. Mở PowerShell tại thư mục có `render.yaml`, `Dockerfile`, `backend`, `frontend` và `chrome-extension` cùng cấp. Chạy `Get-ChildItem -Force` để kiểm tra cả `.gitignore` và `.dockerignore`.
2. Trên [GitHub](https://github.com/new), tạo repository **Private** trống, ví dụ `reviewpulse-vn`. Bỏ chọn tạo README, giấy phép và .gitignore vì mã nguồn đã có sẵn.
3. Nếu thư mục mới chưa có `.git`, chạy ba lệnh sau. Nếu dự án đã ở trên GitHub, kiểm tra `git remote -v`, nhánh hiện tại và bỏ qua thao tác khởi tạo.

```powershell
git init -b main
git add .
git diff --cached --name-only
```

4. Đọc danh sách trước khi commit. Giữ các tệp `.env.example`, `frontend/package-lock.json` và `sample_shopee_reviews.csv`. Dừng lại nếu thấy `.env` thật, khóa, bản sao DB, dữ liệu shop, `.venv`, `node_modules` hoặc `dist`. Chỉ đưa mã nguồn sạch lên GitHub.
5. Thay `TEN_GITHUB` bằng tài khoản của bạn. Nếu đã dùng repository khác, lấy đúng URL từ nút **Code** của repository đó.

```powershell
git commit -m "Release ReviewPulse VN v2.1 production ready"
git remote add origin https://github.com/Toannguyen231/ReviewPulse.git
git push -u origin main
```

**Đạt khi** trang gốc của repository hiển thị ngay `render.yaml` và `Dockerfile`. Nếu có thêm một thư mục bọc ngoài, sửa cấu trúc trước khi kết nối dịch vụ. [Hướng dẫn GitHub](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github).

## 2. Tạo PostgreSQL miễn phí trên Neon

1. Mở [Neon Console](https://console.neon.tech/), chọn gói **Free** và **New Project**. Đặt tên `reviewpulse-vn`. Chọn [AWS Singapore](https://neon.com/docs/introduction/regions) để gần Render Singapore nếu vùng này có trong tài khoản. Bấm **Create project**.
2. Trong dự án mới, chọn **Connect**. Chọn nhánh mặc định bạn sẽ dùng cho production, compute đọc/ghi, database của dự án và role sở hữu database đó. Dùng database riêng cho ReviewPulse. Role cần quyền tạo schema và bảng.
3. Bật **Connection pooling**, chọn định dạng **Connection string**. Sao chép toàn bộ URI PostgreSQL vào nơi lưu bí mật. Giữ nguyên thông số TLS mà Neon cấp. [Cách lấy URI từ Neon](https://neon.com/docs/connect/connect-from-any-app).

Ví dụ minh họa cấu trúc, không dùng làm giá trị thật.

```text
postgresql://ROLE:PASSWORD@ep-EXAMPLE-pooler.ap-southeast-1.aws.neon.tech/DBNAME?sslmode=require&channel_binding=require
```

**Đạt khi** bạn có chuỗi bắt đầu bằng `postgresql://` và hostname chứa `-pooler`. Khi dán vào Render, chỉ dán URI, bỏ `psql`, dấu nháy và tiền tố `DATABASE_URL=`. Backend tự khởi tạo schema ở bước 3. Dữ liệu SQLite cũ vẫn nằm tại máy.

## 3. Tạo backend trên Render

1. Mở [Render Dashboard](https://dashboard.render.com/), chọn **New → Blueprint**. Kết nối GitHub, cấp quyền cho đúng repository và chọn **Connect**. [Hướng dẫn Blueprint](https://render.com/docs/infrastructure-as-code).
2. Đặt tên Blueprint, chọn nhánh `main` và đường dẫn `render.yaml` ở gốc. Kiểm tra kế hoạch chỉ tạo **một Web Service Docker** tại Singapore. PostgreSQL đã có ở Neon. Giữ Docker context là `.` để đóng gói cả CSV mẫu.
3. Điền hai ô Render yêu cầu theo bảng dưới. Chưa có domain Vercel thì tạm dùng `https://setup.invalid` cho `ALLOWED_ORIGINS`. Đây là địa chỉ tạm để tránh mở CORS cho mọi trang. Thay nó ngay ở bước 4.

| Biến trên Render | Giá trị lần đầu | Cách đặt |
| --- | --- | --- |
| `DATABASE_URL` | URI Neon của bước 2 | Dán vào ô bí mật, bắt buộc có để lưu bền vững |
| `ALLOWED_ORIGINS` | `https://setup.invalid` hoặc origin Dashboard đã xác định | Dán khi tạo Blueprint |
| `JWT_SECRET_KEY` | Khóa ngẫu nhiên do Render sinh | Giữ `generateValue: true`, không đổi sau mỗi deploy |
| `APP_ENV` | `production` | Đã có trong YAML |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Đã có trong YAML (chỉ dùng nội bộ, công khai chỉ hiện `Gemini`) |
| `GEMINI_DAILY_CALL_LIMIT` | `1500` | Trần cứng tổng số lần gọi SDK Gemini mỗi ngày toàn hệ thống cho ~50 khách đầu tiên (đặt `0` để tạm dừng ngay) |
| `ADMIN_USER_ID` | ID tài khoản chủ hệ thống | Sau khi đăng nhập lần đầu, lấy `id` từ bảng `reviewpulse.users` điền vào đây để mở Quản trị hệ thống |
| `GOOGLE_CLIENT_ID` | Web Client ID từ Google Cloud | Bật nút Đăng nhập 1 chạm bằng Google |
| `RESEND_API_KEY` + `SMTP_FROM` | Khóa Resend HTTPS (hoặc `SMTP_USER` / `SMTP_PASSWORD`) | Bắt buộc trên Production nếu mở đăng ký Email OTP & Quên mật khẩu |
| `GEMINI_API_KEY` | Chưa thêm biến này | Chờ đến bước 8 |
| `PORT` | Render cấp khi chạy | Dockerfile đã đọc `PORT` và lắng nghe trên `0.0.0.0` |
| `FORWARDED_ALLOW_IPS` | Tạm để mặc định | Xác minh ở bước 5 |

4. Kiểm tra tên dịch vụ, gói và giá rồi chọn **Deploy Blueprint**. Nếu tên đã được dùng, sửa `name` trong [render.yaml](render.yaml) rồi đẩy thay đổi lên GitHub trước khi thử lại. Không nhập toàn bộ tệp `.env` local vào Render.
5. Đợi trạng thái **Live**, sao chép URL HTTPS trên trang dịch vụ. Mở PowerShell và nhập đúng URL khi được hỏi, bỏ dấu `/` cuối và `/api`. Giữ cửa sổ này cho các bước tiếp theo.

```powershell
$Api = (Read-Host "URL goc HTTPS cua Render").Trim().TrimEnd('/')
Invoke-RestMethod -Uri "$Api/api/health"
```

Kết quả mong đợi gồm `status=ok`, `sample_available=false`, `ai_configured=false` và `model=Gemini`. Nếu nhận trang chờ của Render, đợi dịch vụ thức dậy rồi thử lại.

6. Mở [SQL Editor của Neon](https://neon.com/docs/get-started/query-with-neon-sql-editor) trên đúng nhánh và database. Chạy truy vấn chỉ đọc sau để kiểm tra backend thật sự kết nối Neon.

```sql
SELECT tablename FROM pg_tables
WHERE schemaname = 'reviewpulse'
ORDER BY tablename;
```

**Đạt khi** API trả đúng bốn trường và Neon có đủ 13 bảng trong schema `reviewpulse`: `admin_audit`, `alert_logs`, `alert_settings`, `analysis_sessions`, `auth_sessions`, `billing_orders`, `billing_settings`, `promo_codes`, `promo_redemptions`, `system_settings`, `usage_counters`, `users`, `verification_codes`. Với `APP_ENV=production`, backend sẽ từ chối khởi động nếu thiếu `DATABASE_URL` hoặc `ALLOWED_ORIGINS` không dùng `https://`.

[Render chỉ hỏi các biến `sync: false` khi tạo mới](https://render.com/docs/blueprint-spec). Những lần sau sửa chúng trong **Web Service → Environment**. [Save and deploy](https://render.com/docs/configure-environment-variables) áp dụng biến mới cho bản build hiện có.

## 4. Đưa frontend lên Vercel và nối CORS

1. Mở [Vercel New Project](https://vercel.com/new). Chọn đúng tài khoản hoặc team, tìm repository GitHub rồi bấm **Import**.
2. Trong **Root Directory**, chọn `frontend`. Kiểm tra [cấu hình build](https://vercel.com/docs/builds/configure-a-build) khớp [frontend/vercel.json](frontend/vercel.json).

| Thiết lập | Giá trị |
| --- | --- |
| Framework Preset | Vite |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Environment Variables → Production | `VITE_API_BASE_URL` bằng URL thật trong `$Api` |

3. Chỉ thêm biến công khai trên. [Vite đưa biến `VITE_*` vào JavaScript](https://vite.dev/guide/env-and-mode). Mật khẩu Neon, khóa ký JWT và khóa Gemini chỉ nằm ở Render. Giữ Preview tách khỏi dữ liệu thật.
4. Bấm **Deploy**. Vào **Project → Settings → Domains** và lấy URL **Production** ổn định, ví dụ `https://reviewpulse-vn.vercel.app`. Tránh dùng URL có mã riêng của từng bản Preview. Mở PowerShell ở bước 3.

```powershell
$Web = (Read-Host "URL goc HTTPS Production cua Vercel").Trim().TrimEnd('/')
$Api
$Web
```

5. Trở lại **Render → Web Service → Environment → Edit**. Thay `https://setup.invalid` trong `ALLOWED_ORIGINS` bằng giá trị của `$Web` gồm cả `https://`. Bấm **Save and deploy** và đợi **Live**. Nếu cần cho phép hai domain do bạn quản lý, phân cách bằng dấu phẩy. Không thêm `*`, đường dẫn, origin của sàn hay ID Chrome Extension.
6. Nếu sửa `VITE_API_BASE_URL`, vào **Vercel → Settings → Environment Variables**, chọn **Production**, lưu rồi **Deployments → … → Redeploy** bản Production. [Giá trị cũ vẫn nằm trong bản đã build](https://vercel.com/docs/environment-variables).

**Đạt khi** mở địa chỉ trong `$Web` thấy màn đăng nhập. Trong **F12 → Network**, khi đăng nhập ở bước 6, URL yêu cầu phải là `<URL Render>/api/auth/login` với đúng một đoạn `/api`.

### Tùy chọn dùng tên miền riêng

Hai URL mặc định với đuôi `.onrender.com` và `.vercel.app` đã đủ để thử Extension trên Internet. Nếu sở hữu tên miền riêng, có thể đặt `api.example.com` và `app.example.com`.

1. Trên [Render → Settings → Custom Domains](https://render.com/docs/custom-domains) thêm tên miền API. Trên [Vercel → Settings → Domains → Add Existing](https://vercel.com/docs/domains/working-with-domains/add-a-domain) thêm tên miền Dashboard.
2. Tạo đúng bản ghi DNS mà từng trang yêu cầu, gồm cả TXT xác minh nếu có. Đợi xác minh và chứng chỉ HTTPS hợp lệ. Dùng địa chỉ đích cuối cùng vì Dashboard và popup từ chối chuyển hướng API.
3. Cập nhật `$Api`, `$Web`, biến trên Vercel và Render, rồi triển khai lại như trên. Cập nhật cả hai ô trong popup. Sau khi chuyển xong, bỏ origin Dashboard cũ trong CORS nếu không còn dùng.

## 5. Kiểm tra proxy, HTTPS và CORS

**Có hai lớp khác nhau.** Ở máy cá nhân, `frontend/vite.config.ts` chuyển `/api` tới `127.0.0.1:8000` khi `VITE_API_BASE_URL` trống. Trên Vercel, Dashboard gọi trực tiếp URL HTTPS của Render. Với cấu hình này, giữ nguyên `frontend/vercel.json`, không cần thêm rewrite hay cài Nginx.

**Kiểm tra tự động.** Đứng ở gốc repository. Nếu đã có `backend\.venv` và đã cài requirements, bỏ qua hai lệnh tạo môi trường này. Nếu vừa giải nén và máy đã có Python 3.13, chạy một lần.

```powershell
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
```

Chạy [công cụ kiểm tra](scripts/check_deploy.py) trong cửa sổ PowerShell còn giữ `$Api` và `$Web`. Nếu đã đóng cửa sổ, nhập lại hai lệnh `Read-Host` ở bước 3 và 4.

```powershell
.\backend\.venv\Scripts\python.exe scripts\check_deploy.py --api $Api --web $Web
```

Công cụ chỉ gửi GET và OPTIONS đến hai URL bạn nhập. Nó kiểm tra `/api/health` (`model=Gemini`, `sample_available=false`), `/api/auth/providers`, CORS với một origin hợp lệ và một origin bị từ chối, các API riêng (`/api/quota`, `/api/admin/overview`) trả `401` khi chưa đăng nhập, và bản build Frontend chứa đúng URL backend mà không lộ tên model nội bộ hay trang thử nghiệm `mock-shop.html`. Không cần token, không tạo báo cáo, không gọi Gemini.

**IP sau proxy Render.** Render đứng trước FastAPI. [Render chuyển thông tin IP bằng X-Forwarded-For](https://render.com/articles/how-render-handles-ddos-attacks). Bộ giới hạn đọc `request.client.host` sau khi Uvicorn xử lý proxy tin cậy.

1. Xác nhận với Render danh sách IP hoặc CIDR của **các proxy đầu vào** được tin cậy cho dịch vụ và cách họ bảo đảm chuỗi IP phía trước. Không lấy [Outbound IP Addresses](https://render.com/docs/outbound-ip-addresses) làm danh sách này.
2. Khi có danh sách đã xác minh, thêm `FORWARDED_ALLOW_IPS` trong **Render → Environment**. Nhập các IP hoặc CIDR cách nhau bằng dấu phẩy, không gồm `https://` hay cổng. Chọn **Save and deploy**. Uvicorn đọc biến này khi khởi động. [Cấu hình Uvicorn](https://uvicorn.dev/settings/#http) và [hướng dẫn FastAPI của Render](https://render.com/articles/fastapi-production-best-practices).
3. Nếu chưa có thông tin tin cậy, giữ mặc định và ghi nhận giới hạn IP còn chưa xác minh. Không dùng `*` hoặc tự đọc giá trị đầu tiên của header do trình duyệt gửi. Nhiều shop có thể bị tính chung IP của proxy. Hạn mức theo tài khoản vẫn hoạt động.
4. Sau khi có tài khoản ở bước 6, chọn một phút vắng người dùng. Từ hai thiết bị trên hai mạng khác nhau (Wi-Fi và 4G), mỗi thiết bị chạy đúng một lần phân tích mẫu trong cùng phút. Trước khi chuyển phút, chạy truy vấn này trong Neon.

```sql
SELECT count(*) AS nhom_ip, coalesce(sum(used), 0) AS yeu_cau
FROM reviewpulse.usage_counters
WHERE scope = 'ai_ip' AND expires_at > extract(epoch FROM now());
```

**Đạt khi** công cụ báo 5 dòng `[OK]`. Phép thử IP riêng kỳ vọng 2 nhóm và 2 yêu cầu. Nếu chỉ có 1 nhóm dù đã xác nhận hai mạng có IP công cộng khác nhau, rà lại proxy trước khi mở rộng. Đây là kiểm tra vận hành, không chứng minh toàn bộ chuỗi proxy đáng tin cậy.

## 6. Thử hai shop và kiểm tra dữ liệu lưu bền

Giữ `ai_configured=false` và dùng hai hồ sơ trình duyệt riêng. Trong môi trường thử mới, giữ cảnh báo ở chế độ mô phỏng.

| Thao tác | Kết quả cần thấy |
| --- | --- |
| Đăng nhập/đăng ký shop A (qua Google Sign-In hoặc Email OTP đã xác thực) | Vào được Dashboard. Sidebar hiển thị gói `FREE` với `5/5` và `3/3` |
| Dán vài dòng bình luận đánh giá sản phẩm thực tế và bấm Phân tích | Có thanh tiến độ, trả báo cáo tiêu chuẩn và lưu vào kho. Hai số lượt không giảm khi chưa bật `GEMINI_API_KEY` |
| Mở **F12 → Network**, tải lại, chọn `GET /api/sessions` → **Response** | Ghi riêng `session_id` của báo cáo A. Không sao chép JWT hay gửi ảnh chụp phần Headers |
| Lưu cấu hình cảnh báo thử cho A với chế độ gửi thật tắt. Đăng ký shop B ở hồ sơ khác | Kho của B trống, cấu hình và nhật ký của A không xuất hiện |
| Trong tab B đã đăng nhập, mở `<URL Vercel>/?session=<mã của A>` | Giao diện báo không tìm thấy và yêu cầu chi tiết trả HTTP 404 |
| Tạo báo cáo của B rồi chỉ xóa báo cáo thử của B | A vẫn xem được báo cáo của mình |
| Trên Render chọn **Manual Deploy → Restart service** khi chưa có người dùng thật. Đăng nhập lại A nếu cần | Tài khoản, báo cáo và cấu hình của A vẫn còn |

Xác nhận lần cuối trên Neon bằng truy vấn chỉ trả số lượng.

```sql
SELECT (SELECT count(*) FROM reviewpulse.users) AS so_shop,
       (SELECT count(*) FROM reviewpulse.analysis_sessions) AS so_bao_cao;
```

**Đạt khi** có ít nhất hai shop và một báo cáo sau khi khởi động lại. Chạy thêm kiểm thử xóa chéo trong môi trường tạm bằng `.\backend\.venv\Scripts\python.exe -m pytest backend\tests -q`. Để trống `REVIEWPULSE_TEST_DATABASE_URL` để dùng SQLite tạm. Tuyệt đối không dùng Neon production làm nơi chạy pytest.

## 7. Thử Chrome Extension trên tên miền thật

1. Dùng Chrome trên máy tính. Giải nén mã nguồn rồi mở `chrome://extensions`. Bật **Developer mode → Load unpacked**, chọn thư mục `chrome-extension` chứa trực tiếp `manifest.json`. Nếu đã cài, chọn **Reload** và tải lại tab sản phẩm. [Cài tiện ích cục bộ](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world).
2. Ghim ReviewPulse VN, mở popup và bấm **Cấu hình**. Nhập **Backend URL (API)** bằng `$Api` và **Frontend URL (Dashboard)** bằng `$Web`. Dùng hai URL HTTPS thực tế, không điền ký hiệu `$Api` hay `$Web` vào popup.
3. Bấm **Lưu cấu hình**. Chỉ chấp nhận cấp quyền khi Chrome hiển thị đúng hostname backend mà bạn quản lý. Đóng rồi mở popup, kiểm tra URL còn nguyên và trạng thái sẵn sàng. [Quyền tên miền của Chrome](https://developer.chrome.com/docs/extensions/reference/api/permissions) cho phép [service worker gửi yêu cầu khác origin](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests).
4. Đăng nhập shop A trong popup (bằng Email/Mật khẩu hoặc **Mã kết nối nhanh 8 ký tự** lấy từ tab **Chrome Extension** trên Dashboard), bật **Tự động mở Dashboard đầy đủ sau khi phân tích**. Popup dùng token phạm vi hẹp (`scope=extension`) tách biệt khỏi quyền quản trị và thanh toán.
5. Mở một trang sản phẩm sàn TMĐT bạn được phép truy cập có phần đánh giá hiển thị công khai. Mở popup, bấm **Gom trang này**, kiểm tra giỏ tăng rồi bấm **Phân tích ngay trang này (1-Click)**.
6. Kiểm tra kết quả và tab Dashboard mở đúng domain với `/?session=...`. Đăng nhập A nếu tab mới yêu cầu. Sau khi tải báo cáo thành công, ứng dụng tự bỏ tham số `session` khỏi URL. Kiểm tra báo cáo vừa tạo trong kho của A. B không được thấy báo cáo này.
7. Nếu lỗi, vào `chrome://extensions` → ReviewPulse → **Service worker → Inspect** rồi chạy lại thao tác. Trong **Network** tìm `POST /api/analyze/extension` trên Render và mã HTTP. Kiểm tra ở popup nếu lỗi xảy ra khi đăng nhập. Tránh chia sẻ nội dung review, cookie hay header Authorization.

**Đạt khi** trang mẫu, API và báo cáo dùng đúng hai domain HTTPS, không có yêu cầu đến localhost. Có thể tắt backend và Vite trên máy trước khi thử để loại trừ nhầm lẫn. Chỉ thử thêm trên trang sàn được phép truy cập, với dữ liệu được phép xử lý. Chưa cần phát hành lên Chrome Web Store cho phép thử này.

## 8. Giới hạn chi phí và bật Gemini sau cùng

**Chọn mức chi trước khi thêm key.** Muốn chắc chắn bản thử không phát sinh phí Gemini, giữ `GEMINI_API_KEY` trống. Nếu thử gói miễn phí, tạo dự án riêng trong [Google AI Studio](https://aistudio.google.com/projects), kiểm tra đang ở Free Tier, chưa gắn thanh toán và còn hạn mức cho đúng model. Chỉ dùng dữ liệu mẫu với dịch vụ miễn phí. [Điều khoản Gemini](https://ai.google.dev/gemini-api/docs/terms) yêu cầu tránh gửi thông tin cá nhân, nhạy cảm hoặc bí mật vào dịch vụ miễn phí. Trước khi dùng dữ liệu thật, xác định quyền xử lý, loại thông tin nhận dạng và chọn điều kiện dịch vụ phù hợp.

### Nếu dùng dự án có thanh toán

1. Tách dự án ReviewPulse khỏi các ứng dụng khác. Xem [Billing](https://aistudio.google.com/billing). Nếu tài khoản dùng Prepay, kiểm tra số dư và tắt tự nạp khi muốn kiểm soát thủ công.
2. Vào [Spend](https://aistudio.google.com/spend), chọn đúng dự án, tìm **Monthly spend cap → Edit spend cap**. Nhập ngưỡng theo ngân sách đã duyệt, ví dụ 5 USD/tháng nếu giao diện cho phép, rồi xác nhận đã lưu. Nếu không thấy, kiểm tra quyền, dự án và loại tài khoản. Giữ Demo Mock nếu chưa kiểm soát được chi phí. Theo [Google](https://ai.google.dev/gemini-api/docs/billing#project-spend-caps), tính năng còn thử nghiệm và dữ liệu tính phí có thể trễ khoảng 10 phút, nên chi phí thực có thể vượt ngưỡng.
3. Tạo thêm [cảnh báo ngân sách Google Cloud](https://cloud.google.com/billing/docs/how-to/budgets) cho riêng dự án, ví dụ ở 50%, 80% và 100%. Kiểm tra email nhận cảnh báo. Ngân sách chỉ gửi cảnh báo sẽ không tự ngắt dịch vụ.
4. Xem [Rate limits trong AI Studio](https://aistudio.google.com/rate-limit). Google tính theo dự án, [đặt lại giới hạn yêu cầu ngày theo giờ Thái Bình Dương](https://ai.google.dev/gemini-api/docs/rate-limits). Bộ đếm của ReviewPulse đặt lại lúc 00:00 Việt Nam.

### Ngân sách & Hạn mức cho 50 khách hàng đầu tiên

| Gói | Giá mặc định / 30 ngày | Báo cáo / ngày | Vision + Rewrite / ngày | Review hợp lệ / báo cáo | Lần gọi Gemini tối đa / ngày / shop |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Free** | 0 đ | 5 | 3 | 70 | 18 |
| **Pro** | 199.000 đ | 12 | 8 | 140 | 68 |
| **Business** | 499.000 đ | 25 | 15 | 210 | 190 |

Mỗi báo cáo dùng 1 lần gọi cho mỗi lô 35 đánh giá hợp lệ, cộng 1 lần tổng hợp. Với quy mô **50 khách hàng đầu tiên** (ví dụ 30 shop dùng thử Free + 16 shop Pro + 4 shop Business, doanh thu khoảng `5.180.000 đ/tháng`), mức tiêu thụ thực tế trung bình khoảng **600 – 750 lần gọi Gemini/ngày**, và ngày cao điểm khoảng **1.400 – 1.500 lần gọi/ngày**. Đặt trần cứng máy chủ `GEMINI_DAILY_CALL_LIMIT=1500` đảm bảo phục vụ mượt 50 shop mà vẫn khóa chặt rủi ro chi phí. Trong tuần đầu khi mới có 5–10 shop, chủ hệ thống có thể hạ trần tạm xuống `500` ngay trong tab **Quản trị hệ thống → Vận hành & Thông báo** mà không cần sửa biến trên Render.

Giá trên áp dụng khi khởi tạo bảng giá. Với database đã dùng, chủ hệ thống cập nhật hai giá trong mục thanh toán trước khi mở nhận đơn và kiểm tra lại giá từ tài khoản shop. Số tiền của đơn đang chờ vẫn theo giá lúc tạo. Quota mới áp dụng ngay cho từng hạng gói. Với shop đã trả trước, thông báo và xử lý quyền lợi trước khi đổi quota.

**Dự toán tiền.** Với giả định 5.000 token vào và 1.000 token ra mỗi lần gọi, giá Standard 0,30 và 2,50 USD/triệu token tương ứng khoảng 0,004 USD/lần. Khi dùng hết 30 ngày, Pro khoảng 3,36 USD và Business khoảng 7,92 USD mỗi shop, chưa gồm hạ tầng, hỗ trợ và phí thanh toán. Năm Business có thể cần 39,60 USD/tháng theo giả định đó. Ảnh và báo cáo dài có thể tốn hơn đáng kể. Đo token thực tế trong tuần đầu rồi điều chỉnh theo ngân sách chủ hệ thống chấp nhận. [Bảng giá Google](https://ai.google.dev/gemini-api/docs/pricing).

Đặt ngân sách tiền thật ở AI Studio theo hướng dẫn phía trên. Trần số lần gọi trong ứng dụng không bảo đảm trần USD. Nếu ngân sách chưa duyệt, tiếp tục nghiệm thu với khóa Gemini trống và thanh toán tắt.

### Bật, kiểm tra và ngắt khi cần

1. Trên [API Keys](https://aistudio.google.com/apikey), chọn dự án riêng, tạo khóa mới dành cho backend và kiểm tra phạm vi Gemini API theo [hướng dẫn của Google](https://ai.google.dev/gemini-api/docs/api-key). Giữ SDK `google-genai` và `GEMINI_MODEL=gemini-3.5-flash-lite`.
2. Trong **Render → Environment**, thêm `GEMINI_API_KEY`, dán giá trị khóa rồi **Save and deploy**. Không gửi khóa qua chat hoặc đưa vào GitHub, Vercel hay Chrome Extension. Chạy lại kiểm tra.

```powershell
.\backend\.venv\Scripts\python.exe scripts\check_deploy.py --api $Api --web $Web --expect-key
```

3. `ai_configured=true` chỉ xác nhận có cấu hình. Để kiểm tra thật với chi phí nhỏ, dùng shop thử còn đủ lượt, dán một đánh giá mẫu, ví dụ “Vải áo mỏng, sau lần giặt đầu tiên đường may ở tay bị bung.” Nếu Gemini thành công, kết quả có `mode=gemini_live` và Sidebar còn 4/5, 3/3. Chạy một lượt viết lại bằng mô tả mẫu để kiểm tra 4/5, 2/3. Kiểm tra [Usage](https://aistudio.google.com/usage) sau khi số liệu cập nhật.
4. Nếu kết quả là `demo_mock`, đọc `mode_note`. Lượt đã giữ trước khi gọi Gemini vẫn tính khi nhà cung cấp lỗi. Không cần dùng hết quota thật để kiểm tra fallback. Chạy `.\backend\.venv\Scripts\python.exe -m pytest backend\tests\test_limits.py -q` với các hàm Gemini mô phỏng.
5. **Ngắt Gemini** bằng cách xóa `GEMINI_API_KEY` trên Render rồi **Save and deploy**. Nếu nghi lộ khóa, thu hồi ngay khóa cũ trong AI Studio và kiểm tra Usage. Chạy lại công cụ bỏ `--expect-key`, xác nhận `ai_configured=false` và phân tích mẫu vẫn trả Demo Mock.

**Đạt khi** bạn biết hệ thống đang chạy chế độ nào, kiểm tra được mức sử dụng và biết cách dừng gọi Gemini mà vẫn giữ Dashboard hoạt động.

## Khi gặp lỗi

| Hiện tượng | Kiểm tra trước |
| --- | --- |
| Render build không thấy CSV hoặc Dockerfile | Repository phải có `Dockerfile` và CSV ở gốc. Dùng context `.`, không dùng riêng `backend` |
| Health trả HTML hoặc 502 | Đợi dịch vụ thức dậy, xem **Logs**. Kiểm tra URL Neon, quyền tạo schema, JWT và cổng `PORT`. Tránh dán log chứa bí mật |
| Neon trống dù API chạy | Kiểm tra đúng branch, database, schema `reviewpulse` và `DATABASE_URL` của dịch vụ đang Live |
| Đăng nhập báo CORS hoặc Failed to fetch | So sánh origin trên thanh địa chỉ với `ALLOWED_ORIGINS`, kể cả `www`. Kiểm tra health để loại trừ lỗi máy chủ rồi thử lại sau deploy |
| Frontend gọi `vercel.app/api` hoặc `/api/api` | Sửa `VITE_API_BASE_URL` ở Production, bỏ `/api`, rồi Redeploy |
| 401 sau khi để lâu hoặc mở tab mới | JWT có hạn 60 phút. Đăng nhập lại đúng tài khoản ở Dashboard và trong popup |
| 404 khi mở báo cáo | Kiểm tra đúng tài khoản, đúng backend và báo cáo còn trong 100 bản gần nhất của shop |
| 429 từ ReviewPulse | Đợi số giây trong `Retry-After`. Năm API AI dùng chung 15 yêu cầu/tài khoản/phút và 60/IP/phút. Đăng ký 5/IP/phút, đăng nhập 15/IP/phút. Hết lượt ngày trả Demo Mock |
| Popup kết nối lỗi hoặc tự ngắt | Mở health để đánh thức Render, kiểm tra HTTPS và quyền đúng hostname. Lưu lại hai URL, đăng nhập lại rồi tải lại trang mẫu. Xem kho báo cáo trước khi chạy lại để tránh tốn lượt |
| Có khóa nhưng vẫn Demo Mock | Xem `mode_note`, kiểm tra tài khoản còn lượt, hạn mức Google, quyền khóa và model. Trên 350 review hợp lệ hoặc quá 120.000 ký tự cũng dùng Demo Mock |

## Trước khi mời shop đầu tiên

- [ ] Hai domain HTTPS đúng, 5 kiểm tra tự động đạt, truy vấn Neon và phép thử lưu bền đạt.
- [ ] IP đã kiểm tra trên hai mạng. Hai shop chỉ thấy dữ liệu riêng, kể cả qua link từ Extension.
- [ ] Kiểm tra gói Render và Vercel phù hợp mục đích, dung lượng Neon và phương án khôi phục trước khi nhận dữ liệu thật.
- [ ] Đã chọn Demo Mock hoặc đặt kiểm soát chi phí Gemini, kiểm tra quyền sử dụng dữ liệu và phạm vi đăng ký.
- [ ] Chỉ thu thập nội dung cần thiết. Xem lại dữ liệu cá nhân trước khi phân tích. Giữ cảnh báo ở chế độ mô phỏng đến khi chủ shop xác nhận kênh nhận. Bảo vệ tài khoản Neon và bản sao lưu vì bot token và URL webhook được lưu ở dạng backend đọc được.
- [ ] Thử với vài tài khoản trước, theo dõi lỗi, độ trễ, dung lượng Neon và chi phí rồi mới mở rộng đến 10–50 shop.

## Cập nhật và quay lại bản ổn định

1. Ghi lại commit ổn định và phương án khôi phục Neon trước khi thay đổi schema. Ở thư mục gốc, chạy `.\backend\.venv\Scripts\python.exe -m pytest backend\tests -q`, `node --test tests/extension.test.cjs` và `npm.cmd --prefix frontend run build` khi đã cài đủ thư viện. Xem [README mục 6](README.md#6-kiểm-thử--build).
2. [render.yaml](render.yaml) tắt tự deploy mã nguồn bằng `autoDeployTrigger: "off"`. Khi cập nhật backend, vào [Render → Manual Deploy → Deploy latest commit](https://render.com/docs/deploys). Thay đổi chính tệp Blueprint có thể vẫn được đồng bộ riêng. Kiểm tra kế hoạch trước khi đồng bộ. Đảm bảo bản frontend trên Vercel tương thích với backend đang chạy.
3. Nếu có sự cố, tạm ngắt Gemini khi cần. Dùng [Rollback trên Render](https://render.com/docs/rollbacks) hoặc [Rollback trên Vercel](https://vercel.com/docs/deployments/rollback-production-deployment) cho dịch vụ bị lỗi. Rà lại biến môi trường sau khi quay về bản cũ, đặc biệt là khóa Gemini. Quay lại mã nguồn không khôi phục database Neon. Chạy lại các bước kiểm tra trước khi mở lại cho shop.
