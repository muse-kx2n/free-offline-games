/* Nightline Express — longitudinal train simulation (pure, node-testable).
   Fixed timestep, SI units. Model per ChatGPT handoff §4:
   a = traction(throttle,speed) - brake - grade - rolling - aero, jerk-smoothed. */
(function (root) {
  "use strict";
  var G = 9.81, DT = 1 / 60;
  var KPH = 3.6;

  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }

  function segmentAt(route, m) {
    for (var i = 0; i < route.segments.length; i++) {
      var s = route.segments[i];
      if (m >= s.fromM && m < s.toM) return s;
    }
    return route.segments[route.segments.length - 1];
  }
  function limitAt(route, m) { return segmentAt(route, m).speedLimitKph; }
  function gradeAt(route, m) { return segmentAt(route, m).gradePercent / 100; }

  /* Traction: full cap at low speed, power-limited falloff above ~45 km/h. */
  function tractionAccel(train, throttle, v) {
    if (throttle <= 0) return 0;
    var cap = train.tractionCap * Math.min(1, 20 / Math.max(20, v)); // 72 km/h knee
    /* Mass matters: cap is quoted at the 345 t reference consist. */
    var massFactor = clamp(345000 / (train.massKg || 345000), 0.45, 1.9);
    return Math.min(0.85, throttle * cap * Math.sqrt(massFactor));
  }
  function brakeDecel(train, brake, emergency, adhesion) {
    var target = emergency ? train.emergencyBrake : train.serviceBrake;
    var massFactor = clamp(Math.sqrt(345000 / (train.massKg || 345000)), 0.72, 1.12);
    return clamp(brake, 0, 1) * target * adhesion * massFactor;
  }
  /* Analytic stopping distance at constant decel (for tests / braking curve). */
  function stoppingDistance(v, decel) { return decel > 0 ? (v * v) / (2 * decel) : Infinity; }
  /* Highest speed now that still allows reaching targetV at distance d. */
  function brakingCurveSpeed(d, targetV, decel) {
    if (d <= 0) return targetV;
    return Math.sqrt(targetV * targetV + 2 * decel * d);
  }

  function createState(route, opts) {
    opts = opts || {};
    var state = {
      route: route,
      adhesion: opts.adhesion != null ? opts.adhesion : route.environment.adhesion,
      pos: 0, v: 0, a: 0, t: 0,
      throttle: 0, brake: 1, emergency: false, // held at platform, doors open
      doorsOpen: true, doorSide: null, lights: false, reverser: 1,
      requiredStops: opts.requiredStops || null, comfortBonus: opts.comfortBonus || 0,
      passengers: opts.passengers || 0,
      stationIdx: 0,            // station we are at / next to serve (0 = origin)
      phase: "at-station",      // at-station | running | dwelling | finished
      dwellLeft: 0,
      signalState: {},          // id -> {passed, authorised}
      violations: [],           // {type, atM, detail}
      stops: [],                // {station, errorM, grade, arrivedAt}
      comfort: { jerkEvents: 0, harshBrake: 0, samples: 0, comfortSum: 0 },
      overspeedSeconds: 0, emergencyUses: 0,
      hornEvents: {}, lightsOk: null,
      dispatch: [],             // messages for UI
      finished: false, spad: false,
      slip: 0, slipping: false, slide: false, slipSeconds: 0, slideSeconds: 0,
      trainLength: opts.trainLength || route.train.lengthM || 145,
      protectionBraking: false, protectionInterventions: 0,
      recovery: { active: false, type: null, phase: "none", signalId: null,
        blockIndex: null, restrictedKph: 25, restrictedUntilPos: null, startedAt: null },
      interlocking: null,
      ai: opts.aiTrain ? { pos: opts.aiTrain.pos, v: opts.aiTrain.v || 0,
        dir: opts.aiTrain.dir || -1, length: opts.aiTrain.length || 180,
        state: opts.aiTrain.state || "approaching", loopAt: opts.aiTrain.loopAt || 3560,
        clearing: false, tailClear: (opts.aiTrain.state || "approaching") === "in-loop",
        clearedAt: null } : null
    };
    initInterlocking(state);
    return state;
  }

  function nextSignal(state) {
    var sigs = state.route.signals;
    for (var i = 0; i < sigs.length; i++) {
      if (sigs[i].atM > state.pos + 0.5 && !state.signalState[sigs[i].id]) return sigs[i];
      if (sigs[i].atM > state.pos + 0.5 && state.signalState[sigs[i].id] &&
          !state.signalState[sigs[i].id].passed) return sigs[i];
    }
    return null;
  }
  /* ---------- NE-02 interlocking ----------
     Exclusive per-block authority tokens. Occupancy is the whole train
     interval (front..tail), never just the cab: a block stays occupied
     and its token stays held until the holder's TAIL clears it. A token
     can be held by exactly one train; grants into an occupied or
     other-held block are refused and counted as prevented conflicts. */
  function blockBoundaries(route) {
    var pts = [0];
    route.signals.forEach(function (sg) { if (!sg.buffer) pts.push(sg.atM); });
    pts.push(route.lengthMetres);
    return pts;
  }
  function trainInterval(state, trainId) {
    if (trainId === "player")
      return { front: state.pos, rear: state.pos - state.trainLength,
               lo: state.pos - state.trainLength, hi: state.pos, dir: 1 };
    if (trainId === "ai" && state.ai && state.ai.state !== "in-loop" && state.ai.state !== "gone")
      /* AI runs westbound: front is the low end, tail trails east. */
      return { front: state.ai.pos, rear: state.ai.pos + state.ai.length,
               lo: state.ai.pos, hi: state.ai.pos + state.ai.length, dir: -1 };
    return null;
  }
  function overlaps(iv, from, to) { return !!iv && iv.hi > from && iv.lo < to; }
  function initInterlocking(state) {
    var pts = blockBoundaries(state.route);
    state.interlocking = { nextToken: 1, denials: 0, conflictsPrevented: 0, blocks: [] };
    for (var i = 0; i < pts.length - 1; i++)
      state.interlocking.blocks.push({ index: i, fromM: pts[i], toM: pts[i + 1],
        authorityTrainId: null, authorityToken: null, grantedAt: null, via: null,
        occupiedBy: [], occupiedByPlayer: false, occupiedByAI: false, occupied: false });
    syncOccupancy(state);
    /* Initial authorities: each train holds the block(s) it physically
       occupies; the player also gets the next block if the starter is
       not failed and nobody else holds/occupies it. */
    ["ai", "player"].forEach(function (id) {
      state.interlocking.blocks.forEach(function (b) {
        if (b.occupiedBy.indexOf(id) >= 0) grantAuthority(state, id, b.index, "initial");
      });
    });
    grantAhead(state);
    syncOccupancy(state);
  }
  function syncOccupancy(state) {
    if (!state.interlocking) return;
    var p = trainInterval(state, "player"), a = trainInterval(state, "ai");
    state.interlocking.blocks.forEach(function (b) {
      b.occupiedByPlayer = overlaps(p, b.fromM, b.toM);
      b.occupiedByAI = overlaps(a, b.fromM, b.toM);
      b.occupiedBy = [];
      if (b.occupiedByPlayer) b.occupiedBy.push("player");
      if (b.occupiedByAI) b.occupiedBy.push("ai");
      b.occupied = b.occupiedBy.length > 0;
    });
  }
  function grantAuthority(state, trainId, blockIndex, via) {
    var b = state.interlocking.blocks[blockIndex];
    if (!b) return { ok: false, reason: "No such block" };
    if (b.authorityTrainId === trainId)
      return { ok: true, token: b.authorityToken, block: b, idempotent: true };
    syncOccupancy(state);
    var otherOccupies = b.occupiedBy.some(function (id) { return id !== trainId; });
    if (b.authorityTrainId || otherOccupies) {
      state.interlocking.denials++; state.interlocking.conflictsPrevented++;
      return { ok: false, block: b,
        reason: "Block " + b.fromM + "–" + b.toM + " m is " +
          (b.authorityTrainId ? "held by " + b.authorityTrainId : "occupied") };
    }
    b.authorityTrainId = trainId;
    b.authorityToken = "AUTH-" + (state.interlocking.nextToken++);
    b.grantedAt = state.t; b.via = via || "signal";
    return { ok: true, token: b.authorityToken, block: b };
  }
  /* Public token request (dispatch / tests). Same exclusivity rules. */
  function requestBlockAuthority(state, trainId, blockIndex, via) {
    return grantAuthority(state, trainId, blockIndex, via || "dispatch");
  }
  function tailClearsBlock(state, trainId, b) {
    var iv = trainInterval(state, trainId);
    if (!iv) return true; /* in loop / gone: clear of the main line */
    return iv.dir > 0 ? iv.rear >= b.toM : iv.rear <= b.fromM;
  }
  /* Release only on tail clearance (or when fully clear of the main
     line). A front crossing the boundary never frees the block. */
  function releaseAuthority(state, trainId, blockIndex, force) {
    var b = state.interlocking.blocks[blockIndex];
    if (!b || b.authorityTrainId !== trainId) return false;
    if (!force && !tailClearsBlock(state, trainId, b)) return false;
    b.authorityTrainId = null; b.authorityToken = null; b.grantedAt = null; b.via = null;
    return true;
  }
  function signalGoverningBlock(state, blockIndex) {
    var b = state.interlocking.blocks[blockIndex];
    if (!b) return null;
    for (var i = 0; i < state.route.signals.length; i++)
      if (!state.route.signals[i].buffer && Math.abs(state.route.signals[i].atM - b.fromM) < 1)
        return state.route.signals[i];
    return null;
  }
  /* Grant the player the next block ahead (one-block lookahead) unless
     its signal is failed-and-unauthorised or another train holds it.
     Grant the departing AI its next westbound block the same way. */
  function grantAhead(state) {
    if (!state.interlocking) return;
    var bs = state.interlocking.blocks, i, b;
    /* player: current block (cab end) + one-block lookahead */
    if (!(state.recovery && state.recovery.active && state.recovery.phase !== "restricted")) {
      var current = -1;
      for (i = 0; i < bs.length; i++) if (bs[i].toM > state.pos) { current = i; break; }
      [current, current + 1].forEach(function (idx) {
        if (idx < 0 || idx >= bs.length) return;
        b = bs[idx];
        var sig = signalGoverningBlock(state, idx);
        var failedUnauth = sig && sig.failed &&
          !(state.signalState[sig.id] && state.signalState[sig.id].authorised);
        if (!failedUnauth && !b.authorityTrainId && !b.occupiedByAI)
          grantAuthority(state, "player", idx, "signal");
      });
    }
    if (state.ai && state.ai.state === "departing") {
      for (i = bs.length - 1; i >= 0; i--) {
        b = bs[i];
        if (b.fromM >= state.ai.pos + state.ai.length) continue;
        if (b.toM <= state.ai.pos && !b.authorityTrainId && !b.occupiedByPlayer)
          grantAuthority(state, "ai", i, "signal");
        break;
      }
    }
  }
  function updateInterlocking(state) {
    if (!state.interlocking) initInterlocking(state);
    syncOccupancy(state);
    /* Tail-clear releases. */
    state.interlocking.blocks.forEach(function (b) {
      if (b.authorityTrainId && tailClearsBlock(state, b.authorityTrainId, b) &&
          b.occupiedBy.indexOf(b.authorityTrainId) < 0)
        releaseAuthority(state, b.authorityTrainId, b.index);
    });
    grantAhead(state);
    syncOccupancy(state);
  }
  function blocks(state) {
    updateInterlocking(state);
    return state.interlocking.blocks.map(function (b) {
      return { index: b.index, fromM: b.fromM, toM: b.toM,
        occupiedByPlayer: b.occupiedByPlayer, occupiedByAI: b.occupiedByAI,
        occupied: b.occupied, occupiedBy: b.occupiedBy.slice(),
        authorityTrainId: b.authorityTrainId, authorityToken: b.authorityToken, via: b.via };
    });
  }
  function blockAfterSignal(state, sig) {
    var bs = blocks(state);
    for (var i = 0; i < bs.length; i++) if (bs[i].fromM >= sig.atM - 1) return bs[i];
    return null;
  }
  function validateInterlocking(state) {
    updateInterlocking(state);
    var doubleOccupied = [], unauthorised = [], tokens = {}, duplicateTokens = [];
    state.interlocking.blocks.forEach(function (b) {
      if (b.occupiedBy.length > 1) doubleOccupied.push(b.index);
      b.occupiedBy.forEach(function (id) {
        if (b.authorityTrainId !== id) unauthorised.push({ block: b.index, trainId: id });
      });
      if (b.authorityToken) {
        if (tokens[b.authorityToken]) duplicateTokens.push(b.authorityToken);
        tokens[b.authorityToken] = b.index;
      }
    });
    return { ok: doubleOccupied.length === 0 && duplicateTokens.length === 0,
      doubleOccupied: doubleOccupied, duplicateTokens: duplicateTokens,
      unauthorisedOccupancy: unauthorised,
      denials: state.interlocking.denials,
      conflictsPrevented: state.interlocking.conflictsPrevented };
  }
  function aiConflict(state) {
    return !!(state.ai && state.ai.state === "approaching");
  }
  function effectiveAspect(state, sig) {
    var st = state.signalState[sig.id];
    if (sig.buffer) return sig.aspect;
    var blk = blockAfterSignal(state, sig);
    /* Another train holding/occupying the block ahead forces stop,
       failed signal or not — authority is exclusive. */
    if (blk && (blk.occupiedByAI || blk.authorityTrainId === "ai")) return "stop";
    if (sig.failed && st && st.authorised && blk && blk.authorityTrainId === "player")
      return "restricted";
    if (sig.failed) return "stop";
    return sig.aspect;
  }
  function requiredStations(state) {
    var sts = state.route.stations.slice(1);
    if (state.requiredStops) sts = sts.filter(function (st) {
      return state.requiredStops.indexOf(st.id) >= 0; });
    return sts;
  }
  function nextStation(state) {
    var sts = requiredStations(state);
    for (var i = 0; i < sts.length; i++) if (!state.stops.some(function (s) { return s.station === sts[i].id; })) return sts[i];
    return null;
  }
  /* Next speed restriction ahead (limit drop, approach signal, stop signal, station). */
  function nextRestriction(state) {
    var route = state.route, best = null;
    function consider(atM, kph, label) {
      var d = atM - state.pos;
      if (d > -5 && (!best || d < best.distanceM)) best = { atM: atM, kph: kph, label: label, distanceM: Math.max(0, d) };
    }
    route.segments.forEach(function (s) {
      if (s.fromM > state.pos && s.speedLimitKph < limitAt(route, state.pos))
        consider(s.fromM, s.speedLimitKph, (s.tsr ? "TSR " : "Limit ") + s.speedLimitKph);
    });
    var sig = nextSignal(state);
    if (sig) {
      var asp = effectiveAspect(state, sig);
      if (asp === "stop") consider(sig.atM - 8, 0, "Signal " + sig.id + " STOP");
      else if (asp === "restricted") consider(sig.atM, 25, "Restricted 25");
      else if (sig.nextLimitKph) consider(sig.atM + 400, sig.nextLimitKph, sig.id + " ≤" + sig.nextLimitKph);
    }
    var st = nextStation(state);
    if (st) consider(st.atM, 0, st.name + " stop");
    return best;
  }

  function stopGrade(errorM) {
    var e = Math.abs(errorM);
    if (e <= 2) return { grade: "Perfect", points: 5 };
    if (e <= 5) return { grade: "Excellent", points: 4.5 };
    if (e <= 12) return { grade: "Good", points: 3.5 };
    if (e <= 25) return { grade: "Acceptable", points: 2.5 };
    if (e <= 45) return { grade: "Poor", points: 1 };
    return { grade: "Missed platform", points: 0 };
  }

  /* ---------- SPAD / emergency-stop recovery ----------
     Either event puts the train into recovery: traction inhibited and
     brakes applied until stopped, then the driver must report to
     dispatch (acknowledgeRecovery). Dispatch grants authority for the
     block(s) involved only if no other train holds/occupies them, and
     the train proceeds at restricted 25 km/h until its tail clears
     the incident block. No silent drive-away from a SPAD. */
  function startRecovery(state, type, signalId, blockIndex) {
    if (state.recovery.active && state.recovery.type === "spad") return;
    state.recovery = { active: true, type: type, phase: state.v > 0.01 ? "awaiting-stop" : "awaiting-ack",
      signalId: signalId || null, blockIndex: blockIndex != null ? blockIndex : null,
      restrictedKph: 25, restrictedUntilPos: null, startedAt: state.t, speedWarned: false };
  }
  function acknowledgeRecovery(state) {
    var r = state.recovery;
    if (!r.active) return { ok: false, reason: "No recovery in progress" };
    if (state.v > 0.01) return { ok: false, reason: "Bring the train to a stand first" };
    if (state.emergency) return { ok: false, reason: "Release the emergency brake, then report to dispatch" };
    updateInterlocking(state);
    /* Authority for every block the train physically occupies, plus the
       incident block, is required before moving again. */
    var need = state.interlocking.blocks.filter(function (b) { return b.occupiedByPlayer; })
      .map(function (b) { return b.index; });
    if (r.blockIndex != null && need.indexOf(r.blockIndex) < 0) need.push(r.blockIndex);
    for (var i = 0; i < need.length; i++) {
      var g = grantAuthority(state, "player", need[i], "recovery");
      if (!g.ok) return { ok: false, reason: "Dispatch cannot authorise recovery: " + g.reason +
        ". Wait for the section to clear." };
    }
    r.phase = "restricted";
    var blk = r.blockIndex != null ? state.interlocking.blocks[r.blockIndex] : null;
    r.restrictedUntilPos = blk ? blk.toM + state.trainLength : state.pos + 150;
    state.dispatch.push({ at: state.t, text: "Recovery authorised at restricted 25 km/h" });
    return { ok: true, restrictedKph: 25, type: r.type };
  }
  function updateRecovery(state) {
    var r = state.recovery;
    if (!r.active) return;
    if (r.phase === "awaiting-stop" && state.v <= 0.01) r.phase = "awaiting-ack";
    if (r.phase === "restricted") {
      if (state.v * KPH > 28 && !r.speedWarned) {
        r.speedWarned = true;
        state.violations.push({ type: "recovery-speed", atM: state.pos,
          detail: "Exceeded restricted speed during recovery" });
      }
      if (state.pos - state.trainLength >= (r.restrictedUntilPos || 0) - state.trainLength &&
          state.pos >= (r.restrictedUntilPos || 0)) {
        state.recovery = { active: false, type: null, phase: "complete", signalId: null,
          blockIndex: null, restrictedKph: 25, restrictedUntilPos: null, startedAt: r.startedAt };
      }
    }
  }

  /* One fixed step. input: {throttle 0..1, brake 0..1, emergency bool} */
  function step(state, input, dt) {
    dt = dt || DT;
    var route = state.route, train = route.train;
    updateInterlocking(state);
    state.reverser = input.reverser != null ? input.reverser : state.reverser;
    /* Door interlock + reverser: no traction with doors open or reverser not Forward. */
    state.throttle = (state.doorsOpen || state.reverser !== 1) ? 0 : clamp(input.throttle || 0, 0, 1);
    state.brake = clamp(input.brake != null ? input.brake : 0, 0, 1);
    if (input.emergency && !state.emergency && state.v > 0.5) {
      state.emergencyUses++;
      startRecovery(state, "emergency", null, null);
    }
    state.emergency = !!input.emergency;
    if (state.emergency) { state.brake = 1; state.throttle = 0; }
    /* Recovery: no traction and brakes held until stopped + dispatch ack. */
    if (state.recovery.active && state.recovery.phase !== "restricted") {
      state.throttle = 0;
      if (state.v > 0.01) state.brake = Math.max(state.brake, 0.9);
    }
    /* ATP conflict protection: if the next block is held/occupied by
       the opposing train, brake for its boundary in good time. The
       hard clamp after integration guarantees no double occupancy
       even if the driver ignores every signal. */
    state.protectionBraking = false;
    var conflictBlock = null;
    for (var ci = 0; ci < state.interlocking.blocks.length; ci++) {
      var cb = state.interlocking.blocks[ci];
      if (cb.fromM > state.pos) { conflictBlock = cb; break; }
    }
    if (conflictBlock && (conflictBlock.authorityTrainId === "ai" || conflictBlock.occupiedByAI)) {
      var distToConflict = conflictBlock.fromM - state.pos;
      var emergDecel = Math.max(0.2, train.emergencyBrake * state.adhesion * 0.85);
      if (state.v > 0.01 && distToConflict <= stoppingDistance(state.v, emergDecel) + 20) {
        state.protectionBraking = true;
        state.throttle = 0; state.brake = 1;
      }
    }

    var grade = gradeAt(route, state.pos);
    var rolling = state.v > 0 ? 0.008 : 0;
    var aero = 0.00012 * state.v * state.v;
    /* Wheel slip: traction demand beyond adhesion spins the wheels and
       effective pull collapses. Ease off (or sanders) to recover grip. */
    var demand = tractionAccel(train, state.throttle, state.v);
    var adhesionLimit = 0.72 * state.adhesion;
    state.slipping = demand > adhesionLimit + 0.01 && state.v < 28;
    if (state.slipping) {
      state.slip = Math.min(1, state.slip + dt * 2.2);
      state.slipSeconds += dt;
      demand = adhesionLimit * (1 - 0.38 * state.slip);
    } else state.slip = Math.max(0, state.slip - dt * 1.6);
    /* Brake slide: demanding more brake than adhesion allows lengthens stops. */
    var brakeDemand = brakeDecel(train, state.brake, state.emergency, state.adhesion);
    var brakeLimit = 0.92 * state.adhesion;
    state.slide = brakeDemand > brakeLimit + 0.01 && state.v > 2;
    if (state.slide) state.slideSeconds += dt;
    var brakeEff = Math.min(brakeDemand, brakeLimit * (state.slide ? 0.88 : 1));
    var target = demand - brakeEff - G * grade - rolling - aero;
    if (state.v === 0 && target < 0) target = 0; // brakes/grade hold the train, no roll-back
    /* Jerk smoothing: acceleration slews at ≤0.6 m/s³ (emergency faster). */
    var maxJerk = state.emergency ? 1.6 : 0.6;
    var da = clamp(target - state.a, -maxJerk * dt, maxJerk * dt);
    var jerk = dt > 0 ? Math.abs(da / dt) : 0;
    state.a += da;
    var vNext = Math.max(0, state.v + state.a * dt);
    if (vNext === 0 && state.a < 0) state.a = 0;
    var prevPos = state.pos;
    state.pos += (state.v + vNext) / 2 * dt;
    state.v = vNext;
    state.t += dt;
    /* ATP hard clamp: never enter a block held/occupied by the AI. */
    if (conflictBlock && (conflictBlock.authorityTrainId === "ai" || conflictBlock.occupiedByAI) &&
        prevPos < conflictBlock.fromM && state.pos >= conflictBlock.fromM) {
      state.pos = conflictBlock.fromM - 1;
      if (state.v > 0) {
        state.protectionInterventions++;
        state.violations.push({ type: "protection-intervention", atM: conflictBlock.fromM,
          detail: "ATP stopped the train before an occupied block" });
        startRecovery(state, "protection", null, conflictBlock.index);
      }
      state.v = 0; state.a = 0;
    }

    /* Controlled opposing AI train: approaches the Meridian passing loop,
       occupies the junction block (forcing MJ2 red), then clears into the
       loop. Once the player is past the junction it departs the other way. */
    if (state.ai) {
      var ai = state.ai;
      if (ai.state === "approaching") {
        /* Clear point is where the TAIL passes the loop fouling point,
           not where the cab reaches it. Until then the junction block
           stays occupied and AI-held. */
        var clearFront = ai.loopAt - ai.length;
        var distToClear = ai.pos - clearFront;
        var targetV = distToClear > 500 ? 11 : Math.max(1.2, distToClear / 55);
        ai.v += clamp(targetV - ai.v, -0.35 * dt, 0.25 * dt);
        ai.pos -= ai.v * dt;
        ai.clearing = ai.pos <= ai.loopAt;
        if (ai.pos <= clearFront) {
          ai.pos = clearFront; ai.v = 0; ai.state = "in-loop";
          ai.tailClear = true; ai.clearedAt = state.t;
        }
      } else if (ai.state === "in-loop" && state.pos - state.trainLength > 4050) {
        /* Depart only once the player's tail has cleared the junction
           and dispatch can grant the AI the junction token. */
        var junction = state.interlocking.blocks.filter(function (b) {
          return b.fromM === 3300; })[0];
        if (junction && !junction.authorityTrainId && !junction.occupiedByPlayer &&
            grantAuthority(state, "ai", junction.index, "dispatch").ok)
          ai.state = "departing";
      } else if (ai.state === "departing") {
        /* Westbound block entry needs the token for the next block;
           hold at the boundary if the player holds/occupies it. */
        var nextWest = null;
        for (var wi = state.interlocking.blocks.length - 1; wi >= 0; wi--) {
          if (state.interlocking.blocks[wi].toM <= ai.pos) {
            nextWest = state.interlocking.blocks[wi]; break;
          }
        }
        var canEnter = !nextWest || nextWest.authorityTrainId === "ai" ||
          (!nextWest.authorityTrainId && !nextWest.occupiedByPlayer &&
           grantAuthority(state, "ai", nextWest.index, "signal").ok);
        if (canEnter) {
          ai.v = Math.min(14, ai.v + 0.3 * dt);
          ai.pos -= ai.v * dt;
          if (nextWest && ai.pos < nextWest.toM && nextWest.authorityTrainId !== "ai") {
            ai.pos = nextWest.toM; ai.v = 0; /* hard clamp, no double occupancy */
          }
        } else ai.v = Math.max(0, ai.v - 0.5 * dt);
        if (ai.pos < 600) ai.state = "gone";
      }
      updateInterlocking(state);
    }

    /* Comfort sampling while moving. */
    if (state.v > 1) {
      state.comfort.samples++;
      var c = 1;
      if (Math.abs(state.a) > 0.25) c -= Math.min(0.5, (Math.abs(state.a) - 0.25) * 1.2);
      if (jerk > 0.35) { c -= 0.3; state.comfort.jerkEvents++; }
      if (state.emergency) { c -= 0.5; state.comfort.harshBrake++; }
      state.comfort.comfortSum += Math.max(0, c);
    }

    /* Overspeed vs posted limit (+3 km/h tolerance). */
    var kph = state.v * KPH, limit = limitAt(route, state.pos);
    if (kph > limit + 3 && state.phase === "running") state.overspeedSeconds += dt;

    /* Signal passing checks. */
    route.signals.forEach(function (sig) {
      if (prevPos < sig.atM && state.pos >= sig.atM) {
        var st = state.signalState[sig.id] || (state.signalState[sig.id] = {});
        var asp = effectiveAspect(state, sig);
        st.passed = true; st.passedAtKph = kph;
        if (asp === "stop" && !sig.buffer) {
          state.spad = true;
          state.violations.push({ type: "spad", atM: sig.atM, detail: "Passed signal " + sig.id + " at danger" });
          var spadBlock = blockAfterSignal(state, sig);
          startRecovery(state, "spad", sig.id, spadBlock ? spadBlock.index : null);
        }
        if (asp === "restricted" && kph > 28)
          state.violations.push({ type: "restricted-speed", atM: sig.atM, detail: "Restricted authority exceeded (" + Math.round(kph) + " km/h)" });
        if ((asp === "approach" && kph > 75) || (asp === "caution" && kph > 55))
          state.violations.push({ type: "signal-approach", atM: sig.atM, detail: sig.id + " approached too fast (" + Math.round(kph) + " km/h)" });
      }
    });

    /* Buffer stop / end of line. */
    if (state.pos >= route.lengthMetres - 60) {
      state.pos = Math.min(state.pos, route.lengthMetres - 60);
      if (state.v > 0) { state.v = 0; state.a = 0; }
    }
    updateInterlocking(state);
    updateRecovery(state);
    return state;
  }

  /* Advance with accumulator: identical physics at any render FPS. */
  function advance(state, input, frameSeconds) {
    state._acc = (state._acc || 0) + Math.min(frameSeconds, 0.25);
    var n = 0;
    while (state._acc >= DT) { step(state, input, DT); state._acc -= DT; n++; }
    return n;
  }

  /* Door release: only stopped, at a required station, correct side. */
  function releaseDoors(state, side) {
    if (state.v > 0.01) return { ok: false, reason: "Train is moving" };
    var st = nextStation(state);
    var origin = state.route.stations[0];
    var atOrigin = state.stops.length === 0 && Math.abs(state.pos - origin.atM) <= 45;
    var target = atOrigin ? origin : st;
    if (!target || Math.abs(state.pos - target.atM) > 45)
      return { ok: false, reason: "Not at a platform" };
    if (side !== target.doorSide)
      return { ok: false, reason: "Wrong side — platform is on the " + target.doorSide, wrongSide: true };
    state.doorsOpen = true; state.doorSide = side;
    return { ok: true, station: target };
  }
  function closeDoors(state) {
    if (state.v > 0.01) return { ok: false, reason: "Train is moving" };
    state.doorsOpen = false; state.doorSide = null;
    return { ok: true };
  }

  /* Failed-signal authority: stopped before it + dispatch grants restricted pass. */
  function requestAuthority(state) {
    var sig = nextSignal(state);
    if (!sig || !sig.failed) return { ok: false, reason: "No failed signal ahead" };
    if (state.v > 0.01) return { ok: false, reason: "Stop before " + sig.id + " first" };
    if (sig.atM - state.pos > 120) return { ok: false, reason: "Draw up closer to " + sig.id };
    var blkA = blockAfterSignal(state, sig);
    if (blkA && (blkA.occupiedByAI || blkA.authorityTrainId === "ai"))
      return { ok: false, reason: "Section occupied — opposing train is clearing into the Meridian loop. Wait for dispatch." };
    var grant = blkA ? grantAuthority(state, "player", blkA.index, "dispatch:" + sig.id)
                     : { ok: true, token: null };
    if (!grant.ok) return { ok: false, reason: "Dispatch cannot grant authority: " + grant.reason };
    var st = state.signalState[sig.id] || (state.signalState[sig.id] = {});
    st.authorised = true; st.authorityToken = grant.token;
    return { ok: true, signal: sig, restrictedKph: 25, token: grant.token };
  }

  /* Score per handoff: safety 40, speed 20, stops 15, timetable 15, comfort 10. */
  function score(state) {
    var safety = state.spad ? 0 : 40;
    state.violations.forEach(function (v) {
      safety -= v.type === "spad" ? 40 : v.type === "protection-intervention" ? 15 :
        (v.type === "restricted-speed" || v.type === "recovery-speed") ? 10 :
        (v.type === "horn" || v.type === "lights") ? 3 : 6;
    });
    if (state.emergencyUses > 1) safety -= Math.min(8, (state.emergencyUses - 1) * 4);
    safety = Math.max(0, safety);
    var speed = Math.max(0, 20 - state.overspeedSeconds * 0.8);
    var stopPts = 0, maxStop = 0;
    requiredStations(state).forEach(function (st) {
      maxStop += 5;
      var rec = state.stops.filter(function (s) { return s.station === st.id; })[0];
      if (rec) stopPts += rec.points;
    });
    var stops = maxStop ? (stopPts / maxStop) * 15 : 15;
    var late = state.t - state.route.timetable.arrivalTargetSeconds;
    var timetable = late <= 0 ? 15 : Math.max(0, 15 - late / 12);
    var comfort = state.comfort.samples
      ? (state.comfort.comfortSum / state.comfort.samples) * 10 : 10;
    if (state.comfortBonus) comfort += (10 - comfort) * state.comfortBonus;
    var total = Math.round(safety + speed + stops + timetable + comfort);
    var grade = state.spad ? "D" : total >= 90 ? "A" : total >= 80 ? "B" : total >= 65 ? "C" : "D";
    var medal = grade === "A" ? "gold" : grade === "B" ? "silver" : grade === "C" ? "bronze" : null;
    var credits = 30 + Math.round(total / 5) + (grade === "A" ? 10 : grade === "B" ? 5 : 0);
    return { total: total, grade: grade, medal: medal, credits: credits,
             parts: { safety: Math.round(safety), speed: Math.round(speed),
                      stops: Math.round(stops), timetable: Math.round(timetable),
                      comfort: Math.round(comfort) },
             lateSeconds: Math.round(late) };
  }

  var api = { DT: DT, KPH: KPH, clamp: clamp, segmentAt: segmentAt, limitAt: limitAt,
              gradeAt: gradeAt, tractionAccel: tractionAccel, brakeDecel: brakeDecel,
              stoppingDistance: stoppingDistance, brakingCurveSpeed: brakingCurveSpeed,
              createState: createState, nextSignal: nextSignal, effectiveAspect: effectiveAspect,
              nextStation: nextStation, requiredStations: requiredStations, nextRestriction: nextRestriction, stopGrade: stopGrade,
              step: step, advance: advance, releaseDoors: releaseDoors, closeDoors: closeDoors,
              requestAuthority: requestAuthority, score: score, blocks: blocks,
              blockAfterSignal: blockAfterSignal, aiConflict: aiConflict,
              trainInterval: trainInterval, requestBlockAuthority: requestBlockAuthority,
              releaseAuthority: releaseAuthority, validateInterlocking: validateInterlocking,
              updateInterlocking: updateInterlocking, acknowledgeRecovery: acknowledgeRecovery };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.NightlineSim = api;
})(typeof window !== "undefined" ? window : this);
