/**
 * Đoạn JS mẫu phía game — gửi thống kê người chơi về Google Sheets
 * và đọc bảng xếp hạng. Muse sẽ gắn vào game sau khi thầy triển khai
 * Apps Script và gửi lại URL_WEB_APP + SECRET.
 *
 * Người chơi KHÔNG đăng nhập: chỉ nhập tên (không nhập thì "Khách").
 * Mã máy ẩn danh tự tạo và lưu trong trình duyệt của từng người.
 */

// Thầy triển khai xong sẽ có URL dạng:
// https://script.google.com/macros/s/AKfyc.../exec
var URL_WEB_APP = 'DAN_URL_WEB_APP_VAO_DAY';

// Phải trùng với SECRET trong Code.gs (chỉ chống spam nhẹ, không phải bảo mật thật).
var SECRET_THONG_KE = 'DOI_SECRET_NAY';

function layMaMay() {
  var KEY = 'cau-ca-ma-may';
  try {
    var id = localStorage.getItem(KEY);
    if (!id) {
      id = 'may-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch (err) {
    return 'may-khong-luu-duoc';
  }
}

/**
 * Gửi thống kê của người chơi hiện tại.
 * stats: { ten, level, diem, tongCa, luotChoi }
 * Dùng text/plain + no-cors để trình duyệt không chặn (không preflight);
 * vì no-cors nên game không đọc được phản hồi — gửi xong là thôi,
 * lỗi mạng cũng không ảnh hưởng việc chơi.
 */
function guiThongKe(stats) {
  if (!URL_WEB_APP || URL_WEB_APP.indexOf('http') !== 0) return;
  var payload = {
    secret: SECRET_THONG_KE,
    maMay: layMaMay(),
    ten: (stats && stats.ten) || 'Khách',
    level: (stats && stats.level) || 0,
    diem: (stats && stats.diem) || 0,
    tongCa: (stats && stats.tongCa) || 0,
    luotChoi: (stats && stats.luotChoi) || 0
  };
  fetch(URL_WEB_APP, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  }).catch(function () { /* mất mạng thì bỏ qua, game vẫn chơi bình thường */ });
}

/**
 * Đọc bảng xếp hạng. Trả về Promise chứa mảng người chơi
 * [{ ten, level, diem, tongCa, luotChoi, capNhatLanCuoi }, ...]
 * đã sắp xếp theo điểm giảm dần; lỗi thì trả mảng rỗng.
 */
function docBangXepHang() {
  if (!URL_WEB_APP || URL_WEB_APP.indexOf('http') !== 0) return Promise.resolve([]);
  return fetch(URL_WEB_APP + '?secret=' + encodeURIComponent(SECRET_THONG_KE))
    .then(function (res) { return res.json(); })
    .then(function (data) { return (data && data.ok && data.nguoiChoi) || []; })
    .catch(function () { return []; });
}

// Ví dụ dùng trong game:
// guiThongKe({ ten: tenNguoiChoi, level: level, diem: diem, tongCa: tongCa, luotChoi: luotChoi });
// docBangXepHang().then(function (ds) { /* vẽ bảng xếp hạng từ ds */ });
