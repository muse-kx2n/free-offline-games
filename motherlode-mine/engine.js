/* Motherlode Mine — Deep Mining World (Build 02, AI Council)
   Pure simulation engine: no DOM. Rendering/input live in game.js.
   Marker: deep-mining-world-1
   World: side-view vertical mine. Surface camp + 4 depth zones (Abyssal Vault added; old saves migrate, never wiped).
   Roles: miner / hauler / operator (WK-03 WorkerRole definitions). */
(function (global) {
  "use strict";

  var SAVE_KEY = "motherlode-world-save-v1";
  var OLD_SAVE_KEY = "motherlode-save-v1"; // previous pod game; migrated, never deleted
  var MARKER = "deep-mining-world-1";
  var SCHEMA = 1;

  var WORLD = { w: 2600, h: 3180, surfaceY: 260, shaftX: 420 };

  var ORES = {
    coal:      { name: "Coal",      price: 6,   hardness: 1.0, color: "#3a3f4a", glow: "#8b93a7", pickTier: 0, weight: 1.0 },
    iron:      { name: "Iron",      price: 14,  hardness: 1.5, color: "#9a5a3c", glow: "#d98d5f", pickTier: 0, weight: 1.6 },
    copper:    { name: "Copper",    price: 26,  hardness: 2.0, color: "#b87333", glow: "#4fd8c4", pickTier: 1, weight: 1.8 },
    gold:      { name: "Gold",      price: 90,  hardness: 2.6, color: "#d4a017", glow: "#ffd94d", pickTier: 2, weight: 2.6 },
    starmetal: { name: "Starmetal", price: 260, hardness: 3.4, color: "#7a5fd0", glow: "#c9a7ff", pickTier: 3, weight: 2.2 },
    platinum:  { name: "Platinum",  price: 380, hardness: 4.0, color: "#c8d4e2", glow: "#eef6ff", pickTier: 3, weight: 3.0 },
    moonstone: { name: "Moonstone", price: 560, hardness: 4.6, color: "#9fd8e8", glow: "#d8fbff", pickTier: 3, weight: 1.2 },
    voidcrystal:{ name: "Void Crystal", price: 950, hardness: 5.4, color: "#3b145e", glow: "#e879ff", pickTier: 4, weight: 0.8 }
  };
  var ORE_IDS = Object.keys(ORES);
  // Grok Audit 01 retune: processing was too profitable (x3.2 stacking contracts).
  var CRUSH_MULT = 1.25;  // crushed ore value vs raw
  var INGOT_MULT = 1.7;   // ingot value vs raw (smelter eats crushed); processed net/min <=1.8x raw
  var ASSAYED_MULT = 1.5; // assayer: raw precious ore -> certified (parallel branch)
  var REFINED_MULT = 1.8; // refinery: ingots -> refined; HARD ceiling for any processed tier
  var CUT_MULT = 1.8;     // gem cutter: crushed gems -> cut gems; same ceiling, never stacks
  var PROCESSED_MULT_CAP = 1.8;
  var GEM_ORES = ["starmetal", "moonstone", "voidcrystal"];
  var MAGNET_R = 155;     // proximity auto-collect radius (pickups/piles only)
  var COLLECT_RATE = 18;  // pile units/sec magnetised into the pack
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
    { id: "z3b", zone: 3, y: 2180, x0: 240, x1: 2350, name: "The Golden Dark · Heart" },
    { id: "z4a", zone: 4, y: 2560, x0: 240, x1: 2480, name: "The Abyssal Vault" },
    { id: "z4b", zone: 4, y: 2820, x0: 240, x1: 2350, name: "The Abyssal Vault · Deep" }
  ];
  var ZONES = [
    { id: 0, name: "Surface Camp", depth: 0 },
    { id: 1, name: "Shallow Galleries", depth: 38 },
    { id: 2, name: "Copper Deep", depth: 102 },
    { id: 3, name: "The Golden Dark", depth: 166 },
    { id: 4, name: "The Abyssal Vault", depth: 238 }
  ];
  // Ladders connect floor pairs (within a zone, plus surface->z1). Deeper zones need the lift.
  var LADDERS = [
    { x: 700, a: "surface", b: "z1a" },
    { x: 1900, a: "z1a", b: "z1b" },
    { x: 2050, a: "z2a", b: "z2b" },
    { x: 2100, a: "z3a", b: "z3b" },
    { x: 2150, a: "z4a", b: "z4b" }
  ];
  var LIFT_STOPS = ["surface", "z1a", "z1b", "z2a", "z2b", "z3a", "z3b", "z4a", "z4b"];
  var CART_X = 560;          // cart station on every gallery floor
  var SELL_X = 1500, ANVIL_X = 1150, CRUSHER_X = 1750, SMELTER_X = 2050, BUNK_X = 900;
  var REFINERY_X = 660, BOARD_X = 1020, ASSAYER_X = 1320, GEMCUTTER_X = 2380;
  // Machine catalogue: capacity = ore-yard cap on each output bag; opex $/sec
  // while running; every output tier is a single multiplier vs RAW (no stacking).
  var MACHINES = {
    crusher:   { name: "Crusher",    icon: "🪨", x: CRUSHER_X,   rate: 0.55, opex: 0.25, mult: CRUSH_MULT,   input: "stockpile", output: "crushed" },
    assayer:   { name: "Assayer",    icon: "🔍", x: ASSAYER_X,   rate: 0.30, opex: 0.40, mult: ASSAYED_MULT, input: "stockpile", output: "assayed", preciousOnly: true },
    smelter:   { name: "Smelter",    icon: "🔥", x: SMELTER_X,   rate: 0.34, opex: 0.50, mult: INGOT_MULT,   input: "crushed",   output: "ingots" },
    refinery:  { name: "Refinery",   icon: "✨", x: REFINERY_X,  rate: 0.22, opex: 0.80, mult: REFINED_MULT, input: "ingots",    output: "refined", bestFirst: true },
    gemcutter: { name: "Gem Cutter", icon: "💎", x: GEMCUTTER_X, rate: 0.18, opex: 0.60, mult: CUT_MULT,     input: "crushed",   output: "cutgems", gemsOnly: true, bestFirst: true }
  };
  var MACHINE_IDS = Object.keys(MACHINES);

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
    assayer:  { name: "Assayer",       icon: "🔍", cost: 6500,  desc: "Certifies raw precious ore (gold+) in parallel ×1.5. 0.30/s, $0.40/s running." },
    refinery: { name: "Refinery",      icon: "✨", cost: 9500,  desc: "Ingots → refined ×1.8 raw (the processed ceiling). Best ingots first. 0.22/s, $0.80/s." },
    gemcutter:{ name: "Gem Cutter",    icon: "💎", cost: 16000, desc: "Crushed starmetal/moonstone/void → cut gems ×1.8 raw. 0.18/s, $0.60/s." },
    lift2:    { name: "Lift to Copper Deep", icon: "🛗", cost: 2500, desc: "Unlocks depth zone 2: copper, gold traces, gas." },
    lift3:    { name: "Lift to the Golden Dark", icon: "🌌", cost: 12000, desc: "Unlocks depth zone 3: gold + starmetal, heat, cave-ins." },
    lift4:    { name: "Lift to the Abyssal Vault", icon: "🕳️", cost: 38000, desc: "Requires the Golden Dark lift. Unlocks zone 4: platinum, moonstone, void crystal, void vents." },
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
    { id: "m12", name: "Motherlode Restored", text: "Earn $150,000 total",         metric: "earned",      target: 150000, reward: 15000 },
    { id: "m13", name: "The Abyssal Vault",   text: "Reach depth zone 4",          metric: "zone4",       target: 1,    reward: 8000 },
    { id: "m14", name: "Void Crystal",        text: "Mine 3 void crystal",         metric: "voidcrystal", target: 3,    reward: 12000 }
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
      3: [["gold", 0.45], ["copper", 0.3], ["starmetal", 0.25]],
      4: [["platinum", 0.38], ["moonstone", 0.30], ["starmetal", 0.15], ["voidcrystal", 0.17]]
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
      nodes: genNodes(seed), piles: [], pileSeq: 0, pickups: [], pickupSeq: 0,
      carts: carts,
      lift: { y: WORLD.surfaceY, targetY: WORLD.surfaceY, moving: false, riders: [] },
      stockpile: emptyBag(), crushed: emptyBag(), ingots: emptyBag(),
      assayed: emptyBag(), refined: emptyBag(), cutgems: emptyBag(),
      upgrades: { pick: 0, backpack: 0, boots: 0, lamp: 0, cart: 0, bunk: 0, store: 0 },
      builds: { crusher: false, smelter: false, assayer: false, refinery: false, gemcutter: false, lift2: false, lift3: false, lift4: false, conveyor: false, assay: false },
      addons: { contracts: 0, goldenpick: 0, festival: 0 },
      workers: [], workerSeq: 0,
      machines: { crusher: { progress: 0, stall: "not-built" }, smelter: { progress: 0, stall: "not-built" },
                  assayer: { progress: 0, stall: "not-built" }, refinery: { progress: 0, stall: "not-built" },
                  gemcutter: { progress: 0, stall: "not-built" } },
      mission: 0, claimedMissions: [],
      stats: { minedByHand: 0, minedTotal: 0, soldUnits: 0, ingotsMade: 0, veinsFound: 0,
               starmetal: 0, zone3Reached: 0, cartsSent: 0, migrated: 0, rubble: 0,
               collected: 0, zone4Reached: 0, voidcrystal: 0, assayedMade: 0, refinedMade: 0, cutMade: 0 },
      settings: { sfx: 0.8, amb: 0.5, shake: true, muted: false },
      sellMode: "best", resting: false, hazardT: 14, cavein: null, lastSeen: 0,
      bailoutDebt: 0, bailoutReadyAt: 0, throttleT: 0, offlineClaim: null, collectMsgT: 0
    };
  }

  function bagWeight(b) {
    var w = 0; ORE_IDS.forEach(function (id) { w += (b[id] || 0) * (ORES[id].weight || 1); });
    return Math.round(w * 10) / 10;
  }
  function derived(s) {
    var u = s.upgrades;
    var weightKg = bagWeight(s.player.bag);
    var bagCap0 = 10 + u.backpack * 8;
    var speedMult = 1 - 0.25 * clamp(weightKg / (bagCap0 * 2.4), 0, 1); // full heavy pack: -25%
    return {
      weightKg: weightKg, speedMult: speedMult,
      effectiveSpeed: (175 + u.boots * 22) * speedMult,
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
      crusherRate: MACHINES.crusher.rate, smelterRate: MACHINES.smelter.rate,
      assayerRate: MACHINES.assayer.rate, refineryRate: MACHINES.refinery.rate, gemcutterRate: MACHINES.gemcutter.rate,
      crusherOpex: MACHINES.crusher.opex, smelterOpex: MACHINES.smelter.opex,
      assayerOpex: MACHINES.assayer.opex, refineryOpex: MACHINES.refinery.opex, gemcutterOpex: MACHINES.gemcutter.opex,
      processedMultCap: PROCESSED_MULT_CAP
    };
  }
  function zoneUnlocked(s, zone) {
    if (zone <= 1) return true;
    if (zone === 2) return !!s.builds.lift2;
    if (zone === 3) return !!s.builds.lift3;
    return !!s.builds.lift4;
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
    if (!d || s.builds[key]) return false;
    if (key === "lift4" && !s.builds.lift3) return false; // shaft extends in order
    if (!spend(s, d.cost, "build:" + key)) return false;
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
  // Tolerate pre-expansion states/saves: fill new fields, never wipe anything.
  function ensureState(s) {
    if (!s.pickups) s.pickups = [];
    if (typeof s.pickupSeq !== "number") s.pickupSeq = s.pickups.length;
    ["assayed", "refined", "cutgems"].forEach(function (k) { if (!s[k]) s[k] = emptyBag(); });
    if (!s.machines) s.machines = {};
    MACHINE_IDS.forEach(function (id) {
      if (!s.machines[id]) s.machines[id] = { progress: 0, stall: "not-built" };
    });
    return s;
  }
  // Move up to maxUnits matching filter(oreId); bestFirst = priciest ore first.
  function transferFiltered(src, dst, maxUnits, filter, bestFirst) {
    var ids = ORE_IDS.filter(function (id) { return !filter || filter(id); });
    if (bestFirst) ids.sort(function (a, b) { return ORES[b].price - ORES[a].price; });
    var moved = 0, byOre = {};
    for (var i = 0; i < ids.length && moved < maxUnits; i++) {
      var id = ids[i], take = Math.min(src[id] || 0, maxUnits - moved);
      if (take > 0) { src[id] -= take; dst[id] = (dst[id] || 0) + take; moved += take; byOre[id] = take; }
    }
    return { moved: moved, byOre: byOre };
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
  /* Physical ore chunks: bounce, settle, then magnet-pop into the pack when
     the avatar walks near. Conservation: a chunk is exactly 1 unit, counted
     in s.pickups until the moment it lands in the backpack. */
  function spawnPickups(s, ore, n, x, floor) {
    ensureState(s);
    var fy = floorById(floor).y, made = [];
    for (var i = 0; i < n; i++) {
      var seq = ++s.pickupSeq;
      var pk = { id: seq, ore: ore, floor: floor,
        x: x + ((seq * 37) % 41) - 20, y: fy - 46 - (seq % 3) * 8,
        vx: (((seq * 53) % 121) - 60), vy: -120 - ((seq * 29) % 90),
        rot: (seq % 628) / 100, vr: (((seq * 17) % 200) - 100) / 40, settled: false, t: 0 };
      s.pickups.push(pk); made.push(pk);
    }
    if (s.pickups.length > 240) { // overflow settles into a pile, never vanishes
      var spill = s.pickups.splice(0, s.pickups.length - 240), bag = emptyBag();
      spill.forEach(function (pk) { bag[pk.ore]++; });
      dropPile(s, spill[0].x, spill[0].floor, bag);
    }
    return made;
  }
  function tickPickups(s, dt, events) {
    ensureState(s);
    var p = s.player, d = derived(s);
    s.collectMsgT = Math.max(0, (s.collectMsgT || 0) - dt);
    var space = function () { return d.bagCap - bagCount(p.bag); };
    // --- piles: walk near = magnet-collect (best ore first, satisfying rate)
    s.collectAcc = Math.min(4, (s.collectAcc || 0) + COLLECT_RATE * dt);
    var budget = Math.floor(s.collectAcc);
    if (budget > 0 && space() > 0 && !p.onLift) {
      var near = s.piles.filter(function (pl) {
        return pl.floor === p.floor && Math.abs(pl.x - p.x) <= MAGNET_R && bagCount(pl.bag) > 0;
      }).sort(function (a, b) { return Math.abs(a.x - p.x) - Math.abs(b.x - p.x); });
      for (var i = 0; i < near.length && budget > 0 && space() > 0; i++) {
        var take = Math.min(budget, space());
        var res = transferFiltered(near[i].bag, p.bag, take, null, true);
        if (res.moved > 0) {
          budget -= res.moved; s.collectAcc -= res.moved;
          s.stats.collected = (s.stats.collected || 0) + res.moved;
          if (events) Object.keys(res.byOre).forEach(function (ore) {
            events.push({ type: "collect", ore: ore, n: res.byOre[ore], x: near[i].x, floor: p.floor,
                          weightKg: bagWeight(p.bag) });
          });
        }
      }
      s.piles = s.piles.filter(function (pl) { return bagCount(pl.bag) > 0; });
    }
    // --- chunks: gravity, bounce/settle, magnet flight, pop-collect
    var kept = [];
    for (var j = 0; j < s.pickups.length; j++) {
      var pk = s.pickups[j], groundY = floorById(pk.floor).y - 9;
      pk.t += dt;
      var dx = p.x - pk.x, dy = (p.y - 38) - pk.y;
      var distP = Math.sqrt(dx * dx + dy * dy);
      var magnet = pk.floor === p.floor && !p.onLift && distP <= MAGNET_R + 25 && space() > 0;
      if (magnet) {
        var pull = 1500 * dt;
        pk.vx += (dx / Math.max(1, distP)) * pull;
        pk.vy += (dy / Math.max(1, distP)) * pull;
        pk.vx *= 0.86; pk.vy *= 0.86; pk.settled = false;
        if (distP < 36) {
          p.bag[pk.ore]++; s.stats.collected = (s.stats.collected || 0) + 1;
          if (events) events.push({ type: "collect", ore: pk.ore, n: 1, x: pk.x, floor: pk.floor,
                                     chunk: true, weightKg: bagWeight(p.bag) });
          continue; // collected: unit now in backpack, chunk gone
        }
      } else if (!pk.settled) {
        pk.vy += 920 * dt;
      }
      pk.x += pk.vx * dt; pk.y += pk.vy * dt; pk.rot += pk.vr * dt;
      if (pk.y >= groundY) {
        pk.y = groundY;
        if (Math.abs(pk.vy) > 130) { pk.vy = -pk.vy * 0.42; pk.vx *= 0.72; pk.vr *= 0.6; }
        else { pk.vy = 0; pk.vx *= Math.max(0, 1 - 9 * dt); pk.vr *= Math.max(0, 1 - 9 * dt);
               if (Math.abs(pk.vx) < 6) { pk.vx = 0; pk.settled = true; } }
      }
      pk.x = clamp(pk.x, floorById(pk.floor).x0 + 16, floorById(pk.floor).x1 - 16);
      if (pk.settled && pk.t > 5) {
        // unclaimed chunks settle into a pile haulers can work (no unit loss)
        var pb = emptyBag(); pb[pk.ore] = 1; dropPile(s, pk.x, pk.floor, pb);
        continue;
      }
      kept.push(pk);
    }
    s.pickups = kept;
    // pack-full feedback (throttled) when standing on loot you cannot take
    if (space() <= 0 && s.collectMsgT <= 0 && !p.onLift) {
      var lootNear = s.piles.some(function (pl) { return pl.floor === p.floor && Math.abs(pl.x - p.x) <= MAGNET_R; }) ||
        s.pickups.some(function (pk2) { return pk2.floor === p.floor && Math.abs(pk2.x - p.x) <= MAGNET_R; });
      if (lootNear) { s.collectMsgT = 4; if (events) events.push({ type: "bag-full" }); }
    }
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
      if (node.ore === "voidcrystal") s.stats.voidcrystal = (s.stats.voidcrystal || 0) + 1;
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
  var SELL_TIERS = [
    ["refined", REFINED_MULT], ["cutgems", CUT_MULT], ["ingots", INGOT_MULT],
    ["assayed", ASSAYED_MULT], ["crushed", CRUSH_MULT], ["stockpile", 1]
  ];
  function sellStock(s, which, events) {
    ensureState(s);
    var y = WORLD.surfaceY;
    var tier = { raw: "stockpile", crushed: "crushed", ingots: "ingots",
                 assayed: "assayed", refined: "refined", cutgems: "cutgems" }[which];
    if (tier) {
      var mult = SELL_TIERS.filter(function (t) { return t[0] === tier; })[0][1];
      return sellBag(s, s[tier], mult, events, SELL_X, y, "sale:" + tier);
    }
    // premium: only the top tiers; best: everything sellable, priciest first.
    // sellBag zeroes the bag before paying, so a repeat call pays 0 (no dupes).
    var total = 0;
    SELL_TIERS.forEach(function (t) {
      if (which === "premium" && t[1] < ASSAYED_MULT) return;
      total += sellBag(s, s[t[0]], t[1], events, SELL_X, y, "sale:" + t[0]);
    });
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
  function machineInputCount(s, id) {
    var m = MACHINES[id], bag = s[m.input];
    if (m.gemsOnly) return GEM_ORES.reduce(function (a, o) { return a + (bag[o] || 0); }, 0);
    if (m.preciousOnly) return ORE_IDS.reduce(function (a, o) {
      return a + (ORES[o].price >= 90 ? (bag[o] || 0) : 0); }, 0);
    return bagCount(bag);
  }
  function machineStatus(s) {
    ensureState(s);
    var staffed = operatorStaffed(s), d = derived(s), out = { staffed: staffed };
    MACHINE_IDS.forEach(function (id) {
      var m = MACHINES[id];
      if (!s.builds[id]) out[id] = "not-built";
      else if (s.resting) out[id] = "paused-no-funds";
      else if (machineInputCount(s, id) <= 0) out[id] = "no-input";
      else if (bagCount(s[m.output]) >= d.storeCap) out[id] = "output-full";
      else out[id] = staffed ? "running" : "running-slow";
    });
    return out;
  }
  function tickMachines(s, dt, events) {
    ensureState(s);
    var d = derived(s), status = machineStatus(s);
    var rateMult = UNSTAFFED_RATE + (1 - UNSTAFFED_RATE) * staffFactor(s);
    // Order matters: gem cutter claims crushed gems before the smelter;
    // crusher (cheap ore first) leaves precious raw for the assayer.
    ["crusher", "gemcutter", "smelter", "assayer", "refinery"].forEach(function (id) {
      var m = MACHINES[id], machine = s.machines[id];
      machine.stall = status[id];
      if (machine.stall !== "running" && machine.stall !== "running-slow") { machine.progress = 0; return; }
      if (s.money < m.opex * dt) { machine.stall = "paused-no-funds"; return; }
      s.money -= m.opex * dt;
      machine.progress += m.rate * rateMult * dt;
      var filter = m.gemsOnly ? function (o) { return GEM_ORES.indexOf(o) >= 0; }
                 : m.preciousOnly ? function (o) { return ORES[o].price >= 90; } : null;
      while (machine.progress >= 1) {
        machine.progress -= 1;
        if (bagCount(s[m.output]) >= d.storeCap) { machine.progress = 0; machine.stall = "output-full"; break; }
        var res = transferFiltered(s[m.input], s[m.output], 1, filter, !!m.bestFirst);
        if (res.moved === 0) { machine.progress = 0; break; }
        if (id === "smelter") {
          s.stats.ingotsMade++;
          if (events && s.stats.ingotsMade % 5 === 0) events.push({ type: "ingot", x: SMELTER_X, y: WORLD.surfaceY });
        } else if (id === "refinery") {
          s.stats.refinedMade = (s.stats.refinedMade || 0) + 1;
          if (events && s.stats.refinedMade % 5 === 0) events.push({ type: "refined", x: REFINERY_X, y: WORLD.surfaceY });
        } else if (id === "gemcutter") {
          s.stats.cutMade = (s.stats.cutMade || 0) + 1;
          if (events) events.push({ type: "cutgem", ore: Object.keys(res.byOre)[0], x: GEMCUTTER_X, y: WORLD.surfaceY });
        } else if (id === "assayer") {
          s.stats.assayedMade = (s.stats.assayedMade || 0) + 1;
        }
      }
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
    ensureState(s);
    proceeds += sellBag(s, s.refined, REFINED_MULT, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.cutgems, CUT_MULT, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.ingots, INGOT_MULT, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.assayed, ASSAYED_MULT, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.crushed, CRUSH_MULT, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    proceeds += sellBag(s, s.stockpile, 1, events, SELL_X, WORLD.surfaceY, "emergency-sale");
    s.piles.slice().forEach(function (p) { proceeds += sellBag(s, p.bag, 1, events, SELL_X, WORLD.surfaceY, "emergency-sale"); });
    s.piles = s.piles.filter(function (p) { return bagCount(p.bag) > 0; });
    var pickupBag = emptyBag();
    (s.pickups || []).forEach(function (pk) { pickupBag[pk.ore]++; });
    s.pickups = [];
    proceeds += sellBag(s, pickupBag, 1, events, SELL_X, WORLD.surfaceY, "emergency-sale");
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
    var built = MACHINE_IDS.filter(function (id) { return s.builds[id]; });
    var targetX = built.length
      ? built.reduce(function (a, id) { return a + MACHINES[id].x; }, 0) / built.length : CRUSHER_X;
    if (!built.length) {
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
  function nearestCrew(s) {
    var p = s.player, best = null, bestD = 95;
    s.workers.forEach(function (w) {
      if (w.floor !== p.floor) return;
      var d = Math.abs(w.x - p.x);
      if (d < bestD) { bestD = d; best = w; }
    });
    return best;
  }
  function contextAction(s) {
    ensureState(s);
    var p = s.player, d = derived(s);
    if (p.onLift) return { id: "lift", label: "\uD83D\uDED7 RIDE" };
    if (p.floor === "surface") {
      // One-tap prompt = nearest station; walking near never auto-sells/runs
      // anything (auto-collect is for dropped pickups/piles only).
      var cands = [
        { id: "sell", label: "\uD83D\uDCB0 SELL", x: SELL_X, r: 130 },
        { id: "board", label: "\uD83D\uDCCB BOARD", x: BOARD_X, r: 85 },
        { id: "lift-call", label: "\uD83D\uDED7 LIFT", x: WORLD.shaftX, r: 90 }
      ];
      if (p.pickWear > 0) cands.push({ id: "repair", label: "\uD83D\uDD28 REPAIR", x: ANVIL_X, r: 110 });
      MACHINE_IDS.forEach(function (id) {
        cands.push({ id: "machine", machine: id,
                     label: MACHINES[id].icon + " " + MACHINES[id].name.toUpperCase(),
                     x: MACHINES[id].x, r: 105 });
      });
      var best = null, bestD = Infinity;
      cands.forEach(function (c) {
        var dist = Math.abs(p.x - c.x);
        if (dist < c.r && dist < bestD) { bestD = dist; best = c; }
      });
      if (best) return best;
      var crew = nearestCrew(s);
      if (crew) return { id: "crew", label: "\uD83D\uDC4B " + crew.name.toUpperCase(), worker: crew };
      return { id: "none", label: "\uD83E\uDDED EXPLORE" };
    }
    var cart = s.carts[p.floor];
    if (cart && cart.state === "loading" && Math.abs(p.x - CART_X) < 130) {
      if (bagCount(p.bag) > 0) return { id: "deposit", label: "\uD83D\uDED2 LOAD CART" };
      if (bagCount(cart.cargo) > 0) return { id: "send-cart", label: "\uD83D\uDE80 SEND CART" };
    }
    if (Math.abs(p.x - WORLD.shaftX) < 90 && zoneUnlocked(s, floorById(p.floor).zone)) return { id: "lift-call", label: "\uD83D\uDED7 LIFT" };
    var node = nearestNode(s, p.x, p.floor, 95, {});
    if (node) {
      if (ORES[node.ore].pickTier > d.pickTier) return { id: "too-hard", label: "\uD83E\uDEA8 TOO HARD", node: node };
      return { id: "mine", label: "\u26CF\uFE0F MINE", node: node };
    }
    var crew2 = nearestCrew(s);
    if (crew2) return { id: "crew", label: "\uD83D\uDC4B " + crew2.name.toUpperCase(), worker: crew2 };
    return { id: "prospect", label: "\uD83D\uDD0D PROSPECT" };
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
        // overflow pops out as physical chunks that bounce/settle by your feet
        spawnPickups(s, act.node.ore, got - kept, p.x + 40 * p.face, p.floor);
        if (events) events.push({ type: "bag-full" });
      }
      if (events) events.push({ type: "strike", ore: act.node.ore, x: act.node.x, floor: p.floor,
                                 worn: worn, rich: ORES[act.node.ore].price >= 260, got: got });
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
    } else if (act.id === "machine") {
      var ms = machineStatus(s);
      if (events) events.push({ type: "machine", machine: act.machine, stall: ms[act.machine],
                                 built: !!s.builds[act.machine], x: MACHINES[act.machine].x, y: WORLD.surfaceY });
    } else if (act.id === "board") {
      if (events) events.push({ type: "board", x: BOARD_X, y: WORLD.surfaceY });
    } else if (act.id === "crew" && act.worker) {
      if (events) events.push({ type: "crew-talk", name: act.worker.name, role: act.worker.role,
                                 status: workerStatus(act.worker), x: act.worker.x, floor: act.worker.floor });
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
      p.y += my * d.climbSpeed * (0.8 + 0.2 * d.speedMult) * dt;
      p.y = clamp(p.y, Math.min(top.y, bot.y), Math.max(top.y, bot.y));
      if (p.y <= Math.min(top.y, bot.y) + 2 && my <= 0) { p.floor = top.y < bot.y ? top.id : bot.id; p.y = floorById(p.floor).y; p.climb = null; }
      else if (p.y >= Math.max(top.y, bot.y) - 2 && my >= 0) { p.floor = top.y > bot.y ? top.id : bot.id; p.y = floorById(p.floor).y; p.climb = null; }
      if (Math.abs(mx) > 0.6) p.climb = null;
      return;
    }

    var zoneHere = floorById(p.floor).zone;
    var gasSlow = (zoneHere >= 2 && gasAt(s, p.x, p.floor)) ? (zoneHere === 4 ? 0.6 : 0.55) : 1;
    if (mx !== 0) p.face = mx > 0 ? 1 : -1;
    p.x = clamp(p.x + mx * d.effectiveSpeed * gasSlow * dt, 70, WORLD.w - 70);
    // gravity to current floor
    var f2 = floorById(p.floor);
    p.x = clamp(p.x, f2.x0 + 10, f2.x1 - 10);
    p.y += (f2.y - p.y) * Math.min(1, dt * 14);
    if (Math.abs(p.y - f2.y) < 2) p.y = f2.y;
    // auto-discover veins you walk past
    discoverNear(s, p.x, p.floor, 170, events);
    if (floorById(p.floor).zone === 3) s.stats.zone3Reached = 1;
    if (floorById(p.floor).zone === 4) { s.stats.zone3Reached = 1; s.stats.zone4Reached = 1; }
  }
  function gasAt(s, x, floor) {
    // deterministic drifting pockets: gas in zone 2, void vents in zone 4
    var zone = floorById(floor).zone;
    if (zone !== 2 && zone !== 4) return false;
    var phase = Math.sin(s.time * (zone === 4 ? 0.07 : 0.05) + x * 0.004 + (zone === 4 ? 2.1 : 0));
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
          var floors = zoneUnlocked(s, 4) ? ["z3a", "z3b", "z4a", "z4b"] : ["z3a", "z3b"];
          var fl = floors[Math.floor(s.time) % floors.length];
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
      // rubble chunks contain a little treasure: hazard -> opportunity.
      // Walk near and they magnet-pop into your pack like any dropped ore.
      var ore = floorById(c.floor).zone === 4 ? "moonstone" : "gold";
      s.stats.rubble = (s.stats.rubble || 0) + 2;
      spawnPickups(s, ore, 2, c.x, c.floor);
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
      case "zone4": return s.stats.zone4Reached || 0;
      case "voidcrystal": return s.stats.voidcrystal || 0;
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
    if (s.stats.minedByHand < 5) {
      if (p.floor === "surface")
        return { text: "⛏️ Follow the arrow to the ladder down — walk to a sparkling vein and mining auto-starts", floor: "surface", x: LADDERS[0].x };
      var vein = nearestNode(s, p.x, p.floor, 100000, {});
      return { text: "⛏️ Walk to a sparkling vein — mining auto-starts, ore pops into your pack",
               floor: p.floor, x: vein ? vein.x : 900 };
    }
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
    if (!s.builds.lift3) return { text: "\uD83C\uDF0C The Golden Dark waits below \u2014 gold and starmetal", floor: "surface", x: WORLD.shaftX };
    if (!s.builds.lift4) return { text: "\uD83D\uDD73\uFE0F The Abyssal Vault: platinum, moonstone, void crystal \u2014 build the deep lift", floor: "surface", x: WORLD.shaftX };
    if (!s.stats.zone4Reached) return { text: "\uD83D\uDD73\uFE0F Ride the lift down to the Abyssal Vault (void vents slow you)", floor: "z4a", x: WORLD.shaftX };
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
    tickPickups(s, dt, events); // proximity auto-collect: pickups/piles only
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
    var processMult = Math.min(PROCESSED_MULT_CAP, Math.max(1,
      s.builds.refinery || s.builds.gemcutter ? REFINED_MULT : 1,
      s.builds.smelter ? INGOT_MULT : 1, s.builds.assayer ? ASSAYED_MULT : 1,
      s.builds.crusher ? CRUSH_MULT : 1));
    var opEff = 0;
    s.workers.forEach(function (w) { if (w.role === "operator") opEff = Math.max(opEff, workerEfficiency(w)); });
    var machineRate = (s.builds.crusher
      ? d.crusherRate * 60 * (UNSTAFFED_RATE + (1 - UNSTAFFED_RATE) * opEff)
      : (s.builds.assayer ? d.assayerRate * 60 * (UNSTAFFED_RATE + (1 - UNSTAFFED_RATE) * opEff) : Infinity));
    var unitsPerMin = Math.min(mineRate, haulRate, machineRate);
    var grossPerMin = unitsPerMin * bestPrice * processMult * d.priceMult;
    var wagesPerMin = wagePerMin(s);
    var opexPerMin = MACHINE_IDS.reduce(function (a, id) {
      return a + (s.builds[id] ? MACHINES[id].opex : 0); }, 0) * 60;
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
      assayed: s.assayed || emptyBag(), refined: s.refined || emptyBag(), cutgems: s.cutgems || emptyBag(),
      pickups: (s.pickups || []).slice(0, 240).map(function (pk) {
        return { ore: pk.ore, x: Math.round(pk.x), y: Math.round(pk.y), floor: pk.floor }; }),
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
      ledgerSeq: s.ledgerSeq || 0,
      settings: s.settings, sellMode: s.sellMode, ledger: s.ledger.slice(-30),
      lastSeen: Date.now()
    });
  }
  function cleanBag(b) {
    var out = emptyBag();
    if (b && typeof b === "object") ORE_IDS.forEach(function (id) {
      var v = b[id];
      out[id] = (typeof v === "number" && isFinite(v)) ? clamp(Math.floor(v), 0, 100000) : 0;
    });
    return out;
  }
  /* Save-integrity helpers: a schema-valid but type-corrupt save (hand-edited,
     half-migrated, import-garbled) must be REPAIRED field-by-field, never
     throw — a throw here kills boot before the backup save is even tried,
     and the player's money/ore in the good fields is lost with it. */
  function saveArr(v) { return Array.isArray(v) ? v : []; }
  function saveObj(v) { return (v && typeof v === "object" && !Array.isArray(v)) ? v : {}; }
  function saveNum(v, fallback) { return (typeof v === "number" && isFinite(v)) ? v : fallback; }
  function realFloor(id) {
    for (var i = 0; i < FLOORS.length; i++) if (FLOORS[i].id === id) return FLOORS[i];
    return null;
  }
  function isValidSave(json) {
    try {
      var o = JSON.parse(json);
      return !!(o && typeof o === "object" && o.schema === SCHEMA &&
                typeof o.money === "number" && isFinite(o.money) && o.upgrades && o.builds);
    } catch (e) { return false; }
  }
  function deserialize(json) {
    var o = saveObj(JSON.parse(json));
    var s = newState(saveNum(o.seed, 20270101) || 20270101);
    s.time = Math.max(0, saveNum(o.time, 0));
    s.dayT = clamp(saveNum(o.dayT, 0.32), 0, 1);
    s.money = Math.max(0, saveNum(o.money, 0));
    s.totalEarned = Math.max(0, saveNum(o.totalEarned, 0));
    if (o.player && typeof o.player === "object") {
      s.player.x = clamp(saveNum(o.player.x, 1000), 70, WORLD.w - 70);
      s.player.floor = realFloor(o.player.floor) ? o.player.floor : "surface";
      s.player.y = floorById(s.player.floor).y;
      s.player.bag = cleanBag(o.player.bag);
      s.player.pickWear = Math.max(0, saveNum(o.player.pickWear, 0));
    }
    s.stockpile = cleanBag(o.stockpile); s.crushed = cleanBag(o.crushed); s.ingots = cleanBag(o.ingots);
    s.assayed = cleanBag(o.assayed); s.refined = cleanBag(o.refined); s.cutgems = cleanBag(o.cutgems);
    saveArr(o.pickups).slice(0, 240).forEach(function (po) {
      if (!po || typeof po !== "object" || !ORES[po.ore] || !realFloor(po.floor)) return;
      s.pickups.push({ id: ++s.pickupSeq, ore: po.ore, floor: po.floor,
        x: clamp(saveNum(po.x, 1000), 70, WORLD.w - 70), y: floorById(po.floor).y - 9,
        vx: 0, vy: 0, rot: 0, vr: 0, settled: true, t: 0 });
    });
    Object.keys(s.upgrades).forEach(function (k) { s.upgrades[k] = clamp(Math.floor(saveNum(saveObj(o.upgrades)[k], 0)), 0, UPGRADES[k].max); });
    Object.keys(s.builds).forEach(function (k) { s.builds[k] = !!saveObj(o.builds)[k]; });
    if (!zoneUnlocked(s, floorById(s.player.floor).zone)) {
      s.player.floor = "surface"; s.player.y = WORLD.surfaceY;
    }
    Object.keys(s.addons).forEach(function (k) { s.addons[k] = clamp(Math.floor(saveNum(saveObj(o.addons)[k], 0)), 0, ADDONS[k].max); });
    saveArr(o.workers).slice(0, 40).forEach(function (wo) {
      if (!wo || typeof wo !== "object" || !ROLES[wo.role]) return;
      var w = mkWorker(s, wo.role);
      if (typeof wo.name === "string" && wo.name) w.name = wo.name.slice(0, 24);
      w.bag = cleanBag(wo.bag);
      w.age = Math.max(0, saveNum(wo.age, RAMP_SEC)); // pre-ramp saves: crew already trained
      s.workers.push(w);
    });
    saveArr(o.piles).slice(0, 120).forEach(function (po) {
      if (!po || typeof po !== "object" || !realFloor(po.floor)) return; // stranded-floor ore can never be collected
      var bag = cleanBag(po.bag);
      if (bagCount(bag) > 0) s.piles.push({ id: ++s.pileSeq,
        x: clamp(saveNum(po.x, 1000), 70, WORLD.w - 70), floor: po.floor, bag: bag, claimedBy: null });
    });
    saveArr(o.carts).forEach(function (co) {
      if (!co || typeof co !== "object") return;
      // own-property only: floor "__proto__" must not reach Object.prototype
      if (!Object.prototype.hasOwnProperty.call(s.carts, co.floor)) return;
      var cart = s.carts[co.floor];
      cart.cargo = cleanBag(co.cargo);
      var states = ["loading", "to-shaft", "rising", "waiting-space", "returning"];
      if (states.indexOf(co.state) >= 0) cart.state = co.state;
      cart.x = clamp(saveNum(co.x, CART_X), WORLD.shaftX, CART_X);
      cart.y = clamp(saveNum(co.y, floorById(co.floor).y), WORLD.surfaceY, floorById(co.floor).y);
      cart.convT = clamp(saveNum(co.convT, 0), 0, 1);
      if (cart.state === "loading") { cart.x = CART_X; cart.y = floorById(co.floor).y; }
    });
    saveArr(o.nodes).forEach(function (na) {
      if (!Array.isArray(na)) return;
      var n = (typeof na[0] === "number" && na[0] >= 0 && na[0] < s.nodes.length) ? s.nodes[na[0]] : null;
      if (n) { n.amount = clamp(saveNum(na[1], n.maxAmount), 0, n.maxAmount);
               n.discovered = !!na[2]; if (n.amount <= 0) n.respawnT = 240; }
    });
    s.stats.veinsFound = 0;
    var veins = {};
    s.nodes.forEach(function (n) { if (n.discovered) veins[n.vein] = true; });
    s.stats.veinsFound = Object.keys(veins).length;
    s.mission = clamp(Math.floor(saveNum(o.mission, 0)), 0, MISSIONS.length);
    s.claimedMissions = [];
    saveArr(o.claimedMissions).forEach(function (id) { // dedupe: a doubled id must not inflate the mission count
      if (s.claimedMissions.indexOf(id) < 0 &&
          MISSIONS.some(function (m) { return m.id === id; })) s.claimedMissions.push(id);
    });
    Object.keys(s.stats).forEach(function (k) {
      var v = saveObj(o.stats)[k];
      if (typeof v === "number" && isFinite(v)) s.stats[k] = v;
    });
    s.stats.veinsFound = Math.max(s.stats.veinsFound, Object.keys(veins).length);
    var set = saveObj(o.settings); // merge onto defaults, never adopt a corrupt settings blob wholesale
    s.settings = { sfx: clamp(saveNum(set.sfx, 0.8), 0, 1), amb: clamp(saveNum(set.amb, 0.5), 0, 1),
                   shake: set.shake !== false, muted: !!set.muted };
    s.sellMode = ["best", "premium", "raw", "crushed", "ingots"].indexOf(o.sellMode) >= 0 ? o.sellMode : "best";
    s.bailoutDebt = Math.max(0, saveNum(o.bailoutDebt, 0));
    s.bailoutReadyAt = Math.max(0, saveNum(o.bailoutReadyAt, 0));
    s.throttleT = Math.max(0, saveNum(o.throttleT, 0));
    s.offlineClaim = (o.offlineClaim && typeof o.offlineClaim === "object") ? o.offlineClaim : null;
    s.ledger = saveArr(o.ledger).filter(function (e) { return e && typeof e === "object"; }).slice(-30);
    s.ledgerSeq = Math.max(0, Math.floor(saveNum(o.ledgerSeq, 0)),
      s.ledger.reduce(function (a, e) { return Math.max(a, Math.floor(saveNum(e.seq, 0))); }, 0));
    s.lastSeen = Math.max(0, saveNum(o.lastSeen, 0));
    return s;
  }
  // Migrate the old pod game save: grant a starting stake, keep old save untouched.
  function migrateOldSave(oldJson) {
    try {
      var o = JSON.parse(oldJson);
      if (!o || typeof o !== "object") return null;
      var bonus = Math.max(0, Math.min(5000, Math.floor(Math.max(0, saveNum(o.money, 0)) * 0.25) +
                    Math.floor(Math.max(0, saveNum(o.bestDepth, 0)) * 2) +
                    Math.floor(Math.max(0, saveNum(o.wins, 0))) * 1000));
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
    REFINERY_X: REFINERY_X, ASSAYER_X: ASSAYER_X, GEMCUTTER_X: GEMCUTTER_X, BOARD_X: BOARD_X,
    MACHINES: MACHINES, MACHINE_IDS: MACHINE_IDS, GEM_ORES: GEM_ORES,
    MAGNET_R: MAGNET_R, COLLECT_RATE: COLLECT_RATE,
    CRUSH_MULT: CRUSH_MULT, INGOT_MULT: INGOT_MULT, ASSAYED_MULT: ASSAYED_MULT,
    REFINED_MULT: REFINED_MULT, CUT_MULT: CUT_MULT, PROCESSED_MULT_CAP: PROCESSED_MULT_CAP,
    OFFLINE_EFF: OFFLINE_EFF,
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
    bagCount: bagCount, bagValue: bagValue, bagWeight: bagWeight, emptyBag: emptyBag, floorById: floorById,
    spawnPickups: spawnPickups, tickPickups: tickPickups, ensureState: ensureState,
    findPath: findPath, canReach: canReach, gasAt: gasAt, missionMetric: missionMetric,
    offlineBreakdown: offlineBreakdown, serialize: serialize, deserialize: deserialize,
    isValidSave: isValidSave, migrateOldSave: migrateOldSave, discoverNear: discoverNear
  };
  global.MotherlodeEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
