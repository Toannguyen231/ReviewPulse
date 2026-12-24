# Checklist Nộp Tiện ích Lên Store trong 15 Phút

Hướng dẫn từng bước để đưa **ReviewPulse VN v2.4.1** lên **Microsoft Edge Add-ons (Miễn phí 0đ — ưu tiên nộp trước vì duyệt nhanh)** và **Chrome Web Store (\$5 một lần)**.

---

## Bước 0: Chuẩn bị sẵn 4 tài nguyên (đã có sẵn trong repo)

1. **Gói tiện ích sạch (.zip):**
   - Đường dẫn: `frontend/public/reviewpulse-extension.zip`
   - Đã kiểm tra `manifest.json` v2.4.1, pass `node --check` 100% file `.js`, không chứa file rác hay thư mục `store-submission/`.
2. **Logo Store 300×300 (Edge Add-ons) & 128×128 (Chrome Web Store):**
   - Edge Add-ons Store Logo: `edge-store-logo-300x300.png` (`300×300` RGBA nền trong suốt).
   - Chrome Web Store Icon: `chrome-extension/icons/icon128.png` (`128×128` RGBA).
3. **Ảnh chụp màn hình (Screenshots — bắt buộc ít nhất 1 ảnh, khuyên dùng 3 ảnh):**
   - Kích thước chuẩn: **`1280×800`** (hoặc `640×400`), định dạng PNG/JPG không alpha.
   - Chụp 3 màn hình rõ nét nhất:
     1. Thanh gom đánh giá (`ReviewPulse Live`) đang mở trên trang sản phẩm Shopee (có số đếm 1–2 sao, 3 sao, 4–5 sao).
     2. Popup tiện ích v2.4.1 hiển thị kết nối tài khoản + mục Ghim theo dõi định kỳ.
     3. Màn hình Báo cáo phân tích & Soi gộp 3 đối thủ (có thể chụp trực tiếp từ `/demo`).
4. **Nội dung & Chính sách:**
   - Copy từ `chrome-extension/store-submission/LISTING.md`.
   - Copy chính sách từ `chrome-extension/store-submission/PRIVACY_POLICY.md` (dán vào mục Privacy Policy hoặc xuất thành trang tĩnh/Notion công khai lấy URL).

---

## Phần A: Nộp lên Microsoft Edge Add-ons (Miễn phí 0đ · ~7 phút)

1. Truy cập **Microsoft Partner Center**: `https://partner.microsoft.com/en-us/dashboard/microsoftedge/overview` và đăng nhập tài khoản Microsoft (đăng ký Developer Account miễn phí nếu lần đầu).
2. Bấm **Create new extension**.
3. **Packages:** Tải lên file `frontend/public/reviewpulse-extension.zip` → đợi hệ thống kiểm tra `manifest.json` (`2.4.1`) hợp lệ → bấm **Continue**.
4. **Availability:**
   - Visibility: `Public` (hoặc `Hidden` nếu muốn test riêng bằng link trước).
   - Markets: `All markets` (hoặc chọn `Vietnam` + `United States` để đội duyệt quốc tế test dễ).
5. **Properties:**
   - Category: `Productivity`
   - Privacy Policy URL: dán URL chính sách quyền riêng tư (hoặc trang giới thiệu có nội dung `PRIVACY_POLICY.md`).
   - Website URL: `https://reviewpulse.ap.vn`
6. **Store listings:**
   - Chọn ngôn ngữ `Vietnamese` (và thêm `English` để tăng tỷ lệ duyệt nhanh ngay lần đầu).
   - Dán Short Description, Description từ `LISTING.md`.
   - Tải lên `edge-store-logo-300x300.png` vào ô Store Logo (`300×300`) và 2–3 ảnh chụp `1280×800`.
7. **Notes for certification (rất quan trọng để duyệt nhanh trong 2–5 ngày):**
   - Ghi rõ tài khoản test (hoặc hướng dẫn tạo tài khoản miễn phí 0đ bằng email trong 10 giây trên `reviewpulse.ap.vn`), cách test nhanh: mở 1 trang sản phẩm Shopee bất kỳ, mở popup tiện ích và bấm *"Mở Thanh Gom Đánh Giá"*, và dán tóm tắt giải trình quyền từ mục 4 của `LISTING.md`.
8. Bấm **Publish** → Sau khi được duyệt, copy URL Edge Add-ons gắn vào biến môi trường `VITE_EDGE_STORE_URL` trên Cloudflare Pages / Vercel để nút **"Cài từ Edge Add-ons (1 click)"** tự hiện trên web!

---

## Phần B: Nộp lên Chrome Web Store (\$5 một lần · ~8 phút)

1. Truy cập **Chrome Web Store Developer Dashboard**: `https://chrome.google.com/webstore/devconsole` (nếu chưa có tài khoản nhà phát triển, đóng phí đăng ký \$5 một lần bằng thẻ Visa/Mastercard).
2. Bấm **New Item** → tải lên file `frontend/public/reviewpulse-extension.zip`.
3. **Store Listing:**
   - Copy Title, Summary (`<= 132` ký tự), Description từ `LISTING.md`.
   - Category: `Productivity` (hoặc `Shopping`).
   - Tải lên icon `128×128` (`chrome-extension/icons/icon128.png`) và 2–3 ảnh chụp `1280×800` + promo tile `440×280` (tùy chọn).
4. **Privacy Practices (bắt buộc điền kỹ để không bị từ chối):**
   - **Single purpose:** copy nguyên văn mục *Single Purpose Statement* trong `LISTING.md`.
   - **Permission justifications:** copy từng mục `activeTab`, `scripting`, `storage`, `alarms`, `notifications`, `host_permissions` từ `LISTING.md`.
   - **Are you using remote code?** → Chọn **No, I am not using remote code**.
   - **Data usage disclosures:** Tick duy nhất `Website content` (chỉ đọc nội dung đánh giá công khai trên trang sản phẩm khi người dùng thao tác) và `Authentication information` (email/token đăng nhập ReviewPulse VN). Tick đủ 3 cam kết không bán dữ liệu / không dùng ngoài mục đích chính / không dùng đánh giá tín dụng.
   - **Privacy Policy URL:** dán URL chính sách quyền riêng tư khớp `PRIVACY_POLICY.md`.
5. **Distribution:** chọn `Public`, `All regions` (hoặc `Vietnam`).
6. Bấm **Submit for review** → thời gian duyệt thường từ 2–5 ngày làm việc.

---

## Lưu ý trước khi bấm Publish
- Đảm bảo trước khi xuất file `.zip` nộp Store, `dashboardUrl` trong `chrome-extension/settings.js` đã trỏ về tên miền chính thức (`https://reviewpulse.ap.vn` khi DNS đã hoạt động ổn định).
- Nếu bạn bật xác thực Email OTP bắt buộc trên production, nhớ ghi 1 tài khoản demo (email + mật khẩu) trong mục **Notes for certification / Test instructions** để nhân viên duyệt Store đăng nhập kiểm tra được ngay.
