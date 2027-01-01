/* Castlefall Siege — engine.js
   Pure game logic: no DOM, no canvas. Runs in browser (window.Castlefall)
   and Node (module.exports) for tests. Marker: castlefall-1
   Deterministic fixed-step physics: destructible AABB blocks with support/
   sleep, projectile ballistics with wind, explosions, fire, frost. */
(function (global) {
  "use strict";

  var W = 1280, H = 720, GROUND = 640, GRAV = 900;
  var CATAPULT = { x: 150, y: GROUND - 46 };
  var SAVE_KEY = "castlefall-siege-save-v1";

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------------- worlds & story ---------------- */
  var WORLDS = [
    { id: "greenvale", name: "Greenvale Marches", icon: "🌲", sky: ["#1b2a4a", "#3d5a80"], hill: "#24402e", hill2: "#1a3022", ground: "#2e4a2c", groundTop: "#4a7a3f", accent: "#f4c95d",
      story: "Baron Bitter seized the Greenvale toll castles. Captain Mira rolls out the old catapult — one castle at a time, the road home opens." },
    { id: "sunspear", name: "Sunspear Desert", icon: "🏜️", sky: ["#2b1d3a", "#8a5a3a"], hill: "#6e4a2a", hill2: "#553820", ground: "#7a5a2e", groundTop: "#c9a35f", accent: "#ffb347",
      story: "The Baron's sandstone forts guard the oasis road. Fire shot loves dry timber — and the desert wind is nobody's friend." },
    { id: "frostmere", name: "Frostmere Reach", icon: "❄️", sky: ["#0e1c33", "#33506b"], hill: "#33506b", hill2: "#243c52", ground: "#3d5f7d", groundTop: "#d7e8f2", accent: "#9fd8ef",
      story: "Ice castles on the frozen pass. Frost shot shatters glass and brittle stone — bring the whole mountain down on them." },
    { id: "emberdeep", name: "Emberdeep Caldera", icon: "🌋", sky: ["#220d14", "#5a2430"], hill: "#3a1d18", hill2: "#2a1410", ground: "#47241c", groundTop: "#8a4a34", accent: "#ff8c42",
      story: "Powder stores everywhere in the caldera forts. One good bomb and the Baron's own barrels do the sieging for you." },
    { id: "moonspire", name: "Moonspire Capital", icon: "🌙", sky: ["#0a0e2a", "#2a2a5e"], hill: "#1c1c40", hill2: "#14142e", ground: "#26264a", groundTop: "#4a4a7a", accent: "#e8d8a0",
      story: "The Moonspire itself: iron gates, the Baron's Kingsguard, and the stolen Ember Crown at the top. Finish it, Mira." }
  ];

  var LEVEL_NAMES = [
    ["Tollhouse Tower", "Millbrook Keep", "Twin Pines Fort", "The Toll Bridge", "Hedge Knight Hall", "Barrel Yard", "Greenfall Gate", "Keep of Greenvale"],
    ["First Dune Fort", "Caravan Bones", "Oasis Watch", "Glass Flats Keep", "Serpent Walls", "Powder Oasis", "Twin Minarets", "Vault of the Sun"],
    ["Frozen Ford Keep", "Pinefall Towers", "The Howling Gate", "Icebridge Fort", "Aurora Bastion", "Glass Cathedral", "Twin Frost Spires", "Winter's Maw"],
    ["Cinder Gate", "Powderworks", "Ember Twins", "The Ash Bridge", "Magma Keep", "Barrel Cathedral", "Obsidian Towers", "Heart of the Caldera"],
    ["Moon Gate", "Kingsguard Row", "The Silver Bridge", "Starfall Keep", "Twin Moon Spires", "Crown Vault", "The Last Walls", "Moonspire Throne"]
  ];

  /* ---------------- materials & ammo ---------------- */
  var MATS = {
    glass: { hp: 16,  density: 0.6, score: 40 },
    wood:  { hp: 55,  density: 1.0, score: 60 },
    stone: { hp: 130, density: 1.8, score: 100 },
    iron:  { hp: 240, density: 2.6, score: 160 }
  };
  var AMMO = {
    stone: { name: "Stone Shot", icon: "🪨", r: 16, mass: 9,  dmgMul: 1.0, desc: "Heavy and honest. Smashes wood, cracks stone." },
    fire:  { name: "Fire Shot",  icon: "🔥", r: 14, mass: 6,  dmgMul: 0.7, desc: "Sets wood burning, ignites powder barrels." },
    bomb:  { name: "Bomb Shot",  icon: "💣", r: 15, mass: 7,  dmgMul: 0.8, desc: "Explodes on impact. Big radius, big grin." },
    triple:{ name: "Triple Shot",icon: "☄️", r: 11, mass: 5,  dmgMul: 0.75, desc: "Splits into three mid-flight. Tap to split early." },
    frost: { name: "Frost Shot", icon: "❄️", r: 14, mass: 6,  dmgMul: 0.8, desc: "Shatters glass, embrittles stone and iron." }
  };

  /* ---------------- structure builders ----------------
     Coordinates: ground top = GROUND. Builders push bodies with centre x,y. */
  var nextId = 1;
  function block(list, x, y, w, h, mat) {
    var m = MATS[mat];
    list.push({ id: nextId++, type: "block", x: x, y: y, w: w, h: h, vx: 0, vy: 0,
      angle: 0, va: 0, mat: mat, hp: m.hp * (w * h) / 1600, maxHp: m.hp * (w * h) / 1600,
      mass: m.density * w * h / 1600, asleep: true, burning: 0, brittle: 0, dead: false });
  }
  function knight(list, x, y, king) {
    list.push({ id: nextId++, type: "knight", x: x, y: y, w: 34, h: 44, vx: 0, vy: 0,
      angle: 0, va: 0, mat: null, hp: king ? 90 : 34, maxHp: king ? 90 : 34,
      mass: 1.2, asleep: true, burning: 0, brittle: 0, dead: false, king: !!king });
  }
  function barrel(list, x, y) {
    list.push({ id: nextId++, type: "barrel", x: x, y: y, w: 36, h: 44, vx: 0, vy: 0,
      angle: 0, va: 0, mat: null, hp: 22, maxHp: 22, mass: 1.4,
      asleep: true, burning: 0, brittle: 0, dead: false });
  }
  // tower: two posts + slab per floor, knight inside top floor optionally
  function tower(list, cx, floors, mat, opts) {
    opts = opts || {};
    var postH = 92, half = opts.half || 52;
    for (var f = 0; f < floors; f++) {
      var baseY = GROUND - f * (postH + 18);
      block(list, cx - half, baseY - postH / 2, 20, postH, mat);
      block(list, cx + half, baseY - postH / 2, 20, postH, mat);
      if (opts.mid && f === 0) block(list, cx, baseY - 22, 44, 44, mat);
      block(list, cx, baseY - postH - 9, half * 2 + 44, 18, opts.slabMat || mat);
    }
    var topY = GROUND - floors * (postH + 18);
    if (opts.roof) { block(list, cx - 34, topY - 22, 20, 44, mat); block(list, cx + 34, topY - 22, 20, 44, mat); block(list, cx, topY - 53, 120, 18, opts.slabMat || mat); }
    if (opts.knightTop) knight(list, cx, topY - 22, opts.king);
    if (opts.knightIn) knight(list, cx, GROUND - 22, opts.kingIn);
    if (opts.barrelIn) barrel(list, cx + (opts.barrelOff || 0), GROUND - 22);
    return topY;
  }
  function wall(list, cx, rows, mat, cols) {
    cols = cols || 1;
    for (var r = 0; r < rows; r++)
      for (var c = 0; c < cols; c++)
        block(list, cx + (c - (cols - 1) / 2) * 46, GROUND - 22 - r * 44, 44, 44, mat);
  }
  function pyramid(list, cx, rows, mat) {
    for (var r = 0; r < rows; r++) {
      var n = rows - r;
      for (var i = 0; i < n; i++)
        block(list, cx + (i - (n - 1) / 2) * 46, GROUND - 22 - r * 44, 44, 44, mat);
    }
  }
  function bridge(list, x1, x2, height, mat) {
    tower(list, x1, 1, mat, {});
    tower(list, x2, 1, mat, {});
    var y = GROUND - height;
    block(list, (x1 + x2) / 2, y, Math.abs(x2 - x1) + 60, 18, mat);
  }

  /* Level templates: function(list, mat, hard) — mat = primary material,
     hard 0..1 scales extra armour. 8 templates reused with world materials,
     wind and ammo changing the puzzle. */
  var TEMPLATES = [
    function (L, m) { tower(L, 880, 2, m, { knightTop: true, knightIn: true }); },
    function (L, m) { tower(L, 800, 2, m, { knightIn: true }); wall(L, 1010, 3, m); knight(L, 1010, GROUND - 3 * 44 - 22); barrel(L, 930, GROUND - 22); },
    function (L, m) { tower(L, 760, 2, m, { knightTop: true }); tower(L, 1020, 2, m, { knightIn: true }); bridge(L, 890, 890, 110, m); knight(L, 890, GROUND - 110 - 31); },
    function (L, m) { pyramid(L, 900, 4, m); knight(L, 900, GROUND - 4 * 44 - 22); barrel(L, 790, GROUND - 22); barrel(L, 1010, GROUND - 22); knight(L, 1080, GROUND - 22); },
    function (L, m) { tower(L, 820, 3, m, { knightIn: true, barrelIn: true, barrelOff: 0 }); knight(L, 820, GROUND - 3 * 110 - 22); wall(L, 640, 4, m); },
    function (L, m, hard) { tower(L, 780, 2, m, { knightTop: true, roof: true }); tower(L, 1040, 3, m, { knightIn: true }); barrel(L, 910, GROUND - 22); if (hard > 0.4) wall(L, 640, 3, "stone"); },
    function (L, m) { wall(L, 700, 5, m); tower(L, 950, 3, m, { knightIn: true, knightTop: true }); barrel(L, 820, GROUND - 22); knight(L, 1120, GROUND - 22); },
    function (L, m, hard) { tower(L, 740, 3, m, { knightTop: true }); tower(L, 1080, 3, m, { knightIn: true }); pyramid(L, 910, 3, m); knight(L, 910, GROUND - 3 * 44 - 22, hard > 0.7); barrel(L, 910, GROUND - 22); barrel(L, 830, GROUND - 22); barrel(L, 990, GROUND - 22); }
  ];

  var WORLD_MAT = ["wood", "wood", "stone", "stone", "iron"];
  var WORLD_AMMO = [
    ["stone", "stone", "stone", "fire"],
    ["stone", "fire", "stone", "fire", "bomb"],
    ["stone", "frost", "stone", "frost", "bomb"],
    ["bomb", "stone", "fire", "bomb", "triple"],
    ["triple", "bomb", "frost", "stone", "bomb", "fire"]
  ];
  var WORLD_WIND = [0, 26, -20, 14, -30];

  function levelDef(idx) {
    var world = Math.floor(idx / 8), n = idx % 8;
    var ammo = WORLD_AMMO[world].slice();
    if (n >= 4 && ammo.length < 6) ammo.push(world >= 2 ? "bomb" : "stone");
    if (n === 7) ammo.push("bomb");
    return {
      idx: idx, world: world, n: n,
      name: LEVEL_NAMES[world][n],
      worldName: WORLDS[world].name,
      mat: WORLD_MAT[world],
      hard: world / 4,
      wind: WORLD_WIND[world] * (n % 3 === 0 ? 0 : (n % 2 ? 1 : -1)),
      ammo: ammo,
      boss: n === 7,
      starScore: 3000 + idx * 95
    };
  }

  function buildLevel(idx) {
    var def = levelDef(idx);
    nextId = 1;
    var bodies = [];
    TEMPLATES[def.n](bodies, def.mat, def.hard);
    // world flavour armour: later worlds swap some blocks up a material
    if (def.world >= 2) {
      var rng = mulberry32(1000 + idx);
      bodies.forEach(function (b) {
        if (b.type === "block" && rng() < 0.22 && b.mat === "stone") { b.mat = "iron"; b.hp = b.maxHp = MATS.iron.hp * b.w * b.h / 1600; }
        if (b.type === "block" && def.world === 2 && rng() < 0.18) { b.mat = "glass"; b.hp = b.maxHp = MATS.glass.hp * b.w * b.h / 1600; }
      });
    }
    return { def: def, bodies: bodies };
  }

  /* ---------------- upgrades & profile ---------------- */
  var UPGRADES = {
    power:  { name: "Counterweight", icon: "⚖️", max: 5, baseCost: 300, desc: "+8% launch power per level" },
    damage: { name: "Iron-Shod Arm", icon: "🦾", max: 5, baseCost: 300, desc: "+10% shot damage per level" },
    guide:  { name: "Spotter's Glass", icon: "🔭", max: 3, baseCost: 250, desc: "Longer aim trajectory guide" },
    ammo:   { name: "Extra Shot", icon: "🎯", max: 3, baseCost: 500, desc: "+1 stone shot every level" }
  };
  function upgradeCost(key, lvl) { return Math.round(UPGRADES[key].baseCost * Math.pow(1.7, lvl)); }

  function blankProfile() {
    return { v: 1, coins: 0, stars: {}, best: {}, unlocked: 1, upgrades: { power: 0, damage: 0, guide: 0, ammo: 0 }, sound: true, totalWins: 0 };
  }
  function sanitizeProfile(p) {
    var b = blankProfile();
    if (!p || typeof p !== "object") return b;
    b.coins = Math.max(0, Math.floor(+p.coins || 0));
    b.unlocked = clamp(Math.floor(+p.unlocked || 1), 1, 40);
    b.totalWins = Math.max(0, Math.floor(+p.totalWins || 0));
    b.sound = p.sound !== false;
    if (p.stars && typeof p.stars === "object")
      for (var k in p.stars) { var s = clamp(Math.floor(+p.stars[k] || 0), 0, 3); if (s) b.stars[k] = s; }
    if (p.best && typeof p.best === "object")
      for (var k2 in p.best) b.best[k2] = Math.max(0, Math.floor(+p.best[k2] || 0));
    if (p.upgrades) for (var u in UPGRADES) b.upgrades[u] = clamp(Math.floor(+p.upgrades[u] || 0), 0, UPGRADES[u].max);
    return b;
  }
  function loadProfile(store) {
    try {
      var raw = store.getItem(SAVE_KEY);
      if (raw) return sanitizeProfile(JSON.parse(raw));
      var bak = store.getItem(SAVE_KEY + "-bak");
      if (bak) return sanitizeProfile(JSON.parse(bak));
    } catch (e) {
      try { var bak2 = store.getItem(SAVE_KEY + "-bak"); if (bak2) return sanitizeProfile(JSON.parse(bak2)); } catch (e2) {}
    }
    return blankProfile();
  }
  function saveProfile(store, p) {
    try {
      var prev = store.getItem(SAVE_KEY);
      if (prev) store.setItem(SAVE_KEY + "-bak", prev);
      store.setItem(SAVE_KEY, JSON.stringify(p));
    } catch (e) {}
    return p;
  }
  function totalStars(p) { var t = 0; for (var k in p.stars) t += p.stars[k]; return t; }
  function buyUpgrade(p, key) {
    var u = UPGRADES[key]; if (!u) return { ok: false, why: "unknown" };
    var lvl = p.upgrades[key] || 0;
    if (lvl >= u.max) return { ok: false, why: "max" };
    var cost = upgradeCost(key, lvl);
    if (p.coins < cost) return { ok: false, why: "coins", cost: cost };
    p.coins -= cost; p.upgrades[key] = lvl + 1;
    return { ok: true, cost: cost, lvl: lvl + 1 };
  }

  /* ---------------- game state & physics ---------------- */
  function createGame(idx, profile) {
    var built = buildLevel(idx);
    var up = (profile && profile.upgrades) || { power: 0, damage: 0, guide: 0, ammo: 0 };
    var ammo = built.def.ammo.slice();
    for (var i = 0; i < (up.ammo || 0); i++) ammo.push("stone");
    return {
      idx: idx, def: built.def, bodies: built.bodies,
      ammo: ammo, shotIdx: 0, projectiles: [],
      score: 0, coinsEarned: 0, destroyed: 0, knightsDown: 0,
      knightsTotal: built.bodies.filter(function (b) { return b.type === "knight"; }).length,
      phase: "aim", // aim | flying | won | lost
      time: 0, settleTimer: 0, events: [],
      powerMul: 1 + 0.08 * (up.power || 0),
      dmgMul: 1 + 0.10 * (up.damage || 0),
      guideLvl: up.guide || 0
    };
  }
  function currentAmmo(g) { return g.ammo[g.shotIdx] || null; }
  function shotsLeft(g) { return g.ammo.length - g.shotIdx; }

  function launch(g, angleDeg, power) {
    if (g.phase !== "aim") return null;
    var type = currentAmmo(g); if (!type) return null;
    var a = AMMO[type];
    var ang = clamp(angleDeg, 5, 85) * Math.PI / 180;
    var speed = (340 + clamp(power, 0.1, 1) * 660) * g.powerMul;
    var p = { type: type, x: CATAPULT.x + 26, y: CATAPULT.y - 30, r: a.r, mass: a.mass,
      vx: Math.cos(ang) * speed, vy: -Math.sin(ang) * speed, angle: 0, va: 3,
      split: false, dead: false, rest: 0 };
    g.projectiles.push(p);
    g.shotIdx++;
    g.phase = "flying";
    g.settleTimer = 0;
    g.events.push({ kind: "launch", ammo: type });
    return p;
  }
  function splitProjectile(g, p) {
    if (!p || p.type !== "triple" || p.split || p.dead) return false;
    p.split = true;
    [-70, 70].forEach(function (dv) {
      g.projectiles.push({ type: "triple", x: p.x, y: p.y, r: 10, mass: 4,
        vx: p.vx, vy: p.vy + dv, angle: 0, va: 5, split: true, dead: false, rest: 0 });
    });
    g.events.push({ kind: "split", x: p.x, y: p.y });
    return true;
  }

  function wake(g, b) { if (b && !b.dead) b.asleep = false; }
  function wakeNear(g, x, y, rad) {
    g.bodies.forEach(function (b) {
      if (!b.dead && Math.abs(b.x - x) < rad && Math.abs(b.y - y) < rad) b.asleep = false;
    });
  }
  function damageBody(g, b, dmg, cause) {
    if (b.dead || dmg <= 0) return;
    if (b.brittle > 0 && b.type === "block") dmg *= 1.6;
    b.hp -= dmg;
    wake(g, b);
    if (b.hp <= 0) killBody(g, b, cause);
  }
  function killBody(g, b, cause) {
    if (b.dead) return;
    b.dead = true;
    wakeNear(g, b.x, b.y, 170);
    if (b.type === "knight") {
      g.knightsDown++; g.score += b.king ? 2000 : 1000; g.coinsEarned += b.king ? 60 : 25;
      g.events.push({ kind: "knightDown", x: b.x, y: b.y, king: !!b.king });
    } else if (b.type === "barrel") {
      g.score += 300; g.destroyed++;
      g.events.push({ kind: "barrel", x: b.x, y: b.y });
      explode(g, b.x, b.y, 150, 190);
    } else {
      g.score += MATS[b.mat].score; g.destroyed++; g.coinsEarned += 2;
      g.events.push({ kind: "break", x: b.x, y: b.y, mat: b.mat, w: b.w, h: b.h });
    }
  }
  function explode(g, x, y, radius, power) {
    g.events.push({ kind: "explosion", x: x, y: y, radius: radius });
    g.bodies.forEach(function (b) {
      if (b.dead) return;
      var dx = b.x - x, dy = b.y - y;
      var d = Math.max(30, Math.sqrt(dx * dx + dy * dy));
      if (d > radius + 60) return;
      var f = clamp(1 - d / (radius + 60), 0, 1);
      wake(g, b);
      b.vx += (dx / d) * power * 2.2 * f / Math.sqrt(b.mass);
      b.vy += (dy / d - 0.55) * power * 2.0 * f / Math.sqrt(b.mass);
      b.va += (dx > 0 ? 1 : -1) * 2.4 * f;
      damageBody(g, b, power * f * (b.type === "knight" ? 0.9 : 1), "explosion");
    });
  }

  function supported(g, b) {
    var bottom = b.y + b.h / 2;
    if (bottom >= GROUND - 2) return true;
    for (var i = 0; i < g.bodies.length; i++) {
      var o = g.bodies[i];
      if (o === b || o.dead) continue;
      var top = o.y - o.h / 2;
      if (Math.abs(top - bottom) < 6 && Math.abs(o.x - b.x) < (o.w + b.w) / 2 - 8) return true;
    }
    return false;
  }

  function stepBodies(g, dt) {
    var bodies = g.bodies;
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      if (b.dead) continue;
      if (b.burning > 0) {
        b.burning -= dt;
        damageBody(g, b, 14 * dt, "fire");
        if (b.dead) continue;
        if (Math.random() < dt * 2) wakeNear(g, b.x, b.y, 90);
      }
      if (b.brittle > 0) b.brittle -= dt;
      if (b.asleep) {
        if (!supported(g, b)) b.asleep = false;
        else continue;
      }
      b.vy += GRAV * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.angle += b.va * dt;
      b.va *= (1 - 1.6 * dt);
      // ground
      var bottom = b.y + b.h / 2;
      if (bottom > GROUND) {
        var impact = b.vy;
        b.y = GROUND - b.h / 2;
        if (impact > 260) damageBody(g, b, (impact - 220) * 0.16 * Math.sqrt(b.mass), "fall");
        b.vy = impact > 320 ? -impact * 0.18 : 0;
        b.vx *= 0.62; b.va *= 0.5;
        b.angle *= 0.7;
        if (Math.abs(b.vx) < 14 && b.vy === 0) { b.vx = 0; b.asleep = true; b.angle = clamp(b.angle, -0.5, 0.5); }
      }
      if (b.x < 30) { b.x = 30; b.vx = Math.abs(b.vx) * 0.4; }
      if (b.x > W - 24) { b.x = W - 24; b.vx = -Math.abs(b.vx) * 0.4; }
    }
    // pair collisions (AABB)
    for (var a = 0; a < bodies.length; a++) {
      var A = bodies[a]; if (A.dead) continue;
      for (var c = a + 1; c < bodies.length; c++) {
        var B = bodies[c]; if (B.dead) continue;
        if (A.asleep && B.asleep) continue;
        var dx = B.x - A.x, dy = B.y - A.y;
        var px = (A.w + B.w) / 2 - Math.abs(dx);
        var py = (A.h + B.h) / 2 - Math.abs(dy);
        if (px <= 0 || py <= 0) continue;
        var relVx = B.vx - A.vx, relVy = B.vy - A.vy;
        var relSpeed = Math.sqrt(relVx * relVx + relVy * relVy);
        if (py < px) { // vertical resolve: one lands on other
          var top = dy > 0 ? A : B, bot = dy > 0 ? B : A;
          var fallSpeed = Math.max(0, top.vy - bot.vy);
          top.y -= py;
          if (fallSpeed > 240) {
            damageBody(g, top, (fallSpeed - 200) * 0.13 * Math.sqrt(top.mass), "crush");
            damageBody(g, bot, (fallSpeed - 200) * 0.16 * Math.sqrt(top.mass), "crush");
            g.events.push({ kind: "crash", x: top.x, y: top.y + top.h / 2, power: fallSpeed });
          }
          top.vy = Math.min(top.vy, bot.vy);
          top.vx *= 0.78;
          if (Math.abs(top.vx) < 16 && Math.abs(top.vy) < 30) { top.vx = 0; top.vy = 0; top.asleep = true; top.angle *= 0.6; }
          wake(g, bot);
        } else { // horizontal shove
          var dir = dx > 0 ? 1 : -1;
          var push = px / 2;
          if (!A.asleep) A.x -= dir * push;
          if (!B.asleep) B.x += dir * push;
          var transfer = relVx * 0.55;
          if (Math.abs(relSpeed) > 200) {
            damageBody(g, A, (relSpeed - 160) * 0.08 * Math.sqrt(B.mass), "crash");
            damageBody(g, B, (relSpeed - 160) * 0.08 * Math.sqrt(A.mass), "crash");
          }
          wake(g, A); wake(g, B);
          A.vx += transfer * (B.mass / (A.mass + B.mass)) * 1.4;
          B.vx -= transfer * (A.mass / (A.mass + B.mass)) * 1.4;
          A.va += dir * 0.6; B.va -= dir * 0.6;
        }
      }
    }
  }

  function stepProjectiles(g, dt) {
    g.projectiles.forEach(function (p) {
      if (p.dead) return;
      p.vy += GRAV * dt;
      p.vx += g.def.wind * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.angle += p.va * dt;
      if (p.type === "triple" && !p.split && p.vy > -40 && p.vx > 0) splitProjectile(g, p);
      // ground
      if (p.y + p.r > GROUND) {
        p.y = GROUND - p.r;
        if (p.type === "bomb") { explode(g, p.x, p.y, 155, 200 * g.dmgMul); p.dead = true; return; }
        if (Math.abs(p.vy) > 240) { p.vy = -p.vy * 0.32; p.vx *= 0.7; g.events.push({ kind: "thud", x: p.x, y: p.y }); }
        else { p.vy = 0; p.vx *= (1 - 3.2 * dt); if (Math.abs(p.vx) < 26) p.dead = true; }
      }
      if (p.x > W + 60 || p.x < -60) { p.dead = true; return; }
      // bodies
      for (var i = 0; i < g.bodies.length; i++) {
        var b = g.bodies[i]; if (b.dead) continue;
        var cx = clamp(p.x, b.x - b.w / 2, b.x + b.w / 2);
        var cy = clamp(p.y, b.y - b.h / 2, b.y + b.h / 2);
        var dx = p.x - cx, dy = p.y - cy;
        if (dx * dx + dy * dy > p.r * p.r) continue;
        var speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
        var a = AMMO[p.type];
        var dmg = speed * 0.16 * a.mass * a.dmgMul * g.dmgMul / 3.2;
        if (p.type === "frost" && b.type === "block") {
          if (b.mat === "glass") dmg *= 3.2;
          b.brittle = 14;
          g.events.push({ kind: "frost", x: p.x, y: p.y });
        }
        if (p.type === "fire") {
          if (b.type === "block" && b.mat === "wood") b.burning = 7;
          if (b.type === "barrel") { damageBody(g, b, 999, "fire"); }
          g.events.push({ kind: "fireHit", x: p.x, y: p.y });
        }
        if (p.type === "bomb") {
          explode(g, p.x, p.y, 155, 200 * g.dmgMul);
          p.dead = true;
          break;
        }
        wake(g, b); wakeNear(g, b.x, b.y, 130);
        var imp = p.mass / (p.mass + b.mass * 2.2);
        b.vx += p.vx * imp * 0.85;
        b.vy += Math.min(0, p.vy) * imp * 0.35 - 24 * imp;
        b.va += (p.y < b.y ? -1 : 1) * imp * 2.2;
        damageBody(g, b, dmg, "shot");
        g.events.push({ kind: "hit", x: p.x, y: p.y, power: speed, mat: b.mat, type: b.type });
        // projectile loses energy / deflects
        p.vx *= 0.34; p.vy *= 0.42;
        p.x += p.vx * dt * 2; p.y -= 4;
        if (speed < 190) p.dead = true;
        break;
      }
    });
    g.projectiles = g.projectiles.filter(function (p) { return !p.dead; });
  }

  function isSettled(g) {
    if (g.projectiles.length) return false;
    return g.bodies.every(function (b) {
      return b.dead || b.asleep || (Math.abs(b.vx) < 18 && Math.abs(b.vy) < 26);
    });
  }
  function starsFor(g) {
    if (g.knightsDown < g.knightsTotal) return 0;
    var s = 1;
    if (shotsLeft(g) >= 1) s++;
    if (g.score + shotsLeft(g) * 500 >= g.def.starScore) s++;
    return s;
  }
  function finalScore(g) { return g.score + (g.phase === "won" ? shotsLeft(g) * 500 : 0); }

  function step(g, dt) {
    g.events = [];
    if (g.phase === "won" || g.phase === "lost") return g.events;
    var sub = Math.max(1, Math.round(dt / (1 / 120)));
    var sdt = dt / sub;
    for (var i = 0; i < sub; i++) {
      g.time += sdt;
      stepProjectiles(g, sdt);
      stepBodies(g, sdt);
    }
    if (g.knightsDown >= g.knightsTotal && g.phase === "flying") {
      g.settleTimer += dt;
      if (g.settleTimer > 1.1 || isSettled(g)) {
        g.phase = "won";
        g.coinsEarned += 40 + g.idx * 4 + shotsLeft(g) * 15;
        g.events.push({ kind: "won", stars: starsFor(g), score: finalScore(g) });
      }
    } else if (g.phase === "flying" && isSettled(g)) {
      g.settleTimer += dt;
      if (g.settleTimer > 0.7) {
        if (shotsLeft(g) > 0) { g.phase = "aim"; g.settleTimer = 0; g.events.push({ kind: "ready" }); }
        else { g.phase = "lost"; g.events.push({ kind: "lost" }); }
      }
    } else if (g.phase === "flying") g.settleTimer = 0;
    return g.events;
  }

  // trajectory preview points (no collisions), guideLvl = how many dots
  function trajectory(g, angleDeg, power, count) {
    var ang = clamp(angleDeg, 5, 85) * Math.PI / 180;
    var speed = (340 + clamp(power, 0.1, 1) * 660) * g.powerMul;
    var x = CATAPULT.x + 26, y = CATAPULT.y - 30;
    var vx = Math.cos(ang) * speed, vy = -Math.sin(ang) * speed;
    var pts = [], dt = 0.09;
    for (var i = 0; i < count; i++) {
      vy += GRAV * dt; vx += g.def.wind * dt;
      x += vx * dt; y += vy * dt;
      if (y > GROUND) break;
      pts.push({ x: x, y: y });
    }
    return pts;
  }

  // headless: fire one shot and run until settled / phase change (tests/solver)
  function simulateShot(g, angleDeg, power, maxSeconds) {
    if (!launch(g, angleDeg, power)) return false;
    var t = 0, dt = 1 / 60;
    while (t < (maxSeconds || 14) && g.phase === "flying") { step(g, dt); t += dt; }
    return true;
  }

  var api = {
    W: W, H: H, GROUND: GROUND, GRAV: GRAV, CATAPULT: CATAPULT,
    WORLDS: WORLDS, LEVEL_NAMES: LEVEL_NAMES, MATS: MATS, AMMO: AMMO,
    UPGRADES: UPGRADES, SAVE_KEY: SAVE_KEY,
    levelDef: levelDef, buildLevel: buildLevel, createGame: createGame,
    currentAmmo: currentAmmo, shotsLeft: shotsLeft,
    launch: launch, splitProjectile: splitProjectile, step: step,
    isSettled: isSettled, starsFor: starsFor, finalScore: finalScore,
    trajectory: trajectory, simulateShot: simulateShot, explode: explode,
    blankProfile: blankProfile, sanitizeProfile: sanitizeProfile,
    loadProfile: loadProfile, saveProfile: saveProfile,
    totalStars: totalStars, buyUpgrade: buyUpgrade, upgradeCost: upgradeCost,
    mulberry32: mulberry32, marker: "castlefall-1"
  };
  global.Castlefall = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
