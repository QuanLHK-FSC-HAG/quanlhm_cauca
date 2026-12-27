/**
 * Cổng nhận thống kê người chơi — Game Câu cá
 * Google Apps Script độc lập, mở Google Sheet bằng ID.
 *
 * Cách hoạt động:
 * - Game gửi POST JSON (tên, level, điểm, tổng cá, lượt chơi, mã máy
 *   ẩn danh, kèm số liệu tuần và điểm cao nhất nếu bản game có gửi).
 * - Mỗi máy có ĐÚNG MỘT dòng trong sheet "ThongKeNguoiChoi": gửi lại
 *   thì cập nhật dòng cũ, không thêm dòng mới vô hạn.
 * - Game gọi GET để đọc danh sách người chơi dạng JSON.
 * - Tương thích ngược: bản game cũ không gửi số liệu tuần thì các cột
 *   tuần, điểm cao nhất và cột mốc đang có trong dòng được giữ nguyên.
 * - Sheet "MocDauTien" ghi người đầu tiên chạm từng mốc lượt chơi và
 *   mốc điểm. Việc ghi diễn ra trong cùng khóa với cập nhật thống kê,
 *   nên hai máy gửi cùng lúc vẫn chỉ một người giữ mỗi mốc. Các mốc
 *   đầu của dãy đã có người giữ sẵn trong bảng gieo; logic không bao
 *   giờ ghi đè các dòng đã có người giữ.
 *
 * SECRET chỉ là chống spam nhẹ (ai xem mã nguồn game cũng thấy), KHÔNG
 * phải bảo mật thật. Số liệu chỉ để vui/tham khảo.
 */

// Khi triển khai: thay hai giá trị giữ chỗ dưới đây bằng SECRET đang
// dùng và ID của Google Sheet chứa dữ liệu. Không ghi giá trị thật
// vào file mẫu lưu trong kho mã.
var SECRET = 'DOI_SECRET_NAY';
var SPREADSHEET_ID = '1_Ij2FNq-s7nfsEinnA56DtClPqFsFFKAbPZQCxY10VM';

var SHEET_NAME = 'ThongKeNguoiChoi';
/* Bảy cột đầu giữ nguyên thứ tự như bản cũ; các cột số liệu tuần,
   điểm cao nhất và cột mốc nằm tiếp theo ở cuối. */
var HEADERS = ['MaMay', 'TenNguoiChoi', 'Level', 'Diem', 'TongCa', 'LuotChoi',
  'CapNhatLanCuoi', 'DiemCaoNhat', 'Tuan', 'DiemTuan', 'CaTuan', 'LuotTuan',
  'MocDiemGiu', 'MocLuotGiu'];
/* Trần số dòng trả về. Bảng hiện có vài chục dòng; để trần cao hơn để
   việc xếp hạng theo số liệu tuần không thiếu dòng khi số người chơi
   tăng, trong khi dung lượng JSON vẫn nhỏ. */
var MAX_PLAYERS_RETURN = 500;

/* Dãy mốc sẵn theo công thức: mỗi bước một mốc tới trần. Mốc lượt
   chơi xét từ 3.000 tới 10.000, mốc điểm xét từ 2.000.000 tới
   10.000.000.000; các mốc thấp hơn trong bảng gieo đã có người giữ
   và không xét lại. Sheet mốc chỉ ghi các mốc đã có người giữ, không
   gieo sẵn từng dòng trống. Vượt trần thì giữ mốc trần. */
var MILESTONE_SHEET_NAME = 'MocDauTien';
var MILESTONE_HEADERS = ['Loai', 'Moc', 'MaMay', 'TenNguoiChoi',
  'GiaTriLucCham', 'ChamLuc'];
var DIEM_FIRST = 2000000;
var DIEM_STEP = 1000000;
var DIEM_MAX = 10000000000;
var LUOT_FIRST = 3000;
var LUOT_STEP = 1000;
var LUOT_MAX = 10000;
/* Các mốc đầu dãy đã có người giữ. Mã máy để trống trong bảng gieo;
   khi đúng tên này gửi thống kê, mã máy được ghi bổ sung vào dòng mốc
   để các lần sau đối chiếu theo mã máy. */
var SEEDED_HOLDERS = [
  { loai: 'luot', moc: 1000, ten: 'Nguyễn Hồng Xuân Khôi' },
  { loai: 'luot', moc: 2000, ten: 'Nguyễn Hồng Xuân Khôi' },
  { loai: 'diem', moc: 1000000, ten: 'Nguyễn Hồng Xuân Khôi' }
];

function doPost(e) {
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (data.secret !== SECRET) return jsonOut_({ ok: false, error: 'sai secret' });

    var maMay = cleanText_(data.maMay, 64);
    if (!maMay) return jsonOut_({ ok: false, error: 'thieu ma may' });

    var ten = cleanText_(data.ten, 30) || 'Khách';
    var diem = cleanNumber_(data.diem, 0, 100000000000);
    var luotChoi = cleanNumber_(data.luotChoi, 0, 1000000);
    var tuanGui = validTuan_(data.tuan);
    var coSoTuan = tuanGui !== '' &&
      (coGiaTri_(data.diemTuan) || coGiaTri_(data.caTuan) || coGiaTri_(data.luotTuan));

    var heldDiem = [];
    var heldLuot = [];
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
        cleanNumber_(cu[7], 0, 100000000000),
        diem,
        coGiaTri_(data.diemCaoNhat)
          ? cleanNumber_(data.diemCaoNhat, 0, 100000000000) : 0);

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

      /* Mốc đã giữ trên dòng hiện tại được giữ nguyên; mốc mới chạm
         được ghi trong cùng khóa này. Tiêu điểm hay lượt chơi giảm
         xuống không làm mất mốc đã giữ. Một số tên hiển thị chỉ ghi
         thống kê thường và không xét mốc. */
      if (!laTenKhongXetMoc_(ten)) {
        heldDiem = parseMilestones_(cu[12], DIEM_STEP, DIEM_STEP);
        heldLuot = parseMilestones_(cu[13], LUOT_STEP, LUOT_STEP);
        claimMilestones_('diem', DIEM_FIRST, DIEM_STEP, DIEM_MAX, diem, maMay, ten, heldDiem)
          .forEach(function (moc) {
            if (heldDiem.indexOf(moc) === -1) heldDiem.push(moc);
          });
        claimMilestones_('luot', LUOT_FIRST, LUOT_STEP, LUOT_MAX, luotChoi, maMay, ten, heldLuot)
          .forEach(function (moc) {
            if (heldLuot.indexOf(moc) === -1) heldLuot.push(moc);
          });
        heldDiem.sort(function (a, b) { return a - b; });
        heldLuot.sort(function (a, b) { return a - b; });
      }

      var row = [
        maMay,
        ten,
        cleanNumber_(data.level, 0, 999),
        diem,
        cleanNumber_(data.tongCa, 0, 1000000),
        luotChoi,
        new Date(),
        diemCaoNhat,
        tuan,
        diemTuan,
        caTuan,
        luotTuan,
        heldDiem.join(','),
        heldLuot.join(',')
      ];

      if (foundRow) {
        sheet.getRange(foundRow, 1, 1, HEADERS.length).setValues([row]);
      } else {
        sheet.appendRow(row);
      }
    } finally {
      lock.releaseLock();
    }
    return jsonOut_({ ok: true, mocDiemGiu: heldDiem, mocLuotGiu: heldLuot });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  try {
    if (!e || !e.parameter || e.parameter.secret !== SECRET) {
      return jsonOut_({ ok: false, error: 'sai secret' });
    }
    var maMay = cleanText_(e.parameter.maMay, 64);
    var players = [];
    var cuaMay = null;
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
          var khongXetMoc = laTenKhongXetMoc_(String(v[1] || ''));
          var mocDiemGiu = khongXetMoc
            ? [] : parseMilestones_(v[12], DIEM_STEP, DIEM_STEP);
          var mocLuotGiu = khongXetMoc
            ? [] : parseMilestones_(v[13], LUOT_STEP, LUOT_STEP);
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
            luotTuan: Number(v[11]) || 0,
            mocDiemGiu: mocDiemGiu,
            mocLuotGiu: mocLuotGiu
          });
          if (maMay && String(v[0]) === maMay) {
            cuaMay = { mocDiemGiu: mocDiemGiu, mocLuotGiu: mocLuotGiu };
          }
        }
      }
    } finally {
      lock.releaseLock();
    }
    players.sort(function (a, b) { return b.diem - a.diem; });
    var response = {
      ok: true,
      tongSoNguoiChoi: players.length,
      nguoiChoi: players.slice(0, MAX_PLAYERS_RETURN)
    };
    if (maMay) {
      response.mocDiemGiuCuaMay = cuaMay ? cuaMay.mocDiemGiu : [];
      response.mocLuotGiuCuaMay = cuaMay ? cuaMay.mocLuotGiu : [];
    }
    return jsonOut_(response);
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/* Ghi người đầu tiên chạm các mốc của một loại, trả về các mốc máy
   này mới giữ thêm (mốc đã giữ từ trước nằm trên dòng người chơi).
   Kiểm tra theo công thức: cache giữ "mốc nước" — mọi mốc tới đó đã
   có người giữ — nên lượt gửi thông thường chỉ so một phép tính,
   không quét sheet mốc và không lặp qua dãy mốc. Chỉ khi giá trị
   vượt mốc nước mới đọc sheet mốc một lần và ghi các mốc còn trống
   trong đoạn mới; mỗi mốc chỉ được xử lý một lần duy nhất. Dòng mốc
   đã có người giữ không bao giờ bị ghi đè. */
function claimMilestones_(loai, first, step, cap, value, maMay, ten, held) {
  var mine = [];
  var seeded = SEEDED_HOLDERS.filter(function (s) {
    return s.loai === loai && s.ten === ten &&
      (held || []).indexOf(s.moc) === -1;
  });
  if (seeded.length) {
    /* Dòng gieo sẵn chưa có mã máy: đúng tên người giữ thì nhận mốc
       và ghi bổ sung mã máy để lần sau đối chiếu theo mã máy. */
    var seedSheet = getMilestoneSheet_();
    var seedValues = seedSheet.getRange(
      2, 1, Math.max(seedSheet.getLastRow() - 1, 0),
      MILESTONE_HEADERS.length).getValues();
    seeded.forEach(function (s) {
      for (var i = 0; i < seedValues.length; i++) {
        var v = seedValues[i];
        if (String(v[0]) === loai && Number(v[1]) === s.moc) {
          if (!v[2]) seedSheet.getRange(i + 2, 3).setValue(maMay);
          if (String(v[2] || maMay) === maMay) mine.push(s.moc);
          break;
        }
      }
    });
  }

  var state = milestoneState_(loai, first, step);
  var highest = Math.min(Math.floor(value / step) * step, cap);
  if (highest < first) return mine;

  if (highest <= state.watermark) return mine;

  var sheet = getMilestoneSheet_();
  var claimed = {};
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, MILESTONE_HEADERS.length)
      .getValues().forEach(function (v) {
        if (String(v[0]) === loai && (v[2] || v[3])) {
          claimed[Number(v[1]) || 0] = true;
        }
      });
  }
  var now = new Date();
  var newRows = [];
  for (var m = Math.max(first, state.watermark + step);
       m <= highest; m += step) {
    if (claimed[m]) continue;
    newRows.push([loai, m, maMay, ten, value, now]);
    claimed[m] = true;
    mine.push(m);
  }
  if (newRows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length,
      MILESTONE_HEADERS.length).setValues(newRows);
  }
  var watermark = state.watermark;
  while (claimed[watermark + step]) watermark += step;
  saveMilestoneState_(loai, watermark);
  return mine.sort(function (a, b) { return a - b; });
}

/* Trạng thái mốc nước của một loại, đọc từ cache; cache trống thì
   dựng lại từ sheet mốc một lần rồi lưu cache. */
function milestoneState_(loai, first, step) {
  var cache = CacheService.getScriptCache();
  var raw = cache.get('moc-nuoc-' + loai);
  if (raw !== null && raw !== undefined && raw !== '') {
    return { watermark: Number(raw) || (first - step) };
  }
  var sheet = getMilestoneSheet_();
  var claimed = {};
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, MILESTONE_HEADERS.length)
      .getValues().forEach(function (v) {
        if (String(v[0]) === loai && (v[2] || v[3])) {
          claimed[Number(v[1]) || 0] = true;
        }
      });
  }
  var watermark = first - step;
  while (claimed[watermark + step]) watermark += step;
  saveMilestoneState_(loai, watermark);
  return { watermark: watermark };
}

function saveMilestoneState_(loai, watermark) {
  CacheService.getScriptCache()
    .put('moc-nuoc-' + loai, String(watermark), 21600);
}

/* Chuẩn hóa tên hiển thị để so khớp: bỏ dấu, khoảng trắng và phân
   biệt hoa/thường. */
function chuanHoaTen_(ten) {
  return String(ten || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function laTenKhongXetMoc_(ten) {
  var chuan = chuanHoaTen_(ten);
  return chuan === 'quanlhm' || chuan === 'quanlhk';
}

function parseMilestones_(value, first, step) {
  return String(value || '').split(',')
    .map(function (part) { return Number(part) || 0; })
    .filter(function (moc, index, list) {
      return moc >= first
        && moc % step === 0
        && list.indexOf(moc) === index;
    })
    .sort(function (a, b) { return a - b; });
}

function openSpreadsheet_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function getSheet_() {
  var ss = openSpreadsheet_();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  ensureHeaders_(sheet, HEADERS);
  return sheet;
}

function getMilestoneSheet_() {
  var ss = openSpreadsheet_();
  var sheet = ss.getSheetByName(MILESTONE_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(MILESTONE_SHEET_NAME);
  ensureHeaders_(sheet, MILESTONE_HEADERS);
  seedMilestones_(sheet);
  return sheet;
}

/* Gieo sẵn ba dòng mốc đầu dãy kèm người giữ nếu còn thiếu. Các mốc
   còn lại không gieo dòng trống; khi có người chạm mới ghi dòng. */
function seedMilestones_(sheet) {
  var lastRow = sheet.getLastRow();
  var existing = {};
  if (lastRow > 1) {
    var values = sheet.getRange(
      2, 1, lastRow - 1, MILESTONE_HEADERS.length).getValues();
    values.forEach(function (v) {
      var moc = Number(v[1]) || 0;
      if (v[0] && moc) existing[String(v[0]) + ':' + moc] = true;
    });
  }
  var seed = [];
  SEEDED_HOLDERS.forEach(function (s) {
    if (!existing[s.loai + ':' + s.moc]) {
      seed.push([s.loai, s.moc, '', s.ten, '', '']);
    }
  });
  if (seed.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, seed.length,
      MILESTONE_HEADERS.length).setValues(seed);
  }
}

/* Sheet trống thì ghi tiêu đề; sheet đã có dữ liệu thì chỉ bổ sung
   tiêu đề còn thiếu ở các cột mới, không ghi đè tiêu đề hay dữ liệu
   đang có. */
function ensureHeaders_(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return;
  }
  var current = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  var merged = [];
  var changed = false;
  for (var i = 0; i < headers.length; i++) {
    var cell = current[i];
    if (cell === '' || cell === null || cell === undefined) {
      merged.push(headers[i]);
      changed = true;
    } else {
      merged.push(cell);
    }
  }
  if (changed) {
    sheet.getRange(1, 1, 1, headers.length).setValues([merged]);
  }
  sheet.setFrozenRows(1);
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
