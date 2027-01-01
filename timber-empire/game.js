/* Timber Empire — rendering, input, UI, audio. Engine in engine.js. */
(function () {
  "use strict";
  var E = window.TimberEngine, W = E.WORLD;
  var canvas = document.getElementById("game"), ctx = canvas.getContext("2d");
  var minimap = document.getElementById("minimap"), mctx = minimap.getContext("2d");
  var $ = function (id) { return document.getElementById(id); };

  /* WK-05: save/load/offline-claim through the shared World Kit adapter
     (atomic raw store + claim ledger). Save key/format unchanged. If the
     worldkit scripts failed to load (offline/APK edge), fall back to the
     original hand-rolled path so the game always boots. */
  var BACKUP_KEY = E.SAVE_KEY + "-backup";
  var WK = null;
  try { if (window.WorldKitTimber) WK = window.WorldKitTimber.attach(E); } catch (e) { WK = null; }
  var loaded = null;
  if (WK) {
    try {
      /* Legacy-claim compatibility: a pre-WK claim covering this save's
         lastSeen seeds the shared ledger, so the adapter claws the
         duplicate offline grant back instead of double-paying. */
      var peekRaw = localStorage.getItem(E.SAVE_KEY);
      if (!E.isValidSave(peekRaw)) peekRaw = localStorage.getItem(BACKUP_KEY);
      var peekSeen = null, legacyClaim = null;
      try { peekSeen = JSON.parse(peekRaw).lastSeen; } catch (e) {}
      try { legacyClaim = JSON.parse(localStorage.getItem(E.SAVE_KEY + "-offline-claim") || "null"); } catch (e) {}
      if (peekSeen && legacyClaim && legacyClaim.for === peekSeen &&
          Date.now() - (legacyClaim.at || 0) < 60000) WK.claims.claimOffline(peekSeen);
      loaded = WK.load();
    } catch (e) { WK = null; loaded = null; }
  }
  if (!loaded) {
    var rawSave = localStorage.getItem(E.SAVE_KEY);
    if (rawSave && !E.isValidSave(rawSave) && E.isValidSave(localStorage.getItem(BACKUP_KEY))) {
      rawSave = localStorage.getItem(BACKUP_KEY); // corrupt main save: recover last good snapshot
    }
    var claimKey = E.SAVE_KEY + "-offline-claim", existingClaim = null;
    try { existingClaim = JSON.parse(localStorage.getItem(claimKey) || "null"); } catch (e) {}
    loaded = E.deserialize(rawSave, { offlineClaim: existingClaim });
    if (loaded.claim) { try { localStorage.setItem(claimKey, JSON.stringify(loaded.claim)); } catch (e) {} }
  }
  var s = loaded.state;
  var mode = "menu", panel = null, lastTs = 0, saveT = 0, chopHeld = false, chopCd = 0;
  var cam = { x: s.player.x, y: s.player.y };
  var particles = [], floaters = [], tokens = [], keys = {}, joyVec = { x: 0, y: 0 };
  var shake = 0, treeShake = {}, stepT = 0, sawFxT = 0, minimapT = 0;
  var DPR = Math.min(2, window.devicePixelRatio || 1), VW = 0, VH = 0;

  function resize() {
    VW = window.innerWidth; VH = window.innerHeight;
    canvas.width = VW * DPR; canvas.height = VH * DPR;
  }
  window.addEventListener("resize", resize); resize();

  function fmt(n) {
    n = Math.floor(n);
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e4) return "$" + (n / 1e3).toFixed(1) + "k";
    return "$" + n.toLocaleString("en-US");
  }
  function save() {
    if (WK) { try { WK.save(s); return; } catch (e) { WK = null; } }
    try {
      var prev = localStorage.getItem(E.SAVE_KEY);
      if (prev && E.isValidSave(prev)) localStorage.setItem(BACKUP_KEY, prev);
      localStorage.setItem(E.SAVE_KEY, E.serialize(s));
    } catch (e) {}
  }
  save(); // stamp lastSeen immediately so offline earnings cannot double-grant on reload

  /* ---------- audio: master compressor, SFX + ambience buses ---------- */
  var AC = null, sfxGain = null, ambGain = null, sawNodes = null, ambStarted = false;
  function audio() {
    if (!AC) {
      try {
        AC = new (window.AudioContext || window.webkitAudioContext)();
        var comp = AC.createDynamicsCompressor();
        comp.threshold.value = -18; comp.ratio.value = 8;
        comp.connect(AC.destination);
        sfxGain = AC.createGain(); sfxGain.gain.value = s.settings.sfx; sfxGain.connect(comp);
        ambGain = AC.createGain(); ambGain.gain.value = s.settings.amb * 0.5; ambGain.connect(comp);
      } catch (e) {}
    }
    if (AC && AC.state === "suspended") AC.resume();
    if (AC && !ambStarted) startAmbience();
    return AC;
  }
  function startAmbience() { // wind loop + occasional birdsong, all synthesized
    ambStarted = true;
    var len = AC.sampleRate * 3, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0), last = 0;
    for (var i = 0; i < len; i++) { var w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    var src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    var f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 420;
    var g = AC.createGain(); g.gain.value = 0.16;
    src.connect(f); f.connect(g); g.connect(ambGain); src.start();
    (function bird() {
      setTimeout(function () {
        if (!s.muted && mode === "play" && Math.random() < 0.75) {
          var base = 2200 + Math.random() * 1400;
          for (var k = 0; k < 3; k++) setTimeout(function () {
            tone(base + Math.random() * 500, 0.09, "sine", 0.028, base * 1.25, true);
          }, k * 130);
        }
        bird();
      }, 3500 + Math.random() * 6000);
    })();
  }
  function setSawHum(level) { // sawmill machinery, gain by proximity/activity
    if (!AC || s.muted) level = 0;
    if (level > 0 && !sawNodes) {
      var o = AC.createOscillator(); o.type = "sawtooth"; o.frequency.value = 92;
      var f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 640; f.Q.value = 2.2;
      var g = AC.createGain(); g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(ambGain); o.start();
      sawNodes = { o: o, g: g };
    }
    if (sawNodes) sawNodes.g.gain.setTargetAtTime(level * 0.05, AC.currentTime, 0.25);
  }
  function tone(freq, dur, type, vol, slide, amb) {
    if (s.muted) return; var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), ac.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.12, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g); g.connect(amb ? ambGain : sfxGain); o.start(); o.stop(ac.currentTime + dur);
  }
  function noise(dur, vol, freq) {
    if (s.muted) return; var ac = audio(); if (!ac) return;
    var len = ac.sampleRate * dur, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ac.createBufferSource(); src.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq || 900;
    var g = ac.createGain(); g.gain.value = vol || 0.15;
    src.connect(f); f.connect(g); g.connect(sfxGain); src.start();
  }
  var SFX = {
    chop: function (hpFrac) {
      noise(0.09, 0.2, 620 + Math.random() * 260);
      tone(105 + Math.random() * 45, 0.09, "triangle", 0.11, 55);
      if (hpFrac != null && hpFrac <= 0.34) tone(190, 0.22, "sawtooth", 0.035, 120); // creak: about to fall
    },
    fell: function () { noise(0.5, 0.25, 400); tone(70, 0.45, "sine", 0.18, 35); },
    land: function () { noise(0.28, 0.3, 240); tone(52, 0.3, "sine", 0.22, 30); },
    step: function () { noise(0.05, 0.045, 500 + Math.random() * 200); },
    truck: function () { tone(82, 0.7, "sawtooth", 0.05, 130); noise(0.6, 0.05, 300); },
    coin: function () { tone(1180, 0.09, "square", 0.05); setTimeout(function () { tone(1560, 0.14, "square", 0.05); }, 60); },
    buy: function () { tone(660, 0.1, "triangle", 0.12); setTimeout(function () { tone(990, 0.16, "triangle", 0.12); }, 80); },
    quest: function () { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.22, "triangle", 0.13); }, i * 110); }); },
    pop: function () { tone(520, 0.07, "sine", 0.09, 780); },
    cow: function () { tone(150,0.35,"sawtooth",0.06,95); tone(210,0.3,"triangle",0.05,130); },
    chicken: function () { tone(880,0.07,"square",0.05,620); setTimeout(function(){tone(990,0.07,"square",0.045,700);},90); },
    deer: function () { noise(0.18,0.1,700); tone(520,0.16,"sine",0.05,760); },
    thock: function () { noise(0.06,0.28,420); tone(88,0.1,"sine",0.16,48); }
  };

  /* ---------- fx ---------- */
  function burst(x, y, n, colors, speed, life, grav) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 0.7) * (speed || 120);
      particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        life: (life || 0.7) * (0.6 + Math.random() * 0.7), t: 0,
        color: colors[(Math.random() * colors.length) | 0], r: 2 + Math.random() * 3.5, grav: grav == null ? 260 : grav });
    }
  }
  function floater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, color: color || "#ffd75e", t: 0 });
    if (floaters.length > 24) floaters.shift();
  }
  var toastT = null;
  function toast(msg, ms) {
    var el = $("toast"); el.innerHTML = msg; el.style.opacity = 1;
    clearTimeout(toastT); toastT = setTimeout(function () { el.style.opacity = 0; }, ms || 2600);
  }

  function haptic(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
  function flyToken(x, y, tx, ty, icon) {
    tokens.push({ x: x, y: y, tx: tx, ty: ty, icon: icon, t: 0 });
    if (tokens.length > 40) tokens.shift();
  }
  function handleEvents(events) {
    events.forEach(function (ev) {
      if (ev.type === "chop") {
        if (!ev.worker) { SFX.chop(ev.maxHp ? ev.hp / ev.maxHp : 1); SFX.thock(); haptic([14,20,8]); if(s.settings.shake) shake=Math.max(shake,1.6); }
        treeShake[Math.round(ev.x) + "," + Math.round(ev.y)] = 0.28;
        burst(ev.x, ev.y - 30, ev.worker ? 3 : 8, ["#c9a86a", "#8a6a3b", "#5da24a"], 125, 0.55);
      } else if (ev.type === "fell") {
        SFX.fell();
        burst(ev.x, ev.y - 40, 26, ["#3f7d3a", "#5da24a", "#8ee06a", "#c9a86a"], 170, 1.0);
      } else if (ev.type === "land") {
        var ld = Math.hypot(ev.x - s.player.x, ev.y - s.player.y);
        if (ld < 520) { SFX.land(); if (s.settings.shake) shake = Math.max(shake, 5 * (1 - ld / 520)); haptic(30); }
        burst(ev.x, ev.y, 18, ["#a98a5a", "#8a6a44", "#5da24a"], 130, 0.8, 160);
      } else if (ev.type === "sawing") {
        if (sawFxT <= 0) { sawFxT = 0.22; burst(ev.x + 44, ev.y + 16, 3, ["#e8d9a8", "#c9a86a"], 70, 0.5, 200); }
      } else if (ev.type === "truck-depart") {
        SFX.truck(); toast("🚚 Truck loaded with " + ev.cargo + " planks — off to town!", 2200);
      } else if (ev.type === "truck-return") { SFX.truck(); }
      else if (ev.type === "treasury-empty") {
        toast("💸 <b>Treasury empty!</b> Crew rests & machines pause.<br>Open <b>Crew → Emergency sell</b> (one tap: sells stock + town advance) or chop & sell $100 yourself.", 6200);
      } else if (ev.type === "treasury-resumed") {
        toast("✅ Treasury recovered — crew & machines back to work!", 3000); SFX.buy();
      } else if (ev.type === "earn") {
        floater(ev.x, ev.y, ev.label, "#ffd75e");
        burst(ev.x, ev.y, 8, ["#ffd75e", "#fff3b0"], 90, 0.7, 120);
      } else if (ev.type === "sell") {
        SFX.coin();
        for (var ti = 0; ti < Math.min(6, ev.logs || 3); ti++)
          flyToken(s.player.x, s.player.y - 40, W.baseX, W.baseY - 40, "🪵");
      }
      else if (ev.type === "logs") { floater(ev.x, ev.y, ev.label, ev.full ? "#ff9d5c" : "#b8e986"); if (ev.full) toast("🎒 Backpack FULL!<br>Walk to the 🏕️ base to sell."); }
      else if (ev.type === "deposit") {
        floater(ev.x, ev.y, ev.label, "#cfc39e");
        flyToken(ev.x, ev.y + 20, s.buildings.sawmill ? E.BUILDINGS.sawmill.x : W.baseX,
          (s.buildings.sawmill ? E.BUILDINGS.sawmill.y : W.baseY) - 20, "🪵");
      }
      else if (ev.type === "animal") {
        if(ev.kind==="cow")SFX.cow(); else if(ev.kind==="chicken")SFX.chicken(); else SFX.deer();
        haptic(18); floater(ev.x,ev.y-54,ev.label,"#ffe9a8");
        burst(ev.x,ev.y-20,10,["#ffd75e","#8ee06a","#fff3b0"],95,0.7);
      }
      else if (ev.type === "goods" || ev.type === "workshop") { SFX.coin(); floater(ev.x,ev.y,ev.label,"#ffd75e"); }
      else if (ev.type === "contract") { SFX.quest(); haptic([30,40,30]); toast("📜 <b>Contract complete!</b> Town pays at base.",3200); }
      else if (ev.type === "talk") { floater(ev.x,ev.y,"💬 Finn","#bfe8f5"); toast("💬 "+ev.text,5200); }
      else if (ev.type === "quest") {
        SFX.quest();
        toast("🏆 <b>" + ev.quest.title + "</b> complete! +$" + ev.quest.reward + "<br><i>" + ev.quest.say + "</i>", 4200);
        burst(s.player.x, s.player.y - 40, 40, ["#ffd75e", "#8ee06a", "#7ec8ff", "#ff9dd2"], 220, 1.2);
        try {
          if (window.ArcadePassport) window.ArcadePassport.submitResult({
            game: "timber-empire", score: Math.floor(s.earned),
            medal: s.quest >= 9 ? "gold" : s.quest >= 6 ? "silver" : s.quest >= 3 ? "bronze" : undefined,
            completed: true });
        } catch (e) {}
      }
    });
  }

  /* ---------- drawing helpers ---------- */
  function shadow(x, y, rx, ry, a) {
    ctx.fillStyle = "rgba(0,0,0," + (a || 0.28) + ")";
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }
  var CANOPY = {
    pine: ["#1d4a2a", "#27653a", "#35824c"], birch: ["#3a6b35", "#4c8a44", "#6aab5a"],
    oak: ["#2c5a26", "#3d7a33", "#55a047"], cedar: ["#173f33", "#20584a", "#2c7560"],
    redwood: ["#274a2e", "#35663e", "#478555"], frost: ["#2c5a6b", "#3d7d94", "#bfe8f5"],
    ember: ["#5a2c1a", "#8a4426", "#e07b39"]
  };
  function drawTree(t, night) {
    var locked = E.SPECIES[t.sp].addon && !s.addons[E.SPECIES[t.sp].addon];
    var sc = t.scale, sway = Math.sin(performance.now() / 1400 + t.seed) * 2.2;
    var shk = treeShake[Math.round(t.x) + "," + Math.round(t.y)] || 0;
    if (shk > 0) sway += Math.sin(performance.now() / 28) * 5 * shk / 0.28;
    shadow(t.x + 10 * sc, t.y + 6, 30 * sc, 10 * sc, 0.3);
    if (t.state === "stump") {
      ctx.fillStyle = "#7a5a38"; ctx.beginPath(); ctx.ellipse(t.x, t.y, 13 * sc, 8 * sc, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c9a86a"; ctx.beginPath(); ctx.ellipse(t.x, t.y - 3 * sc, 11 * sc, 6 * sc, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#a37f47"; ctx.beginPath(); ctx.ellipse(t.x, t.y - 3 * sc, 6 * sc, 3.4 * sc, 0, 0, Math.PI * 2); ctx.stroke();
      // sapling regrowing
      var g = 1 - Math.max(0, t.timer) / E.SPECIES[t.sp].regrow;
      if (g > 0.25) {
        ctx.strokeStyle = "#4c8a44"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(t.x, t.y - 4); ctx.lineTo(t.x + sway * 0.4, t.y - 4 - 26 * g * sc); ctx.stroke();
        ctx.fillStyle = CANOPY[t.sp][2];
        ctx.beginPath(); ctx.arc(t.x + sway * 0.4, t.y - 10 - 26 * g * sc, 9 * g * sc + 3, 0, Math.PI * 2); ctx.fill();
      }
      return;
    }
    var fall = t.state === "falling" ? (0.9 - Math.max(0, t.timer)) / 0.9 : 0;
    ctx.save();
    ctx.translate(t.x, t.y);
    if (fall) { var fe=fall*fall*(3-2*fall); var bounce=fall>0.82?Math.sin((fall-0.82)/0.18*Math.PI)*0.06:0; ctx.rotate((fe*1.42-bounce) * (t.seed > 500 ? 1 : -1)); }
    ctx.globalAlpha = locked ? 0.55 : 1;
    // trunk
    ctx.fillStyle = t.sp === "birch" ? "#e8e2d4" : "#5d4126";
    ctx.fillRect(-5 * sc, -34 * sc, 10 * sc, 36 * sc);
    if (t.sp === "birch") { ctx.fillStyle = "#3a3a3a"; ctx.fillRect(-5 * sc, -24 * sc, 10 * sc, 3); ctx.fillRect(-5 * sc, -12 * sc, 10 * sc, 3); }
    var cols = CANOPY[t.sp], big = t.sp === "redwood" ? 1.45 : 1;
    var layers = t.sp === "pine" || t.sp === "frost" || t.sp === "cedar" ? 3 : 2;
    for (var i = 0; i < layers; i++) {
      var r = (34 - i * 8) * sc * big, cy = (-52 - i * 26) * sc * big + (layers === 2 ? 8 * sc : 0);
      ctx.fillStyle = cols[i % 3];
      ctx.beginPath();
      ctx.arc(sway * (i + 1) * 0.5 - r * 0.45, cy + r * 0.25, r * 0.68, 0, Math.PI * 2);
      ctx.arc(sway * (i + 1) * 0.5 + r * 0.45, cy + r * 0.25, r * 0.68, 0, Math.PI * 2);
      ctx.arc(sway * (i + 1) * 0.5, cy - r * 0.3, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,240," + (0.10 * (1 - night)) + ")";
      ctx.beginPath(); ctx.arc(sway * (i + 1) * 0.5 - r * 0.25, cy - r * 0.45, r * 0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (locked) {
      ctx.font = "22px system-ui"; ctx.textAlign = "center";
      ctx.fillText("🔒", t.x, t.y - 96 * sc);
    }
    if (t.hp < t.maxHp && t.state === "alive") {
      ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(t.x - 22, t.y - 118 * sc, 44, 6);
      ctx.fillStyle = "#8ee06a"; ctx.fillRect(t.x - 21, t.y - 117 * sc, 42 * Math.max(0, t.hp / t.maxHp), 4);
    }
  }

  function drawAnimal(a){
    var bob=Math.sin(performance.now()/280+a.phase*7)*1.6;
    var graze=a.state==="graze"||a.state==="peck";
    shadow(a.x+4,a.y+4,a.kind==="chicken"?13:26,a.kind==="chicken"?5:8,0.32);
    ctx.save();ctx.translate(a.x,a.y+bob*0.3);ctx.scale(a.dir||1,1);
    if(a.kind==="cow"){
      ctx.fillStyle="#f2ead8";ctx.beginPath();ctx.roundRect(-26,-34,52,30,13);ctx.fill();
      ctx.fillStyle="#5a4232";ctx.beginPath();ctx.arc(-8,-24,10,0,Math.PI*2);ctx.arc(13,-16,8,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#d8cbb2";ctx.lineWidth=6;ctx.lineCap="round";
      var lp=Math.sin(performance.now()/180+a.phase)*4;
      ctx.beginPath();ctx.moveTo(-16,-6);ctx.lineTo(-16+lp,4);ctx.moveTo(16,-6);ctx.lineTo(16-lp,4);ctx.stroke();
      ctx.fillStyle="#f2ead8";ctx.beginPath();ctx.arc(31,graze?-16:-27,12,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#e8a7b8";ctx.beginPath();ctx.ellipse(39,graze?-11:-22,8,6,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#333";ctx.beginPath();ctx.arc(29,graze?-20:-31,2,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#c9a86a";ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(24,-36);ctx.quadraticCurveTo(20,-44,15,-43);ctx.moveTo(34,-36);ctx.quadraticCurveTo(38,-44,43,-43);ctx.stroke();
    } else if(a.kind==="chicken"){
      ctx.fillStyle="#fff7e8";ctx.beginPath();ctx.ellipse(0,-14,15,11,0,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.arc(13,graze?-10:-22,7,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#e0483a";ctx.beginPath();ctx.arc(12,(graze?-10:-22)-7,4,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#f2a541";ctx.beginPath();ctx.moveTo(19,graze?-10:-22);ctx.lineTo(27,(graze?-8:-20));ctx.lineTo(19,(graze?-6:-18));ctx.fill();
      ctx.strokeStyle="#f2a541";ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(-4,-4);ctx.lineTo(-4,3);ctx.moveTo(5,-4);ctx.lineTo(5,3);ctx.stroke();
    } else { // deer
      ctx.fillStyle="#a9744a";ctx.beginPath();ctx.roundRect(-24,-36,48,27,12);ctx.fill();
      ctx.fillStyle="#fff3dd";ctx.beginPath();ctx.arc(-6,-26,4,0,Math.PI*2);ctx.arc(8,-20,3.4,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#8a5a36";ctx.lineWidth=5;ctx.lineCap="round";
      var dp=Math.sin(performance.now()/(a.state==="flee"?70:200)+a.phase)*(a.state==="flee"?10:4);
      ctx.beginPath();ctx.moveTo(-15,-10);ctx.lineTo(-15+dp,5);ctx.moveTo(15,-10);ctx.lineTo(15-dp,5);ctx.stroke();
      ctx.strokeStyle="#a9744a";ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(20,-30);ctx.lineTo(31,graze?-18:-44);ctx.stroke();
      ctx.fillStyle="#a9744a";ctx.beginPath();ctx.arc(34,graze?-16:-47,9,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="#d8c39a";ctx.lineWidth=2.6;
      ctx.beginPath();ctx.moveTo(31,graze?-23:-54);ctx.lineTo(24,graze?-36:-68);ctx.moveTo(27,graze?-31:-63);ctx.lineTo(19,graze?-34:-66);
      ctx.moveTo(36,graze?-23:-54);ctx.lineTo(42,graze?-37:-69);ctx.stroke();
    }
    ctx.restore();
    if(a.ready<=0){ctx.font="17px system-ui";ctx.textAlign="center";
      ctx.fillText(a.kind==="cow"?"🥛🥩":a.kind==="chicken"?"🥚":"🥩",a.x,a.y-58+Math.sin(performance.now()/300)*3);}
  }
  function drawBuilding(key, night) {
    var b = E.BUILDINGS[key], lvl = s.buildings[key];
    var x = b.x, y = b.y;
    if (!lvl) {
      ctx.save();
      ctx.strokeStyle = "rgba(255,215,94,.75)"; ctx.setLineDash([8, 7]); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(x, y + 10, 74, 40, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "30px system-ui"; ctx.textAlign = "center"; ctx.globalAlpha = 0.75 + Math.sin(performance.now() / 500) * 0.2;
      ctx.fillText(b.icon, x, y - 6);
      ctx.globalAlpha = 1; ctx.font = "700 14px system-ui"; ctx.fillStyle = "#ffe9a8";
      ctx.fillText(b.name, x, y + 24);
      ctx.font = "700 13px system-ui"; ctx.fillStyle = "#ffd75e";
      ctx.fillText(fmt(E.buildingCost(s, key)), x, y + 44);
      ctx.restore();
      return;
    }
    shadow(x + 12, y + 34, 78, 20, 0.35);
    var wall = key === "factory" ? "#6b4a3a" : key === "warehouse" ? "#7a6a4a" : "#8a6a44";
    var roof = key === "factory" ? "#4a4a55" : key === "sawmill" ? "#7a3b2a" : "#5d3a26";
    ctx.fillStyle = wall; ctx.fillRect(x - 58, y - 38, 116, 72);
    if (window.MidnightArt) MidnightArt.texture(ctx, key === "factory" ? "metal" : "wood", x - 58, y - 38, 116, 72, 0.36);
    ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(x - 58, y + 18, 116, 16);
    // roof (2.5D)
    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.moveTo(x - 68, y - 36); ctx.lineTo(x, y - 82); ctx.lineTo(x + 68, y - 36); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.14)";
    ctx.beginPath(); ctx.moveTo(x - 68, y - 36); ctx.lineTo(x, y - 82); ctx.lineTo(x, y - 36); ctx.closePath(); ctx.fill();
    // door + glowing windows
    ctx.fillStyle = "#3a2817"; ctx.fillRect(x - 14, y - 6, 28, 40);
    ctx.fillStyle = night > 0.35 ? "#ffd75e" : "#bfe0ea";
    ctx.fillRect(x - 46, y - 22, 18, 16); ctx.fillRect(x + 28, y - 22, 18, 16);
    if (key === "sawmill") { // spinning blade + log pile
      var a = performance.now() / 60;
      ctx.save(); ctx.translate(x + 44, y + 22); ctx.rotate(a);
      ctx.fillStyle = "#cfd6dd";
      for (var i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.fillRect(-3, -17, 6, 12); }
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      drawLogPile(x - 52, y + 40, Math.min(12, Math.ceil(s.stockpile / 8)));
    }
    if (key === "factory") { // chimney + smoke
      ctx.fillStyle = "#5a3a30"; ctx.fillRect(x + 34, y - 118, 20, 52);
      for (var j = 0; j < 4; j++) {
        var ph = (performance.now() / 1600 + j / 4) % 1;
        ctx.fillStyle = "rgba(230,230,235," + (0.4 * (1 - ph)) + ")";
        ctx.beginPath(); ctx.arc(x + 44 + ph * 34, y - 122 - ph * 58, 8 + ph * 15, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (key === "huts") { ctx.fillStyle = "#a33b2a"; ctx.beginPath(); ctx.moveTo(x - 68, y - 36); ctx.lineTo(x, y - 82); ctx.lineTo(x + 68, y - 36); ctx.closePath(); ctx.fill(); }
    if (key === "warehouse") drawLogPile(x, y + 46, Math.min(14, Math.ceil(s.planks / 10)));
    if (key === "depot") {
      var trk = s.truck, tx = x, ty = y + 120;
      if (trk.state === "away") {
        var ph = trk.t / E.derived(s).truckTripSec; // 0..1 round trip
        var out = ph < 0.5 ? ph * 2 : (1 - ph) * 2;
        tx = x + out * 620; ty = y + 120 + Math.sin(out * Math.PI) * 30;
      }
      drawTruck(tx, ty, Math.floor(trk.cargo));
    }
    if (key === "ranch") { ctx.strokeStyle="#8a6a44";ctx.lineWidth=5;
      ctx.strokeRect(x-92,y-58,184,116);
      for(var fi=-92;fi<=92;fi+=23){ctx.beginPath();ctx.moveTo(x+fi,y-58);ctx.lineTo(x+fi,y+58);ctx.stroke();}
      ctx.fillStyle="#7a9a3a";ctx.fillRect(x-88,y+34,176,20); }
    if (key === "workshop") { drawLogPile(x-40,y+44,8); ctx.font="26px system-ui";ctx.textAlign="center";ctx.fillText("🪑",x+42,y+30); }
    if (key === "conveyor") { // belt with moving logs
      ctx.fillStyle = "#333a40"; ctx.fillRect(x - 90, y + 18, 180, 16);
      ctx.fillStyle = "#c9a86a";
      for (var k = 0; k < 6; k++) {
        var lx = x - 84 + (((s.stockpile > 0 ? performance.now() / 9 : 0) + k * 32) % 168);
        ctx.beginPath(); ctx.ellipse(lx, y + 26, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.font = "900 14px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#ffe9a8";
    ctx.fillText(b.icon + " " + b.name + " Lv" + lvl, x, y + 62);
    var st = E.machineStatus(s)[key];
    if (st && st !== "running" && st !== "loading") {
      var stLabel = { "no-input": "⏸ no logs", "output-full": "⏸ plank storage full",
        "paused-no-funds": "⏸ paused — no funds", "truck-away": "🚚 truck in town",
        "waiting-planks": "⏸ waiting for planks" }[st];
      if (stLabel) {
        ctx.font = "800 13px system-ui"; ctx.fillStyle = "#ffb35c";
        ctx.fillText(stLabel, x, y + 82);
      }
    }
  }
  function drawLogPile(x, y, n) {
    for (var i = 0; i < n; i++) {
      var row = Math.floor(i / 5), col = i % 5;
      ctx.fillStyle = "#8a6a44"; ctx.beginPath(); ctx.arc(x + col * 17 - 34 + row * 8, y - row * 14, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#c9a86a"; ctx.beginPath(); ctx.arc(x + col * 17 - 34 + row * 8, y - row * 14, 5.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  function drawTruck(x, y, cargo) {
    shadow(x + 6, y + 16, 52, 12, 0.35);
    ctx.fillStyle = "#b8432f"; ctx.fillRect(x - 48, y - 26, 62, 38);
    ctx.fillStyle = "#8a3222"; ctx.fillRect(x + 14, y - 14, 26, 26);
    ctx.fillStyle = "#bfe0ea"; ctx.fillRect(x + 20, y - 11, 15, 11);
    drawLogPile(x - 18, y - 30, Math.min(10, Math.ceil((cargo || 0) / 3)));
    if (cargo > 0) { ctx.font = "800 13px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#ffe9a8"; ctx.fillText("🪵×" + cargo, x - 18, y - 52); }
    ctx.fillStyle = "#222";
    [-30, 24].forEach(function (dx) { ctx.beginPath(); ctx.arc(x + dx, y + 14, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#999"; ctx.beginPath(); ctx.arc(x + dx, y + 14, 4, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = "#222"; });
  }

  function drawPerson(x, y, dir, moving, swing, colors, carry, isPlayer) {
    var bob = moving ? Math.abs(Math.sin(performance.now() / 95)) * 4 : Math.sin(performance.now() / 600) * 1.2;
    shadow(x + 4, y + 4, 17, 6, 0.35);
    ctx.save(); ctx.translate(x, y - bob); ctx.scale(dir, 1);
    // legs
    var lp = moving ? Math.sin(performance.now() / 95) * 9 : 0;
    ctx.strokeStyle = colors.legs; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(lp, 0); ctx.moveTo(0, -16); ctx.lineTo(-lp, 0); ctx.stroke();
    // body
    ctx.fillStyle = colors.body;
    ctx.beginPath(); ctx.roundRect(-11, -42, 22, 28, 8); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fillRect(-11, -42, 8, 28);
    // backpack with logs
    if (carry > 0) {
      ctx.fillStyle = "#7a4a26"; ctx.beginPath(); ctx.roundRect(-19, -44, 11, 24, 5); ctx.fill();
      ctx.fillStyle = "#c9a86a";
      var shown = Math.min(4, carry);
      for (var i = 0; i < shown; i++) { ctx.beginPath(); ctx.arc(-14, -46 - i * 3, 4.4, 0, Math.PI * 2); ctx.fill(); }
    }
    // head + hat
    ctx.fillStyle = "#f0c297"; ctx.beginPath(); ctx.arc(1, -52, 10.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = colors.hat;
    ctx.beginPath(); ctx.ellipse(1, -59, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-8, -72, 18, 14, 6); ctx.fill();
    if (s.addons.golden && isPlayer) { ctx.fillStyle = "#ffd75e"; ctx.fillRect(-8, -62, 18, 3); }
    // arm + axe swing
    var swingA = swing > 0 ? Math.sin((0.32 - swing) / 0.32 * Math.PI) * -1.9 : (moving ? Math.sin(performance.now() / 95) * 0.5 : 0.25);
    ctx.save(); ctx.translate(8, -36); ctx.rotate(swingA);
    ctx.strokeStyle = colors.body; ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(13, 10); ctx.stroke();
    ctx.translate(13, 10); ctx.rotate(0.7);
    ctx.strokeStyle = "#8a6a44"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -22); ctx.stroke();
    ctx.fillStyle = s.addons.golden && isPlayer ? "#ffd75e" : "#cfd6dd";
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.quadraticCurveTo(15, -20, 14, -8); ctx.quadraticCurveTo(6, -12, 0, -11); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    if (isPlayer) {
      ctx.font = "15px system-ui"; ctx.textAlign = "center";
      ctx.fillText("⭐", x, y - 88 - bob);
    }
  }

  function groundPattern() {
    // zone-tinted meadows
    var zones = [
      [650, 500, 620, "#2e5d33"], [1950, 500, 620, "#2a5638"], [650, 1400, 620, "#2c5a30"],
      [1950, 1400, 620, "#33552c"], [1300, 950, 760, "#38663a"],
      [2320, 310, 460, "#9fc4d4"], [2320, 1590, 460, "#6b4a33"]
    ];
    zones.forEach(function (z) {
      var g = ctx.createRadialGradient(z[0], z[1], 40, z[0], z[1], z[2]);
      g.addColorStop(0, z[3]); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(z[0] - z[2], z[1] - z[2], z[2] * 2, z[2] * 2);
    });
    // dirt paths to base
    ctx.strokeStyle = "rgba(160,125,80,.5)"; ctx.lineWidth = 44; ctx.lineCap = "round";
    [[1300, 950, 1300, 120], [1300, 950, 1300, 1800], [1300, 950, 120, 950], [1300, 950, 2480, 950]].forEach(function (p) {
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.stroke();
    });
    // grass speckles (deterministic)
    ctx.fillStyle = "rgba(255,255,220,.10)";
    for (var i = 0; i < 260; i++) {
      var gx = ((i * 733) % W.w), gy = ((i * 389) % W.h);
      if (gx > cam.x - VW / 2 - 40 && gx < cam.x + VW / 2 + 40 && gy > cam.y - VH / 2 - 40 && gy < cam.y + VH / 2 + 40)
        ctx.fillRect(gx, gy, 3, 7);
    }
    // flowers
    var fc = ["#ffd75e", "#ff9dd2", "#ffffff", "#b8a2ff"];
    for (var j = 0; j < 90; j++) {
      var fx = ((j * 104729) % W.w), fy = ((j * 15485863) % W.h);
      if (fx > cam.x - VW / 2 && fx < cam.x + VW / 2 && fy > cam.y - VH / 2 && fy < cam.y + VH / 2) {
        ctx.fillStyle = fc[j % 4]; ctx.beginPath(); ctx.arc(fx, fy, 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawBase(night) {
    var x = W.baseX, y = W.baseY;
    // sell pad
    var pulse = 0.5 + Math.sin(performance.now() / 420) * 0.5;
    ctx.fillStyle = "rgba(255,215,94," + (0.10 + pulse * 0.08) + ")";
    ctx.beginPath(); ctx.ellipse(x, y + 30, W.sellR, W.sellR * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,215,94,.65)"; ctx.setLineDash([10, 8]); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y + 30, W.sellR, W.sellR * 0.55, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    shadow(x + 14, y + 38, 92, 22, 0.38);
    ctx.fillStyle = "#9a7448"; ctx.fillRect(x - 70, y - 46, 140, 84);
    if (window.MidnightArt) MidnightArt.texture(ctx, "wood", x - 70, y - 46, 140, 84, 0.38);
    ctx.fillStyle = "rgba(0,0,0,.16)"; for (var i = 0; i < 5; i++) ctx.fillRect(x - 70, y - 30 + i * 17, 140, 3);
    ctx.fillStyle = "#6b3a26";
    ctx.beginPath(); ctx.moveTo(x - 84, y - 44); ctx.lineTo(x, y - 104); ctx.lineTo(x + 84, y - 44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.15)";
    ctx.beginPath(); ctx.moveTo(x - 84, y - 44); ctx.lineTo(x, y - 104); ctx.lineTo(x, y - 44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#3a2817"; ctx.fillRect(x - 17, y - 8, 34, 46);
    ctx.fillStyle = night > 0.35 ? "#ffd75e" : "#bfe0ea";
    ctx.fillRect(x - 56, y - 28, 22, 19); ctx.fillRect(x + 34, y - 28, 22, 19);
    // sign
    ctx.fillStyle = "#4a3018"; ctx.fillRect(x - 62, y - 128, 124, 30);
    ctx.strokeStyle = "#d4af37"; ctx.lineWidth = 2; ctx.strokeRect(x - 62, y - 128, 124, 30);
    ctx.font = "900 17px Georgia,serif"; ctx.textAlign = "center"; ctx.fillStyle = "#ffd75e";
    ctx.fillText("🏕️ TIMBER BASE", x, y - 107);
    ctx.font = "800 14px system-ui"; ctx.fillStyle = "#ffe9a8";
    ctx.fillText("SELL HERE 💰", x, y + 66);
    drawLogPile(x - 96, y + 44, Math.min(10, Math.ceil(s.stockpile / 10)));
    drawLogPile(x + 96, y + 44, Math.min(10, Math.ceil(s.planks / 8)));
    // flag
    ctx.strokeStyle = "#ddd"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y - 104); ctx.lineTo(x, y - 146); ctx.stroke();
    ctx.fillStyle = "#c93b2e";
    var wav = Math.sin(performance.now() / 240) * 4;
    ctx.beginPath(); ctx.moveTo(x, y - 146); ctx.quadraticCurveTo(x + 20, y - 142 + wav, x + 38, y - 136 + wav);
    ctx.quadraticCurveTo(x + 18, y - 132, x, y - 128); ctx.closePath(); ctx.fill();
  }

  function tutorialStep() {
    if (s.stats.trees === 0) return { text: "🕹️ Walk near the glowing 🌲 tree — auto-chop! Logs magnet to you", target: E.nearestTree(s, s.player.x, s.player.y, 1e9, false) };
    if (s.stats.soldLogs === 0 && s.logs > 0) return { text: "🎒 Logs collected! Walk into the golden 🏕️ base circle to sell", target: { x: W.baseX, y: W.baseY } };
    if (s.stats.soldLogs === 0) return { text: "🪓 Chop more trees — fill your 🎒 backpack", target: E.nearestTree(s, s.player.x, s.player.y, 1e9, false) };
    if (s.workers.length === 0) return { text: "👷 Open Crew below and hire your first worker (" + fmt(E.workerCost(s)) + ")", target: null };
    if (!s.buildings.sawmill) return { text: "🏗️ Save " + fmt(E.buildingCost(s, "sawmill")) + " and Build the 🪚 Sawmill — planks pay ~2× raw logs", target: E.BUILDINGS.sawmill };
    if (!s.buildings.depot) return { text: "🚚 Build the Truck Depot so planks sell themselves in town", target: E.BUILDINGS.depot };
    return null;
  }
  function render(dt) {
    var p = s.player;
    var leadX = p.moving ? p.dir * 46 : 0;
    cam.x += (p.x + leadX - cam.x) * Math.min(1, dt * 5);
    cam.y += (p.y - cam.y) * Math.min(1, dt * 5);
    shake = Math.max(0, shake - dt * 16);
    for (var sk in treeShake) { treeShake[sk] -= dt; if (treeShake[sk] <= 0) delete treeShake[sk]; }
    var ZOOM = VW < 700 ? 1.3 : 1.08, viewW = VW / ZOOM, viewH = VH / ZOOM;
    cam.x = Math.max(viewW / 2 - 80, Math.min(W.w - viewW / 2 + 80, cam.x));
    cam.y = Math.max(viewH / 2 - 80, Math.min(W.h - viewH / 2 + 80, cam.y));
    if (W.w < viewW) cam.x = W.w / 2;
    if (W.h < viewH) cam.y = W.h / 2;

    var dayPhase = s.time; // 0 dawn .25 noon .5 dusk .75 midnight
    var sun = Math.sin(dayPhase * Math.PI * 2); // -1..1
    var night = Math.max(0, Math.min(1, (0.25 - sun) * 1.6));

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = "#26502e"; ctx.fillRect(0, 0, VW, VH);
    ctx.save();
    ctx.translate(VW / 2 + (shake ? (Math.random() - 0.5) * shake * 2 : 0),
      VH / 2 + (shake ? (Math.random() - 0.5) * shake * 2 : 0));
    ctx.scale(ZOOM, ZOOM); ctx.translate(-cam.x, -cam.y);
    groundPattern();
    drawBase(night);
    Object.keys(E.BUILDINGS).forEach(function (k) { drawBuilding(k, night); });

    // pickups
    s.pickups.forEach(function (pk) {
      shadow(pk.x, pk.y + 4, 15, 5, 0.3);
      drawLogPile(pk.x, pk.y, Math.min(6, pk.logs));
      ctx.font = "800 13px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#ffe9a8";
      ctx.fillText("🪵×" + pk.logs, pk.x, pk.y - 24);
    });

    // y-sorted entities
    var ents = [], viewR = Math.max(viewW, viewH) / 2 + 190;
    s.trees.forEach(function (t) {
      if (Math.abs(t.x - cam.x) > viewR || Math.abs(t.y - cam.y) > viewR) return; // cull offscreen
      ents.push({ y: t.y, draw: function () { drawTree(t, night); } });
    });
    s.workers.forEach(function (w) {
      ents.push({ y: w.y, draw: function () {
        drawPerson(w.x, w.y, w.dir, w.state === "goto" || w.state === "return" || w.state === "collect", w.swing,
          { body: "hsl(" + w.hue + ",55%,42%)", legs: "#3a3f4a", hat: "#d4a017" }, w.carry, false);
        ctx.font = "15px system-ui"; ctx.textAlign = "center";
        var icon = { chop: "🪓", return: "🎒" + w.carry, collect: "🪵", rest: "💤", recover: "🧭" }[w.state];
        if (icon) ctx.fillText(icon, w.x, w.y - 86);
      } });
    });
    (s.animals||[]).forEach(function(a){ if(Math.abs(a.x-cam.x)<viewR&&Math.abs(a.y-cam.y)<viewR)
      ents.push({y:a.y,draw:function(){drawAnimal(a);}}); });
    ents.push({y:W.baseY+58,draw:function(){ drawPerson(W.baseX+72,W.baseY+58,-1,false,0,{body:"#2c6b8a",legs:"#3a3f4a",hat:"#d4a017"},0,false);
      ctx.font="800 13px system-ui";ctx.textAlign="center";ctx.fillStyle="#ffe9a8";ctx.fillText("💬 Finn",W.baseX+72,W.baseY-28); }});
    ents.push({ y: p.y, draw: function () {
      var d = E.derived(s);
      if (s.logs >= d.capacity) { ctx.font = "20px system-ui"; ctx.textAlign = "center"; ctx.fillText("🎒FULL", p.x, p.y - 104); }
      drawPerson(p.x, p.y, p.dir, p.moving, p.swing, { body: "#c93b2e", legs: "#2c4a6b", hat: "#7a4a26" }, s.logs, true);
    } });
    ents.sort(function (a, b) { return a.y - b.y; });
    ents.forEach(function (e) { e.draw(); });

    // particles & floaters
    particles = particles.filter(function (pt) {
      pt.t += dt; if (pt.t > pt.life) return false;
      pt.vy += pt.grav * dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      ctx.globalAlpha = 1 - pt.t / pt.life; ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1; return true;
    });
    tokens = tokens.filter(function (tk) {
      tk.t += dt * 1.7; if (tk.t >= 1) return false;
      var e = tk.t * tk.t * (3 - 2 * tk.t);
      ctx.font = "19px system-ui"; ctx.textAlign = "center";
      ctx.fillText(tk.icon, tk.x + (tk.tx - tk.x) * e, tk.y + (tk.ty - tk.y) * e - Math.sin(tk.t * Math.PI) * 34);
      return true;
    });
    // tutorial target ring + direction arrow
    var tut = mode === "play" ? tutorialStep() : null;
    if (tut && tut.target) {
      var tp = tut.target, pulse = 0.5 + Math.sin(performance.now() / 300) * 0.5;
      ctx.strokeStyle = "rgba(255,215,94," + (0.55 + pulse * 0.45) + ")"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(tp.x, tp.y + 8, 52 + pulse * 10, 26 + pulse * 5, 0, 0, Math.PI * 2); ctx.stroke();
      var ang = Math.atan2(tp.y - p.y, tp.x - p.x), ad = Math.hypot(tp.x - p.x, tp.y - p.y);
      if (ad > 150) {
        ctx.save(); ctx.translate(p.x + Math.cos(ang) * 86, p.y - 60 + Math.sin(ang) * 86); ctx.rotate(ang);
        ctx.fillStyle = "#ffd75e";
        ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -11); ctx.lineTo(-10, 11); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    ctx.font = "900 17px system-ui"; ctx.textAlign = "center";
    floaters = floaters.filter(function (f) {
      f.t += dt; if (f.t > 1.25) return false;
      ctx.globalAlpha = 1 - f.t / 1.25;
      ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y - f.t * 46);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - f.t * 46);
      ctx.globalAlpha = 1; return true;
    });

    // zone label
    var near = E.nearestTree(s, p.x, p.y, 420, false);
    ctx.restore();

    // proximity prompt bubble (auto-interact feedback)
    if(mode==="play" && s.prompt){
      ctx.font="800 14px system-ui";ctx.textAlign="center";
      var pl=s.prompt.icon+" "+s.prompt.text, pw=ctx.measureText(pl).width+26;
      ctx.fillStyle="rgba(10,24,16,.82)";ctx.beginPath();ctx.roundRect(VW/2-pw/2,VH-252,pw,32,16);ctx.fill();
      ctx.fillStyle="#ffe9a8";ctx.fillText(pl,VW/2,VH-231);
    }
    // season wash
    var season=E.seasonOf(s);
    if(season.id==="winter"){ctx.fillStyle="rgba(210,235,255,.16)";ctx.fillRect(0,0,VW,VH);}
    else if(season.id==="autumn"){ctx.fillStyle="rgba(230,130,50,.10)";ctx.fillRect(0,0,VW,VH);}
    else if(season.id==="spring"){ctx.fillStyle="rgba(255,180,220,.06)";ctx.fillRect(0,0,VW,VH);}
    // day/night tint + vignette
    if (night > 0.02) {
      ctx.fillStyle = "rgba(8,14,48," + (night * 0.42) + ")"; ctx.fillRect(0, 0, VW, VH);
      // lamp glow around player & base
      [[VW / 2, VH / 2], [(W.baseX - cam.x) * ZOOM + VW / 2, (W.baseY - cam.y) * ZOOM + VH / 2]].forEach(function (pt) {
        var g = ctx.createRadialGradient(pt[0], pt[1], 10, pt[0], pt[1], 190);
        g.addColorStop(0, "rgba(255,200,90," + (0.30 * night) + ")"); g.addColorStop(1, "rgba(255,200,90,0)");
        ctx.fillStyle = g; ctx.fillRect(pt[0] - 190, pt[1] - 190, 380, 380);
      });
      ctx.fillStyle = "rgba(255,255,255,.85)";
      for (var i = 0; i < 60; i++) {
        var sx = (i * 977) % VW, sy = (i * 613) % (VH * 0.6);
        ctx.globalAlpha = night * (0.4 + 0.6 * Math.abs(Math.sin(performance.now() / 900 + i)));
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    if (dayPhase > 0.42 && dayPhase < 0.62) { // sunset wash
      ctx.fillStyle = "rgba(255,130,60,.13)"; ctx.fillRect(0, 0, VW, VH);
    }
    var vg = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.42, VW / 2, VH / 2, Math.max(VW, VH) * 0.75);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.34)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);

    // clock + zone
    ctx.font = "800 14px system-ui"; ctx.textAlign = "right"; ctx.fillStyle = "#ffe9a8";
    var hrs = Math.floor(((dayPhase + 0.25) % 1) * 24), mins = Math.floor((((dayPhase + 0.25) % 1) * 24 % 1) * 60);
    ctx.fillText(E.seasonOf(s).icon+" "+E.seasonOf(s).name+" "+(night > 0.5 ? "🌙 " : "☀️ ") + String(hrs).padStart(2, "0") + ":" + String(mins).padStart(2, "0"), VW - 12, VH - 92);
    if (near && mode === "play") {
      ctx.textAlign = "center"; ctx.font = "800 15px system-ui";
      ctx.fillStyle = "rgba(10,24,16,.75)";
      var label = "🌲 " + E.SPECIES[near.sp].zone + " · " + E.SPECIES[near.sp].name + " $" + E.SPECIES[near.sp].value + "/log";
      var tw = ctx.measureText(label).width + 24;
      ctx.beginPath(); ctx.roundRect(VW / 2 - tw / 2, 104, tw, 30, 15); ctx.fill();
      ctx.fillStyle = "#ffe9a8"; ctx.fillText(label, VW / 2, 124);
    }
    minimapT -= dt; if (minimapT <= 0) { minimapT = 0.15; drawMinimap(); }
  }

  function drawMinimap() {
    if (mode !== "play") return;
    var mw = minimap.width, mh = minimap.height;
    mctx.clearRect(0, 0, mw, mh);
    mctx.fillStyle = "rgba(20,52,30,.9)"; mctx.fillRect(0, 0, mw, mh);
    s.trees.forEach(function (t) {
      if (t.state !== "alive") return;
      mctx.fillStyle = t.sp === "frost" ? "#bfe8f5" : t.sp === "ember" ? "#e07b39" : "#4c9a4a";
      mctx.fillRect(t.x / W.w * mw, t.y / W.h * mh, 2, 2);
    });
    mctx.fillStyle = "#ffd75e"; mctx.fillRect(W.baseX / W.w * mw - 3, W.baseY / W.h * mh - 3, 6, 6);
    mctx.fillStyle = "#7ec8ff";
    s.workers.forEach(function (w) { mctx.fillRect(w.x / W.w * mw - 1.5, w.y / W.h * mh - 1.5, 3, 3); });
    mctx.fillStyle = "#fff"; mctx.beginPath();
    mctx.arc(s.player.x / W.w * mw, s.player.y / W.h * mh, 3.4, 0, Math.PI * 2); mctx.fill();
    mctx.strokeStyle = "#c93b2e"; mctx.lineWidth = 2; mctx.stroke();
  }

  /* ---------- HUD & panels ---------- */
  function refreshHUD() {
    var d = E.derived(s);
    $("coins").textContent = "🪙 " + fmt(s.coins);
    $("backpack").textContent = "🎒 " + s.logs + "/" + d.capacity + (s.logs >= d.capacity ? " FULL" : "");
    $("stock").textContent = "🪵"+Math.floor(s.stockpile)+" 🪑"+(s.goods?s.goods.beams:0)+" 🥛"+(s.goods?s.goods.milk:0)+" 🥚"+(s.goods?s.goods.eggs:0)+" 🥩"+(s.goods?s.goods.meat:0)+" 👷"+s.workers.length;
    $("btnMute").textContent = s.muted ? "🔇" : "🔊";
    $("btnSellMode").textContent = s.sellMode === "stockpile" ? "🪵 Stockpile logs" : "💰 Sell logs";
    var tut = tutorialStep(), hint = $("hint");
    if (tut && mode === "play") { hint.textContent = tut.text; hint.classList.remove("hidden"); }
    else hint.classList.add("hidden");
    var q = E.QUESTS[s.quest];
    if (q) {
      var cur = Math.min(q.target, E.questMetric(s, q.metric));
      $("quest").innerHTML = "🏆 <b>" + q.title + "</b> — " + q.text + " (" + Math.floor(cur) + "/" + q.target + ") · +$" + q.reward +
        '<div class="bar"><i style="width:' + (cur / q.target * 100) + '%"></i></div>';
    } else $("quest").innerHTML = "👑 <b>Timber Empire complete!</b> Keep expanding, tycoon.";
  }

  function rowHTML(icon, name, lvl, desc, cost, maxed, action, arg, disabledNote) {
    var btn = maxed ? '<button class="buy max" disabled>MAX ⭐</button>'
      : '<button class="buy" data-action="' + action + '" data-arg="' + arg + '"' +
        (s.coins < cost ? " disabled" : "") + ">" + fmt(cost) + "</button>";
    return '<div class="row"><div class="ic">' + icon + '</div><div class="grow">' +
      '<div class="name">' + name + (lvl ? ' <span class="lvl">' + lvl + "</span>" : "") + "</div>" +
      '<div class="desc">' + desc + (disabledNote ? "<br><b>" + disabledNote + "</b>" : "") + "</div></div>" + btn + "</div>";
  }

  function openPanel(name) {
    panel = name;
    var body = $("sheetBody"), html = "";
    if (name === "build") {
      $("sheetTitle").textContent = "🏗️ Build your empire";
      var ms = E.machineStatus(s);
      html = '<p class="note">Walk to a dashed plot to see it in the world. Buildings work <b>automatically</b> once built. Balance: <b>' + fmt(s.coins) + "</b><br>" +
        "🪚 Sawmill: <b>" + ms.sawmill + "</b> · 🚚 Depot: <b>" + ms.depot + "</b> · stockpile " + Math.floor(s.stockpile) +
        " logs · planks " + Math.floor(s.planks) + (s.truck.cargo ? " · truck cargo " + Math.floor(s.truck.cargo) : "") + "</p>";
      Object.keys(E.BUILDINGS).forEach(function (k) {
        var b = E.BUILDINGS[k], cost = E.buildingCost(s, k);
        html += rowHTML(b.icon, b.name, "Lv " + s.buildings[k] + "/" + b.max, b.desc, cost, cost === null,
          "build", k, k === "factory" && !s.buildings.sawmill ? "🔒 Build the Sawmill first" : "");
      });
    } else if (name === "upgrades") {
      $("sheetTitle").textContent = "⬆️ Upgrades";
      var dd = E.derived(s);
      html = '<p class="note">Balance: <b>' + fmt(s.coins) + "</b> · Price multiplier: <b>×" + dd.priceMul.toFixed(2) +
        "</b>" + (dd.priceMulCapped ? " (raw ×" + dd.priceMulRaw.toFixed(2) + " — <b>hard-capped ×" + dd.priceMulCap + "</b>)" : " (cap ×" + dd.priceMulCap + ")") +
        " — Double Everything multiplies prices only, machines & crew keep their real speed.</p>";
      Object.keys(E.UPGRADES).forEach(function (k) {
        var u = E.UPGRADES[k], cost = E.upgradeCost(s, k);
        html += rowHTML(u.icon, u.name, "Lv " + s.upgrades[k] + "/" + u.max, u.desc, cost, cost === null, "upgrade", k);
      });
    } else if (name === "crew") {
      $("sheetTitle").textContent = "👷 Your crew";
      var d = E.derived(s);
      html = '<p class="note">Workers chop the home woods by themselves, haul logs to ' +
        (s.buildings.sawmill ? "the <b>sawmill stockpile</b>" : "<b>base to sell</b>") +
        ". Wages: <b>" + fmt(d.wagePerMin) + "/min</b> total" + (s.workersPaused ? " — <b>PAUSED, treasury empty!</b>" : "") +
        ". Crew: <b>" + s.workers.length + "/" + d.workerCap + "</b> (build 🏠 Worker Huts for more). Balance: <b>" + fmt(s.coins) + "</b>" +
        (s.bailoutDebt > 0 ? " · 🏦 bail-out debt <b>" + fmt(s.bailoutDebt) + "</b> (half of earnings repay it)" : "") +
        (s.throttleT > 0 ? " · wages throttled half (" + Math.ceil(s.throttleT) + "s)" : "") + "</p>";
      if (s.workersPaused || s.coins < 100) {
        var bs = E.bailoutStatus(s);
        var sellable = s.logs + s.stockpile + s.planks + s.pickups.length + (s.truck ? s.truck.cargo : 0);
        var advNote = bs.eligible
          ? "Town advance up to " + fmt(bs.cap) + " (one loan at a time, 30-min cooldown) tops treasury to " + fmt(bs.target) + "; wages halve for 2 min."
          : (bs.reason === "debt-outstanding"
              ? "⛔ No new advance while bail-out debt " + fmt(bs.debt) + " is outstanding — half of earnings repay it."
              : "⛔ Advance on cooldown: " + Math.ceil(bs.cooldownLeft / 60) + " min left (one per 30 min).");
        html += '<div class="row"><div class="ic">🆘</div><div class="grow"><div class="name">Emergency sell / bail-out</div>' +
          '<div class="desc">One tap: sell all stockpiled logs, planks & piles now. ' + advNote + ' Crew restarts when treasury ≥ $100.</div></div>' +
          '<button class="buy" data-action="emergency"' + (!bs.eligible && sellable <= 0 ? " disabled" : "") + '>RECOVER</button></div>';
      }
      s.workers.forEach(function (w, i) {
        html += '<div class="row"><div class="ic">👷</div><div class="grow"><div class="name">Worker ' + (i + 1) +
          '</div><div class="desc">' + E.workerStatus(w) + (w.carry ? " · carrying " + w.carry + " logs" : "") +
          (E.workerEfficiency(w) < 1 ? " · 🎓 training " + Math.round(E.workerEfficiency(w) * 100) + "%" : "") + "</div></div></div>";
      });
      html += rowHTML("👷", "Hire worker", s.workers.length + " hired",
        "Chops, carries " + d.workerCarry + " logs, hauls & sells. Wage $" + E.WAGE_PER_MIN + "/min. New hires train 55%→100% over 3 min.", E.workerCost(s),
        s.workers.length >= d.workerCap, "hire", "", s.workers.length >= d.workerCap ? "🏠 No housing — build Worker Huts" : "");
      html += rowHTML("🔨", "Worker Tools", "Lv " + s.upgrades.tools + "/" + E.UPGRADES.tools.max,
        E.UPGRADES.tools.desc, E.upgradeCost(s, "tools"), E.upgradeCost(s, "tools") === null, "upgrade", "tools");
      if (s.ledger && s.ledger.length) {
        html += '<p class="note"><b>💰 Recent money</b><br>' + s.ledger.slice(-8).reverse().map(function (l) {
          return (l.delta >= 0 ? "＋" : "－") + fmt(Math.abs(l.delta)) + " · " + l.reason;
        }).join("<br>") + "</p>";
      }
    } else if (name === "quests") {
      $("sheetTitle").textContent = "🏆 Quests & story";
      E.ensureContracts(s);
      html = '<p class="note">📜 <b>Town contracts</b> — deliver to base, auto-paid (x1.45):<br>' +
        s.contracts.map(function(c){return "• "+c.qty+" "+c.product+" → $"+c.reward+" ("+Math.max(0,Math.ceil((c.expires-s.clock)/60))+" min left)";}).join("<br>") +
        '</p><p class="note">Foreman <b>Finn</b> guides your empire. Walk near trees/animals/buildings — auto-interact!</p>';
      E.QUESTS.forEach(function (q, i) {
        var done = i < s.quest, cur = i === s.quest;
        html += '<div class="row questRow' + (done ? " done" : "") + '"><div class="ic">' + (done ? "✅" : cur ? "🎯" : "🔒") +
          '</div><div class="grow"><div class="name">' + q.title + ' <span class="lvl">+$' + q.reward + '</span></div>' +
          '<div class="desc">' + q.text + (cur ? " — " + Math.floor(Math.min(q.target, E.questMetric(s, q.metric))) + "/" + q.target : "") +
          "<br><i>" + q.say + "</i></div></div></div>";
      });
      html += '<p class="note">Stats: 🌲 ' + s.stats.trees + " trees · 🪵 " + s.stats.soldLogs + " logs sold · planks " +
        Math.floor(s.stats.soldPlanks) + " · lifetime " + fmt(s.earned) + "</p>";
    } else if (name === "addons") {
      $("sheetTitle").textContent = "🎁 Add-ons (earned coins)";
      html = '<p class="note">Expansions & extras — bought with coins you earn in-game. No real money, ever.</p>';
      Object.keys(E.ADDONS).forEach(function (k) {
        var a = E.ADDONS[k];
        html += rowHTML("🎁", a.name, s.addons[k] ? "OWNED" : "", a.desc, a.cost, !!s.addons[k], "addon", k);
      });
    } else if (name === "how") {
      $("sheetTitle").textContent = "📖 How to play";
      html = '<p class="note">' +
        "🕹️ <b>Walk</b> with the joystick (or WASD / arrows). Follow the golden ring & arrow — it always shows your next job.<br>" +
        "🪓 Stand by a tree and hold <b>CHOP</b> (or Space). Logs fill your 🎒 backpack; overflow drops as a pile you (or crew) can collect.<br>" +
        "🏕️ Walk into the golden <b>base circle</b> to sell. With a Sawmill, tap <b>💰 Sell logs</b> (top) to switch between selling raw and stockpiling for planks.<br>" +
        "👷 <b>Hire workers</b> — they chop the home woods, collect dropped logs and haul (new hires train 55%→100% over 3 min). Wages $" + E.WAGE_PER_MIN + "/min each; if the treasury empties, <b>Crew → Emergency sell</b> restarts them in one tap (stock sale + repayable town advance, wages halve 2 min).<br>" +
        "🏗️ <b>Build</b>: Sawmill cuts logs into planks worth ~1.9× the log (species value carries through!), Factory adds ×1.4 plank value per level, Truck Depot loads planks and drives them to town, Conveyors automate, Huts house crew, Warehouse stores more. Machines have running costs and pause cleanly when starved/full/broke — the label under each building says why.<br>" +
        "✖️2️⃣ <b>Double Everything</b> doubles sale <b>prices only</b>, total price multiplier <b>hard-capped ×8</b> — crew and machines keep their real speed, so bottlenecks still matter.<br>" +
        "🌲 Farther trees are worth more: Pine $8 → Birch $13 → Oak $22 → Cedar $38 → Redwood $70. Crew stays in the home woods; far groves are YOUR expedition. Unlock ❄️ Frost & 🔥 Ember groves in Add-ons.<br>" +
        "🌙 Day & night cycle. While you're away the empire earns at 18% for up to 2 hours, wages deducted — shown when you return.</p>";
    }
    body.innerHTML = html;
    $("sheet").classList.remove("hidden");
    body.querySelectorAll("[data-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.dataset.action, arg = btn.dataset.arg, ok = false;
        if (act === "build") ok = E.build(s, arg);
        else if (act === "upgrade") ok = E.buyUpgrade(s, arg);
        else if (act === "addon") ok = E.buyAddon(s, arg);
        else if (act === "hire") ok = E.hire(s);
        else if (act === "emergency") {
          var rec = E.emergencySell(s, []);
          ok = true; SFX.buy(); save(); refreshHUD(); openPanel(panel);
          toast("🆘 <b>Recovered!</b> Sold " + fmt(rec.proceeds) + (rec.advance ? " + town advance " + fmt(rec.advance) + " (debt " + fmt(rec.debt) + ", half of earnings repay, next advance in 30 min)" : (rec.advanceRejected ? " · advance refused (" + rec.advanceRejected + ")" : "")) + ". Wages halved 2 min.", 5200);
          return;
        }
        if (ok) {
          SFX.buy(); save(); refreshHUD(); openPanel(panel);
          var b = E.BUILDINGS[arg];
          if (b) burst(b.x, b.y - 30, 34, ["#ffd75e", "#8ee06a", "#fff3b0"], 200, 1.1);
          if (act === "hire") toast("👷 Worker hired! Training 55%→100% over 3 minutes.");
          if (arg === "double") toast("✖️2️⃣ <b>PRICES DOUBLED!</b> Now ×" + E.derived(s).doubleMul + " on every sale", 3600);
        } else { tone(180, 0.15, "square", 0.07); }
      });
    });
  }
  function closePanel() { panel = null; $("sheet").classList.add("hidden"); }
  $("btnCloseSheet").addEventListener("click", closePanel);
  $("sheet").addEventListener("click", function (e) { if (e.target === $("sheet")) closePanel(); });
  document.querySelectorAll("#dock button").forEach(function (b) {
    b.addEventListener("click", function () { audio(); SFX.pop(); openPanel(b.dataset.panel); });
  });

  /* ---------- input ---------- */
  var joy = $("joy"), knob = $("joyKnob"), joyId = null;
  function joyMove(e) {
    var r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy, d = Math.sqrt(dx * dx + dy * dy), max = r.width / 2 - 8;
    if (d > max) { dx = dx / d * max; dy = dy / d * max; d = max; }
    knob.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
    joyVec.x = dx / max; joyVec.y = dy / max;
    if (Math.abs(joyVec.x) < 0.12) joyVec.x = 0;
    if (Math.abs(joyVec.y) < 0.12) joyVec.y = 0;
  }
  joy.addEventListener("pointerdown", function (e) { joyId = e.pointerId; joy.setPointerCapture(joyId); joyMove(e); });
  joy.addEventListener("pointermove", function (e) { if (e.pointerId === joyId) joyMove(e); });
  function joyEnd(e) {
    if (e.pointerId !== joyId) return; joyId = null; joyVec.x = joyVec.y = 0;
    knob.style.transform = "translate(-50%,-50%)";
  }
  joy.addEventListener("pointerup", joyEnd); joy.addEventListener("pointercancel", joyEnd);

  var btnChop = $("btnChop");
  btnChop.addEventListener("pointerdown", function (e) { e.preventDefault(); audio(); chopHeld = true; doChop(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
    btnChop.addEventListener(ev, function () { chopHeld = false; });
  });
  function doChop() {
    if (mode !== "play" || panel) return;
    var events = [];
    var res = E.chop(s, events);
    handleEvents(events);
    if (!res) { /* swing at air */ }
    chopCd = 0.34;
    refreshHUD();
  }
  window.addEventListener("keydown", function (e) {
    keys[e.key.toLowerCase()] = true;
    if (e.key === " ") { e.preventDefault(); if (!chopHeld) { chopHeld = true; doChop(); } }
    if (e.key === "Escape") { if (panel) closePanel(); else if (mode === "play") pauseGame(); }
  });
  window.addEventListener("keyup", function (e) {
    keys[e.key.toLowerCase()] = false;
    if (e.key === " ") chopHeld = false;
  });

  /* ---------- flow ---------- */
  function startGame() {
    mode = "play";
    $("menu").classList.add("hidden"); $("pause").classList.add("hidden");
    $("hud").classList.remove("hidden");
    audio(); refreshHUD();
    if (loaded.offline > 0) {
      toast("🌙 While you were away your empire earned <b>" + fmt(loaded.offline) + "</b> (18% rate, wages paid, 2h cap).", 5000);
      loaded.offline = 0;
    } else if (s.stats.trees === 0) {
      toast("🌲 Welcome, boss! Follow the golden ring — walk to a tree and hold <b>CHOP</b>.", 4600);
    }
  }
  function pauseGame() {
    mode = "pause"; save();
    $("pauseStats").innerHTML = "🪙 " + fmt(s.coins) + " · lifetime " + fmt(s.earned) +
      "<br>🌲 " + s.stats.trees + " trees · 👷 " + s.workers.length + " workers · 🏆 quest " + Math.min(s.quest + 1, E.QUESTS.length) + "/" + E.QUESTS.length;
    $("pause").classList.remove("hidden");
  }
  $("btnPlay").addEventListener("click", startGame);
  $("btnHow").addEventListener("click", function () { openPanel("how"); });
  $("btnPause").addEventListener("click", pauseGame);
  $("btnResume").addEventListener("click", function () { mode = "play"; $("pause").classList.add("hidden"); });
  $("setSfx").value = Math.round(s.settings.sfx * 100);
  $("setAmb").value = Math.round(s.settings.amb * 100);
  $("setShake").checked = s.settings.shake;
  $("setSfx").addEventListener("input", function (e) {
    s.settings.sfx = e.target.value / 100; if (sfxGain) sfxGain.gain.value = s.settings.sfx; save();
  });
  $("setAmb").addEventListener("input", function (e) {
    s.settings.amb = e.target.value / 100; if (ambGain) ambGain.gain.value = s.settings.amb * 0.5; save();
  });
  $("setShake").addEventListener("change", function (e) { s.settings.shake = e.target.checked; save(); });
  $("btnMenu").addEventListener("click", function () {
    mode = "menu"; save();
    $("pause").classList.add("hidden"); $("hud").classList.add("hidden"); $("menu").classList.remove("hidden");
  });
  $("btnMute").addEventListener("click", function () { s.muted = !s.muted; save(); refreshHUD(); });
  $("btnSellMode").addEventListener("click", function () {
    if (!s.buildings.sawmill) { toast("🪚 Build the Sawmill first — then you can stockpile logs for planks."); return; }
    s.sellMode = s.sellMode === "stockpile" ? "raw" : "stockpile"; save(); refreshHUD();
    toast(s.sellMode === "stockpile" ? "🪵 Your logs now go to the sawmill stockpile at base." : "💰 Your logs now sell raw at base.", 2600);
  });
  $("btnReset").addEventListener("click", function () {
    if (confirm("Reset your whole Timber Empire? This cannot be undone.")) {
      localStorage.removeItem(E.SAVE_KEY);
      localStorage.removeItem(BACKUP_KEY);
      localStorage.removeItem(E.SAVE_KEY + "-offline-claim");
      if (WK) { try { WK.store.clear(); WK.claims.clear(); } catch (e) {} }
      s = E.newState(); cam.x = s.player.x; cam.y = s.player.y; save(); refreshHUD();
      toast("🌱 A fresh forest awaits.");
    }
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden) save(); });
  window.addEventListener("beforeunload", save);

  /* ---------- main loop ---------- */
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    if (mode === "play" && !panel) {
      var mx = joyVec.x, my = joyVec.y;
      if (keys["a"] || keys["arrowleft"]) mx -= 1;
      if (keys["d"] || keys["arrowright"]) mx += 1;
      if (keys["w"] || keys["arrowup"]) my -= 1;
      if (keys["s"] || keys["arrowdown"]) my += 1;
      var events = E.tick(s, dt, { mx: mx, my: my });
      handleEvents(events);
      chopCd -= dt; sawFxT -= dt;
      /* polish1 proximity auto-chop when standing by a tree */
      var autoTree = E.nearestTree(s, s.player.x, s.player.y, 130, false);
      if ((chopHeld || autoTree) && chopCd <= 0) doChop();
      if (s.player.moving) { stepT -= dt; if (stepT <= 0) { stepT = 0.34; SFX.step(); } }
      var sawD = Math.hypot(s.player.x - E.BUILDINGS.sawmill.x, s.player.y - E.BUILDINGS.sawmill.y);
      setSawHum(E.machineStatus(s).sawmill === "running" ? Math.max(0, 1 - sawD / 620) : 0);
      saveT += dt;
      if (saveT > 4) { saveT = 0; save(); refreshHUD(); }
      else if (events.length) refreshHUD();
    } else if (mode === "menu") {
      // slow scenic pan behind menu
      cam.x = W.baseX + Math.sin(ts / 9000) * 420;
      cam.y = W.baseY + Math.cos(ts / 11000) * 260;
      s.time = (s.time + dt / 240) % 1;
    }
    render(mode === "play" && !panel ? dt : 0.016);
  }
  refreshHUD();
  requestAnimationFrame(frame);

window.__saveNow=function(){try{save()}catch(e){}};/*save-guard*/
})();
