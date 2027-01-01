/* Motherlode Mine — Deep Mining World tests. Run: node motherlode-test.js */
"use strict";
const path = require("path");
const E = require(path.join(__dirname, "..", "motherlode-mine", "engine.js"));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; }
  else { fail++; console.log("FAIL:", name, extra !== undefined ? JSON.stringify(extra) : ""); }
}
function totalUnits(s) {
  let n = E.bagCount(s.player.bag) + E.bagCount(s.stockpile) + E.bagCount(s.crushed) + E.bagCount(s.ingots)
    + E.bagCount(s.assayed || {}) + E.bagCount(s.refined || {}) + E.bagCount(s.cutgems || {})
    + (s.pickups || []).length;
  s.piles.forEach(p => n += E.bagCount(p.bag));
  Object.values(s.carts).forEach(c => n += E.bagCount(c.cargo));
  s.workers.forEach(w => n += E.bagCount(w.bag));
  return n;
}
function run(s, seconds, dt) {
  dt = dt || 0.1;
  const ev = [];
  for (let t = 0; t < seconds; t += dt) { ev.length = 0; E.tick(s, dt, {}, ev); }
}
function richState() {
  const s = E.newState(42);
  s.money = 500000;
  return s;
}
function discoverAll(s) {
  E.FLOORS.forEach(f => { if (f.zone > 0) E.discoverNear(s, 1500, f.id, 5000, []); });
}

/* --- world structure --- */
{
  const s = E.newState(7);
  ok(E.FLOORS.filter(f => f.zone === 1).length === 2, "zone1 has 2 galleries");
  ok(E.FLOORS.filter(f => f.zone === 2).length === 2, "zone2 has 2 galleries");
  ok(E.FLOORS.filter(f => f.zone === 3).length === 2, "zone3 has 2 galleries");
  const ores = new Set(s.nodes.map(n => n.ore));
  ok(["coal", "iron", "copper", "gold", "starmetal"].every(o => ores.has(o)), "all 5 ores exist", [...ores]);
  ok(s.nodes.every(n => n.zone === E.floorById(n.floor).zone), "nodes on correct floors");
  ok(!E.canReach(s, "surface", "z2a"), "zone2 unreachable before lift2");
  ok(!E.canReach(s, "surface", "z3a"), "zone3 unreachable before lift3");
  ok(E.canReach(s, "surface", "z1b"), "zone1 reachable by ladder");
  s.builds.lift2 = true;
  ok(E.canReach(s, "surface", "z2b"), "zone2 reachable after lift2");
  ok(!E.canReach(s, "surface", "z3a"), "zone3 still gated after lift2 only");
  s.builds.lift3 = true;
  ok(E.canReach(s, "z1a", "z3b"), "zone3 reachable after lift3");
  const a = E.newState(99), b = E.newState(99);
  ok(JSON.stringify(a.nodes.map(n => [n.x, n.ore, n.amount])) ===
     JSON.stringify(b.nodes.map(n => [n.x, n.ore, n.amount])), "seeded world deterministic");
}

/* --- player mining loop --- */
{
  const s = E.newState(42);
  const node = s.nodes.find(n => n.floor === "z1a" && n.ore === "coal");
  s.player.floor = "z1a"; s.player.x = node.x; s.player.y = E.floorById("z1a").y;
  const ev = [];
  for (let i = 0; i < 30 && E.bagCount(s.player.bag) < 5; i++) {
    s.player.swingT = 0; E.doAction(s, ev);
  }
  ok(E.bagCount(s.player.bag) >= 5, "player mines coal by hand", E.bagCount(s.player.bag));
  ok(s.stats.minedByHand >= 5, "minedByHand tracked");
  ok(node.discovered, "mining discovers the vein");
  // deposit into cart atomically
  s.player.x = E.CART_X; const before = totalUnits(s);
  E.doAction(s, ev);
  ok(totalUnits(s) === before, "deposit conserves units");
  ok(E.bagCount(s.carts.z1a.cargo) > 0, "cart loaded");
  ok(E.bagCount(s.player.bag) === 0, "backpack emptied into cart");
  // send cart, it must arrive at stockpile with every unit
  const cargo = E.bagCount(s.carts.z1a.cargo);
  ok(E.sendCart(s, "z1a", ev), "cart sends");
  run(s, 60);
  ok(E.bagCount(s.stockpile) === cargo, "cart delivered all units to yard", [E.bagCount(s.stockpile), cargo]);
  ok(s.carts.z1a.state === "loading", "cart returned to loading");
  // sell raw
  const money0 = s.money;
  s.player.floor = "surface"; s.player.x = E.SELL_X; s.player.y = 260; s.sellMode = "raw";
  E.doAction(s, ev);
  ok(s.money > money0, "selling raw earns money", s.money - money0);
  ok(E.bagCount(s.stockpile) === 0, "stockpile emptied by sale");
}

/* --- pick tiers / durability --- */
{
  const s = E.newState(42);
  const gold = s.nodes.find(n => n.ore === "gold");
  s.builds.lift2 = true; s.builds.lift3 = true;
  s.player.floor = gold.floor; s.player.x = gold.x; s.player.y = E.floorById(gold.floor).y;
  ok(E.contextAction(s).id === "too-hard", "gold too hard for rusty pick");
  s.upgrades.pick = 2;
  ok(E.contextAction(s).id === "mine", "gold mineable with tier-2 pick");
  const star = s.nodes.find(n => n.ore === "starmetal");
  s.player.floor = star.floor; s.player.x = star.x; s.player.y = E.floorById(star.floor).y;
  ok(E.contextAction(s).id === "too-hard", "starmetal needs tier-3 pick");
  s.upgrades.pick = 3;
  ok(E.contextAction(s).id === "mine", "starmetal mineable with tier-3 pick");
}

/* --- processing chain values + bottleneck + staffing --- */
{
  const s = richState();
  E.build(s, "crusher"); E.build(s, "smelter");
  s.stockpile.copper = 20;
  run(s, 120); // unstaffed 40%: crusher 0.55*0.4=0.22/s -> ~26 units max, smelter slower
  const crushedPlusIngots = E.bagCount(s.crushed) + E.bagCount(s.ingots);
  ok(crushedPlusIngots > 0 && crushedPlusIngots <= 20, "crusher processed some ore", crushedPlusIngots);
  ok(totalUnits(s) === 20, "processing conserves units", totalUnits(s));
  ok(E.machineStatus(s).crusher === "running-slow" || E.machineStatus(s).crusher === "no-input",
     "unstaffed crusher is slow", E.machineStatus(s));
  // operator speeds it up
  const s2 = richState();
  E.build(s2, "crusher");
  E.hire(s2, "operator");
  s2.stockpile.iron = 60;
  run(s2, 60);
  const staffedOut = E.bagCount(s2.crushed);
  const s3 = richState();
  E.build(s3, "crusher");
  s3.stockpile.iron = 60;
  run(s3, 60);
  ok(staffedOut > E.bagCount(s3.crushed) * 1.8, "operator roughly doubles+ throughput",
     [staffedOut, E.bagCount(s3.crushed)]);
  ok(E.machineStatus(s2).staffed, "operator counted as staffed");
  // value chain: 10 copper raw vs crushed vs ingot
  function sellValue(bagName, mult) {
    const st = E.newState(1); st[bagName].copper = 10; st.money = 0;
    return E.sellStock(st, bagName === "stockpile" ? "raw" : bagName, []);
  }
  const raw = sellValue("stockpile"), cru = sellValue("crushed"), ing = sellValue("ingots");
  ok(raw === 260, "10 copper raw = $260", raw);
  ok(cru === Math.round(260 * E.CRUSH_MULT) && E.CRUSH_MULT === 1.25, "crushed = x1.25 (Grok Audit retune)", cru);
  ok(ing === Math.round(260 * E.INGOT_MULT) && E.INGOT_MULT === 1.7, "ingots = x1.7 (Grok Audit retune)", ing);
  // stall reasons
  const s4 = richState();
  ok(E.machineStatus(s4).crusher === "not-built", "stall: not-built");
  E.build(s4, "crusher");
  ok(E.machineStatus(s4).crusher === "no-input", "stall: no-input");
  s4.stockpile.coal = 5; s4.crushed.coal = E.derived(s4).storeCap;
  ok(E.machineStatus(s4).crusher === "output-full", "stall: output-full");
}

/* --- economy: no infinite multiplier, contracts prices-only --- */
{
  const s = richState();
  const d0 = E.derived(s);
  s.addons.contracts = 3;
  const d1 = E.derived(s);
  ok(d1.priceMult === 2.5 && Math.abs(d1.priceMultRaw - 3.375) < 0.001 && d1.priceMultCapped, "contracts price mult hard-capped x2.5 (raw 3.375)", d1.priceMult);
  ok(d1.crusherRate === d0.crusherRate && d1.smelterRate === d0.smelterRate, "contracts do not change machine rates");
  ok(d1.bagCap === d0.bagCap && d1.cartCap === d0.cartCap, "contracts do not change capacities");
  ok(E.wagePerMin(s) === 0, "no crew no wages");
  E.hire(s, "miner"); E.hire(s, "hauler"); E.hire(s, "operator");
  ok(E.wagePerMin(s) === 140, "wages 30+25+85=140/min (Re-Audit 02 operator)", E.wagePerMin(s));
  s.addons.festival = 1;
  ok(Math.abs(E.wagePerMin(s) - 112) < 0.01, "festival wages -20%", E.wagePerMin(s));
  // hire costs escalate, crew cap enforced
  const s2 = richState();
  const c1 = E.hireCost(s2, "miner");
  E.hire(s2, "miner");
  ok(E.hireCost(s2, "miner") > c1, "hire cost escalates");
  let hired = 1;
  while (E.hire(s2, "miner")) hired++;
  ok(hired === E.derived(s2).crewCap, "crew cap enforced", hired);
  // cannot spend below zero
  const s3 = E.newState(1); s3.money = 10;
  ok(!E.buyUpgrade(s3, "pick") && s3.money === 10, "cannot buy unaffordable upgrade");
  ok(!E.build(s3, "crusher"), "cannot build unaffordable");
}

/* --- worker role soak: 10 minutes, conservation, no stuck --- */
{
  const s = richState();
  s.builds.lift2 = true; s.builds.lift3 = true;
  s.upgrades.pick = 3; s.upgrades.bunk = 3; s.upgrades.cart = 2; s.upgrades.store = 2;
  E.build(s, "crusher"); E.build(s, "smelter");
  discoverAll(s);
  E.hire(s, "miner"); E.hire(s, "miner"); E.hire(s, "miner");
  E.hire(s, "hauler"); E.hire(s, "hauler"); E.hire(s, "operator");
  const ev = [];
  let maxStuck = 0, nan = false;
  for (let t = 0; t < 600; t += 0.1) {
    ev.length = 0; E.tick(s, 0.1, {}, ev);
    s.workers.forEach(w => {
      maxStuck = Math.max(maxStuck, w.stuck);
      if (!isFinite(w.x) || !isFinite(w.y)) nan = true;
    });
    if (!isFinite(s.money)) nan = true;
  }
  ok(!nan, "soak: no NaN");
  ok(maxStuck < 6, "soak: no worker stuck >=6s", maxStuck);
  ok(s.stats.minedTotal > 200, "soak: crew mined substantially", s.stats.minedTotal);
  const accounted = totalUnits(s) + s.stats.soldUnits;
  const produced = s.stats.minedTotal + (s.stats.rubble || 0);
  ok(accounted === produced, "soak: every produced unit accounted for",
     [accounted, produced]);
  ok(s.stats.ingotsMade > 0, "soak: ingots produced", s.stats.ingotsMade);
  // reservations: no node claimed by two workers (claimedBy is single) and claims match targets
  const claims = s.nodes.filter(n => n.claimedBy !== null).map(n => n.claimedBy);
  ok(new Set(claims).size === claims.length, "soak: node reservations unique");
  console.log("  soak: mined", s.stats.minedTotal, "ingots", s.stats.ingotsMade,
              "stock", E.bagCount(s.stockpile), "crushed", E.bagCount(s.crushed),
              "piles", s.piles.length, "money", Math.round(s.money));
}

/* --- resting when treasury empty, resumes on sale --- */
{
  const s = E.newState(42);
  s.money = 600; E.hire(s, "miner");
  discoverAll(s);
  s.money = 0.5;
  run(s, 30);
  ok(s.resting, "crew rests when treasury empty");
  ok(s.workers[0].state === "rest", "worker in rest state", s.workers[0].state);
  s.stockpile.iron = 20; s.sellMode = "raw";
  s.player.floor = "surface"; s.player.x = E.SELL_X; s.player.y = 260;
  E.doAction(s, []);
  ok(!s.resting && s.money >= 100, "sale >=$100 wakes crew", s.money);
}

/* --- missions order + idempotent rewards --- */
{
  const s = richState();
  const ev = [];
  s.stats.minedByHand = 5;
  run(s, 1);
  ok(s.claimedMissions.includes("m1"), "m1 claimed");
  const moneyAfter = s.money;
  run(s, 5);
  ok(s.ledger.filter(l => l.reason === "mission:m1").length === 1, "m1 reward paid once");
  // save/load must not re-pay
  const s2 = E.deserialize(E.serialize(s));
  run(s2, 3);
  ok(s2.ledger.filter(l => l.reason === "mission:m1").length <= 1, "no re-pay after reload");
  ok(E.MISSIONS.length === 14, "14 missions (Abyssal Vault pair appended)");
}

/* --- save round-trip + backup validity + old-save migration --- */
{
  const s = richState();
  s.builds.lift2 = true; E.build(s, "crusher");
  s.upgrades.pick = 2; s.addons.contracts = 1;
  E.hire(s, "miner"); E.hire(s, "hauler");
  discoverAll(s);
  run(s, 120);
  s.player.bag.gold = 3;
  const json = E.serialize(s);
  ok(E.isValidSave(json), "save validates");
  ok(!E.isValidSave("{corrupt"), "corrupt save rejected");
  ok(!E.isValidSave(JSON.stringify({ schema: 99 })), "wrong schema rejected");
  const s2 = E.deserialize(json);
  ok(Math.round(s2.money) === Math.round(s.money), "money round-trips");
  ok(s2.workers.length === 2, "workers round-trip");
  ok(s2.builds.lift2 && s2.builds.crusher, "builds round-trip");
  ok(s2.upgrades.pick === 2 && s2.addons.contracts === 1, "upgrades/addons round-trip");
  ok(s2.player.bag.gold === 3, "backpack round-trips");
  ok(totalUnits(s2) === totalUnits(s), "all units round-trip", [totalUnits(s2), totalUnits(s)]);
  ok(s2.stats.veinsFound === s.stats.veinsFound, "veins round-trip");
  // old pod save migration
  const old = JSON.stringify({ money: 4000, bestDepth: 500, wins: 1, cargo: [] });
  const mig = E.migrateOldSave(old);
  ok(mig && mig.money === 60 + Math.min(5000, 1000 + 1000 + 1000), "old save stake converted", mig && mig.money);
  ok(E.migrateOldSave("not json") === null, "bad old save -> null");
  const mig2 = E.migrateOldSave(JSON.stringify({ money: 99999999, bestDepth: 99999, wins: 9 }));
  ok(mig2.money === 5060, "migration bonus capped at 5000", mig2.money);
}

/* --- offline bounds --- */
{
  const s = richState();
  ok(E.offlineBreakdown(s, 7200).amount === 0, "no crew -> no offline");
  s.builds.lift2 = true; s.upgrades.pick = 1;
  E.build(s, "crusher");
  E.hire(s, "miner"); E.hire(s, "hauler");
  discoverAll(s);
  const ob = E.offlineBreakdown(s, 7200);
  ok(ob.amount > 0, "offline earns with crew", ob);
  const obLong = E.offlineBreakdown(s, 72 * 3600);
  ok(obLong.amount === ob.amount, "offline capped at 2h", [obLong.amount, ob.amount]);
  ok(E.offlineBreakdown(s, 30).amount === 0, "short absence -> nothing");
  // offline can never exceed gross value of bottleneck throughput
  ok(ob.amount <= ob.gross, "offline net <= gross");
}

/* --- hazards: cave-in telegraphed, no unit loss --- */
{
  const s = richState();
  s.builds.lift2 = true; s.builds.lift3 = true;
  s.hazardT = 0.05;
  run(s, 0.2);
  ok(!!s.cavein && s.cavein.phase === "warn", "cave-in warns first");
  const unitsBefore = totalUnits(s);
  s.player.floor = s.cavein.floor; s.player.x = s.cavein.x; s.player.y = E.floorById(s.cavein.floor).y;
  run(s, 4);
  ok(s.cavein === null, "cave-in resolves");
  ok(totalUnits(s) === unitsBefore + 2, "rubble gold chunks appear, nothing lost",
     [totalUnits(s), unitsBefore]);
}

/* --- lift ride + player vertical movement --- */
{
  const s = richState();
  s.builds.lift2 = true;
  s.player.x = E.WORLD.shaftX; s.player.floor = "surface"; s.player.y = 260;
  E.doAction(s, []); // lift-call boards if lift present
  ok(s.player.onLift, "player boards lift");
  E.doAction(s, []); // ride to next stop
  run(s, 8);
  ok(s.lift.y > 260, "lift descended", s.lift.y);
  ok(s.player.y === s.lift.y, "player rides lift platform");
  // ladder climb
  const s2 = E.newState(42);
  s2.player.x = 700; s2.player.floor = "surface"; s2.player.y = 260;
  const ev = [];
  for (let t = 0; t < 8; t += 0.1) E.tick(s2, 0.1, { x: 0, y: 1 }, ev);
  ok(s2.player.floor === "z1a", "ladder climbs down to z1a", s2.player.floor);
  for (let t = 0; t < 8; t += 0.1) E.tick(s2, 0.1, { x: 0, y: -1 }, ev);
  ok(s2.player.floor === "surface", "ladder climbs back up", s2.player.floor);
}

/* --- economy pacing sanity (bot) --- */
{
  // miner+hauler in zone1 should be net-positive but not explosive
  const s = E.newState(42);
  s.money = 2000;
  discoverAll(s);
  E.hire(s, "miner"); E.hire(s, "hauler");
  const money0 = s.money;
  run(s, 600);
  // sell everything raw at the end
  s.sellMode = "raw";
  const gained = E.sellStock(s, "raw", []);
  const net = (s.money - money0);
  console.log("  pacing: 10min miner+hauler net after wages + raw sale =", Math.round(net),
              "(mined", s.stats.minedTotal + ")");
  ok(s.stats.minedTotal > 60, "crew produces in zone1", s.stats.minedTotal);
  ok(net > -600, "crew not a money pit", net);
}

/* --- Grok Audit 01: processing ratio, offline ratio, recovery, ramp, TTL, idempotency --- */
{
  function lateState(processed, miners) {
    const s = E.newState(42); s.money = 100000000;
    s.builds = { crusher: processed, smelter: processed, lift2: true, lift3: true, conveyor: true, assay: true };
    s.upgrades = { pick: 4, backpack: 5, boots: 4, lamp: 4, cart: 5, bunk: 5, store: 5 };
    s.addons.contracts = 3; discoverAll(s);
    for (let i = 0; i < miners; i++) E.hire(s, "miner");
    E.hire(s, "hauler"); E.hire(s, "operator");
    s.workers.forEach(w => w.age = E.RAMP_SEC);
    return s;
  }
  function valueOf(s) {
    const pm = E.derived(s).priceMult;
    return s.money + E.bagValue(s.stockpile, 1) * pm + E.bagValue(s.crushed, E.CRUSH_MULT) * pm +
      E.bagValue(s.ingots, E.INGOT_MULT) * pm + E.bagValue(s.player.bag, 1) * pm +
      s.piles.reduce((t, p) => t + E.bagValue(p.bag, 1) * pm, 0) +
      Object.values(s.carts).reduce((t, c) => t + E.bagValue(c.cargo, 1) * pm, 0) +
      s.workers.reduce((t, w) => t + E.bagValue(w.bag, 1) * pm, 0);
  }
  function activeNet(processed, miners) {
    const s = lateState(processed, miners), v0 = valueOf(s), ev = [];
    for (let t = 0; t < 600; t += 0.1) {
      ev.length = 0; E.tick(s, 0.1, {}, ev);
      if (t % 30 < 0.1) E.sellStock(s, processed ? "best" : "raw", []);
    }
    E.sellStock(s, processed ? "best" : "raw", []);
    return { net: valueOf(s) - v0, state: s };
  }
  for (const miners of [1, 4]) {
    const raw = activeNet(false, miners), proc = activeNet(true, miners);
    const ratio = proc.net / raw.net;
    console.log("  audit mine processed/raw miners=" + miners + ":", Math.round(proc.net), "/", Math.round(raw.net), "=", ratio.toFixed(3));
    ok(raw.net > 0 && ratio <= 1.8, "processed net/min <=1.8x raw, miners=" + miners, ratio);
  }
  // offline <=25% of same-duration active net (late crew)
  const base = lateState(true, 4);
  const off = E.offlineBreakdown(base, 600).amount;
  const act = activeNet(true, 4).net;
  console.log("  audit mine offline/active:", off, "/", Math.round(act), "=", (off / act).toFixed(3));
  ok(act > 0 && off / act <= 0.25, "offline <=25% of active net (600s)", [off, act]);
  ok(E.OFFLINE_EFF === 0.18, "offline efficiency 18%");
}
// one-click wage recovery + bail-out loan repay
{
  const s = E.newState(42); s.money = 600; E.hire(s, "miner"); discoverAll(s);
  s.money = 0; s.resting = true; s.stockpile.gold = 10;
  const rec = E.emergencySell(s, []);
  ok(!s.resting && s.money >= 100 && rec.proceeds > 0 && E.bagCount(s.stockpile) === 0,
     "emergency sell recovers resting crew in one action", rec);
  const s2 = E.newState(42); s2.money = 600; E.hire(s2, "miner");
  s2.money = 0; s2.resting = true;
  const rec2 = E.emergencySell(s2, []);
  ok(!s2.resting && s2.money === 100 && rec2.advance === 100 && s2.bailoutDebt === 100 && s2.throttleT > 0,
     "bail-out advance recovers with no inventory (loan)", rec2);
  s2.stockpile.gold = 10; E.sellStock(s2, "raw", []);
  ok(s2.bailoutDebt < 100, "future earnings repay bail-out debt", s2.bailoutDebt);
}
// hiring ramp + claim TTL
ok(Math.abs(E.workerEfficiency({ age: 0 }) - 0.55) < 1e-9 &&
   E.workerEfficiency({ age: E.RAMP_SEC }) === 1, "new-worker efficiency ramp 55%->100%");
{
  const s = richState(); E.hire(s, "miner"); E.hire(s, "hauler");
  s.time = 1000;
  const orphan = s.nodes[0]; orphan.claimedBy = s.workers[0].id; orphan.claimedAt = 1000 - E.CLAIM_TTL - 1;
  s.workers[0].targetNode = orphan.id; s.workers[0].state = "goto";
  const fresh = s.nodes[1]; fresh.claimedBy = s.workers[1].id; fresh.claimedAt = 1000;
  s.piles.push({ id: 999, x: 900, floor: "z1a", bag: Object.assign(E.emptyBag(), { coal: 3 }),
                 claimedBy: s.workers[1].id, claimedAt: 1000 - E.CLAIM_TTL - 5 });
  s.workers[1].targetPile = 999; s.workers[1].state = "collect";
  ok(E.sweepClaims(s) === 2 && orphan.claimedBy === null && fresh.claimedBy === s.workers[1].id &&
     s.workers[0].targetNode === null && s.piles[0].claimedBy === null && s.workers[1].targetPile === null,
     "orphaned node/pile claims expire after TTL, fresh kept");
}
// offline claim token + cooldown idempotency
{
  const now = Date.now(), lastSeen = now - 3600 * 1000;
  const first = E.offlineClaimDecision(lastSeen, null, now);
  ok(first.grant && first.claim.token, "first offline claim grants with token");
  const second = E.offlineClaimDecision(lastSeen, first.claim, now + 1000);
  ok(!second.grant && second.blocked, "second tab/reload same lastSeen blocked by cooldown");
  const after = E.offlineClaimDecision(lastSeen, first.claim, now + 61000);
  ok(after.grant, "claim may re-grant after cooldown (crash-before-save)");
  const other = E.offlineClaimDecision(lastSeen + 5000, first.claim, now + 1000);
  ok(other.grant, "new lastSeen is a new claim");
}

// --- Grok Re-Audit 02: bail-out anti-farm, cart transit, operator payback ---
{
  const s = E.newState(42); s.money = 600; E.hire(s, "miner"); s.money = 0; s.resting = true;
  const r1 = E.emergencySell(s, []);
  ok(r1.advance === 100 && s.bailoutDebt === 100, "audit02: first bail-out advance granted", r1);
  s.money = 0; // spend it all, try to farm a second advance
  const r2 = E.emergencySell(s, []);
  ok(r2.advance === 0 && r2.advanceRejected === "debt-outstanding" && s.bailoutDebt === 100,
     "audit02: second bail-out while debt outstanding rejected", r2);
  // save/load preserves cooldown + debt
  const back = E.deserialize(E.serialize(s));
  ok(back.bailoutDebt === 100 && back.bailoutReadyAt === s.bailoutReadyAt &&
     E.bailoutStatus(back).cooldownLeft > 0, "audit02: save/load preserves bail-out cooldown");
  // repay fully but still inside cooldown -> still rejected
  back.bailoutDebt = 0; back.money = 0;
  const r3 = E.emergencySell(back, []);
  ok(r3.advance === 0 && r3.advanceRejected === "cooldown",
     "audit02: bail-out inside 1800s cooldown rejected even after repay", r3);
  // after cooldown + no debt -> allowed again
  back.time += E.BAILOUT_COOLDOWN + 1;
  const r4 = E.emergencySell(back, []);
  ok(r4.advance > 0 && back.bailoutDebt === r4.advance,
     "audit02: bail-out allowed after repay + cooldown", r4);
  // advance cap formula
  const big = E.newState(1); big.money = 100000;
  for (let i = 0; i < 3; i++) E.hire(big, "miner");
  const bs = E.bailoutStatus(big);
  ok(bs.cap === Math.min(500, Math.max(120, E.wagePerMin(big) * 5)) && bs.cap <= 500,
     "audit02: advance cap = min(500,max(120,wagePerMin*5))", bs);
}
{
  // cart transit resume: cargo+state+position conserved across save/load/offline
  const s = E.newState(7); s.builds.lift2 = true;
  s.carts.z1a.cargo.iron = 17; s.carts.z1a.state = "rising";
  s.carts.z1a.x = E.WORLD ? 300 : 300; s.carts.z1a.y = 500;
  const unitsBefore = totalUnits(s), moneyBefore = s.money;
  const back = E.deserialize(E.serialize(s));
  ok(back.carts.z1a.state === "rising" && back.carts.z1a.cargo.iron === 17 && back.carts.z1a.y === 500,
     "audit02: cart resumes in transit with cargo", back.carts.z1a);
  ok(totalUnits(back) === unitsBefore && back.money === moneyBefore,
     "audit02: cart cargo+money conserved across save/load");
  // ride it home: exactly 17 iron lands in stockpile, none duped/lost
  run(back, 30);
  ok(totalUnits(back) === unitsBefore, "audit02: cart delivery conserves units", totalUnits(back));
}
{
  const pb = E.operatorPaybackMin();
  console.log("  audit02 operator payback (min):", pb.toFixed(2));
  ok(pb >= 8 && pb <= 12, "audit02: operator payback 8-12 min", pb);
  ok(E.UNSTAFFED_RATE === 0.30 && E.ROLES.operator.wage === 85,
     "audit02: unstaffed 30%, operator wage $85");
}


/* --- expansion: Abyssal Vault zone 4 + new ores --- */
{
  const s = E.newState(7);
  ok(E.FLOORS.filter(f => f.zone === 4).length === 2, "zone4 has 2 galleries");
  ok(E.ZONES[4].name === "The Abyssal Vault" && E.ZONES[4].depth > E.ZONES[3].depth, "Abyssal Vault below Golden Dark");
  const z4ores = new Set(s.nodes.filter(n => n.zone === 4).map(n => n.ore));
  ok(["platinum", "moonstone", "voidcrystal"].every(o => z4ores.has(o)), "zone4 veins: platinum/moonstone/void", [...z4ores]);
  ok(s.nodes.filter(n => ["platinum", "moonstone", "voidcrystal"].includes(n.ore)).every(n => n.zone === 4),
     "new ores only in zone4 (old-zone veins unchanged)");
  const firstZ4 = s.nodes.findIndex(n => n.zone === 4);
  ok(s.nodes.slice(firstZ4).every(n => n.zone === 4), "zone4 nodes appended after old nodes (save ids stable)");
  ok(!E.canReach(s, "surface", "z4a"), "zone4 unreachable before lift4");
  s.money = 100000;
  ok(!E.build(s, "lift4") && s.money === 100000, "lift4 requires lift3 first, no charge on refusal");
  s.builds.lift2 = true; ok(E.build(s, "lift3"), "lift3 builds");
  ok(E.build(s, "lift4") && E.canReach(s, "surface", "z4b"), "zone4 reachable after lift4");
  ok(E.BUILDS.lift4.cost === 38000, "lift4 unlock cost $38k");
  const voidNode = s.nodes.find(n => n.ore === "voidcrystal");
  s.player.floor = voidNode.floor; s.player.x = voidNode.x; s.player.y = E.floorById(voidNode.floor).y;
  s.upgrades.pick = 3;
  ok(E.contextAction(s).id === "too-hard", "void crystal needs tier-4 pick");
  s.upgrades.pick = 4;
  ok(E.contextAction(s).id === "mine", "void crystal mineable with tier-4 pick");
  const plat = s.nodes.find(n => n.ore === "platinum");
  s.upgrades.pick = 3; s.player.floor = plat.floor; s.player.x = plat.x; s.player.y = E.floorById(plat.floor).y;
  ok(E.contextAction(s).id === "mine", "platinum mineable with tier-3 pick");
  ok(E.ORES.platinum.price > E.ORES.starmetal.price && E.ORES.voidcrystal.price > E.ORES.moonstone.price,
     "new ore prices ascend with depth");
  // zone4 hazard: cave-in rubble is moonstone chunks
  const hz = richState(); hz.builds.lift2 = hz.builds.lift3 = hz.builds.lift4 = true;
  hz.time = 2; hz.hazardT = 0.05; // floors[2] = z4a
  run(hz, 0.2);
  ok(hz.cavein && hz.cavein.floor === "z4a", "cave-in can strike Abyssal Vault", hz.cavein);
  const beforeHz = totalUnits(hz);
  hz.player.floor = "surface"; hz.player.x = 1000;
  run(hz, 4);
  ok(totalUnits(hz) === beforeHz + 2, "zone4 rubble adds exactly 2 units", [totalUnits(hz), beforeHz]);
  ok(hz.pickups.every(pk => pk.ore === "moonstone") || hz.piles.some(pl => pl.bag.moonstone > 0),
     "zone4 rubble is moonstone");
}

/* --- expansion: proximity auto-collect, chunk physics, pack weight --- */
{
  const s = E.newState(42);
  s.player.floor = "z1a"; s.player.x = 1000; s.player.y = E.floorById("z1a").y;
  const bag = E.emptyBag(); bag.coal = 5; bag.gold = 5;
  s.piles.push({ id: 901, x: 1080, floor: "z1a", bag, claimedBy: null });
  const ev = [];
  for (let t = 0; t < 0.2; t += 0.1) E.tick(s, 0.1, {}, ev);
  ok(s.player.bag.gold === 3 && s.player.bag.coal === 0, "walk near pile: magnet-collects best ore first", s.player.bag);
  ok(ev.some(e => e.type === "collect" && e.ore === "gold"), "collect event emitted for pop/label/sound");
  run(s, 2);
  ok(E.bagCount(s.player.bag) === 10 && s.piles.length === 0, "pile fully auto-collected into pack");
  ok(s.stats.collected === 10, "collected stat tracked");
  // far pile untouched
  const far = E.newState(42);
  far.player.floor = "z1a"; far.player.x = 1000; far.player.y = E.floorById("z1a").y;
  const fb = E.emptyBag(); fb.gold = 4;
  far.piles.push({ id: 902, x: 1600, floor: "z1a", bag: fb, claimedBy: null });
  run(far, 2);
  ok(E.bagCount(far.player.bag) === 0 && E.bagCount(far.piles[0].bag) === 4, "far pile not collected");
  // full pack: nothing lost, loot stays
  const full = E.newState(42);
  full.player.floor = "z1a"; full.player.x = 1000; full.player.y = E.floorById("z1a").y;
  full.player.bag.coal = 10;
  const gb = E.emptyBag(); gb.gold = 5;
  full.piles.push({ id: 903, x: 1050, floor: "z1a", bag: gb, claimedBy: null });
  run(full, 1);
  ok(E.bagCount(full.piles[0].bag) === 5 && full.player.bag.gold === 0, "full pack leaves pile intact");
  // chunks: bounce/settle far away, conserve units, settle into pile eventually
  const ch = E.newState(42); // player on surface, chunks underground
  E.spawnPickups(ch, "gold", 3, 1500, "z1a");
  ok(ch.pickups.length === 3 && ch.pickups[0].vy < 0, "chunks pop out with upward velocity");
  run(ch, 3);
  ok(totalUnits(ch) === 3, "chunks conserve units while settling", totalUnits(ch));
  ok(ch.pickups.every(pk => pk.settled && pk.y === E.floorById("z1a").y - 9), "chunks settle on gallery floor");
  run(ch, 4);
  ok(ch.pickups.length === 0 && ch.piles.some(pl => pl.bag.gold === 3), "settled chunks merge into hauler pile");
  // chunks magnet-pop when avatar near
  const mg = E.newState(42);
  mg.player.floor = "z1a"; mg.player.x = 1000; mg.player.y = E.floorById("z1a").y;
  E.spawnPickups(mg, "moonstone", 3, 1090, "z1a");
  run(mg, 2);
  ok(mg.player.bag.moonstone === 3 && mg.pickups.length === 0, "nearby chunks magnet into pack");
  // mining spill becomes chunks
  const sp = E.newState(42);
  const node = sp.nodes.find(n => n.floor === "z1a" && n.ore === "coal" && n.x > 900);
  sp.player.floor = "z1a"; sp.player.x = node.x; sp.player.y = E.floorById("z1a").y;
  sp.player.bag.iron = 10;
  for (let i = 0; i < 6 && sp.pickups.length === 0; i++) { sp.player.swingT = 0; E.doAction(sp, []); }
  ok(sp.pickups.length >= 1, "full-pack mining spill pops out as chunks", sp.pickups.map(pk => pk.ore));
  // weight slows avatar
  function walkDist(load) {
    const w = E.newState(42);
    w.player.floor = "z1a"; w.player.x = 1000; w.player.y = E.floorById("z1a").y;
    if (load) w.player.bag.platinum = 10;
    for (let t = 0; t < 1; t += 0.1) E.tick(w, 0.1, { x: 1, y: 0 }, []);
    return w.player.x - 1000;
  }
  const emptyD = walkDist(false), heavyD = walkDist(true);
  const hs = E.newState(1); hs.player.bag.platinum = 10;
  ok(E.bagWeight(hs.player.bag) === 30 && E.derived(hs).weightKg === 30, "pack weight in kg");
  ok(E.derived(hs).speedMult === 0.75, "full platinum pack slows 25%", E.derived(hs).speedMult);
  ok(heavyD < emptyD * 0.82 && heavyD > 0, "heavy pack measurably slows walking", [heavyD, emptyD]);
}

/* --- expansion: proximity prompts, no auto-sell --- */
{
  const s = richState();
  s.player.floor = "surface"; s.player.y = 260;
  s.player.x = E.REFINERY_X;
  ok(E.contextAction(s).id === "machine" && E.contextAction(s).machine === "refinery", "near refinery: one-tap prompt");
  s.player.x = E.GEMCUTTER_X;
  ok(E.contextAction(s).machine === "gemcutter", "near gem cutter: one-tap prompt");
  s.player.x = E.ASSAYER_X;
  ok(E.contextAction(s).machine === "assayer", "near assayer: one-tap prompt");
  s.player.x = E.BOARD_X;
  ok(E.contextAction(s).id === "board", "near mission board: one-tap prompt");
  s.player.x = E.SELL_X;
  ok(E.contextAction(s).id === "sell", "near ore yard: SELL prompt (nearest station wins)");
  E.hire(s, "miner");
  s.workers[0].x = 850; s.workers[0].floor = "surface"; s.workers[0].y = 260;
  s.player.x = 850;
  ok(E.contextAction(s).id === "crew", "near crew: talk prompt");
  const ev = [];
  s.player.x = E.BOARD_X; E.doAction(s, ev);
  s.player.x = E.REFINERY_X; E.doAction(s, ev);
  s.player.x = 850; E.doAction(s, ev);
  ok(ev.map(e => e.type).join(",") === "board,machine,crew-talk", "one-tap prompt events fire", ev.map(e => e.type));
  ok(ev[1].stall === "not-built", "machine prompt reports stall state");
  // walking near sell/machine never auto-sells or auto-runs anything
  const ns = E.newState(42);
  ns.stockpile.gold = 5; ns.player.x = E.SELL_X;
  const money0 = ns.money;
  run(ns, 2);
  ok(ns.stockpile.gold === 5 && ns.money === money0, "proximity alone never auto-sells");
}

/* --- expansion: refinery / gem cutter / assayer economy --- */
{
  ok(E.REFINED_MULT <= 1.8 && E.CUT_MULT <= 1.8 && E.ASSAYED_MULT <= 1.8 && E.PROCESSED_MULT_CAP === 1.8,
     "all processed tiers <=1.8x raw");
  const cap = richState(); cap.addons.contracts = 3;
  ok(E.derived(cap).priceMult <= 8 && E.derived(cap).priceMult === 2.5, "price multiplier capped (2.5 <= 8)");
  // assayer: precious only
  const a = richState(); E.build(a, "assayer");
  a.stockpile.gold = 10; a.stockpile.coal = 10;
  ok(E.machineStatus(a).assayer === "running-slow", "assayer stall: running-slow unstaffed");
  run(a, 60);
  ok(a.assayed.gold > 0 && a.stockpile.coal === 10 && totalUnits(a) === 20,
     "assayer certifies precious only, conserves units", [a.assayed.gold, totalUnits(a)]);
  // gem cutter: gems only, from crushed
  const g = richState(); E.build(g, "gemcutter");
  g.crushed.moonstone = 10; g.crushed.copper = 10;
  run(g, 60);
  ok(g.cutgems.moonstone > 0 && g.crushed.copper === 10 && totalUnits(g) === 20,
     "gem cutter cuts gems only, conserves units", [g.cutgems.moonstone, totalUnits(g)]);
  // refinery: best ingots first
  const r = richState(); E.build(r, "refinery");
  r.ingots.copper = 10; r.ingots.platinum = 10;
  run(r, 60);
  ok(r.refined.platinum > 0 && r.refined.copper === 0 && totalUnits(r) === 20,
     "refinery refines best ingots first, conserves units", [r.refined.platinum, totalUnits(r)]);
  // stall labels + capacity
  const st = richState();
  ok(E.machineStatus(st).refinery === "not-built" && E.machineStatus(st).gemcutter === "not-built"
     && E.machineStatus(st).assayer === "not-built", "new machines stall: not-built");
  E.build(st, "refinery");
  ok(E.machineStatus(st).refinery === "no-input", "refinery stall: no-input");
  st.ingots.platinum = 1; st.refined.coal = E.derived(st).storeCap;
  ok(E.machineStatus(st).refinery === "output-full", "refinery stall: output-full at yard capacity");
  // opex is charged while running
  const ox = richState(); E.build(ox, "refinery"); ox.ingots.platinum = 50;
  const oxMoney = ox.money; run(ox, 10);
  ok(ox.money < oxMoney && oxMoney - ox.money >= 7 && oxMoney - ox.money <= 9,
     "refinery opex ~$0.80/s while running", oxMoney - ox.money);
  // exact tier sale values + no duplicate sale + premium mode
  function tierValue(bagName, mode, ore, n) {
    const t = E.newState(1); t.money = 0; t[bagName][ore] = n;
    const first = E.sellStock(t, mode, []);
    const second = E.sellStock(t, mode, []);
    return [first, second];
  }
  ok(tierValue("refined", "refined", "platinum", 10)[0] === 6840, "10 refined platinum = 3800x1.8");
  ok(tierValue("cutgems", "cutgems", "voidcrystal", 10)[0] === 17100, "10 cut void = 9500x1.8");
  ok(tierValue("assayed", "assayed", "gold", 10)[0] === 1350, "10 assayed gold = 900x1.5");
  ok(tierValue("refined", "refined", "platinum", 10)[1] === 0, "repeat sale pays 0 (no duplicate sale)");
  const prem = E.newState(1); prem.money = 0;
  prem.stockpile.coal = 10; prem.crushed.coal = 10; prem.refined.gold = 2; prem.cutgems.moonstone = 1;
  const premGain = E.sellStock(prem, "premium", []);
  ok(premGain === Math.round(180 * 1.8) + Math.round(560 * 1.8) && prem.stockpile.coal === 10 && prem.crushed.coal === 10,
     "premium mode sells top tiers only", premGain);
  const best = E.newState(1); best.money = 0;
  best.stockpile.coal = 1; best.assayed.gold = 1; best.refined.gold = 1; best.cutgems.moonstone = 1;
  E.sellStock(best, "best", []);
  ok(totalUnits(best) === 0, "best mode sells every tier");
  // all machines together: conservation + inventory value never exceeds 1.8x raw
  const all = richState();
  ["crusher", "assayer", "smelter", "refinery", "gemcutter"].forEach(k => E.build(all, k));
  all.stockpile.gold = 20; all.stockpile.platinum = 20; all.stockpile.moonstone = 20;
  all.stockpile.voidcrystal = 20; all.stockpile.copper = 20;
  all.crushed.moonstone = 10; all.ingots.platinum = 10;
  const units0 = totalUnits(all);
  const rawValue = E.bagValue(all.stockpile, 1) + E.bagValue(all.crushed, 1) + E.bagValue(all.ingots, 1);
  run(all, 300);
  ok(totalUnits(all) === units0, "all machines conserve every unit", [totalUnits(all), units0]);
  const invValue = E.bagValue(all.stockpile, 1) + E.bagValue(all.crushed, E.CRUSH_MULT)
    + E.bagValue(all.assayed, E.ASSAYED_MULT) + E.bagValue(all.ingots, E.INGOT_MULT)
    + E.bagValue(all.refined, E.REFINED_MULT) + E.bagValue(all.cutgems, E.CUT_MULT);
  ok(invValue <= rawValue * 1.8 + 1, "processed inventory value <=1.8x raw", [Math.round(invValue), rawValue]);
  ok(E.bagCount(all.refined) + E.bagCount(all.cutgems) + E.bagCount(all.assayed) > 0,
     "new machines actually produce", [E.bagCount(all.refined), E.bagCount(all.cutgems), E.bagCount(all.assayed)]);
  // emergency sell sweeps new tiers + chunks
  const em = E.newState(42); em.money = 0; em.resting = true;
  em.refined.platinum = 2; em.cutgems.moonstone = 1; em.assayed.gold = 3;
  E.spawnPickups(em, "voidcrystal", 2, 1000, "surface");
  const rec = E.emergencySell(em, []);
  ok(rec.proceeds > 0 && totalUnits(em) === 0 && !em.resting, "emergency sell sweeps new tiers + chunks", rec);
  ok(E.operatorPaybackMin() >= 8 && E.operatorPaybackMin() <= 12, "operator payback still sane");
}

/* --- expansion: save migration (old save never wiped) + new round-trip --- */
{
  const oldSave = JSON.stringify({
    schema: 1, seed: 42, time: 5000, money: 12345, totalEarned: 99999,
    player: { x: 1000, floor: "z3a", bag: { gold: 2 }, pickWear: 5 },
    stockpile: { copper: 7 }, crushed: {}, ingots: { gold: 1 },
    upgrades: { pick: 3 }, builds: { crusher: true, lift2: true, lift3: true }, addons: {},
    workers: [{ role: "miner", name: "Ada", bag: { coal: 1 } }],
    piles: [], carts: [], nodes: [[0, 5, 1]], mission: 12, claimedMissions: ["m1"],
    stats: { minedByHand: 50 }, settings: {}, sellMode: "best", lastSeen: 0
  });
  ok(E.isValidSave(oldSave), "pre-expansion save still validates");
  const mig = E.deserialize(oldSave);
  ok(mig.money === 12345 && mig.player.bag.gold === 2 && mig.stockpile.copper === 7 && mig.ingots.gold === 1,
     "old save money/ore preserved exactly");
  ok(mig.player.floor === "z3a" && mig.workers.length === 1 && mig.mission === 12,
     "old save position/crew/mission preserved");
  ok(mig.builds.lift4 === false && E.bagCount(mig.refined) === 0 && mig.pickups.length === 0
     && mig.player.bag.voidcrystal === 0, "new fields default safely on old save");
  ok(mig.nodes[0].amount === 5 && mig.nodes[0].discovered, "old node state maps to same node id");
  mig.money = 50000;
  ok(E.build(mig, "lift4"), "migrated save can build Abyssal lift");
  run(mig, 5);
  ok(isFinite(mig.money), "migrated save ticks cleanly");
  // new-state round-trip incl zone4 + tiers + chunks
  const s = richState();
  s.builds.lift2 = s.builds.lift3 = s.builds.lift4 = true;
  s.player.floor = "z4b"; s.player.y = E.floorById("z4b").y; s.player.x = 1200;
  s.refined.platinum = 2; s.cutgems.voidcrystal = 1; s.assayed.gold = 3;
  s.player.bag.moonstone = 2; s.stats.zone4Reached = 1; s.stats.collected = 9;
  E.spawnPickups(s, "moonstone", 2, 1500, "z4a");
  const back = E.deserialize(E.serialize(s));
  ok(back.player.floor === "z4b" && back.refined.platinum === 2 && back.cutgems.voidcrystal === 1
     && back.assayed.gold === 3 && back.player.bag.moonstone === 2, "new tiers + zone4 position round-trip");
  ok(back.pickups.length === 2 && back.pickups[0].ore === "moonstone", "dropped chunks round-trip");
  ok(back.stats.zone4Reached === 1 && back.stats.collected === 9, "new stats round-trip");
  ok(totalUnits(back) === totalUnits(s), "all units round-trip with expansion", [totalUnits(back), totalUnits(s)]);
}

/* --- first30s + save integrity (polish2 audit) --- */
{
  // Boot-to-first-ore route at real speeds: spawn -> ladder -> climb -> vein -> auto-mine range.
  const s = E.newState(20270101);
  ok(s.player.floor === "surface" && E.tutorialHint(s).floor === "surface" &&
     E.tutorialHint(s).x === 700, "first hint arrows to the ladder, not a floor you are not on");
  ok(E.contextAction(s).id !== "mine", "surface idle button does not promise MINE");
  let t = 0; const dt = 1 / 60, ev = [];
  const step = inp => { E.tick(s, dt, inp, ev); t += dt; };
  while (Math.abs(s.player.x - 700) > 5 && t < 10) step({ x: -1, y: 0 });
  while (s.player.floor !== "z1a" && t < 15) step({ x: 0, y: 1 });
  const hint = E.tutorialHint(s);
  ok(hint.floor === "z1a" && hint.x > 700, "underground hint targets a vein on this floor", hint);
  while (Math.abs(s.player.x - hint.x) > 60 && t < 20) step({ x: Math.sign(hint.x - s.player.x), y: 0 });
  ok(E.contextAction(s).id === "mine", "walking to the hinted vein reaches auto-mine range");
  let firstOre = null;
  while (t < 20 && E.bagCount(s.player.bag) < 5) {
    if (E.contextAction(s).id === "mine" && s.player.swingT <= 0) {
      E.doAction(s, ev);
      if (firstOre === null && E.bagCount(s.player.bag) > 0) firstOre = t;
    }
    step({ x: 0, y: 0 });
  }
  ok(firstOre !== null && firstOre <= 15, "first ore within 15s of entering", firstOre);
  ok(E.bagCount(s.player.bag) >= 5 && t <= 15, "mission 1 (5 ore) done within 15s", t);

  // Type-corrupt but schema-valid saves: repair, never throw, keep the good fields.
  const corrupt = [
    ["nodes/workers objects", { nodes: {}, workers: {} }],
    ["claimedMissions string", { claimedMissions: "m1" }],
    ["null entries", { pickups: [null], piles: [null], carts: [null], workers: [null], nodes: [null, "x"] }],
    ["settings/ledger strings", { settings: "x", ledger: "x" }],
    ["bad floors", { piles: [{ x: 100, floor: "nope", bag: { coal: 3 } }],
                     pickups: [{ ore: "coal", x: 100, floor: "nope" }],
                     player: { x: 100, floor: "nope", bag: {} } }],
    ["dup claimed", { claimedMissions: ["m1", "m1", "m1"], mission: 1 }],
    ["proto cart", { carts: [{ floor: "__proto__", cargo: { coal: 1 }, state: "rising", x: 1, y: 2 }] }],
    ["string bag values", { player: { x: 100, floor: "surface", bag: { coal: "7", iron: -3 } } }],
  ];
  for (const [name, extra] of corrupt) {
    const raw = JSON.stringify(Object.assign(
      { schema: 1, money: 777, upgrades: {}, builds: {} }, extra));
    let d = null, threw = false;
    try { d = E.deserialize(raw); E.tick(d, 0.1, { x: 0, y: 0 }, []); E.serialize(d); }
    catch (e) { threw = true; }
    ok(!threw && d && d.money === 777, "corrupt save repaired, money kept: " + name);
  }
  ok(!({}).cargo && !({}).state, "__proto__ cart floor does not pollute Object.prototype");
  const dup = E.deserialize(JSON.stringify({ schema: 1, money: 5, upgrades: {}, builds: {},
    claimedMissions: ["m1", "m1"], settings: "x", ledger: "x" }));
  ok(dup.claimedMissions.length === 1, "duplicate claimed missions deduped");
  ok(dup.settings.sfx === 0.8 && dup.settings.shake === true && Array.isArray(dup.ledger),
     "corrupt settings/ledger reset to safe defaults");
  // Earning after a repaired save must not crash on the ledger (latent pre-fix crash).
  dup.stockpile.coal = 5; dup.sellMode = "raw"; dup.player.x = E.SELL_X;
  ok(E.sellStock(dup, "raw", []) > 0 && dup.money > 5, "repaired save can sell and earn");
  // No duplication across save/load cycles, ledger seq stays monotonic.
  const cyc = E.newState(20270101);
  cyc.money = 500; cyc.player.bag.coal = 3; cyc.stockpile.iron = 4;
  E.spawnPickups(cyc, "coal", 2, 1000, "z1a");
  const units0 = totalUnits(cyc);
  let cur = cyc;
  for (let i = 0; i < 3; i++) cur = E.deserialize(E.serialize(cur));
  ok(totalUnits(cur) === units0 && cur.money === 500, "3 save/load cycles duplicate nothing",
     [totalUnits(cur), units0, cur.money]);
  const seqs = cur.ledger.map(e => e.seq);
  ok(new Set(seqs).size === seqs.length, "ledger seqs unique after reloads");
  // Old pod-game migration with garbage numbers must not produce NaN money.
  const migBad = E.migrateOldSave(JSON.stringify({ money: "lots", bestDepth: null, wins: "x" }));
  ok(migBad && isFinite(migBad.money) && migBad.money === 60, "migration garbage -> clean stake", migBad && migBad.money);
}

console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
