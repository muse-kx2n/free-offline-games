/* Midnight Pool Masters — pure engine: physics, real 8/9-ball rules, AI, economy.
   No DOM. UMD so node tests can require() it. Table coords: 360 x 720 (portrait 1:2), ball r=11. */
(function (root) {
  'use strict';
  var W = 360, H = 720, R = 11;
  /* Pocket geometry: mouth between two jaw points (cushion ends), a shelf the
     ball can rattle on, and a throat/capture circle it must genuinely enter.
     r = shelf radius (legacy), capture = throat radius, mouth = jaw offset. */
  var POCKETS = [
    { x: 0, y: 0, r: 23, capture: 16, mouth: 30, corner: true }, { x: W, y: 0, r: 23, capture: 16, mouth: 30, corner: true },
    { x: 0, y: H / 2, r: 20, capture: 14, mouth: 27, corner: false }, { x: W, y: H / 2, r: 20, capture: 14, mouth: 27, corner: false },
    { x: 0, y: H, r: 23, capture: 16, mouth: 30, corner: true }, { x: W, y: H, r: 23, capture: 16, mouth: 30, corner: true }
  ];
  var JAW_R = 4.5;             // jaw point collision radius
  /* Cloth physics (px, s): sliding friction mu_s*g vs rolling resistance.
     Slip u = v + omega x (0,0,-R); sliding friction decays slip at 3.5*mu_s*g
     and converts 2/7 of slip into centre-of-mass velocity change. */
  var SLIDE_DECEL = 620;       // sliding friction deceleration
  var ROLL_DECEL = 95;         // rolling resistance deceleration
  var FRICTION = ROLL_DECEL;   // legacy export
  var STOP = 6;                // px/s below which a rolling ball rests
  var BALL_REST = 0.95, CUSH_REST = 0.75;
  var MU_BALL = 0.09;          // ball-ball tangential friction (throw/spin transfer)
  var MU_CUSH = 0.20;          // cushion tangential friction (english throw)
  var WZ_SCALE = 50;           // legacy spinX 1.0 == 50 rad/s vertical spin
  function pocketJaws(p) {
    if (p.corner) {
      var sx = p.x === 0 ? 1 : -1, sy = p.y === 0 ? 1 : -1;
      return [{ x: p.x, y: p.y + sy * p.mouth }, { x: p.x + sx * p.mouth, y: p.y }];
    }
    return [{ x: p.x, y: p.y - p.mouth }, { x: p.x, y: p.y + p.mouth }];
  }
  /* Contact-point slip velocity of the cloth contact patch. Zero = pure roll. */
  function slipVelocity(b) { return { x: b.vx - R * (b.wy || 0), y: b.vy + R * (b.wx || 0) }; }
  function syncLegacySpin(b) {
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy), u = slipVelocity(b);
    var um = Math.sqrt(u.x * u.x + u.y * u.y);
    b.spinX = (b.wz || 0) / WZ_SCALE;
    b.spinY = sp > 1 ? clamp(((b.wy || 0) * b.vx - (b.wx || 0) * b.vy) / sp * R / sp - 1, -1.5, 1.5) : 0;
    b.roll = clamp(1 - um / Math.max(sp, 80), 0, 1);
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }
  function groupOf(n) { return n === 8 ? 'eight' : n < 8 ? 'solids' : 'stripes'; }
  /* --- 3D orientation: unit quaternion {w,x,y,z}, body +Z faces the viewer at rest.
     Rolling axis for velocity (vx,vy) is omega = (-vy, vx, spinZ)/R, so the number
     disc and stripe genuinely travel over the surface as the ball rolls. --- */
  function qNorm(q) { var m = Math.sqrt(q.w*q.w + q.x*q.x + q.y*q.y + q.z*q.z) || 1; return { w: q.w/m, x: q.x/m, y: q.y/m, z: q.z/m }; }
  function qMul(a, b) {
    return qNorm({
      w: a.w*b.w - a.x*b.x - a.y*b.y - a.z*b.z,
      x: a.w*b.x + a.x*b.w + a.y*b.z - a.z*b.y,
      y: a.w*b.y - a.x*b.z + a.y*b.w + a.z*b.x,
      z: a.w*b.z + a.x*b.y - a.y*b.x + a.z*b.w
    });
  }
  function qFromAxisAngle(ax, ay, az, ang) {
    var m = Math.sqrt(ax*ax + ay*ay + az*az);
    if (!m || !ang) return { w: 1, x: 0, y: 0, z: 0 };
    var h = ang / 2, s = Math.sin(h) / m;
    return { w: Math.cos(h), x: ax*s, y: ay*s, z: az*s };
  }
  function qRotateVec(q, v) { // v: [x,y,z] body -> world
    var ux = q.x, uy = q.y, uz = q.z;
    var dot = ux*v[0] + uy*v[1] + uz*v[2];
    var cx = uy*v[2] - uz*v[1], cy = uz*v[0] - ux*v[2], cz = ux*v[1] - uy*v[0];
    var k = q.w*q.w - (ux*ux + uy*uy + uz*uz);
    return [2*dot*ux + k*v[0] + 2*q.w*cx, 2*dot*uy + k*v[1] + 2*q.w*cy, 2*dot*uz + k*v[2] + 2*q.w*cz];
  }
  function initialOrientation(n) {
    // deterministic varied rest pose per ball so a rack doesn't look cloned
    var a = qFromAxisAngle(1, 0.35, 0.2, (n * 0.83) % 1.5 - 0.35);
    var b = qFromAxisAngle(0.2, 1, 0.45, (n * 1.37) % 1.9 - 0.6);
    return n === 0 ? { w: 1, x: 0, y: 0, z: 0 } : qMul(b, a);
  }
  function makeBall(n, x, y) {
    return { n: n, x: x, y: y, vx: 0, vy: 0, active: true, spinX: 0, spinY: 0,
      wx: 0, wy: 0, wz: 0, omegaLive: false,
      railHit: false, struckByBall: false, q: initialOrientation(n), roll: 1 };
  }
  /* Advance orientation for dt. roll<1 = sliding phase (cloth hasn't gripped yet);
     spinX = side english (vertical-axis spin), spinY = follow(+)/draw(-). */
  function advanceBallRotation(b, dt) {
    if (!b.q) b.q = initialOrientation(b.n);
    if (b.omegaLive) { // authoritative angular velocity from the physics step
      var wmag = Math.sqrt(b.wx*b.wx + b.wy*b.wy + b.wz*b.wz);
      if (wmag > 0.0001) b.q = qMul(qFromAxisAngle(b.wx, b.wy, b.wz, wmag * dt), b.q);
      syncLegacySpin(b);
      return b.q;
    }
    var sp = Math.sqrt(b.vx*b.vx + b.vy*b.vy);
    var roll = b.roll == null ? 1 : b.roll;
    var wx = 0, wy = 0, wz = 0;
    if (sp > 0.01) {
      wx = -b.vy / R * roll; wy = b.vx / R * roll;
      // follow/draw adds rotation about the rolling axis direction
      var extra = (b.spinY || 0) * 14;
      wx += -b.vy / sp * extra; wy += b.vx / sp * extra;
    }
    wz = (b.spinX || 0) * 16; // side spin twists about the vertical
    var w = Math.sqrt(wx*wx + wy*wy + wz*wz);
    if (w > 0.0001) b.q = qMul(qFromAxisAngle(wx, wy, wz, w * dt), b.q);
    // cloth friction: sliding becomes rolling, english bleeds away
    if (b.roll != null && b.roll < 1) b.roll = Math.min(1, b.roll + dt * 2.6);
    var decay = Math.exp(-(sp > 1 ? 0.85 : 2.4) * dt);
    b.spinX = (b.spinX || 0) * decay;
    b.spinY = (b.spinY || 0) * Math.exp(-1.15 * dt);
    return b.q;
  }
  /* Project a body-space surface point to screen offsets in units of R. z>0 = visible. */
  function projectBallFeature(b, bodyVec) {
    var v = qRotateVec(b.q || initialOrientation(b.n), bodyVec);
    return { x: v[0], y: v[1], z: v[2] };
  }
  function cueBall(balls) { for (var i = 0; i < balls.length; i++) if (balls[i].n === 0) return balls[i]; return null; }
  function activeBalls(balls) { return balls.filter(function (b) { return b.active; }); }
  function objectBalls(balls) { return balls.filter(function (b) { return b.active && b.n > 0; }); }

  /* ---------- racks ---------- */
  function rackPositions(rows) { // rows: array of arrays of numbers, apex first, opening upward
    var out = [], apexX = W / 2, apexY = 185, dx = 2 * R + 0.6, dy = (2 * R + 0.6) * 0.866;
    rows.forEach(function (row, r) {
      row.forEach(function (n, i) { out.push({ n: n, x: apexX + (i - r / 2) * dx, y: apexY - r * dy }); });
    });
    return out;
  }
  function rackBalls(mode) {
    var balls = [makeBall(0, W / 2, 545)], pos;
    if (mode === '9ball') {
      pos = rackPositions([[1], [2, 3], [4, 9, 5], [6, 7], [8]]);
    } else if (mode === 'practice') {
      pos = [{ n: 1, x: 120, y: 220 }, { n: 8, x: 240, y: 300 }, { n: 9, x: 180, y: 140 }, { n: 3, x: 90, y: 380 }, { n: 11, x: 270, y: 430 }];
    } else { // 8-ball / straight: 8 in the middle, a solid & a stripe on the back corners
      pos = rackPositions([[1], [9, 2], [10, 8, 3], [4, 14, 5, 11], [12, 6, 15, 7, 13]]);
    }
    pos.forEach(function (p) { balls.push(makeBall(p.n, p.x, p.y)); });
    return balls;
  }

  /* Explicit rulesets. WPA three-consecutive-foul loss applies to 9-ball only;
     8-ball must not inherit it. House rules kept: 8 on break wins, BIH anywhere. */
  var RULESETS = {
    '8ball': { name: 'WPA 8-ball (house: 8 on break wins)', threeFoul: false },
    '9ball': { name: 'WPA 9-ball', threeFoul: true },
    'straight': { name: 'Straight pool', threeFoul: false },
    'practice': { name: 'Practice', threeFoul: false }
  };
  function newMatch(mode, opts) {
    opts = opts || {};
    return {
      mode: mode, balls: rackBalls(mode), turn: 0, open: mode === '8ball',
      groups: [null, null], breakShot: mode !== 'practice', ballInHand: false,
      winner: null, scores: [0, 0], target: opts.target || 30, shots: 0,
      visitPockets: 0, message: mode === 'practice' ? 'Practice — free table' : 'Break!',
      rackNumber: 1, foulCounts: [0, 0], foulWarning: null,
      rules: RULESETS[mode] || RULESETS.practice
    };
  }
  function loadTrick(state, trick) {
    state.balls = [makeBall(0, trick.cue[0], trick.cue[1])];
    trick.balls.forEach(function (b) { state.balls.push(makeBall(b[0], b[1], b[2])); });
    state.winner = null; state.ballInHand = false; state.breakShot = false; state.shots = 0; state.foulCounts = [0, 0]; state.foulWarning = null;
    return state;
  }

  /* ---------- legal targets ---------- */
  function clearedGroup(state, player) {
    var g = state.groups[player]; if (!g) return false;
    return !objectBalls(state.balls).some(function (b) { return groupOf(b.n) === g; });
  }
  function lowestBall(state) {
    var obs = objectBalls(state.balls); if (!obs.length) return null;
    return Math.min.apply(null, obs.map(function (b) { return b.n; }));
  }
  function legalTargets(state, player) {
    var obs = objectBalls(state.balls).map(function (b) { return b.n; });
    if (state.mode === '9ball') { var l = lowestBall(state); return l == null ? [] : [l]; }
    if (state.mode === '8ball') {
      if (state.open || !state.groups[player]) return obs.filter(function (n) { return n !== 8; });
      if (clearedGroup(state, player)) return obs.indexOf(8) >= 0 ? [8] : [];
      return obs.filter(function (n) { return groupOf(n) === state.groups[player]; });
    }
    return obs; // straight / practice: anything
  }
  function isOnEight(state, player) {
    return state.mode === '8ball' && !state.open && clearedGroup(state, player);
  }

  /* ---------- shot simulation ---------- */
  function snapshot(state) {
    return {
      turn: state.turn, open: state.open, groups: state.groups.slice(),
      breakShot: state.breakShot, lowest: lowestBall(state),
      onEight: [isOnEight(state, 0), isOnEight(state, 1)],
      legal: legalTargets(state, state.turn)
    };
  }
  /* shot: {angle, power 0..1, spin:{x,y}, force 1..10, spinStat 1..10, spinBonus, miscue} */
  function beginShot(state, shot) {
    var cue = cueBall(state.balls);
    var force = shot.force == null ? 5 : shot.force;
    var speed = 130 + Math.pow(clamp(shot.power, 0, 1), 1.12) * (980 + force * 48);
    var angle = shot.angle;
    if (shot.miscue) { speed *= 0.42; angle += (shot.miscueDir || 1) * 0.05; }
    cue.vx = Math.cos(angle) * speed; cue.vy = Math.sin(angle) * speed;
    var spinAmt = (0.45 + (shot.spinStat == null ? 5 : shot.spinStat) / 10 * 0.75) * (1 + (shot.spinBonus || 0));
    cue.spinX = clamp((shot.spin ? shot.spin.x : 0), -1, 1) * spinAmt;
    cue.spinY = clamp((shot.spin ? shot.spin.y : 0), -1, 1) * spinAmt;
    /* Strike: follow/draw sets horizontal angular velocity about the rolling
       axis (-dy,dx); s = R*omega/speed (1 = already rolling, 0 = stun skid,
       negative = draw). Side english is vertical-axis spin wz. Cloth sliding
       friction then does the rest — no scripted post-contact drive. */
    var sRatio = cue.spinY * 1.15;
    cue.wx = -Math.sin(angle) * sRatio * speed / R;
    cue.wy = Math.cos(angle) * sRatio * speed / R;
    cue.wz = cue.spinX * WZ_SCALE;
    state.balls.forEach(function (b) { b.railHit = false; b.struckByBall = false; b.omegaLive = true; });
    syncLegacySpin(cue);
    state.shots++;
    return {
      state: state, done: false, time: 0, shotDir: { x: Math.cos(angle), y: Math.sin(angle) },
      events: {
        firstHit: null, pocketed: [], scratch: false, railAfterContact: false,
        anyRail: false, contactMade: false, banked: [], combo: false,
        cueFinal: null, snapshot: snapshot(state), sounds: []
      }
    };
  }
  function allStopped(balls) {
    return balls.every(function (b) { return !b.active || (b.vx === 0 && b.vy === 0); });
  }
  function inMouthGap(axis, pos) { // cushion opening at a pocket mouth
    if (axis === 'y') return pos < 30 || pos > H - 30 || Math.abs(pos - H / 2) < 27;
    return pos < 30 || pos > W - 30;
  }
  function beyondJawLine(b, p) {
    if (p.corner) {
      var ix = p.x === 0 ? b.x : W - b.x, iy = p.y === 0 ? b.y : H - b.y;
      return ix + iy < p.mouth;
    }
    return (p.x === 0 ? b.x < R : b.x > W - R) && Math.abs(b.y - p.y) < p.mouth;
  }
  function pocketBall(sim, b, p) {
    var ev = sim.events;
    var entryV = Math.sqrt(b.vx*b.vx + b.vy*b.vy), entryX = b.x, entryY = b.y, entryVx = b.vx, entryVy = b.vy;
    b.active = false; b.vx = 0; b.vy = 0; b.wx = 0; b.wy = 0; b.wz = 0;
    if (b.n === 0) { ev.scratch = true; }
    else {
      ev.pocketed.push(b.n);
      if (b.railHit) ev.banked.push(b.n);
      if (b.struckByBall && ev.firstHit !== b.n) ev.combo = true;
    }
    ev.sounds.push({ type: 'pocket', n: b.n, x: p.x, y: p.y, bx: entryX, by: entryY, vx: entryVx, vy: entryVy, v: entryV });
  }
  function stepSim(sim, dt) {
    var balls = sim.state.balls, ev = sim.events, i, j, b;
    sim.time += dt;
    for (i = 0; i < balls.length; i++) {
      b = balls[i]; if (!b.active) continue;
      b.omegaLive = true;
      var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      var u = slipVelocity(b), um = Math.sqrt(u.x * u.x + u.y * u.y);
      if (um > 1) {
        /* Sliding: friction opposes contact-point slip. dv capped so slip
           reaches zero without reversing; d(omega) follows sphere inertia. */
        var dvMag = Math.min(SLIDE_DECEL * dt, um / 3.5);
        var dvx = -u.x / um * dvMag, dvy = -u.y / um * dvMag;
        b.vx += dvx; b.vy += dvy;
        b.wx += 2.5 / R * dvy; b.wy -= 2.5 / R * dvx;
      } else if (sp > 0) {
        /* Pure rolling: rolling resistance only, omega tracks velocity. */
        var ns = Math.max(0, sp - ROLL_DECEL * dt);
        if (ns < STOP) ns = 0;
        b.vx *= ns / sp; b.vy *= ns / sp;
        b.wx = -b.vy / R; b.wy = b.vx / R;
      }
      // vertical spin bleeds through cloth spin friction
      b.wz = (b.wz || 0) * Math.exp(-(sp > 1 ? 0.45 : 1.6) * dt);
      if (Math.abs(b.wz) < 0.05) b.wz = 0;
      b.x += b.vx * dt; b.y += b.vy * dt;
      advanceBallRotation(b, dt);
      // pocket throat / shelf / jaws
      var pocketedNow = false;
      for (j = 0; j < POCKETS.length; j++) {
        var pk = POCKETS[j], pd = dist(b.x, b.y, pk.x, pk.y);
        if (pd < pk.capture || (beyondJawLine(b, pk) && pd < pk.r && Math.sqrt(b.vx*b.vx + b.vy*b.vy) < 40)) {
          pocketBall(sim, b, pk); pocketedNow = true; break;
        }
        if (pd < pk.r + 8 && beyondJawLine(b, pk)) {
          // shelf: the drop pulls a ball that is genuinely over the throat
          var pull = 1400 * (1 - pd / (pk.r + 8)) * dt;
          if (pd > 0.01) { b.vx += (pk.x - b.x) / pd * pull; b.vy += (pk.y - b.y) / pd * pull; }
        }
        var jaws = pocketJaws(pk);
        for (var jj = 0; jj < 2; jj++) {
          var jx = jaws[jj].x, jy = jaws[jj].y, jd = dist(b.x, b.y, jx, jy);
          if (jd < R + JAW_R && jd > 0.001) {
            var jnx = (b.x - jx) / jd, jny = (b.y - jy) / jd;
            b.x = jx + jnx * (R + JAW_R); b.y = jy + jny * (R + JAW_R);
            var jvn = b.vx * jnx + b.vy * jny;
            if (jvn < 0) {
              if (ev) ev.sounds.push({ type: 'cushion', v: Math.abs(jvn), x: b.x, y: b.y, nx: jnx, ny: jny, n: b.n, jaw: true });
              b.railHit = true; ev.anyRail = true; if (ev.contactMade) ev.railAfterContact = true;
              var jtx = -jny, jty = jnx, jvt = b.vx * jtx + b.vy * jty;
              var jsurf = jvt - R * (b.wz || 0);
              var jimp = clamp(-jsurf / 3.5, -MU_CUSH * 1.72 * Math.abs(jvn), MU_CUSH * 1.72 * Math.abs(jvn));
              var newJvn = -jvn * 0.72, newJvt = jvt + jimp;
              b.wz = (b.wz || 0) - 2.5 / R * jimp;
              b.vx = jnx * newJvn + jtx * newJvt;
              b.vy = jny * newJvn + jty * newJvt;
            }
          }
        }
        if (pocketedNow) break;
      }
      if (!b.active) continue;
      // cushions (suppressed across pocket mouth openings)
      var hitRail = false;
      if (b.x < R && !inMouthGap('y', b.y)) { b.x = R; if (b.vx < 0) { cushionBounce(b, 1, 0, ev); hitRail = true; } }
      if (b.x > W - R && !inMouthGap('y', b.y)) { b.x = W - R; if (b.vx > 0) { cushionBounce(b, -1, 0, ev); hitRail = true; } }
      if (b.y < R && !inMouthGap('x', b.x)) { b.y = R; if (b.vy < 0) { cushionBounce(b, 0, 1, ev); hitRail = true; } }
      if (b.y > H - R && !inMouthGap('x', b.x)) { b.y = H - R; if (b.vy > 0) { cushionBounce(b, 0, -1, ev); hitRail = true; } }
      // safety net: a ball fully past a cushion line in a mouth has dropped
      if (b.x < -R * 0.5 || b.x > W + R * 0.5 || b.y < -R * 0.5 || b.y > H + R * 0.5) {
        var nearest = POCKETS[0], nd = 1e9;
        POCKETS.forEach(function (pp) { var dd = dist(b.x, b.y, pp.x, pp.y); if (dd < nd) { nd = dd; nearest = pp; } });
        pocketBall(sim, b, nearest); continue;
      }
      if (hitRail) {
        b.railHit = true; ev.anyRail = true;
        if (ev.contactMade) ev.railAfterContact = true;
      }
      syncLegacySpin(b);
    }
    // ball-ball collisions: normal restitution + tangential friction impulse
    for (i = 0; i < balls.length; i++) for (j = i + 1; j < balls.length; j++) {
      var a = balls[i], c = balls[j];
      if (!a.active || !c.active) continue;
      var dx = c.x - a.x, dy = c.y - a.y, d2 = dx * dx + dy * dy, min = 2 * R;
      if (d2 >= min * min || d2 === 0) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      var overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap; c.x += nx * overlap; c.y += ny * overlap;
      var rvx = c.vx - a.vx, rvy = c.vy - a.vy;
      var vn = rvx * nx + rvy * ny;
      if (vn >= 0) continue;
      var imp = -(1 + BALL_REST) / 2 * vn;
      a.vx -= imp * nx; a.vy -= imp * ny; c.vx += imp * nx; c.vy += imp * ny;
      ev.sounds.push({ type: 'click', v: Math.abs(vn), x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, na: a.n, nb: c.n, nx: nx, ny: ny });
      /* Tangential surface slip incl. vertical spin: throw + spin transfer.
         Horizontal omega (follow/draw) is untouched by the normal impulse —
         cloth friction after contact is what drives/draws the cue ball. */
      var tx = -ny, ty = nx;
      var surfA = a.vx * tx + a.vy * ty + R * (a.wz || 0);
      var surfC = c.vx * tx + c.vy * ty - R * (c.wz || 0);
      var slipT = surfA - surfC;
      var jimp2 = clamp(-slipT / 7, -MU_BALL * imp, MU_BALL * imp);
      a.vx += jimp2 * tx; a.vy += jimp2 * ty;
      c.vx -= jimp2 * tx; c.vy -= jimp2 * ty;
      a.wz = (a.wz || 0) + 2.5 / R * jimp2;
      c.wz = (c.wz || 0) + 2.5 / R * jimp2;
      syncLegacySpin(a); syncLegacySpin(c);
      var cueInvolved = a.n === 0 || c.n === 0;
      var other = a.n === 0 ? c : c.n === 0 ? a : null;
      if (cueInvolved && other) {
        if (!ev.contactMade) { ev.contactMade = true; ev.firstHit = other.n; }
        other.struckByBall = other.struckByBall || ev.firstHit !== other.n;
      } else {
        a.struckByBall = true; c.struckByBall = true;
      }
    }
    if (allStopped(balls) || sim.time > 25) {
      balls.forEach(function (bb) { bb.vx = 0; bb.vy = 0; bb.wx = 0; bb.wy = 0; bb.wz = 0; syncLegacySpin(bb); });
      sim.done = true;
      var cue2 = cueBall(balls);
      ev.cueFinal = { x: cue2.x, y: cue2.y, active: cue2.active };
      if (ev.pocketed.length) ev.railAfterContact = true;
    }
    return sim;
  }
  function cushionBounce(b, nx, ny, ev) {
    var vnIn = -(b.vx * nx + b.vy * ny); // speed into the cushion (>0 approaching)
    if (ev) ev.sounds.push({ type: 'cushion', v: Math.abs(vnIn), x: b.x, y: b.y, nx: nx, ny: ny, n: b.n });
    var tx = -ny, ty = nx;
    var vt = b.vx * tx + b.vy * ty;
    /* Tangential contact slip includes vertical spin: english throws the
       rebound, cushion friction transfers spin back into the ball. */
    var surf = vt - R * (b.wz || 0);
    var jimp = clamp(-surf / 3.5, -MU_CUSH * (1 + CUSH_REST) * Math.abs(vnIn), MU_CUSH * (1 + CUSH_REST) * Math.abs(vnIn));
    vt += jimp;
    b.wz = (b.wz || 0) - 2.5 / R * jimp;
    var newVn = CUSH_REST * vnIn;
    b.vx = nx * newVn + tx * vt;
    b.vy = ny * newVn + ty * vt;
    syncLegacySpin(b);
  }
  function simulateShot(state, shot) {
    var sim = beginShot(state, shot), guard = 0;
    while (!sim.done && guard++ < 240 * 30) stepSim(sim, 1 / 240);
    return sim.events;
  }

  /* ---------- rules ---------- */
  function respotBall(state, n) {
    var b = state.balls.filter(function (x) { return x.n === n; })[0];
    if (!b) { b = makeBall(n, W / 2, 185); state.balls.push(b); }
    var spots = [[W / 2, 185], [W / 2, 360], [W / 2, 545], [W / 2 - 40, 185], [W / 2 + 40, 185]];
    for (var s = 0; s < spots.length; s++) {
      var ok = state.balls.every(function (o) { return o === b || !o.active || dist(o.x, o.y, spots[s][0], spots[s][1]) > 2 * R + 1; });
      if (ok) { b.x = spots[s][0]; b.y = spots[s][1]; break; }
    }
    b.active = true; b.vx = 0; b.vy = 0; b.wx = 0; b.wy = 0; b.wz = 0; b.spinX = 0; b.spinY = 0; b.roll = 1;
    return b;
  }
  function evaluateShot(state, ev) {
    var snap = ev.snapshot, me = snap.turn, opp = 1 - me;
    var res = { foul: false, reasons: [], continueTurn: false, winner: null, ballInHand: false, message: '', pocketed: ev.pocketed.slice(), goldenBreak: false };
    var pocketed = ev.pocketed;
    state.ballInHand = false;

    if (state.mode === 'practice') {
      if (ev.scratch) { respotCue(state); res.ballInHand = true; state.ballInHand = true; res.message = 'Scratch — ball in hand'; }
      else res.message = pocketed.length ? 'Pocketed ' + pocketed.join(', ') + '!' : 'Keep practising';
      res.continueTurn = true; state.breakShot = false;
      return finish(state, res, me);
    }

    // ---- common fouls ----
    if (ev.scratch) { res.foul = true; res.reasons.push('scratch'); }
    if (!ev.contactMade) { res.foul = true; res.reasons.push('no-hit'); }
    else if (snap.legal.indexOf(ev.firstHit) < 0) { res.foul = true; res.reasons.push('wrong-ball-first'); }
    if (ev.contactMade && !ev.railAfterContact && !pocketed.length) { res.foul = true; res.reasons.push('no-rail'); }

    /* Consecutive-foul history (persists in match state + save). WPA: three
       consecutive fouls lose the rack in 9-ball, with a warning after the
       second. 8-ball/straight track the count but never inherit the penalty. */
    if (!Array.isArray(state.foulCounts)) state.foulCounts = [0, 0];
    if (!state.rules) state.rules = RULESETS[state.mode] || RULESETS.practice;
    if (res.foul) state.foulCounts[me]++; else state.foulCounts[me] = 0;
    res.consecutiveFouls = state.foulCounts[me];
    res.foulWarning = !!(state.rules.threeFoul && state.foulCounts[me] === 2);
    state.foulWarning = res.foulWarning ? me : (state.foulCounts[opp] === 2 && state.rules.threeFoul ? opp : null);
    if (state.rules.threeFoul && state.foulCounts[me] >= 3) {
      if (pocketed.indexOf(9) >= 0) respotBall(state, 9);
      res.winner = opp; state.winner = opp; res.threeFoulLoss = true;
      res.ballInHand = false; state.ballInHand = false;
      res.message = '🚨 Three consecutive fouls — rack lost (WPA 9-ball).';
      if (ev.scratch) respotCue(state);
      state.breakShot = false;
      return finish(state, res, me);
    }

    if (state.mode === '8ball') {
      var eightDown = pocketed.indexOf(8) >= 0;
      var wasOnEight = snap.onEight[me];
      if (eightDown) {
        if (snap.breakShot && !ev.scratch) { res.winner = me; res.goldenBreak = true; res.message = '🎱 8 ON THE BREAK — instant win!'; }
        else if (wasOnEight && !res.foul) { res.winner = me; res.message = '🎱 Legal 8-ball — rack won!'; }
        else { res.winner = opp; res.message = ev.scratch ? '💀 Scratch on the 8 — rack lost' : '💀 8-ball too early — rack lost'; }
        state.winner = res.winner; state.breakShot = false;
        return finish(state, res, me);
      }
      // group assignment (never on the break)
      var myPocketed = [], assignedNow = false;
      if (!res.foul && pocketed.length && !snap.breakShot && snap.open) {
        var first = pocketed.filter(function (n) { return n !== 8; })[0];
        if (first != null) {
          state.groups[me] = groupOf(first);
          state.groups[opp] = state.groups[me] === 'solids' ? 'stripes' : 'solids';
          state.open = false; assignedNow = true;
        }
      }
      if (!state.open && state.groups[me]) myPocketed = pocketed.filter(function (n) { return groupOf(n) === state.groups[me]; });
      else myPocketed = pocketed.filter(function (n) { return n !== 8; });
      res.assignedNow = assignedNow;
      res.continueTurn = !res.foul && myPocketed.length > 0;
      if (res.foul) { res.ballInHand = true; state.ballInHand = true; }
      res.message = messageFor(res, pocketed, state, me, assignedNow);
    } else if (state.mode === '9ball') {
      var nineDown = pocketed.indexOf(9) >= 0;
      if (nineDown && !res.foul) {
        res.winner = me; state.winner = me; res.goldenBreak = snap.breakShot;
        res.message = snap.breakShot ? '🌟 9 ON THE BREAK — golden break!' : (ev.combo ? '👑 Combination 9-ball — rack won!' : '🎱 9-ball down — rack won!');
        state.breakShot = false;
        return finish(state, res, me);
      }
      if (nineDown && res.foul) { respotBall(state, 9); res.message = 'Foul — the 9 is re-spotted'; }
      res.continueTurn = !res.foul && pocketed.length > 0;
      if (res.foul) { res.ballInHand = true; state.ballInHand = true; }
      if (!res.message) res.message = messageFor(res, pocketed, state, me, false);
    } else if (state.mode === 'straight') {
      if (!res.foul) state.scores[me] += pocketed.length;
      else state.scores[me] = Math.max(0, state.scores[me] - 1);
      res.continueTurn = !res.foul && pocketed.length > 0;
      if (res.foul) { res.ballInHand = true; state.ballInHand = true; }
      if (state.scores[me] >= state.target) { res.winner = me; state.winner = me; res.message = '🏆 ' + state.target + ' points — match won!'; }
      else {
        res.message = messageFor(res, pocketed, state, me, false) + ' · ' + state.scores[0] + '–' + state.scores[1];
        if (objectBalls(state.balls).length <= 1 && res.winner == null) res.needsRerack = true;
      }
    }

    if (res.winner == null) {
      state.turn = res.continueTurn ? me : opp;
      state.visitPockets = res.continueTurn ? state.visitPockets + pocketed.length : 0;
    }
    if (ev.scratch) respotCue(state);
    state.breakShot = false;
    return finish(state, res, me);
  }
  function respotCue(state) {
    var cue = cueBall(state.balls);
    cue.active = true; cue.vx = 0; cue.vy = 0; cue.x = W / 2; cue.y = 545;
    // nudge off any overlapping ball
    for (var i = 0; i < 40; i++) {
      var clash = state.balls.some(function (o) { return o !== cue && o.active && dist(o.x, o.y, cue.x, cue.y) < 2 * R + 1; });
      if (!clash) break;
      cue.y -= 14; if (cue.y < 60) cue.y = 660;
    }
  }
  function messageFor(res, pocketed, state, me, assignedNow) {
    if (res.foul) {
      var names = { 'scratch': 'Scratch!', 'no-hit': 'No ball hit!', 'wrong-ball-first': 'Wrong ball first!', 'no-rail': 'No rail after contact!' };
      return '🚨 Foul — ' + res.reasons.map(function (r) { return names[r] || r; }).join(' ') + ' Ball in hand.';
    }
    if (assignedNow) return '🎱 ' + (state.groups[me] === 'solids' ? 'Solids' : 'Stripes') + ' are yours — shoot again!';
    if (pocketed.length && res.continueTurn) return 'Nice — ' + pocketed.map(function (n) { return '#' + n; }).join(' ') + ' down. Shoot again!';
    if (pocketed.length) return 'Pocketed, but no continuation — table passes.';
    return 'No pocket — table passes.';
  }
  function finish(state, res, me) {
    if (res.foulWarning && res.message.indexOf('Two consecutive fouls') < 0)
      res.message += ' ⚠️ Two consecutive fouls — one more loses the rack!';
    state.message = res.message;
    res.nextTurn = state.turn;
    return res;
  }
  function rerackStraight(state) {
    var cue = cueBall(state.balls), cx = cue.x, cy = cue.y, keep = objectBalls(state.balls);
    var fresh = rackBalls('straight');
    state.balls = fresh;
    var nc = cueBall(state.balls); nc.x = cx; nc.y = cy; nc.active = true;
    // if cue sits inside the new rack, move it to the head spot
    if (state.balls.some(function (o) { return o !== nc && dist(o.x, o.y, nc.x, nc.y) < 2 * R + 1; })) { nc.x = W / 2; nc.y = 545; }
    state.rackNumber++; state.breakShot = false;
    return keep.length;
  }
  function validPlacement(balls, x, y) {
    if (x < R + 1 || x > W - R - 1 || y < R + 1 || y > H - R - 1) return false;
    for (var i = 0; i < POCKETS.length; i++) if (dist(x, y, POCKETS[i].x, POCKETS[i].y) < POCKETS[i].r + 2) return false;
    return balls.every(function (b) { return b.n === 0 || !b.active || dist(b.x, b.y, x, y) >= 2 * R + 0.5; });
  }

  /* ---------- AI ---------- */
  function segClear(balls, ax, ay, bx, by, ignore) {
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (!b.active || ignore.indexOf(b.n) >= 0) continue;
      var vx = bx - ax, vy = by - ay, len2 = vx * vx + vy * vy || 1;
      var t = clamp(((b.x - ax) * vx + (b.y - ay) * vy) / len2, 0, 1);
      if (dist(b.x, b.y, ax + vx * t, ay + vy * t) < 2 * R * 0.94) return false;
    }
    return true;
  }
  function gauss(rng) { var u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  /* opts: {skill, pos, safety, rng, difficulty (error multiplier)} */
  function chooseAiShot(state, opts) {
    opts = opts || {};
    var rng = opts.rng || Math.random, skill = opts.skill == null ? 0.6 : opts.skill;
    var cue = cueBall(state.balls), targets = legalTargets(state, state.turn);
    var best = null;
    targets.forEach(function (tn) {
      var tb = state.balls.filter(function (b) { return b.n === tn; })[0];
      if (!tb || !tb.active) return;
      POCKETS.forEach(function (p) {
        var pd = dist(tb.x, tb.y, p.x, p.y); if (pd < 1) return;
        var ux = (p.x - tb.x) / pd, uy = (p.y - tb.y) / pd;
        var gx = tb.x - ux * 2 * R, gy = tb.y - uy * 2 * R; // ghost ball
        if (gx < R || gx > W - R || gy < R || gy > H - R) return;
        var cd = dist(cue.x, cue.y, gx, gy); if (cd < 1) return;
        var cx = (gx - cue.x) / cd, cy = (gy - cue.y) / cd;
        var cosCut = cx * ux + cy * uy;
        if (cosCut < 0.18) return; // >~80 degree cut: not on
        if (!segClear(state.balls, cue.x, cue.y, gx, gy, [0, tn])) return;
        if (!segClear(state.balls, tb.x, tb.y, p.x, p.y, [0, tn])) return;
        var score = cosCut * 2.2 - pd / 900 - cd / 1400;
        // position play: tangent-line cue travel toward the next likely target
        if (opts.pos) {
          var tx = cx - cosCut * ux, ty = cy - cosCut * uy, tl = Math.sqrt(tx * tx + ty * ty) || 1;
          var ex = gx + tx / tl * 90, ey = gy + ty / tl * 90;
          var next = objectBalls(state.balls).filter(function (b) { return b.n !== tn && b.n !== 8; });
          if (next.length) {
            var nd = Math.min.apply(null, next.map(function (b) { return dist(ex, ey, b.x, b.y); }));
            score += opts.pos * clamp(1 - nd / 700, -0.4, 0.6);
          }
        }
        if (!best || score > best.score) best = { score: score, angle: Math.atan2(cy, cx), target: tn, pocket: p, cd: cd, pd: pd, cosCut: cosCut };
      });
    });
    var sigma = (1 - skill) * 0.05 * (opts.difficulty || 1) + 0.0012;
    if (state.breakShot) {
      var apex = objectBalls(state.balls).sort(function (a, b) { return b.y - a.y; })[0];
      var ba = Math.atan2(apex.y - cue.y, apex.x - cue.x) + gauss(rng) * sigma * 0.7;
      return { angle: ba, power: 0.92 + rng() * 0.08, spin: { x: 0, y: 0.15 }, safety: false, target: apex.n, isBreak: true };
    }
    if (!best || (best.score < 0.55 && rng() < (opts.safety || 0))) {
      // safety: feather the legal ball toward a rail, leave distance
      var tn2 = targets[0], tb2 = state.balls.filter(function (b) { return b.n === tn2; })[0];
      if (!tb2) return { angle: 0, power: 0.3, spin: { x: 0, y: 0 }, safety: true };
      var ang = Math.atan2(tb2.y - cue.y, tb2.x - cue.x) + (rng() < 0.5 ? 1 : -1) * Math.atan2(R * 1.55, dist(cue.x, cue.y, tb2.x, tb2.y));
      return { angle: ang + gauss(rng) * sigma, power: 0.34 + rng() * 0.16, spin: { x: 0, y: -0.2 }, safety: true, target: tn2 };
    }
    var power = clamp(0.24 + best.pd / 1500 + best.cd / 2600 + (1 - best.cosCut) * 0.22, 0.2, 0.95);
    var spinY = skill > 0.6 && rng() < 0.5 ? (rng() < 0.5 ? 0.45 : -0.45) : 0.1;
    return {
      angle: best.angle + gauss(rng) * sigma, power: clamp(power + gauss(rng) * 0.04, 0.12, 1),
      spin: { x: skill > 0.75 ? (rng() - 0.5) * 0.7 : 0, y: spinY },
      safety: false, target: best.target, score: best.score
    };
  }
  function aiBallInHandSpot(state, opts) {
    // place cue behind the best target, lined up on a pocket
    var targets = legalTargets(state, state.turn), bestSpot = null, bestD = 1e9;
    targets.forEach(function (tn) {
      var tb = state.balls.filter(function (b) { return b.n === tn; })[0]; if (!tb) return;
      POCKETS.forEach(function (p) {
        var pd = dist(tb.x, tb.y, p.x, p.y) || 1;
        var ux = (p.x - tb.x) / pd, uy = (p.y - tb.y) / pd;
        [150, 220, 110].forEach(function (back) {
          var x = tb.x - ux * back, y = tb.y - uy * back;
          if (validPlacement(state.balls, x, y) && pd < bestD) { bestD = pd; bestSpot = { x: x, y: y }; }
        });
      });
    });
    return bestSpot || { x: W / 2, y: 545 };
  }

  /* ---------- mid-match persistence (force-close between shots) ---------- */
  function serializeMatch(state) {
    return {
      v: 1, mode: state.mode, turn: state.turn, open: !!state.open,
      groups: state.groups.slice(), breakShot: !!state.breakShot,
      ballInHand: !!state.ballInHand, winner: state.winner,
      scores: state.scores.slice(), target: state.target, shots: state.shots,
      visitPockets: state.visitPockets, message: state.message,
      rackNumber: state.rackNumber,
      foulCounts: (state.foulCounts || [0, 0]).slice(),
      foulWarning: state.foulWarning == null ? null : state.foulWarning,
      balls: state.balls.map(function (b) {
        return { n: b.n, x: b.x, y: b.y, active: !!b.active,
          q: b.q ? { w: b.q.w, x: b.q.x, y: b.q.y, z: b.q.z } : null };
      })
    };
  }
  function restoreMatch(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.balls) || !raw.balls.length) return null;
    var mode = RULESETS[raw.mode] ? raw.mode : '8ball';
    var state = newMatch(mode, { target: raw.target });
    state.turn = raw.turn === 1 ? 1 : 0;
    state.open = !!raw.open;
    state.groups = Array.isArray(raw.groups) ? [raw.groups[0] || null, raw.groups[1] || null] : [null, null];
    state.breakShot = !!raw.breakShot;
    state.ballInHand = !!raw.ballInHand;
    state.winner = (raw.winner === 0 || raw.winner === 1) ? raw.winner : null;
    state.scores = Array.isArray(raw.scores) ? [Math.max(0, +raw.scores[0] || 0), Math.max(0, +raw.scores[1] || 0)] : [0, 0];
    state.shots = Math.max(0, Math.floor(+raw.shots) || 0);
    state.visitPockets = Math.max(0, Math.floor(+raw.visitPockets) || 0);
    state.message = typeof raw.message === 'string' ? raw.message : state.message;
    state.rackNumber = Math.max(1, Math.floor(+raw.rackNumber) || 1);
    state.foulCounts = Array.isArray(raw.foulCounts)
      ? [Math.max(0, Math.floor(+raw.foulCounts[0]) || 0), Math.max(0, Math.floor(+raw.foulCounts[1]) || 0)] : [0, 0];
    state.foulWarning = (raw.foulWarning === 0 || raw.foulWarning === 1) ? raw.foulWarning : null;
    state.balls = raw.balls.filter(function (b) { return b && isFinite(+b.n) && isFinite(+b.x) && isFinite(+b.y); })
      .map(function (rb) {
        var b = makeBall(Math.floor(+rb.n), clamp(+rb.x, 0, W), clamp(+rb.y, 0, H));
        b.active = !!rb.active; b.omegaLive = true;
        if (rb.q && isFinite(+rb.q.w)) b.q = qNorm({ w: +rb.q.w, x: +rb.q.x || 0, y: +rb.q.y || 0, z: +rb.q.z || 0 });
        return b;
      });
    if (!cueBall(state.balls)) return null;
    return state;
  }

  /* ---------- save / economy ---------- */
  function defaultSave() {
    return {
      v: 2, coins: 250, club: null, cue: 'house', chalk: 'basic', theme: 'classic', venue: 'bar',
      owned: { cue: ['house'], chalk: ['basic'], theme: ['classic'], venue: ['bar'] },
      beaten: [], medals: [], muted: false, aimGuide: 2, difficulty: 1,
      stats: { played: 0, won: 0, pocketed: 0, breaks: 0, golden: 0, tourneys: 0, bestVisit: 0, coinsWon: 0 }
    };
  }
  function normalizeSave(raw) {
    var s = defaultSave();
    if (!raw || typeof raw !== 'object') return s;
    s.coins = Math.max(0, Math.floor(+raw.coins) || 0);
    ['cue', 'chalk', 'theme', 'venue'].forEach(function (k) {
      if (raw.owned && Array.isArray(raw.owned[k])) {
        s.owned[k] = raw.owned[k].filter(function (x) { return typeof x === 'string'; });
        if (!s.owned[k].length) s.owned[k] = defaultSave().owned[k];
      }
      if (typeof raw[k] === 'string' && s.owned[k].indexOf(raw[k]) >= 0) s[k] = raw[k];
    });
    if (Array.isArray(raw.beaten)) s.beaten = raw.beaten.filter(function (x) { return typeof x === 'string'; });
    if (Array.isArray(raw.medals)) s.medals = raw.medals.filter(function (x) { return typeof x === 'string'; });
    s.muted = !!raw.muted;
    /* WK-04 club world state rides inside the same save (world.js sanitizes it) */
    s.club = (raw.club && typeof raw.club === 'object' && !Array.isArray(raw.club)) ? raw.club : null;
    if (raw.v && +raw.v > 2) s.v = Math.floor(+raw.v);
    s.aimGuide = clamp(Math.round(+raw.aimGuide == null || isNaN(+raw.aimGuide) ? 2 : +raw.aimGuide), 0, 2);
    s.difficulty = clamp(Math.round(isNaN(+raw.difficulty) ? 1 : +raw.difficulty), 0, 2);
    if (raw.stats && typeof raw.stats === 'object') Object.keys(s.stats).forEach(function (k) { s.stats[k] = Math.max(0, Math.floor(+raw.stats[k]) || 0); });
    return s;
  }
  function findItem(list, id) { return list.filter(function (x) { return x.id === id; })[0] || null; }
  /* kind: cue|chalk|theme|venue ; catalogs from data.js */
  function buyItem(save, kind, id, catalogs) {
    var list = { cue: catalogs.CUES, chalk: catalogs.CHALKS, theme: catalogs.THEMES, venue: catalogs.VENUES }[kind];
    var item = list && findItem(list, id);
    if (!item) return { ok: false, why: 'unknown-item' };
    if (save.owned[kind].indexOf(id) >= 0) { save[kind] = id; return { ok: true, equipped: true, spent: 0 }; }
    if (save.coins < item.price) return { ok: false, why: 'not-enough-coins', need: item.price - save.coins };
    save.coins -= item.price; save.owned[kind].push(id); save[kind] = id;
    return { ok: true, spent: item.price };
  }
  function canChallenge(save, rivalIdx, rivals) {
    if (rivalIdx === 0) return true;
    return save.beaten.indexOf(rivals[rivalIdx - 1].id) >= 0 || save.beaten.indexOf(rivals[rivalIdx].id) >= 0;
  }
  function awardMedal(save, id) {
    if (save.medals.indexOf(id) >= 0) return false;
    save.medals.push(id); return true;
  }

  var api = {
    W: W, H: H, R: R, POCKETS: POCKETS, FRICTION: FRICTION, SLIDE_DECEL: SLIDE_DECEL, ROLL_DECEL: ROLL_DECEL,
    BALL_REST: BALL_REST, CUSH_REST: CUSH_REST, MU_BALL: MU_BALL, MU_CUSH: MU_CUSH, RULESETS: RULESETS,
    pocketJaws: pocketJaws, slipVelocity: slipVelocity, serializeMatch: serializeMatch, restoreMatch: restoreMatch,
    clamp: clamp, dist: dist, groupOf: groupOf, makeBall: makeBall, cueBall: cueBall,
    objectBalls: objectBalls, rackBalls: rackBalls, newMatch: newMatch, loadTrick: loadTrick,
    legalTargets: legalTargets, lowestBall: lowestBall, clearedGroup: clearedGroup, isOnEight: isOnEight,
    beginShot: beginShot, stepSim: stepSim, simulateShot: simulateShot, evaluateShot: evaluateShot,
    rerackStraight: rerackStraight, validPlacement: validPlacement, respotBall: respotBall, respotCue: respotCue,
    chooseAiShot: chooseAiShot, aiBallInHandSpot: aiBallInHandSpot, segClear: segClear,
    defaultSave: defaultSave, normalizeSave: normalizeSave, buyItem: buyItem, canChallenge: canChallenge, awardMedal: awardMedal,
    qMul: qMul, qNorm: qNorm, qFromAxisAngle: qFromAxisAngle, qRotateVec: qRotateVec,
    advanceBallRotation: advanceBallRotation, projectBallFeature: projectBallFeature, initialOrientation: initialOrientation
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PoolEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
