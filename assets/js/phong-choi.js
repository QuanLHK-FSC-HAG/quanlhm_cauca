/* ============================================================
   MODULE 3 · PHÒNG CHƠI — ao tối đa 4 người, mỗi bạn một chỗ
   ngồi riêng quanh ao, thấy nhau câu cá trong cùng một ao.
   - Tạo phòng + đặt tên phòng + mã mời để mời bạn trong lớp.
   - Kết bạn với bạn ngồi chung phòng, lưu danh sách bạn bè;
     từ danh sách bạn bè mời/vào phòng chờ chung một chạm.
   - Phòng chờ chung của nhóm bạn: mã + tên phòng được nhớ trên
     máy (localStorage), không sinh mã mới mỗi lần. Ai vào trước
     giữ phòng (làm chủ phòng tạm thời), bạn đến sau vào chung;
     người giữ phòng rời đi/mất kết nối thì bạn còn lại ngồi ghế
     thấp nhất tự giữ thay và các bạn còn lại tự vào lại đúng ghế.
     Giới hạn thật của game tĩnh: phòng chỉ sống khi còn ít nhất
     một bạn online giữ phòng, không có máy chủ giữ phòng 24/24;
     khi không ai online, mã vẫn được nhớ để người vào đầu tiên
     mở lại đúng phòng chờ đó.
   - Câu chung một con đặc biệt: Cá Sấu Hỏa Tiễn Cầu Vồng,
     mạnh hơn cá thường, cả phòng kéo chung; thắng thì mỗi bạn
     cộng điểm tăng dần (2 bạn 20 · 3 bạn 250 · 4 bạn 500),
     giới hạn 500 điểm, sức kéo cần tối đa 500.
   Kết nối ngang hàng giữa các máy (WebRTC qua PeerJS, nạp khi
   tạo/vào phòng); nếu mạng chặn, tự chuyển sang chơi chung
   trên cùng một máy (nhiều thẻ trình duyệt) để vẫn chơi được.
   Đồng bộ nhẹ: chỉ gửi khi có việc (thả câu/cắn câu/được cá),
   cá chung gom nhịp kéo 4 lần/giây — máy không lắc.
   ============================================================ */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var MAX_SEATS = 4;
  var FACES = ["🧒", "👧", "👦", "🧑"];
  /* Ảnh nhân vật theo mã gửi kèm presence; mã lạ/thiếu thì mặc định nv01 */
  var CHAR_FILES = ["nv01-mu-xanh-v2.svg","nv02-hoodie-cam-v2.svg","nv03-kinh-mat-v2.svg",
    "nv04-ao-xanh-la-v2.svg","nv05-khan-do-v2.svg","nv06-mu-bucket-v2.svg","nv07-toc-bac-v2.svg",
    "nv08-toc-do-v2.svg","nv09-ao-cau-vong-v2.svg","nv10-vest-nau-v2.svg",
    "nv11-bang-do-xanh-v2.svg","nv12-so-mi-xanh-v2.svg"];
  function charImg(id, cls) {
    var n = /^nv(0[1-9]|1[0-2])$/.test(String(id || "")) ? Number(id.slice(2)) : 1;
    return "<img class='" + cls + "' src='assets/nhan-vat/" + CHAR_FILES[n - 1] +
      "' alt='' loading='lazy' decoding='async' width='74' height='84'>";
  }
  var SHARED_REWARD = [10, 20, 250, 500]; /* tăng dần theo số người, giới hạn 500 */
  var SHARED_NEED = [160, 300, 430, 500];       /* sức kéo cần, giới hạn 500 */
  var SHARED_TAP = [5, 4, 3, 3]; /* mỗi nhịp kéo: ít người thì mỗi bạn kéo khỏe hơn */
  var GUARD_BLOCK = 60;          /* chiêu Gác ao của cá sấu chặn 60% sức kéo */
  var PEER_CDN = "https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js";

  var myId = "p" + Math.random().toString(36).slice(2, 9);
  var room = null;      /* {name, code, host, seat, members:[...]} */
  var transport = null; /* {sendToHost, sendTo, broadcast, close, kind} */
  var shared = null;    /* trận cá chung đang diễn ra */
  var feedTimer = null, pingTimer = null;
  var pendingJoin = { prevSeat: null, waiting: false }; /* ghế cũ + phòng chờ khi vào/vào lại */
  var intentionalClose = false; /* mình tự đóng kết nối (rời phòng/chuyển chủ) */
  var transferring = false;     /* đang chuyển người giữ phòng, đừng bầu lại lần nữa */

  function myName() {
    var n = (window.__fishGame && window.__fishGame.name) || "";
    if (!n || n === "Khách") {
      var input = $("playerName");
      n = input && input.value.trim() ? input.value.trim() : "Bạn nhỏ";
    }
    return String(n).slice(0, 24);
  }
  function myInfo() {
    return {
      id: myId, name: myName(),
      level: (window.__fishGame && window.__fishGame.level) || 1,
      score: (window.__fishGame && window.__fishGame.score) || 0,
      character: (window.__fishGame && window.__fishGame.character) || "nv01",
      status: "🎣"
    };
  }
  function msg(text) { var el = $("roomMsg"); if (el) el.textContent = text; }
  function feed(text) {
    var el = $("roomFeed");
    if (!el || !room) return;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(feedTimer);
    feedTimer = setTimeout(function () { el.hidden = true; }, 4200);
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- Bạn bè (lưu trên máy này) ---------- */
  var FRIEND_KEY = "ao-ban-be-v1";
  function loadFriends() {
    try {
      var list = JSON.parse(localStorage.getItem(FRIEND_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }
  function saveFriends(list) {
    try { localStorage.setItem(FRIEND_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function isFriend(name) {
    return loadFriends().some(function (f) {
      return f.name.toLowerCase() === String(name).toLowerCase();
    });
  }
  function addFriend(name) {
    name = String(name || "").trim().slice(0, 24);
    if (!name || name.toLowerCase() === myName().toLowerCase()) return false;
    var list = loadFriends();
    var found = null;
    list.forEach(function (f) {
      if (f.name.toLowerCase() === name.toLowerCase()) found = f;
    });
    if (found) {
      if (room && room.code) { found.roomCode = room.code; found.roomName = room.name; }
      saveFriends(list);
      renderFriends();
      return false;
    }
    var rec = { name: name, since: Date.now() };
    if (room && room.code) { rec.roomCode = room.code; rec.roomName = room.name; }
    list.push(rec);
    saveFriends(list);
    renderFriends();
    return true;
  }
  /* Nhớ phòng chờ của bạn khi ngồi chung, để lần sau vào thẳng */
  function rememberFriendRoom(name, code, roomName) {
    if (!name || !code) return;
    var list = loadFriends(), changed = false;
    list.forEach(function (f) {
      if (f.name.toLowerCase() === String(name).toLowerCase() &&
          (f.roomCode !== code || f.roomName !== roomName)) {
        f.roomCode = code; f.roomName = roomName; changed = true;
      }
    });
    if (changed) { saveFriends(list); renderFriends(); }
  }
  function renderFriends() {
    var box = $("friendList");
    if (!box) return;
    var list = loadFriends();
    if (!list.length) {
      box.innerHTML = "<p class='roomNote'>Chưa có bạn nào. Vào phòng ngồi chung rồi bấm 🤝 Kết bạn cạnh tên bạn, hoặc thêm tên bạn ở ô phía trên nhé!</p>";
      return;
    }
    box.innerHTML = list.map(function (f, i) {
      return "<div class='friendRow'><span class='friendWho'>🤝 " + esc(f.name) +
        (f.roomCode
          ? "<span class='friendMeta'>🏠 Phòng chờ: " + esc(f.roomName || "") +
            " · " + esc(f.roomCode) + "</span>"
          : "<span class='friendMeta'>🏠 Mời vào phòng chờ chung của nhóm mình</span>") +
        "</span><span class='friendBtns'>" +
        "<button class='friendAct invite' type='button' data-friend-invite='" + i +
        "'>🔗 Mời</button>" +
        "<button class='friendAct enter' type='button' data-friend-enter='" + i +
        "'>🚪 Vào phòng chờ</button>" +
        "<button class='friendDel' type='button' data-friend-del='" + i +
        "' aria-label='Xóa bạn " + esc(f.name) + "'>✕</button></span></div>";
    }).join("");
    box.querySelectorAll("[data-friend-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var list2 = loadFriends();
        list2.splice(Number(b.getAttribute("data-friend-del")), 1);
        saveFriends(list2);
        renderFriends();
        renderRoom();
      });
    });
    box.querySelectorAll("[data-friend-invite]").forEach(function (b) {
      b.addEventListener("click", function () {
        var f = loadFriends()[Number(b.getAttribute("data-friend-invite"))];
        if (f) shareInvite(f.name);
      });
    });
    box.querySelectorAll("[data-friend-enter]").forEach(function (b) {
      b.addEventListener("click", function () {
        var f = loadFriends()[Number(b.getAttribute("data-friend-enter"))];
        if (!f) return;
        if (f.roomCode) enterWaitingRoom({ code: f.roomCode, name: f.roomName });
        else enterWaitingRoom();
      });
    });
  }

  /* ---------- Phòng chờ chung của nhóm bạn (nhớ trên máy) ---------- */
  var WAITING_KEY = "ao-phong-cho-chung-v1";
  function loadWaiting() {
    try {
      var w = JSON.parse(localStorage.getItem(WAITING_KEY) || "null");
      return (w && w.code) ? w : null;
    } catch (e) { return null; }
  }
  function saveWaiting(w) {
    if (!w || !w.code) return null;
    var rec = {
      name: String(w.name || "Phòng chờ chung").slice(0, 28),
      code: cleanCode(w.code),
      createdAt: w.createdAt || Date.now(),
      lastAt: Date.now()
    };
    try { localStorage.setItem(WAITING_KEY, JSON.stringify(rec)); } catch (e) {}
    return rec;
  }
  function clearWaiting() {
    try { localStorage.removeItem(WAITING_KEY); } catch (e) {}
  }
  function ensureWaiting() {
    var w = loadWaiting();
    if (w) return w;
    var nameInput = $("waitingNameInput") || $("roomNameInput");
    var name = (nameInput && nameInput.value.trim()) ||
      ("Ao chờ của " + myName() + " và bạn bè");
    w = saveWaiting({ name: name, code: makeCode() });
    renderWaiting();
    return w;
  }
  function renderWaiting() {
    var box = $("waitingRoomBox");
    if (!box) return;
    var w = loadWaiting();
    if (!w) {
      var typing = $("waitingNameInput");
      if (typing && typing.value) return;
      box.innerHTML =
        "<div class='waitingBox'><h3>🏠 Phòng chờ chung của nhóm bạn</h3>" +
        "<p>Tạo một phòng chờ chung cho cả nhóm: mã phòng được nhớ trên máy này, " +
        "lần sau chỉ bấm một nút là vào lại đúng phòng đó. Ai vào trước giữ phòng chờ bạn, " +
        "bạn đến sau vào chung; người giữ phòng rời đi thì bạn còn lại giữ thay.</p>" +
        "<label class='roomField'>🏷️ Tên phòng chờ chung" +
        "<input id='waitingNameInput' type='text' maxlength='28' autocomplete='off' " +
        "placeholder='Ví dụ: Ao chờ của lớp 5A5' /></label>" +
        "<button class='roomBigBtn waiting' id='waitingCreateBtn' type='button'>" +
        "🏠 Tạo phòng chờ chung</button></div>";
      var createBtn = $("waitingCreateBtn");
      if (createBtn) createBtn.addEventListener("click", function () {
        var made = ensureWaiting();
        msg("🏠 Đã tạo phòng chờ chung “" + made.name + "” · mã " + made.code +
          ". Chép lời mời gửi cho bạn bè; bạn ấy nhập mã và tick 🏠 phòng chờ chung là máy bạn ấy cũng nhớ phòng này.");
        copyInvite();
      });
      return;
    }
    box.innerHTML =
      "<div class='waitingBox'><h3>🏠 Phòng chờ chung của nhóm bạn</h3>" +
      "<p class='waitingName'>" + esc(w.name) + "</p>" +
      "<span class='waitingCode'>" + esc(w.code) + "</span>" +
      "<p>Ai vào trước giữ phòng chờ bạn, bạn đến sau vào chung một ao. " +
      "Chưa ai online thì bạn vào đầu tiên sẽ mở lại đúng phòng này.</p>" +
      "<div class='waitingBtns'>" +
      "<button class='roomBigBtn waiting wide' id='waitingEnterBtn' type='button'>" +
      "🚪 Vào phòng chờ chung</button>" +
      "<button class='roomBigBtn join' id='waitingShareBtn' type='button'>🔗 Mời bạn</button>" +
      "<button class='roomBigBtn join' id='waitingCopyBtn' type='button'>📋 Chép lời mời</button>" +
      "<button class='roomBigBtn create' id='waitingNewCodeBtn' type='button'>🔄 Đổi mã mới</button>" +
      "</div><div class='waitingMini'>" +
      "<button class='miniBtn' id='waitingForgetBtn' type='button'>🗑️ Bỏ phòng chờ này</button>" +
      "</div></div>";
    $("waitingEnterBtn").addEventListener("click", function () { enterWaitingRoom(); });
    $("waitingShareBtn").addEventListener("click", function () { shareInvite(); });
    $("waitingCopyBtn").addEventListener("click", function () { copyInvite(); });
    $("waitingNewCodeBtn").addEventListener("click", function () {
      var made = saveWaiting({ name: w.name, code: makeCode(), createdAt: w.createdAt });
      renderWaiting();
      msg("🔄 Đã đổi mã phòng chờ chung thành " + made.code +
        ". Nhớ chép lời mời mới gửi lại cho bạn bè nhé, mã cũ không dùng nữa.");
    });
    $("waitingForgetBtn").addEventListener("click", function () {
      clearWaiting();
      renderWaiting();
      msg("🗑️ Đã bỏ phòng chờ chung trên máy này. Bạn bè vẫn giữ mã cũ trên máy của họ.");
    });
  }
  /* Link mời mở thẳng phòng chờ theo mã. Dùng địa chỉ công khai
     của game để link gửi đi mở đúng bản live trên mọi máy. */
  var GAME_URL = "https://quanlhmcauca.vercel.app/";
  function inviteUrl(code) {
    return GAME_URL + "?phong=" + encodeURIComponent(code);
  }
  function inviteTarget() {
    return (room && room.code)
      ? { name: room.name, code: room.code, waiting: !!room.waiting }
      : (function () {
          var w = ensureWaiting();
          return { name: w.name, code: w.code, waiting: true };
        })();
  }
  function inviteText(friendName, target) {
    return "👥 " + (friendName ? friendName + " ơi, vào" : "Vào") +
      " ao câu cá chung với mình nhé! " +
      (target.waiting ? "Phòng chờ chung" : "Phòng") + " “" + target.name +
      "” (tối đa 4 bạn). Bấm link là vào thẳng phòng: " + inviteUrl(target.code) +
      " · mã " + target.code;
  }
  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { msg(text); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); }
      catch (e) { msg(text); }
      ta.remove();
    }
  }
  /* Chép lời mời: đang ở phòng nào thì mời vào phòng đó,
     chưa ở phòng thì mời vào phòng chờ chung (tự tạo nếu chưa có) */
  function copyInvite(friendName) {
    var target = inviteTarget();
    copyText(inviteText(friendName, target), function () {
      msg("📋 Đã chép lời mời" + (friendName ? " cho " + friendName : "") +
        "! Gửi cho bạn ấy nhé.");
    });
  }
  /* Mời bạn một chạm: chia sẻ của máy nếu có, không thì chép link. */
  function shareInvite(friendName) {
    var target = inviteTarget();
    var text = inviteText(friendName, target);
    var url = inviteUrl(target.code);
    if (navigator.share) {
      navigator.share({ title: "🎣 Câu cá", text: text, url: url })
        .then(function () { msg("🔗 Đã gửi lời mời!"); })
        .catch(function (e) {
          if (!e || e.name !== "AbortError") copyInvite(friendName);
        });
    } else {
      copyText(url, function () {
        msg("🔗 Đã chép link mời" + (friendName ? " cho " + friendName : "") + "!");
      });
    }
  }

  /* ---------- Vẽ phòng: 4 chỗ ngồi riêng ---------- */
  function seatMember(seat) {
    if (!room) return null;
    for (var i = 0; i < room.members.length; i++) {
      if (room.members[i].seat === seat) return room.members[i];
    }
    return null;
  }
  function renderRoom() {
    var lobby = $("roomLobby"), inside = $("roomInside");
    var badge = $("roomBadge"), seats = $("roomSeats");
    if (!room) {
      renderWaiting();
      if (lobby) lobby.hidden = false;
      if (inside) inside.hidden = true;
      if (badge) badge.hidden = true;
      if (seats) { seats.hidden = true; seats.innerHTML = ""; }
      var f = $("roomFeed"); if (f) f.hidden = true;
      return;
    }
    if (lobby) lobby.hidden = true;
    if (inside) inside.hidden = false;
    try { window.dispatchEvent(new CustomEvent("fish-room-entered")); } catch (e) {}
    $("roomTitle").textContent = "🏡 " + room.name + " · " +
      room.members.length + "/" + MAX_SEATS + " bạn";
    $("roomCodeText").textContent = room.code;
    var keeper = null;
    room.members.forEach(function (m) { if (m.host) keeper = m; });
    var kindNote = $("roomKindNote");
    if (kindNote) {
      kindNote.textContent = (room.waiting
        ? "🏠 Phòng chờ chung của nhóm bạn — mã này đã được nhớ trên máy, lần sau bấm 👥 Phòng → 🚪 Vào phòng chờ chung là vào lại. "
        : "🎣 Phòng chơi một lần — muốn lần sau vào lại đúng phòng này thì lưu làm phòng chờ chung nhé. ") +
        (keeper
          ? "👑 " + keeper.name + " đang giữ phòng" +
            (keeper.id === myId ? " (bạn)" : "") +
            "; người giữ rời đi thì bạn còn lại tự giữ thay."
          : "");
    }
    var saveWaitingBtn = $("roomSaveWaitingBtn");
    if (saveWaitingBtn) saveWaitingBtn.hidden = !!room.waiting;
    if (badge) {
      badge.hidden = false;
      badge.textContent = room.members.length + "/" + MAX_SEATS;
    }
    var sharedBtn = $("roomSharedBtn");
    if (sharedBtn) {
      sharedBtn.disabled = !!shared;
      sharedBtn.textContent = shared
        ? "🐊 Đang câu chung Cá Sấu Hỏa Tiễn…"
        : room.host
          ? "🐊 Câu chung Cá Sấu Hỏa Tiễn (người giữ phòng bắt đầu)"
          : "🐊 Câu chung Cá Sấu Hỏa Tiễn (chờ người giữ phòng)";
    }
    /* Danh sách chỗ ngồi trong bảng phòng */
    var list = $("roomSeatList");
    if (list) {
      var html = "";
      for (var seat = 0; seat < MAX_SEATS; seat++) {
        var m = seatMember(seat);
        if (!m) {
          html += "<div class='roomSeatCard empty'><span class='seatFace'>🪑</span>" +
            "<span>Chỗ " + (seat + 1) + " trống<span class='seatMeta'>Mời bạn vào ngồi nhé</span></span></div>";
        } else {
          var me = m.id === myId;
          html += "<div class='roomSeatCard" + (me ? " me" : "") + "'>" +
            "<span class='seatFace'>" + charImg(m.character, "seatChar") + "</span><span>" +
            esc(m.name) + (me ? " (bạn)" : "") + (m.host ? " 👑" : "") +
            "<span class='seatMeta'>Chỗ " + (seat + 1) + " · Cấp " + (m.level || 1) +
            " · " + (m.score || 0) + "⭐ " + esc(m.status || "") + "</span></span>" +
            (!me && !isFriend(m.name)
              ? "<button class='friendBtn' type='button' data-friend-req='" + esc(m.id) +
                "'>🤝 Kết bạn</button>"
              : (!me ? "<span class='seatMeta'>🤝 Bạn bè</span>" : "")) +
            "</div>";
        }
      }
      list.innerHTML = html;
      list.querySelectorAll("[data-friend-req]").forEach(function (b) {
        b.addEventListener("click", function () {
          send({ t: "friendReq", to: b.getAttribute("data-friend-req") });
          msg("🤝 Đã gửi lời mời kết bạn, chờ bạn ấy đồng ý nhé!");
        });
      });
    }
    /* Bốn chỗ ngồi riêng quanh ao */
    if (seats) {
      seats.hidden = false;
      var sHtml = "";
      for (var s2 = 0; s2 < MAX_SEATS; s2++) {
        var mm = seatMember(s2);
        var stCls = mm && mm.status
          ? (/🎉|🐟 câu được|💚/.test(mm.status) ? " nvMung"
            : /⚡|⚠️/.test(mm.status) ? " nvCan"
            : /💪/.test(mm.status) ? " nvKeo"
            : /💦/.test(mm.status) ? " nvXu"
            : /🎣 đang câu/.test(mm.status) ? " nvNem" : "") : "";
        sHtml += "<div class='seatSpot seat" + s2 + stCls +
          (mm ? (mm.id === myId ? " me" : "") : " empty") + "'>" +
          "<span class='spotName'>" + (mm ? esc(mm.name) + (mm.id === myId ? " ⭐" : "") : "Chỗ trống") + "</span>" +
          "<span class='spotFace'>" + (mm ? charImg(mm.character, "spotChar") : "🪑") + "</span>" +
          (mm && mm.status ? "<span class='spotStatus'>" + esc(mm.status) + "</span>" : "") +
          "</div>";
      }
      seats.innerHTML = sHtml;
    }
  }

  /* ---------- Gửi/nhận tin trong phòng ---------- */
  function send(payload) {
    if (!room || !transport) return;
    payload.from = myId;
    if (room.host) {
      if (payload.t === "state") syncMembers(); /* khách thấy trạng thái chủ phòng */
      else if (payload.to) transport.sendTo(payload.to, payload);
      else transport.broadcast(payload);
      handleLocal(payload); /* chủ phòng tự xử lý tin của mình */
    } else {
      transport.sendToHost(payload);
    }
  }
  function hostBroadcast(payload) {
    if (!room || !room.host || !transport) return;
    payload.from = myId;
    transport.broadcast(payload);
  }
  function syncMembers() {
    if (!room || !room.host) return;
    hostBroadcast({ t: "members", members: room.members, name: room.name,
      waiting: !!room.waiting });
    renderRoom();
  }
  function memberById(id) {
    if (!room) return null;
    for (var i = 0; i < room.members.length; i++) {
      if (room.members[i].id === id) return room.members[i];
    }
    return null;
  }
  function setMyStatus(status) {
    if (!room) return;
    var me = memberById(myId);
    if (me && me.status === status) return;
    if (me) me.status = status;
    renderRoom();
    send({ t: "state", status: status,
      level: (window.__fishGame && window.__fishGame.level) || 1,
      character: (window.__fishGame && window.__fishGame.character) || "nv01",
      score: (window.__fishGame && window.__fishGame.score) || 0 });
  }

  /* Tin đến máy mình (chủ phòng nhận của khách, khách nhận của chủ) */
  function onMessage(payload, replyTo) {
    if (!payload || !payload.t) return;
    if (room && room.host) {
      /* --- Chủ phòng điều phối --- */
      if (payload.t === "hello") {
        if (memberById(payload.from)) {
          transport.sendTo(payload.from, welcomePayload(payload.from));
          return;
        }
        if (room.members.length >= MAX_SEATS) {
          transport.sendTo(payload.from, { t: "full", from: myId });
          return;
        }
        var used = room.members.map(function (m) { return m.seat; });
        var seat = (payload.prevSeat != null && used.indexOf(payload.prevSeat) < 0)
          ? payload.prevSeat : 0;
        while (used.indexOf(seat) >= 0) seat++;
        if (payload.waiting && !room.waiting) {
          room.waiting = true;
          saveWaiting({ name: room.name, code: room.code });
        }
        room.members.push({
          id: payload.from, name: String(payload.name || "Bạn nhỏ").slice(0, 24),
          level: payload.level || 1, score: payload.score || 0,
          character: payload.character || "nv01",
          status: "🎣", seat: seat, host: false, seen: Date.now()
        });
        transport.sendTo(payload.from, welcomePayload(payload.from));
        if (room.waiting) rememberFriendRoom(payload.name, room.code, room.name);
        feed("👋 " + payload.name + " vào ngồi chỗ " + (seat + 1) + " rồi!");
        syncMembers();
        return;
      }
      var sender = memberById(payload.from);
      if (sender) sender.seen = Date.now();
      if (payload.t === "state" && sender) {
        sender.status = payload.status || sender.status;
        sender.level = payload.level || sender.level;
        sender.score = payload.score != null ? payload.score : sender.score;
        if (payload.character) sender.character = payload.character;
        syncMembers();
      } else if (payload.t === "feed") {
        feed(payload.text);
        hostBroadcast(payload);
      } else if (payload.t === "tap") {
        sharedTap(payload.n || 1);
      } else if (payload.t === "friendReq" || payload.t === "friendRes") {
        if (payload.to === myId) handleLocal(payload);
        else if (payload.to) transport.sendTo(payload.to, payload);
      } else if (payload.t === "waitingMark") {
        if (!room.waiting) {
          room.waiting = true;
          saveWaiting({ name: room.name, code: room.code });
          syncMembers();
        }
      } else if (payload.t === "bye") {
        removeMember(payload.from);
      }
      return;
    }
    /* --- Khách trong phòng --- */
    if (payload.t === "welcome") {
      room = {
        name: payload.name, code: payload.code, host: false,
        seat: payload.seat, members: payload.members || [],
        waiting: !!(payload.waiting || pendingJoin.waiting)
      };
      transferring = false;
      if (room.waiting) {
        saveWaiting({ name: room.name, code: room.code });
        room.members.forEach(function (m) {
          if (m.id !== myId) rememberFriendRoom(m.name, room.code, room.name);
        });
      }
      msg("🎉 Vào " + (room.waiting ? "phòng chờ chung" : "phòng") + " “" +
        room.name + "” rồi! Bạn ngồi chỗ " + (room.seat + 1) + ".");
      feed("🏡 " + room.name + " · bạn ngồi chỗ " + (room.seat + 1));
      renderRoom();
      startPing();
      if (payload.shared) beginShared(payload.shared);
    } else if (payload.t === "members" && room) {
      room.members = payload.members || room.members;
      if (payload.name) room.name = payload.name;
      if (payload.waiting && !room.waiting) {
        room.waiting = true;
        saveWaiting({ name: room.name, code: room.code });
      }
      if (room.waiting) {
        room.members.forEach(function (m) {
          if (m.id !== myId) rememberFriendRoom(m.name, room.code, room.name);
        });
      }
      renderRoom();
    } else if (payload.t === "full") {
      msg("😢 Phòng đã đủ 4 bạn rồi, ao này hết chỗ ngồi. Thử phòng khác nhé!");
      leaveRoom(true);
    } else if (payload.t === "feed") {
      feed(payload.text);
    } else if (payload.t === "friendReq" || payload.t === "friendRes") {
      handleLocal(payload);
    } else if (payload.t === "sharedStart") {
      beginShared(payload);
    } else if (payload.t === "sharedProg") {
      updateSharedBar(payload.p, payload.need, payload.left, payload.guard);
    } else if (payload.t === "sharedEnd") {
      endShared(payload);
    } else if (payload.t === "hostChange") {
      onHostChange(payload);
    } else if (payload.t === "closed") {
      if (room && room.members.length > 1) hostLost();
      else {
        msg("🚪 Người giữ phòng đã đóng phòng. Vào phòng chờ chung hoặc tạo phòng mới nhé!");
        leaveRoom(true);
      }
    }
  }
  function welcomePayload(forId) {
    var m = memberById(forId);
    var out = {
      t: "welcome", from: myId, name: room.name, code: room.code,
      seat: m ? m.seat : 0, members: room.members, waiting: !!room.waiting
    };
    if (shared) out.shared = sharedSnapshot();
    return out;
  }
  function removeMember(id) {
    if (!room || !room.host) return;
    var m = memberById(id);
    room.members = room.members.filter(function (x) { return x.id !== id; });
    if (m) feed("🚶 " + m.name + " rời phòng, chỗ " + (m.seat + 1) + " trống rồi.");
    syncMembers();
  }

  /* Tin dành cho chính mình: kết bạn */
  function handleLocal(payload) {
    if (payload.t === "friendReq" && payload.from !== myId) {
      var from = memberById(payload.from);
      var name = from ? from.name : "Một bạn";
      var box = $("roomMsg");
      if (!box) return;
      box.innerHTML = "";
      var wrap = document.createElement("div");
      wrap.className = "friendReqBox";
      wrap.innerHTML = "🤝 <b>" + esc(name) + "</b> muốn kết bạn với bạn!" +
        "<br><button type='button' class='ok'>Đồng ý 🤝</button>" +
        "<button type='button' class='no'>Để sau</button>";
      box.appendChild(wrap);
      wrap.querySelector(".ok").addEventListener("click", function () {
        addFriend(name);
        send({ t: "friendRes", to: payload.from, ok: true });
        msg("🤝 Bạn và " + name + " đã là bạn bè rồi!");
        renderRoom();
      });
      wrap.querySelector(".no").addEventListener("click", function () {
        send({ t: "friendRes", to: payload.from, ok: false });
        msg("Đã để lời mời kết bạn lại sau.");
      });
      var bubble = $("roomBadge");
      if (bubble && room) { bubble.hidden = false; bubble.textContent = "!"; }
    } else if (payload.t === "friendRes" && payload.from !== myId) {
      var from2 = memberById(payload.from);
      var name2 = from2 ? from2.name : "Bạn ấy";
      if (payload.ok) {
        addFriend(name2);
        msg("🎉 " + name2 + " đồng ý kết bạn rồi!");
        feed("🤝 " + myName() + " và " + name2 + " đã kết bạn!");
        renderRoom();
      } else {
        msg(name2 + " để lời mời kết bạn lại sau.");
      }
    }
  }

  /* ---------- Kết nối: WebRTC (PeerJS), dự phòng cùng máy ---------- */
  function loadPeerJs(done) {
    if (window.Peer) { done(true); return; }
    var sc = document.createElement("script");
    sc.src = PEER_CDN;
    sc.onload = function () { done(!!window.Peer); };
    sc.onerror = function () { done(false); };
    document.body.appendChild(sc);
  }
  function peerHostId(code) {
    return "quanlhm-ao-" + code.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  }
  function makeCode() {
    var chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    var out = "";
    for (var i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return "AO-" + out;
  }
  function cleanCode(raw) {
    var c = String(raw || "").trim().toUpperCase().replace(/\s+/g, "");
    if (c && c.indexOf("AO-") !== 0) c = "AO-" + c.replace(/^AO-?/, "");
    return c;
  }

  function peerTransport(code, isHost, onReady, onFail) {
    loadPeerJs(function (ok) {
      if (!ok) { onFail(); return; }
      var conns = {};   /* host: id khách -> DataConnection */
      var hostConn = null;
      var settled = false;
      var peer;
      try {
        peer = isHost ? new window.Peer(peerHostId(code)) : new window.Peer();
      } catch (e) { onFail(); return; }
      var failTimer = setTimeout(function () {
        if (!settled) { settled = true; try { peer.destroy(); } catch (e) {} onFail(); }
      }, 9000);
      function ready(t) {
        if (settled) return;
        settled = true;
        clearTimeout(failTimer);
        onReady(t);
      }
      peer.on("error", function () {
        if (!settled) { settled = true; clearTimeout(failTimer); onFail(); }
      });
      if (isHost) {
        peer.on("open", function () {
          ready({
            kind: "peer",
            sendTo: function (id, payload) {
              if (conns[id] && conns[id].open) conns[id].send(payload);
            },
            broadcast: function (payload) {
              Object.keys(conns).forEach(function (id) {
                if (conns[id].open) conns[id].send(payload);
              });
            },
            sendToHost: function () {},
            close: function () { try { peer.destroy(); } catch (e) {} }
          });
        });
        peer.on("connection", function (conn) {
          conn.on("open", function () { conns[conn.peer] = conn; });
          conn.on("data", function (data) {
            if (data && data.t === "hello") {
              data.from = conn.peer;
              conns[conn.peer] = conn;
            }
            onMessage(data);
          });
          conn.on("close", function () {
            delete conns[conn.peer];
            removeMember(conn.peer);
          });
          conn.on("error", function () {
            delete conns[conn.peer];
            removeMember(conn.peer);
          });
        });
      } else {
        peer.on("open", function () {
          myId = peer.id;
          hostConn = peer.connect(peerHostId(code), { reliable: true });
          hostConn.on("open", function () {
            ready({
              kind: "peer",
              sendTo: function () {},
              broadcast: function () {},
              sendToHost: function (payload) {
                if (hostConn && hostConn.open) hostConn.send(payload);
              },
              close: function () { try { peer.destroy(); } catch (e) {} }
            });
            var info = myInfo();
            hostConn.send({ t: "hello", from: myId, name: info.name,
              level: info.level, score: info.score, character: info.character,
              prevSeat: pendingJoin.prevSeat, waiting: pendingJoin.waiting });
          });
          hostConn.on("data", function (data) { onMessage(data); });
          hostConn.on("close", function () {
            if (intentionalClose || transferring) return;
            if (room && !room.host && room.seat >= 0) hostLost();
          });
          hostConn.on("error", function () {
            if (!settled) { settled = true; clearTimeout(failTimer); onFail(); }
          });
        });
      }
    });
  }

  /* Dự phòng: nhiều thẻ trên cùng một máy vẫn ngồi chung một ao */
  function localTransport(code, isHost, onReady) {
    var channel = null;
    try { channel = new BroadcastChannel("ao-phong-" + code); } catch (e) {}
    var storeKey = "ao-phong-host-" + code;
    function post(payload) {
      payload._code = code;
      if (channel) channel.postMessage(payload);
      else {
        try { localStorage.setItem("ao-phong-msg-" + code, JSON.stringify(
          { at: Date.now(), payload: payload })); } catch (e) {}
      }
    }
    if (channel) {
      channel.onmessage = function (e) {
        var data = e.data;
        if (!data || data._code !== code || data.from === myId) return;
        if (isHost) onMessage(data);
        else if (!data.to || data.to === myId) onMessage(data);
      };
    }
    if (isHost) {
      try { localStorage.setItem(storeKey, JSON.stringify({ at: Date.now() })); } catch (e) {}
    }
    onReady({
      kind: "local",
      sendTo: function (id, payload) { payload.to = id; post(payload); },
      broadcast: function (payload) { post(payload); },
      sendToHost: function (payload) { post(payload); },
      close: function () {
        if (channel) channel.close();
        if (isHost) { try { localStorage.removeItem(storeKey); } catch (e) {} }
      }
    });
    if (!isHost) {
      var info = myInfo();
      post({ t: "hello", from: myId, name: info.name, level: info.level,
        score: info.score, character: info.character, prevSeat: pendingJoin.prevSeat,
        waiting: pendingJoin.waiting });
    }
  }

  function connect(code, isHost, onReady) {
    peerTransport(code, isHost, onReady, function () {
      msg("📡 Mạng hơi chậm, chuyển sang chế độ chung máy (mở thêm thẻ để bạn ngồi chung)…");
      localTransport(code, isHost, onReady);
    });
  }

  /* ---------- Tạo / vào / rời phòng ---------- */
  function setupHostRoom(t, code, name, opts) {
    opts = opts || {};
    transport = t;
    intentionalClose = false;
    transferring = false;
    var me = myInfo();
    var seat = (opts.prevSeat != null) ? opts.prevSeat : 0;
    room = {
      name: String(name).slice(0, 28), code: code, host: true, seat: seat,
      waiting: !!opts.waiting,
      members: [{ id: myId, name: me.name, level: me.level, score: me.score,
        character: me.character,
        status: "🎣", seat: seat, host: true, seen: Date.now() }]
    };
    if (room.waiting) saveWaiting({ name: room.name, code: code });
    if (opts.transferred) {
      msg("👑 Người giữ phòng trước đã rời đi, bạn giữ phòng thay rồi! " +
        "Các bạn còn lại đang tự vào lại đúng chỗ ngồi của họ.");
      feed("👑 " + me.name + " giữ phòng thay, phòng vẫn tiếp tục!");
    } else if (room.waiting) {
      msg("🏠 Bạn vào phòng chờ chung “" + room.name + "” trước nên đang giữ phòng chờ bạn. " +
        "Chép lời mời gửi cho bạn bè, bạn ấy nhập mã " + code + " là vào chung ao.");
      feed("🏠 " + room.name + " · chờ bạn vào ngồi chung (tối đa 4 bạn)");
    } else {
      msg("🎉 Phòng “" + room.name + "” xong rồi! Chép lời mời gửi cho bạn trong lớp, " +
        "bạn ấy bấm bong bóng 👥 Phòng rồi nhập mã " + code + " là ngồi chung ao.");
      feed("🏡 " + room.name + " · chờ bạn vào ngồi chung (tối đa 4 bạn)");
    }
    renderRoom();
    startPing();
    if (opts.shared) resumeSharedAsHost(opts.shared);
  }
  function createRoom() {
    if (room) { msg("Bạn đang ở trong phòng rồi nhé!"); return; }
    var nameInput = $("roomNameInput");
    var name = (nameInput && nameInput.value.trim()) || ("Ao của " + myName());
    var code = makeCode();
    var btn = $("roomCreateBtn");
    btn.disabled = true;
    msg("⏳ Đang tạo phòng “" + name + "”…");
    pendingJoin = { prevSeat: null, waiting: false };
    connect(code, true, function (t) {
      btn.disabled = false;
      setupHostRoom(t, code, name, { waiting: false });
    });
  }
  function joinRoom() {
    if (room) { msg("Bạn đang ở trong phòng rồi nhé!"); return; }
    var code = cleanCode($("roomCodeInput").value);
    if (code.length < 6) {
      msg("🔑 Nhập mã phòng bạn gửi nhé, ví dụ AO-5A5K7Q.");
      return;
    }
    var waitingCheck = $("joinWaitingCheck");
    var asWaiting = !!(waitingCheck && waitingCheck.checked);
    var btn = $("roomJoinBtn");
    btn.disabled = true;
    msg("⏳ Đang vào phòng " + code + "…");
    pendingJoin = { prevSeat: null, waiting: asWaiting };
    room = { name: code, code: code, host: false, seat: -1, members: [],
      waiting: asWaiting };
    connect(code, false, function (t) {
      transport = t;
      btn.disabled = false;
      /* Chờ người giữ phòng chào (welcome); quá lâu thì báo lại,
         riêng phòng chờ chung thì mình vào trước giữ phòng luôn */
      setTimeout(function () {
        if (room && !room.host && room.seat < 0) {
          if (asWaiting) {
            var kind = transport && transport.kind;
            closeTransportQuietly();
            room = null;
            becomeHost(code, "Phòng chờ chung", {
              waiting: true, preferLocal: kind === "local", attempt: 0
            });
          } else {
            msg("😢 Chưa thấy phòng " + code + ". Kiểm tra lại mã, hoặc nhờ bạn tạo phòng lại nhé!");
            leaveRoom(true);
          }
        }
      }, 9000);
    });
  }
  function closeTransportQuietly() {
    intentionalClose = true;
    if (transport) { try { transport.close(); } catch (e) {} }
    transport = null;
    setTimeout(function () { intentionalClose = false; }, 600);
  }
  /* Vào phòng chờ chung: thử vào phòng đang có người giữ trước,
     chưa ai giữ thì mình mở phòng và giữ chờ bạn. Mã + tên phòng
     được nhớ trên máy nên lần nào cũng vào đúng một phòng đó. */
  function enterWaitingRoom(opts) {
    var w = (opts && opts.code)
      ? saveWaiting({ name: opts.name || "Phòng chờ chung", code: opts.code })
      : ensureWaiting();
    if (room) {
      msg(room.code === w.code
        ? "🏠 Bạn đang ở trong phòng chờ chung này rồi nhé!"
        : "Bạn đang ở trong phòng khác. Rời phòng đó trước rồi vào phòng chờ chung nhé!");
      return;
    }
    msg("⏳ Đang vào phòng chờ chung “" + w.name + "”…");
    attemptEnterWaiting(w.code, w.name, 0);
  }
  function attemptEnterWaiting(code, name, attempt) {
    pendingJoin = { prevSeat: null, waiting: true };
    room = { name: name, code: code, host: false, seat: -1, members: [],
      waiting: true };
    peerTransport(code, false, function (t) {
      transport = t;
      setTimeout(function () {
        if (room && !room.host && room.seat < 0) {
          /* Có máy giữ mã phòng nhưng không trả lời: thử giữ thay */
          closeTransportQuietly();
          room = null;
          becomeHost(code, name, { waiting: true, attempt: attempt });
        }
      }, 4500);
    }, function () {
      /* Chưa ai giữ phòng (hoặc mạng chặn WebRTC) */
      room = null;
      if (!window.Peer) { localEnterWaiting(code, name); return; }
      becomeHost(code, name, { waiting: true, attempt: attempt });
    });
  }
  /* Dự phòng chung một máy khi mạng chặn WebRTC */
  function localEnterWaiting(code, name) {
    var fresh = false;
    try {
      var marker = JSON.parse(localStorage.getItem("ao-phong-host-" + code) || "null");
      fresh = !!(marker && Date.now() - marker.at < 15000);
    } catch (e) {}
    if (fresh) {
      pendingJoin = { prevSeat: null, waiting: true };
      room = { name: name, code: code, host: false, seat: -1, members: [],
        waiting: true };
      localTransport(code, false, function (t) { transport = t; });
      setTimeout(function () {
        if (room && !room.host && room.seat < 0) {
          closeTransportQuietly();
          room = null;
          localTransport(code, true, function (t) {
            setupHostRoom(t, code, name, { waiting: true });
          });
        }
      }, 4000);
    } else {
      localTransport(code, true, function (t) {
        setupHostRoom(t, code, name, { waiting: true });
      });
    }
  }
  /* Tự mở/giữ phòng bằng mã có sẵn. Mã đang có người giữ thì
     quay lại vào như khách, tránh hai người cùng giữ một phòng. */
  function becomeHost(code, name, opts) {
    opts = opts || {};
    if (opts.preferLocal || !window.Peer && opts.attempt > 0) {
      localTransport(code, true, function (t) {
        setupHostRoom(t, code, name, opts);
      });
      return;
    }
    peerTransport(code, true, function (t) {
      setupHostRoom(t, code, name, opts);
    }, function () {
      if (!window.Peer) { localEnterWaiting(code, name); return; }
      if ((opts.attempt || 0) < 2) {
        setTimeout(function () {
          if (opts.transferred || opts.prevSeat != null) {
            rejoinRoom(code, name, opts);
          } else {
            attemptEnterWaiting(code, name, (opts.attempt || 0) + 1);
          }
        }, 1000);
      } else {
        msg("😢 Chưa mở được phòng " + code + " lúc này. Thử bấm vào lại nhé!");
        room = null;
        transferring = false;
        renderRoom();
      }
    });
  }
  /* Vào lại đúng phòng sau khi đổi người giữ, giữ nguyên ghế cũ */
  function rejoinRoom(code, name, opts) {
    opts = opts || {};
    var attempt = opts.attempt || 0;
    pendingJoin = {
      prevSeat: (opts.prevSeat != null) ? opts.prevSeat : null,
      waiting: !!opts.waiting
    };
    room = { name: name, code: code, host: false, seat: -1, members: [],
      waiting: !!opts.waiting };
    var joinFn = opts.preferLocal
      ? function (ok) { localTransport(code, false, ok); }
      : function (ok, fail) { peerTransport(code, false, ok, fail); };
    joinFn(function (t) {
      transport = t;
      setTimeout(function () {
        if (room && !room.host && room.seat < 0 && attempt < 4) {
          closeTransportQuietly();
          room = null;
          opts.attempt = attempt + 1;
          rejoinRoom(code, name, opts);
        } else if (room && !room.host && room.seat < 0) {
          msg("😢 Chưa vào lại được phòng. Bấm 🚪 Vào phòng chờ chung để thử nữa nhé!");
          transferring = false;
          leaveRoom(true);
        }
      }, 4000);
    }, function () {
      room = null;
      if (attempt < 4) {
        setTimeout(function () {
          opts.attempt = attempt + 1;
          rejoinRoom(code, name, opts);
        }, 1200);
      } else {
        msg("😢 Chưa vào lại được phòng. Bấm 🚪 Vào phòng chờ chung để thử nữa nhé!");
        transferring = false;
        renderRoom();
      }
    });
  }
  /* Người giữ phòng chủ động rời đi: báo bạn ghế thấp nhất giữ thay */
  function onHostChange(payload) {
    if (!room || room.host || transferring) return;
    transferring = true;
    var code = payload.code || room.code;
    var name = payload.name || room.name;
    var mySeat = room.seat;
    var waiting = !!(payload.waiting || room.waiting);
    var wasLocal = !!(transport && transport.kind === "local");
    closeTransportQuietly();
    room = null;
    if (payload.successorId === myId) {
      msg("👑 Người giữ phòng rời đi rồi, bạn chuẩn bị giữ phòng thay…");
      setTimeout(function () {
        becomeHost(code, name, {
          waiting: waiting, prevSeat: mySeat, transferred: true,
          shared: payload.shared || null, attempt: 0, preferLocal: wasLocal
        });
      }, 700);
    } else {
      msg("👑 " + (payload.successorName || "Một bạn") +
        " giữ phòng thay, bạn đang tự vào lại đúng chỗ ngồi…");
      setTimeout(function () {
        rejoinRoom(code, name, {
          waiting: waiting, prevSeat: mySeat, attempt: 0, preferLocal: wasLocal
        });
      }, 1600 + Math.max(0, mySeat) * 400);
    }
  }
  /* Người giữ phòng mất kết nối bất ngờ: bạn còn lại ghế thấp
     nhất giữ thay, các bạn khác tự vào lại đúng ghế. */
  function hostLost() {
    if (!room || room.host || transferring) return;
    transferring = true;
    var code = room.code, name = room.name, mySeat = room.seat;
    var waiting = !!room.waiting;
    var remaining = room.members.filter(function (m) { return !m.host; });
    remaining.sort(function (a, b) { return a.seat - b.seat; });
    var successor = remaining[0];
    var snap = sharedSnapshot();
    var wasLocal = !!(transport && transport.kind === "local");
    closeTransportQuietly();
    room = null;
    if (!successor || successor.id === myId) {
      msg("👑 Mất kết nối với người giữ phòng, bạn giữ phòng thay nhé…");
      setTimeout(function () {
        becomeHost(code, name, {
          waiting: waiting, prevSeat: mySeat, transferred: true,
          shared: snap, attempt: 0, preferLocal: wasLocal
        });
      }, 900);
    } else {
      msg("👑 Mất kết nối với người giữ phòng, " + successor.name +
        " giữ thay, bạn đang tự vào lại…");
      setTimeout(function () {
        rejoinRoom(code, name, {
          waiting: waiting, prevSeat: mySeat, attempt: 0, preferLocal: wasLocal
        });
      }, 2200 + Math.max(0, mySeat) * 400);
    }
  }
  function leaveRoom(silent) {
    if (room && transport) {
      if (room.host) {
        var others = room.members.filter(function (m) { return !m.host; });
        others.sort(function (a, b) { return a.seat - b.seat; });
        if (others.length) {
          /* Chuyển quyền giữ phòng cho bạn ghế thấp nhất còn lại */
          hostBroadcast({
            t: "hostChange", successorId: others[0].id,
            successorName: others[0].name, name: room.name,
            code: room.code, waiting: !!room.waiting,
            shared: sharedSnapshot()
          });
          var oldTransport = transport;
          setTimeout(function () {
            try { oldTransport.close(); } catch (e) {}
          }, 400);
          transport = null;
        } else {
          hostBroadcast({ t: "closed" });
          closeTransportQuietly();
        }
      } else {
        try { transport.sendToHost({ t: "bye", from: myId }); } catch (e) {}
        closeTransportQuietly();
      }
    } else if (transport) {
      closeTransportQuietly();
    }
    room = null;
    shared = null;
    transferring = false;
    hideShared();
    clearInterval(pingTimer);
    renderRoom();
    if (!silent) {
      msg("🚶 Đã rời phòng. Phòng chờ chung vẫn được nhớ trên máy, " +
        "lần sau bấm 🚪 Vào phòng chờ chung là vào lại.");
    }
  }
  function startPing() {
    clearInterval(pingTimer);
    pingTimer = setInterval(function () {
      if (!room) return;
      if (room.host) {
        var now = Date.now();
        if (transport && transport.kind === "local") {
          try {
            localStorage.setItem("ao-phong-host-" + room.code,
              JSON.stringify({ at: now }));
          } catch (e) {}
        }
        room.members.slice().forEach(function (m) {
          if (!m.host && transport && transport.kind === "local" &&
              m.seen && now - m.seen > 12000) removeMember(m.id);
        });
      } else if (transport) {
        transport.sendToHost({ t: "ping", from: myId });
      }
    }, 4000);
  }

  /* ---------- Cá chung: Cá Sấu Hỏa Tiễn Cầu Vồng ---------- */
  function sharedPanel() {
    var panel = $("sharedFish");
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = "sharedFish";
    panel.hidden = true;
    panel.innerHTML =
      "<div class='sharedTitle'>🐊🌈 Cá Sấu Hỏa Tiễn Cầu Vồng xuất hiện!<br>" +
      "Cả phòng kéo chung một con — nó mạnh hơn cá thường nhiều,<br>" +
      "lại có chiêu 🛡️ Gác ao chặn " + GUARD_BLOCK + "% sức kéo!</div>" +
      "<div class='sharedBar'><div class='sharedFill' id='sharedFill'></div></div>" +
      "<div class='sharedMeta' id='sharedMeta'></div>" +
      "<button id='sharedPullBtn' type='button'>💪 KÉO! KÉO! KÉO!</button>";
    document.querySelector(".sceneWrap").appendChild(panel);
    panel.querySelector("#sharedPullBtn").addEventListener("click", function () {
      if (!shared) return;
      if (window.__fishGame && window.__fishGame.nameLocked) return;
      if (room && room.host) sharedTap(1);
      else {
        shared.pendingTaps = (shared.pendingTaps || 0) + 1;
        /* Gom nhịp kéo gửi 4 lần/giây cho nhẹ máy, không lắc */
        if (!shared.tapTimer) {
          shared.tapTimer = setTimeout(function () {
            var n = shared ? shared.pendingTaps : 0;
            if (shared) { shared.pendingTaps = 0; shared.tapTimer = null; }
            if (n) send({ t: "tap", n: n });
          }, 250);
        }
      }
    });
    return panel;
  }
  function hideShared() {
    var panel = $("sharedFish");
    if (panel) panel.hidden = true;
  }
  function updateSharedBar(p, need, left, guard) {
    var panel = sharedPanel();
    panel.hidden = false;
    var fill = $("sharedFill"), meta = $("sharedMeta");
    if (fill) fill.style.transform = "scaleX(" + Math.max(0, Math.min(1, p / need)) + ")";
    if (meta && shared) {
      meta.textContent = (guard
          ? "🛡️ CÁ SẤU ĐANG GÁC — chặn " + GUARD_BLOCK + "% sức kéo! KÉO hết sức! · "
          : "") +
        "Sức kéo " + Math.floor(p) + "/" + need +
        " · còn " + Math.max(0, Math.ceil(left)) + " giây · thắng mỗi bạn +" +
        shared.reward.toLocaleString("vi-VN") + " điểm";
    }
  }
  function beginShared(payload) {
    shared = {
      id: payload.id, need: payload.need, reward: payload.reward,
      p: payload.p || 0, endsAt: payload.endsAt, pendingTaps: 0, rewarded: false,
      tapValue: payload.tapValue || 3, guard: false,
      startedAt: payload.startedAt || Date.now()
    };
    updateSharedBar(shared.p, shared.need, (shared.endsAt - Date.now()) / 1000, false);
    feed("🐊 Cá Sấu Hỏa Tiễn xuất hiện! Cả phòng kéo chung nào!");
    renderRoom();
    var pop = $("popRoom");
    if (pop && !pop.hidden) {
      pop.hidden = true; /* đóng bảng phòng để kéo cá ngay */
      document.querySelector(".sceneWrap").scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
  function sharedSnapshot() {
    if (!shared) return null;
    return {
      id: shared.id, need: shared.need, reward: shared.reward,
      p: shared.p, tapValue: shared.tapValue,
      startedAt: shared.startedAt, endsAt: shared.endsAt
    };
  }
  function hostSharedTimer() {
    if (!shared) return;
    if (shared.hostTimer) clearInterval(shared.hostTimer);
    shared.hostTimer = setInterval(function () {
      if (!shared) return;
      shared.p = Math.max(0, shared.p - 2); /* cá giằng lại: -4 sức/giây */
      /* Chiêu Gác ao: mỗi 10 giây cá sấu gác 2 giây, chặn 60% sức kéo */
      var phase = (Date.now() - shared.startedAt) % 10000;
      shared.guard = phase >= 8000;
      var left = (shared.endsAt - Date.now()) / 1000;
      updateSharedBar(shared.p, shared.need, left, shared.guard);
      hostBroadcast({ t: "sharedProg", p: shared.p, need: shared.need,
        left: left, guard: shared.guard });
      if (shared.p >= shared.need) finishShared(true);
      else if (left <= 0) finishShared(false);
    }, 500);
  }
  /* Người giữ phòng thay tiếp tục trận cá chung đang dở */
  function resumeSharedAsHost(snap) {
    if (!snap || !room || !room.host) return;
    shared = {
      id: snap.id, need: snap.need, reward: snap.reward, p: snap.p || 0,
      endsAt: snap.endsAt, pendingTaps: 0, rewarded: false,
      tapValue: snap.tapValue || 3, guard: false,
      startedAt: snap.startedAt || Date.now()
    };
    updateSharedBar(shared.p, shared.need,
      (shared.endsAt - Date.now()) / 1000, false);
    feed("🐊 Cá Sấu Hỏa Tiễn vẫn đang giằng co, cả phòng kéo tiếp nào!");
    renderRoom();
    hostSharedTimer();
  }
  function startShared() {
    if (!room) return;
    if (window.__fishGame && window.__fishGame.nameLocked) {
      msg("👤 Nhập tên để câu tiếp");
      return;
    }
    if (!room.host) {
      msg("🐊 Chỉ người giữ phòng mới gọi Cá Sấu Hỏa Tiễn được. Nhờ bạn 👑 bấm nút này nhé!");
      return;
    }
    if (shared) return;
    var count = Math.max(1, Math.min(MAX_SEATS, room.members.length));
    var payload = {
      t: "sharedStart", id: "s" + Date.now(),
      need: SHARED_NEED[count - 1], reward: SHARED_REWARD[count - 1],
      tapValue: SHARED_TAP[count - 1],
      startedAt: Date.now(), endsAt: Date.now() + 35000
    };
    hostBroadcast(payload);
    beginShared(payload);
    hostSharedTimer();
  }
  function sharedTap(n) {
    if (!shared || !room || !room.host) return;
    var mul = shared.guard ? (100 - GUARD_BLOCK) / 100 : 1;
    shared.p += n * shared.tapValue * mul;
    var left = (shared.endsAt - Date.now()) / 1000;
    updateSharedBar(shared.p, shared.need, left, shared.guard);
    if (shared.p >= shared.need) finishShared(true);
  }
  function finishShared(ok) {
    if (!shared) return;
    var payload = { t: "sharedEnd", id: shared.id, ok: ok, reward: shared.reward };
    if (room && room.host) hostBroadcast(payload);
    endShared(payload);
  }
  function endShared(payload) {
    if (!shared || shared.id !== payload.id) return;
    if (shared.hostTimer) clearInterval(shared.hostTimer);
    var reward = payload.reward || shared.reward;
    shared = null;
    hideShared();
    if (payload.ok) {
      if (window.__fishGame && window.__fishGame.addScore) {
        window.__fishGame.addScore(reward, 50,
          "🐊🌈 Cả phòng thắng Cá Sấu Hỏa Tiễn! +" + reward.toLocaleString("vi-VN") + " điểm!");
      }
      feed("🎉 Thắng Cá Sấu Hỏa Tiễn! Mỗi bạn +" + reward.toLocaleString("vi-VN") + " điểm!");
      msg("🎉 Cả phòng kéo thắng Cá Sấu Hỏa Tiễn Cầu Vồng! Bạn được cộng " +
        reward.toLocaleString("vi-VN") + " điểm.");
    } else {
      feed("🐊 Cá Sấu Hỏa Tiễn giật đứt dây chạy mất rồi! Lần sau kéo nhanh hơn nhé!");
      msg("🐊 Cá Sấu Hỏa Tiễn mạnh quá, chạy mất rồi. Gọi nó lại và kéo chung nhanh hơn nhé!");
    }
    renderRoom();
  }

  /* ---------- Sự kiện câu cá của mình -> bạn trong phòng thấy ---------- */
  window.addEventListener("fish-event", function (e) {
    if (!room || room.seat < 0) return;
    var d = e.detail || {};
    if (d.type === "character") {
      var me2 = memberById(myId);
      if (me2) me2.character = d.character || "nv01";
      renderRoom();
      send({ t: "state", status: (me2 && me2.status) || "🎣",
        character: d.character || "nv01",
        level: (window.__fishGame && window.__fishGame.level) || 1,
        score: (window.__fishGame && window.__fishGame.score) || 0 });
    }
    else if (d.type === "cast") setMyStatus("🎣 đang câu");
    else if (d.type === "reel") setMyStatus("💪 đang kéo cá");
    else if (d.type === "bite") setMyStatus(d.boss ? "⚠️ BOSS cắn câu!" : "⚡ cá cắn câu!");
    else if (d.type === "escape") setMyStatus("💦 cá thoát mất");
    else if (d.type === "caught") {
      setMyStatus(d.small ? "🐣 câu cá nhỏ" : "🐟 câu được cá");
    } else if (d.type === "released") {
      setMyStatus("💚 thả cá nhỏ");
      send({ t: "feed", text: "💚 " + myName() + " thả " + d.fish +
        " (" + d.size + "cm) về ao · +" + d.pts + " điểm bảo tồn" });
      if (room.host) feed("💚 " + myName() + " thả " + d.fish + " về ao · +" + d.pts + " điểm");
    } else if (d.type === "kept") {
      setMyStatus(d.small ? "🧺 lấy cá nhỏ" : "🎉 " + d.fish);
      var text = d.small
        ? "🧺 " + myName() + " lấy cá nhỏ " + d.fish + " · " + d.pts + " điểm"
        : "🎉 " + myName() + " câu được " + d.fish +
          (d.size ? " " + d.size + "cm" : "") + " · +" + d.pts + " điểm!";
      send({ t: "feed", text: text });
      if (room.host) feed(text);
    }
  });

  /* ---------- Gắn nút ---------- */
  function init() {
    renderFriends();
    renderRoom();
    $("roomCreateBtn").addEventListener("click", createRoom);
    $("roomJoinBtn").addEventListener("click", joinRoom);
    $("roomLeaveBtn").addEventListener("click", function () { leaveRoom(false); });
    $("roomSharedBtn").addEventListener("click", startShared);
    $("roomCopyBtn").addEventListener("click", function () { copyInvite(); });
    var roomShareBtn = $("roomShareBtn");
    if (roomShareBtn) roomShareBtn.addEventListener("click", function () { shareInvite(); });
    var saveWaitingBtn = $("roomSaveWaitingBtn");
    if (saveWaitingBtn) saveWaitingBtn.addEventListener("click", function () {
      if (!room) return;
      saveWaiting({ name: room.name, code: room.code });
      room.waiting = true;
      if (room.host) syncMembers();
      else send({ t: "waitingMark" });
      renderRoom();
      msg("🏠 Đã lưu “" + room.name + "” làm phòng chờ chung của nhóm bạn. " +
        "Mã " + room.code + " được nhớ trên máy này; chép lời mời gửi cho bạn bè, " +
        "bạn ấy tick 🏠 phòng chờ chung khi nhập mã là máy bạn ấy cũng nhớ phòng này.");
    });
    function addFriendFromInput() {
      var input = $("friendNameInput");
      var name = input ? input.value.trim() : "";
      if (!name) { msg("🤝 Nhập tên bạn muốn kết bạn nhé!"); return; }
      if (name.toLowerCase() === myName().toLowerCase()) {
        msg("🤝 Đó là tên của bạn mà, nhập tên bạn của mình nhé!");
        return;
      }
      if (addFriend(name)) {
        msg("🤝 Đã thêm " + name + " vào bạn bè. Bấm 🔗 Mời để gửi lời mời phòng chờ cho bạn ấy.");
      } else {
        msg("🤝 " + name + " đã có trong danh sách bạn bè rồi.");
      }
      if (input) input.value = "";
    }
    var friendAddBtn = $("friendAddBtn");
    if (friendAddBtn) friendAddBtn.addEventListener("click", addFriendFromInput);
    var friendNameInput = $("friendNameInput");
    if (friendNameInput) friendNameInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") addFriendFromInput();
    });
    if (window.__roomInviteCode) {
      var inviteCode = cleanCode(window.__roomInviteCode);
      $("roomCodeInput").value = inviteCode;
      var waitingCheck = $("joinWaitingCheck");
      if (waitingCheck) waitingCheck.checked = true;
      msg("🔑 Đang vào phòng " + inviteCode + "…");
      /* Link mời: vào thẳng phòng chờ theo mã; chưa ai giữ thì
         mình giữ phòng chờ bạn theo cơ chế phòng chờ hiện tại. */
      setTimeout(function () {
        if (!room) enterWaitingRoom({ code: inviteCode, name: "Phòng chờ chung" });
      }, 350);
    }
    window.addEventListener("pagehide", function () {
      if (room && transport && !room.host) {
        try { transport.sendToHost({ t: "bye", from: myId }); } catch (e) {}
      }
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
  window.__phongChoi = {
    get room() { return room; },
    create: createRoom, join: joinRoom, leave: leaveRoom,
    enterWaiting: enterWaitingRoom, waiting: loadWaiting,
    startShared: startShared, friends: loadFriends,
    inviteUrl: inviteUrl, shareInvite: shareInvite
  };
})();
