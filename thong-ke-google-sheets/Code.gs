/**
 * Cổng nhận thống kê người chơi — Game Câu cá
 * Google Apps Script gắn với một Google Sheet.
 *
 * Cách hoạt động:
 * - Game gửi POST JSON (tên, level, điểm, tổng cá, lượt chơi, mã máy ẩn danh,
 *   kèm số liệu tuần và điểm cao nhất nếu bản game có gửi).
 * - Mỗi máy (mã máy ẩn danh do game tự tạo và lưu trong trình duyệt) có ĐÚNG
 *   MỘT dòng trong sheet "ThongKeNguoiChoi": gửi lại thì cập nhật dòng cũ,
 *   không thêm dòng mới vô hạn.
 * - Game gọi GET để đọc danh sách người chơi dạng JSON.
 * - Tương thích ngược: bản game cũ không gửi số liệu tuần thì các cột tuần
 *   và điểm cao nhất đang có trong dòng được giữ nguyên.
 *
 * SECRET chỉ là chống spam nhẹ (ai xem mã nguồn game cũng thấy), KHÔNG phải
 * bảo mật thật. Số liệu chỉ để vui/tham khảo.
 */

// Khi cập nhật bản triển khai, giữ nguyên giá trị SECRET đang dùng.
// Giá trị dưới đây chỉ là chỗ giữ chỗ trong file mẫu.
var SECRET = 'DOI_SECRET_NAY';

var SHEET_NAME = 'ThongKeNguoiChoi';
/* Bảy cột đầu giữ nguyên thứ tự như bản cũ; các cột số liệu tuần và
   điểm cao nhất nằm tiếp theo ở cuối. */
var HEADERS = ['MaMay', 'TenNguoiChoi', 'Level', 'Diem', 'TongCa', 'LuotChoi',
  'CapNhatLanCuoi', 'DiemCaoNhat', 'Tuan', 'DiemTuan', 'CaTuan', 'LuotTuan'];
/* Trần số dòng trả về. Bảng hiện có vài chục dòng; để trần cao hơn để
   việc xếp hạng theo số liệu tuần không thiếu dòng khi số người chơi tăng,
   trong khi dung lượng JSON vẫn nhỏ. */
var MAX_PLAYERS_RETURN = 500;

function doPost(e) {
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (data.secret !== SECRET) return jsonOut_({ ok: false, error: 'sai secret' });

    var maMay = cleanText_(data.maMay, 64);
    if (!maMay) return jsonOut_({ ok: false, error: 'thieu ma may' });

    var diem = cleanNumber_(data.diem, 0, 100000000);
    var tuanGui = validTuan_(data.tuan);
    var coSoTuan = tuanGui !== '' &&
      (coGiaTri_(data.diemTuan) || coGiaTri_(data.caTuan) || coGiaTri_(data.luotTuan));

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getSheet_();
      var lastRow = sheet.getLastRow();
      var foundRow = 0;
      if (lastRow > 1) {
        var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (var i = 0; i < ids.length; i++) {
          if (String(ids[i][0]) === maMay) { foundRow = i + 2; break; }
        }
      }
      var cu = foundRow
        ? sheet.getRange(foundRow, 1, 1, HEADERS.length).getValues()[0]
        : [];

      /* Điểm cao nhất không bao giờ giảm: lấy giá trị lớn nhất trong
         giá trị đang lưu, điểm hiện tại và giá trị bản game gửi lên. */
      var diemCaoNhat = Math.max(
        cleanNumber_(cu[7], 0, 100000000),
        diem,
        coGiaTri_(data.diemCaoNhat)
          ? cleanNumber_(data.diemCaoNhat, 0, 100000000) : 0);

      /* Chỉ ghi số liệu tuần khi khóa tuần hợp lệ và có kèm số liệu.
         Thiếu hoặc sai định dạng thì giữ nguyên số liệu tuần đang lưu. */
      var tuan = coSoTuan ? tuanGui : (cu[8] === undefined ? '' : cu[8]);
      var diemTuan = coSoTuan
        ? cleanNumber_(data.diemTuan, 0, 100000000)
        : cleanNumber_(cu[9], 0, 100000000);
      var caTuan = coSoTuan
        ? cleanNumber_(data.caTuan, 0, 1000000)
        : cleanNumber_(cu[10], 0, 1000000);
      var luotTuan = coSoTuan
        ? cleanNumber_(data.luotTuan, 0, 1000000)
        : cleanNumber_(cu[11], 0, 1000000);

      var row = [
        maMay,
        cleanText_(data.ten, 30) || 'Khách',
        cleanNumber_(data.level, 0, 999),
        diem,
        cleanNumber_(data.tongCa, 0, 1000000),
        cleanNumber_(data.luotChoi, 0, 1000000),
        new Date(),
        diemCaoNhat,
        tuan,
        diemTuan,
        caTuan,
        luotTuan
      ];

      if (foundRow) {
        sheet.getRange(foundRow, 1, 1, HEADERS.length).setValues([row]);
      } else {
        sheet.appendRow(row);
      }
    } finally {
      lock.releaseLock();
    }
    return jsonOut_({ ok: true });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  try {
    if (!e || !e.parameter || e.parameter.secret !== SECRET) {
      return jsonOut_({ ok: false, error: 'sai secret' });
    }
    var players = [];
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getSheet_();
      var lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        var values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
        for (var i = 0; i < values.length; i++) {
          var v = values[i];
          if (!v[0]) continue;
          var diem = Number(v[3]) || 0;
          players.push({
            ten: String(v[1] || 'Khách'),
            level: Number(v[2]) || 0,
            diem: diem,
            tongCa: Number(v[4]) || 0,
            luotChoi: Number(v[5]) || 0,
            capNhatLanCuoi: v[6] ? new Date(v[6]).toISOString() : null,
            diemCaoNhat: Math.max(Number(v[7]) || 0, diem),
            tuan: formatTuan_(v[8]),
            diemTuan: Number(v[9]) || 0,
            caTuan: Number(v[10]) || 0,
            luotTuan: Number(v[11]) || 0
          });
        }
      }
    } finally {
      lock.releaseLock();
    }
    players.sort(function (a, b) { return b.diem - a.diem; });
    return jsonOut_({
      ok: true,
      tongSoNguoiChoi: players.length,
      nguoiChoi: players.slice(0, MAX_PLAYERS_RETURN)
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  /* Sheet đã có dữ liệu: chỉ bổ sung tiêu đề còn thiếu ở các cột mới,
     không ghi đè tiêu đề hay dữ liệu đang có. */
  var headerCu = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  var headerMoi = [];
  var canGhi = false;
  for (var i = 0; i < HEADERS.length; i++) {
    var o = headerCu[i];
    if (o === '' || o === null || o === undefined) {
      headerMoi.push(HEADERS[i]);
      canGhi = true;
    } else {
      headerMoi.push(o);
    }
  }
  if (canGhi) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([headerMoi]);
  }
  return sheet;
}

/* Khóa tuần dạng YYYY-MM-DD và là ngày có thật; sai thì trả chuỗi rỗng. */
function validTuan_(value) {
  if (typeof value !== 'string') return '';
  var s = value.trim();
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return '';
  var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 2020 || y > 2100) return '';
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 ||
      dt.getUTCDate() !== d) return '';
  return s;
}

/* Ô khóa tuần trong Sheet có thể được lưu dạng ngày; đọc ra thì
   chuẩn hóa lại thành chuỗi YYYY-MM-DD. */
function formatTuan_(value) {
  if (value && typeof value.getTime === 'function' && !isNaN(value.getTime())) {
    var y = value.getFullYear();
    var mo = ('0' + (value.getMonth() + 1)).slice(-2);
    var d = ('0' + value.getDate()).slice(-2);
    return validTuan_(y + '-' + mo + '-' + d);
  }
  return validTuan_(typeof value === 'string' ? value : '');
}

function coGiaTri_(value) {
  return value !== undefined && value !== null && value !== '';
}

function cleanText_(value, maxLen) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function cleanNumber_(value, min, max) {
  var n = Math.floor(Number(value));
  if (!isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
