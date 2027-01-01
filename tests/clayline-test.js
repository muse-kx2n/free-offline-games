'use strict';
/* Clayline tests: extract the game script from index.html and exercise its
   pure logic under Node (DOM code is guarded and does not run). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', 'clayline', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-9); }

// No external references
ok(!/https?:\/\//.test(htmlNoShared), 'no external URLs');
ok(!/\bsrc=/.test(htmlNoShared) && !/\bhref=/.test(htmlNoShared), 'no src/href references');

// Extract and load script
const m = html.match(/<script>([\s\S]*?)<\/script>/);
ok(!!m, 'script block found');
const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox);
const G = sandbox.module.exports;
const { CONFIG, mulberry32, spawnInterval, speedRamp, launchClay, stepClay, evaluateShot, streakMultiplier, applyBreak } = G;

// Constants
ok(CONFIG.W === 480 && CONFIG.H === 854, 'logical canvas 480x854');
ok(CONFIG.duration === 60, '60 second game');
ok(CONFIG.shellsPerLoad === 2 && near(CONFIG.reloadTime, 0.8), '2 shells, 0.8s reload');
ok(CONFIG.scores.break === 100 && CONFIG.scores.perfect === 150 && CONFIG.scores.golden === 300, 'scoring 100/150/300');

// Spawn ramp
ok(near(spawnInterval(0), 1.15), 'spawn interval starts 1.15s');
ok(near(spawnInterval(60), 0.55), 'spawn interval ends 0.55s');
ok(spawnInterval(10) > spawnInterval(30) && spawnInterval(30) > spawnInterval(50), 'spawn interval decreases monotonically');
ok(near(speedRamp(0), 1) && near(speedRamp(60), 1.35), 'speed ramp 1.0 -> 1.35');

// Determinism with seed
function sequence(seed) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < 12; i++) {
    const c = launchClay(rng, i * 5);
    out.push([c.x, c.y, Math.round(c.vx * 1000), Math.round(c.vy * 1000), c.golden].join(','));
  }
  return out.join('|');
}
ok(sequence(42) === sequence(42), 'same seed gives identical clay sequence');
ok(sequence(42) !== sequence(43), 'different seed gives different sequence');

// Launch geometry
{
  const rng = mulberry32(7);
  let leftOk = true, rightOk = true, upOk = true, radiusOk = true;
  for (let i = 0; i < 200; i++) {
    const L = launchClay(rng, 30, 'left');
    const R = launchClay(rng, 30, 'right');
    if (!(L.x === 38 && L.vx > 0)) leftOk = false;
    if (!(R.x === CONFIG.W - 38 && R.vx < 0)) rightOk = false;
    if (!(L.vy < -380 && R.vy < -380)) upOk = false;
    if (!(L.r > 14 && L.r < 27)) radiusOk = false;
  }
  ok(leftOk, 'left trap launches rightward from x=38');
  ok(rightOk, 'right trap launches leftward');
  ok(upOk, 'clays launch upward');
  ok(radiusOk, 'clay radius in depth-scaled range');
}

// Arc physics: rises, apexes, falls, dies at field; spin advances
{
  const clay = launchClay(mulberry32(3), 0, 'left');
  const y0 = clay.y;
  let minY = clay.y, steps = 0;
  while (clay.alive && steps < 60 * 6) {
    stepClay(clay, 1 / 60);
    minY = Math.min(minY, clay.y);
    steps++;
  }
  ok(minY < y0 - 180, 'clay arcs well above trap height (apex y=' + Math.round(minY) + ')');
  ok(!clay.alive, 'clay eventually leaves play');
  ok(steps > 60 && steps < 60 * 4, 'flight time is readable (' + (steps / 60).toFixed(2) + 's)');
  ok(Math.abs(clay.spin) > 5, 'clay spins in flight');
  // Gravity check: vy increases by g*dt
  const c2 = { x: 240, y: 300, vx: 0, vy: 0, r: 21, spin: 0, spinRate: 1, alive: true, age: 0 };
  stepClay(c2, 0.5);
  ok(near(c2.vy, CONFIG.gravity * 0.5), 'gravity accelerates clay at CONFIG.gravity');
}

// Hit / miss spread logic
{
  const clay = { x: 240, y: 400, r: 21, alive: true, golden: false };
  ok(evaluateShot(clay, 240, 400, mulberry32(1)) === 'perfect', 'dead-centre shot is perfect');
  ok(evaluateShot(clay, 240 + 30, 400, mulberry32(1)) === 'break', 'near shot breaks');
  ok(evaluateShot(clay, 240 + 200, 400, mulberry32(1)) === null, 'far shot misses');
  ok(evaluateShot({ ...clay, alive: false }, 240, 400, mulberry32(1)) === null, 'dead clay cannot be hit');
  // Outer cone falloff: many seeded shots at fixed outer distance break sometimes, not always
  let breaks = 0;
  const rng = mulberry32(99);
  for (let i = 0; i < 400; i++) {
    if (evaluateShot(clay, 240 + 58, 400, rng) === 'break') breaks++;
  }
  ok(breaks > 20 && breaks < 380, 'outer cone breaks with falloff (' + breaks + '/400)');
  // Closer outer shots break more often than farther ones
  function rate(dist) {
    const r = mulberry32(5); let b = 0;
    for (let i = 0; i < 400; i++) if (evaluateShot(clay, 240 + dist, 400, r)) b++;
    return b;
  }
  ok(rate(44) > rate(60), 'falloff decreases with distance');
}

// Scoring and streaks
{
  ok(near(streakMultiplier(0), 1), 'multiplier starts x1');
  ok(near(streakMultiplier(10), 1.5) && near(streakMultiplier(99), 1.5), 'multiplier caps x1.5');
  const st = { score: 0, streak: 0, bestStreak: 0 };
  ok(applyBreak(st, { golden: false }, 'break') === 100 && st.score === 100 && st.streak === 1, 'plain break scores 100');
  ok(applyBreak(st, { golden: false }, 'perfect') === Math.round(150 * 1.05), 'perfect scores 150 x streak multiplier');
  const st2 = { score: 0, streak: 0, bestStreak: 0 };
  ok(applyBreak(st2, { golden: true }, 'break') === 300, 'golden clay scores 300');
  const st3 = { score: 0, streak: 20, bestStreak: 20 };
  ok(applyBreak(st3, { golden: false }, 'break') === 150, 'capped multiplier applies (100 x1.5)');
  ok(st.bestStreak === 2, 'best streak tracked');
}

// Golden frequency roughly matches chance over many launches
{
  const rng = mulberry32(1234);
  let golden = 0; const N = 4000;
  for (let i = 0; i < N; i++) if (launchClay(rng, 0).golden) golden++;
  const rate = golden / N;
  ok(rate > 0.05 && rate < 0.11, 'golden rate near 8% (' + (rate * 100).toFixed(1) + '%)');
}

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
