# Câu cá 🎣

Game câu cá do **Lê Hữu Minh Quân** — Lớp 5A5, Trường Tiểu học Kim Đồng, Phường Vị Thanh, Thành phố Cần Thơ — sáng tạo, ngày tạo 18/12/2026. Chơi tại https://quanlhmcauca.vercel.app

## Cách chơi

- Bấm **Thả câu**, chờ phao chìm rồi **giật cần**, sau đó bấm **KÉO** liên tục để kéo cá lên.
- Câu cá kiếm điểm ⭐, lên cấp 🏅, đổi cá lấy gold 🪙 để mua cần, đồ câu, trời câu và trang phục cần thủ.
- Cá nhỏ không được bắt: thả về ao thì cộng điểm bảo tồn, lấy cá nhỏ thì trừ điểm.
- 4 level/map (Ao vườn nhà, Hồ sen, Cá thế giới, Đảo mây), boss thường và boss sự kiện 4 mùa, câu ngày/hoàng hôn/mưa/đêm.
- Không cần đăng nhập: nhập tên (để trống là **Khách**), tiến độ tự lưu trên trình duyệt của từng người.

## Phòng chơi, phòng chờ chung và kết bạn

- Bong bóng **👥 Phòng** mở bảng tạo phòng, đặt tên phòng, nhập mã mời; mỗi ao tối đa **4 bạn**, mỗi bạn một chỗ ngồi riêng quanh ao và thấy nhau đang câu.
- Trong phòng bấm **🤝 Kết bạn** cạnh tên bạn; bạn kia đồng ý thì lưu vào **Bạn bè của mình** để mời/vào phòng nhanh lần sau.
- Nhóm bạn có **phòng chờ chung** được nhớ trên máy: ai vào trước cũng chờ trong cùng phòng, bạn đến sau vào chung; người giữ phòng rời đi thì bạn còn lại giữ phòng tiếp.
- Cả nhóm kéo chung cá đặc biệt **Cá Sấu Hỏa Tiễn Cầu Vồng** mạnh hơn cá thường; thưởng tăng theo số người cùng câu (2 người +20, 3 người +250, 4 người +500 điểm).
- Phòng chỉ sống khi còn ít nhất một bạn online giữ phòng (kết nối trực tiếp giữa các máy, không máy chủ 24/24).

## Bảng xếp hạng và vinh danh

- Thành tích tự gửi lên bảng thống kê chung (Google Apps Script + Google Sheets), tách riêng **người chơi có tên** và **Khách chưa đặt tên**; cùng một người trên hai thiết bị hoặc đổi tên vẫn là hai dòng riêng.
- Huy hiệu mốc hiện trên áo nhân vật, không ghi dòng vinh danh dài: mốc điểm độc quyền người đầu tiên chạm (1.000.000 điểm chỉ Nguyễn Hồng Xuân Khôi có, người thứ hai đạt 1 triệu không có; lên 2M/3M thì đổi sang mốc mới, tiêu điểm không mất), kèm quà kỹ năng VIP **Hào Quang Cầu Vồng VIP** riêng Khôi (6 giây kéo khỏe hơn 20%, cá kéo yếu đi 40%, hồi chiêu 35 giây).
- Bộ đếm **Lượt truy cập** thật qua CountAPI công khai; ở lại trang hơn 5 giây mới tính 1 lượt.

## Cấu trúc file (tách cho nhẹ máy)

- `index.html` — khung trang + cảnh ao.
- `assets/css/cau-ca.css`, `assets/js/cau-ca.js` — giao diện và lối chơi câu cá, nạp ngay.
- `assets/js/nap-module.js` — bộ nạp nhẹ; `assets/css/phong-choi.css` + `assets/js/phong-choi.js` chỉ nạp khi bấm 👥 Phòng.
- Phần Môi trường còn cất trong nháp, không nạp vào game.

---
Tác giả: Lê Hữu Minh Quân — Lớp 5A5, Trường Tiểu học Kim Đồng, Phường Vị Thanh, Thành phố Cần Thơ · 18/12/2026.
