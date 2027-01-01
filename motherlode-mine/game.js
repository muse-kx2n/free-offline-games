/* Motherlode Mine — Deep Mining World: rendering, input, audio, UI.
   Simulation lives in engine.js (MotherlodeEngine). Marker: deep-mining-world-1 */
(function () {
  "use strict";
  var E = window.MotherlodeEngine;
  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  var W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
  }
  window.addEventListener("resize", resize); resize();

  /* ---------- save / load / migration / offline ---------- */
  var state = null, offlineMsg = null, migratedMsg = null;
  /* WK-05: save/load/offline-claim through the shared World Kit adapter
     (atomic raw store + claim ledger). Save key/format unchanged; if the
     worldkit scripts failed to load, fall back to the original path. */
  var WK = null;
  try { if (window.WorldKitMotherlode) WK = window.WorldKitMotherlode.attach(E); } catch (e) { WK = null; }
  function saveGame() {
    if (!state) return;
    if (WK) { try { WK.save(state); return; } catch (e) { WK = null; } }
    try {
      var json = E.serialize(state);
      var prev = localStorage.getItem(E.SAVE_KEY);
      if (prev && E.isValidSave(prev)) localStorage.setItem(E.SAVE_KEY + "-backup", prev);
      localStorage.setItem(E.SAVE_KEY, json);
    } catch (e) { /* storage full/blocked: keep playing */ }
  }
  function loadGame() {
    var wkLoaded = null;
    if (WK) { try { wkLoaded = WK.load(); } catch (e) { WK = null; } }
    if (wkLoaded && wkLoaded.state) {
      state = wkLoaded.state;
    } else if (!WK && (function () {
        var json = null;
        try { json = localStorage.getItem(E.SAVE_KEY); } catch (e) {}
        if (json && E.isValidSave(json)) {
          try { state = E.deserialize(json); return true; } catch (e) { /* fall through to backup */ }
        }
        var backup = null;
        try { backup = localStorage.getItem(E.SAVE_KEY + "-backup"); } catch (e) {}
        if (backup && E.isValidSave(backup)) {
          try { state = E.deserialize(backup); return true; } catch (e) { /* fresh mine below */ }
        }
        return false;
      })()) {
      /* legacy load done above */
    } else {
        var old = null;
        try { old = localStorage.getItem(E.OLD_SAVE_KEY); } catch (e) {}
        var migrated = old ? E.migrateOldSave(old) : null;
        if (migrated) {
          state = migrated;
          if (state.stats.migrated > 0)
            migratedMsg = "⛏️ Old mine stake converted: +$" + state.stats.migrated + " starting funds!";
        } else state = E.newState(20270101);
    }
    if (state.lastSeen) {
      var away = (Date.now() - state.lastSeen) / 1000;
      var claimKey = E.SAVE_KEY + "-offline-claim", existingClaim = null;
      try { existingClaim = JSON.parse(localStorage.getItem(claimKey) || "null"); } catch (e) {}
      var grantOffline;
      if (WK) {
        /* Shared claim ledger decides; a pre-WK legacy claim covering this
           lastSeen still blocks, so upgrading cannot double-pay. */
        var legacyBlocked = !!(existingClaim && existingClaim.for === state.lastSeen &&
                               Date.now() - (existingClaim.at || 0) < 60000);
        var wkClaim = legacyBlocked ? { granted: false, reason: "legacy-claim" }
                                    : WK.claimOffline(state.lastSeen);
        grantOffline = !!wkClaim.granted;
        state.offlineClaim = grantOffline
          ? { for: state.lastSeen, token: wkClaim.token || ("wk:" + state.lastSeen),
              at: wkClaim.claimedAt || Date.now(), cooldownUntil: Date.now() + 60000 }
          : existingClaim;
      } else {
        var decision = E.offlineClaimDecision(state.lastSeen, existingClaim, Date.now());
        if (decision.claim) { try { localStorage.setItem(claimKey, JSON.stringify(decision.claim)); } catch (e) {} }
        state.offlineClaim = decision.claim;
        grantOffline = !!decision.grant;
      }
      if (away > 300 && grantOffline) {
        var ob = E.offlineBreakdown(state, away);
        if (ob.amount > 0) {
          state.money += ob.amount; state.totalEarned += ob.amount;
          offlineMsg = "🌙 While you were away the crew earned $" + ob.amount +
            " (gross $" + ob.gross + " − wages/running $" + ob.wages + ", " +
            Math.round(ob.seconds / 60) + " min at 18% efficiency)";
        }
      }
    }
    saveGame(); // immediate save-on-load: offline grant cannot repeat
  }
  loadGame();

  /* ---------- audio ---------- */
  var AC = null, master = null, ambGain = null;
  function audio() {
    if (AC) { if (AC.state === "suspended") AC.resume(); return AC; }
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      var comp = AC.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 6;
      master = AC.createGain(); master.gain.value = state.settings.muted ? 0 : state.settings.sfx;
      master.connect(comp); comp.connect(AC.destination);
      ambGain = AC.createGain(); ambGain.gain.value = state.settings.amb * 0.5;
      ambGain.connect(master);
      startAmbience();
    } catch (e) { AC = null; }
    return AC;
  }
  function tone(freq, dur, type, vol, slideTo, dest) {
    if (!audio()) return;
    var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, filterFreq, type) {
    if (!audio()) return;
    var len = Math.max(1, Math.floor(AC.sampleRate * dur));
    var buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = AC.createBufferSource(); src.buffer = buf;
    var f = AC.createBiquadFilter(); f.type = type || "lowpass"; f.frequency.value = filterFreq || 800;
    var g = AC.createGain(); g.gain.value = vol || 0.2;
    src.connect(f); f.connect(g); g.connect(master); src.start();
  }
  var ambNodes = null;
  function startAmbience() {
    if (!AC || ambNodes) return;
    // cavern air: filtered noise loop + slow LFO; drips scheduled in tick
    var len = AC.sampleRate * 2, buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) { var w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
    var src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    var f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 320;
    var g = AC.createGain(); g.gain.value = 0.16;
    var lfo = AC.createOscillator(), lg = AC.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 0.06;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(f); f.connect(g); g.connect(ambGain);
    src.start(); lfo.start();
    ambNodes = { src: src };
  }
  var ORE_PITCH = { coal: 180, iron: 260, copper: 340, gold: 520, starmetal: 760, platinum: 640, moonstone: 880, voidcrystal: 1040 };
  function sfx(name, opt) {
    if (state.settings.muted) return;
    opt = opt || {};
    switch (name) {
      case "strike": noise(0.07, 0.25, 2400, "highpass"); tone(ORE_PITCH[opt.ore] || 240, 0.16, "triangle", 0.16, (ORE_PITCH[opt.ore] || 240) * 0.6); break;
      case "ore": tone(880, 0.12, "sine", 0.12, 1320); break;
      case "collect": { var cp = ORE_PITCH[opt.ore] || 440;
        tone(cp, 0.14, "sine", 0.16, cp * 1.9); tone(cp * 2, 0.1, "triangle", 0.08, cp * 2.6); break; }
      case "cutgem": tone(1320, 0.2, "sine", 0.12, 1980); break;
      case "talk": tone(520, 0.1, "triangle", 0.09, 660); break;
      case "coin": tone(1180, 0.1, "square", 0.07); setTimeout(function () { tone(1560, 0.16, "square", 0.07); }, 60); break;
      case "cart": noise(0.3, 0.12, 300); tone(70, 0.3, "sine", 0.12, 50); break;
      case "lift": tone(120, 0.5, "sawtooth", 0.05, 190); noise(0.4, 0.05, 600); break;
      case "prospect": tone(620, 0.2, "sine", 0.12, 930); break;
      case "vein": [660, 880, 1100].forEach(function (f, i) { setTimeout(function () { tone(f, 0.22, "triangle", 0.14); }, i * 90); }); break;
      case "mission": [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.3, "triangle", 0.16); }, i * 110); }); break;
      case "rumble": noise(1.2, 0.3, 140); tone(42, 1.2, "sine", 0.25, 30); break;
      case "crash": noise(0.5, 0.4, 500); tone(60, 0.5, "sine", 0.3, 35); break;
      case "repair": tone(440, 0.09, "square", 0.1); setTimeout(function () { tone(440, 0.09, "square", 0.1); }, 120); break;
      case "drip": tone(1400, 0.18, "sine", 0.035, 700); break;
      case "buy": tone(740, 0.12, "triangle", 0.14, 990); break;
      case "error": tone(160, 0.2, "square", 0.1, 110); break;
    }
  }
  function haptic(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} }

  /* ---------- input ---------- */
  var input = { x: 0, y: 0 };
  var keys = {};
  window.addEventListener("keydown", function (e) {
    keys[e.key.toLowerCase()] = true;
    if (e.key === " " || e.key.toLowerCase() === "e") { e.preventDefault(); pressAction(); }
  });
  window.addEventListener("keyup", function (e) { keys[e.key.toLowerCase()] = false; });
  function keyInput() {
    var x = 0, y = 0;
    if (keys["a"] || keys["arrowleft"]) x -= 1;
    if (keys["d"] || keys["arrowright"]) x += 1;
    if (keys["w"] || keys["arrowup"]) y -= 1;
    if (keys["s"] || keys["arrowdown"]) y += 1;
    return { x: x, y: y };
  }
  var joy = document.getElementById("joy"), knob = document.getElementById("joyKnob");
  var joyActive = false;
  function joyMove(e) {
    var r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy;
    var len = Math.sqrt(dx * dx + dy * dy), max = r.width / 2 - 8;
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    knob.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
    input.x = Math.abs(dx) < 8 ? 0 : dx / max;
    input.y = Math.abs(dy) < 10 ? 0 : dy / max;
  }
  joy.addEventListener("pointerdown", function (e) { joyActive = true; joy.setPointerCapture(e.pointerId); joyMove(e); });
  joy.addEventListener("pointermove", function (e) { if (joyActive) joyMove(e); });
  function joyEnd() { joyActive = false; input.x = 0; input.y = 0; knob.style.transform = "translate(-50%,-50%)"; }
  joy.addEventListener("pointerup", joyEnd); joy.addEventListener("pointercancel", joyEnd);

  var actionHeld = false, actionTimer = 0;
  var btnAction = document.getElementById("btnAction");
  function pressAction() {
    if (!playing || paused || openPanel) return;
    audio();
    var events = [];
    E.doAction(state, events);
    handleEvents(events);
    refreshHUD();
  }
  btnAction.addEventListener("pointerdown", function (e) { e.preventDefault(); actionHeld = true; pressAction(); });
  window.addEventListener("pointerup", function () { actionHeld = false; });
  btnAction.addEventListener("pointerleave", function () { actionHeld = false; });

  /* ---------- particles / floaters / toast ---------- */
  var particles = [], floaters = [], shake = 0;
  function burst(x, y, color, n, speed, life, grav) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 0.7) * (speed || 140);
      particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
                       life: (life || 0.7) * (0.5 + Math.random()), t: 0, color: color,
                       size: 2 + Math.random() * 4, grav: grav === undefined ? 420 : grav });
    }
    if (particles.length > 420) particles.splice(0, particles.length - 420);
  }
  function dust(x, y, n) {
    for (var i = 0; i < (n || 5); i++) {
      particles.push({ x: x + (Math.random() - 0.5) * 34, y: y - Math.random() * 8,
        vx: (Math.random() - 0.5) * 55, vy: -18 - Math.random() * 42,
        life: 0.55 + Math.random() * 0.5, t: 0, color: "rgba(196,170,130,.55)",
        size: 3 + Math.random() * 5, grav: -30 });
    }
  }
  function magnetPop(x, y, color) {
    for (var i = 0; i < 4; i++) {
      particles.push({ x: x + (Math.random() - 0.5) * 26, y: y - 14 - Math.random() * 22,
        vx: (Math.random() - 0.5) * 130, vy: -70 - Math.random() * 80,
        life: 0.5, t: 0, color: color, size: 2.5 + Math.random() * 3.5, grav: 0, home: true });
    }
  }
  var lastCollectSfx = 0;
  function floater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, color: color || "#ffd75e", t: 0 });
    if (floaters.length > 24) floaters.shift();
  }
  var toastEl = document.getElementById("toast"), toastT = null;
  function toast(msg, ms) {
    toastEl.textContent = msg; toastEl.style.opacity = "1";
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.style.opacity = "0"; }, ms || 2800);
  }
  function floorY(id) { return E.floorById(id).y; }
  function handleEvents(events) {
    events.forEach(function (ev) {
      switch (ev.type) {
        case "strike":
          sfx("strike", { ore: ev.ore }); haptic(ev.rich ? 28 : 12);
          burst(ev.x, floorY(ev.floor) - 46, E.ORES[ev.ore].glow, ev.rich ? 16 : 7, 170, 0.55);
          dust(ev.x, floorY(ev.floor) - 4, ev.rich ? 9 : 5);
          if (ev.rich && state.settings.shake) shake = Math.max(shake, 3.5);
          if (ev.worn) toast("🪨 Pick is dull! Repair at the anvil on the surface.");
          break;
        case "worker-strike":
          if (Math.abs(ev.x - state.player.x) < 520 && ev.floor === state.player.floor)
            burst(ev.x, floorY(ev.floor) - 46, E.ORES[ev.ore].glow, 4, 110, 0.4);
          break;
        case "ore": sfx("ore"); floater(ev.x, floorY(ev.floor) - 96, "+" + ev.n + " " + E.ORES[ev.ore].name, E.ORES[ev.ore].glow); break;
        case "collect": {
          var cy = floorY(ev.floor);
          magnetPop(ev.x, cy, E.ORES[ev.ore].glow);
          floater(state.player.x, state.player.y - 104, "+" + ev.n + " " + E.ORES[ev.ore].name, E.ORES[ev.ore].glow);
          if (state.time - lastCollectSfx > 0.07) { lastCollectSfx = state.time; sfx("collect", { ore: ev.ore }); }
          haptic(E.ORES[ev.ore].price >= 260 ? 20 : 8);
          break; }
        case "machine": {
          sfx("talk");
          var mm = E.MACHINES[ev.machine];
          toast(mm.icon + " " + mm.name + ": " + ev.stall + " · " + mm.rate + "/s · $" + mm.opex.toFixed(2) + "/s · ×" + mm.mult + " raw", 3200);
          renderPanel("build"); sheet.classList.remove("hidden");
          break; }
        case "board": sfx("talk"); renderPanel("missions"); sheet.classList.remove("hidden"); break;
        case "crew-talk": {
          sfx("talk"); haptic(10);
          var lines = { miner: "Veins are singing today, boss!", hauler: "Carts loaded, piles cleared!",
                        operator: "Machines humming — keep the feed coming." };
          toast("👋 " + ev.name + " (" + ev.status + "): “" + (lines[ev.role] || "At your service!") + "”", 3000);
          break; }
        case "cutgem": sfx("cutgem"); floater(ev.x, ev.y - 130, "💎 cut " + E.ORES[ev.ore].name + "!", E.ORES[ev.ore].glow); break;
        case "refined": floater(ev.x, ev.y - 130, "✨ refined!", "#eef6ff"); break;
        case "earn": sfx("coin"); floater(ev.x || state.player.x, (ev.y || state.player.y) - 110, ev.label); break;
        case "vein": sfx("vein"); toast("✨ Vein discovered! Your miners can work it now."); break;
        case "prospect": sfx("prospect"); toast(ev.n > 0 ? "🔍 " + ev.n + " vein(s) revealed nearby!" : "🔍 Nothing here — try deeper or further along."); break;
        case "bag-full": toast("🎒 Pack full! Ore spilled into a pile — load the cart."); break;
        case "deposit": sfx("cart"); toast("🛒 Loaded " + ev.n + " ore into the cart."); break;
        case "cart-send": sfx("cart"); break;
        case "cart-arrive": sfx("cart"); floater(ev.x, ev.y - 120, "🛒 +" + ev.n + " ore to yard", "#4fd8c4"); break;
        case "lift-call": case "lift-ride": sfx("lift"); break;
        case "mission":
          sfx("mission"); haptic(60);
          toast("🏆 Mission complete: " + ev.name + " (+$" + ev.reward + ")", 3600);
          burst(state.player.x, state.player.y - 80, "#ffd75e", 42, 240, 1.1);
          passportSubmit(ev);
          break;
        case "cavein-warn": sfx("rumble"); if (state.player.floor === ev.floor) toast("⚠️ Cave-in coming — move away from the dust!"); break;
        case "cavein-fall": sfx("crash"); if (state.settings.shake) shake = Math.max(shake, 9); break;
        case "cavein-hit": haptic(120); toast("💥 Knocked back by falling rock! (Gold in the rubble…)"); break;
        case "repair": sfx("repair"); toast("🔨 Pick repaired for $" + ev.cost + "."); break;
        case "too-hard": sfx("error"); toast("🪨 " + E.ORES[ev.ore].name + " is too hard — upgrade your pickaxe."); break;
        case "nothing-to-sell": toast("Nothing to sell yet — mine some ore first."); break;
        case "cant-afford": sfx("error"); toast("Not enough coins."); break;
        case "worker-recover": toast("🧭 " + ev.name + " got unstuck and is back to work."); break;
        case "ingot": floater(ev.x, ev.y - 130, "🔥 ingots!", "#ffb14d"); break;
      }
    });
  }
  function passportSubmit(ev) {
    try {
      if (window.ArcadePassport && ArcadePassport.submitResult) {
        ArcadePassport.submitResult({ game: "motherlode-mine", score: Math.floor(state.totalEarned),
          medal: state.mission >= E.MISSIONS.length ? "gold" : state.mission >= 8 ? "silver" : state.mission >= 4 ? "bronze" : null,
          completed: state.mission >= E.MISSIONS.length });
      }
    } catch (e) { /* passport optional */ }
  }

  /* ---------- HUD ---------- */
  var el = {};
  ["coins", "backpack", "stock", "quest", "depth", "hint", "btnSellMode"].forEach(function (id) {
    el[id] = document.getElementById(id);
  });
  function fmt(n) {
    n = Math.floor(n);
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e4) return "$" + (n / 1e3).toFixed(1) + "k";
    return "$" + n.toLocaleString("en-US");
  }
  var SELL_MODES = [["best", "💰 Best price"], ["premium", "💰 Premium"], ["raw", "💰 Sell raw"], ["crushed", "💰 Sell crushed"], ["ingots", "💰 Sell ingots"]];
  function refreshHUD() {
    var d = E.derived(state), p = state.player;
    el.coins.textContent = "🪙 " + fmt(state.money);
    el.backpack.textContent = "🎒 " + E.bagCount(p.bag) + "/" + d.bagCap + " · " + d.weightKg + "kg" +
      (d.speedMult < 0.92 ? " 🐢" : "");
    el.stock.textContent = "🪨 " + E.bagCount(state.stockpile) + " · 🧱 " + E.bagCount(state.crushed) +
      " · 🔥 " + E.bagCount(state.ingots) + " · ✨ " + E.bagCount(state.refined || {}) +
      " 💎 " + E.bagCount(state.cutgems || {}) + " 🔍 " + E.bagCount(state.assayed || {});
    var mode = SELL_MODES.filter(function (m) { return m[0] === state.sellMode; })[0] || SELL_MODES[0];
    el.btnSellMode.textContent = mode[1];
    var m = E.MISSIONS[state.mission];
    if (m) {
      var cur = E.missionMetric(state, m.metric);
      var pct = Math.min(100, Math.floor(cur / m.target * 100));
      el.quest.innerHTML = "🏆 <b>" + m.name + "</b> — " + m.text +
        " (" + Math.min(cur, m.target).toLocaleString() + "/" + m.target.toLocaleString() + ")" +
        "<div class='bar'><i style='width:" + pct + "%'></i></div>";
    } else el.quest.innerHTML = "👑 <b>Motherlode Restored</b> — the mine is yours.";
    var zone = E.floorById(p.floor).zone;
    el.depth.innerHTML = "<b>" + E.ZONES[zone].name + "</b><br>" + E.ZONES[zone].depth + " m" +
      (state.resting ? "<br>😴 crew resting — Crew → Emergency sell!" : "") +
        (state.bailoutDebt > 0 ? "<br>🏦 bail-out debt $" + Math.round(state.bailoutDebt) : "");
    var act = E.contextAction(state);
    var parts = act.label.split(" ");
    btnAction.innerHTML = parts[0] + "<span>" + parts.slice(1).join(" ") + "</span>";
    var hint = E.tutorialHint(state);
    el.hint.textContent = hint.text;
    el.hint.classList.remove("hidden");
  }
  el.btnSellMode.addEventListener("click", function () {
    var i = SELL_MODES.findIndex(function (m) { return m[0] === state.sellMode; });
    state.sellMode = SELL_MODES[(i + 1) % SELL_MODES.length][0];
    refreshHUD();
    toast("Sell mode: " + state.sellMode + " (prices ×" + E.derived(state).priceMult.toFixed(2) + ")");
  });

  /* ---------- panels ---------- */
  var sheet = document.getElementById("sheet"), sheetTitle = document.getElementById("sheetTitle"),
      sheetBody = document.getElementById("sheetBody"), openPanel = null;
  function row(icon, name, lvl, desc, btnLabel, disabled, onclick, btnClass) {
    var div = document.createElement("div"); div.className = "row";
    div.innerHTML = "<div class='ic'>" + icon + "</div><div class='grow'><div class='name'>" + name +
      "</div>" + (lvl ? "<div class='lvl'>" + lvl + "</div>" : "") +
      "<div class='desc'>" + desc + "</div></div>";
    var b = document.createElement("button");
    b.className = "buy" + (btnClass ? " " + btnClass : "");
    b.innerHTML = btnLabel; b.disabled = !!disabled;
    b.addEventListener("click", function () { onclick(); });
    div.appendChild(b);
    return div;
  }
  function note(html) {
    var div = document.createElement("div"); div.className = "note"; div.innerHTML = html; return div;
  }
  function afterBuy(msg) { sfx("buy"); haptic(25); if (msg) toast(msg); refreshHUD(); renderPanel(openPanel); saveGame(); }
  function renderPanel(name) {
    openPanel = name;
    sheetBody.innerHTML = "";
    var d = E.derived(state);
    if (name === "build") {
      sheetTitle.textContent = "🏗️ Build";
      Object.keys(E.BUILDS).forEach(function (key) {
        var b = E.BUILDS[key], built = state.builds[key];
        sheetBody.appendChild(row(b.icon, b.name, built ? "BUILT" : "", b.desc,
          built ? "✓ Built" : fmt(b.cost), built || state.money < b.cost,
          function () { if (E.build(state, key)) afterBuy(b.icon + " " + b.name + " built!"); },
          built ? "max" : ""));
      });
      var ms = E.machineStatus(state);
      sheetBody.appendChild(note(E.MACHINE_IDS.map(function (id) {
        var m = E.MACHINES[id];
        return m.icon + " " + m.name + ": <b>" + ms[id] + "</b> (" + m.rate + "/s, $" + m.opex.toFixed(2) + "/s, ×" + m.mult + " raw)";
      }).join("<br>") + "<br>" +
        (ms.staffed ? "Operator on duty ⚙️ (full rate)" : "No operator — machines crawl at 30%") +
        ". Processed value is capped at ×1.8 raw; tiers never stack."));
    } else if (name === "upgrades") {
      sheetTitle.textContent = "⬆️ Upgrades";
      Object.keys(E.UPGRADES).forEach(function (key) {
        var u = E.UPGRADES[key], lvl = state.upgrades[key], cost = E.upgradeCost(state, key);
        var tierName = u.tiers ? " · " + u.tiers[lvl] : "";
        sheetBody.appendChild(row(u.icon, u.name, "LEVEL " + lvl + "/" + u.max + tierName, u.desc,
          cost === null ? "MAX" : fmt(cost), cost === null || state.money < cost,
          function () { if (E.buyUpgrade(state, key)) afterBuy(u.icon + " " + u.name + " upgraded!"); },
          cost === null ? "max" : ""));
      });
      sheetBody.appendChild(note("Pick wear: <b>" + state.player.pickWear + "/" + d.pickDurability +
        "</b> — repair at the surface anvil. Pack " + d.bagCap + " · cart " + d.cartCap +
        " · yard " + d.storeCap + " · crew beds " + d.crewCap));
    } else if (name === "crew") {
      sheetTitle.textContent = "👷 Crew (" + state.workers.length + "/" + d.crewCap + ")";
      E.ROLE_IDS.forEach(function (role) {
        var r = E.ROLES[role], cost = E.hireCost(state, role);
        var n = state.workers.filter(function (w) { return w.role === role; }).length;
        sheetBody.appendChild(row(r.icon, r.name + " ×" + n, "WAGE $" + r.wage + "/min",
          r.desc, "Hire " + fmt(cost),
          state.money < cost || state.workers.length >= d.crewCap,
          function () { if (E.hire(state, role)) afterBuy(r.icon + " " + r.name + " hired!"); }));
      });
      sheetBody.appendChild(note("Wages total <b>" + fmt(E.wagePerMin(state)) + "/min</b>" +
        (state.throttleT > 0 ? " (throttled half, " + Math.ceil(state.throttleT) + "s)" : "") + ". " +
        "Empty treasury = crew rests — recover in one tap below. New hires train 55%→100% over 3 min. Miners only work <b>discovered</b> veins — prospect for them!"));
      if (state.resting || state.money < 100) {
        var bs = E.bailoutStatus(state);
        var sellable = E.bagCount(state.stockpile) + E.bagCount(state.crushed) + E.bagCount(state.ingots)
          + E.bagCount(state.refined || {}) + E.bagCount(state.cutgems || {}) + E.bagCount(state.assayed || {})
          + (state.pickups || []).length
          + E.bagCount(state.player.bag) + state.piles.length
          + Object.values(state.carts).reduce(function (a, c) { return a + E.bagCount(c.cargo); }, 0);
        var advNote = bs.eligible
          ? "Town advance up to $" + bs.cap + " (one loan at a time, 30-min cooldown) tops treasury to $" + bs.target + "; wages halve for 2 min."
          : (bs.reason === "debt-outstanding"
              ? "⛔ No new advance while bail-out debt $" + Math.round(bs.debt) + " is outstanding — half of earnings repay it."
              : "⛔ Advance on cooldown: " + Math.ceil(bs.cooldownLeft / 60) + " min left (one per 30 min).");
        sheetBody.appendChild(row("🆘", "Emergency sell / bail-out", "ONE TAP",
          "Sell all stored ore/crushed/ingots/piles/cart cargo now. " + advNote,
          "RECOVER", !bs.eligible && sellable <= 0, function () {
            var rec = E.emergencySell(state, []);
            saveGame(); renderPanel("crew");
            toast("🆘 Recovered! Sold $" + rec.proceeds + (rec.advance ? " + advance $" + rec.advance + " (debt $" + rec.debt + ", next advance in 30 min)" : (rec.advanceRejected ? " · advance refused (" + rec.advanceRejected + ")" : "")) + ".");
          }));
      }
      state.workers.forEach(function (w) {
        sheetBody.appendChild(row(E.ROLES[w.role].icon, w.name + " · " + E.ROLES[w.role].name,
          E.workerStatus(w).toUpperCase(),
          E.ZONES[E.floorById(w.floor).zone].name + " · carrying " + E.bagCount(w.bag) + " ore" +
          (E.workerEfficiency(w) < 1 ? " · 🎓 training " + Math.round(E.workerEfficiency(w) * 100) + "%" : ""),
          "—", true, function () {}));
      });
      var ledger = state.ledger.slice(-8).reverse().map(function (l) {
        return (l.delta >= 0 ? "+" : "−") + "$" + Math.abs(Math.round(l.delta)) + " " + l.reason;
      }).join("<br>");
      if (ledger) sheetBody.appendChild(note("<b>Ledger</b><br>" + ledger));
    } else if (name === "missions") {
      sheetTitle.textContent = "🏆 Restoration Missions";
      E.MISSIONS.forEach(function (m, i) {
        var done = state.claimedMissions.indexOf(m.id) >= 0;
        var cur = E.missionMetric(state, m.metric);
        var div = row(done ? "✅" : (i === state.mission ? "🎯" : "🔒"), m.name,
          done ? "COMPLETE" : Math.min(cur, m.target).toLocaleString() + "/" + m.target.toLocaleString(),
          m.text + " · reward " + fmt(m.reward), done ? "✓" : fmt(m.reward), true, function () {},
          done ? "max" : "");
        if (done) div.classList.add("questRow", "done");
        sheetBody.appendChild(div);
      });
    } else if (name === "addons") {
      sheetTitle.textContent = "🎁 Add-ons (earned coins only)";
      Object.keys(E.ADDONS).forEach(function (key) {
        var a = E.ADDONS[key], lvl = state.addons[key], cost = E.addonCost(state, key);
        sheetBody.appendChild(row(a.icon, a.name, "LEVEL " + lvl + "/" + a.max, a.desc,
          cost === null ? "MAX" : fmt(cost), cost === null || state.money < cost,
          function () { if (E.buyAddon(state, key)) afterBuy(a.icon + " " + a.name + "!"); },
          cost === null ? "max" : ""));
      });
      sheetBody.appendChild(note("Sale prices currently <b>×" + d.priceMult.toFixed(2) + "</b>" +
        (d.priceMultCapped ? " (raw ×" + d.priceMultRaw.toFixed(2) + " — <b>hard-capped ×" + d.priceMultCap + "</b>)" : " (cap ×" + d.priceMultCap + ")") +
        " — contracts affect prices only, never yields, rates or wages."));
    }
  }
  document.querySelectorAll("#dock button").forEach(function (b) {
    b.addEventListener("click", function () {
      audio();
      renderPanel(b.getAttribute("data-panel"));
      sheet.classList.remove("hidden");
    });
  });
  document.getElementById("btnCloseSheet").addEventListener("click", function () {
    sheet.classList.add("hidden"); openPanel = null;
  });
  sheet.addEventListener("click", function (e) {
    if (e.target === sheet) { sheet.classList.add("hidden"); openPanel = null; }
  });

  /* ---------- rendering ---------- */
  var cam = { x: 1000, y: 260 };
  var ZONE_ROCK = ["#2a3049", "#33302e", "#3a2c26", "#241d33", "#1c1430"];
  var ZONE_WALL = ["#1b2036", "#262220", "#2c2019", "#171226", "#100a20"];
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function label(text, x, y, color, size) {
    ctx.font = "800 " + (size || 13) + "px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(5,6,16,.75)";
    var w = ctx.measureText(text).width + 14;
    rr(x - w / 2, y - 14, w, 21, 8); ctx.fill();
    ctx.fillStyle = color || "#f3ead2";
    ctx.fillText(text, x, y + 1);
  }
  function drawPerson(x, y, face, coat, swingT, moving, lampOn) {
    // y = feet. ~54px tall miner with helmet lamp + pick.
    var bob = moving ? Math.abs(Math.sin(state.time * 11 + x * 0.05)) * 3 : Math.sin(state.time * 2 + x) * 0.8;
    var hipY = y - 24 - bob, shY = y - 42 - bob;
    ctx.strokeStyle = "#20242e"; ctx.lineWidth = 7; ctx.lineCap = "round";
    var step = moving ? Math.sin(state.time * 11 + x * 0.05) * 9 : 3;
    ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(x + step, y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(x - step, y); ctx.stroke();
    ctx.strokeStyle = coat; ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(x, hipY); ctx.lineTo(x, shY); ctx.stroke();
    // arm + pick (swing arc when swingT>0)
    var swing = swingT > 0 ? Math.sin((0.42 - swingT) / 0.42 * Math.PI) : 0;
    var handX = x + face * (12 + swing * 16), handY = shY + 8 - swing * 20;
    ctx.strokeStyle = coat; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x, shY + 3); ctx.lineTo(handX, handY); ctx.stroke();
    ctx.strokeStyle = "#8a5a2b"; ctx.lineWidth = 4;
    var pickA = face * (0.7 - swing * 1.5);
    ctx.beginPath(); ctx.moveTo(handX, handY);
    ctx.lineTo(handX + Math.sin(pickA) * 26, handY - Math.cos(pickA) * 26); ctx.stroke();
    ctx.strokeStyle = "#c8ccd6"; ctx.lineWidth = 4;
    var tipX = handX + Math.sin(pickA) * 26, tipY = handY - Math.cos(pickA) * 26;
    ctx.beginPath(); ctx.moveTo(tipX - 12, tipY - 4); ctx.quadraticCurveTo(tipX, tipY - 12, tipX + 13, tipY + 2); ctx.stroke();
    // head + helmet
    ctx.fillStyle = "#e8b98a";
    ctx.beginPath(); ctx.arc(x, shY - 9, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f2b01e";
    ctx.beginPath(); ctx.arc(x, shY - 11, 10.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 12, shY - 12, 24, 3.5);
    if (lampOn) {
      ctx.fillStyle = "#fff3b0";
      ctx.beginPath(); ctx.arc(x + face * 8, shY - 13, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    // shadow
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.beginPath(); ctx.ellipse(x, y + 3, 17, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  function drawBuilding(x, y, w, h, wall, roof, sign) {
    ctx.fillStyle = wall; ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.moveTo(x - w / 2 - 10, y - h); ctx.lineTo(x, y - h - 30); ctx.lineTo(x + w / 2 + 10, y - h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,214,110,.9)";
    ctx.fillRect(x - w / 4 - 9, y - h + 22, 18, 20); ctx.fillRect(x + w / 4 - 9, y - h + 22, 18, 20);
    ctx.fillStyle = "#241a10"; ctx.fillRect(x - 13, y - 44, 26, 44);
    if (sign) label(sign, x, y - h - 42, "#ffd75e", 13);
  }
  var MACHINE_ART = {
    crusher:   { body: "#4a4f5e", accent: "#6b7285" },
    smelter:   { body: "#5e3a2e", accent: "#ffb14d" },
    assayer:   { body: "#3e4a3a", accent: "#9fe870" },
    refinery:  { body: "#2e4a5e", accent: "#bfe9ff" },
    gemcutter: { body: "#4a2e5e", accent: "#e879ff" }
  };
  function drawMachine(x, y, kind, built, stall) {
    var m = E.MACHINES[kind], art = MACHINE_ART[kind] || MACHINE_ART.crusher;
    if (!built) {
      ctx.strokeStyle = "rgba(212,175,55,.55)"; ctx.setLineDash([7, 7]); ctx.lineWidth = 2;
      ctx.strokeRect(x - 56, y - 82, 112, 82); ctx.setLineDash([]);
      label(m.icon + " " + m.name + " plot", x, y - 96, "#cbbd8f", 12);
      return;
    }
    var running = stall === "running" || stall === "running-slow";
    ctx.fillStyle = art.body;
    rr(x - 56, y - 88, 112, 88, 10); ctx.fill();
    ctx.fillStyle = "#2b2f3a"; ctx.fillRect(x - 42, y - 122, 30, 38); // hopper/chimney
    if (kind === "smelter" || kind === "refinery") {
      var flick = 0.7 + Math.sin(state.time * 13 + x) * 0.3;
      var g = ctx.createRadialGradient(x, y - 40, 4, x, y - 40, 54);
      var glowCol = kind === "smelter" ? "255,170,60" : "140,220,255";
      g.addColorStop(0, "rgba(" + glowCol + "," + (running ? 0.85 * flick : 0.25) + ")");
      g.addColorStop(1, "rgba(" + glowCol + ",0)");
      ctx.fillStyle = g; ctx.fillRect(x - 56, y - 96, 112, 96);
      ctx.fillStyle = running ? art.accent : "#5a4a3a";
      rr(x - 28, y - 56, 56, 32, 8); ctx.fill();
      if (running && Math.random() < 0.25)
        particles.push({ x: x - 27, y: y - 126, vx: 8 + Math.random() * 14, vy: -46 - Math.random() * 30,
                         life: 1.6, t: 0, color: "rgba(200,200,215,.5)", size: 5 + Math.random() * 6, grav: -26 });
    } else if (kind === "crusher") {
      ctx.fillStyle = art.accent;
      ctx.save(); ctx.translate(x, y - 42); ctx.rotate(running ? state.time * 2.4 : 0.4);
      for (var i = 0; i < 6; i++) { ctx.rotate(Math.PI / 3); ctx.fillRect(-6, -28, 12, 28); }
      ctx.restore();
      ctx.fillStyle = "#2b2f3a"; ctx.beginPath(); ctx.arc(x, y - 42, 11, 0, Math.PI * 2); ctx.fill();
    } else if (kind === "gemcutter") {
      var pulse = running ? 0.75 + Math.sin(state.time * 6) * 0.25 : 0.35;
      ctx.save(); ctx.translate(x, y - 46); ctx.rotate(Math.PI / 4);
      ctx.globalAlpha = pulse; ctx.fillStyle = art.accent;
      ctx.fillRect(-17, -17, 34, 34);
      ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.fillRect(-6, -6, 12, 12);
      ctx.restore();
      if (running && Math.random() < 0.3)
        particles.push({ x: x + (Math.random() - 0.5) * 50, y: y - 70, vx: 0, vy: -26,
                         life: 0.7, t: 0, color: art.accent, size: 2.5, grav: -40 });
    } else { // assayer: balance beam + lens
      ctx.strokeStyle = art.accent; ctx.lineWidth = 4;
      var tilt = running ? Math.sin(state.time * 2.2) * 0.16 : 0;
      ctx.beginPath(); ctx.moveTo(x, y - 78); ctx.lineTo(x, y - 26); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 34, y - 72 + tilt * 60); ctx.lineTo(x + 34, y - 72 - tilt * 60); ctx.stroke();
      ctx.fillStyle = "#ffd75e";
      ctx.beginPath(); ctx.arc(x - 34, y - 62 + tilt * 60, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 34, y - 62 - tilt * 60, 8, 0, Math.PI * 2); ctx.fill();
    }
    label(m.icon + " " + m.name + (running ? "" : " \u00b7 " + stall),
          x, y - 136, running ? "#9fe870" : "#ffb14d", 12);
  }
  function draw() {
    var p = state.player, d = E.derived(state);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    // camera follow with lead + shake
    var tx = p.x + p.face * 60, ty = p.y - 60;
    cam.x += (tx - cam.x) * 0.08; cam.y += (ty - cam.y) * 0.08;
    var scale = W<700 ? Math.max(0.95, Math.min(1.2, W/430)) : Math.max(0.8, Math.min(1.05, W / 760)); /* polish1 */
    var shx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    var shy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    shake = Math.max(0, shake - 0.5);
    function SX(x) { return (x - cam.x) * scale + W / 2 + shx; }
    function SY(y) { return (y - cam.y) * scale + H / 2 + shy; }
    var viewL = cam.x - W / 2 / scale - 80, viewR = cam.x + W / 2 / scale + 80;
    var viewT = cam.y - H / 2 / scale - 80, viewB = cam.y + H / 2 / scale + 80;

    // sky (surface) with day cycle
    var day = 0.5 + 0.5 * Math.sin((state.dayT - 0.25) * Math.PI * 2);
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, day > 0.5 ? "#7fb2e8" : "#141a38");
    sky.addColorStop(0.55, day > 0.5 ? "#cfe5f7" : "#232a52");
    sky.addColorStop(1, "#0d1020");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    if (viewT < 300) {
      // stars / sun / moon / hills
      ctx.fillStyle = "rgba(255,255,255," + (0.75 * (1 - day)) + ")";
      for (var si = 0; si < 70; si++) {
        var sx = (si * 173.3) % W, sy = (si * 97.7) % (H * 0.45);
        ctx.fillRect(sx, sy, 2, 2);
      }
      var sunX = W * (0.15 + state.dayT * 0.7), sunY = H * 0.34 - Math.sin(state.dayT * Math.PI) * H * 0.24;
      ctx.fillStyle = day > 0.35 ? "#ffd94d" : "#e8ecf7";
      ctx.beginPath(); ctx.arc(sunX, Math.max(46, sunY), day > 0.35 ? 26 : 19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(38,52,84,.85)";
      ctx.beginPath(); ctx.moveTo(0, SY(260));
      for (var hx = 0; hx <= W; hx += 60) ctx.lineTo(hx, SY(260) - 70 - Math.sin((hx + cam.x * 0.3) * 0.008) * 46);
      ctx.lineTo(W, SY(260)); ctx.closePath(); ctx.fill();
    }
    // underground rock body
    if (viewB > 260) {
      E.FLOORS.forEach(function (f) {
        if (f.zone === 0) return;
        var top = f.y - 210, bot = f.y + 70;
        if (bot < viewT || top > viewB) return;
        ctx.fillStyle = ZONE_WALL[f.zone];
        ctx.fillRect(SX(120), SY(top), (2480 - 120) * scale, (bot - top) * scale);
        if (window.MidnightArt) MidnightArt.texture(ctx, "stone", SX(120), SY(top), (2480 - 120) * scale, (bot - top) * scale, 0.42);
        // strata lines
        ctx.strokeStyle = "rgba(255,255,255,.045)"; ctx.lineWidth = 7;
        for (var ly = top + 34; ly < bot; ly += 44) {
          ctx.beginPath(); ctx.moveTo(SX(120), SY(ly));
          for (var lx = 120; lx <= 2480; lx += 160) ctx.lineTo(SX(lx), SY(ly + Math.sin(lx * 0.01 + f.zone) * 7));
          ctx.stroke();
        }
        // gallery air space + timber supports
        ctx.fillStyle = "rgba(10,10,18,.55)";
        ctx.fillRect(SX(f.x0), SY(f.y - 150), (f.x1 - f.x0) * scale, 150 * scale);
        ctx.fillStyle = "#5d4023";
        for (var bx = f.x0 + 130; bx < f.x1; bx += 330) {
          if (bx < viewL || bx > viewR) continue;
          ctx.fillRect(SX(bx) - 6 * scale, SY(f.y - 148), 12 * scale, 148 * scale);
          ctx.fillRect(SX(bx) - 34 * scale, SY(f.y - 152), 68 * scale, 11 * scale);
        }
        // zone sign
        if (f.id === "z1a" || f.id === "z2a" || f.id === "z3a" || f.id === "z4a")
          label("⛏️ " + E.ZONES[f.zone].name + " · " + E.ZONES[f.zone].depth + "m", SX(980), SY(f.y - 168), "#ffd75e", 14);
      });
    }
    // shaft
    ctx.fillStyle = "rgba(8,8,16,.8)";
    ctx.fillRect(SX(E.WORLD.shaftX - 52), SY(150), 104 * scale, (2900 - 150) * scale);
    ctx.strokeStyle = "#6e5636"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(SX(E.WORLD.shaftX - 52), SY(150)); ctx.lineTo(SX(E.WORLD.shaftX - 52), SY(2900)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(SX(E.WORLD.shaftX + 52), SY(150)); ctx.lineTo(SX(E.WORLD.shaftX + 52), SY(2900)); ctx.stroke();
    // lift cage + cable
    var liftY = state.lift.y;
    ctx.strokeStyle = "rgba(220,220,235,.6)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(SX(E.WORLD.shaftX), SY(120)); ctx.lineTo(SX(E.WORLD.shaftX), SY(liftY - 118)); ctx.stroke();
    ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 4;
    ctx.strokeRect(SX(E.WORLD.shaftX - 46), SY(liftY - 118), 92 * scale, 118 * scale);
    ctx.fillStyle = "#3d3423"; ctx.fillRect(SX(E.WORLD.shaftX - 46), SY(liftY - 8), 92 * scale, 8 * scale);
    label("🛗 Lift", SX(E.WORLD.shaftX), SY(liftY - 132), "#ffd75e", 12);
    // headframe
    ctx.strokeStyle = "#5d4023"; ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(SX(E.WORLD.shaftX - 90), SY(260)); ctx.lineTo(SX(E.WORLD.shaftX), SY(96));
    ctx.lineTo(SX(E.WORLD.shaftX + 90), SY(260)); ctx.stroke();
    ctx.fillStyle = "#c9a227"; ctx.beginPath(); ctx.arc(SX(E.WORLD.shaftX), SY(96), 13 * scale, 0, Math.PI * 2); ctx.fill();
    // ladders
    E.LADDERS.forEach(function (l) {
      var ya = E.floorById(l.a).y, yb = E.floorById(l.b).y;
      if (yb < viewT || ya > viewB) return;
      ctx.strokeStyle = "#a8793c"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(SX(l.x - 14), SY(ya)); ctx.lineTo(SX(l.x - 14), SY(yb)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(SX(l.x + 14), SY(ya)); ctx.lineTo(SX(l.x + 14), SY(yb)); ctx.stroke();
      ctx.lineWidth = 3;
      for (var ry = ya + 22; ry < yb; ry += 30) {
        ctx.beginPath(); ctx.moveTo(SX(l.x - 14), SY(ry)); ctx.lineTo(SX(l.x + 14), SY(ry)); ctx.stroke();
      }
    });
    // floors / ground
    E.FLOORS.forEach(function (f) {
      if (f.y < viewT - 60 || f.y > viewB + 60) return;
      ctx.fillStyle = f.zone === 0 ? (day > 0.4 ? "#4d7a3a" : "#2c4a2e") : ZONE_ROCK[f.zone];
      ctx.fillRect(SX(f.x0 - 40), SY(f.y), (f.x1 - f.x0 + 80) * scale, (f.zone === 0 ? 26 : 46) * scale);
      ctx.fillStyle = f.zone === 0 ? "#6da354" : "#57504a";
      ctx.fillRect(SX(f.x0 - 40), SY(f.y), (f.x1 - f.x0 + 80) * scale, 6 * scale);
      if (f.zone > 0) { // rails
        ctx.strokeStyle = "#8b93a7"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(SX(f.x0), SY(f.y - 4)); ctx.lineTo(SX(f.x1), SY(f.y - 4)); ctx.stroke();
        ctx.fillStyle = "#4a3620";
        for (var tx2 = f.x0 + 20; tx2 < f.x1; tx2 += 56) ctx.fillRect(SX(tx2), SY(f.y - 3), 22 * scale, 4 * scale);
      }
    });
    // surface buildings + stations
    if (viewT < 420) {
      drawBuilding(SX(E.BUNK_X), SY(260), 190, 104, "#6e5136", "#43301e", "🛏️ Bunkhouse");
      drawBuilding(SX(2220), SY(260), 150, 92, "#54456e", "#33284a", state.builds.assay ? "🔍 Assay" : "🔍 Assay plot");
      // mission board (walk near -> one-tap BOARD prompt)
      ctx.fillStyle = "#5d4023"; ctx.fillRect(SX(E.BOARD_X) - 4, SY(260) - 62, 8, 62);
      ctx.fillStyle = "#7a5c2e"; rr(SX(E.BOARD_X) - 34, SY(260) - 104, 68, 48, 6); ctx.fill();
      ctx.fillStyle = "#f3ead2"; ctx.fillRect(SX(E.BOARD_X) - 26, SY(260) - 96, 52, 32);
      ctx.fillStyle = "#8a5a2b";
      for (var bl = 0; bl < 3; bl++) ctx.fillRect(SX(E.BOARD_X) - 20, SY(260) - 90 + bl * 9, 40 - bl * 8, 3);
      label("📋 Board", SX(E.BOARD_X), SY(260) - 118, "#ffd75e", 12);
      // anvil
      ctx.fillStyle = "#3a3f4a"; rr(SX(E.ANVIL_X) - 30, SY(260) - 34, 60, 34, 6); ctx.fill();
      label("🔨 Anvil", SX(E.ANVIL_X), SY(260) - 52, "#c8ccd6", 12);
      // sell yard + stockpile visual
      ctx.fillStyle = "#7a5c2e"; ctx.fillRect(SX(E.SELL_X) - 90, SY(260) - 10, 180, 10);
      var pileN = Math.min(26, E.bagCount(state.stockpile));
      for (var pi = 0; pi < pileN; pi++) {
        ctx.fillStyle = ["#3a3f4a", "#9a5a3c", "#b87333", "#d4a017"][pi % 4];
        ctx.beginPath();
        ctx.arc(SX(E.SELL_X) - 70 + (pi % 9) * 17, SY(260) - 16 - Math.floor(pi / 9) * 14, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      label("💰 Ore Yard · SELL", SX(E.SELL_X), SY(260) - 84, "#9fe870", 13);
      var ms = E.machineStatus(state);
      E.MACHINE_IDS.forEach(function (id) {
        drawMachine(SX(E.MACHINES[id].x), SY(260), id, state.builds[id], ms[id]);
      });
      if (state.addons.festival) {
        for (var li = 0; li < 14; li++) {
          var lx2 = 200 + li * 165, ly2 = 150 + Math.sin(li * 2.1) * 16;
          ctx.fillStyle = ["#ffd75e", "#ff8a5c", "#4fd8c4", "#c9a7ff"][li % 4];
          ctx.beginPath(); ctx.arc(SX(lx2), SY(ly2), 6, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // ore nodes
    state.nodes.forEach(function (n) {
      var fy = E.floorById(n.floor).y;
      if (n.x < viewL || n.x > viewR || fy < viewT || fy > viewB) return;
      var ore = E.ORES[n.ore];
      if (n.amount <= 0) {
        ctx.fillStyle = "rgba(90,84,78,.5)";
        ctx.beginPath(); ctx.ellipse(SX(n.x), SY(fy) - 8, 30 * scale, 12 * scale, 0, 0, Math.PI * 2); ctx.fill();
        return;
      }
      var frac = n.amount / n.maxAmount;
      var hgt = (46 + frac * 52) * scale;
      ctx.fillStyle = "#45403c";
      ctx.beginPath();
      ctx.moveTo(SX(n.x) - 40 * scale, SY(fy));
      ctx.lineTo(SX(n.x) - 18 * scale, SY(fy) - hgt);
      ctx.lineTo(SX(n.x) + 16 * scale, SY(fy) - hgt * 0.86);
      ctx.lineTo(SX(n.x) + 40 * scale, SY(fy));
      ctx.closePath(); ctx.fill();
      // ore crystals (faint until discovered, then glowing + labelled)
      var sparkle = n.discovered ? 1 : 0.35 + 0.3 * Math.sin(state.time * 3 + n.id * 2.4);
      ctx.globalAlpha = Math.max(0.15, sparkle);
      ctx.fillStyle = ore.glow;
      for (var ci = 0; ci < 5; ci++) {
        var cx2 = SX(n.x) + Math.sin(n.id * 7 + ci * 2.2) * 22 * scale;
        var cy2 = SY(fy) - (14 + ((ci * 23 + n.id * 11) % 52) * frac) * scale;
        ctx.save(); ctx.translate(cx2, cy2); ctx.rotate(0.6);
        ctx.fillRect(-4.5 * scale, -8 * scale, 9 * scale, 16 * scale);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (n.discovered && Math.abs(n.x - p.x) < 460 && n.floor === p.floor)
        label(ore.name + " · " + n.amount, SX(n.x), SY(fy) - hgt - 16, ore.glow, 12);
      if (n.claimedBy !== null) label("⛏️", SX(n.x), SY(fy) - hgt - 38, "#fff", 13);
    });
    // gas pockets zone 2
    if (E.floorById(p.floor).zone === 2 || E.floorById(p.floor).zone === 4 || viewB > 1100) {
      ["z2a", "z2b", "z4a", "z4b"].forEach(function (fid) {
        var fy = E.floorById(fid).y;
        if (fy < viewT || fy > viewB) return;
        for (var gx = 800; gx < 2300; gx += 180) {
          if (!E.gasAt(state, gx, fid)) continue;
          var voidZone = E.floorById(fid).zone === 4;
          var gg = ctx.createRadialGradient(SX(gx), SY(fy - 50), 6, SX(gx), SY(fy - 50), 95 * scale);
          gg.addColorStop(0, voidZone ? "rgba(200,110,255,.42)" : "rgba(120,230,140,.4)");
          gg.addColorStop(1, voidZone ? "rgba(200,110,255,0)" : "rgba(120,230,140,0)");
          ctx.fillStyle = gg;
          ctx.beginPath(); ctx.arc(SX(gx), SY(fy - 50), 95 * scale, 0, Math.PI * 2); ctx.fill();
        }
      });
    }
    // cave-in warning / rubble
    if (state.cavein) {
      var cfy = E.floorById(state.cavein.floor).y;
      if (state.cavein.phase === "warn") {
        ctx.fillStyle = "rgba(255,80,60," + (0.16 + 0.12 * Math.sin(state.time * 14)) + ")";
        ctx.fillRect(SX(state.cavein.x - 110), SY(cfy - 150), 220 * scale, 150 * scale);
        label("⚠️ CAVE-IN!", SX(state.cavein.x), SY(cfy - 168), "#ff8a7a", 15);
      }
    }
    // piles
    state.piles.forEach(function (pl) {
      var fy = E.floorById(pl.floor).y;
      if (pl.x < viewL || pl.x > viewR || fy < viewT || fy > viewB) return;
      var n = E.bagCount(pl.bag);
      ctx.fillStyle = "#5a4a38";
      ctx.beginPath(); ctx.ellipse(SX(pl.x), SY(fy) - 7, Math.min(44, 16 + n * 2) * scale, 13 * scale, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffd75e";
      for (var i = 0; i < Math.min(7, n); i++) {
        ctx.beginPath(); ctx.arc(SX(pl.x) - 20 + i * 7, SY(fy) - 14 - (i % 3) * 6, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      label("🪨 " + n, SX(pl.x), SY(fy) - 44, "#e8dcbb", 11);
      if (pl.floor === p.floor && Math.abs(pl.x - p.x) <= E.MAGNET_R) {
        ctx.strokeStyle = "rgba(255,215,94," + (0.55 + 0.4 * Math.sin(state.time * 7)) + ")";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(SX(pl.x), SY(fy) - 6, 52 * scale, 15 * scale, 0, 0, Math.PI * 2); ctx.stroke();
      }
    });
    // physical ore chunks: bounce/settle, glow when in magnet range
    (state.pickups || []).forEach(function (pk) {
      var fy2 = E.floorById(pk.floor).y;
      if (pk.x < viewL || pk.x > viewR || fy2 < viewT || fy2 > viewB) return;
      var ore2 = E.ORES[pk.ore];
      ctx.fillStyle = "rgba(0,0,0,.35)";
      ctx.beginPath(); ctx.ellipse(SX(pk.x), SY(fy2) + 2, 11 * scale, 3.5 * scale, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(SX(pk.x), SY(pk.y)); ctx.rotate(pk.rot || 0);
      ctx.fillStyle = ore2.color;
      ctx.beginPath();
      ctx.moveTo(-9 * scale, 6 * scale); ctx.lineTo(-4 * scale, -8 * scale);
      ctx.lineTo(6 * scale, -6 * scale); ctx.lineTo(10 * scale, 5 * scale); ctx.closePath(); ctx.fill();
      ctx.fillStyle = ore2.glow;
      ctx.fillRect(-3 * scale, -6 * scale, 6 * scale, 9 * scale);
      ctx.restore();
      if (pk.floor === p.floor && Math.abs(pk.x - p.x) <= E.MAGNET_R + 25) {
        ctx.strokeStyle = "rgba(255,215,94,.8)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(SX(pk.x), SY(pk.y), (15 + Math.sin(state.time * 8 + pk.id) * 3) * scale, 0, Math.PI * 2); ctx.stroke();
      }
    });
    // carts
    Object.keys(state.carts).forEach(function (fid) {
      var cart = state.carts[fid];
      if (cart.x < viewL || cart.x > viewR || cart.y < viewT || cart.y > viewB) return;
      var cx3 = SX(cart.x), cy3 = SY(cart.y);
      ctx.fillStyle = "#6e3b2a";
      ctx.beginPath();
      ctx.moveTo(cx3 - 42 * scale, cy3 - 44 * scale); ctx.lineTo(cx3 + 42 * scale, cy3 - 44 * scale);
      ctx.lineTo(cx3 + 32 * scale, cy3 - 12 * scale); ctx.lineTo(cx3 - 32 * scale, cy3 - 12 * scale);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#c9a227"; ctx.lineWidth = 3;
      ctx.strokeRect(cx3 - 42 * scale, cy3 - 48 * scale, 84 * scale, 7 * scale);
      var load = E.bagCount(cart.cargo), cap = d.cartCap;
      ctx.fillStyle = "#3a3f4a";
      var lh = Math.min(1, load / cap) * 30 * scale;
      if (lh > 2) ctx.fillRect(cx3 - 36 * scale, cy3 - 44 * scale - lh + 8 * scale, 72 * scale, lh);
      ctx.fillStyle = "#22242e";
      [-26, 26].forEach(function (off) {
        ctx.beginPath(); ctx.arc(cx3 + off * scale, cy3 - 7 * scale, 9 * scale, 0, Math.PI * 2); ctx.fill();
      });
      label("🛒 " + load + "/" + cap, cx3, cy3 - 92 * scale, load >= cap ? "#9fe870" : "#e8dcbb", 12);
    });
    // tutorial target ring
    var hint = E.tutorialHint(state);
    if (hint.floor === p.floor || hint.floor === "surface") {
      var hy = E.floorById(hint.floor).y;
      if (Math.abs(hint.x - p.x) > 130) {
        var dir = hint.x > p.x ? 1 : -1;
        label(dir > 0 ? "➡️" : "⬅️", SX(p.x + dir * 130), SY(p.y - 130), "#ffd75e", 20);
      } else {
        ctx.strokeStyle = "rgba(255,215,94," + (0.6 + 0.4 * Math.sin(state.time * 5)) + ")";
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(SX(hint.x), SY(hy) - 4, 58 * scale, 15 * scale, 0, 0, Math.PI * 2); ctx.stroke();
      }
    }
    // workers
    state.workers.forEach(function (w) {
      if (w.x < viewL || w.x > viewR || w.y < viewT || w.y > viewB) return;
      var moving = ["goto", "collect", "haul", "deposit"].indexOf(w.state) >= 0;
      drawPerson(SX(w.x), SY(w.y), w.face, E.ROLES[w.role].color, w.state === "mine" ? (0.42 - (w.swingT % 0.42)) : 0, moving, E.floorById(w.floor).zone > 0);
      label(E.ROLES[w.role].icon + " " + w.name, SX(w.x), SY(w.y) - 86 * scale, "#fff", 11);
      if (E.bagCount(w.bag) > 0) label("🎒" + E.bagCount(w.bag), SX(w.x), SY(w.y) - 106 * scale, "#4fd8c4", 11);
    });
    // player
    var pMoving = Math.abs(input.x) > 0.1 || Math.abs(keyInput().x) > 0;
    drawPerson(SX(p.x), SY(p.y), p.face, "#2e6fd8", p.swingT, pMoving && !p.onLift, E.floorById(p.floor).zone > 0);
    label("⭐ You", SX(p.x), SY(p.y) - 92 * scale, "#ffd75e", 12);
    if (p.stunT > 0) label("💫", SX(p.x), SY(p.y) - 116 * scale, "#fff", 16);
    // particles + floaters
    particles.forEach(function (pt) {
      ctx.globalAlpha = Math.max(0, 1 - pt.t / pt.life);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(SX(pt.x), SY(pt.y), pt.size * scale, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    floaters.forEach(function (fl) {
      ctx.globalAlpha = Math.max(0, 1 - fl.t / 1.5);
      label(fl.text, SX(fl.x), SY(fl.y - fl.t * 44), fl.color, 15);
    });
    ctx.globalAlpha = 1;
    // darkness underground: headlamp cone + gallery lamps
    var zone = E.floorById(p.floor).zone;
    if (zone > 0) {
      var dark = document.createElement("canvas");
      dark.width = Math.max(2, W >> 1); dark.height = Math.max(2, H >> 1);
      var dc = dark.getContext("2d");
      dc.fillStyle = "rgba(4,4,12," + ([0, 0.42, 0.62, 0.78, 0.86][zone] || 0.8) + ")";
      dc.fillRect(0, 0, dark.width, dark.height);
      dc.globalCompositeOperation = "destination-out";
      function cut(x, y, r) {
        var g = dc.createRadialGradient(x / 2, y / 2, 4, x / 2, y / 2, r / 2);
        g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
        dc.fillStyle = g;
        dc.beginPath(); dc.arc(x / 2, y / 2, r / 2, 0, Math.PI * 2); dc.fill();
      }
      cut(SX(p.x), SY(p.y - 40), d.lampRadius * scale * 1.6);
      state.workers.forEach(function (w) {
        if (w.floor === p.floor) cut(SX(w.x), SY(w.y - 40), 190 * scale);
      });
      E.FLOORS.forEach(function (f) {
        if (f.zone === 0) return;
        for (var lx3 = f.x0 + 300; lx3 < f.x1; lx3 += 660) cut(SX(lx3), SY(f.y - 120), 210 * scale);
      });
      cut(SX(E.WORLD.shaftX), SY(state.lift.y - 60), 200 * scale);
      ctx.drawImage(dark, 0, 0, W, H);
      // warm lamp glow
      var lg2 = ctx.createRadialGradient(SX(p.x), SY(p.y - 44), 6, SX(p.x), SY(p.y - 44), d.lampRadius * scale);
      lg2.addColorStop(0, "rgba(255,205,110,.20)"); lg2.addColorStop(1, "rgba(255,205,110,0)");
      ctx.fillStyle = lg2; ctx.fillRect(0, 0, W, H);
    }
    drawMinimap();
  }
  var mm = document.getElementById("minimap"), mmc = mm.getContext("2d");
  function drawMinimap() {
    var w = mm.width, h = mm.height;
    mmc.clearRect(0, 0, w, h);
    mmc.fillStyle = "rgba(10,12,26,.9)"; mmc.fillRect(0, 0, w, h);
    function MX(x) { return 4 + (x / E.WORLD.w) * (w - 8); }
    function MY(y) { return 6 + (y / E.WORLD.h) * (h - 12); }
    E.FLOORS.forEach(function (f) {
      mmc.strokeStyle = f.zone === 0 ? "#6da354" : ["", "#a8793c", "#b87333", "#c9a7ff", "#e879ff"][f.zone];
      mmc.lineWidth = 2;
      mmc.beginPath(); mmc.moveTo(MX(f.x0), MY(f.y)); mmc.lineTo(MX(f.x1), MY(f.y)); mmc.stroke();
    });
    mmc.strokeStyle = "#c9a227"; mmc.lineWidth = 1.5;
    mmc.beginPath(); mmc.moveTo(MX(E.WORLD.shaftX), MY(200)); mmc.lineTo(MX(E.WORLD.shaftX), MY(2840)); mmc.stroke();
    state.nodes.forEach(function (n) {
      if (!n.discovered || n.amount <= 0) return;
      mmc.fillStyle = E.ORES[n.ore].glow;
      mmc.fillRect(MX(n.x) - 1.5, MY(E.floorById(n.floor).y) - 3, 3, 3);
    });
    mmc.fillStyle = "#ffd75e";
    mmc.beginPath(); mmc.arc(MX(state.player.x), MY(state.player.y), 3.6, 0, Math.PI * 2); mmc.fill();
    mmc.fillStyle = "#fff";
    state.workers.forEach(function (wk) { mmc.fillRect(MX(wk.x) - 1.5, MY(wk.y) - 1.5, 3, 3); });
  }

  /* ---------- main loop / screens ---------- */
  var playing = false, paused = false, lastT = 0, saveT = 0, hudT = 0, dripT = 4, dustT = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (ts - lastT) / 1000 || 0.016); // match engine tick clamp: no slow-motion under 20fps
    lastT = ts;
    if (playing && !paused) {
      var ki = keyInput();
      var inp = { x: joyActive ? input.x : ki.x, y: joyActive ? input.y : ki.y };
      /* polish1 proximity auto: mine/load/send/sell repeat; repair/lift/prospect never auto */
      var autoAct = E.contextAction(state);
      var autoOk = ["mine","deposit","send-cart","sell"].indexOf(autoAct.id) >= 0;
      if (actionHeld || autoOk) {
        actionTimer -= dt;
        if (actionTimer <= 0) { pressAction(); actionTimer = 0.46; }
      }
      var events = [];
      E.tick(state, dt, inp, events);
      handleEvents(events);
      particles.forEach(function (pt) {
        pt.t += dt;
        if (pt.home) { // magnet pop: streak into the backpack
          var hx = state.player.x - pt.x, hy = (state.player.y - 40) - pt.y;
          pt.vx += hx * 14 * dt; pt.vy += hy * 14 * dt;
          pt.vx *= 0.82; pt.vy *= 0.82;
        } else pt.vy += pt.grav * dt;
        pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      });
      dustT -= dt;
      if (dustT <= 0 && Math.abs(inp.x) > 0.25 && !state.player.onLift && !state.player.climb) {
        dustT = 0.22; dust(state.player.x - state.player.face * 12, state.player.y - 2, 2);
      }
      particles = particles.filter(function (pt) { return pt.t < pt.life; });
      floaters.forEach(function (fl) { fl.t += dt; });
      floaters = floaters.filter(function (fl) { return fl.t < 1.5; });
      dripT -= dt;
      if (dripT <= 0) { dripT = 3 + Math.random() * 6; if (E.floorById(state.player.floor).zone > 0) sfx("drip"); }
      saveT += dt;
      if (saveT > 6) { saveT = 0; saveGame(); }
      hudT += dt;
      if (hudT > 0.25) { hudT = 0; refreshHUD(); if (openPanel) renderPanel(openPanel); }
    }
    draw();
  }
  requestAnimationFrame(frame);
  document.addEventListener("visibilitychange", function () { if (document.hidden) saveGame(); });
  window.addEventListener("beforeunload", saveGame);
  window.addEventListener("pagehide", saveGame); // mobile leave/kill path; saveGame is idempotent

  var menu = document.getElementById("menu"), hud = document.getElementById("hud"),
      pauseEl = document.getElementById("pause");
  function start() {
    audio();
    playing = true; paused = false;
    menu.classList.add("hidden"); pauseEl.classList.add("hidden");
    hud.classList.remove("hidden");
    cam.x = state.player.x; cam.y = state.player.y - 60;
    refreshHUD();
    if (migratedMsg) { toast(migratedMsg, 4200); migratedMsg = null; }
    else if (offlineMsg) { toast(offlineMsg, 5200); offlineMsg = null; }
    /* no tutorial toast: the permanent hint pill already shows it (duplicated text cluttered first30s) */
  }
  document.getElementById("btnPlay").addEventListener("click", start);
  document.getElementById("btnHow").addEventListener("click", function () {
    renderPanel("missions");
    sheetTitle.textContent = "📖 How to play";
    sheetBody.innerHTML = "";
    sheetBody.appendChild(note(
      "<b>You are the miner.</b> Joystick / WASD to walk and climb. The big button does whatever is in front of you: " +
      "<b>MINE</b> a vein, <b>PROSPECT</b> to discover veins, <b>LOAD CART</b>, <b>RIDE</b> the lift, <b>SELL</b>, <b>REPAIR</b>.<br><br>" +
      "🪜 Ladder down to the <b>Shallow Galleries</b> (coal + iron). Fill your pack, load the gallery cart — it rides the shaft to the ore yard. " +
      "Sell at the yard, or crush (×1.25) and smelt (×1.7) first. Sale-price multiplier is hard-capped ×2.5.<br><br>" +
      "👷 <b>Crew:</b> miners work discovered veins and drop ore piles; haulers load carts; operators run machines at full rate. " +
      "They earn wages — an empty treasury means rest until you sell.<br><br>" +
      "🛗 Build lifts to reach <b>Copper Deep</b> (gas pockets slow you), <b>The Golden Dark</b> (gold, starmetal, cave-ins) " +
      "and <b>The Abyssal Vault</b> (platinum, moonstone, void crystal, void vents). Harder ores need better pickaxes; your pick dulls — repair at the anvil.<br><br>" +
      "🧲 <b>Walk near dropped ore and it magnet-pops into your pack</b> (heavy packs slow you — watch the kg). " +
      "Walk near a machine, crew member or the mission board for a one-tap prompt; nothing auto-sells.<br><br>" +
      "⚙️ Machines: crusher ×1.25, assayer ×1.5, smelter ×1.7, refinery + gem cutter ×1.8 (the processed ceiling). " +
      "Operators run them at full rate. Complete the " + E.MISSIONS.length + " restoration missions — earned coins only."));
    sheet.classList.remove("hidden");
  });
  document.getElementById("btnReset").addEventListener("click", function () {
    if (confirm("Reset the mine? This deletes your Deep Mining World progress (the old pod-game save is untouched).")) {
      try {
        localStorage.removeItem(E.SAVE_KEY);
        localStorage.removeItem(E.SAVE_KEY + "-backup");
        localStorage.removeItem(E.SAVE_KEY + "-offline-claim");
        if (WK) { WK.store.clear(); WK.claims.clear(); }
      } catch (e) {}
      state = E.newState(20270101);
      saveGame(); refreshHUD();
      toast("🌱 A fresh mine awaits.");
    }
  });
  document.getElementById("btnPause").addEventListener("click", function () {
    paused = true;
    document.getElementById("pauseStats").textContent =
      fmt(state.money) + " · earned " + fmt(state.totalEarned) + " · crew " + state.workers.length +
      " · missions " + state.claimedMissions.length + "/" + E.MISSIONS.length + " · veins " + state.stats.veinsFound;
    document.getElementById("setSfx").value = Math.round(state.settings.sfx * 100);
    document.getElementById("setAmb").value = Math.round(state.settings.amb * 100);
    document.getElementById("setShake").checked = state.settings.shake;
    pauseEl.classList.remove("hidden");
    saveGame();
  });
  document.getElementById("btnResume").addEventListener("click", function () {
    paused = false; pauseEl.classList.add("hidden");
  });
  document.getElementById("btnMenu").addEventListener("click", function () {
    paused = false; playing = false;
    pauseEl.classList.add("hidden"); hud.classList.add("hidden"); menu.classList.remove("hidden");
    saveGame();
  });
  var btnMute = document.getElementById("btnMute");
  function refreshMute() { btnMute.textContent = state.settings.muted ? "🔇" : "🔊"; }
  btnMute.addEventListener("click", function () {
    state.settings.muted = !state.settings.muted;
    if (master) master.gain.value = state.settings.muted ? 0 : state.settings.sfx;
    refreshMute(); saveGame();
  });
  refreshMute();
  document.getElementById("setSfx").addEventListener("input", function (e) {
    state.settings.sfx = e.target.value / 100;
    if (master && !state.settings.muted) master.gain.value = state.settings.sfx;
  });
  document.getElementById("setAmb").addEventListener("input", function (e) {
    state.settings.amb = e.target.value / 100;
    if (ambGain) ambGain.gain.value = state.settings.amb * 0.5;
  });
  document.getElementById("setShake").addEventListener("change", function (e) {
    state.settings.shake = e.target.checked; saveGame();
  });
  refreshHUD();

window.__saveNow=function(){try{saveGame()}catch(e){}};/*save-guard*/
})();
