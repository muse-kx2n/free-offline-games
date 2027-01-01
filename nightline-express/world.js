/* Nightline Express — Railway World logic (pure, node-testable).
   Assignments, locomotives, crew, ledger economy, save v2 + migration.
   Physics/rules stay in sim.js; route content in route.js. Marker: railway-world-1 */
(function (root) {
  "use strict";
  var MARKER = "railway-world-1";
  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var LOCOS = [
    { id: "meridian-mk1", name: "Meridian Mk I + 5 coaches", cost: 0, unlockAfter: 0,
      massKg: 345000, lengthM: 145, maxSpeedKph: 120, tractionCap: 0.55, serviceBrake: 0.70, emergencyBrake: 0.95,
      desc: "The faithful night-mail set. Balanced in every way." },
    { id: "coastmere-dmu", name: "Coastmere DMU (3-car)", cost: 450, unlockAfter: 2,
      massKg: 168000, lengthM: 75, maxSpeedKph: 120, tractionCap: 0.72, serviceBrake: 0.82, emergencyBrake: 1.05,
      desc: "Light and eager. Stops on a sixpence, sips fuel." },
    { id: "class66-freight", name: "Class 66 + freight rake", cost: 800, unlockAfter: 5,
      massKg: 620000, lengthM: 260, maxSpeedKph: 100, tractionCap: 0.42, serviceBrake: 0.58, emergencyBrake: 0.80,
      desc: "620 tonnes of momentum. Brake early. Then brake earlier." },
    { id: "midnight-express", name: "Midnight Express set", cost: 1600, unlockAfter: 8,
      massKg: 310000, lengthM: 150, maxSpeedKph: 140, tractionCap: 0.68, serviceBrake: 0.88, emergencyBrake: 1.10,
      desc: "Brass, ink-blue and very fast brakes. The flagship." }
  ];

  /* stops: required station ids (origin northgate always departure).
     signalMode: failed-mj2 | clear | failed-s14 | failed-both
     time: night | dawn | day | dusk */
  var ASSIGNMENTS = [
    { id: "a01-night-mail", n: 1, title: "The Harbour Night Mail", kind: "mail", pay: 90,
      stops: ["pineglass", "junction", "coastmere"], weather: "Light rain", adhesion: 0.85, rain: 0.6,
      time: "night", signalMode: "failed-mj2", targetSeconds: 480, massFactor: 1, dwell: 8,
      brief: "The classic: rain, wet-leaf TSR, faulty MJ2, three stops to Coastmere." },
    { id: "a02-dawn-local", n: 2, title: "Dawn Local", kind: "passenger", pay: 80,
      stops: ["pineglass", "junction", "coastmere"], weather: "Clear dawn", adhesion: 1.0, rain: 0,
      time: "dawn", signalMode: "clear", targetSeconds: 460, massFactor: 0.92, dwell: 8,
      brief: "First light, dry rails, all signals green. Learn what grip feels like." },
    { id: "a03-pineglass-express", n: 3, title: "Pineglass Express", kind: "passenger", pay: 95,
      stops: ["junction", "coastmere"], weather: "Clear night", adhesion: 0.97, rain: 0.1,
      time: "night", signalMode: "clear", targetSeconds: 420, massFactor: 0.95, dwell: 7,
      brief: "Non-stop through Pineglass. Fast, but the junction still bites at 40." },
    { id: "a04-harbour-freight", n: 4, title: "Harbour Freight", kind: "freight", pay: 130,
      stops: ["junction", "coastmere"], weather: "Light rain", adhesion: 0.85, rain: 0.5,
      time: "night", signalMode: "failed-mj2", targetSeconds: 560, massFactor: 1.55, dwell: 12,
      brief: "Heavy wagons for the harbour. Long braking distances, long dwell at the junction." },
    { id: "a05-storm-coast", n: 5, title: "Storm Coast", kind: "passenger", pay: 140,
      stops: ["pineglass", "junction", "coastmere"], weather: "Storm", adhesion: 0.72, rain: 1,
      time: "night", signalMode: "failed-mj2", targetSeconds: 540, massFactor: 1, dwell: 9,
      brief: "72% adhesion and driving rain. The braking curve is your best friend." },
    { id: "a06-school-run", n: 6, title: "The School Run", kind: "passenger", pay: 85,
      stops: ["pineglass", "junction", "coastmere"], weather: "Bright morning", adhesion: 1.0, rain: 0,
      time: "day", signalMode: "clear", targetSeconds: 500, massFactor: 0.9, dwell: 11,
      brief: "Daylight, a hundred schoolkids, comfort scored double in spirit. Gentle lever work." },
    { id: "a07-rescue", n: 7, title: "Rescue at Meridian", kind: "rescue", pay: 160,
      stops: ["junction", "coastmere"], weather: "Light rain", adhesion: 0.85, rain: 0.6,
      time: "dusk", signalMode: "failed-both", targetSeconds: 520, massFactor: 0.85, dwell: 14,
      brief: "A failed unit strands passengers at Meridian Junction. Two failed signals. Bring them home." },
    { id: "a08-fish-special", n: 8, title: "Fish Special", kind: "freight", pay: 150,
      stops: ["coastmere"], weather: "Clear night", adhesion: 0.95, rain: 0,
      time: "night", signalMode: "clear", targetSeconds: 400, massFactor: 1.25, dwell: 8,
      brief: "Perishable harbour fish, non-stop to Coastmere. Speed matters, signals still rule." },
    { id: "a09-fog-bank", n: 9, title: "Fog Bank", kind: "passenger", pay: 150,
      stops: ["pineglass", "junction", "coastmere"], weather: "Coastal fog", adhesion: 0.8, rain: 0.25, fog: 1,
      time: "night", signalMode: "failed-mj2", targetSeconds: 560, massFactor: 1, dwell: 9,
      brief: "Visibility collapses after the tunnel. Drive the instruments, trust the curve." },
    { id: "a10-royal-mail", n: 10, title: "Royal Mail Special", kind: "mail", pay: 180,
      stops: ["pineglass", "coastmere"], weather: "Clear night", adhesion: 0.97, rain: 0,
      time: "night", signalMode: "failed-s14", targetSeconds: 440, massFactor: 0.95, dwell: 7,
      brief: "Prestige mail, tight timetable — and tonight S14 is the faulty one." },
    { id: "a11-last-train", n: 11, title: "Last Train Home", kind: "passenger", pay: 170,
      stops: ["pineglass", "junction", "coastmere"], weather: "Storm", adhesion: 0.74, rain: 0.9,
      time: "night", signalMode: "failed-both", targetSeconds: 580, massFactor: 1.05, dwell: 10,
      brief: "New Year's Eve, storm rising, both junction signals failed. Everyone gets home." },
    { id: "a12-midnight-express", n: 12, title: "The Midnight Express", kind: "express", pay: 260,
      stops: ["junction", "coastmere"], weather: "Clear night", adhesion: 1.0, rain: 0,
      time: "night", signalMode: "clear", targetSeconds: 390, massFactor: 0.9, dwell: 6,
      brief: "The flagship run. Dry rails, green signals, one stop, no excuses. Grade A or nothing." }
  ];

  var CREW = [
    { id: "conductor", name: "Conductor (Mara)", hire: 120, wage: 8,
      desc: "Dwell 25% faster, passengers calmer (+comfort). Wage 8/run." },
    { id: "shunter", name: "Shunter (Old Tom)", hire: 90, wage: 6,
      desc: "Preps the set properly: 25% less wear per run. Wage 6/run." },
    { id: "mechanic", name: "Mechanic (Priya)", hire: 180, wage: 10,
      desc: "Repairs 30% cheaper, +4 condition after every run. Wage 10/run." }
  ];

  var UPGRADES = [
    { id: "traction-motors", name: "Traction motors Mk II", cost: 300, kind: "upgrade",
      desc: "+12% traction. Physics, not magic — mass still matters." },
    { id: "brake-pads", name: "Composite brake pads", cost: 300, kind: "upgrade",
      desc: "+10% service brake force." },
    { id: "sanders", name: "Rail sanders", cost: 260, kind: "upgrade",
      desc: "+6% adhesion in rain and storm (capped at 100%)." },
    { id: "cab-comfort", name: "Cab comfort pack", cost: 180, kind: "upgrade",
      desc: "Smoother ride: comfort score +15% of the gap." },
    { id: "headlight", name: "LED headlight array", cost: 160, kind: "upgrade",
      desc: "Cuts fog and night glare. Signals read earlier." },
    { id: "heritage-timetable", name: "Heritage timetable contract", cost: 500, kind: "upgrade",
      desc: "Assignment pay ×1.25. Prices only — never physics, never score." },
    { id: "crew-room", name: "Depot crew room", cost: 350, kind: "building",
      desc: "Crew wages −20%. A warm room and a kettle change everything." },
    { id: "workshop", name: "Depot workshop", cost: 450, kind: "building",
      desc: "Repairs −25% (stacks with Priya, capped −45%)." },
    { id: "signal-box", name: "Signal box upgrade", cost: 280, kind: "building",
      desc: "Braking-curve assist always on, even if settings say off." },
    { id: "canopy", name: "Northgate canopy", cost: 220, kind: "building",
      desc: "Dry passengers are happy passengers: +6 credits per passenger stop." }
  ];

  var RANKS = [
    { after: 0, name: "Trainee Driver" }, { after: 2, name: "Secondman" },
    { after: 4, name: "Qualified Driver" }, { after: 7, name: "Route Specialist" },
    { after: 10, name: "Senior Driver" }, { after: 12, name: "Master of the Nightline" }
  ];
  function rankFor(distinctDone) {
    var r = RANKS[0];
    RANKS.forEach(function (x) { if (distinctDone >= x.after) r = x; });
    return r.name;
  }

  /* ---------- save v2 ---------- */
  function blankSave() {
    return { v: 2, marker: MARKER, credits: 120, bestScore: 0, bestGrade: null,
      completed: 0, runs: 0, livery: "meridian-green", owned: ["meridian-green"],
      loco: "meridian-mk1", ownedLocos: ["meridian-mk1"],
      assignment: "a01-night-mail", done: {}, best: {},
      crew: {}, crewActive: {}, upgrades: [],
      condition: 100, fuel: 100, inspected: false,
      ledger: [], settings: { sound: true, assist: true, reducedMotion: false, lefty: false,
        sfxVol: 0.9, ambVol: 0.7, haptics: true, camera: "cab" } };
  }
  function migrateSave(raw) {
    var b = blankSave();
    if (!raw || typeof raw !== "object") return b;
    var s = clone(raw);
    if (s.v === 1) { /* v1: credits/best/completed/runs/livery/owned/settings survive */
      b.credits = typeof s.credits === "number" ? s.credits + 60 : b.credits; /* depot starter grant */
      b.bestScore = s.bestScore || 0; b.bestGrade = s.bestGrade || null;
      b.completed = s.completed || 0; b.runs = s.runs || 0;
      if (s.livery) b.livery = s.livery;
      if (Array.isArray(s.owned) && s.owned.length) b.owned = s.owned;
      if (s.settings) for (var k in b.settings) if (s.settings[k] !== undefined) b.settings[k] = s.settings[k];
      if (b.completed > 0) b.done["a01-night-mail"] = true; /* they drove the mail */
      return b;
    }
    for (var key in b) if (s[key] === undefined) s[key] = b[key];
    if (!s.settings) s.settings = b.settings;
    for (var j in b.settings) if (s.settings[j] === undefined) s.settings[j] = b.settings[j];
    s.v = 2; s.marker = MARKER;
    s.credits = Math.max(0, Math.round(s.credits || 0));
    s.condition = clamp(s.condition, 0, 100); s.fuel = clamp(s.fuel, 0, 100);
    return s;
  }
  function parseSave(text) {
    if (!text) return null;
    try { var o = JSON.parse(text); return (o && typeof o === "object") ? migrateSave(o) : null; }
    catch (e) { return null; }
  }

  /* ---------- ledger economy: every credit move has a reason ---------- */
  function ledgerPush(save, delta, reason) {
    delta = Math.round(delta);
    if (!delta) return 0;
    save.ledger = save.ledger || [];
    save.ledger.push({ delta: delta, reason: reason, balance: save.credits });
    if (save.ledger.length > 80) save.ledger.splice(0, save.ledger.length - 80);
    return delta;
  }
  function earn(save, amount, reason) {
    amount = Math.max(0, Math.round(amount));
    save.credits += amount; ledgerPush(save, amount, reason); return amount;
  }
  /* Spend never takes balance below zero; returns amount actually paid. */
  function spend(save, amount, reason) {
    amount = Math.max(0, Math.round(amount));
    var paid = Math.min(save.credits, amount);
    save.credits -= paid; ledgerPush(save, -paid, reason);
    return paid;
  }
  function buy(save, cost, reason) {
    if (save.credits < cost) return false;
    spend(save, cost, reason); return true;
  }

  function has(save, id) { return (save.upgrades || []).indexOf(id) >= 0; }
  function distinctDone(save) { return Object.keys(save.done || {}).length; }
  function assignmentUnlocked(save, a) {
    if (a.n === 1) return true;
    var prev = ASSIGNMENTS[a.n - 2];
    return !!(save.done && save.done[prev.id]);
  }
  function locoById(id) { return LOCOS.filter(function (l) { return l.id === id; })[0] || LOCOS[0]; }
  function assignmentById(id) {
    return ASSIGNMENTS.filter(function (a) { return a.id === id; })[0] || ASSIGNMENTS[0];
  }

  /* Effective train for an assignment: loco + upgrades + condition + mass.
     Condition <70 saps traction (a tired loco), never brakes (safety). */
  function effectiveTrain(save, assignment) {
    var loco = locoById(save.loco), t = clone(loco);
    t.massKg = Math.round(loco.massKg * (assignment ? assignment.massFactor : 1));
    if (has(save, "traction-motors")) t.tractionCap *= 1.12;
    if (has(save, "brake-pads")) { t.serviceBrake *= 1.10; t.emergencyBrake *= 1.05; }
    if (save.condition < 70) t.tractionCap *= 0.82 + 0.18 * (save.condition / 70);
    t.name = loco.name;
    return t;
  }
  function effectiveAdhesion(save, assignment) {
    var a = assignment ? assignment.adhesion : 0.85;
    if (has(save, "sanders")) a = Math.min(1, a + 0.06);
    return a;
  }

  /* Build the route clone an assignment actually drives. */
  function buildRoute(baseRoute, save, assignment) {
    var route = clone(baseRoute);
    route.train = effectiveTrain(save, assignment);
    route.title = assignment.title;
    route.service = "2N" + (40 + assignment.n) + " · Northgate → Coastmere · " + assignment.kind.toUpperCase();
    route.environment = { timeOfDay: assignment.time, weather: assignment.weather,
      adhesion: effectiveAdhesion(save, assignment), visibilityM: assignment.fog ? 420 : 1400, fog: assignment.fog || 0 };
    route.timetable = { departAtSeconds: 0, arrivalTargetSeconds: assignment.targetSeconds,
      stops: assignment.stops.map(function (id, i) {
        return { station: id, atSeconds: Math.round(assignment.targetSeconds * (i + 1) / assignment.stops.length) };
      }) };
    route.signals.forEach(function (sig) {
      sig.failed = false;
      if (sig.id === "MJ2" && (assignment.signalMode === "failed-mj2" || assignment.signalMode === "failed-both")) {
        sig.aspect = "stop"; sig.failed = true;
      } else if (sig.id === "MJ2") sig.aspect = "caution";
      if (sig.id === "S14" && (assignment.signalMode === "failed-s14" || assignment.signalMode === "failed-both")) {
        sig.aspect = "stop"; sig.failed = true;
      }
    });
    /* Distant signals must warn of a failed home signal: a clear distant
       at line speed 420 m from a red home signal is not brakeable. */
    route.signals.forEach(function (sig) {
      if (sig.id === "S12" && (assignment.signalMode === "failed-s14" || assignment.signalMode === "failed-both")) {
        sig.aspect = "caution"; sig.nextLimitKph = 40;
      }
      if (sig.id === "S18" && (assignment.signalMode === "failed-mj2" || assignment.signalMode === "failed-both")) {
        sig.aspect = "caution"; sig.nextLimitKph = 40;
      }
    });
    route.notices = [assignment.brief,
      "Weather: " + assignment.weather + " — adhesion " + Math.round(route.environment.adhesion * 100) + "%.",
      "Temporary speed restriction 30 km/h, 2.48–2.96 km (wet leaves). Junction 40 km/h.",
      assignment.signalMode === "clear" ? "All signals reported working tonight."
        : "Failed signal(s) reported — stop, call dispatch, pass at restricted 25 km/h."];
    return route;
  }

  /* Wear + fuel for a run. Deterministic from what actually happened.
     NE-02: meaningful sink — a hard-driven run visibly eats condition
     and fuel, and the accrual below prices both at depot rates. */
  function runWear(save, assignment, result) {
    var wear = 6 + assignment.massFactor * 3 + (result.emergencyUses || 0) * 4 +
      Math.min(6, (result.overspeedSeconds || 0) / 10) + (result.spad ? 6 : 0) +
      Math.min(4, (result.slipSeconds || 0) / 8) + Math.min(4, (result.slideSeconds || 0) / 6) +
      (result.protectionInterventions || 0) * 3;
    if (save.crewActive && save.crewActive.shunter) wear *= 0.75;
    var fuel = 20 + assignment.massFactor * 12 + (result.lateSeconds < 0 ? 3 : 0) +
      Math.min(5, (result.overspeedSeconds || 0) / 20);
    if (save.loco === "coastmere-dmu") fuel *= 0.65;
    return { wear: Math.round(wear * 10) / 10, fuel: Math.round(fuel) };
  }
  /* Fines: rule-breaking costs money, not just score. Ledger-reasoned,
     capped by balance at settle time (no debt, no negative balance). */
  var FINES = { "spad": 45, "protection-intervention": 30, "restricted-speed": 15,
    "recovery-speed": 15, "signal-approach": 12, "missed-stop": 10,
    "horn": 5, "lights": 5 };
  function fineForResult(result) {
    var total = 0, detail = [];
    (result.violations || []).forEach(function (v) {
      var f = FINES[v.type] || 0;
      if (f) { total += f; detail.push({ type: v.type, amount: f }); }
    });
    if (!result.violations && result.spad) { total += FINES.spad; detail.push({ type: "spad", amount: FINES.spad }); }
    var emerg = Math.max(0, (result.emergencyUses || 0) - 1) * 8;
    if (emerg) { total += emerg; detail.push({ type: "emergency-overuse", amount: emerg }); }
    var over = Math.min(20, Math.floor(result.overspeedSeconds || 0));
    if (over) { total += over; detail.push({ type: "overspeed", amount: over }); }
    return { total: total, detail: detail };
  }
  /* Depot unit prices, shared by accrual + repair/refuel so the sink
     is priced consistently. */
  var REPAIR_PER_POINT = 2.2, FUEL_PER_POINT = 0.8;

  /* Settle a finished assignment through the ledger. Pure-ish: mutates save.
     result: {score, grade, credits(score credits), spad, emergencyUses, overspeedSeconds, lateSeconds, stopsMade}
     Returns breakdown. Replay pay 60% stops farming; heritage is prices-only. */
  function settleAssignment(save, assignment, result) {
    var firstTime = !(save.done && save.done[assignment.id]);
    var gradeFactor = result.grade === "A" ? 1.25 : result.grade === "B" ? 1.1 :
      result.grade === "C" ? 1 : 0.55;
    var gross = assignment.pay * gradeFactor + (result.credits || 0);
    if (!firstTime) gross *= 0.6;
    if (has(save, "heritage-timetable")) gross *= 1.25; /* prices only */
    if (result.spad) gross *= 0.5;
    if (has(save, "canopy") && (assignment.kind === "passenger" || assignment.kind === "rescue"))
      gross += 6 * (result.stopsMade || 0);
    gross = Math.round(gross);
    earn(save, gross, "pay:" + assignment.id + (firstTime ? ":first" : ":replay"));

    var wearFuel = runWear(save, assignment, result);
    save.condition = clamp(save.condition - wearFuel.wear, 0, 100);
    save.fuel = clamp(save.fuel - wearFuel.fuel, 0, 100);
    if (save.crewActive && save.crewActive.mechanic)
      save.condition = clamp(save.condition + 4, 0, 100);

    var wages = 0, wageDetail = [];
    CREW.forEach(function (c) {
      if (save.crew && save.crew[c.id] && save.crewActive && save.crewActive[c.id]) {
        var w = c.wage;
        if (has(save, "crew-room")) w = Math.round(w * 0.8);
        var paid = spend(save, w, "wage:" + c.id);
        wages += paid; wageDetail.push({ id: c.id, due: w, paid: paid });
        if (paid < w) save.crewActive[c.id] = false; /* unpaid crew stand down, no debt */
      }
    });
    var fine = fineForResult(result);
    var finesPaid = fine.total ? spend(save, fine.total, "fine:" + assignment.id) : 0;
    /* Accrued operating cost: wear/fuel consumed this run, priced at
       depot rates. Cash leaves later at repair/refuel; net here is the
       honest profit after keeping the loco whole. */
    var accrual = Math.round(wearFuel.wear * REPAIR_PER_POINT + wearFuel.fuel * FUEL_PER_POINT);
    save.done = save.done || {}; save.done[assignment.id] = true;
    save.best = save.best || {};
    if (!save.best[assignment.id] || result.score > save.best[assignment.id].score)
      save.best[assignment.id] = { score: result.score, grade: result.grade };
    save.runs++; save.completed++;
    if (result.score > save.bestScore) { save.bestScore = result.score; save.bestGrade = result.grade; }
    save.inspected = false;
    return { gross: gross, wages: wages, wageDetail: wageDetail, wear: wearFuel.wear,
      fuelUsed: wearFuel.fuel, firstTime: firstTime,
      fines: fine.total, finesPaid: finesPaid, fineDetail: fine.detail,
      accrual: accrual, cashNet: gross - wages - finesPaid,
      net: gross - wages - finesPaid - accrual,
      rank: rankFor(distinctDone(save)) };
  }

  function repairCost(save) {
    var missing = 100 - save.condition;
    var cost = Math.round(missing * REPAIR_PER_POINT);
    var discount = 0;
    if (save.crew && save.crew.mechanic) discount += 0.30;
    if (has(save, "workshop")) discount += 0.25;
    discount = Math.min(0.45, discount);
    return Math.round(cost * (1 - discount));
  }
  /* Repair: full if affordable; depot goodwill to 60 if broke (no softlock, no farm:
     goodwill only when condition<60 AND cannot afford, and only up to 60). */
  function repair(save) {
    if (save.condition >= 99.5) return { ok: false, reason: "Loco is already in fine fettle." };
    var cost = repairCost(save);
    if (save.credits >= cost) {
      spend(save, cost, "repair");
      save.condition = 100; save.inspected = true;
      return { ok: true, cost: cost, condition: 100 };
    }
    if (save.condition < 60) {
      save.condition = 60; save.inspected = true;
      ledgerPush(save, 0, "repair:goodwill");
      return { ok: true, cost: 0, condition: 60, goodwill: true };
    }
    return { ok: false, reason: "Repair costs " + cost + " credits — drive a service first.", cost: cost };
  }
  function refuel(save) {
    if (save.fuel >= 99.5) return { ok: false, reason: "Tanks already full." };
    var cost = Math.round((100 - save.fuel) * FUEL_PER_POINT);
    if (save.credits >= cost) {
      spend(save, cost, "fuel"); save.fuel = 100;
      return { ok: true, cost: cost, fuel: 100 };
    }
    if (save.fuel < 25) { /* goodwill splash so the railway never softlocks */
      save.fuel = 25; return { ok: true, cost: 0, fuel: 25, goodwill: true };
    }
    return { ok: false, reason: "Fuel costs " + cost + " credits.", cost: cost };
  }
  function canDepart(save) {
    if (save.condition < 35) return { ok: false, reason: "Condition " + Math.round(save.condition) + "% — repair before departing." };
    if (save.fuel < 12) return { ok: false, reason: "Fuel " + Math.round(save.fuel) + "% — refuel at the depot point." };
    return { ok: true };
  }
  /* Controlled opposing train per assignment: conflict = it occupies the
     junction block and must clear into the loop; loop = already clear, visible. */
  function aiTrainFor(assignment) {
    if (assignment.signalMode === "clear")
      return { pos: 3560, v: 0, state: "in-loop", loopAt: 3560, length: 180 };
    return { pos: 3980, v: 9, state: "approaching", loopAt: 3560, length: 180 };
  }
  function dwellFor(save, assignment) {
    var d = assignment.dwell;
    if (save.crewActive && save.crewActive.conductor) d *= 0.75;
    return Math.max(4, Math.round(d * 10) / 10);
  }

  var api = { MARKER: MARKER, LOCOS: LOCOS, ASSIGNMENTS: ASSIGNMENTS, CREW: CREW,
    UPGRADES: UPGRADES, RANKS: RANKS, rankFor: rankFor, blankSave: blankSave,
    migrateSave: migrateSave, parseSave: parseSave, ledgerPush: ledgerPush,
    earn: earn, spend: spend, buy: buy, has: has, distinctDone: distinctDone,
    assignmentUnlocked: assignmentUnlocked, locoById: locoById,
    assignmentById: assignmentById, effectiveTrain: effectiveTrain,
    effectiveAdhesion: effectiveAdhesion, buildRoute: buildRoute, runWear: runWear,
    settleAssignment: settleAssignment, fineForResult: fineForResult,
    repairCost: repairCost, repair: repair,
    refuel: refuel, canDepart: canDepart, dwellFor: dwellFor, aiTrainFor: aiTrainFor, clamp: clamp };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.NightlineWorld = api;
})(typeof window !== "undefined" ? window : this);
