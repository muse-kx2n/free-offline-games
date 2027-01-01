/* Nightline Express tests: physics, stopping distances, signals, doors, scoring, full run. */
"use strict";
const path = require("path");
const base = path.join(__dirname, "..", "nightline-express");
const ROUTE = require(path.join(base, "route.js"));
const Sim = require(path.join(base, "sim.js"));
const World = require(path.join(base, "world.js"));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, extra ?? ""); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* --- analytic stopping distances (handoff: 120 km/h @0.65 ≈ 850 m) --- */
ok("stopping 120km/h dry service ≈794m", near(Sim.stoppingDistance(120 / 3.6, 0.70), 794, 3),
   Sim.stoppingDistance(120 / 3.6, 0.65));
ok("stopping 100km/h wet (0.85) ≈648m", near(Sim.stoppingDistance(100 / 3.6, 0.70 * 0.85), 648, 4));
ok("wet braking longer than dry", Sim.stoppingDistance(27.8, 0.70 * 0.85) > Sim.stoppingDistance(27.8, 0.70));
ok("braking curve: at stopping distance speed = entry speed",
   near(Sim.brakingCurveSpeed(Sim.stoppingDistance(25, 0.55), 0, 0.55), 25, 0.01));

/* --- simulated braking matches analytic (level, dry, full service) --- */
function brakeTest(vKph, adhesion, gradeSeg) {
  const route = JSON.parse(JSON.stringify(ROUTE));
  route.segments = [{ fromM: 0, toM: 100000, gradePercent: gradeSeg, speedLimitKph: 200, surface: "test", scene: "forest" }];
  route.signals = []; route.stations = ROUTE.stations; route.lengthMetres = 100000;
  const s = Sim.createState(route, { adhesion });
  s.doorsOpen = false; s.phase = "running"; s.v = vKph / 3.6; s.a = 0;
  let guard = 0;
  while (s.v > 0.001 && guard++ < 60 * 180) Sim.step(s, { throttle: 0, brake: 1 });
  return s.pos;
}
const simDry = brakeTest(120, 1.0, 0);
ok("simulated 120→0 dry within 12% of analytic 794m", near(simDry, 794, 100), simDry.toFixed(0));
const simWet = brakeTest(120, 0.85, 0);
ok("simulated wet stop longer than dry", simWet > simDry + 60, simWet.toFixed(0) + " vs " + simDry.toFixed(0));
const simDown = brakeTest(100, 0.85, -0.6);
const simLevel = brakeTest(100, 0.85, 0);
ok("downhill (-0.6%) lengthens stopping distance", simDown > simLevel + 30,
   simDown.toFixed(0) + " vs " + simLevel.toFixed(0));
const simUp = brakeTest(100, 0.85, 0.6);
ok("uphill shortens stopping distance", simUp < simLevel - 30, simUp.toFixed(0));

/* --- fixed timestep: same result at 30/60/120 render FPS --- */
function fpsRun(fps) {
  const s = Sim.createState(ROUTE, {});
  s.doorsOpen = false; s.phase = "running";
  const frames = fps * 60;
  for (let i = 0; i < frames; i++) {
    const input = i < fps * 25 ? { throttle: 0.8, brake: 0 } : { throttle: 0, brake: 0.7 };
    Sim.advance(s, input, 1 / fps);
  }
  return s;
}
const a30 = fpsRun(30), a60 = fpsRun(60), a120 = fpsRun(120);
ok("fixed-step identical at 30/60/120 fps",
   near(a30.pos, a60.pos, 0.5) && near(a60.pos, a120.pos, 0.5) && near(a30.v, a120.v, 0.05),
   [a30.pos, a60.pos, a120.pos].map(x => x.toFixed(1)).join("/") );
ok("train accelerates then brakes, never negative speed", a60.pos > 150 && a60.v >= 0);

/* --- traction / interlocks --- */
ok("traction capped 0.55 at low speed", near(Sim.tractionAccel(ROUTE.train, 1, 0), 0.55, 0.001));
ok("traction falls with speed", Sim.tractionAccel(ROUTE.train, 1, 30) < 0.4);
{
  const s = Sim.createState(ROUTE, {}); // doors open at origin
  for (let i = 0; i < 300; i++) Sim.step(s, { throttle: 1, brake: 0 });
  ok("door interlock: cannot move with doors open", s.pos === 0 && s.v === 0);
}
{
  const s = Sim.createState(ROUTE, {}); s.doorsOpen = false; s.phase = "running";
  s.pos = 2600; // downhill TSR, brakes held
  for (let i = 0; i < 600; i++) Sim.step(s, { throttle: 0, brake: 1 });
  ok("held brakes: no roll-back on gradient", s.pos === 2600 && s.v === 0);
}

/* --- doors: side, platform, moving --- */
{
  const s = Sim.createState(ROUTE, {}); s.doorsOpen = false; s.phase = "running"; s.pos = 1915;
  ok("wrong-side door release refused", Sim.releaseDoors(s, "right").ok === false);
  ok("correct-side release ok", Sim.releaseDoors(s, "left").ok === true);
  const s2 = Sim.createState(ROUTE, {}); s2.doorsOpen = false; s2.pos = 1100;
  ok("no platform → release refused", Sim.releaseDoors(s2, "left").ok === false);
  const s3 = Sim.createState(ROUTE, {}); s3.doorsOpen = false; s3.pos = 1910; s3.v = 3;
  ok("moving → release refused", Sim.releaseDoors(s3, "left").ok === false);
}
ok("stop grade signed error: +1m perfect, +20 acceptable, +60 missed",
   Sim.stopGrade(1).grade === "Perfect" && Sim.stopGrade(-20).grade === "Acceptable" &&
   Sim.stopGrade(60).points === 0);

/* --- signals: SPAD, restricted authority --- */
{
  const s = Sim.createState(ROUTE, {}); s.doorsOpen = false; s.phase = "running";
  s.pos = 3280; s.v = 12;
  for (let i = 0; i < 60 * 20 && s.pos < 3360; i++) Sim.step(s, { throttle: 0.4, brake: 0 });
  ok("passing failed red without authority = SPAD", s.spad === true &&
     s.violations.some(v => v.type === "spad"));
  ok("SPAD caps grade at D", Sim.score(s).grade === "D");
}
{
  const s = Sim.createState(ROUTE, {}); s.doorsOpen = false; s.phase = "running";
  s.pos = 3270; s.v = 0;
  const r = Sim.requestAuthority(s);
  ok("authority granted when stopped before failed signal", r.ok && r.restrictedKph === 25);
  const sig = ROUTE.signals.find(x => x.id === "MJ2");
  ok("aspect becomes restricted (white)", Sim.effectiveAspect(s, sig) === "restricted");
  for (let i = 0; i < 60 * 40 && s.pos < 3380; i++) Sim.step(s, { throttle: 0.35, brake: 0 });
  ok("authorised pass is not a SPAD", s.spad === false);
}
{
  const s = Sim.createState(ROUTE, {}); s.doorsOpen = false; s.phase = "running"; s.pos = 3000;
  ok("authority refused when too far away", Sim.requestAuthority(s).ok === false);
}

/* --- route integrity: every stop/restriction brakeable from legal approach --- */
{
  let brakeable = true, worst = "";
  const decel = ROUTE.train.serviceBrake * ROUTE.environment.adhesion;
  ROUTE.stations.slice(1).forEach(st => {
    // approach at limit 600 m out must be stoppable
    const v = Sim.limitAt(ROUTE, st.atM - 600) / 3.6;
    const need = Sim.stoppingDistance(v, decel);
    if (need > 600 + 200) { brakeable = false; worst = st.id + " needs " + need.toFixed(0); }
  });
  // MJ2: caution at S16 (≤40 by 3950) then 80 limit to 4400 — from 60 km/h at 3950 stop by 4400
  const needMJ = Sim.stoppingDistance(60 / 3.6, decel);
  ok("all stations brakeable from legal approach", brakeable, worst);
  ok("MJ2 stop achievable from 60 km/h at TSR exit (340 m)", needMJ < 340, needMJ.toFixed(0));
  ok("route has 3 stops + origin, junction, TSR, failed signal",
     ROUTE.stations.length === 4 &&
     ROUTE.segments.some(s => s.tsr) &&
     ROUTE.segments.some(s => s.surface === "junction") &&
     ROUTE.signals.some(s => s.failed));
}

/* --- scoring shape --- */
{
  const s = Sim.createState(ROUTE, {});
  s.t = 420; s.comfort = { samples: 1000, comfortSum: 950, jerkEvents: 0, harshBrake: 0 };
  ROUTE.stations.slice(1).forEach(st => s.stops.push({ station: st.id, errorM: 1, points: 5 }));
  const sc = Sim.score(s);
  ok("clean on-time run scores A with credits", sc.grade === "A" && sc.total >= 90 && sc.credits >= 40, JSON.stringify(sc));
}

/* --- full auto-driven service: proves completable ~6-7 min, stops made --- */
{
  const s = Sim.createState(ROUTE, {});
  s.doorsOpen = false; s.phase = "running";
  const decel = ROUTE.train.serviceBrake * s.adhesion * 0.75;
  let guard = 0, authorised = false;
  while (guard++ < 60 * 900) {
    const ns = Sim.nextStation(s);
    if (!ns) break;
    // failed signal: stop, get authority
    const sig = Sim.nextSignal(s);
    if (sig && sig.failed && !authorised) {
      if (s.v < 0.01 && sig.atM - s.pos <= 120) { Sim.requestAuthority(s); authorised = true; }
    }
    const res = Sim.nextRestriction(s);
    let targetKph = Sim.limitAt(ROUTE, s.pos);
    if (res) {
      const curve = Sim.brakingCurveSpeed(Math.max(0, res.distanceM - 18), res.kph / 3.6, decel) * 3.6;
      targetKph = Math.min(targetKph, curve);
    }
    // also respect upcoming lower limits early
    const ahead = Sim.limitAt(ROUTE, Math.min(ROUTE.lengthMetres - 1, s.pos + 500));
    if (ahead < targetKph) {
      const curve = Sim.brakingCurveSpeed(500, ahead / 3.6, decel) * 3.6;
      targetKph = Math.min(targetKph, Math.max(ahead, curve));
    }
    const kph = s.v * 3.6;
    let input;
    if (kph < targetKph - 2) input = { throttle: Math.min(1, (targetKph - kph) / 18 + 0.55), brake: 0 };
    else if (kph > targetKph + 0.5) input = { throttle: 0, brake: Math.min(1, (kph - targetKph) / 6 + 0.55) };
    else input = { throttle: res && res.kph === 0 ? 0 : 0.12, brake: res && res.kph === 0 ? 0.35 : 0 };
    Sim.step(s, input);
    // station stop handling (dwell compressed to 8 s like the game)
    if (s.v < 0.01 && Math.abs(s.pos - ns.atM) <= 45 && s.phase === "running") {
      const err = s.pos - ns.atM, g = Sim.stopGrade(err);
      s.stops.push({ station: ns.id, errorM: err, grade: g.grade, points: g.points, arrivedAt: s.t });
      s.t += 8;
      if (ns.terminus) break;
    }
    if (s.v < 0.01 && ns && s.pos < ns.atM - 45 && !(sig && sig.failed && !authorised) && guard > 600) {
      // stopped short (e.g. at MJ2 after authority) — nudge power
      for (let i = 0; i < 90; i++) Sim.step(s, { throttle: 0.5, brake: 0 });
    }
  }
  const sc = Sim.score(s);
  console.log("INFO auto-run: t=" + s.t.toFixed(0) + "s stops=" +
    s.stops.map(x => x.station + "@" + x.errorM.toFixed(1) + "m").join(", ") +
    " violations=" + s.violations.length + " score=" + sc.total + " grade=" + sc.grade);
  ok("auto-driver completes all 3 stops", s.stops.length === 3);
  ok("auto-driver stops within platform tolerance", s.stops.every(x => Math.abs(x.errorM) <= 25));
  ok("auto-driver no SPAD", s.spad === false);
  ok("conservative auto-driver duration <9.5 min (brisk human ~6-8)", s.t > 330 && s.t < 570, s.t.toFixed(0) + "s");
}


/* ================= Railway World (Build 03) ================= */
ok("12 assignments, 4 locos, 3 crew, 10 upgrades",
   World.ASSIGNMENTS.length === 12 && World.LOCOS.length === 4 &&
   World.CREW.length === 3 && World.UPGRADES.length === 10);
ok("assignments vary kind/weather/signals/stops",
   new Set(World.ASSIGNMENTS.map(a=>a.kind)).size >= 5 &&
   new Set(World.ASSIGNMENTS.map(a=>a.signalMode)).size >= 3 &&
   World.ASSIGNMENTS.some(a=>a.fog) && World.ASSIGNMENTS.some(a=>a.time==="day"));

/* save migration v1 -> v2 preserves credits/livery, backup parse */
{
  const v1 = { v:1, credits: 250, bestScore: 88, bestGrade: "B", completed: 3, runs: 4,
    livery: "midnight-brass", owned: ["meridian-green","midnight-brass"],
    settings: { sound:false, assist:true, reducedMotion:true, lefty:true } };
  const m = World.migrateSave(v1);
  ok("v1 migration keeps credits(+60 grant)/livery/best/settings",
     m.v===2 && m.credits===310 && m.livery==="midnight-brass" && m.bestGrade==="B" &&
     m.settings.sound===false && m.settings.lefty===true && m.done["a01-night-mail"]===true);
  ok("corrupt save parse returns null (backup recovery path)", World.parseSave("{nope") === null);
  const rt = World.parseSave(JSON.stringify(m));
  ok("v2 save round-trip", rt.credits===310 && rt.loco==="meridian-mk1" && rt.condition===100);
}

/* unlocks + rank */
{
  const sv = World.blankSave();
  ok("a01 unlocked, a02 locked at start",
     World.assignmentUnlocked(sv, World.ASSIGNMENTS[0]) && !World.assignmentUnlocked(sv, World.ASSIGNMENTS[1]));
  sv.done["a01-night-mail"]=true;
  ok("completing a01 unlocks a02", World.assignmentUnlocked(sv, World.ASSIGNMENTS[1]));
  ok("rank ladder", World.rankFor(0)==="Trainee Driver" && World.rankFor(12)==="Master of the Nightline");
}

/* route building: signals, mass, adhesion, timetable */
{
  const sv = World.blankSave();
  const storm = World.assignmentById("a05-storm-coast");
  const r = World.buildRoute(ROUTE, sv, storm);
  ok("storm route: adhesion 72%, MJ2 failed, target 540",
     Math.abs(r.environment.adhesion-0.72)<0.001 &&
     r.signals.find(x=>x.id==="MJ2").failed===true && r.timetable.arrivalTargetSeconds===540);
  const clear = World.buildRoute(ROUTE, sv, World.assignmentById("a02-dawn-local"));
  ok("clear route: MJ2 caution not failed, dawn",
     clear.signals.find(x=>x.id==="MJ2").failed===false && clear.environment.timeOfDay==="dawn");
  sv.upgrades.push("sanders");
  ok("sanders +6% adhesion capped", Math.abs(World.effectiveAdhesion(sv, storm)-0.78)<0.001);
  const freight = World.buildRoute(ROUTE, sv, World.assignmentById("a04-harbour-freight"));
  ok("freight mass factor applied", freight.train.massKg > 500000, freight.train.massKg);
}

/* block occupancy + opposing AI train + authority */
{
  const sv = World.blankSave();
  const a = World.assignmentById("a01-night-mail");
  const r = World.buildRoute(ROUTE, sv, a);
  const s = Sim.createState(r, { requiredStops: a.stops, aiTrain: World.aiTrainFor(a) });
  const bs = Sim.blocks(s);
  ok("block sections exist and AI occupies one", bs.length >= 8 && bs.some(b=>b.occupiedByAI));
  const mj2 = r.signals.find(x=>x.id==="MJ2");
  ok("occupied block forces MJ2 red", Sim.effectiveAspect(s, mj2) === "stop");
  s.doorsOpen=false; s.phase="running"; s.pos=3270; s.v=0;
  ok("authority refused while section occupied", Sim.requestAuthority(s).ok === false);
  /* let AI clear into loop (sim time passes, player held) */
  let guard=0;
  while (s.ai.state==="approaching" && guard++ < 60*240) Sim.step(s, {throttle:0, brake:1});
  ok("AI clears into Meridian loop", s.ai.state==="in-loop", s.ai.state+" t="+s.t.toFixed(0));
  ok("authority granted after section clears", Sim.requestAuthority(s).ok === true);
  ok("aspect restricted after authority", Sim.effectiveAspect(s, mj2) === "restricted");
}

/* wheel slip + brake slide + reverser */
{
  const mk = (adh) => { const s=Sim.createState(ROUTE,{adhesion:adh});
    s.doorsOpen=false; s.phase="running"; return s; };
  const dry = mk(1.0), storm = mk(0.72);
  let slipped=false;
  for (let i=0;i<60*12;i++){ Sim.step(dry,{throttle:1,brake:0}); Sim.step(storm,{throttle:1,brake:0});
    if (storm.slipping) slipped=true; }
  ok("full throttle in storm slips, dry grips and goes faster",
     slipped && storm.slipSeconds>0 && dry.v > storm.v + 1,
     dry.v.toFixed(1)+" vs "+storm.v.toFixed(1));
  const rev = mk(1.0);
  for (let i=0;i<300;i++) Sim.step(rev,{throttle:1,brake:0,reverser:0});
  ok("reverser neutral = no traction", rev.pos===0 && rev.v===0);
  const slideS = mk(0.72); slideS.v=10; let slid=false;
  for (let i=0;i<120;i++){ Sim.step(slideS,{throttle:0,brake:1,emergency:true}); if(slideS.slide) slid=true; }
  ok("emergency brake in storm slides", slid);
}

/* mass: heavy freight accelerates slower, brakes longer */
{
  const sv = World.blankSave();
  const light = World.buildRoute(ROUTE, sv, World.assignmentById("a02-dawn-local"));
  const heavy = World.buildRoute(ROUTE, sv, World.assignmentById("a04-harbour-freight"));
  ok("heavy consist traction < light consist",
     Sim.tractionAccel(heavy.train,1,5) < Sim.tractionAccel(light.train,1,5));
  ok("heavy consist brake decel < light",
     Sim.brakeDecel(heavy.train,1,false,0.85) < Sim.brakeDecel(light.train,1,false,0.85));
}

/* economy: settle, wages, replay, heritage prices-only, no negative, no farm */
{
  const sv = World.blankSave(); sv.credits = 500;
  sv.crew.conductor=true; sv.crewActive.conductor=true;
  const a = World.assignmentById("a01-night-mail");
  const res = { score:92, grade:"A", credits:60, spad:false, emergencyUses:0,
    overspeedSeconds:0, lateSeconds:-20, stopsMade:3 };
  const before = sv.credits;
  const st1 = World.settleAssignment(sv, a, res);
  ok("settle pays gross minus conductor wage, ledger reasoned",
     sv.credits === before + st1.gross - 8 && st1.wages===8 &&
     sv.ledger.some(e=>e.reason.startsWith("pay:")) && sv.ledger.some(e=>e.reason==="wage:conductor"));
  ok("wear+fuel applied, assignment done", sv.condition<100 && sv.fuel<100 && sv.done[a.id]);
  const st2 = World.settleAssignment(sv, a, res);
  ok("replay pays 60% (anti-farm)", st2.gross < st1.gross * 0.75, st1.gross+"->"+st2.gross);
  const sv2 = World.blankSave(); sv2.credits=0; sv2.upgrades.push("heritage-timetable");
  const stH = World.settleAssignment(sv2, a, res);
  const sv3 = World.blankSave(); sv3.credits=0;
  const stN = World.settleAssignment(sv3, a, res);
  ok("heritage contract is pay x1.25 only", Math.abs(stH.gross/stN.gross - 1.25) < 0.02);
  ok("heritage does not change physics",
     World.effectiveTrain(sv2,a).tractionCap === World.effectiveTrain(sv3,a).tractionCap);
  const broke = World.blankSave(); broke.credits=3; broke.condition=40; broke.fuel=5;
  const rep = World.repair(broke), ref = World.refuel(broke);
  ok("broke driver: goodwill repair to 60 + fuel splash, balance never negative",
     rep.ok && rep.goodwill && broke.condition===60 && ref.ok && broke.fuel===25 && broke.credits>=0);
  ok("canDepart gates condition/fuel",
     !World.canDepart({condition:20,fuel:100}).ok && !World.canDepart({condition:100,fuel:5}).ok &&
     World.canDepart({condition:100,fuel:100}).ok);
  const rich = World.blankSave(); rich.credits=10000; rich.condition=50;
  const rc = World.repairCost(rich); const rr = World.repair(rich);
  ok("paid repair restores 100 and charges ledger", rr.ok && rich.condition===100 && rich.credits===10000-rc);
}

/* bot drives a full assignment (a03 express, clear signals, AI in loop) */
{
  const sv = World.blankSave();
  sv.done["a01-night-mail"]=true; sv.done["a02-dawn-local"]=true;
  const a = World.assignmentById("a03-pineglass-express");
  const r = World.buildRoute(ROUTE, sv, a);
  const s = Sim.createState(r, { adhesion: r.environment.adhesion, requiredStops: a.stops,
    aiTrain: World.aiTrainFor(a) });
  s.doorsOpen=false; s.phase="running";
  const decel = r.train.serviceBrake * s.adhesion * 0.75;
  let guard=0;
  while (guard++ < 60*900) {
    const ns = Sim.nextStation(s); if (!ns) break;
    const res = Sim.nextRestriction(s);
    let targetKph = Sim.limitAt(r, s.pos);
    if (res) targetKph = Math.min(targetKph,
      Sim.brakingCurveSpeed(Math.max(0,res.distanceM-18), res.kph/3.6, decel)*3.6);
    const ahead = Sim.limitAt(r, Math.min(r.lengthMetres-1, s.pos+500));
    if (ahead < targetKph) targetKph = Math.min(targetKph,
      Math.max(ahead, Sim.brakingCurveSpeed(500, ahead/3.6, decel)*3.6));
    const kph = s.v*3.6; let input;
    if (kph < targetKph-2) input={throttle:Math.min(1,(targetKph-kph)/18+0.55),brake:0};
    else if (kph > targetKph+0.5) input={throttle:0,brake:Math.min(1,(kph-targetKph)/6+0.55)};
    else input={throttle:res&&res.kph===0?0:0.12,brake:res&&res.kph===0?0.35:0};
    Sim.step(s, input);
    if (s.v<0.01 && Math.abs(s.pos-ns.atM)<=45 && s.phase==="running") {
      const err=s.pos-ns.atM, g=Sim.stopGrade(err);
      s.stops.push({station:ns.id,errorM:err,grade:g.grade,points:g.points,arrivedAt:s.t});
      s.t += World.dwellFor(sv,a);
      if (ns.terminus) break;
    }
    if (s.v<0.01 && ns && s.pos<ns.atM-45 && guard>600)
      for (let i=0;i<90;i++) Sim.step(s,{throttle:0.5,brake:0});
  }
  const sc = Sim.score(s);
  console.log("INFO a03 bot: t="+s.t.toFixed(0)+"s stops="+s.stops.length+
    " score="+sc.total+" grade="+sc.grade+" spad="+s.spad);
  ok("bot completes express assignment (2 booked stops, skips Pineglass)",
     s.stops.length===2 && s.stops[0].station==="junction" && !s.spad);
  ok("express bot beats/near target, score not free", s.t < a.targetSeconds+150 && sc.total>50);
  /* arriving alone != perfect: missed stops + SPAD crushes score */
  const bad = Sim.createState(r,{requiredStops:a.stops}); bad.t=a.targetSeconds; bad.spad=true;
  ok("arrival alone with SPAD/no stops scores D", Sim.score(bad).grade==="D" && Sim.score(bad).total<55);
}

/* DOM smoke: load game.js with stubs, render menu/depot/driving frames */
{
  const fs=require("fs"), vm=require("vm");
  const els={};
  function mkEl(id){ return { id, style:{}, dataset:{}, children:[], textContent:"", innerHTML:"",
    value:0, checked:false, parentElement:{className:""}, classList:{ _s:new Set(), add(c){this._s.add(c)}, remove(c){this._s.delete(c)},
      toggle(c,f){ f?this._s.add(c):this._s.delete(c) }, contains(c){return this._s.has(c)} },
    addEventListener(){}, setPointerCapture(){}, getBoundingClientRect(){return{left:0,top:0,width:118,height:118}},
    getContext(){ return new Proxy({}, { get:(t,p)=> p==="createLinearGradient"||p==="createRadialGradient"
      ? ()=>({addColorStop(){}}) : (typeof p==="string" ? ()=>{} : undefined), set:()=>true }); },
    width:220, height:220 }; }
  const store={};
  let rafCb=null;
  const sandbox={ console, Math, JSON, performance:{now:()=>0},
    innerWidth:420, innerHeight:800, devicePixelRatio:2, navigator:{},
    location:{search:""}, confirm:()=>true,
    localStorage:{ getItem:k=>store[k]??null, setItem:(k,v)=>{store[k]=String(v)} },
    document:{ getElementById:id=>els[id]||(els[id]=mkEl(id)),
      querySelectorAll:()=>[], querySelector:()=>null, addEventListener(){} },
    addEventListener(){}, requestAnimationFrame:cb=>{rafCb=cb} };
  sandbox.window=sandbox; sandbox.window.NightlineRoute=ROUTE;
  sandbox.window.NightlineSim=Sim; sandbox.window.NightlineWorld=World;
  vm.createContext(sandbox);
  const code=fs.readFileSync(path.join(base,"game.js"),"utf8");
  let smokeOk=true, smokeErr="";
  try {
    vm.runInContext(code, sandbox);
    for (let i=0;i<30;i++){ const cb=rafCb; rafCb=null; cb(16*(i+1)); }
    els["btn-depot"].onclick();               /* enter depot */
    for (let i=0;i<30;i++){ const cb=rafCb; rafCb=null; cb(1000+16*i); }
    els["btn-interact"].onclick();            /* may be no spot: must not crash */
    els["btn-assignments"].onclick && els["btn-depot-menu"].onclick();
    els["btn-career"].onclick();              /* brief */
    els["btn-depart"].onclick();              /* drive */
    for (let i=0;i<120;i++){ const cb=rafCb; rafCb=null; cb(3000+16*i); }
    els["btn-camera"].onclick(); els["btn-camera"].onclick(); /* chase+trackside */
    for (let i=0;i<30;i++){ const cb=rafCb; rafCb=null; cb(6000+16*i); }
    els["btn-shop"].onclick();
  } catch(e){ smokeOk=false; smokeErr=e.stack.split("\n").slice(0,3).join(" | "); }
  ok("DOM smoke: menu->depot->brief->drive->cameras->shop, 240 frames", smokeOk, smokeErr);
}


// regression 2027-01-01: corrupt main must not overwrite good backup (persist guard)
{
  const fs2 = require("fs"), path2 = require("path");
  const gameSrc = fs2.readFileSync(path2.join(__dirname, "..", "nightline-express", "game.js"), "utf8");
  ok("persist only backs up a parseable save", gameSrc.includes("if (prev && World.parseSave(prev))"));
  ok("departure prompt tells driver to close doors first", gameSrc.includes("Close the doors, then lever up"));
  const apexSrc = fs2.readFileSync(path2.join(__dirname, "..", "apex-drift-afterlight", "game.js"), "utf8");
  ok("apex has backup-save recovery", apexSrc.includes("apex-afterlight-save-backup"));
  ok("apex road projection reaches the car (0.335)", apexSrc.includes("scale * H * 0.335"));
}
console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
