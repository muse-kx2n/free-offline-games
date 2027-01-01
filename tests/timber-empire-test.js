const E = require("../files/arcade/timber-empire/engine.js");
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log("FAIL:", name); } }
function sim(s, seconds, input) {
  let ev = [];
  for (let t = 0; t < seconds; t += 1 / 30) ev = ev.concat(E.tick(s, 1 / 30, input || { mx: 0, my: 0 }));
  return ev;
}

// world gen
let s = E.newState(42);
ok(s.trees.length >= 200, "forest has 200+ trees: " + s.trees.length);
ok(s.trees.every(t => E.dist(t.x, t.y, E.WORLD.baseX, E.WORLD.baseY) >= 300), "clearing around base");
ok(new Set(s.trees.map(t => t.sp)).size >= 6, "multiple species zones");
ok(E.zoneSpecies(2300, 300) === "frost" && E.zoneSpecies(2300, 1600) === "ember", "addon groves placed");
const s2 = E.newState(42);
ok(s.trees[10].x === s2.trees[10].x, "seeded forest deterministic");

// walk + chop + backpack + sell loop
s = E.newState(7);
const tree = E.nearestTree(s, s.player.x, s.player.y, 1e9, false);
s.player.x = tree.x; s.player.y = tree.y + 40;
let felled = null;
for (let i = 0; i < 10 && !felled; i++) { const r = E.chop(s, []); if (r && r.felled) felled = r; sim(s, 0.36); }
ok(!!felled, "avatar chops tree down");
ok(s.logs > 0 && s.logs <= E.derived(s).capacity, "logs in backpack: " + s.logs);
ok(tree.state === "falling", "tree falls");
const coinsBefore = s.coins;
s.player.x = E.WORLD.baseX; s.player.y = E.WORLD.baseY;
sim(s, 0.2);
ok(s.logs === 0 && s.coins > coinsBefore, "sell at base pays coins");
ok(s.stats.soldLogs > 0, "sold logs stat");

// backpack cap + overflow pickup
s = E.newState(7); s.logs = E.derived(s).capacity; s.logValue = 80;
const t2 = E.nearestTree(s, 400, 400, 1e9, false); t2.hp = 1;
s.player.x = t2.x; s.player.y = t2.y + 30;
const r2 = E.chop(s, []);
ok(r2.felled && r2.take === 0 && s.pickups.length === 1, "full backpack drops overflow pickup");
s.logs = 0; s.logValue = 0; sim(s, 0.2);
ok(s.logs === E.derived(s).capacity && s.pickups.length === 1, "pickup collected up to capacity, rest stays");

// regrow
sim(s, E.SPECIES[t2.sp].regrow + 2);
ok(t2.state === "alive" && t2.hp === t2.maxHp, "tree regrows");

// upgrades & costs
s = E.newState(1); s.coins = 100000;
ok(E.buyUpgrade(s, "axe") && E.derived(s).axeDmg === 2, "axe upgrade +damage");
ok(E.buyUpgrade(s, "backpack") && E.derived(s).capacity === 18, "backpack +8");
ok(E.buyUpgrade(s, "boots") && E.derived(s).speed > 235, "boots faster");
const c1 = E.upgradeCost(s, "axe"); E.buyUpgrade(s, "axe");
ok(E.upgradeCost(s, "axe") > c1, "upgrade costs scale");
s.coins = 0; ok(!E.buyUpgrade(s, "axe"), "cannot buy broke");

// double everything: PRICES only, never machine/worker rates (no multiplier-squared)
s = E.newState(1); s.coins = 1000000; s.buildings.sawmill = 2; s.buildings.depot = 2;
const sawBefore = E.derived(s).sawRate, truckBefore = E.truckThroughput(s), chopBefore = E.derived(s).workerChopTime;
E.buyUpgrade(s, "double");
ok(E.derived(s).doubleMul === 2 && E.derived(s).priceMul >= 2, "double = x2 prices");
ok(E.derived(s).sawRate === sawBefore && E.truckThroughput(s) === truckBefore &&
   E.derived(s).workerChopTime === chopBefore, "double does NOT speed machines/workers");
E.buyUpgrade(s, "double");
ok(E.derived(s).doubleMul === 4, "double prices stack x4");

// buildings & gating
s = E.newState(1); s.coins = 1000000;
ok(!E.build(s, "factory"), "factory needs sawmill");
ok(E.build(s, "sawmill") && E.build(s, "factory"), "build sawmill then factory");
ok(E.derived(s).sawRate > 0 && Math.abs(E.derived(s).plankValue - 36.4) < 0.01, "factory plank value x1.4/level (Grok Audit retune)");
ok(E.build(s, "huts") && E.derived(s).workerCap === 3, "huts +2 worker cap");
ok(E.build(s, "warehouse") && E.derived(s).storageCap === 270, "warehouse storage");
ok(E.build(s, "depot") && E.truckThroughput(s) > 0 && E.derived(s).truckCapacity === 30, "depot truck capacity/throughput");
ok(E.build(s, "conveyor") && E.derived(s).vacuumR > 100, "conveyor vacuum");

// workers AI: hire, chop, haul, earn
s = E.newState(3); s.coins = 1000;
ok(E.hire(s) && s.workers.length === 1, "hire worker");
ok(!E.hire(s), "worker cap enforced (1 without huts)");
const startCoins = s.coins;
sim(s, 90);
ok(s.coins > startCoins, "worker earns by chopping+hauling+selling: +" + (s.coins - startCoins));
ok(s.stats.trees > 0, "worker felled trees");

// workers + sawmill + factory + depot pipeline
s = E.newState(5); s.coins = 100000;
E.build(s, "sawmill"); E.build(s, "huts"); E.build(s, "huts"); E.build(s, "depot");
E.hire(s); E.hire(s); E.hire(s);
const c0 = s.coins;
sim(s, 180);
ok(s.stats.soldPlanks > 0, "planks produced & truck-sold: " + Math.floor(s.stats.soldPlanks));
ok(s.coins > c0, "factory pipeline profitable");

// pathing: moveToward + obstacle steering
const o = { x: 0, y: 500, dir: 1 };
let arrived = false;
for (let i = 0; i < 600 && !arrived; i++) arrived = E.moveToward(o, 500, 500, 200, 1 / 30, [{ x: 250, y: 500, r: 60 }]);
ok(arrived && Math.abs(o.x - 500) < 8, "pathing reaches target around obstacle");

// quests
s = E.newState(9); s.stats.trees = 5;
const ev = sim(s, 0.1);
ok(s.quest >= 1 && ev.some(e => e.type === "quest"), "quest completes + reward event");

// addons lock groves
s = E.newState(11); s.coins = 100000;
const frostTree = s.trees.find(t => t.sp === "frost");
ok(!!frostTree, "frost trees exist");
s.player.x = frostTree.x; s.player.y = frostTree.y + 30;
ok(E.chop(s, []) === null || E.nearestTree(s, s.player.x, s.player.y, 92, false)?.sp !== "frost", "frost locked before addon");
ok(E.buyAddon(s, "frost"), "buy frost addon");
ok(E.nearestTree(s, s.player.x, s.player.y, 92, false).sp === "frost", "frost unlocked after addon");

// economy sim: greedy player loop 10 minutes (walk-chop-sell-upgrade-hire-build)
s = E.newState(2027);
let guard = 0;
while (s.time !== undefined && guard++ < 30 * 600) {
  const d = E.derived(s);
  // spend greedily
  if (s.workers.length < d.workerCap && s.coins >= E.workerCost(s) + 20) E.hire(s);
  else if (!s.buildings.huts && s.coins >= E.buildingCost(s, "huts")) E.build(s, "huts");
  else if (!s.buildings.sawmill && s.coins >= E.buildingCost(s, "sawmill")) E.build(s, "sawmill");
  else if (!s.buildings.depot && s.buildings.sawmill && s.coins >= E.buildingCost(s, "depot")) E.build(s, "depot");
  else if (s.coins >= (E.upgradeCost(s, "backpack") || 1e18)) E.buyUpgrade(s, "backpack");
  else if (s.coins >= (E.upgradeCost(s, "axe") || 1e18)) E.buyUpgrade(s, "axe");
  // decide target
  let tx, ty;
  if (s.logs >= d.capacity) { tx = E.WORLD.baseX; ty = E.WORLD.baseY; }
  else {
    const t = E.nearestTree(s, s.player.x, s.player.y, 1e9, false);
    tx = t.x; ty = t.y + 36;
    if (E.dist(s.player.x, s.player.y, t.x, t.y) < 80) E.chop(s, []);
  }
  const dx = tx - s.player.x, dy = ty - s.player.y, m = Math.hypot(dx, dy) || 1;
  E.tick(s, 1 / 30, { mx: dx / m, my: dy / m });
  if (guard % 1800 === 0 && s.logs > 0) { /* periodic base trip handled by full backpack */ }
}
console.log("10min sim: coins", Math.floor(s.coins), "earned", Math.floor(s.earned),
  "workers", s.workers.length, "buildings", JSON.stringify(s.buildings), "quest", s.quest);
ok(s.earned > 3000, "10-min economy grows empire (earned " + Math.floor(s.earned) + ")");
ok(s.workers.length >= 2, "sim hired workers");
ok(s.buildings.sawmill >= 1, "sim built sawmill");

// offline earnings
s = E.newState(2); s.coins = 10000; E.build(s, "huts"); E.hire(s); E.hire(s);
ok(E.offlineEarnings(s, 3600) > 0, "offline earnings positive");
ok(E.offlineEarnings(s, 100 * 3600) === E.offlineEarnings(s, 2 * 3600), "offline capped 2h");
ok(E.offlineEarnings(s, 60) === 0, "offline ignores <2min absences");
ok(E.offlineEarnings(E.newState(2), 3600) === 0, "no workers = no offline");

// save round-trip + corruption
s = E.newState(4); s.coins = 12345; s.buildings.sawmill = 2; s.upgrades.axe = 3; s.quest = 4;
s.coins += 10000; E.build(s, "huts"); E.hire(s); E.hire(s);
const json = E.serialize(s);
const back = E.deserialize(json);
ok(back.state.coins >= 12345 && back.state.buildings.sawmill === 2 && back.state.upgrades.axe === 3, "save round-trip");
ok(back.state.workers.length === 2, "workers restored");
ok(E.deserialize("garbage{{{").state.coins === 40, "corrupt save -> fresh state");
ok(E.deserialize(null).state.trees.length >= 200, "null save -> fresh forest");

/* ===== Gold Master hardening (Council Build 01) ===== */
// wages charged + ledger reasons
s = E.newState(3); s.coins = 10000; E.hire(s);
sim(s, 120);
ok(s.ledger.some(l => l.reason === "wages" && l.delta <= -45), "wages ledgered ~$25/min");
ok(s.ledger.some(l => l.reason.startsWith("log-sale")), "sales ledgered with reason");
// treasury empty -> crew rests, no debt; player sale resumes
s = E.newState(3); s.coins = 401; E.hire(s); s.coins = 3;
s.trees.forEach(t => { if (t.sp === "pine" || t.sp === "birch") { t.state = "stump"; t.timer = 9999; } });
sim(s, 30);
ok(s.workersPaused && s.coins === 0, "treasury empty pauses crew, coins floor 0 (no debt)");
s.logs = 10; s.logValue = 130; s.player.x = E.WORLD.baseX; s.player.y = E.WORLD.baseY;
sim(s, 0.2);
ok(!s.workersPaused && s.coins >= 100, "player raw sale resumes crew/machines");
// truck cycle is atomic: planks -> cargo -> town sale, nothing duped/lost
s = E.newState(5); s.coins = 100000; E.build(s, "sawmill"); E.build(s, "depot");
s.planks = 30; s.plankValueTotal = 30 * 24.7; s.player.x = 150; s.player.y = 150;
const coinsPreTruck = s.coins;
sim(s, 40);
ok(Math.round(s.stats.soldPlanks) === 30 && s.planks < 0.01 && s.truck.cargo === 0, "truck sold exactly its 30-plank load");
ok(s.coins > coinsPreTruck + 600, "town sale paid carried plank value");
// species value flows through sawmill (cedar log $38 -> plank ~$72, not flat $26)
s = E.newState(1); s.coins = 100000; E.build(s, "sawmill");
s.stockpile = 10; s.stockpileValue = 380; s.player.x = 150; s.player.y = 150;
sim(s, 30);
ok(Math.floor(s.planks) === 10 && Math.abs(s.plankValueTotal - 722) < 2, "plank value = log value x1.9 premium");
// machine stall reasons inspectable
s = E.newState(1); s.coins = 100000; E.build(s, "sawmill");
ok(E.machineStatus(s).sawmill === "no-input", "sawmill reports no-input");
s.stockpile = 50; s.stockpileValue = 650; s.planks = E.derived(s).storageCap; s.plankValueTotal = 3000;
ok(E.machineStatus(s).sawmill === "output-full", "sawmill reports output-full");
// sellMode: player stockpiles instead of raw-selling
s = E.newState(1); s.coins = 100000; E.build(s, "sawmill"); s.sellMode = "stockpile";
s.logs = 8; s.logValue = 104; s.player.x = E.WORLD.baseX; s.player.y = E.WORLD.baseY;
sim(s, 0.2);
ok(s.logs === 0 && s.stockpile > 7.5 && s.stockpileValue > 95, "stockpile mode deposits player logs with value");
// 5 workers, 10 minutes, no intervention: no stuck, conservation of logs
s = E.newState(5); s.coins = 100000;
E.build(s, "sawmill"); E.build(s, "huts"); E.build(s, "huts"); E.build(s, "depot");
for (let i = 0; i < 5; i++) E.hire(s);
let lastPos = s.workers.map(w => [w.x, w.y]), stuckFor = [0,0,0,0,0], maxStuck = 0, claimViolations = 0;
for (let t = 0; t < 600; t += 1 / 30) {
  E.tick(s, 1 / 30, { mx: 0, my: 0 });
  if (Math.abs(t % 1) < 1 / 30) {
    s.workers.forEach((w, i) => {
      const moved = Math.hypot(w.x - lastPos[i][0], w.y - lastPos[i][1]);
      lastPos[i] = [w.x, w.y];
      if (moved < 2 && ["goto", "return", "collect"].includes(w.state)) { stuckFor[i]++; maxStuck = Math.max(maxStuck, stuckFor[i]); }
      else stuckFor[i] = 0;
    });
    const claims = s.trees.filter(tr => tr.claimedBy >= 0).map(tr => tr.claimedBy);
    if (new Set(claims).size !== claims.length) claimViolations++;
  }
}
ok(maxStuck <= 4, "5 workers 10min: no worker stuck >4s (max " + maxStuck + "s)");
ok(claimViolations === 0, "tree reservations never double-claimed");
ok(s.workers.every(w => ["seek","goto","chop","collect","return","recover"].includes(w.state)), "workers in valid states after 10min");
ok(s.stats.soldPlanks > 150 && s.coins > 0, "10min pipeline produced & sold planks: " + Math.floor(s.stats.soldPlanks));
ok(s.pickups.length < 25, "dropped-log piles stay bounded: " + s.pickups.length);
// exploit audit: maxed empire revenue is bounded, double cannot square
s = E.newState(1);
s.buildings = { sawmill: 3, factory: 3, huts: 5, warehouse: 3, depot: 3, conveyor: 3 };
s.upgrades.double = 4; s.addons.festival = true;
for (let i = 0; i < 11; i++) s.workers.push({});
const dMax = E.derived(s);
const revCap = Math.min(dMax.sawRate, E.truckThroughput(s)) * 24.7 * 8 * dMax.priceMul;
ok(revCap < 30000, "maxed plank revenue capped $" + Math.floor(revCap) + "/s (was $311k/s)");
ok(E.offlineEarnings(s, 2 * 3600) < 30000000, "maxed offline 2h bounded (was $135M/8h)");
// quests in order, reward once, reload cannot re-award
s = E.newState(9);
s.stats.trees = 5; s.stats.soldLogs = 30;
let qev = sim(s, 0.1);
ok(s.quest === 2 && qev.filter(e => e.type === "quest").length === 2, "quests complete in order");
const coinsAfterQuests = s.coins;
const reloaded = E.deserialize(E.serialize(s)).state;
sim(reloaded, 1);
ok(reloaded.quest === 2 && reloaded.coins <= coinsAfterQuests + 5, "reload does not re-award quests");
ok(reloaded.claimedQuests.join() === "q1,q2", "claimed quest ids persist");
// save v2 round-trip: pickups, worker cargo, truck cargo, settings, sellMode
s = E.newState(4); s.coins = 50000; E.build(s, "sawmill"); E.build(s, "depot"); E.build(s, "huts");
E.hire(s); E.hire(s);
s.workers[0].carry = 4; s.workers[0].carryValue = 52; s.workers[0].x = 900; s.workers[0].y = 800;
s.pickups.push({ x: 700, y: 700, logs: 6, value: 13, claimedBy: -1 });
s.truck.cargo = 12; s.truck.cargoValue = 296; s.sellMode = "stockpile";
s.settings = { sfx: 0.4, amb: 0.2, shake: false }; s.stockpile = 20; s.stockpileValue = 260;
const back2 = E.deserialize(E.serialize(s)).state;
ok(back2.pickups.length === 1 && back2.pickups[0].logs === 6, "pickups survive reload");
ok(back2.workers[0].carry === 4 && back2.workers[0].state === "return", "worker cargo survives reload");
ok(back2.truck.cargo === 12 && Math.abs(back2.truck.cargoValue - 296) < 1, "truck cargo survives reload");
ok(back2.sellMode === "stockpile" && back2.settings.sfx === 0.4 && back2.settings.shake === false, "settings/sellMode survive reload");
ok(back2.stockpileValue === 260, "stockpile value survives reload");
// v1 save migration (old schema, workerCount only)
const v1 = JSON.stringify({ v: 1, coins: 7777, earned: 9000, logs: 3, logValue: 24, stockpile: 10, planks: 5,
  buildings: { sawmill: 1, factory: 0, huts: 1, warehouse: 0, depot: 0, conveyor: 0 },
  upgrades: { axe: 2, backpack: 1, boots: 0, tools: 0, double: 1 }, addons: { festival: true },
  quest: 3, stats: { trees: 40, soldLogs: 90, soldPlanks: 0, workersHired: 2, chops: 120 },
  workerCount: 2, player: { x: 1300, y: 1040 }, felled: [], lastSeen: Date.now() });
const mig = E.deserialize(v1);
ok(mig.migrated && mig.state.coins === 7777 && mig.state.workers.length === 2, "v1 save migrates, empire kept");
ok(mig.state.claimedQuests.join() === "q1,q2,q3" && mig.state.stockpileValue === 130, "v1 migration backfills claims/values");
ok(E.isValidSave(v1) && !E.isValidSave("garbage{{{") && !E.isValidSave(null), "save validity check for backup recovery");
// offline breakdown: no double-count, costs deducted
s = E.newState(2); s.coins = 100000; E.build(s, "sawmill"); E.build(s, "huts"); E.hire(s); E.hire(s);
const bd = E.offlineBreakdown(s, 3600);
ok(bd.amount > 0 && bd.costPerSec > 0 && bd.efficiency === 0.18 && bd.cappedSec === 3600, "offline breakdown explainable at 18%");

// ---- Grok Audit 01: caps, ratios, recovery, ramp, TTL, idempotency ----
// price surface hard cap
s = E.newState(1);
s.buildings = { sawmill: 3, factory: 3, huts: 5, warehouse: 3, depot: 3, conveyor: 3 };
s.upgrades.double = 4; s.addons.festival = true;
ok(E.derived(s).priceMul === 8 && E.derived(s).priceMulRaw === 26 && E.derived(s).priceMulCapped,
   "priceMul hard-capped x8 (raw x26)");
ok(Math.abs(E.derived(s).plankMul - 2.744) < 0.001, "factory plank multiplier max x2.74");
// offline <=25% of same-duration active net (mid-game crew, value incl. inventory)
{
  const setup = () => { const x = E.newState(5); x.coins = 100000;
    E.build(x, "sawmill"); E.build(x, "huts"); E.build(x, "huts"); E.build(x, "depot");
    for (let i = 0; i < 5; i++) E.hire(x);
    x.workers.forEach(w => w.age = E.RAMP_SEC); return x; };
  const base = setup();
  const active = E.deserialize(E.serialize(base)).state;
  const val = x => x.coins + (x.stockpileValue + x.plankValueTotal + x.logValue) * E.derived(x).priceMul;
  const v0 = val(active); sim(active, 600);
  const activeNet = val(active) - v0, off = E.offlineEarnings(base, 600);
  console.log("  audit timber offline/active:", off, "/", Math.round(activeNet), "=", (off / activeNet).toFixed(3));
  ok(activeNet > 0 && off / activeNet <= 0.25, "offline <=25% of active net (600s)");
}
// one-click wage recovery: stock sale, then no-inventory bail-out loan + repay
s = E.newState(3); s.coins = 10000; E.hire(s); s.coins = 0;
s.workersPaused = true; s.machinesPaused = true; s.stockpile = 40; s.stockpileValue = 520; s.planks = 10; s.plankValueTotal = 260;
let rec = E.emergencySell(s, []);
ok(!s.workersPaused && !s.machinesPaused && s.coins >= 100 && rec.proceeds > 0 && s.stockpile === 0 && s.planks === 0,
   "emergency sell recovers paused crew in one action");
s = E.newState(3); s.coins = 10000; E.hire(s); s.coins = 0; s.workersPaused = true; s.machinesPaused = true;
rec = E.emergencySell(s, []);
ok(!s.workersPaused && s.coins === 100 && rec.advance === 100 && s.bailoutDebt === 100 && s.throttleT > 0,
   "bail-out advance recovers with no inventory (loan, not free money)");
s.logs = 20; s.logValue = 400; s.player.x = E.WORLD.baseX; s.player.y = E.WORLD.baseY;
sim(s, 0.2);
ok(s.bailoutDebt < 100, "future earnings repay bail-out debt: " + s.bailoutDebt);
// hiring ramp
ok(Math.abs(E.workerEfficiency({ age: 0 }) - 0.55) < 1e-9 &&
   Math.abs(E.workerEfficiency({ age: E.RAMP_SEC / 2 }) - 0.775) < 1e-9 &&
   E.workerEfficiency({ age: E.RAMP_SEC }) === 1, "new-worker efficiency ramp 55%->100% over 3min");
// claim TTL orphans
s = E.newState(3); s.coins = 10000; E.build(s, "huts"); E.hire(s); E.hire(s);
s.clock = 1000;
const orphan = s.trees[0]; orphan.claimedBy = 0; orphan.claimedAt = 1000 - E.CLAIM_TTL - 1;
s.workers[0].target = orphan.id; s.workers[0].state = "goto";
const fresh = s.trees[1]; fresh.claimedBy = 1; fresh.claimedAt = 1000;
s.pickups.push({ x: 500, y: 500, logs: 3, value: 8, claimedBy: 0, claimedAt: 1000 - E.CLAIM_TTL - 5 });
s.workers[0].pickup = s.pickups[0];
ok(E.sweepClaims(s) === 2 && orphan.claimedBy === -1 && fresh.claimedBy === 1 &&
   s.workers[0].target === -1 && s.pickups[0].claimedBy === -1, "orphaned claims expire after TTL, fresh claims kept");
// offline claim token + cooldown idempotency (multi-tab / rapid reload)
{
  const base = E.newState(2); base.coins = 100000; E.build(base, "huts"); E.hire(base); E.hire(base);
  const o = JSON.parse(E.serialize(base)); const now = Date.now();
  o.lastSeen = now - 3600 * 1000;
  const json = JSON.stringify(o);
  const first = E.deserialize(json, { now });
  ok(first.offline > 0 && first.claim && first.claim.token, "first offline claim grants with token");
  const second = E.deserialize(json, { now: now + 1000, offlineClaim: first.claim });
  ok(second.offline === 0 && second.offlineBlocked, "second tab/reload same lastSeen blocked by claim cooldown");
  const after = E.deserialize(json, { now: now + 61000, offlineClaim: first.claim });
  ok(after.offline > 0, "claim may re-grant after cooldown (crash-before-save recovery)");
}

// --- Grok Re-Audit 02: bail-out anti-farm + truck transit invariant ---
{
  const s = E.newState(3); s.coins = 10000; E.hire(s); s.coins = 0; s.workersPaused = true;
  const r1 = E.emergencySell(s, []);
  ok(r1.advance === 100 && s.bailoutDebt === 100, "audit02: first bail-out advance granted", r1);
  s.coins = 0;
  const r2 = E.emergencySell(s, []);
  ok(r2.advance === 0 && r2.advanceRejected === "debt-outstanding" && s.bailoutDebt === 100,
     "audit02: second bail-out while debt outstanding rejected", r2);
  const back = E.deserialize(E.serialize(s)).state;
  ok(back.bailoutDebt === 100 && back.bailoutReadyAt === s.bailoutReadyAt &&
     E.bailoutStatus(back).cooldownLeft > 0, "audit02: save/load preserves bail-out cooldown");
  back.bailoutDebt = 0; back.coins = 0;
  const r3 = E.emergencySell(back, []);
  ok(r3.advance === 0 && r3.advanceRejected === "cooldown",
     "audit02: bail-out inside 1800s cooldown rejected even after repay", r3);
  back.clock += E.BAILOUT_COOLDOWN + 1;
  const r4 = E.emergencySell(back, []);
  ok(r4.advance > 0 && back.bailoutDebt === r4.advance,
     "audit02: bail-out allowed after repay + cooldown", r4);
  const bs = E.bailoutStatus(back);
  ok(bs.cap === Math.min(500, Math.max(120, back.workers.length * E.WAGE_PER_MIN * 5)),
     "audit02: advance cap = min(500,max(120,wagePerMin*5))", bs);
}
{
  // truck transit resume: away truck cargo/timer/sold conserved; sale once
  const s = E.newState(5); s.coins = 100000; E.build(s, "sawmill"); E.build(s, "depot");
  s.truck = { state: "away", cargo: 20, cargoValue: 520, t: 2, wait: 0, sold: false };
  const coinsBefore = s.coins;
  const back = E.deserialize(E.serialize(s)).state;
  ok(back.truck.state === "away" && back.truck.cargo === 20 && back.truck.t === 2 && !back.truck.sold,
     "audit02: truck resumes in transit with cargo", back.truck);
  ok(back.coins === coinsBefore, "audit02: coins conserved across save/load (no transit sale yet)");
  sim(back, 10); // finish trip: cargo sells exactly once, truck returns empty
  ok(back.truck.cargo === 0 && back.stats.soldPlanks >= 20 && back.coins > coinsBefore,
     "audit02: resumed truck sells load exactly once", [back.truck, back.stats.soldPlanks]);
  const coinsAfterSale = back.coins;
  const back2 = E.deserialize(E.serialize(back)).state;
  sim(back2, 10);
  ok(back2.stats.soldPlanks === back.stats.soldPlanks,
     "audit02: no double-count of transit cargo after second reload");
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
