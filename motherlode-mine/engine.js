/* Motherlode Mine — Deep Mining World (Build 02, AI Council)
   Pure simulation engine: no DOM. Rendering/input live in game.js.
   Marker: deep-mining-world-1
   World: side-view vertical mine. Surface camp + 3 depth zones.
   Roles: miner / hauler / operator (WK-03 WorkerRole definitions). */
(function (global) {
  "use strict";

  var SAVE_KEY = "motherlode-world-save-v1";
  var OLD_SAVE_KEY = "motherlode-save-v1"; // previous pod game; migrated, never deleted
  var MARKER = "deep-mining-world-1";
  var SCHEMA = 1;

  var WORLD = { w: 2600, h: 2520, surfaceY: 260, shaftX: 420 };

  var ORES = {
    coal:      { name: "Coal",      price: 6,   hardness: 1.0, color: "#3a3f4a", glow: "#8b93a7", pickTier: 0 },
    iron:      { name: "Iron",      price: 14,  hardness: 1.5, color: "#9a5a3c", glow: "#d98d5f", pickTier: 0 },
    copper:    { name: "Copper",    price: 26,  hardness: 2.0, color: "#b87333", glow: "#4fd8c4", pickTier: 1 },
    gold:      { name: "Gold",      price: 90,  hardness: 2.6, color: "#d4a017", glow: "#ffd94d", pickTier: 2 },
    starmetal: { name: "Starmetal", price: 260, hardness: 3.4, color: "#7a5fd0", glow: "#c9a7ff", pickTier: 3 }
  };
  var ORE_IDS = Object.keys(ORES);
  // Grok Audit 01 retune: processing was too profitable (x3.2 stacking contracts).
  var CRUSH_MULT = 1.25;  // crushed ore value vs raw
  var INGOT_MULT = 1.7;   // ingot value vs raw (smelter eats crushed); processed net/min <=1.8x raw
  var OFFLINE_EFF = 0.18, OFFLINE_CAP_S = 2 * 3600; // target <=25% of active net
  var PRICE_MULT_CAP = 2.5; // effective sale-price multiplier ceiling (contracts included)
  var CLAIM_TTL = 60;       // orphaned node/pile reservations expire
  var RAMP_SEC = 180;       // new hires train 55% -> 100% over 3 minutes

  // Floors: gallery walk surfaces. zone 0=surface,1,2,3
  var FLOORS = [
    { id: "surface", zone: 0, y: 260,  x0: 60,  x1: 2540, name: "Surface Camp" },
    { id: "z1a", zone: 1, y: 640,  x0: 240, x1: 2400, name: "Shallow Galleries" },
    { id: "z1b", zone: 1, y: 900,  x0: 240, x1: 2250, name: "Shallow Galleries · Lower" },
    { id: "z2a", zone: 2, y: 1280, x0: 240, x1: 2450, name: "Copper Deep" },
    { id: "z2b", zone: 2, y: 1540, x0: 240, x1: 2300, name: "Copper Deep · Lower" },
    { id: "z3a", zone: 3, y: 1920, x0: 240, x1: 2480, name: "The Golden Dark" },
    { id: "z3b", zone: 3, y: 2180, x0: 240, x1: 2350, name: "The Golden Dark · Heart" }
  ];
  var ZONES = [
    { id: 0, name: "Surface Camp", depth: 0 },
    { id: 1, name: "Shallow Galleries", depth: 38 },
    { id: 2, name: "Copper Deep", depth: 102 },
    { id: 3, name: "The Golden Dark", depth: 166 }
  ];
  // Ladders connect floor pairs (within a zone, plus surface->z1). Deeper zones need the lift.
  var LADDERS = [
    { x: 700, a: "surface", b: "z1a" },
    { x: 1900, a: "z1a", b: "z1b" },
    { x: 2050, a: "z2a", b: "z2b" },
    { x: 2100, a: "z3a", b: "z3b" }
  ];
  var LIFT_STOPS = ["surface", "z1a", "z1b", "z2a", "z2b", "z3a", "z3b"];
  var CART_X = 560;          // cart station on every gallery floor
  var SELL_X = 1500, ANVIL_X = 1150, CRUSHER_X = 1750, SMELTER_X = 2050, BUNK_X = 900;

  var ROLES = {
    miner:    { id: "miner",    name: "Miner",    wage: 30, hire: 500, cap: 8,  speed: 118, color: "#e8a33d", icon: "⛏️",
                desc: "Mines discovered veins, drops ore piles at the face." },
    hauler:   { id: "hauler",   name: "Hauler",   wage: 25, hire: 450, cap: 14, speed: 138, color: "#4fd8c4", icon: "🛒",
                desc: "Collects ore piles and loads the gallery carts." },
    operator: { id: "operator", name: "Operator", wage: 85, hire: 750, cap: 0,  speed: 110, color: "#c9a7ff", icon: "⚙️",
                desc: "Runs crusher + smelter at full rate (30% unstaffed). Skilled wage $85/min." }
  };
  var ROLE_IDS = Object.keys(ROLES);

  var UPGRADES = {
    pick:     { name: "Pickaxe",      icon: "⛏️", max: 4, base: 350,  growth: 3.2,
                tiers: ["Rusty Pick", "Steel Pick", "Copperbreaker", "Goldseeker", "Starforged Pick"],
                desc: "Faster strikes, harder ores, tougher edge." },
    backpack: { name: "Ore Pack",     icon: "🎒", max: 5, base: 200,  growth: 2.2, desc: "+8 carry capacity per level." },
    boots:    { name: "Mine Boots",   icon: "🥾", max: 4, base: 180,  growth: 2.0, desc: "Move and climb faster." },
    lamp:     { name: "Headlamp",     icon: "🔦", max: 4, base: 220,  growth: 2.1, desc: "See further in the deep dark." },
    cart:     { name: "Mine Carts",   icon: "🛒", max: 5, base: 400,  growth: 2.3, desc: "+20 cart capacity, faster trips." },
    bunk:     { name: "Bunkhouse",    icon: "🛏️", max: 5, base: 600,  growth: 2.4, desc: "+3 crew beds per level." },
    store:    { name: "Ore Yard",     icon: "🏭", max: 5, base: 450,  growth: 2.2, desc: "+150 stockpile capacity." }
  };
  var BUILDS = {
    crusher:  { name: "Crusher",       icon: "🪨", cost: 800,   desc: "Ore → crushed ore (×1.25 value). The bottleneck." },
    smelter:  { name: "Smelter",       icon: "🔥", cost: 2200,  desc: "Crushed → ingots (×1.7 raw value)." },
    lift2:    { name: "Lift to Copper Deep", icon: "🛗", cost: 2500, desc: "Unlocks depth zone 2: copper, gold traces, gas." },
    lift3:    { name: "Lift to the Golden Dark", icon: "🌌", cost: 12000, desc: "Unlocks depth zone 3: gold + starmetal, heat, cave-ins." },
    conveyor: { name: "Shaft Conveyor", icon: "🎢", cost: 6000, desc: "Cart ore trickles straight to the ore yard." },
    assay:    { name: "Assay Office",  icon: "🔍", cost: 1500, desc: "Prospecting reveals veins twice as far, richness exact." }
  };
  var ADDONS = {
    contracts: { name: "Midnight Contracts", icon: "📜", max: 3, base: 4000, growth: 4,
                 desc: "Sale PRICES ×1.5 per level, total price multiplier HARD-CAPPED ×2.5. Prices only — never rates, yields or wages." },
    goldenpick:{ name: "Golden Pick", icon: "✨", max: 1, base: 9000, growth: 1,
                 desc: "Your pick never dulls and strikes 40% faster." },
    festival:  { name: "Miners' Festival", icon: "🎪", max: 1, base: 5000, growth: 1,
                 desc: "Crew wages −20%, camp lanterns everywhere." }
  };

  var MISSIONS = [
    { id: "m1",  name: "First Coal",        text: "Mine 5 ore by hand",            metric: "minedByHand", target: 5,    reward: 60 },
    { id: "m2",  name: "First Sale",        text: "Sell ore for $100 total",       metric: "earned",      target: 100,  reward: 80 },
    { id: "m3",  name: "A Second Pair of Hands", text: "Hire a miner",             metric: "miners",      target: 1,    reward: 150 },
    { id: "m4",  name: "Crush It",          text: "Build the crusher",             metric: "crusher",     target: 1,    reward: 250 },
    { id: "m5",  name: "Geologist's Eye",   text: "Discover 8 veins",              metric: "veinsFound",  target: 8,    reward: 300 },
    { id: "m6",  name: "Down to Copper",    text: "Build the lift to Copper Deep",metric: "lift2",       target: 1,    reward: 600 },
    { id: "m7",  name: "Cart Crew",         text: "Hire a hauler",                 metric: "haulers",     target: 1,    reward: 500 },
    { id: "m8",  name: "First Ingots",      text: "Smelt 10 ingots",               metric: "ingots",      target: 10,   reward: 900 },
    { id: "m9",  name: "Machine Tender",    text: "Hire an operator",              metric: "operators",   target: 1,    reward: 900 },
    { id: "m10", name: "The Golden Dark",   text: "Reach depth zone 3",            metric: "zone3",       target: 1,    reward: 2500 },
    { id: "m11", name: "Starmetal",         text: "Mine 5 starmetal",              metric: "starmetal",   target: 5,    reward: 4000 },
    { id: "m12", name: "Motherlode Restored", text: "Earn $150,000 total",         metric: "earned",      target: 150000, reward: 15000 }
  ];

  function mulberry(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function dist(x1, y1, x2, y2) { var dx = x2 - x1, dy = y2 - y1; return Math.sqrt(dx * dx + dy * dy); }
  function floorById(id) { for (var i = 0; i < FLOORS.length; i++) if (FLOORS[i].id === id) return FLOORS[i]; return FLOORS[0]; }
  function emptyBag() { var b = {}; ORE_IDS.forEach(function (id) { b[id] = 0; }); return b; }
  function bagCount(b) { var n = 0; ORE_IDS.forEach(function (id) { n += b[id] || 0; }); return n; }
  function bagValue(b, mult) {
    var v = 0; ORE_IDS.forEach(function (id) { v += (b[id] || 0) * ORES[id].price; });
    return v * (mult || 1);
  }

  function genNodes(seed) {
    var rnd = mulberry(seed), nodes = [], id = 0;
    var tables = {
      1: [["coal", 0.62], ["iron", 0.38]],
      2: [["copper", 0.5], ["iron", 0.3], ["coal", 0.12], ["gold", 0.08]],
      3: [["gold", 0.45], ["copper", 0.3], ["starmetal", 0.25]]
    };
    FLOORS.forEach(function (f) {
      if (f.zone === 0) return;
      var veins = 5 + Math.floor(rnd() * 3);
      for (var v = 0; v < veins; v++) {
        var vx = 750 + rnd() * (f.x1 - 950);
        var roll = rnd(), acc = 0, ore = tables[f.zone][0][0];
        for (var t = 0; t < tables[f.zone].length; t++) { acc += tables[f.zone][t][1]; if (roll <= acc) { ore = tables[f.zone][t][0]; break; } }
        var richness = Math.round((0.8 + rnd() * 1.4) * 10) / 10;
        var spots = 2 + Math.floor(rnd() * 3);
        for (var k = 0; k < spots; k++) {
          nodes.push({
            id: id++, vein: f.id + "-v" + v, floor: f.id, zone: f.zone, ore: ore,
            x: Math.round(clamp(vx + (k - spots / 2) * 95 + rnd() * 40, f.x0 + 80, f.x1 - 60)),
            amount: Math.round((10 + rnd() * 22) * richness), maxAmount: 0,
            hp: 0, discovered: false, respawnT: 0, claimedBy: null
          });
        }
      }
    });
    nodes.forEach(function (n) { n.maxAmount = n.amount; n.hp = nodeHp(n); });
    return nodes;
  }
  function nodeHp(n) { return Math.round(30 * ORES[n.ore].hardness); }

  function newState(seed) {
    seed = seed || 20270101;
    var carts = {};
    FLOORS.forEach(function (f) { if (f.zone > 0) carts[f.id] = { floor: f.id, x: CART_X, y: f.y, state: "loading", cargo: emptyBag(), t: 0 }; });
    return {
      schema: SCHEMA, marker: MARKER, seed: seed, time: 0, dayT: 0.32,
      money: 60, totalEarned: 0, ledger: [], ledgerSeq: 0,
      player: { x: 1000, y: WORLD.surfaceY, vx: 0, vy: 0, face: 1, floor: "surface", onGround: true,
                bag: emptyBag(), pickWear: 0, swingT: 0, stunT: 0, climb: null, onLift: false },
      nodes: genNodes(seed), piles: [], pileSeq: 0,
      carts: carts,
      lift: { y: WORLD.surfaceY, targetY: WORLD.surfaceY, moving: false, riders: [] },
      stockpile: emptyBag(), crushed: emptyBag(), ingots: emptyBag(),
      upgrades: { pick: 0, backpack: 0, boots: 0, lamp: 0, cart: 0, bunk: 0, store: 0 },
      builds: { crusher: false, smelter: false, lift2: false, lift3: false, conveyor: false, assay: false },
      addons: { contracts: 0, goldenpick: 0, festival: 0 },
      workers: [], workerSeq: 0,
      machines: { crusher: { progress: 0, stall: "not-built" }, smelter: { progress: 0, stall: "not-built" } },
      mission: 0, claimedMissions: [],
      stats: { minedByHand: 0, minedTotal: 0, soldUnits: 0, ingotsMade: 0, veinsFound: 0,
               starmetal: 0, zone3Reached: 0, cartsSent: 0, migrated: 0, rubble: 0 },
      settings: { sfx: 0.8, amb: 0.5, shake: true, muted: false },
      sellMode: "best", resting: false, hazardT: 14, cavein: null, lastSeen: 0,
      bailoutDebt: 0, bailoutReadyAt: 0, throttleT: 0, offlineClaim: null
    };
  }

  function derived(s) {
    var u = s.upgrades;
    return {
      pickTier: u.pick,
      pickPower: (16 + u.pick * 11) * (s.addons.goldenpick ? 1.4 : 1),
      pickDurability: 220 + u.pick * 160,
      bagCap: 10 + u.backpack * 8,
      speed: 175 + u.boots * 22,
      climbSpeed: 130 + u.boots * 18,
      lampRadius: 240 + u.lamp * 90,
      cartCap: 30 + u.cart * 20,
      cartSpeed: 150 + u.cart * 25,
      crewCap: 3 + u.bunk * 3,
      storeCap: 200 + u.store * 150,
      priceMult: Math.min(PRICE_MULT_CAP, Math.pow(1.5, s.addons.contracts)), // prices ONLY, hard cap
      priceMultRaw: Math.pow(1.5, s.addons.contracts), priceMultCap: PRICE_MULT_CAP,
      priceMultCapped: Math.pow(1.5, s.addons.contracts) > PRICE_MULT_CAP,
      wageMult: s.addons.festival ? 0.8 : 1,
      prospectRadius: s.builds.assay ? 620 : 320,
      crusherRate: 0.55, smelterRate: 0.34, // units/sec at full staffing
      crusherOpex: 0.25, smelterOpex: 0.5   // $/sec while running
    };
  }
  function zoneUnlocked(s, zone) {
    if (zone <= 1) return true;
    if (zone === 2) return !!s.builds.lift2;
    return !!s.builds.lift3;
  }
  function upgradeCost(s, key) {
    var d = UPGRADES[key]; if (!d || s.upgrades[key] >= d.max) return null;
    return Math.round(d.base * Math.pow(d.growth, s.upgrades[key]));
  }
  function hireCost(s, role) {
    var n = s.workers.filter(function (w) { return w.role === role; }).length;
    return Math.round(ROLES[role].hire * Math.pow(1.6, n));
  }
  function addonCost(s, key) {
    var d = ADDONS[key]; if (!d || s.addons[key] >= d.max) return null;
    return Math.round(d.base * Math.pow(d.growth, s.addons[key]));
  }
  function wagePerMin(s) {
    var d = derived(s), total = 0;
    s.workers.forEach(function (w) { total += ROLES[w.role].wage; });
    return total * d.wageMult;
  }

  function ledgerPush(s, delta, reason, txId) {
    var entry = { seq: ++s.ledgerSeq, t: Math.round(s.time), delta: Math.round(delta * 100) / 100, reason: reason };
    if (txId) entry.id = txId;
    s.ledger.push(entry);
    if (s.ledger.length > 80) s.ledger.splice(0, s.ledger.length - 80);
  }
  function spend(s, amount, reason) {
    if (s.money < amount) return false;
    s.money -= amount; ledgerPush(s, -amount, reason); return true;
  }
  function earn(s, amount, events, x, y, label, reason, txId) {
    amount = Math.round(amount);
    if (amount <= 0) return 0;
    s.totalEarned += amount;
    var repay = 0; // bail-out advance is a loan: half of future earnings repay it
    if (s.bailoutDebt > 0 && reason !== "bailout-advance") {
      repay = Math.min(s.bailoutDebt, Math.floor(amount * 0.5));
      if (repay > 0) { s.bailoutDebt -= repay; ledgerPush(s, -repay, "bailout-repay"); }
    }
    s.money += amount - repay; ledgerPush(s, amount, reason || "sale", txId);
    if (events) events.push({ type: "earn", amount: amount, x: x, y: y, label: label || ("+$" + amount) });
    return amount;
  }

  function buyUpgrade(s, key) {
    var c = upgradeCost(s, key);
    if (c === null || !spend(s, c, "upgrade:" + key)) return false;
    s.upgrades[key]++; return true;
  }
  function build(s, key) {
    var d = BUILDS[key];
    if (!d || s.builds[key] || !spend(s, d.cost, "build:" + key)) return false;
    s.builds[key] = true; return true;
  }
  function buyAddon(s, key) {
    var c = addonCost(s, key);
    if (c === null || !spend(s, c, "addon:" + key)) return false;
    s.addons[key]++; return true;
  }
  function hire(s, role) {
    var d = derived(s);
    if (!ROLES[role] || s.workers.length >= d.crewCap) return false;
    if (!spend(s, hireCost(s, role), "hire:" + role)) return false;
    s.workers.push(mkWorker(s, role));
    return true;
  }
  var NAMES = ["Ada", "Bram", "Cleo", "Dario", "Elin", "Finn", "Greta", "Hugo", "Ines", "Jonas",
               "Kira", "Lars", "Mina", "Nils", "Odette", "Piotr", "Runa", "Silas", "Tova", "Umar"];
  function mkWorker(s, role) {
    var id = ++s.workerSeq;
    return { id: id, role: role, name: NAMES[(id - 1) % NAMES.length],
             x: BUNK_X + (id % 5) * 36, y: WORLD.surfaceY, floor: "surface", face: 1,
             state: "idle", stateT: 0, path: [], bag: emptyBag(), targetNode: null,
             targetPile: null, swingT: 0, sampleT: 0, lastX: 0, lastY: 0, stuck: 0, waitT: 0, age: 0 };
  }

  /* ---------- navigation: floor graph with ladders + lift ---------- */
  function transitions(s) {
    var edges = [];
    LADDERS.forEach(function (l) {
      edges.push({ a: l.a, b: l.b, x: l.x, mode: "ladder" });
      edges.push({ a: l.b, b: l.a, x: l.x, mode: "ladder" });
    });
    LIFT_STOPS.forEach(function (a) {
      LIFT_STOPS.forEach(function (b) {
        if (a === b) return;
        var za = floorById(a).zone, zb = floorById(b).zone;
        if (!zoneUnlocked(s, Math.max(za, zb))) return;
        edges.push({ a: a, b: b, x: WORLD.shaftX, mode: "lift" });
      });
    });
    return edges;
  }
  // Returns waypoints [{x, floor, mode}] ; mode = how to LEAVE that waypoint's floor.
  function findPath(s, fromFloor, toFloor) {
    if (fromFloor === toFloor) return [];
    var edges = transitions(s), prev = {}, seen = {}, queue = [fromFloor];
    seen[fromFloor] = true;
    while (queue.length) {
      var cur = queue.shift();
      if (cur === toFloor) break;
      for (var i = 0; i < edges.length; i++) {
        var e = edges[i];
        if (e.a === cur && !seen[e.b]) { seen[e.b] = true; prev[e.b] = { from: cur, x: e.x, mode: e.mode }; queue.push(e.b); }
      }
    }
    if (!seen[toFloor]) return null;
    var path = [], node = toFloor;
    while (node !== fromFloor) {
      var p = prev[node];
      path.unshift({ x: p.x, floor: p.from, toFloor: node, mode: p.mode });
      node = p.from;
    }
    return path;
  }
  function canReach(s, fromFloor, toFloor) { return findPath(s, fromFloor, toFloor) !== null; }

  /* ---------- atomic transfers ---------- */
  function transferBag(src, dst, maxUnits) {
    var moved = 0;
    for (var i = 0; i < ORE_IDS.length && moved < maxUnits; i++) {
      var id = ORE_IDS[i], take = Math.min(src[id] || 0, maxUnits - moved);
      if (take > 0) { src[id] -= take; dst[id] = (dst[id] || 0) + take; moved += take; }
    }
    return moved;
  }
  function dropPile(s, x, floor, bag) {
    var n = bagCount(bag);
    if (n <= 0) return null;
    // merge with a nearby pile on the same floor
    for (var i = 0; i < s.piles.length; i++) {
      var p = s.piles[i];
      if (p.floor === floor && Math.abs(p.x - x) < 70) { transferBag(bag, p.bag, Infinity); return p; }
    }
    var pile = { id: ++s.pileSeq, x: x, floor: floor, bag: emptyBag(), claimedBy: null };
    transferBag(bag, pile.bag, Infinity);
    s.piles.push(pile);
    return pile;
  }

  /* ---------- mining ---------- */
  function strikeNode(s, node, power, events, byHand) {
    if (node.amount <= 0) return 0;
    node.hp -= power;
    var got = 0;
    while (node.hp <= 0 && node.amount > 0) {
      node.amount--; got++; node.hp += nodeHp(node);
      s.stats.minedTotal++;
      if (byHand) s.stats.minedByHand++;
      if (node.ore === "starmetal") s.stats.starmetal++;
    }
    if (node.amount <= 0) { node.amount = 0; node.respawnT = 240; node.claimedBy = null; }
    if (got > 0 && events) events.push({ type: "ore", ore: node.ore, n: got, x: node.x, floor: node.floor });
    return got;
  }
  function discoverNear(s, x, floor, radius, events) {
    var found = 0, veins = {};
    s.nodes.forEach(function (n) {
      if (n.floor === floor && !n.discovered && Math.abs(n.x - x) <= radius) {
        n.discovered = true; veins[n.vein] = true;
      }
    });
    Object.keys(veins).forEach(function () { found++; });
    if (found > 0) {
      s.stats.veinsFound += found;
      if (events) events.push({ type: "vein", n: found, x: x, floor: floor });
    }
    return found;
  }
  function nearestNode(s, x, floor, maxD, opts) {
    opts = opts || {};
    var best = null, bestScore = -Infinity;
    s.nodes.forEach(function (n) {
      if (n.floor !== floor || n.amount <= 0) return;
      if (Math.abs(n.x - x) > maxD) return;
      if (opts.discoveredOnly && !n.discovered) return;
      if (opts.unclaimed && n.claimedBy !== null && n.claimedBy !== opts.selfId) return;
      if (opts.maxPickTier !== undefined && ORES[n.ore].pickTier > opts.maxPickTier) return;
      var score = ORES[n.ore].price - Math.abs(n.x - x) * 0.02;
      if (score > bestScore) { bestScore = score; best = n; }
    });
    return best;
  }

  /* ---------- selling / processing ---------- */
  function sellBag(s, bag, mult, events, x, y, reason) {
    var d = derived(s), units = bagCount(bag);
    if (units <= 0) return 0;
    var value = bagValue(bag, mult * d.priceMult);
    ORE_IDS.forEach(function (id) { bag[id] = 0; });
    s.stats.soldUnits += units;
    return earn(s, value, events, x, y, null, reason || "sale");
  }
  function sellStock(s, which, events) {
    var y = WORLD.surfaceY;
    if (which === "raw") return sellBag(s, s.stockpile, 1, events, SELL_X, y, "sale:raw");
    if (which === "crushed") return sellBag(s, s.crushed, CRUSH_MULT, events, SELL_X, y, "sale:crushed");
    if (which === "ingots") return sellBag(s, s.ingots, INGOT_MULT, events, SELL_X, y, "sale:ingots");
    // best: ingots first, then crushed, then raw — one call sells everything sellable
    var total = 0;
    total += sellBag(s, s.ingots, INGOT_MULT, events, SELL_X, y, "sale:ingots");
    total += sellBag(s, s.crushed, CRUSH_MULT, events, SELL_X, y, "sale:crushed");
    total += sellBag(s, s.stockpile, 1, events, SELL_X, y, "sale:raw");
    return total;
  }
  function operatorStaffed(s) {
    return s.workers.some(function (w) { return w.role === "operator" && w.state === "operate" && !s.resting; });
  }
  var UNSTAFFED_RATE = 0.30; // Re-Audit 02: machines crawl at 30% with no operator
  var BAILOUT_COOLDOWN = 1800;
  function staffFactor(s) { // trainee operator ramps machines 30% -> 100% with efficiency
    var best = 0;
    s.workers.forEach(function (w) {
      if (w.role === "operator" && w.state === "operate" && !s.resting) best = Math.max(best, workerEfficiency(w));
    });
    return best;
  }
  // Reference payback (docs/ACCEPTANCE.md): crusher-only, copper feed,
  // trained operator. Extra units/min x crush uplift, minus wage; hire / net.
  function operatorPaybackMin() {
    var extraPerMin = (1 - UNSTAFFED_RATE) * derived(newState()).crusherRate * 60;
    var uplift = ORES.copper.price * (CRUSH_MULT - 1);
    var netPerMin = extraPerMin * uplift - ROLES.operator.wage;
    return netPerMin > 0 ? ROLES.operator.hire / netPerMin : Infinity;
  }
  function machineStatus(s) {
    var staffed = operatorStaffed(s);
    function st(built, input, outputCap, outCount) {
      if (!built) return "not-built";
      if (s.resting) return "paused-no-funds";
      if (bagCount(input) <= 0) return "no-input";
      if (outCount >= outputCap) return "output-full";
      return staffed ? "running" : "running-slow";
    }
    var d = derived(s);
    return {
      crusher: st(s.builds.crusher, s.stockpile, d.storeCap, bagCount(s.crushed)),
      smelter: st(s.builds.smelter, s.crushed, d.storeCap, bagCount(s.ingots)),
      staffed: staffed
    };
  }
  function tickMachines(s, dt, events) {
    var d = derived(s), status = machineStatus(s);
    s.machines.crusher.stall = status.crusher;
    s.machines.smelter.stall = status.smelter;
    var rateMult = UNSTAFFED_RATE + (1 - UNSTAFFED_RATE) * staffFactor(s);
    function run(machine, input, output, rate, opex, onUnit) {
      if (machine.stall !== "running" && machine.stall !== "running-slow") { machine.progress = 0; return; }
      if (s.money < opex * dt) { machine.stall = "paused-no-funds"; return; }
      s.money -= opex * dt;
      machine.progress += rate * rateMult * dt;
      while (machine.progress >= 1) {
        machine.progress -= 1;
        var moved = transferBag(input, output, 1);
        if (moved === 0) { machine.progress = 0; break; }
        if (onUnit) onUnit();
      }
    }
    run(s.machines.crusher, s.stockpile, s.crushed, d.crusherRate, d.crusherOpex, null);
    run(s.machines.smelter, s.crushed, s.ingots, d.smelterRate, d.smelterOpex, function () {
      s.stats.ingotsMade++;
      if (events && s.stats.ingotsMade % 5 === 0) events.push({ type: "ingot", x: SMELTER_X, y: WORLD.surfaceY });
    });
  }

  /* ---------- carts + lift ---------- */
  function cartFree(s, cart) { return derived(s).cartCap - bagCount(cart.cargo); }
  function sendCart(s, floorId, events) {
    var cart = s.carts[floorId];
    if (!cart || cart.state !== "loading" || bagCount(cart.cargo) <= 0) return false;
    cart.state = "to-shaft"; s.stats.cartsSent++;
    if (events) events.push({ type: "cart-send", floor: floorId });
    return true;
  }
  function tickCarts(s, dt, events) {
    var d = derived(s);
    Object.keys(s.carts).forEach(function (fid) {
      var cart = s.carts[fid], f = floorById(fid);
      if (cart.state === "loading") {
        cart.x = CART_X; cart.y = f.y;
        if (s.builds.conveyor && bagCount(cart.cargo) > 0) {
          cart.convT = (cart.convT || 0) + dt * 0.8; // units/sec trickle
          while (cart.convT >= 1) {
            cart.convT -= 1;
            if (bagCount(s.stockpile) < d.storeCap) transferBag(cart.cargo, s.stockpile, 1);
          }
        } else if (bagCount(cart.cargo) >= d.cartCap) {
          sendCart(s, fid, events);
        }
      } else if (cart.state === "to-shaft") {
        cart.x -= d.cartSpeed * dt;
        if (cart.x <= WORLD.shaftX) { cart.x = WORLD.shaftX; cart.state = "rising"; }
      } else if (cart.state === "rising") {
        cart.y -= 190 * dt;
        if (cart.y <= WORLD.surfaceY) {
          cart.y = WORLD.surfaceY;
          var space = Math.max(0, d.storeCap - bagCount(s.stockpile));
          var moved = transferBag(cart.cargo, s.stockpile, space);
          if (events && moved > 0) events.push({ type: "cart-arrive", n: moved, x: WORLD.shaftX, y: WORLD.surfaceY });
          cart.state = bagCount(cart.cargo) > 0 ? "waiting-space" : "returning";
        }
      } else if (cart.state === "waiting-space") {
        var sp = Math.max(0, d.storeCap - bagCount(s.stockpile));
        transferBag(cart.cargo, s.stockpile, sp);
        if (bagCount(cart.cargo) <= 0) cart.state = "returning";
      } else if (cart.state === "returning") {
        if (cart.y < f.y) cart.y = Math.min(f.y, cart.y + 210 * dt);
        else {
          cart.x += d.cartSpeed * dt;
          if (cart.x >= CART_X) { cart.x = CART_X; cart.state = "loading"; }
        }
      }
    });
  }
  function tickLift(s, dt) {
    var lift = s.lift, dy = lift.targetY - lift.y;
    lift.moving = Math.abs(dy) > 2;
    if (lift.moving) lift.y += clamp(dy, -230 * dt, 230 * dt);
    else lift.y = lift.targetY;
  }
  function liftStopsUnlocked(s) {
    return LIFT_STOPS.filter(function (id) { return zoneUnlocked(s, floorById(id).zone); });
  }
  function callLift(s, floorId) {
    if (!zoneUnlocked(s, floorById(floorId).zone)) return false;
    s.lift.targetY = floorById(floorId).y;
    return true;
  }

  /* ---------- workers ---------- */
  var WORKER_LABEL = {
    idle: "Idle", goto: "Heading out", mine: "Mining", collect: "Collecting",
    haul: "Hauling", deposit: "Loading cart", operate: "Operating machines",
    rest: "Resting (no funds)", recover: "Recovering", wait: "Waiting"
  };
  function workerStatus(w) { return WORKER_LABEL[w.state] || w.state; }
  function workerEfficiency(w) {
    var age = (w && typeof w.age === "number") ? w.age : RAMP_SEC;
    return 0.55 + 0.45 * clamp(age / RAMP_SEC, 0, 1);
  }
  // Orphaned reservations expire after CLAIM_TTL without refresh.
  function sweepClaims(s) {
    var freed = 0;
    s.nodes.forEach(function (n) {
      if (n.claimedBy !== null && s.time - (n.claimedAt || 0) > CLAIM_TTL) {
        var owner = s.workers.filter(function (w) { return w.id === n.claimedBy; })[0];
        if (owner && owner.targetNode === n.id && owner.state !== "mine") { owner.targetNode = null; if (owner.state === "goto") setState(owner, "idle"); }
        n.claimedBy = null; freed++;
      }
    });
    s.piles.forEach(function (p) {
      if (p.claimedBy !== null && s.time - (p.claimedAt || 0) > CLAIM_TTL) {
        var owner = s.workers.filter(function (w) { return w.id === p.claimedBy; })[0];
        if (owner && owner.targetPile === p.id) { owner.targetPile = null; if (owner.state === "collect") setState(owner, "idle"); }
        p.claimedBy = null; freed++;
      }
    });
    return freed;
  }
  // Grok Re-Audit 02 anti-farm: single outstanding debt, 1800s game-clock
  // cooldown persisted in save, advance capped min(500,max(120,wagePerMin*5)).
  // Emergency SALE of own ore always allowed; only the advance is gated.
  function bailoutStatus(s) {
    var wage = wagePerMin(s);
    var cap = Math.min(500, Math.max(120, wage * 5));
    var target = Math.min(cap, Math.max(100, wage * 2));
    var cooldownLeft = Math.max(0, Math.ceil((s.bailoutReadyAt || 0) - (s.time || 0)));
    var debt = s.bailoutDebt || 0;
    var eligible = debt <= 0 && cooldownLeft <= 0;
    return { eligible: eligible, debt: debt, cooldownLeft: cooldownLeft, cap: cap,
      target: target, wagePerMin: wage,
      advance: eligible ? Math.min(cap, Math.max(0, Math.ceil(target - s.money))) : 0,
      reason: debt > 0 ? "debt-outstanding" : (cooldownLeft > 0 ? "cooldown" : "ready") };
  }
  // One-click wage recovery: sell all stored ore now; if still short, town
  // advance (see bailoutStatus) as repayable loan + half-wage throttle 2min.
  function emergencySell(s, events) {
    var proceeds = 0;
    proceeds += sellBag(s, s.player.bag, 1, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.ingots, INGOT_MULT, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.crushed, CRUSH_MULT, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.stockpile, 1, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    s.piles.slice().forEach(function (p) { proceeds += sellBag(s, p.bag, 1, events, SELL_X, WORLD.surfaceY, "emergency-sale"); });
    s.piles = s.piles.filter(function (p) { return bagCount(p.bag) > 0; });
    Object.keys(s.carts).forEach(function (fid) {
      proceeds += sellBag(s, s.carts[fid].cargo, 1, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    });
    var status = bailoutStatus(s), advance = 0, advanceRejected = null;
    if (s.money < status.target) {
      if (status.eligible) {
        advance = status.advance;
        s.bailoutDebt = (s.bailoutDebt || 0) + advance;
        s.bailoutReadyAt = (s.time || 0) + BAILOUT_COOLDOWN;
        s.money += advance; ledgerPush(s, advance, "bailout-advance");
      } else advanceRejected = status.reason;
    }
    if (advance > 0 || proceeds > 0) s.throttleT = 120;
    s.resting = s.money < 100;
    if (events) events.push({ type: "emergency-sale", proceeds: proceeds, advance: advance,
      debt: s.bailoutDebt, advanceRejected: advanceRejected });
    return { proceeds: proceeds, advance: advance, debt: s.bailoutDebt || 0, money: s.money,
      advanceRejected: advanceRejected, bailout: bailoutStatus(s) };
  }
  function setState(w, state) { w.state = state; w.stateT = 0; w.sampleT = 0; w.lastX = w.x; w.lastY = w.y; w.stuck = 0; }
  function releaseClaims(s, w) {
    s.nodes.forEach(function (n) { if (n.claimedBy === w.id) n.claimedBy = null; });
    s.piles.forEach(function (p) { if (p.claimedBy === w.id) p.claimedBy = null; });
    w.targetNode = null; w.targetPile = null;
  }
  // Move worker toward (tx, targetFloor). Returns true when arrived.
  function moveWorker(s, w, tx, targetFloor, dt) {
    var speed = ROLES[w.role].speed * (0.7 + 0.3 * workerEfficiency(w));
    if (w.floor !== targetFloor) {
      if (!w.path || w.pathGoal !== targetFloor) {
        w.path = findPath(s, w.floor, targetFloor);
        w.pathGoal = targetFloor;
        if (!w.path) return false;
      }
      var step = w.path[0];
      if (!step) { w.floor = targetFloor; w.pathGoal = null; return false; }
      if (Math.abs(w.x - step.x) > 8) {
        w.face = step.x > w.x ? 1 : -1;
        w.x += w.face * speed * dt;
        w.y = floorById(w.floor).y;
        return false;
      }
      // traverse vertically
      var destY = floorById(step.toFloor).y;
      var vSpeed = step.mode === "lift" ? 230 : 120;
      w.x = step.x;
      w.y += clamp(destY - w.y, -vSpeed * dt, vSpeed * dt);
      if (Math.abs(w.y - destY) <= 3) {
        w.y = destY; w.floor = step.toFloor; w.path.shift();
        if (w.path.length === 0) w.pathGoal = null;
      }
      return false;
    }
    w.pathGoal = null;
    var dx = tx - w.x;
    w.y = floorById(w.floor).y;
    if (Math.abs(dx) <= 10) return true;
    w.face = dx > 0 ? 1 : -1;
    w.x += w.face * Math.min(speed * dt, Math.abs(dx));
    return Math.abs(tx - w.x) <= 10;
  }
  function watchdog(s, w, dt, events) {
    w.sampleT += dt;
    if (w.sampleT >= 2) {
      var moved = dist(w.x, w.y, w.lastX, w.lastY);
      var active = ["goto", "collect", "haul", "deposit"].indexOf(w.state) >= 0;
      if (active && moved < 4) w.stuck += w.sampleT; else w.stuck = 0;
      w.lastX = w.x; w.lastY = w.y; w.sampleT = 0;
      if (w.stuck >= 6) {
        releaseClaims(s, w); w.path = []; w.pathGoal = null;
        if (bagCount(w.bag) > 0) dropPile(s, w.x, w.floor, w.bag);
        setState(w, "recover"); w.waitT = 1.5;
        if (events) events.push({ type: "worker-recover", name: w.name });
      }
    }
  }
  function bestMineTarget(s, w) {
    // richest discovered, reachable, unclaimed node the crew pick can handle (crew pick tier = player tier)
    var tier = s.upgrades.pick, best = null, bestScore = -Infinity;
    s.nodes.forEach(function (n) {
      if (!n.discovered || n.amount <= 0) return;
      if (n.claimedBy !== null && n.claimedBy !== w.id) return;
      if (ORES[n.ore].pickTier > tier) return;
      if (!zoneUnlocked(s, n.zone) || !canReach(s, w.floor, n.floor)) return;
      var score = ORES[n.ore].price * 10 - Math.abs(floorById(n.floor).y - w.y) * 0.05;
      if (score > bestScore) { bestScore = score; best = n; }
    });
    return best;
  }
  function tickMiner(s, w, dt, events) {
    var cap = ROLES.miner.cap;
    if (w.state === "idle" || w.state === "goto" || w.state === "mine") {
      var node = w.targetNode ? s.nodes[w.targetNode] : null;
      if (!node || node.amount <= 0 || (node.claimedBy !== null && node.claimedBy !== w.id)) {
        releaseClaims(s, w);
        node = bestMineTarget(s, w);
        if (!node) { setState(w, "wait"); w.waitT = 2; return; }
        node.claimedBy = w.id; node.claimedAt = s.time; w.targetNode = node.id;
      }
      if (!moveWorker(s, w, node.x, node.floor, dt)) { if (w.state !== "goto") setState(w, "goto"); return; }
      if (w.state !== "mine") setState(w, "mine");
      node.claimedAt = s.time; // actively mining: refresh reservation
      w.swingT += dt;
      if (w.swingT >= 0.9 / workerEfficiency(w)) {
        w.swingT = 0;
        var power = 9 + s.upgrades.pick * 6;
        var got = strikeNode(s, node, power, events, false);
        if (events) events.push({ type: "worker-strike", ore: node.ore, x: node.x, floor: node.floor });
        for (var i = 0; i < got; i++) w.bag[node.ore]++;
        if (bagCount(w.bag) >= cap) {
          // drop a pile at the face for the hauler; if piles pile up, haul it ourselves
          var pilesHere = s.piles.filter(function (p) { return p.floor === w.floor; }).length;
          var hasHauler = s.workers.some(function (o) { return o.role === "hauler"; });
          if (hasHauler && pilesHere < 6) {
            dropPile(s, w.x + 30 * w.face, w.floor, w.bag);
          } else {
            setState(w, "deposit");
          }
        }
      }
      return;
    }
    if (w.state === "deposit") {
      var cart = s.carts[w.floor];
      if (!cart) { // on surface: dump to stockpile
        if (moveWorker(s, w, WORLD.shaftX + 140, "surface", dt)) {
          transferBag(w.bag, s.stockpile, Math.max(0, derived(s).storeCap - bagCount(s.stockpile)));
          if (bagCount(w.bag) === 0) setState(w, "idle"); else { setState(w, "wait"); w.waitT = 3; }
        }
        return;
      }
      if (moveWorker(s, w, CART_X + 60, w.floor, dt)) {
        if (cart.state === "loading") {
          transferBag(w.bag, cart.cargo, cartFree(s, cart));
          if (bagCount(cart.cargo) >= derived(s).cartCap) sendCart(s, w.floor, events);
        }
        if (bagCount(w.bag) === 0) setState(w, "idle");
        else { setState(w, "wait"); w.waitT = 2.5; } // cart away/full: wait, never lose ore
      }
      return;
    }
    if (w.state === "wait") { w.waitT -= dt; if (w.waitT <= 0) setState(w, bagCount(w.bag) > 0 ? "deposit" : "idle"); }
  }
  function tickHauler(s, w, dt, events) {
    var cap = ROLES.hauler.cap;
    if (w.state === "idle" || w.state === "collect") {
      if (bagCount(w.bag) >= cap) { setState(w, "deposit"); return; }
      var pile = w.targetPile ? s.piles.filter(function (p) { return p.id === w.targetPile; })[0] : null;
      if (!pile || bagCount(pile.bag) <= 0) {
        releaseClaims(s, w);
        var best = null, bestScore = -Infinity;
        s.piles.forEach(function (p) {
          if (p.claimedBy !== null && p.claimedBy !== w.id) return;
          if (!canReach(s, w.floor, p.floor)) return;
          var score = bagValue(p.bag, 1) - Math.abs(floorById(p.floor).y - w.y) * 0.05;
          if (score > bestScore) { bestScore = score; best = p; }
        });
        pile = best;
        if (!pile) {
          if (bagCount(w.bag) > 0) { setState(w, "deposit"); return; }
          // nothing to haul: wait by the cart on the busiest gallery
          setState(w, "wait"); w.waitT = 2; return;
        }
        pile.claimedBy = w.id; pile.claimedAt = s.time; w.targetPile = pile.id;
      }
      pile.claimedAt = s.time; // actively collecting: refresh reservation
      if (!moveWorker(s, w, pile.x, pile.floor, dt)) { if (w.state !== "collect") setState(w, "collect"); return; }
      var space = cap - bagCount(w.bag);
      transferBag(pile.bag, w.bag, space);
      if (bagCount(pile.bag) <= 0) {
        s.piles = s.piles.filter(function (p) { return p.id !== pile.id; });
        w.targetPile = null;
      }
      if (bagCount(w.bag) >= cap || !w.targetPile) setState(w, "deposit");
      return;
    }
    if (w.state === "deposit") {
      var cart = s.carts[w.floor];
      if (!cart) {
        if (moveWorker(s, w, WORLD.shaftX + 140, "surface", dt)) {
          transferBag(w.bag, s.stockpile, Math.max(0, derived(s).storeCap - bagCount(s.stockpile)));
          setState(w, bagCount(w.bag) === 0 ? "idle" : "wait"); w.waitT = 3;
        }
        return;
      }
      if (moveWorker(s, w, CART_X + 60, w.floor, dt)) {
        if (cart.state === "loading") {
          transferBag(w.bag, cart.cargo, cartFree(s, cart));
          if (bagCount(cart.cargo) >= derived(s).cartCap) sendCart(s, w.floor, events);
        }
        if (bagCount(w.bag) === 0) setState(w, "idle");
        else { setState(w, "wait"); w.waitT = 2.5; }
      }
      return;
    }
    if (w.state === "wait") { w.waitT -= dt; if (w.waitT <= 0) setState(w, bagCount(w.bag) > 0 ? "deposit" : "idle"); }
  }
  function tickOperator(s, w, dt) {
    var targetX = s.builds.smelter ? (SMELTER_X + CRUSHER_X) / 2 : CRUSHER_X;
    if (!s.builds.crusher && !s.builds.smelter) {
      if (moveWorker(s, w, BUNK_X, "surface", dt)) setState(w, "wait");
      w.waitT = 2; return;
    }
    if (moveWorker(s, w, targetX, "surface", dt)) {
      if (w.state !== "operate") setState(w, "operate");
      w.face = Math.sin(s.time * 0.7 + w.id) > 0 ? 1 : -1;
    } else if (w.state !== "goto") setState(w, "goto");
  }
  function tickWorkers(s, dt, events) {
    s.workers.forEach(function (w) {
      w.stateT += dt;
      if (!s.resting) w.age = (typeof w.age === "number" ? w.age : RAMP_SEC) + dt;
      if (s.resting) {
        if (w.state !== "rest") { releaseClaims(s, w); setState(w, "rest"); }
        return;
      }
      if (w.state === "rest") setState(w, "idle");
      if (w.state === "recover") {
        w.waitT -= dt;
        if (w.waitT <= 0) setState(w, "idle");
        return;
      }
      if (w.role === "miner") tickMiner(s, w, dt, events);
      else if (w.role === "hauler") tickHauler(s, w, dt, events);
      else tickOperator(s, w, dt, events);
      watchdog(s, w, dt, events);
    });
    // wages
    if (s.workers.length && !s.resting) {
      var wage = wagePerMin(s) / 60 * dt * (s.throttleT > 0 ? 0.5 : 1); // bail-out soft throttle
      if (s.money >= wage) { s.money -= wage; s.wageAcc = (s.wageAcc || 0) + wage; }
      else { s.money = 0; }
      if (s.wageAcc >= 25) { ledgerPush(s, -Math.round(s.wageAcc), "wages"); s.wageAcc = 0; }
    }
  }

  /* ---------- player ---------- */
  function playerFloorAt(s) {
    var p = s.player, best = null, bestDy = Infinity;
    FLOORS.forEach(function (f) {
      if (p.x >= f.x0 - 20 && p.x <= f.x1 + 20) {
        var dy = Math.abs(p.y - f.y);
        if (dy < bestDy) { bestDy = dy; best = f; }
      }
    });
    return best;
  }
  function contextAction(s) {
    var p = s.player, d = derived(s);
    if (p.onLift) return { id: "lift", label: "🛗 RIDE" };
    if (p.floor === "surface") {
      if (Math.abs(p.x - SELL_X) < 130) return { id: "sell", label: "💰 SELL" };
      if (Math.abs(p.x - ANVIL_X) < 110 && p.pickWear > 0) return { id: "repair", label: "🔨 REPAIR" };
      if (Math.abs(p.x - WORLD.shaftX) < 90) return { id: "lift-call", label: "🛗 LIFT" };
    } else {
      var cart = s.carts[p.floor];
      if (cart && cart.state === "loading" && Math.abs(p.x - CART_X) < 130) {
        if (bagCount(p.bag) > 0) return { id: "deposit", label: "🛒 LOAD CART" };
        if (bagCount(cart.cargo) > 0) return { id: "send-cart", label: "🚀 SEND CART" };
      }
      if (Math.abs(p.x - WORLD.shaftX) < 90 && zoneUnlocked(s, floorById(p.floor).zone)) return { id: "lift-call", label: "🛗 LIFT" };
      var node = nearestNode(s, p.x, p.floor, 95, {});
      if (node) {
        if (ORES[node.ore].pickTier > d.pickTier) return { id: "too-hard", label: "🪨 TOO HARD", node: node };
        return { id: "mine", label: "⛏️ MINE", node: node };
      }
      return { id: "prospect", label: "🔍 PROSPECT" };
    }
    return { id: "none", label: "⛏️ MINE" };
  }
  function doAction(s, events) {
    var p = s.player, d = derived(s), act = contextAction(s);
    if (act.id === "mine" && act.node) {
      if (p.swingT > 0) return act;
      p.swingT = 0.42; p.face = act.node.x >= p.x ? 1 : -1;
      if (!act.node.discovered) discoverNear(s, act.node.x, p.floor, 200, events);
      var worn = p.pickWear >= d.pickDurability && !s.addons.goldenpick;
      var power = d.pickPower * (worn ? 0.35 : 1);
      if (!s.addons.goldenpick) p.pickWear += 1;
      var before = bagCount(p.bag);
      var got = strikeNode(s, act.node, power, events, true);
      var space = d.bagCap - before, kept = Math.min(got, space);
      p.bag[act.node.ore] += kept;
      if (got > kept) {
        var spill = emptyBag(); spill[act.node.ore] = got - kept;
        dropPile(s, p.x + 40 * p.face, p.floor, spill);
        if (events) events.push({ type: "bag-full" });
      }
      if (events) events.push({ type: "strike", ore: act.node.ore, x: act.node.x, floor: p.floor, worn: worn });
    } else if (act.id === "prospect") {
      var found = discoverNear(s, p.x, p.floor, d.prospectRadius, events);
      if (events) events.push({ type: "prospect", n: found, x: p.x, floor: p.floor });
    } else if (act.id === "deposit") {
      var cart = s.carts[p.floor];
      var moved = transferBag(p.bag, cart.cargo, cartFree(s, cart));
      if (events) events.push({ type: "deposit", n: moved, x: CART_X, floor: p.floor });
      if (bagCount(cart.cargo) >= d.cartCap) sendCart(s, p.floor, events);
    } else if (act.id === "send-cart") {
      sendCart(s, p.floor, events);
    } else if (act.id === "sell") {
      // sell backpack raw + stock by mode
      var total = 0;
      if (bagCount(p.bag) > 0) total += sellBag(s, p.bag, 1, events, p.x, p.y, "sale:backpack");
      total += sellStock(s, s.sellMode, events);
      if (total <= 0 && events) events.push({ type: "nothing-to-sell" });
      if (total >= 100) s.resting = false;
    } else if (act.id === "repair") {
      var cost = Math.ceil(p.pickWear * 0.35);
      if (spend(s, cost, "repair")) { p.pickWear = 0; if (events) events.push({ type: "repair", cost: cost }); }
      else if (events) events.push({ type: "cant-afford" });
    } else if (act.id === "lift-call") {
      callLift(s, p.floor);
      if (Math.abs(s.lift.y - p.y) < 30) { p.onLift = true; }
      if (events) events.push({ type: "lift-call" });
    } else if (act.id === "lift") {
      // cycle to next unlocked stop below, wrap to surface
      var stops = liftStopsUnlocked(s).map(function (id) { return floorById(id).y; }).sort(function (a, b) { return a - b; });
      var next = stops.filter(function (y) { return y > s.lift.y + 5; })[0];
      s.lift.targetY = next !== undefined ? next : stops[0];
      if (events) events.push({ type: "lift-ride" });
    } else if (act.id === "too-hard") {
      if (events) events.push({ type: "too-hard", ore: act.node.ore });
    }
    return act;
  }
  function tickPlayer(s, dt, input, events) {
    var p = s.player, d = derived(s);
    p.swingT = Math.max(0, p.swingT - dt);
    p.stunT = Math.max(0, p.stunT - dt);
    var mx = clamp(input.x || 0, -1, 1), my = clamp(input.y || 0, -1, 1);
    if (p.stunT > 0) { mx = 0; my = 0; }

    if (p.onLift) {
      p.x = WORLD.shaftX; p.y = s.lift.y; p.floor = (playerFloorAt(s) || FLOORS[0]).id;
      if (Math.abs(mx) > 0.4 && !s.lift.moving) {
        p.onLift = false;
        p.x += mx * 70;
        var f = playerFloorAt(s);
        if (f && Math.abs(f.y - p.y) < 40) { p.floor = f.id; p.y = f.y; }
      }
      if (Math.abs(my) > 0.4 && !s.lift.moving) {
        var stops = liftStopsUnlocked(s).map(function (id) { return floorById(id).y; }).sort(function (a, b) { return a - b; });
        var target = my > 0 ? stops.filter(function (y) { return y > s.lift.y + 5; })[0]
                            : stops.filter(function (y) { return y < s.lift.y - 5; }).pop();
        if (target !== undefined) s.lift.targetY = target;
      }
      return;
    }

    // ladder check
    var ladder = null;
    LADDERS.forEach(function (l) {
      if (Math.abs(p.x - l.x) < 46 && (p.floor === l.a || p.floor === l.b || p.climb === l)) ladder = l;
    });
    if (ladder && Math.abs(my) > 0.3) p.climb = ladder;
    if (p.climb) {
      var top = floorById(p.climb.a), bot = floorById(p.climb.b);
      p.x += (p.climb.x - p.x) * Math.min(1, dt * 8);
      p.y += my * d.climbSpeed * dt;
      p.y = clamp(p.y, Math.min(top.y, bot.y), Math.max(top.y, bot.y));
      if (p.y <= Math.min(top.y, bot.y) + 2 && my <= 0) { p.floor = top.y < bot.y ? top.id : bot.id; p.y = floorById(p.floor).y; p.climb = null; }
      else if (p.y >= Math.max(top.y, bot.y) - 2 && my >= 0) { p.floor = top.y > bot.y ? top.id : bot.id; p.y = floorById(p.floor).y; p.climb = null; }
      if (Math.abs(mx) > 0.6) p.climb = null;
      return;
    }

    var gasSlow = (floorById(p.floor).zone === 2 && gasAt(s, p.x, p.floor)) ? 0.55 : 1;
    if (mx !== 0) p.face = mx > 0 ? 1 : -1;
    p.x = clamp(p.x + mx * d.speed * gasSlow * dt, 70, WORLD.w - 70);
    // gravity to current floor
    var f2 = floorById(p.floor);
    p.x = clamp(p.x, f2.x0 + 10, f2.x1 - 10);
    p.y += (f2.y - p.y) * Math.min(1, dt * 14);
    if (Math.abs(p.y - f2.y) < 2) p.y = f2.y;
    // auto-discover veins you walk past
    discoverNear(s, p.x, p.floor, 170, events);
    if (floorById(p.floor).zone === 3) s.stats.zone3Reached = 1;
  }
  function gasAt(s, x, floor) {
    // deterministic gas pockets in zone 2 that drift slowly
    if (floorById(floor).zone !== 2) return false;
    var phase = Math.sin(s.time * 0.05 + x * 0.004);
    return phase > 0.82;
  }

  /* ---------- hazards, missions, main tick ---------- */
  function tickHazards(s, dt, events) {
    // telegraphed cave-ins in zone 3 only; warning, then rocks, knockback+stun, never death/loss
    if (!s.cavein) {
      s.hazardT -= dt;
      if (s.hazardT <= 0) {
        s.hazardT = 26 + (s.time % 17);
        if (zoneUnlocked(s, 3)) {
          var floors = ["z3a", "z3b"];
          var fl = floors[Math.floor(s.time) % 2];
          s.cavein = { floor: fl, x: 700 + ((s.time * 137) % 1400), phase: "warn", t: 2.4 };
          if (events) events.push({ type: "cavein-warn", floor: fl, x: s.cavein.x });
        }
      }
      return;
    }
    var c = s.cavein;
    c.t -= dt;
    if (c.phase === "warn" && c.t <= 0) {
      c.phase = "fall"; c.t = 1.1;
      if (events) events.push({ type: "cavein-fall", floor: c.floor, x: c.x });
      var p = s.player;
      if (p.floor === c.floor && Math.abs(p.x - c.x) < 110) {
        p.stunT = 1.2;
        p.x = clamp(p.x + (p.x < c.x ? -150 : 150), 80, WORLD.w - 80);
        if (events) events.push({ type: "cavein-hit" });
      }
      s.workers.forEach(function (w) {
        if (w.floor === c.floor && Math.abs(w.x - c.x) < 110) {
          w.x = clamp(w.x + (w.x < c.x ? -160 : 160), 80, WORLD.w - 80);
          setState(w, "recover"); w.waitT = 1.5;
        }
      });
    } else if (c.phase === "fall" && c.t <= 0) {
      // rubble pile can contain a little gold: hazard -> opportunity
      var bag = emptyBag(); bag.gold = 2; s.stats.rubble = (s.stats.rubble || 0) + 2;
      dropPile(s, c.x, c.floor, bag);
      s.cavein = null;
    }
  }
  function missionMetric(s, metric) {
    switch (metric) {
      case "minedByHand": return s.stats.minedByHand;
      case "earned": return Math.floor(s.totalEarned);
      case "miners": return s.workers.filter(function (w) { return w.role === "miner"; }).length;
      case "haulers": return s.workers.filter(function (w) { return w.role === "hauler"; }).length;
      case "operators": return s.workers.filter(function (w) { return w.role === "operator"; }).length;
      case "crusher": return s.builds.crusher ? 1 : 0;
      case "lift2": return s.builds.lift2 ? 1 : 0;
      case "veinsFound": return s.stats.veinsFound;
      case "ingots": return s.stats.ingotsMade;
      case "zone3": return s.stats.zone3Reached;
      case "starmetal": return s.stats.starmetal;
      default: return 0;
    }
  }
  function checkMissions(s, events) {
    while (s.mission < MISSIONS.length) {
      var m = MISSIONS[s.mission];
      if (missionMetric(s, m.metric) < m.target) break;
      if (s.claimedMissions.indexOf(m.id) < 0) {
        s.claimedMissions.push(m.id);
        earn(s, m.reward, events, s.player.x, s.player.y, "🏆 " + m.name + " +$" + m.reward, "mission:" + m.id, "mission:" + m.id);
        if (events) events.push({ type: "mission", id: m.id, name: m.name, reward: m.reward });
      }
      s.mission++;
    }
  }
  function tutorialHint(s) {
    var p = s.player, d = derived(s);
    if (s.stats.minedByHand < 5) return { text: "⛏️ Take the ladder down, find a sparkling vein, tap MINE", floor: "z1a", x: 900 };
    if (bagCount(p.bag) >= d.bagCap * 0.8 && p.floor !== "surface")
      return { text: "🎒 Pack nearly full — load the gallery cart", floor: p.floor, x: CART_X };
    if (s.totalEarned < 100) return { text: "💰 Ride up / climb up and SELL at the ore yard", floor: "surface", x: SELL_X };
    if (!s.workers.some(function (w) { return w.role === "miner"; }))
      return { text: "👷 Hire a miner in Crew — they work while you explore", floor: "surface", x: BUNK_X };
    if (!s.builds.crusher) return { text: "🪨 Build the crusher — crushed ore sells for ×1.25", floor: "surface", x: CRUSHER_X };
    if (s.stats.veinsFound < 8) return { text: "🔍 PROSPECT new galleries to discover veins for your miners", floor: p.floor, x: p.x + 400 };
    if (!s.builds.lift2) return { text: "🛗 Save for the lift to Copper Deep (copper = real money)", floor: "surface", x: WORLD.shaftX };
    if (!s.workers.some(function (w) { return w.role === "hauler"; }))
      return { text: "🛒 Hire a hauler — miners drop piles, haulers load carts", floor: "surface", x: BUNK_X };
    if (!s.builds.smelter) return { text: "🔥 Build the smelter — ingots sell for ×1.7", floor: "surface", x: SMELTER_X };
    if (!s.builds.lift3) return { text: "🌌 The Golden Dark waits below — gold and starmetal", floor: "surface", x: WORLD.shaftX };
    var m = MISSIONS[s.mission];
    if (m) return { text: "🏆 " + m.name + ": " + m.text, floor: p.floor, x: p.x };
    return { text: "👑 Motherlode restored. Keep the empire digging.", floor: p.floor, x: p.x };
  }
  function tick(s, dt, input, events) {
    input = input || {};
    dt = clamp(dt, 0, 0.1);
    s.time += dt;
    s.dayT = (s.dayT + dt / 240) % 1; // 4-minute day
    s.throttleT = Math.max(0, (s.throttleT || 0) - dt);
    sweepClaims(s);
    // resting: treasury empty with crew -> crew rests until sale / emergency bail-out
    if (s.workers.length && s.money <= 0.01 && s.throttleT <= 0) s.resting = true;
    tickPlayer(s, dt, input, events);
    tickWorkers(s, dt, events);
    tickCarts(s, dt, events);
    tickLift(s, dt);
    tickMachines(s, dt, events);
    tickHazards(s, dt, events);
    // node respawn (veins slowly regrow; deeper = slower)
    s.nodes.forEach(function (n) {
      if (n.amount <= 0 && n.respawnT > 0) {
        n.respawnT -= dt;
        if (n.respawnT <= 0) { n.amount = Math.ceil(n.maxAmount * 0.6); n.hp = nodeHp(n); }
      }
    });
    // cleanup empty piles
    s.piles = s.piles.filter(function (p) { return bagCount(p.bag) > 0; });
    checkMissions(s, events);
    return s;
  }

  /* ---------- offline (capped, bottleneck-partitioned, no double count) ---------- */
  function offlineBreakdown(s, seconds) {
    var capped = Math.min(seconds, OFFLINE_CAP_S);
    if (capped < 60 || !s.workers.length) return { amount: 0, seconds: capped, gross: 0, wages: 0 };
    var miners = s.workers.filter(function (w) { return w.role === "miner"; }).length;
    var haulers = s.workers.filter(function (w) { return w.role === "hauler"; }).length;
    var d = derived(s);
    // best discovered ore price the crew can reach
    var bestPrice = 6;
    s.nodes.forEach(function (n) {
      if (n.discovered && zoneUnlocked(s, n.zone) && ORES[n.ore].pickTier <= s.upgrades.pick)
        bestPrice = Math.max(bestPrice, ORES[n.ore].price);
    });
    var minerEff = miners ? s.workers.filter(function (w) { return w.role === "miner"; })
      .reduce(function (a, w) { return a + workerEfficiency(w); }, 0) / miners : 1;
    var mineRate = miners * 5.2 * minerEff;            // units/min
    var haulRate = haulers > 0 ? haulers * 16 : miners * 3; // transport bottleneck
    var processMult = s.builds.smelter ? INGOT_MULT : (s.builds.crusher ? CRUSH_MULT : 1);
    var opEff = 0;
    s.workers.forEach(function (w) { if (w.role === "operator") opEff = Math.max(opEff, workerEfficiency(w)); });
    var machineRate = (s.builds.crusher
      ? d.crusherRate * 60 * (UNSTAFFED_RATE + (1 - UNSTAFFED_RATE) * opEff) : Infinity);
    var unitsPerMin = Math.min(mineRate, haulRate, machineRate);
    var grossPerMin = unitsPerMin * bestPrice * processMult * d.priceMult;
    var wagesPerMin = wagePerMin(s);
    var opexPerMin = ((s.builds.crusher ? d.crusherOpex : 0) + (s.builds.smelter ? d.smelterOpex : 0)) * 60;
    var netPerMin = Math.max(0, grossPerMin - wagesPerMin - opexPerMin);
    var amount = Math.floor(netPerMin * (capped / 60) * OFFLINE_EFF);
    return { amount: amount, seconds: capped, gross: Math.floor(grossPerMin * capped / 60 * OFFLINE_EFF),
             wages: Math.floor((wagesPerMin + opexPerMin) * capped / 60 * OFFLINE_EFF), unitsPerMin: unitsPerMin };
  }

  /* ---------- save / migration ---------- */
  function serialize(s) {
    return JSON.stringify({
      bailoutDebt: s.bailoutDebt || 0, bailoutReadyAt: s.bailoutReadyAt || 0,
      throttleT: s.throttleT || 0, offlineClaim: s.offlineClaim || null,
      schema: SCHEMA, marker: MARKER, seed: s.seed, time: Math.round(s.time), dayT: s.dayT,
      money: Math.round(s.money), totalEarned: Math.round(s.totalEarned),
      player: { x: Math.round(s.player.x), floor: s.player.floor, bag: s.player.bag, pickWear: s.player.pickWear },
      stockpile: s.stockpile, crushed: s.crushed, ingots: s.ingots,
      upgrades: s.upgrades, builds: s.builds, addons: s.addons,
      workers: s.workers.map(function (w) { return { role: w.role, name: w.name, bag: w.bag, age: Math.round(w.age || 0) }; }),
      piles: s.piles.slice(0, 120).map(function (p) { return { x: Math.round(p.x), floor: p.floor, bag: p.bag }; }),
      // Transit policy (Re-Audit 02): explicit resume — cart state/position/
      // cargo survive save/force-close/offline; cargo neither lost nor duped.
      carts: Object.keys(s.carts).map(function (fid) { var c = s.carts[fid];
        return { floor: fid, cargo: c.cargo, state: c.state, x: Math.round(c.x),
                 y: Math.round(c.y), convT: c.convT || 0 }; }),
      nodes: s.nodes.filter(function (n) { return n.discovered || n.amount !== n.maxAmount; })
        .map(function (n) { return [n.id, n.amount, n.discovered ? 1 : 0]; }),
      mission: s.mission, claimedMissions: s.claimedMissions, stats: s.stats,
      settings: s.settings, sellMode: s.sellMode, ledger: s.ledger.slice(-30),
      lastSeen: Date.now()
    });
  }
  function cleanBag(b) {
    var out = emptyBag();
    if (b) ORE_IDS.forEach(function (id) { out[id] = clamp(Math.floor(b[id] || 0), 0, 100000); });
    return out;
  }
  function isValidSave(json) {
    try {
      var o = JSON.parse(json);
      return !!(o && o.schema === SCHEMA && typeof o.money === "number" && o.upgrades && o.builds);
    } catch (e) { return false; }
  }
  function deserialize(json) {
    var o = JSON.parse(json);
    var s = newState(o.seed || 20270101);
    s.time = o.time || 0; s.dayT = o.dayT !== undefined ? o.dayT : 0.32;
    s.money = Math.max(0, o.money || 0); s.totalEarned = o.totalEarned || 0;
    if (o.player) {
      s.player.x = clamp(o.player.x || 1000, 70, WORLD.w - 70);
      s.player.floor = floorById(o.player.floor) ? o.player.floor : "surface";
      if (!zoneUnlocked(s, floorById(s.player.floor).zone) && !(o.builds && (o.builds.lift2 || o.builds.lift3)))
        s.player.floor = "surface";
      s.player.y = floorById(s.player.floor).y;
      s.player.bag = cleanBag(o.player.bag);
      s.player.pickWear = o.player.pickWear || 0;
    }
    s.stockpile = cleanBag(o.stockpile); s.crushed = cleanBag(o.crushed); s.ingots = cleanBag(o.ingots);
    Object.keys(s.upgrades).forEach(function (k) { s.upgrades[k] = clamp((o.upgrades || {})[k] || 0, 0, UPGRADES[k].max); });
    Object.keys(s.builds).forEach(function (k) { s.builds[k] = !!(o.builds || {})[k]; });
    Object.keys(s.addons).forEach(function (k) { s.addons[k] = clamp((o.addons || {})[k] || 0, 0, ADDONS[k].max); });
    (o.workers || []).slice(0, 40).forEach(function (wo) {
      if (!ROLES[wo.role]) return;
      var w = mkWorker(s, wo.role);
      if (wo.name) w.name = wo.name;
      w.bag = cleanBag(wo.bag);
      w.age = typeof wo.age === "number" ? wo.age : RAMP_SEC; // pre-ramp saves: crew already trained
      s.workers.push(w);
    });
    (o.piles || []).forEach(function (po) {
      var bag = cleanBag(po.bag);
      if (bagCount(bag) > 0) s.piles.push({ id: ++s.pileSeq, x: po.x, floor: po.floor, bag: bag, claimedBy: null });
    });
    (o.carts || []).forEach(function (co) {
      var cart = s.carts[co.floor]; if (!cart) return;
      cart.cargo = cleanBag(co.cargo);
      var states = ["loading", "to-shaft", "rising", "waiting-space", "returning"];
      if (states.indexOf(co.state) >= 0) cart.state = co.state;
      if (typeof co.x === "number") cart.x = clamp(co.x, WORLD.shaftX, CART_X);
      if (typeof co.y === "number") cart.y = clamp(co.y, WORLD.surfaceY, floorById(co.floor).y);
      cart.convT = clamp(+co.convT || 0, 0, 1);
      if (cart.state === "loading") { cart.x = CART_X; cart.y = floorById(co.floor).y; }
    });
    (o.nodes || []).forEach(function (na) {
      var n = s.nodes[na[0]];
      if (n) { n.amount = clamp(na[1], 0, n.maxAmount); n.discovered = !!na[2]; if (n.amount <= 0) n.respawnT = 240; }
    });
    s.stats.veinsFound = 0;
    var veins = {};
    s.nodes.forEach(function (n) { if (n.discovered) veins[n.vein] = true; });
    s.stats.veinsFound = Object.keys(veins).length;
    s.mission = clamp(o.mission || 0, 0, MISSIONS.length);
    s.claimedMissions = (o.claimedMissions || []).filter(function (id) {
      return MISSIONS.some(function (m) { return m.id === id; });
    });
    if (o.stats) Object.keys(s.stats).forEach(function (k) { if (typeof o.stats[k] === "number") s.stats[k] = o.stats[k]; });
    s.stats.veinsFound = Math.max(s.stats.veinsFound, Object.keys(veins).length);
    if (o.settings) s.settings = o.settings;
    s.sellMode = o.sellMode || "best";
    s.bailoutDebt = Math.max(0, +o.bailoutDebt || 0);
    s.bailoutReadyAt = Math.max(0, +o.bailoutReadyAt || 0);
    s.throttleT = Math.max(0, +o.throttleT || 0);
    s.offlineClaim = o.offlineClaim || null;
    s.ledger = o.ledger || [];
    s.lastSeen = o.lastSeen || 0;
    return s;
  }
  // Migrate the old pod game save: grant a starting stake, keep old save untouched.
  function migrateOldSave(oldJson) {
    try {
      var o = JSON.parse(oldJson);
      if (!o || typeof o !== "object") return null;
      var bonus = Math.min(5000, Math.floor((o.money || 0) * 0.25) + Math.floor((o.bestDepth || 0) * 2) + (o.wins || 0) * 1000);
      var s = newState(20270101);
      s.money = 60 + bonus;
      s.stats.migrated = bonus;
      if (bonus > 0) ledgerPush(s, bonus, "migration:old-mine-stake");
      return s;
    } catch (e) { return null; }
  }

  // Offline claim token + cooldown (multi-tab / rapid-reload idempotency).
  function offlineClaimDecision(lastSeen, existingClaim, now) {
    now = now || Date.now();
    if (!lastSeen) return { grant: false, claim: existingClaim || null, blocked: false };
    if (existingClaim && existingClaim.for === lastSeen && now - (existingClaim.at || 0) < 60000)
      return { grant: false, claim: existingClaim, blocked: true };
    return { grant: true, blocked: false,
      claim: { for: lastSeen, token: "c" + now + "-" + Math.floor(Math.random() * 1e9), at: now, cooldownUntil: now + 60000 } };
  }
  var api = {
    SAVE_KEY: SAVE_KEY, OLD_SAVE_KEY: OLD_SAVE_KEY, MARKER: MARKER, WORLD: WORLD,
    ORES: ORES, ORE_IDS: ORE_IDS, FLOORS: FLOORS, ZONES: ZONES, LADDERS: LADDERS,
    ROLES: ROLES, ROLE_IDS: ROLE_IDS, UPGRADES: UPGRADES, BUILDS: BUILDS, ADDONS: ADDONS,
    MISSIONS: MISSIONS, CART_X: CART_X, SELL_X: SELL_X, ANVIL_X: ANVIL_X,
    CRUSHER_X: CRUSHER_X, SMELTER_X: SMELTER_X, BUNK_X: BUNK_X,
    CRUSH_MULT: CRUSH_MULT, INGOT_MULT: INGOT_MULT, OFFLINE_EFF: OFFLINE_EFF,
    PRICE_MULT_CAP: PRICE_MULT_CAP, CLAIM_TTL: CLAIM_TTL, RAMP_SEC: RAMP_SEC,
    emergencySell: emergencySell, bailoutStatus: bailoutStatus, BAILOUT_COOLDOWN: BAILOUT_COOLDOWN,
    UNSTAFFED_RATE: UNSTAFFED_RATE, operatorPaybackMin: operatorPaybackMin,
    workerEfficiency: workerEfficiency, sweepClaims: sweepClaims,
    offlineClaimDecision: offlineClaimDecision,
    newState: newState, derived: derived, tick: tick, doAction: doAction,
    contextAction: contextAction, tutorialHint: tutorialHint,
    buyUpgrade: buyUpgrade, build: build, buyAddon: buyAddon, hire: hire,
    upgradeCost: upgradeCost, hireCost: hireCost, addonCost: addonCost,
    wagePerMin: wagePerMin, sellStock: sellStock, sendCart: sendCart, callLift: callLift,
    machineStatus: machineStatus, workerStatus: workerStatus, zoneUnlocked: zoneUnlocked,
    bagCount: bagCount, bagValue: bagValue, emptyBag: emptyBag, floorById: floorById,
    findPath: findPath, canReach: canReach, gasAt: gasAt, missionMetric: missionMetric,
    offlineBreakdown: offlineBreakdown, serialize: serialize, deserialize: deserialize,
    isValidSave: isValidSave, migrateOldSave: migrateOldSave, discoverNear: discoverNear
  };
  global.MotherlodeEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
