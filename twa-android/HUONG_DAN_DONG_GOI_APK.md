# Hướng Dẫn Đóng Gói File Android `.APK` Chính Thức Cho Điều Phối KV2 (2 Phút — Không Cần Cài Code)

Web Điều Phối KV2 đã đạt chuẩn **PWA + Digital Asset Links** (`/.well-known/assetlinks.json`), nên bạn chỉ cần 2 phút để xuất file `DieuPhoiKV2.apk` chạy toàn màn hình mượt như app Shopee (không thanh địa chỉ Chrome, không bị trình duyệt Xiaomi/Vivo/Zalo chặn):

## Bước 1: Tạo file `.APK` miễn phí trên PWABuilder
1. Đẩy bản cập nhật mới nhất lên Render.
2. Truy cập **https://www.pwabuilder.com** → dán link Render của web KV2 (VD: `https://app-dieu-phoi-kv2.onrender.com`) → bấm **Start**.
3. Chọn **Package For Stores** → chọn **Android (TWA)** → bấm **Generate Package** → bấm **Download Package**.
4. Giải nén file `.zip` vừa tải về, bạn sẽ thấy:
   - File cài đặt: **`DieuPhoiKV2.apk`** (hoặc `app-release-signed.apk`)
   - File chứng chỉ: **`assetlinks.json`** (chứa mã `sha256_cert_fingerprints` giúp app mở toàn màn hình không hiện thanh URL).

## Bước 2: Gắn link `.APK` trực tiếp vào Web Admin (Không cần sửa code)
1. Upload file `.apk` lên **GitHub Releases** (khuyên dùng vì link tải trực tiếp cực nhanh) hoặc **Google Drive** (bật "Bất kỳ ai có đường liên kết") — hoặc bỏ trực tiếp file vào thư mục `public/downloads/dieu-phoi-kv2.apk` rồi push Git.
2. Đăng nhập tài khoản **Super Admin** trên web KV2 → bấm nút **`📦 Quản lý APK App`** ở thanh Quản trị Super Admin.
3. Dán **Link tải `.APK`** + **SHA-256 Fingerprint** (copy từ file `assetlinks.json` ở Bước 1) → bấm **Lưu cấu hình**.

## Kết quả ngay lập tức
- Mọi điện thoại Android của Rider mở web (kể cả từ Zalo/Xiaomi/Vivo/Oppo) sẽ tự động hiện nút xanh **`⬇️ Tải thẳng file App (.APK)`** — bấm 1 chạm tải về cài như ứng dụng bình thường!
- Mỗi lần bạn cập nhật web trên Render, **App `.APK` tự động có tính năng mới luôn**, KHÔNG cần Rider tải lại APK!
