/* Starfall Runner — renderer/UI. Marker: starfall-runner-1 */
(function () {
  "use strict";
  var E = window.StarfallEngine;
  var $ = function (id) { return document.getElementById(id); };

  /* ---- save (with backup) ---- */
  function loadSave() {
    try {
      var raw = localStorage.getItem(E.SAVE_KEY);
      if (raw) return E.sanitizeSave(JSON.parse(raw));
    } catch (e) { /* fall through to backup */ }
    try {
      var bak = localStorage.getItem(E.SAVE_KEY + "-backup");
      if (bak) return E.sanitizeSave(JSON.parse(bak));
    } catch (e) {}
    return E.defaultSave();
  }
  var save = loadSave();
  function persist() {
    try {
      var prev = localStorage.getItem(E.SAVE_KEY);
      if (prev) localStorage.setItem(E.SAVE_KEY + "-backup", prev);
      localStorage.setItem(E.SAVE_KEY, JSON.stringify(save));
    } catch (e) {}
  }

  /* ---- sound ---- */
  var AC = null;
  function beep(freq, dur, type, vol, slide) {
    if (!save.sound) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
      g.gain.setValueAtTime(vol || 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur);
    } catch (e) {}
  }
  var SFX = {
    jump: function () { beep(420, 0.16, "square", 0.05, 320); },
    doubleJump: function () { beep(620, 0.16, "square", 0.05, 420); },
    dash: function () { beep(900, 0.18, "sawtooth", 0.04, -600); },
    shard: function () { beep(1180, 0.1, "sine", 0.08, 300); },
    star: function () { [880, 1174, 1568].forEach(function (f, i) { setTimeout(function () { beep(f, 0.18, "sine", 0.1); }, i * 70); }); },
    hurt: function () { beep(200, 0.22, "sawtooth", 0.1, -110); },
    enemyDown: function () { beep(520, 0.14, "triangle", 0.1, -340); },
    spring: function () { beep(300, 0.22, "square", 0.06, 700); },
    checkpoint: function () { beep(784, 0.2, "sine", 0.1); setTimeout(function () { beep(1046, 0.25, "sine", 0.1); }, 110); },
    heart: function () { beep(660, 0.2, "sine", 0.1, 220); },
    bossHit: function () { beep(160, 0.2, "sawtooth", 0.12, -60); },
    finish: function () { [523, 659, 784, 1046].forEach(function (f, i) { setTimeout(function () { beep(f, 0.3, "triangle", 0.12); }, i * 130); }); }
  };

  /* ---- map ---- */
  function medalIcon(m) { return m === "gold" ? "🥇" : m === "silver" ? "🥈" : m === "bronze" ? "🥉" : ""; }
  function renderMap() {
    $("shards-total").textContent = "✦ " + save.totalShards;
    $("btn-sound").textContent = save.sound ? "🔊" : "🔇";
    var nextIdx = Math.min(save.unlocked - 1, E.TOTAL_LEVELS - 1);
    $("story-line").textContent = E.WORLDS[Math.floor(nextIdx / E.LEVELS_PER_WORLD)].story;
    var ab = E.abilitiesForWorld(Math.floor(nextIdx / E.LEVELS_PER_WORLD));
    var owned = Object.keys(ab).map(function (k) { return E.ABILITIES[k].icon + " " + E.ABILITIES[k].name; });
    $("abilities-line").textContent = owned.length ? "Abilities: " + owned.join(" · ") : "Abilities unlock as worlds open…";
    var wrap = $("worlds"); wrap.innerHTML = "";
    E.WORLDS.forEach(function (world, wi) {
      var worldUnlocked = save.unlocked > wi * E.LEVELS_PER_WORLD;
      var div = document.createElement("div");
      div.className = "world" + (worldUnlocked ? "" : " locked");
      var unlockTxt = world.unlock
        ? '<div class="unlock">' + E.ABILITIES[world.unlock].icon + " Unlocks here: " + E.ABILITIES[world.unlock].name + " — " + E.ABILITIES[world.unlock].desc + "</div>"
        : "";
      div.innerHTML = "<h2>" + world.icon + " " + world.name + (worldUnlocked ? "" : " 🔒") + "</h2>" +
        '<p class="wstory">' + world.story + "</p>" + unlockTxt +
        '<div class="nodes"></div>';
      var nodes = div.querySelector(".nodes");
      for (var li = 0; li < E.LEVELS_PER_WORLD; li++) {
        (function (li) {
          var idx = E.levelIndex(wi, li);
          var btn = document.createElement("button");
          var isBoss = li === E.LEVELS_PER_WORLD - 1;
          btn.className = "node" + (isBoss ? " boss" : "");
          btn.innerHTML = (isBoss ? world.bossIcon : (li + 1)) +
            '<span class="medal">' + medalIcon(save.completed[wi + "-" + li]) + "</span>";
          btn.disabled = idx >= save.unlocked;
          btn.title = world.name + " " + (li + 1) + (isBoss ? " — " + world.boss : "");
          btn.addEventListener("click", function () { startLevel(wi, li); });
          nodes.appendChild(btn);
        })(li);
      }
      wrap.appendChild(div);
    });
  }

  /* ---- modal / toast ---- */
  function modal(html) { $("modal").innerHTML = html; $("modal-back").classList.remove("hidden"); }
  function closeModal() { $("modal-back").classList.add("hidden"); }
  var toastT = null;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.add("hidden"); }, 2600);
  }

  /* ---- game state ---- */
  var canvas = $("game"), ctx = canvas.getContext("2d");
  var VW = 960, VH = 540;
  canvas.width = VW; canvas.height = VH;
  var run = null, curW = 0, curL = 0, raf = null, lastTs = 0, camX = 0, camY = 0;
  var particles = [], shake = 0, bannerT = 0;
  var input = { left: false, right: false, jump: false, jumpPressed: false, down: false, dashPressed: false };

  function banner(text, secs) {
    var b = $("banner"); b.textContent = text; b.classList.remove("hidden");
    bannerT = secs || 1.8;
  }

  function startLevel(wi, li) {
    curW = wi; curL = li;
    run = E.newRun(wi, li);
    particles = []; camX = 0; camY = 120;
    $("screen-map").classList.add("hidden");
    $("screen-game").classList.remove("hidden");
    $("hud-level").textContent = E.WORLDS[wi].icon + " " + run.level.name;
    var boss = run.level.boss;
    $("bossbar").classList.toggle("hidden", !boss);
    if (boss) { $("boss-name").textContent = boss.icon + " " + boss.name + " — stomp or dash it!"; $("boss-fill").style.width = "100%"; }
    banner(run.level.isBoss ? boss.icon + " " + boss.name : E.WORLDS[wi].name + " " + (li + 1), 1.6);
    lastTs = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    window.scrollTo(0, 0);
  }
  function quitToMap() {
    cancelAnimationFrame(raf); run = null;
    $("screen-game").classList.add("hidden");
    $("screen-map").classList.remove("hidden");
    renderMap();
  }

  function burst(x, y, color, n, speed) {
    for (var i = 0; i < (n || 12); i++) {
      var a = Math.random() * 6.28, s = (speed || 160) * (0.3 + Math.random());
      particles.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60,
                       life: 0.5 + Math.random() * 0.4, t: 0, color: color, r: 2 + Math.random() * 3 });
    }
  }

  function handleEvents() {
    run.events.forEach(function (ev) {
      if (SFX[ev.type]) SFX[ev.type]();
      var p = run.player;
      if (ev.type === "shard") burst(ev.x, ev.y, "#ffd97a", 6, 110);
      if (ev.type === "star") { burst(ev.x, ev.y, "#ffe97a", 22, 220); toast("⭐ Star lantern relit!"); }
      if (ev.type === "enemyDown") burst(ev.x + 17, ev.y + 17, "#b48aff", 16, 200);
      if (ev.type === "hurt") { shake = 8; burst(p.x + 13, p.y + 19, "#ff7a7a", 10, 160); }
      if (ev.type === "death" || ev.type === "fall") { shake = 10; toast("💫 Nova regroups at the last lantern…"); }
      if (ev.type === "checkpoint") toast("🏮 Checkpoint lantern lit");
      if (ev.type === "heart") toast("❤️ +1 heart");
      if (ev.type === "dash") burst(p.x + 13, p.y + 19, "#7ad4ff", 8, 90);
      if (ev.type === "stompLand") { shake = 6; burst(ev.x + 13, ev.y, "#ffd97a", 14, 200); }
      if (ev.type === "bossHit") { shake = 7; $("boss-fill").style.width = Math.max(0, run.level.boss.hp / run.level.boss.maxHp * 100) + "%"; }
      if (ev.type === "bossDown") { banner("🌠 " + run.level.boss.name + " defeated! Reach the lantern →", 2.4); burst(run.level.boss.x + 36, run.level.boss.y + 40, "#ffe97a", 60, 340); }
      if (ev.type === "finish") onFinish();
    });
  }

  function onFinish() {
    var result = E.recordResult(save, curW, curL, run);
    persist();
    try {
      if (window.ArcadePassport) window.ArcadePassport.submitResult({
        game: "starfall-runner", score: run.score, medal: result.medal, completed: true
      });
    } catch (e) {}
    var isLast = E.levelIndex(curW, curL) === E.TOTAL_LEVELS - 1;
    var abilityHtml = result.newAbility
      ? "<p>" + E.ABILITIES[result.newAbility].icon + " <b>New ability next world: " +
        E.ABILITIES[result.newAbility].name + "</b><br>" + E.ABILITIES[result.newAbility].desc + "</p>" : "";
    modal('<div class="big-medal">' + medalIcon(result.medal) + "</div>" +
      "<h2>" + (isLast ? "🌠 The sky is lit again!" : "Level complete!") + "</h2>" +
      "<p>Score <b>" + run.score + "</b> · ✦ " + run.shards + " shards · ⭐ " + run.stars +
      " stars · 💫 " + run.deaths + " falls · ⏱ " + fmtTime(run.time) + "</p>" + abilityHtml +
      '<div class="row">' +
      (isLast ? "" : '<button class="btn" id="m-next">▶ Next level</button>') +
      '<button class="btn alt" id="m-replay">↻ Replay</button>' +
      '<button class="btn alt" id="m-map">🗺 Map</button></div>');
    if (!isLast) $("m-next").addEventListener("click", function () {
      closeModal();
      var n = E.levelIndex(curW, curL) + 1;
      startLevel(Math.floor(n / E.LEVELS_PER_WORLD), n % E.LEVELS_PER_WORLD);
    });
    $("m-replay").addEventListener("click", function () { closeModal(); startLevel(curW, curL); });
    $("m-map").addEventListener("click", function () { closeModal(); quitToMap(); });
  }

  function fmtTime(t) {
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ":" + (s < 10 ? "0" : "") + s;
  }

  function loop(ts) {
    if (!run) return;
    var dt = Math.min(0.05, (ts - lastTs) / 1000); lastTs = ts;
    // fixed-ish substeps for stable physics
    var steps = Math.max(1, Math.round(dt / (1 / 120)));
    for (var i = 0; i < steps; i++) {
      E.step(run, input, dt / steps);
      handleEvents();
      input.jumpPressed = false; input.dashPressed = false;
      if (run.finished) break;
    }
    if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $("banner").classList.add("hidden"); }
    particles = particles.filter(function (pt) {
      pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 500 * dt;
      return pt.t < pt.life;
    });
    draw(dt);
    $("hud-hp").textContent = "❤️".repeat(Math.max(0, run.player.hp)) + "🖤".repeat(Math.max(0, run.player.maxHp - run.player.hp));
    $("hud-shards").textContent = "✦ " + run.shards;
    $("hud-stars").textContent = "⭐ " + run.stars;
    $("hud-time").textContent = fmtTime(run.time);
    if (!run.finished) raf = requestAnimationFrame(loop);
  }

  /* ---- drawing ---- */
  function draw(dt) {
    var L = run.level, world = E.WORLDS[curW], p = run.player;
    var targetX = Math.max(0, Math.min(L.width - VW, p.x - VW * 0.38));
    var targetY = Math.max(0, Math.min(L.height - VH + 80, p.y - VH * 0.55));
    camX += (targetX - camX) * Math.min(1, dt * 6);
    camY += (targetY - camY) * Math.min(1, dt * 5);
    var shX = shake ? (Math.random() - 0.5) * shake : 0;
    var shY = shake ? (Math.random() - 0.5) * shake : 0;
    shake = Math.max(0, shake - dt * 26);

    var g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, world.sky[0]); g.addColorStop(0.55, world.sky[1]); g.addColorStop(1, world.sky[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);

    // parallax stars + moon + hills
    ctx.save();
    for (var i = 0; i < 90; i++) {
      var sx = ((i * 173.3 - camX * 0.15) % (VW + 40) + VW + 40) % (VW + 40) - 20;
      var sy = (i * 97.7) % (VH * 0.7);
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(run.time * 1.5 + i));
      ctx.fillStyle = "#fff6d8";
      ctx.fillRect(sx, sy, i % 7 === 0 ? 3 : 2, i % 7 === 0 ? 3 : 2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#f6efdd";
    ctx.beginPath(); ctx.arc(VW - 130 - camX * 0.03 % 60, 84, 34, 0, 6.29); ctx.fill();
    ctx.fillStyle = world.sky[1];
    ctx.beginPath(); ctx.arc(VW - 114 - camX * 0.03 % 60, 74, 30, 0, 6.29); ctx.fill();
    ctx.fillStyle = "rgba(10,14,40,0.55)";
    ctx.beginPath(); ctx.moveTo(0, VH);
    for (var hx = 0; hx <= VW; hx += 40)
      ctx.lineTo(hx, VH - 120 - Math.sin((hx + camX * 0.35) * 0.008) * 55 - Math.sin((hx + camX * 0.35) * 0.021) * 22);
    ctx.lineTo(VW, VH); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(-Math.round(camX) + shX, -Math.round(camY) + shY);

    // platforms
    L.platforms.forEach(function (s) { drawPlatform(s, world); });
    L.movers.forEach(function (s) {
      ctx.fillStyle = "#8a6a2e"; roundRect(s.x, s.y, s.w, s.h, 8); ctx.fill();
      ctx.fillStyle = world.accent; ctx.fillRect(s.x + 4, s.y, s.w - 8, 5);
    });
    // springs
    L.springs.forEach(function (sp) {
      ctx.font = "26px serif"; ctx.fillText("🍄", sp.x, sp.y + 20);
    });
    // spikes
    ctx.fillStyle = "#d8deff";
    L.spikes.forEach(function (sp) {
      for (var sx2 = sp.x; sx2 < sp.x + sp.w; sx2 += 11) {
        ctx.beginPath(); ctx.moveTo(sx2, sp.y + sp.h); ctx.lineTo(sx2 + 5.5, sp.y); ctx.lineTo(sx2 + 11, sp.y + sp.h); ctx.fill();
      }
    });
    // checkpoints (lanterns)
    L.checkpoints.forEach(function (c) {
      ctx.font = "30px serif";
      ctx.globalAlpha = c.hit ? 1 : 0.45;
      ctx.fillText("🏮", c.x - 8, c.y - 6);
      ctx.globalAlpha = 1;
    });
    // goal lantern gate
    var goalPulse = 1 + Math.sin(run.time * 4) * 0.08;
    ctx.save();
    ctx.translate(L.goal.x, L.goal.y); ctx.scale(goalPulse, goalPulse);
    ctx.font = "52px serif"; ctx.textAlign = "center";
    ctx.fillText(run.bossDefeated ? "🌠" : "🔒", 0, 18);
    ctx.restore(); ctx.textAlign = "left";
    // collectibles
    ctx.font = "20px serif";
    L.shards.forEach(function (s) {
      if (s.taken) return;
      ctx.fillStyle = "#ffd97a";
      var bob = Math.sin(run.time * 3 + s.x * 0.05) * 4;
      ctx.save(); ctx.translate(s.x, s.y + bob); ctx.rotate(run.time * 2.4);
      ctx.fillRect(-5, -5, 10, 10); ctx.restore();
    });
    L.stars.forEach(function (s) {
      if (!s.taken) ctx.fillText("⭐", s.x - 11, s.y + 8 + Math.sin(run.time * 3 + s.x) * 4);
    });
    L.hearts.forEach(function (s) { if (!s.taken) ctx.fillText("❤️", s.x - 11, s.y + 8); });
    // enemies
    L.enemies.forEach(function (e) {
      if (!e.alive) return;
      ctx.font = "32px serif";
      var icon = e.kind === "flyer" ? "🦇" : e.kind === "spiker" ? "🦔" : "👾";
      ctx.save();
      ctx.translate(e.x + e.w / 2, e.y + e.h / 2);
      if (e.dir < 0) ctx.scale(-1, 1);
      ctx.fillText(icon, -16, 12);
      ctx.restore();
    });
    // boss
    if (L.boss && L.boss.alive) {
      var b = L.boss;
      ctx.font = "76px serif";
      ctx.save();
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      if (b.dir < 0) ctx.scale(-1, 1);
      if (b.hurtT > 0.6) ctx.globalAlpha = 0.5;
      ctx.fillText(b.icon, -38, 28);
      ctx.restore();
      if (b.state === "tired") { ctx.font = "24px serif"; ctx.fillText("💫", b.x + 22, b.y - 8); }
    }
    // particles
    particles.forEach(function (pt) {
      ctx.globalAlpha = 1 - pt.t / pt.life;
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, 6.29); ctx.fill();
    });
    ctx.globalAlpha = 1;
    drawPlayer(p);
    ctx.restore();
  }

  function drawPlatform(s, world) {
    ctx.fillStyle = world.ground;
    roundRect(s.x, s.y, s.w, Math.min(s.h, 160), 8); ctx.fill();
    ctx.fillStyle = world.groundTop;
    roundRect(s.x, s.y, s.w, 12, 6); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    for (var x = s.x + 18; x < s.x + s.w - 10; x += 46) ctx.fillRect(x, s.y + 22, 16, 4);
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function drawPlayer(p) {
    if (p.hurtT > 0 && Math.floor(run.time * 14) % 2 === 0) ctx.globalAlpha = 0.35;
    var cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    // trail when dashing
    if (p.dashT > 0) {
      ctx.fillStyle = "rgba(122,212,255,0.35)";
      ctx.beginPath(); ctx.ellipse(cx - p.face * 26, cy, 30, 13, 0, 0, 6.29); ctx.fill();
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(p.face, 1);
    var run2 = p.grounded && Math.abs(p.vx) > 30;
    var legSwing = run2 ? Math.sin(run.time * 16) * 9 : 0;
    // scarf
    ctx.fillStyle = "#ff7a9e";
    ctx.beginPath();
    ctx.moveTo(-4, -12);
    ctx.quadraticCurveTo(-26 - Math.abs(p.vx) * 0.05, -8 + Math.sin(run.time * 9) * 4, -34 - Math.abs(p.vx) * 0.06, 2);
    ctx.quadraticCurveTo(-20, 4, -4, 0); ctx.fill();
    // legs
    ctx.strokeStyle = "#2a3568"; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(legSwing, 19); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-legSwing, 19); ctx.stroke();
    // body (cloak)
    ctx.fillStyle = "#3a5aff";
    roundRect(-11, -14, 22, 26, 9); ctx.fill();
    ctx.fillStyle = "#ffd97a"; ctx.fillRect(-11, 4, 22, 4);
    // head
    ctx.fillStyle = "#ffd9b3";
    ctx.beginPath(); ctx.arc(2, -22, 10, 0, 6.29); ctx.fill();
    // hair + star clip
    ctx.fillStyle = "#5a3a8a";
    ctx.beginPath(); ctx.arc(0, -26, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.font = "12px serif"; ctx.fillText("⭐", 4, -28);
    // eye
    ctx.fillStyle = "#1a1a2e"; ctx.fillRect(7, -23, 3, 4);
    // lantern in hand
    ctx.font = "17px serif"; ctx.fillText("🏮", 10, 4);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ---- input ---- */
  var KEYMAP = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
                 ArrowDown: "down", KeyS: "down" };
  document.addEventListener("keydown", function (e) {
    if (!run) return;
    if (KEYMAP[e.code]) { input[KEYMAP[e.code]] = true; e.preventDefault(); }
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      if (!input.jump) input.jumpPressed = true;
      input.jump = true; e.preventDefault();
    }
    if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyX" || e.code === "KeyJ")
      input.dashPressed = true;
    if (e.code === "Escape") quitToMap();
  });
  document.addEventListener("keyup", function (e) {
    if (KEYMAP[e.code]) input[KEYMAP[e.code]] = false;
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") input.jump = false;
  });
  function bindTouch(id, on, off) {
    var el = $(id);
    var start = function (e) { e.preventDefault(); el.classList.add("on"); on(); };
    var end = function (e) { e.preventDefault(); el.classList.remove("on"); if (off) off(); };
    el.addEventListener("pointerdown", start);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("pointerleave", end);
    el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }
  bindTouch("t-left", function () { input.left = true; }, function () { input.left = false; });
  bindTouch("t-right", function () { input.right = true; }, function () { input.right = false; });
  bindTouch("t-down", function () { input.down = true; }, function () { input.down = false; });
  bindTouch("t-jump", function () { if (!input.jump) input.jumpPressed = true; input.jump = true; },
            function () { input.jump = false; });
  bindTouch("t-dash", function () { input.dashPressed = true; });

  /* ---- buttons ---- */
  $("btn-quit").addEventListener("click", quitToMap);
  $("btn-continue").addEventListener("click", function () {
    var idx = Math.min(save.unlocked - 1, E.TOTAL_LEVELS - 1);
    startLevel(Math.floor(idx / E.LEVELS_PER_WORLD), idx % E.LEVELS_PER_WORLD);
  });
  $("btn-sound").addEventListener("click", function () {
    save.sound = !save.sound; persist(); renderMap();
  });
  $("btn-how").addEventListener("click", function () {
    modal("<h2>🎮 How to play</h2>" +
      "<p>Run Nova across <b>5 worlds × 6 levels</b> to relight the sky-lanterns. " +
      "Collect ✦ shards and ⭐ stars, stomp foes, light 🏮 checkpoints, reach the 🌠 lantern.</p>" +
      "<p>←→ / A D — move<br>Space / ⬆ — jump (tap again mid-air with 🥾 boots; hold to glide with 🧣)<br>" +
      "Shift / 💨 — dash (💨 cloak, hurts foes)<br>↓ — meteor stomp (☄️)</p>" +
      "<p>Each world grants a new ability. Bosses: stomp or dash them when they tire 💫. " +
      "Falling returns you to the last lantern. Medals by stars &amp; falls.</p>" +
      '<div class="row"><button class="btn" id="m-close">Got it</button></div>');
    $("m-close").addEventListener("click", closeModal);
  });
  $("modal-back").addEventListener("click", function (e) {
    if (e.target === $("modal-back")) closeModal();
  });

  renderMap();

window.__saveNow=function(){try{persist()}catch(e){}};/*save-guard*/
})();
