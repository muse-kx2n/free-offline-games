/* Lanternwatch engine — pure simulation logic, no DOM. UMD for node tests.
   Coordinate convention (single source of truth, QA §6):
   bearing degrees 0=north(up) clockwise; chart x east, y south;
   lighthouse at (0,0). bearingOf(x,y) and posAt(bearing,dist) are inverses. */
(function (global) {
  "use strict";

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function normDeg(d) { d = d % 360; return d < 0 ? d + 360 : d; }
  function angleDiff(a, b) { var d = Math.abs(normDeg(a) - normDeg(b)); return d > 180 ? 360 - d : d; }
  function bearingOf(x, y) { return normDeg(Math.atan2(x, -y) * 180 / Math.PI); }
  function posAt(bearing, dist) {
    var r = bearing * Math.PI / 180;
    return { x: Math.sin(r) * dist, y: -Math.cos(r) * dist };
  }
  /* Deterministic seeded RNG (mulberry32) for Free/Daily Watch. */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedFromString(str) {
    var h = 2166136261;
    for (var i = 0; i < String(str).length; i++) { h ^= String(str).charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /* Focus 0 = wide flood (reveals sea, weak guidance, cool),
     1 = narrow beam (fast guidance, tight tolerance, hot, thirsty).
     This is the information-vs-energy core tension. */
  function beamStats(focus, lensPolish) {
    focus = clamp(focus, 0, 1);
    return {
      halfAngleDeg: 26 - 19 * focus,                 // 26° → 7°
      toleranceDeg: (16 - 9 * focus) + (lensPolish ? 3 : 0), // 16° → 7°
      guideRate: 0.55 + 0.85 * focus,                // hold-seconds per second
      revealDist: 1.08 - 0.18 * focus,
      oilPerSec: 0.22 + 0.38 * focus,
      heatPerSec: -8 + 15 * focus                    // wide cools, narrow heats
    };
  }

  function defaultSave() {
    return { v: 1, salvage: 40, unlockedNight: 1, completed: {}, upgrades: {},
             cosmetics: [], equippedPaint: null, equippedDial: null,
             settings: { sound: true, volume: 0.8, reducedMotion: false, sensitivity: 1 },
             tutorialSeen: false, bestFree: 0, plays: 0 };
  }
  function migrateSave(raw) {
    var d = defaultSave();
    if (!raw || typeof raw !== "object") return d;
    for (var k in d) if (raw[k] !== undefined) d[k] = raw[k];
    if (typeof d.salvage !== "number" || d.salvage < 0) d.salvage = 40;
    if (!d.settings || typeof d.settings !== "object") d.settings = defaultSave().settings;
    d.v = 1;
    return d;
  }

  function createRun(night, save, opts) {
    opts = opts || {};
    var up = (save && save.upgrades) || {};
    var oil = night.resources.oil + (up.reserve1 ? 15 : 0) + (up.reserve2 ? 15 : 0);
    return {
      night: night, mode: opts.mode || "story", seed: opts.seed || 0,
      t: 0, over: false, won: false,
      beam: { bearing: 0, targetBearing: 0, focus: 0.35, lens: "gold", on: true },
      oil: oil, oilMax: oil, heat: 0, overheated: false,
      crew: 100, lensCondition: 100,
      repairActions: night.resources.repairActions + (up.workshop ? 1 : 0),
      bellCooldown: 0, attention: 0,
      ships: [], spawned: {}, boat: null,
      score: 0, safe: 0, rescued: 0, repelled: 0, wrecked: 0, missed: 0,
      falseResponses: 0, events: [], teachQueue: []
    };
  }

  function spawnShip(run, enc) {
    var p = posAt(enc.bearing, enc.dist);
    /* Heading: roughly toward the harbour channel SW of the light,
       offset so unguided ships drift toward danger, not the island. */
    var harbour = { x: -0.55, y: 0.75 };
    var dx = harbour.x - p.x, dy = harbour.y - p.y, len = Math.hypot(dx, dy) || 1;
    var ship = {
      id: enc.id, type: enc.type, name: enc.name, lens: enc.lens,
      distress: !!enc.distress, dark: !!enc.dark, rockRisk: !!enc.rockRisk,
      x: p.x, y: p.y, vx: dx / len * enc.speed, vy: dy / len * enc.speed,
      speed: enc.speed, hold: enc.hold, holdProgress: 0,
      deadline: enc.deadline, age: 0, reward: enc.reward,
      state: enc.distress ? "distress" : "approaching", // approaching|guided|distress|rescuing|safe|wrecked|repelled|gone
      warned: false, marked: false, revealed: false, radio: enc.radio, teach: enc.teach
    };
    if (enc.distress) { ship.vx *= 0.15; ship.vy *= 0.15; }
    if (enc.dark) { /* heads for the lighthouse itself */ ship.vx = -p.x / enc.dist * enc.speed; ship.vy = -p.y / enc.dist * enc.speed; }
    run.ships.push(ship);
    run.events.push({ type: "spawn", ship: ship });
    if (enc.teach) run.teachQueue.push(enc.teach);
    if (enc.radio) run.events.push({ type: "radio", text: enc.radio, ship: ship });
    return ship;
  }

  function shipBearing(ship) { return bearingOf(ship.x, ship.y); }
  function shipDist(ship) { return Math.hypot(ship.x, ship.y); }

  function isRevealed(run, ship, visibility) {
    var d = shipDist(ship);
    if (d <= visibility) return true;
    var bs = beamStats(run.beam.focus, false);
    return run.beam.on && !run.overheated && run.oil > 0 &&
      angleDiff(run.beam.bearing, shipBearing(ship)) <= bs.halfAngleDeg && d <= bs.revealDist;
  }

  function ringBell(run) {
    if (run.bellCooldown > 0 || run.crew < 10 || run.over) return { ok: false, reason: run.bellCooldown > 0 ? "cooldown" : "crew" };
    run.bellCooldown = 6; run.crew -= 12; run.attention += 1;
    var affected = [];
    run.ships.forEach(function (s) {
      if (s.state !== "approaching" && s.state !== "distress") return;
      var d = shipDist(s);
      if (s.dark && d <= 0.62) {
        s.state = "repelled"; run.repelled++; run.safe++; run.score += s.reward;
        s.vx = s.x / (d || 1) * 0.09; s.vy = s.y / (d || 1) * 0.09;
        affected.push(s); run.events.push({ type: "repelled", ship: s });
      } else if (s.rockRisk && !s.warned && d <= 0.95) {
        s.warned = true; affected.push(s);
        /* warned ship checks its drift: slows, buys time */
        s.vx *= 0.45; s.vy *= 0.45; s.deadline += 18;
        run.events.push({ type: "warned", ship: s });
      }
    });
    run.events.push({ type: "bell", affected: affected });
    if (!affected.length) run.falseResponses++;
    return { ok: true, affected: affected };
  }

  function launchBoat(run) {
    if (run.boat || run.crew < 20 || run.over) return { ok: false, reason: run.boat ? "away" : "crew" };
    var target = null;
    run.ships.forEach(function (s) {
      if (s.state === "distress" && s.marked && !target) target = s;
    });
    if (!target) return { ok: false, reason: "no-marked-distress" };
    run.crew -= 20;
    run.boat = { x: 0.06, y: 0.10, target: target, phase: "out", speed: 0.11 };
    target.state = "rescuing";
    run.events.push({ type: "boat-launch", ship: target });
    return { ok: true, target: target };
  }

  function repair(run) {
    if (run.repairActions <= 0 || run.crew < 10 || run.over) return { ok: false };
    run.repairActions--; run.crew -= 10;
    run.heat = Math.max(0, run.heat - 55);
    run.lensCondition = Math.min(100, run.lensCondition + 45);
    if (run.overheated && run.heat < 40) run.overheated = false;
    run.events.push({ type: "repair" });
    return { ok: true };
  }

  function step(run, dt, save) {
    if (run.over) return run;
    dt = clamp(dt, 0, 0.1);
    run.t += dt;
    var up = (save && save.upgrades) || {};
    var bs = beamStats(run.beam.focus, !!up.lens1);

    /* Beam slew with inertia (servo upgrade = faster, less lag) */
    var slew = (up.servo1 ? 150 : 105) * ((save && save.settings && save.settings.sensitivity) || 1);
    var diff = ((run.beam.targetBearing - run.beam.bearing + 540) % 360) - 180;
    run.beam.bearing = normDeg(run.beam.bearing + clamp(diff, -slew * dt, slew * dt));

    /* Lamp resources */
    var lampLit = run.beam.on && !run.overheated && run.oil > 0;
    if (lampLit) {
      run.oil = Math.max(0, run.oil - bs.oilPerSec * dt);
      run.heat = clamp(run.heat + bs.heatPerSec * dt, 0, 100);
      if (run.heat >= 100) { run.overheated = true; run.events.push({ type: "overheat" }); }
    } else {
      run.heat = clamp(run.heat - 11 * dt, 0, 100);
      if (run.overheated && run.heat <= 40) { run.overheated = false; run.events.push({ type: "cooled" }); }
    }
    run.crew = clamp(run.crew + (up.crew1 ? 2.6 : 1.3) * dt, 0, 100);
    run.bellCooldown = Math.max(0, run.bellCooldown - dt);

    /* Spawns */
    run.night.encounters.forEach(function (enc) {
      if (!run.spawned[enc.id] && run.t >= enc.at) { run.spawned[enc.id] = true; spawnShip(run, enc); }
    });

    /* Visibility shrinks as haze builds over the night */
    var visibility = run.night.weather.visibility - Math.min(0.22, run.t / 900) + (up.lens1 ? 0.06 : 0);

    run.ships.forEach(function (s) {
      if (s.state === "safe" || s.state === "wrecked" || s.state === "gone") return;
      s.age += dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.revealed = isRevealed(run, s, visibility);
      var d = shipDist(s), brg = shipBearing(s);
      var inBeam = lampLit && angleDiff(run.beam.bearing, brg) <= bs.toleranceDeg && d <= bs.revealDist;

      if (s.state === "repelled") { if (d > 1.15) s.state = "gone"; return; }

      if (s.dark) {
        if (inBeam) { /* light draws it in: it quickens toward the tower */
          s.vx = -s.x / (d || 1) * s.speed * 1.9; s.vy = -s.y / (d || 1) * s.speed * 1.9;
          run.lensCondition = Math.max(0, run.lensCondition - 2.2 * dt);
          if (!s._beamWarned) { s._beamWarned = true; run.events.push({ type: "dark-drawn", ship: s }); }
        } else {
          s.vx = -s.x / (d || 1) * s.speed; s.vy = -s.y / (d || 1) * s.speed;
        }
        if (d <= 0.16) { /* reaches the rocks below the light */
          s.state = "wrecked"; run.wrecked++; run.score -= 120;
          run.events.push({ type: "dark-arrived", ship: s });
        } else if (s.age > s.deadline + 25) {
          s.state = "gone"; run.missed++;
          run.events.push({ type: "dark-faded", ship: s });
        }
        return;
      }

      if (s.state === "guided") {
        /* steers for harbour, speeds up, leaves the chart safe */
        var hx = -0.62 - s.x, hy = 0.85 - s.y, hl = Math.hypot(hx, hy) || 1;
        s.vx = hx / hl * 0.055; s.vy = hy / hl * 0.055;
        if (hl < 0.10 || d > 1.18) { s.state = "safe"; run.events.push({ type: "safe", ship: s }); }
        return;
      }

      if (s.state === "approaching" || s.state === "distress") {
        if (inBeam && run.beam.lens === s.lens) {
          s.holdProgress = Math.min(s.hold, s.holdProgress + bs.guideRate * dt);
          s.guiding = true;
          if (s.holdProgress >= s.hold) {
            if (s.distress) {
              if (!s.marked) { s.marked = true; run.score += 60; run.events.push({ type: "marked", ship: s }); }
            } else {
              s.state = "guided"; run.safe++; run.score += s.reward;
              run.events.push({ type: "guided", ship: s });
            }
          }
        } else {
          s.guiding = false;
          if (!s.marked) s.holdProgress = Math.max(0, s.holdProgress - 0.35 * dt);
          if (inBeam && run.beam.lens !== s.lens && !s._lensWarned) {
            s._lensWarned = true; run.events.push({ type: "wrong-lens", ship: s });
          }
        }
        /* Rock strike: unguided rock-risk ship closing on the island */
        if (s.rockRisk && !s.warned && d <= 0.30) {
          s.state = "wrecked"; run.wrecked++; run.score -= 120;
          run.events.push({ type: "wrecked", ship: s, why: "rocks" });
          return;
        }
        if (s.age > s.deadline && s.state !== "rescuing") {
          s.state = "wrecked"; run.wrecked++; run.missed++; run.score -= 80;
          run.events.push({ type: "wrecked", ship: s, why: s.distress ? "distress-timeout" : "missed-window" });
        }
      }
    });

    /* Rescue boat */
    if (run.boat) {
      var b = run.boat, tgt = b.phase === "out" ? b.target : { x: 0.06, y: 0.10 };
      var dx = tgt.x - b.x, dy = tgt.y - b.y, dist = Math.hypot(dx, dy);
      if (dist < 0.045) {
        if (b.phase === "out") {
          b.phase = "back";
          b.target.state = "gone"; run.rescued++; run.safe++; run.score += b.target.reward;
          run.events.push({ type: "rescued", ship: b.target });
        } else {
          run.boat = null; run.crew = clamp(run.crew + 8, 0, 100);
          run.events.push({ type: "boat-home" });
        }
      } else {
        b.x += dx / dist * b.speed * dt; b.y += dy / dist * b.speed * dt;
      }
    }

    /* Night end: every encounter spawned and resolved */
    var allSpawned = run.night.encounters.every(function (e) { return run.spawned[e.id]; });
    var active = run.ships.some(function (s) {
      return ["approaching", "distress", "rescuing"].indexOf(s.state) >= 0; /* guided ships already counted safe */
    });
    if (allSpawned && !active && !run.boat) finish(run);
    if (run.wrecked >= 3 && !run.over) finish(run); /* fail-forward: night ends, salvage consolation */
    return run;
  }

  function finish(run) {
    if (run.over) return run;
    run.over = true;
    var total = run.night.encounters.length;
    run.won = run.safe >= Math.ceil(total * 0.6) && run.wrecked < 3;
    if (run.won) run.score += Math.round(run.oil * 1.2) + Math.round(run.crew * 0.4);
    run.score = Math.max(0, Math.round(run.score));
    var th = run.night.medalThresholds;
    run.medal = !run.won ? null : run.score >= th.gold ? "gold" : run.score >= th.silver ? "silver" : run.score >= th.bronze ? "bronze" : "bronze";
    run.stars = run.medal === "gold" ? 3 : run.medal === "silver" ? 2 : run.medal === "bronze" ? 1 : 0;
    run.salvageEarned = run.won
      ? run.night.salvageBase + run.stars * 8 + Math.round(run.oil / 5)
      : 8 + run.safe * 4; /* consolation: never zero, never farmable-rich */
    run.events.push({ type: "finish", won: run.won, score: run.score, medal: run.medal });
    return run;
  }

  /* Seeded Free/Daily Watch: generated encounters, always viable windows. */
  function generatedNight(seed, count) {
    var r = rng(seed), types = [
      { type: "cargo", lens: "gold" }, { type: "fishing", lens: "teal" },
      { type: "cargo", lens: "gold" }, { type: "sloop", lens: "crimson", distress: true },
      { type: "fishing", lens: "teal" }, { type: "dark", lens: null, dark: true }
    ];
    var names = ["Alder", "Petrel", "Wren", "Brine", "Kestrel", "Marrow", "Sable", "Tern", "Osprey", "Gannet"];
    var enc = [];
    for (var i = 0; i < (count || 8); i++) {
      var t = types[Math.floor(r() * types.length)];
      enc.push({
        id: "gen-" + i, at: 2 + i * 30, type: t.type,
        name: t.dark ? "The Dark Vessel" : (t.type === "cargo" ? "SS " : t.type === "fishing" ? "FV " : "SY ") + names[Math.floor(r() * names.length)],
        lens: t.lens, distress: !!t.distress, dark: !!t.dark, rockRisk: !t.dark && r() < 0.3,
        bearing: (function(){ var b=Math.floor(r()*360); return (b>195&&b<240)?(b+70)%360:b; })(), /* keep clear of harbour */ dist: 0.92 + r() * 0.06,
        speed: 0.020 + r() * 0.008, hold: t.dark ? 0 : 2.6 + r() * 1.0,
        deadline: 52, reward: t.dark ? 200 : t.distress ? 220 : 160,
        radio: null, teach: null
      });
    }
    return { id: "free-watch", title: "Free Watch", briefing: "An unscripted watch on Blackwater Reach.",
      weather: { preset: "haze", visibility: 0.58, windKph: 14 },
      resources: { oil: 115, repairActions: 1 },
      medalThresholds: { bronze: 500, silver: 850, gold: 1150 }, salvageBase: 26, encounters: enc,
      debriefWin: "The Reach sleeps. The logbook closes on a quiet page.",
      debriefLose: "A rough watch. The lamp still burns — try again." };
  }

  function trainingNight() {
    return { id: "training", title: "Beam Calibration", briefing: "One friendly ship, unlimited patience.",
      weather: { preset: "clear", visibility: 0.85, windKph: 6 },
      resources: { oil: 999, repairActions: 3 },
      medalThresholds: { bronze: 100, silver: 150, gold: 200 }, salvageBase: 5,
      encounters: [{ id: "train-01", at: 1, type: "cargo", name: "SS Tutor", lens: "gold",
        bearing: 60, dist: 0.9, speed: 0.012, hold: 2.4, deadline: 240, reward: 150,
        radio: "Tutor: “Aim the beam at us and hold it there, keeper.”",
        teach: "Drag to aim. Wide focus reveals, narrow focus guides fast but heats the lamp. Hold the gold beam on the Tutor." }],
      debriefWin: "Calibration complete. The beam answers your hand now.",
      debriefLose: "Calibration incomplete — run it again." };
  }

  function buyItem(save, item, kind) {
    if (!item || save.salvage < item.cost) return { ok: false, reason: "salvage" };
    if (kind === "upgrade") {
      if (save.upgrades[item.id]) return { ok: false, reason: "owned" };
      if (item.requires && !save.upgrades[item.requires]) return { ok: false, reason: "requires" };
      save.salvage -= item.cost; save.upgrades[item.id] = true;
    } else {
      if (save.cosmetics.indexOf(item.id) >= 0) return { ok: false, reason: "owned" };
      save.salvage -= item.cost; save.cosmetics.push(item.id);
    }
    return { ok: true, salvage: save.salvage };
  }

  function validateNight(night) {
    var errs = [];
    if (!night || !Array.isArray(night.encounters) || !night.encounters.length) errs.push("no encounters");
    (night.encounters || []).forEach(function (e) {
      if (e.deadline < 30) errs.push(e.id + ": deadline too tight");
      if (!e.dark && !(e.hold > 0)) errs.push(e.id + ": no hold");
      if (e.dist < 0.5 || e.dist > 1.05) errs.push(e.id + ": spawn dist");
      /* viable window: ship must not reach island before deadline at speed */
      if (e.speed * e.deadline < 0.3) errs.push(e.id + ": barely moves");
    });
    return errs;
  }

  global.LanternEngine = {
    clamp: clamp, normDeg: normDeg, angleDiff: angleDiff, bearingOf: bearingOf, posAt: posAt,
    rng: rng, seedFromString: seedFromString, beamStats: beamStats,
    defaultSave: defaultSave, migrateSave: migrateSave, createRun: createRun,
    step: step, finish: finish, ringBell: ringBell, launchBoat: launchBoat, repair: repair,
    generatedNight: generatedNight, trainingNight: trainingNight, buyItem: buyItem,
    validateNight: validateNight, shipBearing: shipBearing, shipDist: shipDist, isRevealed: isRevealed
  };
  if (typeof module !== "undefined" && module.exports) module.exports = global.LanternEngine;
})(typeof window !== "undefined" ? window : globalThis);
