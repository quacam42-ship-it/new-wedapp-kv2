---
description: Quy tắc làm việc, kiến trúc kỹ thuật và nghiệp vụ vận hành của Web App Điều Phối KV2 (app-dieu-phoi-v2)
---

# QUY TẮC & BỐI CẢNH DỰ ÁN — ĐIỀU PHỐI KV2 (`app-dieu-phoi-v2`)

## 1. Quy Tắc Bắt Buộc Khi Làm Việc Với Chủ Dự Án
1. **Ngôn ngữ:** Luôn trả lời hoàn toàn bằng **tiếng Việt**, ngắn gọn, rõ ràng, dễ hiểu.
2. **Xem trước 2 giao diện trước khi push:** Sau **mọi** lần chỉnh sửa giao diện hoặc tính năng, **BẮT BUỘC** tạo/cập nhật ngay bản xem trước tương tác (artifact `.html`) hiển thị **đồng thời 2 giao diện (Rider và Admin/FTE)** để chủ dự án duyệt trước khi đẩy lên Render.
3. **Không tự động `git push`:** Chủ dự án sẽ duyệt giao diện rồi tự chạy lệnh Git push lên Render. Cuối mỗi lần chỉnh sửa, cung cấp sẵn câu lệnh PowerShell (`git add ...`, `git commit ...`, `git push`) khớp chính xác với `git status --short`.
4. **Môi trường phát triển:** Windows PowerShell 5.1 (không dùng `&&`, dùng `;`, dùng `npm.cmd`). Luôn kiểm tra cú pháp JS/HTML + chạy kiểm thử tự động trước khi báo xong.
5. **Quy chuẩn trạng thái "Đang chọn" trên toàn web (`.kv2-chip.is-active`):**
   - Mọi nút lọc, chip, tab chọn từ nay về sau **phải** dùng hệ thống class `.kv2-chip` / `.kv2-chip.is-active` (nền đậm tương phản cao + chữ trắng tinh + tiền tố `✓ ` + viền sáng nổi bật).
   - Tuyệt đối **không** trộn Bootstrap `bg-white` với `btn-dark` / `text-white` (tránh lỗi chữ trắng trên nền trắng).
6. **Cache-buster JS:** Mỗi khi sửa các file trong `public/js/` (`lich-off.js`, `profile_rider.js`, `thong-tin-rider.js`, v.v.), luôn tăng chuỗi query `?v=...` trong `index.html` để điện thoại Rider/FTE nhận bản mới ngay.

---

## 2. Kiến Trúc & Hiệu Năng (Quy Mô > 300 Người Truy Cập Đồng Thời)
- **Stack:** Node.js + Express (`server.js`), Google Sheets API v4, Vanilla JS + Bootstrap 5 (`index.html`, `public/js/*`, `quan-ly-tai-khoan.html`), deploy trên Render (`new-wedapp-kv2.onrender.com`).
- **Tối ưu chịu tải:** `compression`, `helmet`, `express-rate-limit` theo user/IP (NAT-aware), `Pre-Gzip + ETag 304`, `singleflight` (chống thundering herd khi nhiều người gọi cùng lúc), `BatchAppendQueue` cho điểm danh & đơn OFF, `withWriteLock` mutex chống ghi đè đua nhau trên Google Sheets, endpoint `GET /healthz`.
- **Bảo mật đường dẫn:** Chỉ công khai thư mục `public/` qua `express.static`. Tuyệt đối không dùng `express.static(__dirname)`. File `service_account.json` nằm trong `.gitignore`, chạy production qua biến môi trường `GOOGLE_SERVICE_ACCOUNT_JSON` trên Render.

---

## 3. Xác Thực, Phân Quyền & Cổng Quản Trị
- **Cookie & Mật khẩu:**
  - Xác thực bằng `kv2_session` (`HttpOnly`, `SameSite=Lax`, `Secure` trên HTTPS, JWT ký bằng `JWT_SECRET`) + mã hóa mật khẩu `bcryptjs` + kiểm tra quyền sống (`resolveLiveUserAccess`) trên mọi route.
  - **Giữ số `0` ở đầu SĐT và Mật khẩu số:** Mọi lệnh ghi SĐT/mật khẩu lên Google Sheets **bắt buộc** dùng `valueInputOption: 'RAW'` và chuẩn hóa SĐT qua `chuanHoaSdtVN()`.
- **Lưu đăng nhập & Tự động đăng nhập 1 chạm:**
  - Cả 2 tab **RIDER KV2** và **FTE / ADMIN** đều có ô tích `Lưu đăng nhập` (mặc định tích sẵn).
  - Tích chọn: gia hạn trượt **90 ngày** (`kv2_session`), tự khôi phục phiên qua `GET /api/auth/sync-session` kể cả khi `localStorage` bị xóa, và lưu tối đa **4 tài khoản** vào cookie `kv2_remember_vault` (`HttpOnly`, mã hóa **AES-256-GCM**) kèm `passFingerprint` (tự hủy ngay khi đổi/cấp lại MK hoặc khóa tài khoản).
  - Bỏ tích (máy chung): phiên tạm `session-only` 12 giờ, không lưu vào vault.
- **Chặn nhập sai tab đăng nhập:** Khi Rider gõ mã ID số (không có chữ `Ops`) vào tab FTE/Admin hoặc Đăng ký FTE → cảnh báo rõ và hỗ trợ chuyển sang tab `RIDER`.
- **Bảng phân quyền Super Admin (`#modalAdminUsers`):** Thu gọn vừa màn hình, không hiện thanh kéo ngang.
- **Cổng riêng Super Admin (`/quan-ly-tai-khoan`):**
  - File gốc `quan-ly-tai-khoan.html` nằm ngoài `public/`, chỉ `SUPER_ADMIN` truy cập được (`403` với Rider/FTE/khách).
  - Gồm 3 tab: **Tài khoản Rider** (Reset = ID, Cấp MK mới kèm mẫu tin Zalo copy 1 chạm, Sửa SĐT/Quận ở/BSX), **Tài khoản FTE** (Reset = User, Cấp MK mới, có Mobile Card), và **💡 Hộp Góp Ý Web** (đọc/cập nhật trạng thái tab `GOP_Y_WEB` trên `SPREADSHEET_ACCOUNT_ID`).

---

## 4. Nghiệp Vụ Vận Hành KV2 (Các Luật Bất Biến)
### A. Điểm Danh QR
- **Mặc định khóa cả 2 cổng QR (`COT1 = DONG`, `COT2 = DONG`, `CA_CONFIG_VERSION = 2`)** mỗi khi deploy/khởi động lại trên Render.
- Mã QR xoay vòng động mỗi 3 phút (`R3_<bucket>_<hmac>`) tạo cục bộ bằng `QRCode.toDataURL`, chỉ trả cho Staff có quyền `diemDanh.view`.
- Bắt buộc chụp ảnh camera trực tiếp có watermark, ghi GPS accuracy, chống điểm danh hộ (khớp phiên Rider + `deviceId` theo ca).
- **Ẩn hoàn toàn mục Điểm danh QR** trong giao diện & hồ sơ của Rider.

### B. Đăng Ký Lịch OFF Tuần & Chống Lách Luật
- Giới hạn chuẩn **1 ngày OFF/tuần** cho mỗi nhóm phường.
- Riêng **Quận 2** và **Quận 7** (nhóm rộng): xét giới hạn slot theo **Phường Deli** — Rider chung phường không được OFF trùng ngày; nếu chọn trùng sẽ hiện cảnh báo đã đăng ký sau Rider kia và bắt buộc ghi rõ lý do + ảnh minh chứng.
- **Chống tách đơn:** Server cộng dồn tổng số ngày OFF trong cùng tuần của tất cả đơn `Chờ duyệt` + `Đã duyệt` của Rider đó.
- **Chống sửa ngày giữ chỗ đầu:** Khi Rider sửa đơn đổi sang ngày khác (`POST /api/xin-off/update`), reset timestamp xếp lại thứ tự ưu tiên.
- **Duyệt đơn OFF (`#modalDuyetOff` & `#modalTongHopDonXinPhep`):** Có bộ lọc Smart Triage (`.kv2-chip.is-active`), đếm số đơn đột xuất trong tháng; trên mobile (`< 992px`) hiển thị dạng **Thẻ Mobile Card** đầy đủ nút `Preview`, `Xem ảnh`, `Duyệt`, `Từ chối` không kéo ngang.
- Lý do từ chối trong lịch sử đơn của Rider chỉ hiển thị **1 lần duy nhất**.

### C. Giao Diện Rider (Mobile-First)
- **Ẩn thanh `.top-navbar` trên đỉnh** đối với Rider; dùng Hero Header (tên dùng `.rider-hero-name` với `line-height: 1.5; overflow: visible` + `.normalize('NFC')` chống mất dấu tiếng Việt), dải tiện ích nhanh + nút **Đăng xuất** ngay tại hồ sơ, và thanh đáy 4 nút (`Trang chủ / Hàng hóa / Lịch tháng / Thông tin`).
- Hiện cảnh báo nhắc điền đầy đủ hồ sơ (SĐT, Quận ở, Biển số xe) + nút **Hướng dẫn**.
- **Bố cục 2 hàng 3 ô:**
  - Hàng 1: **Lịch OFF tuần** (hiệu ứng màu trạng thái Full / Có OFF / Hôm nay OFF) + **Đơn tồn tuyến** (nhấp nháy xanh khi `< 3` đơn, nhấp nháy đỏ khi `>= 3` đơn, cảnh báo đỏ đơn **HV** cần quét, ghi rõ **Phường** của mã Zone).
  - Hàng 2: **Nhóm của tôi** (ngang 100%, với Rider thường) hoặc **TUYẾN BACKUP HÔM NAY** (với cả BK Chung & BK Bình Thạnh, hiện giờ lấy hàng `7H / 11H`, tóm tắt số tuyến PICK/DELI, Mã Zone + Hub trả hàng).
- **Ô Hub trả hàng (`renderHtmlZoneVaHub` & `thong-tin-rider.js`):** Có hướng dẫn nhỏ **`Chạm vào ô này để mở Google Maps chỉ đường`**, bấm vào mở thẳng `google.com/maps/dir/?api=1&destination=...`.
- **Ô Đơn tồn tuyến của Rider (`#boxDonTonTuyenRider`):** Nhấn vào mở popup `#modalDonTonCuaRider` hiển thị danh sách **mã đơn chưa quét** (xếp đơn HV lên đầu, lọc `Tất cả / HV / MP / WH`, tìm nhanh).
- **KHÔNG CHO RIDER COPY MÃ ĐƠN:** Cấm tuyệt đối sao chép/bôi đen mã đơn đối với `RIDER` ở mọi nơi (`#modalDonTonCuaRider`, `#modalChiTietDon`, bảng `HV`) để bắt buộc quét mã vạch kiện hàng thực tế. Admin/FTE vẫn copy bình thường.
- **Ô Góp ý cải tiến Web (`#modalGopYWeb`):** Có mặt trên cả Rider và Admin/FTE, hỗ trợ ẩn danh, lưu lên tab `GOP_Y_WEB`.

### D. Giao Diện Admin / FTE (Desktop & Mobile-First)
- **Trung tâm điều hành nhanh KV2:** 4 ô KPI nhanh — ô thứ 2 là nút **`XẾP BACKUP DELI HÔM NAY`** (`window.moXepBackupDeliHomNayNgay()`).
- **Mobile FTE/Admin (`<= 768px`):**
  - Header thu gọn thành 2 hàng (logo + badge tên + `↻` + `☰ Menu`, hàng 2 là tab cuộn ngang).
  - Thanh điều hướng đáy 5 nút (`Tuyến RD / Lịch OFF / Hàng hóa / Xếp BK / ☰ Thêm`) + ngăn kéo `#modalStaffMobileDrawer` phân quyền động.
  - `Tuyến Rider` hiển thị dạng Thẻ Mobile Card (`#riderMobileCardsMain`).
  - `Hàng Hóa` có 2 chip chuyển 1 chạm `PENDING ATTEMPT / INBOUND` (không phụ thuộc hover).
  - `Lịch OFF`: 4 nút Điền OFF xếp lưới 2×2, 5 ô Quận xếp lưới 3 cột trên màn nhỏ, `MA TRẬN OFF` ghim dính cột đầu tiên khi vuốt ngang.

### E. Tài Khoản Giả Rider Test Sandbox
- **ID:** `999999` (Tab `RIDER`) — chạy hoàn toàn trong RAM (`demoRiderSandbox` trong `server.js`), **tuyệt đối không ghi dữ liệu lên Google Sheets thật**.
- Tích hợp sẵn thanh chuyển **6 chế độ test 1 chạm** (chỉ hiện trên ID `999999`, API `/api/demo-rider/mode` chặn `401/403` với mọi tài khoản khác): `RIDER_THUONG`, `RIDER_CANH_BAO`, `BK_CHUA_XEP`, `BK_XEP_DELI`, `BK_XEP_KEP`, `BK_BINH_THANH` + nút `Reset Sandbox`.

---

## 5. Bản Đồ File Chính
- `server.js`: Toàn bộ Express API, JWT/Vault auth, Google Sheets cache/lock/queue, Demo Rider Sandbox, Feedback `GOP_Y_WEB`, route bảo vệ `/quan-ly-tai-khoan`.
- `index.html`: Giao diện chính (Login, Admin/FTE Desktop & Mobile, Rider Profile, Modals).
- `quan-ly-tai-khoan.html`: Cổng riêng Super Admin cấp lại MK & quản lý Hộp Góp Ý Web.
- `public/js/lich-off.js`: Ma trận OFF, Duyệt đơn OFF, Xếp Backup, Popup Mã đơn chưa quét, Hub Maps, Nhóm của tôi, Đăng ký lịch tuần sau.
- `public/js/profile_rider.js`: Hồ sơ cá nhân Rider, cảnh báo thiếu thông tin, hiển thị Ca/BK/Pick/Deli, đồng bộ badge chờ duyệt.
- `public/js/thong-tin-rider.js`: Tra nhanh Hub To Hub (không dấu, lọc Quận, Tuyến của tôi, Google Maps chỉ đường), Group Zalo, Quy định.
- `public/js/performance_rider.js`, `public/js/doi-des.js`, `public/js/lich-xe.js`: Các phân hệ Performance, Đổi Des, Lịch Xe.
