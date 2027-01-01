/* Lanternwatch engine tests — node hidden_files/lanternwatch-test.js */
"use strict";
const path = require("path");
const base = path.join(__dirname, "..", "files", "arcade", "lanternwatch");
const D = require(path.join(base, "data.js"));
const E = require(path.join(base, "engine.js"));
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log("FAIL:", name); } }
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-6); }

/* coordinate convention */
[0, 38, 90, 140, 215, 305, 359].forEach(b => {
  const p = E.posAt(b, 0.9);
  ok(E.angleDiff(E.bearingOf(p.x, p.y), b) < 0.001, "bearing roundtrip " + b);
});
ok(near(E.posAt(0, 1).y, -1) && near(E.posAt(0, 1).x, 0), "0deg = north/up");
ok(near(E.posAt(90, 1).x, 1), "90deg = east");
ok(E.angleDiff(350, 10) === 20 && E.angleDiff(0, 180) === 180, "angleDiff wrap");

/* beam focus tradeoff: information vs energy */
const wide = E.beamStats(0), narrow = E.beamStats(1);
ok(wide.halfAngleDeg > narrow.halfAngleDeg, "wide reveals wider wedge");
ok(wide.revealDist > narrow.revealDist, "wide reveals further");
ok(narrow.guideRate > wide.guideRate, "narrow guides faster");
ok(narrow.toleranceDeg < wide.toleranceDeg, "narrow demands precision");
ok(narrow.oilPerSec > wide.oilPerSec, "narrow burns more oil");
ok(wide.heatPerSec < 0 && narrow.heatPerSec > 0, "wide cools, narrow heats");
ok(E.beamStats(0.5, true).toleranceDeg > E.beamStats(0.5, false).toleranceDeg, "lens polish widens tolerance");

/* content validation */
ok(E.validateNight(D.NIGHT_1).length === 0, "night1 validates: " + E.validateNight(D.NIGHT_1));
ok(E.validateNight(E.generatedNight(42, 8)).length === 0, "generated validates");
ok(E.validateNight(E.trainingNight()).length === 0, "training validates");
ok(D.NIGHTS.length === 12, "12-night campaign listed");
ok(D.NIGHT_1.encounters.length === 6, "night1 six encounters");

/* seeded generation deterministic */
const g1 = JSON.stringify(E.generatedNight(1234, 8).encounters);
const g2 = JSON.stringify(E.generatedNight(1234, 8).encounters);
const g3 = JSON.stringify(E.generatedNight(999, 8).encounters);
ok(g1 === g2, "same seed same watch");
ok(g1 !== g3, "different seed differs");

/* save migration */
ok(E.migrateSave(null).salvage === 40, "default save salvage");
ok(E.migrateSave({ salvage: -5 }).salvage === 40, "corrupt salvage repaired");
ok(E.migrateSave({ salvage: 77, upgrades: { lens1: true } }).upgrades.lens1 === true, "save fields preserved");

/* shop */
const sv = E.defaultSave(); sv.salvage = 200;
ok(E.buyItem(sv, D.UPGRADES[1], "upgrade").ok === false, "reserve2 requires reserve1");
ok(E.buyItem(sv, D.UPGRADES[0], "upgrade").ok && sv.salvage === 140, "buy reserve1 deducts");
ok(E.buyItem(sv, D.UPGRADES[0], "upgrade").ok === false, "no double-buy upgrade");
ok(E.buyItem(sv, D.COSMETICS[0], "cosmetic").ok && sv.salvage === 100, "buy cosmetic");
ok(E.buyItem(sv, D.COSMETICS[0], "cosmetic").ok === false, "no double-buy cosmetic");
sv.salvage = 10;
ok(E.buyItem(sv, D.UPGRADES[3], "upgrade").ok === false && sv.salvage === 10, "insufficient salvage no charge");

/* scripted perfect playthrough of Night 1 (bot keeper) */
function playNight(bot) {
  const save = E.defaultSave();
  const run = E.createRun(D.NIGHT_1, save, { mode: "story" });
  let guard = 0;
  while (!run.over && guard++ < 60 * 400) {
    bot(run);
    E.step(run, 1 / 30, save);
    run.events.length = 0; run.teachQueue.length = 0;
  }
  return run;
}
const perfect = playNight(run => {
  const active = run.ships.filter(s => ["approaching", "distress"].includes(s.state));
  const dark = active.find(s => s.dark);
  const target = active.find(s => !s.dark);
  if (dark && E.shipDist(dark) <= 0.6 && run.bellCooldown <= 0) E.ringBell(run);
  const marked = run.ships.find(s => s.state === "distress" && s.marked);
  if (marked && !run.boat) E.launchBoat(run);
  if (target) {
    if (target.rockRisk && !target.warned && run.bellCooldown <= 0) E.ringBell(run);
    run.beam.targetBearing = E.shipBearing(target);
    run.beam.bearing = run.beam.targetBearing; /* bot aim */
    run.beam.lens = target.lens;
    run.beam.focus = run.heat > 70 ? 0.1 : 0.75;
  } else if (dark) {
    run.beam.targetBearing = E.normDeg(E.shipBearing(dark) + 180); /* look away */
    run.beam.bearing = run.beam.targetBearing;
    run.beam.focus = 0.1;
  }
});
ok(perfect.over, "perfect bot finishes night");
ok(perfect.won, "perfect bot wins (safe=" + perfect.safe + " wrecked=" + perfect.wrecked + " score=" + perfect.score + ")");
ok(perfect.safe === 6, "perfect bot saves all six (safe=" + perfect.safe + ")");
ok(perfect.rescued === 1, "distress rescued");
ok(perfect.repelled === 1, "dark vessel repelled by bell");
ok(perfect.medal === "gold" || perfect.medal === "silver", "perfect medal " + perfect.medal + " score " + perfect.score);
ok(perfect.salvageEarned >= 40, "win salvage " + perfect.salvageEarned);
ok(perfect.oil > 0, "oil survives sensible play: " + perfect.oil.toFixed(1));

/* idle keeper fails forward, still earns consolation, no softlock */
const idle = playNight(() => {});
ok(idle.over && !idle.won, "idle keeper loses");
ok(idle.salvageEarned > 0 && idle.salvageEarned < 40, "consolation salvage " + idle.salvageEarned);
ok(idle.wrecked >= 3, "idle wrecks end night early");

/* wrong lens never guides */
{
  const save = E.defaultSave();
  const run = E.createRun(E.trainingNight(), save, {});
  for (let i = 0; i < 30 * 20; i++) {
    const s = run.ships[0];
    if (s) { run.beam.bearing = run.beam.targetBearing = E.shipBearing(s); run.beam.lens = "teal"; }
    E.step(run, 1 / 30, save); run.events.length = 0;
  }
  ok(run.safe === 0 && run.ships[0].holdProgress === 0, "wrong lens gives no guidance");
}

/* overheat forces cooldown, repair vents */
{
  const save = E.defaultSave();
  const run = E.createRun(D.NIGHT_1, save, {});
  run.beam.focus = 1;
  for (let i = 0; i < 30 * 20 && !run.overheated; i++) { E.step(run, 1 / 30, save); run.events.length = 0; }
  ok(run.overheated, "sustained narrow focus overheats");
  ok(E.repair(run).ok && run.heat < 55, "repair vents heat");
}

/* bell: crew cost, cooldown, false response counted */
{
  const save = E.defaultSave();
  const run = E.createRun(D.NIGHT_1, save, {});
  const r1 = E.ringBell(run);
  ok(r1.ok && run.crew < 100 && run.falseResponses === 1, "bell costs crew, empty ring is false response");
  ok(E.ringBell(run).ok === false, "bell cooldown blocks spam");
}

/* boat requires marked distress */
{
  const save = E.defaultSave();
  const run = E.createRun(D.NIGHT_1, save, {});
  ok(E.launchBoat(run).ok === false, "boat refuses without marked distress");
}

/* dark vessel: beam draws it in faster than ignoring it */
function darkDist(beamOnIt) {
  const save = E.defaultSave();
  const night = JSON.parse(JSON.stringify(D.NIGHT_1));
  night.encounters = [night.encounters[4]]; night.encounters[0].at = 0;
  const run = E.createRun(night, save, {});
  for (let i = 0; i < 30 * 10; i++) {
    const s = run.ships[0];
    if (s) {
      const b = E.shipBearing(s);
      run.beam.bearing = run.beam.targetBearing = beamOnIt ? b : E.normDeg(b + 180);
    }
    E.step(run, 1 / 30, save); run.events.length = 0;
  }
  return E.shipDist(run.ships[0]);
}
ok(darkDist(true) < darkDist(false), "beam on dark vessel draws it closer");

/* duplicate finish cannot double-award */
{
  const run = E.createRun(D.NIGHT_1, E.defaultSave(), {});
  run.safe = 6; E.finish(run);
  const s1 = run.score, v1 = run.salvageEarned;
  E.finish(run);
  ok(run.score === s1 && run.salvageEarned === v1, "finish idempotent");
}

/* upgrades apply */
{
  const save = E.defaultSave(); save.upgrades = { reserve1: true, reserve2: true, workshop: true };
  const run = E.createRun(D.NIGHT_1, save, {});
  ok(run.oil === 130 && run.repairActions === 2, "reserve+workshop upgrades apply");
}

console.log("\nLanternwatch tests: " + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
