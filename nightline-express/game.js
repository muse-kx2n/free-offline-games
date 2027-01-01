/* Nightline Express — game shell: menus, cab view, instruments, audio, scoring flow.
   Physics/rules live in sim.js; route content in route.js. */
(function () {
  "use strict";
  var ROUTE = window.NightlineRoute, Sim = window.NightlineSim, World = window.NightlineWorld;
  var route = ROUTE; /* active assignment route clone */
  var $ = function (id) { return document.getElementById(id); };
  var SAVE_KEY = "nightline-save-v1";
  var LIVERIES = [
    { id: "meridian-green", name: "Meridian Green", cost: 0, color: "#1f6f4a", desc: "The classic night-mail livery. Brass lining, green cab trim." },
    { id: "midnight-brass", name: "Midnight Brass", cost: 120, color: "#8a6d24", desc: "Polished brass and ink-blue. The arcade's own colours." },
    { id: "coastmere-crimson", name: "Coastmere Crimson", cost: 200, color: "#7e2434", desc: "Harbour crimson with cream cab accents." },
    { id: "arctic-silver", name: "Arctic Silver", cost: 320, color: "#9fb4c8", desc: "Pale silver for the last train home through frost." }
  ];

  /* ---------- save v2 (migrates v1, backup recovery) ---------- */
  var BACKUP_KEY = "nightline-save-backup";
  function loadSave() {
    var s = null;
    try { s = World.parseSave(localStorage.getItem(SAVE_KEY)); } catch (e) {}
    if (!s) { try { s = World.parseSave(localStorage.getItem(BACKUP_KEY)); } catch (e) {} }
    return s || World.blankSave();
  }
  var save = loadSave();
  function persist() {
    try {
      var prev = localStorage.getItem(SAVE_KEY);
      if (prev && World.parseSave(prev)) localStorage.setItem(BACKUP_KEY, prev);
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) {}
  }
  function livery() { return LIVERIES.filter(function (l) { return l.id === save.livery; })[0] || LIVERIES[0]; }

  /* ---------- audio (all synthesized, no assets) ---------- */
  var AC = null, master = null, engineOsc = null, engineGain = null, rainGain = null;
  var motorOsc = null, motorGain = null, railGain = null, brakeOsc = null, brakeGain = null, sfxBus = null, ambBus = null;
  function audio() {
    if (AC || !save.settings.sound) return AC;
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain(); master.gain.value = save.settings.sound ? 0.9 : 0; master.connect(AC.destination);
      sfxBus = AC.createGain(); sfxBus.gain.value = save.settings.sfxVol; sfxBus.connect(master);
      ambBus = AC.createGain(); ambBus.gain.value = save.settings.ambVol; ambBus.connect(master);
      /* traction motor whine: pitch follows throttle + speed */
      motorOsc = AC.createOscillator(); motorOsc.type = "triangle"; motorOsc.frequency.value = 90;
      motorGain = AC.createGain(); motorGain.gain.value = 0;
      motorOsc.connect(motorGain); motorGain.connect(sfxBus); motorOsc.start();
      /* brake squeal */
      brakeOsc = AC.createOscillator(); brakeOsc.type = "sine"; brakeOsc.frequency.value = 2400;
      brakeGain = AC.createGain(); brakeGain.gain.value = 0;
      brakeOsc.connect(brakeGain); brakeGain.connect(sfxBus); brakeOsc.start();
      engineOsc = AC.createOscillator(); engineOsc.type = "sawtooth"; engineOsc.frequency.value = 42;
      var lp = AC.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 320;
      engineGain = AC.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(lp); lp.connect(engineGain); engineGain.connect(sfxBus); engineOsc.start();
      var buf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      var noise = AC.createBufferSource(); noise.buffer = buf; noise.loop = true;
      var bp = AC.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1400;
      rainGain = AC.createGain(); rainGain.gain.value = 0;
      noise.connect(bp); bp.connect(rainGain); rainGain.connect(ambBus); noise.start();
      /* wheel-rail roar: second noise tap, gain follows speed */
      var railSrc = AC.createBufferSource(); railSrc.buffer = buf; railSrc.loop = true;
      var railLp = AC.createBiquadFilter(); railLp.type = "lowpass"; railLp.frequency.value = 700;
      railGain = AC.createGain(); railGain.gain.value = 0;
      railSrc.connect(railLp); railLp.connect(railGain); railGain.connect(ambBus); railSrc.start();
    } catch (e) { AC = null; }
    return AC;
  }
  function tone(freq, dur, type, vol, when) {
    if (!audio()) return;
    var t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.15, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxBus || master); o.start(t); o.stop(t + dur + 0.05);
  }
  function hornSound() { tone(370, 0.9, "triangle", 0.22); tone(466, 0.9, "triangle", 0.18); }
  function chime() { tone(880, 0.35, "sine", 0.12); tone(659, 0.5, "sine", 0.12, 0.18); }
  function clack() { tone(90, 0.07, "square", 0.05); tone(70, 0.07, "square", 0.04, 0.09); }
  function ding() { tone(1320, 0.4, "sine", 0.08); }
  function doorHiss() { tone(2400, 0.35, "sawtooth", 0.015); tone(180, 0.25, "sine", 0.06, 0.1); }
  function switchClunk() { tone(65, 0.16, "square", 0.1); tone(48, 0.22, "square", 0.08, 0.07); }
  function buzz() { if (save.settings.haptics && navigator.vibrate) navigator.vibrate(35); }

  /* ---------- screens ---------- */
  var SCREENS = ["menu", "brief", "training", "shop", "settings", "pause", "results", "assignments"];
  function show(name) {
    SCREENS.forEach(function (s) { $("screen-" + s).classList.toggle("hidden", s !== name); });
    var driving = !name && mode !== "depot";
    $("hud").classList.toggle("hidden", !driving);
    $("cab").classList.toggle("hidden", !driving);
    $("depot").classList.toggle("hidden", !(mode === "depot" && !name));
  }
  function fmtTime(s) {
    s = Math.max(0, Math.round(s));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }
  function menuStats() {
    var a = World.assignmentById(save.assignment);
    $("menu-stats").innerHTML =
      '<span class="stat-chip">🪙 Rail Credits <b>' + save.credits + "</b></span>" +
      '<span class="stat-chip">🎖️ ' + World.rankFor(World.distinctDone(save)) + "</span>" +
      '<span class="stat-chip">📋 ' + World.distinctDone(save) + "/12 assignments</span>" +
      '<span class="stat-chip">🚆 ' + World.locoById(save.loco).name.split(" +")[0] + "</span>" +
      '<span class="stat-chip">🔧 ' + Math.round(save.condition) + "% · ⛽ " + Math.round(save.fuel) + "%</span>" +
      (save.bestGrade ? '<span class="stat-chip">⭐ Best <b>' + save.bestGrade + " · " + save.bestScore + "</b></span>" : "");
    $("shop-credits").textContent = "🪙 " + save.credits;
    $("assign-pill").textContent = "#" + a.n + " " + a.title;
    $("btn-career").textContent = "▶ PLAY — #" + a.n + " " + a.title;
  }

  /* ---------- run state ---------- */
  var S = null, mode = "menu", weather = { name: "Light rain", adhesion: 0.85, rain: 0.6 };
  var leverVal = -100, emergencyOn = false, lastClackM = 0, dispatchTimer = 0;
  var coachStep = 0, finished = false, paused = false;
  var assignment = World.assignmentById(save.assignment);
  var cameraMode = save.settings.camera || "cab", reverser = 1;
  var boardAnim = null, aiAnnounced = false, switchMarks = {};
  var daily = /[?&]challenge=daily/.test(location.search);

  function dispatch(msg, secs) {
    var el = $("dispatch");
    el.innerHTML = "<b>📻 MERIDIAN DISPATCH</b>" + msg;
    el.classList.remove("hidden");
    dispatchTimer = secs || 7;
  }
  function prompt(html) {
    var el = $("prompt");
    if (!html) { el.classList.add("hidden"); el.innerHTML = ""; return; }
    el.innerHTML = html; el.classList.remove("hidden");
  }

  function briefHTML() {
    var rows = route.timetable.stops.map(function (s) {
      var st = route.stations.filter(function (x) { return x.id === s.station; })[0];
      return "<tr><td>" + st.name + "</td><td>" + (st.atM / 1000).toFixed(2) + " km</td><td>" +
             fmtTime(s.atSeconds) + "</td><td>Doors " + st.doorSide + "</td></tr>";
    }).join("");
    var cd = World.canDepart(save);
    return "<p class='tagline'>" + route.service + " · " + route.train.name + " (" +
      Math.round(route.train.massKg / 1000) + " t) · " + (route.lengthMetres / 1000).toFixed(1) +
      " km · " + assignment.weather + " (adhesion " + Math.round(route.environment.adhesion * 100) + "%)" +
      " · pay 🪙" + assignment.pay + "+ · loco 🔧" + Math.round(save.condition) + "% ⛽" + Math.round(save.fuel) + "%</p>" +
      "<table class='card'><tr><th>STOP</th><th>DISTANCE</th><th>DUE</th><th>PLATFORM</th></tr>" + rows + "</table>" +
      route.notices.map(function (n) { return "<div class='notice'>⚠️ " + n + "</div>"; }).join("") +
      "<div class='notice'>🎯 Objectives: stop at every booked station, obey every signal and limit, " +
      "arrive by " + fmtTime(assignment.targetSeconds) + ", keep passengers comfortable. Arriving alone earns no perfect score.</div>" +
      (cd.ok ? "" : "<div class='notice'>⛔ " + cd.reason + " Sort it in the depot first.</div>") +
      "<p class='fineprint'>Lever up = power, down = brake. Keys: W/S lever · Space brake · X emergency · H horn · L lights · D doors · C camera · R reverser · Esc pause.</p>";
  }

  function prepareAssignment() {
    assignment = World.assignmentById(save.assignment);
    route = World.buildRoute(ROUTE, save, assignment);
    if (mode === "free") { /* free drive overrides weather only */
      route.environment.adhesion = weather.adhesion;
      route.environment.weather = weather.name;
    } else {
      weather = { name: assignment.weather, adhesion: route.environment.adhesion, rain: assignment.rain };
    }
  }
  function startRun(m) {
    mode = m; finished = false; paused = false; coachStep = 0;
    prepareAssignment();
    if (m === "career") {
      var cd = World.canDepart(save);
      if (!cd.ok) { enterDepot(); depotToast("⛔ " + cd.reason); return; }
    }
    var comfortBonus = (World.has(save, "cab-comfort") ? 0.15 : 0) +
      (save.crewActive.conductor ? 0.1 : 0);
    S = Sim.createState(route, { adhesion: route.environment.adhesion,
      requiredStops: assignment.stops, comfortBonus: comfortBonus,
      passengers: assignment.kind === "freight" ? 0 : 42,
      aiTrain: World.aiTrainFor(assignment) });
    leverVal = -100; $("lever").value = -100; emergencyOn = false; reverser = 1;
    cameraMode = save.settings.camera || "cab";
    lastClackM = 0; aiAnnounced = false; switchMarks = {}; boardAnim = null;
    buildRouteStrip();
    $("hud-service").textContent = route.service;
    show(null);
    dispatch("You are cleared from Northgate when doors are closed and the starter shows green. " +
      (Sim.aiConflict(S) ? "Opposing freight is clearing into the Meridian loop — MJ2 will be red until the section is yours. " : "") +
      assignment.brief, 10);
    updateCabButtons(); updateHUD();
    prompt("🚪 Close the doors, then lever up.");
  }

  function buildRouteStrip() {
    var el = $("route-strip"), html = '<div class="rail"></div>';
    route.stations.forEach(function (st) {
      var pct = 2 + (st.atM / route.lengthMetres) * 96;
      html += '<div class="stop-dot" data-st="' + st.id + '" style="left:' + pct + '%"></div>' +
              '<div class="stop-name' + (pct < 14 ? " edge-l" : pct > 86 ? " edge-r" : "") +
              '" style="left:' + pct + '%">' + st.name.split(" ")[0].toUpperCase() + "</div>";
    });
    html += '<div class="train-dot" id="train-dot" style="left:2%"></div>';
    el.innerHTML = html;
  }

  /* ---------- doors / stations / finish ---------- */
  function doorButton() {
    if (!S || finished) return;
    audio();
    if (S.doorsOpen) {
      if (S.phase === "dwelling" && S.dwellLeft > 0) { prompt("Passengers still boarding… " + Math.ceil(S.dwellLeft) + "s"); return; }
      Sim.closeDoors(S); chime(); doorHiss(); buzz();
      if (S.phase === "at-station") { S.phase = "running"; dispatch("Doors closed. Right away, 2N41 — starter is green.", 5); }
      else if (S.phase === "dwelling") {
        var term = S.stops.length >= assignment.stops.length;
        if (term) return finishRun();
        S.phase = "running"; dispatch("Right away. Next stop " + (Sim.nextStation(S) || {}).name + ".", 5);
      }
      prompt(null);
    } else {
      if (S.v > 0.01) { prompt("🚪 Doors only release at a stand."); return; }
      var st = Sim.nextStation(S);
      if (!st || Math.abs(S.pos - st.atM) > 45) { prompt("🚪 No platform here — stop at the marker."); return; }
      prompt("Release doors which side?<br>" +
        '<button class="btn" style="display:inline-block;width:auto;margin:8px 4px" id="door-left">◀ Left</button>' +
        '<button class="btn" style="display:inline-block;width:auto;margin:8px 4px" id="door-right">Right ▶</button>');
      $("prompt").style.pointerEvents = "auto";
      $("door-left").onclick = function () { releaseSide("left"); };
      $("door-right").onclick = function () { releaseSide("right"); };
    }
    updateCabButtons();
  }
  function releaseSide(side) {
    var st = Sim.nextStation(S);
    var r = Sim.releaseDoors(S, side);
    if (!r.ok) { prompt("⚠️ " + r.reason + " — try again."); tone(220, 0.3, "square", 0.08); return; }
    var err = S.pos - st.atM, g = Sim.stopGrade(err);
    S.stops.push({ station: st.id, errorM: err, grade: g.grade, points: g.points, arrivedAt: S.t });
    S.phase = "dwelling"; S.dwellLeft = World.dwellFor(save, assignment);
    var alighting = st.terminus ? S.passengers : Math.min(S.passengers, 6 + Math.floor(seeded(st.atM) * 14));
    var boarding = st.terminus ? 0 : (assignment.kind === "freight" ? 0 :
      assignment.kind === "rescue" && st.id === "junction" ? 58 : 8 + Math.floor(seeded(st.atM + 9) * 22));
    boardAnim = { station: st, alighting: alighting, boarding: boarding, t: 0, total: S.dwellLeft };
    S.passengers = Math.max(0, S.passengers - alighting) + boarding;
    doorHiss(); buzz();
    leverVal = -100; $("lever").value = -100;
    chime();
    prompt("🚉 " + st.name + " — " + g.grade + " stop (" + (err >= 0 ? "+" : "") + err.toFixed(1) + " m). " +
      (assignment.kind === "freight" ? "Wagons checked…" : boardAnim.alighting + " off, " + boardAnim.boarding + " on…"));
    markStrip();
    updateCabButtons();
  }
  function markStrip() {
    S.stops.forEach(function (rec) {
      var dot = document.querySelector('.stop-dot[data-st="' + rec.station + '"]');
      if (dot) dot.classList.add("done");
    });
  }
  function finishRun() {
    finished = true;
    var sc = Sim.score(S);
    var settle = null;
    if (mode === "career") {
      settle = World.settleAssignment(save, assignment, {
        score: sc.total, grade: sc.grade, credits: sc.credits, spad: S.spad,
        emergencyUses: S.emergencyUses, overspeedSeconds: S.overspeedSeconds,
        violations: S.violations, slipSeconds: S.slipSeconds, slideSeconds: S.slideSeconds,
        protectionInterventions: S.protectionInterventions,
        lateSeconds: sc.lateSeconds, stopsMade: S.stops.length });
    } else { save.runs++; if (sc.total > save.bestScore) { save.bestScore = sc.total; save.bestGrade = sc.grade; } }
    persist();
    var passportNote = "";
    try {
      if (window.ArcadePassport && window.ArcadePassport.submitResult) {
        var res = window.ArcadePassport.submitResult({ game: "nightline-express", score: sc.total,
          medal: sc.medal || undefined, completed: true, daily: daily });
        passportNote = res ? "Passport: +" + res.xpAwarded + " XP · +" + res.tokensAwarded + " tokens." : "";
      }
    } catch (e) { passportNote = ""; }
    var stopRows = Sim.requiredStations(S).map(function (st) {
      var rec = S.stops.filter(function (x) { return x.station === st.id; })[0];
      return "<tr><td>" + st.name + "</td><td>" + (rec ? rec.grade + " (" + (rec.errorM >= 0 ? "+" : "") +
        rec.errorM.toFixed(1) + " m)" : "Missed") + "</td><td>" +
        (rec ? fmtTime(rec.arrivedAt) : "—") + "</td></tr>";
    }).join("");
    var viol = S.violations.length
      ? S.violations.map(function (v) { return "<div class='notice'>⚠️ " + v.detail + " at " + (v.atM / 1000).toFixed(2) + " km</div>"; }).join("")
      : "<p class='tagline'>✅ Clean sheet — no rule infringements.</p>";
    function bar(label, pts, max) {
      return "<div>" + label + " — <b>" + pts + "/" + max + "</b></div>" +
        "<div class='score-bar'><i style='width:" + Math.round(pts / max * 100) + "%'></i></div>";
    }
    var settleHTML = settle
      ? "<table class='card'>" +
        "<tr><td>Assignment pay" + (settle.firstTime ? " (first completion)" : " (replay 60%)") + "</td><td>🪙 +" + settle.gross + "</td></tr>" +
        "<tr><td>Crew wages</td><td>🪙 −" + settle.wages + "</td></tr>" +
        (settle.fines ? "<tr><td>Fines</td><td>🪙 −" + settle.finesPaid + (settle.finesPaid < settle.fines ? " of " + settle.fines : "") + "</td></tr>" : "") +
        "<tr><td>Wear / fuel used</td><td>🔧 −" + settle.wear + "% → " + Math.round(save.condition) + "% · ⛽ −" + settle.fuelUsed + "% → " + Math.round(save.fuel) + "%</td></tr>" +
        "<tr><td>Servicing accrual · honest net</td><td>🪙 −" + settle.accrual + " · net " + (settle.net >= 0 ? "+" : "") + settle.net + "</td></tr>" +
        "<tr><td>Balance · rank</td><td>🪙 " + save.credits + " · 🎖️ " + settle.rank + "</td></tr></table>"
      : "<p class='tagline'>Practice run — no pay, no wear. Career assignments pay through the ledger.</p>";
    $("results-title").textContent = assignment.title + " — report";
    $("results-body").innerHTML =
      "<div class='grade-big'>" + sc.grade + "</div>" +
      "<p class='tagline' style='text-align:center'>Service score <b>" + sc.total + "/100</b> · " +
      (sc.lateSeconds <= 0 ? Math.abs(sc.lateSeconds) + "s early" : sc.lateSeconds + "s late") + "</p>" +
      bar("Safety & signals", sc.parts.safety, 40) + bar("Speed discipline", sc.parts.speed, 20) +
      bar("Station stops", sc.parts.stops, 15) + bar("Timetable", sc.parts.timetable, 15) +
      bar("Passenger comfort", sc.parts.comfort, 10) + settleHTML +
      "<table class='card'><tr><th>STOP</th><th>ACCURACY</th><th>ARRIVED</th></tr>" + stopRows + "</table>" +
      viol + (passportNote ? "<p class='fineprint'>🎫 " + passportNote + "</p>" : "");
    menuStats();
    show("results");
    tone(523, 0.4, "triangle", 0.14); tone(659, 0.4, "triangle", 0.14, 0.15); tone(784, 0.7, "triangle", 0.16, 0.3);
    buzz();
  }

  /* ---------- per-frame logic ---------- */
  function inputFromLever() {
    if (emergencyOn) return { throttle: 0, brake: 1, emergency: true, reverser: reverser };
    if (leverVal > 4) return { throttle: leverVal / 100, brake: 0, reverser: reverser };
    if (leverVal < -4) return { throttle: 0, brake: -leverVal / 100, reverser: reverser };
    return { throttle: 0, brake: 0, reverser: reverser };
  }
  var prevPos = 0;
  function tick(dt) {
    if (!S || paused || finished) return;
    prevPos = S.pos;
    Sim.advance(S, inputFromLever(), dt);
    if (dispatchTimer > 0) { dispatchTimer -= dt; if (dispatchTimer <= 0) $("dispatch").classList.add("hidden"); }

    /* dwell countdown */
    if (S.phase === "dwelling" && S.doorsOpen && S.dwellLeft > 0) {
      S.dwellLeft -= dt;
      if (S.dwellLeft <= 0) { prompt("✅ Boarding complete — close the doors (🚪)."); chime(); }
      else prompt("🚉 Boarding… " + Math.ceil(S.dwellLeft) + "s");
    }
    /* missed station */
    var ns = Sim.nextStation(S);
    if (ns && S.phase === "running" && S.pos > ns.atM + 70 && S.v > 1) {
      S.stops.push({ station: ns.id, errorM: S.pos - ns.atM, grade: "Missed platform", points: 0, arrivedAt: S.t });
      S.violations.push({ type: "missed-stop", atM: ns.atM, detail: "Ran through " + ns.name + " without stopping" });
      dispatch("2N41, you have overrun " + ns.name + ". Continue to the next stop and report on arrival.", 8);
      markStrip();
    }
    /* horn / lights events */
    route.events.forEach(function (ev) {
      if (S.hornEvents[ev.id]) return;
      if (prevPos < ev.atM && S.pos >= ev.atM) {
        S.hornEvents[ev.id] = "missed";
        if (ev.type === "horn") {
          S.violations.push({ type: "horn", atM: ev.atM, detail: "No horn at " + ev.label.split(" — ")[0].toLowerCase() });
          dispatch("Crossing keeper reports no horn, 2N41. Sound it next time.", 6);
        } else if (!S.lights) {
          S.violations.push({ type: "lights", atM: ev.atM, detail: "Entered the Long Tunnel without lights" });
          dispatch("You are in the tunnel dark, 2N41 — lights on!", 6);
        }
      }
    });
    /* opposing AI train clears the section */
    if (S.ai && S.ai.state === "in-loop" && !aiAnnounced && S.pos > 2400) {
      aiAnnounced = true;
      dispatch("Opposing freight is clear in the Meridian loop. The section is yours — MJ2 authority available when stopped.", 8);
      ding();
    }
    if (S.slipping && S.throttle > 0.5) prompt("⚠️ WHEEL SLIP — ease the lever back to regain grip!");
    else if (S.slide) prompt("⚠️ BRAKE SLIDE — adhesion limit! Release and re-apply gently.");
    /* switches / junctions clunk under the train */
    [3410, 3710, 4050].forEach(function (m) {
      if (prevPos < m && S.pos >= m && !switchMarks[m]) { switchMarks[m] = 1; switchClunk(); buzz(); }
    });
    if (boardAnim) { boardAnim.t += dt; if (boardAnim.t > boardAnim.total + 1) boardAnim = null; }
    /* failed signal authority / SPAD-emergency recovery offer */
    var sig = Sim.nextSignal(S);
    var canAuth = sig && sig.failed && !((S.signalState[sig.id] || {}).authorised) &&
                  S.v < 0.01 && sig.atM - S.pos <= 120 && sig.atM - S.pos > 0;
    var canRecover = S.recovery && S.recovery.active && S.recovery.phase === "awaiting-ack";
    if (S.recovery && S.recovery.active && S.recovery.phase === "awaiting-stop")
      prompt("🛑 " + (S.recovery.type === "spad" ? "SPAD — brakes applied by protection. " : "Emergency stop. ") +
        "Bring the train to a stand, then report to dispatch (📻).");
    else if (canRecover)
      prompt("📻 Stopped. Release the emergency brake if applied, then report to dispatch (📻) for recovery authority at restricted 25 km/h.");
    else if (S.recovery && S.recovery.active && S.recovery.phase === "restricted")
      prompt("⚠️ Recovery running — restricted 25 km/h until your tail clears the incident section.");
    $("btn-authority").innerHTML = canRecover ? "📻<span>Report</span>" : "📻<span>Authority</span>";
    $("btn-authority").classList.toggle("hidden", !(canAuth || canRecover));
    if (canAuth && !S._authPrompted) {
      S._authPrompted = true;
      dispatch("MJ2 is failed at red, as warned. You are stopped — call dispatch (📻) for authority to pass at restricted speed.", 10);
      ding();
    }
    /* coaching (training) */
    if (mode === "training") coach();
    /* audio follows physics */
    if (AC && engineGain) {
      var load = Math.abs(S.throttle) * 0.5 + Math.min(1, S.v / 30) * 0.5;
      engineGain.gain.value = save.settings.sound ? 0.015 + load * 0.05 : 0;
      engineOsc.frequency.value = 40 + S.v * 2.2 + S.throttle * 26;
      rainGain.gain.value = save.settings.sound ? weather.rain * 0.02 : 0;
      /* speed-dependent layers: traction motor, wheel-rail roar, brake squeal */
      if (motorGain) {
        motorGain.gain.value = save.settings.sound ? S.throttle * 0.028 + (S.slipping ? 0.02 : 0) : 0;
        motorOsc.frequency.value = 90 + S.v * 9 + S.throttle * 160 + (S.slipping ? 220 : 0);
      }
      if (railGain) railGain.gain.value = save.settings.sound ? Math.min(0.055, S.v * 0.0018) : 0;
      if (brakeGain) {
        var squeal = S.brake > 0.45 && S.v > 1.5 && S.v < 14;
        brakeGain.gain.value = save.settings.sound && squeal ? 0.012 + S.brake * 0.012 : 0;
        brakeOsc.frequency.value = 2100 + S.v * 60;
      }
    }
    /* track-joint rhythm: one clack pair per 25 m rail length */
    if (S.v > 2 && S.pos - lastClackM > 25) { lastClackM = S.pos; clack(); }
    updateHUD();
  }
  function coach() {
    var msgs = [
      [function () { return S.phase === "at-station"; }, "🎓 Close the doors (🚪), then ease the lever up into POWER."],
      [function () { return S.phase === "running" && S.pos < 680; }, "🎓 Watch the limit (40 here) and the braking-curve readout — it tells you the fastest safe speed."],
      [function () { return S.pos >= 680 && S.pos < 1580; }, "🎓 Line speed 100. Horn (📯) before the crossing at 1.01 km."],
      [function () { return S.pos >= 1580 && S.pos < 1910; }, "🎓 Brake early for Pineglass — wet rails. Stop with the marker beside your cab."],
      [function () { return S.pos >= 2180 && S.pos < 2960; }, "🎓 30 km/h TSR ahead (wet leaves). Caution signal means be at 40 by the next."],
      [function () { return S.pos >= 2960 && S.pos < 3300; }, "🎓 MJ2 ahead is failed at red. Stop before it and call dispatch (📻)."],
      [function () { return S.pos >= 3300 && S.pos < 4200; }, "🎓 Restricted 25 past MJ2, then 40 through the junction. Doors right at Meridian Junction."],
      [function () { return S.pos >= 3900 && S.pos < 4690; }, "🎓 Lights (💡) for the Long Tunnel."],
      [function () { return S.pos >= 4690; }, "🎓 Final approach to Coastmere — 40 limit, stop at the marker, doors left."]
    ];
    for (var i = 0; i < msgs.length; i++) if (msgs[i][0]()) { prompt(msgs[i][1]); return; }
  }

  function updateHUD() {
    var kph = S.v * Sim.KPH, limit = Sim.limitAt(route, S.pos);
    $("hud-clock").textContent = fmtTime(S.t) + " / " + fmtTime(route.timetable.arrivalTargetSeconds);
    var dot = $("train-dot");
    if (dot) { dot.style.left = (2 + S.pos / route.lengthMetres * 96) + "%"; dot.style.background = livery().color; }
    var sig = Sim.nextSignal(S), ns = Sim.nextStation(S), res = Sim.nextRestriction(S);
    var sigEl = $("next-signal");
    if (sig) {
      var asp = Sim.effectiveAspect(S, sig);
      sigEl.textContent = "🚦 " + sig.id + " " + asp.toUpperCase() + " · " + Math.max(0, Math.round(sig.atM - S.pos)) + " m";
      sigEl.className = "sig-" + (asp === "restricted" ? "caution" : asp);
    } else { sigEl.textContent = "🚦 —"; sigEl.className = ""; }
    $("next-station").textContent = ns
      ? "🚉 " + ns.name + " · " + Math.max(0, Math.round(ns.atM - S.pos)) + " m · doors " + ns.doorSide +
        (assignment.kind === "freight" ? "" : " · 👥 " + S.passengers)
      : "🚉 Terminus reached";
    $("next-limit").textContent = "Limit " + limit + " km/h" +
      (Sim.segmentAt(route, S.pos).tsr ? " (TSR)" : "") + " · " + (S.pos / 1000).toFixed(2) + " km";
    /* readouts */
    var decel = route.train.serviceBrake * S.adhesion * 0.7; // comfortable curve
    var curveKph = res ? Sim.brakingCurveSpeed(res.distanceM, res.kph / Sim.KPH, decel) * Sim.KPH : 999;
    $("ro-target").textContent = res ? res.label : "—";
    var curveEl = $("ro-curve");
    curveEl.textContent = save.settings.assist || mode === "training" || World.has(save, "signal-box")
      ? (curveKph > 130 ? "clear" : Math.round(curveKph) + " km/h") : "assist off";
    curveEl.parentElement.className = "readout" + (kph > curveKph + 5 ? " bad" : kph > curveKph - 8 ? " warn" : "");
    $("ro-grade").textContent = (Sim.gradeAt(route, S.pos) * 100).toFixed(1) + "%";
    $("ro-adh").textContent = Math.round(S.adhesion * 100) + "%";
    var ls = $("lever-state");
    ls.textContent = emergencyOn ? "🛑 EMERGENCY" : S.doorsOpen ? "DOORS OPEN"
      : reverser !== 1 ? "REVERSER N" : S.slipping ? "⚠️ SLIP"
      : leverVal > 4 ? "POWER " + leverVal + "%" : leverVal < -4 ? "BRAKE " + (-leverVal) + "%" : "COAST";
    drawSpeedo(kph, limit, Math.min(curveKph, 130));
  }
  function updateCabButtons() {
    $("btn-camera").innerHTML = "🎥<span>" + cameraMode + "</span>";
    $("btn-reverser").innerHTML = "↕️<span>Reverser " + (reverser === 1 ? "F" : "N") + "</span>";
    $("btn-reverser").classList.toggle("on", reverser === 1);
    $("btn-lights").classList.toggle("on", !!(S && S.lights));
    $("btn-doors").classList.toggle("on", !!(S && S.doorsOpen));
    $("btn-emergency").classList.toggle("on", emergencyOn);
    $("btn-sound").textContent = save.settings.sound ? "🔊" : "🔇";
  }

  /* ---------- speedometer ---------- */
  function drawSpeedo(kph, limit, curveKph) {
    var c = $("speedo"), ctx = c.getContext("2d"), W = c.width, cx = W / 2, cy = W / 2, R = W * 0.42;
    ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(cx, cy, R + 16, 0, 7); ctx.fillStyle = "rgba(6,12,10,.92)"; ctx.fill();
    ctx.strokeStyle = livery().color; ctx.lineWidth = 4; ctx.stroke();
    function ang(v) { return Math.PI * 0.75 + (v / 130) * Math.PI * 1.5; }
    ctx.beginPath(); ctx.arc(cx, cy, R, ang(limit), ang(130));
    ctx.strokeStyle = "rgba(255,90,90,.75)"; ctx.lineWidth = 7; ctx.stroke();
    for (var v = 0; v <= 120; v += 10) {
      var a = ang(v), big = v % 20 === 0;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - (big ? 14 : 8)), cy + Math.sin(a) * (R - (big ? 14 : 8)));
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.strokeStyle = "#cfe3d6"; ctx.lineWidth = big ? 3 : 1.5; ctx.stroke();
      if (big) { ctx.fillStyle = "#d9ffe8"; ctx.font = "bold 17px system-ui"; ctx.textAlign = "center";
        ctx.fillText(v, cx + Math.cos(a) * (R - 30), cy + Math.sin(a) * (R - 30) + 6); }
    }
    if (curveKph < 130) { var ca = ang(curveKph);
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(ca) * (R - 20), cy + Math.sin(ca) * (R - 20));
      ctx.lineTo(cx + Math.cos(ca) * (R + 6), cy + Math.sin(ca) * (R + 6));
      ctx.strokeStyle = "#ffb02e"; ctx.lineWidth = 5; ctx.stroke(); }
    var na = ang(Math.min(kph, 130));
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (R - 18), cy + Math.sin(na) * (R - 18));
    ctx.strokeStyle = kph > limit + 3 ? "#ff5a5a" : "#ffd98a"; ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, 7); ctx.fillStyle = "#d4af69"; ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "bold 30px system-ui"; ctx.textAlign = "center";
    ctx.fillText(Math.round(kph), cx, cy + R * 0.62);
    ctx.font = "11px system-ui"; ctx.fillStyle = "#7fd8a4"; ctx.fillText("km/h", cx, cy + R * 0.62 + 16);
  }

  /* ---------- cab view rendering ---------- */
  var view = $("view"), vctx = view.getContext("2d");
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.width = innerWidth * dpr; view.height = innerHeight * dpr;
    vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener("resize", resize); resize();
  function seeded(n) { var x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

  function drawScene(now) {
    var W = innerWidth, H = innerHeight, ctx = vctx;
    var pos = S ? S.pos : 0, seg = Sim.segmentAt(route, pos);
    var inTunnel = seg.scene === "tunnel";
    var horizon = H * 0.46, cx = W / 2;
    /* sky */
    var sky = ctx.createLinearGradient(0, 0, 0, horizon);
    var tod = route.environment.timeOfDay || "night";
    if (inTunnel) { sky.addColorStop(0, "#02030a"); sky.addColorStop(1, "#05070d"); }
    else if (tod === "day") { sky.addColorStop(0, "#7fb2dd"); sky.addColorStop(0.7, "#b9d4ea"); sky.addColorStop(1, "#e8eef2"); }
    else if (tod === "dawn") { sky.addColorStop(0, "#2c3a5e"); sky.addColorStop(0.65, "#7a5a72"); sky.addColorStop(1, "#e8a56b"); }
    else if (tod === "dusk") { sky.addColorStop(0, "#1c2447"); sky.addColorStop(0.65, "#5e4460"); sky.addColorStop(1, "#d97e4a"); }
    else { sky.addColorStop(0, "#060d1e"); sky.addColorStop(0.7, "#0d1a30"); sky.addColorStop(1, "#1b2c47"); }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon + 2);
    if (!inTunnel && tod === "night") {
      /* stars + moon */
      ctx.fillStyle = "rgba(255,255,255,.75)";
      for (var i = 0; i < 70; i++) {
        var sx = seeded(i) * W, sy = seeded(i + 99) * horizon * 0.8;
        ctx.globalAlpha = 0.25 + seeded(i + 7) * 0.6; ctx.fillRect(sx, sy, 1.6, 1.6);
      }
      ctx.globalAlpha = 1;
      var mx = W * 0.8, my = H * 0.13;
      var glow = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
      glow.addColorStop(0, "rgba(240,246,255,.5)"); glow.addColorStop(1, "rgba(240,246,255,0)");
      ctx.fillStyle = glow; ctx.fillRect(mx - 90, my - 90, 180, 180);
      ctx.beginPath(); ctx.arc(mx, my, 21, 0, 7); ctx.fillStyle = "#eef4fb"; ctx.fill();
      ctx.beginPath(); ctx.arc(mx - 8, my - 5, 18, 0, 7); ctx.fillStyle = "#0a1526"; ctx.fill();
    }
    if (!inTunnel) {
      if (tod !== "night") { /* low sun */
        var sunX = W * (tod === "dawn" ? 0.22 : tod === "dusk" ? 0.78 : 0.7), sunY = H * (tod === "day" ? 0.14 : 0.34);
        var sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
        sg.addColorStop(0, "rgba(255,220,160,.85)"); sg.addColorStop(1, "rgba(255,220,160,0)");
        ctx.fillStyle = sg; ctx.fillRect(sunX - 130, sunY - 130, 260, 260);
        ctx.beginPath(); ctx.arc(sunX, sunY, tod === "day" ? 24 : 30, 0, 7);
        ctx.fillStyle = tod === "day" ? "#fff6d8" : "#ffb56b"; ctx.fill();
      }
      /* distant hills / skyline parallax */
      for (var layer = 0; layer < 2; layer++) {
        ctx.fillStyle = layer ? "#0c1728" : "#122239";
        ctx.beginPath(); ctx.moveTo(0, horizon);
        var off = pos * (layer ? 0.06 : 0.025);
        for (var x = 0; x <= W; x += 24) {
          var n = Math.floor((x + off) / 90);
          var hgt = (layer ? 26 : 52) * (0.4 + seeded(n + layer * 500) * 0.9);
          ctx.lineTo(x, horizon - hgt);
        }
        ctx.lineTo(W, horizon); ctx.closePath(); ctx.fill();
      }
      /* lit windows in city/harbour scenes */
      if (seg.scene === "city" || seg.scene === "harbour" || seg.scene === "village") {
        for (var b = 0; b < 46; b++) {
          var bx = ((seeded(b + 31) * (W + 300) - (pos * 0.12) % (W + 300)) + W + 300) % (W + 300) - 150;
          var by = horizon - 8 - seeded(b + 77) * 66;
          ctx.fillStyle = seeded(b) > 0.4 ? "rgba(255,205,120,.9)" : "rgba(170,210,255,.8)";
          ctx.fillRect(bx, by, 3.4, 4.6);
        }
      }
      if (seg.scene === "coast" || seg.scene === "harbour") { /* water glints right */
        ctx.fillStyle = "rgba(70,120,175,.35)"; ctx.fillRect(W * 0.68, horizon - 4, W * 0.32, 26);
        ctx.strokeStyle = "rgba(200,225,255,.5)"; ctx.lineWidth = 1;
        for (var gI = 0; gI < 12; gI++) {
          var gy = horizon + seeded(gI + Math.floor(now / 700)) * 20;
          ctx.beginPath(); ctx.moveTo(W * 0.7 + seeded(gI * 3) * W * 0.26, gy);
          ctx.lineTo(W * 0.7 + seeded(gI * 3) * W * 0.26 + 18, gy); ctx.stroke();
        }
      }
    }
    /* ground */
    var gnd = ctx.createLinearGradient(0, horizon, 0, H);
    gnd.addColorStop(0, inTunnel ? "#05070c" : "#101c2c"); gnd.addColorStop(1, "#05080f");
    ctx.fillStyle = gnd; ctx.fillRect(0, horizon, W, H - horizon);
    /* perspective helper: world offset d metres ahead -> screen */
    function proj(d, lateral) {
      var scale = 340 / (d + 14);
      return { x: cx + lateral * scale * 3.2 * Math.max(1, Math.min(2.4, W / 200)), y: horizon + (H - horizon) * Math.min(1, 26 / (d + 26)) * 1.55, s: scale };
    }
    /* ballast + rails */
    ctx.beginPath();
    var bl = proj(0, -2.6), br = proj(0, 2.6), fl = proj(900, -2.6), fr = proj(900, 2.6);
    ctx.moveTo(bl.x, H); ctx.lineTo(br.x, H); ctx.lineTo(fr.x, fr.y); ctx.lineTo(fl.x, fl.y); ctx.closePath();
    ctx.fillStyle = inTunnel ? "#0a0d13" : "#182233"; ctx.fill();
    /* junction second track */
    if (pos > 3230 && pos < 4200) {
      ctx.strokeStyle = "rgba(190,205,225,.55)"; ctx.lineWidth = 2;
      [-0.75, 0.75].forEach(function (lat) {
        ctx.beginPath();
        for (var d = 0; d <= 500; d += 25) {
          var diverge = Math.min(1, Math.max(0, (pos + d - 3410) / 400)) * 7;
          var p = proj(d, lat + diverge);
          d === 0 ? ctx.moveTo(p.x, H) : ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      });
    }
    /* sleepers */
    ctx.strokeStyle = "rgba(90,70,50,.85)";
    for (var sd = 0; sd < 320; sd += 4) {
      var worldM = Math.floor((pos + sd) / 4) * 4, dd = worldM - pos;
      if (dd < 0) continue;
      var p1 = proj(dd, -1.5), p2 = proj(dd, 1.5);
      ctx.lineWidth = Math.max(1, p1.s * 0.55);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    /* rails with headlight sheen */
    [-0.75, 0.75].forEach(function (lat) {
      ctx.beginPath();
      for (var d = 0; d <= 700; d += 20) { var p = proj(d, lat); d === 0 ? ctx.moveTo(p.x, H) : ctx.lineTo(p.x, p.y); }
      ctx.strokeStyle = "rgba(215,230,248,.9)"; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.strokeStyle = "rgba(255,220,150,.28)"; ctx.lineWidth = 6; ctx.stroke();
    });
    /* lineside poles / trees / tunnel rings */
    for (var pd = 20; pd < 620; pd += 45) {
      var wm = Math.floor((pos + pd) / 45) * 45, d2 = wm - pos;
      if (d2 < 4) continue;
      [-4.6, 4.6].forEach(function (lat) {
        var p = proj(d2, lat), hgt = p.s * 26;
        if (inTunnel) {
          ctx.strokeStyle = "rgba(120,140,170,.35)"; ctx.lineWidth = Math.max(1, p.s * 0.4);
          ctx.beginPath(); ctx.arc(cx, horizon + (H - horizon) * 0.32, Math.abs(p.x - cx) * 1.25, Math.PI, 0); ctx.stroke();
          ctx.fillStyle = "rgba(255,205,120,.9)";
          ctx.beginPath(); ctx.arc(p.x, p.y - hgt * 0.7, Math.max(1.2, p.s * 0.32), 0, 7); ctx.fill();
        } else if (seg.scene === "forest" || seg.scene === "cutting") {
          ctx.fillStyle = "#0a1a14";
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - hgt * 1.5); ctx.lineTo(p.x - hgt * 0.32, p.y); ctx.lineTo(p.x + hgt * 0.32, p.y);
          ctx.closePath(); ctx.fill();
        } else {
          ctx.strokeStyle = "#2a3a52"; ctx.lineWidth = Math.max(1, p.s * 0.3);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - hgt); ctx.stroke();
          ctx.fillStyle = "rgba(255,205,120,.95)";
          ctx.beginPath(); ctx.arc(p.x, p.y - hgt, Math.max(1.4, p.s * 0.4), 0, 7); ctx.fill();
          var lg = ctx.createRadialGradient(p.x, p.y - hgt, 1, p.x, p.y - hgt, p.s * 7);
          lg.addColorStop(0, "rgba(255,205,120,.35)"); lg.addColorStop(1, "rgba(255,205,120,0)");
          ctx.fillStyle = lg; ctx.fillRect(p.x - p.s * 7, p.y - hgt - p.s * 7, p.s * 14, p.s * 14);
        }
      });
    }
    /* stations: platform, canopy, sign, waiting passengers */
    route.stations.forEach(function (st) {
      var d = st.atM - pos;
      if (d < -160 || d > 650) return;
      var side = st.doorSide === "left" ? -1 : 1;
      var near = proj(Math.max(0, d - 55), side * 3.4), far = proj(d + 55, side * 3.4);
      ctx.fillStyle = "#232f45";
      ctx.beginPath();
      ctx.moveTo(near.x, near.y); ctx.lineTo(far.x, far.y);
      var farOut = proj(d + 55, side * 6.4), nearOut = proj(Math.max(0, d - 55), side * 6.4);
      ctx.lineTo(farOut.x, farOut.y); ctx.lineTo(nearOut.x, nearOut.y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#ffd98a"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(near.x, near.y); ctx.lineTo(far.x, far.y); ctx.stroke();
      /* canopy + sign at marker */
      var mp = proj(Math.max(0, d), side * 4.6), mh = Math.min(mp.s * 20, H * 0.16);
      ctx.fillStyle = "#141f33"; ctx.fillRect(mp.x - mh * 1.5, mp.y - mh * 1.25, mh * 3, mh * 0.16);
      ctx.fillStyle = "#0d1626"; ctx.strokeStyle = "#d4af69"; ctx.lineWidth = 1.4;
      var sw = Math.max(34, mh * 2.5), sh = Math.max(13, mh * 0.52);
      ctx.fillRect(mp.x - sw / 2, mp.y - mh * 1.08, sw, sh); ctx.strokeRect(mp.x - sw / 2, mp.y - mh * 1.08, sw, sh);
      ctx.fillStyle = "#ffd98a"; ctx.font = "bold " + Math.max(8, sh * 0.58) + "px Georgia, serif";
      ctx.textAlign = "center"; ctx.fillText(st.name.toUpperCase(), mp.x, mp.y - mh * 1.08 + sh * 0.72);
      /* stopping marker board */
      var bp = proj(Math.max(0, d), side * 2.1);
      ctx.fillStyle = "#f4f7fb"; ctx.fillRect(bp.x - 3, bp.y - bp.s * 7, 6, bp.s * 7);
      ctx.fillStyle = "#c22"; ctx.fillRect(bp.x - 3, bp.y - bp.s * 7, 6, bp.s * 1.8);
      /* passengers */
      for (var pi = 0; pi < 6; pi++) {
        var pp = proj(Math.max(0, d - 30 + pi * 11), side * (4 + seeded(pi + st.atM) * 1.2));
        var ph = Math.min(pp.s * 6.4, H * 0.09);
        ctx.fillStyle = ["#31435f", "#4a3350", "#33503f", "#5a4632"][pi % 4];
        ctx.fillRect(pp.x - ph * 0.16, pp.y - ph, ph * 0.32, ph);
        ctx.beginPath(); ctx.arc(pp.x, pp.y - ph - ph * 0.14, ph * 0.15, 0, 7);
        ctx.fillStyle = "#d9b48f"; ctx.fill();
      }
    });
    /* signals */
    route.signals.forEach(function (sig) {
      var d = sig.atM - pos;
      if (d < -20 || d > 800) return;
      var p = proj(Math.max(0, d), 2.9), hgt = Math.max(16, p.s * 17);
      ctx.strokeStyle = "#39485e"; ctx.lineWidth = Math.max(1.5, p.s * 0.4);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - hgt); ctx.stroke();
      var bw = Math.max(10, p.s * 3.4), bh = bw * 2.5;
      ctx.fillStyle = "#05080f"; ctx.strokeStyle = "#5b7296"; ctx.lineWidth = 1.2;
      ctx.fillRect(p.x - bw / 2, p.y - hgt - bh, bw, bh);
      ctx.strokeRect(p.x - bw / 2, p.y - hgt - bh, bw, bh);
      var asp = S ? Sim.effectiveAspect(S, sig) : sig.aspect;
      var lamps = asp === "clear" ? ["", "", "g"] : asp === "approach" ? ["", "y", ""]
        : asp === "caution" ? ["y", "y", ""] : asp === "restricted" ? ["w", "", ""] : ["r", "", ""];
      var cols = { r: "#ff4545", y: "#ffb02e", g: "#3fe07f", w: "#ffffff" };
      lamps.forEach(function (lamp, li) {
        var ly = p.y - hgt - bh + bh * (0.22 + li * 0.28), lr = bw * 0.3;
        ctx.beginPath(); ctx.arc(p.x, ly, lr, 0, 7);
        ctx.fillStyle = lamp ? cols[lamp] : "#16202f"; ctx.fill();
        if (lamp) {
          var gl = ctx.createRadialGradient(p.x, ly, 1, p.x, ly, lr * 4.5);
          gl.addColorStop(0, cols[lamp] + "aa"); gl.addColorStop(1, "transparent");
          ctx.fillStyle = gl; ctx.fillRect(p.x - lr * 4.5, ly - lr * 4.5, lr * 9, lr * 9);
        }
      });
      if (d < 420) {
        ctx.fillStyle = "#dfe9f5"; ctx.font = "bold " + Math.max(9, p.s * 2.6) + "px system-ui";
        ctx.textAlign = "center"; ctx.fillText(sig.id, p.x, p.y - hgt - bh - 5);
      }
    });
    /* TSR board + crossings */
    if (pos > 2180 && pos < 2960) {
      var td = 2480 - pos;
      if (td > -30 && td < 600) {
        var tp = proj(Math.max(0, td), -2.9), ts = Math.max(15, tp.s * 6);
        ctx.fillStyle = "#ffb02e"; ctx.beginPath();
        ctx.moveTo(tp.x, tp.y - ts * 1.7); ctx.lineTo(tp.x - ts * 0.7, tp.y - ts * 0.6); ctx.lineTo(tp.x + ts * 0.7, tp.y - ts * 0.6);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#111"; ctx.font = "bold " + ts * 0.62 + "px system-ui"; ctx.textAlign = "center";
        ctx.fillText("30", tp.x, tp.y - ts * 0.78);
      }
    }
    route.events.filter(function (e) { return e.type === "horn"; }).forEach(function (ev) {
      var d = ev.atM - pos;
      if (d < -20 || d > 600) return;
      [-3.4, 3.4].forEach(function (lat) {
        var p = proj(Math.max(0, d), lat), hgt = Math.max(14, p.s * 13);
        ctx.strokeStyle = "#39485e"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - hgt); ctx.stroke();
        var flash = Math.floor(now / 420) % 2 === 0;
        [[-1, flash], [1, !flash]].forEach(function (pair) {
          ctx.beginPath(); ctx.arc(p.x + pair[0] * hgt * 0.16, p.y - hgt, Math.max(2.4, p.s * 0.85), 0, 7);
          ctx.fillStyle = pair[1] ? "#ff4545" : "#4a1616"; ctx.fill();
        });
      });
    });
    /* opposing AI train on the adjacent line / Meridian loop */
    if (S && S.ai && S.ai.state !== "gone") {
      var aiD = S.ai.pos - pos;
      if (aiD > -220 && aiD < 800) {
        var ap = proj(Math.max(0, aiD), 5.2), ah = Math.max(10, ap.s * 15), aw = Math.max(16, ap.s * 34);
        ctx.fillStyle = "#3d2f1d"; ctx.fillRect(ap.x - aw / 2, ap.y - ah, aw, ah);
        ctx.fillStyle = "#6e5626"; ctx.fillRect(ap.x - aw / 2, ap.y - ah, aw, ah * 0.22);
        ctx.fillStyle = "#ffd98a";
        for (var wi = 0; wi < 5; wi++) ctx.fillRect(ap.x - aw / 2 + aw * (0.08 + wi * 0.18), ap.y - ah * 0.68, aw * 0.1, ah * 0.3);
        if (S.ai.state !== "in-loop" || S.lights) {
          var hg = ctx.createRadialGradient(ap.x, ap.y - ah * 0.45, 1, ap.x, ap.y - ah * 0.45, ah * 1.6);
          hg.addColorStop(0, "rgba(255,240,200,.8)"); hg.addColorStop(1, "transparent");
          ctx.fillStyle = hg; ctx.fillRect(ap.x - ah * 1.6, ap.y - ah * 2, ah * 3.2, ah * 3.2);
        }
        if (aiD < 500) { ctx.fillStyle = "#ffd98a"; ctx.font = "bold " + Math.max(9, ap.s * 2.4) + "px system-ui";
          ctx.textAlign = "center";
          ctx.fillText(S.ai.state === "in-loop" ? "FREIGHT IN LOOP" : "OPPOSING FREIGHT", ap.x, ap.y - ah - 6); }
      }
    }
    /* boarding/alighting passengers stream between platform and train */
    if (boardAnim && S && S.doorsOpen) {
      var bst = boardAnim.station, bside = bst.doorSide === "left" ? -1 : 1;
      var frac = Math.min(1, boardAnim.t / Math.max(1, boardAnim.total));
      for (var bi = 0; bi < 10; bi++) {
        var ph2 = (frac * 1.4 + bi / 10) % 1;
        var lat = bside * (4.6 - ph2 * 2.6);
        var pp2 = proj(Math.max(0, bst.atM - pos - 24 + bi * 5), lat);
        var phh = pp2.s * 6.4, bob = Math.abs(Math.sin(now / 130 + bi)) * phh * 0.08;
        ctx.fillStyle = ["#7a4a3a", "#3a5a7a", "#4a7a52", "#7a6a3a", "#5a3a6e"][bi % 5];
        ctx.fillRect(pp2.x - phh * 0.16, pp2.y - phh - bob, phh * 0.32, phh);
        ctx.beginPath(); ctx.arc(pp2.x, pp2.y - phh - phh * 0.14 - bob, phh * 0.15, 0, 7);
        ctx.fillStyle = "#d9b48f"; ctx.fill();
      }
    }
    /* fog bank */
    if (route.environment.fog && !inTunnel) {
      var fogA = World.has(save, "headlight") ? 0.34 : 0.55;
      var fg = ctx.createLinearGradient(0, horizon - H * 0.3, 0, H);
      fg.addColorStop(0, "rgba(190,200,215," + fogA + ")");
      fg.addColorStop(0.55, "rgba(190,200,215," + fogA * 0.55 + ")");
      fg.addColorStop(1, "rgba(190,200,215,0.08)");
      ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H);
    }
    /* headlight beam */
    if (S && S.lights) {
      var beam = ctx.createRadialGradient(cx, H * 0.72, 10, cx, horizon, H * 0.75);
      beam.addColorStop(0, "rgba(255,240,200,.20)"); beam.addColorStop(1, "rgba(255,240,200,0)");
      ctx.fillStyle = beam; ctx.fillRect(0, 0, W, H);
    }
    /* rain */
    if (weather.rain > 0 && !save.settings.reducedMotion) {
      ctx.strokeStyle = "rgba(190,215,245,.4)"; ctx.lineWidth = 1;
      var drops = Math.floor(90 * weather.rain), speed = S ? S.v * 6 : 0;
      ctx.beginPath();
      for (var r = 0; r < drops; r++) {
        var rx = (seeded(r * 3) * W + now * 0.06) % W;
        var ry = (seeded(r * 7) * H + now * (0.55 + speed * 0.004)) % H;
        ctx.moveTo(rx, ry); ctx.lineTo(rx - 3 - speed * 0.02, ry + 13 + speed * 0.05);
      }
      ctx.stroke();
    }
    /* cab frame + vignette */
    ctx.fillStyle = "rgba(4,7,12,.92)";
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.07, 0); ctx.lineTo(W * 0.13, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W * 0.93, 0); ctx.lineTo(W * 0.87, H); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 0, W, H * 0.035);
    ctx.strokeStyle = livery().color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(W * 0.07, 0); ctx.lineTo(W * 0.13, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W * 0.93, 0); ctx.lineTo(W * 0.87, H); ctx.stroke();
    var vg = ctx.createRadialGradient(cx, H * 0.45, H * 0.32, cx, H * 0.5, H * 0.95);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.5)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  /* ---------- exterior / cinematic cameras ---------- */
  function drawExterior(now, cinematic) {
    var W = innerWidth, H = innerHeight, ctx = vctx;
    var pos = S ? S.pos : 0, seg = Sim.segmentAt(route, pos);
    var tod = route.environment.timeOfDay || "night";
    var sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    if (seg.scene === "tunnel") { sky.addColorStop(0, "#05070d"); sky.addColorStop(1, "#0a0d13"); }
    else if (tod === "day") { sky.addColorStop(0, "#7fb2dd"); sky.addColorStop(1, "#e8eef2"); }
    else if (tod === "dawn" || tod === "dusk") { sky.addColorStop(0, "#3a4470"); sky.addColorStop(1, "#e8a56b"); }
    else { sky.addColorStop(0, "#060d1e"); sky.addColorStop(1, "#1b2c47"); }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    var groundY = H * 0.74;
    /* parallax hills + poles/trees keyed to world position */
    ctx.fillStyle = tod === "day" ? "#5d7d5a" : "#0c1728";
    ctx.beginPath(); ctx.moveTo(0, groundY);
    for (var x = 0; x <= W; x += 24) {
      var n = Math.floor((x + pos * 2.2) / 130);
      ctx.lineTo(x, groundY - 40 - seeded(n) * 90);
    }
    ctx.lineTo(W, groundY); ctx.closePath(); ctx.fill();
    ctx.fillStyle = tod === "day" ? "#48603f" : "#0a1322";
    ctx.fillRect(0, groundY, W, H - groundY);
    /* camera anchor: chase follows train; trackside is fixed every 700 m */
    var camM = cinematic ? Math.floor(pos / 700) * 700 + 350 : pos;
    var pxPerM = cinematic ? W / 260 : W / 190;
    function X(worldM) { return W / 2 + (worldM - camM) * pxPerM; }
    /* lineside: signals, station signs, crossings */
    route.signals.forEach(function (sig) {
      var sx = X(sig.atM); if (sx < -40 || sx > W + 40) return;
      ctx.strokeStyle = "#39485e"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sx, groundY); ctx.lineTo(sx, groundY - 74); ctx.stroke();
      ctx.fillStyle = "#05080f"; ctx.fillRect(sx - 8, groundY - 118, 16, 46);
      var asp = S ? Sim.effectiveAspect(S, sig) : sig.aspect;
      var col = asp === "clear" ? "#3fe07f" : asp === "stop" ? "#ff4545" : asp === "restricted" ? "#fff" : "#ffb02e";
      ctx.beginPath(); ctx.arc(sx, groundY - 95, 6, 0, 7); ctx.fillStyle = col; ctx.fill();
      ctx.fillStyle = "#dfe9f5"; ctx.font = "bold 10px system-ui"; ctx.textAlign = "center";
      ctx.fillText(sig.id, sx, groundY - 124);
    });
    route.stations.forEach(function (st) {
      var sx = X(st.atM); if (sx < -160 || sx > W + 160) return;
      ctx.fillStyle = "#232f45"; ctx.fillRect(sx - 130, groundY - 8, 260, 10);
      ctx.fillStyle = "#0d1626"; ctx.strokeStyle = "#d4af69";
      ctx.fillRect(sx - 62, groundY - 104, 124, 24); ctx.strokeRect(sx - 62, groundY - 104, 124, 24);
      ctx.fillStyle = "#ffd98a"; ctx.font = "bold 13px Georgia, serif"; ctx.textAlign = "center";
      ctx.fillText(st.name.toUpperCase(), sx, groundY - 88);
      for (var pi = 0; pi < 6; pi++) {
        var pxx = sx - 90 + pi * 34 + seeded(pi + st.atM) * 10;
        ctx.fillStyle = ["#31435f", "#4a3350", "#33503f"][pi % 3];
        ctx.fillRect(pxx - 4, groundY - 34, 8, 26);
        ctx.beginPath(); ctx.arc(pxx, groundY - 39, 5, 0, 7); ctx.fillStyle = "#d9b48f"; ctx.fill();
      }
    });
    /* track: sleepers scroll with world, rails, ballast */
    ctx.fillStyle = "#182233"; ctx.fillRect(0, groundY, W, 16);
    ctx.strokeStyle = "rgba(215,230,248,.9)"; ctx.lineWidth = 2.5;
    [groundY + 3, groundY + 13].forEach(function (ry) {
      ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(W, ry); ctx.stroke();
    });
    ctx.fillStyle = "rgba(90,70,50,.9)";
    var firstSleeper = Math.floor((camM - W / pxPerM) / 4) * 4;
    for (var sm = firstSleeper; sm < camM + W / pxPerM; sm += 4) ctx.fillRect(X(sm), groundY, 3, 16);
    /* AI train on far line */
    if (S && S.ai && S.ai.state !== "gone") {
      var ax = X(S.ai.pos);
      if (ax > -260 && ax < W + 260) drawTrainSide(ax, groundY - 26, 0.72, "#6e5626", now, true);
    }
    /* player train */
    drawTrainSide(X(pos), groundY + 4, 1, livery().color, now, false);
    /* rain + fog + vignette */
    if (weather.rain > 0 && !save.settings.reducedMotion) {
      ctx.strokeStyle = "rgba(190,215,245,.4)"; ctx.lineWidth = 1; ctx.beginPath();
      for (var r = 0; r < 80 * weather.rain; r++) {
        var rx = (seeded(r * 3) * W + now * 0.05) % W, ry2 = (seeded(r * 7) * H + now * 0.5) % H;
        ctx.moveTo(rx, ry2); ctx.lineTo(rx - 3, ry2 + 13);
      }
      ctx.stroke();
    }
    if (route.environment.fog) { ctx.fillStyle = "rgba(190,200,215,.4)"; ctx.fillRect(0, 0, W, H); }
    ctx.fillStyle = "rgba(4,7,12,.85)"; ctx.fillRect(0, 0, W, H * 0.045); ctx.fillRect(0, H * 0.955, W, H * 0.045);
    ctx.fillStyle = "#ffd98a"; ctx.font = "bold 12px system-ui"; ctx.textAlign = "left";
    ctx.fillText(cinematic ? "🎥 TRACKSIDE" : "🎥 EXTERIOR", 14, H * 0.032);
  }
  function drawTrainSide(frontX, railY, scale, color, now, isAI) {
    var ctx = vctx, carW = 118 * scale, carH = 52 * scale, gap = 8 * scale;
    var cars = isAI ? 4 : 6;
    for (var i = cars - 1; i >= 0; i--) {
      var x = frontX - (i + 1) * (carW + gap), y = railY - carH - 12 * scale;
      ctx.fillStyle = i === 0 ? color : shade(color, i);
      roundRect(x, y, carW, carH, 7 * scale); ctx.fill();
      ctx.fillStyle = "rgba(255,217,138,.9)"; ctx.fillRect(x, y + carH * 0.72, carW, 3 * scale);
      ctx.fillStyle = S && S.lights || todLit() ? "#ffe9b0" : "#9db8d4";
      for (var wi = 0; wi < 6; wi++)
        ctx.fillRect(x + carW * (0.07 + wi * 0.155), y + carH * 0.22, carW * 0.1, carH * 0.32);
      if (i === 0) { /* cab + headlight */
        ctx.fillStyle = "#0d1626"; ctx.fillRect(x + carW * 0.8, y + carH * 0.14, carW * 0.16, carH * 0.4);
        if (!isAI && S && S.lights) {
          var hg = ctx.createRadialGradient(x + carW, y + carH * 0.55, 2, x + carW, y + carH * 0.55, 90 * scale);
          hg.addColorStop(0, "rgba(255,240,200,.75)"); hg.addColorStop(1, "transparent");
          ctx.fillStyle = hg; ctx.fillRect(x + carW - 10, y - 30 * scale, 130 * scale, carH + 60 * scale);
        }
        ctx.beginPath(); ctx.arc(x + carW - 3, y + carH * 0.55, 4.5 * scale, 0, 7);
        ctx.fillStyle = "#fff3c4"; ctx.fill();
      }
      /* bogies + rotating wheels */
      [0.18, 0.82].forEach(function (f) {
        var wx = x + carW * f, wy = railY - 7 * scale, wr = 9 * scale;
        ctx.beginPath(); ctx.arc(wx, wy, wr, 0, 7); ctx.fillStyle = "#11161f"; ctx.fill();
        ctx.strokeStyle = "#8fa6c0"; ctx.lineWidth = 1.6;
        var rot = (S ? S.pos : 0) / 0.45 + (isAI ? 2 : 0);
        for (var sp = 0; sp < 3; sp++) {
          var a2 = rot + sp * Math.PI / 3;
          ctx.beginPath(); ctx.moveTo(wx - Math.cos(a2) * wr, wy - Math.sin(a2) * wr);
          ctx.lineTo(wx + Math.cos(a2) * wr, wy + Math.sin(a2) * wr); ctx.stroke();
        }
      });
    }
  }
  function todLit() { return (route.environment.timeOfDay || "night") === "night"; }
  function shade(hex, i) {
    var n = parseInt(hex.slice(1), 16), f = 1 - i * 0.07;
    var r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  function roundRect(x, y, w, h, r) {
    var ctx = vctx; ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  /* ---------- main loop ---------- */
  var lastT = performance.now();
  function frame(now) {
    var dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (mode === "depot") { tickDepot(dt); drawDepot(now); }
    else {
      tick(dt);
      if (S && !finished && cameraMode === "chase") drawExterior(now, false);
      else if (S && !finished && cameraMode === "trackside") drawExterior(now, true);
      else drawScene(now);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);


  /* ---------- Northgate Depot: walkable avatar world ---------- */
  var avatar = { x: 300, y: 470, dir: 1, walk: 0, moving: false };
  var joyVec = { x: 0, y: 0 }, keysDown = {}, depotToastTimer = 0, nearSpot = null;
  var SPOTS = [
    { id: "inspect", x: 430, y: 392, icon: "🔍", label: "Inspect loco" },
    { id: "repair", x: 560, y: 392, icon: "🔧", label: "Repair loco" },
    { id: "fuel", x: 880, y: 392, icon: "⛽", label: "Refuel" },
    { id: "crew", x: 210, y: 250, icon: "👥", label: "Crew board" },
    { id: "route", x: 430, y: 250, icon: "📋", label: "Route board" },
    { id: "equipment", x: 650, y: 250, icon: "🛠️", label: "Equipment shed" },
    { id: "signalbox", x: 880, y: 250, icon: "🚦", label: "Signal box" },
    { id: "cab", x: 735, y: 392, icon: "🚆", label: "Board cab" }
  ];
  function depotToast(msg, secs) {
    var el = $("depot-toast");
    el.innerHTML = msg; el.classList.remove("hidden");
    depotToastTimer = secs || 6;
  }
  function depotHint() {
    if (!save.inspected) return "🎯 Next: walk to the loco and 🔍 Inspect it";
    if (save.condition < 60) return "🎯 Next: 🔧 Repair the loco (" + World.repairCost(save) + " credits)";
    if (save.fuel < 30) return "🎯 Next: ⛽ Refuel at the depot point";
    var a = World.assignmentById(save.assignment);
    return "🎯 Next: 🚆 Board the cab — #" + a.n + " " + a.title + " (📋 route board to change)";
  }
  function enterDepot() {
    mode = "depot"; finished = false; paused = false;
    prepareAssignment();
    S = Sim.createState(route, { aiTrain: World.aiTrainFor(assignment) }); S.lights = true;
    show(null); updateDepotHUD();
    depotToast("🏭 <b>Northgate Depot.</b> Walk with the stick / WASD. " +
      "Inspect, repair, fuel, crew up, pick an assignment, board the cab.", 7);
  }
  function updateDepotHUD() {
    $("depot-stats").textContent = "🪙 " + save.credits + " · 🔧 " + Math.round(save.condition) +
      "% · ⛽ " + Math.round(save.fuel) + "% · 🎖️ " + World.rankFor(World.distinctDone(save));
    $("depot-hint").textContent = depotHint();
  }
  function tickDepot(dt) {
    var vx = joyVec.x, vy = joyVec.y;
    if (keysDown.a || keysDown.arrowleft) vx -= 1;
    if (keysDown.d || keysDown.arrowright) vx += 1;
    if (keysDown.w || keysDown.arrowup) vy -= 1;
    if (keysDown.s || keysDown.arrowdown) vy += 1;
    var mag = Math.hypot(vx, vy);
    avatar.moving = mag > 0.12;
    if (avatar.moving) {
      var speed = 235;
      avatar.x = World.clamp(avatar.x + vx / Math.max(1, mag) * speed * dt, 60, 1140);
      avatar.y = World.clamp(avatar.y + vy / Math.max(1, mag) * speed * dt, 190, 640);
      if (Math.abs(vx) > 0.1) avatar.dir = vx > 0 ? 1 : -1;
      avatar.walk += dt * 9;
    }
    nearSpot = null;
    SPOTS.forEach(function (sp) {
      if (Math.hypot(avatar.x - sp.x, avatar.y - sp.y) < 78) nearSpot = sp;
    });
    var btn = $("btn-interact");
    if (nearSpot) { btn.classList.remove("hidden"); btn.textContent = nearSpot.icon + " " + nearSpot.label; }
    else btn.classList.add("hidden");
    if (depotToastTimer > 0) { depotToastTimer -= dt; if (depotToastTimer <= 0) $("depot-toast").classList.add("hidden"); }
  }
  function depotInteract() {
    if (!nearSpot) return;
    audio(); buzz();
    var id = nearSpot.id;
    if (id === "inspect") {
      save.inspected = true; persist(); ding();
      depotToast("🔍 <b>Inspection:</b> " + World.locoById(save.loco).name +
        " · condition 🔧 " + Math.round(save.condition) + "% · fuel ⛽ " + Math.round(save.fuel) + "%" +
        (save.condition < 70 ? " · ⚠️ tired loco — traction reduced until repaired" : " · fit for service") +
        " · next: #" + assignment.n + " " + assignment.title + ".");
    } else if (id === "repair") {
      var r = World.repair(save); persist();
      depotToast(r.ok ? "🔧 Repaired to " + r.condition + "%" +
        (r.goodwill ? " on depot goodwill (broke-driver rule, no softlock)" : " for 🪙" + r.cost) + "."
        : "🔧 " + r.reason);
      if (r.ok) chime();
    } else if (id === "fuel") {
      var f = World.refuel(save); persist();
      depotToast(f.ok ? "⛽ Fuel " + f.fuel + "%" + (f.goodwill ? " (goodwill splash)" : " for 🪙" + f.cost) + "."
        : "⛽ " + f.reason);
      if (f.ok) chime();
    } else if (id === "crew" || id === "equipment") { renderShop(); show("shop"); return; }
    else if (id === "route") { renderAssignments(); show("assignments"); return; }
    else if (id === "signalbox") {
      depotToast("🚦 <b>Signal box:</b> " + assignment.weather + ", adhesion " +
        Math.round(route.environment.adhesion * 100) + "%. " +
        (assignment.signalMode === "clear" ? "All signals working; freight clear in the Meridian loop."
          : "Opposing freight will occupy the junction block, then clear into the loop — MJ2 stays red until it does. Red means stop: passing it caps your grade at D."));
      ding();
    } else if (id === "cab") {
      var cd = World.canDepart(save);
      if (!cd.ok) { depotToast("⛔ " + cd.reason); return; }
      mode = "career"; openBrief("career"); return;
    }
    updateDepotHUD(); menuStats();
  }
  function drawDepot(now) {
    var W = innerWidth, H = innerHeight, ctx = vctx;
    var camX = World.clamp(avatar.x - W / 2, 0, Math.max(0, 1200 - W));
    var camY = World.clamp(avatar.y - H / 2, 0, Math.max(0, 720 - H));
    if (W >= 1200) camX = (W - 1200) / 2;
    if (H >= 720) camY = (H - 720) / 2;
    function X(x) { return x - camX; } function Y(y) { return y - camY; }
    /* night yard */
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0a1424"); g.addColorStop(0.45, "#101c2e"); g.addColorStop(1, "#0a101c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,.7)";
    for (var i = 0; i < 60; i++) ctx.fillRect(seeded(i) * W, seeded(i + 40) * H * 0.3, 1.6, 1.6);
    ctx.beginPath(); ctx.arc(W * 0.86, H * 0.1, 20, 0, 7); ctx.fillStyle = "#eef4fb"; ctx.fill();
    /* yard ground + concrete apron */
    ctx.fillStyle = "#16202f"; ctx.fillRect(X(30), Y(170), 1140, 500);
    ctx.strokeStyle = "rgba(140,170,220,.16)"; ctx.lineWidth = 1;
    for (var gx = 30; gx < 1170; gx += 60) { ctx.beginPath(); ctx.moveTo(X(gx), Y(170)); ctx.lineTo(X(gx), Y(670)); ctx.stroke(); }
    for (var gy = 170; gy < 670; gy += 60) { ctx.beginPath(); ctx.moveTo(X(30), Y(gy)); ctx.lineTo(X(1170), Y(gy)); ctx.stroke(); }
    /* depot building with owned extensions */
    ctx.fillStyle = "#1c2a42"; ctx.fillRect(X(90), Y(60), 1020, 130);
    ctx.fillStyle = "#243650"; ctx.fillRect(X(90), Y(60), 1020, 26);
    ctx.fillStyle = "#ffd98a"; ctx.font = "bold 22px Georgia, serif"; ctx.textAlign = "center";
    ctx.fillText("NORTHGATE DEPOT · MERIDIAN LINE", X(600), Y(108));
    ctx.font = "12px system-ui"; ctx.fillStyle = "#9db2cf";
    var ext = [];
    if (World.has(save, "crew-room")) ext.push("crew room");
    if (World.has(save, "workshop")) ext.push("workshop");
    if (World.has(save, "signal-box")) ext.push("signal box");
    if (World.has(save, "canopy")) ext.push("canopy");
    ctx.fillText(ext.length ? "Built: " + ext.join(" · ") : "Empty plots wait for earned buildings (equipment shed)", X(600), Y(132));
    for (var wi = 0; wi < 12; wi++) {
      ctx.fillStyle = wi % 3 ? "#ffe9b0" : "#31435f";
      ctx.fillRect(X(130 + wi * 82), Y(148), 34, 26);
    }
    /* tracks: main + loop */
    [430, 545].forEach(function (ty, ti) {
      ctx.fillStyle = "#101827"; ctx.fillRect(X(30), Y(ty - 16), 1140, 42);
      ctx.fillStyle = "rgba(90,70,50,.9)";
      for (var sx = 40; sx < 1160; sx += 26) ctx.fillRect(X(sx), Y(ty - 12), 5, 34);
      ctx.strokeStyle = "rgba(215,230,248,.9)"; ctx.lineWidth = 2.5;
      [ty - 8, ty + 12].forEach(function (ry) {
        ctx.beginPath(); ctx.moveTo(X(30), Y(ry)); ctx.lineTo(X(1170), Y(ry)); ctx.stroke();
      });
      ctx.fillStyle = "#7e90ab"; ctx.font = "11px system-ui"; ctx.textAlign = "left";
      ctx.fillText(ti ? "MERIDIAN LOOP" : "PLATFORM ROAD", X(44), Y(ty - 24));
    });
    /* inspection pit */
    ctx.fillStyle = "#05080f"; ctx.fillRect(X(360), Y(452), 300, 20);
    ctx.strokeStyle = "#ffb02e"; ctx.setLineDash([8, 6]); ctx.strokeRect(X(360), Y(452), 300, 20); ctx.setLineDash([]);
    /* player train on platform road, freight in loop */
    drawDepotTrain(X(300), Y(442), livery().color, false);
    drawDepotTrain(X(760), Y(557), "#6e5626", true);
    /* lamp posts with light pools */
    [180, 480, 780, 1060].forEach(function (lx) {
      var lg = ctx.createRadialGradient(X(lx), Y(330), 4, X(lx), Y(330), 120);
      lg.addColorStop(0, "rgba(255,205,120,.28)"); lg.addColorStop(1, "transparent");
      ctx.fillStyle = lg; ctx.fillRect(X(lx) - 120, Y(210), 240, 240);
      ctx.strokeStyle = "#39485e"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(X(lx), Y(392)); ctx.lineTo(X(lx), Y(318)); ctx.stroke();
      ctx.beginPath(); ctx.arc(X(lx), Y(312), 8, 0, 7); ctx.fillStyle = "#ffd98a"; ctx.fill();
    });
    /* interactable markers */
    SPOTS.forEach(function (sp) {
      var active = nearSpot && nearSpot.id === sp.id;
      var bob = Math.sin(now / 320 + sp.x) * 4;
      ctx.beginPath(); ctx.arc(X(sp.x), Y(sp.y - 46 + bob), active ? 27 : 22, 0, 7);
      ctx.fillStyle = active ? "rgba(138,109,36,.95)" : "rgba(8,14,24,.88)"; ctx.fill();
      ctx.strokeStyle = "#ffd98a"; ctx.lineWidth = active ? 3 : 1.6; ctx.stroke();
      ctx.font = (active ? 24 : 20) + "px system-ui"; ctx.textAlign = "center";
      ctx.fillText(sp.icon, X(sp.x), Y(sp.y - 38 + bob));
      ctx.font = "bold 12px system-ui"; ctx.fillStyle = active ? "#ffd98a" : "#c3d2e8";
      ctx.fillText(sp.label, X(sp.x), Y(sp.y + 4));
      ctx.beginPath(); ctx.ellipse(X(sp.x), Y(sp.y + 14), 34, 9, 0, 0, 7);
      ctx.strokeStyle = active ? "rgba(255,217,138,.9)" : "rgba(255,217,138,.35)"; ctx.stroke();
    });
    /* crew NPCs wander their posts */
    World.CREW.forEach(function (c, ci) {
      if (!save.crew[c.id]) return;
      var baseX = [250, 520, 640][ci], baseY = [330, 500, 330][ci];
      var nx = baseX + Math.sin(now / 2600 + ci * 2.1) * 55;
      var ny = baseY + Math.cos(now / 3400 + ci) * 16;
      drawPerson(X(nx), Y(ny), ["#7a4a3a", "#3a5a7a", "#4a7a52"][ci], now / 140 + ci, 1);
      ctx.font = "11px system-ui"; ctx.fillStyle = "#c3d2e8"; ctx.textAlign = "center";
      ctx.fillText(c.name.split(" (")[1].replace(")", "") + (save.crewActive[c.id] ? "" : " (off)"), X(nx), Y(ny - 52));
    });
    /* avatar */
    drawPerson(X(avatar.x), Y(avatar.y), "#8a6d24", avatar.moving ? avatar.walk : 0, avatar.dir, true);
    /* rain */
    if (assignment.rain > 0 && !save.settings.reducedMotion) {
      ctx.strokeStyle = "rgba(190,215,245,.35)"; ctx.lineWidth = 1; ctx.beginPath();
      for (var r = 0; r < 70 * assignment.rain; r++) {
        var rx = (seeded(r * 3) * W + now * 0.04) % W, ry2 = (seeded(r * 7) * H + now * 0.45) % H;
        ctx.moveTo(rx, ry2); ctx.lineTo(rx - 2, ry2 + 11);
      }
      ctx.stroke();
    }
  }
  function drawDepotTrain(frontX, railY, color, isAI) {
    var ctx = vctx, carW = 132, carH = 56, gap = 9, cars = isAI ? 3 : 5;
    for (var i = cars - 1; i >= 0; i--) {
      var x = frontX + i * (carW + gap), y = railY - carH - 14;
      ctx.fillStyle = i === 0 ? color : shade(color, i);
      roundRect(x, y, carW, carH, 8); ctx.fill();
      ctx.fillStyle = "rgba(255,217,138,.9)"; ctx.fillRect(x, y + carH * 0.74, carW, 3);
      ctx.fillStyle = "#ffe9b0";
      for (var wi = 0; wi < 6; wi++) ctx.fillRect(x + carW * (0.07 + wi * 0.155), y + carH * 0.22, carW * 0.1, carH * 0.32);
      [0.18, 0.82].forEach(function (f) {
        ctx.beginPath(); ctx.arc(x + carW * f, railY - 8, 10, 0, 7);
        ctx.fillStyle = "#11161f"; ctx.fill(); ctx.strokeStyle = "#8fa6c0"; ctx.stroke();
      });
    }
  }
  function drawPerson(x, y, color, walkPhase, dir, isPlayer) {
    var ctx = vctx, bob = Math.abs(Math.sin(walkPhase)) * 3;
    ctx.beginPath(); ctx.ellipse(x, y + 4, 15, 5, 0, 0, 7);
    ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fill();
    ctx.strokeStyle = "#141c2a"; ctx.lineWidth = 6; ctx.lineCap = "round";
    var swing = Math.sin(walkPhase) * 9;
    ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x + swing * dir, y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x - swing * dir, y); ctx.stroke();
    ctx.fillStyle = color; roundRect(x - 10, y - 44 - bob, 20, 29, 7); ctx.fill();
    if (isPlayer) { ctx.fillStyle = "#ffd98a"; ctx.fillRect(x - 10, y - 30 - bob, 20, 4); }
    ctx.beginPath(); ctx.arc(x, y - 53 - bob, 9, 0, 7); ctx.fillStyle = "#d9b48f"; ctx.fill();
    ctx.fillStyle = "#141c2a"; ctx.fillRect(x - 10, y - 63 - bob, 20, 6);
    ctx.fillRect(x + (dir > 0 ? 4 : -14), y - 58 - bob, 10, 3);
  }

  /* ---------- controls ---------- */
  var lever = $("lever");
  lever.addEventListener("input", function () { leverVal = +lever.value; audio(); });
  function setLever(v) { leverVal = Sim.clamp(v, -100, 100); lever.value = leverVal; }
  $("btn-horn").onclick = function () {
    audio(); hornSound();
    if (!S) return;
    route.events.forEach(function (ev) {
      if (ev.type === "horn" && S.pos >= ev.atM - ev.leadMetres && S.pos <= ev.atM + 60)
        S.hornEvents[ev.id] = "sounded";
    });
  };
  $("btn-lights").onclick = function () { if (S) { S.lights = !S.lights; ding(); updateCabButtons(); } };
  $("btn-doors").onclick = doorButton;
  $("btn-emergency").onclick = function () {
    emergencyOn = !emergencyOn;
    if (emergencyOn) { setLever(-100); dispatch("Emergency brake applied!", 4); tone(160, 0.6, "sawtooth", 0.12); }
    updateCabButtons();
  };
  $("btn-authority").onclick = function () {
    if (S && S.recovery && S.recovery.active && S.recovery.phase === "awaiting-ack") {
      var rr = Sim.acknowledgeRecovery(S);
      if (rr.ok) {
        dispatch("Dispatch: recovery authorised. Proceed at restricted 25 km/h until your tail clears the incident section.", 10);
        ding(); $("btn-authority").classList.add("hidden");
      } else dispatch(rr.reason + ".", 6);
      return;
    }
    var r = Sim.requestAuthority(S);
    if (r.ok) {
      var sig = Sim.nextSignal(S);
      dispatch("Authority granted" + (r.token ? " (" + r.token + ")" : "") + ": pass " +
        (sig ? sig.id : "the failed signal") +
        " at restricted speed, max 25 km/h, and be prepared to stop short of any obstruction. White aspect shown.", 10);
      ding(); $("btn-authority").classList.add("hidden");
    } else dispatch(r.reason + ".", 5);
  };
  $("btn-camera").onclick = function () {
    var order = ["cab", "chase", "trackside"];
    cameraMode = order[(order.indexOf(cameraMode) + 1) % order.length];
    ding(); updateCabButtons();
    prompt("🎥 Camera: " + cameraMode);
  };
  $("btn-reverser").onclick = function () {
    if (S && S.v > 0.5) { prompt("↕️ Reverser only moves at a stand."); return; }
    reverser = reverser === 1 ? 0 : 1; ding(); updateCabButtons();
    prompt(reverser === 1 ? "↕️ Reverser FORWARD — traction available." : "↕️ Reverser NEUTRAL — no traction.");
  };
  $("btn-interact").onclick = depotInteract;
  $("btn-depot-menu").onclick = function () { mode = "menu"; menuStats(); show("menu"); };
  /* joystick */
  (function () {
    var joy = $("joy"), knob = $("joy-knob"), active = false;
    function setKnob(dx, dy) { knob.style.transform = "translate(" + dx + "px," + dy + "px)"; }
    function handle(e) {
      var r = joy.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      var mag = Math.hypot(dx, dy), max = 40;
      if (mag > max) { dx = dx / mag * max; dy = dy / mag * max; }
      joyVec.x = dx / max; joyVec.y = dy / max; setKnob(dx, dy);
    }
    joy.addEventListener("pointerdown", function (e) { active = true; joy.setPointerCapture(e.pointerId); handle(e); audio(); });
    joy.addEventListener("pointermove", function (e) { if (active) handle(e); });
    ["pointerup", "pointercancel"].forEach(function (ev) {
      joy.addEventListener(ev, function () { active = false; joyVec.x = 0; joyVec.y = 0; setKnob(0, 0); });
    });
  })();
  $("btn-pause").onclick = pauseGame;
  $("btn-sound").onclick = function () {
    save.settings.sound = !save.settings.sound; persist(); updateCabButtons();
    if (master) master.gain.value = save.settings.sound ? 0.9 : 0;
  };
  function pauseGame() {
    if (!S || finished) return;
    paused = true;
    $("pause-body").innerHTML = "<table class='card'>" +
      "<tr><td>Position</td><td>" + (S.pos / 1000).toFixed(2) + " km</td></tr>" +
      "<tr><td>Elapsed</td><td>" + fmtTime(S.t) + " (due " + fmtTime(route.timetable.arrivalTargetSeconds) + ")</td></tr>" +
      "<tr><td>Stops made</td><td>" + S.stops.length + " / " + assignment.stops.length + "</td></tr>" +
      "<tr><td>Camera / reverser</td><td>" + cameraMode + " / " + (reverser === 1 ? "Forward" : "Neutral") + "</td></tr>" +
      "<tr><td>Infringements</td><td>" + S.violations.length + "</td></tr></table>" +
      "<p class='fineprint'>Signals: 🟢 clear · 🟡 approach ≤60 by next · 🟡🟡 caution ≤40 by next · 🔴 stop · ⚪ restricted ≤25.</p>";
    show("pause");
  }
  $("btn-resume").onclick = function () { paused = false; show(null); };
  $("btn-restart").onclick = function () { startRun(mode); };
  $("btn-quit").onclick = function () { paused = false; enterDepot(); };
  $("btn-again").onclick = function () { startRun(mode === "training" ? "training" : "career"); };
  $("btn-todepot").onclick = function () { enterDepot(); };

  document.addEventListener("keyup", function (e) { keysDown[e.key.toLowerCase()] = false; });
  document.addEventListener("keydown", function (e) {
    keysDown[e.key.toLowerCase()] = true;
    if (mode === "depot") {
      if (e.key.toLowerCase() === "e" || e.key === "Enter") depotInteract();
      if (e.key === "Escape") { mode = "menu"; menuStats(); show("menu"); }
      if (["arrowup","arrowdown","arrowleft","arrowright"," "].indexOf(e.key.toLowerCase()) >= 0) e.preventDefault();
      return;
    }
    if (!S || paused || finished) { if (e.key === "Escape" && paused) $("btn-resume").click(); return; }
    var k = e.key.toLowerCase();
    if (k === "w" || k === "arrowup") { setLever(leverVal + 10); e.preventDefault(); }
    else if (k === "s" || k === "arrowdown") { setLever(leverVal - 10); e.preventDefault(); }
    else if (k === " ") { setLever(-80); e.preventDefault(); }
    else if (k === "x") $("btn-emergency").click();
    else if (k === "h") $("btn-horn").click();
    else if (k === "l") $("btn-lights").click();
    else if (k === "d") doorButton();
    else if (k === "c") $("btn-camera").click();
    else if (k === "r") $("btn-reverser").click();
    else if (k === "escape" || k === "p") pauseGame();
  });

  /* ---------- menu wiring ---------- */
  function openBrief(m) {
    mode = m;
    prepareAssignment();
    $("brief-title").textContent = "#" + assignment.n + " " + assignment.title;
    $("brief-body").innerHTML = briefHTML();
    show("brief");
  }
  $("btn-depot").onclick = function () { audio(); enterDepot(); };
  $("btn-assignments").onclick = function () { renderAssignments(); show("assignments"); };
  $("btn-career").onclick = function () { openBrief("career"); };
  $("btn-free").onclick = function () {
    var opts = [
      { name: "Clear night", adhesion: 1.0, rain: 0 },
      { name: "Light rain", adhesion: 0.85, rain: 0.6 },
      { name: "Storm coast", adhesion: 0.72, rain: 1 }
    ];
    var idx = opts.findIndex(function (o) { return o.name === weather.name; });
    weather = opts[(idx + 1) % opts.length];
    $("btn-free").textContent = "🌙 Free Drive — " + weather.name + " (tap to change, then briefing ↓)";
    openBrief("free");
  };
  $("btn-depart").onclick = function () { audio(); startRun(mode); };
  $("btn-training").onclick = function () { show("training"); };
  $("btn-training-run").onclick = function () {
    save.assignment = "a01-night-mail"; audio(); startRun("training");
  };
  $("btn-shop").onclick = function () { renderShop(); show("shop"); };
  $("btn-settings").onclick = function () { syncSettings(); show("settings"); };
  document.querySelectorAll("[data-back]").forEach(function (b) {
    b.onclick = function () {
      if (mode === "depot") { show(null); updateDepotHUD(); }
      else { menuStats(); show("menu"); }
    };
  });
  function renderAssignments() {
    $("assignments-body").innerHTML =
      "<p class='tagline'>🎖️ " + World.rankFor(World.distinctDone(save)) + " · " +
      World.distinctDone(save) + "/12 complete · 🪙 " + save.credits +
      " credits. Finish one to unlock the next. Replay pays 60%.</p>" +
      World.ASSIGNMENTS.map(function (a) {
        var unlocked = World.assignmentUnlocked(save, a);
        var done = save.done[a.id], best = save.best[a.id];
        var sel = save.assignment === a.id;
        return "<div class='assign-item" + (unlocked ? "" : " locked") + (sel ? " selected" : "") + "'>" +
          "<div class='grow'><b>#" + a.n + " " + a.title + "</b> " +
          (done ? "✅" : unlocked ? "" : "🔒") +
          "<small>" + a.kind.toUpperCase() + " · " + a.weather + " · stops: " + a.stops.length +
          " · due " + fmtTime(a.targetSeconds) + " · pay 🪙" + a.pay + "+" +
          (best ? " · best " + best.grade + " " + best.score : "") + "<br>" + a.brief + "</small></div>" +
          "<button data-assign='" + a.id + "'" + (unlocked ? "" : " disabled") + ">" +
          (sel ? "Selected ✓" : "Select") + "</button></div>";
      }).join("");
    document.querySelectorAll("[data-assign]").forEach(function (b) {
      b.onclick = function () {
        save.assignment = b.dataset.assign; persist(); prepareAssignment();
        renderAssignments(); menuStats(); chime();
        if (mode === "depot") updateDepotHUD();
      };
    });
  }

  function renderShop() {
    function item(title, desc, btnLabel, disabled, dataAttr) {
      return "<div class='shop-item'><div class='grow'><b>" + title + "</b><small>" + desc +
        "</small></div><button " + dataAttr + (disabled ? " disabled" : "") + ">" + btnLabel + "</button></div>";
    }
    var html = "<p class='tagline'>Balance: <b>🪙 " + save.credits + " Rail Credits</b> · 🔧 " +
      Math.round(save.condition) + "% · ⛽ " + Math.round(save.fuel) + "%</p>";
    html += "<div class='shop-h'>🚆 Locomotives</div>" + World.LOCOS.map(function (l) {
      var owned = save.ownedLocos.indexOf(l.id) >= 0, active = save.loco === l.id;
      var locked = World.distinctDone(save) < l.unlockAfter;
      return item(l.name + (locked ? " 🔒" : ""), l.desc + " " + Math.round(l.massKg / 1000) +
        " t · traction " + l.tractionCap + " · brake " + l.serviceBrake +
        (locked ? " · unlocks after " + l.unlockAfter + " assignments" : ""),
        active ? "In service ✓" : owned ? "Use" : "🪙 " + l.cost,
        active || locked || (!owned && save.credits < l.cost), "data-loco='" + l.id + "'");
    }).join("");
    html += "<div class='shop-h'>👥 Crew (wages per assignment, via ledger)</div>" + World.CREW.map(function (c) {
      var hired = !!save.crew[c.id], active = !!save.crewActive[c.id];
      return item(c.name, c.desc, !hired ? "Hire 🪙" + c.hire : active ? "On duty ✓ (stand down)" : "Off duty (call in)",
        !hired && save.credits < c.hire, "data-crew='" + c.id + "'");
    }).join("");
    html += "<div class='shop-h'>🛠️ Upgrades & depot buildings</div>" + World.UPGRADES.map(function (u) {
      var owned = World.has(save, u.id);
      return item((u.kind === "building" ? "🏗️ " : "") + u.name, u.desc,
        owned ? "Fitted ✓" : "🪙 " + u.cost, owned || save.credits < u.cost, "data-upgrade='" + u.id + "'");
    }).join("");
    html += "<div class='shop-h'>🎨 Liveries</div>" + LIVERIES.map(function (l) {
      var owned = save.owned.indexOf(l.id) >= 0, active = save.livery === l.id;
      return "<div class='shop-item'><div class='swatch' style='background:" + l.color + "'></div>" +
        "<div class='grow'><b>" + l.name + "</b><small>" + l.desc + "</small></div>" +
        "<button data-livery='" + l.id + "'" + ((!owned && save.credits < l.cost) || active ? " disabled" : "") + ">" +
        (active ? "Fitted ✓" : owned ? "Fit" : "🪙 " + l.cost) + "</button></div>";
    }).join("");
    if (save.ledger && save.ledger.length) {
      html += "<div class='shop-h'>🧾 Recent ledger</div>" + save.ledger.slice(-10).reverse().map(function (e) {
        return "<div class='ledger-row'><span>" + e.reason + "</span><b class='" +
          (e.delta >= 0 ? "pos" : "neg") + "'>" + (e.delta >= 0 ? "+" : "") + e.delta +
          "</b><span>🪙 " + e.balance + "</span></div>";
      }).join("");
    }
    $("shop-body").innerHTML = html;
    document.querySelectorAll("[data-loco]").forEach(function (b) {
      b.onclick = function () {
        var l = World.locoById(b.dataset.loco);
        if (save.ownedLocos.indexOf(l.id) < 0) {
          if (!World.buy(save, l.cost, "loco:" + l.id)) return;
          save.ownedLocos.push(l.id);
        }
        save.loco = l.id; save.inspected = false; persist(); prepareAssignment();
        renderShop(); menuStats(); chime();
      };
    });
    document.querySelectorAll("[data-crew]").forEach(function (b) {
      b.onclick = function () {
        var c = World.CREW.filter(function (x) { return x.id === b.dataset.crew; })[0];
        if (!save.crew[c.id]) {
          if (!World.buy(save, c.hire, "hire:" + c.id)) return;
          save.crew[c.id] = true; save.crewActive[c.id] = true;
        } else save.crewActive[c.id] = !save.crewActive[c.id];
        persist(); renderShop(); menuStats(); chime();
      };
    });
    document.querySelectorAll("[data-upgrade]").forEach(function (b) {
      b.onclick = function () {
        var u = World.UPGRADES.filter(function (x) { return x.id === b.dataset.upgrade; })[0];
        if (World.has(save, u.id) || !World.buy(save, u.cost, "upgrade:" + u.id)) return;
        save.upgrades.push(u.id); persist(); prepareAssignment();
        renderShop(); menuStats(); chime();
      };
    });
    document.querySelectorAll("[data-livery]").forEach(function (b) {
      b.onclick = function () {
        var l = LIVERIES.filter(function (x) { return x.id === b.dataset.livery; })[0];
        if (save.owned.indexOf(l.id) < 0) {
          if (!World.buy(save, l.cost, "livery:" + l.id)) return;
          save.owned.push(l.id);
        }
        save.livery = l.id; persist(); renderShop(); menuStats(); chime();
      };
    });
  }

  /* ---------- training / settings ---------- */
  function lamp(kind) {
    var map = { clear: ["", "", "g"], approach: ["", "y", ""], caution: ["y", "y", ""],
                stop: ["r", "", ""], restricted: ["w", "", ""] };
    return "<div class='sig-lamp'>" + map[kind].map(function (c) {
      return "<i class='" + c + "'></i>"; }).join("") + "</div>";
  }
  $("training-body").innerHTML =
    "<p class='tagline'>Six lessons in one guided run: cab basics, smooth power, service braking, " +
    "signal reading, station stops, wet rails &amp; gradients. The Meridian rulebook (fictional):</p>" +
    "<div class='rule'>" + lamp("clear") + "<div><b>Clear (green)</b> — route clear to the next signal. Respect the posted limit.</div></div>" +
    "<div class='rule'>" + lamp("approach") + "<div><b>Approach (yellow)</b> — be at or below <b>60 km/h</b> by the next signal.</div></div>" +
    "<div class='rule'>" + lamp("caution") + "<div><b>Caution (double yellow)</b> — be at or below <b>40 km/h</b> by the next signal, ready to stop.</div></div>" +
    "<div class='rule'>" + lamp("stop") + "<div><b>Stop (red)</b> — never pass it. Passing caps your grade at D. If it's failed, stop and call dispatch.</div></div>" +
    "<div class='rule'>" + lamp("restricted") + "<div><b>Restricted (white)</b> — special authority: maximum <b>25 km/h</b>, stop short of any obstruction.</div></div>" +
    "<div class='p2-steps'>" +
    "<div class='p2-step'><span class='ic'>🛑</span><b>Brake early</b><small>650 m from 100 km/h on wet rail</small></div>" +
    "<div class='p2-step'><span class='ic'>🚉</span><b>Hit the marker</b><small>±5 m = Excellent stop</small></div>" +
    "<div class='p2-step'><span class='ic'>🎚️</span><b>Lever in steps</b><small>Smooth = happy passengers</small></div>" +
    "<div class='p2-step'><span class='ic'>📻</span><b>Emergency?</b><small>Report to dispatch, crawl at 25</small></div></div>" +
    "<details class='notice'><summary>🚦 Interlocking &amp; SPAD rules</summary>" +
    "Every block has one authority token; it stays occupied until the train's <b>tail</b> clears. " +
    "Pass a red (SPAD) or emergency-stop and traction locks until you report to dispatch (📻), " +
    "then proceed at restricted 25 km/h until your tail clears. Fines, wear and fuel hit your ledger.</details>";
  function syncSettings() {
    $("set-sound").checked = save.settings.sound;
    $("set-assist").checked = save.settings.assist;
    $("set-motion").checked = save.settings.reducedMotion;
    $("set-lefty").checked = save.settings.lefty;
    $("set-haptics").checked = save.settings.haptics;
    $("set-sfx").value = Math.round(save.settings.sfxVol * 100);
    $("set-amb").value = Math.round(save.settings.ambVol * 100);
    $("set-camera").value = save.settings.camera;
  }
  [["set-sound", "sound"], ["set-assist", "assist"], ["set-motion", "reducedMotion"], ["set-lefty", "lefty"], ["set-haptics", "haptics"]]
    .forEach(function (pair) {
      $(pair[0]).onchange = function () {
        save.settings[pair[1]] = this.checked; persist(); applySettings();
      };
    });
  $("set-sfx").oninput = function () { save.settings.sfxVol = this.value / 100; persist(); applySettings(); };
  $("set-amb").oninput = function () { save.settings.ambVol = this.value / 100; persist(); applySettings(); };
  $("set-camera").onchange = function () { save.settings.camera = this.value; cameraMode = this.value; persist(); };
  function applySettings() {
    $("cab").classList.toggle("lefty", save.settings.lefty);
    if (master) master.gain.value = save.settings.sound ? 0.9 : 0;
    if (sfxBus) sfxBus.gain.value = save.settings.sfxVol;
    if (ambBus) ambBus.gain.value = save.settings.ambVol;
    updateCabButtons();
  }
  $("btn-reset").onclick = function () {
    if (confirm("Reset Nightline progress, credits, locos, crew and upgrades?")) {
      save = World.blankSave(); persist(); prepareAssignment(); syncSettings(); applySettings(); menuStats();
    }
  };

  prepareAssignment();
  menuStats(); applySettings(); show("menu");
  /* menu backdrop: a parked cab view at Northgate */
  S = Sim.createState(route, { aiTrain: World.aiTrainFor(assignment) }); S.lights = true;

window.__saveNow=function(){try{persist()}catch(e){}};/*save-guard*/
})();
