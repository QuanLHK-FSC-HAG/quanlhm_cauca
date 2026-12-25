/* ============================================================
   BỘ NẠP NHẸ MÁY — trang chỉ có Câu cá + Phòng chơi.
   Câu cá (cau-ca.js + cau-ca.css) nạp ngay. Phòng chơi
   (phong-choi.css/js) chỉ nạp khi bấm bong bóng 👥 Phòng lần
   đầu: chưa bấm thì không tốn máy, câu như bình thường.
   Đường dẫn hai file phòng khai báo sẵn trong index.html bằng
   <link rel="alternate" data-room-asset="css|js"> (không tải
   trước) để bản export nhận diện và đóng gói đủ; bộ nạp đọc
   đường dẫn từ khai báo đó, thiếu khai báo thì dùng đường dẫn
   mặc định bên dưới (cấu trúc repo index.html + assets/).
   Phần Môi trường khoan đưa vào: còn nguyên trong nháp
   (moi-truong.js/css + assets/nhap-moi-truong.html, gồm cả
   19 cá Sông Xanh) — không nạp, để dành làm chuyện khác sau.
   ============================================================ */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var roomState = "idle"; /* idle | loading | ready */
  var roomWaiters = [];
  var LOADING_MSG = "⏳ Đang mở phòng chơi…";

  function setRoomMsg(text) {
    var el = $("roomMsg");
    if (el) el.textContent = text;
  }

  /* Đường dẫn asset phòng: ưu tiên khai báo trong index.html
     (link[data-room-asset]) để export đóng gói đúng file đó;
     không có khai báo thì dùng đường dẫn mặc định theo cấu trúc
     assets/css + assets/js của repo. */
  function roomAsset(kind, fallback) {
    var el = document.querySelector('link[data-room-asset="' + kind + '"]');
    var href = el && el.getAttribute("href");
    return href || fallback;
  }

  function loadRoom(done) {
    if (roomState === "ready") { done(true); return; }
    roomWaiters.push(done);
    if (roomState === "loading") return;
    roomState = "loading";
    setRoomMsg(LOADING_MSG);

    var cssDone = false, jsDone = false, failed = false, finished = false;
    function finish() {
      if (finished || !cssDone || !jsDone) return;
      finished = true;
      var waiters = roomWaiters;
      roomWaiters = [];
      if (failed) {
        roomState = "idle"; /* bấm 👥 Phòng lại là nạp lại từ đầu */
        setRoomMsg("😢 Chưa nạp được phòng chơi. Bấm 👥 Phòng lại để thử nữa nhé!");
        waiters.forEach(function (fn) { fn(false); });
      } else {
        roomState = "ready";
        var el = $("roomMsg");
        if (el && el.textContent === LOADING_MSG) el.textContent = "";
        waiters.forEach(function (fn) { fn(true); });
      }
    }

    /* CSS phòng: chờ nạp xong mới hiện cho khỏi lóe giao diện trần;
       CSS lỗi/chậm quá thì vẫn mở phòng, không chặn người chơi. */
    var l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = roomAsset("css", "assets/css/phong-choi.css");
    l.onload = l.onerror = function () { cssDone = true; finish(); };
    document.head.appendChild(l);
    setTimeout(function () { cssDone = true; finish(); }, 1500);

    var sc = document.createElement("script");
    sc.src = roomAsset("js", "assets/js/phong-choi.js");
    sc.onload = function () { jsDone = true; finish(); };
    sc.onerror = function () { failed = true; jsDone = true; cssDone = true; finish(); };
    document.body.appendChild(sc);
  }
  window.__loadRoomModule = loadRoom;

  function init() {
    /* Bong bóng 👥 Phòng: pop-up mở như bình thường (cau-ca.js lo),
       phần phòng/bạn bè nạp riêng ngay lúc đó cho nhẹ máy. */
    var roomBubble = $("roomBubble");
    if (roomBubble) {
      roomBubble.addEventListener("click", function () {
        loadRoom(function () {});
      });
    }
    /* Nút 👥 Tạo phòng chơi dưới Thả câu: mở đúng bảng phòng như bong bóng */
    var roomQuickBtn = $("roomQuickBtn");
    if (roomQuickBtn && roomBubble) {
      roomQuickBtn.addEventListener("click", function () {
        roomBubble.click();
      });
    }
    /* Vào phòng bằng mã trong lời mời: ?phong=AO-XXXX thì mở sẵn bảng phòng
       (kể cả khi nạp lỗi cũng mở, để thấy dòng báo và bấm lại được) */
    try {
      var m = /[?&]phong=([A-Za-z0-9-]+)/.exec(location.search);
      if (m) {
        window.__roomInviteCode = m[1].toUpperCase();
        setTimeout(function () {
          loadRoom(function () {
            var b = $("roomBubble");
            if (b) b.click();
          });
        }, 600);
      }
    } catch (e) {}
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
