'use strict';
const fs = require('fs');
const path = require('path');
const htmlPath = path.join(__dirname, '..', 'pocket-pool', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, detail || ''); }
}

/* No external assets */
check('no external http(s) references', !/https?:\/\//.test(htmlNoShared));
check('no src=/href= assets', !/<(script|link|img|audio|video)[^>]*\b(src|href)\s*=/.test(htmlNoShared));

/* Extract and load the game script (it exports pure physics under Node) */
const m = html.match(/<script>([\s\S]*?)<\/script>/);
check('script block found', !!m);
const mod = { exports: {} };
new Function('module', 'exports', m[1])(mod, mod.exports);
const G = mod.exports;

/* Spec constants */
check('field 100x50', G.FIELD_W === 100 && G.FIELD_H === 50);
check('ball radius 1.125', G.BALL_R === 1.125);
check('pocket radius 2.5', G.POCKET_R === 2.5);
check('six pockets', G.POCKETS.length === 6);
check('speeds 65..260', G.MIN_SPEED === 65 && G.MAX_SPEED === 260);
check('friction 22', G.FRICTION === 22);
check('ball restitution 0.96', G.BALL_RESTITUTION === 0.96);
check('cushion restitution 0.82', G.CUSHION_RESTITUTION === 0.82);
check('max pull 22', G.MAX_PULL === 22);
check('timestep 1/120', Math.abs(G.STEP - 1 / 120) < 1e-12);
check('shotSpeed(0)=65', G.shotSpeed(0) === 65);
check('shotSpeed(22)=260', G.shotSpeed(22) === 260);
check('shotSpeed clamps beyond max pull', G.shotSpeed(99) === 260);

/* Layouts: counts, inside field, no overlaps (incl. cue) */
const expectedCounts = [6, 7, 8, 8, 9, 9, 9, 9];
G.LAYOUTS.forEach((layout, li) => {
  check(`layout ${li} ball count ${expectedCounts[li]}`, layout.length === expectedCounts[li], layout.length);
  const balls = G.createBalls(li);
  let inside = true, overlap = false;
  for (const b of balls) {
    if (b.x < G.BALL_R || b.x > G.FIELD_W - G.BALL_R || b.y < G.BALL_R || b.y > G.FIELD_H - G.BALL_R) inside = false;
  }
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const d = Math.hypot(balls[i].x - balls[j].x, balls[i].y - balls[j].y);
    if (d < G.BALL_R * 2) overlap = true;
  }
  check(`layout ${li} balls inside field`, inside);
  check(`layout ${li} no overlaps`, !overlap);
});
check('cue starts at (20,25)', G.createBalls(0)[0].x === 20 && G.createBalls(0)[0].y === 25);

/* Head-on collision: momentum transfer (friction off to isolate) */
{
  const balls = G.createBalls(0).slice(0, 2);
  balls[0].x = 40; balls[0].y = 25; balls[0].vx = 100; balls[0].vy = 0;
  balls[1].x = 46; balls[1].y = 25; balls[1].vx = 0; balls[1].vy = 0;
  const pBefore = balls[0].vx + balls[1].vx;
  for (let s = 0; s < 60; s++) G.stepPhysics(balls, G.STEP, { friction: 0 });
  const pAfter = balls[0].vx + balls[1].vx;
  check('head-on: target ball moves forward fast', balls[1].vx > 90, balls[1].vx);
  check('head-on: cue nearly stops', Math.abs(balls[0].vx) < 6, balls[0].vx);
  check('head-on: momentum ~conserved (restitution loss only)',
    pAfter <= pBefore + 0.001 && pAfter > pBefore * 0.95, `${pBefore} -> ${pAfter}`);
  check('head-on: no residual overlap',
    Math.hypot(balls[0].x - balls[1].x, balls[0].y - balls[1].y) >= G.BALL_R * 2 - 1e-6);
}

/* Cushion rebound */
{
  const balls = G.createBalls(0).slice(0, 1);
  balls[0].x = 95; balls[0].y = 25; balls[0].vx = 120; balls[0].vy = 0;
  let sawCushion = false;
  for (let s = 0; s < 120; s++) {
    const evs = G.stepPhysics(balls, G.STEP, { friction: 0 });
    if (evs.some(e => e.type === 'cushion')) sawCushion = true;
    if (sawCushion) break;
  }
  check('cushion event fired', sawCushion);
  check('cushion rebound reverses vx at 0.82', balls[0].vx < 0 && Math.abs(balls[0].vx + 120 * 0.82) < 1, balls[0].vx);
  check('ball stays inside field', balls[0].x <= G.FIELD_W - G.BALL_R + 1e-9);
}

/* Pocket capture */
{
  const balls = G.createBalls(0).slice(0, 2);
  balls[1].x = 94; balls[1].y = 44; balls[1].vx = 60; balls[1].vy = 60; /* toward (100,50) pocket */
  let potted = null;
  for (let s = 0; s < 240 && !potted; s++) {
    const evs = G.stepPhysics(balls, G.STEP);
    potted = evs.find(e => e.type === 'pocket') || null;
  }
  check('pocket capture event', !!potted && potted.id === 1);
  check('potted ball inactive', balls[1].active === false && balls[1].potted === true);
}

/* Balls eventually stop under friction */
{
  const balls = G.createBalls(0);
  balls[0].vx = G.MAX_SPEED; balls[0].vy = 30;
  let steps = 0;
  while (G.ballsMoving(balls) && steps < 120 * 30) { G.stepPhysics(balls, G.STEP); steps++; }
  check('all balls eventually stop', !G.ballsMoving(balls), `steps=${steps}`);
  check('stop within 30 simulated seconds', steps < 120 * 30, steps);
}

/* Determinism: identical inputs, identical results */
{
  function run() {
    const balls = G.createBalls(4);
    balls[0].vx = 210; balls[0].vy = -18;
    for (let s = 0; s < 120 * 12; s++) G.stepPhysics(balls, G.STEP);
    return JSON.stringify(balls.map(b => [b.id, +b.x.toFixed(9), +b.y.toFixed(9), b.active]));
  }
  check('deterministic simulation', run() === run());
}

/* Full-power break does not tunnel balls out of the field */
{
  const balls = G.createBalls(0);
  balls[0].vx = G.MAX_SPEED; balls[0].vy = 0;
  let escaped = false;
  for (let s = 0; s < 120 * 20; s++) {
    G.stepPhysics(balls, G.STEP);
    for (const b of balls) {
      if (b.active && (b.x < 0 || b.x > G.FIELD_W || b.y < 0 || b.y > G.FIELD_H)) escaped = true;
    }
  }
  check('no ball escapes field on full-power break', !escaped);
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
