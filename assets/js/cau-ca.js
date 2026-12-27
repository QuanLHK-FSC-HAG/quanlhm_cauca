/* ============================================================
   CÂU CÁ — trải nghiệm câu cá: cảnh ao, cá/boss/kỹ năng, đồ câu,
   trời & trang phục, hồ sơ người chơi, bảng xếp hạng, cài đặt.
   Phần Môi trường khoan đưa vào: còn trong nháp moi-truong.js/css,
   không nạp, không hiện. Phòng chơi nạp riêng khi bấm 👥 Phòng.
   ============================================================ */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  /* Móc nối nhẹ cho Module 3 · Phòng chơi (nạp riêng khi mở phòng):
     câu cá chỉ phát sự kiện, không biết gì về phòng/bạn bè. */
  function fishEvent(type, detail){
    try {
      var d = { type: type };
      if (detail) for (var k in detail) d[k] = detail[k];
      window.dispatchEvent(new CustomEvent("fish-event", { detail: d }));
    } catch(e){}
  }
  window.__fishGame = {
    get name(){ return playerName; },
    get character(){ return currentCharacter; },
    get score(){ return score; },
    get level(){ return level; },
    get map(){ return currentMap; },
    get nameLocked(){ return khachBiKhoaTen(); },
    checks: {
      weekendEvent: function(at){ return weekendEventInfo(at); },
      setEventClock: function(at){
        eventClockOffset = at == null ? 0 : Number(at) - Date.now();
        return weekendEventInfo();
      },
      eventLine: function(at){ return weekendEventLine(at); },
      eventRewardMul: function(map, isBoss, at){
        return weekendRewardMul(map, isBoss, at);
      },
      pityMul: function(streak){ return pityMultiplier(streak); },
      pityStreaks: function(){ return pityStreaks; },
      setPity: function(map, n){ pityStreaks[map] = num(n); },
      notePity: function(map, fishId){
        var f = FISH.filter(function(x){ return x.id === fishId; })[0];
        if (f) notePityPick(map, f);
        return pityStreaks[map] || 0;
      }
    },
    /* Phòng chơi cộng điểm cá câu chung qua móc này (lưu + bảng chung như thường) */
    addScore: function(pts, goldGain, msg){
      pts = Math.round(Number(pts) || 0);
      goldGain = Math.max(0, Math.round(Number(goldGain) || 0));
      var prevBest = Math.max(num(bestScore), num(score));
      if (pts) { score = Math.max(0, score + pts); $("score").textContent = score; }
      var prevDiemTuan = 0;
      if (pts > 0){ ensureWeek(); prevDiemTuan = diemTuan; diemTuan += pts; }
      var nowBest = Math.max(num(bestScore), num(score));
      var lines = [];
      var chamMoc = vuaChamMoc(prevBest, nowBest, MOC_DIEM_VS);
      if (chamMoc && !laTenVinhDanh(playerName))
        lines.push("⭐ Đạt " + fmtSo(chamMoc));
      var chamDocQuyen = mocDocQuyenVuaCham(prevBest, nowBest,
        1000000, TRAN_MOC_DIEM);
      if (chamDocQuyen)
        lines.push("⭐ " + fmtSo(chamDocQuyen) + " điểm");
      if (pts > 0){
        var chamTuan = vuaChamMoc(prevDiemTuan, diemTuan, MOC_DIEM_TUAN);
        if (chamTuan)
          lines.push("📅 ⭐ Đạt " + fmtSo(chamTuan) + " tuần này");
      }
      if (lines.length) celebrate(lines);
      if (goldGain) { gold += goldGain; updateGoldUI(true); }
      if (msg) setStatus(msg);
      refreshHonorAndSkills();
      saveProgress();
    }
  };
  var NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs, parent){
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  /* ---------- Hiệu năng mượt (điện thoại + iPad) ----------
     Một vòng requestAnimationFrame duy nhất lái mọi chuyển động: cảnh nền,
     cá bơi, mưa, gợn sóng, giọt nước, kéo cá, pháo giấy.
     Chuyển động tính theo thời gian thật (dt) nên máy 60Hz/120Hz hay lúc
     khung hình chậm đều không nhảy giật. Máy cảm ứng vào chế độ cân bằng
     ngay từ đầu; khung hình chậm kéo dài thì tự hạ thêm một bậc hiệu ứng:
     ít cá/hạt mưa/bong bóng hơn, cảnh nền cập nhật 30 khung/giây, trong khi
     phao + dây + kéo cá vẫn mượt từng khung. Pop-up mở thì cảnh phía sau
     tạm dừng hẳn. */
  var PERF = (function(){
    var coarse = !!(window.matchMedia && window.matchMedia("(pointer:coarse)").matches);
    var cores = navigator.hardwareConcurrency || 8;
    var mem = navigator.deviceMemory || 8;
    var tier = (cores <= 4 || mem <= 3) ? 2 : (coarse || cores <= 6) ? 1 : 0;
    return { tier:tier, coarse:coarse, paused:false, frame:0, dtF:1,
      ema:16.7, lastDowngrade:0,
      counts:[{fish:7, rain:85, stars:85, bubbles:14, drops:1,   confetti:42, ripple:3, maxDrops:64},
              {fish:5, rain:46, stars:48, bubbles:8,  drops:.6,  confetti:24, ripple:2, maxDrops:40},
              {fish:4, rain:26, stars:30, bubbles:5,  drops:.4,  confetti:14, ripple:1, maxDrops:24}],
      cfg:function(){ return this.counts[this.tier]; } };
  })();
  window.__fishPerf = PERF;
  function perfApplyTier(){
    document.body.classList.toggle("perf-balanced", PERF.tier === 1);
    document.body.classList.toggle("perf-lite", PERF.tier >= 2);
    document.body.setAttribute("data-perf-tier", PERF.tier);
    applyPerfCounts();
  }
  function applyPerfCounts(){
    var c = PERF.cfg(), i, layer;
    if (typeof swimmers !== "undefined" && swimmers)
      swimmers.forEach(function(sw, idx){
        sw.active = idx < c.fish;
        sw.g.style.display = sw.active ? "" : "none";
        if (!sw.active){ sw.target = null; sw.leap = null; }
      });
    if (typeof rainDrops !== "undefined" && rainDrops)
      rainDrops.forEach(function(d, idx){
        d.active = idx < c.rain;
        d.line.style.display = d.active ? "" : "none";
      });
    layer = $("starLayer");
    if (layer) for (i=0;i<layer.children.length;i++)
      layer.children[i].style.display = i < c.stars ? "" : "none";
  }
  /* Bộ hẹn giờ khung hình dùng chung: việc trả về true thì chạy tiếp khung sau */
  var animTasks = [], animRunning = false, lastFrameAt = 0;
  function addAnim(fn){ animTasks.push(fn); ensureAnimLoop(); }
  function rafOnce(fn){ addAnim(function(now){ fn(now); return false; }); }
  window.__fishRafOnce = rafOnce;
  function ensureAnimLoop(){
    if (!animRunning){ animRunning = true; requestAnimationFrame(animLoop); }
  }
  function animLoop(now){
    var dt = lastFrameAt ? now - lastFrameAt : 16.7;
    lastFrameAt = now;
    PERF.frame++;
    PERF.dtF = Math.max(.4, Math.min(2.5, dt / 16.667));
    if (dt > 0 && dt < 250){
      PERF.ema = PERF.ema * .92 + dt * .08;
      if (PERF.tier < 2 && PERF.frame > 180 && PERF.ema > 27
          && now - PERF.lastDowngrade > 4000){
        PERF.tier++; PERF.lastDowngrade = now; PERF.ema = 16.7;
        perfApplyTier(); /* máy chậm: tự giảm hiệu ứng, giữ nguyên cách chơi */
      }
    }
    var tasks = animTasks; animTasks = [];
    for (var i=0;i<tasks.length;i++){
      var keep = false;
      try { keep = tasks[i](now) === true; } catch(e){ keep = false; }
      if (keep) animTasks.push(tasks[i]);
    }
    if (animTasks.length){
      /* Đang ở Module 2 · Môi trường (cảnh câu ẩn) hoặc tab ẩn:
         vòng khung hình chỉ thức dậy kiểm tra mỗi 200ms thay vì
         chạy 60 khung/giây cho cảnh không ai nhìn — máy mát, pin bền,
         quay lại câu là mượt ngay trong tối đa 200ms. */
      if (document.hidden || document.body.classList.contains("ecoMode"))
        setTimeout(function(){ requestAnimationFrame(animLoop); }, 200);
      else requestAnimationFrame(animLoop);
    }
    else animRunning = false;
  }
  document.addEventListener("visibilitychange", function(){
    lastFrameAt = 0; PERF.ema = 16.7; /* quay lại tab: không tính khung chờ là lag */
  });
  perfApplyTier();

  /* ---------- Cá: ao vườn nhà + hồ sen (thật nhiều loại!) ---------- */
  var FISH = [
    /* --- Ao vườn nhà (map cũ) --- */
    {id:"ro",   map:"ao", name:"Cá rô đồng",  weight:34, pts:10,  size:[8,16],   strength:1,   body:"#7d9b3a", belly:"#c9d98a", fin:"#5c7a28", shape:"round",  note:"Cá rô ở ao nhà nhiều lắm!"},
    {id:"sac",  map:"ao", name:"Cá sặc",      weight:18, pts:15,  size:[6,13],   strength:1,   body:"#8fb8c9", belly:"#e6f2f5", fin:"#5d8fa3", shape:"flat",   stripes:true, note:"Vảy cá sặc óng ánh dưới nắng."},
    {id:"chep", map:"ao", name:"Cá chép",     weight:16, pts:25,  size:[20,42],  strength:2,   body:"#d19a3a", belly:"#f2d492", fin:"#a86f1e", shape:"round",  whiskers:true, look:{skin:"bigscales",tail:"forkdeep",barbel:"short"}, note:"Cá chép quẫy khỏe ghê!"},
    {id:"tre",  map:"ao", name:"Cá trê",      weight:12, pts:35,  size:[25,52],  strength:2.6, body:"#5a5f66", belly:"#a9adb3", fin:"#3f434a", shape:"long",   whiskers:true, look:{skin:"smooth",tail:"fan",dorsal:"small",head:"flat",barbel:"long"}, note:"Cá trê có râu dài như ông cụ."},
    {id:"loc",  map:"ao", name:"Cá lóc to",   weight:11, pts:55,  size:[38,72],  strength:3.6, skillSet:["dash","tailwhip"], body:"#4a6b3a", belly:"#c9d6a8", fin:"#33491f", shape:"long",   spots:true, look:{skin:"smooth",tail:"fan",dorsal:"long",pattern:"blotch",head:"snake"}, note:"Cá lóc to bự, kéo mỏi tay luôn!"},
    {id:"bossao", map:"ao", name:"Lóc Chúa Ao Nhà", weight:3.2, pts:300, size:[85,125], strength:5.5, ultimate:"deathroll",
     skillSet:["dash","sink","rock","tailwhip","guard","roar"], body:"#2e4a22", belly:"#9db38a", fin:"#16280f", shape:"long", spots:true, boss:true, rare:"👑 BOSS NGUY HIỂM", look:{skin:"smooth",tail:"fan",dorsal:"long",pattern:"blotch",head:"snake"}, note:"BOSS của ao vườn nhà! Nó bơi nhanh, nằm yên dưới ao, nấp bên tảng đá, quẫy đuôi tạo sóng, gác ao chặn 60% sức kéo và gầm rung mặt ao. Nổi giận là lăn xoáy tử thần! Ấn KÉO liên tục mới thắng được!"},
    {id:"loccon", map:"ao", name:"Cá lóc con", weight:16, pts:12, size:[10,20], strength:1.1, body:"#6b9e4a", belly:"#d3e6b0", fin:"#47702e", shape:"long", spots:true, look:{skin:"smooth",tail:"fan",dorsal:"long",pattern:"blotch",head:"snake"}, note:"Cá lóc con bé xíu bơi theo mẹ, thương quá mình thả bạn ấy lớn thêm nhé!"},
    {id:"longtong", map:"ao", name:"Cá lòng tong rỉa mồi", weight:20, pts:6, size:[5,9], strength:.7, body:"#c9d6ce", belly:"#f2f7f4", fin:"#8fa89c", shape:"flat", nibbler:true, note:"Cá lòng tong chuyên rỉa mồi lia lịa, phao nhúc nhích hoài luôn!"},
    {id:"camuong", map:"ao", name:"Cá mương rỉa mồi", weight:14, pts:8, size:[7,13], strength:.9, body:"#a8c8d8", belly:"#eaf4f8", fin:"#6d97ab", shape:"flat", stripes:true, nibbler:true, note:"Cá mương rỉa mồi nhanh như chớp, giật chậm là hết mồi!"},
    {id:"laukieng", map:"ao", name:"Cá lau kiếng", weight:8, pts:30, size:[15,28], strength:2.2, body:"#5a4632", belly:"#c9b18a", fin:"#3d2f20", shape:"pleco", spots:true, note:"Cá lau kiếng miệng như giác hút, chuyên lau sạch rong rêu dưới ao!"},
    {id:"tramco", map:"ao", name:"Cá trắm cỏ", weight:12, pts:40, size:[35,70], strength:3, body:"#7a9b4a", belly:"#e6efc8", fin:"#55702e", shape:"long", look:{skin:"bigscales",tail:"forkdeep"}, note:"Cá trắm cỏ vảy lớn xanh ô-liu, chuyên ăn cỏ ven ao, kéo khỏe lắm!"},
    {id:"dieuhong", map:"ao", name:"Cá diêu hồng", weight:14, pts:30, size:[18,38], strength:2, body:"#e88a6a", belly:"#fbd9c8", fin:"#c95d3a", shape:"flat", look:{profile:"disc",dorsal:"spiny",tail:"red",tailColor:"#e85d2a",pattern:"bands"}, note:"Cá diêu hồng hồng cam, vây lưng có gai, đuôi đỏ cam rực rỡ!"},
    {id:"sacgam", map:"ao", name:"Cá sặc gấm", weight:10, pts:28, size:[8,16], strength:1.3, body:"#4aa3a2", belly:"#d8f0e8", fin:"#2b7a7a", shape:"flat", look:{dorsal:"spiny",pattern:"bands"}, note:"Cá sặc gấm sọc xanh ngọc lấp lánh như gấm thêu!"},
    {id:"canganh", map:"ao", name:"Cá ngạnh", weight:8, pts:34, size:[15,30], strength:2.1, body:"#9b7a4a", belly:"#e8dcc0", fin:"#6e5228", shape:"long", whiskers:true, look:{skin:"smooth",tail:"fan",dorsal:"small",head:"flat",barbel:"long"}, note:"Cá ngạnh da trơn nâu vàng, râu dài, gai cứng — đêm mới ra ăn!"},
    {id:"cacanh", map:"ao", name:"Cá cảnh đuôi voan cầu vồng", weight:5, pts:90, size:[6,12], strength:1.3, body:"#ff8fab", belly:"#ffe3ec", fin:"#7b2ff7", shape:"guppy", sparkle:true, rare:"★ CÁ CẢNH ĐẶC BIỆT ★", note:"Cá cảnh đuôi voan cầu vồng đẹp nhất ao nhà, đuôi xòe như chiếc váy tiên!"},
    /* --- Hồ sen (map mới, nhiều cá mới) --- */
    {id:"calinh",  map:"sen", name:"Cá linh",        weight:17, pts:12,  size:[6,12],   strength:.8,  body:"#c3d3da", belly:"#eef6f8", fin:"#7fa3b3", shape:"flat",  look:{profile:"slim",tail:"forkdeep"}, note:"Cá linh bơi theo đàn đông vui lắm!"},
    {id:"rophi",   map:"sen", name:"Cá rô phi hồng", weight:18, pts:18,  size:[15,32],  strength:1.6, body:"#e88ca0", belly:"#fbd3dc", fin:"#c95d7c", shape:"flat",  stripes:true, look:{profile:"disc",dorsal:"spiny",pattern:"bands"}, note:"Cá rô phi hồng xinh như hoa sen!"},
    {id:"cabong",  map:"sen", name:"Cá bống dừa",    weight:11, pts:22,  size:[8,16],   strength:1.2, body:"#a9743f", belly:"#e3c493", fin:"#7a4a21", shape:"round", spots:true, note:"Cá bống trốn dưới lá sen, khó thấy ghê."},
    {id:"cakeo",   map:"sen", name:"Cá kèo",         weight:9,  pts:26,  size:[10,20],  strength:1.5, body:"#6b8e7a", belly:"#c4d8c8", fin:"#48685a", shape:"long",  note:"Cá kèo trơn tuột, giữ chặt kẻo tuột!"},
    {id:"cachach", map:"sen", name:"Cá chạch đồng",  weight:10, pts:28,  size:[12,24],  strength:1.7, body:"#c9a227", belly:"#f0dc9a", fin:"#96771a", shape:"long",  spots:true, note:"Cá chạch vàng óng, lủi nhanh dưới bùn sen."},
    {id:"mevinh",  map:"sen", name:"Cá mè vinh",     weight:10, pts:30,  size:[18,36],  strength:2,   body:"#9fb6c3", belly:"#e8f1f5", fin:"#6d8a99", shape:"round", stripes:true, look:{skin:"bigscales",tail:"forkdeep"}, note:"Cá mè vinh vảy bạc sáng loáng."},
    {id:"cahe",    map:"sen", name:"Cá he vàng",     weight:9,  pts:32,  size:[14,28],  strength:1.8, body:"#f2b63c", belly:"#fbe3a1", fin:"#d18d1d", shape:"flat",  look:{tail:"forkdeep"}, note:"Cá he vàng như nắng sớm trên hồ sen."},
    {id:"cua",     map:"sen", name:"Cua đồng",       weight:7,  pts:38,  size:[8,15],   strength:1.8, body:"#7a8b3d", belly:"#c9d98a", fin:"#5c6b28", shape:"crab",  note:"Cua đồng giơ càng chào Minh Quân nè!"},
    {id:"thatlat", map:"sen", name:"Cá thát lát",    weight:11, pts:40,  size:[20,38],  strength:2.4, body:"#a8bfc9", belly:"#e6f0f3", fin:"#7795a3", shape:"long",  note:"Cá thát lát thân dẹt, bơi lượn như dải lụa."},
    {id:"chimtrang",map:"sen",name:"Cá chim trắng",  weight:7,  pts:45,  size:[18,34],  strength:2.5, body:"#d7dee2", belly:"#ffffff", fin:"#90a4ae", shape:"flat",  look:{profile:"disc",dorsal:"spiny",finBelly:"#e85d2a"}, note:"Cá chim trắng tròn xoe, kéo khỏe bất ngờ!"},
    {id:"luon",    map:"sen", name:"Lươn đồng",      weight:6,  pts:58,  size:[30,60],  strength:3,   body:"#8a6a2b", belly:"#d9bd7a", fin:"#6e5220", shape:"eel",   note:"Lươn đồng dài ngoằng, quấn quanh lá sen."},
    {id:"tomcang", map:"sen", name:"Tôm càng xanh",  weight:7,  pts:60,  size:[12,22],  strength:2,   body:"#2b8fd6", belly:"#a8dcf7", fin:"#0066B3", shape:"shrimp", note:"Tôm càng xanh giơ hai càng to đùng!"},
    {id:"taituong",map:"sen", name:"Cá tai tượng",   weight:6,  pts:65,  size:[25,50],  strength:3,   body:"#5d7a8c", belly:"#b8ccd6", fin:"#3f5a6b", shape:"flat",  stripes:true, note:"Cá tai tượng to như cái quạt nan!"},
    {id:"catra",   map:"sen", name:"Cá tra to",      weight:5,  pts:70,  size:[40,85],  strength:4,   skillSet:["sink","whirlpool"],   body:"#8a97a3", belly:"#e8eef2", fin:"#5d6b78", shape:"long",  whiskers:true, look:{skin:"smooth",tail:"forkdeep",dorsal:"small",head:"flat",barbel:"medium"}, note:"Cá tra to nhất hồ sen, kéo muốn rớt cần!"},
    {id:"chepsen", map:"sen", name:"Cá chép sen hồng", weight:2, pts:200, size:[15,26], strength:2.4, body:"#ff7eb0", belly:"#ffd3e4", fin:"#e04e86", shape:"round", sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá chép sen hồng huyền thoại của hồ sen!!!"},
    {id:"bosssen", map:"sen", name:"Tra Chúa Hồ Sen", weight:2.8, pts:450, size:[100,150], strength:6.1, ultimate:"whirlpool",
     skillSet:["dash","sink","rock","whirlpool","guard","spray","leap"], body:"#4a2b4d", belly:"#c9a8c9", fin:"#2a1730", shape:"long", whiskers:true, boss:true, rare:"👑 BOSS NGUY HIỂM", note:"BOSS của hồ sen! Nó lao vun vút, chìm yên dưới hồ, nấp bên tảng đá, tạo xoáy nước, gác hồ chặn 60% sức kéo, phun nước và nhảy vồ. Ấn KÉO liên tục, đừng dừng tay!"},
    {id:"loccauvong", map:"sen", name:"Cá lóc cầu vồng trưởng thành", weight:3.5, pts:180, size:[45,75], strength:3.7, skillSet:["dash","spray","guard"], body:"#2b8fd6", belly:"#ffe3f3", fin:"#7b2ff7", shape:"long", rainbow:true, sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá lóc cầu vồng trưởng thành to khỏe, vảy bảy màu lấp lánh dưới nắng hồ sen!"},
    {id:"loccauvongcon", map:"sen", name:"Cá lóc cầu vồng con", weight:7, pts:45, size:[12,22], strength:1.7, body:"#57b8e8", belly:"#fff0f7", fin:"#e04e86", shape:"long", rainbow:true, note:"Cá lóc cầu vồng con bé xinh, vảy cầu vồng mới nhú màu hồng và xanh!"},
    {id:"camang", map:"sen", name:"Cá măng", weight:6, pts:95, size:[45,90], strength:4.2, skillSet:["dash","leap"], body:"#a8bcc4", belly:"#f2f7f8", fin:"#6d8a99", shape:"long", look:{profile:"slim",tail:"forkdeep",mouth:"big"}, note:"Cá măng thon dài bạc sáng, miệng hếch săn mồi ở sông lớn, lao nhanh như tên!"},
    {id:"cangao", map:"sen", name:"Cá ngão", weight:9, pts:42, size:[20,42], strength:2.6, body:"#b8c8ce", belly:"#f4f8f9", fin:"#7d97a3", shape:"long", look:{profile:"hump",tail:"forkdeep"}, note:"Cá ngão (cá cháo) thân dẹt bạc, lưng gồ cao, bơi đàn giữa hồ sen."},
    {id:"canheo", map:"sen", name:"Cá nheo", weight:7, pts:75, size:[35,80], strength:3.6, body:"#8a6a3a", belly:"#e3d3a8", fin:"#5f4520", shape:"long", whiskers:true, look:{skin:"smooth",tail:"fan",dorsal:"small",head:"flat",barbel:"long"}, note:"Cá nheo da trơn nâu vàng, đầu dẹp, râu dài thòng — vua câu đêm đó!"},
    {id:"heduoido", map:"sen", name:"Cá he đuôi đỏ", weight:11, pts:36, size:[12,24], strength:1.9, body:"#d8c9a0", belly:"#f7efdc", fin:"#c9a86a", shape:"flat", look:{tail:"red",tailColor:"#e23b3b",finBelly:"#e23b3b"}, note:"Cá he đuôi đỏ: thân vàng bạc, đuôi và vây bụng đỏ tươi như cờ!"},
    {id:"catram", map:"sen", name:"Cá trâm rỉa mồi", weight:15, pts:7, size:[5,10], strength:.8, body:"#d8c9a8", belly:"#f7f0dc", fin:"#a89468", shape:"flat", nibbler:true, note:"Cá trâm rỉa mồi quanh lá sen, phao cứ nhúc nhích mãi thôi!"},
    /* --- Cá thế giới: mỗi nước một loài, không trùng map nào --- */
    {id:"koi",     map:"world", country:"🇯🇵 Nhật Bản",    name:"Cá koi",            weight:14, pts:45,  size:[25,55],  strength:2.2, body:"#ffffff", belly:"#ffe3d3", fin:"#f26522", shape:"round", spots:true, note:"Cá koi Nhật Bản đốm cam trắng, bơi như đang múa!"},
    {id:"betta",   map:"world", country:"🇹🇭 Thái Lan",    name:"Cá betta",          weight:13, pts:35,  size:[6,10],   strength:1.4, body:"#7b2ff7", belly:"#c39bff", fin:"#e04e86", shape:"flat", sparkle:true, note:"Cá betta Thái Lan vây dài như chiếc váy xòe."},
    {id:"discus",  map:"world", country:"🇧🇷 Brazil",      name:"Cá đĩa Amazon",     weight:10, pts:50,  size:[12,20],  strength:1.9, body:"#2bb3a3", belly:"#b8f0e8", fin:"#e04e86", shape:"flat", stripes:true, note:"Cá đĩa từ sông Amazon ở Brazil, tròn như cái đĩa!"},
    {id:"bass",    map:"world", country:"🇺🇸 Mỹ",          name:"Cá vược Mỹ",        weight:12, pts:48,  size:[25,55],  strength:3,   body:"#5d8a4a", belly:"#d8e8c8", fin:"#3e6332", shape:"round", spots:true, look:{dorsal:"spiny",pattern:"lateralstripe",mouth:"big"}, note:"Cá vược miệng rộng của nước Mỹ, nhảy lên khỏi mặt nước!"},
    {id:"salmon",  map:"world", country:"🇨🇦 Canada",      name:"Cá hồi Canada",     weight:11, pts:55,  size:[40,80],  strength:3.4, body:"#e88a7a", belly:"#fbd9d0", fin:"#b85c4a", shape:"long", spots:true, look:{tail:"forkdeep",mouth:"big"}, note:"Cá hồi Canada bơi ngược dòng thác giỏi lắm!"},
    {id:"barra",   map:"world", country:"🇦🇺 Úc",          name:"Cá barramundi",     weight:10, pts:58,  size:[35,75],  strength:3.5, body:"#a8b8c0", belly:"#eef4f6", fin:"#7d929c", shape:"long", note:"Cá barramundi của nước Úc, to và khỏe vô cùng."},
    {id:"mahseer", map:"world", country:"🇮🇳 Ấn Độ",       name:"Cá mahseer vàng",   weight:9,  pts:60,  size:[30,65],  strength:3.3, body:"#e8b13c", belly:"#fbe8b0", fin:"#b87f1d", shape:"round", note:"Cá mahseer vàng óng từ những dòng sông Ấn Độ."},
    {id:"goldfish",map:"world", country:"🇨🇳 Trung Quốc",  name:"Cá vàng mắt to",    weight:12, pts:32,  size:[8,15],   strength:1.2, body:"#ff8a3d", belly:"#ffd9b0", fin:"#f26522", shape:"round", sparkle:true, note:"Cá vàng mắt to từ Trung Quốc, đuôi xòe như quạt."},
    {id:"nile",    map:"world", country:"🇪🇬 Ai Cập",      name:"Cá rô sông Nile",   weight:10, pts:52,  size:[30,70],  strength:3.2, body:"#8a9b6b", belly:"#dde5c8", fin:"#5f6e45", shape:"round", note:"Cá rô khổng lồ từ sông Nile ở Ai Cập xa xôi."},
    {id:"sturgeon",map:"world", country:"🇷🇺 Nga",         name:"Cá tầm Nga",        weight:7,  pts:85,  size:[50,110], strength:4.2, skillSet:["sink","rock","guard"], body:"#6b7a85", belly:"#cfd8de", fin:"#47545e", shape:"long", spots:true, rare:"HIẾM", look:{skin:"smooth",tail:"forkdeep",head:"flat"}, note:"Cá tầm Nga dài như chiếc thuyền con!"},
    {id:"axolotl", map:"world", country:"🇲🇽 Mexico",      name:"Kỳ nhông axolotl",  weight:6,  pts:95,  size:[15,25],  strength:1.8, body:"#ffb7c9", belly:"#ffe3ec", fin:"#ff8fab", shape:"axolotl", rare:"HIẾM", note:"Axolotl hồng từ Mexico luôn mỉm cười, thương quá mình thả bạn ấy về nhé!"},
    {id:"arowana", map:"world", country:"🇮🇩 Indonesia",   name:"Cá rồng vàng",      weight:3,  pts:220, size:[40,70],  strength:3.8, body:"#f2c94c", belly:"#fbeec0", fin:"#d99a06", shape:"long", sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá rồng vàng Indonesia — vua của mọi loài cá!!!"},
    /* --- Sự kiện cầu vồng: 2 boss có tất cả chiêu của ao nhà + hồ sen, cộng chiêu riêng --- */
    {id:"bosscroc", map:"ha", name:"Cá Sấu Hỏa Tiễn Cầu Vồng", weight:50, pts:1000, size:[180,260], strength:6.0,
     body:"#16A34A", belly:"#f7d774", fin:"#7b2ff7", shape:"croc", boss:true, eventBoss:true, sparkle:true,
     rare:"🌈 BOSS SỰ KIỆN 🌈", ultimate:"crocUlt",
     skillSet:["dash","sink","rock","tailwhip","deathroll","snap","spray","roar","guard","rainbowArrow"],
     note:"BOSS SỰ KIỆN! Cá Sấu Hỏa Tiễn Cầu Vồng có đủ 3 chiêu của ao nhà và hồ sen, thêm quẫy đuôi tạo sóng, lăn xoáy tử thần, đớp hàm răng, phun nước cầu vồng, gầm rung mặt hồ và phóng hỏa tiễn cầu vồng!"},
    {id:"bosspiranha", map:"ha", name:"Cá Piranha Khổng Lồ Cầu Vồng", weight:50, pts:900, size:[120,185], strength:5.7,
     body:"#e23b3b", belly:"#ffd3e4", fin:"#0066B3", shape:"piranha", boss:true, eventBoss:true, sparkle:true,
     rare:"🌈 BOSS SỰ KIỆN 🌈", ultimate:"piraUlt",
     skillSet:["dash","sink","rock","frenzy","whirlpool","leap","bitechain","bubbleShield","redEyes","guard"],
     note:"BOSS SỰ KIỆN! Piranha khổng lồ cầu vồng có đủ 3 chiêu của ao nhà và hồ sen, thêm đàn piranha cắn dây, xoáy nước, nhảy vồ, cắn liên hoàn, khiên bong bóng cầu vồng và mắt đỏ tăng tốc!"},
    /* --- Chỉ ao vườn nhà mới có --- */
    {id:"ung",  map:"ao", name:"Ủng cũ",      weight:4,  pts:0,   size:[0,0],    strength:.6,  body:"#8a5a2b", belly:"#a9743f", fin:"#6e4520", shape:"boot",   note:"Ủa… ai đánh rơi ủng xuống nước vậy?"},
    {id:"rua",  map:"ao", name:"Rùa con",     weight:3,  pts:80,  size:[10,18],  strength:1.6, body:"#4d9e57", belly:"#cfe8a8", fin:"#357a3e", shape:"turtle", rare:"HIẾM", note:"Thương rùa con, mình thả bạn ấy về nước nhé!"},
    {id:"vang", map:"ao", name:"Cá vàng may mắn", weight:2, pts:150, size:[10,18], strength:2.2, body:"#ffb703", belly:"#ffe08a", fin:"#fb8500", shape:"round", sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá vàng may mắn! Hôm nay hên quá trời!"},
    /* --- Đảo mây (map cấp 4, cấp cao nhất) --- */
    {id:"camay",    map:"cloud", name:"Cá mây trắng",      weight:16, pts:70,  size:[18,34],  strength:2.6, body:"#ffffff", belly:"#eaf8ff", fin:"#8fd8f7", shape:"round", sparkle:true, note:"Cá mây trắng bồng bềnh như cục bông gòn trên trời!"},
    {id:"casao",    map:"cloud", name:"Cá sao băng",       weight:12, pts:95,  size:[14,26],  strength:2.4, body:"#ffd23f", belly:"#fff3b0", fin:"#f26522", shape:"flat",  sparkle:true, note:"Cá sao băng lao vun vút, ước một điều ước nào!"},
    {id:"cagiong",  map:"cloud", name:"Cá gió lốc",        weight:11, pts:110, size:[26,48],  strength:3.6, body:"#57b8e8", belly:"#dff6ff", fin:"#0077b6", shape:"long",  note:"Cá gió lốc bơi xoáy tròn làm mây cuộn lại!"},
    {id:"cavuong",  map:"cloud", name:"Cá vương miện mây", weight:8,  pts:160, size:[30,58],  strength:4.2, body:"#c39bff", belly:"#f0e3ff", fin:"#7b2ff7", shape:"round", sparkle:true, rare:"HIẾM", note:"Cá vương miện mây quý phái nhất Đảo mây!"},
    {id:"cathiennga",map:"cloud",name:"Cá thiên nga",      weight:7,  pts:190, size:[34,64],  strength:4.4, body:"#fff7fb", belly:"#ffe3f3", fin:"#ff9ec4", shape:"long",  sparkle:true, rare:"HIẾM", note:"Cá thiên nga cổ cong duyên dáng bay trên hồ mây."},
    {id:"caphuong", map:"cloud", name:"Cá phượng hoàng lửa",weight:4, pts:320, size:[45,85],  strength:5.2, skillSet:["spray","leap","guard"], body:"#f26522", belly:"#ffd9b0", fin:"#e60012", shape:"guppy", sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá phượng hoàng lửa đuôi xòe rực rỡ như ngọn lửa bay!"},
    {id:"bossmay",  map:"cloud", name:"Rồng Mây Chúa Đảo", weight:3,  pts:800, size:[130,200],strength:6.2, body:"#3d8bc2", belly:"#dff6ff", fin:"#ffd23f", shape:"long",  whiskers:true, boss:true, sparkle:true, rare:"👑 BOSS ĐẢO MÂY", ultimate:"whirlpool",
     skillSet:["dash","sink","rock","whirlpool","leap","roar","guard"],
     note:"BOSS của Đảo mây, mạnh nhất trong 4 map! Nó cưỡi mây lao xuống, tạo xoáy gió và gầm rung cả bầu trời. Ấn KÉO liên tục mới thắng được!"},
    /* --- Sự kiện mùa Xuân --- */
    {id:"cachepdao", map:"xuan", name:"Cá chép hoa đào", weight:22, pts:60, size:[22,44], strength:2.6, body:"#ffb7c9", belly:"#fff0f5", fin:"#e04e86", shape:"round", sparkle:true, note:"Cá chép hoa đào hồng thắm như hoa đào ngày Tết!"},
    {id:"cabongxuan",map:"xuan", name:"Cá bống xuân",    weight:20, pts:45, size:[10,20], strength:1.8, body:"#a8d88a", belly:"#eef7dc", fin:"#5c9e3d", shape:"round", spots:true, note:"Cá bống xuân xanh mơn mởn như chồi non."},
    {id:"cavangxuan",map:"xuan", name:"Cá vàng phúc lộc",weight:10, pts:150,size:[12,22], strength:2.2, body:"#ffb703", belly:"#ffe08a", fin:"#fb8500", shape:"guppy", sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá vàng phúc lộc mang may mắn cả năm mới!"},
    {id:"bossxuan",  map:"xuan", name:"Chép Chúa Hoa Đào",weight:34,pts:700,size:[110,170],strength:5.6, body:"#e04e86", belly:"#ffd3e4", fin:"#c2185b", shape:"round", boss:true, sparkle:true, rare:"🌸 BOSS MÙA XUÂN", ultimate:"leap",
     skillSet:["dash","sink","rock","leap","spray","guard"],
     note:"BOSS mùa Xuân! Chép Chúa Hoa Đào nhảy vồ qua cổng hoa, phun mưa cánh đào. Thắng nó được 700⭐ tiền lì xì!"},
    /* --- Sự kiện mùa Hạ: thêm cá mùa mưa rào bên 2 boss cầu vồng cũ --- */
    {id:"caromua",   map:"ha", name:"Cá rô mưa rào",     weight:18, pts:55, size:[12,24], strength:2,   body:"#5d8a4a", belly:"#d8e8c8", fin:"#3e6332", shape:"round", note:"Cá rô mưa rào nhảy tưng tưng mỗi khi trời đổ mưa hè!"},
    {id:"calocnang", map:"ha", name:"Cá lóc nắng vàng",  weight:14, pts:85, size:[36,68], strength:3.8, body:"#d99a06", belly:"#fbe8b0", fin:"#b87f1d", shape:"long", spots:true, note:"Cá lóc nắng vàng óng ánh như nắng trưa mùa hạ."},
    /* --- Sự kiện mùa Thu --- */
    {id:"cathu",     map:"thu", name:"Cá thu lá vàng",   weight:20, pts:65, size:[28,55], strength:3.2, body:"#e8a13c", belly:"#fbe3a1", fin:"#c97b1e", shape:"long", stripes:true, note:"Cá thu lá vàng bơi giữa rừng lá thu rơi."},
    {id:"cacomthu",  map:"thu", name:"Cá cốm mùa thu",   weight:18, pts:50, size:[8,16],  strength:1.6, body:"#8fce6e", belly:"#e6f5d8", fin:"#5c9e3d", shape:"flat", note:"Cá cốm xanh thơm như cốm làng Vòng mùa thu!"},
    {id:"catrangthu",map:"thu", name:"Cá trăng rằm",     weight:9,  pts:180,size:[20,40], strength:2.8, body:"#fff3b0", belly:"#fffbe0", fin:"#f2b63c", shape:"round", sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá trăng rằm tròn vành vạnh như trăng Trung thu!"},
    {id:"bossthu",   map:"thu", name:"Lươn Chúa Lá Vàng",weight:34, pts:750,size:[120,185],strength:5.8, body:"#b85c12", belly:"#f7d774", fin:"#7a3d08", shape:"eel", boss:true, sparkle:true, rare:"🍂 BOSS MÙA THU", ultimate:"deathroll",
     skillSet:["dash","sink","rock","deathroll","tailwhip","guard"],
     note:"BOSS mùa Thu! Lươn Chúa Lá Vàng lăn xoáy giữa cơn mưa lá, quẫy đuôi tạo sóng. Thắng nó được 750⭐!"},
    /* --- Sự kiện mùa Đông --- */
    {id:"catuyet",   map:"dong", name:"Cá tuyết trắng",  weight:20, pts:70, size:[24,50], strength:3,   body:"#eef6f8", belly:"#ffffff", fin:"#8fb8c9", shape:"long", note:"Cá tuyết trắng tinh bơi dưới lớp băng mỏng."},
    {id:"cahoituyet",map:"dong", name:"Cá hồi tuyết",    weight:14, pts:95, size:[38,75], strength:3.9, body:"#f2a49a", belly:"#fdeae6", fin:"#c96a5c", shape:"long", spots:true, note:"Cá hồi tuyết khỏe vô cùng, bơi ngược dòng băng giá!"},
    {id:"caphaole",  map:"dong", name:"Cá pha lê băng",  weight:8,  pts:210,size:[16,32], strength:2.6, body:"#bdeaff", belly:"#ffffff", fin:"#57b8e8", shape:"flat", sparkle:true, rare:"★ SIÊU HIẾM ★", note:"Cá pha lê băng trong suốt lấp lánh như viên kim cương!"},
    {id:"bossdong",  map:"dong", name:"Tầm Chúa Băng Giá",weight:34,pts:850,size:[140,210],strength:6,  body:"#5d7a8c", belly:"#e6f0f3", fin:"#2b4a5c", shape:"long", spots:true, boss:true, sparkle:true, rare:"❄️ BOSS MÙA ĐÔNG", ultimate:"sink",
     skillSet:["dash","sink","rock","snap","roar","guard"],
     note:"BOSS mùa Đông, lạnh và mạnh nhất 4 mùa! Tầm Chúa Băng Giá nằm yên dưới băng nặng như núi, đớp hàm răng băng. Thắng nó được 850⭐!"},
    {id:"ca-than-ao", map:"ao", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
    {id:"ca-than-sen", map:"sen", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
    {id:"ca-than-world", map:"world", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
    {id:"ca-than-cloud", map:"cloud", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
    {id:"ca-than-xuan", map:"xuan", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
    {id:"ca-than-ha", map:"ha", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
    {id:"ca-than-thu", map:"thu", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
    {id:"ca-than-dong", map:"dong", name:"Cá Thần Sông Cửu Long", weight:1.6, pts:500, size:[45,80], strength:3.2, body:"#ffd23f", belly:"#fff3b0", fin:"#16A34A", shape:"round", sparkle:true, rare:"✨ CÁ ĐẶC BIỆT · 🌰 hạt giống trên người", note:"Cá Thần mang hạt giống đặc biệt trên người! Kỹ năng: tặng hạt giống trồng cây + nhiều điểm hơn bình thường!"},
  ];
  var currentMap = "ao";
  /* Tạm thời 4 level, mỗi level một map; thêm 4 khu sự kiện boss theo 4 mùa.
     Lên cấp theo tổng số cá đã câu. Map mở theo cấp (không mua bằng điểm nữa,
     điểm để dành mua cần câu). Tiến độ cũ: map đã mở trước đây vẫn mở mãi,
     cấp cũ quy đổi theo số cá đã câu sang thang 4 cấp này. */
  var LEVELS = [
    {need:0,  name:"Câu thủ ao nhà",     map:"ao"},
    {need:12, name:"Cao thủ hồ sen",     map:"sen"},
    {need:35, name:"Thám hiểm thế giới", map:"world"},
    {need:80, name:"Vua câu Đảo mây",    map:"cloud"}
  ];
  var MAP_REQ = {ao:1, song:1, rung:1, sen:2, world:3, cloud:4, xuan:1, ha:2, thu:3, dong:4};
  var SEASON_REWARD = {xuan:700, ha:1000, thu:750, dong:850};
  var unlockedMaps = {ao:true, song:true, rung:true, sen:false, world:false, cloud:false,
                      xuan:true, ha:false, thu:false, dong:false, event:false};
  var level = 1;
  var pendingLevelUp = null;
  var pendingCatch = null; /* cá vừa câu, chờ chọn thả/lấy nếu là cá nhỏ */ /* {level, map} vừa lên cấp: ăn mừng + gợi ý đội chong chóng tre bay sang map mới */
  function levelFor(caughtCount){
    var lv = 1;
    LEVELS.forEach(function(L, i){ if (caughtCount >= L.need) lv = i + 1; });
    return lv;
  }
  function mapUnlocked(m){
    return level >= (MAP_REQ[m] || 1) || !!unlockedMaps[m];
  }
  var MAPS = {
    ao:    {name:"Ao vườn nhà", icon:"🏡"},
    song:  {name:"Sông Xanh", icon:"🏞️"},
    rung:  {name:"Trong Rừng", icon:"🌲"},
    sen:   {name:"Hồ sen", icon:"🪷"},
    world: {name:"Cá thế giới", icon:"🌍"},
    cloud: {name:"Đảo mây", icon:"☁️"},
    xuan:  {name:"Hội xuân hoa đào", icon:"🌸"},
    ha:    {name:"Hội cầu vồng mùa hạ", icon:"🌈"},
    thu:   {name:"Hội lá vàng mùa thu", icon:"🍂"},
    dong:  {name:"Hội băng tuyết mùa đông", icon:"❄️"}
  };

  /* ---------- Boss cuối tuần: Thứ Bảy 19:00–19:30 giờ Việt Nam ----------
     Bốn khu mùa xoay vòng theo tuần. Trong khung giờ, khu của tuần
     mở cho mọi cấp và boss ở khu đó thưởng gấp đôi; ngoài khung giờ
     giữ nguyên khóa cấp và thưởng thường. */
  var WEEKEND_SEASONS = ["xuan", "ha", "thu", "dong"];
  var eventClockOffset = 0;
  function weekendEventInfo(at){
    var now = at == null ? Date.now() + eventClockOffset : Number(at);
    var vn = new Date(now + 7 * 60 * 60 * 1000);
    var daysToSat = (6 - vn.getUTCDay() + 7) % 7;
    var sat = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(),
      vn.getUTCDate() + daysToSat);
    var start = sat + 12 * 60 * 60 * 1000; /* 19:00 VN = 12:00 UTC */
    var end = start + 30 * 60 * 1000;
    if (now >= end){
      sat += 7 * 86400000;
      start += 7 * 86400000;
      end += 7 * 86400000;
    }
    var monday = sat - 5 * 86400000;
    var weekIndex = Math.floor(monday / (7 * 86400000));
    var season = WEEKEND_SEASONS[((weekIndex % 4) + 4) % 4];
    return {
      season: season,
      active: now >= start && now < end,
      startsAt: start,
      endsAt: end,
      minutesToStart: Math.max(0, Math.ceil((start - now) / 60000)),
      minutesLeft: Math.max(0, Math.ceil((end - now) / 60000))
    };
  }
  function weekendEventLine(at){
    var ev = weekendEventInfo(at);
    var icon = MAPS[ev.season].icon;
    if (ev.active)
      return icon + " 🎉 Boss cuối tuần · còn " + ev.minutesLeft + " phút · x2";
    if (ev.minutesToStart <= 24 * 60){
      var wait = ev.minutesToStart >= 60
        ? Math.ceil(ev.minutesToStart / 60) + " giờ"
        : ev.minutesToStart + " phút";
      return icon + " 🎉 Boss cuối tuần · Thứ 7 19:00 · còn " + wait;
    }
    return "";
  }
  function mapEnterable(m, at){
    if (mapUnlocked(m)) return true;
    var ev = weekendEventInfo(at);
    return ev.active && m === ev.season;
  }
  function weekendRewardMul(map, isBoss, at){
    var ev = weekendEventInfo(at);
    return isBoss && ev.active && map === ev.season ? 2 : 1;
  }

  /* ---------- Đồ câu: mồi ăn, cần, dây, chì, phao ---------- */
  var GEAR = [
    {key:"bait", label:"🍽️ Mồi ăn", items:[
      {id:"giun", name:"🪱 Giun đất", wait:1, life:9000, cost:2, big:1, rare:1, fav:[], desc:"mồi quen thuộc, cá nào cũng thích."},
      {id:"cam", name:"🍞 Cám thơm", wait:.62, life:7000, cost:3, big:.9, rare:1, fav:["chep","tramco","dieuhong","rophi","mevinh","calinh"], desc:"cá ngửi thấy là bơi tới liền, cắn câu nhanh hơn!"},
      {id:"tep", name:"🦐 Tép tươi", wait:.95, life:10500, cost:5, big:1.9, rare:1.3, fav:["loc","thatlat","catra","luon","canheo","camang","bass","salmon","barra","bossao","bosssen","bosscroc","bosspiranha"], desc:"cá to mê lắm, dễ câu được cá bự!"},
      {id:"bap", name:"🌽 Bắp ngọt", wait:.85, life:8500, cost:3, big:1.2, rare:1.1, fav:["chep","rophi","cahe","taituong"], desc:"cá chép, cá rô phi, cá he thích ăn nhất."},
      {id:"hatsen", name:"🪷 Hạt sen đặc biệt", wait:1.1, life:13000, cost:8, big:1.4, rare:2.6, fav:["chepsen","vang","tomcang","arowana","axolotl","koi","bossao","bosssen","bosscroc","bosspiranha"], desc:"mồi thần kỳ, cá hiếm cũng phải ghé thăm!"},
      {id:"lure", name:"🐟 Mồi cá mồi sống", wait:.9, life:16000, cost:6, big:1.7, rare:1.3, fav:["loc","loccauvong","bass","barra","salmon","bossao","bosscroc","bosspiranha"], desc:"cá mồi sống bơi thật, cá săn mồi như cá lóc lao tới đớp liền! Mồi tự nhiên, có gì câu nấy."},
      {id:"nhai", name:"🐸 Nhái đồng thật", wait:.95, life:15000, cost:6, big:1.5, rare:1.2, fav:["loc","loccon","loccauvong","loccauvongcon","tre","bossao","bosscroc"], desc:"nhái đồng thật nhảy trên mặt nước, cá lóc mê tít! Mồi tự nhiên hoang dã."},
      {id:"de", name:"🦗 Dế mèn tự nhiên", wait:.8, life:11000, cost:4, big:1.3, rare:1.2, unlock:60, fav:["tre"], desc:"dế bắt ngoài vườn, cá trê mê lắm! Mở bằng gold nhé!"},
      {id:"trun-chi", name:"🪱 Trùn chỉ", wait:.7, life:9000, cost:3, big:1.1, rare:1.1, unlock:80, fav:["longtong","camuong"], desc:"trùn chỉ đỏ au, cá nhỏ bu lại liền!"},
      {id:"nhong-ong", name:"🐝 Nhộng ong rừng", wait:.85, life:12000, cost:6, big:1.6, rare:1.5, unlock:150, fav:["chep"], desc:"nhộng ong thơm béo, cá chép mê tít!"},
      {id:"cao-cao", name:"🦗 Cào cào đồng", wait:.82, life:10500, cost:4, big:1.35, rare:1.25, unlock:100, fav:["loc"], desc:"cào cào nhảy ngoài đồng lúa miền Tây."},
      {id:"oc-buou", name:"🐌 Ốc bươu vàng", wait:.95, life:14000, cost:5, big:1.7, rare:1.3, unlock:120, fav:["catra","tramco"], desc:"ốc bươu đập dập, cá tra cá trắm khoái lắm!"},
      {id:"bap-u", name:"🌽 Bắp ủ chua", wait:.78, life:10000, cost:4, big:1.25, rare:1.2, unlock:90, fav:["rophi","dieuhong"], desc:"bắp ủ chua thơm, rô phi cá chép bu lại."},
      {id:"khoai-lang", name:"🍠 Khoai lang nướng", wait:.88, life:11500, cost:5, big:1.45, rare:1.35, unlock:180, fav:["catra","tramco","taituong"], desc:"khoai nướng thơm lừng, cá to cũng ghé!"},
      {id:"tom-dat", name:"🦐 Tôm đất sông", wait:.9, life:12500, cost:7, big:1.9, rare:1.6, unlock:260, fav:["catra","camang","bosssen","loc"], desc:"tôm đất tươi rói, cá to cá hiếm mê nhất!"}
    ]},
    {key:"hook", label:"🪝 Lưỡi câu", items:[
      {id:"hook-thuong", name:"Lưỡi thường", windowMul:1, gainMul:1, fav:[], color:"#c0c8ce", width:3,
       desc:"lưỡi câu quen thuộc, cá nào cũng dính."},
      {id:"hook-nho", name:"Lưỡi nhỏ xíu", windowMul:1.25, gainMul:.95, fav:["longtong","camuong","catram","loccon","cacanh","calinh","betta"], color:"#ffd23f", width:2.2,
       desc:"chuyên trị cá rỉa mồi và cá con, có thêm thời gian giật cần!"},
      {id:"hook-to", name:"Lưỡi to khỏe", windowMul:.95, gainMul:1.12, fav:["loc","catra","loccauvong","sturgeon","bossao","bosssen"], color:"#8a97a3", width:4.2,
       desc:"móc chắc cá to, kéo khỏe hơn hẳn!"},
      {id:"hook-batieu", name:"Lưỡi ba tiêu", windowMul:1.05, gainMul:1.18, fav:["bosscroc","bosspiranha","bossao","bosssen","loccauvong"], color:"#F26522", width:3.6,
       desc:"ba mũi móc cùng lúc, boss cũng khó thoát!"},
      {id:"hook-cauvong", name:"Lưỡi cầu vồng phát sáng", windowMul:1.2, gainMul:1.15, fav:["cacanh","loccauvong","loccauvongcon","chepsen","vang","bosscroc","bosspiranha"], color:"#7b2ff7", width:3.8,
       desc:"sáng bảy màu dưới nước, cá cầu vồng và boss sự kiện mê lắm!"}
    ]},
    {key:"line", label:"🧵 Dây câu", items:[
      {id:"thuong", name:"Dây thường", drain:1, width:2, color:"#ffffff", desc:"đủ dùng cho cá nhỏ."},
      {id:"chac", name:"Dây chắc", drain:.82, width:3, color:"#ffffff", desc:"cá kéo khó tuột hơn."},
      {id:"sieuben", name:"Dây siêu bền", drain:.64, width:3.6, color:"#ffd23f", desc:"cá tra to cũng không đứt nổi!"}
    ]},
    {key:"sinker", label:"⚖️ Chì", items:[
      {id:"nhe", name:"Chì nhẹ", cast:0, wait:.9, deep:1, size:6, desc:"phao nổi gần bờ, cá cắn nhanh."},
      {id:"vua", name:"Chì vừa", cast:36, wait:1, deep:1.08, size:9, desc:"thả xa hơn một chút, cá to hơn một chút."},
      {id:"nang", name:"Chì nặng", cast:74, wait:1.08, deep:1.22, size:13, desc:"mồi chìm sâu giữa hồ, nơi cá to trú ẩn!"}
    ]},
    {key:"bobber", label:"🔴 Phao", items:[
      {id:"tron", name:"Phao tròn đỏ", window:2100, top:"#e23b3b", stem:"#ffd23f", glow:0, desc:"phao quen thuộc ở ao nhà."},
      {id:"dai", name:"Phao dài", window:2700, top:"#0066B3", stem:"#ff8a3d", glow:0, desc:"nhìn rõ hơn, có thêm thời gian giật cần."},
      {id:"sang", name:"Phao phát sáng", window:3400, top:"#16A34A", stem:"#ffe066", glow:.55, desc:"sáng rực mặt nước, giật cần thong thả luôn!"}
    ]}
  ];
  /* Cần câu riêng của từng map: câu cá kiếm điểm rồi đổi điểm mua cần */
  var RODS_BY_MAP = {
    ao: [
      {id:"ao-tre", name:"Cần tre", price:0, gain:10.5, rare:1, color:"#7a4a21", width:6,
       desc:"cần của ông bà ngày xưa, dẻo dai lắm."},
      {id:"ao-truc", name:"Cần trúc vàng", price:150, gain:12.5, rare:1.2, color:"#c9a227", width:7,
       desc:"nhẹ và chắc, kéo cá nhanh hơn!"},
      {id:"ao-may", name:"⚙️ Cần câu máy ao nhà", price:250, gain:13.5, rare:1.3, color:"#0066B3", width:7, machine:true, auto:2,
       desc:"máy tự quay hỗ trợ kéo cá, ấn KÉO nhẹ tay hơn hẳn! Hợp với mồi cá sống và nhái đồng."},
      {id:"ao-huyenthoai", name:"Cần ao nhà huyền thoại", price:350, gain:14.5, rare:1.7, color:"#F26522", width:8,
       desc:"kéo siêu nhanh, cá vàng may mắn cũng ghé thăm!"}
    ],
    sen: [
      {id:"sen-hong", name:"Cần sen hồng", price:0, gain:11, rare:1, color:"#e04e86", width:6,
       desc:"cần riêng của hồ sen, xinh như hoa sen."},
      {id:"sen-la", name:"Cần lá sen xanh", price:250, gain:13, rare:1.3, color:"#16A34A", width:7,
       desc:"dẻo như lá sen, kéo cá tra cũng không gãy!"},
      {id:"sen-may", name:"⚙️ Cần câu máy hồ sen", price:400, gain:14, rare:1.4, color:"#e04e86", width:7, machine:true, auto:2.2,
       desc:"máy quay êm ru, kéo cá lóc cầu vồng cũng nhẹ nhàng!"},
      {id:"sen-vang", name:"Cần hoa sen vàng", price:600, gain:15, rare:1.9, color:"#d99a06", width:8,
       desc:"cần quý nhất hồ sen, cá chép sen hồng mê lắm!"}
    ],
    world: [
      {id:"world-bien", name:"Cần biển xanh", price:0, gain:11.5, rare:1, color:"#0066B3", width:6,
       desc:"cần ra khơi câu cá thế giới."},
      {id:"world-sanho", name:"Cần san hô", price:400, gain:13.5, rare:1.4, color:"#ff7e5f", width:7,
       desc:"cứng cáp như san hô, kéo cá hồi Canada khỏe re!"},
      {id:"world-may", name:"⚙️ Cần câu máy biển khơi", price:650, gain:15, rare:1.6, color:"#2b8fd6", width:7, machine:true, auto:2.4,
       desc:"máy quay mạnh, cá tầm Nga cũng phải lên bờ!"},
      {id:"world-rong", name:"Cần rồng vàng thế giới", price:900, gain:16, rare:2.1, color:"#b8860b", width:8,
       desc:"cần mạnh nhất, cá rồng vàng cũng phải nể!"}
    ],
    event: [
      {id:"event-cauvong", name:"Cần cầu vồng", price:0, gain:13, rare:1, color:"#7b2ff7", width:7,
       desc:"cần riêng của khu sự kiện, đủ sức đấu hai boss cầu vồng!"},
      {id:"event-sau", name:"Cần vảy sấu cầu vồng", price:500, gain:15, rare:1, color:"#16A34A", width:8,
       desc:"cứng như vảy cá sấu, kéo boss nhanh hơn hẳn!"},
      {id:"event-may", name:"⚙️ Cần câu máy cầu vồng", price:750, gain:16, rare:1, color:"#7b2ff7", width:8, machine:true, auto:2.6,
       desc:"máy tự quay cực mạnh, đấu boss sự kiện đỡ mỏi tay!"},
      {id:"event-rang", name:"Cần răng piranha", price:1000, gain:17, rare:1, color:"#e23b3b", width:8,
       desc:"cần mạnh nhất sự kiện, boss cầu vồng cũng phải sợ!"}
    ],
    cloud: [
      {id:"cloud-trang", name:"Cần mây trắng", price:0, gain:14, rare:1.2, color:"#57b8e8", width:7,
       desc:"cần riêng của Đảo mây, nhẹ như mây bay."},
      {id:"cloud-sao", name:"Cần sao băng", price:700, gain:15.5, rare:1.6, color:"#f2b63c", width:7,
       desc:"vút nhanh như sao băng, cá sao cũng phải dính!"},
      {id:"cloud-may", name:"⚙️ Cần câu máy chong chóng tre", price:1000, gain:16.5, rare:1.8, color:"#e60012", width:8, machine:true, auto:2.8,
       desc:"cánh quạt quay tít tự kéo cá, đấu Rồng Mây Chúa Đảo đỡ mỏi tay!"},
      {id:"cloud-rong", name:"Cần rồng mây huyền thoại", price:1400, gain:18, rare:2.4, color:"#7b2ff7", width:8,
       desc:"cần mạnh nhất game, cá phượng hoàng lửa cũng phải nể!"}
    ]
  };
  /* 4 mùa dùng chung bộ cần sự kiện cầu vồng */
  RODS_BY_MAP.xuan = RODS_BY_MAP.ha = RODS_BY_MAP.thu = RODS_BY_MAP.dong = RODS_BY_MAP.event;
  RODS_BY_MAP.song = RODS_BY_MAP.ao; RODS_BY_MAP.rung = RODS_BY_MAP.ao;
  var ownedBaits = {};
  var ownedRods = {"ao-tre":true, "sen-hong":true, "world-bien":true, "event-cauvong":true, "cloud-trang":true};
  var chosenRod = {ao:RODS_BY_MAP.ao[0], song:RODS_BY_MAP.ao[0], rung:RODS_BY_MAP.ao[0], sen:RODS_BY_MAP.sen[0], world:RODS_BY_MAP.world[0],
                   cloud:RODS_BY_MAP.cloud[0], xuan:RODS_BY_MAP.event[0], ha:RODS_BY_MAP.event[0],
                   thu:RODS_BY_MAP.event[0], dong:RODS_BY_MAP.event[0], event:RODS_BY_MAP.event[0]};
  var selected = {};
  GEAR.forEach(function(cat){ selected[cat.key] = cat.items[0]; });
  selected.rod = chosenRod.ao;

  /* ---------- Trời câu + trang phục cần thủ + gold ----------
     Cá câu được tự đổi thành gold theo điểm (độ hiếm): gold = điểm x 0,6.
     Gold mở khóa trời mưa, câu đêm và các bộ trang phục chuẩn cần thủ.
     Mỗi trời câu đổi thật tính cá: đêm cá trê/lươn/cá săn mồi ra nhiều,
     mưa cá nổi mặt nước đớp mạnh và nhanh, hoàng hôn cá hiếm ghé nhiều. */
  var WEATHERS = [
    {id:"ngay", icon:"☀️", name:"Câu ngày", tag:"🐟 cá thường · nắng đẹp", price:0,
     waitMul:1, windowMul:1, drainMul:1,
     status:"☀️ Câu ngày", hint:""},
    {id:"hoanghon", icon:"🌇", name:"Hoàng hôn", tag:"✨ cá hiếm ghé nhiều", price:0,
     waitMul:.88, windowMul:1.05, drainMul:1,
     status:"🌇 Hoàng hôn", hint:"✨ Cá hiếm +"},
    {id:"mua", icon:"🌧️", name:"Trời mưa", tag:"💦 cá nổi · đớp mạnh!", price:80,
     waitMul:.68, windowMul:.94, drainMul:1.12,
     status:"🌧️ Trời mưa", hint:"💦 Cá đớp mạnh!"},
    {id:"dem", icon:"🌙", name:"Câu đêm", tag:"🦎 trê · lươn · cá săn mồi", price:150,
     waitMul:.82, windowMul:1.14, drainMul:1.05,
     status:"🌙 Câu đêm", hint:"🦎 Trê · lươn +"}
  ];
  /* Trang phục lên đồ dần từng món: mặc định tóc gọn + áo thun + quần
     short + dép; sắm bằng gold thêm mũ, kính, vest, găng + ủng, hộp mồi,
     đồng hồ + đèn, cuối cùng bộ chuyên nghiệp lấp lánh. Bộ theo trời là
     bộ đầy đủ đổi màu. Hồ sơ cũ đã sở hữu bộ nào thì giữ nguyên bộ đó. */
  var OUTFITS = [
    {id:"co-ban", name:"Áo thun ao nhà", price:0, stage:0, perk:"💇 tóc gọn · áo thun · quần short · dép",
     vest:"#5c7a3a", vestDark:"#3e5a28", shirt:"#2b8fd6", pants:"#274b8f",
     hat:"#c9a86a", hatBrim:"#a8843f", boot:"#2e6b34", glove:"#8a5a2b", box:"#f26522", hatStyle:"wide",
     items:{}},
    {id:"mu-rong", name:"Thêm mũ rộng vành", price:40, stage:1, perk:"+ 👒 mũ rộng vành che nắng",
     vest:"#5c7a3a", vestDark:"#3e5a28", shirt:"#2b8fd6", pants:"#274b8f",
     hat:"#c9a86a", hatBrim:"#a8843f", boot:"#2e6b34", glove:"#8a5a2b", box:"#f26522", hatStyle:"wide",
     items:{hat:true}},
    {id:"kinh-mat", name:"Thêm kính cần thủ", price:90, stage:2, perk:"+ 🕶️ kính râm · 👟 giày thể thao",
     vest:"#5c7a3a", vestDark:"#3e5a28", shirt:"#35a7e8", pants:"#274b8f",
     hat:"#c9a86a", hatBrim:"#a8843f", boot:"#2e6b34", glove:"#8a5a2b", box:"#f26522", hatStyle:"wide",
     items:{hat:true, glasses:true, shoes:true}},
    {id:"ao-nha", name:"Vest nhiều túi", price:160, stage:3, perk:"+ 🧥 vest nhiều túi · quần dài",
     vest:"#5c7a3a", vestDark:"#3e5a28", shirt:"#2b8fd6", pants:"#3d5a3a",
     hat:"#c9a86a", hatBrim:"#a8843f", boot:"#2e6b34", glove:"#8a5a2b", box:"#f26522", hatStyle:"wide",
     items:{hat:true, glasses:true, shoes:true, vest:true, longPants:true}},
    {id:"gang-ung", name:"Găng tay + ủng", price:260, stage:4, perk:"+ 🧤 găng tay · 🥾 ủng cao cổ",
     vest:"#527a34", vestDark:"#38561f", shirt:"#2b8fd6", pants:"#33502e",
     hat:"#bfa05e", hatBrim:"#9c7c36", boot:"#2e6b34", glove:"#8a5a2b", box:"#f26522", hatStyle:"wide",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true}},
    {id:"hop-moi", name:"Hộp mồi đeo hông", price:400, stage:5, perk:"+ 🎒 hộp mồi · thắt lưng đồ nghề",
     vest:"#4a7030", vestDark:"#314e1c", shirt:"#35a7e8", pants:"#2e4a2a",
     hat:"#bfa05e", hatBrim:"#9c7c36", boot:"#27612c", glove:"#7a4a21", box:"#f26522", hatStyle:"wide",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true}},
    {id:"den-dongho", name:"Đồng hồ + đèn pin", price:580, stage:6, perk:"+ ⌚ đồng hồ · 🔦 đèn pin · đêm giật dễ hơn",
     vest:"#3f5a6e", vestDark:"#2a3f4f", shirt:"#2b8fd6", pants:"#27404f",
     hat:"#4a6b80", hatBrim:"#33505f", boot:"#22364f", glove:"#33505f", box:"#16a34a", hatStyle:"lamp",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true, lamp:true}},
    {id:"chuyen-nghiep", name:"Cần thủ chuyên nghiệp", price:850, stage:7, perk:"✨ bộ đồ chuyên nghiệp · 🪙 gold +15%",
     vest:"#0e7a6e", vestDark:"#095a51", shirt:"#eaf8ff", pants:"#173f3a",
     hat:"#0e7a6e", hatBrim:"#095a51", boot:"#0b3c5d", glove:"#f26522", box:"#ffd23f", hatStyle:"wide",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true, lamp:true, pro:true}},
    {id:"mua-vang", name:"Áo mưa vàng", price:300, stage:5, perk:"🌧️ bộ trời mưa · giật dễ +12%",
     vest:"#f2b63c", vestDark:"#d18d1d", shirt:"#ffd23f", pants:"#3d5a80",
     hat:"#ffd23f", hatBrim:"#e8a13c", boot:"#e60012", glove:"#d14e12", box:"#0066B3", hatStyle:"hood",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true}},
    {id:"dem-den", name:"Câu đêm đèn pin", price:500, stage:6, perk:"🌙 bộ câu đêm · cá hiếm ghé +",
     vest:"#22364f", vestDark:"#14243a", shirt:"#35507a", pants:"#1c2b3f",
     hat:"#22364f", hatBrim:"#14243a", boot:"#26221f", glove:"#ffd23f", box:"#16a34a", hatStyle:"lamp",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true, lamp:true}},
    {id:"sen-hong", name:"Cần thủ hồ sen", price:700, stage:6, perk:"🌇 bộ hồ sen · hoàng hôn cá hiếm +",
     vest:"#e04e86", vestDark:"#b83a6e", shirt:"#ffb7c9", pants:"#5c7a3a",
     hat:"#ffc2da", hatBrim:"#ff8fab", boot:"#2f9e5f", glove:"#e04e86", box:"#ffd23f", hatStyle:"sen",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true}},
    {id:"mua-xanh", name:"Áo mưa xanh lá", price:220, stage:5, perk:"🌧️ mũ trùm + áo mưa xanh + ủng cao + găng chống nước",
     vest:"#16A34A", vestDark:"#0d7031", shirt:"#2fbf5f", pants:"#33502e",
     hat:"#16A34A", hatBrim:"#0d7031", boot:"#0d7031", glove:"#ffd23f", box:"#0066B3", hatStyle:"hood",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true}},
    {id:"mua-cam", name:"Áo mưa cam FPT", price:380, stage:6, perk:"🧡 áo mưa cam nổi bật + đèn pin + hộp mồi chống nước",
     vest:"#F26522", vestDark:"#c44a12", shirt:"#ff8a3d", pants:"#27404f",
     hat:"#F26522", hatBrim:"#c44a12", boot:"#22364f", glove:"#ffd23f", box:"#16a34a", hatStyle:"hood",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true, lamp:true}},
    {id:"mua-dem", name:"Bộ mưa đêm đèn pin", price:620, stage:7, perk:"🌧️🌙 mưa đêm vẫn câu · đèn sáng · giật dễ hơn",
     vest:"#22364f", vestDark:"#14243a", shirt:"#35507a", pants:"#1c2b3f",
     hat:"#22364f", hatBrim:"#14243a", boot:"#26221f", glove:"#ffd23f", box:"#f26522", hatStyle:"lamp",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true, lamp:true, pro:true}},
    {id:"nang-vang", name:"Bộ nắng vàng rơm", price:180, stage:4, perk:"☀️ mũ rơm rộng vành + kính râm + áo thoáng mát",
     vest:"#f2c94c", vestDark:"#d18d1d", shirt:"#fff3b0", pants:"#7a9b4a",
     hat:"#e8d29a", hatBrim:"#c9a86a", boot:"#8a5a2b", glove:"#f26522", box:"#16a34a", hatStyle:"wide",
     items:{hat:true, glasses:true, vest:true, longPants:true, shoes:true}},
    {id:"nang-xanh", name:"Bộ chống nắng xanh", price:320, stage:5, perk:"☀️ mũ rộng + kính + găng tay + vest nhiều túi",
     vest:"#0ea5a4", vestDark:"#0b7a79", shirt:"#dff6ff", pants:"#33502e",
     hat:"#bdeaff", hatBrim:"#57b8e8", boot:"#2e6b34", glove:"#0ea5a4", box:"#ffd23f", hatStyle:"wide",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, shoes:true, box:true}},
    {id:"nang-song", name:"Bộ đi sông miền Tây", price:480, stage:6, perk:"🏞️ khăn rằn + mũ lá + ủng lội sông + hộp mồi",
     vest:"#8a5a2b", vestDark:"#5f3d1a", shirt:"#f2e3c9", pants:"#4a5a3a",
     hat:"#d9c28a", hatBrim:"#b39a5e", boot:"#33502e", glove:"#8a5a2b", box:"#f26522", hatStyle:"wide",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true}},
    {id:"vang-kim", name:"Cần thủ vàng kim", price:1100, stage:7, perk:"👑 bộ vàng kim · 🪙 gold +15%",
     vest:"#d99a06", vestDark:"#a87404", shirt:"#fff3b0", pants:"#7a4a21",
     hat:"#ffd23f", hatBrim:"#d99a06", boot:"#b97a06", glove:"#f26522", box:"#7b2ff7", hatStyle:"wide",
     items:{hat:true, glasses:true, vest:true, longPants:true, gloves:true, boots:true, box:true, watch:true, lamp:true, pro:true}}
  ];
  var gold = 0, goldConvertNote = "", styleNoteText = "", lastGoldGain = 0;
  var currentWeather = "ngay";
  var unlockedWeather = {ngay:true, hoanghon:true, mua:false, dem:false};
  /* Nhân vật chọn tự do: mỗi nhân vật một file ảnh riêng trong
     assets/nhan-vat/, chỉ nạp ảnh đang chọn; lưới chọn nạp lười
     khi mở tủ đồ. Trang phục gold giữ nguyên cơ chế riêng. */
  var CHARACTERS = [
    {id:"nv01", name:"Mũ xanh", file:"nv01-mu-xanh-v2.svg"},
    {id:"nv02", name:"Hoodie cam", file:"nv02-hoodie-cam-v2.svg"},
    {id:"nv03", name:"Kính mát", file:"nv03-kinh-mat-v2.svg"},
    {id:"nv04", name:"Áo xanh lá", file:"nv04-ao-xanh-la-v2.svg"},
    {id:"nv05", name:"Khăn đỏ", file:"nv05-khan-do-v2.svg"},
    {id:"nv06", name:"Mũ bucket", file:"nv06-mu-bucket-v2.svg"},
    {id:"nv07", name:"Tóc bạc", file:"nv07-toc-bac-v2.svg"},
    {id:"nv08", name:"Tóc đỏ", file:"nv08-toc-do-v2.svg"},
    {id:"nv09", name:"Áo cầu vồng", file:"nv09-ao-cau-vong-v2.svg"},
    {id:"nv10", name:"Vest nâu", file:"nv10-vest-nau-v2.svg"},
    {id:"nv11", name:"Băng đô xanh", file:"nv11-bang-do-xanh-v2.svg"},
    {id:"nv12", name:"Sơ mi xanh", file:"nv12-so-mi-xanh-v2.svg"}
  ];
  var currentCharacter = "nv01";
  function characterDef(id){
    return CHARACTERS.filter(function(c){ return c.id === (id || currentCharacter); })[0] || CHARACTERS[0];
  }
  function characterSrc(id){ return "assets/nhan-vat/" + characterDef(id).file; }
  function applyCharacter(){
    var src = characterSrc();
    var img = $("kidImg"); if (img) img.setAttribute("href", src);
    var fly = $("flyKidImg"); if (fly) fly.setAttribute("href", src);
  }
  var currentOutfit = "co-ban";
  var ownedOutfits = {"co-ban":true};
  function weatherDef(){
    return WEATHERS.filter(function(w){ return w.id === currentWeather; })[0] || WEATHERS[0];
  }
  function outfitDef(){
    return OUTFITS.filter(function(o){ return o.id === currentOutfit; })[0] || OUTFITS[0];
  }
  function outfitWindowMul(){
    if (currentOutfit === "mua-vang" && currentWeather === "mua") return 1.12;
    if ((currentOutfit === "dem-den" || currentOutfit === "den-dongho"
        || currentOutfit === "chuyen-nghiep") && currentWeather === "dem") return 1.06;
    return 1;
  }
  function outfitRareMul(){
    if (currentOutfit === "dem-den" && currentWeather === "dem") return 1.5;
    if (currentOutfit === "sen-hong" && currentWeather === "hoanghon") return 1.5;
    return 1;
  }

  /* ---------- Lưu tiến độ trên trình duyệt (không cần đăng nhập) ----------
     Mỗi tên người chơi là một hồ sơ riêng trong localStorage: điểm, cấp độ,
     số cá đã câu, bộ sưu tập, cá to nhất, map đã mở, cần đã mua, đồ câu đang
     chọn và lượt chơi. Không nhập tên thì người chơi tên là "Khách". */
  var SAVE_KEY = "ao-vuon-nha-nguoi-choi-v1";
  var playerName = "Khách";
  var bestScore = 0; /* điểm cao nhất từng đạt: mốc vinh danh không mất khi tiêu điểm */
  var mocDiemGiu = 0; /* mốc điểm độc quyền đang giữ (người đầu tiên chạm mốc) */
  var bangChungSnapshot = null; /* danh sách bảng chung gần nhất, để xét người đầu tiên */
  /* Mốc độc quyền người đầu tiên, một hệ chung: lượt mỗi 1.000 từ
     3.000 đến trần 10.000 (tiếp nối 1.000/2.000 đã có), điểm mỗi
     1.000.000 từ 2.000.000 đến trần 10.000.000.000 (tiếp nối
     1.000.000 đã có).
     null = cổng chưa trả trường mới (dùng cách xét cũ);
     mảng = mốc máy này đã được dữ liệu chung xác nhận giữ. */
  var TRAN_MOC_LUOT = 10000;
  var TRAN_MOC_DIEM = 10000000000;
  var mocDiemGiuTuMayChu = null;
  var mocLuotGiuTuMayChu = null;
  var releasedCount = 0, keptSmallCount = 0; /* cá nhỏ đã thả / đã lấy */
  var tuanKey = "", diemTuan = 0, caTuan = 0, luotTuan = 0; /* số liệu tuần */
  var questRoom = false, questRewarded = false; /* nhiệm vụ đầu */
  var pityStreaks = {}; /* lượt liên tiếp chưa gặp cá hiếm theo khu */
  var saveStore = { current: "khách", profiles: {} };
  var saveOk = true, saveReady = false;

  function nameKey(name){ return String(name || "").trim().toLowerCase() || "khách"; }
  function cleanName(name){
    var n = String(name || "").trim().replace(/\s+/g, " ").slice(0, 24);
    return n || "Khách";
  }
  function num(v){ v = Math.floor(Number(v)); return isFinite(v) && v > 0 ? v : 0; }
  function freshProfile(name){
    return { name: cleanName(name), score: 0, bestScore: 0, mocDiemGiu: 0, caught: 0, bestSize: 0, bestName: "", released: 0, keptSmall: 0,
      tuanKey: "", diemTuan: 0, caTuan: 0, luotTuan: 0, questRoom: false, questRewarded: false,
      pity: {}, counts: {}, unlockedMaps: {ao:true, song:true, rung:true, sen:false, world:false, cloud:false,
        xuan:true, ha:false, thu:false, dong:false, event:false},
      ownedRods: {"ao-tre":true, "sen-hong":true, "world-bien":true, "event-cauvong":true, "cloud-trang":true},
      chosenRodIds: {}, gearIds: {}, currentMap: "ao", plays: 0, soundOn: true,
      gold: 0, weather: "ngay",
      unlockedWeather: {ngay:true, hoanghon:true, mua:false, dem:false},
      outfit: "co-ban", ownedOutfits: {"co-ban":true}, ownedBaits: {}, character: "nv01",
      updatedAt: Date.now() };
  }
  function snapshotProfile(){
    var gearIds = {}, chosenRodIds = {};
    GEAR.forEach(function(cat){ gearIds[cat.key] = selected[cat.key].id; });
    Object.keys(RODS_BY_MAP).forEach(function(m){ chosenRodIds[m] = chosenRod[m].id; });
    return { name: playerName, score: score,
      bestScore: Math.max(num(bestScore), num(score)),
      mocDiemGiu: num(mocDiemGiu),
      tuanKey: tuanKey, diemTuan: num(diemTuan), caTuan: num(caTuan),
      luotTuan: num(luotTuan), questRoom: !!questRoom, questRewarded: !!questRewarded,
      pity: pityStreaks, caught: caught, level: level, released: releasedCount, keptSmall: keptSmallCount,
      bestSize: bestSize, bestName: bestName, counts: counts,
      unlockedMaps: unlockedMaps, ownedRods: ownedRods,
      chosenRodIds: chosenRodIds, gearIds: gearIds, currentMap: currentMap,
      plays: plays, soundOn: soundOn, gold: gold, weather: currentWeather,
      unlockedWeather: unlockedWeather, outfit: currentOutfit,
      ownedOutfits: ownedOutfits, ownedBaits: ownedBaits, character: currentCharacter,
      updatedAt: Date.now() };
  }
  var persistTimer = null;
  function persistStore(){
    if (persistTimer){ clearTimeout(persistTimer); persistTimer = null; }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveStore)); saveOk = true; }
    catch(e){ saveOk = false; }
  }
  /* Ghi localStorage gộp: nhiều lần lưu liên tiếp chỉ ghi một lần
     sau 500ms; rời trang/chuyển tab thì saveProgress(true) ghi ngay. */
  function schedulePersist(){
    if (persistTimer) return;
    persistTimer = setTimeout(function(){ persistTimer = null; persistStore(); }, 500);
  }
  function loadStore(){
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw){
        /* Sao lưu hồ sơ cũ một lần trước khi bản mới ghi thêm
           trường nhân vật, để khôi phục nếu có lỗi. Chỉ sao lưu,
           không reset/không ghi đè hồ sơ đang chơi. */
        try {
          var backupKey = SAVE_KEY + "-sao-luu-truoc-nhan-vat";
          if (!localStorage.getItem(backupKey)
              && raw.indexOf('"character"') < 0)
            localStorage.setItem(backupKey, raw);
        } catch(e){}
        var data = JSON.parse(raw);
        if (data && data.profiles && typeof data.profiles === "object"){
          saveStore = data;
          if (!saveStore.profiles[saveStore.current])
            saveStore.current = Object.keys(saveStore.profiles)[0] || "khách";
          return;
        }
      }
    } catch(e){ saveOk = false; }
    /* Lần đầu có tính năng lưu: giữ lại số lượt chơi của bản cũ cho Khách */
    var first = freshProfile("Khách");
    try { first.plays = num(localStorage.getItem("ao-vuon-nha-luot-choi")); } catch(e){}
    saveStore = { current: "khách", profiles: { "khách": first } };
    persistStore();
  }
  function saveProgress(flushNow){
    if (!saveReady) return;
    saveStore.current = nameKey(playerName);
    saveStore.profiles[saveStore.current] = snapshotProfile();
    if (flushNow === true) persistStore(); else schedulePersist();
    var note = $("saveNote");
    if (note){
      var t = new Date();
      var hh = ("0" + t.getHours()).slice(-2), mm = ("0" + t.getMinutes()).slice(-2);
      note.textContent = saveOk
        ? "✅ Đã lưu " + hh + ":" + mm
        : "⚠️ Máy này không lưu được tiến độ!";
    }
    if (!$("dashboard").hidden) renderDashboard();
    /* Mỗi lần lưu tiến độ (câu được cá, lên cấp, mua cần, đổi tên…)
       cũng ghi thành tích lên bảng xếp hạng chung. */
    queueSendStats(flushNow === true);
  }

  /* ---------- Bảng xếp hạng thành viên chung ----------
     Cổng thống kê Google Apps Script của thầy: game POST thành tích
     (mỗi máy một dòng, gửi lại thì cập nhật dòng cũ) và GET danh sách
     người chơi sắp theo điểm giảm dần. Lỗi mạng chỉ hiện thông báo nhẹ,
     game vẫn chơi bình thường. */
  var STATS_URL = "https://script.google.com/macros/s/AKfycbyMbUxiI339UMYPgmUryRBZNka1XPeNWkdI0ZZE4nLOW42Z7snd-nmnJUFlPcZebT6y/exec";
  var STATS_SECRET = "DOI_SECRET_NAY";
  /* ---------- Bộ đếm xuất bản ở phần tác giả ----------
     Số ngày tự tính từ ngày tạo 18/12/2026 theo ngày Việt Nam
     (UTC+7), ngày ra mắt tính là ngày 1. Số lượt chơi là tổng
     luotChoi của mọi người chơi trên bảng thành tích chung;
     chưa tải được thì giữ dấu … và tự thử lại, không hiện số sai. */
  var pubPlaysLoaded = false, pubPlaysLoading = false, pubPlaysRetry = 0;
  function renderPubDays(){
    var el = $("pubDays"); if (!el) return;
    var nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    var todayUtc = Date.UTC(nowVn.getUTCFullYear(),
      nowVn.getUTCMonth(), nowVn.getUTCDate());
    var days = Math.floor((todayUtc - Date.UTC(2026, 11, 18)) / 86400000) + 1;
    el.textContent = days > 0 ? days : 1;
  }
  function setPubPlays(total){
    var el = $("pubPlays");
    if (el) el.textContent = num(total).toLocaleString("vi-VN");
    pubPlaysLoaded = true;
  }
  function loadPubPlays(){
    renderPubDays();
    if (pubPlaysLoaded || pubPlaysLoading || !window.fetch) return;
    pubPlaysLoading = true;
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 15000) : null;
    fetch(STATS_URL + "?secret=" + encodeURIComponent(STATS_SECRET)
        + "&maMay=" + encodeURIComponent(layMaMay())
        + "&_=" + Date.now(),
        ctrl ? { signal: ctrl.signal } : undefined)
      .then(function(res){
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function(data){
        if (!data || !data.ok) throw new Error("Cổng thống kê trả lỗi");
        var total = 0;
        (data.nguoiChoi || []).forEach(function(p){ total += num(p.luotChoi); });
        setPubPlays(total);
        bangChungSnapshot = data.nguoiChoi || [];
        if (Array.isArray(data.mocDiemGiuCuaMay))
          mocDiemGiuTuMayChu = data.mocDiemGiuCuaMay;
        if (Array.isArray(data.mocLuotGiuCuaMay))
          mocLuotGiuTuMayChu = data.mocLuotGiuCuaMay;
        refreshHonorAndSkills(); /* có bảng chung rồi thì xét mốc độc quyền */
        capNhatKhoaTenKhach();
        ghiNhanCacMocDiem(bangChungSnapshot); /* khóa người chạm mốc đầu tiên */
      })
      .catch(function(){
        pubPlaysRetry++;
        if (pubPlaysRetry <= 3)
          setTimeout(loadPubPlays, 8000);
      })
      .then(function(){
        pubPlaysLoading = false;
        if (timer) clearTimeout(timer);
      });
  }
  var machineId = "";
  function layMaMay(){
    if (machineId) return machineId;
    var KEY = "cau-ca-ma-may";
    try {
      machineId = localStorage.getItem(KEY) || "";
      if (!machineId){
        machineId = "may-" + Date.now().toString(36) + "-"
          + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(KEY, machineId);
      }
    } catch(e){ machineId = "may-khong-luu-duoc"; }
    return machineId;
  }
  /* Khách chưa nhập tên: hiện kèm 2-3 số cuối của địa chỉ IP
     (ví dụ "Khách •••123") để phân biệt các khách với nhau trên
     bảng chung. Apps Script không lấy được IP người chơi nên game
     tự hỏi IP công khai của máy; chỉ giữ lại cụm số cuối trong
     phiên này, tuyệt đối không gửi/lưu IP đầy đủ. Người chơi đã
     nhập tên thì giữ nguyên tên, không gắn số IP. Lấy IP lỗi thì
     cứ để "Khách" như cũ, game chơi bình thường. */
  var guestIpSuffix = "", guestIpSettled = false, guestIpPromise = null;
  function tenHienThi(name){
    var n = cleanName(name);
    return n === "Khách" && guestIpSuffix ? "Khách •••" + guestIpSuffix : n;
  }
  function layHauToIpKhach(){
    if (guestIpPromise) return guestIpPromise; /* cache trong phiên, không gọi lặp */
    if (!window.fetch || !window.Promise){
      guestIpSettled = true;
      guestIpPromise = { then: function(fn){ if (fn) fn(""); return guestIpPromise; } };
      return guestIpPromise;
    }
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 3000) : null;
    guestIpPromise = fetch("https://api.ipify.org?format=json",
        ctrl ? { signal: ctrl.signal } : undefined)
      .then(function(res){
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function(data){
        var parts = String(data && data.ip || "").trim().split(".");
        var hopLe = parts.length === 4 && parts.every(function(p){
          return /^\d{1,3}$/.test(p) && Number(p) <= 255;
        });
        if (hopLe){
          var cuoi = parts[3];
          guestIpSuffix = cuoi.length < 2 ? "0" + cuoi : cuoi;
        }
        return guestIpSuffix;
      })
      .catch(function(){ return ""; })
      .then(function(suffix){
        guestIpSettled = true;
        if (timer) clearTimeout(timer);
        if (suffix && !$("dashboard").hidden) renderDashboard();
        return suffix;
      });
    return guestIpPromise;
  }
  function statsPayload(){
    ensureWeek();
    return { secret: STATS_SECRET, maMay: layMaMay(),
      ten: tenHienThi(playerName), level: level,
      diem: num(score), tongCa: num(caught), luotChoi: num(plays),
      tuan: tuanKey, diemTuan: num(diemTuan), caTuan: num(caTuan),
      luotTuan: num(luotTuan),
      diemCaoNhat: Math.max(num(bestScore), num(score)) };
  }
  var lastSentKey = "", lastSendAt = 0, sendTimer = null, retryTimer = null;
  function queueSendStats(flushNow){
    if (!saveReady || !window.fetch) return;
    var payload = statsPayload();
    /* Khách mới ghé xem, chưa chơi gì thì chưa ghi lên bảng chung
       để bảng không đầy dòng "Khách 0 điểm". */
    if (playerName === "Khách" && payload.diem === 0
        && payload.tongCa === 0 && payload.luotChoi === 0) return;
    /* Khách có thành tích: chờ lấy xong hậu tố IP (tối đa 3 giây,
       lỗi thì bỏ qua) rồi mới gửi, để tên trên bảng chung có dạng
       "Khách •••123" ngay từ lần ghi đầu tiên. */
    if (playerName === "Khách" && !guestIpSettled){
      layHauToIpKhach().then(function(){ queueSendStats(flushNow); });
      return;
    }
    var key = JSON.stringify(payload);
    if (key === lastSentKey) return; /* thành tích chưa đổi, khỏi gửi lại */
    if (sendTimer){ clearTimeout(sendTimer); sendTimer = null; }
    if (flushNow){ sendStats(payload, key); return; }
    /* Gộp các lần lưu liên tiếp và giãn cách tối thiểu 8 giây giữa hai
       lần gửi để không làm phiền cổng thống kê. */
    var wait = Math.max(900, 8000 - (Date.now() - lastSendAt));
    sendTimer = setTimeout(function(){
      sendTimer = null;
      var p = statsPayload(), k = JSON.stringify(p);
      if (k !== lastSentKey) sendStats(p, k);
    }, wait);
  }
  function sendStats(payload, key){
    lastSendAt = Date.now();
    fetch(STATS_URL, {
      method: "POST", mode: "no-cors", keepalive: true,
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(function(){
      lastSentKey = key;
      if (retryTimer){ clearTimeout(retryTimer); retryTimer = null; }
      var note = $("syncNote"), t = new Date();
      if (note) note.textContent = "🌐 Đã ghi lên bảng xếp hạng "
        + ("0" + t.getHours()).slice(-2) + ":" + ("0" + t.getMinutes()).slice(-2);
      /* Đang mở dashboard thì tải lại bảng chung cho thấy thành tích mới */
      if (!$("dashboard").hidden) loadGlobalBoard(true);
    }).catch(function(){
      var note = $("syncNote");
      if (note) note.textContent = "📡 Chưa ghi được — sẽ tự gửi lại";
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(function(){
        retryTimer = null; queueSendStats(true);
      }, 20000);
    });
  }
  var boardLoaded = false, boardLoading = false, boardReloadQueued = false;
  var boardRetryTimer = null, boardRetryCount = 0;
  function boardVisible(){
    return !$("popPlayer").hidden && !$("dashboard").hidden;
  }
  function boardMessage(text, kind, showRetry){
    var board = $("globalBoard"); board.innerHTML = "";
    var p = document.createElement("p");
    p.className = "boardMsg" + (kind ? " " + kind : "");
    p.textContent = text;
    if (showRetry){
      var btn = document.createElement("button");
      btn.className = "miniBtn"; btn.textContent = "🔄 Thử lại";
      btn.addEventListener("click", function(){
        boardRetryCount = 0; saveProgress(true); loadGlobalBoard(true);
      });
      p.appendChild(btn);
    }
    board.appendChild(p);
  }
  /* Mở/đóng thống kê: mỗi lần mở là gửi thành tích mới nhất rồi
     tải lại bảng chung ngay, không dùng bản cũ còn nằm trong pop-up. */
  function setDashboardOpen(open){
    var dash = $("dashboard"), btn = $("dashBtn");
    dash.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    btn.textContent = open ? "📊 Ẩn" : "📊 Thống kê";
    if (open){
      boardRetryCount = 0;
      renderBoardTab(); /* nhãn tuần + nhiệm vụ hiện ngay, kể cả khi bảng chưa tải */
      saveProgress(true); renderDashboard(); loadGlobalBoard();
      var card = $("popPlayer").querySelector(".popupCard");
      if (card) card.scrollTop = 0;
    }
  }
  /* Nguyễn Hồng Xuân Khôi: mốc tổng 2.000 lượt + 1.000.000 điểm
     và quà kỹ năng VIP riêng. Không ghi mục chữ vinh danh dài
     trong Thống kê — chỉ kiểm tra giá trị, đạt mốc nào thì gắn
     huy hiệu mốc đó trên áo (và thẻ nhỏ cạnh tên trên bảng).
     Trên bảng chung Khôi đang dùng tên ngắn “Xuân khôi”; nhận cả
     tên ngắn lẫn họ tên đầy đủ. Huy hiệu/quà VIP chỉ mở khi hồ sơ
     trên máy này cũng đúng của Khôi (đã có 624 lượt hoặc từng
     chạm 1.000.000 điểm), tránh bạn khác chỉ gõ trùng tên.
     Các mốc sau vẫn tiếp tục: ai tự chơi tới mỗi 1.000 lượt hoặc
     mỗi 1.000.000 điểm cũng hiện huy hiệu đúng mốc đó trên áo. */
  var TEN_VINH_DANH = "Nguyễn Hồng Xuân Khôi";
  var TEN_NGAN_VINH_DANH = "Xuân Khôi";
  var LUOT_MAY_KHOI = 624;
  function laTenVinhDanh(ten){
    var key = nameKey(cleanName(ten));
    return key === nameKey(TEN_VINH_DANH)
      || key === nameKey(TEN_NGAN_VINH_DANH);
  }
  function dungMayKhoi(){
    return laTenVinhDanh(playerName)
      && (num(typeof plays === "number" ? plays : 0) >= LUOT_MAY_KHOI
        || num(typeof score === "number" ? score : 0) >= 1000000
        || num(bestScore) >= 1000000);
  }
  var khoiVipGift = false; /* nhớ sẵn để vòng kéo cá không xử lý tên mỗi khung hình */
  function hasKhoiVipGift(){ return khoiVipGift; }
  function vipStatusNote(){ return hasKhoiVipGift() ? " · 👑 VIP sẵn sàng" : ""; }
  /* Huy hiệu/thẻ mốc điểm là ĐỘC QUYỀN người đầu tiên chạm mốc:
     mốc 1.000.000 chỉ Khôi có (người thứ hai đạt 1 triệu không
     có thẻ 1M); mốc 2.000.000, 3.000.000… ai chạm đầu tiên thì
     giữ thẻ mốc đó, người thứ hai đạt cùng mốc không có và cũng
     không làm người đầu tiên mất thẻ. Lên mốc cao hơn mà mình là
     người đầu tiên thì huy hiệu áo đổi sang mốc mới, bỏ mốc cũ;
     tiêu điểm xuống dưới mốc vẫn giữ thẻ/huy hiệu đã giữ.
     Xét "đầu tiên" bằng bảng chung: dòng đạt mốc có capNhatLanCuoi
     sớm nhất là người chạm trước; thấy rồi thì khóa lại trên máy
     này (mocDiemDauTien) để người đầu tiên chơi tiếp, cập nhật
     giờ mới, cũng không bị người thứ hai lấy mất thẻ. */
  var MOC_DIEM_DAU_TIEN_KEY = "cau-ca-moc-diem-dau-tien-v1";
  var mocDiemDauTien = (function(){
    try {
      var raw = localStorage.getItem(MOC_DIEM_DAU_TIEN_KEY);
      var data = raw ? JSON.parse(raw) : null;
      return data && typeof data === "object" ? data : {};
    } catch(e){ return {}; }
  })();
  function luuMocDiemDauTien(){
    try { localStorage.setItem(MOC_DIEM_DAU_TIEN_KEY,
      JSON.stringify(mocDiemDauTien)); } catch(e){}
  }
  function ghiNhanMocDiem(moc, p){
    if (moc < 2000000 || mocDiemDauTien[moc] || !p) return;
    mocDiemDauTien[moc] = { ten: cleanName(p.ten),
      tongCa: num(p.tongCa), luotChoi: num(p.luotChoi) };
    luuMocDiemDauTien();
  }
  function thoiGianCapNhat(p){
    var t = Date.parse(p && p.capNhatLanCuoi || "");
    return isFinite(t) ? t : Infinity;
  }
  function soSanhChamMocTruoc(a, b){
    return thoiGianCapNhat(a) - thoiGianCapNhat(b)
      || num(b.diem) - num(a.diem)
      || num(b.tongCa) - num(a.tongCa)
      || num(b.luotChoi) - num(a.luotChoi);
  }
  /* Dòng giữ thẻ của một mốc (2M trở lên) trong danh sách bảng
     chung; null nếu chưa ai đạt mốc. Đã khóa người đầu tiên thì
     trả đúng dòng của người đó kể cả khi họ đã tiêu điểm xuống
     dưới mốc; chưa khóa thì người đạt mốc cập nhật sớm nhất
     thắng và được khóa ngay. */
  function dongThangMocDiem(moc, list){
    if (!Array.isArray(list)) return null;
    var rec = mocDiemDauTien[moc];
    if (rec){
      var cungTen = list.filter(function(p){
        return nameKey(cleanName(p.ten)) === nameKey(rec.ten);
      });
      if (cungTen.length){
        var khop = cungTen.filter(function(p){
          return num(p.tongCa) >= num(rec.tongCa)
            && num(p.luotChoi) >= num(rec.luotChoi);
        }).sort(function(a, b){
          return (num(a.tongCa) - num(rec.tongCa))
              + (num(a.luotChoi) - num(rec.luotChoi))
            - ((num(b.tongCa) - num(rec.tongCa))
              + (num(b.luotChoi) - num(rec.luotChoi)))
            || soSanhChamMocTruoc(a, b);
        });
        return khop[0] || cungTen.slice().sort(soSanhChamMocTruoc)[0];
      }
    }
    var datMoc = list.filter(function(p){
      return num(p.diem) >= moc && !laTenAn(p.ten);
    });
    if (!datMoc.length) return null;
    var thang = datMoc.slice().sort(soSanhChamMocTruoc)[0];
    mocDiemDauTien[moc] = { ten: cleanName(thang.ten),
      tongCa: num(thang.tongCa), luotChoi: num(thang.luotChoi) };
    luuMocDiemDauTien();
    return thang;
  }
  function ghiNhanCacMocDiem(list){
    if (!Array.isArray(list)) return;
    if (list.some(function(p){ return Array.isArray(p.mocDiemGiu); }))
      return; /* dữ liệu chung đã ghi người đầu tiên cho từng mốc */
    /* Chỉ khóa mốc cao nhất mỗi người đang chạm tới (tối đa một
       mốc mỗi dòng), không quét cả dãy mốc. */
    var seen = {};
    list.forEach(function(p){
      var moc = Math.min(TRAN_MOC_DIEM,
        Math.floor(num(p.diem) / 1000000) * 1000000);
      if (moc >= 2000000 && !seen[moc]){
        seen[moc] = true;
        dongThangMocDiem(moc, list);
      }
    });
  }
  function laDongCuaMinh(p){
    return nameKey(cleanName(p.ten)) === nameKey(tenHienThi(playerName))
      && num(p.tongCa) <= num(typeof caught === "number" ? caught : 0)
      && num(p.luotChoi) <= num(typeof plays === "number" ? plays : 0);
  }
  function xetMocDiemDocQuyen(khoi){
    if (laTenAn(playerName)){ mocDiemGiu = 0; return; }
    if (Array.isArray(mocDiemGiuTuMayChu)){
      /* Mốc cao nhất đã xác nhận giữ; tiêu điểm không mất.
         Mốc 1.000.000 đầu dãy giữ nguyên như hiện tại. */
      mocDiemGiu = khoi ? 1000000 : 0;
      mocDiemGiuTuMayChu.forEach(function(moc){
        mocDiemGiu = Math.max(mocDiemGiu,
          Math.min(num(moc), TRAN_MOC_DIEM));
      });
      return;
    }
    if (khoi) mocDiemGiu = Math.max(mocDiemGiu, 1000000);
    var ungVien = Math.min(TRAN_MOC_DIEM,
      Math.floor(num(bestScore) / 1000000) * 1000000);
    if (ungVien > mocDiemGiu && ungVien >= 2000000
        && Array.isArray(bangChungSnapshot)){
      var rec = mocDiemDauTien[ungVien];
      var datMoc = bangChungSnapshot.filter(function(p){
        return num(p.diem) >= ungVien;
      });
      var somNhat = datMoc.slice().sort(soSanhChamMocTruoc)[0];
      var nguoiKhacDatMoc = datMoc.some(function(p){
        return !laDongCuaMinh(p);
      });
      /* Chưa ai khác đạt mốc, hoặc dòng của mình chạm mốc sớm
         nhất, hoặc đã khóa sẵn tên mình cho mốc này: mình là
         người đầu tiên. Người thứ hai chạm cùng mốc sau đó
         không lấy được thẻ này nữa. */
      if (!nguoiKhacDatMoc
          || (somNhat && laDongCuaMinh(somNhat))
          || (rec && nameKey(rec.ten) === nameKey(tenHienThi(playerName)))){
        mocDiemGiu = ungVien;
        ghiNhanMocDiem(ungVien, { ten: tenHienThi(playerName),
          tongCa: num(typeof caught === "number" ? caught : 0),
          luotChoi: num(typeof plays === "number" ? plays : 0) });
      }
    }
    /* Thẻ vừa giữ được lưu cùng lần lưu tiến độ kế tiếp (câu cá,
       rời trang…) — không lưu ngay tại đây để tránh ghi đè hồ sơ
       đang nạp dở trong applyProfile. */
  }
  function updateHonorBadge(){
    if (typeof score === "number")
      bestScore = Math.max(num(bestScore), num(score));
    khoiVipGift = dungMayKhoi();
    var khoi = khoiVipGift;
    var mocLuot = Math.min(TRAN_MOC_LUOT,
      Math.floor(num(typeof plays === "number" ? plays : 0) / 1000) * 1000);
    /* Khôi giữ CẢ HAI mốc tổng 1.000 + 2.000 lượt (không xét lượt
       cá nhân 624 của Khôi); người khác tự chơi tới mốc nào thì
       hiện mốc đó và mốc ngay trước. */
    var mocLuotAo;
    if (laTenAn(playerName)){
      mocLuotAo = [];
    } else if (Array.isArray(mocLuotGiuTuMayChu)){
      var mocLuotChung = Math.min(TRAN_MOC_LUOT,
        mocLuotGiuTuMayChu.reduce(function(max, moc){
          return Math.max(max, num(moc));
        }, 0));
      /* Hai mốc đầu dãy 1.000/2.000 giữ nguyên; từ 3.000 trở lên
         huy hiệu đổi theo mốc cao nhất đã xác nhận giữ. */
      mocLuotAo = khoi
        ? (mocLuotChung >= 3000 ? [2000, mocLuotChung] : [1000, 2000])
        : (mocLuotChung >= 3000 ? [mocLuotChung] : []);
    } else {
      mocLuotAo = khoi ? [1000, 2000]
        : mocLuot >= 2000 ? [mocLuot - 1000, mocLuot]
        : mocLuot >= 1000 ? [1000] : [];
    }
    xetMocDiemDocQuyen(khoi);
    var mocDiem = num(mocDiemGiu);

    [1, 2].forEach(function(i){
      var moc = mocLuotAo[i - 1];
      var badge = $("honorPlayBadge" + i);
      if (!badge) return;
      badge.style.display = moc ? "" : "none";
      if (!moc) return;
      var text = $("honorPlayBadge" + i + "Text");
      if (text) text.textContent = fmtSo(moc);
      var title = $("honorPlayBadge" + i + "Title");
      if (title) title.textContent = "🎮 " + fmtSo(moc) + " lượt";
    });
    var pointsBadge = $("honorPointsBadge");
    if (pointsBadge){
      pointsBadge.style.display = mocDiem >= 1000000 ? "" : "none";
      var pointsText = $("honorPointsBadgeText");
      if (pointsText && mocDiem >= 1000000)
        pointsText.textContent = mocDiem >= 1000000000
          ? fmtSo(mocDiem / 1000000000) + "B"
          : fmtSo(mocDiem / 1000000) + "M";
      var pointsTitle = $("honorPointsBadgeTitle");
      if (pointsTitle && mocDiem >= 1000000)
        pointsTitle.textContent = "Vinh danh mốc " + fmtSo(mocDiem) + " điểm";
    }
  }
  function refreshHonorAndSkills(){
    updateHonorBadge();
    if (typeof state === "string" && typeof counts === "object" && counts){
      skillRenderKey = "";
      renderSkills();
    }
  }
  /* Khách = chưa đặt tên: "Khách" hoặc "Khách •••123" (số cuối IP).
     Mọi tên khác là người chơi có tên rõ ràng. */
  function laKhach(ten){
    var n = cleanName(ten);
    return n === "Khách" || /^Khách\s*•••/.test(n);
  }
  function fmtSo(n){ return num(n).toLocaleString("vi-VN"); }
  /* ---------- Số liệu tuần (Thứ Hai–Chủ Nhật, giờ Việt Nam) ---------- */
  function weekInfo(){
    var vn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    var d = new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()));
    var dow = (d.getUTCDay() + 6) % 7; /* Thứ Hai = 0 */
    var mon = new Date(d.getTime() - dow * 86400000);
    var sun = new Date(mon.getTime() + 6 * 86400000);
    function dm(x){
      return ("0" + x.getUTCDate()).slice(-2) + "/" + ("0" + (x.getUTCMonth() + 1)).slice(-2);
    }
    return { key: mon.getUTCFullYear() + "-" + ("0" + (mon.getUTCMonth() + 1)).slice(-2)
        + "-" + ("0" + mon.getUTCDate()).slice(-2),
      label: dm(mon) + "–" + dm(sun) };
  }
  function ensureWeek(){
    var w = weekInfo();
    if (tuanKey !== w.key){
      tuanKey = w.key; diemTuan = 0; caTuan = 0; luotTuan = 0;
    }
    return w;
  }
  /* Lọc tên hiển thị trên bảng: so khớp nguyên tên sau khi bỏ
     dấu, khoảng trắng và chữ hoa/thường. */
  function laTenAn(ten){
    var k = String(ten || "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
      .toLowerCase().replace(/[^a-z0-9]/g, "");
    return k === "quanlhm" || k === "quanlhk";
  }
  /* Thẻ mốc nhỏ cạnh tên: mỗi loại chỉ hiện mốc cao nhất đạt được. */
  var MOC_DIEM_VS = [10000, 50000, 100000, 200000, 500000];
  var MOC_CA_VS = [50, 100, 200];
  var MOC_LUOT_VS = [100, 300, 500];
  /* Mốc tuần cá nhân (ai đạt cũng có, sang tuần mới tính lại):
     mốc đầu vừa sức người mới chạm trong vài lượt câu. */
  var MOC_DIEM_TUAN = [500, 2000, 5000, 10000, 25000, 50000, 100000];
  var MOC_CA_TUAN = [5, 10, 25, 50, 100];
  var MOC_LUOT_TUAN = [10, 20, 50, 100, 200];
  function mocCaoNhat(arr, val){
    var m = 0;
    arr.forEach(function(x){ if (num(val) >= x) m = x; });
    return m;
  }
  function mocKeTiep(arr, val){
    for (var i = 0; i < arr.length; i++) if (num(val) < arr[i]) return arr[i];
    return 0;
  }
  function theMocVuaSuc(p, che){
    if (!p || laTenVinhDanh(p.ten) || laTenAn(p.ten)) return [];
    che = che || {};
    var out = [], m;
    if (!che.diem){
      m = mocCaoNhat(MOC_DIEM_VS, Math.max(num(p.diemCaoNhat), num(p.diem)));
      if (m) out.push("⭐ " + fmtSo(m));
    }
    m = mocCaoNhat(MOC_CA_VS, p.tongCa);
    if (m) out.push("🐟 " + fmtSo(m));
    if (!che.luot){
      m = mocCaoNhat(MOC_LUOT_VS, p.luotChoi);
      if (m) out.push("🎮 " + fmtSo(m));
    }
    return out;
  }
  /* Thẻ mốc tuần cạnh tên trong bảng tuần: mốc cao nhất mỗi loại
     theo số liệu tuần này, tính theo công thức. */
  function theMocTuan(p){
    if (!p || laTenAn(p.ten)) return [];
    var out = [], m;
    m = mocCaoNhat(MOC_DIEM_TUAN, p.diemTuan);
    if (m) out.push("📅⭐" + fmtSo(m));
    m = mocCaoNhat(MOC_CA_TUAN, p.caTuan);
    if (m) out.push("📅🐟" + fmtSo(m));
    m = mocCaoNhat(MOC_LUOT_TUAN, p.luotTuan);
    if (m) out.push("📅🎮" + fmtSo(m));
    return out;
  }
  function vuaChamMoc(prev, now, arr){
    for (var i = 0; i < arr.length; i++)
      if (num(prev) < arr[i] && num(now) >= arr[i]) return arr[i];
    return 0;
  }
  /* ---------- Nhiệm vụ đầu: 3 bước, đủ tặng 200 gold một lần ---------- */
  function questDone(){
    return playerName !== "Khách"
      && num(typeof caught === "number" ? caught : 0) >= 5 && questRoom;
  }
  function checkQuestReward(toast){
    if (!questRewarded && questDone()){
      questRewarded = true;
      gold += 200; updateGoldUI(true);
      if (toast) showToast(["✅ 🎁 +200 🪙"], 4000);
    }
  }
  function renderQuest(){
    var box = $("questBox"); if (!box) return;
    box.innerHTML = "";
    if (questRewarded && questDone()){
      box.className = "done";
      box.textContent = "✅ 🎁 +200 🪙";
      return;
    }
    box.className = "";
    var ca = num(typeof caught === "number" ? caught : 0);
    [["👤 Nhập tên", playerName !== "Khách"],
     ["🐟 Câu 5 cá (" + Math.min(ca, 5) + "/5)", ca >= 5],
     ["👥 Vào phòng với bạn", questRoom]].forEach(function(step){
      var s = document.createElement("span");
      s.className = "questTick" + (step[1] ? " done" : "");
      s.textContent = (step[1] ? "✅ " : "⬜ ") + step[0];
      box.appendChild(s);
    });
  }
  /* ---------- Thẻ thông báo ngắn trên ao ---------- */
  var toastTimer = null, toastFadeTimer = null, welcomeShown = false;
  function hideToast(){
    var card = $("welcomeCard"); if (!card) return;
    if (toastTimer){ clearTimeout(toastTimer); toastTimer = null; }
    card.classList.add("fade");
    if (toastFadeTimer) clearTimeout(toastFadeTimer);
    toastFadeTimer = setTimeout(function(){
      card.hidden = true; card.classList.remove("fade");
    }, 650);
  }
  function showToast(lines, ms){
    var card = $("welcomeCard"); if (!card) return;
    if (toastTimer){ clearTimeout(toastTimer); toastTimer = null; }
    if (toastFadeTimer){ clearTimeout(toastFadeTimer); toastFadeTimer = null; }
    card.innerHTML = "";
    lines.forEach(function(line, i){
      var d = document.createElement("div");
      if (i > 0) d.className = "wSub";
      d.textContent = line;
      card.appendChild(d);
    });
    card.hidden = false;
    card.classList.remove("fade");
    if (!card.dataset.bound){
      card.dataset.bound = "1";
      card.addEventListener("click", hideToast);
    }
    toastTimer = setTimeout(hideToast, ms || 6000);
  }
  /* ---------- Pop-up chúc mừng chạm mốc cá nhân ----------
     Bật ngay khi chạm mốc, nhiều mốc cùng lúc gộp một pop-up,
     chạm để đóng hoặc tự mờ sau 3 giây; lớp phủ không chặn thao
     tác câu (chỉ thẻ ở giữa nhận chạm). */
  var celebrateLines = [], celebrateTimer = null, celebrateFadeTimer = null;
  function mocDocQuyenVuaCham(prev, now, step, cap){
    var moc = Math.min(cap, Math.floor(num(now) / step) * step);
    return moc > num(prev) && moc >= step ? moc : 0;
  }
  function nextGoalLine(){
    var goals = [];
    var ca = num(typeof caught === "number" ? caught : 0);
    var luot = num(typeof plays === "number" ? plays : 0);
    var best = Math.max(num(bestScore),
      num(typeof score === "number" ? score : 0));
    if (typeof LEVELS !== "undefined" && num(level) >= 1
        && level < LEVELS.length){
      var need = LEVELS[level].need, remLv = need - ca;
      if (remLv > 0) goals.push({ ratio: remLv / Math.max(1, need),
        text: "🎯 Câu " + remLv + " cá nữa lên Cấp " + (level + 1) });
    }
    var m = mocKeTiep(MOC_DIEM_VS, best);
    if (m && !laTenVinhDanh(playerName)) goals.push({
      ratio: (m - best) / m,
      text: "🎯 Còn " + fmtSo(m - best) + "⭐ nữa đạt " + fmtSo(m) });
    m = mocKeTiep(MOC_CA_VS, ca);
    if (m) goals.push({ ratio: (m - ca) / m,
      text: "🎯 Còn " + (m - ca) + " cá nữa đạt 🐟" + fmtSo(m) });
    m = mocKeTiep(MOC_LUOT_VS, luot);
    if (m && !laTenVinhDanh(playerName)) goals.push({
      ratio: (m - luot) / m,
      text: "🎯 Còn " + (m - luot) + " lượt nữa đạt 🎮" + fmtSo(m) });
    var nextLuot = Math.min(TRAN_MOC_LUOT,
      (Math.floor(luot / 1000) + 1) * 1000);
    if (nextLuot > luot) goals.push({
      ratio: (nextLuot - luot) / nextLuot,
      text: "🎯 Còn " + fmtSo(nextLuot - luot)
        + " lượt nữa đạt 🎮" + fmtSo(nextLuot) });
    var nextDiem = Math.min(TRAN_MOC_DIEM,
      (Math.floor(best / 1000000) + 1) * 1000000);
    if (nextDiem > best) goals.push({
      ratio: (nextDiem - best) / nextDiem,
      text: "🎯 Còn " + fmtSo(nextDiem - best)
        + "⭐ nữa đạt " + fmtSo(nextDiem) });
    goals.sort(function(a, b){ return a.ratio - b.ratio; });
    return goals.length ? goals[0].text : "";
  }
  function nextWeeklyGoalLine(){
    ensureWeek();
    var goals = [], m;
    m = mocKeTiep(MOC_DIEM_TUAN, diemTuan);
    if (m) goals.push({ ratio: (m - diemTuan) / m,
      text: "🎯 Còn " + fmtSo(m - diemTuan)
        + "⭐ nữa đạt " + fmtSo(m) + " tuần này" });
    m = mocKeTiep(MOC_CA_TUAN, caTuan);
    if (m) goals.push({ ratio: (m - caTuan) / m,
      text: "🎯 Còn " + (m - caTuan)
        + " cá nữa đạt 🐟" + fmtSo(m) + " tuần này" });
    m = mocKeTiep(MOC_LUOT_TUAN, luotTuan);
    if (m) goals.push({ ratio: (m - luotTuan) / m,
      text: "🎯 Còn " + (m - luotTuan)
        + " lượt nữa đạt 🎮" + fmtSo(m) + " tuần này" });
    goals.sort(function(a, b){ return a.ratio - b.ratio; });
    return goals.length ? goals[0].text : "";
  }
  function hideCelebrate(){
    var box = $("celebrate"); if (!box) return;
    if (celebrateTimer){ clearTimeout(celebrateTimer); celebrateTimer = null; }
    box.classList.add("fade");
    if (celebrateFadeTimer) clearTimeout(celebrateFadeTimer);
    celebrateFadeTimer = setTimeout(function(){
      box.hidden = true; box.classList.remove("fade");
      celebrateLines = [];
    }, 450);
  }
  function celebrate(lines){
    var box = $("celebrate"); if (!box) return;
    var added = false;
    (lines || []).forEach(function(line){
      if (line && celebrateLines.indexOf(line) < 0){
        celebrateLines.push(line); added = true;
      }
    });
    if (!added && !box.hidden) return;
    if (!celebrateLines.length) return;
    var weekly = celebrateLines.some(function(l){
      return l.indexOf("📅") === 0;
    });
    var goal = weekly ? nextWeeklyGoalLine() : nextGoalLine();
    box.innerHTML = "";
    var card = document.createElement("div");
    card.className = "celebrateCard";
    var title = document.createElement("div");
    title.className = "celebrateTitle";
    title.textContent = "🎉 Chúc mừng!";
    card.appendChild(title);
    celebrateLines.forEach(function(line){
      var d = document.createElement("div");
      d.textContent = line;
      card.appendChild(d);
    });
    if (goal){
      var g = document.createElement("div");
      g.className = "celebrateGoal";
      g.textContent = goal;
      card.appendChild(g);
    }
    box.appendChild(card);
    box.hidden = false;
    box.classList.remove("fade");
    if (!box.dataset.bound){
      box.dataset.bound = "1";
      box.addEventListener("click", hideCelebrate);
    }
    if (celebrateTimer) clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(hideCelebrate, 3000);
  }
  function myWeeklyInfo(){
    if (!Array.isArray(bangChungSnapshot)) return null;
    ensureWeek();
    var guest = playerName === "Khách";
    var rows = bangChungSnapshot.filter(function(p){
      return !laTenAn(p.ten) && String(p.tuan || "") === tuanKey
        && laKhach(p.ten) === guest;
    }).sort(function(a, b){
      return num(b.diemTuan) - num(a.diemTuan)
        || num(b.caTuan) - num(a.caTuan) || num(b.luotTuan) - num(a.luotTuan);
    });
    for (var i = 0; i < rows.length; i++){
      var p = rows[i];
      if (cleanName(p.ten) === tenHienThi(playerName)
          && num(p.tongCa) <= num(typeof caught === "number" ? caught : 0)
          && num(p.luotChoi) <= num(typeof plays === "number" ? plays : 0)){
        if (i === 0) return { rank: 1, diff: 0 };
        var mine = Math.max(num(p.diemTuan), num(diemTuan));
        return { rank: i + 1,
          diff: Math.max(1, num(rows[i - 1].diemTuan) - mine + 1) };
      }
    }
    return null;
  }
  /* Thẻ chào một lần mỗi phiên: tên + 1–2 ý gần nhất. */
  function showWelcome(force){
    if (welcomeShown || !saveReady) return;
    if (!force){
      var pops = document.querySelectorAll(".popup");
      for (var i = 0; i < pops.length; i++)
        if (!pops[i].hidden) return; /* chờ lần thả câu đầu */
    }
    welcomeShown = true;
    var w = ensureWeek();
    var ca = num(typeof caught === "number" ? caught : 0);
    var luot = num(typeof plays === "number" ? plays : 0);
    var named = playerName !== "Khách";
    var greeting = named
      ? "👋 Chào" + (ca > 0 || luot > 0 ? " lại " : " ") + playerName + "!"
      : "👋 Chào bạn!";
    var goals = [];
    if (level < LEVELS.length){
      var need = LEVELS[level].need, remLv = need - ca;
      if (remLv > 0) goals.push({ ratio: remLv / Math.max(1, need - LEVELS[level - 1].need),
        text: "🎯 Câu " + remLv + " cá nữa lên Cấp " + (level + 1) });
    }
    var best = Math.max(num(bestScore), num(typeof score === "number" ? score : 0));
    var mDiem = mocKeTiep(MOC_DIEM_VS, best);
    if (mDiem && !laTenVinhDanh(playerName) && !laTenAn(playerName))
      goals.push({ ratio: (mDiem - best) / mDiem,
        text: "🎯 Còn " + fmtSo(mDiem - best) + "⭐ nữa đạt " + fmtSo(mDiem) });
    var mCa = mocKeTiep(MOC_CA_VS, ca);
    if (mCa) goals.push({ ratio: (mCa - ca) / mCa,
      text: "🎯 Còn " + (mCa - ca) + " cá nữa đạt 🐟" + mCa });
    var mLuot = mocKeTiep(MOC_LUOT_VS, luot);
    if (mLuot) goals.push({ ratio: (mLuot - luot) / mLuot,
      text: "🎯 Còn " + (mLuot - luot) + " lượt nữa đạt 🎮" + mLuot });
    var wk = laTenAn(playerName) ? null : myWeeklyInfo();
    if (wk && wk.rank > 1)
      goals.push({ ratio: wk.diff / Math.max(1, num(diemTuan) + wk.diff),
        text: "📅 Còn " + fmtSo(wk.diff) + " ⭐ nữa qua bạn trên" });
    goals.sort(function(a, b){ return a.ratio - b.ratio; });
    var seasonNames = { xuan: "Hội xuân", ha: "Hội cầu vồng",
      thu: "Hội lá vàng", dong: "Hội mùa đông" };
    var season = "";
    ["dong", "thu", "ha", "xuan"].forEach(function(m){
      if (!season && mapUnlocked(m))
        season = MAPS[m].icon + " " + seasonNames[m]
          + " · 👑 " + fmtSo(SEASON_REWARD[m]) + "⭐";
    });
    var items = [];
    if (!questDone()){
      var parts = [];
      if (!named) parts.push("👤 Nhập tên");
      if (ca < 5) parts.push("🐟 Câu 5 cá (" + ca + "/5)");
      if (!questRoom && parts.length < 2) parts.push("👥 Vào phòng với bạn");
      items.push(parts.join(" · "));
      items.push(goals.length ? goals[0].text : season);
    } else {
      items.push("📅 Tuần " + w.label);
      items.push(goals.length ? goals[0].text : season);
    }
    var lines = [greeting, items.filter(Boolean).join(" · ")];
    var eventLine = weekendEventLine();
    if (eventLine) lines.push(eventLine);
    showToast(lines, eventLine ? 7000 : 6000);
  }
  /* Thẻ mốc lượt cạnh tên: Khôi giữ cả hai mốc TỔNG 1.000 và
     2.000 lượt của game (lượt cá nhân của Khôi là 624 nên không
     xét theo dòng) — gắn lại đủ hai thẻ nhỏ, không chữ dài.
     Người khác tự chơi tới mỗi 1.000 lượt thì có thẻ mốc đó. */
  function theMocLuot(p){
    if (laTenAn(p.ten)) return [];
    var mocChung = Array.isArray(p.mocLuotGiu)
      ? Math.min(TRAN_MOC_LUOT, p.mocLuotGiu.reduce(function(max, moc){
          return Math.max(max, num(moc));
        }, 0))
      : 0;
    if (laTenVinhDanh(p.ten)){
      /* Hai mốc đầu dãy giữ nguyên, không xét lại; mốc từ 3.000
         trở lên hiện thêm mốc cao nhất đã xác nhận giữ. */
      var the = ["🎮 " + fmtSo(1000) + " lượt",
                 "🎮 " + fmtSo(2000) + " lượt"];
      if (mocChung >= 3000)
        the.push("🎮 " + fmtSo(mocChung) + " lượt");
      return the;
    }
    if (Array.isArray(p.mocLuotGiu))
      return mocChung >= 3000
        ? ["🎮 " + fmtSo(mocChung) + " lượt"] : [];
    var n = num(p.luotChoi);
    if (n < 1000) return [];
    return ["🎮 " + fmtSo(Math.min(TRAN_MOC_LUOT,
      Math.floor(n / 1000) * 1000)) + " lượt"];
  }
  /* Khách đủ điểm vào Top 10 (từ điểm hạng 10 bảng có tên trở
     lên, theo bảng chung thật) thì phải nhập tên mới câu tiếp.
     Chưa tải được bảng chung thì chưa khóa. */
  function diemVaoTop10(){
    if (!Array.isArray(bangChungSnapshot)) return null;
    var coTen = bangChungSnapshot.filter(function(p){
      return !laKhach(p.ten) && !laTenAn(p.ten);
    })
      .sort(function(a, b){ return num(b.diem) - num(a.diem); });
    if (coTen.length < 10) return 1;
    return Math.max(1, num(coTen[9].diem));
  }
  function khachBiKhoaTen(){
    if (playerName !== "Khách" || num(score) <= 0) return false;
    var moc = diemVaoTop10();
    return moc !== null && num(score) >= moc;
  }
  var khoaTenDangHien = false;
  function capNhatKhoaTenKhach(){
    var khoa = khachBiKhoaTen();
    if (typeof btn !== "undefined" && btn && typeof state !== "undefined"){
      if (khoa && state === "idle"){
        btn.disabled = false;
        btn.className = "nameLocked";
        btn.textContent = "👤 Nhập tên để câu tiếp";
        setStatus("🏆 Top 10 · 👤 Nhập tên");
        hint.textContent = "";
      } else if (!khoa && khoaTenDangHien && state === "idle"){
        btn.disabled = false;
        btn.className = "";
        btn.textContent = "🎣 Thả câu!";
      }
    }
    khoaTenDangHien = khoa;
    return khoa;
  }
  function moNhapTenKhach(){
    capNhatKhoaTenKhach();
    openPopup("popPlayer");
    setDashboardOpen(false);
    setTimeout(function(){
      var input = $("playerName");
      if (input){ input.focus(); input.select(); }
    }, 60);
  }
  /* Thẻ mốc điểm trên bảng chung: chỉ người đầu tiên chạm mốc
     mới có thẻ. Mốc 1.000.000 chỉ dòng của Khôi (Khôi lên mốc
     cao hơn mà không phải người đầu tiên ở mốc đó thì vẫn giữ
     thẻ 1M). Từ 2.000.000 trở lên thẻ thuộc về dongThangMocDiem:
     người thứ hai chạm cùng mốc không có thẻ, người đầu tiên
     không mất thẻ — kể cả khi đã tiêu điểm xuống dưới mốc. */
  function mocDiemChoi(p, list){
    if (!p || !Array.isArray(list) || laTenAn(p.ten)) return "";
    if (Array.isArray(p.mocDiemGiu)){
      var mocChung = Math.min(TRAN_MOC_DIEM,
        p.mocDiemGiu.reduce(function(max, moc){
          return Math.max(max, num(moc));
        }, 0));
      if (mocChung >= 2000000)
        return "⭐ " + fmtSo(mocChung) + " điểm";
      /* Mốc đầu dãy 1.000.000 giữ nguyên, tiêu điểm không mất */
      if (laTenVinhDanh(p.ten))
        return "⭐ " + fmtSo(1000000) + " điểm";
      return "";
    }
    /* Ứng viên: mốc đã khóa trước đây + mốc cao nhất dòng này
       đang chạm tới — tính theo công thức, không quét dãy mốc. */
    var mocs = {}, moc;
    Object.keys(mocDiemDauTien).forEach(function(k){
      moc = num(k);
      if (moc >= 2000000) mocs[moc] = true;
    });
    moc = Math.min(TRAN_MOC_DIEM,
      Math.floor(num(p.diem) / 1000000) * 1000000);
    if (moc >= 2000000) mocs[moc] = true;
    var ds = Object.keys(mocs).map(Number)
      .sort(function(a, b){ return b - a; });
    for (var i = 0; i < ds.length; i++)
      if (dongThangMocDiem(ds[i], list) === p)
        return "⭐ " + fmtSo(ds[i]) + " điểm";
    if (laTenVinhDanh(p.ten))
      return "⭐ " + fmtSo(1000000) + " điểm";
    return "";
  }
  var boardCache = null, boardCacheAt = 0, boardTab = "week";
  function renderGlobalBoard(list, total){
    bangChungSnapshot = list;
    boardCache = list; boardCacheAt = Date.now();
    refreshHonorAndSkills(); /* xét huy hiệu áo với bảng mới nhất */
    capNhatKhoaTenKhach();
    ghiNhanCacMocDiem(list); /* khóa người chạm mốc điểm đầu tiên */
    /* Tổng toàn hệ thống tính từ chính dữ liệu bảng xếp hạng trả về */
    var totalPlays = 0, totalFish = 0;
    list.forEach(function(p){ totalPlays += num(p.luotChoi); totalFish += num(p.tongCa); });
    setPubPlays(totalPlays); /* bộ đếm ở phần tác giả dùng chung số này */
    var sum = $("globalSummary"); sum.innerHTML = "";
    [["👥", num(total), "Người chơi"], ["🎮", totalPlays, "Tổng lượt chơi"],
     ["🐟", totalFish, "Tổng cá đã câu"]].forEach(function(pair){
      var chip = document.createElement("span"); chip.className = "chip";
      chip.title = pair[2];
      chip.setAttribute("aria-label", pair[2] + ": " + fmtSo(pair[1]));
      chip.textContent = pair[0] + " ";
      var b = document.createElement("b"); b.textContent = fmtSo(pair[1]);
      chip.appendChild(b); sum.appendChild(chip);
    });
    renderBoardTab();
  }
  /* Danh sách bạn bè do phòng chơi lưu trên máy; đọc nhẹ tại đây
     để bảng bạn bè chạy mà không cần nạp module phòng. */
  function loadFriendNames(){
    try {
      var list = JSON.parse(localStorage.getItem("ao-ban-be-v1") || "[]");
      if (!Array.isArray(list)) return [];
      var seen = {}, out = [];
      list.forEach(function(f){
        var name = cleanName(f && f.name);
        var key = nameKey(name);
        if (!f || !f.name || seen[key] || laTenAn(name)
            || key === nameKey(playerName)
            || key === nameKey(tenHienThi(playerName))) return;
        seen[key] = true;
        out.push(name);
      });
      return out;
    } catch(e){ return []; }
  }
  function friendBoardRows(list){
    ensureWeek();
    var visible = (list || []).filter(function(p){ return !laTenAn(p.ten); });
    function bestRowFor(name){
      var key = nameKey(name), best = null, bestScore = -1;
      visible.forEach(function(p){
        if (nameKey(cleanName(p.ten)) !== key) return;
        var score = (String(p.tuan || "") === tuanKey ? 1e12 : 0)
          + num(p.diemTuan) * 1e6 + num(p.diem);
        if (score > bestScore){ best = p; bestScore = score; }
      });
      return best;
    }
    function rowFor(name, isMe){
      var src = bestRowFor(name);
      var thisWeek = src && String(src.tuan || "") === tuanKey;
      return {
        _me: !!isMe, _src: src || null, ten: cleanName(name),
        level: src ? num(src.level) : (isMe ? level : 1),
        diem: isMe ? num(typeof score === "number" ? score : 0)
          : src ? num(src.diem) : 0,
        tongCa: isMe ? num(typeof caught === "number" ? caught : 0)
          : src ? num(src.tongCa) : 0,
        luotChoi: isMe ? num(typeof plays === "number" ? plays : 0)
          : src ? num(src.luotChoi) : 0,
        tuan: tuanKey,
        diemTuan: isMe ? num(diemTuan) : thisWeek ? num(src.diemTuan) : 0,
        caTuan: isMe ? num(caTuan) : thisWeek ? num(src.caTuan) : 0,
        luotTuan: isMe ? num(luotTuan) : thisWeek ? num(src.luotTuan) : 0,
        diemCaoNhat: isMe
          ? Math.max(num(bestScore), num(typeof score === "number" ? score : 0),
              src ? num(src.diemCaoNhat) : 0)
          : src ? Math.max(num(src.diemCaoNhat), num(src.diem)) : 0
      };
    }
    var rows = [];
    if (!laTenAn(playerName)) rows.push(rowFor(tenHienThi(playerName), true));
    loadFriendNames().forEach(function(name){ rows.push(rowFor(name, false)); });
    rows.sort(function(a, b){
      return num(b.diemTuan) - num(a.diemTuan)
        || num(b.caTuan) - num(a.caTuan)
        || num(b.luotTuan) - num(a.luotTuan)
        || String(a.ten).localeCompare(String(b.ten), "vi");
    });
    return rows;
  }
  function renderBoardTab(){
    var friends = boardTab === "friends";
    var week = boardTab !== "all"; /* bạn bè xếp theo điểm tuần */
    var tabWeek = $("tabWeek"), tabAll = $("tabAll"),
        tabFriends = $("tabFriends"), range = $("weekRange");
    if (tabWeek){ tabWeek.classList.toggle("on", boardTab === "week");
      tabWeek.setAttribute("aria-selected", boardTab === "week" ? "true" : "false"); }
    if (tabAll){ tabAll.classList.toggle("on", boardTab === "all");
      tabAll.setAttribute("aria-selected", boardTab === "all" ? "true" : "false"); }
    if (tabFriends){ tabFriends.classList.toggle("on", friends);
      tabFriends.setAttribute("aria-selected", friends ? "true" : "false"); }
    var w = ensureWeek();
    if (range) range.textContent = week ? w.label : "";
    renderQuest();
    var board = $("globalBoard");
    if (!board || (!boardCache && !friends)) return;
    var list = boardCache || [];
    list.forEach(function(p){ delete p._me; });
    /* Lọc tên hiển thị; tổng toàn hệ thống ở trên vẫn giữ số thật.
       Không gộp theo tên: mỗi dòng trong database là một dòng riêng. */
    var visible = list.filter(function(p){ return !laTenAn(p.ten); });
    var rows, waiting = false;
    if (friends){
      rows = friendBoardRows(list);
    } else if (week){
      var hasWeekField = visible.some(function(p){ return !!p.tuan; });
      waiting = !hasWeekField;
      rows = visible.filter(function(p){ return String(p.tuan || "") === tuanKey; });
      if (!laTenAn(playerName)){
        var mine = null;
        rows.forEach(function(p){
          if (cleanName(p.ten) === tenHienThi(playerName)
              && num(p.tongCa) <= num(typeof caught === "number" ? caught : 0)
              && num(p.luotChoi) <= num(typeof plays === "number" ? plays : 0)
              && (!mine || num(p.diemTuan) > num(mine.diemTuan))) mine = p;
        });
        if (mine){
          mine._me = true;
          mine.diemTuan = Math.max(num(mine.diemTuan), num(diemTuan));
          mine.caTuan = Math.max(num(mine.caTuan), num(caTuan));
          mine.luotTuan = Math.max(num(mine.luotTuan), num(luotTuan));
          mine.diemCaoNhat = Math.max(num(mine.diemCaoNhat), num(mine.diem),
            num(bestScore), num(typeof score === "number" ? score : 0));
        } else if (num(diemTuan) > 0 || num(caTuan) > 0 || num(luotTuan) > 0
            || num(typeof caught === "number" ? caught : 0) > 0
            || num(typeof plays === "number" ? plays : 0) > 0){
          /* Dòng của chính mình từ số tuần trên máy */
          rows.push({ _me: true, ten: tenHienThi(playerName), level: level,
            diem: num(typeof score === "number" ? score : 0),
            tongCa: num(typeof caught === "number" ? caught : 0),
            luotChoi: num(typeof plays === "number" ? plays : 0),
            tuan: tuanKey, diemTuan: num(diemTuan), caTuan: num(caTuan),
            luotTuan: num(luotTuan),
            diemCaoNhat: Math.max(num(bestScore),
              num(typeof score === "number" ? score : 0)) });
        }
      }
      rows.sort(function(a, b){
        return num(b.diemTuan) - num(a.diemTuan)
          || num(b.caTuan) - num(a.caTuan)
          || num(b.luotTuan) - num(a.luotTuan);
      });
    } else {
      rows = visible.slice().sort(function(a, b){
        return num(b.diem) - num(a.diem)
          || num(b.tongCa) - num(a.tongCa)
          || num(b.luotChoi) - num(a.luotChoi);
      });
    }
    var coTen = rows.filter(function(p){ return !laKhach(p.ten); });
    var khach = rows.filter(function(p){ return laKhach(p.ten); });
    function isMeRow(p){
      if (week) return !!p._me;
      return cleanName(p.ten) === tenHienThi(playerName)
        && num(p.diem) === num(typeof score === "number" ? score : 0)
        && num(p.tongCa) === num(typeof caught === "number" ? caught : 0);
    }
    /* Hạng của mình + còn bao nhiêu điểm nữa qua bạn ngay trên */
    var myRank = $("myRank");
    if (myRank){
      var myGroup = friends ? rows
        : playerName === "Khách" ? khach : coTen;
      var myIdx = -1;
      myGroup.forEach(function(p, i){ if (myIdx < 0 && isMeRow(p)) myIdx = i; });
      var rankIcon = friends ? "👥" : week ? "📅" : "🏆";
      if (myIdx < 0) myRank.textContent = "";
      else if (myIdx === 0)
        myRank.textContent = rankIcon + " #1 👑";
      else {
        var metric = week ? "diemTuan" : "diem";
        var diff = Math.max(1,
          num(myGroup[myIdx - 1][metric]) - num(myGroup[myIdx][metric]) + 1);
        myRank.textContent = rankIcon + " #" + (myIdx + 1)
          + " · còn " + fmtSo(diff) + " ⭐ qua bạn trên";
      }
    }
    board.innerHTML = "";
    if (week && waiting){
      var waitMsg = document.createElement("p");
      waitMsg.className = "boardMsg";
      waitMsg.textContent = "⏳ Chờ cập nhật";
      board.appendChild(waitMsg);
    }
    var medals = ["🥇", "🥈", "🥉"], meMarked = false;
    function renderBang(title, bangRows, guest, topN){
      var section = document.createElement("section");
      section.className = "boardSection" + (guest ? " guest" : "");
      var h = document.createElement("h3"); h.className = "boardTitle";
      h.textContent = topN ? title + " · Top " + topN : title;
      section.appendChild(h);
      if (!bangRows.length){
        var empty = document.createElement("p"); empty.className = "boardMsg";
        empty.textContent = "—";
        section.appendChild(empty);
      } else {
        var wrap = document.createElement("div"); wrap.className = "boardList";
        bangRows.forEach(function(p, idx){
          var isMe = !meMarked && isMeRow(p);
          if (isMe) meMarked = true;
          var row = document.createElement("div");
          row.className = "boardRow" + (isMe ? " me" : "");
          if (topN && idx >= topN) row.hidden = true; /* ngoài Top: bấm Hiện thêm mới thấy */
          var rank = document.createElement("span"); rank.className = "rank";
          rank.textContent = medals[idx] || ("#" + (idx + 1));
          row.appendChild(rank);
          var who = document.createElement("div"); who.className = "who";
          var nm = document.createElement("div"); nm.className = "bName";
          var nmText = document.createElement("span");
          nmText.textContent = cleanName(p.ten);
          nm.appendChild(nmText);
          if (isMe){
            var badge = document.createElement("span"); badge.className = "pBadge";
            badge.textContent = "BẠN"; nm.appendChild(badge);
          }
          var theLuot = theMocLuot(p._src || p);
          theLuot.forEach(function(moc){
            var mocBadge = document.createElement("span");
            mocBadge.className = "pBadge";
            mocBadge.textContent = moc; nm.appendChild(mocBadge);
          });
          var mocDiem = mocDiemChoi(p._src || p, list);
          if (mocDiem){
            var mocDiemBadge = document.createElement("span");
            mocDiemBadge.className = "pBadge points";
            mocDiemBadge.textContent = mocDiem; nm.appendChild(mocDiemBadge);
          }
          if (week) theMocTuan(p).forEach(function(moc){
            var weekBadge = document.createElement("span");
            weekBadge.className = "pBadge week";
            weekBadge.textContent = moc; nm.appendChild(weekBadge);
          });
          theMocVuaSuc(p, { diem: !!mocDiem,
            luot: theLuot.length > 0 }).forEach(function(moc){
            var softBadge = document.createElement("span");
            softBadge.className = "pBadge soft";
            softBadge.textContent = moc; nm.appendChild(softBadge);
          });
          who.appendChild(nm);
          var stats = document.createElement("p"); stats.className = "bStats";
          var lv = Math.min(LEVELS.length, Math.max(1, num(p.level)));
          stats.textContent = week
            ? "🏅 " + lv + " · 🐟 " + fmtSo(p.caTuan)
              + " · 🎮 " + fmtSo(p.luotTuan) + " lượt"
            : "🏅 " + lv + " · 🐟 " + fmtSo(p.tongCa)
              + " · 🎮 " + fmtSo(p.luotChoi) + " lượt";
          who.appendChild(stats);
          row.appendChild(who);
          var sc = document.createElement("span"); sc.className = "bScore";
          sc.textContent = "⭐ " + fmtSo(week ? p.diemTuan : p.diem);
          row.appendChild(sc);
          wrap.appendChild(row);
        });
        section.appendChild(wrap);
        if (topN && bangRows.length > topN){
          /* Mặc định chỉ Top; bấm Hiện thêm mới mở phần còn lại */
          var moreBtn = document.createElement("button");
          moreBtn.type = "button";
          moreBtn.className = "miniBtn boardMoreBtn";
          moreBtn.setAttribute("aria-expanded", "false");
          var moreLabel = "Hiện thêm +" + fmtSo(bangRows.length - topN) + " 👥";
          moreBtn.textContent = moreLabel;
          moreBtn.addEventListener("click", function(){
            var open = moreBtn.getAttribute("aria-expanded") !== "true";
            moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
            moreBtn.textContent = open ? "Thu gọn" : moreLabel;
            wrap.querySelectorAll(".boardRow").forEach(function(r, i){
              if (i >= topN) r.hidden = !open;
            });
          });
          section.appendChild(moreBtn);
        }
      }
      board.appendChild(section);
    }
    if (friends){
      if (!loadFriendNames().length){
        var friendMsg = document.createElement("p");
        friendMsg.className = "boardMsg";
        friendMsg.textContent = "👥 Kết bạn trong phòng nhé";
        board.appendChild(friendMsg);
      }
      renderBang("👥 Bạn bè", rows, false, 0);
    } else {
      renderBang("👤 Người chơi có tên", coTen, false, 10);
      renderBang("👋 Khách chưa đặt tên", khach, true, 5);
    }
  }
  function loadGlobalBoard(force){
    /* Bảng vừa tải trong 30 giây thì dùng lại, không tải lặp */
    if (!force && boardCache && Date.now() - boardCacheAt < 30000){
      renderBoardTab(); return;
    }
    if (!window.fetch){
      if (boardTab === "friends") renderBoardTab();
      else boardMessage("📡 Chưa tải được", "error", false);
      return;
    }
    if (boardLoading){ boardReloadQueued = true; return; }
    if (boardRetryTimer){ clearTimeout(boardRetryTimer); boardRetryTimer = null; }
    boardLoading = true;
    if (!boardLoaded && boardTab !== "friends")
      boardMessage("⏳ Đang tải…", "loading", false);
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 15000) : null;
    /* Thêm mốc thời gian để không bị trả bản bảng cũ trong bộ nhớ đệm */
    fetch(STATS_URL + "?secret=" + encodeURIComponent(STATS_SECRET)
        + "&maMay=" + encodeURIComponent(layMaMay())
        + "&_=" + Date.now(),
        ctrl ? { signal: ctrl.signal } : undefined)
      .then(function(res){
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function(data){
        if (!data || !data.ok) throw new Error("Cổng thống kê trả lỗi");
        boardLoaded = true; boardRetryCount = 0;
        if (Array.isArray(data.mocDiemGiuCuaMay))
          mocDiemGiuTuMayChu = data.mocDiemGiuCuaMay;
        if (Array.isArray(data.mocLuotGiuCuaMay))
          mocLuotGiuTuMayChu = data.mocLuotGiuCuaMay;
        renderGlobalBoard(data.nguoiChoi || [],
          data.tongSoNguoiChoi != null ? data.tongSoNguoiChoi
            : (data.nguoiChoi || []).length);
      })
      .catch(function(){
        boardRetryCount++;
        if (!boardLoaded && boardTab === "friends") renderBoardTab();
        else if (!boardLoaded) boardMessage("📡 Chưa tải được", "error", true);
        /* Tự thử lại khi pop-up còn mở; đóng pop-up thì lần mở sau tự tải lại */
        if (boardRetryCount <= 8 && boardVisible()){
          boardRetryTimer = setTimeout(function(){
            boardRetryTimer = null;
            if (boardVisible()) loadGlobalBoard(true);
          }, 6000);
        }
      })
      .then(function(){
        boardLoading = false;
        if (timer) clearTimeout(timer);
        if (boardReloadQueued){
          boardReloadQueued = false;
          if (!$("dashboard").hidden) loadGlobalBoard(true);
        }
      });
  }
  function applyProfile(p){
    playerName = cleanName(p.name); capNhatTheTen();
    score = num(p.score);
    bestScore = Math.max(num(p.bestScore), score);
    mocDiemGiu = num(p.mocDiemGiu);
    tuanKey = String(p.tuanKey || "");
    diemTuan = num(p.diemTuan); caTuan = num(p.caTuan); luotTuan = num(p.luotTuan);
    questRoom = !!p.questRoom; questRewarded = !!p.questRewarded;
    pityStreaks = {};
    if (p.pity && typeof p.pity === "object")
      Object.keys(p.pity).forEach(function(m){ pityStreaks[m] = num(p.pity[m]); });
    ensureWeek(); /* sang tuần mới: số liệu tuần về 0 */
    caught = num(p.caught);
    releasedCount = num(p.released); keptSmallCount = num(p.keptSmall);
    bestSize = num(p.bestSize); bestName = String(p.bestName || "");
    plays = num(p.plays);
    counts = {};
    FISH.forEach(function(f){ counts[f.id] = p.counts ? num(p.counts[f.id]) : 0; });
    unlockedMaps = {ao:true, song:true, rung:true, sen:false, world:false, cloud:false,
                    xuan:true, ha:false, thu:false, dong:false, event:false};
    if (p.unlockedMaps) Object.keys(unlockedMaps).forEach(function(m){
      if (p.unlockedMaps[m]) unlockedMaps[m] = true;
    });
    /* Quy đổi tiến độ cũ sang thang 4 cấp: điểm/cá/cần giữ nguyên;
       map đã mở (kể cả mua bằng điểm ngày xưa) vẫn mở mãi và nâng cấp tối thiểu
       tương ứng; khu sự kiện cầu vồng cũ nay là Hội cầu vồng mùa hạ. */
    if (p.unlockedMaps && p.unlockedMaps.event) unlockedMaps.ha = true;
    level = levelFor(caught);
    if (unlockedMaps.world) level = Math.max(level, 3);
    else if (unlockedMaps.sen) level = Math.max(level, 2);
    Object.keys(MAP_REQ).forEach(function(m){
      if (level >= MAP_REQ[m]) unlockedMaps[m] = true;
    });
    ownedRods = {"ao-tre":true, "sen-hong":true, "world-bien":true, "event-cauvong":true, "cloud-trang":true};
    if (p.ownedRods) Object.keys(p.ownedRods).forEach(function(id){
      if (p.ownedRods[id]) ownedRods[id] = true;
    });
    Object.keys(RODS_BY_MAP).forEach(function(m){
      var want = p.chosenRodIds && p.chosenRodIds[m];
      var rod = RODS_BY_MAP[m].filter(function(r){ return r.id === want && ownedRods[r.id]; })[0];
      chosenRod[m] = rod || RODS_BY_MAP[m][0];
    });
    GEAR.forEach(function(cat){
      var want = p.gearIds && p.gearIds[cat.key];
      selected[cat.key] = cat.items.filter(function(it){ return it.id === want; })[0] || cat.items[0];
    });
    /* Gold + trời câu + trang phục: hồ sơ cũ chưa có gold thì quy đổi
       một lần từ tiến độ đã có (điểm x 0,5 + mỗi con cá 5 gold) */
    goldConvertNote = "";
    if (p.gold === undefined || p.gold === null){
      gold = Math.floor(score * .5 + caught * 5);
      if (gold > 0) goldConvertNote = "🪙 Quy đổi tiến độ cũ thành +" + gold
        + " gold (điểm ×0,5 + mỗi con cá 5🪙). Bấm bong bóng 🌦️ Trời & Đồ để mở câu mưa, câu đêm và sắm trang phục nhé!";
    } else gold = num(p.gold);
    unlockedWeather = {ngay:true, hoanghon:true, mua:false, dem:false};
    if (p.unlockedWeather) Object.keys(unlockedWeather).forEach(function(w){
      if (p.unlockedWeather[w]) unlockedWeather[w] = true;
    });
    currentWeather = unlockedWeather[p.weather] ? p.weather : "ngay";
    ownedOutfits = {"co-ban":true};
    if (p.ownedOutfits) Object.keys(p.ownedOutfits).forEach(function(id){
      if (p.ownedOutfits[id]) ownedOutfits[id] = true;
    });
    if (!p.outfit && p.gold !== undefined && p.gold !== null) ownedOutfits["ao-nha"] = true;
    currentOutfit = ownedOutfits[p.outfit] ? p.outfit : "co-ban";
    currentCharacter = characterDef(p.character).id;
    ownedBaits = {};
    if (p.ownedBaits) Object.keys(p.ownedBaits).forEach(function(id){
      if (p.ownedBaits[id]) ownedBaits[id] = true;
    });
    if (typeof refreshGearLabels === "function") refreshGearLabels();
    if (goldConvertNote) styleNoteText = goldConvertNote;
    updateGoldUI(); applyOutfit(); applyCharacter(); renderStylePopup();
    soundOn = p.soundOn !== false;
    $("soundIcon").textContent = soundOn ? "🔊" : "🔇";
    var savedMap = p.currentMap === "event" ? "ha"
      : (p.currentMap === "song" || p.currentMap === "rung") ? "ao" /* map môi trường còn trong nháp */
      : p.currentMap;
    var map = MAPS[savedMap] && mapEnterable(savedMap) ? savedMap : "ao";
    /* Làm mới toàn bộ giao diện theo hồ sơ vừa nạp */
    $("score").textContent = score;
    $("caughtCount").textContent = caught;
    $("best").textContent = bestSize ? bestSize + "cm" : "—";
    $("plays").textContent = plays;
    $("level").textContent = level;
    $("playerName").value = playerName === "Khách" ? "" : playerName;
    updateHonorBadge();
    FISH.forEach(function(f){
      var slot = $("slot-" + f.id);
      if (slot) slot.classList.toggle("got", counts[f.id] > 0);
      var c = $("count-" + f.id);
      if (c) c.textContent = counts[f.id] > 0 ? "× " + counts[f.id] : "× ?";
    });
    var gearBtns = document.querySelectorAll("[data-gear-key]");
    for (var i = 0; i < gearBtns.length; i++){
      var on = selected[gearBtns[i].getAttribute("data-gear-key")].id
        === gearBtns[i].getAttribute("data-gear-id");
      gearBtns[i].classList.toggle("on", on);
      gearBtns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    skillRenderKey = "";
    currentMap = "__nap-ho-so__"; /* ép switchMap vẽ lại cảnh của map đã lưu */
    switchMap(map, true);
    renderMapTabs(); renderSkills(); renderLevelProgress(); renderCollectionLocks();
    capNhatKhoaTenKhach();
    checkQuestReward(false); renderQuest();
    if (!$("dashboard").hidden) renderDashboard();
  }
  function switchToPlayer(name){
    saveProgress(); /* cất tiến độ người chơi hiện tại trước khi đổi */
    var key = nameKey(name);
    if (!saveStore.profiles[key]) saveStore.profiles[key] = freshProfile(name);
    saveStore.current = key;
    persistStore();
    applyProfile(saveStore.profiles[key]);
    saveProgress();
    var p = saveStore.profiles[key];
    setStatus((p.caught > 0
      ? "👋 " + playerName + " · Cấp " + level + " · " + score + "⭐"
      : "👋 " + playerName + " 🎣") + vipStatusNote());
    hint.textContent = goldConvertNote || "";
  }
  function saveNameAndProgress(){
    var typed = cleanName($("playerName").value);
    if (typed === "Khách" && khachBiKhoaTen()){
      moNhapTenKhach();
      return;
    }
    if (nameKey(typed) === nameKey(playerName)){
      playerName = typed; capNhatTheTen(); refreshHonorAndSkills();
      checkQuestReward(true); renderQuest(); saveProgress();
      setStatus("💾 " + playerName + vipStatusNote());
      tone(784, .14, "triangle", .18); tone(1047, .2, "triangle", .18, .11);
      closePopupSoon("popPlayer", 500);
      return;
    }
    if (saveStore.profiles[nameKey(typed)]){
      switchToPlayer(typed); /* tên đã có hồ sơ: nạp lại tiến độ của người đó */
      closePopupSoon("popPlayer", 500);
      return;
    }
    /* Tên mới: đổi tên hồ sơ hiện tại, giữ nguyên điểm/cấp/cá đã câu */
    delete saveStore.profiles[nameKey(playerName)];
    playerName = typed; capNhatTheTen();
    refreshHonorAndSkills();
    capNhatKhoaTenKhach(); /* có tên rồi: mở khóa câu ngay, điểm giữ nguyên */
    checkQuestReward(true); renderQuest();
    saveProgress();
    if (!$("dashboard").hidden) renderDashboard();
    setStatus("💾 Từ giờ tiến độ này lưu dưới tên " + playerName + " nhé!" + vipStatusNote());
    tone(784, .14, "triangle", .18); tone(1047, .2, "triangle", .18, .11);
    closePopupSoon("popPlayer", 500);
  }
  function speciesGot(p){
    if (!p.counts) return 0;
    return FISH.filter(function(f){ return num(p.counts[f.id]) > 0; }).length;
  }
  function whenText(ts){
    if (!ts) return "chưa lưu lần nào";
    try {
      return new Date(ts).toLocaleString("vi-VN",
        {day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit"});
    } catch(e){ return ""; }
  }
  function renderDashboard(){
    var keys = Object.keys(saveStore.profiles);
    var list = keys.map(function(k){
      var p = (k === nameKey(playerName) && saveReady) ? snapshotProfile() : saveStore.profiles[k];
      if (saveStore.profiles[k]) p.updatedAt = saveStore.profiles[k].updatedAt;
      return { key: k, p: p };
    }).sort(function(a, b){
      return num(b.p.score) - num(a.p.score) || num(b.p.caught) - num(a.p.caught);
    });
    /* Có hồ sơ Khách thì lấy hậu tố IP để hiện "Khách •••123";
       lấy xong dashboard tự vẽ lại, lỗi thì giữ nguyên "Khách". */
    if (!guestIpSettled && list.some(function(x){
      return cleanName(x.p.name) === "Khách";
    })) layHauToIpKhach();
    var totalCaught = 0, totalPlays = 0;
    list.forEach(function(x){ totalCaught += num(x.p.caught); totalPlays += num(x.p.plays); });
    var sum = $("dashSummary"); sum.innerHTML = "";
    [["👥", list.length, "Người chơi trên máy này"], ["🐟", totalCaught, "Tổng cá đã câu"],
     ["🎮", totalPlays, "Tổng lượt chơi"]].forEach(function(pair){
      var chip = document.createElement("span"); chip.className = "chip";
      chip.title = pair[2]; chip.setAttribute("aria-label", pair[2] + ": " + pair[1]);
      chip.textContent = pair[0] + " ";
      var b = document.createElement("b"); b.textContent = pair[1];
      chip.appendChild(b); sum.appendChild(chip);
    });
    var grid = $("dashGrid"); grid.innerHTML = "";
    var medals = ["🥇", "🥈", "🥉"];
    list.forEach(function(x, idx){
      var p = x.p, isCurrent = x.key === nameKey(playerName);
      var lv = levelFor(num(p.caught));
      var mapsOpen = Object.keys(MAPS).filter(function(m){
        return lv >= MAP_REQ[m] || (p.unlockedMaps && p.unlockedMaps[m])
          || (m === "ha" && p.unlockedMaps && p.unlockedMaps.event);
      }).length;
      var card = document.createElement("div");
      card.className = "playerCard" + (isCurrent ? " current" : "");
      var head = document.createElement("div"); head.className = "pHead";
      var nm = document.createElement("span"); nm.className = "pName";
      nm.textContent = (medals[idx] ? medals[idx] + " " : "") + tenHienThi(p.name);
      head.appendChild(nm);
      if (isCurrent){
        var badge = document.createElement("span"); badge.className = "pBadge";
        badge.textContent = "BẠN"; head.appendChild(badge);
      }
      card.appendChild(head);
      var stats = document.createElement("p"); stats.className = "pStats";
      stats.textContent = "🏅 " + lv + " · ⭐ " + num(p.score)
        + " · 🐟 " + num(p.caught)
        + " · 📚 " + speciesGot(p) + "/" + FISH.length
        + " · 🏆 " + (num(p.bestSize) ? num(p.bestSize) + "cm" : "—")
        + " · 🪙 " + num(p.gold)
        + " · 🗺️ " + mapsOpen + "/" + Object.keys(MAPS).length
        + " · 🎮 " + num(p.plays);
      card.appendChild(stats);
      var when = document.createElement("p"); when.className = "pWhen";
      when.textContent = "🕐 " + whenText(p.updatedAt);
      card.appendChild(when);
      var btns = document.createElement("div"); btns.className = "pBtns";
      if (!isCurrent){
        var play = document.createElement("button"); play.className = "miniBtn";
        play.textContent = "▶ Chơi";
        play.addEventListener("click", function(){ ac(); switchToPlayer(p.name); });
        btns.appendChild(play);
      }
      var del = document.createElement("button"); del.className = "miniBtn del";
      del.textContent = "🗑️ Xóa";
      del.addEventListener("click", function(){
        if (!del.classList.contains("confirm")){
          del.classList.add("confirm"); del.textContent = "Xóa thật?";
          setTimeout(function(){
            del.classList.remove("confirm"); del.textContent = "🗑️ Xóa";
          }, 3000);
          return;
        }
        delete saveStore.profiles[x.key];
        if (isCurrent){
          if (!saveStore.profiles["khách"])
            saveStore.profiles["khách"] = freshProfile("Khách");
          saveStore.current = "khách";
          persistStore(); applyProfile(saveStore.profiles["khách"]); saveProgress();
          setStatus("Đã xóa hồ sơ cũ. Chào Khách, câu cá thôi nào 🎣");
        } else {
          persistStore(); renderDashboard();
        }
      });
      btns.appendChild(del);
      card.appendChild(btns);
      grid.appendChild(card);
    });
  }
  function initSaveSystem(){
    loadStore();
    saveReady = true;
    applyProfile(saveStore.profiles[saveStore.current]);
    saveProgress();
    var p = saveStore.profiles[saveStore.current];
    if (p && num(p.caught) > 0){
      setStatus("👋 " + playerName + " · Cấp " + level + " · " + score + "⭐" + vipStatusNote());
      hint.textContent = goldConvertNote || "";
    } else {
      setStatus("👋 " + playerName + " 🎣" + vipStatusNote());
    }
    $("savePlayerBtn").addEventListener("click", function(){ ac(); saveNameAndProgress(); });
    $("playerName").addEventListener("keydown", function(e){
      if (e.key === "Enter"){ e.preventDefault(); ac(); saveNameAndProgress(); }
    });
    $("dashBtn").addEventListener("click", function(){
      setDashboardOpen($("dashboard").hidden);
    });
    $("boardRefreshBtn").addEventListener("click", function(){
      ac(); boardRetryCount = 0; saveProgress(true); loadGlobalBoard(true);
    });
    $("tabWeek").addEventListener("click", function(){
      ac(); boardTab = "week"; renderBoardTab();
      if (!boardCache) loadGlobalBoard();
    });
    $("tabAll").addEventListener("click", function(){
      ac(); boardTab = "all"; renderBoardTab();
      if (!boardCache) loadGlobalBoard();
    });
    $("tabFriends").addEventListener("click", function(){
      ac(); boardTab = "friends"; renderBoardTab();
      if (!boardCache) loadGlobalBoard();
    });
    $("tabAlbum").addEventListener("click", function(){
      ac(); openPopup("popCollection");
    });
    window.addEventListener("fish-room-entered", function(){
      if (!saveReady || questRoom) return;
      questRoom = true;
      checkQuestReward(true); renderQuest(); saveProgress();
    });
    var resetBtn = $("resetBtn");
    resetBtn.addEventListener("click", function(){
      if (!resetBtn.classList.contains("confirm")){
        resetBtn.classList.add("confirm");
        resetBtn.textContent = "⚠️ Xóa hết của " + playerName + "? Bấm nữa nhé";
        setTimeout(function(){
          resetBtn.classList.remove("confirm");
          resetBtn.textContent = "🔄 Chơi lại";
        }, 3500);
        return;
      }
      resetBtn.classList.remove("confirm");
      resetBtn.textContent = "🔄 Chơi lại";
      var fresh = freshProfile(playerName);
      saveStore.profiles[nameKey(playerName)] = fresh;
      persistStore(); applyProfile(fresh); saveProgress(); renderDashboard();
      setStatus("🔄 " + playerName + " chơi lại từ đầu! Câu cá thôi nào 🎣");
    });
    /* Rời trang / chuyển tab cũng tự lưu và gửi thành tích ngay cho chắc */
    window.addEventListener("pagehide", function(){ saveProgress(true); });
    document.addEventListener("visibilitychange", function(){
      if (document.visibilityState === "hidden") saveProgress(true);
    });
  }

  function isRareFish(f){ return !!(f && (f.boss || f.rare)); }
  function pityMultiplier(streak){
    var over = Math.max(0, num(streak) - 25);
    return 1 + Math.min(1.5, over * .06);
  }
  function notePityPick(map, f){
    pityStreaks[map] = isRareFish(f) ? 0 : num(pityStreaks[map]) + 1;
  }
  function pickFish(){
    var pool = FISH.filter(function(f){ return f.map === currentMap; });
    var pityMul = pityMultiplier(pityStreaks[currentMap]);
    var weights = pool.map(function(f){
      var w = f.weight;
      if (isRareFish(f)) w *= pityMul;
      if (selected.bait.fav.indexOf(f.id) >= 0) w *= 2.2;
      if (selected.hook && selected.hook.fav.indexOf(f.id) >= 0) w *= 1.8;
      if (f.pts >= 40) w *= selected.bait.big;
      if (f.pts >= 100) w *= selected.bait.rare * selected.rod.rare * outfitRareMul();
      /* Trời câu đổi tính cá thật */
      if (currentWeather === "dem"){
        if (f.shape === "eel") w *= 3;                 /* lươn ra ăn đêm */
        if (f.whiskers) w *= 2.4;                     /* cá trê, cá tra có râu */
        if (["loc","loccauvong","camang","cangao","bass","barra","salmon","sturgeon","arowana"].indexOf(f.id) >= 0) w *= 2.2; /* cá săn mồi */
        if (f.boss) w *= 1.6;
        if (f.nibbler) w *= .55;                      /* cá rỉa mồi ngủ sớm */
        if (f.sparkle && !f.boss) w *= .6;
      } else if (currentWeather === "mua"){
        if (f.nibbler) w *= 2;                        /* cá nhỏ nổi mặt nước */
        if (f.strength <= 2 && f.pts > 0) w *= 1.5;
        if (f.id === "caromua" || f.id === "ro" || f.id === "loc") w *= 1.8;
        if (f.boss) w *= 1.35;                        /* boss cũng nổi lên đớp */
      } else if (currentWeather === "hoanghon"){
        if (f.sparkle) w *= 1.9;                      /* cá lấp lánh giờ vàng */
        if (f.pts >= 100) w *= 1.6;
        if (["chep","koi","goldfish","vang"].indexOf(f.id) >= 0) w *= 1.7;
      }
      return w;
    });
    var total = weights.reduce(function(a,b){return a+b;},0), r = Math.random()*total;
    var picked = pool[0];
    for (var i=0;i<pool.length;i++){ r -= weights[i]; if (r<=0){ picked = pool[i]; break; } }
    notePityPick(currentMap, picked);
    return picked;
  }

  /* ---------- Vẽ cá bằng SVG ---------- */
  function fishSVG(f, w){
    var h = Math.round(w*0.62), inner = "";
    if (f.shape === "boot"){
      inner = '<path d="M38 8 h26 v34 q26 4 34 16 q3 8 -6 10 H40 q-8 0 -8 -10 Z" fill="'+f.body+'"/>'
            + '<rect x="34" y="2" width="34" height="12" rx="5" fill="'+f.fin+'"/>'
            + '<path d="M32 60 h66 q6 8 -4 10 H38 q-8 -2 -6 -10Z" fill="#5c3a17"/>';
      return '<svg viewBox="0 0 110 78" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "turtle"){
      inner = '<ellipse cx="52" cy="42" rx="36" ry="24" fill="'+f.body+'"/>'
            + '<path d="M24 42 a30 20 0 0 1 56 0 Z" fill="'+f.fin+'"/>'
            + '<path d="M38 26 l14 12 14 -12 M38 50 l14 -12 14 12" stroke="'+f.belly+'" stroke-width="3" fill="none"/>'
            + '<circle cx="94" cy="40" r="11" fill="'+f.belly+'"/><circle cx="98" cy="37" r="2.4" fill="#26221f"/>'
            + '<path d="M98 44 q4 3 8 0" stroke="#357a3e" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
            + '<ellipse cx="34" cy="64" rx="10" ry="6" fill="'+f.belly+'"/><ellipse cx="70" cy="64" rx="10" ry="6" fill="'+f.belly+'"/>';
      return '<svg viewBox="0 0 112 78" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "eel"){
      /* lươn: nếp vây chạy dọc lưng-bụng, vây ngực nhỏ áp sát sau đầu */
      inner = '<path d="M14 44 Q36 18 58 36 Q80 54 102 27" stroke="'+f.fin+'" stroke-width="5" fill="none" stroke-linecap="round" opacity=".55"/>'
            + '<path d="M14 52 Q36 26 58 44 Q80 62 104 34" stroke="'+f.body+'" stroke-width="17" fill="none" stroke-linecap="round"/>'
            + '<path d="M14 56 Q36 32 58 48 Q80 64 102 40" stroke="'+f.belly+'" stroke-width="6" fill="none" stroke-linecap="round" opacity=".8"/>'
            + '<path d="M94 40 q-11 1 -16 8 q9 3 16 -3Z" fill="'+f.fin+'" opacity=".55"/>'
            + '<circle cx="106" cy="32" r="10" fill="'+f.body+'"/><circle cx="109" cy="29" r="2.6" fill="#26221f"/>'
            + '<path d="M110 37 q5 3 9 0" stroke="'+f.fin+'" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
      return '<svg viewBox="0 0 124 78" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "shrimp"){
      inner = '<path d="M34 58 Q22 30 52 20 Q86 10 100 32" stroke="'+f.body+'" stroke-width="15" fill="none" stroke-linecap="round"/>'
            + '<path d="M40 46 q6 4 12 2 M52 32 q7 3 13 0 M70 24 q7 2 12 6" stroke="'+f.fin+'" stroke-width="3.4" fill="none"/>'
            + '<path d="M34 58 L16 70 M34 58 L14 52 M36 62 L24 74" stroke="'+f.fin+'" stroke-width="5" fill="none" stroke-linecap="round"/>'
            + '<circle cx="102" cy="34" r="9" fill="'+f.body+'"/><circle cx="105" cy="31" r="2.6" fill="#26221f"/>'
            + '<path d="M108 26 Q122 12 118 2 M104 24 Q112 6 104 -2" stroke="'+f.fin+'" stroke-width="3" fill="none" stroke-linecap="round"/>'
            + '<ellipse cx="98" cy="56" rx="13" ry="8" fill="'+f.fin+'" transform="rotate(-28 98 56)"/>'
            + '<ellipse cx="76" cy="64" rx="11" ry="7" fill="'+f.body+'" transform="rotate(-18 76 64)"/>';
      return '<svg viewBox="0 0 124 82" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "crab"){
      inner = '<g stroke="'+f.fin+'" stroke-width="5" fill="none" stroke-linecap="round">'
            + '<path d="M34 52 L16 64 M36 60 L20 74 M90 52 L108 64 M88 60 L104 74"/></g>'
            + '<ellipse cx="62" cy="44" rx="34" ry="22" fill="'+f.body+'"/>'
            + '<path d="M36 38 q26 -14 52 0" stroke="'+f.fin+'" stroke-width="4" fill="none"/>'
            + '<circle cx="24" cy="24" r="13" fill="'+f.body+'"/><circle cx="100" cy="24" r="13" fill="'+f.body+'"/>'
            + '<path d="M24 13 l6 10 M100 13 l-6 10" stroke="'+f.fin+'" stroke-width="4" stroke-linecap="round"/>'
            + '<circle cx="52" cy="34" r="4" fill="#fff"/><circle cx="52" cy="34" r="2.2" fill="#26221f"/>'
            + '<circle cx="72" cy="34" r="4" fill="#fff"/><circle cx="72" cy="34" r="2.2" fill="#26221f"/>'
            + '<path d="M54 50 q8 6 16 0" stroke="'+f.fin+'" stroke-width="3" fill="none" stroke-linecap="round"/>';
      return '<svg viewBox="0 0 124 82" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "axolotl"){
      inner = '<path d="M22 48 Q44 30 72 38 L96 30 Q104 44 94 54 Q60 68 30 60 Q16 56 22 48Z" fill="'+f.body+'"/>'
            + '<path d="M24 50 Q10 40 6 52 Q14 62 28 58Z" fill="'+f.fin+'"/>'
            + '<g stroke="'+f.fin+'" stroke-width="5" stroke-linecap="round"><path d="M86 30 l10 -12 M94 34 l14 -8 M98 42 l15 -2"/></g>'
            + '<circle cx="88" cy="42" r="3.2" fill="#26221f"/>'
            + '<path d="M92 50 q6 5 12 1" stroke="#d14e86" stroke-width="3" fill="none" stroke-linecap="round"/>'
            + '<circle cx="98" cy="48" r="5" fill="#ff8fab" opacity=".75"/>'
            /* axolotl là kỳ nhông nên có chi thật: chi mảnh ép sát thân, hướng về sau */
            + '<path d="M54 58 q-9 5 -18 5 M36 63 l-5 3 M38 64 l-3 5" stroke="'+f.fin+'" stroke-width="4.4" fill="none" stroke-linecap="round"/>'
            + '<path d="M84 56 q-7 6 -16 7 M68 63 l-5 3 M70 64 l-3 5" stroke="'+f.fin+'" stroke-width="4.4" fill="none" stroke-linecap="round"/>';
      return '<svg viewBox="0 0 124 78" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "pleco"){
      /* lau kiếng: thân thuôn dẹt, vây lưng thấp, vây ngực áp sườn, không vây thò xuống */
      inner = '<path d="M20 39 L5 23 Q13 39 5 55 Q14 44 20 39Z" fill="'+f.fin+'" opacity=".8"/>'
        + '<path d="M42 21 Q62 8 84 19 Q64 26 42 21Z" fill="'+f.fin+'" opacity=".7"/>'
        + '<path d="M30 52 Q40 59 50 57 Q40 62 26 59 Q27 55 30 52Z" fill="'+f.fin+'" opacity=".5"/>'
        + '<path d="M17 39 Q30 20 62 19 Q96 20 108 39 Q96 58 62 59 Q30 58 17 39Z" fill="'+f.body+'"/>'
        + '<path d="M34 50 Q62 59 92 48 Q64 55 40 54Z" fill="'+f.belly+'" opacity=".55"/>'
        + '<path d="M86 45 Q75 49 67 56 Q78 57 88 51 Q89 47 86 45Z" fill="'+f.fin+'" opacity=".52"/>';
      var psp = [[36,32],[52,26],[68,32],[44,46],[62,48],[80,42],[92,32],[30,44]];
      psp.forEach(function(p){ inner += '<circle cx="'+p[0]+'" cy="'+p[1]+'" r="3.4" fill="'+f.belly+'" opacity=".7"/>'; });
      inner += '<path d="M90 27 Q97 39 90 51" stroke="'+f.fin+'" stroke-width="2.8" fill="none" opacity=".6"/>'
        + '<ellipse cx="103" cy="45" rx="10" ry="7.4" fill="'+f.belly+'"/>'
        + '<ellipse cx="103" cy="45" rx="5.4" ry="4" fill="'+f.fin+'"/>' /* miệng giác hút lau kiếng */
        + '<circle cx="96" cy="30" r="4" fill="#fff"/><circle cx="97" cy="30" r="2.2" fill="#26221f"/>';
      return '<svg viewBox="0 0 124 78" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "guppy"){
      var gcols = ["#e23b3b","#F26522","#ffd23f","#16A34A","#0066B3","#7b2ff7"];
      inner = "";
      for (var gi=0;gi<6;gi++){ /* đuôi voan cầu vồng xòe rộng */
        inner += '<path d="M52 39 Q'+(22-gi*3)+' '+(8+gi*11)+' '+(4+((gi%2)*8))+' '+(4+gi*13)
               + ' Q'+(30-gi*2)+' '+(22+gi*7)+' 52 39Z" fill="'+gcols[gi]+'" opacity=".72"/>';
      }
      inner += '<path d="M48 39 Q60 25 82 25 Q101 27 106 39 Q101 51 82 53 Q60 53 48 39Z" fill="'+f.body+'"/>'
        + '<path d="M58 47 Q80 54 98 45 Q80 51 62 50Z" fill="'+f.belly+'" opacity=".85"/>'
        + '<path d="M66 27 Q80 13 94 24 Q80 30 66 27Z" fill="'+gcols[5]+'" opacity=".7"/>'
        /* vây ngực mỏng áp sườn sau mang, không thò xuống bụng */
        + '<path d="M84 45 Q74 49 66 55 Q77 56 86 50 Q87 47 84 45Z" fill="'+gcols[1]+'" opacity=".55"/>'
        + '<path d="M90 30 Q96 39 90 48" stroke="'+f.fin+'" stroke-width="2.6" fill="none" opacity=".55"/>'
        + '<circle cx="97" cy="34" r="4.4" fill="#fff"/><circle cx="98" cy="34" r="2.5" fill="#26221f"/>'
        + '<circle cx="102" cy="42" r="5" fill="#ffb59e" opacity=".85"/>'
        + '<path d="M100 44 q5 4 10 0" stroke="#d14e86" stroke-width="2.8" fill="none" stroke-linecap="round"/>'
        + '<g fill="#fff3b0"><path d="M112 12 l1.8 4.6 4.6 1.8 -4.6 1.8 -1.8 4.6 -1.8 -4.6 -4.6 -1.8 4.6 -1.8Z"/>'
        + '<path d="M20 66 l1.5 3.8 3.8 1.5 -3.8 1.5 -1.5 3.8 -1.5 -3.8 -3.8 -1.5 3.8 -1.5Z"/></g>';
      return '<svg viewBox="0 0 124 82" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    if (f.shape === "croc" || f.shape === "piranha"){
      var rb = ["#e23b3b","#F26522","#ffd23f","#16A34A","#0066B3","#7b2ff7"];
      var spark = '<g fill="#fff3b0"><path d="M14 10 l2.2 5.6 5.6 2.2 -5.6 2.2 -2.2 5.6 -2.2 -5.6 -5.6 -2.2 5.6 -2.2Z"/>'
                + '<path d="M126 6 l1.8 4.6 4.6 1.8 -4.6 1.8 -1.8 4.6 -1.8 -4.6 -4.6 -1.8 4.6 -1.8Z"/></g>';
      if (f.shape === "croc"){
        inner = '<path d="M8 44 Q2 30 16 26 L34 34 Q20 40 14 52Z" fill="'+rb[5]+'"/>' /* đuôi */
          + '<path d="M14 52 Q30 62 58 60 L104 56 Q124 54 126 46 Q124 36 102 33 L52 30 Q24 32 14 44Z" fill="'+rb[3]+'"/>';
        for (var ci=0;ci<6;ci++){ /* vảy cầu vồng dọc thân */
          inner += '<path d="M'+(30+ci*13)+' 31 q7 14 0 28" stroke="'+rb[ci]+'" stroke-width="7" fill="none" opacity=".85"/>';
        }
        inner += '<path d="M28 58 Q66 66 108 56 Q70 62 34 62Z" fill="'+f.belly+'"/>' /* bụng */
          + '<g fill="#ffd23f"><path d="M34 30 l6 -11 6 10Z"/><path d="M52 29 l6 -12 6 11Z"/><path d="M70 29 l6 -12 6 11Z"/><path d="M88 30 l6 -10 5 9Z"/></g>' /* gai lưng */
          + '<ellipse cx="46" cy="62" rx="11" ry="6" fill="'+rb[4]+'"/><ellipse cx="92" cy="60" rx="11" ry="6" fill="'+rb[1]+'"/>' /* chân */
          + '<path d="M104 34 L140 40 Q146 44 140 48 L106 54 Q98 44 104 34Z" fill="'+rb[3]+'"/>' /* mõm */
          + '<path d="M108 44 L140 45" stroke="#14532d" stroke-width="3.4" stroke-linecap="round"/>';
        for (var ti=0;ti<5;ti++){ /* răng nhọn */
          inner += '<path d="M'+(112+ti*6)+' 45 l3 8 3 -8Z" fill="#ffffff"/>';
        }
        inner += '<circle cx="108" cy="30" r="8" fill="'+rb[2]+'"/><circle cx="109" cy="30" r="4" fill="#fff"/>'
          + '<circle cx="110" cy="30" r="2.2" fill="#e23b3b"/>'
          + '<path d="M100 21 l15 5" stroke="#14532d" stroke-width="4" stroke-linecap="round"/>' /* mày dữ */
          + '<circle cx="136" cy="39" r="2.4" fill="#14532d"/>' + spark;
        return '<svg viewBox="0 0 150 78" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
      }
      /* piranha khổng lồ: thân sâu thuôn, vây mỏng áp thân như cá thật */
      inner = '<path d="M32 39 L7 17 Q15 39 7 61 Q20 46 32 39Z" fill="'+rb[5]+'" opacity=".85"/>' /* đuôi chẻ */
        + '<path d="M56 13 Q74 1 92 12 Q74 18 56 13Z" fill="'+rb[4]+'" opacity=".75"/>' /* vây lưng thấp */
        + '<path d="M42 60 Q54 68 66 66 Q54 71 38 68 Q39 63 42 60Z" fill="'+rb[1]+'" opacity=".55"/>' /* vây hậu môn sát bụng sau */
        + '<path d="M28 39 Q40 12 72 10 Q106 12 118 39 Q106 66 72 68 Q40 66 28 39Z" fill="'+rb[0]+'"/>';
      for (var pi=0;pi<6;pi++){ /* sọc cầu vồng gọn trong thân */
        inner += '<path d="M'+(44+pi*11)+' 17 q7 22 0 44" stroke="'+rb[pi]+'" stroke-width="6.4" fill="none" opacity=".75"/>';
      }
      inner += '<path d="M44 58 Q74 68 104 55 Q76 63 50 62Z" fill="'+f.belly+'" opacity=".85"/>'
        /* vây ngực áp sườn sau mang, đầu vây hướng về đuôi */
        + '<path d="M82 49 Q70 53 61 61 Q73 63 84 56 Q85 52 82 49Z" fill="'+rb[1]+'" opacity=".58"/>'
        + '<path d="M90 20 Q97 39 90 58" stroke="'+rb[5]+'" stroke-width="3" fill="none" opacity=".55"/>'
        + '<path d="M96 46 Q116 44 118 52 Q112 64 94 62 Q88 53 96 46Z" fill="#8f1d1d"/>'; /* hàm */
      for (var pj=0;pj<4;pj++){ /* răng tam giác trên + dưới */
        inner += '<path d="M'+(98+pj*5)+' 48 l2.6 8 2.6 -8Z" fill="#ffffff"/>'
               + '<path d="M'+(100+pj*5)+' 61 l2.4 -7 2.4 7Z" fill="#ffffff"/>';
      }
      inner += '<circle cx="100" cy="30" r="7" fill="#fff"/><circle cx="101" cy="30" r="3.6" fill="#e23b3b"/>'
        + '<circle cx="102" cy="30" r="1.7" fill="#26221f"/>'
        + '<path d="M91 21 l16 6" stroke="#7f1d1d" stroke-width="4.4" stroke-linecap="round"/>' + spark;
      return '<svg viewBox="0 0 130 82" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
    }
    /* Giải phẫu cá thật nhìn ngang: thân thuôn, cuống đuôi hẹp, đuôi chẻ;
       vây lưng thấp quét về sau; vây hậu môn là màng mỏng sát bụng sau;
       vây ngực nằm trên sườn thân sau mang, trong mờ, đầu vây hướng về
       phía đuôi và không vượt khỏi đường bụng — tuyệt đối không thò
       xuống như chân. Không vẽ vây bụng rời. */
    var long = f.shape === "long", flat = f.shape === "flat";
    var look = f.look || {};
    var bx = long ? 58 : 56, brx = long ? 46 : (flat ? 40 : 42), bry = long ? 17 : (flat ? 26 : 23);
    if (look.profile === "disc"){ brx = 37; bry = 30; }        /* chim trắng, diêu hồng: thân đĩa */
    if (look.profile === "slim"){ brx = 48; bry = 13.5; }      /* linh, măng: thon dài */
    if (look.profile === "hump"){ brx = 44; bry = 20; }        /* ngão: lưng gồ */
    var tailX = bx - brx, headX = bx + brx, topY = 39 - bry, botY = 39 + bry;
    var tailColor = look.tailColor || f.fin;
    var tailHalf = Math.min(bry, 19), tailTop = 39 - tailHalf, tailBot = 39 + tailHalf;
    /* đuôi theo loài: quạt tròn (lóc, trê, nheo), chẻ sâu (chép, tra, trắm, măng),
       đỏ tươi (he đuôi đỏ, diêu hồng), còn lại đuôi chẻ thường */
    if (look.tail === "fan"){
      inner += '<path d="M'+(tailX+10)+' 39 Q'+(tailX-14)+' '+(tailTop-4)+' '+(tailX-19)+' 39 Q'+(tailX-14)+' '+(tailBot+4)+' '+(tailX+10)+' 39Z" fill="'+tailColor+'" opacity=".85"/>';
      inner += '<path d="M'+(tailX+7)+' 39 L'+(tailX-14)+' '+(tailTop+2)+' M'+(tailX+7)+' 39 L'+(tailX-16)+' 39 M'+(tailX+7)+' 39 L'+(tailX-14)+' '+(tailBot-2)+'" stroke="'+f.belly+'" stroke-width="1.7" fill="none" opacity=".5"/>';
    } else {
      var notch = look.tail === "forkdeep" ? 2 : 9;
      inner += '<path d="M'+(tailX+9)+' 39 L'+(tailX-21)+' '+(tailTop-2)+' Q'+(tailX-notch)+' 39 '+(tailX-21)+' '+(tailBot+2)+' Q'+(tailX-1)+' 39 '+(tailX+9)+' 39Z" fill="'+tailColor+'" opacity=".85"/>';
      inner += '<path d="M'+(tailX+6)+' 39 L'+(tailX-16)+' '+(tailTop+2)+' M'+(tailX+6)+' 39 L'+(tailX-18)+' 39 M'+(tailX+6)+' 39 L'+(tailX-16)+' '+(tailBot-2)+'" stroke="'+f.belly+'" stroke-width="1.7" fill="none" opacity=".5"/>';
    }
    /* vây lưng theo loài: dài thấp (lóc), gai (diêu hồng, chim trắng, sặc gấm),
       nhỏ gần đầu (tra, trê, nheo, ngạnh), còn lại vây ngắn quét sau */
    var d0 = long ? bx-32 : bx-17, d1 = long ? bx+13 : bx+18, dh = long ? 7 : 11;
    if (look.dorsal === "long"){ d0 = bx-34; d1 = bx+16; dh = 3; }
    if (look.dorsal === "small"){ d0 = bx+1; d1 = bx+23; dh = 10; }
    if (look.dorsal === "spiny"){
      var spk = 'M'+d0+' '+(topY+8);
      for (var sk=0; sk<6; sk++){
        var skx = d0 + (d1-d0)*sk/6;
        spk += ' L'+(skx+3)+' '+(topY-dh+2+sk*1.2)+' L'+(skx+(d1-d0)/6)+' '+(topY+8);
      }
      spk += ' Q'+bx+' '+(topY+14)+' '+d0+' '+(topY+8)+'Z';
      inner += '<path d="'+spk+'" fill="'+f.fin+'" opacity=".82"/>';
    } else if (look.dorsal === "long"){ /* màng vây lưng dài ôm sát lưng cá lóc */
      inner += '<path d="M'+d0+' '+(topY+9)+' Q'+bx+' '+(topY+1)+' '+d1+' '+(topY+9)+' Q'+bx+' '+(topY+12)+' '+d0+' '+(topY+9)+'Z" fill="'+f.fin+'" opacity=".55"/>';
    } else {
      inner += '<path d="M'+d0+' '+(topY+7)+' Q'+(bx-3)+' '+(topY-dh)+' '+d1+' '+(topY+8)+' Q'+bx+' '+(topY+10)+' '+d0+' '+(topY+7)+'Z" fill="'+f.fin+'" opacity=".78"/>';
    }
    for (var dr=0; dr<4; dr++){
      var drx = d0 + 6 + dr*((d1-d0-12)/3);
      inner += '<path d="M'+drx+' '+(topY+10)+' L'+(drx-3)+' '+(topY-dh+10)+'" stroke="'+f.belly+'" stroke-width="1.4" opacity=".38"/>';
    }
    /* vây hậu môn: màng mỏng dọc bụng sau, mép quét về phía đuôi */
    inner += '<path d="M'+(bx-25)+' '+(39+bry*.68)+' Q'+(bx-14)+' '+(botY+2)+' '+(bx-5)+' '+(39+bry*.9)+' Q'+(bx-19)+' '+(botY+5)+' '+(bx-31)+' '+(botY+2)+' Q'+(bx-28)+' '+(39+bry*.8)+' '+(bx-25)+' '+(39+bry*.68)+'Z" fill="'+(look.finBelly || f.fin)+'" opacity=".62"/>';
    if (look.finBelly) /* vây bụng màu đỏ cam áp sát bụng trước, không thò như chân */
      inner += '<path d="M'+(bx+8)+' '+(39+bry*.82)+' Q'+(bx+16)+' '+(botY+1)+' '+(bx+24)+' '+(39+bry*.72)+' Q'+(bx+15)+' '+(botY+3)+' '+(bx+5)+' '+(botY-1)+'Z" fill="'+look.finBelly+'" opacity=".7"/>';
    inner += '<path d="M'+(bx-22)+' '+(39+bry*.78)+' L'+(bx-28)+' '+(botY+1)+' M'+(bx-15)+' '+(39+bry*.88)+' L'+(bx-21)+' '+(botY+2)+'" stroke="'+f.belly+'" stroke-width="1.4" opacity=".45"/>';
    /* thân thuôn: lưng cong, đầu tròn thuôn, cuống đuôi hẹp */
    inner += '<path d="M'+(tailX+3)+' 39 Q'+(tailX+13)+' '+(topY+2)+' '+(bx-8)+' '+(topY+1)+' Q'+(headX-15)+' '+(topY+4)+' '+headX+' 39 Q'+(headX-15)+' '+(botY-4)+' '+(bx-8)+' '+(botY-1)+' Q'+(tailX+13)+' '+(botY-2)+' '+(tailX+3)+' 39Z" fill="'+f.body+'"/>';
    /* bụng sáng nằm gọn trong thân */
    inner += '<path d="M'+(tailX+17)+' '+(39+bry*.42)+' Q'+bx+' '+(botY-3)+' '+(headX-19)+' '+(39+bry*.38)+' Q'+bx+' '+(39+bry*.74)+' '+(tailX+17)+' '+(39+bry*.42)+'Z" fill="'+f.belly+'" opacity=".78"/>';
    /* da theo loài: trơn bóng (tra, lóc, nheo, trê), vảy lớn (chép, trắm cỏ),
       còn lại vảy nhỏ xếp lớp + đường bên như cá thật */
    if (look.skin === "smooth"){
      inner += '<path d="M'+(tailX+16)+' '+(39-bry*.55)+' Q'+bx+' '+(topY+3)+' '+(headX-24)+' '+(39-bry*.5)+'" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" opacity=".32"/>';
    } else {
      var bigSc = look.skin === "bigscales";
      for (var scRow=0; scRow<3; scRow++){
        for (var scCol=0; scCol<(bigSc?4:5); scCol++){
          var scx = tailX+22+scCol*((brx*2-52)/(bigSc?3:4)) + (scRow%2)*(bigSc?7:5);
          var scy = topY+11+scRow*((bry*2-20)/2);
          var scr = bigSc ? 9 : 6;
          inner += '<path d="M'+(scx-scr*.9)+' '+scy+' a'+scr+' '+scr+' 0 0 0 '+(scr*1.8)+' 0" fill="none" stroke="'+f.fin+'" stroke-width="'+(bigSc?2.1:1.5)+'" opacity="'+(bigSc?.52:.34)+'"/>';
        }
      }
    }
    inner += '<path d="M'+(tailX+12)+' 40 Q'+bx+' 36 '+(headX-20)+' 39" fill="none" stroke="'+f.fin+'" stroke-width="1.8" stroke-dasharray="4 3" opacity=".5"/>'; /* đường bên */
    if (look.pattern === "blotch"){ /* vệt đen dọc thân cá lóc như đầu rắn */
      [[-30,-2,12,6],[-12,4,14,7],[7,-3,13,6],[24,3,10,5]].forEach(function(bp){
        inner += '<ellipse cx="'+(bx+bp[0])+'" cy="'+(39+bp[1])+'" rx="'+bp[2]+'" ry="'+bp[3]+'" fill="#22331a" opacity=".45" transform="rotate(-8 '+(bx+bp[0])+' '+(39+bp[1])+')"/>';
      });
    }
    if (look.pattern === "bands"){ /* sọc cong sặc gấm / diêu hồng / rô phi */
      for (var bd=0; bd<5; bd++){
        var bdx = bx-28+bd*13;
        var bHalf = bry*.8*Math.sqrt(Math.max(.12, 1-Math.pow((bdx-bx)/brx,2)));
        inner += '<path d="M'+bdx+' '+(39-bHalf)+' q7 '+bHalf+' 0 '+(bHalf*2)+'" stroke="'+f.fin+'" stroke-width="4.6" fill="none" opacity=".5"/>';
      }
    }
    if (look.pattern === "lateralstripe"){ /* sọc đen ngang thân cá vược */
      inner += '<path d="M'+(tailX+10)+' 39 Q'+bx+' 35 '+(headX-18)+' 38" fill="none" stroke="#2e4423" stroke-width="5" stroke-linecap="round" opacity=".55"/>';
    }
    if (f.stripes){
      for (var i=0;i<4;i++){
        var sx = bx-24+i*14;
        inner += '<path d="M'+sx+' '+(39-bry*.68)+' q6 '+(bry*.68)+' 0 '+(bry*1.36)+'" stroke="'+f.fin+'" stroke-width="5" fill="none" opacity=".55"/>';
      }
    }
    if (f.spots){
      var sp = [[-26,-6],[-8,4],[8,-8],[22,2],[-16,8],[14,9]];
      sp.forEach(function(p){ inner += '<circle cx="'+(bx+p[0])+'" cy="'+(39+p[1])+'" r="4.5" fill="'+f.fin+'" opacity=".6"/>'; });
    }
    if (f.rainbow){
      var rcols = ["#e23b3b","#F26522","#ffd23f","#16A34A","#0066B3","#7b2ff7"];
      for (var ri=0;ri<6;ri++){
        var rx = bx-30+ri*11;
        inner += '<path d="M'+rx+' '+(39-bry+5)+' q7 '+bry+' 0 '+(bry*2-10)+'" stroke="'+rcols[ri]+'" stroke-width="6" fill="none" opacity=".8"/>';
      }
    }
    /* vây ngực: quạt mỏng trong mờ áp trên sườn thân ngay sau mang,
       đầu vây hướng về đuôi, nằm gọn trong đường bụng */
    var pecBx = headX-24, pecBy = 39+bry*.24, pecTx = headX-46, pecTy = 39+bry*.8;
    inner += '<path d="M'+pecBx+' '+pecBy+' Q'+(pecBx-10)+' '+(pecBy+3)+' '+pecTx+' '+pecTy+' Q'+(pecBx-6)+' '+(pecTy+2)+' '+(pecBx+3)+' '+(pecBy+9)+' Q'+(pecBx+3)+' '+(pecBy+3)+' '+pecBx+' '+pecBy+'Z" fill="'+f.fin+'" opacity=".52"/>';
    inner += '<path d="M'+(pecBx-1)+' '+(pecBy+3)+' L'+(pecTx+3)+' '+(pecTy-1)+' M'+pecBx+' '+(pecBy+5)+' L'+(pecTx+9)+' '+(pecTy+1)+'" stroke="'+f.belly+'" stroke-width="1.4" opacity=".5"/>';
    /* nắp mang cong sau đầu */
    inner += '<path d="M'+(headX-21)+' '+(topY+8)+' Q'+(headX-13)+' 39 '+(headX-21)+' '+(botY-8)+'" stroke="'+f.fin+'" stroke-width="3" fill="none" opacity=".62"/>';
    /* mắt: tròng màu, con ngươi đen, điểm sáng */
    inner += '<circle cx="'+(headX-13)+'" cy="33" r="4.7" fill="#fff" opacity=".92"/>'
      + '<circle cx="'+(headX-12.4)+'" cy="33" r="3.1" fill="'+f.fin+'"/>'
      + '<circle cx="'+(headX-12)+'" cy="33" r="1.8" fill="#1d2521"/>'
      + '<circle cx="'+(headX-13.4)+'" cy="31.5" r="1.1" fill="#fff"/>';
    /* miệng theo loài: rộng (vược, măng), dẹp ngang (tra, nheo), nhỏ (còn lại) */
    if (look.mouth === "big"){
      inner += '<path d="M'+(headX-3)+' 39 Q'+(headX-12)+' 40 '+(headX-14)+' 43 Q'+(headX-9)+' 46 '+(headX-3)+' 45Z" fill="#8a4a3a" opacity=".85"/>'
        + '<path d="M'+(headX-2)+' 38 Q'+(headX-10)+' 42 '+(headX-2)+' 46" fill="none" stroke="'+f.fin+'" stroke-width="2.4" stroke-linecap="round"/>';
    } else if (look.head === "flat" || look.head === "snake"){
      inner += '<path d="M'+(headX-1)+' 44 q-9 4 -19 2" stroke="'+f.fin+'" stroke-width="3" fill="none" stroke-linecap="round"/>';
      inner += '<circle cx="'+(headX-7)+'" cy="'+(look.head === "snake" ? 36 : 37)+'" r="1.7" fill="'+f.fin+'" opacity=".8"/>'; /* lỗ mũi */
    } else {
      inner += '<path d="M'+(headX-2)+' 43 q-6 3 -12 1" stroke="'+f.fin+'" stroke-width="2.7" fill="none" stroke-linecap="round"/>';
    }
    if (f.whiskers){
      if (look.barbel === "short") /* râu ngắn cá chép */
        inner += '<path d="M'+(headX-2)+' 43 q10 -2 15 -9 M'+(headX-2)+' 47 q10 2 15 8" stroke="#8a6a2b" stroke-width="2.2" fill="none" stroke-linecap="round"/>';
      else if (look.barbel === "long") /* râu dài trê, nheo, ngạnh */
        inner += '<path d="M'+(headX-2)+' 41 q19 -7 28 -20 M'+(headX-2)+' 47 q19 3 29 14 M'+(headX-6)+' 49 q12 8 14 18" stroke="#33383f" stroke-width="2.7" fill="none" stroke-linecap="round"/>';
      else
        inner += '<path d="M'+(headX-2)+' 42 q16 -4 24 -14 M'+(headX-2)+' 47 q16 2 25 10" stroke="#33383f" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
    }
    if (f.boss){
      var mx2 = bx+brx-2;
      inner += '<path d="M'+(mx2-16)+' 47 l4 8 4 -7 4 8 4 -9Z" fill="#ffffff"/>';
      inner += '<path d="M'+(bx+brx-24)+' 24 l16 6" stroke="#16280f" stroke-width="4.4" stroke-linecap="round"/>';
      inner += '<circle cx="'+(bx+brx-12)+'" cy="33" r="2" fill="#e23b3b"/>';
      inner += '<path d="M'+(bx-16)+' '+(39-bry-8)+' l5 -13 8 9 7 -14 7 14 8 -9 5 13Z" fill="#ffd23f" stroke="#d99a06" stroke-width="2"/>';
      inner += '<path d="M'+(bx-30)+' 30 l12 8 M'+(bx-18)+' 28 l-10 12" stroke="#e23b3b" stroke-width="3" stroke-linecap="round" opacity=".8"/>';
    }
    if (f.sparkle){
      inner += '<g fill="#fff3b0"><path d="M18 12 l2.4 6 6 2.4 -6 2.4 -2.4 6 -2.4 -6 -6 -2.4 6 -2.4Z"/>'
             + '<path d="M96 8 l1.8 4.6 4.6 1.8 -4.6 1.8 -1.8 4.6 -1.8 -4.6 -4.6 -1.8 4.6 -1.8Z"/>'
             + '<path d="M104 56 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6Z"/></g>';
    }
    return '<svg viewBox="0 0 '+(f.whiskers ? 138 : 124)+' 78" width="'+w+'" height="'+h+'" aria-hidden="true">'+inner+'</svg>';
  }

  /* ---------- Album sưu tập cá ---------- */
  var counts = {};
  FISH.forEach(function(f){ counts[f.id] = 0; });
  /* Lưới album chỉ dựng khi mở pop-up lần đầu rồi dùng lại,
     mở game không phải dựng sẵn 84 ô. */
  var albumBuilt = false;
  function buildAlbumGrid(){
    if (albumBuilt) return;
    albumBuilt = true;
    var grid = $("grid");
    if (!grid) return;
    FISH.forEach(function(f){
    var d = document.createElement("div");
    d.className = "slot"
      + (f.map === "sen" ? " senFish" : f.map === "world" ? " worldFish"
      : f.map === "cloud" ? " cloudFish"
      : (f.map === "xuan" || f.map === "ha" || f.map === "thu" || f.map === "dong") ? " seasonFish" : "")
      + (f.boss ? " bossFish" : "") + (f.eventBoss ? " eventFish" : "");
    d.id = "slot-" + f.id;
    var tag = f.country ? f.country
      : MAPS[f.map].icon + " " + MAPS[f.map].name + " · Cấp " + MAP_REQ[f.map];
    d.dataset.tag = tag;
    d.innerHTML = fishSVG(f, 82)
      + '<div class="name">?</div>'
      + '<div class="mapTag"></div>'
      + (f.rare ? '<div class="rare">' + f.rare + '</div>' : '')
      + '<div class="count" id="count-' + f.id + '">× ?</div>';
      grid.appendChild(d);
    });
  }
  /* Album: loài đã câu hiện hình, tên và số con; chưa câu chỉ bóng mờ ?. */
  function renderCollectionLocks(){
    var got = 0;
    var popCol = $("popCollection");
    if (!albumBuilt || (popCol && popCol.hidden)){
      FISH.forEach(function(f){ if (counts[f.id] > 0) got++; });
      var progress0 = $("albumProgress");
      if (progress0)
        progress0.textContent = "📖 " + got + "/" + FISH.length + " loài";
      return;
    }
    FISH.forEach(function(f){
      var slot = $("slot-" + f.id); if (!slot) return;
      var has = counts[f.id] > 0;
      if (has) got++;
      slot.classList.toggle("got", has);
      slot.classList.toggle("lockedFish", !has);
      var nm = slot.querySelector(".name");
      if (nm) nm.textContent = has ? f.name : "?";
      var tag = slot.querySelector(".mapTag");
      if (tag) tag.textContent = has ? (slot.dataset.tag || "") : "";
      var c = $("count-" + f.id);
      if (c) c.textContent = has ? "× " + counts[f.id] : "× ?";
    });
    var title = $("collectionTitle");
    if (title) title.textContent = "📖 Album";
    var progress = $("albumProgress");
    if (progress) progress.textContent = "📖 " + got + "/" + FISH.length + " loài";
  }
  /* Timeline 4 mốc cấp/map: đã qua sáng, hiện tại nhấp nháy, sắp tới khóa + số cá còn thiếu */
  function renderLevelProgress(){
    var title = $("levelTitle"), nextEl = $("levelNext"), tl = $("lvTimeline");
    if (!title || !tl) return;
    title.textContent = "🏅 Cấp " + level + " · " + LEVELS[level-1].name;
    var maxed = level >= LEVELS.length;
    var nxt = maxed ? null : LEVELS[level];
    nextEl.textContent = maxed ? "👑 " + caught + " 🐟"
      : caught + "/" + nxt.need + " 🐟 → Cấp " + (level + 1) + " " + MAPS[nxt.map].icon;
    var seg = maxed ? 1 : Math.min(1, Math.max(0,
      (caught - LEVELS[level-1].need) / (nxt.need - LEVELS[level-1].need)));
    var fillPct = ((level - 1) + seg) / (LEVELS.length - 1) * 100;
    var html = '<div class="lvLine"><div class="lvFill" style="width:' + fillPct.toFixed(1) + '%"></div></div>';
    LEVELS.forEach(function(L, i){
      var lv = i + 1, cls = lv < level ? "done" : lv === level ? "current" : "locked";
      var sub = lv < level ? "✓"
        : lv === level ? (maxed ? "👑 " + caught + " 🐟" : caught + "/" + nxt.need + " 🐟")
        : "🔒 " + Math.max(0, L.need - caught) + " 🐟";
      html += '<button type="button" class="lvNode ' + cls + '" data-lvmap="' + L.map + '"'
        + ' aria-label="Cấp ' + lv + " " + MAPS[L.map].name + '">'
        + '<span class="lvDot">' + MAPS[L.map].icon + '</span>'
        + '<span class="lvName">Cấp ' + lv + '</span>'
        + '<span class="lvSub">' + sub + '</span></button>';
    });
    tl.innerHTML = html;
    tl.querySelectorAll("[data-lvmap]").forEach(function(b){
      b.addEventListener("click", function(){ ac(); tone(880, .1, "triangle", .12); openPopup("popMap"); });
    });
  }

  /* ---------- Âm thanh ---------- */
  var audio = null, soundOn = true;
  function ac(){
    if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){} }
    if (audio && audio.state === "suspended") audio.resume();
    return audio;
  }
  function tone(freq, dur, type, vol, delay, slideTo){
    if (!soundOn) return; var ctx = ac(); if (!ctx) return;
    var t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol || .18, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + .02);
  }
  function splash(vol){
    if (!soundOn) return; var ctx = ac(); if (!ctx) return;
    var len = ctx.sampleRate * .28, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i=0;i<len;i++) d[i] = (Math.random()*2-1) * (1 - i/len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var flt = ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = 900;
    var g = ctx.createGain(); g.gain.value = vol || .22;
    src.connect(flt); flt.connect(g); g.connect(ctx.destination); src.start();
  }
  /* --- Âm thanh cá & câu cá tạo trực tiếp bằng Web Audio --- */
  function noiseBurst(dur, type, f0, f1, vol, delay){
    if (!soundOn) return; var ctx = ac(); if (!ctx) return;
    var t = ctx.currentTime + (delay || 0);
    var len = Math.max(1, ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i=0;i<len;i++) d[i] = (Math.random()*2-1) * (1 - i/len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var flt = ctx.createBiquadFilter(); flt.type = type || "bandpass"; flt.Q.value = 1.1;
    flt.frequency.setValueAtTime(f0, t);
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol || .15, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(ctx.destination); src.start(t);
  }
  function glub(delay, base, vol){ /* tiếng cá đớp nước "glub" */
    tone(base || 520, .16, "sine", vol || .16, delay || 0, (base || 520) * .42);
    tone((base || 520) * 1.9, .09, "sine", (vol || .16) * .45, (delay || 0) + .02, (base || 520) * .8);
  }
  function nibbleSnd(boss){ /* cá rỉa mồi */
    if (boss){ glub(0, 150, .2); glub(.22, 120, .18); noiseBurst(.3, "lowpass", 500, 160, .12); }
    else { glub(0, 560, .13); glub(.16, 660, .11); }
  }
  function biteSnd(boss){ /* cá đớp mồi cái "chụp" */
    noiseBurst(.12, "bandpass", 1500, 320, .22);
    glub(.03, boss ? 170 : 480, .22);
    splash(boss ? .34 : .24);
    if (boss) bossGrowl();
  }
  function thrashSnd(boss){ /* cá vùng vẫy bắn nước */
    var n = boss ? 4 : 3;
    for (var i=0;i<n;i++){
      noiseBurst(.18, "bandpass", 900 + Math.random()*700, 300, boss ? .2 : .13, i * .13);
      glub(i * .13, 380 + Math.random()*220, .1);
    }
  }
  function reelSnd(){ /* dây rít + máy quay lạch cạch khi kéo */
    for (var i=0;i<4;i++) tone(1700 + i*160, .025, "square", .045, i * .045);
    tone(820 + reel * 7, .14, "sine", .055, 0, 1180 + reel * 8);
  }
  function castSnd(){ noiseBurst(.42, "bandpass", 380, 2600, .13); tone(500, .3, "sine", .08, 0, 980); }
  function landSnd(){ /* cá nhảy lên bờ, quẫy "bạch bạch" */
    splash(.26);
    noiseBurst(.14, "lowpass", 700, 220, .16, .08);
    tone(240, .12, "sine", .14, .1, 130); tone(200, .12, "sine", .12, .26, 115);
  }
  function bossGrowl(){ /* boss gầm/rống trầm rung mặt nước */
    if (!soundOn) return; var ctx = ac(); if (!ctx) return;
    var t = ctx.currentTime, dur = 1.05;
    var o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(82, t);
    o.frequency.exponentialRampToValueAtTime(52, t + dur);
    lfo.frequency.value = 13; lg.gain.value = .07;
    lfo.connect(lg); lg.connect(g.gain);
    g.gain.setValueAtTime(.16, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    var flt = ctx.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = 420;
    o.connect(flt); flt.connect(g); g.connect(ctx.destination);
    o.start(t); lfo.start(t); o.stop(t + dur + .05); lfo.stop(t + dur + .05);
    noiseBurst(.8, "lowpass", 380, 110, .1);
  }
  /* Nhạc nền vui nhộn: giai điệu ngũ cung + bass, lặp nhẹ nhàng */
  var musicTimer = null, musicStep = 0;
  var MELODY = [523,587,659,784, 659,587,523,587, 440,523,587,659, 784,659,587,523,
                523,587,659,784, 880,784,659,587, 659,587,523,440, 523,0,587,0];
  var BASS = [131,175,196,175];
  function musicTick(){
    if (!soundOn) return;
    /* Tiếng trời câu: đêm dế kêu + ếch kêu, mưa rào rào, ngày/hoàng hôn chim hót */
    if (currentWeather === "dem"){
      if (musicStep % 8 === 3){ tone(4200, .06, "sine", .016); tone(4200, .06, "sine", .014, .09); tone(4200, .08, "sine", .012, .18); }
      if (musicStep % 41 === 20) tone(185, .22, "square", .035, 0, 92); /* ếch kêu ộp */
    } else if (currentWeather === "mua"){
      if (musicStep % 5 === 0) noiseBurst(.95, "lowpass", 1500, 850, .042); /* mưa rào rào */
      if (musicStep % 13 === 6) glub(0, 900 + Math.random()*500, .03);     /* giọt mưa plink */
    } else if (musicStep % 47 === 24){
      tone(1568, .1, "sine", .03, 0, 2093); tone(2093, .12, "sine", .026, .13, 1568); /* chim hót */
    }
    var note = MELODY[musicStep % MELODY.length];
    if (currentWeather === "dem" && musicStep % 2 === 1) note = 0; /* đêm nhạc thưa, ru ngủ */
    if (note) tone(note, .24, "triangle", currentWeather === "mua" ? .028 : .038);
    if (musicStep % 8 === 0) tone(BASS[(musicStep/8|0) % BASS.length], .9, "sine", .05);
    if (musicStep % 16 === 14) glub(0, 720, .035); /* bong bóng vui tai */
    musicStep++;
  }
  function startMusic(){
    if (!soundOn || musicTimer) return;
    ac(); musicTick();
    musicTimer = setInterval(musicTick, 265);
  }
  function stopMusic(){ if (musicTimer){ clearInterval(musicTimer); musicTimer = null; } }
  /* Chỉ phát tiếng sau tương tác đầu tiên của người chơi */
  window.addEventListener("pointerdown", function firstTouch(){
    window.removeEventListener("pointerdown", firstTouch);
    if (soundOn){ ac(); startMusic(); }
  });
  $("soundBtn").addEventListener("click", function(){
    soundOn = !soundOn;
    $("soundIcon").textContent = soundOn ? "🔊" : "🔇";
    if (soundOn){ tone(660, .12, "sine", .15); startMusic(); }
    else stopMusic();
    saveProgress();
    closePopups(); /* chọn xong tự đóng bảng Cài đặt, quay lại câu */
  });

  /* ---------- Trạng thái game ---------- */
  var state = "idle"; // idle | casting | waiting | bite | reeling | reveal
  /* Chuyển động nhân vật theo trạng thái câu: chỉ gắn/gỡ class,
     CSS lo phần biến đổi. Thẻ tên trên đầu cập nhật theo tên hồ sơ. */
  var kidEl = null, kidMotionTimer = 0, kidKeoShown = -1;
  var KID_MOTIONS = ["nvCho","nvNem","nvCan","nvKeo","nvMung","nvXu",
    "nvRia","nvGiat","nvDon","nvThaCa","nvKyNang","nvVip","nvDap","nvThu"];
  function setKidMotion(cls, ms){
    if (!kidEl) kidEl = $("kid");
    if (!kidEl) return;
    KID_MOTIONS.forEach(function(c){ kidEl.classList.remove(c); });
    if (cls) kidEl.classList.add(cls);
    clearTimeout(kidMotionTimer);
    if (cls && ms) kidMotionTimer = setTimeout(function(){
      kidEl.classList.remove(cls);
    }, ms);
  }
  /* Động tác ngắn theo nút/sự kiện: gắn ngay, bấm liên tục thì
     khởi động lại nhịp; xong trả về tư thế nền của trạng thái. */
  var kidPulseTimer = 0;
  function pulseKid(cls, ms, restore){
    if (!kidEl) kidEl = $("kid");
    if (!kidEl) return;
    kidEl.classList.remove(cls);
    void kidEl.getBoundingClientRect(); /* restart animation */
    kidEl.classList.add(cls);
    clearTimeout(kidPulseTimer);
    kidPulseTimer = setTimeout(function(){
      kidEl.classList.remove(cls);
      if (restore) setKidMotion(restore);
    }, ms);
  }
  function capNhatTheTen(){
    var t = $("kidNameText"), bg = $("kidNameBg");
    if (!t || !bg) return;
    var name = playerName || "Khách";
    if (name.length > 16) name = name.slice(0, 15) + "…";
    t.textContent = name;
    var w = Math.max(52, Math.min(138, name.length * 7.4 + 22));
    bg.setAttribute("x", -w/2); bg.setAttribute("width", w);
  }
  var score = 0, caught = 0, bestSize = 0, bestName = "";
  /* Lượt chơi nằm trong hồ sơ người chơi, tự lưu trên trình duyệt */
  var plays = 0;
  function countPlay(){
    plays++;
    ensureWeek();
    var prevLuotTuan = luotTuan;
    luotTuan++;
    var lines = [];
    var chamLuot = vuaChamMoc(plays - 1, plays, MOC_LUOT_VS);
    if (chamLuot && !laTenVinhDanh(playerName))
      lines.push("🎮 Đạt " + fmtSo(chamLuot) + " lượt");
    var chamDocQuyen = mocDocQuyenVuaCham(plays - 1, plays,
      1000, TRAN_MOC_LUOT);
    if (chamDocQuyen)
      lines.push("🎮 " + fmtSo(chamDocQuyen) + " lượt");
    var chamTuan = vuaChamMoc(prevLuotTuan, luotTuan, MOC_LUOT_TUAN);
    if (chamTuan)
      lines.push("📅 🎮 Đạt " + fmtSo(chamTuan) + " lượt tuần này");
    if (lines.length) celebrate(lines);
    $("plays").textContent = plays;
    refreshHonorAndSkills(); /* chạm mốc lượt là huy hiệu/quà cập nhật ngay */
    saveProgress();
  }
  var bobber = {x:0, y:0, baseY:0};
  var currentFish = null, timers = [], reel = 0, lastTick = 0;
  /* Boss: gộp chiêu của hai khu (bơi nhanh / nằm yên dưới hồ / nấp bên tảng đá).
     Boss sự kiện có tất cả chiêu đó + 6 chiêu riêng + 1 chiêu cuối khi nổi giận. */
  var BOSS_SKILLS = {
    /* --- 3 chiêu chung của ao nhà + hồ sen --- */
    dash:{status:"⚡ BOSS bơi nhanh trên mặt nước!", move:"dash", dur:2400, drain:1.45, gain:.8,
      hint:"💪 KÉO liên tục!", tone:[523,1047,"sawtooth"]},
    sink:{status:"🌊 BOSS nằm yên dưới hồ!", move:"sink", dur:2800, drain:.55, gain:.45,
      hint:"💪 KÉO liên tục!", tone:[196,98,"sine"]},
    rock:{status:"🪨 BOSS nấp yên bên tảng đá!", move:"rock", dur:2800, drain:1.3, gain:.85,
      hint:"💪 KÉO liên tục!", tone:[262,175,"triangle"]},
    guard:{status:"🛡️ GÁC AO! Chặn 60% sức kéo của bạn!", move:"still", dur:2600, drain:.7, gain:.4,
      hint:"🛡️ Đang gác · KÉO hết sức!", tone:[392,392,"square"]},
    /* --- Chiêu riêng của Cá Sấu Hỏa Tiễn Cầu Vồng --- */
    tailwhip:{status:"🌊 CÁ SẤU quẫy đuôi tạo sóng!", move:"wave", dur:2500, drain:1.72, gain:.72,
      hint:"💪 KÉO liên tục!", tone:[330,660,"sine"]},
    deathroll:{status:"🌀 CÁ SẤU lăn xoáy tử thần!", move:"circle", dur:2800, drain:1.55, gain:.52,
      hint:"💪 KÉO liên tục!", tone:[440,110,"sawtooth"]},
    snap:{status:"🦷 CÁ SẤU đớp hàm răng cầu vồng!", move:"jitter", dur:2200, drain:1.95, gain:.76,
      hint:"💪 KÉO liên tục!", tone:[880,440,"square"]},
    spray:{status:"🌈 CÁ SẤU phun nước cầu vồng!", move:"spray", dur:2600, drain:1.1, gain:.65,
      hint:"💪 KÉO liên tục!", tone:[659,1319,"sine"]},
    roar:{status:"📣 CÁ SẤU gầm rung cả mặt hồ!", move:"wave", dur:2400, drain:1.3, gain:.7,
      hint:"💪 KÉO liên tục!", tone:[98,196,"sawtooth"]},
    rainbowArrow:{status:"🏹 CÁ SẤU phóng hỏa tiễn cầu vồng!", move:"arrow", dur:2400, drain:1.62, gain:.57,
      hint:"💪 KÉO liên tục!", tone:[1047,2093,"triangle"]},
    crocUlt:{status:"🌈 CHIÊU CUỐI: HỎA TIỄN CẦU VỒNG!!!", move:"arrow", dur:3400, drain:1.8, gain:.48,
      hint:"⚡ Kỹ năng · KÉO hết sức!", tone:[147,1175,"sawtooth"]},
    /* --- Chiêu riêng của Cá Piranha Khổng Lồ Cầu Vồng --- */
    frenzy:{status:"🐟 Đàn piranha con cắn dây!", move:"jitter", dur:2600, drain:1.84, gain:.72,
      hint:"💪 KÉO liên tục!", tone:[1175,587,"square"]},
    whirlpool:{status:"🌪️ PIRANHA tạo xoáy nước!", move:"circleRev", dur:2800, drain:1.3, gain:.55,
      hint:"💪 KÉO liên tục!", tone:[392,98,"sine"]},
    leap:{status:"🐬 PIRANHA nhảy vồ lên mặt nước!", move:"leap", dur:2400, drain:1.45, gain:.7,
      hint:"💪 KÉO liên tục!", tone:[523,1568,"triangle"]},
    bitechain:{status:"🦷 PIRANHA cắn liên hoàn!", move:"jerk", dur:2400, drain:2.0, gain:.76,
      hint:"💪 KÉO liên tục!", tone:[1568,784,"square"]},
    bubbleShield:{status:"🫧 PIRANHA dựng khiên bong bóng cầu vồng!", move:"still", dur:3000, drain:.6, gain:.4,
      hint:"💪 KÉO liên tục!", tone:[880,1760,"sine"]},
    redEyes:{status:"👁️ PIRANHA mắt đỏ tăng tốc!", move:"dashFast", dur:2200, drain:1.65, gain:.75,
      hint:"💪 KÉO liên tục!", tone:[659,1319,"sawtooth"]},
    piraUlt:{status:"🌈 CHIÊU CUỐI: BÃO RĂNG CẦU VỒNG!!!", move:"jitter", dur:3400, drain:1.9, gain:.48,
      hint:"⚡ Kỹ năng · KÉO hết sức!", tone:[175,1397,"sawtooth"]}
  };
  var SKILL_NAMES = {dash:"Bơi Nhanh", sink:"Nằm Yên Dưới Nước", rock:"Nấp Bên Tảng Đá",
    guard:"🛡️ Gác Ao chặn 60% sức kéo", tailwhip:"Quẫy Đuôi Tạo Sóng",
    whirlpool:"Xoáy Nước", leap:"Nhảy Vồ", spray:"Phun Nước"};
  function bossCls(){ return currentFish && currentFish.eventBoss ? "rainbow" : "boss"; }
  var bossSkill = null, bossSkillEnd = 0, nextBossSkillAt = 0, lastBossSkill = "";
  var bossStunUntil = 0, bossEnraged = false, weakenUntil = 0, justUnlockedSkill = "";
  /* Kỹ năng người chơi: câu được boss mới mở khóa, càng lên cấp càng mạnh.
     Cá/boss cũng khôn và mạnh dần theo cấp của map và cấp người chơi. */
  var skillCdUntil = {power:0, whirl:0, storm:0, vip:0};
  var vipUntil = 0; /* Hào Quang Cầu Vồng VIP của Khôi đang chạy tới lúc này */
  function fishTier(f){ return MAP_REQ[f.map] || 1; }
  function pullMul(){ return 1 + (level - 1) * .12; }        /* Kéo cấp cao khỏe hơn */
  function jerkMul(){ return 1 + (level - 1) * .1; }         /* Giật cấp cao có thêm thời gian */
  function weakenDur(){ return 6000 + (level - 1) * 1500; }
  function weakenCd(){ return Math.max(8000, 14000 - (level - 1) * 1500); }
  function stunDur(){ return 3000 + (level - 1) * 800; }
  function stunCd(){ return Math.max(7500, 12000 - (level - 1) * 1200); }
  function stormUnlocked(){ return level >= 3; }
  function stormPower(){ return level >= 4 ? 21 : 15; }
  function stormCd(){ return level >= 4 ? 15000 : 18000; }
  /* Quà VIP riêng của Khôi: 6 giây kéo khỏe hơn 20%, cá kéo yếu
     đi 40%, hồi 35 giây. Không choáng, không cộng thẳng thanh
     kéo, không hủy chiêu boss nên mạnh vừa phải, không phá game. */
  function vipDur(){ return 6000; }
  function vipCd(){ return 35000; }
  function vipActive(){ return hasKhoiVipGift() && performance.now() < vipUntil; }
  function vipLeft(){ return Math.max(0, Math.ceil((vipUntil - performance.now())/1000)); }
  var bossScale = 1, surgeAt = 0; /* boss mạnh thêm theo cấp người chơi */
  var SKILLS = {
    power:{icon:"🌿", short:"Làm Yếu", name:"Làm Yếu Sức Cá", unlockFish:"bossao",
           unlockText:"Thắng BOSS Lóc Chúa Ao Nhà"},
    whirl:{icon:"🌀", short:"Làm Choáng", name:"Làm Choáng Cá", unlockFish:"bosssen",
           unlockText:"Thắng BOSS Tra Chúa Hồ Sen"},
    vip:{icon:"👑", short:"VIP Cầu Vồng", name:"Hào Quang Cầu Vồng VIP"}
  };
  function skillUnlocked(key){
    if (key === "vip") return hasKhoiVipGift();
    return counts[SKILLS[key].unlockFish] > 0;
  }
  function skillLeft(key){ return Math.max(0, Math.ceil((skillCdUntil[key] - performance.now())/1000)); }
  function specialReady(){
    return (skillUnlocked("vip") && skillLeft("vip") === 0)
        || (skillUnlocked("power") && skillLeft("power") === 0)
        || (skillUnlocked("whirl") && skillLeft("whirl") === 0)
        || (stormUnlocked() && skillLeft("storm") === 0);
  }
  /* Màn hình câu gọn tối đa: chỉ nút chính quăng/kéo + bong bóng Kỹ năng.
     Khi đang kéo cá (nhất là đấu boss) mới hiện tối đa 2 kỹ năng quan
     trọng nhất đã mở khóa, dạng nút gọn một hàng; còn lại nằm trong pop-up. */
  var skillRenderKey = "";
  function renderSkills(){
    var pop = $("popSkills");
    var key = state + "|" + level + "|" + skillUnlocked("power") + skillUnlocked("whirl")
      + "|" + skillUnlocked("vip")
      + "|" + skillLeft("power") + "|" + skillLeft("whirl") + "|" + skillLeft("storm")
      + "|" + skillLeft("vip") + "|" + vipLeft()
      + "|" + (currentFish && currentFish.boss ? "boss" : "")
      + "|" + (pop && !pop.hidden ? "pop" : "");
    if (key === skillRenderKey) return;
    skillRenderKey = key;
    var bubble = document.querySelector(".bubble.b-skill");
    if (bubble) bubble.classList.toggle("ready", state === "reeling" && specialReady());
    var bar = $("quickSkills");
    if (bar){
      var picks = [];
      if (state === "reeling"){
        var order = (currentFish && currentFish.boss)
          ? ["vip", "whirl", "power", "storm"]
          : ["vip", "storm", "whirl", "power"];
        var unlockedSkills = order.filter(function(k){
          return k === "storm" ? stormUnlocked() : skillUnlocked(k);
        });
        /* Ưu tiên chiêu đang dùng được; VIP hồi lâu nên khi đang
           hồi sẽ nhường nút nhanh cho chiêu khác, vẫn giữ tối đa 2 nút. */
        picks = unlockedSkills.filter(function(k){ return skillLeft(k) === 0; })
          .concat(unlockedSkills.filter(function(k){ return skillLeft(k) > 0; }))
          .slice(0, 2);
      }
      bar.innerHTML = "";
      bar.classList.toggle("show", picks.length > 0);
      picks.forEach(function(k){
        var meta = k === "storm"
          ? {icon:"🌪️", short:"Xoáy Nước"} : SKILLS[k];
        var left = skillLeft(k);
        var b = document.createElement("button");
        b.type = "button";
        b.className = "quickSkill"
          + (k === "vip" ? " vip" : k === "power" ? "" : " whirl");
        b.disabled = left > 0;
        b.textContent = meta.icon + " " + meta.short
          + (k === "vip" && vipActive() ? " · đang chạy " + vipLeft() + "s"
            : left > 0 ? " · " + left + "s" : "");
        b.setAttribute("aria-label", meta.short
          + (k === "vip" && vipActive() ? ", đang chạy còn " + vipLeft() + " giây"
            : left > 0 ? ", đang hồi chiêu " + left + " giây" : ""));
        b.addEventListener("click", function(){ useSkill(k); });
        bar.appendChild(b);
      });
    }
    if (pop && !pop.hidden) renderSkillPopup();
  }
  /* Pop-up kỹ năng: thẻ lớn dễ bấm, chọn xong đóng và dùng ngay;
     đang hồi chiêu thì thẻ mờ kèm số giây, chưa mở thì hiện cách mở. */
  function renderSkillPopup(){
    var wrap = $("skillList"); if (!wrap) return;
    function pick(icon, name, tier, desc, stateText, usable, action){
      var b = document.createElement("button");
      b.type = "button"; b.className = "skillPick"; b.disabled = !usable;
      b.innerHTML = '<span class="skIcon">' + icon + '</span>' + name
        + '<small>' + tier + ' · ' + desc + '</small>'
        + '<span class="skState">' + stateText + '</span>';
      b.setAttribute("aria-label", name + ". " + desc + ". " + stateText);
      if (usable) b.addEventListener("click", function(){
        closePopups();
        action();
      });
      return b;
    }
    function specialState(unlocked, key){
      if (!unlocked) return null;
      var left = skillLeft(key);
      if (left > 0) return {text:"⏳ Hồi chiêu " + left + "s", usable:false};
      if (state !== "reeling") return {text:"Khi dính cá mới dùng", usable:false};
      return {text:"▶ Dùng ngay", usable:true};
    }
    var grid = document.createElement("div");
    grid.className = "skillGrid";
    grid.appendChild(pick("🎣", "Kéo", "cấp " + level,
      "sức kéo ×" + pullMul().toFixed(2),
      state === "reeling" ? "▶ Kéo ngay" : "Nút KÉO khi dính cá",
      state === "reeling", function(){ btn.click(); }));
    grid.appendChild(pick("⚡", "Giật", "cấp " + level,
      "thời gian giật ×" + jerkMul().toFixed(2),
      state === "bite" ? "▶ Giật ngay" : "Giật khi phao chìm hẳn",
      state === "bite", function(){ btn.click(); }));
    ["power", "whirl"].forEach(function(k){
      var sk = SKILLS[k], unlocked = skillUnlocked(k);
      var desc = k === "power"
        ? "cá yếu " + (weakenDur()/1000) + "s, hồi " + (weakenCd()/1000) + "s"
        : "cá choáng " + (stunDur()/1000) + "s, hồi " + (stunCd()/1000) + "s";
      var st = specialState(unlocked, k);
      grid.appendChild(pick(sk.icon, sk.name,
        unlocked ? "cấp " + level : "chưa mở",
        unlocked ? desc : sk.unlockText,
        st ? st.text : "🔒 Chưa mở khóa",
        !!(st && st.usable), function(){ useSkill(k); }));
    });
    var stormSt = specialState(stormUnlocked(), "storm");
    grid.appendChild(pick("🌪️", "Xoáy Nước Thần",
      stormUnlocked() ? "cấp " + (level - 2) : "chưa mở",
      stormUnlocked()
        ? "cuốn cá lên +" + stormPower() + ", hồi " + (stormCd()/1000) + "s"
        : "Lên cấp 3 để mở khóa",
      stormSt ? stormSt.text : "🔒 Chưa mở khóa",
      !!(stormSt && stormSt.usable), function(){ useSkill("storm"); }));
    var vipUnlocked = hasKhoiVipGift();
    var vipSt = vipActive()
      ? {text:"🌈 Đang chạy · còn " + vipLeft() + "s", usable:false}
      : specialState(vipUnlocked, "vip");
    var vipCard = pick("👑", "Hào Quang Cầu Vồng VIP",
      vipUnlocked ? "🎁 Quà của Khôi" : "🎁 Quà riêng của Khôi",
      "thành tích 2.000 lượt + 1.000.000 điểm · kéo +20%, cá kéo yếu đi 40% trong "
        + (vipDur()/1000) + "s, hồi " + (vipCd()/1000) + "s",
      vipSt ? vipSt.text : "🔒 Chỉ đúng tên/máy của Khôi",
      !!(vipSt && vipSt.usable), function(){ useSkill("vip"); });
    vipCard.classList.add("vipSkill");
    grid.appendChild(vipCard);
    wrap.innerHTML = "";
    wrap.appendChild(grid);
  }
  /* Hồi chiêu đếm giây ngay trong pop-up và trên nút nhanh */
  setInterval(function(){
    if (document.hidden) return;
    var pop = $("popSkills");
    if ((pop && !pop.hidden) || state === "reeling") renderSkills();
  }, 500);
  function hideBoss(){
    bossSkill = null; bossEnraged = false; bossStunUntil = 0;
    $("bossLayer").style.display = "none";
    document.querySelector(".sceneWrap").classList.remove("shake");
  }
  function useSkill(k){
    if (state !== "reeling" || skillLeft(k) > 0) return;
    pulseKid(k === "vip" ? "nvVip" : "nvKyNang", 580, "nvKeo");
    if (k === "power"){
      if (!skillUnlocked("power")) return;
      skillCdUntil.power = performance.now() + weakenCd();
      weakenUntil = performance.now() + weakenDur();
      setStatus("🌿 LÀM YẾU SỨC CÁ cấp " + level + "! Kéo mau!", "boss");
      hint.textContent = "💪 KÉO liên tục!";
      splash(.24); ripple(bobber.x, bobber.y+6, true); splashDrops(bobber.x, bobber.y, 14);
      tone(659, .3, "triangle", .2, 0, 330); tone(440, .35, "triangle", .18, .16, 262);
      if (navigator.vibrate) navigator.vibrate(50);
    } else if (k === "whirl"){
      if (!skillUnlocked("whirl")) return;
      skillCdUntil.whirl = performance.now() + stunCd();
      bossStunUntil = performance.now() + stunDur();
      bossSkill = null;
      nextBossSkillAt = bossStunUntil + 900;
      setStatus("🌀 LÀM CHOÁNG CÁ cấp " + level + "! Kéo mau!", "boss");
      splash(.32); ripple(bobber.x, bobber.y+6, true); ripple(bobber.x, bobber.y+6, true);
      splashDrops(bobber.x, bobber.y, 22);
      tone(880, .4, "sine", .2, 0, 220); tone(1175, .35, "sine", .16, .12, 330);
      if (navigator.vibrate) navigator.vibrate([40,40,40]);
    } else if (k === "storm"){
      if (!stormUnlocked()) return;
      skillCdUntil.storm = performance.now() + stormCd();
      bossStunUntil = Math.max(bossStunUntil, performance.now() + (level >= 4 ? 2500 : 1500));
      bossSkill = null;
      nextBossSkillAt = bossStunUntil + 900;
      reel = Math.min(99, reel + stormPower());
      setStatus("🌪️ XOÁY NƯỚC THẦN cấp " + (level - 2) + "! Cuốn cá lên!", "boss");
      hint.textContent = "🌀 KÉO liên tục!";
      splash(.4); ripple(bobber.x, bobber.y+6, true); ripple(bobber.x, bobber.y+6, true);
      splashDrops(bobber.x, bobber.y, 30);
      tone(330, .55, "sawtooth", .16, 0, 1320); tone(660, .5, "triangle", .14, .12, 1760);
      if (navigator.vibrate) navigator.vibrate([50,40,50]);
      updateReelBar();
    } else if (k === "vip"){
      if (!hasKhoiVipGift()) return;
      skillCdUntil.vip = performance.now() + vipCd();
      vipUntil = performance.now() + vipDur();
      setStatus("👑 HÀO QUANG CẦU VỒNG VIP của Khôi! Kéo mau!", "boss");
      hint.textContent = "🌈 Kéo +20% · cá yếu đi 40% · 6s";
      splash(.3); ripple(bobber.x, bobber.y+6, true);
      splashDrops(bobber.x, bobber.y, 18);
      tone(784, .28, "triangle", .18, 0, 1175);
      tone(1047, .32, "triangle", .16, .12, 1568);
      tone(1319, .36, "sine", .14, .24, 2093);
      if (navigator.vibrate) navigator.vibrate([35,35,35]);
    } else return;
    skillRenderKey = "";
    renderSkills();
  }
  var ROD_HANDLE = {x:167, y:268}, ROD_TIP = {x:262, y:128}; /* tay cầm + đầu cần của nhân vật nghiêng */

  var statusEl = $("status"), btn = $("actionBtn"), hint = $("hint");
  function setStatus(text, cls){
    statusEl.textContent = text;
    statusEl.className = cls || "";
    statusEl.classList.add("pop");
    setTimeout(function(){ statusEl.classList.remove("pop"); }, 160);
  }
  function later(fn, ms){ var t = setTimeout(fn, ms); timers.push(t); return t; }
  function clearTimers(){ timers.forEach(clearTimeout); timers = []; }

  /* ---------- Đồ câu: chọn mồi / cần / dây / chì / phao ---------- */
  function applyGear(){
    $("rodPath").setAttribute("stroke", selected.rod.color);
    $("rodPath").setAttribute("stroke-width", selected.rod.width || 6);
    var line = $("line");
    line.setAttribute("stroke", selected.line.color);
    line.setAttribute("stroke-width", selected.line.width);
    $("bobberTop").setAttribute("fill", selected.bobber.top);
    $("bobberStem").setAttribute("fill", selected.bobber.stem);
    var glowBoost = currentWeather === "dem" ? .9
      : currentWeather === "mua" ? .45
      : currentWeather === "hoanghon" ? .5 : 0;
    $("bobberGlow").setAttribute("opacity", Math.max(selected.bobber.glow, glowBoost));
    $("bobberGlow").setAttribute("r", currentWeather === "dem" ? 24 : 17);
    var sk = $("sinker"), sz = selected.sinker.size;
    sk.setAttribute("x", -sz/2); sk.setAttribute("width", sz);
    sk.setAttribute("height", sz + 3);
    if (selected.hook){
      $("hookShape").setAttribute("stroke", selected.hook.color);
      $("hookShape").setAttribute("stroke-width", selected.hook.width);
    }
    var reelEl = $("rodReel");
    if (reelEl){
      reelEl.setAttribute("r", selected.rod.machine ? 14 : 9);
      reelEl.setAttribute("fill", selected.rod.machine ? "#7b2ff7" : "#444");
      reelEl.setAttribute("stroke", selected.rod.machine ? "#ffd23f" : "#999");
    }
  }
  function renderRods(){
    var opts = $("rodOpts");
    if (!opts) return;
    opts.innerHTML = "";
    RODS_BY_MAP[currentMap].forEach(function(rod){
      var owned = !!ownedRods[rod.id];
      var b = document.createElement("button");
      b.className = "gearOpt" + (selected.rod === rod ? " on" : "");
      b.textContent = owned ? rod.name : "🔒 " + rod.name + " · " + rod.price + "⭐";
      b.setAttribute("aria-pressed", selected.rod === rod ? "true" : "false");
      b.addEventListener("click", function(){
        if (!ownedRods[rod.id]){
          if (score >= rod.price){
            score -= rod.price;
            $("score").textContent = score;
            refreshHonorAndSkills(); /* tiêu điểm không làm mất mốc/quà VIP */
            ownedRods[rod.id] = true;
            chosenRod[currentMap] = rod;
            selected.rod = rod;
            renderRods(); applyGear(); confetti(); saveProgress();
            $("gearDesc").textContent = "🎉 " + rod.name + " · còn " + score + "⭐";
            hint.textContent = $("gearDesc").textContent;
            closePopupSoon("popGear", 650);
            setStatus("🎣 " + rod.name);
            tone(784, .15, "triangle", .2); tone(988, .15, "triangle", .2, .12);
            tone(1319, .3, "triangle", .22, .24);
          } else {
            $("gearDesc").textContent = "🔒 " + rod.price + "⭐ · thiếu " + (rod.price - score) + "⭐";
            tone(330, .2, "sine", .14, 0, 220);
          }
          return;
        }
        chosenRod[currentMap] = rod;
        selected.rod = rod;
        renderRods(); applyGear(); saveProgress();
        $("gearDesc").textContent = "";
        hint.textContent = "";
        tone(740, .1, "triangle", .14);
        closePopupSoon("popGear", 450);
      });
      opts.appendChild(b);
    });
  }
  (function buildGear(){
    var wrap = $("gearRows");
    GEAR.forEach(function(cat, catIdx){
      var row = document.createElement("div"); row.className = "gearRow";
      var lab = document.createElement("div"); lab.className = "gearLabel"; lab.textContent = cat.label;
      var opts = document.createElement("div"); opts.className = "gearOpts";
      cat.items.forEach(function(item){
        var b = document.createElement("button");
        b.className = "gearOpt" + (selected[cat.key] === item ? " on" : "");
        b.setAttribute("data-gear-key", cat.key);
        b.setAttribute("data-gear-id", item.id);
        b.textContent = item.name;
        b.setAttribute("aria-pressed", selected[cat.key] === item ? "true" : "false");
        b.addEventListener("click", function(){
          if (item.unlock && !ownedBaits[item.id]){
            if (gold < item.unlock){
              $("gearDesc").textContent = "🔒 " + item.name + " · " + item.unlock + "🪙 · thiếu " + (item.unlock - gold)
                + "🪙 nữa là mở được!";
              tone(330, .2, "sine", .14, 0, 220);
              return;
            }
            gold -= item.unlock; ownedBaits[item.id] = true;
            updateGoldUI(true); confetti();
            $("gearDesc").textContent = "🎉 Mở được " + item.name + " · còn " + gold + "🪙";
            tone(784, .15, "triangle", .2); tone(1047, .15, "triangle", .2, .12);
            refreshGearLabels();
          }
          selected[cat.key] = item;
          var sibs = opts.children;
          for (var i=0;i<sibs.length;i++){
            sibs[i].classList.toggle("on", sibs[i] === b);
            sibs[i].setAttribute("aria-pressed", sibs[i] === b ? "true" : "false");
          }
          $("gearDesc").textContent = "";
          hint.textContent = "";
          applyGear(); saveProgress();
          tone(740, .1, "triangle", .14);
          closePopupSoon("popGear", 450);
        });
        opts.appendChild(b);
      });
      row.appendChild(lab); row.appendChild(opts); wrap.appendChild(row);
      if (catIdx === 0){
        var rodRow = document.createElement("div"); rodRow.className = "gearRow";
        var rodLab = document.createElement("div"); rodLab.className = "gearLabel";
        rodLab.textContent = "🎣 Cần câu";
        var rodOpts = document.createElement("div"); rodOpts.className = "gearOpts"; rodOpts.id = "rodOpts";
        rodRow.appendChild(rodLab); rodRow.appendChild(rodOpts); wrap.appendChild(rodRow);
        renderRods();
      }
    });
    $("gearDesc").textContent = "";
  })();
  function refreshGearLabels(){
    document.querySelectorAll("[data-gear-key]").forEach(function(b){
      var cat = GEAR.filter(function(c){ return c.key === b.getAttribute("data-gear-key"); })[0];
      if (!cat) return;
      var item = cat.items.filter(function(it){ return it.id === b.getAttribute("data-gear-id"); })[0];
      if (!item) return;
      b.textContent = (item.unlock && !ownedBaits[item.id])
        ? "🔒 " + item.name + " · " + item.unlock + "🪙" : item.name;
    });
  }
  refreshGearLabels();


  /* ---------- Trời câu: vẽ trăng sao, mưa, đèn pin ---------- */
  var rainDrops = [];
  (function buildWeatherFx(){
    var sky = $("weatherSky"), i;
    var stars = el("g", {id:"starLayer"}, sky);
    for (i=0;i<85;i++){
      el("circle", {cx:Math.random()*800, cy:Math.random()*248,
        r:(.9+Math.random()*1.7).toFixed(1), fill:"#ffffff",
        opacity:(.45+Math.random()*.55).toFixed(2)}, stars);
    }
    var moon = el("g", {id:"moonLayer"}, sky);
    el("circle", {cx:688, cy:72, r:52, fill:"#fff3b0", opacity:".22"}, moon);
    el("circle", {cx:688, cy:72, r:34, fill:"#f7f3d9"}, moon);
    el("circle", {cx:676, cy:62, r:7, fill:"#e3dcba"}, moon);
    el("circle", {cx:698, cy:84, r:5, fill:"#e3dcba"}, moon);
    el("circle", {cx:702, cy:56, r:4, fill:"#e3dcba"}, moon);
    var water = $("weatherWater");
    el("ellipse", {id:"sunReflect", cx:640, cy:394, rx:96, ry:14, fill:"#ff8a3d", opacity:".42", style:"display:none"}, water);
    el("ellipse", {id:"sunReflect2", cx:640, cy:424, rx:62, ry:9, fill:"#ffb36b", opacity:".35", style:"display:none"}, water);
    el("ellipse", {id:"moonReflect", cx:688, cy:388, rx:72, ry:11, fill:"#dfeaff", opacity:".34", style:"display:none"}, water);
    var rain = $("rainLayer");
    for (i=0;i<85;i++){
      var d = {x:-20+Math.random()*840, y:-40+Math.random()*560,
               len:14+Math.random()*11, speed:9+Math.random()*6.5};
      d.line = el("line", {x1:d.x, y1:d.y, x2:d.x-4.5, y2:d.y+d.len}, rain);
      rainDrops.push(d);
    }
    applyPerfCounts();
  })();
  var WEATHER_LOOK = {
    hoanghon:{sky:["#7b5ea7","#ffb36b"], water:["#3a8fb0","#1f6f8c","#144a66"], shade:.12,
      sun:[640,240,54,"#ff8a3d",1], cloud:"#ffd9c4"},
    mua:{sky:["#6f8ea6","#c7d8e2"], water:["#2e8aa8","#1c6d8c","#0f4d66"], shade:.18,
      sun:[688,72,40,"#dfe9ee",.3], cloud:"#8fa8ba"},
    dem:{sky:["#05162b","#123a5c"], water:["#0d4258","#082f47","#041e30"], shade:.34,
      sun:[688,72,40,"#ffffff",0], cloud:"#1d3d5c"}
  };
  function applyWeather(silent){
    var w = weatherDef(), look = MAP_LOOK[currentMap] || MAP_LOOK.ao;
    var pal = WEATHER_LOOK[w.id];
    var sky = pal ? pal.sky : look.sky, water = pal ? pal.water : look.water;
    $("skyStop1").setAttribute("stop-color", sky[0]);
    $("skyStop2").setAttribute("stop-color", sky[1]);
    $("waterStop1").setAttribute("stop-color", water[0]);
    $("waterStop2").setAttribute("stop-color", water[1]);
    $("waterStop3").setAttribute("stop-color", water[2]);
    var sun = $("sunCircle");
    if (pal){
      sun.setAttribute("cx", pal.sun[0]); sun.setAttribute("cy", pal.sun[1]);
      sun.setAttribute("r", pal.sun[2]); sun.setAttribute("fill", pal.sun[3]);
      sun.setAttribute("opacity", pal.sun[4]);
      $("cloudGroup").setAttribute("fill", pal.cloud);
      $("weatherShade").setAttribute("opacity", pal.shade);
    } else {
      sun.setAttribute("cx", 688); sun.setAttribute("cy", 72);
      sun.setAttribute("r", 40); sun.setAttribute("fill", "url(#sunG)");
      sun.setAttribute("opacity", 1);
      $("cloudGroup").setAttribute("fill", "#ffffff");
      $("weatherShade").setAttribute("opacity", 0);
    }
    $("weatherSky").style.display = (w.id === "dem" || w.id === "hoanghon") ? "" : "none";
    var star = $("starLayer"); if (star) star.setAttribute("opacity", w.id === "dem" ? 1 : .35);
    var moon = $("moonLayer"); if (moon) moon.style.display = w.id === "dem" ? "" : "none";
    $("rainLayer").style.display = w.id === "mua" ? "" : "none";
    ["sunReflect","sunReflect2"].forEach(function(id){
      var n = $(id); if (n) n.style.display = w.id === "hoanghon" ? "" : "none";
    });
    var mr = $("moonReflect"); if (mr) mr.style.display = w.id === "dem" ? "" : "none";
    var lamp = $("nightLamp");
    lamp.style.display = (w.id === "dem" || w.id === "hoanghon") ? "" : "none";
    lamp.setAttribute("opacity", w.id === "dem" ? 1 : .45);
    applyGear(); /* phao phát sáng mạnh hơn khi đêm/mưa */
    renderStylePopup();
    if (!silent){
      if (state === "idle"){ setStatus(w.status); hint.textContent = w.hint; }
      saveProgress();
    }
  }

  /* ---------- Trang phục: tóc + áo quần cơ bản có sẵn, thêm đồ đẹp dần ----------
     Mặc thật trên nhân vật ở mọi cảnh: câu thường, kéo cá, bay chong chóng
     tre và thẻ xem trước trong pop-up. Món nào chưa sắm thì không hiện:
     chưa mũ thì thấy tóc học sinh, chưa kính thì thấy rõ mắt, chưa ủng
     thì đi dép/giày. Bộ chuyên nghiệp có viền vàng + tia lấp lánh nhẹ. */
  function hasItem(o, k){ return !!(o.items && o.items[k]); }
  function outfitPreview(o, big){
    var it = o.items || {};
    var hat = "";
    if (it.hat){
      hat = o.hatStyle === "hood"
        ? '<path d="M15 42 Q11 8 40 6 Q69 8 65 42 L55 42 Q57 19 40 18 Q23 19 25 42Z" fill="'+o.hat+'"/>'
        : '<ellipse cx="40" cy="24" rx="29" ry="6.5" fill="'+o.hatBrim+'"/>'
          + '<path d="M22 23 a18 15 0 0 1 36 0Z" fill="'+o.hat+'"/>'
          + '<path d="M22 19 q18 5 36 0 l0 5 q-18 5 -36 0Z" fill="'+o.vestDark+'"/>';
      if (it.lamp || o.hatStyle === "lamp")
        hat += '<rect x="50" y="9" width="13" height="10" rx="3" fill="#26221f"/><circle cx="56" cy="14" r="3.6" fill="#ffe98a"/>';
      if (o.hatStyle === "sen")
        hat += '<g fill="#ff8fab"><circle cx="17" cy="16" r="5"/><circle cx="24" cy="11" r="5"/><circle cx="23" cy="20" r="5"/></g><circle cx="21" cy="16" r="3" fill="#ffd23f"/>';
    }
    var face = it.glasses
      ? '<rect x="32" y="30" width="28" height="10" rx="5" fill="#1c2b3f"/>'
        + '<path d="M37 32 l6 6 M47 32 l6 6" stroke="#bdeaff" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>'
      : '<path d="M43 29 q4 -2 8 0" stroke="#3a2a1c" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
        + '<circle cx="48" cy="34" r="2.6" fill="#26221f"/><circle cx="49" cy="33" r=".9" fill="#fff"/>';
    face += '<path d="M44 43 q5 4 10 1" stroke="#b5651d" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
          + '<circle cx="54" cy="41" r="3.6" fill="#ffb59e" opacity=".85"/>';
    var torso = '<path d="M24 78 L27 52 q13 -6 26 0 L56 78Z" fill="'+o.shirt+'"/>'
      + '<path d="M25 66 q15 5 30 0 l1 7 q-16 5 -31 0Z" fill="#ffffff" opacity=".8"/>';
    if (it.vest){
      torso = '<path d="M24 78 L27 52 q13 -6 26 0 L56 78Z" fill="'+o.shirt+'"/>'
        + '<path d="M27 52 q7 -3 13 -3 l-1 29 l-14 -1Z" fill="'+o.vest+'"/>'
        + '<path d="M53 52 q-7 -3 -13 -3 l1 29 l14 -1Z" fill="'+o.vest+'"/>'
        + '<rect x="28" y="58" width="9" height="8" rx="2" fill="'+o.vestDark+'"/>'
        + '<rect x="44" y="58" width="9" height="8" rx="2" fill="'+o.vestDark+'"/>'
        + (it.pro ? '<path d="M27 52 q13 -6 26 0" stroke="#ffd23f" stroke-width="3" fill="none"/>' : "");
    }
    var legs = it.longPants
      ? '<path d="M29 78 h9 l1 14 h-9Z M43 78 h9 l2 14 h-9Z" fill="'+o.pants+'"/>'
      : '<path d="M28 78 h24 l2 9 h-28Z" fill="'+o.pants+'"/>'
        + '<path d="M31 87 v6 M49 87 v6" stroke="#f2b183" stroke-width="7" stroke-linecap="round"/>';
    var feet = it.boots
      ? '<path d="M28 88 h11 v8 h-13 q0 -6 2 -8Z M43 88 h11 l2 8 h-13Z" fill="'+o.boot+'"/>'
      : it.shoes
        ? '<ellipse cx="33" cy="95" rx="8" ry="3.6" fill="#f26522"/><ellipse cx="50" cy="95" rx="8" ry="3.6" fill="#f26522"/>'
          + '<path d="M25 97 h16 M42 97 h16" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>'
        : '<ellipse cx="33" cy="95" rx="8" ry="3.2" fill="#b5651d"/><ellipse cx="50" cy="95" rx="8" ry="3.2" fill="#b5651d"/>'
          + '<path d="M29 92 l4 3 M46 92 l4 3" stroke="#8a5a2b" stroke-width="2.2" stroke-linecap="round"/>';
    var extras = "";
    if (it.box) extras += '<rect x="8" y="66" width="15" height="14" rx="3" fill="'+o.box+'"/>'
      + '<rect x="7" y="62" width="17" height="6" rx="3" fill="'+o.vestDark+'"/>';
    if (it.gloves) extras += '<circle cx="20" cy="70" r="5.5" fill="'+o.glove+'"/><circle cx="61" cy="66" r="5.5" fill="'+o.glove+'"/>';
    else extras += '<circle cx="20" cy="70" r="5" fill="#f2b183"/><circle cx="61" cy="66" r="5" fill="#f2b183"/>';
    if (it.watch) extras += '<circle cx="58" cy="60" r="4.6" fill="#26221f"/><circle cx="58" cy="60" r="3" fill="#7fd4ff"/>';
    if (it.pro) extras += '<g fill="#ffd23f"><path class="proSpark" d="M12 30 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z"/>'
      + '<path class="proSpark" d="M68 44 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6Z"/></g>';
    return '<svg viewBox="0 0 80 100" aria-hidden="true">'
      + '<path d="M28 56 q-9 4 -8 14 M52 56 q9 2 9 10" stroke="#f2b183" stroke-width="8" fill="none" stroke-linecap="round"/>'
      + legs + feet + torso
      + '<circle cx="40" cy="34" r="17" fill="#f7c08d"/>'
      + '<circle cx="24" cy="37" r="3.6" fill="#f2b183"/>'
      + '<path d="M23 41 Q21 17 40 17 Q59 17 57 41 L52 41 Q53 27 45 25 Q41 20 34 22 Q26 24 27 34 Q27 39 28 41Z" fill="#3a2a1c"/>'
      + face + hat + extras + '</svg>';
  }
  function applyOutfit(){
    var o = outfitDef(), it = o.items || {};
    $("kidShirt").setAttribute("fill", o.shirt);
    $("kidShirtBand").setAttribute("fill", it.vest ? o.vestDark : "#ffffff");
    $("kidShirtBand").setAttribute("opacity", it.vest ? "0" : ".85");
    $("kidPants").setAttribute("fill", o.pants);
    $("kidPants").setAttribute("d", it.longPants
      ? "M128 318 q34 -12 58 2 l6 32 q-36 10 -66 -2 Z"
      : "M128 318 q34 -12 58 2 l4 24 q-34 9 -64 -2 Z");
    $("kidCap").style.display = "none";
    $("kidCapBrim").style.display = "none";
    var d = "";
    /* quần dài phủ xuống ủng; quần short thì chân trần + dép */
    if (it.longPants)
      d += '<path d="M168 344 q16 6 18 26 l-2 14" stroke="'+o.pants+'" stroke-width="15" fill="none" stroke-linecap="round"/>'
         + '<path d="M146 346 q12 10 10 30 l-3 12" stroke="'+o.pants+'" stroke-width="15" fill="none" stroke-linecap="round"/>';
    else
      d += '<path d="M127 338 q34 9 64 -1 l1 7 q-33 9 -64 1Z" fill="'+o.pants+'" opacity=".55"/>'
         + '<rect x="132" y="322" width="13" height="11" rx="3" fill="none" stroke="#ffffff" stroke-width="2.4" opacity=".7"/>';
    /* tay áo thun ngắn */
    d += '<path d="M170 272 q16 2 24 12 l-10 12 q-10 -8 -18 -10Z" fill="'+o.shirt+'"/>'
       + '<path d="M138 274 q-14 6 -17 18 l13 7 q4 -10 10 -15Z" fill="'+o.shirt+'"/>';
    if (it.vest){
      d += '<path d="M124 262 q14 -7 28 -6 l-2 64 q-18 2 -32 -2Z" fill="'+o.vest+'"/>'
         + '<path d="M180 262 q-14 -7 -28 -6 l2 64 q18 2 34 -2Z" fill="'+o.vest+'"/>'
         + '<path d="M152 258 v60" stroke="'+o.vestDark+'" stroke-width="3" stroke-dasharray="4 4"/>'
         + '<rect x="127" y="270" width="15" height="12" rx="3" fill="'+o.vestDark+'"/>'
         + '<rect x="163" y="270" width="15" height="12" rx="3" fill="'+o.vestDark+'"/>'
         + '<rect x="125" y="292" width="19" height="15" rx="3" fill="'+o.vestDark+'"/>'
         + '<rect x="161" y="292" width="19" height="15" rx="3" fill="'+o.vestDark+'"/>'
         + '<path d="M125 297 h19 M161 297 h19" stroke="'+o.vest+'" stroke-width="2.4"/>';
      if (it.pro)
        d += '<path d="M124 262 q28 -13 56 0" stroke="#ffd23f" stroke-width="4" fill="none" stroke-linecap="round"/>'
           + '<g fill="#ffd23f"><path class="proSpark" d="M104 252 l2.4 6 6 2.4 -6 2.4 -2.4 6 -2.4 -6 -6 -2.4 6 -2.4Z"/>'
           + '<path class="proSpark" d="M198 300 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z"/></g>';
    } else {
      /* áo thun: túi nhỏ + hình cá */
      d += '<rect x="162" y="272" width="15" height="13" rx="3" fill="#ffffff" opacity=".35"/>'
         + '<text x="169" y="283" text-anchor="middle" font-size="11">🐟</text>';
    }
    if (it.box){
      d += '<rect x="117" y="313" width="72" height="11" rx="5" fill="'+o.vestDark+'"/>'
         + '<rect x="146" y="314" width="13" height="9" rx="2" fill="#ffd23f"/>'
         + '<path d="M126 320 L142 292" stroke="'+o.vestDark+'" stroke-width="4.5" stroke-linecap="round"/>'
         + '<rect x="99" y="318" width="29" height="25" rx="5" fill="'+o.box+'"/>'
         + '<rect x="97" y="311" width="33" height="10" rx="5" fill="'+o.vestDark+'"/>'
         + '<text x="113" y="338" text-anchor="middle" font-size="14">🪱</text>';
    }
    if (it.hat){
      if (o.hatStyle === "hood"){
        d += '<path d="M116 242 Q108 186 152 182 Q196 186 188 242 L175 242 Q180 200 152 198 Q124 200 129 242Z" fill="'+o.hat+'"/>'
           + '<ellipse cx="186" cy="216" rx="19" ry="6" fill="'+o.hatBrim+'"/>';
      } else {
        d += '<ellipse cx="152" cy="215" rx="48" ry="10" fill="'+o.hatBrim+'"/>'
           + '<path d="M122 214 a30 27 0 0 1 60 0Z" fill="'+o.hat+'"/>'
           + '<path d="M122 207 q30 9 60 0 l0 8 q-30 9 -60 0Z" fill="'+o.vestDark+'"/>';
        if (o.hatStyle === "sen")
          d += '<g fill="#ff8fab"><circle cx="112" cy="200" r="8"/><circle cx="124" cy="191" r="8"/><circle cx="126" cy="205" r="8"/></g>'
             + '<circle cx="119" cy="199" r="4.5" fill="#ffd23f"/>';
      }
      if (it.lamp || o.hatStyle === "lamp")
        d += '<circle cx="177" cy="205" r="13" fill="#ffe98a" opacity=".45"/>'
           + '<rect x="167" y="197" width="20" height="16" rx="5" fill="#26221f"/>'
           + '<circle cx="177" cy="205" r="5.5" fill="#ffe98a"/>';
    }
    if (it.glasses){
      d += '<path d="M122 228 H188" stroke="#26221f" stroke-width="4" stroke-linecap="round"/>'
         + '<rect x="149" y="219" width="38" height="16" rx="8" fill="#1c2b3f" opacity=".94"/>'
         + '<path d="M156 223 l9 8 M168 223 l9 8" stroke="#bdeaff" stroke-width="3" stroke-linecap="round" opacity=".8"/>';
    }
    if (it.watch)
      d += '<path d="M196 264 l10 10" stroke="#26221f" stroke-width="9" stroke-linecap="round"/>'
         + '<circle cx="201" cy="269" r="8" fill="#26221f"/><circle cx="201" cy="269" r="5" fill="#7fd4ff"/>'
         + '<path d="M201 266 v3 l3 2" stroke="#0b3c5d" stroke-width="1.8" fill="none" stroke-linecap="round"/>';
    d += it.gloves
      ? '<circle cx="216" cy="278" r="10.5" fill="'+o.glove+'"/><circle cx="124" cy="321" r="10" fill="'+o.glove+'"/>'
      : '<circle cx="216" cy="278" r="9" fill="#f2b183"/><circle cx="124" cy="321" r="8.5" fill="#eaa271"/>';
    $("outfitDetails").innerHTML = d;
    /* chân: ủng cao cổ / giày thể thao / dép */
    if (it.boots){
      $("outfitBoots").innerHTML =
        '<path d="M172 364 q15 4 16 19 l-1 15 h-23 l2 -21 q1 -10 6 -13Z" fill="'+o.boot+'"/>'
        + '<rect x="161" y="396" width="29" height="8" rx="4" fill="#33302b"/>'
        + '<path d="M139 368 q13 6 13 19 l-2 15 h-21 l1 -21 q2 -10 9 -13Z" fill="'+o.boot+'"/>'
        + '<rect x="126" y="400" width="29" height="8" rx="4" fill="#33302b"/>';
      $("shoeR").style.display = "none"; $("shoeL").style.display = "none";
    } else if (it.shoes){
      $("outfitBoots").innerHTML =
        '<ellipse cx="185" cy="394" rx="13" ry="7" fill="#f26522"/><rect x="171" y="398" width="28" height="5" rx="2.5" fill="#fff"/>'
        + '<ellipse cx="149" cy="398" rx="13" ry="7" fill="#f26522"/><rect x="135" y="402" width="28" height="5" rx="2.5" fill="#fff"/>'
        + '<path d="M178 390 l7 4 M142 394 l7 4" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>';
      $("shoeR").style.display = "none"; $("shoeL").style.display = "none";
    } else {
      $("outfitBoots").innerHTML =
        '<path d="M177 388 l7 7 M141 392 l7 7" stroke="#8a5a2b" stroke-width="3.4" stroke-linecap="round"/>';
      $("shoeR").style.display = ""; $("shoeL").style.display = "";
      $("shoeR").setAttribute("fill", "#b5651d"); $("shoeL").setAttribute("fill", "#b5651d");
    }
    /* bay chong chóng tre cũng mặc đúng bộ này, chưa mũ thì thấy tóc */
    document.querySelectorAll(".flyHat").forEach(function(n){
      n.setAttribute("fill", o.hat); n.style.display = it.hat ? "" : "none"; });
    document.querySelectorAll(".flyHatBrim").forEach(function(n){
      n.setAttribute("fill", o.hatBrim); n.style.display = it.hat && o.hatStyle !== "hood" ? "" : "none"; });
    document.querySelectorAll(".flyShirt").forEach(function(n){ n.setAttribute("fill", o.shirt); });
    document.querySelectorAll(".flyPants").forEach(function(n){
      n.setAttribute("stroke", it.longPants ? o.pants : "#f2b183"); });
    var fd = "";
    if (!it.longPants)
      fd += '<path d="M28 76 h24 l2 8 h-28Z" fill="'+o.pants+'"/>';
    if (it.vest)
      fd += '<path d="M26 58 q7 -3 14 -3 l-1 24 q-8 1 -15 -1Z" fill="'+o.vest+'"/>'
          + '<path d="M54 58 q-7 -3 -14 -3 l1 24 q8 1 15 -1Z" fill="'+o.vest+'"/>'
          + '<rect x="29" y="66" width="8" height="7" rx="2" fill="'+o.vestDark+'"/>'
          + '<rect x="44" y="66" width="8" height="7" rx="2" fill="'+o.vestDark+'"/>'
          + (it.pro ? '<path d="M26 58 q14 -6 28 0" stroke="#ffd23f" stroke-width="2.6" fill="none"/>' : "");
    if (it.glasses) fd += '<rect x="37" y="34" width="21" height="9" rx="4.5" fill="#1c2b3f"/>';
    if (it.box) fd += '<rect x="16" y="72" width="12" height="11" rx="3" fill="'+o.box+'"/>';
    if (it.watch) fd += '<circle cx="63" cy="58" r="4.4" fill="#26221f"/><circle cx="63" cy="58" r="2.8" fill="#7fd4ff"/>';
    if (it.gloves) fd += '<circle cx="12" cy="56" r="5" fill="'+o.glove+'"/><circle cx="71" cy="55" r="5" fill="'+o.glove+'"/>';
    if (it.lamp || o.hatStyle === "lamp")
      fd += '<rect x="50" y="27" width="11" height="9" rx="3" fill="#26221f"/><circle cx="55" cy="31" r="3" fill="#ffe98a"/>';
    if (it.pro) fd += '<path class="proSpark" d="M66 70 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6Z" fill="#ffd23f"/>';
    $("flyOutfit").innerHTML = fd;
    $("flyBoots").innerHTML = it.boots
      ? '<circle cx="23" cy="92" r="5.5" fill="'+o.boot+'"/><circle cx="58" cy="91" r="5.5" fill="'+o.boot+'"/>'
      : it.shoes
        ? '<ellipse cx="23" cy="92" rx="6" ry="3.6" fill="#f26522"/><ellipse cx="58" cy="91" rx="6" ry="3.6" fill="#f26522"/>'
        : '<ellipse cx="23" cy="92" rx="6" ry="3" fill="#b5651d"/><ellipse cx="58" cy="91" rx="6" ry="3" fill="#b5651d"/>';
  }
  var previewOutfitId = "";
  function renderStylePreview(o){
    var box = $("stylePreview"); if (!box) return;
    o = o || outfitDef();
    previewOutfitId = o.id;
    var stars = "";
    for (var i = 0; i < 7; i++) stars += i < (o.stage || 0) ? "⭐" : "☆";
    box.innerHTML = '<img class="spImg" src="' + characterSrc() + '" alt="" decoding="async" width="104" height="140">'
      + '<div><div class="spName">' + characterDef().name + '</div>'
      + '<div class="spStars" aria-hidden="true">' + stars + '</div>' + '</div>';
  }

  /* ---------- Gold + pop-up Trời & Đồ ---------- */
  function updateGoldUI(pop){
    $("gold").textContent = gold;
    var sg = $("styleGold"); if (sg) sg.textContent = gold;
    if (pop){
      var chip = $("goldChip");
      chip.classList.remove("pop"); void chip.offsetWidth; chip.classList.add("pop");
    }
  }
  function goldFloatFx(amount){
    var wrap = document.querySelector(".sceneWrap");
    if (!wrap || !amount) return;
    var d = document.createElement("div");
    d.className = "goldFloat";
    if (amount < 0) d.style.color = "#e23b3b";
    d.textContent = (amount > 0 ? "+" : "−") + Math.abs(amount) + " 🪙";
    d.style.left = "56%"; d.style.top = "42%";
    wrap.appendChild(d);
    setTimeout(function(){ d.remove(); }, 1600);
  }
  function styleCard(html, on, locked, label, onClick){
    var b = document.createElement("button");
    b.className = "styleCard" + (on ? " on" : "") + (locked ? " locked" : "");
    b.innerHTML = html;
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.setAttribute("aria-label", label);
    b.addEventListener("click", function(){ onClick(b); });
    return b;
  }
  function notEnoughGold(card, price, what){
    styleNoteText = "🔒 " + price + "🪙 · thiếu " + (price - gold) + "🪙";
    $("styleNote").textContent = styleNoteText;
    card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    tone(330, .2, "sine", .14, 0, 220);
  }
  function renderStylePopup(){
    var wg = $("weatherGrid"), og = $("outfitGrid"), cg = $("characterGrid");
    if (!wg || !og) return;
    updateGoldUI(false);
    renderStylePreview(outfitDef());
    wg.innerHTML = ""; og.innerHTML = "";
    if (cg){
      cg.innerHTML = "";
      CHARACTERS.forEach(function(c){
        var on = currentCharacter === c.id;
        cg.appendChild(styleCard(
          '<img class="charThumb" src="' + characterSrc(c.id) + '" alt="" loading="lazy" decoding="async" width="84" height="118">'
          + c.name
          + (on ? '<span class="price free">✓ Đang chọn</span>' : '<span class="price free">Chọn ngay</span>'),
          on, false, "Nhân vật " + c.name, function(){
            ac(); tone(740, .1, "triangle", .14);
            currentCharacter = c.id;
            applyCharacter(); renderStylePopup(); saveProgress();
            fishEvent("character", { character: c.id });
            if (state === "idle"){ setStatus("🧑 " + c.name); hint.textContent = ""; }
            closePopupSoon("popStyle", 650);
          }));
      });
    }
    WEATHERS.forEach(function(w){
      var locked = !unlockedWeather[w.id], on = currentWeather === w.id;
      var price = on ? '<span class="price free">✓ Đang câu</span>'
        : locked ? '<span class="price">🔒 ' + w.price + ' 🪙</span>'
        : '<span class="price free">Câu ngay</span>';
      wg.appendChild(styleCard(
        '<span class="sIcon">' + w.icon + '</span>' + w.name
        + price,
        on, locked, w.name + ". " + w.tag, function(card){
          ac();
          if (!unlockedWeather[w.id]){
            if (gold < w.price){ notEnoughGold(card, w.price, w.name); return; }
            gold -= w.price; unlockedWeather[w.id] = true;
            styleNoteText = "🎉 " + w.icon + " " + w.name + " · còn " + gold + "🪙";
            confetti();
            tone(784, .15, "triangle", .2); tone(1047, .15, "triangle", .2, .12);
            tone(1319, .3, "triangle", .22, .24);
          } else tone(740, .1, "triangle", .14);
          currentWeather = w.id;
          updateGoldUI(true);
          applyWeather(false);
          closePopupSoon("popStyle", 650);
        }));
    });
    OUTFITS.forEach(function(o){
      var locked = !ownedOutfits[o.id], on = currentOutfit === o.id;
      var price = on ? '<span class="price free">✓ Đang mặc</span>'
        : locked ? '<span class="price">🔒 ' + o.price + ' 🪙</span>'
        : '<span class="price free">Mặc ngay</span>';
      og.appendChild(styleCard(
        outfitPreview(o) + o.name + price,
        on, locked, "Trang phục " + o.name + ". " + o.perk, function(card){
          ac();
          renderStylePreview(o); /* xem trước nhân vật mặc thử bộ này */
          if (!ownedOutfits[o.id]){
            if (gold < o.price){ notEnoughGold(card, o.price, "Bộ " + o.name); return; }
            gold -= o.price; ownedOutfits[o.id] = true;
            styleNoteText = "🎉 " + o.name + " · còn " + gold + "🪙";
            confetti();
            tone(784, .15, "triangle", .2); tone(1047, .15, "triangle", .2, .12);
            tone(1319, .3, "triangle", .22, .24);
          } else tone(740, .1, "triangle", .14);
          currentOutfit = o.id;
          applyOutfit(); updateGoldUI(true); renderStylePopup();
          if (state === "idle"){
            setStatus("🧥 " + o.name);
            hint.textContent = "";
          }
          saveProgress();
          closePopupSoon("popStyle", 650);
        }));
    });
    $("styleNote").textContent = styleNoteText
      || "";
  }
  applyOutfit();
  applyCharacter();
  renderStylePopup();

  /* ---------- Câu cá mở rộng toàn khung game ----------
     Quăng câu là tự vào chế độ tập trung: ẩn tiêu đề, thẻ tác giả và
     hàng chip; cảnh câu nở rộng hết khung, giữ thanh cấp gọn, nút kéo,
     kỹ năng và bong bóng tối thiểu. Câu xong (bắt được cá / cá thoát)
     hoặc bấm Thu nhỏ là về bố cục thường. Nút ⛶ mở toàn màn hình thật
     nếu trình duyệt hỗ trợ, bị chặn thì vẫn dùng chế độ mở rộng này. */
  function enterFishingFocus(){
    if (document.body.classList.contains("fishingFocus")) return;
    document.body.classList.add("fishingFocus");
    window.scrollTo({top:0, behavior:"smooth"});
  }
  function exitFishingFocus(alsoFullscreen){
    document.body.classList.remove("fishingFocus");
    if (alsoFullscreen && document.fullscreenElement && document.exitFullscreen)
      document.exitFullscreen().catch(function(){});
  }
  $("focusExitBtn").addEventListener("click", function(){
    ac(); tone(587, .09, "triangle", .1);
    exitFishingFocus(true);
    if (state === "idle") setStatus("🗗 Thu nhỏ rồi, câu tiếp nào! 🎣");
  });
  $("fsBtn").addEventListener("click", function(){
    ac(); tone(880, .1, "triangle", .12);
    if (document.fullscreenElement){
      if (document.exitFullscreen) document.exitFullscreen().catch(function(){});
      return;
    }
    enterFishingFocus();
    var el = document.body;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req){
      try {
        var pr = req.call(el, {navigationUI:"hide"});
        if (pr && pr.catch) pr.catch(function(){
          try { req.call(el); } catch(e){}
        });
      } catch(e){
        try { req.call(el); } catch(e2){}
      }
    } else if (state === "idle"){
      setStatus("⛶ Máy này không mở toàn màn hình thật được, dùng khung mở rộng nhé!");
    }
  });
  document.addEventListener("fullscreenchange", function(){
    $("fsBtn").textContent = document.fullscreenElement
      ? "⛶ Thoát toàn màn hình" : "⛶ Toàn màn hình";
  });

  /* ---------- Vẽ hồ sen + biển thế giới ---------- */
  (function buildLotus(){
    var layer = $("lotusLayer");
    // sương sớm trên mặt hồ
    [[300,338,150],[560,330,180],[700,346,110]].forEach(function(m){
      el("ellipse", {cx:m[0], cy:m[1], rx:m[2], ry:13, fill:"#ffffff", opacity:".35"}, layer);
    });
    var leaves = [[286,392,42],[356,442,52],[452,398,38],[520,462,56],[606,416,44],
                  [676,472,50],[726,404,36],[404,492,46],[300,486,38],[566,372,30],
                  [648,352,28],[478,436,34],[712,448,30],[252,438,30]];
    leaves.forEach(function(L, i){
      var g = el("g", {transform:"translate("+L[0]+","+L[1]+")"}, layer);
      el("path", {d:"M0 0 L"+L[2]+" "+(-L[2]*.34)+" A"+L[2]+" "+(L[2]*.42)+" 0 1 0 "+L[2]+" "+(L[2]*.3)+" Z",
                  fill: i%2 ? "#2f9e5f" : "#37b06a"}, g);
      el("path", {d:"M0 0 L"+(-L[2]*.7)+" "+(-L[2]*.2)+" M0 0 L"+(-L[2]*.5)+" "+(L[2]*.26),
                  stroke:"#1f7a45", "stroke-width":2.4, fill:"none", opacity:".6"}, g);
    });
    function flower(x, y, sc){
      var g = el("g", {transform:"translate("+x+","+y+") scale("+sc+")"}, layer);
      el("path", {d:"M0 0 C-14 -4 -19 -20 -9 -30 C-2 -20 0 -9 0 0Z", fill:"#ff9ec4"}, g);
      el("path", {d:"M0 0 C14 -4 19 -20 9 -30 C2 -20 0 -9 0 0Z", fill:"#ff9ec4"}, g);
      el("path", {d:"M0 2 C-7 -9 -6 -27 0 -37 C6 -27 7 -9 0 2Z", fill:"#ffc2da"}, g);
      el("circle", {cx:0, cy:-9, r:4.6, fill:"#ffd23f"}, g);
    }
    flower(330, 384, 1); flower(540, 404, 1.2); flower(690, 388, .95);
    flower(452, 468, 1.1); flower(618, 486, .9); flower(262, 470, .85);
    // búp sen + đài sen
    [[402,420],[588,438],[736,470]].forEach(function(b){
      var g = el("g", {transform:"translate("+b[0]+","+b[1]+")"}, layer);
      el("path", {d:"M0 0 Q3 -22 0 -34" , stroke:"#2f8a42", "stroke-width":4, fill:"none"}, g);
      el("path", {d:"M0 -52 C9 -42 9 -28 0 -22 C-9 -28 -9 -42 0 -52Z", fill:"#ff7eb0"}, g);
    });
  })();
  (function buildWorld(){
    var layer = $("worldLayer");
    // thuyền buồm xa xa
    var boat = el("g", {transform:"translate(636,300)"}, layer);
    el("path", {d:"M0 26 L64 26 L52 42 L12 42 Z", fill:"#8a5a2b"}, boat);
    el("rect", {x:30, y:-38, width:5, height:64, fill:"#6e4520"}, boat);
    el("path", {d:"M37 -36 L37 22 L72 22 Z", fill:"#ffffff"}, boat);
    el("path", {d:"M28 -30 L28 22 L-4 22 Z", fill:"#ffd23f"}, boat);
    el("path", {d:"M35 -38 l20 6 l-20 6Z", fill:"#F26522"}, boat);
    // sóng biển
    for (var r=0;r<4;r++){
      for (var i=0;i<12;i++){
        var x = 150 + i*92 + (r%2)*40, y = 372 + r*34;
        el("path", {d:"M"+x+" "+y+" q16 -13 32 0 q16 13 32 0", stroke:"#ffffff",
                    "stroke-width":4, fill:"none", "stroke-linecap":"round", opacity:".5"}, layer);
      }
    }
  })();

  (function buildEvent(){
    var layer = $("eventLayer");
    var cols = ["#e23b3b","#F26522","#ffd23f","#16A34A","#0066B3","#7b2ff7"];
    cols.forEach(function(c, i){
      el("path", {d:"M"+(170+i*13)+" 318 A"+(230-i*13)+" "+(230-i*13)+" 0 0 1 "+(630-i*13)+" 318",
                  fill:"none", stroke:c, "stroke-width":13, opacity:".75"}, layer);
    });
    cols.forEach(function(c, i){
      el("path", {d:"M"+(520+i*9)+" 318 A"+(150-i*9)+" "+(150-i*9)+" 0 0 1 "+(820-i*9)+" 318",
                  fill:"none", stroke:c, "stroke-width":9, opacity:".45"}, layer);
    });
    // cờ hội giăng ngang
    el("path", {d:"M60 150 Q400 215 760 140", stroke:"#7a4a21", "stroke-width":3.4, fill:"none"}, layer);
    for (var i=0;i<14;i++){
      var fx = 92 + i*48, fy = 158 + Math.sin(i/13*Math.PI)*34 - i*1.1;
      el("path", {d:"M"+fx+" "+fy+" l24 3 l-11 22Z", fill:cols[i % cols.length]}, layer);
    }
    // bóng bay
    [[120,120,"#e23b3b"],[700,96,"#0066B3"],[648,150,"#ffd23f"]].forEach(function(b){
      el("ellipse", {cx:b[0], cy:b[1], rx:20, ry:25, fill:b[2], opacity:".92"}, layer);
      el("path", {d:"M"+b[0]+" "+(b[1]+25)+" q6 26 -4 44", stroke:"#5b7263", "stroke-width":2.4, fill:"none"}, layer);
    });
    // sao lấp lánh trên mặt nước
    [[300,400],[470,452],[610,398],[390,488],[690,462]].forEach(function(s){
      el("path", {d:"M"+s[0]+" "+(s[1]-11)+" l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3Z", fill:"#fff3b0", opacity:".95"}, layer);
    });
  })();

  /* ---------- Cảnh Đảo mây + hiệu ứng 4 mùa ---------- */
  (function buildCloud(){
    var layer = $("cloudLayer");
    [[150,120,1],[400,84,.8],[640,140,1.15],[540,210,.7],[220,215,.65]].forEach(function(c){
      var g = el("g", {transform:"translate("+c[0]+","+c[1]+") scale("+c[2]+")"}, layer);
      el("ellipse", {cx:0, cy:0, rx:56, ry:22, fill:"#ffffff", opacity:".95"}, g);
      el("ellipse", {cx:-30, cy:8, rx:38, ry:16, fill:"#eaf8ff", opacity:".95"}, g);
      el("ellipse", {cx:32, cy:8, rx:40, ry:17, fill:"#ffffff", opacity:".95"}, g);
    });
    var cols = ["#e23b3b","#F26522","#ffd23f","#16A34A","#0066B3","#7b2ff7"];
    cols.forEach(function(c, i){
      el("path", {d:"M"+(240+i*11)+" 318 A"+(170-i*11)+" "+(170-i*11)+" 0 0 1 "+(580-i*11)+" 318",
                  fill:"none", stroke:c, "stroke-width":11, opacity:".65"}, layer);
    });
    [[320,90],[500,64],[700,220],[120,260]].forEach(function(st){
      el("path", {d:"M"+st[0]+" "+(st[1]-13)+" l3.4 9.6 9.6 3.4 -9.6 3.4 -3.4 9.6 -3.4 -9.6 -9.6 -3.4 9.6 -3.4Z",
                  fill:"#fff3b0", opacity:".95"}, layer);
    });
    /* mây bồng bềnh quanh mặt hồ mây */
    [[180,352],[620,348],[420,512]].forEach(function(c){
      el("ellipse", {cx:c[0], cy:c[1], rx:74, ry:20, fill:"#ffffff", opacity:".85"}, layer);
      el("ellipse", {cx:c[0]+44, cy:c[1]+8, rx:52, ry:16, fill:"#eaf8ff", opacity:".85"}, layer);
    });
  })();
  function buildSeasonFx(map){
    var layer = $("seasonLayer");
    layer.innerHTML = "";
    var i, x, y;
    if (map === "xuan"){ /* cành đào + cánh hoa rơi */
      el("path", {d:"M40 60 Q180 20 300 70 M120 44 Q170 90 230 92", stroke:"#6e4520",
                  "stroke-width":9, fill:"none", "stroke-linecap":"round"}, layer);
      for (i=0;i<26;i++){
        x = 50 + Math.random()*280; y = 26 + Math.random()*90;
        el("circle", {cx:x, cy:y, r:7+Math.random()*7, fill:i%3?"#ffb7c9":"#ff8fab", opacity:".92"}, layer);
      }
      for (i=0;i<22;i++){
        el("ellipse", {cx:90+Math.random()*620, cy:90+Math.random()*300, rx:7, ry:4.4,
          fill:"#ffc2da", opacity:".85",
          transform:"rotate("+(Math.random()*70-35)+" 400 240)"}, layer);
      }
      el("path", {d:"M618 300 l10 -34 10 34 M608 300 h40", stroke:"#c2185b", "stroke-width":6,
                  fill:"none", "stroke-linecap":"round"}, layer); /* cổng hoa */
    } else if (map === "thu"){ /* lá vàng rơi */
      var leafCols = ["#f26522","#e8a13c","#d14e12","#ffd23f"];
      for (i=0;i<34;i++){
        x = 70+Math.random()*660; y = 60+Math.random()*330;
        el("path", {d:"M"+x+" "+y+" q9 -13 18 0 q-9 13 -18 0Z", fill:leafCols[i%4], opacity:".88",
          transform:"rotate("+(Math.random()*120-60)+" "+x+" "+y+")"}, layer);
      }
      el("circle", {cx:660, cy:84, r:34, fill:"#fff3b0", opacity:".95"}, layer); /* trăng thu */
      el("circle", {cx:646, cy:76, r:30, fill:"#ffe9c4", opacity:".55"}, layer);
    } else if (map === "dong"){ /* tuyết rơi + băng ven bờ */
      for (i=0;i<46;i++){
        el("circle", {cx:40+Math.random()*720, cy:30+Math.random()*360,
          r:2.4+Math.random()*3.4, fill:"#ffffff", opacity:".92"}, layer);
      }
      for (i=0;i<9;i++){
        x = 120+i*72;
        el("path", {d:"M"+x+" 322 l9 30 9 -30Z", fill:"#bdeaff", opacity:".9"}, layer);
      }
      el("ellipse", {cx:250, cy:352, rx:110, ry:17, fill:"#ffffff", opacity:".5"}, layer);
      el("ellipse", {cx:580, cy:470, rx:130, ry:19, fill:"#ffffff", opacity:".42"}, layer);
    }
  }

  /* ---------- Đổi map: mỗi cấp một map, mỗi mùa một khu sự kiện ---------- */
  var MAP_LOOK = {
    ao:    {sky:["#8fd8f7","#dff6ff"], water:["#3fb6c9","#1f93ad","#0d6e8c"], sign:"Ao vườn nhà",
            title:"📖 Album · 🏡 Ao vườn nhà",
            status:"🏡 Ao vườn nhà"},
    song:  {sky:["#8fd8f7","#e6f7e9"], water:["#4db8d9","#1f93ad","#0d6e8c"], sign:"Sông Xanh",
            title:"📖 Album · 🏞️ Sông Xanh",
            status:"🏞️ Sông Xanh · 🐟 cá ít, chờ lâu hơn"},
    rung:  {sky:["#a8dd8f","#e6f7e9"], water:["#57b598","#2f8a6e","#1c5c48"], sign:"Trong Rừng",
            title:"🌲 Trong Rừng · chỉ trồng cây",
            status:"🌲 Trong Rừng · không câu cá, trồng cây thôi"},
    sen:   {sky:["#ffb7d5","#fff3d6"], water:["#35b598","#178a72","#0b6655"], sign:"Hồ sen",
            title:"📖 Album · 🪷 Hồ sen",
            status:"🪷 Hồ sen"},
    world: {sky:["#ff9e64","#ffe9c4"], water:["#2b8fd6","#0066B3","#00497e"], sign:"Cá thế giới",
            title:"📖 Album · 🌍 Cá thế giới",
            status:"🌍 Cá thế giới"},
    cloud: {sky:["#7fd4ff","#ffe3f3"], water:["#57b8e8","#2b8fd6","#5b3a9e"], sign:"Đảo mây",
            title:"📖 Album · ☁️ Đảo mây",
            status:"☁️ Đảo mây"},
    xuan:  {sky:["#ffd3e4","#fff3d6"], water:["#35b598","#178a72","#0b6655"], sign:"Hội xuân",
            title:"📖 Album · 🌸 Hội xuân",
            status:"🌸 Hội xuân"},
    ha:    {sky:["#c39bff","#ffe3f3"], water:["#35c4b5","#128a9e","#5b3a9e"], sign:"Hội mùa hạ",
            title:"📖 Album · 🌈 Hội mùa hạ",
            status:"🌈 Hội mùa hạ"},
    thu:   {sky:["#ffb36b","#ffe9c4"], water:["#2b93ad","#14708c","#0b4a66"], sign:"Hội mùa thu",
            title:"📖 Album · 🍂 Hội mùa thu",
            status:"🍂 Hội mùa thu"},
    dong:  {sky:["#bdeaff","#ffffff"], water:["#57b8e8","#2b7fb8","#14507e"], sign:"Hội mùa đông",
            title:"📖 Album · ❄️ Hội mùa đông",
            status:"❄️ Hội mùa đông"}
  };
  function switchMap(map, silent){
    if (map === currentMap && state === "idle") return;
    currentMap = map;
    clearTimers(); state = "idle";
    exitFishingFocus(false);
    if (typeof heroSwimmer !== "undefined" && heroSwimmer){ heroSwimmer.target = null; heroSwimmer = null; }
    $("reelBar").style.display = "none";
    $("biteMark").style.display = "none";
    $("reveal").classList.remove("show");
    if (typeof hideBoss === "function") hideBoss();
    hideTackle();
    var look = MAP_LOOK[map];
    $("skyStop1").setAttribute("stop-color", look.sky[0]);
    $("skyStop2").setAttribute("stop-color", look.sky[1]);
    $("waterStop1").setAttribute("stop-color", look.water[0]);
    $("waterStop2").setAttribute("stop-color", look.water[1]);
    $("waterStop3").setAttribute("stop-color", look.water[2]);
    $("signText").textContent = look.sign;
    $("lotusLayer").style.display = map === "sen" || map === "xuan" ? "" : "none";
    $("worldLayer").style.display = map === "world" ? "" : "none";
    $("eventLayer").style.display = map === "ha" ? "" : "none";
    $("cloudLayer").style.display = map === "cloud" ? "" : "none";
    if (map === "xuan" || map === "thu" || map === "dong"){
      buildSeasonFx(map);
      $("seasonLayer").style.display = "";
    } else $("seasonLayer").style.display = "none";
    if (typeof colorSwimmers === "function") colorSwimmers(map);
    document.querySelectorAll("[data-map]").forEach(function(b){
      var on = b.getAttribute("data-map") === map;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    selected.rod = chosenRod[map];
    renderRods(); applyGear();
    applyWeather(true); /* trời câu giữ nguyên khi bay sang map mới */
    renderCollectionLocks();
    setStatus(look.status);
    var evNow = weekendEventInfo();
    hint.textContent = evNow.active && map === evNow.season
      ? "🎉 x2 · còn " + evNow.minutesLeft + " phút"
      : SEASON_REWARD[map] ? "👑 Boss · " + SEASON_REWARD[map] + "⭐" : "";
    btn.disabled = false; btn.className = ""; btn.textContent = "🎣 Thả câu!"; capNhatKhoaTenKhach();
    placeFlyKid(map);
    if (!silent){
      tone(587, .12, "triangle", .15); tone(880, .16, "triangle", .15, .1);
      kidDrop(); /* đội chong chóng tre đáp xuống map mới */
      saveProgress();
    }
  }
  function renderMapTabs(){
    var ev = weekendEventInfo();
    document.querySelectorAll("[data-map]").forEach(function(b){
      var m = b.getAttribute("data-map"), open = mapEnterable(m);
      var remain = Math.max(0, LEVELS[MAP_REQ[m]-1].need - caught);
      var small = ev.active && m === ev.season
        ? "🎉 x2 · còn " + ev.minutesLeft + " phút"
        : SEASON_REWARD[m]
        ? (open ? "👑 " + SEASON_REWARD[m] + "⭐ · Cấp " + MAP_REQ[m]
                : "🔒 Cấp " + MAP_REQ[m] + " · " + remain + " 🐟")
        : (open ? "Cấp " + MAP_REQ[m] + (m === currentMap ? " · 📍" : " · 🚁")
                : "🔒 Cấp " + MAP_REQ[m] + " · " + remain + " 🐟");
      b.innerHTML = '<span class="islIcon">' + MAPS[m].icon + '</span>' + MAPS[m].name
        + "<small>" + small + "</small>";
      b.classList.toggle("locked", !open);
      b.classList.toggle("on", m === currentMap);
      b.setAttribute("aria-label", MAPS[m].name + ". " + small);
    });
    placeFlyKid(currentMap);
  }
  /* --- Bay chong chóng tre: bạn nhỏ bay thật tới đảo/khu được chọn --- */
  var flying = false;
  function flyKidPos(map){
    var panel = $("mapPanel"), btnEl = document.querySelector('[data-map="' + map + '"]');
    if (!panel || !btnEl) return null;
    var pr = panel.getBoundingClientRect(), br = btnEl.getBoundingClientRect();
    if (!pr.width || !br.width) return null;
    return { x: br.left - pr.left + br.width/2 - 36,
             y: br.top - pr.top - 62 };
  }
  function placeFlyKid(map){
    var kid = $("flyKid"), pos = flyKidPos(map);
    if (!kid || !pos || flying) return;
    kid.style.left = pos.x + "px";
    kid.style.top = Math.max(0, pos.y) + "px";
    kid.style.transform = "";
  }
  function flyToMap(map){
    var kid = $("flyKid"), target = flyKidPos(map);
    if (!kid || !target){ switchMap(map); closePopups(); return; }
    /* Chỉ lúc này — chuyển sang map khác — bạn nhỏ mới đội chong chóng tre
       hiện ra ở map đang đứng rồi bay tới map đích */
    placeFlyKid(currentMap);
    flying = true;
    kid.classList.add("flying");
    var sx = parseFloat(kid.style.left) || 0, sy = parseFloat(kid.style.top) || 0;
    var tx = target.x, ty = Math.max(0, target.y);
    var dir = tx >= sx ? 1 : -1, start = performance.now(), dur = 1150;
    noiseBurst(.8, "bandpass", 500, 2400, .1); /* tiếng gió vù vù khi bay */
    tone(523, .5, "sine", .07, 0, 1047);
    (function anim(now){
      var p = Math.min(1, (now - start) / dur);
      var e = p < .5 ? 2*p*p : 1 - Math.pow(-2*p+2, 2)/2;
      var x = sx + (tx - sx) * e;
      var y = sy + (ty - sy) * e - Math.sin(p * Math.PI) * 74
              + Math.sin(now/90) * 3; /* bay vòng cung, nhấp nhô theo gió */
      kid.style.left = x + "px";
      kid.style.top = y + "px";
      kid.style.transform = "rotate(" + (dir * Math.sin(p*Math.PI) * 16) + "deg) scaleX(" + dir + ")";
      if (p < 1) rafOnce(anim);
      else {
        flying = false;
        kid.classList.remove("flying");
        kid.style.transform = "";
        switchMap(map);
        renderMapTabs();
        closePopups();
        document.querySelector(".sceneWrap").scrollIntoView({behavior:"smooth", block:"center"});
      }
    })(performance.now());
  }
  function tryEnterMap(map){
    if (map === "song" || map === "rung") return; /* môi trường còn trong nháp */
    ac();
    if (flying) return;
    if (map === currentMap){
      setStatus("Đang ở " + MAPS[map].name + " rồi nè! 🎣");
      closePopups();
      return;
    }
    if (!mapEnterable(map)){
      var remain = Math.max(0, LEVELS[MAP_REQ[map]-1].need - caught);
      var est = Math.max(1, Math.ceil(remain / 0.9));
      var b = document.querySelector('[data-map="' + map + '"]');
      if (b){ b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake"); }
      setStatus("🔒 " + MAPS[map].name + " cần cấp " + MAP_REQ[map] + "!");
      hint.textContent = "🔒 Còn " + remain + " 🐟 → Cấp " + MAP_REQ[map] + " " + MAPS[map].icon;
      tone(330, .22, "sine", .14, 0, 220);
      return;
    }
    flyToMap(map);
  }
  document.querySelectorAll("[data-map]").forEach(function(b){
    b.addEventListener("click", function(){ tryEnterMap(b.getAttribute("data-map")); });
  });
  window.addEventListener("resize", function(){ placeFlyKid(currentMap); });

  /* Đưa pop-up ra ngoài <main> để position:fixed đúng theo màn hình.
     Hàng chức năng chính ở lại dưới ao câu trong <main>. */
  document.querySelectorAll(".popup").forEach(function(elm){
    document.body.appendChild(elm);
  });
  /* --- Pop-up bong bóng: mở/đóng dễ, chọn xong tự đóng --- */
  function openPopup(id){
    closePopups();
    var pop = $(id);
    if (!pop) return;
    pop.hidden = false;
    if (id === "popMap"){ rafOnce(function(){ renderMapTabs(); });
      setTimeout(function(){ placeFlyKid(currentMap); }, 400); }
    if (id === "popCollection"){ buildAlbumGrid(); renderCollectionLocks(); }
    if (id === "popSkills") renderSkillPopup();
    if (id === "popStyle") renderStylePopup();
    var closeBtn = pop.querySelector("[data-close]");
    if (closeBtn) closeBtn.focus();
  }
  function closePopups(){
    document.querySelectorAll(".popup").forEach(function(p){ p.hidden = true; });
  }
  function closePopupSoon(id, ms){
    setTimeout(function(){ var p = $(id); if (p) p.hidden = true; }, ms || 450);
  }
  document.querySelectorAll(".bubble[data-pop]").forEach(function(b){
    b.addEventListener("click", function(){
      ac();
      tone(880, .1, "triangle", .12);
      openPopup(b.getAttribute("data-pop"));
      if (b.getAttribute("data-dash")){
        /* Thành tích: hiện ngay bảng chung và tải lại bản mới nhất
           kể cả khi pop-up trước đó đã mở sẵn bảng này */
        setDashboardOpen(true);
      } else if (b.getAttribute("data-pop") === "popPlayer"){
        setDashboardOpen(false); /* Người chơi: mở thẳng ô nhập tên */
      }
    });
  });
  document.querySelectorAll(".popup").forEach(function(pop){
    pop.addEventListener("click", function(e){
      if (e.target === pop) closePopups(); /* bấm ra ngoài là đóng */
    });
    pop.querySelectorAll("[data-close]").forEach(function(x){
      x.addEventListener("click", function(){ tone(587, .09, "triangle", .1); closePopups(); });
    });
  });
  document.addEventListener("keydown", function(e){
    if (e.key === "Escape") closePopups();
  });

  /* ---------- Cá bơi dưới ao + bong bóng ---------- */
  var shadowLayer = $("shadows"), bubbleLayer = $("bubbles");
  var swimmers = [];
  /* Màu cá thật theo từng map: [thân, bụng, vây] */
  var SWIM_PALETTES = {
    song:  [["#5a5f66","#c9ccd1","#3f434a"],["#e8a13c","#fbe3a1","#c97b1e"],["#7a9b8a","#d8e8dc","#4f705e"],["#8fa8b8","#eef4f7","#5d7a8c"]],
    rung:  [["#7a9b4a","#e6efc8","#55702e"],["#4aa3a2","#d8f0e8","#2b7a7a"]],
    ao:    [["#7d9b3a","#c9d98a","#5c7a28"],["#d19a3a","#f2d492","#a86f1e"],["#4a6b3a","#c9d6a8","#33491f"],["#e88a6a","#fbd9c8","#c95d3a"],["#4aa3a2","#d8f0e8","#2b7a7a"],["#7a9b4a","#e6efc8","#55702e"]],
    sen:   [["#e88ca0","#fbd3dc","#c95d7c"],["#c3d3da","#eef6f8","#7fa3b3"],["#d8c9a0","#f7efdc","#e23b3b"],["#8a6a3a","#e3d3a8","#5f4520"],["#a8bcc4","#f2f7f8","#6d8a99"],["#2b8fd6","#ffe3f3","#7b2ff7"]],
    world: [["#ffffff","#ffe3d3","#f26522"],["#7b2ff7","#c39bff","#e04e86"],["#e88a7a","#fbd9d0","#b85c4a"],["#2bb3a3","#b8f0e8","#e04e86"]],
    cloud: [["#ffffff","#eaf8ff","#8fd8f7"],["#ffd23f","#fff3b0","#f26522"],["#c39bff","#f0e3ff","#7b2ff7"],["#57b8e8","#dff6ff","#0077b6"]],
    xuan:  [["#ffb7c9","#fff0f5","#e04e86"],["#ffb703","#ffe08a","#fb8500"],["#a8d88a","#eef7dc","#5c9e3d"]],
    ha:    [["#5d8a4a","#d8e8c8","#3e6332"],["#d99a06","#fbe8b0","#b87f1d"],["#e23b3b","#ffd3e4","#0066B3"]],
    thu:   [["#e8a13c","#fbe3a1","#c97b1e"],["#8fce6e","#e6f5d8","#5c9e3d"],["#fff3b0","#fffbe0","#f2b63c"]],
    dong:  [["#eef6f8","#ffffff","#8fb8c9"],["#f2a49a","#fdeae6","#c96a5c"],["#bdeaff","#ffffff","#57b8e8"]]
  };
  function colorSwimmers(map){
    var pal = SWIM_PALETTES[map] || SWIM_PALETTES.ao;
    swimmers.forEach(function(sw, i){
      var col = pal[i % pal.length];
      sw.bodyEl.setAttribute("fill", col[0]);
      sw.bellyEl.setAttribute("fill", col[1]);
      sw.finEls.forEach(function(f){ f.setAttribute("fill", col[2]); });
      sw.lineEls.forEach(function(f){ f.setAttribute("stroke", col[2]); });
    });
  }
  for (var i=0;i<7;i++){
    var g = el("g", {}, shadowLayer);
    var col = SWIM_PALETTES.ao[i % SWIM_PALETTES.ao.length];
    el("ellipse", {cx:16, cy:16, rx:27, ry:5, fill:"#06384d", opacity:".26"}, g); /* bóng dưới đáy */
    var tail = el("path", {d:"M4 0 L-18 -14 Q-11 0 -18 14 Q-8 6 4 0Z", fill:col[2], opacity:".88"}, g); /* đuôi chẻ */
    var finEls = [tail];
    var lineEls = [];
    lineEls.push(el("path", {d:"M2 0 L-14 -10 M2 0 L-16 0 M2 0 L-14 10", stroke:col[2],
      "stroke-width":1.6, fill:"none", opacity:".6"}, g)); /* tia vây đuôi */
    var bodyEl = el("path", {d:"M0 0 Q14 -13 34 -9 Q50 -5 54 0 Q50 6 34 10 Q14 14 0 0Z",
      fill:col[0], opacity:".94"}, g); /* thân thuôn đầu nhọn */
    var bellyEl = el("path", {d:"M6 4 Q24 12 44 5 Q30 11 14 9 Q7 7 6 4Z",
      fill:col[1], opacity:".9"}, g);
    finEls.push(el("path", {d:"M14 -8 Q26 -16 38 -9 Q26 -5 14 -8Z", fill:col[2], opacity:".65"}, g)); /* vây lưng thấp quét sau */
    finEls.push(el("path", {d:"M11 7 Q19 12 27 10 Q17 14 7 12 Q8 9 11 7Z", fill:col[2], opacity:".5"}, g)); /* vây hậu môn màng mỏng sát bụng sau */
    var pec = el("path", {d:"M39 2 Q32 4 26 9 Q34 10 40 6 Q41 3 39 2Z", fill:col[2], opacity:".55"}, g); /* vây ngực áp sườn sau mang, trong đường bụng */
    finEls.push(pec);
    /* vảy xếp lớp + đường bên + mang */
    for (var sr=0; sr<2; sr++) for (var sc=0; sc<4; sc++){
      lineEls.push(el("path", {d:"M"+(10+sc*8+(sr%2)*4)+" "+(-5+sr*8)+" a5.4 5.4 0 0 0 9 0",
        stroke:col[2], "stroke-width":1.4, fill:"none", opacity:".5"}, g));
    }
    lineEls.push(el("path", {d:"M4 1 Q26 -2 44 0", stroke:col[2], "stroke-width":1.6,
      "stroke-dasharray":"3.4 2.6", fill:"none", opacity:".6"}, g)); /* đường bên */
    lineEls.push(el("path", {d:"M40 -8 q6 8 0 16", stroke:col[2], "stroke-width":2.2,
      fill:"none", opacity:".75"}, g)); /* mang */
    el("circle", {cx:47, cy:-3, r:3.1, fill:"#ffffff"}, g);
    el("circle", {cx:48, cy:-3, r:1.9, fill:"#10222e"}, g);
    el("circle", {cx:47.2, cy:-4, r:.8, fill:"#ffffff"}, g);
    lineEls.push(el("path", {d:"M53 3 q-4 3 -8 2", stroke:col[2], "stroke-width":2,
      fill:"none", "stroke-linecap":"round"}, g)); /* miệng */
    swimmers.push({
      g:g, tail:tail, pec:pec, bodyEl:bodyEl, bellyEl:bellyEl, finEls:finEls, lineEls:lineEls,
      x:140+Math.random()*540, y:372+Math.random()*104,
      dir:Math.random()<.5?-1:1, speed:.3+Math.random()*.55,
      phase:Math.random()*6.28, scale:.75+Math.random()*.85,
      z:Math.random(), zSpeed:.12+Math.random()*.2, turn:1, target:null, leap:null
    });
  }
  applyPerfCounts();
  var bubbles = [];
  function spawnBubble(){
    var c = el("circle", {r:2.5+Math.random()*3.5, fill:"#ffffff", opacity:".55"}, bubbleLayer);
    bubbles.push({c:c, x:150+Math.random()*520, y:492, speed:.5+Math.random()*.8, wob:Math.random()*6.28});
  }
  var heroSwimmer = null; // con cá đang rình phao

  function ripple(x, y, big){
    var layer = $("ripples");
    var rings = big ? PERF.cfg().ripple : Math.max(1, PERF.cfg().ripple - 1);
    for (var i=0;i<rings;i++){
      (function(i){
        var e = el("ellipse", {cx:x, cy:y, rx:6, ry:2.4, fill:"none", stroke:"#ffffff", "stroke-width":2.4, opacity:.85}, layer);
        var start = performance.now() + i*140;
        (function anim(now){
          var p = (now - start) / 900;
          if (p < 0){ rafOnce(anim); return; }
          if (p >= 1){ e.remove(); return; }
          e.setAttribute("rx", 6 + p*(big?58:34));
          e.setAttribute("ry", 2.4 + p*(big?19:11));
          e.setAttribute("opacity", .85*(1-p));
          rafOnce(anim);
        })(performance.now());
      })(i);
    }
  }
  var dropsAlive = 0;
  function splashDrops(x, y, n){
    var layer = $("ripples");
    n = Math.max(1, Math.round(n * PERF.cfg().drops));
    for (var i=0;i<n;i++){
      if (dropsAlive >= PERF.cfg().maxDrops) return;
      dropsAlive++;
      (function(){
        var c = el("circle", {cx:x, cy:y, r:2+Math.random()*2.6, fill:"#dff6ff"}, layer);
        var vx = (Math.random()-.5)*4.4, vy = -(2.4+Math.random()*3), px=x, py=y, life=0;
        (function anim(){
          var f = PERF.dtF; /* theo thời gian thật: khung chậm không nhảy giọt */
          life+=f; px+=vx*f; py+=vy*f; vy+=.32*f;
          c.setAttribute("cx",px.toFixed(1)); c.setAttribute("cy",py.toFixed(1));
          if (py > y+4 || life>40){ c.remove(); dropsAlive--; return; }
          rafOnce(anim);
        })();
      })();
    }
  }

  /* ---------- Vẽ dây + phao ---------- */
  var lineEl = $("line"), bobberEl = $("bobber"), biteEl = $("biteMark");
  var rodAngle = 0, rodBend = 0; /* góc vung cần + độ cong khi kéo cá */
  function tipPos(){
    var a = rodAngle * Math.PI/180, cx = ROD_HANDLE.x, cy = ROD_HANDLE.y;
    var dx = ROD_TIP.x - cx, dy = (ROD_TIP.y + rodBend*26) - cy;
    return {x: cx + dx*Math.cos(a) - dy*Math.sin(a), y: cy + dx*Math.sin(a) + dy*Math.cos(a)};
  }
  var kidDropY = 0;
  function kidDrop(){
    /* Đáp xuống map mới: đội chong chóng tre bay xuống, chạm đất là tháo ra
       cất đi — lúc câu bình thường không đội nữa */
    var prop = $("propeller"), start = performance.now(), dur = 1050;
    setKidMotion("nvDap", 1080); /* đáp xuống, bước hướng về hồ */
    if (prop) prop.classList.add("worn", "fast");
    noiseBurst(.7, "bandpass", 900, 320, .08); /* gió khi đáp xuống */
    (function anim(now){
      var p = Math.min(1, (now - start) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      kidDropY = -185 * (1 - e) + (p > .82 ? Math.sin((p-.82)/.18*Math.PI) * -7 : 0);
      $("kid").setAttribute("transform", "translate(0," + kidDropY.toFixed(1) + ")");
      drawRod();
      if (p < 1) rafOnce(anim);
      else {
        kidDropY = 0;
        $("kid").removeAttribute("transform");
        drawRod();
        ripple(300, 392, false);
        if (prop){
          prop.classList.remove("fast");
          setTimeout(function(){ prop.classList.remove("worn"); }, 420); /* tháo chong chóng */
        }
        hint.textContent = "🛬 Đáp xuống " + MAPS[currentMap].name
          + " rồi — tháo chong chóng tre cất đi, câu bình thường thôi nào!";
      }
    })(performance.now());
  }
  var rodEl = null, rodPathEl = null;
  function drawRod(){
    if (!rodEl){ rodEl = $("rod"); rodPathEl = $("rodPath"); }
    rodEl.setAttribute("transform", "translate(0,"+kidDropY+") rotate("+rodAngle.toFixed(2)+" "+ROD_HANDLE.x+" "+ROD_HANDLE.y+")");
    rodPathEl.setAttribute("d",
      "M150 282 Q"+(205 + rodBend*8)+" "+(205 + rodBend*30)+" "+ROD_TIP.x+" "+(ROD_TIP.y + rodBend*24));
  }
  /* Ném qua đầu như câu thật, tổng 720ms khớp phao:
     0-240ms đưa cần ra sau hướng 1-2 giờ, đọt cong nạp lực;
     240-300ms dừng một nhịp ngắn; 300-420ms vung tới tăng tốc
     đều, thả dây ở ~300ms khi cần hướng 10-11 giờ, dừng dứt
     khoát; 420-720ms hạ đầu cần theo phao tới khi chạm nước. */
  function swingRod(){
    var start = performance.now(), dur = 720;
    (function anim(now){
      var t = Math.min(dur, now - start);
      if (t < 240){
        var p1 = t/240;
        rodAngle = -26 * (1 - Math.pow(1-p1, 2));
        rodBend = .55 * p1;
      } else if (t < 300){
        rodAngle = -26; rodBend = .55; /* dừng nhịp, cần nạp lực */
      } else if (t < 420){
        var p2 = (t-300)/120;
        rodAngle = -26 + 40 * (p2*p2*(3-2*p2));
        rodBend = .55 * (1-p2) + .18 * Math.sin(p2*Math.PI);
      } else {
        var p3 = (t-420)/300;
        rodAngle = 14 - 8 * (1 - Math.pow(1-p3, 2));
        rodBend = .12 * (1-p3);
      }
      drawRod();
      if (t < dur) rafOnce(anim);
      else { rodAngle = 6; rodBend = 0; drawRod(); }
    })(performance.now());
  }
  /* Pump-and-reel: nâng cần ~45 độ kéo cá rồi hạ đầu cần thu
     dây chùng, một chu kỳ khớp mỗi lần bấm KÉO. */
  var pumpStart = 0;
  function pumpRod(){
    pumpStart = performance.now();
    (function anim(now){
      if (now !== pumpStart && performance.now() - pumpStart > 260) return;
      var t = Math.min(260, performance.now() - pumpStart);
      var p = t/260;
      rodAngle = p < .45 ? 4 - 16 * Math.sin(p/.45 * Math.PI/2)
                         : -12 + 16 * Math.sin((p-.45)/.55 * Math.PI/2);
      rodBend = Math.max(rodBend, .5 * Math.sin(p * Math.PI));
      drawRod();
      if (t < 260) rafOnce(anim);
      else { rodAngle = 4; drawRod(); }
    })(performance.now());
  }
  function drawLine(taut){
    var tip = tipPos(), now = performance.now()/1000;
    var sway = taut ? Math.sin(now*22)*2.2 : Math.sin(now*1.9)*11; /* dây đung đưa theo gió / rung khi căng */
    var mx = (tip.x + bobber.x)/2 + sway;
    var my = Math.min(tip.y, bobber.y) + (taut ? 8 + rodBend*10 : 48 + Math.sin(now*2.4)*7);
    lineEl.setAttribute("d", "M"+tip.x+" "+tip.y+" Q"+mx+" "+my+" "+bobber.x+" "+(bobber.y-16));
  }
  var baitStartAt = 0, baitLifeMs = 0;
  function baitLeftFrac(){
    if (!baitLifeMs) return 1;
    return Math.max(0, 1 - (performance.now() - baitStartAt) / baitLifeMs);
  }
  var baitRingEl = null, baitRingBgEl = null;
  function drawBaitRing(){
    if (!baitRingEl){ baitRingEl = $("baitRing"); baitRingBgEl = $("baitRingBg"); }
    var ring = baitRingEl, bg = baitRingBgEl;
    if (!ring) return;
    var show = state === "waiting" && baitLifeMs > 0;
    ring.style.display = show ? "" : "none";
    if (bg) bg.style.display = show ? "" : "none";
    if (!show) return;
    var f = baitLeftFrac();
    ring.setAttribute("stroke-dashoffset", (100.5 * (1 - f)).toFixed(1));
    ring.setAttribute("stroke", f > .45 ? "#16A34A" : f > .2 ? "#F26522" : "#e23b3b");
    ring.setAttribute("opacity", f > .2 ? ".85" : (Math.sin(performance.now()/90) > 0 ? "1" : ".35"));
  }
  function placeBobber(){
    var now = performance.now()/1000;
    var tilt = Math.sin(now*2.7) * 9 + Math.sin(now*4.3) * 4; /* phao lắc theo sóng */
    var sc = 1 + Math.sin(now*3.1) * .07; /* phao nhô lên chìm xuống tạo cảm giác 3D */
    bobberEl.setAttribute("transform",
      "translate("+bobber.x.toFixed(1)+","+bobber.y.toFixed(1)+") rotate("+tilt.toFixed(1)+") scale("+sc.toFixed(3)+")");
  }

  /* ---------- Vòng lặp cảnh (trong vòng khung hình chung) ---------- */
  var t0 = performance.now();
  var nextLeapAt = performance.now() + 3500;
  var legsEl = null, lastAmbientAt = 0, revealEl = null;
  function perfSyncPaused(){
    /* Pop-up/thẻ cá mở: cảnh phía sau đứng yên, khỏi vẽ lại sau lưng pop-up */
    if (!revealEl) revealEl = $("reveal");
    var open = !!document.querySelector(".popup:not([hidden])")
      || (revealEl && revealEl.classList.contains("show"));
    PERF.paused = open;
    document.body.classList.toggle("popOpen", open);
  }
  function sceneLoop(now){
    if (PERF.frame % 12 === 0) perfSyncPaused();
    /* Module 2 · Môi trường đang hiện thì cảnh câu ẩn hẳn:
       không cập nhật cá bơi/mưa/bong bóng sau lưng nữa. */
    if (PERF.paused || document.hidden
        || document.body.classList.contains("ecoMode")){ lastAmbientAt = 0; return; }
    var t = (now - t0)/1000;
    /* Máy yếu: cảnh nền (cá bơi, mưa, bong bóng) cập nhật cách khung ~30/giây,
       còn phao + dây câu bên dưới vẫn cập nhật mọi khung cho nhạy tay */
    var ambient = PERF.tier < 2 || (PERF.frame % 2 === 0);
    if (ambient){
      var dtF = Math.max(.4, Math.min(3, (now - (lastAmbientAt || now - 16.7)) / 16.667));
      lastAmbientAt = now;
      /* Cá dưới nước thỉnh thoảng tự nhảy vọt lên mặt nước rồi lặn xuống */
      if (now > nextLeapAt && state !== "reeling"){
        nextLeapAt = now + (4200 + Math.random()*5200)
          * (currentWeather === "mua" ? .5 : currentWeather === "dem" ? 1.35 : 1)
          * (PERF.tier === 2 ? 1.8 : PERF.tier === 1 ? 1.3 : 1);
        var cands = swimmers.filter(function(sw){ return sw.active && !sw.target && !sw.leap && sw.y < 438; });
        if (cands.length){
          var jumper = cands[Math.floor(Math.random()*cands.length)];
          jumper.leap = { start: now, dur: 980, x0: jumper.x, y0: Math.min(jumper.y, 404),
                          dir: jumper.dir, dist: 96 + Math.random()*70 };
          ripple(jumper.x, jumper.leap.y0 + 8, true);
          splashDrops(jumper.x, jumper.leap.y0 + 4, 12);
          if (audio && soundOn) splash(.13);
        }
      }
      var detailFrame = PERF.tier === 0 || (PERF.frame % 2 === 0);
      swimmers.forEach(function(s){
        if (!s.active) return;
        var leapY = 0, leapRot = 0, leaping = false;
        if (s.leap){
          var lp = Math.min(1, (now - s.leap.start) / s.leap.dur);
          leaping = true;
          s.x = s.leap.x0 + s.leap.dir * s.leap.dist * lp;
          s.y = s.leap.y0;
          leapY = -Math.sin(lp * Math.PI) * 108; /* vọt hẳn lên khỏi mặt nước */
          leapRot = s.leap.dir * (-42 + 84 * lp); /* cong thân: chúc đầu lên rồi lao xuống */
          if (lp > .42 && lp < .58 && Math.random() < .5 * dtF)
            splashDrops(s.x, s.y + leapY + 18, 2); /* giọt nước văng theo thân cá */
          if (lp >= 1){
            s.y = s.leap.y0 + 14;
            ripple(s.x, s.leap.y0 + 10, true);
            splashDrops(s.x, s.leap.y0 + 6, 16);
            if (audio && soundOn) splash(.16);
            s.leap = null; leaping = false; leapY = 0; leapRot = 0;
          }
        } else if (s.target){
          var dx = s.target.x - s.x, dy = (s.target.y + 16) - s.y;
          var k = Math.min(1, .014 * dtF);
          s.x += dx*k; s.y += dy*k;
          s.dir = dx >= 0 ? 1 : -1;
          s.z += (1 - s.z) * Math.min(1, .02 * dtF); /* bơi gần mặt nước khi rình phao */
        } else {
          s.x += s.dir * s.speed * (.55 + s.z * .8) * dtF
            * (currentWeather === "mua" ? 1.35 : currentWeather === "dem" ? .82 : 1);
          if (currentWeather === "mua") s.y += (384 - s.y) * .0022 * dtF;  /* mưa cá nổi mặt nước */
          if (currentWeather === "dem") s.y += (462 - s.y) * .0016 * dtF;  /* đêm cá lặn sâu rình mồi */
          s.y += Math.sin(t*1.4 + s.phase) * .35 * dtF;
          if (s.x > 716) s.dir = -1;
          if (s.x < 118) s.dir = 1;
          if (s.y < 362) s.y = 362;
          if (s.y > 492) s.y = 492;
          /* chiều sâu 3D: lúc xa lúc gần, cá to-nhỏ và rõ-mờ theo khoảng cách */
          s.z = .5 + .5 * Math.sin(t * s.zSpeed + s.phase * 2.1);
        }
        /* quay đầu 3D: thân cá thu hẹp dần rồi mở ra phía bên kia */
        s.turn += ((s.dir) - s.turn) * Math.min(1, .055 * dtF);
        var depthScale = s.scale * (.55 + s.z * .75) * (leaping ? 1.18 : 1);
        var wag = Math.sin(t*8 + s.phase) * 6;
        /* vẫy đuôi + vây ngực: chi tiết nhỏ, máy yếu thì cập nhật cách khung */
        if (detailFrame || leaping){
          s.tail.setAttribute("transform", "rotate("+(Math.sin(t*11 + s.phase) * (leaping ? 38 : 27)).toFixed(1)+" 3 0)");
          s.pec.setAttribute("transform", "rotate("+(Math.sin(t*9 + s.phase + 1.2) * 13).toFixed(1)+" 39 4)");
          var op = leaping ? 1 : .45 + s.z * .55;
          if (Math.abs(op - (s.lastOp || 0)) > .02){ s.lastOp = op; s.g.setAttribute("opacity", op.toFixed(2)); }
        }
        s.g.setAttribute("transform",
          "translate("+s.x.toFixed(1)+","+(s.y + leapY + Math.sin(t*2.1 + s.phase) * 2.4).toFixed(1)+") rotate("+(wag*.55 + leapRot).toFixed(1)+") skewY("+(Math.sin(t*8 + s.phase)*3.2).toFixed(2)+") scale("+(s.turn*depthScale).toFixed(3)+","+depthScale.toFixed(3)+")");
      });
      if (currentWeather === "mua"){
        rainDrops.forEach(function(d){
          if (!d.active) return;
          d.y += d.speed * dtF; d.x -= 2.1 * dtF;
          if (d.y > 522){ d.y = -30 - Math.random()*40; d.x = Math.random()*840; }
          d.line.setAttribute("x1", d.x.toFixed(1)); d.line.setAttribute("y1", d.y.toFixed(1));
          d.line.setAttribute("x2", (d.x - 4.5).toFixed(1)); d.line.setAttribute("y2", (d.y + d.len).toFixed(1));
        });
        if (Math.random() < .16 * dtF) /* gợn mưa li ti khắp mặt nước */
          ripple(150 + Math.random()*560, 352 + Math.random()*128, false);
      }
      if (Math.random() < .05 * dtF && bubbles.length < PERF.cfg().bubbles) spawnBubble();
      bubbles = bubbles.filter(function(b){
        b.y -= b.speed * dtF; b.x += Math.sin(t*3 + b.wob)*.4*dtF;
        b.c.setAttribute("cx", b.x.toFixed(1)); b.c.setAttribute("cy", b.y.toFixed(1));
        if (b.y < 330){ b.c.remove(); return false; }
        return true;
      });
      if (!legsEl) legsEl = $("legs");
      legsEl.setAttribute("transform", "rotate("+(Math.sin(t*2.2)*3.4).toFixed(2)+" 160 344)");
    }
    if (state === "waiting" || state === "bite"){
      var dip = state === "bite"
        ? 15 + Math.sin(t*26)*3.4 /* cá đớp: phao chìm hẳn và rung bần bật */
        : Math.sin(t*2.6)*3.4 + Math.sin(t*4.1+1.3)*1.8; /* phao nổi trên hai lớp sóng */
      bobber.y = bobber.baseY + dip;
      if (state === "waiting" && Math.random() < .012) ripple(bobber.x, bobber.y+5, false);
      placeBobber(); drawLine(state === "bite"); drawBaitRing();
    }
    if (rodBend > .01 && state !== "casting"){ rodBend *= Math.pow(.9, PERF.dtF); drawRod(); }
  }
  addAnim(function(now){ sceneLoop(now); return true; });

  /* ---------- Luồng chơi ---------- */
  function cast(){
    if (khachBiKhoaTen()){ moNhapTenKhach(); return; }
    state = "casting"; clearTimers(); showWelcome(true); countPlay(); setKidMotion("nvNem", 740);
    fishEvent("cast", { map: currentMap });
    enterFishingFocus(); /* quăng câu là cảnh tự mở rộng toàn khung */
    btn.disabled = true; btn.className = "wait"; btn.textContent = "Đang thả câu…";
    setStatus(selected.bait.name + " · " + MAPS[currentMap].icon + " " + MAPS[currentMap].name);
    swingRod();
    setTimeout(castSnd, 300); /* tiếng vút đúng lúc thả dây */
    var target = {x: 400 + Math.random()*196 + selected.sinker.cast, y: 356 + Math.random()*78};
    var startT = performance.now(), dur = 720, start = null;
    bobberEl.style.display = "";
    (function anim(now){
      var t = now - startT;
      if (t < 300){ /* phao giữ ở đầu cần lúc lấy đà + dừng nhịp */
        var tip = tipPos();
        bobber.x = tip.x; bobber.y = tip.y + 14;
        placeBobber(); drawLine(false);
        rafOnce(anim); return;
      }
      if (!start) start = tipPos();
      var p = Math.min(1, (t - 300)/(dur - 300));
      bobber.x = start.x + (target.x - start.x)*p;
      bobber.y = start.y + (target.y - start.y)*p - Math.sin(p*Math.PI)*105;
      placeBobber(); drawLine(false);
      if (p < 1){ rafOnce(anim); return; }
      bobber.baseY = target.y; bobber.y = target.y;
      splash(.2); ripple(bobber.x, bobber.y+4, false); splashDrops(bobber.x, bobber.y, 8);
      waitForFish();
    })(performance.now());
  }

  function waitForFish(){
    state = "waiting"; renderSkills(); setKidMotion("nvCho");
    currentFish = pickFish();
    btn.disabled = false; btn.className = "wait"; btn.textContent = "Giật cần!";
    setStatus(weatherDef().icon + " Chờ cá… 🐟");
    hint.textContent = "Phao chìm hẳn mới giật!";
    var activeSwimmers = swimmers.filter(function(sw){ return sw.active; });
    heroSwimmer = activeSwimmers[Math.floor(Math.random()*activeSwimmers.length)];
    heroSwimmer.target = bobber;
    /* Chờ cá ăn câu ngẫu nhiên 1-10 giây mỗi lượt (mồi/trời/chì chỉnh nhẹ, vẫn trong 1-10s) */
    var waitMs = (1000 + Math.random()*9000) * selected.bait.wait * selected.sinker.wait
      * (currentFish.nibbler ? .8 : 1) * weatherDef().waitMul;
    waitMs = Math.max(1000, Math.min(10000, waitMs));
    if (currentMap === "song") waitMs = 5000 + Math.random() * 6000; /* sông: cá ít, chờ 5-11 giây */
    /* Mồi sống: chờ vượt sức sống của mồi thì mồi hỏng, mất ít gold.
       Boss không trừ oan: cá boss luôn đớp trước khi mồi hỏng. */
    baitLifeMs = selected.bait.life || 9000;
    baitStartAt = performance.now();
    if (currentFish.boss) waitMs = Math.min(waitMs, Math.max(1000, baitLifeMs - 600));
    // cá bơi quanh rỉa mồi rải đều trong lúc chờ cho hồi hộp
    var tier = fishTier(currentFish);
    var nibbles = Math.max(1, Math.round(waitMs / 2300)) + (currentFish.nibbler ? 2 : 0) + (tier - 1);
    for (var i=0;i<nibbles;i++){
      (function(k){
        later(function(){
          if (state !== "waiting") return;
          ripple(bobber.x, bobber.y+4, !!(currentFish && currentFish.boss));
          pulseKid("nvRia", 460, "nvCho"); /* chồm chú ý đúng nhịp phao rỉa */
          nibbleSnd(!!(currentFish && currentFish.boss));
          setStatus(currentFish && currentFish.boss ? "⚠️ Mặt nước động mạnh…"
            : currentFish && currentFish.nibbler ? "💦 Cá rỉa mồi lia lịa!"
            : "💦 Phao nhúc nhích…");
        }, waitMs * (0.18 + 0.72 * (k + Math.random()) / nibbles));
      })(i);
    }
    if (baitLifeMs < waitMs) later(baitSpoiled, baitLifeMs);
    /* Cá cấp 3-4 khôn: đôi khi ăn trộm mồi rồi chuồn mất */
    if (tier >= 3 && !currentFish.boss && Math.random() < .09 + (tier - 3) * .06){
      later(function(){
        if (state === "waiting") escape("🐟 Cá ăn trộm mồi mất rồi!");
      }, waitMs * .8);
    } else {
      later(bite, waitMs);
    }
  }

  /* Mồi chờ lâu quá bị hỏng/chết: mất mồi + ít gold, quăng lại mồi mới */
  function baitSpoiled(){
    if (state !== "waiting") return;
    clearTimers(); state = "idle"; baitLifeMs = 0; setKidMotion("nvXu", 900);
    exitFishingFocus(false);
    if (heroSwimmer){ heroSwimmer.target = null; heroSwimmer = null; }
    var loss = Math.min(gold, selected.bait.cost || 2);
    gold -= loss;
    updateGoldUI(true); if (loss) goldFloatFx(-loss);
    saveProgress();
    ripple(bobber.x, bobber.y+5, true); splash(.15);
    tone(392, .3, "sine", .13, 0, 196);
    setStatus("🥀 Mồi hỏng rồi!" + (loss ? " −" + loss + "🪙" : ""));
    hint.textContent = "";
    hideTackle(); renderSkills();
    btn.disabled = false; btn.className = ""; btn.textContent = "🎣 Thả câu lại!"; capNhatKhoaTenKhach();
  }
  /* Thu mồi kịp lúc vòng sắp hết: mồi còn sống, không mất gold */
  function retrieveBait(){
    clearTimers(); state = "idle"; baitLifeMs = 0; setKidMotion("nvThu", 460);
    exitFishingFocus(false);
    if (heroSwimmer){ heroSwimmer.target = null; heroSwimmer = null; }
    ripple(bobber.x, bobber.y+4, false);
    tone(587, .15, "triangle", .14);
    setStatus("🎣 Thu mồi kịp · mồi còn sống");
    hint.textContent = "";
    hideTackle(); renderSkills();
    btn.disabled = false; btn.className = ""; btn.textContent = "🎣 Thả câu lại!"; capNhatKhoaTenKhach();
  }

  function bite(){
    if (state !== "waiting") return;
    state = "bite"; baitLifeMs = 0; renderSkills(); setKidMotion("nvCan", 600);
    btn.className = "bite"; btn.textContent = "GIẬT CẦN NGAY! ⚡";
    if (currentFish.boss){
      setStatus(currentFish.eventBoss
        ? "🌈 BOSS SỰ KIỆN " + currentFish.name.toUpperCase() + " CẮN CÂU!!!"
        : "⚠️ BOSS " + currentFish.name.toUpperCase() + " CẮN CÂU!!!", bossCls());
      hint.textContent = currentFish.eventBoss
        ? "🌈 Giật · KÉO liên tục!" : "⚠️ Giật · KÉO liên tục!";
      /* tiếng gầm phát ở biteSnd bên dưới */
      document.querySelector(".sceneWrap").classList.add("shake");
    } else {
      setStatus("CÁ CẮN CÂU RỒI!!!", "bite");
      hint.textContent = "⚡ Giật ngay!";
    }
    fishEvent("bite", { boss: !!currentFish.boss });
    splash(.3); ripple(bobber.x, bobber.y+6, true); splashDrops(bobber.x, bobber.y, 16);
    biteEl.style.display = "";
    biteEl.setAttribute("transform", "translate("+(bobber.x+34)+","+(bobber.y-42)+")");
    biteSnd(!!currentFish.boss); tone(1175, .14, "square", .07); tone(1568, .2, "square", .07, .13);
    if (navigator.vibrate) navigator.vibrate(60);
    later(function(){
      if (state === "bite") escape(currentFish.boss
        ? "Boss nhả mồi lặn mất rồi! Tiếc quá Minh Quân ơi…"
        : "Ôi, chậm một chút là cá nhả mồi mất rồi!");
    }, selected.bobber.window * (selected.hook ? selected.hook.windowMul : 1)
       * (currentFish.nibbler ? .85 : 1)
       * (1 - (fishTier(currentFish) - 1) * .07)  /* cá cấp cao né giật nhanh hơn */
       * jerkMul()                                 /* kỹ năng Giật lên cấp bù lại */
       * weatherDef().windowMul * outfitWindowMul() /* đêm đèn phao dễ giật, mưa đớp mạnh phải nhanh */
       + (currentFish.boss ? 900 : 0));
  }

  function escape(msg){
    setKidMotion("nvXu", 1200);
    fishEvent("escape", {});
    clearTimers(); state = "idle"; baitLifeMs = 0;
    exitFishingFocus(false); /* cá thoát: về bố cục thường */
    hideBoss(); renderSkills();
    if (heroSwimmer){ heroSwimmer.target = null; heroSwimmer = null; }
    biteEl.style.display = "none";
    $("reelBar").style.display = "none";
    splash(.18); ripple(bobber.x, bobber.y+4, true);
    tone(520, .35, "sine", .14, 0, 220);
    setStatus(msg);
    hint.textContent = "";
    hideTackle();
    btn.disabled = false; btn.className = ""; btn.textContent = "🎣 Thả câu lại!"; capNhatKhoaTenKhach();
  }

  function hideTackle(){
    rodAngle = 6; rodBend = 0; drawRod();
    bobberEl.style.display = "none";
    lineEl.setAttribute("d", "");
  }

  function startReel(){
    clearTimers(); state = "reeling"; kidKeoShown = -1;
    /* Giật cần: quét lên ngửa sau ~45 độ dứt khoát, rồi ghì kéo */
    setKidMotion("nvGiat", 390);
    setTimeout(function(){ if (state === "reeling") setKidMotion("nvKeo"); }, 390);
    rodAngle = -14; rodBend = .7; drawRod();
    fishEvent("reel", { boss: !!currentFish.boss });
    bossScale = currentFish.boss
      ? 1 + Math.max(0, level - fishTier(currentFish)) * .22 : 1;
    surgeAt = performance.now() + 2400 + Math.random()*2000;
    biteEl.style.display = "none";
    btn.className = ""; btn.textContent = "KÉO! KÉO! 💪";
    if (currentFish.boss){
      setStatus(currentFish.eventBoss
        ? "🌈 ĐẤU BOSS SỰ KIỆN! Ấn KÉO liên tục!!!"
        : "👑 ĐẤU BOSS! Ấn KÉO liên tục!!!", bossCls());
      hint.textContent = "💪 KÉO liên tục!";
      bossSkill = null; lastBossSkill = ""; bossEnraged = false; bossStunUntil = 0;
      nextBossSkillAt = performance.now() + 1300;
      $("bossLayer").style.display = "";
      $("bossFin").setAttribute("fill", currentFish.eventBoss ? "url(#rainbowGrad)" : currentFish.fin);
      $("bossShadow").setAttribute("rx", currentFish.eventBoss ? 96 : 72);
      tone(98, .5, "sawtooth", .15); tone(147, .5, "sawtooth", .13, .25);
    } else {
      setStatus("Dính cá rồi! Bấm KÉO liên tục!");
      hint.textContent = currentFish.skillSet ? "⚡ Cá này có kỹ năng riêng đó!"
        : currentFish.strength >= 3.4 ? "💪 Cá khỏe · kéo nhanh!" : "";
      if (currentFish.skillSet){
        bossSkill = null; lastBossSkill = ""; bossEnraged = false; bossStunUntil = 0;
        nextBossSkillAt = performance.now() + 1600;
      }
    }
    reel = currentFish.eventBoss ? 36 : currentFish.boss ? 30 : 34; lastTick = performance.now();
    renderSkills();
    $("reelBar").style.display = "block";
    updateReelBar();
    fishThrash();
    addAnim(reelLoop);
  }
  var reelFillEl = null, reelBarEl = null, reelBarLow = null;
  function updateReelBar(){
    if (!reelFillEl){ reelFillEl = $("reelFill"); reelBarEl = $("reelBar"); }
    /* transform thay cho width: không tính lại bố cục mỗi khung hình */
    reelFillEl.style.transform = "scaleX(" + (Math.max(0, Math.min(100, reel)) / 100).toFixed(3) + ")";
    var low = reel < 26;
    if (low !== reelBarLow){ reelBarLow = low; reelBarEl.className = low ? "low" : ""; }
  }
  function bossGainMul(){
    if (performance.now() < bossStunUntil) return 1.25;
    if (bossSkill && BOSS_SKILLS[bossSkill]) return BOSS_SKILLS[bossSkill].gain;
    return 1;
  }
  function startBossSkill(now, forced){
    var pool = (currentFish.skillSet || ["dash","sink","rock"]).slice();
    /* Người chơi cấp cao thì boss học thêm chiêu mới khôn khéo hơn */
    if (currentFish.boss && level >= 3) pool = pool.concat(["snap", "whirlpool", "guard"]);
    if (currentFish.boss && level >= 4) pool = pool.concat(["leap", "redEyes", "frenzy"]);
    pool = pool.filter(function(k, idx){
      return k !== lastBossSkill && pool.indexOf(k) === idx;
    });
    bossSkill = forced || pool[Math.floor(Math.random()*pool.length)];
    lastBossSkill = bossSkill;
    var def = BOSS_SKILLS[bossSkill];
    var dur = def.dur;
    if (bossEnraged && !forced) dur *= .85;
    bossSkillEnd = now + dur;
    setStatus(currentFish.boss ? def.status
      : "⚡ " + currentFish.name + " tung chiêu " + (SKILL_NAMES[bossSkill] || "Kỹ Năng") + "!",
      bossCls());
    hint.textContent = def.hint;
    tone(def.tone[0], .35, def.tone[2], .13, 0, def.tone[1]);
    splash(.28); ripple(bobber.x, bobber.y+6, true); splashDrops(bobber.x, bobber.y, 16);
    if (navigator.vibrate) navigator.vibrate(70);
  }
  var lastSkillRenderAt = 0, bossLayerEl = null, bossFinEl = null, bossShadowEl = null, bossEyeEl = null;
  function reelLoop(now){
    if (state !== "reeling") return false;
    var dt = Math.min(.05, (now - lastTick)/1000); lastTick = now;
    var stunned = now < bossStunUntil;
    if ((currentFish.boss || currentFish.skillSet) && !stunned){
      if (bossSkill && now >= bossSkillEnd){
        bossSkill = null;
        nextBossSkillAt = now + (bossEnraged ? 900 : 1700) + Math.random()*800;
        setStatus(currentFish.boss ? "Boss đang lấy sức… Ấn KÉO liên tục!"
          : currentFish.name + " đang lấy sức… KÉO mau!", "boss");
      } else if (!bossSkill && now >= nextBossSkillAt){
        startBossSkill(now);
      }
      if (currentFish.boss && !bossEnraged && reel >= 68 - Math.max(0, level - fishTier(currentFish)) * 4){
        bossEnraged = true;
        document.querySelector(".sceneWrap").classList.add("shake");
        if (currentFish.ultimate){
          setStatus("🔥 BOSS NỔI GIẬN! Sắp tung chiêu cuối!", bossCls());
          hint.textContent = "🔥 Chiêu cuối!";
          tone(147, .4, "sawtooth", .15, 0, 294);
          startBossSkill(now, currentFish.ultimate);
        } else {
          setStatus("🔥 BOSS NỔI GIẬN! Chiêu ra nhanh hơn!", "boss");
          hint.textContent = "🔥 KÉO · dùng kỹ năng!";
          tone(147, .4, "sawtooth", .15, 0, 294);
        }
      }
    }
    var drainMul = stunned ? 0 : 1;
    if (now < weakenUntil) drainMul *= .45;
    if (vipActive()) drainMul *= .6; /* VIP: cá kéo yếu đi 40% trong 6 giây */
    if (bossSkill && BOSS_SKILLS[bossSkill] && !stunned) drainMul *= BOSS_SKILLS[bossSkill].drain;
    var tierNow = fishTier(currentFish);
    drainMul *= 1 + (tierNow - 1) * .09;             /* cá cấp cao kéo khỏe, lặn sâu hơn */
    drainMul *= weatherDef().drainMul;               /* mưa cá khỏe hơn, đêm cá săn mồi lì hơn */
    if (currentFish.boss) drainMul *= bossScale;     /* boss mạnh theo cấp người chơi */
    if (tierNow >= 3 && !stunned)                    /* vùng vẫy theo nhịp khó đoán */
      drainMul *= Math.max(.55, 1 + .45 * Math.sin(now/420 + currentFish.strength));
    /* Cá cấp cao bất ngờ giật dây chạy trốn */
    if (tierNow >= 2 && !stunned && now > surgeAt){
      surgeAt = now + 2600 + Math.random()*2600;
      reel -= 3 + tierNow * 1.6;
      pulseKid("nvVung", 620, "nvKeo"); /* cá vùng: bị kéo chồm tới rồi ghì lại */
      setStatus(currentFish.boss
        ? "⚡ BOSS bất ngờ kéo dây chạy trốn!"
        : "⚡ Cá cấp " + tierNow + " bất ngờ kéo dây! Giữ chặt cần!", currentFish.boss ? bossCls() : "bite");
      splash(.22); splashDrops(bobber.x, bobber.y, 12);
      if (navigator.vibrate) navigator.vibrate(45);
    }
    reel -= (4.5 + currentFish.strength*3.4) * selected.line.drain * drainMul * dt;
    var keoLuc = Math.max(.5, Math.min(2.1,
      .55 + currentFish.strength * .28 * drainMul + (currentFish.boss ? .45 : 0)));
    if (Math.abs(keoLuc - kidKeoShown) > .07){
      kidKeoShown = keoLuc;
      if (!kidEl) kidEl = $("kid");
      if (kidEl) kidEl.style.setProperty("--keo", keoLuc.toFixed(2));
    }
    if (selected.rod.auto) reel += selected.rod.auto * dt; /* cần câu máy tự quay hỗ trợ */
    // cá/boss kéo phao theo chiêu đang xài
    var move = (!stunned && bossSkill && BOSS_SKILLS[bossSkill]) ? BOSS_SKILLS[bossSkill].move : "";
    if (move === "dash" || move === "dashFast"){
      var spd = move === "dashFast" ? 11 : 7.5;
      bobber.x += Math.sin(now/(move === "dashFast" ? 38 : 55)) * spd * PERF.dtF;
      bobber.y = bobber.baseY + Math.sin(now/70)*4;
      if (Math.random() < .3) splashDrops(bobber.x, bobber.y, 3);
    } else if (move === "sink" || move === "still"){
      bobber.x += Math.sin(now/300) * .5 * PERF.dtF;
      bobber.y = bobber.baseY + (move === "sink" ? 16 : 8);
      if (move === "still" && Math.random() < .25) ripple(bobber.x, bobber.y+4, false);
    } else if (move === "rock"){
      bobber.x += (682 - bobber.x) * Math.min(1, .045 * PERF.dtF);
      bobber.y += (456 - bobber.y) * Math.min(1, .045 * PERF.dtF);
    } else if (move === "wave"){
      bobber.x += Math.sin(now/90) * 5 * PERF.dtF;
      bobber.y = bobber.baseY + Math.sin(now/65)*11;
      if (Math.random() < .3) splashDrops(bobber.x, bobber.y, 4);
    } else if (move === "circle" || move === "circleRev"){
      var dirn = move === "circle" ? 1 : -1;
      bobber.x += Math.cos(now/160) * 4.6 * dirn * PERF.dtF;
      bobber.y = bobber.baseY + Math.sin(now/160) * 13;
      if (Math.random() < .2) ripple(bobber.x, bobber.y+4, false);
    } else if (move === "jitter" || move === "jerk"){
      bobber.x += (Math.random()-.5) * (move === "jerk" ? 15 : 10) * PERF.dtF;
      bobber.y = bobber.baseY + (Math.random()-.5)*10;
      if (Math.random() < .4) splashDrops(bobber.x, bobber.y, 3);
    } else if (move === "spray"){
      bobber.x += Math.sin(now/120) * 3 * PERF.dtF;
      bobber.y = bobber.baseY + Math.sin(now/80)*6;
      if (Math.random() < .55) splashDrops(bobber.x + (Math.random()-.5)*46, bobber.y-8, 5);
    } else if (move === "arrow"){
      bobber.x += Math.sin(now/48) * 10 * PERF.dtF;
      bobber.y = bobber.baseY - Math.abs(Math.sin(now/95))*16;
      if (Math.random() < .3) splashDrops(bobber.x, bobber.y+6, 3);
    } else if (move === "leap"){
      bobber.x += Math.sin(now/140) * 4 * PERF.dtF;
      bobber.y = bobber.baseY - Math.abs(Math.sin(now/210))*34;
      if (Math.random() < .35) splashDrops(bobber.x, bobber.baseY, 5);
    } else {
      bobber.x += Math.sin(now/130) * currentFish.strength * .9 * PERF.dtF;
      bobber.y = bobber.baseY + Math.sin(now/90)*5;
    }
    bobber.x = Math.max(300, Math.min(716, bobber.x));
    placeBobber(); drawLine(true);
    if (currentFish.boss){
      if (!bossLayerEl){ bossLayerEl = $("bossLayer"); bossFinEl = $("bossFin");
        bossShadowEl = $("bossShadow"); bossEyeEl = $("bossEye"); }
      bossLayerEl.setAttribute("transform", "translate("+(bobber.x-14).toFixed(1)+","+(bobber.y-4).toFixed(1)+")");
      bossFinEl.setAttribute("opacity", stunned ? .25 : bossSkill === "dash" ? 1 : bossSkill === "sink" ? .12 : bossSkill === "rock" ? .4 : .75);
      bossShadowEl.setAttribute("rx", bossSkill === "sink" ? 92 : 72);
      bossEyeEl.setAttribute("opacity", bossSkill === "sink" ? .3 : 1);
    }
    updateReelBar();
    if (now - lastSkillRenderAt > 200){ lastSkillRenderAt = now; renderSkills(); }
    if (reel <= 0){
      escape(currentFish.boss
        ? "Boss giật đứt dây chạy mất rồi! Lần sau ấn nhanh hơn nhé!"
        : "Tuột mất rồi! Cá khỏe quá…");
      return;
    }
    if (reel >= 100){ landFish(); return; }
    return true;
  }
  function fishThrash(){
    if (state !== "reeling") return;
    thrashSnd(!!currentFish.boss); ripple(bobber.x, bobber.y+4, !!currentFish.boss);
    splashDrops(bobber.x, bobber.y, currentFish.boss ? 18 : 10);
    var layer = $("splashFish");
    layer.innerHTML = "";
    var g = el("g", {}, layer);
    g.innerHTML = fishSVG(currentFish, 110).replace(/<\/?svg[^>]*>/g, "");
    var thStart = performance.now(), thScale = currentFish.boss ? .98 : .62, thX = bobber.x, thY = bobber.y;
    (function thAnim(now){ /* cá nhảy vọt khỏi mặt nước, lật mình vùng vẫy */
      var p = Math.min(1, (now - thStart)/460);
      var jump = Math.sin(p * Math.PI);
      var flip = .3 + .7 * Math.abs(Math.cos(p * Math.PI * 1.6));
      g.setAttribute("transform", "translate("+(thX-34)+","+(thY-30-jump*44)+") rotate("+(-38+76*p)+") scale("+(thScale*flip)+","+thScale+")");
      if (Math.random() < .5) splashDrops(thX + (Math.random()-.5)*40, thY, 2);
      if (p < 1 && state === "reeling") rafOnce(thAnim);
      else layer.innerHTML = "";
    })(performance.now());
    later(fishThrash, 480 + Math.random()*420);
  }


  /* Tính điểm một lần duy nhất cho cá vừa câu.
     Cá thường/cá to: như cũ. Cá nhỏ thả: +điểm bảo tồn + gold ít.
     Cá nhỏ lấy: trừ điểm, không gold, vẫn vào sưu tập/xô. */
  function applyCatch(choice){
    var pc = pendingCatch;
    if (!pc || pc.decided) return;
    pc.decided = true;
    var f = pc.f, size = pc.size, pts = pc.pts, bunch = pc.bunch;
    var released = pc.small && choice === "release";
    var prevBest = Math.max(num(bestScore), num(score)), prevCaught = num(caught);
    var earned = released ? pc.releasePts : pc.small ? 0 : Math.max(0, pts);
    if (released){
      releasedCount += bunch;
      lastGoldGain = 5 * bunch;
      score += pc.releasePts;
    } else if (pc.small){
      keptSmallCount += bunch;
      lastGoldGain = 0;
      score = Math.max(0, score - pc.keepPenalty);
    } else {
      /* Cá đổi thành gold theo độ hiếm (điểm x 0,6), boss nhiều gold nhất */
      lastGoldGain = Math.max(pts > 0 ? 1 : 2, Math.round(pts * .6));
      if (currentOutfit === "vang-kim" || currentOutfit === "chuyen-nghiep")
        lastGoldGain = Math.round(lastGoldGain * 1.15);
      score += pts;
    }
    if (lastGoldGain > 0){
      gold += lastGoldGain;
      updateGoldUI(true); goldFloatFx(lastGoldGain);
      tone(1568, .12, "triangle", .12, .18); tone(2093, .18, "triangle", .1, .3);
    }
    var isNewSpecies = counts[f.id] === 0;
    caught += bunch; counts[f.id] += bunch;
    ensureWeek();
    var prevCaTuan = caTuan, prevDiemTuan2 = diemTuan;
    caTuan += bunch; diemTuan += earned;
    var lines = [];
    if (isNewSpecies) lines.push("📖 Loài mới: " + f.name);
    var nowBest2 = Math.max(num(bestScore), num(score));
    if (!laTenVinhDanh(playerName)){
      var chamDiem = vuaChamMoc(prevBest, nowBest2, MOC_DIEM_VS);
      var chamCa = vuaChamMoc(prevCaught, caught, MOC_CA_VS);
      if (chamDiem) lines.push("⭐ Đạt " + fmtSo(chamDiem));
      if (chamCa) lines.push("🐟 Đạt " + fmtSo(chamCa) + " cá");
    }
    var chamDocQuyen2 = mocDocQuyenVuaCham(prevBest, nowBest2,
      1000000, TRAN_MOC_DIEM);
    if (chamDocQuyen2)
      lines.push("⭐ " + fmtSo(chamDocQuyen2) + " điểm");
    var chamDiemTuan = vuaChamMoc(prevDiemTuan2, diemTuan, MOC_DIEM_TUAN);
    if (chamDiemTuan)
      lines.push("📅 ⭐ Đạt " + fmtSo(chamDiemTuan) + " tuần này");
    var chamCaTuan = vuaChamMoc(prevCaTuan, caTuan, MOC_CA_TUAN);
    if (chamCaTuan)
      lines.push("📅 🐟 Đạt " + fmtSo(chamCaTuan) + " cá tuần này");
    if (lines.length) celebrate(lines);
    checkQuestReward(true); renderQuest();
    if (!released && size > bestSize){ bestSize = size; bestName = f.name; }
    $("score").textContent = score;
    $("caughtCount").textContent = caught;
    refreshHonorAndSkills(); /* chạm mốc điểm là huy hiệu/quà cập nhật ngay */
    var newLevel = Math.max(level, levelFor(caught));
    if (newLevel > level){
      level = newLevel;
      $("level").textContent = level;
      Object.keys(MAP_REQ).forEach(function(m){
        if (level >= MAP_REQ[m]) unlockedMaps[m] = true;
      });
      renderMapTabs(); renderCollectionLocks();
      pendingLevelUp = {level: level, map: LEVELS[level-1].map};
      celebrate(["🏅 Lên Cấp " + level]);
    }
    renderLevelProgress(); renderCollectionLocks();
    $("best").textContent = bestSize ? bestSize + "cm" : "—";
    var slot = $("slot-" + f.id);
    if (slot) slot.classList.add("got");
    var cnt = $("count-" + f.id);
    if (cnt) cnt.textContent = "× " + counts[f.id];
    saveProgress();
    if (!released && f.id !== "rua" && f.id !== "ung" && f.id !== "axolotl"){
      var bf = $("bucketFish");
      var g = el("g", {transform:"translate("+(6+Math.random()*22)+",-16) rotate("+(-24+Math.random()*48)+") scale(.34)"}, bf);
      g.innerHTML = fishSVG(f, 110).replace(/<\/?svg[^>]*>/g, "");
      while (bf.children.length > 4) bf.removeChild(bf.firstChild);
    }
    fishEvent(released ? "released" : "kept",
      { fish: f.name, size: size, bunch: bunch, small: pc.small,
        pts: released ? pc.releasePts : pc.small ? -pc.keepPenalty : pts });
  }

  function landFish(){
    clearTimers(); state = "reveal"; setKidMotion("nvDon", 680); /* bước lùi, vợt xúc cá */
    hideBoss(); renderSkills();
    if (heroSwimmer){ heroSwimmer.target = null; heroSwimmer = null; }
    $("reelBar").style.display = "none";
    landSnd(); splashDrops(bobber.x, bobber.y, 20);

    var f = currentFish;
    var size = f.size[1] ? Math.round(f.size[0] + Math.random()*(f.size[1]-f.size[0])) : 0;
    var sizeBonus = f.size[1] ? Math.round(f.pts * (size - f.size[0]) / Math.max(1,(f.size[1]-f.size[0])) * .8 * selected.sinker.deep) : 0;
    // cá rô hay cắn chùm: lâu lâu dính 2-3 con một lúc
    var bunch = 1;
    if ((f.id === "ro" || f.id === "calinh" || f.id === "longtong" || f.id === "catram" || f.id === "loccon") && Math.random() < .3) bunch = Math.random() < .4 ? 3 : 2;
    var pts = (f.pts + sizeBonus) * bunch;
    if (f.boss && bossScale > 1)
      pts = Math.round(pts * (1 + Math.max(0, level - fishTier(f)) * .25)); /* thưởng boss tăng theo cấp */
    var eventMul = weekendRewardMul(currentMap, !!f.boss);
    if (eventMul > 1) pts *= eventMul; /* gold tính từ điểm nên cũng gấp đôi */

    justUnlockedSkill = "";
    if (f.boss && counts[f.id] === 0){
      justUnlockedSkill = f.id === "bossao" ? "🌿 Làm Yếu Sức Cá"
        : f.id === "bosssen" ? "🌀 Làm Choáng Cá" : "";
    }
    /* Cá nhỏ (dài từ 15cm trở xuống, không phải boss): không được bắt,
       chỉ thả về ao mới được cộng điểm bảo tồn. Chưa thả thì chưa tính
       điểm/gold/sưu tập — thả xong mới tính một lần. */
    var small = !f.boss && !f.eventBoss && size > 0 && size <= 15 && f.id !== "ung";
    pendingCatch = { f: f, size: size, pts: pts, bunch: bunch, small: small,
      eventMul: eventMul,
      releasePts: Math.max(10, pts) + 10 * bunch,
      keepPenalty: Math.max(10, Math.round(pts * .8)) + 5 * bunch,
      decided: false };
    if (!small) applyCatch("keep");
    fishEvent("caught", { fish: f.name, size: size, bunch: bunch, small: small,
      boss: !!f.boss });

    // cá bay lên bờ
    hideTackle();
    var fly = $("flyFish");
    fly.innerHTML = "";
    var fg = el("g", {}, fly);
    fg.innerHTML = fishSVG(f, 120).replace(/<\/?svg[^>]*>/g, "");
    var sx = bobber.x, sy = bobber.y, startT = performance.now();
    (function anim(now){
      var p = Math.min(1, (now - startT)/650);
      var x = sx + (120 - sx)*p, y = sy + (300 - sy)*p - Math.sin(p*Math.PI)*150;
      var flip = .32 + .68 * Math.abs(Math.cos(p * Math.PI * 2.2)); /* cá lật mình 3D trên không */
      if (Math.random() < .45) splashDrops(x, y + 26, 1); /* giọt nước văng theo cá */
      fg.setAttribute("transform", "translate("+(x-60)+","+y+") rotate("+(-30*p + Math.sin(now/55)*13)+") scale("+((1-p*.35)*flip)+","+(1-p*.35)+")");
      if (p < 1) rafOnce(anim);
      else { fly.innerHTML = ""; setKidMotion("nvMung", 1000); showReveal(f, size, pts, bunch); }
    })(performance.now());

    tone(784, .16, "triangle", .2); tone(988, .16, "triangle", .2, .13);
    tone(1319, .3, "triangle", .22, .26);
    if (!small && (pts >= 90 || bunch > 1)) confetti();
    setStatus(small ? "🐣 " + f.name + " còn nhỏ (" + size + "cm) — không được bắt, thả về ao nhé!"
      : bunch > 1 ? "Wow, " + f.name + " cắn chùm " + bunch + " con!" : "Câu được " + f.name + " rồi! 🎉");
    btn.disabled = true; btn.className = "wait"; btn.textContent = "…";
  }

  function showReveal(f, size, pts, bunch){
    exitFishingFocus(false); /* câu xong: về bố cục thường */
    $("revealArt").innerHTML = fishSVG(f, 250);
    $("revealName").textContent = bunch > 1 ? f.name + " × " + bunch + " con!" : f.name;
    $("revealMeta").textContent = (f.country ? f.country + " · " : "") + (size ? size + "cm" : "");
    $("revealLucky").textContent = f.eventBoss
      ? "🌈 THẮNG BOSS SỰ KIỆN " + f.name.toUpperCase() + " RỒI!!! 🌈 Minh Quân giỏi quá!"
      : f.boss
      ? "👑 THẮNG BOSS " + f.name.toUpperCase() + " RỒI!!! 👑"
        + (justUnlockedSkill ? " Mở khóa kỹ năng mới: " + justUnlockedSkill + "!" : "")
      : f.id === "chepsen" ? "✨ Cá chép sen hồng huyền thoại của hồ sen! ✨"
      : f.id === "cacanh" ? "✨ Cá cảnh đuôi voan cầu vồng đẹp nhất ao nhà! ✨"
      : f.id === "loccauvong" ? "🌈 Cá lóc cầu vồng trưởng thành bảy màu! 🌈"
      : f.id === "loccauvongcon" ? "🌈 Cá lóc cầu vồng con bé xinh! 🌈"
      : f.id === "arowana" ? "✨ Cá rồng vàng — vua của mọi loài cá! ✨"
      : f.id === "vang" ? "✨ Cá vàng may mắn — điểm gấp bội niềm vui! ✨"
      : bunch > 1 ? "Cá đi theo đàn nên cắn chùm luôn!" : "";
    var pc = pendingCatch;
    var needChoice = !!(pc && pc.small && !pc.decided);
    $("smallFishChoice").hidden = !needChoice;
    $("againBtn").style.display = needChoice ? "none" : "";
    if (needChoice){
      $("smallFishText").textContent = "🐣 Cá còn nhỏ (" + size + "cm) — cá nhỏ là không được bắt! "
        + "Thả về ao được +" + pc.releasePts + " điểm bảo tồn nhé!";
      $("revealPts").textContent = "💚 Thả cá nhỏ về ao mới có điểm nhé!";
    } else {
      $("revealPts").textContent = (pts > 0 ? "+" + pts + " điểm" : "0 điểm, nhưng vui!")
        + " · +" + lastGoldGain + " 🪙"
        + (pc && pc.eventMul > 1 ? " · 🎉 x2" : "");
    }
    /* Khoảnh khắc ăn mừng lên cấp + gợi ý chuyển level bằng chong chóng tre */
    var lvBanner = $("revealLevel"), flyBtn = $("flyNewMapBtn");
    if (pendingLevelUp){
      var opened = pendingLevelUp.map;
      lvBanner.textContent = "🏅 LÊN CẤP " + pendingLevelUp.level + " — "
        + LEVELS[pendingLevelUp.level-1].name + "! Mở map mới "
        + MAPS[opened].icon + " " + MAPS[opened].name + " 🎉";
      lvBanner.classList.add("show");
      if (opened !== currentMap){
        flyBtn.textContent = "🚁 Bay tới " + MAPS[opened].name + "!";
        flyBtn.classList.add("show");
      } else flyBtn.classList.remove("show");
      confetti();
      tone(659, .15, "triangle", .2); tone(880, .15, "triangle", .2, .13);
      tone(1175, .32, "triangle", .22, .26);
      setStatus("🏅 Lên cấp " + pendingLevelUp.level + " — " + LEVELS[pendingLevelUp.level-1].name + "!");
      hint.textContent = MAPS[opened].icon + " " + MAPS[opened].name + " đã mở!";
    } else {
      lvBanner.classList.remove("show");
      flyBtn.classList.remove("show");
    }
    $("reveal").classList.add("show");
    if (needChoice) $("releaseFishBtn").focus();
    else (pendingLevelUp && pendingLevelUp.map !== currentMap ? flyBtn : $("againBtn")).focus();
  }
  function decideSmallFish(){
    pulseKid("nvThaCa", 560); /* cúi người hạ tay thả nhẹ xuống nước */
    /* Cá nhỏ là không được bắt: chỉ có thả về ao, cộng điểm bảo tồn. */
    var pc = pendingCatch;
    if (!pc || !pc.small || pc.decided) return;
    applyCatch("release");
    $("smallFishChoice").hidden = true;
    $("againBtn").style.display = "";
    $("revealPts").textContent = "💚 Đã thả " + pc.f.name + " về ao! +"
      + pc.releasePts + " điểm · +" + lastGoldGain + " 🪙";
    $("revealLucky").textContent = "🌱 Cá nhỏ lớn thêm rồi mai mốt câu lại nhé!";
    setStatus("💚 Thả cá nhỏ về ao · +" + pc.releasePts + " điểm bảo tồn");
    confetti();
    /* Lên cấp nhờ lần câu này thì ăn mừng ngay tại đây */
    if (pendingLevelUp){
      var lv = $("revealLevel"), opened = pendingLevelUp.map;
      lv.textContent = "🏅 LÊN CẤP " + pendingLevelUp.level + " — "
        + LEVELS[pendingLevelUp.level-1].name + "! Mở map mới "
        + MAPS[opened].icon + " " + MAPS[opened].name + " 🎉";
      lv.classList.add("show");
      if (opened !== currentMap){
        var fb = $("flyNewMapBtn");
        fb.textContent = "🚁 Bay tới " + MAPS[opened].name + "!";
        fb.classList.add("show");
      }
    }
    $("againBtn").focus();
  }
  $("releaseFishBtn").addEventListener("click", decideSmallFish);
  /* Cá nhỏ không được bắt: không có nút Lấy cá nữa. */
  $("flyNewMapBtn").addEventListener("click", function(){
    if (!pendingLevelUp) return;
    var target = pendingLevelUp.map;
    pendingLevelUp = null;
    $("reveal").classList.remove("show");
    state = "idle"; renderSkills();
    btn.disabled = false; btn.className = ""; btn.textContent = "🎣 Thả câu!"; capNhatKhoaTenKhach();
    /* Mở bản đồ rồi đội chong chóng tre bay thật tới map mới */
    openPopup("popMap");
    setTimeout(function(){ tryEnterMap(target); }, 450);
  });
  $("againBtn").addEventListener("click", function(){
    $("reveal").classList.remove("show");
    state = "idle"; renderSkills();
    if (pendingLevelUp && pendingLevelUp.map !== currentMap){
      /* Ở lại câu tiếp: vẫn giữ gợi ý bay sang map mới khi muốn chuyển level */
      setStatus(MAPS[currentMap].icon + " " + MAPS[currentMap].name);
      hint.textContent = "🗺️ " + MAPS[pendingLevelUp.map].icon + " " + MAPS[pendingLevelUp.map].name;
      pendingLevelUp = null;
    } else {
      pendingLevelUp = null;
      setStatus(MAPS[currentMap].icon + " " + MAPS[currentMap].name);
      hint.textContent = "";
    }
    btn.disabled = false; btn.className = ""; btn.textContent = "🎣 Thả câu!"; capNhatKhoaTenKhach();
  });

  function confetti(){
    var colors = ["#F26522","#0066B3","#16A34A","#ffd23f","#ff9ec4"];
    for (var i=0;i<PERF.cfg().confetti;i++){
      var d = document.createElement("div");
      d.className = "confetti";
      var s = 7 + Math.random()*8;
      d.style.cssText = "left:"+(Math.random()*100)+"vw;width:"+s+"px;height:"+(s*.55)+"px;background:"
        + colors[i % colors.length] + ";transform:rotate("+(Math.random()*360)+"deg)";
      document.body.appendChild(d);
      (function(d){
        var y = -6, vy = 2.4 + Math.random()*3, rot = Math.random()*360, vr = (Math.random()-.5)*14, sway = Math.random()*6.28;
        (function anim(){
          var f = PERF.dtF;
          y += vy*f; rot += vr*f; sway += .06*f;
          d.style.transform = "translate3d("+(Math.sin(sway)*26).toFixed(1)+"px,"+y.toFixed(1)+"px,0) rotate("+rot.toFixed(1)+"deg)";
          if (y < window.innerHeight + 30) rafOnce(anim);
          else d.remove();
        })();
      })(d);
    }
  }

  applyGear();
  renderMapTabs();
  renderSkills();
  initSaveSystem(); /* nạp hồ sơ người chơi đã lưu trên trình duyệt này */
  loadPubPlays(); /* bộ đếm ngày + lượt chơi ở phần tác giả */
  setTimeout(function(){ showWelcome(false); }, 1800); /* thẻ chào một lần mỗi phiên */
  setInterval(renderPubDays, 60000); /* qua nửa đêm thì số ngày tự nhảy */

  /* ---------- Nút chính ---------- */
  btn.addEventListener("click", function(){
    ac();
    if (state === "idle") cast();
    else if (state === "waiting"){
      if (baitLeftFrac() < .35) retrieveBait();
      else escape("💦 Cá sợ chạy mất!");
    }
    else if (state === "bite") startReel();
    else if (state === "reeling"){
      reel += selected.rod.gain * pullMul() * bossGainMul()
        * (selected.hook ? selected.hook.gainMul : 1)
        * (vipActive() ? 1.2 : 1); /* VIP: kéo khỏe hơn 20% trong 6 giây */
      rodBend = Math.min(1, rodBend + .55); pumpRod(); reelSnd();
      pulseKid("nvPump", 270, "nvKeo"); /* một nhịp pump-and-reel mỗi lần bấm */
      if (navigator.vibrate) navigator.vibrate(18);
      updateReelBar();
    }
  });
})();

  /* Không camera 3D nghiêng cảnh nữa: ao đứng yên cho nhẹ máy, đỡ lag. */
  /* Khung cảnh theo thiết bị: điện thoại dọc dùng khung cao (thêm trời/cỏ,
     cắt nhẹ hai bên, vẫn giữ nhân vật + phao), ngang cắt nhẹ, còn lại trọn cảnh */
  (function(){
    var scene = document.querySelector("svg.scene");
    if (!scene) return;
    function fit(){
      var w = window.innerWidth, h = window.innerHeight, vb = "0 0 800 520";
      if (w <= 600 && h >= w)
        vb = document.body.classList.contains("fishingFocus")
          ? "45 -235 620 930" : "30 -175 660 855";
      else if (h <= 560 && w > h)
        vb = "55 0 690 520";
      else if (w > 600 && h >= w)
        vb = "15 -120 720 760";
      if (scene.getAttribute("viewBox") !== vb) scene.setAttribute("viewBox", vb);
    }
    fit();
    var lastW = window.innerWidth, lastPortrait = window.innerHeight >= window.innerWidth, fitQueued = false;
    function fitSoon(){
      var w = window.innerWidth, portrait = window.innerHeight >= w;
      if (Math.abs(w - lastW) < 2 && portrait === lastPortrait) return;
      lastW = w; lastPortrait = portrait;
      if (fitQueued) return;
      fitQueued = true;
      var run = function(){ fitQueued = false; fit(); };
      if (window.__fishRafOnce) window.__fishRafOnce(run); else run();
    }
    window.addEventListener("resize", fitSoon);
    window.addEventListener("orientationchange", function(){
      lastW = -1; setTimeout(fitSoon, 60);
    });
    if (window.MutationObserver)
      new MutationObserver(fit).observe(document.body, {attributes:true, attributeFilter:["class"]});
  })();
