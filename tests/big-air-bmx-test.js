'use strict';
/* Big Air BMX core test: extracts the <script> from index.html and runs it
   under Node (browser init is guarded by typeof document). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, '..', 'big-air-bmx', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (!scripts.length) { console.error('FAIL: no <script> found'); process.exit(1); }
const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(scripts.join('\n'), sandbox, { filename: 'big-air-bmx-extracted.js' });
const G = sandbox.module.exports;

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('FAIL  ' + name); }
}
function approx(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-6); }

/* constants */
console.log('constants');
ok(G.CFG.TIME_LIMIT === 75, '75 second runs');
ok(G.CFG.MAX_CRASHES === 3, '3 crashes ends run');
ok(G.CFG.GRAVITY > 0 && G.CFG.MAX_SPEED > 15, 'gravity + speed sane');
ok(G.TRICKS.tailwhip.points > G.TRICKS.barspin.points, 'tailwhip worth more than barspin');
ok(!/https?:\/\//.test(html) && !/<script[^>]+src=/.test(htmlNoShared) && !/<link/.test(html),
   'zero external references');

/* terrain generation: determinism + randomness */
console.log('terrain generation');
const t1 = G.generateTrack(12345), t1b = G.generateTrack(12345), t2 = G.generateTrack(999);
ok(JSON.stringify(t1.segments) === JSON.stringify(t1b.segments), 'same seed -> identical track');
ok(JSON.stringify(t1.segments) !== JSON.stringify(t2.segments), 'different seed -> different track');
const seeds = new Set();
for (let s = 1; s <= 30; s++) seeds.add(JSON.stringify(G.generateTrack(s).features.map(f => f.type + '@' + f.lipX.toFixed(1))));
ok(seeds.size === 30, '30 seeds -> 30 distinct feature layouts');
const types = new Set(t1.features.map(f => f.type));
ok(types.has('finale') && types.has('tabletop') && types.has('gap'), 'finale + tabletop + gaps present');
ok(t1.features.filter(f => f.gap > 0).length >= 6, 'plenty of gaps (' + t1.features.filter(f => f.gap > 0).length + ')');
const fin = t1.features.find(f => f.type === 'finale');
ok(fin && fin.gap >= 13.5 && fin.h > 4, 'finale is the biggest jump');
ok(t1.finishX > fin.landX && t1.length > t1.finishX, 'finish after finale landing');
ok(approx(G.heightAt(t1, 2), 0), 'start straight is flat');
ok(G.heightAt(t1, fin.lipX - 0.01) > 4, 'finale lip is high');
ok(G.heightAt(t1, fin.lipX + 8) < 0, 'finale gap is a pit');
ok(G.slopeAt(t1, fin.landX + 2) < -0.1, 'finale landing slopes down');
let heightsFinite = true;
for (let x = 0; x < t1.length; x += 0.37) if (!isFinite(G.heightAt(t1, x))) heightsFinite = false;
ok(heightsFinite, 'heightAt finite along whole track');

/* launch / jump physics */
console.log('jump physics');
const perfect = G.launchVelocity(18, 0.7, 0.05, false);
const held = G.launchVelocity(18, 0.7, 0, true);
const early = G.launchVelocity(18, 0.7, 2, false);
ok(perfect.vy > early.vy && early.vy > held.vy, 'release-at-lip pops highest, holding sucks the jump');
ok(perfect.quality === 'perfect' && held.quality === 'sucked', 'launch quality labels');
ok(perfect.vx > 10 && perfect.vy > 8, 'fast launch has real air velocity');
const slow = G.launchVelocity(8, 0.7, 0.05, false);
ok(slow.vx < perfect.vx && slow.vy < perfect.vy, 'slower = smaller jump');
{ // ballistic arc: rises, apexes, falls back
  const s = { x: 0, y: 2, vx: perfect.vx, vy: perfect.vy };
  let apex = s.y, t = 0;
  while (s.y > 1.5 && t < 5) { G.simulateAirStep(s, 1 / 120); apex = Math.max(apex, s.y); t += 1 / 120; }
  ok(apex > 4.5, 'jump apex is big air (' + apex.toFixed(1) + 'm)');
  ok(s.x > 11, 'jump carries the gap (' + s.x.toFixed(1) + 'm)');
  ok(t > 0.8 && t < 1.8, 'airtime sane (' + t.toFixed(2) + 's)');
}

/* rotation / landing: clean vs crash */
console.log('landing evaluation');
const land = o => G.evaluateLanding(Object.assign(
  { angle: -0.25, slopeAngle: -0.25, vy: -9, inGap: false, trickActive: false, airHeight: 2.5 }, o)).result;
ok(land({}) === 'clean', 'wheels aligned with downslope = clean');
ok(land({ angle: 0.35 }) === 'clean', 'small angle error still clean');
ok(land({ angle: 0.65 }) === 'sketchy', 'moderate angle error = sketchy');
ok(land({ angle: Math.PI }) === 'crash', 'upside down = crash');
ok(land({ angle: -0.25 + Math.PI * 2 }) === 'clean', 'full backflip back to slope angle = clean');
ok(land({ angle: 1.4 }) === 'crash', 'over-rotated = crash');
ok(land({ inGap: true }) === 'crash', 'landing in the gap = crash');
ok(land({ trickActive: true }) === 'crash', 'unfinished trick = crash');
ok(land({ slopeAngle: 0, angle: 0, vy: -18, airHeight: 5 }) === 'crash', 'huge air to flat = crash');
ok(land({ slopeAngle: 0, angle: 0, vy: -8, airHeight: 1.5 }) === 'clean', 'small hop to flat = clean');
ok(G.flipCount(Math.PI * 2) === 1 && G.flipCount(-Math.PI * 4) === 2 && G.flipCount(2) === 0,
   'flip counting both directions');

/* trick scoring / combo */
console.log('scoring');
const base = G.trickScore({ flips: 0, tricks: [], airTime: 1, airHeight: 2, combo: 0 });
const flip = G.trickScore({ flips: 1, tricks: [], airTime: 1, airHeight: 2, combo: 0 });
const both = G.trickScore({ flips: 1, tricks: ['tailwhip', 'barspin'], airTime: 1.2, airHeight: 3, combo: 0 });
ok(flip > base + 400, 'backflip adds big points');
ok(both > flip + 400, 'tricks stack with flips');
ok(G.trickScore({ flips: 1, tricks: [], airTime: 1, airHeight: 2, combo: 4 }) ===
   Math.round(flip * 3 / 10) * 10 || G.trickScore({ flips: 1, tricks: [], airTime: 1, airHeight: 2, combo: 4 }) > flip * 2.5,
   'combo x3 multiplier applies');
ok(G.trickScore({ flips: 1, tricks: [], airTime: 1, airHeight: 2, combo: 0, sketchy: true }) < flip,
   'sketchy halves points');
ok(G.jumpLabel(1, 6.3, ['tailwhip'], 3) === 'Backflip + Tailwhip', 'jump label names the combo');
ok(G.jumpLabel(1, -6.3, [], 3) === 'Frontflip', 'frontflip label');

/* full-game simulation with a simple bot rider */
console.log('full game simulation');
function botRun(seed, seconds) {
  const s = G.createGame(seed);
  G.startGame(s);
  const dt = 1 / 120;
  let sawAir = false, sawLand = false, trickTried = false;
  for (let t = 0; t < seconds; t += dt) {
    const input = { pedal: false, back: false, front: false };
    if (s.mode === 'riding') {
      const lip = G.nextLip(s);
      const dist = lip ? lip.x - s.x : 99;
      input.pedal = !(lip && dist < Math.max(1.2, s.v * 0.10)); // release just before lip
    } else if (s.mode === 'air') {
      sawAir = true;
      if (!trickTried && s.airTime > 0.08) { trickTried = G.startTrick(s, 'barspin'); }
      // level the bike toward the landing slope ahead
      const target = Math.atan(G.slopeAt(s.track, Math.min(s.x + 6, s.track.length - 1)));
      const diff = G.wrapAngle(s.angle + s.omega * 0.18 - target);
      if (diff > 0.12) input.front = true;
      else if (diff < -0.12) input.back = true;
    }
    G.updateGame(s, input, dt);
    for (const ev of s.events) if (ev.type === 'land') sawLand = true;
    s.events = [];
    if (!isFinite(s.x) || !isFinite(s.y) || !isFinite(s.score)) return { s, sawAir, sawLand, broken: true };
    if (s.mode === 'gameover') break;
  }
  return { s, sawAir, sawLand, broken: false };
}
for (const seed of [1, 7, 42, 12345, 777777]) {
  const r = botRun(seed, 75);
  ok(!r.broken && r.sawAir && r.sawLand,
     'seed ' + seed + ': bot jumps+lands, x=' + r.s.x.toFixed(0) + 'm score=' + r.s.score +
     ' crashes=' + r.s.crashes + ' mode=' + r.s.mode + (r.s.won ? ' WON' : ''));
  ok(r.s.x > 250, 'seed ' + seed + ': bot makes real progress');
}
{ // holding pedal through every lip should fare worse (sucked jumps / crashes)
  const s = G.createGame(42); G.startGame(s);
  for (let t = 0; t < 40; t += 1 / 120) { G.updateGame(s, { pedal: true }, 1 / 120); s.events = []; if (s.mode === 'gameover') break; }
  ok(isFinite(s.x) && isFinite(s.score), 'always-pedal run stays finite (x=' + s.x.toFixed(0) + ', crashes=' + s.crashes + ')');
}
{ // timer + crash limits end the game
  const s = G.createGame(5); G.startGame(s); s.timeLeft = 0.05;
  G.updateGame(s, {}, 0.1);
  ok(s.mode === 'gameover' && s.overReason === 'time', 'timer expiry ends run');
  const c = G.createGame(5); G.startGame(c);
  c.mode = 'air'; c.x = c.track.features.find(f => f.gap > 0).lipX + 2; c.y = -1.49; c.vy = -6; c.vx = 8; c.airTime = 1;
  G.updateGame(c, {}, 1 / 120);
  ok(c.mode === 'crashed' && c.crashes === 1, 'dropping into a gap crashes');
}
{ // trick must complete before landing to count
  const s = G.createGame(9); G.startGame(s);
  s.mode = 'air'; s.x = 40; s.y = G.heightAt(s.track, 40) + 6; s.vx = 10; s.vy = 4; s.airTime = 0.2; s.maxY = s.y;
  ok(G.startTrick(s, 'tailwhip') === true, 'tailwhip starts in air');
  ok(G.startTrick(s, 'barspin') === false, 'second trick blocked while one is active');
  let done = false;
  for (let t = 0; t < 0.8; t += 1 / 120) { G.updateGame(s, {}, 1 / 120);
    if (s.events.some(e => e.type === 'trickDone')) done = true; s.events = []; }
  ok(done && s.tricksDone.includes('tailwhip'), 'tailwhip completes mid-air');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
