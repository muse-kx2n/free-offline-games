/* Timber Empire — pure simulation engine (no DOM), node-testable.
   Gold Master hardening (AI Council Build 01): avatar walks a forest, chops
   trees, fills a backpack, sells at base, hires workers (wages!), builds
   sawmill/factory/huts/warehouse/truck depot, automates with conveyors.
   "Double Everything" scope is explicit: it doubles SALE PRICES only — never
   harvest yield, worker output, machine rate or truck rate — so revenue can
   never scale as multiplier-squared. All money moves via a reason ledger. */
(function (global) {
  "use strict";

  var WORLD = { w: 2600, h: 1900, baseX: 1300, baseY: 950, sellR: 150 };
  var SAVE_KEY = "timber-empire-save-v1"; // key unchanged; schema inside is v2, v1 saves migrate
  var WAGE_PER_MIN = 25;            // per worker, charged continuously
  var OPEX = { sawmill: 0.40, factory: 1.20, depot: 0.30, conveyor: 0.20 }; // $/sec per level while active
  var GOLD_MARKER = "timber-expansion-1"; // build marker for deploy verification
  // Grok Audit 01: hard caps + retunes so late-game surfaces cannot explode.
  var PRICE_MUL_CAP = 8;      // effective sale-price multiplier ceiling (UI shows raw vs capped)
  var OFFLINE_EFF = 0.18;     // offline net target <=25% of same-duration active net
  var CLAIM_TTL = 60;         // seconds a tree/pickup reservation may sit orphaned
  var RAMP_SEC = 180;         // new hires train 55% -> 100% efficiency over 3 minutes
  var BAILOUT_COOLDOWN = 1800; // Grok Re-Audit 02: one advance per 30 min of game clock

  var SPECIES = {
    pine:    { name: "Pine",    hp: 3,  logs: 3, value: 8,   regrow: 45,  zone: "Pinewood" },
    birch:   { name: "Birch",   hp: 4,  logs: 4, value: 13,  regrow: 60,  zone: "Birch Hollow" },
    oak:     { name: "Oak",     hp: 7,  logs: 6, value: 22,  regrow: 90,  zone: "Oakheart" },
    cedar:   { name: "Cedar",   hp: 11, logs: 8, value: 38,  regrow: 130, zone: "Cedar Ridge" },
    redwood: { name: "Redwood", hp: 18, logs: 12, value: 70, regrow: 190, zone: "Giant's Rest" },
    frost:   { name: "Frost Pine", hp: 14, logs: 10, value: 95, regrow: 160, zone: "Frostvein Grove", addon: "frost" },
    ember:   { name: "Emberwood",  hp: 22, logs: 14, value: 150, regrow: 220, zone: "Ember Grove", addon: "ember" }
  };

  // Build plots around the base. level 0 = not built.
  var BUILDINGS = {
    sawmill:   { name: "Sawmill", icon: "🪚", x: 1050, y: 780, max: 3, baseCost: 800, costMul: 2.8,
                 desc: "Workers stockpile logs here; cuts 1 log → 1 plank ($26). Running cost $0.40/s/level while cutting." },
    factory:   { name: "Factory", icon: "🏭", x: 1560, y: 770, max: 3, baseCost: 8000, costMul: 3.2,
                 desc: "Industrial line: plank value ×1.4 per level (max ×2.74), cutting +40%/level. Running cost $1.20/s/level. Needs Sawmill." },
    huts:      { name: "Worker Huts", icon: "🏠", x: 1030, y: 1120, max: 5, baseCost: 500, costMul: 2.1,
                 desc: "Each hut houses +2 workers." },
    warehouse: { name: "Warehouse", icon: "📦", x: 1570, y: 1130, max: 3, baseCost: 1500, costMul: 2.6,
                 desc: "+150 stockpile & plank storage, +10% sell prices per level (total price multiplier capped ×8)." },
    depot:     { name: "Truck Depot", icon: "🚚", x: 1300, y: 1240, max: 3, baseCost: 2500, costMul: 2.7,
                 desc: "Truck loads planks (30/level), drives to town, sells the load, returns. Watch it work!" },
    conveyor:  { name: "Conveyors", icon: "⚙️", x: 1300, y: 660, max: 3, baseCost: 4000, costMul: 2.7,
                 desc: "Automation: workers move & chop faster, dropped logs vacuum to you. $0.20/s/level." },
    ranch:     { name: "Ranch & Pens", icon: "🐄", x: 730, y: 950, max: 3, baseCost: 1200, costMul: 2.6,
                 desc: "Cows & chickens! Walk near them to auto-feed/collect milk, eggs & meat. Feed costs apply." },
    workshop:  { name: "Beam Workshop", icon: "🪑", x: 1870, y: 950, max: 3, baseCost: 6000, costMul: 3.0,
                 desc: "Sawmill products: turns planks into beams/furniture (value x1.35, inside processed cap). Needs Sawmill." }
  };

  var UPGRADES = {
    axe:      { name: "Axe", icon: "🪓", max: 8, baseCost: 120, costMul: 2.05, desc: "+1 chop damage per level. Fell oaks, cedars, redwoods." },
    backpack: { name: "Backpack", icon: "🎒", max: 8, baseCost: 100, costMul: 2.0, desc: "+8 log capacity per level. Fewer trips to base." },
    boots:    { name: "Boots", icon: "🥾", max: 6, baseCost: 80, costMul: 1.9, desc: "+12% walk speed per level." },
    tools:    { name: "Worker Tools", icon: "🔨", max: 6, baseCost: 400, costMul: 2.0, desc: "Workers chop +30% faster and carry +2 logs per level." },
    tractor:  { name: "Tractor", icon: "🚜", max: 3, baseCost: 3500, costMul: 3.0, desc: "Vehicle: heavy backpack slows you far less, log magnet radius grows." },
    double:   { name: "Double Everything", icon: "✖️2️⃣", max: 4, baseCost: 15000, costMul: 4.5,
                desc: "DOUBLE sale PRICES only (logs & planks). Harvest, workers & machines unchanged. Total effective price multiplier is HARD-CAPPED at ×8 (warehouse/festival included)." }
  };

  var ADDONS = {
    frost: { name: "❄️ Frostvein Grove", cost: 20000, desc: "Unlock the north-east grove of Frost Pines ($95/log)." },
    ember: { name: "🔥 Ember Grove", cost: 80000, desc: "Unlock the south-east Emberwood grove ($150/log)." },
    golden: { name: "✨ Golden Axe", cost: 40000, desc: "Cosmetic + flat +$3 bonus coins per chop (never multiplied)." },
    festival: { name: "🎪 Timber Festival", cost: 25000, desc: "Permanent +25% prices (total price multiplier capped ×8). The whole valley celebrates your empire." }
  };

  var QUESTS = [
    { id: "q1", title: "First Timber", text: "Chop 5 trees", metric: "trees", target: 5, reward: 60, say: "Finn: Every empire starts with one tree, boss." },
    { id: "q2", title: "Full Backpack", text: "Sell 30 logs at base", metric: "soldLogs", target: 30, reward: 120, say: "Finn: Sell, upgrade, repeat. That's the loop." },
    { id: "q3", title: "First Hire", text: "Hire 1 worker", metric: "workersHired", target: 1, reward: 200, say: "Finn: Now the forest works while you walk." },
    { id: "q4", title: "Raise the Sawmill", text: "Build the Sawmill", metric: "sawmill", target: 1, reward: 400, say: "Finn: Planks, boss. That's where money grows." },
    { id: "q5", title: "Crew of Five", text: "Have 5 workers", metric: "workers", target: 5, reward: 800, say: "Finn: A proper crew! Huts keep them housed." },
    { id: "q6", title: "Plank Baron", text: "Sell 200 planks", metric: "soldPlanks", target: 200, reward: 1500, say: "Finn: The town builds with YOUR timber now." },
    { id: "q7", title: "Factory Floor", text: "Build the Factory", metric: "factory", target: 1, reward: 3000, say: "Finn: Hear that hum? That's an empire." },
    { id: "q8", title: "Double Trouble", text: "Buy Double Everything once", metric: "double", target: 1, reward: 5000, say: "Finn: DOUBLE. Everything. Twice the empire." },
    { id: "q9", title: "Timber Tycoon", text: "Earn $100,000 lifetime", metric: "earned", target: 100000, reward: 10000, say: "Finn: From one axe to all this. Legendary." },
    { id: "q10", title: "Empire Eternal", text: "Earn $1,000,000 lifetime", metric: "earned", target: 1000000, reward: 50000, say: "Finn: They'll name the forest after you." },
    { id: "q11", title: "Ranch Life", text: "Collect 10 farm goods (walk near animals)", metric: "farmGoods", target: 10, reward: 1200, say: "Finn: Milk, eggs, meat — the forest feeds us too." },
    { id: "q12", title: "Contractor", text: "Complete 3 town contracts", metric: "contractsDone", target: 3, reward: 2500, say: "Finn: Town orders, delivered on time. Reputation!" },
    { id: "q13", title: "Beam Baron", text: "Sell 50 beams/furniture", metric: "soldBeams", target: 50, reward: 4000, say: "Finn: Furniture from our own planks. Craft!" }
  ];

  var SEASONS = [
    { id:"spring", name:"Spring", icon:"🌸", regrow:0.8, farm:1.15, price:1.0 },
    { id:"summer", name:"Summer", icon:"☀️", regrow:0.9, farm:1.0, price:1.05 },
    { id:"autumn", name:"Autumn", icon:"🍂", regrow:1.1, farm:0.9, price:1.1 },
    { id:"winter", name:"Winter", icon:"❄️", regrow:1.45, farm:0.65, price:1.15 }];
  var SEASON_SEC = 960; // 4 game-days per season
  var GOODS = { milk:{name:"Milk",icon:"🥛",value:18}, eggs:{name:"Eggs",icon:"🥚",value:7},
    meat:{name:"Meat",icon:"🥩",value:46}, beams:{name:"Beams/Furniture",icon:"🪑",value:52} };
  function seasonOf(s){ return SEASONS[Math.floor(((s&&s.clock)||0)/SEASON_SEC)%4]; }
  function genAnimals(seed){
    var rnd=mulberry((seed||20270101)+777), out=[];
    for(var i=0;i<10;i++) out.push({id:"deer"+i,kind:"deer",x:200+rnd()*2200,y:200+rnd()*1500,dir:1,state:"graze",t:rnd()*4,ready:0,phase:rnd()*9});
    return out;
  }
  function syncLivestock(s){
    if(!s.animals) s.animals=genAnimals();
    var wantCows=(s.buildings.ranch||0)*3, wantCh=(s.buildings.ranch||0)*4;
    var cows=s.animals.filter(function(a){return a.kind==="cow";}).length;
    var chs=s.animals.filter(function(a){return a.kind==="chicken";}).length;
    for(var i=cows;i<wantCows;i++) s.animals.push({id:"cow"+i,kind:"cow",x:640+(i%3)*80,y:900+Math.floor(i/3)*70,dir:1,state:"graze",t:i,ready:20+i*8,phase:i*1.7});
    for(var j=chs;j<wantCh;j++) s.animals.push({id:"ch"+j,kind:"chicken",x:600+(j%4)*55,y:1030+Math.floor(j/4)*45,dir:1,state:"peck",t:j,ready:8+j*4,phase:j*2.3});
  }
  function genContract(s,n){
    var pool=[["logs",20,10],["planks",15,26],["milk",6,18],["eggs",10,7],["meat",4,46],["beams",8,52]];
    var c=pool[(n*2+Math.floor((s.clock||0)/300))%pool.length];
    var qty=c[1]+(n%3)*5;
    return {id:"c"+n+"-"+Math.floor(s.clock||0),product:c[0],qty:qty,unit:c[2],
      reward:Math.round(qty*c[2]*1.45),expires:(s.clock||0)+900,done:false};
  }
  function ensureContracts(s){
    if(!Array.isArray(s.contracts)) s.contracts=[];
    s.contracts=s.contracts.filter(function(c){return !c.done && c.expires>(s.clock||0);});
    while(s.contracts.length<3) s.contracts.push(genContract(s,(s.contractSeq=(s.contractSeq||0)+1)));
  }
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

  function zoneSpecies(x, y) {
    // Frost NE, Ember SE (add-on groves), redwood far corners, cedar ring, oak, birch, pine near base
    if (x > 1950 && y < 620) return "frost";
    if (x > 1950 && y > 1280) return "ember";
    var d = dist(x, y, WORLD.baseX, WORLD.baseY);
    if (d > 1050) return "redwood";
    if (d > 800) return "cedar";
    if (d > 560) return "oak";
    if (d > 340) return "birch";
    return "pine";
  }

  function genTrees(seed) {
    var rnd = mulberry(seed || 20270101), trees = [], tries = 0;
    while (trees.length < 240 && tries < 6000) {
      tries++;
      var x = 70 + rnd() * (WORLD.w - 140), y = 70 + rnd() * (WORLD.h - 140);
      if (dist(x, y, WORLD.baseX, WORLD.baseY) < 300) continue; // clearing around base
      var ok = true;
      for (var i = 0; i < trees.length; i++) if (dist(x, y, trees[i].x, trees[i].y) < 62) { ok = false; break; }
      if (!ok) continue;
      var sp = zoneSpecies(x, y);
      trees.push({ id: trees.length, x: x, y: y, sp: sp, hp: SPECIES[sp].hp, maxHp: SPECIES[sp].hp,
                   state: "alive", timer: 0, scale: 0.85 + rnd() * 0.5, seed: rnd() * 1000, claimedBy: -1, claimedAt: 0 });
    }
    return trees;
  }

  function newState(seed) {
    return {
      v: 1, coins: 40, earned: 0, logs: 0, logValue: 0, stockpile: 0, stockpileValue: 0,
      planks: 0, plankValueTotal: 0, sellMode: "raw",
      player: { x: WORLD.baseX, y: WORLD.baseY + 90, dir: 1, moving: false, swing: 0, chopCd: 0 },
      trees: genTrees(seed), pickups: [], workers: [],
      buildings: { sawmill: 0, factory: 0, huts: 0, warehouse: 0, depot: 0, conveyor: 0, ranch: 0, workshop: 0 },
      upgrades: { axe: 0, backpack: 0, boots: 0, tools: 0, double: 0, tractor: 0 },
      addons: {}, quest: 0, claimedQuests: [], time: 0.32, // time of day 0..1 (morning)
      stats: { trees: 0, soldLogs: 0, soldPlanks: 0, workersHired: 0, chops: 0, farmGoods: 0, contractsDone: 0, soldBeams: 0, autoChops: 0 },
      goods: { milk:0, eggs:0, meat:0, beams:0 }, moveT: 0, autoTarget: -1, animals: genAnimals(seed), contracts: [], contractSeq: 0, talkCd: 0, prompt: null,
      truck: { state: "loading", cargo: 0, cargoValue: 0, t: 0, wait: 0 },
      ledger: [], wageAcc: 0, opexAcc: 0, workersPaused: false, machinesPaused: false,
      clock: 0, bailoutDebt: 0, bailoutReadyAt: 0, throttleT: 0, offlineClaim: null,
      settings: { sfx: 0.8, amb: 0.5, shake: true },
      lastSeen: 0, muted: false
    };
  }

  function derived(s) {
    var dbl = Math.pow(2, s.upgrades.double); // PRICE multiplier only (see header)
    var season = seasonOf(s);
    var rawPriceMul = dbl * (1 + s.buildings.warehouse * 0.10) * (s.addons.festival ? 1.25 : 1) * season.price;
    return {
      axeDmg: 1 + s.upgrades.axe,
      capacity: 10 + s.upgrades.backpack * 8,
      speed: 235 * (1 + s.upgrades.boots * 0.12) * (1 - 0.38 * Math.min(1,(s.logs||0)/Math.max(1,10+s.upgrades.backpack*8)) / (1+(s.upgrades.tractor||0))),
      season: season, weightFrac: Math.min(1,(s.logs||0)/Math.max(1,10+s.upgrades.backpack*8)),
      workerCap: 1 + s.buildings.huts * 2,
      workerCarry: 5 + s.upgrades.tools * 2,
      workerChopTime: 3.4 / (1 + s.upgrades.tools * 0.30) / (1 + s.buildings.conveyor * 0.20),
      workerSpeed: 165 * (1 + s.buildings.conveyor * 0.18),
      priceMul: Math.min(PRICE_MUL_CAP, rawPriceMul), priceMulRaw: rawPriceMul,
      priceMulCap: PRICE_MUL_CAP, priceMulCapped: rawPriceMul > PRICE_MUL_CAP,
      doubleMul: dbl,
      wagePerMin: s.workers.length * WAGE_PER_MIN,
      storageCap: 120 + s.buildings.warehouse * 150,
      sawRate: s.buildings.sawmill ? (0.55 * s.buildings.sawmill) * (1 + s.buildings.factory * 0.4) : 0, // logs/sec
      plankMul: Math.pow(1.4, s.buildings.factory),
      plankValue: 26 * Math.pow(1.4, s.buildings.factory),
      truckCapacity: 30 * s.buildings.depot,
      truckLoadRate: 2.0 * s.buildings.depot, // planks/sec onto the truck
      truckTripSec: 7,
      vacuumR: (s.buildings.conveyor ? 160 + s.buildings.conveyor * 90 : 120) + (s.upgrades.tractor||0)*60,
      autoR: 96, interactR: 120
    };
  }
  // Long-run truck throughput (planks/sec) incl. loading + round trip.
  function truckThroughput(s) {
    var d = derived(s);
    if (!s.buildings.depot) return 0;
    return d.truckCapacity / (d.truckCapacity / d.truckLoadRate + d.truckTripSec);
  }
  function machineStatus(s) {
    var d = derived(s), out = {};
    if (!s.buildings.sawmill) out.sawmill = "not-built";
    else if (s.machinesPaused) out.sawmill = "paused-no-funds";
    else if (s.planks >= d.storageCap) out.sawmill = "output-full";
    else if (s.stockpile <= 0) out.sawmill = "no-input";
    else out.sawmill = "running";
    if (!s.buildings.depot) out.depot = "not-built";
    else if (s.truck.state === "away") out.depot = "truck-away";
    else if (s.truck.cargo > 0) out.depot = "loading";
    else out.depot = s.planks > 0 ? "loading" : "waiting-planks";
    out.workers = s.workersPaused ? "paused-no-funds" : (s.workers.length ? "working" : "none");
    return out;
  }

  function upgradeCost(s, key) {
    var u = UPGRADES[key];
    return s.upgrades[key] >= u.max ? null : Math.round(u.baseCost * Math.pow(u.costMul, s.upgrades[key]));
  }
  function buildingCost(s, key) {
    var b = BUILDINGS[key];
    return s.buildings[key] >= b.max ? null : Math.round(b.baseCost * Math.pow(b.costMul, s.buildings[key]));
  }
  function workerCost(s) { return Math.round(400 * Math.pow(1.5, s.workers.length)); }

  function ledgerPush(s, delta, reason, txId) {
    if (!s.ledger) s.ledger = [];
    var r = reason || "misc";
    // recurring charges aggregate into one readable line instead of flooding
    if (r === "wages" || r === "opex") {
      for (var i = s.ledger.length - 1; i >= Math.max(0, s.ledger.length - 12); i--) {
        if (s.ledger[i].reason === r) {
          var entry = s.ledger.splice(i, 1)[0];
          entry.delta += Math.round(delta); s.ledger.push(entry); return;
        }
      }
    }
    var last = s.ledger[s.ledger.length - 1];
    if (!txId && last && last.reason === r && Math.sign(last.delta) === Math.sign(delta)) last.delta += Math.round(delta);
    else { var entry = { t: Math.round((s.time || 0) * 1000), delta: Math.round(delta), reason: r };
           if (txId) entry.id = txId; s.ledger.push(entry); }
    if (s.ledger.length > 60) s.ledger.splice(0, s.ledger.length - 60);
  }
  function spend(s, amount, reason) {
    if (s.coins < amount) return false;
    s.coins -= amount; ledgerPush(s, -amount, reason || "purchase"); return true;
  }
  function earn(s, amount, events, x, y, label, reason, txId) {
    amount = Math.round(amount);
    if (amount <= 0) return 0;
    s.earned += amount;
    // Bail-out advance is a loan, not free money: half of future earnings repay it.
    var repay = 0;
    if (s.bailoutDebt > 0 && reason !== "bailout-advance") {
      repay = Math.min(s.bailoutDebt, Math.floor(amount * 0.5));
      if (repay > 0) { s.bailoutDebt -= repay; ledgerPush(s, -repay, "bailout-repay"); }
    }
    s.coins += amount - repay; ledgerPush(s, amount, reason || "sale", txId);
    if (events) events.push({ type: "earn", amount: amount, x: x, y: y, label: label || ("+$" + amount) });
    return amount;
  }

  function buyUpgrade(s, key) {
    var c = upgradeCost(s, key);
    if (c === null || !spend(s, c, "upgrade:" + key)) return false;
    s.upgrades[key]++; return true;
  }
  function build(s, key) {
    if (key === "factory" && !s.buildings.sawmill) return false;
    if (key === "workshop" && !s.buildings.sawmill) return false;
    var c = buildingCost(s, key);
    if (c === null || !spend(s, c, "build:" + key)) return false;
    s.buildings[key]++; syncLivestock(s); return true;
  }
  function buyAddon(s, key) {
    if (s.addons[key] || !spend(s, ADDONS[key].cost, "addon:" + key)) return false;
    s.addons[key] = true; return true;
  }
  function hire(s) {
    var d = derived(s);
    if (s.workers.length >= d.workerCap) return false;
    if (!spend(s, workerCost(s), "hire")) return false;
    s.workers.push(mkWorker(s.workers.length));
    s.stats.workersHired++;
    return true;
  }

  function mkWorker(id) {
    return { id: id, x: WORLD.baseX + (id % 5 - 2) * 36, y: WORLD.baseY + 120,
      state: "seek", target: -1, carry: 0, carryValue: 0, chopT: 0, dir: 1, swing: 0,
      hue: (id * 47) % 360, stateT: 0, sampleT: 0, lastX: 0, lastY: 0, recoverT: 0, age: 0 };
  }
  var WORKER_LABEL = { seek: "🔎 finding tree", goto: "🚶 to tree", chop: "🪓 chopping",
    collect: "🪵 collecting logs", return: "🎒 hauling", recover: "🧭 repathing", rest: "💤 paused (no funds)" };
  // Dropped logs merge into a nearby pile instead of littering the forest.
  function dropPickup(s, x, y, logs, value) {
    for (var i = 0; i < s.pickups.length; i++) {
      var pk = s.pickups[i];
      if (dist(pk.x, pk.y, x, y) < 46) {
        pk.value = (pk.value * pk.logs + value * logs) / (pk.logs + logs);
        pk.logs += logs; return pk;
      }
    }
    var np = { x: x, y: y, logs: logs, value: value, claimedBy: -1, claimedAt: 0 };
    s.pickups.push(np); return np;
  }
  function workerStatus(w) { return WORKER_LABEL[w.state] || w.state; }
  // Hiring is no longer instant-full-power: 55% on day one, 100% after RAMP_SEC.
  function workerEfficiency(w) {
    var age = (w && typeof w.age === "number") ? w.age : RAMP_SEC;
    return 0.55 + 0.45 * clamp(age / RAMP_SEC, 0, 1);
  }
  // Orphaned reservations expire: a claim not refreshed within CLAIM_TTL frees
  // the tree/pile and clears the owner's stale target so another worker can take it.
  function sweepClaims(s) {
    var freed = 0;
    s.trees.forEach(function (t) {
      if (t.claimedBy >= 0 && (s.clock || 0) - (t.claimedAt || 0) > CLAIM_TTL) {
        var owner = s.workers[t.claimedBy];
        if (owner && owner.target === t.id && owner.state !== "chop") { owner.target = -1; if (owner.state === "goto") setWorkerState(owner, "seek"); }
        t.claimedBy = -1; freed++;
      }
    });
    s.pickups.forEach(function (pk) {
      if (pk.claimedBy >= 0 && (s.clock || 0) - (pk.claimedAt || 0) > CLAIM_TTL) {
        var owner = s.workers[pk.claimedBy];
        if (owner && owner.pickup === pk) { owner.pickup = null; if (owner.state === "collect") setWorkerState(owner, "seek"); }
        pk.claimedBy = -1; freed++;
      }
    });
    return freed;
  }
  // Grok Re-Audit 02 anti-farm: a single outstanding bail-out debt, a
  // 1800s game-clock cooldown persisted in the save, and an advance capped
  // at min(500, max(120, wagePerMin*5)). Emergency SALE of own stock is
  // always allowed; only the town advance is gated.
  function bailoutStatus(s) {
    var wagePerMin = s.workers.length * WAGE_PER_MIN;
    var cap = Math.min(500, Math.max(120, wagePerMin * 5));
    var target = Math.min(cap, Math.max(100, wagePerMin * 2));
    var cooldownLeft = Math.max(0, Math.ceil((s.bailoutReadyAt || 0) - (s.clock || 0)));
    var debt = s.bailoutDebt || 0;
    var eligible = debt <= 0 && cooldownLeft <= 0;
    return { eligible: eligible, debt: debt, cooldownLeft: cooldownLeft, cap: cap,
      target: target, wagePerMin: wagePerMin,
      advance: eligible ? Math.min(cap, Math.max(0, Math.ceil(target - s.coins))) : 0,
      reason: debt > 0 ? "debt-outstanding" : (cooldownLeft > 0 ? "cooldown" : "ready") };
  }
  // One-click wage recovery: sell every stored log/plank now; if that still
  // cannot restart the crew, a town advance (see bailoutStatus) tops the
  // treasury up as a repayable loan, wages throttle half for 2 minutes.
  function emergencySell(s, events) {
    var d = derived(s), proceeds = 0;
    function sellValue(value, reason) {
      if (value > 0) proceeds += earn(s, value * d.priceMul, events, WORLD.baseX, WORLD.baseY - 120, null, reason);
    }
    if (s.logs > 0) { sellValue(s.logValue, "emergency-sale"); s.stats.soldLogs += s.logs; s.logs = 0; s.logValue = 0; }
    if (s.stockpile > 0) { sellValue(s.stockpileValue || s.stockpile * 13, "emergency-sale"); s.stats.soldLogs += Math.floor(s.stockpile); s.stockpile = 0; s.stockpileValue = 0; }
    if (s.planks > 0) { sellValue(s.plankValueTotal || s.planks * d.plankValue, "emergency-sale"); s.stats.soldPlanks += Math.floor(s.planks); s.planks = 0; s.plankValueTotal = 0; }
    if (s.truck && s.truck.cargo > 0) { sellValue(s.truck.cargoValue || s.truck.cargo * d.plankValue, "emergency-sale"); s.stats.soldPlanks += Math.floor(s.truck.cargo); s.truck.cargo = 0; s.truck.cargoValue = 0; s.truck.state = "loading"; s.truck.t = 0; }
    for (var i = s.pickups.length - 1; i >= 0; i--) {
      sellValue(s.pickups[i].logs * s.pickups[i].value, "emergency-sale");
      s.stats.soldLogs += s.pickups[i].logs; s.pickups.splice(i, 1);
    }
    var status = bailoutStatus(s), advance = 0, advanceRejected = null;
    if (s.coins < status.target) {
      if (status.eligible) {
        advance = status.advance;
        s.bailoutDebt = (s.bailoutDebt || 0) + advance;
        s.bailoutReadyAt = (s.clock || 0) + BAILOUT_COOLDOWN;
        s.coins += advance; ledgerPush(s, advance, "bailout-advance");
      } else advanceRejected = status.reason;
    }
    if (advance > 0 || proceeds > 0) s.throttleT = 120;
    s.workersPaused = s.coins < 100; s.machinesPaused = s.coins < 100;
    if (events) events.push({ type: "emergency-sale", proceeds: proceeds, advance: advance,
      debt: s.bailoutDebt, advanceRejected: advanceRejected });
    return { proceeds: proceeds, advance: advance, debt: s.bailoutDebt || 0, coins: s.coins,
      advanceRejected: advanceRejected, bailout: bailoutStatus(s) };
  }

  function treeAvailable(s, t) {
    if (t.state !== "alive") return false;
    var ad = SPECIES[t.sp].addon;
    return !ad || !!s.addons[ad];
  }
  function nearestTree(s, x, y, maxD, unclaimed) {
    var best = null, bd = maxD;
    for (var i = 0; i < s.trees.length; i++) {
      var t = s.trees[i];
      if (!treeAvailable(s, t)) continue;
      if (unclaimed && t.claimedBy >= 0) continue;
      var d = dist(x, y, t.x, t.y);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  function fellTree(s, t, events) {
    t.state = "falling"; t.timer = 0.9; t.claimedBy = -1;
    s.stats.trees++;
    if (events) events.push({ type: "fell", x: t.x, y: t.y, sp: t.sp });
    return SPECIES[t.sp];
  }

  // Player chop: nearest tree in reach. Returns event-ish result or null.
  function chop(s, events) {
    var p = s.player, d = derived(s);
    if (p.chopCd > 0) return null;
    p.chopCd = 0.34;
    p.swing = 0.32;
    var t = nearestTree(s, p.x, p.y, 92, false);
    if (!t) return null;
    p.dir = t.x >= p.x ? 1 : -1;
    s.stats.chops++;
    t.hp -= d.axeDmg;
    if (events) events.push({ type: "chop", x: t.x, y: t.y, hp: Math.max(0, t.hp), maxHp: t.maxHp });
    if (s.addons.golden) earn(s, 3, events, t.x, t.y - 40, "✨+$3", "golden-axe");
    if (t.hp > 0) return { hit: true, tree: t };
    var spec = fellTree(s, t, events);
    var space = Math.max(0, d.capacity - s.logs);
    var take = Math.min(space, spec.logs);
    s.logs += take; s.logValue += take * spec.value;
    var left = spec.logs - take;
    if (left > 0) dropPickup(s, t.x + 14, t.y + 10, left, spec.value);
    if (events) events.push({ type: "logs", amount: take, full: left > 0, x: p.x, y: p.y - 46,
      label: left > 0 ? "🎒 FULL! +" + take + " logs" : "+" + take + " logs" });
    return { felled: true, tree: t, take: take, left: left };
  }

  function moveToward(o, tx, ty, speed, dt, obstacles) {
    var dx = tx - o.x, dy = ty - o.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 4) return true;
    var vx = dx / d, vy = dy / d;
    if (obstacles) { // simple steering around building circles
      for (var i = 0; i < obstacles.length; i++) {
        var ob = obstacles[i], od = dist(o.x, o.y, ob.x, ob.y);
        if (od < ob.r + 26 && od > 0.01) {
          var push = (ob.r + 26 - od) / (ob.r + 26);
          vx += ((o.x - ob.x) / od) * push * 1.6;
          vy += ((o.y - ob.y) / od) * push * 1.6;
          var side = (vx * (ob.y - o.y) - vy * (ob.x - o.x)) >= 0 ? 1 : -1;
          vx += (-(o.y - ob.y) / od) * push * 1.9 * side;
          vy += ((o.x - ob.x) / od) * push * 1.9 * side;
        }
      }
      var m = Math.sqrt(vx * vx + vy * vy) || 1; vx /= m; vy /= m;
    }
    var step = Math.min(d, speed * dt);
    o.x = clamp(o.x + vx * step, 30, WORLD.w - 30);
    o.y = clamp(o.y + vy * step, 30, WORLD.h - 30);
    if (Math.abs(vx) > 0.1) o.dir = vx > 0 ? 1 : -1;
    return d - step < 6;
  }
  function obstacles(s) {
    var obs = [{ x: WORLD.baseX, y: WORLD.baseY, r: 74 }];
    for (var k in BUILDINGS) if (s.buildings[k] > 0) obs.push({ x: BUILDINGS[k].x, y: BUILDINGS[k].y, r: 62 });
    return obs;
  }

  function depositWorker(s, w, events) {
    var d = derived(s);
    if (w.carry <= 0) return;
    if (s.buildings.sawmill && s.stockpile < d.storageCap) {
      var put = Math.min(w.carry, d.storageCap - s.stockpile);
      s.stockpile += put;
      s.stockpileValue = (s.stockpileValue || 0) + w.carryValue * (put / Math.max(1, w.carry));
      var rest = w.carry - put;
      if (rest > 0) { // stockpile full: sell overflow raw, never lose it
        earn(s, rest * (w.carryValue / Math.max(1, w.carry)) * d.priceMul, events, w.x, w.y - 40, null, "log-sale-overflow");
        s.stats.soldLogs += rest;
      }
      if (events) events.push({ type: "deposit", x: w.x, y: w.y - 40, label: "🪵 +" + put + " stockpile" });
    } else {
      earn(s, w.carryValue * d.priceMul, events, w.x, w.y - 40, null, "log-sale-worker");
      s.stats.soldLogs += w.carry;
    }
    w.carry = 0; w.carryValue = 0;
  }

  // Pick a tree by value density, not just distance: worth = log value per
  // (chop time + walk time), among unclaimed trees. Reservations via claimedBy.
  function pickTreeForWorker(s, w) {
    var d = derived(s), best = null, bestScore = -1;
    for (var i = 0; i < s.trees.length; i++) {
      var t = s.trees[i];
      if (!treeAvailable(s, t) || t.claimedBy >= 0) continue;
      // Crew works the home woods; far high-value groves are the player's
      // expedition (keeps automation from replacing exploration).
      if (dist(t.x, t.y, WORLD.baseX, WORLD.baseY) > 540) continue; // hard home-woods boundary (pine/birch)
      var spec = SPECIES[t.sp];
      var take = Math.min(Math.max(1, d.workerCarry - w.carry), spec.logs);
      var walk = dist(w.x, w.y, t.x, t.y) / d.workerSpeed;
      var chop = t.hp * d.workerChopTime;
      var score = (take * spec.value) / (4 + walk * 2 + chop);
      if (score > bestScore) { bestScore = score; best = t; }
    }
    if (!best) best = nearestTree(s, w.x, w.y, 1e9, true); // home woods bare: range further
    return best;
  }
  function setWorkerState(w, state) { w.state = state; w.stateT = 0; w.sampleT = 0; w.lastX = w.x; w.lastY = w.y; }
  function releaseClaim(s, w) {
    if (w.target >= 0 && s.trees[w.target] && s.trees[w.target].claimedBy === w.id) s.trees[w.target].claimedBy = -1;
    w.target = -1;
  }
  // Anti-stuck watchdog: if a travelling worker barely moves for 2s, or a leg
  // takes absurdly long, repath straight-line (obstacles are steering-only, so
  // this always arrives) instead of orbiting a building forever.
  function watchdog(w, dt) {
    w.stateT += dt; w.sampleT += dt;
    if (w.sampleT >= 2) {
      var moved = dist(w.x, w.y, w.lastX, w.lastY);
      w.sampleT = 0; w.lastX = w.x; w.lastY = w.y;
      if (moved < 14 && (w.state === "goto" || w.state === "return" || w.state === "collect")) { setWorkerState(w, "recover"); w.recoverT = 3; return true; }
    }
    if (w.stateT > 40 && w.state === "goto") { setWorkerState(w, "recover"); w.recoverT = 3; return true; }
    return false;
  }
  function workerDest(s) {
    return s.buildings.sawmill
      ? { x: BUILDINGS.sawmill.x, y: BUILDINGS.sawmill.y + 98, r: 62 }
      : { x: WORLD.baseX, y: WORLD.baseY + 118, r: 92 };
  }
  function tickWorker(s, w, dt, events) {
    var d = derived(s), obs = obstacles(s);
    if (!s.workersPaused) w.age = (typeof w.age === "number" ? w.age : RAMP_SEC) + dt;
    var eff = workerEfficiency(w), wSpeed = d.workerSpeed * (0.7 + 0.3 * eff);
    w.swing = Math.max(0, w.swing - dt);
    if (s.workersPaused) { // no funds for wages: rest at base, keep cargo safe
      if (w.state !== "rest") { releaseClaim(s, w); setWorkerState(w, "rest"); }
      moveToward(w, WORLD.baseX + (w.id % 5 - 2) * 40, WORLD.baseY + 150, wSpeed, dt, null);
      return;
    }
    if (w.state === "rest") setWorkerState(w, w.carry > 0 ? "return" : "seek");
    if (w.state === "seek") {
      if (w.carry >= d.workerCarry) { setWorkerState(w, "return"); return; }
      var bestPk = null, bestPkD = 460;
      for (var pi = 0; pi < s.pickups.length; pi++) {
        var pk = s.pickups[pi];
        if (pk.claimedBy >= 0 && pk.claimedBy !== w.id) continue;
        var pd = dist(w.x, w.y, pk.x, pk.y);
        if (pd < bestPkD) { bestPkD = pd; bestPk = pk; }
      }
      if (bestPk) { bestPk.claimedBy = w.id; bestPk.claimedAt = s.clock || 0; w.pickup = bestPk; setWorkerState(w, "collect"); return; }
      var t = pickTreeForWorker(s, w);
      if (!t) { setWorkerState(w, "return"); return; }
      w.target = t.id; t.claimedBy = w.id; t.claimedAt = s.clock || 0; setWorkerState(w, "goto");
    } else if (w.state === "goto" || w.state === "recover") {
      var tr = s.trees[w.target];
      var dest = workerDest(s);
      var hauling = w.carry > 0 && (!tr || tr.state !== "alive");
      if (w.state === "goto" && watchdog(w, dt)) return;
      if (!hauling && tr && tr.state === "alive") {
        if (dist(w.x, w.y, tr.x, tr.y) < 80) { setWorkerState(w, "chop"); w.chopT = 0; return; }
        moveToward(w, tr.x, tr.y + 30, wSpeed, dt, w.state === "recover" ? null : obs);
      } else { // target gone: haul what we have (or seek again empty-handed)
        releaseClaim(s, w);
        if (w.carry <= 0) { setWorkerState(w, "seek"); return; }
        if (dist(w.x, w.y, dest.x, dest.y) < dest.r) { depositWorker(s, w, events); setWorkerState(w, "seek"); return; }
        moveToward(w, dest.x, dest.y, wSpeed * 1.08, dt, w.state === "recover" ? null : obs);
      }
      if (w.state === "recover") { w.recoverT -= dt; if (w.recoverT <= 0) setWorkerState(w, w.target >= 0 ? "goto" : (w.carry > 0 ? "return" : "seek")); }
    } else if (w.state === "collect") {
      var cp = w.pickup;
      if (!cp || cp.logs <= 0 || s.pickups.indexOf(cp) < 0) { w.pickup = null; setWorkerState(w, w.carry >= d.workerCarry ? "return" : "seek"); return; }
      if (watchdog(w, dt)) { cp.claimedBy = -1; w.pickup = null; return; }
      if (dist(w.x, w.y, cp.x, cp.y) < 44) {
        var takePk = Math.min(cp.logs, d.workerCarry - w.carry);
        w.carry += takePk; w.carryValue += takePk * cp.value; cp.logs -= takePk;
        if (cp.logs <= 0) s.pickups.splice(s.pickups.indexOf(cp), 1);
        cp.claimedBy = -1; w.pickup = null;
        setWorkerState(w, w.carry >= d.workerCarry ? "return" : "seek");
        return;
      }
      cp.claimedAt = s.clock || 0; // actively collecting: refresh reservation
      moveToward(w, cp.x, cp.y, wSpeed, dt, obs);
    } else if (w.state === "chop") {
      var tt = s.trees[w.target];
      if (!tt || tt.state !== "alive") { releaseClaim(s, w); setWorkerState(w, w.carry ? "return" : "seek"); return; }
      if (dist(w.x, w.y, tt.x, tt.y) > 110) { setWorkerState(w, "goto"); return; }
      tt.claimedAt = s.clock || 0; // actively chopping: refresh reservation
      w.chopT += dt; w.swing = 0.3; w.dir = tt.x >= w.x ? 1 : -1;
      if (w.chopT >= d.workerChopTime / eff) {
        w.chopT = 0; tt.hp -= 1;
        if (events) events.push({ type: "chop", x: tt.x, y: tt.y, hp: Math.max(0, tt.hp), maxHp: tt.maxHp, worker: true });
        if (tt.hp <= 0) {
          var spec = fellTree(s, tt, events);
          var space = Math.max(0, d.workerCarry - w.carry);
          var take = Math.min(space, spec.logs);
          w.carry += take; w.carryValue += take * spec.value;
          var left = spec.logs - take;
          if (left > 0) dropPickup(s, tt.x + 12, tt.y + 12, left, spec.value);
          w.target = -1;
          setWorkerState(w, w.carry >= d.workerCarry ? "return" : "seek");
        }
      }
    } else if (w.state === "return") {
      var dd = workerDest(s);
      if (watchdog(w, dt)) return;
      if (dist(w.x, w.y, dd.x, dd.y) < dd.r) { depositWorker(s, w, events); setWorkerState(w, "seek"); return; }
      moveToward(w, dd.x, dd.y, wSpeed * 1.08, dt, obs);
    }
  }

  // --- Expansion: proximity auto-interact, animals, contracts ---
  function collectAnimal(s,a,events){
    if(a.ready>0) return false;
    if(a.kind==="cow"){
      s.goods.milk++; s.goods.meat++; s.stats.farmGoods+=2; a.ready=55/seasonOf(s).farm;
      events.push({type:"animal",kind:"cow",x:a.x,y:a.y,label:"🐄 +🥛 milk +🥩 meat"});
      return true;
    }
    if(a.kind==="chicken"){
      s.goods.eggs+=2; s.stats.farmGoods+=2; a.ready=30/seasonOf(s).farm;
      events.push({type:"animal",kind:"chicken",x:a.x,y:a.y,label:"🐔 +🥚🥚 eggs"});
      return true;
    }
    if(a.kind==="deer"){
      s.goods.meat++; s.stats.farmGoods++; a.ready=90; a.state="flee"; a.t=2.5;
      events.push({type:"animal",kind:"deer",x:a.x,y:a.y,label:"🦌 +🥩 venison (deer runs off!)"});
      return true;
    }
    return false;
  }
  function tickAnimals(s,dt,events){
    syncLivestock(s);
    var p=s.player;
    s.animals.forEach(function(a){
      a.ready=Math.max(0,(a.ready||0)-dt); a.t=(a.t||0)-dt;
      if(a.t<=0){ a.t=2+((a.phase*7)%3); a.state=a.kind==="deer"?"graze":(a.kind==="chicken"?"peck":"graze");
        a.tx=a.x+Math.sin(a.phase+s.clock*0.13)*90; a.ty=a.y+Math.cos(a.phase*1.3+s.clock*0.11)*60;
        if(a.kind==="cow"){a.tx=clamp(a.tx,560,900);a.ty=clamp(a.ty,830,1080);}
        if(a.kind==="chicken"){a.tx=clamp(a.tx,540,920);a.ty=clamp(a.ty,980,1120);}
      }
      var sp=a.state==="flee"?190:(a.kind==="chicken"?38:26);
      if(a.state==="flee"){ a.tx=a.x+(a.x-p.x)*2; a.ty=a.y+(a.y-p.y)*2; if(a.t<=0)a.state="graze"; }
      if(a.tx!=null) moveToward(a,a.tx,a.ty,sp,dt,null);
      // proximity auto feed/collect — no button hunting
      if(a.ready<=0 && (s.moveT||0)>0 && dist(p.x,p.y,a.x,a.y)<120) collectAnimal(s,a,events);
    });
  }
  function inventoryOf(s,product){
    if(product==="logs") return s.logs;
    if(product==="planks") return Math.floor(s.planks);
    return (s.goods&&s.goods[product])||0;
  }
  function takeInventory(s,product,qty){
    if(product==="logs"){ var f=qty/Math.max(1,s.logs); s.logValue-=s.logValue*f; s.logs-=qty; }
    else if(product==="planks"){ var f2=qty/Math.max(1,s.planks); s.plankValueTotal-=s.plankValueTotal*f2; s.planks-=qty; }
    else s.goods[product]-=qty;
  }
  function tickContracts(s,events){
    ensureContracts(s);
    if(dist(s.player.x,s.player.y,WORLD.baseX,WORLD.baseY)>WORLD.sellR) return;
    s.contracts.forEach(function(c){
      if(c.done) return;
      if(inventoryOf(s,c.product)>=c.qty){
        takeInventory(s,c.product,c.qty); c.done=true; s.stats.contractsDone=(s.stats.contractsDone||0)+1;
        earn(s,c.reward*derived(s).priceMul,events,WORLD.baseX,WORLD.baseY-160,
          "📜 Contract: "+c.qty+" "+c.product+" +$"+Math.round(c.reward*derived(s).priceMul),"contract:"+c.id,"contract:"+c.id);
        events.push({type:"contract",contract:c});
      }
    });
    ensureContracts(s);
  }
  function proximityPrompt(s){
    var p=s.player;
    var t=nearestTree(s,p.x,p.y,120,false);
    if(t) return {icon:"🪓",text:"Auto-chopping "+SPECIES[t.sp].name,x:t.x,y:t.y};
    for(var i=0;i<(s.animals||[]).length;i++){var a=s.animals[i];
      if(dist(p.x,p.y,a.x,a.y)<130) return {icon:a.kind==="cow"?"🐄":a.kind==="chicken"?"🐔":"🦌",
        text:a.ready<=0?"Auto-collecting…":"Feeding… ready in "+Math.ceil(a.ready)+"s",x:a.x,y:a.y};}
    for(var k in BUILDINGS){var b=BUILDINGS[k];
      if(dist(p.x,p.y,b.x,b.y)<150) return {icon:b.icon,text:(s.buildings[k]?b.name+" Lv"+s.buildings[k]:b.name+" plot — Build menu"),x:b.x,y:b.y,panel:"build"};}
    if(dist(p.x,p.y,WORLD.baseX,WORLD.baseY)<WORLD.sellR) return {icon:"🏕️",text:"Base: auto-sell + contracts + Finn",x:WORLD.baseX,y:WORLD.baseY};
    return null;
  }
  function questMetric(s, metric) {
    if (metric === "workers") return s.workers.length;
    if (metric === "sawmill") return s.buildings.sawmill;
    if (metric === "factory") return s.buildings.factory;
    if (metric === "double") return s.upgrades.double;
    if (metric === "earned") return s.earned;
    return s.stats[metric] || 0;
  }
  function checkQuests(s, events) {
    if (!s.claimedQuests) s.claimedQuests = [];
    while (s.quest < QUESTS.length) {
      var q = QUESTS[s.quest];
      if (questMetric(s, q.metric) < q.target) break;
      s.quest++;
      if (s.claimedQuests.indexOf(q.id) >= 0) continue; // reward once, even across reloads
      s.claimedQuests.push(q.id);
      earn(s, q.reward, events, s.player.x, s.player.y - 70, "🏆 " + q.title + " +$" + q.reward, "quest:" + q.id, "quest:" + q.id);
      if (events) events.push({ type: "quest", quest: q });
    }
  }

  // input: {mx,my} normalized move vector. Returns events array.
  function tick(s, dt, input) {
    var events = [], d = derived(s), p = s.player;
    dt = Math.min(dt, 0.1);
    s.clock = (s.clock || 0) + dt;
    s.throttleT = Math.max(0, (s.throttleT || 0) - dt);
    sweepClaims(s);
    s.time = (s.time + dt / 240) % 1; // full day = 4 minutes
    p.swing = Math.max(0, p.swing - dt); p.chopCd = Math.max(0, (p.chopCd || 0) - dt);

    s.moveT=Math.max(0,(s.moveT||0)-dt);
    if (input && (input.mx || input.my)) { s.moveT=2.5;
      var m = Math.sqrt(input.mx * input.mx + input.my * input.my) || 1;
      p.x = clamp(p.x + (input.mx / m) * d.speed * dt, 30, WORLD.w - 30);
      p.y = clamp(p.y + (input.my / m) * d.speed * dt, 30, WORLD.h - 30);
      if (Math.abs(input.mx) > 0.15) p.dir = input.mx > 0 ? 1 : -1;
      p.moving = true;
    } else p.moving = false;

    // PROXIMITY AUTO-INTERACT: walk near a tree = auto-chop, no button mashing.
    // (Manual chop button still works; same cooldown/damage/economy.)
    var autoTree=nearestTree(s,p.x,p.y,derived(s).autoR,false);
    if(autoTree && (s.moveT>0)) s.autoTarget=autoTree.id;
    var at=s.trees[s.autoTarget];
    if(at && at.state==="alive" && dist(p.x,p.y,at.x,at.y)<130 && p.chopCd<=0){
      var before=s.stats.chops; chop(s,events);
      if(s.stats.chops>before) s.stats.autoChops=(s.stats.autoChops||0)+1;
      if(at.state!=="alive") s.autoTarget=-1;
    } else if(!at || at.state!=="alive") s.autoTarget=-1;
    tickAnimals(s,dt,events);
    s.prompt=proximityPrompt(s);
    // Finn NPC auto-talk at base (cooldown, flavour + next contract hint)
    s.talkCd=Math.max(0,(s.talkCd||0)-dt);
    if(s.talkCd<=0 && dist(p.x,p.y,WORLD.baseX,WORLD.baseY)<130){
      s.talkCd=45; ensureContracts(s);
      var c0=s.contracts[0];
      events.push({type:"talk",x:WORLD.baseX+60,y:WORLD.baseY-40,
        text:"Finn: "+seasonOf(s).icon+" "+seasonOf(s).name+"! Town wants "+c0.qty+" "+c0.product+" (📜 contracts). Walk near anything — it just works."});
    }
    // pickups: magnet — logs fly to you when near
    for (var mi=s.pickups.length-1;mi>=0;mi--){var mp=s.pickups[mi];
      var md=dist(p.x,p.y,mp.x,mp.y);
      if(md<derived(s).vacuumR && md>8){ mp.x+=(p.x-mp.x)*Math.min(1,dt*7); mp.y+=(p.y-mp.y)*Math.min(1,dt*7); }
    }
    for (var i = s.pickups.length - 1; i >= 0; i--) {
      var pk = s.pickups[i];
      if (dist(p.x, p.y, pk.x, pk.y) < d.vacuumR && s.logs < d.capacity) {
        var take = Math.min(pk.logs, d.capacity - s.logs);
        s.logs += take; s.logValue += take * pk.value; pk.logs -= take;
        if (pk.logs <= 0) s.pickups.splice(i, 1);
        events.push({ type: "logs", amount: take, x: p.x, y: p.y - 46, label: "+" + take + " logs" });
      }
    }

    // sell at base — or stockpile for processing if the player chose that mode
    if (s.logs > 0 && dist(p.x, p.y, WORLD.baseX, WORLD.baseY) < WORLD.sellR) {
      if (s.sellMode === "stockpile" && s.buildings.sawmill && s.stockpile < d.storageCap) {
        var putP = Math.min(s.logs, d.storageCap - s.stockpile);
        s.stockpile += putP;
        s.stockpileValue = (s.stockpileValue || 0) + s.logValue * (putP / s.logs);
        events.push({ type: "deposit", x: WORLD.baseX, y: WORLD.baseY - 90, label: "🪵 +" + putP + " stockpile" });
        s.logValue -= s.logValue * (putP / s.logs); s.logs -= putP;
      }
      if (s.logs > 0) {
        var amount = s.logValue * d.priceMul;
        s.stats.soldLogs += s.logs;
        events.push({ type: "sell", logs: s.logs, x: WORLD.baseX, y: WORLD.baseY - 90 });
        earn(s, amount, events, WORLD.baseX, WORLD.baseY - 110, null, "log-sale-player");
        s.logs = 0; s.logValue = 0;
      }
    }
    tickContracts(s,events);
    // farm goods + beams auto-sell at base proximity
    if (dist(p.x,p.y,WORLD.baseX,WORLD.baseY)<WORLD.sellR && s.goods){
      ["milk","eggs","meat","beams"].forEach(function(g){
        if(s.goods[g]>0){ var amt=s.goods[g]*GOODS[g].value*d.priceMul;
          if(g==="beams") s.stats.soldBeams=(s.stats.soldBeams||0)+s.goods[g];
          events.push({type:"goods",good:g,amount:s.goods[g],x:WORLD.baseX,y:WORLD.baseY-120,
            label:GOODS[g].icon+" +$"+Math.round(amt)});
          earn(s,amt,events,WORLD.baseX,WORLD.baseY-140,null,"goods-sale:"+g);
          s.goods[g]=0;
        }
      });
    }
    // sell planks by hand at base too
    if (s.planks >= 1 && !s.buildings.depot && dist(p.x, p.y, WORLD.baseX, WORLD.baseY) < WORLD.sellR) {
      var whole = Math.floor(s.planks);
      var wholeValue = (s.plankValueTotal || 0) * (whole / s.planks);
      s.planks -= whole; s.plankValueTotal -= wholeValue; s.stats.soldPlanks += whole;
      earn(s, wholeValue * d.priceMul, events, WORLD.baseX, WORLD.baseY - 140, "🪵 planks +$" + Math.round(wholeValue * d.priceMul), "plank-sale-player");
    }

    // trees fall / regrow
    for (var j = 0; j < s.trees.length; j++) {
      var t = s.trees[j];
      if (t.state === "falling") { t.timer -= dt; if (t.timer <= 0) { t.state = "stump"; t.timer = SPECIES[t.sp].regrow;
        events.push({ type: "land", x: t.x, y: t.y, sp: t.sp }); } }
      else if (t.state === "stump") { t.timer -= dt; if (t.timer <= 0) { t.state = "alive"; t.hp = t.maxHp; } }
    }

    for (var w = 0; w < s.workers.length; w++) tickWorker(s, s.workers[w], dt, events);

    // sawmill: stockpile -> planks (1 log = 1 plank). Pauses cleanly when
    // input empty, output full, or treasury cannot cover running costs.
    var sawActive = false;
    if (!s.machinesPaused && d.sawRate > 0 && s.stockpile > 0 && s.planks < d.storageCap) {
      var cut = Math.min(s.stockpile, d.sawRate * dt, d.storageCap - s.planks);
      var cutValue = (s.stockpileValue || 0) * (cut / Math.max(0.0001, s.stockpile));
      s.stockpile -= cut; s.stockpileValue -= cutValue; s.planks += cut;
      s.plankValueTotal = (s.plankValueTotal || 0) + cutValue * 1.9 * d.plankMul;
      sawActive = cut > 0;
      if (sawActive) events.push({ type: "sawing", x: BUILDINGS.sawmill.x, y: BUILDINGS.sawmill.y });
    }
    // Beam Workshop: planks -> beams/furniture x1.35 value (processed cap respected:
    // plank already <=1.9x log value chain; beams priced flat 52 vs plank 26-71, contract cap 1.45)
    if(!s.machinesPaused && s.buildings.workshop && s.planks>=1){
      s.workshopAcc=(s.workshopAcc||0)+(0.35*s.buildings.workshop)*dt;
      var conv=Math.min(Math.floor(s.planks), Math.floor(s.workshopAcc));
      if(conv>=1){ s.workshopAcc-=conv; s.planks-=conv;
        s.plankValueTotal=Math.max(0,(s.plankValueTotal||0)-conv*26);
        s.goods.beams+=conv;
        events.push({type:"workshop",x:BUILDINGS.workshop.x,y:BUILDINGS.workshop.y,label:"🪑 +"+conv+" beams"});
      }
    }
    // truck logistics: load planks visibly, drive to town, sell the load, return.
    var truckActive = false;
    if (s.buildings.depot) {
      var tr = s.truck;
      if (tr.state === "loading") {
        if (!s.machinesPaused && s.planks > 0 && tr.cargo < d.truckCapacity) {
          var load = Math.min(s.planks, d.truckLoadRate * dt, d.truckCapacity - tr.cargo);
          var loadValue = (s.plankValueTotal || 0) * (load / Math.max(0.0001, s.planks));
          s.planks -= load; s.plankValueTotal -= loadValue;
          tr.cargo += load; tr.cargoValue = (tr.cargoValue || 0) + loadValue;
          truckActive = load > 0; tr.wait = 0;
        } else if (tr.cargo > 0) tr.wait += dt;
        if (tr.cargo >= d.truckCapacity - 0.001 || (tr.cargo >= 10 && tr.wait > 5)) {
          tr.state = "away"; tr.t = 0; tr.wait = 0; tr.sold = false;
          events.push({ type: "truck-depart", cargo: Math.floor(tr.cargo) });
        }
      } else { // away: sell at town halfway, back empty at trip end
        tr.t += dt;
        if (!tr.sold && tr.t >= d.truckTripSec / 2) {
          tr.sold = true;
          var cargo = tr.cargo, cargoValue = tr.cargoValue || cargo * d.plankValue;
          tr.cargo = 0; tr.cargoValue = 0;
          s.stats.soldPlanks += cargo;
          earn(s, cargoValue * d.priceMul, events, BUILDINGS.depot.x, BUILDINGS.depot.y - 90,
            "🚚 town sale +$" + Math.round(cargoValue * d.priceMul), "plank-sale-truck");
        }
        if (tr.t >= d.truckTripSec) { tr.state = "loading"; tr.t = 0; events.push({ type: "truck-return" }); }
      }
    }

    if (s.planks < 0.001) { s.planks = 0; s.plankValueTotal = 0; }
    if (s.stockpile < 0.001) { s.stockpile = 0; s.stockpileValue = 0; }
    if (s.truck.cargo < 0.001 && s.truck.state === "loading") { s.truck.cargo = 0; s.truck.cargoValue = 0; }
    // wages + operating costs: continuous, ledgered, no debt spiral. If the
    // treasury empties, workers rest and machines pause until the player
    // sells something by hand (coins >= $100 resumes everything).
    var wageRate = s.workersPaused ? 0 : s.workers.length * WAGE_PER_MIN / 60 * (s.throttleT > 0 ? 0.5 : 1); // bail-out soft throttle
    var opexRate = 0;
    if (sawActive) opexRate += OPEX.sawmill * s.buildings.sawmill + OPEX.factory * s.buildings.factory;
    if (truckActive) opexRate += OPEX.depot * s.buildings.depot;
    if (s.buildings.conveyor && s.workers.length && !s.workersPaused) opexRate += OPEX.conveyor * s.buildings.conveyor;
    if (s.buildings.ranch) opexRate += 0.12 * s.buildings.ranch; // animal feed
    if (s.buildings.workshop && s.planks>0) opexRate += 0.35 * s.buildings.workshop;
    s.wageAcc = (s.wageAcc || 0) + wageRate * dt;
    s.opexAcc = (s.opexAcc || 0) + opexRate * dt;
    var due = Math.floor(s.wageAcc) + Math.floor(s.opexAcc);
    if (due > 0) {
      if (s.coins >= due) {
        if (Math.floor(s.wageAcc) > 0) { s.coins -= Math.floor(s.wageAcc); ledgerPush(s, -Math.floor(s.wageAcc), "wages"); }
        if (Math.floor(s.opexAcc) > 0) { s.coins -= Math.floor(s.opexAcc); ledgerPush(s, -Math.floor(s.opexAcc), "opex"); }
        s.wageAcc -= Math.floor(s.wageAcc); s.opexAcc -= Math.floor(s.opexAcc);
      } else {
        s.coins = 0; s.wageAcc = 0; s.opexAcc = 0;
        if (!s.workersPaused) {
          s.workersPaused = true; s.machinesPaused = true;
          events.push({ type: "treasury-empty" });
        }
      }
    }
    if (s.workersPaused && s.coins >= 100) {
      s.workersPaused = false; s.machinesPaused = false;
      events.push({ type: "treasury-resumed" });
    }

    checkQuests(s, events);
    return events;
  }

  // Offline earnings: bottleneck-based (logs are partitioned between plank
  // and raw sale, never counted twice), 18% efficiency (Grok Audit 01: target
  // <=25% of same-duration active net), capped 2h, wages and
  // running costs deducted, never negative. Explainable via the breakdown.
  function offlineBreakdown(s, seconds) {
    var zero = { amount: 0, cappedSec: 0, revenuePerSec: 0, costPerSec: 0, efficiency: OFFLINE_EFF };
    if (seconds < 120 || (!s.workers.length && !s.buildings.sawmill)) return zero;
    var capped = Math.min(seconds, 2 * 3600), d = derived(s);
    var avgEff = s.workers.length ? s.workers.reduce(function (a, w) { return a + workerEfficiency(w); }, 0) / s.workers.length : 1;
    var supply = s.workers.length * 0.16 * avgEff; // logs/sec the crew can actually fell+haul
    var revenue = 0;
    if (s.buildings.sawmill) {
      var plankRate = Math.min(d.sawRate, supply);
      if (s.buildings.depot) plankRate = Math.min(plankRate, truckThroughput(s));
      var avgPlank = s.planks > 1 ? (s.plankValueTotal || 0) / s.planks : 24.7 * d.plankMul;
      revenue += plankRate * avgPlank * d.priceMul;
      revenue += Math.max(0, supply - plankRate) * 12 * d.priceMul; // overflow sold raw
    } else {
      revenue += supply * 13 * d.priceMul;
    }
    var costs = s.workers.length * WAGE_PER_MIN / 60
      + (s.buildings.sawmill ? OPEX.sawmill * s.buildings.sawmill + OPEX.factory * s.buildings.factory : 0)
      + (s.buildings.depot ? OPEX.depot * s.buildings.depot : 0);
    var net = Math.max(0, revenue - costs);
    return { amount: Math.round(net * capped * OFFLINE_EFF), cappedSec: capped,
             revenuePerSec: revenue, costPerSec: costs, efficiency: OFFLINE_EFF };
  }
  function offlineEarnings(s, seconds) { return offlineBreakdown(s, seconds).amount; }

  function serialize(s) {
    var now = Date.now();
    return JSON.stringify({ v: 2, marker: GOLD_MARKER, coins: s.coins, earned: s.earned,
      clock: s.clock || 0, bailoutDebt: s.bailoutDebt || 0, bailoutReadyAt: s.bailoutReadyAt || 0,
      throttleT: s.throttleT || 0,
      offlineClaim: s.offlineClaim || null,
      logs: s.logs, logValue: s.logValue, stockpile: s.stockpile, stockpileValue: s.stockpileValue,
      planks: s.planks, plankValueTotal: s.plankValueTotal, sellMode: s.sellMode,
      buildings: s.buildings, upgrades: s.upgrades, addons: s.addons,
      quest: s.quest, claimedQuests: s.claimedQuests || [], stats: s.stats, muted: s.muted,
      goods: s.goods, contracts: s.contracts, contractSeq: s.contractSeq||0,
      animals: (s.animals||[]).map(function(a){return {kind:a.kind,x:Math.round(a.x),y:Math.round(a.y),ready:Math.round(a.ready||0)};}),
      settings: s.settings, time: s.time, ledger: (s.ledger || []).slice(-30),
      // Transit policy (Re-Audit 02): explicit resume — an away truck keeps
      // cargo, trip timer and sold flag across save/force-close/offline, so
      // the load is neither lost nor sold twice. Offline claim never
      // touches truck cargo.
      truck: { state: s.truck.state, cargo: s.truck.cargo, cargoValue: s.truck.cargoValue,
               t: s.truck.t, wait: s.truck.wait || 0, sold: !!s.truck.sold },
      workersPaused: !!s.workersPaused,
      pickups: s.pickups.map(function (pk) { return [Math.round(pk.x), Math.round(pk.y), pk.logs, pk.value]; }),
      workers: s.workers.map(function (w) {
        return { x: Math.round(w.x), y: Math.round(w.y), carry: w.carry, carryValue: w.carryValue, hue: w.hue, age: Math.round(w.age || 0) };
      }),
      workerCount: s.workers.length, player: { x: s.player.x, y: s.player.y },
      felled: s.trees.filter(function (t) { return t.state !== "alive"; }).map(function (t) { return [t.id, Math.round(t.timer)]; }),
      damaged: s.trees.filter(function (t) { return t.state === "alive" && t.hp < t.maxHp; }).map(function (t) { return [t.id, t.hp]; }),
      lastSeen: now });
  }
  function isValidSave(json) {
    if (!json) return false;
    try { var o = JSON.parse(json); return !!o && (o.v === 1 || o.v === 2) && typeof o.coins === "number"; }
    catch (e) { return false; }
  }
  // Offline claim token + cooldown: the first tab to claim a given lastSeen
  // grants; another tab/reload with the same lastSeen inside the cooldown is
  // blocked. After cooldown (crash before save) a fresh claim may grant.
  function offlineClaimDecision(lastSeen, existingClaim, now) {
    now = now || Date.now();
    if (!lastSeen) return { grant: false, claim: existingClaim || null, blocked: false };
    if (existingClaim && existingClaim.for === lastSeen && now - (existingClaim.at || 0) < 60000)
      return { grant: false, claim: existingClaim, blocked: true };
    return { grant: true, blocked: false,
      claim: { for: lastSeen, token: "c" + now + "-" + Math.floor(Math.random() * 1e9), at: now, cooldownUntil: now + 60000 } };
  }
  function deserialize(json, opts) {
    var s = newState();
    if (!json) return { state: s, offline: 0, migrated: false };
    try {
      var o = JSON.parse(json);
      if (!o || (o.v !== 1 && o.v !== 2)) return { state: s, offline: 0, migrated: false };
      var migrated = o.v === 1;
      for (var k in BUILDINGS) s.buildings[k] = clamp(Math.floor((o.buildings || {})[k] || 0), 0, BUILDINGS[k].max);
      for (var u in UPGRADES) s.upgrades[u] = clamp(Math.floor((o.upgrades || {})[u] || 0), 0, UPGRADES[u].max);
      var d = derived(s);
      s.coins = Math.max(0, +o.coins || 0); s.earned = Math.max(0, +o.earned || 0);
      s.logs = clamp(Math.floor(+o.logs || 0), 0, d.capacity);
      s.logValue = s.logs > 0 ? Math.max(0, +o.logValue || 0) : 0;
      s.stockpile = clamp(+o.stockpile || 0, 0, d.storageCap);
      s.stockpileValue = s.stockpile > 0 ? Math.max(0, +o.stockpileValue || s.stockpile * 13) : 0;
      s.planks = clamp(+o.planks || 0, 0, d.storageCap);
      s.plankValueTotal = s.planks > 0 ? Math.max(0, +o.plankValueTotal || s.planks * 26) : 0;
      s.sellMode = o.sellMode === "stockpile" ? "stockpile" : "raw";
      s.addons = {};
      for (var a in ADDONS) if ((o.addons || {})[a]) s.addons[a] = true;
      s.quest = clamp(Math.floor(o.quest || 0), 0, QUESTS.length);
      s.claimedQuests = Array.isArray(o.claimedQuests)
        ? o.claimedQuests.filter(function (id) { return QUESTS.some(function (q) { return q.id === id; }); })
        : QUESTS.slice(0, s.quest).map(function (q) { return q.id; }); // v1 migration
      s.stats = Object.assign(s.stats, o.stats || {}); s.muted = !!o.muted;
      if(o.goods) for(var gk in GOODS) s.goods[gk]=Math.max(0,Math.floor(+o.goods[gk]||0));
      if(Array.isArray(o.contracts)) s.contracts=o.contracts.filter(function(c){return c&&c.product&&c.qty>0;}).slice(0,3);
      s.contractSeq=+o.contractSeq||0;
      if(Array.isArray(o.animals)&&o.animals.length) s.animals=o.animals.slice(0,40).map(function(a,i){
        return {id:a.kind+i,kind:a.kind,x:clamp(+a.x||700,30,WORLD.w-30),y:clamp(+a.y||900,30,WORLD.h-30),
          dir:1,state:"graze",t:2,ready:Math.max(0,+a.ready||0),phase:i*1.3};});
      syncLivestock(s); ensureContracts(s);
      if (o.settings) s.settings = { sfx: clamp(+o.settings.sfx == null ? 0.8 : +o.settings.sfx, 0, 1),
        amb: clamp(+o.settings.amb == null ? 0.5 : +o.settings.amb, 0, 1), shake: o.settings.shake !== false };
      if (typeof o.time === "number") s.time = ((o.time % 1) + 1) % 1;
      if (Array.isArray(o.ledger)) s.ledger = o.ledger.slice(-30);
      if (o.player) { s.player.x = clamp(+o.player.x || WORLD.baseX, 30, WORLD.w - 30);
                      s.player.y = clamp(+o.player.y || WORLD.baseY, 30, WORLD.h - 30); }
      (o.felled || []).forEach(function (f) { var t = s.trees[f[0]]; if (t) { t.state = "stump"; t.timer = Math.max(1, f[1]); } });
      (o.damaged || []).forEach(function (f) { var t = s.trees[f[0]]; if (t && t.state === "alive") t.hp = clamp(f[1], 1, t.maxHp); });
      (o.pickups || []).slice(0, 200).forEach(function (pk) {
        if (pk && pk[2] > 0) s.pickups.push({ x: clamp(pk[0], 30, WORLD.w - 30), y: clamp(pk[1], 30, WORLD.h - 30),
          logs: Math.floor(pk[2]), value: Math.max(1, +pk[3] || 8) });
      });
      if (o.truck && s.buildings.depot) {
        s.truck = { state: o.truck.state === "away" ? "away" : "loading",
          cargo: clamp(+o.truck.cargo || 0, 0, d.truckCapacity),
          cargoValue: Math.max(0, +o.truck.cargoValue || 0), t: clamp(+o.truck.t || 0, 0, d.truckTripSec),
          wait: Math.max(0, +o.truck.wait || 0),
          sold: typeof o.truck.sold === "boolean" ? o.truck.sold
            : (o.truck.state === "away" && (+o.truck.t || 0) >= d.truckTripSec / 2) };
      }
      s.workersPaused = !!o.workersPaused; s.machinesPaused = s.workersPaused;
      s.clock = +o.clock || 0; s.bailoutDebt = Math.max(0, +o.bailoutDebt || 0);
      s.bailoutReadyAt = Math.max(0, +o.bailoutReadyAt || 0);
      s.throttleT = Math.max(0, +o.throttleT || 0); s.offlineClaim = o.offlineClaim || null;
      var savedWorkers = Array.isArray(o.workers) ? o.workers : null;
      var n = clamp(savedWorkers ? savedWorkers.length : (o.workerCount || 0), 0, 30);
      for (var i = 0; i < n; i++) {
        var w = mkWorker(i);
        if (savedWorkers && savedWorkers[i]) {
          w.x = clamp(+savedWorkers[i].x || w.x, 30, WORLD.w - 30);
          w.y = clamp(+savedWorkers[i].y || w.y, 30, WORLD.h - 30);
          w.carry = clamp(Math.floor(savedWorkers[i].carry || 0), 0, d.workerCarry);
          w.carryValue = w.carry > 0 ? Math.max(0, +savedWorkers[i].carryValue || 0) : 0;
          if (typeof savedWorkers[i].hue === "number") w.hue = savedWorkers[i].hue;
          w.age = typeof savedWorkers[i].age === "number" ? savedWorkers[i].age : RAMP_SEC; // pre-ramp saves: crew already trained
          w.state = w.carry > 0 ? "return" : "seek"; // cargo survives reload
        }
        s.workers.push(w);
      }
      var now = (opts && opts.now) || Date.now();
      var decision = offlineClaimDecision(o.lastSeen, opts && opts.offlineClaim, now);
      var offline = (o.lastSeen && decision.grant) ? offlineEarnings(s, (now - o.lastSeen) / 1000) : 0;
      if (offline > 0) { s.coins += offline; s.earned += offline; ledgerPush(s, offline, "offline", "offline:" + o.lastSeen); s.offlineClaim = decision.claim; }
      return { state: s, offline: offline, migrated: migrated, claim: decision.claim, offlineBlocked: decision.blocked };
    } catch (e) { return { state: s, offline: 0, migrated: false, corrupt: true }; }
  }

  var api = { WORLD: WORLD, SPECIES: SPECIES, BUILDINGS: BUILDINGS, UPGRADES: UPGRADES, ADDONS: ADDONS,
    QUESTS: QUESTS, SAVE_KEY: SAVE_KEY, newState: newState, derived: derived, tick: tick, chop: chop,
    buyUpgrade: buyUpgrade, build: build, buyAddon: buyAddon, hire: hire, upgradeCost: upgradeCost,
    buildingCost: buildingCost, workerCost: workerCost, nearestTree: nearestTree, moveToward: moveToward,
    obstacles: obstacles, questMetric: questMetric, offlineEarnings: offlineEarnings,
    offlineBreakdown: offlineBreakdown, machineStatus: machineStatus, workerStatus: workerStatus,
    truckThroughput: truckThroughput, WAGE_PER_MIN: WAGE_PER_MIN, OPEX: OPEX, GOLD_MARKER: GOLD_MARKER,
    PRICE_MUL_CAP: PRICE_MUL_CAP, OFFLINE_EFF: OFFLINE_EFF, CLAIM_TTL: CLAIM_TTL, RAMP_SEC: RAMP_SEC,
    emergencySell: emergencySell, bailoutStatus: bailoutStatus, BAILOUT_COOLDOWN: BAILOUT_COOLDOWN,
    workerEfficiency: workerEfficiency, sweepClaims: sweepClaims, SEASONS: SEASONS, GOODS: GOODS,
    seasonOf: seasonOf, proximityPrompt: proximityPrompt, collectAnimal: collectAnimal, ensureContracts: ensureContracts,
    offlineClaimDecision: offlineClaimDecision,
    serialize: serialize, deserialize: deserialize, isValidSave: isValidSave, zoneSpecies: zoneSpecies, dist: dist };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.TimberEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
