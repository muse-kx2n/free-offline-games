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
    return {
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
      slip: 0, slipping: false, slide: false, slipSeconds: 0,
      ai: opts.aiTrain ? { pos: opts.aiTrain.pos, v: opts.aiTrain.v || 0,
        dir: opts.aiTrain.dir || -1, length: opts.aiTrain.length || 180,
        state: opts.aiTrain.state || "approaching", loopAt: opts.aiTrain.loopAt || 3560,
        clearedAt: null } : null
    };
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
  /* Block sections between signals; occupancy drives real signal logic. */
  function blockBoundaries(route) {
    var pts = [0];
    route.signals.forEach(function (sg) { if (!sg.buffer) pts.push(sg.atM); });
    pts.push(route.lengthMetres);
    return pts;
  }
  function blocks(state) {
    var pts = blockBoundaries(state.route), out = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var from = pts[i], to = pts[i + 1];
      var player = state.pos >= from && state.pos < to;
      var ai = !!(state.ai && state.ai.state !== "in-loop" && state.ai.state !== "gone" &&
        state.ai.pos >= from - state.ai.length && state.ai.pos < to);
      out.push({ index: i, fromM: from, toM: to, occupiedByPlayer: player,
        occupiedByAI: ai, occupied: player || ai });
    }
    return out;
  }
  function blockAfterSignal(state, sig) {
    var bs = blocks(state);
    for (var i = 0; i < bs.length; i++) if (bs[i].fromM >= sig.atM - 1) return bs[i];
    return null;
  }
  function aiConflict(state) {
    return !!(state.ai && state.ai.state === "approaching");
  }
  function effectiveAspect(state, sig) {
    var st = state.signalState[sig.id];
    if (sig.failed && st && st.authorised) return "restricted";
    if (sig.buffer) return sig.aspect;
    /* Occupied block ahead forces stop — signals are logic, not decoration. */
    var blk = blockAfterSignal(state, sig);
    if (blk && blk.occupiedByAI) return "stop";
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

  /* One fixed step. input: {throttle 0..1, brake 0..1, emergency bool} */
  function step(state, input, dt) {
    dt = dt || DT;
    var route = state.route, train = route.train;
    state.reverser = input.reverser != null ? input.reverser : state.reverser;
    /* Door interlock + reverser: no traction with doors open or reverser not Forward. */
    state.throttle = (state.doorsOpen || state.reverser !== 1) ? 0 : clamp(input.throttle || 0, 0, 1);
    state.brake = clamp(input.brake != null ? input.brake : 0, 0, 1);
    if (input.emergency && !state.emergency && state.v > 0.5) state.emergencyUses++;
    state.emergency = !!input.emergency;
    if (state.emergency) { state.brake = 1; state.throttle = 0; }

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

    /* Controlled opposing AI train: approaches the Meridian passing loop,
       occupies the junction block (forcing MJ2 red), then clears into the
       loop. Once the player is past the junction it departs the other way. */
    if (state.ai) {
      var ai = state.ai;
      if (ai.state === "approaching") {
        var distToLoop = ai.pos - ai.loopAt;
        var targetV = distToLoop > 500 ? 11 : Math.max(1.2, distToLoop / 55);
        ai.v += clamp(targetV - ai.v, -0.35 * dt, 0.25 * dt);
        ai.pos -= ai.v * dt;
        if (ai.pos <= ai.loopAt) { ai.pos = ai.loopAt; ai.v = 0; ai.state = "in-loop"; ai.clearedAt = state.t; }
      } else if (ai.state === "in-loop" && state.pos > 4050) {
        ai.state = "departing";
      } else if (ai.state === "departing") {
        ai.v = Math.min(14, ai.v + 0.3 * dt);
        ai.pos -= ai.v * dt;
        if (ai.pos < 600) ai.state = "gone";
      }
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
    if (blkA && blkA.occupiedByAI) return { ok: false, reason: "Section occupied — opposing train is clearing into the Meridian loop. Wait for dispatch." };
    var st = state.signalState[sig.id] || (state.signalState[sig.id] = {});
    st.authorised = true;
    return { ok: true, signal: sig, restrictedKph: 25 };
  }

  /* Score per handoff: safety 40, speed 20, stops 15, timetable 15, comfort 10. */
  function score(state) {
    var safety = state.spad ? 0 : 40;
    state.violations.forEach(function (v) {
      safety -= v.type === "spad" ? 40 : v.type === "restricted-speed" ? 10 : (v.type === "horn" || v.type === "lights") ? 3 : 6;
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
              blockAfterSignal: blockAfterSignal, aiConflict: aiConflict };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.NightlineSim = api;
})(typeof window !== "undefined" ? window : this);
