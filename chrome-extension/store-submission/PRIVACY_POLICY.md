# Chính sách Quyền riêng tư — ReviewPulse VN Browser Extension

**Cập nhật lần cuối:** 24/12/2026  
**Sản phẩm:** Tiện ích trình duyệt `ReviewPulse VN - 1-Click Review Analyzer` (v2.4.1)  
**Trang chủ:** `https://reviewpulse.ap.vn`

---

## 1. Dữ liệu tiện ích thu thập và xử lý

Tiện ích ReviewPulse VN chỉ xử lý dữ liệu **khi người dùng chủ động thao tác** trên các trang chi tiết sản phẩm thương mại điện tử được hỗ trợ (Shopee, TikTok Shop, Lazada, Tiki):

1. **Nội dung đánh giá sản phẩm công khai trên trang bạn mở:**
   - Tiêu đề sản phẩm, đường dẫn sản phẩm (URL), điểm đánh giá chung của sản phẩm, số sao, phân loại hàng (màu/size), ngày đánh giá, nội dung bình luận, tên hiển thị công khai đi kèm bình luận và đường dẫn ảnh đánh giá (nếu có).
   - Trong chế độ dự phòng *"Gom vùng đang bôi đen"*, tiện ích chỉ đọc đoạn văn bản bạn chủ động bôi đen trên trang sản phẩm hiện tại.
2. **Thông tin tài khoản ReviewPulse VN của chính bạn:**
   - Email tài khoản shop và mã phiên đăng nhập (JWT access token) để gửi dữ liệu đánh giá về đúng kho báo cáo riêng của bạn trên máy chủ ReviewPulse VN (`https://reviewpulse-al3u.onrender.com` hoặc máy chủ riêng bạn tự cấu hình).
3. **Danh sách theo dõi định kỳ (Watchlist):**
   - Tối đa 5 đường dẫn sản phẩm bạn chủ động bấm *"Ghim sản phẩm"* kèm danh sách chữ ký rút gọn các bình luận đã quét trước đó để phát hiện đánh giá 1–2 sao mới.

## 2. Dữ liệu tiện ích KHÔNG thu thập

- **Không** theo dõi lịch sử duyệt web, không đọc nội dung email, mạng xã hội, trang ngân hàng hay bất kỳ tab nào không phải trang sản phẩm được bạn chủ động quét/ghim.
- **Không** thu thập cookie đăng nhập của sàn thương mại điện tử, không đọc mật khẩu tài khoản sàn, không lưu thông tin thẻ thanh toán.
- **Không** bán, cho thuê hoặc chia sẻ dữ liệu người dùng cho bên thứ ba, mạng quảng cáo hay đơn vị môi giới dữ liệu.
- **Không** dùng dữ liệu người dùng để huấn luyện mô hình AI bên ngoài mục đích tạo báo cáo trực tiếp cho chính tài khoản của bạn.

## 3. Lưu trữ và bảo mật dữ liệu

- **Lưu cục bộ trên trình duyệt:** Cài đặt kết nối, giỏ gom đánh giá tạm, danh sách sản phẩm đã ghim và phiên đăng nhập được lưu cục bộ qua `chrome.storage.session` / `chrome.storage.local`. Khi bạn bấm **Đăng xuất** hoặc gỡ cài đặt tiện ích, phiên đăng nhập và dữ liệu cục bộ sẽ bị xóa.
- **Truyền tải mã hóa:** Mọi kết nối tới máy chủ ReviewPulse VN đều sử dụng giao thức HTTPS.
- **Quyền riêng tư trên báo cáo chia sẻ:** Nếu bạn chủ động bật tính năng chia sẻ link báo cáo công khai (`/share/...`), hệ thống tự động ẩn tên người mua, email shop, cấu hình Telegram và toàn bộ dữ liệu nội bộ.

## 4. Quyền kiểm soát của người dùng

- Bạn có thể tạm dừng/tắt chế độ tự gom hoặc gỡ bỏ sản phẩm khỏi danh sách theo dõi định kỳ bất cứ lúc nào ngay trong popup tiện ích.
- Bạn có thể thu hồi quyền truy cập trang web hoặc gỡ bỏ tiện ích bất cứ lúc nào tại `edge://extensions` hoặc `chrome://extensions`.
- Bạn có thể xóa từng báo cáo hoặc xóa toàn bộ tài khoản và dữ liệu liên quan ngay trong mục **Tài khoản & Cài đặt** trên bảng điều khiển ReviewPulse VN.

## 5. Liên hệ

Mọi thắc mắc hoặc yêu cầu liên quan đến quyền riêng tư và xóa dữ liệu, vui lòng liên hệ quản trị viên ReviewPulse VN qua trang chủ `https://reviewpulse.ap.vn` hoặc email hỗ trợ được công bố trên trang Store.

---

## English Summary (for Store Review)

ReviewPulse VN only reads publicly visible product reviews (text, rating, variant, date, review photo URLs) on supported e-commerce product pages when explicitly triggered by the user or for up to 5 user-pinned watchlist products. Data is transmitted over HTTPS solely to the authenticated user's ReviewPulse VN account to generate review analytics reports and user-configured Telegram alerts. The extension never collects browsing history, platform login cookies, financial information, or unrelated page content, and never sells or transfers user data to third parties or advertising networks.
