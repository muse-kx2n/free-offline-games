'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', 'apex-drift', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
}

// no external references
ok(!/https?:\/\//.test(htmlNoShared), 'no external URLs');
ok(!/\bsrc\s*=\s*['"]/.test(htmlNoShared) && !/\bhref\s*=\s*['"]/.test(htmlNoShared), 'no src/href references');

// extract and syntax-check both scripts, load core in a sandbox
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
ok(scripts.length === 2, 'two script blocks (core + browser)');
scripts.forEach((s, i) => {
  try { new vm.Script(s); ok(true, 'script ' + i + ' syntax'); }
  catch (e) { ok(false, 'script ' + i + ' syntax: ' + e.message); }
});
const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(scripts[0], sandbox);
const core = sandbox.module.exports;
const { CFG, buildTrack, projectPoint, createState, stepGame, segmentAt, maxSpeedFor } = core;

// constants
ok(CFG.W === 480 && CFG.H === 854, 'logical canvas 480x854');
ok(CFG.TIME_LIMIT === 75, '75 second run');
ok(CFG.CRASH_MAX === 3, '3 hard crashes end run');
ok(CFG.CHECKPOINT_TIME === 8, 'checkpoint adds 8s');
ok(CFG.COMBO_MAX === 8, 'combo caps at x8');

// track determinism + structure
const a = buildTrack(CFG.SEED), b = buildTrack(CFG.SEED), c = buildTrack(42);
const sig = t => JSON.stringify(t.segments.map(s => [s.curve.toFixed(3), s.p2.world.y,
  s.sprites.map(sp => sp.type + sp.offset.toFixed(2)).join(',')]));
ok(sig(a) === sig(b), 'seeded track deterministic');
ok(sig(a) !== sig(c), 'different seed differs');
ok(a.segments.length === CFG.TOTAL_SEGMENTS, 'total segments');
ok(a.checkpoints.length >= 4, 'checkpoints placed (' + a.checkpoints.length + ')');
ok(a.checkpoints.every(i => a.segments[i].checkpoint), 'checkpoint flags set');
ok(a.segments.slice(0, 60).every(s => Math.abs(s.curve) < 0.01), 'start straight is straight');
ok(a.segments.some(s => Math.abs(s.curve) > 3), 'hard curves exist');
ok(a.segments.some(s => Math.abs(s.p2.world.y) > 4000), 'hills exist');
const hazards = a.segments.flatMap(s => s.sprites.filter(sp => !sp.scenery));
ok(hazards.length > 60, 'hazards placed (' + hazards.length + ')');
ok(hazards.every(sp => ['cone', 'barrier'].includes(sp.type)), 'hazard types valid');
ok(hazards.every(sp => Math.abs(sp.offset) <= 0.95), 'hazards on road');
ok(a.trackLength === CFG.TOTAL_SEGMENTS * CFG.SEG_LEN, 'track length');

// projection monotonic scale + screen position
const near = projectPoint(0, 0, 1000, 0, CFG.CAM_H, 0);
const mid = projectPoint(0, 0, 5000, 0, CFG.CAM_H, 0);
const far = projectPoint(0, 0, 20000, 0, CFG.CAM_H, 0);
ok(near.scale > mid.scale && mid.scale > far.scale, 'projection scale monotonic decreasing');
ok(near.y > mid.y && mid.y > far.y, 'nearer points lower on screen');
ok(near.w > mid.w && mid.w > far.w, 'road width shrinks with distance');
ok(Math.abs(projectPoint(0, 0, 5000, 0, CFG.CAM_H, 0).x - CFG.W / 2) < 1, 'centred point projects to centre');
ok(projectPoint(2100, 0, 5000, 0, CFG.CAM_H, 0).x > CFG.W / 2, 'right offset projects right');
ok(projectPoint(0, 3000, 5000, 0, CFG.CAM_H, 0).y < projectPoint(0, 0, 5000, 0, CFG.CAM_H, 0).y,
   'higher world point projects higher');

function freshPlaying() {
  const track = buildTrack(CFG.SEED);
  const st = createState(track);
  st.phase = 'playing';
  return st;
}
const DT = 1 / 120;
function run(st, input, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepGame(st, input, DT);
  return st;
}

// countdown -> playing
{
  const st = createState(buildTrack(CFG.SEED));
  st.phase = 'countdown';
  run(st, { steer: 0, drift: false }, 3.4);
  ok(st.phase === 'playing', 'countdown reaches playing');
  ok(st.events.some(e => e.type === 'go'), 'GO event fired');
}

// auto-accelerate + speed ramp
{
  const st = freshPlaying();
  st.track.segments.forEach(sg => sg.sprites.forEach(sp => { sp.hit = true; }));
  run(st, { steer: 0, drift: false }, 6);
  ok(st.speed > 6000, 'car auto-accelerates (' + Math.round(st.speed) + ')');
  ok(st.position > 20000, 'car travels forward');
  ok(maxSpeedFor({ elapsed: 0 }) === CFG.START_MAX_SPEED, 'start max speed');
  ok(maxSpeedFor({ elapsed: 999 }) === CFG.MAX_SPEED, 'max speed ramps to cap');
}

// steering moves car, clamped
{
  const st = freshPlaying(); st.speed = 9000;
  run(st, { steer: 1, drift: false }, 0.5);
  ok(st.playerX > 0.3, 'steer right moves right (' + st.playerX.toFixed(2) + ')');
  const st2 = freshPlaying(); st2.speed = 9000;
  run(st2, { steer: -1, drift: false }, 3);
  ok(st2.playerX >= -2.4, 'playerX clamped');
}

// centrifugal force pushes out of a curve
{
  const st = freshPlaying(); st.speed = 11000;
  // find a hard right curve and sit in it
  const idx = st.track.segments.findIndex(s => s.curve > 3.5);
  st.position = idx * CFG.SEG_LEN - CFG.PLAYER_Z;
  const x0 = st.playerX;
  run(st, { steer: 0, drift: false }, 0.6);
  ok(st.playerX < x0 - 0.05, 'curve pushes car outward (' + st.playerX.toFixed(2) + ')');
}

// drift scoring + clean exit bonus + combo growth
{
  const st = freshPlaying(); st.speed = 10000;
  st.track.segments.forEach(sg => sg.sprites.forEach(sp => { sp.hit = true; }));
  // S-drifts: alternate lock to stay on the road like a player would
  for (let i = 0; i < 240; i++)
    stepGame(st, { steer: (Math.floor(i / 60) % 2 ? -0.5 : 0.5), drift: true }, DT);
  ok(st.drifting, 'drift engages at speed with steer');
  ok(st.score > 150, 'drift scores points (' + st.score + ')');
  ok(st.driftTime > 1.5, 'drift time accumulates');
  const scoreBefore = st.score, comboBefore = st.combo;
  run(st, { steer: 0, drift: false }, 0.1);
  ok(!st.drifting, 'drift ends on release');
  ok(st.score >= scoreBefore + CFG.DRIFT_EXIT_BONUS, 'clean exit bonus paid');
  ok(st.combo === comboBefore + 1, 'combo grows on clean exit');
  ok(st.bestDrift > 1.5, 'best drift recorded');
}

// no drift at low speed or without steer
{
  const st = freshPlaying(); st.speed = 2000;
  run(st, { steer: 1, drift: true }, 0.5);
  ok(!st.drifting, 'no drift at low speed');
  const st2 = freshPlaying(); st2.speed = 10000;
  run(st2, { steer: 0, drift: true }, 0.5);
  ok(!st2.drifting, 'no drift without steering');
}

// short drift gives no exit bonus
{
  const st = freshPlaying(); st.speed = 10000;
  run(st, { steer: 0.8, drift: true }, 0.3);
  const evCount = st.events.filter(e => e.type === 'driftend').length;
  run(st, { steer: 0, drift: false }, 0.1);
  ok(st.events.filter(e => e.type === 'driftend').length === evCount, 'short drift: no exit bonus');
  ok(st.combo === 1, 'short drift: combo unchanged');
}

// offroad slows the car
{
  const st = freshPlaying(); st.speed = 10000; st.playerX = 1.6;
  run(st, { steer: 0, drift: false }, 1.5);
  ok(st.speed < 6000, 'offroad scrubs speed (' + Math.round(st.speed) + ')');
}

// checkpoint adds time + points
{
  const st = freshPlaying(); st.speed = 10000; st.timeLeft = 40;
  const cp = st.track.checkpoints[0];
  st.position = cp * CFG.SEG_LEN - CFG.PLAYER_Z - 400;
  run(st, { steer: 0, drift: false }, 0.4);
  ok(st.checkpointsHit === 1, 'checkpoint registered');
  ok(st.timeLeft > 47, 'checkpoint added time (' + st.timeLeft.toFixed(1) + ')');
  ok(st.score >= CFG.CHECKPOINT_POINTS, 'checkpoint points paid');
}

// barrier collision: hard crash at speed, combo reset, speed cut
{
  const st = freshPlaying(); st.speed = 11000; st.combo = 4;
  const idx = st.track.segments.findIndex(s =>
    s.sprites.some(sp => sp.type === 'barrier'));
  const seg = st.track.segments[idx];
  const bar = seg.sprites.find(sp => sp.type === 'barrier');
  st.playerX = bar.offset;
  st.position = idx * CFG.SEG_LEN - CFG.PLAYER_Z - 300;
  run(st, { steer: 0, drift: false }, 0.3);
  ok(st.crashes === 1, 'hard barrier hit counts a crash');
  ok(st.combo === 1, 'crash resets combo');
  ok(st.speed < 7000, 'crash cuts speed (' + Math.round(st.speed) + ')');
  ok(bar.hit, 'barrier marked hit (no double count)');
}

// cone clip is soft (no crash)
{
  const st = freshPlaying(); st.speed = 11000;
  const idx = st.track.segments.findIndex(s =>
    s.sprites.some(sp => sp.type === 'cone'));
  const seg = st.track.segments[idx];
  const cone = seg.sprites.find(sp => sp.type === 'cone');
  st.track.segments.forEach(sg => sg.sprites.forEach(sp => { if (sp.type === 'barrier') sp.hit = true; }));
  st.playerX = cone.offset;
  st.position = idx * CFG.SEG_LEN - CFG.PLAYER_Z - 300;
  run(st, { steer: 0, drift: false }, 0.3);
  ok(st.crashes === 0, 'cone clip is not a crash');
}

// near miss pays without contact
{
  const st = freshPlaying(); st.speed = 11000;
  const idx = st.track.segments.findIndex(s =>
    s.sprites.some(sp => sp.type === 'barrier' && Math.abs(sp.offset) < 0.3));
  const seg = st.track.segments[idx];
  const bar = seg.sprites.find(sp => sp.type === 'barrier');
  st.playerX = bar.offset + 0.55; // close but clear of the 0.85-scaled overlap
  st.position = idx * CFG.SEG_LEN - CFG.PLAYER_Z - 300;
  const score0 = st.score;
  run(st, { steer: 0, drift: false }, 0.3);
  ok(st.nearMisses >= 1, 'near miss registered');
  ok(st.score > score0, 'near miss pays points');
  ok(st.crashes === 0, 'near miss is not a crash');
}

// three crashes end the run
{
  const st = freshPlaying();
  st.crashes = CFG.CRASH_MAX - 1;
  st.speed = 11000;
  const idx = st.track.segments.findIndex(s =>
    s.sprites.some(sp => sp.type === 'barrier'));
  const bar = st.track.segments[idx].sprites.find(sp => sp.type === 'barrier');
  st.playerX = bar.offset;
  st.position = idx * CFG.SEG_LEN - CFG.PLAYER_Z - 300;
  run(st, { steer: 0, drift: false }, 0.3);
  ok(st.phase === 'over' && st.endReason === 'wrecked', 'third crash wrecks the car');
}

// timer expiry ends the run
{
  const st = freshPlaying(); st.timeLeft = 0.5; st.speed = 8000;
  run(st, { steer: 0, drift: false }, 1);
  ok(st.phase === 'over' && st.endReason === 'time', 'clock expiry ends run');
  ok(st.timeLeft === 0, 'time clamped at zero');
}

// full simulated run: drift-seeking driver survives and scores
{
  const st = freshPlaying();
  let t = 0, driftHeld = false;
  while (st.phase === 'playing' && t < 200) {
    const seg = segmentAt(st.track, st.position + CFG.PLAYER_Z + 2400);
    let steer = Math.max(-1, Math.min(1, seg.curve * 0.42 - st.playerX * 0.95));
    // dodge hazards like a player who can see them coming
    for (let k = 4; k < 16; k++) {
      const ahead = segmentAt(st.track, st.position + CFG.PLAYER_Z + k * CFG.SEG_LEN);
      for (const sp of ahead.sprites) {
        if (!sp.scenery && !sp.hit && Math.abs(sp.offset - st.playerX) < 0.6) {
          steer = sp.offset > st.playerX ? -1 : 1;
        }
      }
    }
    if (Math.abs(seg.curve) > 1.9) driftHeld = true;
    if (Math.abs(seg.curve) < 0.7) driftHeld = false;
    stepGame(st, { steer: steer, drift: driftHeld }, DT);
    t += DT;
  }
  ok(st.phase === 'over', 'simulated run terminates (' + st.endReason + ')');
  ok(st.score > 1000, 'simulated run scores (' + st.score + ')');
  ok(st.checkpointsHit >= 2, 'simulated run hits checkpoints (' + st.checkpointsHit + ')');
  console.log('  sim: ' + t.toFixed(0) + 's, score ' + st.score + ', checkpoints ' +
              st.checkpointsHit + ', crashes ' + st.crashes + ', best combo x' + st.bestCombo);
}

// determinism of a scripted run
{
  function scripted() {
    const st = freshPlaying();
    for (let i = 0; i < 120 * 20; i++) {
      const steer = Math.sin(i / 240) * 0.9;
      stepGame(st, { steer: steer, drift: Math.abs(steer) > 0.5 }, DT);
    }
    return [st.score, Math.round(st.position), st.crashes, st.checkpointsHit].join('|');
  }
  ok(scripted() === scripted(), 'scripted run deterministic');
}

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
