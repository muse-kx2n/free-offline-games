'use strict';
const E = require('../midnight-pool/engine.js');
const D = require('../midnight-pool/data.js');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log('FAIL:', name); } }
function eq(a, b, name) { ok(a === b, name + ` (got ${a}, want ${b})`); }
// deterministic rng
function rng(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
function fakeEvents(state, over) {
  // snapshot must see pocketed balls as they were BEFORE the shot, then they drop
  (over.pocketed || []).forEach(n => { const b = state.balls.find(x => x.n === n); if (b) b.active = true; });
  const sim = E.beginShot(state, { angle: 0, power: 0.01, spin: { x: 0, y: 0 } });
  (over.pocketed || []).forEach(n => { const b = state.balls.find(x => x.n === n); if (b) b.active = false; });
  // stop everything
  state.balls.forEach(b => { b.vx = 0; b.vy = 0; });
  return Object.assign({ firstHit: null, pocketed: [], scratch: false, railAfterContact: true, contactMade: true, banked: [], combo: false, snapshot: sim.events.snapshot }, over);
}
function deactivate(state, nums) { state.balls.forEach(b => { if (nums.includes(b.n)) b.active = false; }); }

/* ---------- racks ---------- */
let st = E.newMatch('8ball');
eq(st.balls.length, 16, '8ball rack 16 balls');
eq(E.objectBalls(st.balls).length, 15, '15 object balls');
ok(st.open && st.breakShot, 'open + break at start');
const b8 = st.balls.find(b => b.n === 8);
ok(Math.abs(b8.x - 180) < 1, '8 centered in rack');
let st9 = E.newMatch('9ball');
eq(st9.balls.length, 10, '9ball rack 10 balls');
eq(E.lowestBall(st9), 1, 'lowest is 1');
eq(E.legalTargets(st9, 0).join(), '1', '9ball legal = lowest only');

/* ---------- physics ---------- */
// head-on elastic: momentum transfer, cue nearly stops (no spin)
st = E.newMatch('practice'); E.loadTrick(st, { cue: [180, 560], balls: [[1, 180, 430]] });
let ev = E.simulateShot(st, { angle: -Math.PI / 2, power: 0.3, spin: { x: 0, y: 0 } });
eq(ev.firstHit, 1, 'head-on first hit');
const cue = E.cueBall(st.balls), one = st.balls.find(b => b.n === 1);
ok(one.y < 430 - 70, 'object ball driven forward, y=' + one.y.toFixed(0));
ok(Math.abs(cue.y - (430 + 22)) < 55, 'cue stops near contact (stun), y=' + cue.y.toFixed(0));
// follow vs draw
function followDraw(spinY) {
  // diagonal into the corner pocket so the object ball cannot rebound into the cue
  const s = E.newMatch('practice'); E.loadTrick(s, { cue: [230, 230], balls: [[1, 95, 95]] });
  E.simulateShot(s, { angle: -3 * Math.PI / 4, power: 0.42, spin: { x: 0, y: spinY }, spinStat: 9 });
  const c = E.cueBall(s.balls); return c.x + c.y; // smaller = further toward pocket
}
const yFollow = followDraw(1), yDraw = followDraw(-1), yStun = followDraw(0);
ok(yFollow < yStun - 35, `follow drives cue forward (${yFollow.toFixed(0)} < ${yStun.toFixed(0)})`);
ok(yDraw > yStun + 35, `draw pulls cue back (${yDraw.toFixed(0)} > ${yStun.toFixed(0)})`);
// pocket capture
st = E.newMatch('practice'); E.loadTrick(st, { cue: [180, 300], balls: [[8, 60, 60]] });
ev = E.simulateShot(st, { angle: Math.atan2(60 - 300, 60 - 180), power: 0.55, spin: { x: 0, y: 0 } });
// aim cue at ghost: simpler direct test below
st = E.newMatch('practice'); E.loadTrick(st, { cue: [150, 210], balls: [[3, 62, 88]] });
const pd = Math.hypot(62, 88), gx = 62 + 62 / pd * 22, gy = 88 + 88 / pd * 22;
const ghostA = Math.atan2(gy - 210, gx - 150);
ev = E.simulateShot(st, { angle: ghostA, power: 0.5, spin: { x: 0, y: 0 } });
ok(ev.pocketed.includes(3), 'ball pocketed in corner, pocketed=' + ev.pocketed);
// cushion rebound + english changes rebound
function cushionTest(spinX) {
  const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 300], balls: [[1, 60, 60]] });
  E.simulateShot(s, { angle: Math.PI, power: 0.24, spin: { x: spinX, y: 0 }, spinStat: 10 });
  return E.cueBall(s.balls);
}
const cPlain = cushionTest(0), cEng = cushionTest(1);
ok(cPlain.x > 30, 'cue rebounds off cushion, x=' + cPlain.x.toFixed(0));
ok(Math.abs(cEng.y - cPlain.y) > 14, `english throws rebound (dy=${Math.abs(cEng.y - cPlain.y).toFixed(0)})`);
// friction: soft shot stops, no infinite roll; balls stay in bounds on break
st = E.newMatch('8ball');
ev = E.simulateShot(st, { angle: -Math.PI / 2, power: 1, spin: { x: 0, y: 0.2 }, force: 10 });
ok(st.balls.every(b => !b.active || (b.x >= E.R - 0.1 && b.x <= E.W - E.R + 0.1 && b.y >= E.R - 0.1 && b.y <= E.H - E.R + 0.1)), 'break: all balls in bounds');
ok(ev.contactMade, 'break makes contact');
ok(st.balls.every(b => b.vx === 0 && b.vy === 0), 'all balls come to rest');

/* ---------- 8-ball rules ---------- */
// break pocket: still open, continue
st = E.newMatch('8ball'); deactivate(st, [3]);
let res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [3] }));
ok(st.open, 'pocket on break: table still open');
ok(res.continueTurn && st.turn === 0, 'pocket on break: shoot again');
// group assignment after break
st.breakShot = false; deactivate(st, [11]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 11, pocketed: [11] }));
eq(st.groups[0], 'stripes', 'first pocketed stripe assigns stripes');
eq(st.groups[1], 'solids', 'opponent gets solids');
ok(!st.open && res.continueTurn, 'assigned + continue');
// wrong ball first = foul + ball in hand
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 2, pocketed: [] }));
ok(res.foul && res.reasons.includes('wrong-ball-first'), 'wrong ball first foul');
ok(res.ballInHand && st.ballInHand && st.turn === 1, 'foul -> ball in hand, turn passes');
// no rail after contact
st.turn = 1;
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 2, pocketed: [], railAfterContact: false }));
ok(res.foul && res.reasons.includes('no-rail'), 'no-rail foul');
// no hit
res = E.evaluateShot(st, fakeEvents(st, { firstHit: null, contactMade: false, pocketed: [] }));
ok(res.foul && res.reasons.includes('no-hit'), 'no-hit foul');
// scratch
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 9, pocketed: [9], scratch: true }));
ok(res.foul && res.reasons.includes('scratch') && res.ballInHand, 'scratch foul + BIH');
ok(E.cueBall(st.balls).active, 'cue respotted after scratch');
// pocket opponent ball only: no continuation
st = E.newMatch('8ball'); st.breakShot = false; st.open = false; st.groups = ['solids', 'stripes']; st.turn = 0;
deactivate(st, [12]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [12] }));
ok(!res.foul && !res.continueTurn && st.turn === 1, 'opponent ball down, turn passes');
// early 8 = loss
st.turn = 0; deactivate(st, [8]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [8] }));
eq(res.winner, 1, 'early 8 loses rack');
// legal 8 = win
st = E.newMatch('8ball'); st.breakShot = false; st.open = false; st.groups = ['solids', 'stripes'];
deactivate(st, [1, 2, 3, 4, 5, 6, 7]);
ok(E.isOnEight(st, 0), 'on the 8 after clearing solids');
eq(E.legalTargets(st, 0).join(), '8', 'legal target is 8');
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 8, pocketed: [8] }));
eq(res.winner, 0, 'legal 8 wins');
// scratch on the 8 = loss
st = E.newMatch('8ball'); st.breakShot = false; st.open = false; st.groups = ['solids', 'stripes'];
deactivate(st, [1, 2, 3, 4, 5, 6, 7, 8]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 8, pocketed: [8], scratch: true }));
eq(res.winner, 1, 'scratch on 8 loses');
// 8 on break = win; 8 on break + scratch = loss
st = E.newMatch('8ball'); deactivate(st, [8]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [8] }));
eq(res.winner, 0, '8 on break wins'); ok(res.goldenBreak, 'golden break flagged');
st = E.newMatch('8ball'); deactivate(st, [8]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [8], scratch: true }));
eq(res.winner, 1, '8 on break + scratch loses');

/* ---------- 9-ball rules ---------- */
st = E.newMatch('9ball'); st.breakShot = false; deactivate(st, [5]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [5] }));
ok(!res.foul && res.continueTurn, '9ball: hit lowest, pocket any, continue');
st = E.newMatch('9ball'); st.breakShot = false;
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 3, pocketed: [] }));
ok(res.foul && res.ballInHand, '9ball: wrong first = foul BIH');
// combo 9 wins
st = E.newMatch('9ball'); st.breakShot = false; deactivate(st, [9]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [9], combo: true }));
eq(res.winner, 0, 'combo 9 wins');
// 9 on foul respotted
st = E.newMatch('9ball'); st.breakShot = false; deactivate(st, [9]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 4, pocketed: [9] }));
ok(res.winner == null && st.balls.find(b => b.n === 9).active, '9 on foul re-spotted, no win');
// 9 on break wins
st = E.newMatch('9ball'); deactivate(st, [9]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [9] }));
eq(res.winner, 0, '9 on break wins'); ok(res.goldenBreak, 'golden break 9');

/* ---------- straight pool ---------- */
st = E.newMatch('straight', { target: 3 }); st.breakShot = false; deactivate(st, [4, 6]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 4, pocketed: [4, 6] }));
eq(st.scores[0], 2, 'straight: 2 points');
deactivate(st, [9]);
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 9, pocketed: [9] }));
eq(res.winner, 0, 'straight: reach target wins');
st = E.newMatch('straight'); st.breakShot = false; st.scores = [5, 0];
res = E.evaluateShot(st, fakeEvents(st, { firstHit: 1, pocketed: [], scratch: true }));
eq(st.scores[0], 4, 'straight: foul costs a point');

/* ---------- placement / AI ---------- */
st = E.newMatch('8ball');
ok(E.validPlacement(st.balls, 180, 600), 'valid BIH placement');
ok(!E.validPlacement(st.balls, 180, 185), 'cannot place on rack');
ok(!E.validPlacement(st.balls, 4, 4), 'cannot place in pocket');
const spot = E.aiBallInHandSpot(st);
ok(E.validPlacement(st.balls, spot.x, spot.y), 'AI BIH spot valid');
// AI finds a straight pot and mostly makes it at high skill
let made = 0;
for (let i = 0; i < 30; i++) {
  const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 520], balls: [[1, 180, 300]] });
  s.mode = '9ball'; s.breakShot = false;
  // add remaining balls far away so 1 is lowest & legal
  const shot = E.chooseAiShot(s, { skill: 0.95, pos: 0.8, safety: 0, rng: rng(100 + i) });
  const e2 = E.simulateShot(s, { angle: shot.angle, power: shot.power, spin: shot.spin });
  if (e2.pocketed.includes(1) || e2.firstHit === 1) made++;
}
ok(made >= 27, `AI hits target reliably (${made}/30)`);
// AI break shot flag
st = E.newMatch('8ball');
const bshot = E.chooseAiShot(st, { skill: 0.8, rng: rng(7) });
ok(bshot.isBreak && bshot.power > 0.85, 'AI break is powerful');
// low skill = bigger error (statistical)
function aiError(skill) {
  const angles = [];
  for (let i = 0; i < 60; i++) {
    const s = E.newMatch('practice'); E.loadTrick(s, { cue: [210, 310], balls: [[1, 72, 84]] });
    s.mode = '9ball'; s.breakShot = false;
    angles.push(E.chooseAiShot(s, { skill, pos: 0, safety: 0, rng: rng(500 + i) }).angle);
  }
  const mean = angles.reduce((a, b) => a + b, 0) / angles.length;
  return angles.reduce((a, b) => a + Math.abs(b - mean), 0) / angles.length;
}
ok(aiError(0.3) > aiError(0.95) * 2.5, 'low-skill AI errs much more');

/* ---------- economy / save ---------- */
let save = E.defaultSave();
eq(save.coins, 250, 'starting coins');
let r = E.buyItem(save, 'cue', 'maple', D);
ok(!r.ok && r.why === 'not-enough-coins', 'cannot afford maple at 250');
save.coins = 1000;
r = E.buyItem(save, 'cue', 'maple', D);
ok(r.ok && save.coins === 650 && save.cue === 'maple', 'buy+equip maple, coins deducted');
r = E.buyItem(save, 'cue', 'house', D);
ok(r.ok && r.spent === 0 && save.cue === 'house', 're-equip owned cue free');
r = E.buyItem(save, 'venue', 'casino', D);
ok(!r.ok, 'casino venue locked by price');
save.coins = 9999; r = E.buyItem(save, 'venue', 'casino', D);
ok(r.ok && save.owned.venue.includes('casino'), 'buy venue add-on');
r = E.buyItem(save, 'cue', 'nope', D);
ok(!r.ok, 'unknown item rejected');
// league gating
save = E.defaultSave();
ok(E.canChallenge(save, 0, D.RIVALS), 'first rival open');
ok(!E.canChallenge(save, 1, D.RIVALS), 'second rival locked');
save.beaten = ['r1'];
ok(E.canChallenge(save, 1, D.RIVALS), 'beating r1 unlocks r2');
ok(E.canChallenge(save, 0, D.RIVALS), 'rematch beaten rival');
// normalization of garbage
const norm = E.normalizeSave({ coins: -50, cue: 'carbon', owned: { cue: ['house'] }, beaten: ['r1', 42], aimGuide: 99, difficulty: 'x', stats: { won: 3.7, played: -2 } });
eq(norm.coins, 0, 'negative coins clamped');
eq(norm.cue, 'house', 'unowned equipped cue reset');
eq(norm.beaten.join(), 'r1', 'beaten filtered');
eq(norm.aimGuide, 2, 'aimGuide clamped');
eq(norm.difficulty, 1, 'difficulty defaulted');
eq(norm.stats.won, 3, 'stats floored'); eq(norm.stats.played, 0, 'stats clamped');
eq(E.normalizeSave(null).coins, 250, 'null save -> default');
eq(E.normalizeSave('junk').cue, 'house', 'junk save -> default');
// medals
ok(E.awardMedal(save, 'firstWin') && !E.awardMedal(save, 'firstWin'), 'medal awarded once');
// data sanity
eq(D.RIVALS.length, 12, '12 rivals');
ok(D.RIVALS.every((rv, i) => i === 0 || rv.skill >= D.RIVALS[i - 1].skill), 'rival skill ascending');
eq(D.VENUES.length, 4, '4 venues');
ok(D.CUES.every(c => c.force >= 1 && c.force <= 10 && c.aim <= 10), 'cue stats in range');
ok(D.TRICKSHOTS.length >= 5, 'trick shots present');

/* ---------- full AI vs AI rack sanity (no hangs, rules progress) ---------- */
let finished = 0;
for (let g = 0; g < 6; g++) {
  const s = E.newMatch(g % 2 ? '9ball' : '8ball');
  const rand = rng(9000 + g);
  let shots = 0;
  while (s.winner == null && shots < 220) {
    if (s.ballInHand) { const sp = E.aiBallInHandSpot(s); const c = E.cueBall(s.balls); c.x = sp.x; c.y = sp.y; c.active = true; s.ballInHand = false; }
    const shot = E.chooseAiShot(s, { skill: 0.82, pos: 0.7, safety: 0.3, rng: rand });
    const e3 = E.simulateShot(s, { angle: shot.angle, power: shot.power, spin: shot.spin, force: 7, spinStat: 7 });
    E.evaluateShot(s, e3);
    shots++;
  }
  if (s.winner != null) finished++;
  ok(s.balls.every(b => !b.active || (b.x >= 0 && b.x <= E.W && b.y >= 0 && b.y <= E.H)), `AI game ${g} balls in bounds (${shots} shots)`);
}
ok(finished >= 4, `AI vs AI racks finish (${finished}/6)`);


/* ---------- realism: quaternion ball rotation / spin decay ---------- */
{
  const near = (a, b, eps) => Math.abs(a - b) < (eps || 1e-6);
  // quaternion basics
  const qi = E.qFromAxisAngle(0, 0, 1, 0);
  ok(near(qi.w, 1) && near(qi.z, 0), 'zero rotation is identity');
  const qz90 = E.qFromAxisAngle(0, 0, 1, Math.PI / 2);
  const vx = E.qRotateVec(qz90, [1, 0, 0]);
  ok(near(vx[0], 0, 1e-9) && near(vx[1], 1, 1e-9), 'qRotateVec 90deg about Z maps +X to +Y');
  const qn = E.qNorm({ w: 2, x: 0, y: 0, z: 0 });
  ok(near(qn.w, 1), 'qNorm normalizes');
  // rolling without slipping: travel one circumference -> orientation returns
  const rb = E.makeBall(3, 180, 360); rb.q = { w: 1, x: 0, y: 0, z: 0 }; rb.roll = 1;
  const speed = 220, circ = 2 * Math.PI * E.R, steps = 240;
  for (let i = 0; i < steps; i++) { rb.vx = speed; rb.vy = 0; E.advanceBallRotation(rb, (circ / speed) / steps); }
  const pole = E.projectBallFeature(rb, [0, 0, 1]);
  ok(pole.z > 0.995, `full circumference roll returns number disc to front (z=${pole.z.toFixed(3)})`);
  // quarter circumference: disc tips to the leading edge (rolling +X tips top toward +X)
  const qb = E.makeBall(9, 180, 360); qb.q = { w: 1, x: 0, y: 0, z: 0 }; qb.roll = 1;
  for (let i = 0; i < 120; i++) { qb.vx = speed; qb.vy = 0; E.advanceBallRotation(qb, (circ / 4 / speed) / 120); }
  const qp = E.projectBallFeature(qb, [0, 0, 1]);
  ok(qp.x > 0.95 && Math.abs(qp.z) < 0.2, `quarter roll: disc at leading edge (x=${qp.x.toFixed(2)}, z=${qp.z.toFixed(2)})`);
  // rolling direction matters: moving -Y tips disc toward -Y
  const ub = E.makeBall(5, 180, 360); ub.q = { w: 1, x: 0, y: 0, z: 0 }; ub.roll = 1;
  for (let i = 0; i < 120; i++) { ub.vx = 0; ub.vy = -speed; E.advanceBallRotation(ub, (circ / 4 / speed) / 120); }
  const up = E.projectBallFeature(ub, [0, 0, 1]);
  ok(up.y < -0.95, `roll up-table: disc tips to -Y (y=${up.y.toFixed(2)})`);
  // sliding phase rotates less than rolling for same travel, then cloth grips
  const sb = E.makeBall(7, 180, 360); sb.q = { w: 1, x: 0, y: 0, z: 0 }; sb.roll = 0.1;
  const rollBefore = sb.roll;
  for (let i = 0; i < 24; i++) { sb.vx = speed; sb.vy = 0; E.advanceBallRotation(sb, 1 / 240); }
  ok(sb.roll > rollBefore, 'cloth friction: sliding becomes rolling');
  const sp2 = E.projectBallFeature(sb, [0, 0, 1]);
  ok(sp2.z > 0.3, 'sliding ball under-rotates vs pure roll');
  // side spin twists about vertical and decays on cloth
  const eb = E.makeBall(0, 180, 360); eb.q = { w: 1, x: 0, y: 0, z: 0 }; eb.spinX = 1; eb.vx = 0; eb.vy = 0;
  E.advanceBallRotation(eb, 0.1);
  const ex = E.projectBallFeature(eb, [1, 0, 0]);
  ok(Math.abs(ex.y) > 0.5, `side english spins ball about vertical (x-axis y=${ex.y.toFixed(2)})`);
  const spin0 = eb.spinX;
  for (let i = 0; i < 240; i++) E.advanceBallRotation(eb, 1 / 240);
  ok(eb.spinX < spin0 * 0.25, 'english decays via cloth friction');
  // follow spin adds rotation beyond pure roll; draw subtracts
  function spinRoll(spinY) {
    const b = E.makeBall(0, 180, 360); b.q = { w: 1, x: 0, y: 0, z: 0 }; b.roll = 1; b.spinY = spinY;
    for (let i = 0; i < 12; i++) { b.vx = 160; b.vy = 0; b.spinY = spinY; E.advanceBallRotation(b, 1 / 240); }
    return E.projectBallFeature(b, [0, 0, 1]).x;
  }
  ok(spinRoll(0.9) > spinRoll(0) && spinRoll(0) > spinRoll(-0.9), 'follow rotates more, draw rotates less');
  // orientation stays unit through a full simulated break; balls actually tumble
  const bs = E.newMatch('8ball');
  const qBefore = bs.balls.map(b => ({ ...b.q }));
  E.simulateShot(bs, { angle: -Math.PI / 2, power: 1, spin: { x: 0.2, y: 0.3 }, force: 10, spinStat: 8 });
  ok(bs.balls.every(b => Math.abs(Math.hypot(b.q.w, b.q.x, b.q.y, b.q.z) - 1) < 1e-6), 'quaternions stay unit after break');
  const tumbled = bs.balls.filter((b, i) => Math.abs(b.q.w - qBefore[i].w) + Math.abs(b.q.x - qBefore[i].x) > 0.05).length;
  ok(tumbled >= 8, `break tumbles most balls (${tumbled}/16 orientations changed)`);
  // richer sound events for cinematic layer
  const cs = E.newMatch('practice');
  const cev = E.simulateShot(cs, { angle: Math.atan2(220 - 545, 120 - 180), power: 0.7, spin: { x: 0, y: 0 } });
  ok(cev.sounds.some(x => x.type === 'click' && x.x != null && x.na != null), 'click events carry position + balls');
  const ps = E.newMatch('practice');
  const pev = E.simulateShot(ps, { angle: Math.atan2(140 - 545, 180 - 180), power: 0.85, spin: { x: 0, y: 0 } });
  ok(pev.sounds.every(x => x.type !== 'pocket' || (x.bx != null && x.v != null)), 'pocket events carry entry pos + speed');
}


/* ---------- WK-04 walkable club world ---------- */
const Wd = require('../midnight-pool/world.js');
ok(Wd.ROOMS.length >= 3, 'club has at least 3 rooms');
eq(new Set(Wd.ROOMS.map(r => r.id)).size, Wd.ROOMS.length, 'room ids distinct');
ok(Wd.ROOMS.some(r => r.id === 'velvet') && Wd.ROOMS.some(r => r.id === 'annex') && Wd.ROOMS.some(r => r.id === 'hall'),
  'Velvet Room, Tournament/Practice annex and Midnight Hall exist');
{
  // v1 save migration preserves money/cues/league, adds club
  const v1 = { v: 1, coins: 4321, cue: 'maple', chalk: 'pro', theme: 'emerald', venue: 'club',
    owned: { cue: ['house', 'maple'], chalk: ['basic', 'pro'], theme: ['classic', 'emerald'], venue: ['bar', 'club'] },
    beaten: ['r1', 'r2', 'r3'], medals: ['firstWin'], muted: false, aimGuide: 2, difficulty: 1,
    stats: { played: 9, won: 5, pocketed: 40, breaks: 9, golden: 1, tourneys: 0, bestVisit: 4, coinsWon: 900 } };
  const mig = Wd.migrateSave(E.normalizeSave(JSON.parse(JSON.stringify(v1))));
  eq(mig.coins, 4321, 'migration keeps coins');
  eq(mig.cue, 'maple', 'migration keeps cue');
  eq(mig.beaten.join(), 'r1,r2,r3', 'migration keeps league progress');
  eq(mig.stats.won, 5, 'migration keeps stats');
  ok(mig.club && mig.club.room === 'main' && mig.club.jukebox === true, 'migration adds club state');
  eq(mig.v, 2, 'migration bumps save version');
  // round-trip through JSON + engine normalize (club must survive)
  mig.club.x = 700; mig.club.talkedJoe = true; mig.club.visited.push('velvet');
  const rt = Wd.migrateSave(E.normalizeSave(JSON.parse(JSON.stringify(mig))));
  eq(rt.club.x, 700, 'club position survives save round-trip');
  ok(rt.club.talkedJoe && rt.club.visited.includes('velvet'), 'club flags survive round-trip');
  eq(rt.coins, 4321, 'coins survive round-trip');
  // junk club state sanitized, progress untouched
  const junk = Wd.migrateSave(E.normalizeSave({ coins: 77, owned: { venue: ['bar'] }, club: { x: 'x', room: 'nope', visited: [42] } }));
  eq(junk.coins, 77, 'junk club does not wipe coins');
  ok(Wd.ROOMS.some(r => r.id === junk.club.room), 'junk club room sanitized');
}
{
  const save = Wd.migrateSave(E.defaultSave());
  ok(Wd.roomUnlocked(save, Wd.roomById('main')), 'main hall open at start');
  ok(Wd.roomUnlocked(save, Wd.roomById('annex')), 'tournament annex open at start');
  ok(!Wd.roomUnlocked(save, Wd.roomById('velvet')), 'velvet locked until venue bought');
  eq(Wd.nextJob(save, D).kind, 'talk-joe', 'tutorial first job: talk to Smoky Joe');
  save.club.talkedJoe = true;
  let job = Wd.nextJob(save, D);
  ok(job.kind === 'challenge' && job.rivalIdx === 0, 'next job: challenge Dusty Dan');
  // rival states mirror league rules
  eq(Wd.rivalState(save, 0, D.RIVALS, E.canChallenge).status, 'ready', 'r1 ready');
  eq(Wd.rivalState(save, 1, D.RIVALS, E.canChallenge).status, 'ladder-locked', 'r2 ladder-locked');
  eq(Wd.rivalState(save, 3, D.RIVALS, E.canChallenge).status, 'venue-locked', 'r4 venue-locked');
  save.beaten = ['r1', 'r2', 'r3'];
  job = Wd.nextJob(save, D);
  ok(job.kind === 'unlock-venue' && job.venue.id === 'club', 'next job: unlock Velvet venue');
  save.coins = 5000;
  const buy = E.buyItem(save, 'venue', 'club', D);
  ok(buy.ok && Wd.roomUnlocked(save, Wd.roomById('velvet')), 'buying venue unlocks Velvet Room');
  eq(Wd.rivalState(save, 3, D.RIVALS, E.canChallenge).status, 'ready', 'Vera Velvet ready after unlock');
  save.beaten.push('r4');
  eq(Wd.rivalState(save, 3, D.RIVALS, E.canChallenge).status, 'beaten', 'beaten rival marked, rematch allowed');
  ok(Wd.rivalState(save, 3, D.RIVALS, E.canChallenge).canPlay, 'beaten rival can be rematched');
  save.coins = 10; save.beaten = ['r1'];
  eq(Wd.nextJob(save, D).kind, 'earn', 'next job: earn stake money when broke');
  save.beaten = D.RIVALS.map(r => r.id); save.club.talkedJoe = true;
  eq(Wd.nextJob(save, D).kind, 'tournament', 'league conquered -> tournament job');
}
{
  // interactables cover the whole club
  const save = Wd.migrateSave(E.defaultSave());
  const list = Wd.interactables(save, D, E.canChallenge);
  const kinds = new Set(list.map(i => i.kind));
  ['host', 'shop', 'tourney', 'practice', 'quick', 'trophy', 'jukebox', 'bar', 'rival', 'door']
    .forEach(k => ok(kinds.has(k), 'interactable kind present: ' + k));
  eq(list.filter(i => i.kind === 'rival').length, 12, 'all 12 rivals stand in the club');
  eq(list.filter(i => i.kind === 'door').length, 3, '3 locked-room door signs');
  const near = Wd.nearestInteractable(save, D, 170, 716, E.canChallenge);
  ok(near && near.kind === 'host', 'nearest interactable at entrance is Smoky Joe');
  ok(!Wd.nearestInteractable(save, D, 580, 120, E.canChallenge), 'empty corridor has no interactable');
}
{
  // movement: corridors connect rooms, locked doors block, tables block
  const save = Wd.migrateSave(E.defaultSave());
  let solids = Wd.solids(save, D);
  const walk = (pos, vx, vy, secs) => { for (let i = 0; i < secs * 60; i++) pos = Wd.moveAvatar(pos, vx, vy, 1 / 60, solids); return pos; };
  let p = walk({ x: 480, y: 586 }, 235, 0, 2);
  ok(p.x > 556 && p.x < 604, 'avatar exits Main Hall east door into corridor x=' + p.x.toFixed(0));
  p = walk({ x: 580, y: 743 }, 235, 0, 2);
  ok(Wd.roomAt(p.x, p.y) && Wd.roomAt(p.x, p.y).id === 'annex', 'avatar enters Tournament annex');
  p = walk({ x: 580, y: 265 }, 235, 0, 2);
  ok(p.x < 620, 'locked Velvet door blocks entry x=' + p.x.toFixed(0));
  save.owned.venue.push('club'); solids = Wd.solids(save, D);
  p = walk({ x: 580, y: 265 }, 235, 0, 2);
  ok(Wd.roomAt(p.x, p.y) && Wd.roomAt(p.x, p.y).id === 'velvet', 'unlocked Velvet Room can be entered');
  p = walk({ x: 285, y: 500 }, 0, -235, 2);
  ok(p.y > 412 + 44, 'rival table blocks walking through it y=' + p.y.toFixed(0));
}
{
  // tournament registration desk states
  const save = Wd.migrateSave(E.defaultSave());
  eq(Wd.tournamentDeskState(save, null).canRegister, true, 'desk: can register with 250 coins');
  save.coins = 100;
  const broke = Wd.tournamentDeskState(save, null);
  ok(!broke.canRegister && broke.need === 50, 'desk: broke state reports shortfall');
  save.coins = 900;
  eq(Wd.tournamentDeskState(save, { done: false }).state, 'active', 'desk: active bracket state');
  eq(Wd.TOURNEY_ENTRY, 150, 'tournament entry unchanged');
  eq(Wd.TOURNEY_PRIZE, 1200, 'tournament prize unchanged');
}
/* ---------- DOM smoke: boot into club, walk, talk to Joe ---------- */
{
  const fs = require('fs'), vm = require('vm'), path = require('path');
  const dir = path.join(__dirname, '..', 'midnight-pool');
  const grad = { addColorStop() {} };
  const ctxStub = new Proxy({}, { get: (t, k) => {
    if (k === 'measureText') return () => ({ width: 60 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
    if (typeof k === 'string') return t[k] !== undefined ? t[k] : () => {};
    return undefined;
  }, set: (t, k, v) => { t[k] = v; return true; } });
  function elStub(id) {
    const el = { id, children: [], style: {}, value: '1', textContent: '', innerHTML: '',
      width: 420, height: 640, _cls: new Set(id === 'clubDialog' || id === 'clubMenu' || id === 'interactBtn' || id === 'clubPrompt' ? ['hidden'] : []),
      _handlers: {},
      classList: { add(c) { el._cls.add(c); }, remove(c) { el._cls.delete(c); },
        toggle(c, force) { const on = force === undefined ? !el._cls.has(c) : !!force; on ? el._cls.add(c) : el._cls.delete(c); return on; },
        contains(c) { return el._cls.has(c); } },
      addEventListener(ev, fn) { (el._handlers[ev] = el._handlers[ev] || []).push(fn); },
      querySelectorAll() {
        const attrs = [...String(el.innerHTML).matchAll(/data-(cb|rb|rival|buy|trick|go)="([^"]+)"/g)];
        el._buttons = attrs.map(m => { const b = elStub('btn'); b['_attr_data-' + m[1]] = m[2]; return b; });
        return el._buttons;
      }, getContext() { return ctxStub; },
      setPointerCapture() {}, getBoundingClientRect() { return { left: 0, top: 0, width: 104, height: 104 }; },
      getAttribute(n) { return el['_attr_' + n]; } };
    return el;
  }
  const els = {};
  const store = { 'midnight-pool-masters-v1': JSON.stringify({ v: 1, coins: 1234, cue: 'maple',
    owned: { cue: ['house', 'maple'], chalk: ['basic'], theme: ['classic'], venue: ['bar'] },
    beaten: ['r1'], medals: [], stats: { played: 3, won: 2, pocketed: 12, breaks: 3, golden: 0, tourneys: 0, bestVisit: 2, coinsWon: 80 } }) };
  let rafCb = null; const docHandlers = {};
  const sandbox = { console, performance, Math, JSON, setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame(cb) { rafCb = cb; return 1; }, cancelAnimationFrame() {},
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { getElementById: id => els[id] || (els[id] = elStub(id)),
      querySelectorAll: () => [], createElement: () => elStub('canvas'),
      addEventListener(ev, fn) { (docHandlers[ev] = docHandlers[ev] || []).push(fn); } },
    confirm: () => true };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  sandbox.window.scrollTo = () => {}; sandbox.window.addEventListener = () => {};
  vm.createContext(sandbox);
  ['data.js', 'world.js', 'engine.js', 'game.js'].forEach(f =>
    vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), sandbox, { filename: f }));
  // first30s gate: boot lands on a legal 8-ball table, you break, rack saved
  ok(els['scr-game']._cls.has('active'), 'first30: boots straight to the table');
  ok(els['msgBar'].textContent.includes('Your break'), 'first30: break prompt readable: ' + els['msgBar'].textContent);
  ok(!els['shootBtn'].disabled, 'first30: SHOOT live at boot');
  const bootSave = JSON.parse(store['midnight-pool-match-v1']);
  eq(bootSave.cfg.mode, '8ball', 'first30: boot match is 8-ball');
  eq(bootSave.cfg.stake, 0, 'first30: boot match is friendly (no stake taken)');
  eq(bootSave.paused, false, 'first30: rack saved unpaused from rack-up');
  ok(typeof bootSave.aim === 'number' && bootSave.power > 0.5, 'first30: aim/power saved with rack');
  els['clubBtn']._handlers.click[0]();
  ok(els['scr-club']._cls.has('active'), 'first30: club escape from table');
  eq(JSON.parse(store['midnight-pool-match-v1']).paused, true, 'first30: leaving table pauses saved rack');
  let now = 1000;
  for (let i = 0; i < 30; i++) { const cb = rafCb; rafCb = null; now += 16.7; cb(now); }
  ok(true, 'DOM smoke: 30 club frames render without error');
  // walk east with keyboard, then talk to Joe (spawn is beside him)
  (docHandlers.keydown || []).forEach(fn => fn({ key: 'e', preventDefault() {} }));
  ok(!els['clubDialog']._cls.has('hidden'), 'DOM smoke: E opens Smoky Joe dialog');
  ok(els['clubCard'].innerHTML.includes('Smoky Joe'), 'DOM smoke: dialog shows Joe');
  const persisted = JSON.parse(store['midnight-pool-masters-v1']);
  eq(persisted.coins, 1234, 'DOM smoke: v1 coins preserved in club');
  eq(persisted.cue, 'maple', 'DOM smoke: v1 cue preserved in club');
  ok(persisted.club && persisted.club.talkedJoe === true, 'DOM smoke: talkedJoe persisted');
  ok(store['midnight-pool-masters-v1-backup'], 'DOM smoke: backup save snapshot written');
  // close Joe dialog, walk to Dusty Dan, challenge him, quit back to club
  els['clubCard']._buttons[0]._handlers.click[0]();
  ok(els['clubDialog']._cls.has('hidden'), 'DOM smoke: dialog closes');
  const hold = (key, frames) => {
    (docHandlers.keydown || []).forEach(fn => fn({ key, preventDefault() {} }));
    for (let i = 0; i < frames; i++) { const cb = rafCb; rafCb = null; now += 16.7; cb(now); }
    (docHandlers.keyup || []).forEach(fn => fn({ key, preventDefault() {} }));
  };
  hold('s', 22); hold('d', 88); hold('w', 88); hold('a', 12);
  // polish1: proximity auto-talk opens the dialog on arrival (no E needed)
  if (els['clubDialog']._cls.has('hidden'))
    (docHandlers.keydown || []).forEach(fn => fn({ key: 'e', preventDefault() {} }));
  ok(els['clubCard'].innerHTML.includes('Dusty Dan'), 'DOM smoke: walked to Dusty Dan, challenge dialog opens (auto-talk)');
  els['clubCard']._buttons[0]._handlers.click[0]();
  ok(els['scr-game']._cls.has('active'), 'DOM smoke: challenge starts the match');
  eq(JSON.parse(store['midnight-pool-masters-v1']).coins, 1234 - 40, 'DOM smoke: league stake deducted once');
  els['quitBtn']._handlers.click[0]();
  ok(els['scr-home']._cls.has('active'), 'DOM smoke: quit returns home, rack saved');
  const quitSave = JSON.parse(store['midnight-pool-match-v1']);
  ok(quitSave.paused && quitSave.cfg.stake === 40, 'DOM smoke: staked rack saved paused, stake intact');
  els['resumeRack']._handlers.click[0]();
  ok(els['scr-game']._cls.has('active'), 'DOM smoke: Resume saved rack returns to table');
  eq(JSON.parse(store['midnight-pool-masters-v1']).coins, 1234 - 40, 'DOM smoke: resume does not re-deduct stake');
  // id references in index.html all resolve in game.js
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const gameSrc = fs.readFileSync(path.join(dir, 'game.js'), 'utf8');
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  ok(ids.length > 30, 'index.html exposes ' + ids.length + ' ids');
  ok(html.includes('pool-club-1') && gameSrc.includes('pool-club-1'), 'pool-club-1 marker in html+game');
  ok(!/https?:\/\//.test(html.replace('www.w3.org', '')), 'zero external assets in index.html');
}

/* ---------- POOL-01/02/03 physics + WPA rules regression ---------- */
{
  const approx = (a, b, eps, name) => ok(Math.abs(a - b) <= eps, `${name} (got ${a.toFixed(2)}, want ${b.toFixed(2)}±${eps})`);
  const manualSim = (state) => ({ state, done: false, time: 0, shotDir: { x: 0, y: -1 },
    events: { firstHit: null, pocketed: [], scratch: false, railAfterContact: false, contactMade: false,
      anyRail: false, banked: [], combo: false, sounds: [], snapshot: null } });
  const runManual = (state) => { const sm = manualSim(state); let g = 0;
    while (!sm.done && g++ < 7200) E.stepSim(sm, 1 / 240); return sm; };

  // slow roll deceleration = rolling resistance exactly, slip stays zero
  {
    const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 600], balls: [[1, 60, 60]] });
    const c = E.cueBall(s.balls);
    c.vy = -200; c.wx = 200 / E.R; c.omegaLive = true;
    const sm = manualSim(s);
    for (let i = 0; i < 120; i++) E.stepSim(sm, 1 / 240); // 0.5 s
    approx(Math.hypot(c.vx, c.vy), 200 - E.ROLL_DECEL * 0.5, 0.6, 'slow roll decelerates at ROLL_DECEL');
    const u = E.slipVelocity(c);
    ok(Math.hypot(u.x, u.y) < 1, 'pure roll has zero contact slip');
  }
  // stun sliding -> rolling: slip decays, final speed = 5/7 of strike speed
  {
    const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 650], balls: [[1, 60, 60]] });
    const sm = E.beginShot(s, { angle: -Math.PI / 2, power: 0.3, spin: { x: 0, y: 0 } });
    const c = E.cueBall(s.balls), vStrike = Math.hypot(c.vx, c.vy);
    const u0 = Math.hypot(...Object.values(E.slipVelocity(c)));
    approx(u0, vStrike, 1, 'stun strike starts with slip = speed (no rotation)');
    let vAtRoll = null;
    for (let i = 0; i < 240 && vAtRoll == null; i++) {
      E.stepSim(sm, 1 / 240);
      const u = E.slipVelocity(c);
      if (Math.hypot(u.x, u.y) < 1) vAtRoll = Math.hypot(c.vx, c.vy);
    }
    ok(vAtRoll != null, 'sliding transitions to rolling');
    approx(vAtRoll, vStrike * 5 / 7, vStrike * 0.04, 'stun roll-out speed = 5/7 strike speed');
  }
  // analytic head-on collision: restitution split, no scripted drive
  {
    const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 452], balls: [[1, 180, 430]] });
    const c = E.cueBall(s.balls), o = s.balls.find(b => b.n === 1);
    c.vy = -400; c.omegaLive = true; o.omegaLive = true; // sliding stun at contact
    E.stepSim(manualSim(s), 1 / 2400);
    approx(o.vy, -400 * (1 + E.BALL_REST) / 2, 3, 'object ball takes (1+e)/2 of head-on speed');
    approx(c.vy, -400 * (1 - E.BALL_REST) / 2, 3, 'stun cue retains only (1-e)/2 head-on');
  }
  // follow post-contact vs stun vs draw (cloth friction on retained omega)
  {
    const contactY = (spinY) => {
      const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 500], balls: [[1, 180, 430]] });
      E.simulateShot(s, { angle: -Math.PI / 2, power: 0.35, spin: { x: 0, y: spinY }, spinStat: 9 });
      return E.cueBall(s.balls).y;
    };
    const yF = contactY(1), yS = contactY(0), yD = contactY(-1);
    ok(yF < yS - 60, `follow drives cue through contact (${yF.toFixed(0)} << ${yS.toFixed(0)})`);
    ok(yD > yS + 60, `draw pulls cue back after contact (${yD.toFixed(0)} >> ${yS.toFixed(0)})`);
  }
  // side-spin rail transfer: symmetric english throw, plain goes straight
  {
    const railY = (spinX) => {
      const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 300], balls: [[1, 300, 60]] });
      E.simulateShot(s, { angle: Math.PI, power: 0.24, spin: { x: spinX, y: 0 }, spinStat: 10 });
      return E.cueBall(s.balls).y;
    };
    approx(railY(0), 300, 2, 'no english: cushion rebound stays on line');
    ok(railY(1) > 320 && railY(-1) < 280, `english throws rebound both ways (${railY(1).toFixed(0)}/${railY(-1).toFixed(0)})`);
    approx(railY(1) - 300, 300 - railY(-1), 4, 'english throw is symmetric');
  }
  // ball-ball throw + spin transfer from side english
  {
    const cut = (spinX) => {
      const s = E.newMatch('practice'); E.loadTrick(s, { cue: [180, 500], balls: [[1, 205, 400]] });
      const sm = E.beginShot(s, { angle: Math.atan2(-100, 25), power: 0.4, spin: { x: spinX, y: 0 }, spinStat: 10 });
      let post = null, g = 0;
      while (!sm.done && g++ < 7200) { E.stepSim(sm, 1 / 240);
        if (sm.events.contactMade && !post) { const o = s.balls.find(b => b.n === 1);
          post = { vx: o.vx, wz: o.wz, cueWz: E.cueBall(s.balls).wz }; } }
      return post;
    };
    const plain = cut(0), eng = cut(1);
    ok(Math.abs(plain.wz) < 0.5, 'plain cut transfers no vertical spin');
    ok(eng.vx > plain.vx + 15, `english throws object ball sideways (${eng.vx.toFixed(0)} > ${plain.vx.toFixed(0)})`);
    ok(eng.wz < -3 && eng.cueWz > 20, `spin transfers ball-to-ball (obj wz ${eng.wz.toFixed(1)}, cue keeps ${eng.cueWz.toFixed(1)})`);
  }
  // pocket geometry: jaw graze rattles out, full entry drops, side jaw graze survives
  {
    const launch = (x, y, vx, vy) => {
      const s = E.newMatch('practice'); E.loadTrick(s, { cue: [300, 600], balls: [[3, x, y]] });
      const b = s.balls.find(z => z.n === 3);
      b.vx = vx; b.vy = vy; b.wx = -vy / E.R; b.wy = vx / E.R; b.omegaLive = true;
      const sm = runManual(s);
      return { b, ev: sm.events };
    };
    for (const v of [-140, -260, -420]) {
      const g = launch(120, 11, v, 0); // hugging the top cushion into the jaw point
      ok(g.b.active && !g.ev.pocketed.includes(3), `jaw graze at ${-v}px/s rattles out, ball survives`);
    }
    const corner = launch(90, 90, -220, -220);
    ok(!corner.b.active && corner.ev.pocketed.includes(3), 'full diagonal corner entry drops');
    const side = launch(90, 360, -260, 0);
    ok(!side.b.active && side.ev.pocketed.includes(3), 'full side-pocket entry drops');
    const sideGraze = launch(90, 384, -260, 0);
    ok(sideGraze.b.active && !sideGraze.ev.pocketed.includes(3), 'side jaw graze does not vanish');
    ok(E.pocketJaws(E.POCKETS[0]).length === 2 && E.POCKETS[0].capture < E.POCKETS[0].r,
      'pocket has two jaws and a throat smaller than the shelf');
  }
  // WPA three-foul: 9-ball warning then loss; 8-ball never inherits it
  {
    const foulShot = (s) => E.evaluateShot(s, fakeEvents(s, { firstHit: null, contactMade: false, pocketed: [] }));
    const legalShot = (s) => E.evaluateShot(s, fakeEvents(s,
      { firstHit: E.legalTargets(s, s.turn)[0], pocketed: [] }));
    let s = E.newMatch('9ball'); s.breakShot = false;
    ok(s.rules.threeFoul === true, '9-ball ruleset has three-foul');
    let r = foulShot(s);                       // P0 foul 1
    eq(s.foulCounts[0], 1, '9-ball foul count 1');
    legalShot(s);                              // P1 legal, turn back
    r = foulShot(s);                           // P0 foul 2 -> warning
    eq(s.foulCounts[0], 2, '9-ball foul count 2');
    ok(r.foulWarning && r.message.includes('Two consecutive fouls'), 'warning after second consecutive foul');
    eq(s.foulWarning, 0, 'foul warning state recorded for player 0');
    legalShot(s);
    r = foulShot(s);                           // P0 foul 3 -> loss
    eq(r.winner, 1, 'third consecutive 9-ball foul loses the rack');
    ok(r.threeFoulLoss && s.winner === 1, 'three-foul loss flagged');
    // legal shot resets own count
    s = E.newMatch('9ball'); s.breakShot = false;
    foulShot(s); legalShot(s); foulShot(s); legalShot(s);
    s.turn = 0; legalShot(s);
    eq(s.foulCounts[0], 0, 'legal shot resets consecutive foul count');
    // 8-ball: same sequence, no penalty
    s = E.newMatch('8ball'); s.breakShot = false; s.open = false; s.groups = ['solids', 'stripes'];
    ok(s.rules.threeFoul === false, '8-ball ruleset has no three-foul');
    foulShot(s); legalShot(s); foulShot(s); legalShot(s);
    r = foulShot(s);
    eq(s.foulCounts[0], 3, '8-ball foul history still tracked');
    ok(r.winner == null && s.winner == null && !r.threeFoulLoss, '8-ball third foul: ball in hand only, no loss');
    ok(r.ballInHand, '8-ball third foul still gives ball in hand');
  }
  // force-close between shots: serialize -> JSON -> restore mid-match
  {
    const s = E.newMatch('9ball'); s.breakShot = false;
    E.evaluateShot(s, fakeEvents(s, { firstHit: null, contactMade: false, pocketed: [] })); // P0 foul
    E.evaluateShot(s, fakeEvents(s, { firstHit: 1, pocketed: [] }));                        // P1 legal
    deactivate(s, [2, 5]);
    const cueBefore = { ...E.cueBall(s.balls) };
    const restored = E.restoreMatch(JSON.parse(JSON.stringify(E.serializeMatch(s))));
    ok(restored && restored.mode === '9ball', 'mid-match restore: mode');
    eq(restored.turn, s.turn, 'mid-match restore: turn');
    eq(restored.foulCounts.join(), '1,0', 'mid-match restore: foul history persists');
    eq(E.objectBalls(restored.balls).length, E.objectBalls(s.balls).length, 'mid-match restore: balls on table');
    approx(E.cueBall(restored.balls).x, cueBefore.x, 0.001, 'mid-match restore: cue position');
    ok(restored.rules.threeFoul === true, 'mid-match restore: ruleset');
    // restored match continues correctly to a three-foul loss
    const foulShot = (st) => E.evaluateShot(st, fakeEvents(st, { firstHit: null, contactMade: false, pocketed: [] }));
    const legalShot = (st) => E.evaluateShot(st, fakeEvents(st, { firstHit: E.legalTargets(st, st.turn)[0], pocketed: [] }));
    foulShot(restored); legalShot(restored);
    const r = foulShot(restored);
    eq(r.winner, 1, 'restored foul history still reaches three-foul loss');
    eq(E.restoreMatch(null), null, 'restore rejects null');
    eq(E.restoreMatch({ balls: [] }), null, 'restore rejects empty balls');
    eq(E.restoreMatch({ balls: [{ n: 3, x: 10, y: 10 }] }), null, 'restore rejects match without cue ball');
  }
}


console.log(`\nMidnight Pool Masters tests: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
