"use strict";
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "penalty-panic", "index.html"), "utf8");
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
}

/* no external references */
ok(!/https?:\/\//.test(htmlNoShared), "no external URLs");
ok(!/\bsrc=/.test(htmlNoShared) && !/\bhref=/.test(htmlNoShared), "no src/href references");

/* extract script and load core */
const m = html.match(/<script>([\s\S]*?)<\/script>/);
ok(!!m, "script block found");
const tmp = path.join(__dirname, ".penalty-core-tmp.js");
fs.writeFileSync(tmp, m[1]);
const C = require(tmp);
fs.unlinkSync(tmp);
const CFG = C.CFG;

/* constants */
ok(CFG.W === 480 && CFG.H === 854, "logical canvas 480x854");
ok(CFG.KICKS === 10, "10 kicks per match");
ok(CFG.GOAL.x + CFG.GOAL.w < CFG.W && CFG.GOAL.y + CFG.GOAL.h < CFG.BALL_START.y, "goal above ball start");

/* trajectory */
const straight = { tx: 240, ty: 280, power: 0.7, curl: 0 };
const p0 = C.shotPoint(straight, 0), p1 = C.shotPoint(straight, 1);
ok(Math.abs(p0.x - 240) < 0.01 && Math.abs(p0.y - CFG.BALL_START.y) < 0.01, "shot starts at penalty spot");
ok(Math.abs(p1.x - 240) < 0.01 && Math.abs(p1.y - 280) < 0.01, "straight shot ends at target");
ok(p1.r < p0.r, "ball shrinks toward goal (perspective)");
const curlR = { tx: 240, ty: 280, power: 0.7, curl: 1 };
const curlL = { tx: 240, ty: 280, power: 0.7, curl: -1 };
ok(C.shotPoint(curlR, 0.6).x > 240 && C.crossing(curlR).x > 240, "positive curl bends right");
ok(C.shotPoint(curlL, 0.6).x < 240 && C.crossing(curlL).x < 240, "negative curl bends left");
ok(C.shotDuration({ power: 1 }) < C.shotDuration({ power: 0 }), "more power = faster shot");

/* classify goal/post/miss */
ok(C.classify({ x: 240, y: 280 }) === "goal", "centre is a goal");
ok(C.classify({ x: CFG.GOAL.x + 16, y: CFG.GOAL.y + 16 }) === "goal", "just inside corner is a goal");
ok(C.classify({ x: CFG.GOAL.x, y: 280 }) === "post", "on the post is woodwork");
ok(C.classify({ x: CFG.GOAL.x + CFG.GOAL.w, y: 280 }) === "post", "right post is woodwork");
ok(C.classify({ x: 240, y: CFG.GOAL.y }) === "post", "on the bar is woodwork");
ok(C.classify({ x: 30, y: 280 }) === "miss", "wide left misses");
ok(C.classify({ x: 240, y: 110 }) === "miss", "over the bar misses");
ok(C.isTopBin({ x: CFG.GOAL.x + 24, y: CFG.GOAL.y + 24 }), "top-left corner is top bins");
ok(!C.isTopBin({ x: 240, y: 280 }), "centre is not top bins");
ok(!C.isTopBin({ x: CFG.GOAL.x + 24, y: CFG.GOAL.y + CFG.GOAL.h - 24 }), "bottom corner is not top bins");

/* keeper skill ramp */
const s1 = C.keeperSkill(1), s10 = C.keeperSkill(10);
ok(s10.reaction < s1.reaction, "keeper reacts faster later");
ok(s10.readError < s1.readError, "keeper reads shots better later");
ok(s10.diveSpeed > s1.diveSpeed, "keeper dives faster later");
ok(s10.saveR > s1.saveR, "keeper reach grows later");

/* keeper save logic: weak central shot saved often, top-bin power rarely */
function goalRate(shot, kick, n, seed) {
  const rng = C.mulberry32(seed);
  let goals = 0, saved = 0;
  for (let i = 0; i < n; i++) {
    const o = C.resolveShot(shot, kick, rng, 0);
    if (o.result === "goal") goals++;
    if (o.result === "saved") saved++;
  }
  return { goals: goals / n, saved: saved / n };
}
const weakCentre = goalRate({ tx: 240, ty: 320, power: 0.25, curl: 0 }, 5, 400, 42);
ok(weakCentre.saved > 0.55, "weak central shot usually saved (" + weakCentre.saved.toFixed(2) + ")");
const topBin = goalRate({ tx: CFG.GOAL.x + 30, ty: CFG.GOAL.y + 30, power: 0.95, curl: 0 }, 5, 400, 42);
ok(topBin.goals > 0.8, "powered top-bin usually scores (" + topBin.goals.toFixed(2) + ")");
const early = goalRate({ tx: 150, ty: 260, power: 0.6, curl: 0 }, 1, 400, 7);
const late = goalRate({ tx: 150, ty: 260, power: 0.6, curl: 0 }, 10, 400, 7);
ok(early.goals > late.goals, "same shot scores less vs level-10 keeper (" +
   early.goals.toFixed(2) + " -> " + late.goals.toFixed(2) + ")");
const wide = C.resolveShot({ tx: 20, ty: 280, power: 0.8, curl: 0 }, 1, C.mulberry32(1), 3);
ok(wide.result === "miss" && wide.points === 0, "wide shot cannot be saved into a goal, no points");

/* scoring / streak */
const rngGoal = C.mulberry32(99);
let found = null;
for (let i = 0; i < 200 && !found; i++) {
  const o = C.resolveShot({ tx: CFG.GOAL.x + 28, ty: CFG.GOAL.y + 28, power: 1, curl: 0 }, 1, rngGoal, 0);
  if (o.result === "goal") found = o;
}
ok(found && found.topBin && found.points === 200, "top-bin goal pays 200 at streak 0");
const rngGoal2 = C.mulberry32(99);
let found2 = null;
for (let i = 0; i < 200 && !found2; i++) {
  const o = C.resolveShot({ tx: CFG.GOAL.x + 28, ty: CFG.GOAL.y + 28, power: 1, curl: 0 }, 1, rngGoal2, 5);
  if (o.result === "goal") found2 = o;
}
ok(found2 && found2.points === 300, "streak 5 multiplier pays 300 for top bins");
ok(C.resolveShot({ tx: 240, ty: 280, power: 0.5, curl: 0 }, 1, C.mulberry32(3), 99).mult === 1.5,
   "multiplier caps at 1.5x");

/* swipe mapping */
const swipeUp = C.swipeToShot(0, -300, 0);
ok(swipeUp.ty < 340 && swipeUp.power > 0.8, "hard swipe up = high powerful shot");
const swipeLeft = C.swipeToShot(-120, -220, 0);
ok(swipeLeft.tx < 200, "swipe left aims left");
ok(C.swipeToShot(0, -200, 60).curl > 0.9, "curved swipe adds curl");
ok(C.swipeToShot(900, -900, 0).tx <= CFG.W - 8, "target clamped on screen");

/* determinism with seeded keeper */
function sequence(seed) {
  const rng = C.mulberry32(seed), out = [];
  for (let k = 1; k <= 10; k++) {
    const o = C.resolveShot({ tx: 120 + k * 22, ty: 240 + (k % 3) * 30, power: 0.65, curl: 0.2 }, k, rng, k);
    out.push(o.result + ":" + o.points + ":" + o.dive.gx.toFixed(2));
  }
  return out.join("|");
}
ok(sequence(1234) === sequence(1234), "seeded keeper deterministic");
ok(sequence(1234) !== sequence(9876), "different seed, different keeper");

console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
