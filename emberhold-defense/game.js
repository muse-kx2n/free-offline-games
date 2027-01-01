/* Emberhold Defense — game.js (UI, canvas, audio). Logic in engine.js. */
(function () {
  "use strict";
  var E = window.Emberhold;
  var $ = function (id) { return document.getElementById(id); };
  var profile = E.loadProfile(window.localStorage);
  var g = null, raf = null, lastTs = 0, speed = 1, paused = false;
  var armedTower = null, armedAbility = null, selected = null;
  var hoverCell = null, particles = [], floaters = [], beams = [], rings = [];
  var shake = 0, bannerTimer = null;

  /* ---------- audio (synth, no assets) ---------- */
  var AC = null;
  function audio() {
    if (!profile.sound) return null;
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (AC.state === "suspended") AC.resume();
    return AC;
  }
  function tone(freq, dur, type, vol, slide) {
    var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), gn = ac.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(freq, ac.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), ac.currentTime + dur);
    gn.gain.setValueAtTime(vol || 0.08, ac.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(gn); gn.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + dur);
  }
  function noise(dur, vol, freq) {
    var ac = audio(); if (!ac) return;
    var len = Math.floor(ac.sampleRate * dur);
    var buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ac.createBufferSource(); src.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq || 800;
    var gn = ac.createGain(); gn.gain.value = vol || 0.12;
    src.connect(f); f.connect(gn); gn.connect(ac.destination); src.start();
  }
  var sfx = {
    shoot: function (t) {
      if (t === "cannon") noise(0.16, 0.10, 420);
      else if (t === "storm") tone(880, 0.09, "sawtooth", 0.03, 220);
      else if (t === "frost") tone(1250, 0.12, "sine", 0.035, 1900);
      else if (t === "sniper") noise(0.10, 0.09, 2400);
      else tone(660, 0.05, "triangle", 0.025, 440);
    },
    kill: function () { tone(300 + Math.random() * 160, 0.09, "triangle", 0.035, 140); },
    coin: function () { tone(1180, 0.07, "sine", 0.04); setTimeout(function () { tone(1560, 0.09, "sine", 0.04); }, 55); },
    build: function () { tone(196, 0.14, "triangle", 0.09, 130); noise(0.08, 0.05, 600); },
    leak: function () { tone(160, 0.3, "sawtooth", 0.09, 70); },
    boom: function () { noise(0.4, 0.2, 300); tone(70, 0.4, "sine", 0.14, 38); },
    horn: function () { tone(233, 0.35, "sawtooth", 0.06); tone(349, 0.35, "sawtooth", 0.045); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.32, "triangle", 0.09); }, i * 140); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { setTimeout(function () { tone(f, 0.4, "triangle", 0.09); }, i * 190); }); }
  };

  /* ---------- helpers ---------- */
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.add("hidden"); }, 2400);
  }
  function banner(msg, ms) {
    var b = $("banner"); b.textContent = msg; b.classList.remove("hidden");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.classList.add("hidden"); }, ms || 1700);
  }
  function modal(html) {
    $("modal").innerHTML = html;
    $("modal-back").classList.remove("hidden");
  }
  function closeModal() { $("modal-back").classList.add("hidden"); }
  $("modal-back").addEventListener("click", function (ev) { if (ev.target === this) closeModal(); });

  /* ---------- menu ---------- */
  function renderMenu() {
    $("stars-total").textContent = "⭐ " + E.totalStars(profile) + "/72";
    $("btn-sound").textContent = profile.sound ? "🔊" : "🔇";
    var wrap = $("worlds"); wrap.innerHTML = "";
    E.WORLDS.forEach(function (w, wi) {
      var sec = document.createElement("section"); sec.className = "world";
      var stars = 0;
      for (var i = 1; i <= 6; i++) stars += profile.stars[wi * 6 + i] || 0;
      sec.innerHTML = "<h2>" + w.icon + " " + w.name + " <span style='color:var(--muted);font-size:16px'>⭐ " + stars + "/18</span></h2>" +
        "<p class='wstory'>" + w.story + "</p>";
      var lv = document.createElement("div"); lv.className = "levels";
      for (var j = 1; j <= 6; j++) {
        (function (id) {
          var def = E.levelDef(id);
          var locked = id > profile.unlocked;
          var st = profile.stars[id] || 0;
          var btn = document.createElement("button");
          btn.className = "level-btn" + (locked ? " locked" : "") + (def.boss ? " boss" : "");
          btn.innerHTML = "<div class='ln'>Level " + id + (def.boss ? " 👹 BOSS" : "") + "</div>" +
            "<div class='lname'>" + (locked ? "🔒 " : "") + def.name + "</div>" +
            "<div class='lstars'>" + "★★★".slice(0, st) + "☆☆☆".slice(0, 3 - st) + "</div>";
          btn.addEventListener("click", function () {
            if (locked) { toast("Win level " + (id - 1) + " to unlock this road."); return; }
            startLevel({ level: id });
          });
          lv.appendChild(btn);
        })(wi * 6 + j);
      }
      sec.appendChild(lv);
      var best = profile.endlessBest[wi] || 0;
      var eb = document.createElement("button");
      eb.className = "btn alt endless-btn";
      eb.textContent = "♾️ Endless — " + w.name + (best ? " (best wave " + best + ")" : "");
      eb.addEventListener("click", function () { startLevel({ endless: true, world: wi }); });
      sec.appendChild(eb);
      wrap.appendChild(sec);
    });
  }

  /* ---------- game setup ---------- */
  function startLevel(opts) {
    opts.seed = (Date.now() % 100000) | 0;
    g = E.createGame(opts);
    armedTower = null; armedAbility = null; selected = null;
    particles = []; floaters = []; beams = []; rings = [];
    speed = 1; paused = false;
    $("btn-speed").textContent = "▶ 1×"; $("btn-pause").textContent = "⏸";
    $("screen-menu").classList.add("hidden");
    $("screen-game").classList.remove("hidden");
    $("hud-level").textContent = g.endless ? g.def.name : "L" + g.def.id + " · " + g.def.name;
    buildShop(); buildAbilities(); updateHud(); updateWaveBtn(); renderSelected();
    banner(g.world.icon + " " + g.def.name, 1800);
    if (!profile.seenIntro) {
      profile.seenIntro = true; E.saveProfile(window.localStorage, profile);
      setTimeout(function () { toast("Build towers, then send the wave. Move Seraphine by tapping the field."); }, 600);
    }
    lastTs = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    window.scrollTo(0, 0);
  }
  function quitToMenu() {
    cancelAnimationFrame(raf); g = null;
    $("screen-game").classList.add("hidden");
    $("screen-menu").classList.remove("hidden");
    renderMenu();
  }

  function buildShop() {
    var shop = $("shop"); shop.innerHTML = "";
    E.TOWER_KEYS.forEach(function (key) {
      var t = E.TOWERS[key];
      var btn = document.createElement("button");
      btn.className = "tower-card"; btn.dataset.type = key;
      btn.title = t.desc;
      btn.innerHTML = "<span class='tic'>" + t.icon + "</span>" + t.name +
        "<br><span class='tcost'>🪙 " + t.cost + "</span>";
      btn.addEventListener("click", function () {
        armedTower = armedTower === key ? null : key;
        armedAbility = null; selected = null; renderSelected(); refreshShop();
        if (armedTower) toast(t.icon + " " + t.name + " — " + t.desc + " Tap a tile to build.");
      });
      shop.appendChild(btn);
    });
  }
  function refreshShop() {
    Array.prototype.forEach.call($("shop").children, function (btn) {
      var t = E.TOWERS[btn.dataset.type];
      btn.classList.toggle("armed", armedTower === btn.dataset.type);
      btn.classList.toggle("cant", g && g.gold < t.cost);
    });
  }
  function buildAbilities() {
    var wrap = $("abilities"); wrap.innerHTML = "";
    Object.keys(E.ABILITIES).forEach(function (key) {
      var a = E.ABILITIES[key];
      var btn = document.createElement("button");
      btn.className = "ability-btn"; btn.dataset.ability = key; btn.title = a.desc;
      btn.innerHTML = "<span class='aic'>" + a.icon + "</span>" + a.name + "<span class='cd'></span>";
      btn.addEventListener("click", function () {
        if (!g || g.abilityCd[key] > 0) return;
        if (key === "meteor") {
          armedAbility = armedAbility === key ? null : key; armedTower = null; refreshShop();
          if (armedAbility) toast("☄️ Tap where the meteor should fall.");
        } else {
          if (E.castAbility(g, key)) { drainEvents(); updateHud(); }
        }
        refreshAbilities();
      });
      wrap.appendChild(btn);
    });
  }
  function refreshAbilities() {
    Array.prototype.forEach.call($("abilities").children, function (btn) {
      var key = btn.dataset.ability, a = E.ABILITIES[key];
      var cd = g ? g.abilityCd[key] : 0;
      btn.disabled = cd > 0;
      btn.classList.toggle("armed", armedAbility === key);
      btn.querySelector(".cd").style.width = (cd > 0 ? (cd / a.cd * 100) : 0) + "%";
    });
  }

  function updateHud() {
    if (!g) return;
    $("hud-gold").textContent = Math.floor(g.gold);
    $("hud-lives").textContent = g.lives;
    $("hud-wave").textContent = g.wave + (g.endless ? "" : "/" + g.def.waves);
    refreshShop(); refreshAbilities();
  }
  function updateWaveBtn() {
    var btn = $("btn-wave");
    if (!g) return;
    if (g.waveActive) {
      btn.disabled = true;
      btn.textContent = "⚔️ Wave " + g.wave + " — " + (g.enemies.length + g.spawnQueue.length) + " foes left";
    } else if (g.state === "won" || g.state === "lost") {
      btn.disabled = true; btn.textContent = g.state === "won" ? "🏆 Victory!" : "💀 The road has fallen";
    } else {
      btn.disabled = false;
      btn.textContent = "⚔️ Send wave " + (g.wave + 1) + (g.wave === 0 ? " (build first!)" : "");
    }
    // next wave preview
    if (!g.waveActive && g.state === "build") {
      var comp = E.waveComp(g.def.id, g.wave + 1, g.def.waves, g.def.boss || (g.endless && (g.wave + 1) % 10 === 0));
      $("wave-preview").textContent = "Next: " + comp.map(function (c) {
        return c.count + "× " + E.ENEMIES[c.type].name;
      }).join(", ");
    } else $("wave-preview").textContent = "";
  }

  function renderSelected() {
    var box = $("selected");
    if (!selected || !g || g.towers.indexOf(selected) < 0) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    var t = selected, def = E.TOWERS[t.type], s = E.towerStats(t);
    var stats = def.income
      ? "Income +" + s.income + " gold/wave" + (s.interest ? " + interest" : "")
      : "Damage " + Math.round(s.dmg) + " · Range " + Math.round(s.range) + " · Rate " + s.rate.toFixed(2) + "/s" +
        (s.splash ? " · Splash" : "") + (s.chain ? " · Chain " + s.chain : "") +
        (s.slow ? " · Slow " + Math.round(s.slow * 100) + "%" : "") +
        (s.poison ? " · Poison " + Math.round(s.poison) + "/s" : "");
    var html = "<h4>" + def.icon + " " + def.name + " <span style='color:var(--muted)'>Lv " + t.level +
      (t.spec ? " · " + (t.spec === "A" ? def.specA.name : def.specB.name) : "") + "</span></h4>" +
      "<div>" + stats + "<br>Kills: " + t.kills + "</div><div class='row'>";
    if (t.level === 1) {
      html += "<button class='btn' id='sel-upgrade'>⬆ Upgrade 🪙 " + E.upgradeCost(t) + "</button>";
    } else if (t.level === 2) {
      html += "<button class='btn' id='sel-spec-a'>A: " + def.specA.name + "<br><small>" + def.specA.desc + " · 🪙 " + E.upgradeCost(t) + "</small></button>" +
              "<button class='btn' id='sel-spec-b'>B: " + def.specB.name + "<br><small>" + def.specB.desc + " · 🪙 " + E.upgradeCost(t) + "</small></button>";
    }
    if (s.dmg) html += "<button class='btn alt' id='sel-target'>🎯 Target: " + t.targetMode + "</button>";
    html += "<button class='btn alt' id='sel-sell'>Sell 🪙 " + Math.floor(t.invested * 0.7) + "</button></div>";
    box.innerHTML = html;
    box.classList.remove("hidden");
    var up = $("sel-upgrade");
    if (up) up.addEventListener("click", function () { doUpgrade(null); });
    var sa = $("sel-spec-a"), sb = $("sel-spec-b");
    if (sa) sa.addEventListener("click", function () { doUpgrade("A"); });
    if (sb) sb.addEventListener("click", function () { doUpgrade("B"); });
    var tg = $("sel-target");
    if (tg) tg.addEventListener("click", function () {
      t.targetMode = t.targetMode === "first" ? "strong" : t.targetMode === "strong" ? "close" : "first";
      renderSelected();
    });
    $("sel-sell").addEventListener("click", function () {
      var refund = E.sellTower(g, t);
      toast("Sold for 🪙 " + refund); selected = null; drainEvents(); renderSelected(); updateHud();
    });
  }
  function doUpgrade(spec) {
    if (E.upgradeTower(g, selected, spec)) {
      sfx.coin(); drainEvents(); renderSelected(); updateHud();
    } else toast("Not enough gold.");
  }

  /* ---------- input ---------- */
  var canvas = $("board"), ctx = canvas.getContext("2d");
  function canvasPos(ev) {
    var r = canvas.getBoundingClientRect();
    var cx = (ev.touches ? ev.touches[0].clientX : ev.clientX);
    var cy = (ev.touches ? ev.touches[0].clientY : ev.clientY);
    return { x: (cx - r.left) / r.width * E.W, y: (cy - r.top) / r.height * E.H };
  }
  canvas.addEventListener("pointermove", function (ev) {
    var p = canvasPos(ev);
    hoverCell = { cx: Math.floor(p.x / E.CELL), cy: Math.floor(p.y / E.CELL), x: p.x, y: p.y };
  });
  canvas.addEventListener("pointerdown", function (ev) {
    ev.preventDefault();
    if (!g || g.state === "won" || g.state === "lost") return;
    audio();
    var p = canvasPos(ev);
    var cx = Math.floor(p.x / E.CELL), cy = Math.floor(p.y / E.CELL);
    if (armedAbility === "meteor") {
      if (E.castAbility(g, "meteor", p.x, p.y)) { armedAbility = null; drainEvents(); }
      refreshAbilities(); updateHud();
      return;
    }
    if (armedTower) {
      var placed = E.placeTower(g, armedTower, cx, cy);
      if (placed) {
        sfx.build(); drainEvents(); updateHud();
        if (g.gold < E.TOWERS[armedTower].cost) { armedTower = null; refreshShop(); }
      } else {
        toast(g.gold < E.TOWERS[armedTower].cost ? "Not enough gold." : "Can't build there.");
      }
      return;
    }
    var t = E.towerAt(g, cx, cy);
    if (t) { selected = t; renderSelected(); return; }
    selected = null; renderSelected();
    g.hero.tx = Math.max(24, Math.min(E.W - 24, p.x));
    g.hero.ty = Math.max(24, Math.min(E.H - 24, p.y));
    rings.push({ x: g.hero.tx, y: g.hero.ty, r: 6, max: 30, color: "#f4c95d", life: 0.5 });
  });

  $("btn-wave").addEventListener("click", function () {
    if (!g) return;
    audio();
    if (E.startWave(g)) { sfx.horn(); banner("🌊 Wave " + g.wave, 1200); drainEvents(); }
    updateHud(); updateWaveBtn();
  });
  $("btn-speed").addEventListener("click", function () {
    speed = speed === 1 ? 2 : speed === 2 ? 3 : 1;
    this.textContent = "▶ " + speed + "×";
  });
  $("btn-pause").addEventListener("click", function () {
    paused = !paused; this.textContent = paused ? "▶" : "⏸";
  });
  $("btn-quit").addEventListener("click", quitToMenu);
  $("btn-continue").addEventListener("click", function () {
    startLevel({ level: Math.min(24, profile.unlocked) });
  });
  $("btn-sound").addEventListener("click", function () {
    profile.sound = !profile.sound;
    E.saveProfile(window.localStorage, profile);
    this.textContent = profile.sound ? "🔊" : "🔇";
    if (profile.sound) sfx.coin();
  });
  $("btn-how").addEventListener("click", function () {
    modal("<h2>📖 How to play</h2>" +
      "<p>The Horde follows the road to your gate (right). If they reach it, you lose lives. Survive every wave to win the level — keep all 20 lives for ⭐⭐⭐.</p>" +
      "<table>" +
      "<tr><td>🏹 Arrow</td><td>fast, hits air</td><td>💣 Bombard</td><td>splash, ground</td></tr>" +
      "<tr><td>🧊 Frost</td><td>slows</td><td>⚡ Storm</td><td>chain lightning</td></tr>" +
      "<tr><td>🎯 Marksman</td><td>long range</td><td>☠️ Venom</td><td>poison</td></tr>" +
      "<tr><td>🪙 Bank</td><td>gold every wave</td><td>🧝 Seraphine</td><td>tap field to move her</td></tr></table>" +
      "<p>Upgrade towers twice — at level 3 choose a specialisation. Ashwings fly: only air-capable towers hit them. Acolytes heal, Wardbearers shield, Brutes are armoured (poison ignores armour). Earn gold from kills, wave bonuses and banks — nothing costs real money, ever.</p>" +
      "<div class='row'><button class='btn' onclick='document.getElementById(\"modal-back\").classList.add(\"hidden\")'>⚔️ To battle</button></div>");
  });
  document.addEventListener("keydown", function (ev) {
    if (!g) return;
    if (ev.key === " ") { ev.preventDefault(); $("btn-wave").click(); }
    if (ev.key === "Escape") { armedTower = null; armedAbility = null; selected = null; renderSelected(); refreshShop(); refreshAbilities(); }
    var idx = "1234567".indexOf(ev.key);
    if (idx >= 0 && E.TOWER_KEYS[idx]) {
      armedTower = E.TOWER_KEYS[idx]; refreshShop();
    }
  });

  /* ---------- events -> juice ---------- */
  function burst(x, y, color, n, spd) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 0.7) * (spd || 130);
      particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
                       life: 0.45 + Math.random() * 0.4, max: 0.85, color: color, r: 2 + Math.random() * 3 });
    }
  }
  function floater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, color: color || "#f4c95d", life: 1.1 });
  }
  function drainEvents() {
    if (!g) return;
    g.events.forEach(function (ev) {
      if (ev.kind === "kill") {
        burst(ev.x, ev.y, E.ENEMIES[ev.enemy.type].color, ev.enemy.boss ? 60 : 12, ev.enemy.boss ? 240 : 130);
        floater(ev.x, ev.y - 18, "+" + ev.bounty + "🪙");
        if (ev.enemy.boss) { shake = 14; banner("👹 Warlord slain!", 2000); sfx.boom(); }
        else if (Math.random() < 0.4) sfx.kill();
      } else if (ev.kind === "leak") {
        shake = Math.max(shake, 7); sfx.leak();
        floater(ev.x - 30, ev.y - 24, "-" + ev.lives + "❤️", "#ef6461");
        burst(ev.x, ev.y, "#ef6461", 16, 150);
      } else if (ev.kind === "explosion") {
        burst(ev.x, ev.y, "#ffb347", 18, 190); burst(ev.x, ev.y, "#8d99ae", 8, 90);
        rings.push({ x: ev.x, y: ev.y, r: 8, max: ev.r, color: "#ffb347", life: 0.3 });
        if (Math.random() < 0.5) noise(0.18, 0.07, 380);
      } else if (ev.kind === "lightning") {
        beams.push({ points: ev.points, life: 0.16 });
      } else if (ev.kind === "shoot") {
        if (Math.random() < 0.35) sfx.shoot(ev.towerType);
      } else if (ev.kind === "build" || ev.kind === "upgrade") {
        burst(ev.x, ev.y, "#f4c95d", 14, 110);
        rings.push({ x: ev.x, y: ev.y, r: 6, max: 42, color: "#f4c95d", life: 0.45 });
      } else if (ev.kind === "meteor") {
        shake = 16; sfx.boom();
        burst(ev.x, ev.y, "#ff8c42", 70, 320); burst(ev.x, ev.y, "#f4c95d", 40, 200);
        rings.push({ x: ev.x, y: ev.y, r: 10, max: 130, color: "#ff8c42", life: 0.55 });
        floaters.push({ x: ev.x, y: ev.y - 50, text: "☄️", color: "#fff", life: 1 });
      } else if (ev.kind === "freezeall") {
        banner("❄️ Winter's Grasp!", 1300); tone(1560, 0.5, "sine", 0.07, 780);
      } else if (ev.kind === "nova") {
        shake = Math.max(shake, 8); sfx.boom();
        rings.push({ x: ev.x, y: ev.y, r: 10, max: 155, color: "#ff8c42", life: 0.5 });
        burst(ev.x, ev.y, "#ff8c42", 44, 260);
      } else if (ev.kind === "goldenhour") {
        banner("🌟 Golden Hour — double bounties!", 1500); sfx.coin();
      } else if (ev.kind === "income") {
        floater(E.W / 2, 44, "🪙 Bank income +" + ev.amount); sfx.coin();
      } else if (ev.kind === "waveclear") {
        banner("✅ Wave " + ev.wave + " cleared! +" + ev.bonus + "🪙", 1400); sfx.coin();
      } else if (ev.kind === "herolevel") {
        banner("🧝 Seraphine level " + ev.level + "!", 1500);
        burst(ev.x, ev.y, "#f4c95d", 36, 180);
      } else if (ev.kind === "crit") {
        floater(ev.x, ev.y, "CRIT!", "#ef6461");
      } else if (ev.kind === "won") {
        onWin(ev.stars);
      } else if (ev.kind === "lost") {
        onLose();
      }
    });
    g.events.length = 0;
  }

  function onWin(stars) {
    sfx.win();
    E.recordWin(profile, g.def.id, stars);
    E.saveProfile(window.localStorage, profile);
    var score = E.scoreFor(g);
    if (window.ArcadePassport) window.ArcadePassport.submitResult({
      game: "emberhold-defense", score: score, completed: true,
      medal: stars === 3 ? "gold" : stars === 2 ? "silver" : "bronze"
    });
    var next = g.def.id < 24 ? g.def.id + 1 : null;
    modal("<h2>🏆 " + g.def.name + " held!</h2>" +
      "<div class='bigstars'>" + "★".repeat(stars) + "☆".repeat(3 - stars) + "</div>" +
      "<p>Lives kept: ❤️ " + g.lives + "/" + g.def.lives + " · Kills: " + g.kills +
      " · Score: " + score.toLocaleString() + "</p>" +
      "<p><i>" + (next ? "The road ahead opens: " + E.levelDef(next).name + "." : "The Ember Heart is safe. The campaign is complete, Warden!") + "</i></p>" +
      "<div class='row'>" +
      (next ? "<button class='btn big' id='m-next'>▶ Level " + next + "</button>" : "") +
      "<button class='btn alt' id='m-replay'>↻ Replay</button>" +
      "<button class='btn alt' id='m-map'>🗺️ Map</button></div>");
    if (next) $("m-next").addEventListener("click", function () { closeModal(); startLevel({ level: next }); });
    $("m-replay").addEventListener("click", function () { closeModal(); startLevel({ level: g.def.id }); });
    $("m-map").addEventListener("click", function () { closeModal(); quitToMenu(); });
    updateWaveBtn();
  }
  function onLose() {
    sfx.lose(); shake = 16;
    var score = E.scoreFor(g);
    if (g.endless) {
      var wi = g.def.world;
      if (g.wave > (profile.endlessBest[wi] || 0)) profile.endlessBest[wi] = g.wave;
      E.saveProfile(window.localStorage, profile);
      if (window.ArcadePassport) window.ArcadePassport.submitResult({
        game: "emberhold-defense", score: score, completed: g.wave >= 10,
        medal: g.wave >= 25 ? "gold" : g.wave >= 15 ? "silver" : g.wave >= 8 ? "bronze" : undefined
      });
    }
    modal("<h2>💀 The road has fallen</h2>" +
      "<p>You held " + g.def.name + " to wave " + g.wave + (g.endless ? "" : "/" + g.def.waves) +
      " with " + g.kills + " kills. Score: " + score.toLocaleString() + "</p>" +
      "<p><i>Seraphine gathers the embers. Every Warden falls — the great ones rise with a better plan. Try frost on bends, banks early, and save the meteor for the swarm.</i></p>" +
      "<div class='row'><button class='btn big' id='m-retry'>↻ Try again</button>" +
      "<button class='btn alt' id='m-map2'>🗺️ Map</button></div>");
    $("m-retry").addEventListener("click", function () {
      closeModal();
      startLevel(g.endless ? { endless: true, world: g.def.world } : { level: g.def.id });
    });
    $("m-map2").addEventListener("click", function () { closeModal(); quitToMenu(); });
    updateWaveBtn();
  }

  /* ---------- rendering ---------- */
  function draw() {
    if (!g) return;
    var w = g.world;
    ctx.save();
    if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    // ground checker
    for (var y = 0; y < E.ROWS; y++) for (var x = 0; x < E.COLS; x++) {
      ctx.fillStyle = (x + y) % 2 ? w.ground : w.ground2;
      ctx.fillRect(x * E.CELL, y * E.CELL, E.CELL, E.CELL);
    }
    // path
    g.paths.forEach(function (path) {
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = w.pathEdge; ctx.lineWidth = E.CELL * 0.86;
      ctx.beginPath();
      path.pts.forEach(function (p, i) { i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
      ctx.stroke();
      ctx.strokeStyle = w.path; ctx.lineWidth = E.CELL * 0.72;
      ctx.beginPath();
      path.pts.forEach(function (p, i) { i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
      ctx.stroke();
      // entry portal + gate
      var a = path.pts[0], b = path.pts[path.pts.length - 1];
      drawPortal(Math.max(26, a.x + 30), a.y);
      drawGate(Math.min(E.W - 26, b.x - 30), b.y);
    });
    // decor
    g.decor.forEach(function (d) { drawDecor(w.decor, (d.x + 0.5) * E.CELL, (d.y + 0.5) * E.CELL, d.s, d.r); });
    // placement ghost
    if (armedTower && hoverCell && hoverCell.cx >= 0 && hoverCell.cx < E.COLS && hoverCell.cy >= 0 && hoverCell.cy < E.ROWS) {
      var ok = E.canBuild(g, hoverCell.cx, hoverCell.cy) && g.gold >= E.TOWERS[armedTower].cost;
      ctx.fillStyle = ok ? "rgba(127,208,105,.4)" : "rgba(239,100,97,.45)";
      ctx.fillRect(hoverCell.cx * E.CELL + 2, hoverCell.cy * E.CELL + 2, E.CELL - 4, E.CELL - 4);
      var rng = E.TOWERS[armedTower].range;
      if (rng) {
        ctx.strokeStyle = "rgba(244,201,93,.65)"; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc((hoverCell.cx + 0.5) * E.CELL, (hoverCell.cy + 0.5) * E.CELL, rng, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (selected) {
      var ss = E.towerStats(selected);
      if (ss.range) {
        ctx.fillStyle = "rgba(244,201,93,.10)";
        ctx.strokeStyle = "rgba(244,201,93,.8)"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(selected.x, selected.y, ss.range, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
    }
    // towers
    g.towers.forEach(drawTower);
    // hero
    drawHero();
    // enemies (air drawn higher/later)
    g.enemies.filter(function (e) { return !e.air; }).forEach(drawEnemy);
    g.enemies.filter(function (e) { return e.air; }).forEach(drawEnemy);
    // projectiles
    g.projectiles.forEach(function (p) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
      if (p.type === "cannon") {
        ctx.fillStyle = "#22252d"; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffb347"; ctx.beginPath(); ctx.arc(-6, 0, 3.5, 0, Math.PI * 2); ctx.fill();
      } else if (p.type === "frost") {
        ctx.fillStyle = "#cfeeff"; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
      } else if (p.type === "venom") {
        ctx.fillStyle = "#7fd069"; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = p.type === "hero" ? "#ff8c42" : "#f2ead8"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(7, 0); ctx.stroke();
        ctx.fillStyle = "#d9a441"; ctx.beginPath();
        ctx.moveTo(11, 0); ctx.lineTo(4, -3.5); ctx.lineTo(4, 3.5); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    });
    // beams
    beams.forEach(function (b) {
      ctx.strokeStyle = "rgba(199,146,234," + Math.min(1, b.life * 6) + ")";
      ctx.lineWidth = 3; ctx.beginPath();
      b.points.forEach(function (p, i) {
        if (!i) ctx.moveTo(p.x, p.y);
        else {
          var prev = b.points[i - 1];
          ctx.lineTo((prev.x + p.x) / 2 + (Math.random() - 0.5) * 26, (prev.y + p.y) / 2 + (Math.random() - 0.5) * 26);
          ctx.lineTo(p.x, p.y);
        }
      });
      ctx.stroke();
    });
    // rings
    rings.forEach(function (r) {
      ctx.strokeStyle = r.color; ctx.globalAlpha = Math.max(0, r.life * 1.8); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
    // particles
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // floaters
    ctx.font = "bold 17px Georgia, serif"; ctx.textAlign = "center";
    floaters.forEach(function (f) {
      ctx.globalAlpha = Math.min(1, f.life * 1.6);
      ctx.fillStyle = f.color;
      ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y); ctx.fillText(f.text, f.x, f.y);
    });
    ctx.globalAlpha = 1;
    // vignette
    var grad = ctx.createRadialGradient(E.W / 2, E.H / 2, E.H * 0.55, E.W / 2, E.H / 2, E.W * 0.72);
    grad.addColorStop(0, "rgba(0,0,0,0)"); grad.addColorStop(1, "rgba(0,0,0,.42)");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, E.W, E.H);
    if (paused) {
      ctx.fillStyle = "rgba(5,8,16,.55)"; ctx.fillRect(0, 0, E.W, E.H);
      ctx.fillStyle = "#f2ead8"; ctx.font = "bold 44px Georgia, serif"; ctx.textAlign = "center";
      ctx.fillText("⏸ Paused", E.W / 2, E.H / 2);
    }
    ctx.restore();
  }
  function drawPortal(x, y) {
    ctx.save(); ctx.translate(x, y);
    var pulse = 1 + Math.sin(performance.now() / 280) * 0.08;
    ctx.scale(pulse, pulse);
    ctx.fillStyle = "rgba(142,47,50,.85)";
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,140,66,.9)";
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 17, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawGate(x, y) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = "#4a3b2a"; ctx.fillRect(-20, -30, 40, 60);
    ctx.fillStyle = "#6d5434"; ctx.fillRect(-20, -38, 12, 12); ctx.fillRect(8, -38, 12, 12);
    ctx.fillStyle = "#d9a441"; ctx.beginPath(); ctx.arc(0, -6, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff8c42"; ctx.beginPath(); ctx.arc(0, -6, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#241703"; ctx.fillRect(-8, 8, 16, 22);
    ctx.restore();
  }
  function drawDecor(kind, x, y, s, r) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = "rgba(0,0,0,.25)";
    ctx.beginPath(); ctx.ellipse(3, 16, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
    if (kind === "tree" || kind === "pine") {
      ctx.fillStyle = "#5a4030"; ctx.fillRect(-3, 2, 6, 16);
      ctx.fillStyle = kind === "pine" ? "#2e5d50" : "#356b3a";
      [[0, -22, 15], [0, -10, 19], [0, 2, 23]].forEach(function (c) {
        ctx.beginPath(); ctx.arc(c[0], c[1], c[2] * 0.72, 0, Math.PI * 2); ctx.fill();
      });
      if (kind === "pine") { ctx.fillStyle = "rgba(240,248,255,.85)"; ctx.beginPath(); ctx.arc(0, -26, 7, 0, Math.PI * 2); ctx.fill(); }
    } else if (kind === "cactus") {
      ctx.fillStyle = "#4a7c59";
      ctx.beginPath(); ctx.ellipse(0, -4, 8, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-13, -8, 5, 12, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(13, -14, 5, 13, -0.4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = "#4c3428";
      ctx.beginPath();
      ctx.moveTo(-18, 16); ctx.lineTo(-10, -14); ctx.lineTo(4, -22); ctx.lineTo(18, 4); ctx.lineTo(14, 16);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,140,66,.55)";
      ctx.beginPath(); ctx.arc(2, -8, 4 + r * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function drawTower(t) {
    var def = E.TOWERS[t.type];
    ctx.save(); ctx.translate(t.x, t.y);
    ctx.fillStyle = "rgba(0,0,0,.3)";
    ctx.beginPath(); ctx.ellipse(3, 20, 22, 8, 0, 0, Math.PI * 2); ctx.fill();
    // stone base
    ctx.fillStyle = "#5b5348";
    ctx.beginPath();
    ctx.moveTo(-21, 20); ctx.lineTo(-16, -6); ctx.lineTo(16, -6); ctx.lineTo(21, 20);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#6e6455"; ctx.fillRect(-18, -12, 36, 9);
    // level pips
    for (var i = 0; i < t.level; i++) {
      ctx.fillStyle = "#f4c95d";
      ctx.beginPath(); ctx.arc(-10 + i * 10, 14, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    if (t.spec) {
      ctx.fillStyle = "#ff8c42"; ctx.font = "bold 12px Georgia"; ctx.textAlign = "center";
      ctx.fillText(t.spec, 0, -34);
    }
    // top per type
    ctx.save(); ctx.translate(0, -14);
    if (t.type === "arrow" || t.type === "sniper") {
      ctx.fillStyle = "#7a5a38"; ctx.fillRect(-13, -8, 26, 12);
      ctx.save(); ctx.rotate(t.angle);
      ctx.strokeStyle = "#e8dcc0"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(8, 0, 11, -1.2, 1.2); ctx.stroke();
      ctx.strokeStyle = "#f2ead8"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(20, 0); ctx.stroke();
      ctx.restore();
      if (t.type === "sniper") { ctx.fillStyle = "#ef6461"; ctx.beginPath(); ctx.arc(0, -14, 5, 0, Math.PI * 2); ctx.fill(); }
    } else if (t.type === "cannon") {
      ctx.fillStyle = "#3c4048"; ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.rotate(t.angle);
      ctx.fillStyle = "#22252d"; ctx.fillRect(4, -6, 26, 12);
      ctx.fillStyle = "#111"; ctx.beginPath(); ctx.arc(30, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (t.type === "frost") {
      ctx.fillStyle = "rgba(159,216,239,.92)";
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(11, -4); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.lineTo(-11, -4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.8)";
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(5, -8); ctx.lineTo(0, 2); ctx.lineTo(-4, -10); ctx.closePath(); ctx.fill();
    } else if (t.type === "storm") {
      ctx.strokeStyle = "#8d99ae"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -18); ctx.stroke();
      ctx.strokeStyle = "#c792ea"; ctx.lineWidth = 3;
      [9, 14, 19].forEach(function (r, i) {
        ctx.beginPath(); ctx.arc(0, -20, r, Math.PI * (0.15 + i * 0.1), Math.PI * (0.85 - i * 0.1), true); ctx.stroke();
      });
      ctx.fillStyle = "#e6ccff"; ctx.beginPath(); ctx.arc(0, -20, 6, 0, Math.PI * 2); ctx.fill();
    } else if (t.type === "venom") {
      ctx.fillStyle = "#4a5d3a"; ctx.fillRect(-5, -20, 10, 26);
      ctx.fillStyle = "#7fd069";
      ctx.beginPath(); ctx.ellipse(0, -24, 14, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#d8f3c8";
      [[-7, -26], [4, -29], [9, -22]].forEach(function (p) {
        ctx.beginPath(); ctx.arc(p[0], p[1], 3, 0, Math.PI * 2); ctx.fill();
      });
    } else if (t.type === "bank") {
      ctx.fillStyle = "#8a6414"; ctx.fillRect(-15, -16, 30, 22);
      ctx.fillStyle = "#f4c95d";
      ctx.beginPath(); ctx.moveTo(-18, -16); ctx.lineTo(0, -28); ctx.lineTo(18, -16); ctx.closePath(); ctx.fill();
      ctx.font = "bold 17px Georgia"; ctx.textAlign = "center"; ctx.fillStyle = "#241703";
      ctx.fillText("🪙", 0, 2);
    }
    ctx.restore();
    if (t.flash > 0) {
      ctx.fillStyle = "rgba(255,220,150,.55)";
      ctx.beginPath(); ctx.arc(0, -18, 16, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function drawHero() {
    var h = g.hero;
    var moving = Math.hypot(h.tx - h.x, h.ty - h.y) > 6;
    var bob = moving ? Math.sin(performance.now() / 90) * 2.4 : Math.sin(performance.now() / 600) * 1.2;
    ctx.save(); ctx.translate(h.x, h.y + bob);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.beginPath(); ctx.ellipse(2, 20 - bob, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
    // cloak
    ctx.fillStyle = "#7a2e35";
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(13, 18); ctx.lineTo(-13, 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#93393f";
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(7, 18); ctx.lineTo(-4, 18); ctx.closePath(); ctx.fill();
    // head + hair
    ctx.fillStyle = "#f0c8a0"; ctx.beginPath(); ctx.arc(0, -19, 8.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e8e3d8";
    ctx.beginPath(); ctx.arc(0, -23, 8.5, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-8.5, -23, 4, 15); ctx.fillRect(4.5, -23, 4, 15);
    // ember staff toward aim
    ctx.save(); ctx.rotate(h.angle);
    ctx.strokeStyle = "#7a5a38"; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(4, 6); ctx.lineTo(22, -2); ctx.stroke();
    var glow = 0.75 + Math.sin(performance.now() / 200) * 0.25;
    ctx.fillStyle = "rgba(255,140,66," + glow + ")";
    ctx.beginPath(); ctx.arc(24, -3, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffe3b3"; ctx.beginPath(); ctx.arc(24, -3, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // level badge
    ctx.fillStyle = "#d9a441"; ctx.beginPath(); ctx.arc(13, -27, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#241703"; ctx.font = "bold 11px Georgia"; ctx.textAlign = "center";
    ctx.fillText(h.level, 13, -23);
    ctx.restore();
  }
  function drawEnemy(e) {
    var b = E.ENEMIES[e.type];
    var airLift = e.air ? -26 + Math.sin(performance.now() / 160 + e.wobble) * 4 : 0;
    ctx.save(); ctx.translate(e.x, e.y + airLift);
    if (e.air) {
      ctx.fillStyle = "rgba(0,0,0,.3)";
      ctx.beginPath(); ctx.ellipse(4, 30 - airLift, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = "rgba(0,0,0,.32)";
      ctx.beginPath(); ctx.ellipse(2, e.r * 0.85, e.r * 0.95, e.r * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    }
    var frozen = g.time < e.frozenUntil;
    var slowed = g.time < e.slowUntil;
    ctx.save();
    ctx.scale(Math.cos(e.angle) < 0 ? -1 : 1, 1);
    var wob = Math.sin(performance.now() / 130 + e.wobble) * (e.air ? 0 : 1.6);
    ctx.translate(0, wob);
    if (e.type === "flyer") {
      var flap = Math.sin(performance.now() / 70 + e.wobble) * 10;
      ctx.fillStyle = "#6e5488";
      ctx.beginPath(); ctx.ellipse(-4, -8 - flap * 0.4, 17, 6, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-2, 6 + flap * 0.3, 14, 5, 0.7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.ellipse(0, 0, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#e8dcc0";
      ctx.beginPath(); ctx.moveTo(13, -2); ctx.lineTo(23, 1); ctx.lineTo(13, 4); ctx.closePath(); ctx.fill();
    } else {
      // body
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.ellipse(0, 0, e.r, e.r * 1.08, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,.22)";
      ctx.beginPath(); ctx.ellipse(0, e.r * 0.45, e.r * 0.8, e.r * 0.55, 0, 0, Math.PI); ctx.fill();
      // horns / features
      if (e.type === "tank" || e.type === "boss") {
        ctx.fillStyle = "#e8dcc0";
        [[-1, -1], [1, -1]].forEach(function (s) {
          ctx.beginPath();
          ctx.moveTo(s[0] * e.r * 0.55, -e.r * 0.75);
          ctx.lineTo(s[0] * e.r * 1.05, -e.r * 1.45);
          ctx.lineTo(s[0] * e.r * 0.25, -e.r * 0.95);
          ctx.closePath(); ctx.fill();
        });
        ctx.fillStyle = "#3c4048";
        ctx.fillRect(-e.r * 0.7, -e.r * 0.15, e.r * 1.4, e.r * 0.5);
      }
      if (e.type === "healer") {
        ctx.strokeStyle = "#f2ead8"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(e.r * 0.7, e.r * 0.6); ctx.lineTo(e.r * 0.95, -e.r * 1.15); ctx.stroke();
        ctx.fillStyle = "#ffd6e0"; ctx.beginPath(); ctx.arc(e.r * 0.95, -e.r * 1.2, 5, 0, Math.PI * 2); ctx.fill();
      }
      if (e.type === "shield" && e.shield > 0) {
        ctx.strokeStyle = "rgba(140,190,255,.85)"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, e.r + 7, 0, Math.PI * 2); ctx.stroke();
      }
      // eyes
      ctx.fillStyle = "#ffe9a8";
      ctx.beginPath(); ctx.arc(e.r * 0.34, -e.r * 0.3, Math.max(2, e.r * 0.14), 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-e.r * 0.1, -e.r * 0.3, Math.max(2, e.r * 0.14), 0, Math.PI * 2); ctx.fill();
      // ember core
      ctx.fillStyle = "rgba(255,140,66,.9)";
      ctx.beginPath(); ctx.arc(e.r * 0.12, e.r * 0.28, e.r * 0.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (frozen) {
      ctx.fillStyle = "rgba(180,230,255,.55)";
      ctx.beginPath(); ctx.ellipse(0, 0, e.r + 4, e.r + 8, 0, 0, Math.PI * 2); ctx.fill();
    } else if (slowed) {
      ctx.strokeStyle = "rgba(159,216,239,.8)"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 0, e.r + 3, 0, Math.PI * 2); ctx.stroke();
    }
    if (g.time < e.poisonUntil && e.poisonDps > 0) {
      ctx.fillStyle = "rgba(127,208,105,.85)";
      ctx.beginPath(); ctx.arc(-e.r * 0.5, -e.r - 4 + Math.sin(performance.now() / 180 + e.wobble) * 2, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // hp bar
    if (e.hp < e.maxHp || e.shield > 0) {
      var bw = Math.max(34, e.r * 2), bx = e.x - bw / 2, by = e.y + airLift - e.r - 17;
      ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = e.boss ? "#ef6461" : "#7fd069";
      ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 5);
      if (e.maxShield > 0 && e.shield > 0) {
        ctx.fillStyle = "#8cbeff";
        ctx.fillRect(bx, by - 5, bw * Math.max(0, e.shield / e.maxShield), 3.4);
      }
      if (e.boss) {
        ctx.fillStyle = "#fff"; ctx.font = "bold 13px Georgia"; ctx.textAlign = "center";
        ctx.fillText("👹 " + b.name, e.x, by - 10);
      }
    }
  }

  /* ---------- main loop ---------- */
  function frame(ts) {
    if (!g) return;
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    if (!paused) {
      var steps = speed;
      for (var i = 0; i < steps; i++) E.step(g, dt);
      drainEvents();
      // juice update
      particles = particles.filter(function (p) {
        p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
        return p.life > 0;
      });
      floaters = floaters.filter(function (f) { f.life -= dt; f.y -= 42 * dt; return f.life > 0; });
      beams = beams.filter(function (b) { b.life -= dt; return b.life > 0; });
      rings = rings.filter(function (r) {
        r.life -= dt; r.r += (r.max - r.r) * dt * 9; return r.life > 0;
      });
      shake = Math.max(0, shake - dt * 42);
      updateHud(); updateWaveBtn();
      if (selected && g.towers.indexOf(selected) < 0) { selected = null; renderSelected(); }
    }
    draw();
    raf = requestAnimationFrame(frame);
  }

  renderMenu();
})();
