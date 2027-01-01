/* WK-05 Shared World Kit contract tests.
   Run: node hidden_files/worldkit-test.js  (from goal root or anywhere) */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const WK = path.join(ROOT, "hidden_files/pages-deploy/arcade/worldkit");
const SRC = path.join(ROOT, "files/arcade/worldkit");
const P = require(path.join(WK, "persistence.js"));
const E = require(path.join(WK, "economy.js"));
const C = require(path.join(WK, "crew.js"));
const PR = require(path.join(WK, "production.js"));

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) pass++; else { fail++; console.log("FAIL:", name); } }
function eq(a, b, name) { ok(a === b, name + " (got " + a + ", want " + b + ")"); }

/* ---------- source/deploy copies identical ---------- */
for (const f of ["persistence.js", "economy.js", "crew.js", "production.js",
                 "timber-adapter.js", "motherlode-adapter.js", "README.md"]) {
  ok(fs.existsSync(path.join(SRC, f)) && fs.existsSync(path.join(WK, f)) &&
     fs.readFileSync(path.join(SRC, f), "utf8") === fs.readFileSync(path.join(WK, f), "utf8"),
     "source==deploy " + f);
}

/* ---------- persistence: envelope store ---------- */
{
  const storage = P.memoryStorage();
  const store = P.createStore({ key: "g-save", version: 3, storage,
    migrations: { 1: s => ({ ...s, b: 2 }), 2: s => ({ ...s, c: 3 }) } });
  eq(store.load().state, null, "fresh load is null");
  ok(store.commit({ a: 1, b: 2, c: 3 }).ok, "commit v3");
  let loaded = store.load();
  eq(loaded.state.a, 1, "round-trip state");
  eq(loaded.source, "main", "round-trip source main");
  ok(store.commit({ a: 9, b: 2, c: 3 }).ok, "second commit");
  eq(store.load().state.a, 9, "second commit wins");
  ok(storage.getItem("g-save-backup"), "backup written on second commit");
  eq(storage.getItem("g-save.tmp"), null, "tmp cleaned after commit");

  /* corrupt main -> backup recovery */
  storage.setItem("g-save", "{corrupt!!");
  loaded = store.load();
  eq(loaded.source, "backup", "corrupt main recovers from backup");
  eq(loaded.state.a, 1, "backup holds previous good state");
  ok(loaded.recovered, "recovered flag set");

  /* tampered state (checksum mismatch) -> backup */
  const good = JSON.parse(storage.getItem("g-save-backup"));
  good.state.a = 999999;
  storage.setItem("g-save", JSON.stringify(good));
  loaded = store.load();
  eq(loaded.state.a, 1, "checksum tamper rejected, backup used");

  /* invalid state refused, save untouched */
  ok(!store.commit(null).ok, "null state refused");
  const guarded = P.createStore({ key: "g2", version: 1, storage, validate: s => s.coins >= 0 });
  ok(!guarded.commit({ coins: -5 }).ok, "validation-failed commit refused");
  eq(guarded.load().state, null, "refused commit wrote nothing");
}
{
  /* migration chain v1 -> v3 */
  const storage = P.memoryStorage();
  const v1 = P.createStore({ key: "mig", version: 1, storage });
  v1.commit({ a: 1 });
  const v3 = P.createStore({ key: "mig", version: 3, storage,
    migrations: { 1: s => ({ ...s, b: 2 }), 2: s => ({ ...s, c: 3 }) } });
  const loaded = v3.load();
  eq(loaded.migratedFrom, 1, "migratedFrom reported");
  ok(loaded.state.a === 1 && loaded.state.b === 2 && loaded.state.c === 3, "migration chain applied");

  /* missing migration + newer version are refused, never wiped */
  const v4 = P.createStore({ key: "mig", version: 4, storage, migrations: {} });
  eq(v4.load().reason, "missing-migration:1", "missing migration refused");
  const future = P.createStore({ key: "fut", version: 9, storage });
  future.commit({ x: 1 });
  const old = P.createStore({ key: "fut", version: 2, storage });
  eq(old.load().reason, "newer-version", "newer save refused by older build");
  ok(storage.getItem("fut"), "newer save left untouched");
}
{
  /* raw store: opaque strings, game-owned format */
  const storage = P.memoryStorage();
  const raw = P.createRawStore({ key: "raw-save", storage,
    validate: s => { try { return JSON.parse(s).v === 2; } catch (e) { return false; } } });
  ok(!raw.commit('{"v":1}').ok, "raw invalid refused");
  ok(raw.commit('{"v":2,"coins":5}').ok, "raw commit");
  ok(raw.commit('{"v":2,"coins":7}').ok, "raw second commit");
  storage.setItem("raw-save", "garbage");
  const loaded = raw.load();
  eq(loaded.source, "backup", "raw corrupt main recovers");
  eq(JSON.parse(loaded.raw).coins, 5, "raw backup content");
}
{
  /* idempotency + offline claim tokens */
  let t = 1000000;
  const claims = P.createClaimLedger({ key: "game", storage: P.memoryStorage(),
                                       now: () => t, cooldownMs: 60000 });
  ok(claims.claimOnce("quest:first-timber").granted, "claimOnce first grants");
  ok(!claims.claimOnce("quest:first-timber").granted, "claimOnce duplicate rejected");
  ok(claims.hasClaimed("quest:first-timber"), "hasClaimed");
  t += 61000;
  ok(claims.claimOffline(500000).granted, "offline first grant");
  eq(claims.claimOffline(500000).reason, "duplicate", "offline same lastSeen duplicate");
  t += 1000;
  eq(claims.claimOffline(900000).reason, "cooldown", "offline rapid-reload cooldown");
  t += 61000;
  ok(claims.claimOffline(900000).granted, "offline after cooldown grants");
  eq(claims.claimOffline(0).reason, "no-last-seen", "offline zero lastSeen refused");
}

/* ---------- economy: ledger + caps ---------- */
{
  const ledger = E.createLedger({ balance: 100 });
  ok(ledger.earn(50, "sale:logs", "tx-1").ok, "earn with tx id");
  eq(ledger.balance(), 150, "balance after earn");
  const dup = ledger.earn(50, "sale:logs", "tx-1");
  ok(!dup.ok && dup.reason === "duplicate", "duplicate tx id rejected");
  eq(ledger.balance(), 150, "duplicate did not double-pay");
  ok(!ledger.spend(999, "purchase:sawmill").ok, "overspend rejected whole");
  eq(ledger.balance(), 150, "overspend left balance untouched");
  ok(ledger.spend(40, "purchase:sawmill", "tx-2").ok, "spend ok");
  ok(!ledger.post({ delta: 10, reason: "Bad Reason!" }).ok, "invalid reason rejected");
  ok(!ledger.post({ delta: 0, reason: "sale" }).ok, "zero delta rejected");
  eq(ledger.totalsByReason()["sale:logs"], 50, "totals by reason");

  /* seen ids survive serialize/restore (save/reload cannot re-grant) */
  const restored = E.restoreLedger(ledger.serialize());
  eq(restored.balance(), 110, "restored balance");
  ok(!restored.earn(50, "sale:logs", "tx-1").ok, "restored ledger still rejects duplicate");
  ok(E.makeTxId("quest") !== E.makeTxId("quest"), "tx ids unique");
}
{
  eq(E.capPriceMultiplier(40).mul, 8, "price multiplier hard cap x8");
  ok(E.capPriceMultiplier(40).capped, "cap reports capped");
  eq(E.capPriceMultiplier(2).mul, 2, "under cap unchanged");
  eq(E.combineMultipliers([4, 3, 1.5, 2]).mul, 8, "stacked multipliers capped x8 (Timber hole)");
  eq(E.combineMultipliers([2, 2]).mul, 4, "stacked under cap multiplies");
  const guard = E.processedRatioGuard(90, 90 * 3.2);
  ok(!guard.ok && guard.clampedPrice === 90 * 1.8, "ingot x3.2 guard clamps to 1.8x raw");
  ok(E.processedRatioGuard(90, 90 * 1.7).ok, "ingot x1.7 within guard");
  ok(!E.chainRatioGuard(100, 250).ok, "chain net/min ratio guard");
  ok(E.chainRatioGuard(100, 170).ok, "chain ratio within cap");
}

/* ---------- crew: roles, claims TTL, recovery ---------- */
{
  const roles = C.createRoleRegistry([
    { id: "miner", wagePerMin: 30, capabilities: ["mine", "carry"], carryCapacity: 8 },
    { id: "hauler", wagePerMin: 25, capabilities: ["carry"], carryCapacity: 14 },
    { id: "operator", wagePerMin: 35, capabilities: ["operate-machine"] }
  ]);
  eq(roles.wagePerMin([{ role: "miner" }, { role: "miner" }, { role: "hauler" }]), 85, "wage bill");
  eq(roles.wagePerMin([{ role: "miner" }], 0.8), 24, "wage multiplier");
  ok(roles.can("miner", "mine") && !roles.can("hauler", "mine"), "capabilities");
  eq(C.efficiencyRamp(0), 0.6, "new hire ramp floor");
  eq(C.efficiencyRamp(300), 1, "ramp complete");
  ok(C.efficiencyRamp(150) > 0.6 && C.efficiencyRamp(150) < 1, "ramp mid");
}
{
  let t = 0;
  const claims = C.createClaimTable({ ttlMs: 30000, now: () => t });
  ok(claims.claim("tree-1", "w1").ok, "claim free target");
  const blocked = claims.claim("tree-1", "w2");
  ok(!blocked.ok && blocked.owner === "w1", "second worker blocked with owner");
  ok(claims.claim("tree-1", "w1").renewed, "owner renews");
  ok(!claims.release("tree-1", "w2").ok, "non-owner cannot release");
  t += 31000; /* orphan: w1 vanished, TTL expires */
  eq(claims.owner("tree-1"), null, "expired claim frees target");
  ok(claims.claim("tree-1", "w2").ok, "target claimable after expiry");
  claims.claim("pile-1", "w2"); claims.claim("pile-2", "w2");
  eq(claims.releaseWorker("w2").length, 3, "releaseWorker frees all (rest/fire/stuck)");
  eq(claims.size(), 0, "claim table empty after releaseWorker");
  claims.claim("vein-1", "w3", 1000);
  t += 2000;
  eq(claims.sweepExpired().length, 1, "sweepExpired reports freed");
}
{
  const rec = C.createRecovery({ resumeThreshold: 100 });
  eq(rec.state(), "ACTIVE", "recovery starts ACTIVE");
  eq(rec.update(500, 30), "ACTIVE", "funded stays ACTIVE");
  eq(rec.update(10, 30), "RESTING", "treasury-empty rests crew");
  ok(rec.bailoutNeeded(), "bail-out offered while resting (no soft deadlock)");
  ok(!rec.resume(10, 30).ok, "cannot resume without funds");
  eq(rec.update(150, 30), "FUNDS_AVAILABLE", "funds recovered");
  ok(rec.canResume(), "canResume");
  ok(rec.resume(150, 30).ok, "one-action resume");
  eq(rec.state(), "RESUMED", "RESUMED confirmation state");
  eq(rec.update(150, 30), "ACTIVE", "settles back to ACTIVE");
  rec.update(0, 30); rec.update(150, 30);
  eq(rec.update(5, 30), "RESTING", "funds lost again re-rests");
  ok(rec.transitions().length >= 5, "transitions logged");
}

/* ---------- production: buffers + machine conservation ---------- */
{
  const buf = PR.createBuffer(10);
  eq(buf.add("log", 14).accepted, 10, "buffer caps at capacity");
  eq(buf.add("log", 1).rejected, 1, "full buffer rejects overflow");
  eq(buf.remove("log", 99).removed, 10, "remove never negative");
  eq(buf.count(), 0, "buffer empty");
}
{
  const a = PR.createBuffer(50, { ore: 30 }), b = PR.createBuffer(20);
  const before = a.count() + b.count();
  eq(PR.transfer(a, b, "ore", 25).moved, 20, "transfer limited by destination");
  eq(a.count() + b.count(), before, "transfer conserves total");
  eq(PR.transfer(a, b, "ore", 5, { allOrNothing: true }).moved, 0, "all-or-nothing refuses partial");
  eq(a.count() + b.count(), before, "refused transfer conserves total");
}
{
  /* crusher: 1 ore -> 1 crushed, 0.55 cycles/s, opex while running */
  const m = PR.createMachine({ id: "crusher", recipe: { in: { ore: 1 }, out: { crushed: 1 } },
    ratePerSec: 0.55, opexPerSec: 0.1, inputCapacity: 10, outputCapacity: 3 });
  eq(m.tick(1, { staffed: 1, funds: 100 }).stall, "no-input", "empty machine stalls no-input");
  m.input.add("ore", 10);
  let produced = 0;
  for (let i = 0; i < 10; i++) produced += m.tick(1, { staffed: 1, funds: 100 }).produced.crushed || 0;
  eq(produced, 3, "output capacity stops production (no invisible inventory)");
  eq(m.stall(), "output-full", "stall reason output-full");
  eq(m.input.count("ore"), 7, "input conserved: 10 - 3 consumed");
  eq(m.totals().consumed.ore, m.totals().produced.crushed, "consumed == produced units");
  m.output.remove("crushed", 3);
  const r = m.tick(2, { staffed: 0.4, funds: 100 });
  eq(r.stall, "running-slow", "unstaffed runs slow");
  eq(m.tick(1, { staffed: 1, funds: 0 }).stall, "paused-no-funds", "opex funds stall");
  const inBefore = m.input.count();
  m.tick(5, { staffed: 1, funds: 0 });
  eq(m.input.count(), inBefore, "paused machine consumes nothing");
  m.setBuilt(false);
  eq(m.tick(1, {}).stall, "not-built", "not-built stall");
}
{
  /* multi-input recipe: whole cycles only, both ends validated */
  const smelter = PR.createMachine({ recipe: { in: { crushed: 2, coal: 1 }, out: { ingot: 1 } },
    ratePerSec: 1, inputCapacity: 20, outputCapacity: 1 });
  smelter.input.add("crushed", 5); smelter.input.add("coal", 5);
  smelter.tick(3, { staffed: 1 });
  eq(smelter.output.count("ingot"), 1, "output-full after one ingot");
  eq(smelter.input.count("crushed"), 3, "exactly one cycle of crushed consumed");
  eq(smelter.input.count("coal"), 4, "exactly one cycle of coal consumed");
}

/* ---------- adapters against the real engines ---------- */
{
  const Timber = require(path.join(ROOT, "files/arcade/timber-empire/engine.js"));
  const TimberAdapter = require(path.join(WK, "timber-adapter.js"));
  const storage = P.memoryStorage();
  const wk = TimberAdapter.attach(Timber, { storage, cooldownMs: 0 });
  const s = Timber.newState(7); s.coins = 4321;
  ok(wk.save(s).ok, "timber adapter atomic save");
  const loaded = wk.load();
  eq(loaded.state.coins, 4321, "timber adapter round-trip coins");
  eq(loaded.source, "main", "timber adapter source");
  /* corrupt main save -> adapter recovers backup, empire intact */
  const s2 = Timber.newState(7); s2.coins = 5555;
  wk.save(s2);
  storage.setItem(Timber.SAVE_KEY, "corrupt");
  eq(wk.load().state.coins, 4321, "timber adapter backup recovery");
  const cap = wk.priceCapCheck(s);
  ok(cap.mul <= 8, "timber price surface within x8 cap: " + cap.mul);
}
{
  const Motherlode = require(path.join(ROOT, "files/arcade/motherlode-mine/engine.js"));
  const MotherlodeAdapter = require(path.join(WK, "motherlode-adapter.js"));
  const storage = P.memoryStorage();
  const wk = MotherlodeAdapter.attach(Motherlode, { storage, cooldownMs: 0 });
  const s = Motherlode.newState(20270101); s.money = 777;
  ok(wk.save(s).ok, "motherlode adapter atomic save");
  eq(wk.load().state.money, 777, "motherlode adapter round-trip money");
  eq(wk.roles.wagePerMin([{ role: "miner" }, { role: "hauler" }, { role: "operator" }]), 140,
     "motherlode role registry wages from engine data");
  ok(wk.roles.can("operator", "operate-machine"), "operator capability");
  const ratio = wk.processingRatioCheck("gold");
  ok(ratio.crushed.ok && ratio.ingot.ok,
     "motherlode processing ratios within 1.8x (crush " + Motherlode.CRUSH_MULT +
     ", ingot " + Motherlode.INGOT_MULT + ")");
  ok(wk.claimOffline(123456).granted, "motherlode offline claim grants once");
  ok(!wk.claimOffline(123456).granted, "motherlode offline claim duplicate rejected");
}


/* ---------- WK-05 wiring smoke: games boot through adapters ---------- */
{
  const Timber = require(path.join(ROOT, "files/arcade/timber-empire/engine.js"));
  const TimberAdapter = require(path.join(WK, "timber-adapter.js"));
  const Mine = require(path.join(ROOT, "files/arcade/motherlode-mine/engine.js"));
  const MineAdapter = require(path.join(WK, "motherlode-adapter.js"));

  /* index.html includes worldkit in README order, source and deploy */
  for (const [game, adapter] of [["timber-empire", "timber-adapter"], ["motherlode-mine", "motherlode-adapter"]]) {
    for (const base of ["files/arcade", "hidden_files/pages-deploy"]) {
      const html = fs.readFileSync(path.join(ROOT, base, game, "index.html"), "utf8");
      const order = ["../arcade/passport.js", "../arcade/worldkit/persistence.js",
        "../arcade/worldkit/economy.js", "../arcade/worldkit/crew.js",
        "../arcade/worldkit/production.js", "../arcade/worldkit/" + adapter + ".js",
        "engine.js", "game.js"].map(s => html.indexOf(s));
      ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])),
         game + " worldkit include order (" + base + ")");
      const js = fs.readFileSync(path.join(ROOT, base, game, "game.js"), "utf8");
      ok(js.includes("WorldKit" + (game === "timber-empire" ? "Timber" : "Motherlode") + ".attach"),
         game + " game.js attaches adapter (" + base + ")");
    }
  }

  /* Timber: save round-trip via adapter + duplicate offline grant clawback */
  {
    const storage = P.memoryStorage();
    const wk = TimberAdapter.attach(Timber, { storage });
    const base = Timber.newState(2); base.coins = 100000;
    Timber.build(base, "huts"); Timber.hire(base); Timber.hire(base);
    const o = JSON.parse(Timber.serialize(base));
    o.lastSeen = Date.now() - 3600 * 1000; /* away 1h: offline grant due */
    const raw = JSON.stringify(o);
    storage.setItem(Timber.SAVE_KEY, raw);
    const first = wk.load();
    ok(first.offline > 0, "timber wired load grants offline once: " + first.offline);
    eq(first.state.coins, o.coins + first.offline, "timber wired grant credited");
    ok(first.state.ledger.some(e => e.id === "offline:" + o.lastSeen),
       "timber offline ledger entry carries tx id");
    /* second tab / rapid reload with the same lastSeen stamp */
    storage.setItem(Timber.SAVE_KEY, raw);
    const second = wk.load();
    eq(second.offline, 0, "timber duplicate offline grant clawed back");
    eq(second.state.coins, o.coins, "timber clawback restores coins");
    ok(!second.state.ledger.some(e => e.reason === "offline" && e.delta > 0),
       "timber clawback removes offline ledger entry");
    /* adapter save round-trip preserves state + key */
    second.state.coins = 424242;
    ok(wk.save(second.state).ok, "timber wired atomic save");
    eq(JSON.parse(storage.getItem(Timber.SAVE_KEY)).coins, 424242,
       "timber wired save writes same key/format");
  }

  /* Motherlode: save round-trip via adapter + claim-before-grant duplicate */
  {
    const storage = P.memoryStorage();
    const wk = MineAdapter.attach(Mine, { storage });
    const s = Mine.newState(20270101); s.money = 31337;
    ok(wk.save(s).ok, "motherlode wired atomic save");
    eq(wk.load().state.money, 31337, "motherlode wired round-trip money");
    const stamp = Date.now() - 3600 * 1000;
    ok(wk.claimOffline(stamp).granted, "motherlode wired offline claim grants");
    ok(!wk.claimOffline(stamp).granted, "motherlode wired duplicate claim rejected");
  }
}

console.log(pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
