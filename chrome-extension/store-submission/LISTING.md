# ReviewPulse VN — Hồ sơ mô tả Store (Microsoft Edge Add-ons & Chrome Web Store)

Tài liệu này chứa sẵn nội dung chuẩn (tiếng Việt & tiếng Anh) và phần giải trình chi tiết từng quyền trong `manifest.json` (v2.4.1) để copy-paste trực tiếp khi nộp lên Microsoft Edge Add-ons và Chrome Web Store.

---

## 1. Thông tin cơ bản (Basic Metadata)

- **Tên tiện ích (Extension Name):** `ReviewPulse VN - 1-Click Review Analyzer`
- **Danh mục (Category):** `Productivity` / `Shopping` (Edge: `Productivity`, Chrome: `Workflow & Planning` hoặc `Shopping`)
- **Ngôn ngữ chính:** Tiếng Việt (`vi`) — kèm bản tiếng Anh (`en`) cho người duyệt quốc tế
- **Phiên bản:** `2.4.1`
- **Trang chủ (Homepage / Website):** `https://reviewpulse.ap.vn` *(hoặc URL chính thức hiện tại `https://review-pulse-rho.vercel.app`)*
- **Email hỗ trợ:** *(điền email hỗ trợ chính thức của bạn, ví dụ `support@reviewpulse.ap.vn` hoặc Gmail quản trị)*

---

## 2. Mô tả ngắn (Short Description — tối đa 132 ký tự)

### Tiếng Việt (128 ký tự)
```text
Gom đánh giá & ảnh 1–5 sao trên Shopee, TikTok Shop, Lazada, Tiki; lọc rác nhận xu, phân tích lỗi bằng AI và báo Telegram định kỳ.
```

### English (127 ký tự)
```text
Collect e-commerce product reviews & photos on Shopee/TikTok Shop, filter coin-farming spam, run AI analysis, and get alerts.
```

---

## 3. Mô tả chi tiết (Detailed Description)

### Tiếng Việt
```text
ReviewPulse VN giúp chủ shop, nhà bán hàng và đội ngũ vận hành trên Shopee, TikTok Shop, Lazada, Tiki đọc nhanh hàng trăm đánh giá khách hàng chỉ với 1 lần bấm — không cần tải file CSV thủ công hay copy từng bình luận.

TÍNH NĂNG CHÍNH:
1. Thanh gom đánh giá trực tiếp trên trang sản phẩm (Live Collector):
   - Tự động nhận diện và gom đánh giá kèm số sao, phân loại hàng (màu/size), ngày đăng và ảnh khách chụp ngay khi bạn lướt qua các bộ lọc 1 sao, 2 sao, 3 sao.
   - Hỗ trợ tự lật nhiều trang đánh giá (Phân tích nhanh, Gom toàn bộ hoặc chọn 3/5/8/10 trang) và giữ giỏ tạm bền vững nếu cần tạm dừng.
   - Chế độ dự phòng "Gom vùng đang bôi đen": vẫn hoạt động ổn định ngay cả khi sàn thay đổi giao diện (DOM/CSS).

2. Phân tích AI & Chẩn đoán điểm yếu đối thủ trên Dashboard ReviewPulse VN:
   - Tự động lọc bình luận rác (câu nhận xu, quá ngắn, trùng lặp) trước khi thống kê.
   - Phân loại chính xác theo 7 nhóm vấn đề TMĐT, cảnh báo rủi ro theo từng phân loại màu/size và xuất kế hoạch xử lý kho/CSKH/mô tả SEO.
   - Soi gộp 3–5 đối thủ cùng ngách để nhận bảng nhiệt tử huyệt, 3 góc ảnh bìa Shopee và 3 hook video TikTok 3 giây.

3. Theo dõi định kỳ & Cảnh báo Telegram (Watchlist):
   - Ghim tối đa 5 sản phẩm cần theo dõi (chu kỳ 2/4/6/12 giờ khi trình duyệt đang mở).
   - Tự động kiểm tra đánh giá 1–2 sao mới hoặc từ khóa rủi ro cao (hàng giả, vỡ, rách, thiếu hàng, khác ảnh) và gửi thông báo về Telegram Bot của shop (không tốn lượt AI).

BẢO MẬT & QUYỀN RIÊNG TƯ:
- Chỉ hoạt động trên trang chi tiết sản phẩm được hỗ trợ khi bạn chủ động mở tiện ích hoặc ghim theo dõi.
- Không đọc dữ liệu ngân hàng, tin nhắn cá nhân, mật khẩu hay lịch sử duyệt web ngoài trang sản phẩm.
- Kết nối tài khoản qua mã kết nối 1 lần (8 ký tự) hoặc đăng nhập shop bằng HTTPS.
```

### English (for Store Reviewers)
```text
ReviewPulse VN is a productivity tool for Vietnamese e-commerce sellers (Shopee, TikTok Shop, Lazada, Tiki) to collect customer reviews from product pages and analyze product defects, packaging issues, and competitor weaknesses on the ReviewPulse VN web dashboard.

KEY FEATURES:
- 1-Click Floating Review Collector: Collect visible product reviews (star rating, variant, date, review text, and review photos) as the seller browses review filters (1-star, 2-star, 3-star), with optional assisted pagination and a manual text-selection fallback mode.
- Seamless Dashboard Sync: Sends collected product reviews directly to the authenticated user's ReviewPulse VN account for spam filtering, defect categorization, and actionable product/listing improvement reports.
- Scheduled Watchlist Monitoring: Users can pin up to 5 product pages to periodically check for new 1–2 star reviews or critical defect keywords and receive Telegram/browser notifications while the browser is open.

PRIVACY & USER CONTROL:
- Runs only on user-initiated product detail pages or explicitly pinned watchlist items after explicit host permission grant.
- Never collects personal browsing history, cookies, payment details, or data from unrelated websites.
```

---

## 4. Giải trình từng quyền trong `manifest.json` (Permission Justifications)

Copy trực tiếp từng mục dưới đây vào form **"Justification for permissions"** của Microsoft Edge Add-ons / Chrome Web Store:

### Single Purpose Statement (Mục đích duy nhất)
```text
Collect customer product reviews and review images from user-opened e-commerce product pages (Shopee, TikTok Shop, Lazada, Tiki) and send them to the user's ReviewPulse VN account for AI defect analysis and new low-star review monitoring.
```

### `activeTab`
```text
Used only when the user clicks the extension popup or floating collector button on an e-commerce product page, allowing the extension to inspect the current tab URL and read visible product reviews without requesting broad permanent access to all browsing tabs.
```

### `scripting`
```text
Used to inject the extension's local content scripts (page_guard.js, extractor.js, collector_widget.js, monitor_scraper.js) into supported e-commerce product detail pages strictly when triggered by the user (collecting reviews, opening the floating collector bar, or checking a user-pinned watchlist product). No remote code is ever downloaded or executed.
```

### `storage`
```text
Used to persist user settings (backend/dashboard URL, auto-open preference), the authenticated shop session token (chrome.storage.session and optional 7-day remembered login in chrome.storage.local), temporary review collection buffers/checkpoints, and the user's pinned watchlist items (up to 5 products).
```

### `alarms`
```text
Used exclusively for the opt-in Scheduled Watchlist Monitor feature, waking the MV3 service worker at the user-chosen interval (every 2, 4, 6, or 12 hours) to check user-pinned product pages for new 1–2 star reviews or critical defect keywords.
```

### `notifications`
```text
Used to display a local desktop browser notification when a scheduled watchlist check detects new 1–2 star reviews or critical defect keywords on a product pinned by the user.
```

### `host_permissions` (`https://reviewpulse-al3u.onrender.com/*`, `http://127.0.0.1:8000/*`, `http://localhost:8000/*`)
```text
Required to communicate with the official ReviewPulse VN API server (and optional local self-hosted backend for development/testing) for shop authentication, health checks, quota status, submitting collected product reviews for analysis, and sending watchlist alerts to the user's configured Telegram bot.
```

### `optional_host_permissions` (`https://*/*`, `http://127.0.0.1/*`, `http://localhost/*`)
```text
Requested strictly at runtime via chrome.permissions.request() ONLY for the specific origin the user explicitly authorizes: (1) an e-commerce product domain when the user pins a product for scheduled watchlist checks, or (2) a custom HTTPS backend URL if the user configures a custom self-hosted ReviewPulse API server in Settings. No wildcard permission is granted automatically on install.
```

### Remote Code Declaration (Câu hỏi "Are you using remote code?")
- Chọn **No (Không sử dụng mã thực thi từ xa)**. Toàn bộ mã JavaScript (`background.js`, `popup.js`, `extractor.js`, `collector_widget.js`, `monitor_scraper.js`, `page_guard.js`, `settings.js`) đều được đóng gói cục bộ bên trong file `.zip`. (Lưu ý: `popup.html` chỉ nạp font chữ CSS Google Fonts `Fira Sans` / `Fira Code`, không nạp script ngoài.)
