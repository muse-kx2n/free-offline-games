"use strict";
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "../bankshot/index.html"), "utf8");
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const mod = { exports: {} };
new Function("module", "exports", "window", script)(mod, mod.exports, {});
const C = mod.exports;

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name); } }

ok(C.W === 50 && C.H === 100, "field 50x100");
ok(C.POCKETS.length === 6, "six pockets");
ok(C.LEVELS.length === 12, "12 levels");
ok(!/https?:\/\//.test(htmlNoShared) && !/src=["']/.test(htmlNoShared) && !/href=["']/.test(htmlNoShared), "no external references");
C.LEVELS.forEach((L, i) => {
  const s = C.createState(i);
  let overlap = false;
  for (let a = 0; a < s.balls.length; a++) for (let b = a + 1; b < s.balls.length; b++) {
    const A = s.balls[a], B = s.balls[b];
    if (Math.hypot(A.x - B.x, A.y - B.y) < C.BALL_R * 2) overlap = true;
  }
  ok(!overlap, "level " + (i + 1) + " no overlapping balls");
});

// physics: head-on transfers momentum, cushion rebound, balls stop
{
  const s = C.createState(0);
  const res = C.simulateShot(s, Math.atan2(36 - 78, 12 - 25), 76);
  ok(s.balls[1].potted, "level 1 straight shot pots target");
  ok(res.complete, "level 1 completes");
  ok(C.allStopped(s), "balls stop after shot");
}
{
  const s = C.createState(0);
  s.balls[1].x = 8; s.balls[1].y = 8;
  C.simulateShot(s, Math.PI, 55); // into left cushion
  ok(s.cushionHit, "cushion hit registered");
}
ok(C.starsFor(0, 1) === 3 && C.starsFor(0, 2) === 2, "star logic par");
ok(C.starsFor(6, 2) === 3 && C.starsFor(6, 3) === 2, "star logic two-shot par");
{
  const p = C.applyResult(C.emptyProgress(), 0, 3);
  ok(p.unlocked === 2 && p.stars[0] === 3 && p.stars.length === 12, "progress unlock + stars shape");
  const p2 = C.applyResult(p, 0, 1);
  ok(p2.stars[0] === 3, "best stars kept on replay");
}

// Solver: greedy grid search per shot, assert each level completable within its shot limit.
function scoreState(before, after, res) {
  const L = C.LEVELS[after.levelIdx];
  let score = (C.targetsLeft(before) - C.targetsLeft(after)) * 100;
  if (res.complete) score += 1000;
  if (res.failed) score -= 500;
  if (res.scratch) score -= 60;
  if (L.bank && after.events.some(e => e.type === "pot" && e.ball === "target" && e.cushionBefore)) score += 80;
  // prefer leaving cue near remaining targets
  const cue = after.balls[0];
  if (cue.active) {
    let nearest = 1e9;
    for (const b of after.balls) if (b.type === "target" && b.active) nearest = Math.min(nearest, Math.hypot(b.x - cue.x, b.y - cue.y));
    if (nearest < 1e8) score -= nearest * 0.15;
  }
  return score;
}
function solveLevel(idx) {
  let state = C.createState(idx);
  const L = C.LEVELS[idx];
  const powers = [34, 44, 54, 64, 76, 90];
  for (let shot = 0; shot < L.shots; shot++) {
    let best = null;
    for (let deg = 0; deg < 360; deg += 1) {
      for (const power of powers) {
        const trial = C.cloneState(state);
        const res = C.simulateShot(trial, deg * Math.PI / 180, power);
        const sc = scoreState(state, trial, res);
        if (!best || sc > best.sc) best = { sc, trial, res, deg, power };
        if (res.complete && sc >= 1000) break;
      }
      if (best && best.res.complete) break;
    }
    state = best.trial;
    if (best.res.complete) return { solved: true, shots: shot + 1 };
    if (best.res.failed) return { solved: false, shots: shot + 1, why: state.failReason };
  }
  return { solved: false, shots: L.shots, why: "no solution in grid" };
}
for (let i = 0; i < 12; i++) {
  const r = solveLevel(i);
  console.log("  level", i + 1, C.LEVELS[i].name, "->", r.solved ? "solved in " + r.shots : "UNSOLVED " + (r.why || ""));
  ok(r.solved, "level " + (i + 1) + " solvable by grid search");
}

console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
