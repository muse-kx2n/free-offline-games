'use strict';
/* Deterministic physics test for Rocket Jubilee.
   Reimplements the spec maths with the SAME numbers as index.html
   (and asserts those numbers appear in the game file), then simulates
   launches with segment collision exactly as the game does. */
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'files', 'rocket-jubilee', 'index.html'), 'utf8');

// --- Spec constants (must match index.html) ---
const LAUNCH_SPEED = 1.85, GRAVITY = 3.2, START_Y = 0.86, ROCKET_RADIUS = 0.012;
const RING_TIMES = {
  1: [0.17], 2: [0.12, 0.22], 3: [0.09, 0.155, 0.22],
  4: [0.07, 0.12, 0.17, 0.22], 5: [0.055, 0.096, 0.138, 0.179, 0.22]
};
for (const needle of ['LAUNCH_SPEED = 1.85', 'GRAVITY      = 3.2', 'START_Y      = 0.86',
                      'ROCKET_RADIUS= 0.012', '0.055, 0.096, 0.138, 0.179, 0.22']) {
  if (!html.includes(needle)) { console.error('FAIL: index.html missing constant:', needle); process.exit(1); }
}
console.log('Constants in index.html match spec numbers: OK');

function widthLimitAngle(W, H, ringRadiusH) {
  const room = W / 2 - ringRadiusH * H - 0.01 * H;
  const reach = LAUNCH_SPEED * H * 0.22;
  return Math.asin(Math.max(0, Math.min(1, room / reach))) * 180 / Math.PI;
}
function traj(W, H, angleDeg, t) {
  const a = angleDeg * Math.PI / 180;
  return { x: W / 2 + LAUNCH_SPEED * H * Math.sin(a) * t,
           y: START_Y * H - LAUNCH_SPEED * H * Math.cos(a) * t + 0.5 * GRAVITY * H * t * t };
}
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Simulate one launch; returns {hit: [bool...], missedAt: index|-1}
// Mirrors game rules: collision first each step, then upward centreline miss.
function simulate(W, H, targetAngle, launchAngle, ringCount, radiusH, dt) {
  const rings = RING_TIMES[ringCount].map(t => {
    const p = traj(W, H, targetAngle, t);
    return { x: p.x, y: p.y, radius: radiusH * H, hit: false };
  });
  const a = launchAngle * Math.PI / 180;
  let x = W / 2, y = START_Y * H;
  let vx = LAUNCH_SPEED * H * Math.sin(a), vy = -LAUNCH_SPEED * H * Math.cos(a);
  let missedAt = -1;
  for (let step = 0; step < 2000; step++) {
    const px = x, py = y;
    vy += GRAVITY * H * dt; x += vx * dt; y += vy * dt;
    for (const r of rings) {
      if (!r.hit && segDist(r.x, r.y, px, py, x, y) <= r.radius - ROCKET_RADIUS * H) r.hit = true;
    }
    if (rings.every(r => r.hit)) break;
    for (let i = 0; i < rings.length; i++) {
      if (!rings[i].hit && py > rings[i].y && y <= rings[i].y && vy < 0) { missedAt = i; break; }
    }
    if (missedAt >= 0 || y > 0.91 * H || x < 0 || x > W || y < 0) break;
  }
  return { hit: rings.map(r => r.hit), missedAt, rings };
}

let failures = 0;
function check(name, cond) {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + name);
  if (!cond) failures++;
}

// Radius per ring count: use the smallest (hardest) radius at which that
// count appears in the round table (1:.058 2:.054 3:.045 4:.040 5:.032 floor).
const HARDEST_RADIUS = { 1: 0.058, 2: 0.054, 3: 0.045, 4: 0.040, 5: 0.032 };

for (const [W, H] of [[360, 740], [320, 700]]) {
  for (let count = 1; count <= 5; count++) {
    const radiusH = HARDEST_RADIUS[count];
    const limit = Math.min(24, widthLimitAngle(W, H, radiusH));
    const nearLimit = 0.65 * limit; // game picks target within ~65% of range
    for (const target of [10, -10, nearLimit, -nearLimit]) {
      for (const dt of [1 / 60, 1 / 30]) { // 1/30 = game's dt cap
        const r = simulate(W, H, target, target, count, radiusH, dt);
        check(`${W}x${H} rings=${count} target=${target.toFixed(2)}deg exact launch dt=1/${Math.round(1/dt)} collects all`,
              r.hit.every(Boolean) && r.missedAt === -1);
      }
      // Rings stay on screen at this target angle
      const r = simulate(W, H, target, target, count, radiusH, 1 / 60);
      check(`${W}x${H} rings=${count} target=${target.toFixed(2)}deg rings on screen`,
            r.rings.every(ring => ring.x - ring.radius >= 0 && ring.x + ring.radius <= W));
    }
    // Deliberately off by +6 degrees must miss (forgiving 1-ring round 1
    // uses radius .058H and may still clip it; assert miss for counts >= 2,
    // and report count 1 either way).
    const off = simulate(W, H, 10, 16, count, radiusH, 1 / 60);
    if (count >= 2) {
      check(`${W}x${H} rings=${count} launch +6deg off target misses`, !off.hit.every(Boolean));
    } else {
      console.log(`INFO  ${W}x${H} rings=1 launch +6deg off: hit=${off.hit} (round 1 is deliberately forgiving)`);
    }
    const offNeg = simulate(W, H, -12, -18, count, radiusH, 1 / 60);
    if (count >= 2) {
      check(`${W}x${H} rings=${count} launch -6deg off target misses`, !offNeg.hit.every(Boolean));
    }
  }
}

// Sanity: last ring height ~0.53H as specified.
const lastY = traj(360, 740, 0, 0.22).y / 740;
check(`last ring y at t=0.22 is ~0.53H (got ${lastY.toFixed(3)}H)`, Math.abs(lastY - 0.53) < 0.01);

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
