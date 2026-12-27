# Thống kê người chơi game câu cá vào Google Sheets — hướng dẫn cho thầy

Mục đích: người chơi nhập tên (không nhập thì "Khách"), **không đăng nhập**;
game tự gửi tên, level, điểm, tổng cá, lượt chơi về một Google Sheet của thầy
để xem dashboard/bảng xếp hạng chung. Chỉ thầy đăng nhập **một lần** lúc
triển khai dưới đây (khoảng vài phút).

## Các bước

1. Mở Google Drive của thầy, tạo một **Google Sheet mới**, đặt tên ví dụ
   `Thống kê game câu cá Minh Quân`.
2. Trong Sheet, vào menu **Extensions → Apps Script**.
3. Xóa đoạn code mẫu, dán toàn bộ nội dung file `Code.gs` (cùng thư mục này) vào.
4. Ở dòng `var SECRET = 'DOI_SECRET_NAY';` đổi thành một chuỗi riêng của thầy
   (ví dụ `cauca2026-xyz`), rồi bấm **Save** (biểu tượng đĩa).
5. Bấm **Deploy → New deployment**, chọn loại **Web app**.
6. Đặt **Execute as: Me**, **Who has access: Anyone**, rồi bấm **Deploy**.
7. Google hỏi cấp quyền: chọn tài khoản của thầy, bấm **Allow/Cho phép**
   (nếu hiện cảnh báo "chưa xác minh": **Advanced → Go to ... (unsafe)** —
   đây là script của chính thầy).
8. Copy **Web app URL** (dạng `https://script.google.com/macros/s/AKfyc.../exec`).
9. Gửi lại cho Muse: **URL đó + chuỗi SECRET thầy đã đặt**. Muse gắn vào
   game, commit lên repo `quanlhm_cauca`, Vercel tự deploy.
10. Xong: mỗi máy người chơi có một dòng trong sheet `ThongKeNguoiChoi`
    (tự tạo), chơi tiếp thì dòng đó tự cập nhật; thầy mở Sheet là xem được
    toàn bộ người chơi.

## Lưu ý

- Người chơi không đăng nhập gì cả, chỉ nhập tên trong game.
- Ai có link game cũng gửi được số liệu (SECRET chỉ chống spam nhẹ), nên
  số liệu chỉ để vui/tham khảo, đừng dùng làm điểm chính thức.
- Sau này sửa `Code.gs` thì phải **Deploy → Manage deployments → Edit →
  New version** thì bản mới mới chạy; URL giữ nguyên.
