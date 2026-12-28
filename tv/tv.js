/* شاشة التلفزيون: تعرض غرفة ڤار أونلاين (السؤال والوقت والترتيب)، وكل واحد يجاوب من تلفونه.
   تقرا الغرفة بس وما تكتب فيها شي. مكتوبة بجافاسكربت قديمة عشان تشتغل على متصفحات التلفزيونات. */
(function () {
  "use strict";
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]emu=1/.test(location.search); // للاختبار بس
  var KEY = "AIzaSyAO2QxjZiEqL6NL63syXVQoFeo5ZpqO9xA";
  var AUTH = local ? "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=" : "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=";
  var TOKEN = local ? "http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=" : "https://securetoken.googleapis.com/v1/token?key=";
  var DB = local ? "http://127.0.0.1:9000" : "https://var-el3azy-default-rtdb.asia-southeast1.firebasedatabase.app";
  var NS = local ? "&ns=var-el3azy-default-rtdb" : "";
  var PLAY = "https://el3azy.com/var-questions/play/?room=";
  var LET = ["أ", "ب", "ج", "د", "هـ", "و"], PRE = { first: 3500, next: 1500, act: 6000 };

  var app = document.getElementById("app"), note = document.getElementById("note");
  var typed = "", code = "", room = null, es = null, err = "", offset = 0, token = "", tokenEnd = 0, seen = "", html = "", tries = 0;

  function now() { return Date.now() + offset; }
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function fit() { document.documentElement.style.fontSize = Math.min(window.innerWidth / 19.2, window.innerHeight / 10.8) + "px"; }
  window.addEventListener("resize", fit); fit();

  /* ---------- الأسماء المسيئة: نفس فلتر التطبيق (src/moderation.ts) ---------- */
  function norm(s) {
    return (s || "").toLowerCase().replace(/[\u064B-\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
      .replace(/[@4]/g, "a").replace(/[0]/g, "o").replace(/[1!|]/g, "i").replace(/[3]/g, "e").replace(/[5$]/g, "s").replace(/[7]/g, "t").replace(/[^a-zء-ي]/g, "").replace(/(.)\1+/g, "$1");
  }
  var ANY = [ "شرموط", "قحب", "منيوك", "منيوج", "نيكني", "انيك", "ينيك", "متناك", "طيزك", "زبك", "كسمك", "كسختك", "كسامك", "كسام", "عرص", "معرص", "لوطي", "ديوث", "قواد", "زاني", "زانيه", "خنزير", "ابنالكلب", "ولدالكلب", "يلعن", "لعنالله", "بورن", "منيج", "شراميط", "قحاب", "منايك", "معارص", "عراص", "لواط", "ديايث", "خنازير", "قحبه", "شرموطه", "كلبه", "حيوانه", "وسخه", "زقك", "كولزق", "زقاه", "حماره", "fuck", "fuk", "shit", "bitch", "biatch", "cunt", "pussy", "asshole", "bastard", "whore", "slut", "nigger", "nigga", "faggot", "porn", "sex", "hitler", "penis", "vagina", "boob", "tits", "motherf", "kys"];
  var WORD = ["كلاب", "حمير", "حيوانات", "اغبيا", "خرا", "خره", "تفو", "شاذ", "dick", "cock", "rape", "nazi", "كس", "زب", "زبي", "سكس", "نيج", "طيز", "نيك", "زق", "كلب", "حمار", "وسخ", "حقير", "غبي", "تافه", "حيوان", "قذر", "ass", "fag", "hoe", "tit", "cum", "wtf", "stfu"];
  var ANYN = ANY.map(norm), WORDN = WORD.map(norm);
  function hit(w) {
    var c = w.replace(/^(يا|وال|يال|ال|و)/, "");
    return WORDN.indexOf(w) >= 0 || WORDN.indexOf(c) >= 0 || WORDN.indexOf(c.replace(/(ين|ات|ه|ك|ي)$/, "")) >= 0 || WORDN.indexOf(w.replace(/(ين|ات|ه|ك)$/, "")) >= 0;
  }
  function safe(name) {
    var n = (name || "").slice(0, 20), all = norm(n);
    if (!n.replace(/\s/g, "")) return "لاعب";
    for (var i = 0; i < ANYN.length; i++) if (all.indexOf(ANYN[i]) >= 0) return "لاعب";
    var ws = n.split(/[\s_\-.,،]+/).map(norm).filter(Boolean);
    return hit(all) || ws.some(hit) ? "لاعب" : n;
  }

  /* ---------- الاتصال ---------- */
  function post(url, body, form, cb) {
    var x = new XMLHttpRequest();
    x.open("POST", url + KEY); x.timeout = 15000;
    x.setRequestHeader("Content-Type", form ? "application/x-www-form-urlencoded" : "application/json");
    x.onload = function () { var r = null; try { r = JSON.parse(x.responseText); } catch (e) {} cb(x.status === 200 ? r : null); };
    x.onerror = x.ontimeout = function () { cb(null); };
    x.send(body);
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function gotToken(t, sec) {
    token = t; tokenEnd = Date.now() + (sec - 300) * 1000;
    // ساعة السيرفر من وقت إصدار الدخول، لأن ساعة التلفزيون ممكن تكون غلط
    try { offset = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).iat * 1000 + 500 - Date.now(); } catch (e) {}
  }
  function login(cb) {
    if (token && Date.now() < tokenEnd) return cb(true);
    function fresh() {
      post(AUTH, JSON.stringify({ returnSecureToken: true }), false, function (r) {
        if (!r || !r.idToken) return cb(false);
        store("var_tv", r.refreshToken); gotToken(r.idToken, +r.expiresIn || 3600); cb(true);
      });
    }
    var old = store("var_tv");
    if (!old) return fresh();
    post(TOKEN, "grant_type=refresh_token&refresh_token=" + encodeURIComponent(old), true, function (r) {
      if (!r || !r.id_token) return fresh();
      store("var_tv", r.refresh_token); gotToken(r.id_token, +r.expires_in || 3600); cb(true);
    });
  }

  function put(path, v) {
    var ks = path.split("/").filter(Boolean);
    if (!ks.length) { room = v; return; }
    if (!room || typeof room !== "object") room = {};
    var o = room;
    for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] === null || typeof o[ks[i]] !== "object") o[ks[i]] = {}; o = o[ks[i]]; }
    if (v === null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v;
  }
  function close() { if (es) { es.close(); es = null; } }
  var retry = 0;
  function again() { close(); clearTimeout(retry); tries++; retry = setTimeout(function () { if (code) listen(); }, Math.min(15000, 1000 * tries)); }
  function listen() {
    login(function (ok) {
      if (!code) return;
      if (!ok) { net(true); return again(); }
      close();
      var s = es = new EventSource(DB + "/rooms/" + code + ".json?auth=" + token + NS);
      function on(patch) {
        return function (e) {
          if (s !== es) return;
          var m = JSON.parse(e.data), first = m.path === "/" && !patch;
          if (patch) Object.keys(m.data || {}).forEach(function (k) { put(m.path + "/" + k, m.data[k]); }); else put(m.path, m.data);
          tries = 0; net(false); changed(first);
        };
      }
      s.addEventListener("put", on(false));
      s.addEventListener("patch", on(true));
      s.addEventListener("auth_revoked", function () { tokenEnd = 0; again(); });
      s.addEventListener("cancel", function () { tokenEnd = 0; again(); });
      s.onerror = function () { if (s === es) { net(!!room); if (!room) tokenEnd = 0; again(); } };
    });
  }
  function net(bad) { note.hidden = !bad; note.textContent = bad ? "انقطع الاتصال، نحاول نرجع…" : ""; }

  function changed(first) {
    if (!room || !room.host || room.state === "gone") {
      var was = !!seen; close(); code = ""; typed = ""; room = null; seen = "";
      err = was ? "الغرفة انقفلت. اكتب كود غرفة ثانية" : "ما لقينا غرفة بهالكود";
      return draw();
    }
    // لما يبدأ سؤال قدامنا نعرف كم باقي بالضبط، فنضبط الساعة عليه
    var k = room.state + room.qi;
    if (room.state === "q" && seen && k !== seen && !first) {
      var lead = room.style === "act" ? PRE.act : room.qi ? PRE.next : PRE.first;
      offset = room.qStart - lead - Date.now();
    }
    seen = k; err = ""; draw();
  }

  /* ---------- العرض ---------- */
  function list(o) { return o ? Object.keys(o).map(function (k) { return [k, o[k]]; }).filter(function (e) { return e[1]; }) : []; }
  function ranked() { return list(room.players).sort(function (a, b) { return (b[1].score || 0) - (a[1].score || 0); }); }
  function count(o) { return list(o).length; }
  function color(p) { return /^#[0-9a-fA-F]{6}$/.test(p.color || "") ? p.color : "#2E86F5"; }
  function name(id) { var p = room.players && room.players[id]; return p ? esc(safe(p.name)) : ""; }
  var logo = '<div class="logo"><b>VAR</b><span>ڤار</span></div>';

  function side(rev) {
    var r = ranked(), ans = (room.answers || {})[room.qi] || {}, max = rev || room.style === "buzz" ? 9 : 8;
    var h = '<div class="side"><h3>الترتيب</h3>';
    r.slice(0, max).forEach(function (e, i) {
      var p = e[1], l = p.last, g = rev && l && l.pts ? '<span class="g' + (l.pts < 0 ? " bad" : "") + '">' + (l.pts > 0 ? "+" : "") + +l.pts + "</span>" : "";
      h += '<div class="p' + (!rev && room.style !== "buzz" && ans[e[0]] ? " done" : "") + '"><span class="d" style="background:' + color(p) + '"></span><span class="n">' + (i + 1) + ". " + esc(safe(p.name)) + "</span>" + g + '<span class="s">' + (+p.score || 0) + "</span></div>";
    });
    if (r.length > max) h += '<div class="soft" style="font-size:.28rem;padding-top:.08rem">و' + (r.length - max) + " غيرهم</div>";
    if (!rev) {
      var act = room.style === "act", tot = r.length - (act ? 1 : 0), n = list(ans).filter(function (e) { return !act || e[0] !== room.turn; }).length;
      h += '<div class="foot soft">' + (room.style === "buzz" ? "" : "جاوب " + n + " من " + tot + "<br>") + "كل واحد يجاوب من تلفونه</div>";
    }
    return h + "</div>";
  }
  function top(mid) {
    var tot = count(room.qs);
    return '<div class="top"><div class="pill">كود الغرفة <b class="gold">' + code + "</b></div>" + mid + '<div class="pill">' + (room.style === "act" ? "كلمة " : "سؤال ") + ((+room.qi || 0) + 1) + " من " + tot + "</div></div>";
  }
  function answers(q, key) {
    var a = q.a || [], small = a.some(function (t) { return String(t).length > 26; });
    return '<div class="ans">' + a.map(function (t, i) {
      return '<div class="a' + (small ? " small" : "") + (key === undefined ? "" : i === key ? " ok" : " no") + '"><i>' + LET[i] + "</i><span>" + esc(t) + "</span></div>";
    }).join("") + "</div>";
  }
  function qbox(q, extra) { return '<div class="q' + (String(q.q).length > 95 || extra ? " long" : "") + '"><div>' + esc(q.q) + "</div>" + (q.img && !extra ? '<div class="e">الصورة في تلفوناتكم</div>' : "") + (extra ? '<div class="e">' + esc(extra) + "</div>" : "") + "</div>"; }

  function view() {
    if (!room) {
      var d = ""; for (var i = 0; i < 4; i++) d += "<div>" + (typed[i] || "") + "</div>";
      var pad = ""; "1234567890".split("").forEach(function (n) { pad += '<button data-n="' + n + '">' + n + "</button>"; });
      return '<div class="mid">' + logo + '<div class="h2" style="margin-top:.24rem">' + (code ? "ندخل الغرفة…" : "اكتب كود الغرفة") + '</div><div class="digits">' + d + '</div><div class="pad">' + pad + '<button data-n="x" style="width:2.88rem">امسح</button></div><div class="err">' + esc(err) + '</div><div class="soft" style="font-size:.3rem">من اللعبة: العب أونلاين بكود، أنشئ غرفة، واكتب الكود هني</div></div>';
    }
    var q = room.qs && room.qs[room.qi], t = now(), pre = room.qStart - t, left = Math.max(0, Math.min(room.limit, room.limit - (t - room.qStart) / 1000));
    var act = room.style === "act", buzz = room.style === "buzz";
    if (room.state === "lobby" || (room.state !== "end" && !q)) {
      var ps = list(room.players);
      return '<div class="main lobby" style="align-items:center"><div class="mid">' + logo + '<div class="h2" style="margin-top:.14rem">كود الغرفة</div><div class="code">' + code + '</div><div class="qr" id="qr"></div><div class="soft" style="font-size:.3rem;margin-top:.12rem">صوّر الباركود، أو افتح ڤار واكتب الكود</div></div>'
        + '<div class="mid"><div class="h1">' + (buzz ? "سباق الجرس" : act ? "ولا حرف" : "تحدي الأسئلة") + '</div><div class="soft h2">' + (+room.n || 0) + (room.n <= 10 ? (act ? " كلمات" : " أسئلة") : act ? " كلمة" : " سؤال") + " · " + (+room.limit || 0) + ' ثانية</div><div class="h2 gold" style="margin-top:.4rem">اللاعبين (' + ps.length + ')</div><div class="chips">'
        + ps.slice(0, 18).map(function (e) { return '<div class="chip"><span class="d" style="background:' + color(e[1]) + '"></span>' + esc(safe(e[1].name)) + "</div>"; }).join("") + '</div><div class="soft" style="font-size:.34rem;margin-top:.4rem">' + (ps.length < 2 ? "ننتظر اللاعبين يدخلون…" : "ننتظر صاحب الغرفة يبدأ…") + "</div></div></div>";
    }
    if (room.state === "q") {
      if (pre > 0) return top('<div style="width:1.45rem"></div>') + '<div class="mid">' + (act ? '<div class="h2 soft">الدور على</div><div class="h1 gold">' + name(room.turn) + '</div><div class="h2">يقرا كلمته من تلفونه ويستعد</div>' : '<div class="h2">استعدوا…</div>') + '<div class="huge">' + Math.ceil(pre / 1000) + "</div></div>";
      var timer = '<div class="timer' + (left <= 5 ? " low" : "") + '">' + Math.ceil(left) + "</div>";
      if (act) return top(timer) + '<div class="main"><div class="mid"><div class="h2 soft">شوفوا</div><div class="huge nm">' + name(room.turn) + '</div><div class="h1">يمثل بدون كلام</div><div class="h2 soft" style="margin-top:.3rem">اختاروا الكلمة من تلفوناتكم</div></div>' + side() + "</div>";
      if (buzz) {
        var lk = (room.locked || {})[room.qi];
        var st = room.turn ? '<span class="gold">' + name(room.turn) + "</span> ضغط الجرس ويجاوب الحين" : count(lk) ? "الجرس مفتوح للباقين" : "اللي يعرف يضغط الجرس!";
        return top(room.turn ? '<div class="timer">🔔</div>' : timer) + '<div class="main"><div class="left">' + qbox(q) + '<div class="h2" style="text-align:center;margin-top:.14rem">' + st + "</div>" + answers(q) + "</div>" + side() + "</div>";
      }
      return top(timer) + '<div class="main"><div class="left">' + qbox(q) + answers(q) + "</div>" + side() + "</div>";
    }
    if (room.state === "reveal") {
      var key = (room.rev || {})[room.qi], w = (room.winner || {})[room.qi], l = act && room.players && room.players[room.turn] && room.players[room.turn].last;
      var head = act ? (l && l.ok ? "عرفوها!" : "محد عرفها") : buzz ? (w ? name(w) + " جاوب صح" : "محد جاوب صح") : "الجواب";
      return top('<div class="h2 gold">' + head + "</div>") + '<div class="main"><div class="left">' + qbox(act ? { q: q.a[key] } : q, q.e) + (act ? "" : answers(q, key)) + "</div>" + side(true) + "</div>";
    }
    var r = ranked(), best = r[0], tie = r[1] && r[1][1].score === best[1].score;
    return '<div class="main" style="align-items:center"><div class="mid">' + logo + '<div class="h2 soft" style="margin-top:.4rem">' + (tie ? "تعادل على الصدارة" : "الفائز") + '</div><div class="huge nm">' + (best ? r.filter(function (e) { return e[1].score === best[1].score; }).slice(0, 2).map(function (e) { return esc(safe(e[1].name)); }).join(" و") : "") + '</div><div class="h1">' + (best ? +best[1].score || 0 : 0) + ' نقطة</div></div><div style="width:7rem;height:9rem;display:flex">' + side(true).replace('class="side"', 'class="side" style="width:100%;margin:0"').replace(/<span class="g[^>]*>[^<]*<\/span>/g, "") + "</div></div>";
  }
  function draw() {
    var h = view();
    if (h === html) return;
    var f = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute("data-n");
    html = h; app.innerHTML = h;
    if (f) { var b = app.querySelector('[data-n="' + f + '"]'); if (b) b.focus(); }
    var qr = document.getElementById("qr");
    if (qr) { var g = window.qrcode(0, "M"); g.addData(PLAY + code); g.make(); qr.innerHTML = g.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
  }
  setInterval(function () {
    if (room && (room.state === "q")) draw();
    var away = room && room.away;
    if (away && note.hidden) { note.hidden = false; note.textContent = "صاحب الغرفة طلع من التطبيق، ننتظره يرجع…"; } else if (!away && /صاحب/.test(note.textContent)) net(false);
  }, 100);

  function enter(c) { code = c; err = ""; room = null; seen = ""; draw(); listen(); }
  function key(n) {
    if (code) return;
    if (n === "x") typed = typed.slice(0, -1); else if (typed.length < 4) typed += n;
    err = ""; draw();
    if (typed.length === 4) enter(typed);
  }
  app.addEventListener("click", function (e) { var n = e.target.getAttribute && e.target.getAttribute("data-n"); if (n) key(n); });
  document.addEventListener("keydown", function (e) {
    var k = e.key || String.fromCharCode(e.keyCode), ar = "٠١٢٣٤٥٦٧٨٩".indexOf(k);
    if (/^[0-9]$/.test(k)) return key(k);
    if (k.length === 1 && ar >= 0) return key(String(ar));
    if (k === "Backspace") return key("x");
    if (/^(Arrow)?(Left|Right|Up|Down)$/.test(k) && !room) { // ريموت التلفزيون
      var bs = [].slice.call(app.querySelectorAll("button")), i = bs.indexOf(document.activeElement);
      var next = i < 0 ? 0 : /Left/.test(k) ? i - 1 : /Right/.test(k) ? i + 1 : /Up/.test(k) ? i - 6 : i + 6;
      if (i >= 0 && next > 11) next = i < 6 ? Math.min(10, next) : i;
      if (bs[Math.max(0, Math.min(bs.length - 1, next))]) bs[Math.max(0, Math.min(bs.length - 1, next))].focus();
      e.preventDefault();
    }
  });
  function awake() { try { if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(function () {}); } catch (e) {} }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) awake(); }); awake();

  var m = /[?&]room=(\d{4})(&|$)/.exec(location.search);
  if (m) { typed = m[1]; enter(m[1]); } else { draw(); var b1 = app.querySelector("button"); if (b1) b1.focus(); }
})();
