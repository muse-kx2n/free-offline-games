/* Lanternwatch — UI, canvas art, audio, input. Simulation lives in engine.js. */
(function () {
  "use strict";
  var D = window.LanternData, E = window.LanternEngine;
  var SAVE_KEY = "lanternwatch-save-v1";
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- save ---------- */
  function loadSave() {
    try { return E.migrateSave(JSON.parse(localStorage.getItem(SAVE_KEY) || "null")); }
    catch (e) { return E.defaultSave(); }
  }
  var save = loadSave();
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

  /* ---------- audio (WebAudio, gesture-started) ---------- */
  var AC = null, master = null, ambientNodes = null;
  function audio() {
    if (AC) { if (AC.state === "suspended") AC.resume(); return AC; }
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain(); master.connect(AC.destination); applyVolume();
    } catch (e) { AC = null; }
    return AC;
  }
  function applyVolume() { if (master) master.gain.value = save.settings.sound ? save.settings.volume * 0.9 : 0; }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!audio() || !save.settings.sound) return;
    var t = AC.currentTime + (delay || 0);
    var o = AC.createOscillator(), g = AC.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.15, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noiseBurst(dur, vol, freq) {
    if (!audio() || !save.settings.sound) return;
    var n = Math.floor(AC.sampleRate * dur), buf = AC.createBuffer(1, n, AC.sampleRate);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = AC.createBufferSource(); src.buffer = buf;
    var f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq || 600;
    var g = AC.createGain(); g.gain.value = vol || 0.12;
    src.connect(f); f.connect(g); g.connect(master); src.start();
  }
  function startAmbient() {
    if (!audio() || ambientNodes || !save.settings.sound) return;
    var n = AC.sampleRate * 3, buf = AC.createBuffer(1, n, AC.sampleRate), ch = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < n; i++) { var w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; ch[i] = last * 3.2; }
    var src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
    var f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 420;
    var g = AC.createGain(); g.gain.value = 0.05;
    var lfo = AC.createOscillator(), lg = AC.createGain();
    lfo.frequency.value = 0.09; lg.gain.value = 0.028;
    lfo.connect(lg); lg.connect(g.gain);
    src.connect(f); f.connect(g); g.connect(master); src.start(); lfo.start();
    ambientNodes = { src: src, lfo: lfo };
  }
  var SFX = {
    click: function () { tone(660, 0.07, "triangle", 0.08); },
    bell: function () { tone(523, 1.6, "sine", 0.22); tone(784, 1.1, "sine", 0.10); tone(1046, 0.7, "sine", 0.05); },
    guided: function () { tone(587, 0.35, "triangle", 0.14); tone(880, 0.5, "triangle", 0.14, null, 0.12); },
    marked: function () { tone(440, 0.3, "triangle", 0.14); tone(660, 0.45, "triangle", 0.14, null, 0.1); },
    rescued: function () { [523, 659, 784].forEach(function (f, i) { tone(f, 0.5, "triangle", 0.14, null, i * 0.13); }); },
    wreck: function () { noiseBurst(0.9, 0.22, 300); tone(98, 1.1, "sawtooth", 0.10, 49); },
    radio: function () { noiseBurst(0.16, 0.05, 2400); tone(1240, 0.09, "square", 0.03); },
    alarm: function () { tone(880, 0.22, "square", 0.07); tone(880, 0.22, "square", 0.07, null, 0.3); },
    boat: function () { tone(196, 0.7, "triangle", 0.14, 147); noiseBurst(0.5, 0.06, 500); },
    repair: function () { tone(330, 0.12, "square", 0.06); tone(330, 0.12, "square", 0.06, null, 0.16); tone(494, 0.3, "triangle", 0.1, null, 0.32); },
    buy: function () { tone(784, 0.18, "triangle", 0.12); tone(1175, 0.35, "triangle", 0.12, null, 0.1); },
    deny: function () { tone(220, 0.25, "sawtooth", 0.07, 185); },
    win: function () { [392, 523, 659, 784].forEach(function (f, i) { tone(f, 0.8, "triangle", 0.15, null, i * 0.16); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.8, "triangle", 0.13, null, i * 0.22); }); }
  };

  /* ---------- tabs / menus ---------- */
  var currentTab = "menu";
  function showTab(name) {
    currentTab = name;
    document.querySelectorAll(".tab").forEach(function (s) { s.classList.remove("active"); });
    var el = name === "game" ? $("screen-game") : $("tab-" + name);
    if (el) el.classList.add("active");
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.tab === name);
    });
    $("tabs").style.display = name === "game" ? "none" : "";
    window.scrollTo(0, 0);
    if (name !== "game") renderMenus();
  }
  document.querySelectorAll("#tabs button").forEach(function (b) {
    b.addEventListener("click", function () { SFX.click(); showTab(b.dataset.tab); });
  });

  function starsStr(n) { return "★★★".slice(0, n) + "☆☆☆".slice(0, 3 - n); }
  function nightDone() { return save.completed["night-01"]; }

  function renderMenus() {
    var done = nightDone();
    $("menuStats").innerHTML =
      "<span>🪙 " + save.salvage + " Keeper's Salvage</span>" +
      "<span>🌙 Night " + Math.min(save.unlockedNight, 12) + " of 12</span>" +
      (done ? "<span>" + starsStr(done.stars) + " First Light · best " + done.best + "</span>" : "<span>First watch awaits</span>") +
      (save.bestFree ? "<span>🌫️ Free Watch best " + save.bestFree + "</span>" : "");
    var cards = [
      { ic: "🌙", h: done ? "Continue — Night 1: First Light" : "Begin — Night 1: First Light",
        p: "Your first watch on Blackwater Reach. Six encounters: routine passages, a distress call, the rocks, and something with no lights.",
        act: function () { startRun(D.NIGHT_1, "story"); } },
      { ic: "🎓", h: "Training — Beam Calibration",
        p: "One friendly ship, no pressure. Learn aiming, focus and lens colours.",
        act: function () { startRun(E.trainingNight(), "training"); } },
      { ic: "🌫️", h: "Free Watch",
        p: "An unscripted seeded watch: eight generated encounters, haze, and whatever the Reach sends. Best score is kept.",
        act: function () { var seed = (Date.now() % 1000000000) >>> 0; startRun(E.generatedNight(seed, 8), "free", seed); } },
      { ic: "📅", h: "Daily Watch",
        p: "Today's fixed conditions — the same watch for every keeper. Result goes to your Arcade Passport.",
        act: function () {
          var d = new Date().toISOString().slice(0, 10);
          startRun(E.generatedNight(E.seedFromString("lanternwatch-" + d), 8), "daily", E.seedFromString(d));
        } },
      { ic: "🛠️", h: "Keeper's Stores",
        p: "Spend earned salvage on reserve oil, lens polish, servo bearings and cosmetics.",
        act: function () { showTab("shop"); } }
    ];
    $("menuCards").innerHTML = "";
    cards.forEach(function (c) {
      var b = document.createElement("button");
      b.className = "card modecard";
      b.innerHTML = "<span class='ic'>" + c.ic + "</span><span><h3>" + c.h + "</h3><p>" + c.p + "</p></span><span class='go'>›</span>";
      b.addEventListener("click", function () { SFX.click(); c.act(); });
      $("menuCards").appendChild(b);
    });

    /* campaign */
    $("nightList").innerHTML = "";
    D.NIGHTS.forEach(function (n) {
      var playable = n.n === 1;
      var d = n.n === 1 ? done : null;
      var div = document.createElement("div");
      div.className = "card nightrow" + (playable ? "" : " locked");
      div.innerHTML = "<div class='num'>" + n.n + "</div><div style='flex:1'><h3>" +
        (playable ? "🌙 " : "🔒 ") + n.title + (d ? " <span class='stars'>" + starsStr(d.stars) + "</span>" : "") +
        "</h3><p>" + n.teach + (playable ? "" : " — in preparation by the council of builders.") + "</p></div>";
      if (playable) {
        var btn = document.createElement("button");
        btn.className = "btn"; btn.textContent = d ? "Replay" : "Begin watch";
        btn.addEventListener("click", function () { SFX.click(); startRun(D.NIGHT_1, "story"); });
        div.appendChild(btn);
      }
      $("nightList").appendChild(div);
    });

    /* shop */
    $("shopStats").innerHTML = "<span>🪙 " + save.salvage + " Keeper's Salvage</span>";
    function shopRow(item, kind) {
      var owned = kind === "upgrade" ? !!save.upgrades[item.id] : save.cosmetics.indexOf(item.id) >= 0;
      var reqMissing = item.requires && !save.upgrades[item.requires];
      var div = document.createElement("div");
      div.className = "card shoprow";
      var equipped = (save.equippedPaint === item.id || save.equippedDial === item.id);
      div.innerHTML = "<div style='font-size:30px'>" + item.icon + "</div><div style='flex:1'><h3>" + item.name +
        (equipped ? " <span class='stars'>· equipped</span>" : "") + "</h3><p>" + item.desc +
        (reqMissing ? " Requires the previous upgrade." : "") + "</p></div>";
      var btn = document.createElement("button");
      btn.className = "btn" + (owned && kind === "cosmetic" ? " ghost" : "");
      btn.textContent = owned ? (kind === "cosmetic" ? (equipped ? "Equipped" : "Equip") : "Owned ✓")
        : "🪙 " + item.cost;
      btn.disabled = (!owned && (save.salvage < item.cost || reqMissing)) || (owned && kind === "upgrade") || equipped;
      btn.addEventListener("click", function () {
        if (owned && kind === "cosmetic") {
          if (item.id.indexOf("paint") === 0) save.equippedPaint = item.id;
          if (item.id.indexOf("dial") === 0) save.equippedDial = item.id;
          persist(); SFX.click(); renderMenus(); return;
        }
        var res = E.buyItem(save, item, kind);
        if (res.ok) { persist(); SFX.buy(); } else SFX.deny();
        renderMenus();
      });
      div.appendChild(btn);
      return div;
    }
    $("upgradeList").innerHTML = ""; D.UPGRADES.forEach(function (i) { $("upgradeList").appendChild(shopRow(i, "upgrade")); });
    $("cosmeticList").innerHTML = ""; D.COSMETICS.forEach(function (i) { $("cosmeticList").appendChild(shopRow(i, "cosmetic")); });

    /* options */
    var oc = $("optionsCard"); oc.innerHTML = "";
    function optRow(label, small, control) {
      var div = document.createElement("div"); div.className = "optrow";
      div.innerHTML = "<label>" + label + "<small>" + small + "</small></label>";
      div.appendChild(control); oc.appendChild(div);
    }
    var snd = document.createElement("button"); snd.className = "btn ghost switch";
    snd.textContent = save.settings.sound ? "On 🔊" : "Off 🔇";
    snd.addEventListener("click", function () {
      save.settings.sound = !save.settings.sound; persist(); applyVolume(); syncMute(); renderMenus();
    });
    optRow("Sound", "Waves, bell, radio and lamp.", snd);
    var vol = document.createElement("input"); vol.type = "range"; vol.min = 0; vol.max = 100;
    vol.value = Math.round(save.settings.volume * 100); vol.setAttribute("aria-label", "Volume");
    vol.addEventListener("input", function () { save.settings.volume = vol.value / 100; persist(); applyVolume(); });
    optRow("Volume", "Master level.", vol);
    var sens = document.createElement("input"); sens.type = "range"; sens.min = 50; sens.max = 160;
    sens.value = Math.round(save.settings.sensitivity * 100); sens.setAttribute("aria-label", "Beam sensitivity");
    sens.addEventListener("input", function () { save.settings.sensitivity = sens.value / 100; persist(); });
    optRow("Beam sensitivity", "How fast the beam slews to your aim.", sens);
    var rm = document.createElement("button"); rm.className = "btn ghost switch";
    rm.textContent = save.settings.reducedMotion ? "On" : "Off";
    rm.addEventListener("click", function () { save.settings.reducedMotion = !save.settings.reducedMotion; persist(); renderMenus(); });
    optRow("Reduced motion", "Calms waves, fog drift and screen shake.", rm);
    var reset = document.createElement("button"); reset.className = "btn ghost"; reset.textContent = "Reset progress";
    reset.addEventListener("click", function () {
      if (reset.dataset.armed) { save = E.defaultSave(); persist(); syncMute(); renderMenus(); }
      else { reset.dataset.armed = "1"; reset.textContent = "Tap again to confirm reset"; setTimeout(function () { delete reset.dataset.armed; renderMenus(); }, 3000); }
    });
    optRow("Reset progress", "Clears salvage, upgrades and night records on this device.", reset);
  }

  function syncMute() { $("muteBtn").textContent = save.settings.sound ? "🔊" : "🔇"; }
  $("muteBtn").addEventListener("click", function () {
    save.settings.sound = !save.settings.sound; persist(); applyVolume(); syncMute();
    if (save.settings.sound) SFX.click();
  });

  /* ---------- game state ---------- */
  var run = null, raf = null, lastTs = 0, paused = false, briefing = false;
  var radioTimer = 0, teachTimer = 0, shake = 0, resultShown = false;
  var canvas = $("sea"), ctx = canvas.getContext("2d");
  var W = 800, H = 800, DPR = 1;
  var stars = [], fogBlobs = [], rocks = [], buoys = [];
  (function scenery() {
    var r = E.rng(20270101), i;
    for (i = 0; i < 130; i++) stars.push({ x: r(), y: r() * 0.5, s: r() * 1.6 + 0.4, tw: r() * 6.28 });
    for (i = 0; i < 26; i++) fogBlobs.push({ a: r() * 6.28, d: 0.25 + r() * 0.85, rad: 0.16 + r() * 0.30, sp: 0.004 + r() * 0.01 });
    var rockAt = [[215, 0.30], [228, 0.38], [200, 0.42], [140, 0.52], [155, 0.60], [85, 0.34], [320, 0.55], [30, 0.62]];
    rockAt.forEach(function (rk) { var p = E.posAt(rk[0], rk[1]); rocks.push({ x: p.x, y: p.y, s: 0.035 + r() * 0.045, rot: r() * 6.28 }); });
    [38, 90, 160, 250, 305].forEach(function (b) { var p = E.posAt(b, 0.66); buoys.push({ x: p.x, y: p.y, ph: r() * 6.28 }); });
  })();

  function resize() {
    var box = canvas.getBoundingClientRect();
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(320, Math.round(box.width)); H = W;
    canvas.width = W * DPR; canvas.height = H * DPR;
  }
  window.addEventListener("resize", function () { if (run) { resize(); draw(); } });

  function startRun(night, mode, seed) {
    audio(); startAmbient();
    run = E.createRun(night, save, { mode: mode, seed: seed || 0 });
    paused = false; briefing = true; resultShown = false; shake = 0;
    $("focusSlider").value = Math.round(run.beam.focus * 100);
    setLens("gold");
    showTab("game"); resize();
    $("hudNight").textContent = (mode === "story" ? "🌙 Night 1 · " : mode === "training" ? "🎓 " : mode === "daily" ? "📅 Daily · " : "🌫️ ") + night.title;
    showBriefing();
    lastTs = performance.now();
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function overlay(html) { var o = $("overlay"); o.innerHTML = html; o.hidden = false; }
  function hideOverlay() { $("overlay").hidden = true; $("overlay").innerHTML = ""; }

  function showBriefing() {
    var n = run.night;
    overlay("<div class='sheet'><div style='font-size:44px'>🗼</div><h2>" + n.title + "</h2>" +
      "<p>" + n.briefing + "</p>" +
      "<div class='rows'>" +
      "<div><span>🌫️ Visibility</span><b>" + n.weather.preset + "</b></div>" +
      "<div><span>💨 Wind</span><b>" + n.weather.windKph + " km/h</b></div>" +
      "<div><span>🛢️ Oil</span><b>" + Math.round(run.oil) + "</b></div>" +
      "<div><span>🔧 Repair actions</span><b>" + run.repairActions + "</b></div>" +
      "<div><span>🚢 Expected</span><b>" + n.encounters.length + " encounters</b></div></div>" +
      "<p style='color:var(--muted);font-size:14px'>Drag on the sea to aim · slider = focus · match the lens colour · hold the beam on each ship.</p>" +
      "<div class='btnrow'><button class='btn' id='ovStart'>Light the lamp 🗼</button>" +
      "<button class='btn ghost' id='ovQuit'>Back</button></div></div>");
    $("ovStart").addEventListener("click", function () {
      SFX.click(); briefing = false; hideOverlay(); lastTs = performance.now();
    });
    $("ovQuit").addEventListener("click", quitToMenu);
  }

  function quitToMenu() {
    run = null; paused = false; briefing = false; hideOverlay();
    if (raf) cancelAnimationFrame(raf); raf = null;
    showTab("menu");
  }

  function showPause() {
    if (!run || run.over || briefing) return;
    paused = true;
    overlay("<div class='sheet'><h2>⏸️ Watch paused</h2><p>The lamp holds its breath.</p>" +
      "<div class='btnrow'><button class='btn' id='ovResume'>Resume</button>" +
      "<button class='btn ghost' id='ovRestart'>Restart night</button>" +
      "<button class='btn ghost' id='ovQuit2'>Quit to menu</button></div></div>");
    $("ovResume").addEventListener("click", function () { paused = false; hideOverlay(); lastTs = performance.now(); });
    $("ovRestart").addEventListener("click", function () { var n = run.night, m = run.mode, s = run.seed; hideOverlay(); startRun(n, m, s); });
    $("ovQuit2").addEventListener("click", quitToMenu);
  }
  $("pauseBtn").addEventListener("click", function () { SFX.click(); showPause(); });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && run && !run.over && !briefing && !paused) showPause();
  });

  function showResults() {
    if (resultShown) return; resultShown = true;
    var won = run.won, firstClear = false;
    /* persist rewards exactly once */
    save.plays++;
    save.salvage += run.salvageEarned;
    if (run.mode === "story" && won) {
      var prev = save.completed["night-01"];
      firstClear = !prev;
      save.completed["night-01"] = {
        stars: Math.max(prev ? prev.stars : 0, run.stars),
        best: Math.max(prev ? prev.best : 0, run.score)
      };
      save.unlockedNight = Math.max(save.unlockedNight, 2);
    }
    if (run.mode === "free") save.bestFree = Math.max(save.bestFree, run.score);
    persist();
    /* Passport (guarded: hub registry may not list lanternwatch yet) */
    var passportNote = "";
    try {
      if (window.ArcadePassport && window.ArcadePassport.submitResult) {
        var res = window.ArcadePassport.submitResult({
          game: "lanternwatch", score: run.score, medal: run.medal,
          completed: won, daily: run.mode === "daily"
        });
        if (res && (res.xpAwarded || res.tokensAwarded))
          passportNote = "<div><span>🎫 Arcade Passport</span><b>+" + res.xpAwarded + " XP · +" + res.tokensAwarded + " tokens</b></div>";
      }
    } catch (e) {}
    if (won) SFX.win(); else SFX.lose();
    var medalTxt = run.medal ? ({ gold: "🥇 Gold", silver: "🥈 Silver", bronze: "🥉 Bronze" })[run.medal] : "—";
    overlay("<div class='sheet'><div style='font-size:44px'>" + (won ? "🌅" : "🌑") + "</div>" +
      "<h2>" + (won ? "Dawn — watch complete" : "Dawn — a hard watch") + "</h2>" +
      "<div class='bigstars'>" + starsStr(run.stars) + "</div>" +
      "<p>" + (won ? run.night.debriefWin : run.night.debriefLose) + "</p>" +
      (firstClear ? "<p style='color:var(--gold)'>✨ First clear of Night 1 — Night 2 is being prepared by the council.</p>" : "") +
      "<div class='rows'>" +
      "<div><span>⭐ Score</span><b>" + run.score + "</b></div>" +
      "<div><span>🏅 Medal</span><b>" + medalTxt + "</b></div>" +
      "<div><span>🚢 Guided home</span><b>" + run.safe + " / " + run.night.encounters.length + "</b></div>" +
      "<div><span>🚤 Rescued</span><b>" + run.rescued + "</b></div>" +
      "<div><span>🌑 Dark vessel repelled</span><b>" + run.repelled + "</b></div>" +
      "<div><span>💥 Wrecked / missed</span><b>" + run.wrecked + "</b></div>" +
      "<div><span>🛢️ Oil remaining</span><b>" + Math.round(run.oil) + "</b></div>" +
      "<div><span>🪙 Keeper's Salvage</span><b>+" + run.salvageEarned + " (total " + save.salvage + ")</b></div>" +
      passportNote + "</div>" +
      "<div class='btnrow'><button class='btn' id='ovAgain'>Watch again</button>" +
      "<button class='btn ghost' id='ovShop'>Keeper's Stores</button>" +
      "<button class='btn ghost' id='ovMenu'>Menu</button></div></div>");
    var n = run.night, m = run.mode, s = run.seed;
    $("ovAgain").addEventListener("click", function () { hideOverlay(); startRun(m === "free" ? E.generatedNight((Date.now() % 1e9) >>> 0, 8) : n, m, s); });
    $("ovShop").addEventListener("click", function () { run = null; hideOverlay(); showTab("shop"); });
    $("ovMenu").addEventListener("click", quitToMenu);
  }

  /* ---------- events from engine ---------- */
  function showRadio(text) {
    var b = $("radioBox"); b.textContent = "📻 " + text; b.hidden = false; radioTimer = 6.5; SFX.radio();
  }
  function showTeach(text) {
    var b = $("teachBox");
    b.innerHTML = "🧑‍✈️ <b>Keeper's note:</b> " + text + "<small>Tap to dismiss</small>";
    b.hidden = false; teachTimer = 14;
  }
  $("teachBox").addEventListener("click", function () { $("teachBox").hidden = true; });

  function drainEvents() {
    while (run.events.length) {
      var ev = run.events.shift();
      if (ev.type === "radio") showRadio(ev.text);
      else if (ev.type === "guided") { SFX.guided(); showRadio(ev.ship.name + " confirms the channel. Safe passage, keeper. (+" + ev.ship.reward + ")"); }
      else if (ev.type === "marked") { SFX.marked(); showRadio(ev.ship.name + " marked in crimson. Launch the rescue boat! 🚤"); }
      else if (ev.type === "rescued") { SFX.rescued(); showRadio("Crew of " + ev.ship.name + " safe aboard the boat. (+" + ev.ship.reward + ")"); }
      else if (ev.type === "repelled") { SFX.bell(); showRadio("The bell rolls over the water — the Dark Vessel turns away. (+" + ev.ship.reward + ")"); }
      else if (ev.type === "warned") { showRadio(ev.ship.name + " checks her drift, clear of the rocks — now guide her."); }
      else if (ev.type === "wrecked") {
        SFX.wreck(); if (!save.settings.reducedMotion) shake = 7;
        showRadio(ev.why === "rocks" ? "💥 " + ev.ship.name + " struck the rocks. Ring the bell earlier, keeper."
          : ev.why === "distress-timeout" ? "💥 The flare from " + ev.ship.name + " faded. Mark distress early and launch the boat."
          : "💥 " + ev.ship.name + " was lost in the murk — her window closed.");
      }
      else if (ev.type === "dark-arrived") { SFX.wreck(); if (!save.settings.reducedMotion) shake = 9; showRadio("🌑 It reached the rocks below the light. The logbook page is wet, and not with seawater."); }
      else if (ev.type === "dark-drawn") { SFX.alarm(); showRadio("🌑 It quickens toward the beam! Take the light off it — ring the bell when it is close."); }
      else if (ev.type === "wrong-lens") { showRadio("Wrong lens for " + ev.ship.name + " — she answers " + D.LENSES[ev.ship.lens].icon + " " + D.LENSES[ev.ship.lens].name + " (" + D.LENSES[ev.ship.lens].signal.toLowerCase() + ")."); }
      else if (ev.type === "overheat") { SFX.alarm(); showRadio("🌡️ The lamp overheated! Beam dead until it cools — widen focus or repair."); }
      else if (ev.type === "cooled") { showRadio("The lamp cools. Light again, keeper."); }
      else if (ev.type === "boat-launch") SFX.boat();
      else if (ev.type === "repair") SFX.repair();
      else if (ev.type === "finish") { /* results after a beat */ setTimeout(function () { if (run && run.over) showResults(); }, 900); }
    }
    while (run.teachQueue.length) showTeach(run.teachQueue.shift());
  }

  /* ---------- input ---------- */
  function aimAtPointer(ev) {
    var r = canvas.getBoundingClientRect();
    var x = (ev.clientX - r.left) / r.width * 2 - 1;
    var y = (ev.clientY - r.top) / r.height * 2 - 1;
    if (Math.hypot(x, y) > 0.04) run.beam.targetBearing = E.bearingOf(x, y);
  }
  var dragging = false;
  canvas.addEventListener("pointerdown", function (ev) { if (!run || paused || briefing) return; dragging = true; canvas.setPointerCapture(ev.pointerId); aimAtPointer(ev); });
  canvas.addEventListener("pointermove", function (ev) { if (dragging && run) aimAtPointer(ev); });
  canvas.addEventListener("pointerup", function () { dragging = false; });
  canvas.addEventListener("pointercancel", function () { dragging = false; });

  var keys = {};
  document.addEventListener("keydown", function (ev) {
    if (!run || currentTab !== "game") return;
    keys[ev.key.toLowerCase()] = true;
    if (ev.key === "1") setLens("gold");
    if (ev.key === "2") setLens("teal");
    if (ev.key === "3") setLens("crimson");
    if (ev.key.toLowerCase() === "b") doBell();
    if (ev.key.toLowerCase() === "r") doBoat();
    if (ev.key.toLowerCase() === "f") doRepair();
    if (ev.key === "Escape" || ev.key.toLowerCase() === "p") { if (paused) { paused = false; hideOverlay(); } else showPause(); }
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].indexOf(ev.key) >= 0) ev.preventDefault();
  });
  document.addEventListener("keyup", function (ev) { keys[ev.key.toLowerCase()] = false; });

  function holdButton(id, fn) {
    var el = $(id), iv = null;
    function start(ev) { ev.preventDefault(); fn(); iv = setInterval(fn, 90); }
    function stop() { if (iv) clearInterval(iv); iv = null; }
    el.addEventListener("pointerdown", start);
    el.addEventListener("pointerup", stop); el.addEventListener("pointerleave", stop); el.addEventListener("pointercancel", stop);
  }
  holdButton("aimL", function () { if (run) run.beam.targetBearing = E.normDeg(run.beam.targetBearing - 7); });
  holdButton("aimR", function () { if (run) run.beam.targetBearing = E.normDeg(run.beam.targetBearing + 7); });
  $("focusSlider").addEventListener("input", function () { if (run) run.beam.focus = $("focusSlider").value / 100; });

  function setLens(id) {
    if (run) run.beam.lens = id;
    document.querySelectorAll(".lensbtn").forEach(function (b) { b.classList.toggle("active", b.dataset.lens === id); });
  }
  document.querySelectorAll(".lensbtn").forEach(function (b) {
    b.addEventListener("click", function () { SFX.click(); setLens(b.dataset.lens); });
  });
  function doBell() {
    if (!run || paused || briefing || run.over) return;
    var res = E.ringBell(run);
    if (res.ok) { SFX.bell(); drainEvents(); } else SFX.deny();
  }
  function doBoat() {
    if (!run || paused || briefing || run.over) return;
    var res = E.launchBoat(run);
    if (res.ok) drainEvents();
    else { SFX.deny(); showRadio(res.reason === "away" ? "The boat is already away, keeper." : res.reason === "crew" ? "Crew too spent to launch. Let them recover." : "Mark a distress ship with the crimson beam first, then launch."); }
  }
  function doRepair() {
    if (!run || paused || briefing || run.over) return;
    var res = E.repair(run);
    if (res.ok) drainEvents(); else { SFX.deny(); showRadio("No repair actions left tonight."); }
  }
  $("bellBtn").addEventListener("click", doBell);
  $("boatBtn").addEventListener("click", doBoat);
  $("repairBtn").addEventListener("click", doRepair);

  /* ---------- HUD ---------- */
  var COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  function updateHUD() {
    if (!run) return;
    $("hudScore").textContent = "⭐ " + run.score;
    $("hudShips").textContent = "🚢 " + run.safe + "/" + run.night.encounters.length + (run.wrecked ? " · 💥" + run.wrecked : "");
    function meter(id, v, max) {
      var el = $(id); el.style.width = Math.max(0, Math.min(100, v / max * 100)) + "%";
      el.parentElement.classList.toggle("low", v / max < 0.22);
    }
    meter("mOil", run.oil, run.oilMax);
    meter("mHeat", run.heat, 100);
    meter("mCrew", run.crew, 100);
    meter("mLens", run.lensCondition, 100);
    var b = Math.round(run.beam.bearing);
    $("bearingRead").textContent = ("00" + b).slice(-3) + "° " + COMPASS[Math.round(b / 45) % 8];
    $("bearingDial").classList.toggle("brass", save.equippedDial === "dial-brass");
    $("bellBtn").disabled = run.bellCooldown > 0 || run.crew < 10;
    $("bellBtn").textContent = run.bellCooldown > 0 ? "🔔 " + Math.ceil(run.bellCooldown) + "s" : "🔔 Bell";
    var distressMarked = run.ships.some(function (s) { return s.state === "distress" && s.marked; });
    $("boatBtn").disabled = !!run.boat || run.crew < 20;
    $("boatBtn").classList.toggle("ready", distressMarked && !run.boat);
    $("boatBtn").textContent = run.boat ? "🚤 Away…" : "🚤 Rescue";
    $("repairBtn").disabled = run.repairActions <= 0;
    $("repairBtn").textContent = "🔧 Repair ×" + run.repairActions;
  }

  /* ---------- canvas art ---------- */
  function px(x) { return (x + 1) / 2 * W; }
  function py(y) { return (y + 1) / 2 * H; }
  function sc(v) { return v / 2 * W; }

  function drawShip(s, t) {
    var x = px(s.x), y = py(s.y);
    var heading = Math.atan2(s.vy, s.vx);
    ctx.save(); ctx.translate(x, y); ctx.rotate(heading);
    var L = sc(0.085) * (s.type === "cargo" ? 1.25 : s.type === "dark" ? 1.35 : 0.85);
    var Wd = L * 0.30;
    /* wake */
    if (s.state !== "distress") {
      ctx.fillStyle = "rgba(180,210,240,0.13)";
      ctx.beginPath(); ctx.moveTo(-L * 0.5, 0); ctx.lineTo(-L * 1.5, -Wd * 0.9); ctx.lineTo(-L * 1.5, Wd * 0.9); ctx.closePath(); ctx.fill();
    }
    /* hull */
    var hull = ctx.createLinearGradient(0, -Wd, 0, Wd);
    if (s.dark) { hull.addColorStop(0, "#05070c"); hull.addColorStop(0.5, "#0d1220"); hull.addColorStop(1, "#05070c"); }
    else { hull.addColorStop(0, "#3d4c63"); hull.addColorStop(0.5, "#5a6d8a"); hull.addColorStop(1, "#2c3850"); }
    ctx.fillStyle = hull;
    ctx.beginPath();
    ctx.moveTo(L * 0.55, 0); ctx.quadraticCurveTo(L * 0.3, -Wd, -L * 0.45, -Wd * 0.8);
    ctx.lineTo(-L * 0.55, 0); ctx.lineTo(-L * 0.45, Wd * 0.8);
    ctx.quadraticCurveTo(L * 0.3, Wd, L * 0.55, 0); ctx.fill();
    ctx.strokeStyle = s.dark ? "rgba(120,140,180,0.25)" : "rgba(232,207,148,0.55)";
    ctx.lineWidth = Math.max(1, W / 500); ctx.stroke();
    /* superstructure / sails */
    ctx.fillStyle = s.dark ? "#0a0f1a" : "#d8dfeb";
    if (s.type === "cargo") { ctx.fillRect(-L * 0.32, -Wd * 0.45, L * 0.3, Wd * 0.9); ctx.fillStyle = "#8a4a3a"; ctx.fillRect(L * 0.02, -Wd * 0.5, L * 0.22, Wd); }
    else if (s.type === "fishing") { ctx.fillRect(-L * 0.1, -Wd * 0.4, L * 0.24, Wd * 0.8); }
    else if (s.type === "sloop") {
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-L * 0.35, -Wd * 1.15); ctx.lineTo(-L * 0.35, Wd * 0.2); ctx.closePath();
      ctx.fillStyle = "rgba(240,238,230,0.92)"; ctx.fill();
    }
    ctx.restore();

    /* lights + signal */
    if (!s.dark) {
      var lens = D.LENSES[s.lens];
      var pulse = 0.65 + 0.35 * Math.sin(t * (s.distress ? 7 : 2.4) + s.x * 20);
      ctx.save();
      ctx.shadowColor = lens.color; ctx.shadowBlur = 16 * pulse;
      ctx.fillStyle = lens.color;
      ctx.beginPath(); ctx.arc(x, y - sc(0.028), Math.max(3, W * 0.008) * pulse, 0, 6.29); ctx.fill();
      ctx.restore();
      ctx.fillStyle = "rgba(255,240,200,0.9)";
      ctx.beginPath(); ctx.arc(x + sc(0.02), y + sc(0.012), Math.max(1.6, W * 0.004), 0, 6.29); ctx.fill();
      /* signal label: icon + name, never colour alone */
      ctx.font = "600 " + Math.max(11, W * 0.026) + "px system-ui";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(4,9,18,0.72)";
      var label = lens.icon + " " + s.name;
      var tw = ctx.measureText(label).width;
      ctx.fillRect(x - tw / 2 - 6, y - sc(0.085), tw + 12, Math.max(16, W * 0.04));
      ctx.fillStyle = lens.color;
      ctx.fillText(label, x, y - sc(0.085) + Math.max(12, W * 0.03));
    } else {
      ctx.font = "600 " + Math.max(11, W * 0.026) + "px system-ui"; ctx.textAlign = "center";
      ctx.fillStyle = "rgba(160,175,205,0.85)";
      ctx.fillText("🌑 no lights", x, y - sc(0.07));
    }

    /* guidance ring + deadline arc */
    if ((s.state === "approaching" || s.state === "distress") && !s.dark) {
      var r = sc(0.075);
      ctx.lineWidth = Math.max(3, W * 0.008);
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.stroke();
      if (s.hold > 0) {
        ctx.strokeStyle = s.marked ? "#5fe3c8" : s.guiding ? "#ffd98a" : "rgba(255,217,138,0.6)";
        ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.min(1, s.holdProgress / s.hold)); ctx.stroke();
      }
      var remain = Math.max(0, 1 - s.age / s.deadline);
      ctx.lineWidth = Math.max(2, W * 0.005);
      ctx.strokeStyle = remain < 0.25 ? "#ff7a6b" : "rgba(157,177,201,0.7)";
      ctx.beginPath(); ctx.arc(x, y, r + sc(0.018), -Math.PI / 2, -Math.PI / 2 + 6.283 * remain); ctx.stroke();
      if (s.marked) { ctx.font = Math.max(14, W * 0.04) + "px system-ui"; ctx.fillText("🚤", x, y + sc(0.11)); }
    }
    if (s.state === "guided" || s.state === "safe") {
      ctx.font = Math.max(14, W * 0.04) + "px system-ui"; ctx.textAlign = "center";
      ctx.fillText("✅", x, y - sc(0.07));
    }
    if (s.state === "wrecked") {
      ctx.font = Math.max(16, W * 0.05) + "px system-ui"; ctx.textAlign = "center";
      ctx.fillText("💥", x, y);
    }
  }

  function draw() {
    if (!run) return;
    var t = performance.now() / 1000;
    var rm = save.settings.reducedMotion;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (shake > 0.2) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.86; }

    /* sea */
    var sea = ctx.createRadialGradient(W / 2, H / 2, W * 0.05, W / 2, H / 2, W * 0.75);
    sea.addColorStop(0, "#122a47"); sea.addColorStop(0.55, "#0b1d36"); sea.addColorStop(1, "#050e1e");
    ctx.fillStyle = sea; ctx.fillRect(-20, -20, W + 40, H + 40);

    /* compass rings + sectors */
    ctx.strokeStyle = "rgba(157,177,201,0.14)"; ctx.lineWidth = 1;
    [0.33, 0.66, 0.98].forEach(function (r) { ctx.beginPath(); ctx.arc(W / 2, H / 2, sc(r), 0, 6.29); ctx.stroke(); });
    ctx.fillStyle = "rgba(157,177,201,0.55)";
    ctx.font = "600 " + Math.max(11, W * 0.028) + "px Georgia"; ctx.textAlign = "center";
    COMPASS.forEach(function (c, i) {
      var p = E.posAt(i * 45, 1.04);
      ctx.fillText(c, px(p.x), py(p.y) + 4);
      var a = E.posAt(i * 45, 0.14), b2 = E.posAt(i * 45, 0.98);
      ctx.strokeStyle = "rgba(157,177,201,0.07)";
      ctx.beginPath(); ctx.moveTo(px(a.x), py(a.y)); ctx.lineTo(px(b2.x), py(b2.y)); ctx.stroke();
    });

    /* waves */
    if (!rm) {
      ctx.strokeStyle = "rgba(140,180,225,0.10)"; ctx.lineWidth = Math.max(1, W / 600);
      for (var i = 0; i < 46; i++) {
        var wx = ((i * 137.5 + t * 9) % W), wy = (i * 89.3) % H;
        ctx.beginPath(); ctx.arc(wx, wy, W * 0.016, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }
    }
    /* stars reflected / sky rim */
    stars.forEach(function (s) {
      ctx.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.7 + s.tw));
      ctx.fillStyle = "#dfe9ff";
      ctx.fillRect(s.x * W, s.y * H * 0.22, s.s, s.s);
    });
    ctx.globalAlpha = 1;
    /* moon */
    ctx.save(); ctx.shadowColor = "#e8eefc"; ctx.shadowBlur = 26;
    ctx.fillStyle = "#eef2fb"; ctx.beginPath(); ctx.arc(W * 0.86, H * 0.09, W * 0.028, 0, 6.29); ctx.fill(); ctx.restore();
    ctx.fillStyle = "#0b1d36"; ctx.beginPath(); ctx.arc(W * 0.872, H * 0.082, W * 0.024, 0, 6.29); ctx.fill();

    /* harbour channel */
    ctx.save();
    ctx.strokeStyle = "rgba(95,227,200,0.20)"; ctx.lineWidth = sc(0.10); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(px(-0.62), py(0.85)); ctx.quadraticCurveTo(px(-0.35), py(0.45), px(-0.12), py(0.18)); ctx.stroke();
    ctx.restore();
    ctx.font = Math.max(12, W * 0.032) + "px system-ui"; ctx.textAlign = "center";
    ctx.fillText("⚓", px(-0.62), py(0.85));

    /* rocks + buoys */
    rocks.forEach(function (r) {
      ctx.save(); ctx.translate(px(r.x), py(r.y)); ctx.rotate(r.rot);
      ctx.fillStyle = "#1a2436"; ctx.strokeStyle = "rgba(190,205,230,0.35)"; ctx.lineWidth = 1;
      ctx.beginPath();
      for (var k = 0; k < 7; k++) {
        var a = k / 7 * 6.283, rr = sc(r.s) * (0.7 + ((k * 37) % 10) / 22);
        var vx = Math.cos(a) * rr, vy = Math.sin(a) * rr * 0.75;
        if (k === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    });
    buoys.forEach(function (b) {
      var on = Math.sin(t * 2.2 + b.ph) > 0.55;
      ctx.fillStyle = "#7a3a2e"; ctx.beginPath(); ctx.arc(px(b.x), py(b.y), Math.max(3, W * 0.009), 0, 6.29); ctx.fill();
      if (on) { ctx.save(); ctx.shadowColor = "#ff9a7a"; ctx.shadowBlur = 12; ctx.fillStyle = "#ffb59a";
        ctx.beginPath(); ctx.arc(px(b.x), py(b.y), Math.max(2, W * 0.006), 0, 6.29); ctx.fill(); ctx.restore(); }
    });

    /* island */
    var isl = ctx.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, sc(0.20));
    isl.addColorStop(0, "#2c3a52"); isl.addColorStop(0.7, "#1b2740"); isl.addColorStop(1, "rgba(20,32,52,0)");
    ctx.fillStyle = isl; ctx.beginPath(); ctx.arc(W / 2, H / 2, sc(0.20), 0, 6.29); ctx.fill();
    ctx.strokeStyle = "rgba(210,225,245,0.28)"; ctx.lineWidth = Math.max(1.5, W / 400);
    ctx.beginPath(); ctx.arc(W / 2, H / 2, sc(0.145) + (rm ? 0 : Math.sin(t * 1.4) * 2), 0, 6.29); ctx.stroke();

    /* beam (under ships' labels, over sea) */
    var bs = E.beamStats(run.beam.focus, !!save.upgrades.lens1);
    var lit = run.beam.on && !run.overheated && run.oil > 0;
    var lensColor = D.LENSES[run.beam.lens].color;
    if (lit) {
      var brg = run.beam.bearing * Math.PI / 180;
      var dirx = Math.sin(brg), diry = -Math.cos(brg);
      var half = bs.halfAngleDeg * Math.PI / 180;
      var len = sc(bs.revealDist);
      var flicker = rm ? 1 : 0.94 + 0.06 * Math.sin(t * 23) * Math.sin(t * 7.3);
      var grad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, len);
      grad.addColorStop(0, hexA(lensColor, 0.55 * flicker));
      grad.addColorStop(0.45, hexA(lensColor, 0.26 * flicker));
      grad.addColorStop(1, hexA(lensColor, 0));
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(W / 2, H / 2);
      ctx.arc(W / 2, H / 2, len, Math.atan2(diry, dirx) - half, Math.atan2(diry, dirx) + half);
      ctx.closePath(); ctx.fill();
      /* bright core */
      ctx.strokeStyle = hexA(lensColor, 0.5 * flicker); ctx.lineWidth = Math.max(2, W * 0.006);
      ctx.beginPath(); ctx.moveTo(W / 2, H / 2);
      ctx.lineTo(W / 2 + dirx * len * 0.92, H / 2 + diry * len * 0.92); ctx.stroke();
      /* reticle at beam end */
      ctx.strokeStyle = hexA(lensColor, 0.85); ctx.lineWidth = Math.max(1.5, W / 450);
      ctx.beginPath(); ctx.arc(W / 2 + dirx * len * 0.8, H / 2 + diry * len * 0.8, W * 0.022, 0, 6.29); ctx.stroke();
    }

    /* ships: revealed drawn fully, unrevealed as bearing blips */
    run.ships.forEach(function (s) {
      if (s.state === "gone") return;
      if (s.revealed || s.state === "guided" || s.state === "wrecked" || s.state === "repelled") drawShip(s, t);
      else {
        var p = E.posAt(E.shipBearing(s), 0.97);
        var blink = 0.45 + 0.55 * Math.abs(Math.sin(t * 3 + s.x * 10));
        ctx.save(); ctx.globalAlpha = blink;
        ctx.fillStyle = s.dark ? "#8fa3bd" : D.LENSES[s.lens].color;
        ctx.beginPath(); ctx.arc(px(p.x), py(p.y), Math.max(4, W * 0.011), 0, 6.29); ctx.fill();
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(px(p.x), py(p.y), Math.max(8, W * 0.02), 0, 6.29); ctx.stroke();
        ctx.restore();
        ctx.font = "600 " + Math.max(10, W * 0.024) + "px system-ui"; ctx.textAlign = "center";
        ctx.fillStyle = "rgba(220,232,250,0.9)";
        ctx.fillText((s.dark ? "🌑" : D.LENSES[s.lens].icon) + " " + Math.round(E.shipBearing(s)) + "°", px(p.x), py(p.y) - W * 0.032);
      }
    });

    /* rescue boat */
    if (run.boat) {
      var bx = px(run.boat.x), by = py(run.boat.y);
      ctx.font = Math.max(18, W * 0.05) + "px system-ui"; ctx.textAlign = "center";
      ctx.fillText("🚤", bx, by + 6);
      ctx.strokeStyle = "rgba(180,220,255,0.35)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(bx, by, W * 0.03 + (rm ? 0 : Math.sin(t * 4) * 2), 0, 6.29); ctx.stroke();
    }

    /* lighthouse tower */
    drawTower(t, lit, lensColor);

    /* fog overlay: denser away from beam & centre */
    var fogAmt = 0.34 + Math.min(0.3, run.t / 700);
    fogBlobs.forEach(function (f, i) {
      var a = f.a + (rm ? 0 : t * f.sp);
      var fx = W / 2 + Math.cos(a) * sc(f.d), fy = H / 2 + Math.sin(a) * sc(f.d);
      var fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, sc(f.rad));
      fg.addColorStop(0, "rgba(168,186,214," + (fogAmt * 0.5) + ")");
      fg.addColorStop(1, "rgba(168,186,214,0)");
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(fx, fy, sc(f.rad), 0, 6.29); ctx.fill();
    });
    /* vignette */
    var vg = ctx.createRadialGradient(W / 2, H / 2, W * 0.42, W / 2, H / 2, W * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(2,5,12,0.55)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    if (run.overheated) {
      ctx.font = "700 " + Math.max(14, W * 0.038) + "px system-ui"; ctx.textAlign = "center";
      ctx.fillStyle = "#ff9a7a";
      ctx.fillText("🌡️ LAMP OVERHEATED — COOLING", W / 2, H * 0.16);
    } else if (run.oil <= 0) {
      ctx.font = "700 " + Math.max(14, W * 0.038) + "px system-ui"; ctx.textAlign = "center";
      ctx.fillStyle = "#ff9a7a";
      ctx.fillText("🛢️ OIL EMPTY — BELL & BOAT ONLY", W / 2, H * 0.16);
    }
  }

  function hexA(hex, a) {
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }

  function drawTower(t, lit, lensColor) {
    var cx = W / 2, cy = H / 2, u = W / 800;
    ctx.save(); ctx.translate(cx, cy);
    /* shadow */
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath(); ctx.ellipse(10 * u, 46 * u, 52 * u, 14 * u, 0, 0, 6.29); ctx.fill();
    /* keeper's cottage */
    ctx.fillStyle = "#24334e"; ctx.fillRect(26 * u, 18 * u, 52 * u, 30 * u);
    ctx.fillStyle = "#16233a";
    ctx.beginPath(); ctx.moveTo(22 * u, 18 * u); ctx.lineTo(52 * u, 2 * u); ctx.lineTo(82 * u, 18 * u); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffca7a";
    ctx.shadowColor = "#ffca7a"; ctx.shadowBlur = 12;
    ctx.fillRect(40 * u, 28 * u, 10 * u, 12 * u); ctx.fillRect(60 * u, 28 * u, 10 * u, 12 * u);
    ctx.shadowBlur = 0;
    /* tower: tapered, banded */
    var bands = save.equippedPaint === "paint-crimson" ? ["#e8e2d4", "#a83a32"]
      : save.equippedPaint === "paint-teal" ? ["#e8e2d4", "#2b7a68"] : ["#e8e2d4", "#31435f"];
    var topW = 15 * u, botW = 26 * u, topY = -88 * u, botY = 48 * u, rows = 5;
    for (var i = 0; i < rows; i++) {
      var y0 = topY + (botY - topY) * i / rows, y1 = topY + (botY - topY) * (i + 1) / rows;
      var w0 = topW + (botW - topW) * i / rows, w1 = topW + (botW - topW) * (i + 1) / rows;
      var g = ctx.createLinearGradient(-w1, 0, w1, 0);
      g.addColorStop(0, shade(bands[i % 2], -38)); g.addColorStop(0.45, bands[i % 2]); g.addColorStop(1, shade(bands[i % 2], -55));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-w0, y0); ctx.lineTo(w0, y0); ctx.lineTo(w1, y1); ctx.lineTo(-w1, y1); ctx.closePath(); ctx.fill();
    }
    /* door + windows */
    ctx.fillStyle = "#101a2c"; ctx.fillRect(-7 * u, 26 * u, 14 * u, 22 * u);
    ctx.fillStyle = "#ffd98a";
    [-58, -22, 12].forEach(function (wy) { ctx.fillRect(-4 * u, wy * u, 8 * u, 11 * u); });
    /* gallery + lamp room */
    ctx.fillStyle = "#1b2740"; ctx.fillRect(-24 * u, -98 * u, 48 * u, 10 * u);
    ctx.strokeStyle = "rgba(201,164,92,0.8)"; ctx.lineWidth = Math.max(1, 1.6 * u);
    ctx.strokeRect(-24 * u, -98 * u, 48 * u, 10 * u);
    if (lit) { ctx.save(); ctx.shadowColor = lensColor; ctx.shadowBlur = 42; }
    ctx.fillStyle = lit ? lensColor : "#3a465e";
    ctx.fillRect(-13 * u, -122 * u, 26 * u, 24 * u);
    if (lit) ctx.restore();
    ctx.strokeStyle = "#0d1626"; ctx.lineWidth = Math.max(1, 2 * u);
    ctx.strokeRect(-13 * u, -122 * u, 26 * u, 24 * u);
    ctx.beginPath(); ctx.moveTo(0, -122 * u); ctx.lineTo(0, -98 * u); ctx.stroke();
    /* roof */
    ctx.fillStyle = "#16233a";
    ctx.beginPath(); ctx.moveTo(-19 * u, -122 * u); ctx.lineTo(0, -142 * u); ctx.lineTo(19 * u, -122 * u); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(201,164,92,0.7)"; ctx.stroke();
    ctx.restore();
  }
  function shade(hex, amt) {
    var r = Math.max(0, Math.min(255, parseInt(hex.slice(1, 3), 16) + amt));
    var g = Math.max(0, Math.min(255, parseInt(hex.slice(3, 5), 16) + amt));
    var b = Math.max(0, Math.min(255, parseInt(hex.slice(5, 7), 16) + amt));
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  /* ---------- main loop ---------- */
  function loop(ts) {
    if (!run) return;
    raf = requestAnimationFrame(loop);
    var dt = Math.min(0.1, (ts - lastTs) / 1000 || 0);
    lastTs = ts;
    if (!paused && !briefing) {
      /* held keys */
      if (keys["arrowleft"] || keys["a"]) run.beam.targetBearing = E.normDeg(run.beam.targetBearing - 95 * dt);
      if (keys["arrowright"] || keys["d"]) run.beam.targetBearing = E.normDeg(run.beam.targetBearing + 95 * dt);
      if (keys["arrowup"] || keys["w"]) { run.beam.focus = E.clamp(run.beam.focus + 0.55 * dt, 0, 1); $("focusSlider").value = Math.round(run.beam.focus * 100); }
      if (keys["arrowdown"] || keys["s"]) { run.beam.focus = E.clamp(run.beam.focus - 0.55 * dt, 0, 1); $("focusSlider").value = Math.round(run.beam.focus * 100); }
      if (!run.over) { E.step(run, dt, save); drainEvents(); }
      if (radioTimer > 0) { radioTimer -= dt; if (radioTimer <= 0) $("radioBox").hidden = true; }
      if (teachTimer > 0) { teachTimer -= dt; if (teachTimer <= 0) $("teachBox").hidden = true; }
    }
    draw(); updateHUD();
  }

  /* deep links: ?seed=YYYYMMDD&challenge=daily (Passport daily) */
  syncMute(); renderMenus();
  var qs = new URLSearchParams(location.search);
  if (qs.get("challenge") === "daily") {
    var d = new Date().toISOString().slice(0, 10);
    startRun(E.generatedNight(E.seedFromString("lanternwatch-" + d), 8), "daily", E.seedFromString(d));
  }
})();
