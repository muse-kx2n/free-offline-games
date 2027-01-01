'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', 'harbor-run', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name); }
}

// no external references
ok(!/https?:\/\//.test(htmlNoShared), 'no external URLs');
ok(!/\bsrc\s*=\s*['\"]/.test(htmlNoShared) && !/\bhref\s*=\s*['\"]/.test(htmlNoShared), 'no src/href references');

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
const { CFG, buildCourse, projectPoint, createState, stepGame, segmentAt } = core;

// constants
ok(CFG.W === 480 && CFG.H === 854, 'logical canvas 480x854');
ok(CFG.TIME_LIMIT === 90 && CFG.HULL_MAX === 3, '90s limit, 3 hull');
ok(CFG.GATE_TIME_BONUS === 3 && CFG.GATE_POINTS === 250, 'gate bonus +3s / 250pts');

// course determinism + structure
const a = buildCourse(20270101), b = buildCourse(20270101), c = buildCourse(42);
ok(JSON.stringify(a.segments.map(s => [s.curve, s.gate && s.gate.offset])) ===
   JSON.stringify(b.segments.map(s => [s.curve, s.gate && s.gate.offset])), 'seeded course deterministic');
ok(JSON.stringify(a.segments.map(s => s.curve)) !== JSON.stringify(c.segments.map(s => s.curve)),
   'different seed differs');
ok(a.segments.length === CFG.TOTAL_SEGMENTS, 'total segments');
ok(a.gates.length >= 12, 'at least 12 gates (' + a.gates.length + ')');
ok(a.gates.every(g => Math.abs(a.segments[g].gate.offset) <= 0.72), 'gate offsets in channel');
ok(a.finishZ === CFG.FINISH_SEGMENT * CFG.SEG_LEN, 'finish distance');
const hazards = a.segments.flatMap(s => s.sprites.filter(sp => !sp.scenery));
ok(hazards.length > 40, 'hazards placed (' + hazards.length + ')');
ok(hazards.every(sp => ['rock', 'buoy', 'wave'].includes(sp.type)), 'hazard types valid');
ok(a.segments.some(s => Math.abs(s.curve) > 2), 'course curves exist');

// projection monotonic scale + screen position
const near = projectPoint(0, 0, 1000, 0, CFG.CAM_H, 0);
const mid = projectPoint(0, 0, 5000, 0, CFG.CAM_H, 0);
const far = projectPoint(0, 0, 20000, 0, CFG.CAM_H, 0);
ok(near.scale > mid.scale && mid.scale > far.scale, 'projection scale monotonic decreasing');
ok(near.y > mid.y && mid.y > far.y, 'nearer points lower on screen');
ok(Math.abs(projectPoint(0, 0, 5000, 0, CFG.CAM_H, 0).x - CFG.W / 2) < 0.001, 'centred point projects to centre');
ok(projectPoint(2100, 0, 5000, 0, CFG.CAM_H, 0).x > CFG.W / 2, 'right offset projects right');

// steering + banking
function playingState(course) {
  const st = createState();
  st.mode = 'playing'; st.speed = CFG.MAX_SPEED * 0.8;
  return st;
}
{
  const course = buildCourse(7);
  const st = playingState(course);
  for (let i = 0; i < 30; i++) stepGame(st, { steer: 1 }, 1 / 60, course);
  ok(st.playerX > 0.4, 'steer right moves boat right (' + st.playerX.toFixed(2) + ')');
  ok(st.banking < -0.1, 'banking tilts into right turn (' + st.banking.toFixed(2) + ')');
  const st2 = playingState(course);
  for (let i = 0; i < 30; i++) stepGame(st2, { steer: -1 }, 1 / 60, course);
  ok(st2.playerX < -0.4 && st2.banking > 0.1, 'steer left + opposite banking');
  const st3 = playingState(course);
  st3.playerX = 2.05;
  for (let i = 0; i < 60; i++) stepGame(st3, { steer: 1 }, 1 / 60, course);
  ok(st3.playerX <= 2.1, 'playerX clamped');
}

// gate pass detection + time bonus + near miss
{
  const course = buildCourse(11);
  const gateSeg = course.gates[0];
  const st = playingState(course);
  st.position = gateSeg * CFG.SEG_LEN - 100;
  st.playerX = course.segments[gateSeg].gate.offset;
  st.speed = CFG.MAX_SPEED;
  const timeBefore = st.time;
  for (let i = 0; i < 10 && st.gatesHit === 0; i++) stepGame(st, { steer: 0 }, 1 / 60, course);
  ok(st.gatesHit === 1, 'gate pass detected');
  ok(st.score >= CFG.GATE_POINTS, 'gate points awarded (' + st.score + ')');
  ok(st.time > timeBefore + 2, 'gate time bonus applied (' + st.time.toFixed(1) + ')');
  ok(st.combo === 1, 'combo increments');
}
{
  const course = buildCourse(11);
  const gateSeg = course.gates[0];
  const st = playingState(course);
  st.position = gateSeg * CFG.SEG_LEN - 100;
  st.playerX = course.segments[gateSeg].gate.offset + 0.52; // inside gate, near edge
  st.speed = CFG.MAX_SPEED;
  for (let i = 0; i < 10 && st.gatesHit === 0; i++) stepGame(st, { steer: 0 }, 1 / 60, course);
  ok(st.events.some(e => e.type === 'near') || st.score >= CFG.GATE_POINTS + CFG.NEAR_MISS_POINTS,
     'near-miss bonus at gate edge (score ' + st.score + ')');
}
{
  const course = buildCourse(11);
  const gateSeg = course.gates[0];
  const st = playingState(course);
  st.position = gateSeg * CFG.SEG_LEN - 100;
  st.playerX = course.segments[gateSeg].gate.offset + 1.4; // well outside
  st.speed = CFG.MAX_SPEED; st.combo = 3;
  for (let i = 0; i < 10 && st.gatesMissed === 0; i++) stepGame(st, { steer: 0 }, 1 / 60, course);
  ok(st.gatesMissed === 1 && st.combo === 0, 'gate miss resets combo');
}

// rock collision costs hull + speed; wave slows without hull loss
function collisionTest(type) {
  const course = buildCourse(13);
  // find a segment with the wanted hazard, clear others nearby
  let segIdx = course.segments.findIndex(s => s.sprites.some(sp => sp.type === type && !sp.scenery));
  const sp = course.segments[segIdx].sprites.find(s => s.type === type && !s.scenery);
  const st = playingState(course);
  st.position = segIdx * CFG.SEG_LEN + 10;
  st.playerX = sp.offset;
  st.speed = CFG.MAX_SPEED;
  stepGame(st, { steer: 0 }, 1 / 60, course);
  return st;
}
{
  const st = collisionTest('rock');
  ok(st.hull === CFG.HULL_MAX - 1, 'rock hit costs 1 hull');
  ok(st.speed < CFG.MAX_SPEED * 0.6, 'rock hit cuts speed');
  ok(st.events.some(e => e.type === 'crash'), 'crash event emitted');
}
{
  const st = collisionTest('wave');
  ok(st.hull === CFG.HULL_MAX, 'wave crest costs no hull');
  ok(st.speed < CFG.MAX_SPEED * 0.75, 'wave crest slows boat');
}

// countdown, timeout, sunk, finish
{
  const course = buildCourse(3);
  const st = createState();
  st.mode = 'countdown'; st.countdown = 0.05;
  stepGame(st, { steer: 0 }, 1 / 30, course);
  stepGame(st, { steer: 0 }, 1 / 30, course);
  ok(st.mode === 'playing', 'countdown transitions to playing');
  st.time = 0.01; st.speed = 1000;
  stepGame(st, { steer: 0 }, 1 / 30, course);
  ok(st.mode === 'gameover' && !st.finished, 'timeout ends run');
}
{
  const course = buildCourse(3);
  const st = playingState(course);
  st.hull = 1;
  const segIdx = course.segments.findIndex(s => s.sprites.some(sp => sp.type === 'rock' && !sp.scenery));
  const sp = course.segments[segIdx].sprites.find(s => s.type === 'rock' && !s.scenery);
  st.position = segIdx * CFG.SEG_LEN + 10; st.playerX = sp.offset; st.speed = CFG.MAX_SPEED;
  stepGame(st, { steer: 0 }, 1 / 60, course);
  ok(st.mode === 'gameover' && st.hull === 0, 'third hit sinks run');
}
{
  const course = buildCourse(3);
  const st = playingState(course);
  st.position = course.finishZ - 10; st.speed = CFG.MAX_SPEED; st.time = 20;
  stepGame(st, { steer: 0 }, 1 / 60, course);
  ok(st.finished && st.mode === 'gameover', 'crossing finish ends run as finished');
  ok(st.score >= 20 * 25, 'finish time bonus in score (' + st.score + ')');
}

// full-run determinism: same inputs, same outcome
function simulate() {
  const course = buildCourse(20270101);
  const st = createState();
  st.mode = 'playing';
  const rng = core.mulberry32(99);
  for (let i = 0; i < 60 * 45 && st.mode === 'playing'; i++) {
    // steer toward next gate like a decent player
    const nextGate = course.gates.find(g => g * CFG.SEG_LEN > st.position);
    let steer = 0;
    if (nextGate != null) steer = core.clamp((course.segments[nextGate].gate.offset - st.playerX) * 1.6, -1, 1);
    stepGame(st, { steer }, 1 / 60, course);
  }
  return { score: st.score, gates: st.gatesHit, hull: st.hull, pos: Math.round(st.position), mode: st.mode, finished: st.finished };
}
const run1 = simulate(), run2 = simulate();
ok(JSON.stringify(run1) === JSON.stringify(run2), 'full run deterministic ' + JSON.stringify(run1));
ok(run1.gates >= 5, 'gate-seeking player hits gates (' + run1.gates + ')');
ok(run1.pos > CFG.SEG_LEN * 150, 'boat covers real distance');

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
