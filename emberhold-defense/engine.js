/* Emberhold Defense — engine.js
   Pure game logic: no DOM, no canvas. Runs in browser (window.Emberhold)
   and Node (module.exports) for tests. Marker: emberhold-1 */
(function (global) {
  "use strict";

  var COLS = 16, ROWS = 10, CELL = 60;
  var W = COLS * CELL, H = ROWS * CELL;

  /* ---------------- deterministic RNG ---------------- */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- worlds & campaign ---------------- */
  var WORLDS = [
    { id: "verdant", name: "Verdant Marches", icon: "🌲",
      story: "The Ashen Horde crossed the river at dawn. Seraphine, last Ember Warden, must hold the forest road until the villages evacuate.",
      sky: "#16281c", ground: "#22402a", ground2: "#2a4d33", path: "#8a6b45", pathEdge: "#6d5434", decor: "tree", accent: "#7fd069" },
    { id: "sunspear", name: "Sunspear Desert", icon: "🏜️",
      story: "Beyond the dunes lies the Sunken Vault. The Horde races for its Ember Heart — Seraphine races faster.",
      sky: "#2b1d10", ground: "#7a5a2e", ground2: "#8a6836", path: "#c9a35f", pathEdge: "#a37f42", decor: "cactus", accent: "#f4c95d" },
    { id: "frostmere", name: "Frostmere Reach", icon: "❄️",
      story: "Winter locks the pass, but the Horde burns its way through. Hold the ice road, or the north falls silent forever.",
      sky: "#101c2b", ground: "#33506b", ground2: "#3d5f7d", path: "#b9d2e4", pathEdge: "#8fb0c9", decor: "pine", accent: "#9fd8ef" },
    { id: "cinder", name: "Cinder Caldera", icon: "🌋",
      story: "At the mountain's burning heart, the Ashen King waits. One last defense — for every village, every road, every ember.",
      sky: "#220d0d", ground: "#3a1d18", ground2: "#47241c", path: "#6e4a3a", pathEdge: "#54362a", decor: "rock", accent: "#ff8c42" }
  ];

  var LEVEL_NAMES = [
    ["River Road", "Thornwood Bend", "Millbrook Ford", "The Long Hedge", "Emberwatch Post", "Siege of Greenfall"],
    ["First Dunes", "Caravan Bones", "Oasis Ambush", "The Glass Flats", "Serpent Canyon", "Vault of the Sun"],
    ["Frozen Ford", "Pinefall Trail", "The Howling Pass", "Icebridge", "Aurora Ridge", "Winter's Maw"],
    ["Ashfall Slope", "Obsidian Gates", "Lava Channels", "The Furnace Stair", "Throne Approach", "The Ashen King"]
  ];

  /* Path layouts: arrays of paths; each path is [col,row] waypoints (cell coords,
     may sit off-grid at entry/exit). Layout 3 is a twin-gate merge. */
  var LAYOUTS = [
    [[[-1, 2], [12, 2], [12, 5], [3, 5], [3, 8], [16, 8]]],
    [[[-1, 8], [4, 8], [4, 2], [9, 2], [9, 7], [13, 7], [13, 3], [16, 3]]],
    [[[-1, 1], [14, 1], [14, 8], [2, 8], [2, 4], [16, 4]]],
    [[[-1, 2], [7, 2], [7, 5], [16, 5]], [[-1, 8], [7, 8], [7, 5], [16, 5]]]
  ];

  function levelDef(id) { // id 1..24
    var idx = Math.max(1, Math.min(24, id | 0)) - 1;
    var world = Math.floor(idx / 6), inWorld = idx % 6;
    return {
      id: idx + 1, world: world, inWorld: inWorld,
      name: LEVEL_NAMES[world][inWorld],
      layout: (world + inWorld) % LAYOUTS.length,
      waves: 8 + inWorld * 2 + world * 2,
      startGold: 250 + world * 70 + inWorld * 20,
      lives: 20,
      hpMul: 1 + idx * 0.20,
      bountyMul: 1 + idx * 0.04,
      boss: inWorld === 5
    };
  }
  var CAMPAIGN = [];
  for (var li = 1; li <= 24; li++) CAMPAIGN.push(levelDef(li));

  /* ---------------- towers ---------------- */
  var TOWERS = {
    arrow:  { name: "Arrow Spire", icon: "🏹", cost: 50,  range: 150, dmg: 14, rate: 2.2, projSpeed: 520, air: true,
              desc: "Fast arrows. Hits air.", color: "#d9a441",
              specA: { name: "Storm Arrows", desc: "+60% fire rate, arrows pierce" },
              specB: { name: "Longbow Loft", desc: "+45% range, +50% damage" } },
    cannon: { name: "Bombard", icon: "💣", cost: 110, range: 140, dmg: 42, rate: 0.55, projSpeed: 340, splash: 62, air: false,
              desc: "Splash damage. Ground only.", color: "#8d99ae",
              specA: { name: "Cluster Shells", desc: "Bigger blast, mini-bombs" },
              specB: { name: "Siege Mortar", desc: "+70% damage, +25% range" } },
    frost:  { name: "Frost Obelisk", icon: "🧊", cost: 80,  range: 130, dmg: 6,  rate: 1.4, projSpeed: 460, slow: 0.45, slowDur: 1.6, air: true,
              desc: "Slows enemies 45%.", color: "#9fd8ef",
              specA: { name: "Deep Freeze", desc: "Slow 65%, chance to freeze" },
              specB: { name: "Glacial Aura", desc: "Slows everything in range" } },
    storm:  { name: "Storm Coil", icon: "⚡", cost: 130, range: 145, dmg: 26, rate: 0.9, projSpeed: 9999, chain: 3, air: true,
              desc: "Lightning chains to 3.", color: "#c792ea",
              specA: { name: "Tempest", desc: "Chains to 6, full damage" },
              specB: { name: "Overcharge", desc: "+80% damage, stuns briefly" } },
    sniper: { name: "Ember Marksman", icon: "🎯", cost: 120, range: 270, dmg: 95, rate: 0.32, projSpeed: 900, air: true, crit: 0.25,
              desc: "Huge range & damage, slow.", color: "#ef6461",
              specA: { name: "Dragonslayer", desc: "+120% vs bosses/tanks" },
              specB: { name: "Rapid Repeater", desc: "Triple fire rate" } },
    venom:  { name: "Venom Totem", icon: "☠️", cost: 90,  range: 135, dmg: 4,  rate: 1.1, projSpeed: 440, poison: 16, poisonDur: 4, air: false,
              desc: "Poison melts armour over time.", color: "#7fd069",
              specA: { name: "Plague Bloom", desc: "Poison spreads to neighbours" },
              specB: { name: "Acid Rounds", desc: "Poison shreds armour" } },
    bank:   { name: "Ember Bank", icon: "🪙", cost: 100, range: 0, dmg: 0, rate: 0, projSpeed: 0, air: false, income: 14,
              desc: "+14 gold each wave. No attack.", color: "#f4c95d",
              specA: { name: "Mint", desc: "+30 gold each wave" },
              specB: { name: "War Bonds", desc: "Interest: +4% of gold/wave" } }
  };
  var TOWER_KEYS = Object.keys(TOWERS);

  function upgradeCost(t) { // t.level 1->2, 2->3(spec)
    var base = TOWERS[t.type].cost;
    return t.level === 1 ? Math.round(base * 0.9) : Math.round(base * 1.6);
  }
  function towerStats(t) {
    var b = TOWERS[t.type];
    var s = { range: b.range, dmg: b.dmg, rate: b.rate, splash: b.splash || 0,
              slow: b.slow || 0, slowDur: b.slowDur || 0, chain: b.chain || 0,
              poison: b.poison || 0, poisonDur: b.poisonDur || 0,
              income: b.income || 0, crit: b.crit || 0, air: !!b.air,
              projSpeed: b.projSpeed, pierce: false, aura: false, freeze: 0,
              stun: 0, bossMul: 1, spread: false, shred: false, interest: 0 };
    if (t.level >= 2) { s.dmg *= 1.7; s.range *= 1.12; s.income = Math.round(s.income * 1.8); }
    if (t.level >= 3 && t.spec) {
      var k = t.type + t.spec;
      if (k === "arrowA") { s.rate *= 1.6; s.pierce = true; }
      if (k === "arrowB") { s.range *= 1.45; s.dmg *= 1.5; }
      if (k === "cannonA") { s.splash *= 1.6; s.dmg *= 1.25; }
      if (k === "cannonB") { s.dmg *= 1.7; s.range *= 1.25; }
      if (k === "frostA") { s.slow = 0.65; s.slowDur = 2.2; s.freeze = 0.18; }
      if (k === "frostB") { s.aura = true; s.range *= 1.25; }
      if (k === "stormA") { s.chain = 6; }
      if (k === "stormB") { s.dmg *= 1.8; s.stun = 0.35; }
      if (k === "sniperA") { s.bossMul = 2.2; s.dmg *= 1.3; }
      if (k === "sniperB") { s.rate *= 3; s.dmg *= 0.75; }
      if (k === "venomA") { s.spread = true; s.poison *= 1.5; }
      if (k === "venomB") { s.shred = true; s.poison *= 1.4; }
      if (k === "bankA") { s.income = 30; }
      if (k === "bankB") { s.interest = 0.04; }
    }
    return s;
  }

  /* ---------------- enemies ---------------- */
  var ENEMIES = {
    grunt:  { name: "Ash Grunt",   hp: 55,   speed: 52,  bounty: 6,  lives: 1, r: 15, color: "#b5523c" },
    runner: { name: "Cinder Runner", hp: 38, speed: 96,  bounty: 7,  lives: 1, r: 13, color: "#e07a3f" },
    swarm:  { name: "Ember Imp",   hp: 20,   speed: 74,  bounty: 3,  lives: 1, r: 10, color: "#f4a259" },
    tank:   { name: "Obsidian Brute", hp: 460, speed: 34, bounty: 26, lives: 3, r: 21, color: "#5a4a52", armour: 0.35 },
    flyer:  { name: "Ashwing",     hp: 70,   speed: 82,  bounty: 10, lives: 1, r: 14, color: "#9b7eb8", air: true },
    healer: { name: "Cinder Acolyte", hp: 120, speed: 56, bounty: 16, lives: 1, r: 15, color: "#d96c85", heals: 14 },
    shield: { name: "Wardbearer",  hp: 210,  speed: 46,  bounty: 18, lives: 2, r: 17, color: "#6c8ebf", shield: 140 },
    boss:   { name: "Ashen Warlord", hp: 4200, speed: 27, bounty: 400, lives: 20, r: 30, color: "#8e2f32", armour: 0.25, boss: true }
  };

  /* Wave composition: deterministic from campaign progress. Returns
     [{type, count, gap}] groups. progress = level id (1..24) or 24+endless. */
  function waveComp(levelId, wave, totalWaves, bossLevel) {
    var p = levelId;
    var groups = [];
    var base = 6 + Math.floor(wave * 1.1);
    groups.push({ type: "grunt", count: base, gap: 0.85 });
    if (wave >= 2 || p >= 3) groups.push({ type: "runner", count: 3 + Math.floor(wave * 0.7), gap: 0.45 });
    if (wave >= 3 || p >= 5) groups.push({ type: "swarm", count: 8 + wave, gap: 0.28 });
    if (p >= 4 && wave >= 3) groups.push({ type: "tank", count: 1 + Math.floor(wave / 3), gap: 1.6 });
    if (p >= 7 && wave >= 2) groups.push({ type: "flyer", count: 3 + Math.floor(wave * 0.6), gap: 0.6 });
    if (p >= 10 && wave >= 4) groups.push({ type: "healer", count: 1 + Math.floor(wave / 4), gap: 2.2 });
    if (p >= 13 && wave >= 4) groups.push({ type: "shield", count: 2 + Math.floor(wave / 3), gap: 1.1 });
    if (bossLevel && (wave === totalWaves || !isFinite(totalWaves))) {
      groups.push({ type: "boss", count: 1, gap: 1 });
      groups.push({ type: "runner", count: 10, gap: 0.7 });
    }
    return groups;
  }
  function waveHpMul(levelId, wave) {
    return (1 + (levelId - 1) * 0.23) * Math.pow(1.13, wave - 1);
  }

  /* ---------------- paths ---------------- */
  function buildPath(waypoints) {
    var pts = waypoints.map(function (w) { return { x: (w[0] + 0.5) * CELL, y: (w[1] + 0.5) * CELL }; });
    var segs = [], total = 0;
    for (var i = 0; i < pts.length - 1; i++) {
      var dx = pts[i + 1].x - pts[i].x, dy = pts[i + 1].y - pts[i].y;
      var len = Math.hypot(dx, dy);
      segs.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y, len: len, start: total });
      total += len;
    }
    return { pts: pts, segs: segs, total: total };
  }
  function posAt(path, dist) {
    if (dist <= 0) { var s0 = path.segs[0]; return { x: s0.x1, y: s0.y1, angle: Math.atan2(s0.y2 - s0.y1, s0.x2 - s0.x1) }; }
    for (var i = 0; i < path.segs.length; i++) {
      var s = path.segs[i];
      if (dist <= s.start + s.len || i === path.segs.length - 1) {
        var t = s.len ? Math.min(1, (dist - s.start) / s.len) : 0;
        return { x: s.x1 + (s.x2 - s.x1) * t, y: s.y1 + (s.y2 - s.y1) * t,
                 angle: Math.atan2(s.y2 - s.y1, s.x2 - s.x1) };
      }
    }
  }
  function pathCells(layoutIdx) {
    var cells = {};
    LAYOUTS[layoutIdx].forEach(function (wp) {
      for (var i = 0; i < wp.length - 1; i++) {
        var x = wp[i][0], y = wp[i][1], tx = wp[i + 1][0], ty = wp[i + 1][1];
        var steps = Math.max(Math.abs(tx - x), Math.abs(ty - y));
        for (var s = 0; s <= steps; s++) {
          var cx = Math.round(x + (tx - x) * (steps ? s / steps : 0));
          var cy = Math.round(y + (ty - y) * (steps ? s / steps : 0));
          if (cx >= 0 && cx < COLS && cy >= 0 && cy < ROWS) cells[cx + "," + cy] = true;
        }
      }
    });
    return cells;
  }

  /* ---------------- game state ---------------- */
  var ABILITIES = {
    meteor: { name: "Ember Meteor", icon: "☄️", cd: 35, desc: "Tap a spot: huge blast" },
    freeze: { name: "Winter's Grasp", icon: "❄️", cd: 45, desc: "Freeze all enemies 3s" },
    nova:   { name: "Hero Nova", icon: "💥", cd: 25, desc: "Seraphine blasts around her" },
    bounty: { name: "Golden Hour", icon: "🌟", cd: 60, desc: "Double bounties 12s" }
  };

  function createGame(opts) {
    opts = opts || {};
    var endless = !!opts.endless;
    var def = endless
      ? { id: 24, world: opts.world || 0, inWorld: 5, name: "Endless — " + WORLDS[opts.world || 0].name,
          layout: (opts.world || 0) % LAYOUTS.length, waves: Infinity,
          startGold: 320, lives: 20, hpMul: 1, bountyMul: 1.4, boss: false }
      : levelDef(opts.level || 1);
    var rng = mulberry32((opts.seed || 12345) + def.id * 7919);
    var blocked = pathCells(def.layout);
    var decor = [];
    for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) {
      if (!blocked[x + "," + y] && rng() < 0.10) decor.push({ x: x, y: y, s: 0.7 + rng() * 0.6, r: rng() });
    }
    var decorSet = {};
    decor.forEach(function (d) { decorSet[d.x + "," + d.y] = true; });

    var g = {
      def: def, endless: endless, world: WORLDS[def.world],
      paths: LAYOUTS[def.layout].map(buildPath),
      blocked: blocked, decor: decor, decorSet: decorSet,
      gold: def.startGold, lives: def.lives, wave: 0,
      towers: [], enemies: [], projectiles: [], events: [],
      spawnQueue: [], spawnTimer: 0, waveActive: false,
      state: "build", // build | fighting | won | lost
      kills: 0, leaked: 0, earned: 0, time: 0,
      hero: { x: W / 2, y: H / 2, tx: W / 2, ty: H / 2, level: 1, xp: 0, cd: 0, angle: 0 },
      abilityCd: { meteor: 0, freeze: 0, nova: 0, bounty: 0 },
      bountyUntil: 0, nextId: 1, rng: rng, earlyBonus: 0
    };
    // hero starts on a free cell near centre
    outer: for (var r = 0; r < 8; r++) for (var yy = 0; yy < ROWS; yy++) for (var xx = 0; xx < COLS; xx++) {
      if (Math.abs(xx - 8) + Math.abs(yy - 5) === r && canBuild(g, xx, yy)) {
        g.hero.x = g.hero.tx = (xx + 0.5) * CELL; g.hero.y = g.hero.ty = (yy + 0.5) * CELL;
        break outer;
      }
    }
    return g;
  }

  function canBuild(g, cx, cy) {
    if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) return false;
    if (g.blocked[cx + "," + cy] || g.decorSet[cx + "," + cy]) return false;
    return !g.towers.some(function (t) { return t.cx === cx && t.cy === cy; });
  }

  function towerAt(g, cx, cy) {
    for (var i = 0; i < g.towers.length; i++)
      if (g.towers[i].cx === cx && g.towers[i].cy === cy) return g.towers[i];
    return null;
  }
  function placeTower(g, type, cx, cy) {
    var def = TOWERS[type];
    if (!def || !canBuild(g, cx, cy) || g.gold < def.cost) return null;
    g.gold -= def.cost;
    var t = { id: g.nextId++, type: type, cx: cx, cy: cy,
              x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL,
              level: 1, spec: null, cd: 0, angle: -Math.PI / 2,
              invested: def.cost, targetMode: "first", kills: 0, flash: 0 };
    g.towers.push(t);
    g.events.push({ kind: "build", x: t.x, y: t.y, tower: t });
    return t;
  }
  function upgradeTower(g, t, spec) {
    if (!t || t.level >= 3) return false;
    var cost = upgradeCost(t);
    if (g.gold < cost) return false;
    if (t.level === 2 && spec !== "A" && spec !== "B") return false;
    g.gold -= cost; t.invested += cost; t.level++;
    if (t.level === 3) t.spec = spec;
    g.events.push({ kind: "upgrade", x: t.x, y: t.y, tower: t });
    return true;
  }
  function sellTower(g, t) {
    var idx = g.towers.indexOf(t);
    if (idx < 0) return 0;
    var refund = Math.floor(t.invested * 0.7);
    g.gold += refund;
    g.towers.splice(idx, 1);
    g.events.push({ kind: "sell", x: t.x, y: t.y, amount: refund });
    return refund;
  }

  function startWave(g) {
    if (g.waveActive || g.state === "won" || g.state === "lost") return false;
    g.wave++;
    g.state = "fighting";
    var comp = waveComp(g.def.id, g.wave, g.def.waves, g.def.boss || (g.endless && g.wave % 10 === 0));
    g.spawnQueue = [];
    comp.forEach(function (grp) {
      for (var i = 0; i < grp.count; i++)
        g.spawnQueue.push({ type: grp.type, delay: i === 0 ? 0.6 : grp.gap });
    });
    // shuffle groups lightly but keep boss last
    g.spawnTimer = 0;
    g.waveActive = true;
    // bank income at wave start
    var income = 0;
    g.towers.forEach(function (t) {
      var s = towerStats(t);
      income += s.income + Math.min(50, Math.floor(g.gold * s.interest));
    });
    if (income > 0) {
      g.gold += income; g.earned += income;
      g.events.push({ kind: "income", amount: income });
    }
    g.events.push({ kind: "wave", wave: g.wave });
    return true;
  }

  function spawnEnemy(g, type) {
    var b = ENEMIES[type];
    var hpMul = waveHpMul(g.def.id, g.wave) * (g.endless ? Math.pow(1.12, Math.max(0, g.wave - 8)) : 1);
    var pathIdx = g.paths.length > 1 ? (g.nextId % g.paths.length) : 0;
    var e = {
      id: g.nextId++, type: type, path: pathIdx, dist: 0,
      hp: b.hp * hpMul, maxHp: b.hp * hpMul,
      speed: b.speed * (0.92 + g.rng() * 0.16),
      bounty: Math.round(b.bounty * g.def.bountyMul * (1 + g.wave * 0.015)),
      lives: b.lives, r: b.r, air: !!b.air, boss: !!b.boss,
      armour: b.armour || 0, shield: (b.shield || 0) * hpMul, maxShield: (b.shield || 0) * hpMul,
      heals: b.heals || 0, slowUntil: 0, slowFactor: 1, frozenUntil: 0,
      poisonDps: 0, poisonUntil: 0, shred: false, x: 0, y: 0, angle: 0,
      wobble: g.rng() * Math.PI * 2, dead: false, healCd: 0
    };
    var p = posAt(g.paths[pathIdx], 0);
    e.x = p.x; e.y = p.y; e.angle = p.angle;
    g.enemies.push(e);
    return e;
  }

  function damage(g, e, amount, opts) {
    opts = opts || {};
    if (e.dead) return 0;
    var dealt = amount;
    if (!opts.trueDmg && e.armour && !e.shred) dealt *= (1 - e.armour);
    if (e.shield > 0 && !opts.trueDmg) {
      var absorbed = Math.min(e.shield, dealt);
      e.shield -= absorbed; dealt -= absorbed;
    }
    e.hp -= dealt;
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      g.kills++;
      var bounty = e.bounty * (g.time < g.bountyUntil ? 2 : 1);
      g.gold += bounty; g.earned += bounty;
      g.hero.xp += e.boss ? 60 : 4;
      while (g.hero.xp >= g.hero.level * 60) {
        g.hero.xp -= g.hero.level * 60; g.hero.level++;
        g.events.push({ kind: "herolevel", level: g.hero.level, x: g.hero.x, y: g.hero.y });
      }
      g.events.push({ kind: "kill", x: e.x, y: e.y, enemy: e, bounty: bounty, air: e.air });
    }
    return dealt;
  }

  function pickTarget(g, t, s) {
    var best = null, bestKey = -Infinity;
    for (var i = 0; i < g.enemies.length; i++) {
      var e = g.enemies[i];
      if (e.dead || (e.air && !s.air)) continue;
      var d = Math.hypot(e.x - t.x, e.y - t.y);
      if (d > s.range + e.r) continue;
      var key;
      if (t.targetMode === "strong") key = e.hp + e.shield;
      else if (t.targetMode === "close") key = -d;
      else key = e.dist; // first = furthest along path
      if (key > bestKey) { bestKey = key; best = e; }
    }
    return best;
  }

  function fire(g, t, s, target) {
    t.flash = 0.08;
    t.angle = Math.atan2(target.y - t.y, target.x - t.x);
    if (t.type === "storm") {
      // instant chain lightning
      var hit = [target], cur = target, dmg = s.dmg;
      damage(g, cur, dmg * (cur.boss ? s.bossMul : 1));
      if (s.stun) cur.frozenUntil = Math.max(cur.frozenUntil, g.time + s.stun);
      for (var c = 1; c < s.chain; c++) {
        var next = null, nd = 110;
        g.enemies.forEach(function (e) {
          if (e.dead || hit.indexOf(e) >= 0 || (e.air && !s.air)) return;
          var d = Math.hypot(e.x - cur.x, e.y - cur.y);
          if (d < nd) { nd = d; next = e; }
        });
        if (!next) break;
        hit.push(next); cur = next;
        damage(g, cur, dmg * (t.spec === "A" && t.level >= 3 ? 1 : Math.pow(0.75, c)));
        if (s.stun) cur.frozenUntil = Math.max(cur.frozenUntil, g.time + s.stun);
      }
      g.events.push({ kind: "lightning", points: [{ x: t.x, y: t.y - 18 }].concat(hit.map(function (e) { return { x: e.x, y: e.y }; })) });
      if (target.dead) t.kills++;
      return;
    }
    g.projectiles.push({
      x: t.x, y: t.y - 16, target: target, speed: s.projSpeed,
      dmg: s.dmg * (target.boss || target.type === "tank" ? s.bossMul : 1),
      splash: s.splash, slow: s.slow, slowDur: s.slowDur, freeze: s.freeze,
      poison: s.poison, poisonDur: s.poisonDur, spread: s.spread, shred: s.shred,
      crit: s.crit, pierce: s.pierce, type: t.type, tower: t, angle: t.angle
    });
    g.events.push({ kind: "shoot", x: t.x, y: t.y, towerType: t.type });
  }

  function applyHit(g, p, e) {
    var dmg = p.dmg;
    var crit = p.crit && g.rng() < p.crit;
    if (crit) dmg *= 2.5;
    damage(g, e, dmg);
    if (crit) g.events.push({ kind: "crit", x: e.x, y: e.y - 20 });
    if (p.slow && !e.dead) {
      e.slowFactor = Math.min(e.slowFactor, 1 - p.slow);
      e.slowUntil = Math.max(e.slowUntil, g.time + p.slowDur);
      if (p.freeze && g.rng() < p.freeze)
        e.frozenUntil = Math.max(e.frozenUntil, g.time + 1.1);
    }
    if (p.poison && !e.dead) {
      e.poisonDps = Math.max(e.poisonDps, p.poison);
      e.poisonUntil = Math.max(e.poisonUntil, g.time + p.poisonDur);
      if (p.shred) e.shred = true;
      if (p.spread) g.enemies.forEach(function (o) {
        if (o !== e && !o.dead && !o.air && Math.hypot(o.x - e.x, o.y - e.y) < 80) {
          o.poisonDps = Math.max(o.poisonDps, p.poison * 0.7);
          o.poisonUntil = Math.max(o.poisonUntil, g.time + p.poisonDur);
        }
      });
    }
    if (e.dead && p.tower) p.tower.kills++;
  }

  function castAbility(g, name, x, y) {
    if (!ABILITIES[name] || g.abilityCd[name] > 0) return false;
    if (name === "meteor") {
      if (x === undefined) return false;
      g.events.push({ kind: "meteor", x: x, y: y });
      g.enemies.slice().forEach(function (e) {
        if (!e.dead && Math.hypot(e.x - x, e.y - y) < 120)
          damage(g, e, 420 + g.def.id * 60 + g.wave * 25);
      });
    } else if (name === "freeze") {
      g.enemies.forEach(function (e) { if (!e.dead) e.frozenUntil = Math.max(e.frozenUntil, g.time + 3); });
      g.events.push({ kind: "freezeall" });
    } else if (name === "nova") {
      g.events.push({ kind: "nova", x: g.hero.x, y: g.hero.y });
      g.enemies.slice().forEach(function (e) {
        if (!e.dead && Math.hypot(e.x - g.hero.x, e.y - g.hero.y) < 150)
          damage(g, e, 160 + g.hero.level * 55);
      });
    } else if (name === "bounty") {
      g.bountyUntil = g.time + 12;
      g.events.push({ kind: "goldenhour" });
    }
    g.abilityCd[name] = ABILITIES[name].cd;
    return true;
  }

  function step(g, dt) {
    if (g.state === "won" || g.state === "lost") return;
    g.time += dt;
    for (var a in g.abilityCd) g.abilityCd[a] = Math.max(0, g.abilityCd[a] - dt);

    // spawning
    if (g.spawnQueue.length) {
      g.spawnTimer -= dt;
      while (g.spawnQueue.length && g.spawnTimer <= 0) {
        var item = g.spawnQueue.shift();
        spawnEnemy(g, item.type);
        g.spawnTimer += item.delay;
      }
    }

    // enemies move / status
    for (var i = g.enemies.length - 1; i >= 0; i--) {
      var e = g.enemies[i];
      if (e.dead) { g.enemies.splice(i, 1); continue; }
      if (e.poisonDps > 0 && g.time < e.poisonUntil) damage(g, e, e.poisonDps * dt, { trueDmg: true });
      if (e.dead) { g.enemies.splice(i, 1); continue; }
      if (g.time >= e.slowUntil) e.slowFactor = 1;
      var frozen = g.time < e.frozenUntil;
      var spd = frozen ? 0 : e.speed * e.slowFactor;
      e.dist += spd * dt;
      var path = g.paths[e.path];
      if (e.dist >= path.total) {
        g.lives -= e.lives; g.leaked++;
        g.events.push({ kind: "leak", x: e.x, y: e.y, lives: e.lives, enemy: e });
        g.enemies.splice(i, 1);
        if (g.lives <= 0) { g.lives = 0; g.state = "lost"; g.waveActive = false; g.events.push({ kind: "lost" }); }
        continue;
      }
      var p = posAt(path, e.dist);
      e.x = p.x; e.y = p.y; e.angle = p.angle;
      // healer aura
      if (e.heals) {
        e.healCd -= dt;
        if (e.healCd <= 0) {
          e.healCd = 1;
          g.enemies.forEach(function (o) {
            if (o !== e && !o.dead && !o.boss && Math.hypot(o.x - e.x, o.y - e.y) < 95)
              o.hp = Math.min(o.maxHp, o.hp + e.heals * (1 + g.wave * 0.1));
          });
        }
      }
    }

    // frost aura towers
    g.towers.forEach(function (t) {
      var s = towerStats(t);
      if (s.aura) g.enemies.forEach(function (e) {
        if (!e.dead && Math.hypot(e.x - t.x, e.y - t.y) < s.range) {
          e.slowFactor = Math.min(e.slowFactor, 1 - s.slow);
          e.slowUntil = Math.max(e.slowUntil, g.time + 0.25);
        }
      });
    });

    // towers fire
    g.towers.forEach(function (t) {
      var s = towerStats(t);
      t.flash = Math.max(0, t.flash - dt);
      if (!s.dmg) return;
      t.cd -= dt;
      var target = pickTarget(g, t, s);
      if (target) t.angle = Math.atan2(target.y - t.y, target.x - t.x);
      if (target && t.cd <= 0) {
        fire(g, t, s, target);
        t.cd = 1 / s.rate;
      }
    });

    // hero move + attack
    var hero = g.hero;
    var hd = Math.hypot(hero.tx - hero.x, hero.ty - hero.y);
    if (hd > 4) {
      var hs = 190 * dt;
      hero.x += (hero.tx - hero.x) / hd * Math.min(hs, hd);
      hero.y += (hero.ty - hero.y) / hd * Math.min(hs, hd);
      hero.angle = Math.atan2(hero.ty - hero.y, hero.tx - hero.x);
    }
    hero.cd -= dt;
    var hTarget = null, hBest = 165;
    g.enemies.forEach(function (e) {
      if (e.dead) return;
      var d = Math.hypot(e.x - hero.x, e.y - hero.y);
      if (d < hBest) { hBest = d; hTarget = e; }
    });
    if (hTarget) {
      hero.angle = Math.atan2(hTarget.y - hero.y, hTarget.x - hero.x);
      if (hero.cd <= 0) {
        hero.cd = 0.55;
        g.projectiles.push({ x: hero.x, y: hero.y - 14, target: hTarget, speed: 620,
          dmg: 30 + hero.level * 16, splash: 0, slow: 0, slowDur: 0, freeze: 0,
          poison: 0, poisonDur: 0, crit: 0.15, type: "hero", tower: null, angle: hero.angle });
        g.events.push({ kind: "shoot", x: hero.x, y: hero.y, towerType: "hero" });
      }
    }

    // projectiles
    for (var j = g.projectiles.length - 1; j >= 0; j--) {
      var pr = g.projectiles[j];
      if (!pr.target || pr.target.dead) {
        if (!pr.pierce) { g.projectiles.splice(j, 1); continue; }
        // pierce: keep flying straight briefly
        pr.x += Math.cos(pr.angle) * pr.speed * dt;
        pr.y += Math.sin(pr.angle) * pr.speed * dt;
        pr.life = (pr.life || 0) + dt;
        if (pr.life > 0.35 || pr.x < 0 || pr.x > W || pr.y < 0 || pr.y > H) { g.projectiles.splice(j, 1); continue; }
        var hitAny = null;
        g.enemies.forEach(function (e) {
          if (!e.dead && Math.hypot(e.x - pr.x, e.y - pr.y) < e.r + 6) hitAny = e;
        });
        if (hitAny) { applyHit(g, pr, hitAny); g.projectiles.splice(j, 1); }
        continue;
      }
      var dx = pr.target.x - pr.x, dy = pr.target.y - pr.y;
      var dist = Math.hypot(dx, dy);
      var move = pr.speed * dt;
      pr.angle = Math.atan2(dy, dx);
      if (dist <= move + pr.target.r * 0.5) {
        if (pr.splash) {
          g.events.push({ kind: "explosion", x: pr.target.x, y: pr.target.y, r: pr.splash });
          var cx = pr.target.x, cy = pr.target.y;
          g.enemies.slice().forEach(function (e) {
            if (!e.dead && !e.air && Math.hypot(e.x - cx, e.y - cy) < pr.splash + e.r)
              applyHit(g, pr, e);
          });
        } else {
          applyHit(g, pr, pr.target);
        }
        g.projectiles.splice(j, 1);
      } else {
        pr.x += dx / dist * move;
        pr.y += dy / dist * move;
      }
    }

    // wave end
    if (g.waveActive && !g.spawnQueue.length && !g.enemies.length && g.state === "fighting") {
      g.waveActive = false;
      var bonus = 24 + g.wave * 4;
      g.gold += bonus; g.earned += bonus;
      g.events.push({ kind: "waveclear", wave: g.wave, bonus: bonus });
      if (!g.endless && g.wave >= g.def.waves) {
        g.state = "won";
        g.events.push({ kind: "won", stars: starsFor(g) });
      } else {
        g.state = "build";
      }
    }
  }

  function starsFor(g) {
    if (g.lives >= g.def.lives) return 3;
    if (g.lives >= Math.ceil(g.def.lives * 0.6)) return 2;
    return g.lives > 0 ? 1 : 0;
  }
  function scoreFor(g) {
    return g.kills * 25 + g.wave * 150 + g.lives * 40 + g.earned;
  }

  /* ---------------- profile save ---------------- */
  var SAVE_KEY = "emberhold-save-v1";
  function blankProfile() {
    return { v: 1, unlocked: 1, stars: {}, endlessBest: {}, sound: true, seenIntro: false };
  }
  function loadProfile(storage) {
    try {
      var raw = storage && storage.getItem(SAVE_KEY);
      var p = null;
      try { p = raw ? JSON.parse(raw) : null; } catch (e1) { p = null; }
      if (!p || p.v !== 1) {
        var bak = storage && storage.getItem(SAVE_KEY + "-bak");
        try { p = bak ? JSON.parse(bak) : null; } catch (e2) { p = null; }
      }
      if (!p) return blankProfile();
      var b = blankProfile();
      for (var k in b) if (p[k] === undefined) p[k] = b[k];
      if (p.v !== 1) return blankProfile();
      return p;
    } catch (e) { return blankProfile(); }
  }
  function saveProfile(storage, p) {
    try {
      if (!storage) return false;
      var prev = storage.getItem(SAVE_KEY);
      if (prev) storage.setItem(SAVE_KEY + "-bak", prev);
      storage.setItem(SAVE_KEY, JSON.stringify(p));
      return true;
    } catch (e) { return false; }
  }
  function recordWin(p, levelId, stars) {
    if (!p.stars[levelId] || stars > p.stars[levelId]) p.stars[levelId] = stars;
    if (levelId >= p.unlocked && p.unlocked < 24) p.unlocked = levelId + 1;
    return p;
  }
  function totalStars(p) {
    return Object.keys(p.stars).reduce(function (a, k) { return a + p.stars[k]; }, 0);
  }

  var api = {
    COLS: COLS, ROWS: ROWS, CELL: CELL, W: W, H: H,
    WORLDS: WORLDS, CAMPAIGN: CAMPAIGN, LAYOUTS: LAYOUTS,
    TOWERS: TOWERS, TOWER_KEYS: TOWER_KEYS, ENEMIES: ENEMIES, ABILITIES: ABILITIES,
    levelDef: levelDef, waveComp: waveComp, waveHpMul: waveHpMul,
    buildPath: buildPath, posAt: posAt, pathCells: pathCells,
    createGame: createGame, canBuild: canBuild, towerAt: towerAt,
    placeTower: placeTower, upgradeTower: upgradeTower, sellTower: sellTower,
    upgradeCost: upgradeCost, towerStats: towerStats,
    startWave: startWave, spawnEnemy: spawnEnemy, damage: damage,
    pickTarget: pickTarget, castAbility: castAbility, step: step,
    starsFor: starsFor, scoreFor: scoreFor,
    blankProfile: blankProfile, loadProfile: loadProfile,
    saveProfile: saveProfile, recordWin: recordWin, totalStars: totalStars,
    SAVE_KEY: SAVE_KEY, mulberry32: mulberry32, marker: "emberhold-1"
  };
  global.Emberhold = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
