/* Castlefall Siege — game.js (rendering/input/audio). Marker: castlefall-1 */
(function () {
  "use strict";
  var E = window.Castlefall;
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("board"), ctx = canvas.getContext("2d");
  var profile = E.loadProfile(window.localStorage);
  var game = null, paused = false, raf = null, lastTs = 0;
  var aim = null; // {angle, power} while dragging
  var armAnim = 0, shake = 0, particles = [], floaters = [], bannerTimer = 0;
  var clouds = [];
  for (var ci = 0; ci < 7; ci++) clouds.push({ x: (ci * 197) % 1280, y: 40 + (ci * 53) % 150, s: 0.7 + (ci % 3) * 0.35 });

  /* ---------- audio (synthesized, no assets) ---------- */
  var AC = null;
  function audio() {
    if (!profile.sound) return null;
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (AC.state === "suspended") AC.resume();
    return AC;
  }
  function tone(freq, dur, type, vol, slideTo) {
    var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.15, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  }
  function noise(dur, vol, freq) {
    var ac = audio(); if (!ac) return;
    var n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = ac.createBufferSource(); src.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq || 800;
    var g = ac.createGain(); g.gain.value = vol || 0.25;
    src.connect(f); f.connect(g); g.connect(ac.destination); src.start();
  }
  var SFX = {
    launch: function () { noise(0.35, 0.18, 1600); tone(220, 0.3, "triangle", 0.12, 660); },
    hit: function (p) { noise(0.16, Math.min(0.4, 0.1 + p / 2200), 700); tone(90, 0.18, "sine", 0.22, 45); },
    crash: function () { noise(0.28, 0.3, 500); },
    breakB: function () { noise(0.22, 0.26, 1100); tone(160, 0.2, "square", 0.07, 60); },
    explosion: function () { noise(0.7, 0.55, 320); tone(70, 0.7, "sine", 0.4, 30); },
    knight: function () { tone(880, 0.16, "triangle", 0.16, 1320); setTimeout(function () { tone(1174, 0.22, "triangle", 0.16); }, 90); },
    fire: function () { noise(0.4, 0.2, 2400); },
    frost: function () { tone(1560, 0.3, "sine", 0.12, 2340); },
    split: function () { tone(520, 0.18, "triangle", 0.14, 1040); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { tone(f, 0.4, "triangle", 0.18); }, i * 140); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { setTimeout(function () { tone(f, 0.45, "triangle", 0.16); }, i * 200); }); },
    click: function () { tone(660, 0.07, "triangle", 0.1); },
    coin: function () { tone(1318, 0.12, "square", 0.07); setTimeout(function () { tone(1760, 0.2, "square", 0.07); }, 70); }
  };

  /* ---------- profile / wallet ---------- */
  function persist() { E.saveProfile(window.localStorage, profile); refreshWallet(); }
  function refreshWallet() {
    $("coins-total").textContent = "🪙 " + profile.coins;
    $("stars-total").textContent = "⭐ " + E.totalStars(profile) + "/120";
    $("btn-sound").textContent = profile.sound ? "🔊" : "🔇";
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add("hidden"); }, 2600);
  }
  function banner(msg) {
    var b = $("banner"); b.textContent = msg; b.classList.remove("hidden"); bannerTimer = 1.6;
  }

  /* ---------- menu ---------- */
  function renderMenu() {
    refreshWallet();
    var wrap = $("worlds"); wrap.innerHTML = "";
    E.WORLDS.forEach(function (world, wi) {
      var sec = document.createElement("section"); sec.className = "world";
      var h = document.createElement("h2"); h.textContent = world.icon + " " + world.name; sec.appendChild(h);
      var story = document.createElement("p"); story.className = "wstory"; story.textContent = world.story; sec.appendChild(story);
      var lv = document.createElement("div"); lv.className = "levels";
      for (var n = 0; n < 8; n++) {
        (function (idx) {
          var def = E.levelDef(idx);
          var locked = idx + 1 > profile.unlocked;
          var stars = profile.stars[idx] || 0;
          var btn = document.createElement("button");
          btn.className = "level-btn" + (locked ? " locked" : "") + (def.boss ? " boss" : "");
          btn.innerHTML = "<div class='ln'>" + (wi + 1) + "-" + (n + 1) + (def.boss ? " 👑 BOSS" : "") + "</div>" +
            "<div class='lname'>" + (locked ? "🔒 " : "") + def.name + "</div>" +
            "<div class='lstars'>" + "★".repeat(stars) + "☆".repeat(3 - stars) + "</div>";
          btn.addEventListener("click", function () {
            if (locked) { toast("Win the previous castle to unlock this one."); return; }
            SFX.click(); startLevel(idx);
          });
          lv.appendChild(btn);
        })(wi * 8 + n);
      }
      sec.appendChild(lv); wrap.appendChild(sec);
    });
    $("btn-continue").textContent = "▶ Continue — " + E.levelDef(Math.min(39, profile.unlocked - 1)).name;
  }

  /* ---------- modals ---------- */
  function showModal(html) { $("modal").innerHTML = html; $("modal-back").classList.remove("hidden"); }
  function hideModal() { $("modal-back").classList.add("hidden"); }
  $("modal-back").addEventListener("click", function (e) { if (e.target === $("modal-back")) hideModal(); });

  function showHow() {
    var rows = Object.keys(E.AMMO).map(function (k) {
      var a = E.AMMO[k]; return "<tr><td>" + a.icon + " " + a.name + "</td><td>" + a.desc + "</td></tr>";
    }).join("");
    showModal("<h2>📖 How to play</h2>" +
      "<p><b>Drag back</b> from anywhere near the catapult to aim — the dotted arc shows the flight, a longer drag means more power. <b>Release</b> to loose.</p>" +
      "<p>Knock out <b>every knight 🛡️</b> before your shots run out. Castles are real physics: knock out posts, drop slabs, chain powder barrels 💥. Wind 🍃 pushes your shot — check the HUD.</p>" +
      "<table>" + rows + "</table>" +
      "<p>Win coins, buy upgrades, earn up to ⭐⭐⭐ per castle: win, keep a shot spare, beat the score target.</p>" +
      "<div class='row'><button class='btn big' id='m-close'>To the siege!</button></div>");
    $("m-close").addEventListener("click", hideModal);
  }
  function showShop() {
    var rows = Object.keys(E.UPGRADES).map(function (k) {
      var u = E.UPGRADES[k], lvl = profile.upgrades[k] || 0;
      var maxed = lvl >= u.max, cost = maxed ? null : E.upgradeCost(k, lvl);
      return "<div class='upgrade-row'><div class='uic'>" + u.icon + "</div><div class='uinfo'>" +
        "<div class='uname'>" + u.name + "</div><div class='udesc'>" + u.desc + "</div>" +
        "<div class='pips'>" + "●".repeat(lvl) + "○".repeat(u.max - lvl) + "</div></div>" +
        "<button class='btn' data-up='" + k + "'" + (maxed || profile.coins < cost ? " disabled" : "") + ">" +
        (maxed ? "MAX" : "🪙 " + cost) + "</button></div>";
    }).join("");
    showModal("<h2>🛠️ Siege Upgrades</h2><p>Coins: 🪙 " + profile.coins + " — earned by winning castles, never bought.</p>" + rows +
      "<div class='row'><button class='btn alt' id='m-close'>Close</button></div>");
    $("m-close").addEventListener("click", hideModal);
    Array.prototype.forEach.call(document.querySelectorAll("[data-up]"), function (btn) {
      btn.addEventListener("click", function () {
        var res = E.buyUpgrade(profile, btn.getAttribute("data-up"));
        if (res.ok) { SFX.coin(); persist(); toast("Upgrade fitted! Level " + res.lvl); showShop(); }
        else toast(res.why === "coins" ? "Not enough coins yet — win more castles." : "Already maxed.");
      });
    });
  }

  /* ---------- game flow ---------- */
  function startLevel(idx) {
    game = E.createGame(idx, profile);
    paused = false; aim = null; particles = []; floaters = []; shake = 0;
    $("screen-menu").classList.add("hidden");
    $("screen-game").classList.remove("hidden");
    $("btn-pause").textContent = "⏸";
    var def = game.def;
    $("hud-level").textContent = (def.world + 1) + "-" + (def.n + 1) + " " + def.name;
    $("hud-wind").textContent = def.wind === 0 ? "🍃 calm" :
      "🍃 " + (def.wind > 0 ? "→" : "←") + " " + Math.abs(def.wind);
    refreshHud();
    banner(def.boss ? "👑 " + def.name : def.name);
    if (!raf) { lastTs = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function quitToMenu() {
    game = null; aim = null;
    $("screen-game").classList.add("hidden");
    $("screen-menu").classList.remove("hidden");
    renderMenu();
  }
  function refreshHud() {
    if (!game) return;
    $("hud-score").textContent = E.finalScore(game);
    $("hud-knights").textContent = game.knightsDown + "/" + game.knightsTotal;
    $("hud-ammo").innerHTML = game.ammo.map(function (a, i) {
      var cls = i < game.shotIdx ? "used" : (i === game.shotIdx ? "next" : "");
      return "<span class='" + cls + "' title='" + E.AMMO[a].name + "'>" + E.AMMO[a].icon + "</span>";
    }).join("");
  }
  function onWin() {
    var stars = E.starsFor(game), score = E.finalScore(game), idx = game.idx;
    var firstWin = !(profile.stars[idx] > 0);
    profile.stars[idx] = Math.max(profile.stars[idx] || 0, stars);
    profile.best[idx] = Math.max(profile.best[idx] || 0, score);
    profile.unlocked = Math.max(profile.unlocked, Math.min(40, idx + 2));
    profile.coins += game.coinsEarned;
    profile.totalWins++;
    persist();
    if (window.ArcadePassport) {
      window.ArcadePassport.submitResult({
        game: "castlefall-siege", score: score, completed: true,
        medal: stars >= 3 ? "gold" : stars === 2 ? "silver" : "bronze"
      });
    }
    SFX.win();
    var last = idx >= 39;
    showModal("<h2>" + (last ? "👑 The Ember Crown is yours!" : "🏰 Castle fallen!") + "</h2>" +
      "<div class='bigstars'>" + "★".repeat(stars) + "☆".repeat(3 - stars) + "</div>" +
      "<p>" + (last ? "Moonspire Throne has fallen. Baron Bitter flees into the night, the Crown returns to Greenvale, and Mira finally gets a day off. Campaign complete — replay any castle for three stars!" :
        (firstWin ? "The road home opens a little wider." : "Even better than last time, Captain.")) + "</p>" +
      "<table><tr><td>Score</td><td><b>" + score + "</b> (⭐⭐⭐ at " + game.def.starScore + ")</td></tr>" +
      "<tr><td>Shots spare</td><td>" + E.shotsLeft(game) + "</td></tr>" +
      "<tr><td>Coins earned</td><td>🪙 " + game.coinsEarned + "</td></tr></table>" +
      "<div class='row'>" +
      (last ? "" : "<button class='btn big' id='m-next'>Next castle ▶</button>") +
      "<button class='btn alt' id='m-replay'>↻ Replay</button>" +
      "<button class='btn alt' id='m-map'>🗺️ Map</button></div>");
    if (!last) $("m-next").addEventListener("click", function () { hideModal(); startLevel(idx + 1); });
    $("m-replay").addEventListener("click", function () { hideModal(); startLevel(idx); });
    $("m-map").addEventListener("click", function () { hideModal(); quitToMenu(); });
  }
  function onLose() {
    SFX.lose();
    profile.coins += Math.floor(game.coinsEarned / 2); persist();
    showModal("<h2>🛡️ The castle holds…</h2>" +
      "<p>" + (game.knightsTotal - game.knightsDown) + " knight(s) still standing. Aim for posts and barrels — gravity is your second catapult.</p>" +
      "<div class='row'><button class='btn big' id='m-replay'>↻ Try again</button>" +
      "<button class='btn alt' id='m-map'>🗺️ Map</button></div>");
    $("m-replay").addEventListener("click", function () { hideModal(); startLevel(game.idx); });
    $("m-map").addEventListener("click", function () { hideModal(); quitToMenu(); });
  }

  /* ---------- particles / floaters ---------- */
  function burst(x, y, n, colors, speed, life, grav) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, s = (0.3 + Math.random() * 0.7) * speed;
      particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.35,
        life: life * (0.5 + Math.random() * 0.8), maxLife: life,
        color: colors[(Math.random() * colors.length) | 0], size: 2 + Math.random() * 4, grav: grav == null ? 620 : grav });
    }
  }
  function floater(x, y, text, color) { floaters.push({ x: x, y: y, text: text, color: color || "#f4c95d", life: 1.3 }); }
  var MAT_COLORS = { wood: ["#a4713c", "#8a5a2e", "#c08a4a"], stone: ["#8d94a6", "#6e7588", "#aab2c4"], iron: ["#4a5064", "#39405a", "#6a7290"], glass: ["#bfe8f2", "#8fd4e8", "#e2f6fb"] };

  function handleEvents(events) {
    events.forEach(function (ev) {
      switch (ev.kind) {
        case "launch": SFX.launch(); armAnim = 1; burst(E.CATAPULT.x, E.CATAPULT.y + 30, 10, ["#c9b896", "#a98f62"], 120, 0.6); break;
        case "hit": SFX.hit(ev.power); burst(ev.x, ev.y, 8, MAT_COLORS[ev.mat] || ["#d8d0b8"], 200, 0.55); break;
        case "crash": SFX.crash(); burst(ev.x, ev.y, 7, ["#c9b896", "#9a8a6a"], 150, 0.6); break;
        case "thud": noise(0.12, 0.14, 420); burst(ev.x, ev.y + 8, 6, ["#c9b896"], 110, 0.5); break;
        case "break": SFX.breakB(); burst(ev.x, ev.y, 16, MAT_COLORS[ev.mat] || ["#fff"], 260, 0.8); floater(ev.x, ev.y - 16, "+" + E.MATS[ev.mat].score); break;
        case "barrel": floater(ev.x, ev.y - 24, "+300 💥", "#ffb347"); break;
        case "explosion":
          SFX.explosion(); shake = Math.min(16, 6 + ev.radius / 16);
          burst(ev.x, ev.y, 42, ["#ff8c42", "#ffb347", "#f4c95d", "#5a4a3a"], 430, 0.9);
          break;
        case "knightDown":
          SFX.knight(); burst(ev.x, ev.y, 22, ["#f4c95d", "#fff2c8", "#d9a441"], 300, 1.0, 420);
          floater(ev.x, ev.y - 34, ev.king ? "+2000 👑" : "+1000 🛡️", "#ffe9a8");
          banner(game.knightsDown >= game.knightsTotal ? "🏰 Castle fallen!" : "🛡️ Knight down! " + game.knightsDown + "/" + game.knightsTotal);
          break;
        case "fireHit": SFX.fire(); burst(ev.x, ev.y, 14, ["#ff8c42", "#ffb347", "#e85a2a"], 220, 0.7, -160); break;
        case "frost": SFX.frost(); burst(ev.x, ev.y, 16, ["#bfe8f2", "#e2f6fb", "#8fd4e8"], 240, 0.8, 200); break;
        case "split": SFX.split(); burst(ev.x, ev.y, 8, ["#fff2c8"], 140, 0.4, 0); break;
        case "ready": refreshHud(); break;
        case "won": refreshHud(); setTimeout(onWin, 650); break;
        case "lost": refreshHud(); setTimeout(onLose, 650); break;
      }
    });
    refreshHud();
  }

  /* ---------- input: drag to aim ---------- */
  function canvasPos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * E.W / r.width, y: (e.clientY - r.top) * E.H / r.height };
  }
  var dragStart = null;
  canvas.addEventListener("pointerdown", function (e) {
    if (!game || paused) return;
    audio();
    var p = canvasPos(e);
    if (game.phase === "flying") { // tap to split triple
      game.projectiles.forEach(function (pr) { E.splitProjectile(game, pr); });
      handleEvents(game.events.splice(0));
      return;
    }
    if (game.phase !== "aim") return;
    dragStart = p; aim = { angle: 45, power: 0.4 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!dragStart || !game || game.phase !== "aim") return;
    var p = canvasPos(e);
    // pull back like a sling: drag left/down from start = launch right/up
    var dx = dragStart.x - p.x, dy = p.y - dragStart.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var angle = Math.atan2(Math.max(6, dy + 40), Math.max(10, dx + 60)) * 180 / Math.PI;
    aim = { angle: Math.max(8, Math.min(82, angle)), power: Math.max(0.12, Math.min(1, dist / 300)) };
  });
  function endDrag() {
    if (!dragStart) return;
    dragStart = null;
    if (game && game.phase === "aim" && aim && aim.power > 0.14) {
      E.launch(game, aim.angle, aim.power);
      handleEvents(game.events.splice(0));
    }
    aim = null;
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", function () { dragStart = null; aim = null; });
  document.addEventListener("keydown", function (e) {
    if (!game) return;
    if (e.key === "r" || e.key === "R") startLevel(game.idx);
    if (e.key === "Escape") quitToMenu();
    if (e.key === " " && game.phase === "flying") {
      e.preventDefault();
      game.projectiles.forEach(function (pr) { E.splitProjectile(game, pr); });
      handleEvents(game.events.splice(0));
    }
  });

  /* ---------- drawing ---------- */
  function drawBlock(b) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    var w = b.w, h = b.h, dmg = 1 - b.hp / b.maxHp;
    var base = { wood: "#9a6836", stone: "#7d8499", iron: "#454d66", glass: "rgba(160,220,238,0.75)" }[b.mat];
    var edge = { wood: "#6e4820", stone: "#565e73", iron: "#2e3448", glass: "#dff6fc" }[b.mat];
    ctx.fillStyle = base; ctx.strokeStyle = edge; ctx.lineWidth = 2;
    roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,0.22)"; ctx.lineWidth = 1.4;
    if (b.mat === "wood") {
      ctx.beginPath();
      if (w > h) { ctx.moveTo(-w / 2 + 4, -h / 6); ctx.lineTo(w / 2 - 4, -h / 6); ctx.moveTo(-w / 2 + 4, h / 6); ctx.lineTo(w / 2 - 4, h / 6); }
      else { ctx.moveTo(-w / 6, -h / 2 + 4); ctx.lineTo(-w / 6, h / 2 - 4); ctx.moveTo(w / 6, -h / 2 + 4); ctx.lineTo(w / 6, h / 2 - 4); }
      ctx.stroke();
    } else if (b.mat === "stone" || b.mat === "iron") {
      ctx.beginPath(); ctx.moveTo(-w / 2 + 3, 0); ctx.lineTo(w / 2 - 3, 0); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 4);
      if (b.mat === "iron") { ctx.fillStyle = "#c9cfdd"; [[-w / 2 + 6, -h / 2 + 6], [w / 2 - 6, -h / 2 + 6], [-w / 2 + 6, h / 2 - 6], [w / 2 - 6, h / 2 - 6]].forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], 2.4, 0, 7); ctx.fill(); }); }
    } else if (b.mat === "glass") {
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.beginPath(); ctx.moveTo(-w / 2 + 5, h / 2 - 5); ctx.lineTo(-w / 6, -h / 2 + 5); ctx.moveTo(0, h / 2 - 5); ctx.lineTo(w / 3, -h / 2 + 5); ctx.stroke();
    }
    if (b.brittle > 0) { ctx.fillStyle = "rgba(190,235,250,0.4)"; roundRect(-w / 2, -h / 2, w, h, 3); ctx.fill(); }
    if (dmg > 0.35) { // cracks
      ctx.strokeStyle = "rgba(20,14,8,0.55)"; ctx.lineWidth = 1.6; ctx.beginPath();
      ctx.moveTo(-w / 4, -h / 2); ctx.lineTo(0, -h / 6); ctx.lineTo(-w / 6, h / 4); ctx.lineTo(w / 8, h / 2);
      if (dmg > 0.65) { ctx.moveTo(w / 3, -h / 2); ctx.lineTo(w / 6, 0); ctx.lineTo(w / 3, h / 2); }
      ctx.stroke();
    }
    ctx.restore();
    if (b.burning > 0 && Math.random() < 0.5)
      particles.push({ x: b.x + (Math.random() - 0.5) * b.w, y: b.y - b.h / 2, vx: (Math.random() - 0.5) * 30, vy: -90 - Math.random() * 70, life: 0.5, maxLife: 0.5, color: ["#ff8c42", "#ffb347"][Math.random() < 0.5 ? 0 : 1], size: 3 + Math.random() * 4, grav: -220 });
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawKnight(b, t) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    var bob = b.asleep ? Math.sin(t * 2 + b.id) * 1.4 : 0;
    ctx.translate(0, bob);
    // body armour
    ctx.fillStyle = b.king ? "#8a6a1e" : "#5a6480";
    roundRect(-15, -6, 30, 28, 8); ctx.fill();
    ctx.strokeStyle = b.king ? "#f4c95d" : "#39405a"; ctx.lineWidth = 2; ctx.stroke();
    // shield
    ctx.fillStyle = b.king ? "#b5523c" : "#7a3a4a";
    ctx.beginPath(); ctx.moveTo(6, -4); ctx.lineTo(20, -4); ctx.lineTo(20, 10); ctx.quadraticCurveTo(13, 20, 6, 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f4c95d"; ctx.font = "11px serif"; ctx.textAlign = "center"; ctx.fillText("✦", 13, 9);
    // helmet + face
    ctx.fillStyle = b.king ? "#d9a441" : "#9aa4bc";
    ctx.beginPath(); ctx.arc(0, -14, 14, Math.PI, 0); ctx.fill();
    ctx.fillRect(-14, -14, 28, 5);
    ctx.fillStyle = "#f0c8a0"; ctx.beginPath(); ctx.arc(0, -8, 9, 0, 7); ctx.fill();
    ctx.fillStyle = "#241a12";
    ctx.beginPath(); ctx.arc(-3.4, -9, 1.7, 0, 7); ctx.arc(3.4, -9, 1.7, 0, 7); ctx.fill();
    ctx.strokeStyle = "#241a12"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, -4.5, 3.4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    // plume / crown
    if (b.king) {
      ctx.fillStyle = "#f4c95d"; ctx.beginPath();
      ctx.moveTo(-11, -26); ctx.lineTo(-11, -36); ctx.lineTo(-5, -29); ctx.lineTo(0, -38); ctx.lineTo(5, -29); ctx.lineTo(11, -36); ctx.lineTo(11, -26); ctx.closePath(); ctx.fill();
    } else {
      ctx.strokeStyle = "#b5523c"; ctx.lineWidth = 4; ctx.beginPath();
      ctx.moveTo(0, -27); ctx.quadraticCurveTo(-8, -36, -15, -32); ctx.stroke();
    }
    ctx.restore();
    if (b.hp < b.maxHp) {
      ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(b.x - 17, b.y - 40, 34, 5);
      ctx.fillStyle = "#7fd069"; ctx.fillRect(b.x - 17, b.y - 40, 34 * Math.max(0, b.hp / b.maxHp), 5);
    }
  }
  function drawBarrel(b) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle);
    ctx.fillStyle = "#7a4a26"; roundRect(-18, -22, 36, 44, 7); ctx.fill();
    ctx.strokeStyle = "#4e2e14"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#39405a"; ctx.fillRect(-18, -14, 36, 5); ctx.fillRect(-18, 9, 36, 5);
    ctx.font = "17px serif"; ctx.textAlign = "center"; ctx.fillText("💥", 0, 6);
    ctx.restore();
  }
  function drawCatapult(t) {
    var cx = E.CATAPULT.x, gy = E.GROUND;
    ctx.save(); ctx.translate(cx, gy);
    // wheels
    [-34, 34].forEach(function (wx) {
      ctx.fillStyle = "#5a3a1e"; ctx.beginPath(); ctx.arc(wx, -17, 17, 0, 7); ctx.fill();
      ctx.strokeStyle = "#2e1c0c"; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = "#8a5a2e"; ctx.lineWidth = 3;
      for (var s = 0; s < 4; s++) { var a = s * Math.PI / 4 + t * 0.1; ctx.beginPath(); ctx.moveTo(wx - Math.cos(a) * 14, -17 - Math.sin(a) * 14); ctx.lineTo(wx + Math.cos(a) * 14, -17 + Math.sin(a) * 14); ctx.stroke(); }
    });
    // frame
    ctx.strokeStyle = "#7a4f26"; ctx.lineWidth = 11; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-46, -26); ctx.lineTo(46, -26); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-30, -26); ctx.lineTo(0, -78); ctx.lineTo(30, -26); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-30, -26); ctx.lineTo(30, -70); ctx.stroke();
    // arm: rest angle, pulled back while aiming, snaps on launch
    var armA;
    if (aim) armA = -0.5 - aim.power * 0.85;
    else if (armAnim > 0) armA = 0.95 - armAnim * 1.45;
    else armA = -0.5 + Math.sin(t * 1.6) * 0.03;
    ctx.save(); ctx.translate(0, -72); ctx.rotate(armA);
    ctx.strokeStyle = "#96662f"; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(0, -64); ctx.stroke();
    ctx.fillStyle = "#5a3a1e"; ctx.beginPath(); ctx.arc(0, -68, 13, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fill();
    // loaded shot
    if (game && game.phase === "aim") {
      var type = E.currentAmmo(game);
      if (type) drawShot(0, -76, E.AMMO[type].r, type, t);
    }
    ctx.restore();
    // counterweight + banner
    ctx.fillStyle = "#454d66"; roundRect(-16, -58, 32, 26, 4); ctx.fill();
    ctx.strokeStyle = "#d9a441"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#b5523c";
    ctx.beginPath(); ctx.moveTo(-46, -26); ctx.lineTo(-46, -84); ctx.lineTo(-14, -74); ctx.lineTo(-46, -62); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#7a4f26"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-46, -26); ctx.lineTo(-46, -86); ctx.stroke();
    // Captain Mira
    ctx.save(); ctx.translate(-78, 0);
    ctx.fillStyle = "#3a5a7a"; roundRect(-11, -34, 22, 34, 7); ctx.fill();
    ctx.fillStyle = "#f0c8a0"; ctx.beginPath(); ctx.arc(0, -42, 10, 0, 7); ctx.fill();
    ctx.fillStyle = "#4a2e18"; ctx.beginPath(); ctx.arc(0, -46, 10.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(-13, -47, 26, 4);
    ctx.fillStyle = "#241a12"; ctx.beginPath(); ctx.arc(3.6, -42, 1.6, 0, 7); ctx.fill();
    ctx.strokeStyle = "#3a5a7a"; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(8, -26); ctx.lineTo(aim ? 24 : 18, aim ? -40 : -14); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }
  function drawShot(x, y, r, type, t) {
    ctx.save(); ctx.translate(x, y);
    var grad = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.2, 0, 0, r);
    if (type === "fire") { grad.addColorStop(0, "#ffe9a8"); grad.addColorStop(0.55, "#ff8c42"); grad.addColorStop(1, "#c93a1e"); }
    else if (type === "frost") { grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.55, "#a8dcf0"); grad.addColorStop(1, "#4a90b8"); }
    else if (type === "bomb") { grad.addColorStop(0, "#5a6076"); grad.addColorStop(1, "#14161f"); }
    else { grad.addColorStop(0, "#b8bcc9"); grad.addColorStop(1, "#565e73"); }
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 1.6; ctx.stroke();
    if (type === "bomb") {
      ctx.strokeStyle = "#c9a35f"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(6, -r - 9, 12, -r - 7); ctx.stroke();
      ctx.fillStyle = Math.random() < 0.6 ? "#ffd76a" : "#ff8c42";
      ctx.beginPath(); ctx.arc(13, -r - 7, 3.2, 0, 7); ctx.fill();
    }
    if (type === "fire" && Math.random() < 0.7)
      particles.push({ x: x + (Math.random() - 0.5) * r, y: y, vx: -30, vy: -40, life: 0.35, maxLife: 0.35, color: "#ff8c42", size: 3.5, grav: -140 });
    ctx.restore();
  }

  function draw(t) {
    if (!game) return;
    var world = E.WORLDS[game.def.world];
    ctx.save();
    if (shake > 0.2) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    // sky
    var sky = ctx.createLinearGradient(0, 0, 0, E.H);
    sky.addColorStop(0, world.sky[0]); sky.addColorStop(1, world.sky[1]);
    ctx.fillStyle = sky; ctx.fillRect(-20, -20, E.W + 40, E.H + 40);
    // moon + stars
    ctx.fillStyle = "rgba(255,246,214,0.95)"; ctx.beginPath(); ctx.arc(1140, 92, 34, 0, 7); ctx.fill();
    ctx.fillStyle = world.sky[0]; ctx.beginPath(); ctx.arc(1156, 82, 30, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (var s = 0; s < 46; s++) {
      var sx = (s * 173 + 41) % E.W, sy = (s * 97 + 23) % 300;
      ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 1.4 + s));
      ctx.fillRect(sx, sy, 2.2, 2.2);
    }
    ctx.globalAlpha = 1;
    // clouds
    ctx.fillStyle = "rgba(240,238,248,0.16)";
    clouds.forEach(function (c) {
      var cx = (c.x + t * (6 + game.def.wind * 0.35)) % (E.W + 240) - 120;
      ctx.beginPath();
      ctx.ellipse(cx, c.y, 62 * c.s, 17 * c.s, 0, 0, 7);
      ctx.ellipse(cx + 38 * c.s, c.y + 5, 44 * c.s, 13 * c.s, 0, 0, 7);
      ctx.fill();
    });
    // hills
    ctx.fillStyle = world.hill2; ctx.beginPath(); ctx.moveTo(0, E.GROUND);
    for (var hx = 0; hx <= E.W; hx += 80) ctx.lineTo(hx, E.GROUND - 120 - Math.sin(hx * 0.008 + game.def.world * 2) * 52);
    ctx.lineTo(E.W, E.GROUND); ctx.closePath(); ctx.fill();
    ctx.fillStyle = world.hill; ctx.beginPath(); ctx.moveTo(0, E.GROUND);
    for (var hx2 = 0; hx2 <= E.W; hx2 += 80) ctx.lineTo(hx2, E.GROUND - 52 - Math.cos(hx2 * 0.011 + game.def.world) * 34);
    ctx.lineTo(E.W, E.GROUND); ctx.closePath(); ctx.fill();
    // ground
    ctx.fillStyle = world.ground; ctx.fillRect(-20, E.GROUND, E.W + 40, E.H - E.GROUND + 20);
    ctx.fillStyle = world.groundTop; ctx.fillRect(-20, E.GROUND, E.W + 40, 9);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (var gx = 18; gx < E.W; gx += 64) ctx.fillRect(gx + ((gx * 7) % 23), E.GROUND + 22 + ((gx * 13) % 34), 16, 4);

    // aim trajectory + power
    if (aim && game.phase === "aim") {
      var count = 9 + game.guideLvl * 6;
      var pts = E.trajectory(game, aim.angle, aim.power, count);
      pts.forEach(function (p, i) {
        ctx.fillStyle = "rgba(244,201,93," + (0.95 - i / count * 0.65) + ")";
        ctx.beginPath(); ctx.arc(p.x, p.y, 5.5 - i / count * 2.6, 0, 7); ctx.fill();
      });
      ctx.fillStyle = "rgba(13,18,32,0.78)"; roundRect(E.CATAPULT.x - 58, E.GROUND - 196, 116, 30, 9); ctx.fill();
      ctx.fillStyle = "#3a2a18"; ctx.fillRect(E.CATAPULT.x - 50, E.GROUND - 186, 100, 10);
      var pg = ctx.createLinearGradient(E.CATAPULT.x - 50, 0, E.CATAPULT.x + 50, 0);
      pg.addColorStop(0, "#7fd069"); pg.addColorStop(0.6, "#f4c95d"); pg.addColorStop(1, "#e85a2a");
      ctx.fillStyle = pg; ctx.fillRect(E.CATAPULT.x - 50, E.GROUND - 186, 100 * aim.power, 10);
      ctx.fillStyle = "#f2ead8"; ctx.font = "bold 14px Georgia,serif"; ctx.textAlign = "center";
      ctx.fillText(Math.round(aim.angle) + "°", E.CATAPULT.x, E.GROUND - 202);
    }

    drawCatapult(t);
    game.bodies.forEach(function (b) { if (!b.dead && b.type === "block") drawBlock(b); });
    game.bodies.forEach(function (b) { if (!b.dead && b.type === "barrel") drawBarrel(b); });
    game.bodies.forEach(function (b) { if (!b.dead && b.type === "knight") drawKnight(b, t); });
    game.projectiles.forEach(function (p) { drawShot(p.x, p.y, p.r, p.type, t); });

    // particles
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
    });
    ctx.globalAlpha = 1;
    floaters.forEach(function (f) {
      ctx.globalAlpha = Math.min(1, f.life);
      ctx.fillStyle = f.color; ctx.font = "bold 21px Georgia,serif"; ctx.textAlign = "center";
      ctx.strokeStyle = "rgba(0,0,0,0.65)"; ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y); ctx.fillText(f.text, f.x, f.y);
    });
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    if (!game) return;
    if (!paused) {
      var events = E.step(game, dt);
      if (events.length) handleEvents(events);
      armAnim = Math.max(0, armAnim - dt * 2.6);
      shake *= Math.pow(0.0018, dt); if (shake < 0.2) shake = 0;
      particles = particles.filter(function (p) {
        p.life -= dt; p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        return p.life > 0;
      });
      floaters = floaters.filter(function (f) { f.life -= dt; f.y -= 42 * dt; return f.life > 0; });
      if (bannerTimer > 0) { bannerTimer -= dt; if (bannerTimer <= 0) $("banner").classList.add("hidden"); }
    }
    draw(ts / 1000);
  }

  /* ---------- wiring ---------- */
  $("btn-continue").addEventListener("click", function () { SFX.click(); startLevel(Math.min(39, profile.unlocked - 1)); });
  $("btn-how").addEventListener("click", function () { SFX.click(); showHow(); });
  $("btn-shop").addEventListener("click", function () { SFX.click(); showShop(); });
  $("btn-sound").addEventListener("click", function () { profile.sound = !profile.sound; persist(); if (profile.sound) SFX.click(); });
  $("btn-quit").addEventListener("click", quitToMenu);
  $("btn-restart").addEventListener("click", function () { if (game) startLevel(game.idx); });
  $("btn-pause").addEventListener("click", function () {
    paused = !paused;
    $("btn-pause").textContent = paused ? "▶" : "⏸";
    if (paused) banner("⏸ Paused");
  });

  renderMenu();

window.__saveNow=function(){try{persist()}catch(e){}};/*save-guard*/
})();
