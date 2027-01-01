"use strict";
/* Deep Sea Salvage core tests: extract the game's own script and run it under Node. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const htmlPath = path.join(__dirname, "..", "deep-sea-salvage", "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) { console.error("FAIL no script found"); process.exit(1); }
const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox);
const Core = sandbox.module.exports;
const { CFG, createState, generateLayout, step, depthM, hazardPos } = Core;

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name); }
}
function run(state, input, seconds) {
  const dt = 1 / 120, n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) step(state, input, dt);
  return state;
}

/* constants */
ok(CFG.OXYGEN_MAX === 120, "oxygen is 120 seconds");
ok(CFG.ITEMS === 12 && CFG.CARGO_MAX === 3 && CFG.HULL_MAX === 3, "12 items, cargo 3, hull 3");
ok(!/https?:\/\/|src=|href=/.test(htmlNoShared.replace(/<meta[^>]*>/g, "")), "no external references");
ok(depthM(CFG.SURFACE_Y) === 0 && depthM(CFG.SEABED_Y) > 180, "depth scale sane");

/* layout determinism + random */
const a = generateLayout(42), b = generateLayout(42), c = generateLayout(43);
ok(JSON.stringify(a) === JSON.stringify(b), "same seed = same wreck layout");
ok(JSON.stringify(a) !== JSON.stringify(c), "different seed = different layout");
ok(a.items.length === 12 && a.hazards.length === 6 && a.pockets.length === 4, "layout counts");
ok(a.items.every(i => i.x >= 40 && i.x <= 440 && i.y > 350 && i.y < CFG.SEABED_Y), "items in the wreck field");
const deep = a.items[a.items.length - 1], shallow = a.items[0];
ok(deep.value > shallow.value, "deeper salvage pays more");

/* movement / buoyancy / currents / drag */
let s = createState(7);
const y0 = s.sub.y;
run(s, { x: 0, y: 0 }, 2);
ok(s.sub.y < y0, "buoyancy lifts an idle sub");
s = createState(7);
run(s, { x: 0, y: 1 }, 2);
ok(s.sub.y > y0 + 120, "down thrust descends");
s = createState(7);
run(s, { x: 1, y: 0 }, 2);
ok(s.sub.x > 330 && s.sub.face === 1, "right thrust steers and faces right");
const sp = Math.hypot(s.sub.vx, s.sub.vy);
ok(sp <= CFG.MAX_SPEED + 1, "speed capped by drag/max");
s = createState(7);
run(s, { x: -1, y: 0 }, 6);
ok(s.sub.x >= CFG.SUB_R, "sub stays inside the channel");

/* oxygen drain / refill */
s = createState(7); s.sub.y = 2200; s.sub.vy = 0;
const o2deep0 = s.oxygen; run(s, { x: 0, y: 0.4 }, 5);
const deepDrain = o2deep0 - s.oxygen;
s = createState(7); s.sub.y = 700;
const o2sh0 = s.oxygen; run(s, { x: 0, y: 0.4 }, 5);
ok(deepDrain > (o2sh0 - s.oxygen) * 1.4, "oxygen drains faster deep");
s = createState(7); s.oxygen = 40; s.sub.y = 150;
run(s, { x: 0, y: 0 }, 2);
ok(s.oxygen > 90, "oxygen refills at the surface");
s = createState(7); s.oxygen = 40;
s.sub.x = s.pockets[0].x; s.sub.y = s.pockets[0].y;
run(s, { x: 0, y: 0 }, 2);
ok(s.oxygen > 55, "air pocket refills oxygen");
s = createState(7); s.oxygen = 0.4; s.sub.y = 1500;
run(s, { x: 0, y: 0 }, 2);
ok(s.status === "lost-oxygen", "running out of oxygen ends the dive");

/* grapple collect + cargo cap + bank scoring */
s = createState(11);
const item = s.items[0];
s.sub.x = item.x; s.sub.y = item.y; s.sub.vx = 0; s.sub.vy = 0;
run(s, { x: 0, y: 0 }, 1.2);
ok(s.cargo.length === 1 && item.taken, "hovering grapples and collects salvage");
s.cargo.push(s.items[1], s.items[2]);
s.items[1].taken = s.items[2].taken = true;
const item4 = s.items[3];
s.sub.x = item4.x; s.sub.y = item4.y; s.sub.vx = 0; s.sub.vy = 0;
run(s, { x: 0, y: 0 }, 1.2);
ok(s.cargo.length === CFG.CARGO_MAX && !item4.taken, "full cargo cannot grapple more");
const expected = s.cargo.reduce((sum, i) => sum + i.value, 0);
s.sub.y = 150; s.sub.vy = 0;
run(s, { x: 0, y: 0 }, 0.5);
ok(s.score === expected && s.banked === 3 && s.cargo.length === 0, "surfacing banks cargo for its value");

/* hazard damage */
for (const kind of ["mine", "jelly", "shark"]) {
  s = createState(5);
  const h = s.hazards.find(hz => hz.kind === kind);
  const hp = hazardPos(h, s.time);
  s.sub.x = hp.x; s.sub.y = hp.y; s.sub.vx = 0; s.sub.vy = 0;
  run(s, { x: 0, y: 0 }, 0.2);
  ok(s.hull === CFG.HULL_MAX - 1, kind + " damages the hull");
}
s = createState(5); s.hull = 1;
const mine = s.hazards.find(hz => hz.kind === "mine");
const mp = hazardPos(mine, s.time);
s.sub.x = mp.x; s.sub.y = mp.y;
run(s, { x: 0, y: 0 }, 0.2);
ok(s.status === "lost-hull", "hull reaching zero ends the dive");
s = createState(5);
s.cargo.push(s.items[0]);
const mine2 = s.hazards.find(hz => hz.kind === "mine");
const mp2 = hazardPos(mine2, s.time);
s.sub.x = mp2.x; s.sub.y = mp2.y;
run(s, { x: 0, y: 0 }, 0.2);
ok(s.cargo.length === 0, "mine blast knocks cargo loose");

/* win path: bank everything */
s = createState(9);
s.items.forEach(i => { i.taken = true; });
s.banked = CFG.ITEMS - 1;
s.cargo.push(s.items[0]);
s.sub.y = 150;
run(s, { x: 0, y: 0 }, 0.5);
ok(s.status === "won" && s.banked === CFG.ITEMS, "banking all salvage wins");

/* simulated dive: seek nearest item, surface when full/low — must bank something */
s = createState(20270101);
let guard = 0;
while (s.status === "diving" && guard++ < 120 * 240) {
  let tx = 240, ty = 150;
  const wantSurface = s.cargo.length >= CFG.CARGO_MAX || s.oxygen < 34;
  if (!wantSurface) {
    let bestI = null, bd = 1e18;
    for (const it of s.items) {
      if (it.taken) continue;
      const d = Math.hypot(s.sub.x - it.x, s.sub.y - it.y);
      if (d < bd) { bd = d; bestI = it; }
    }
    if (bestI) { tx = bestI.x; ty = bestI.y; }
    else if (s.cargo.length) { tx = 240; ty = 150; }
  }
  const dx = tx - s.sub.x, dy = ty - s.sub.y, d = Math.hypot(dx, dy) || 1;
  let ix = dx / d, iy = dy / d;
  for (const h of s.hazards) {
    const hp = hazardPos(h, s.time), hd = Math.hypot(s.sub.x - hp.x, s.sub.y - hp.y);
    if (hd < 130) { ix += (s.sub.x - hp.x) / hd * 1.6; iy += (s.sub.y - hp.y) / hd * 1.6; }
  }
  for (const o of s.obstacles) {
    const od = Math.hypot(s.sub.x - o.x, s.sub.y - o.y);
    if (od < o.r + 90) { ix += (s.sub.x - o.x) / od * 1.2; iy += (s.sub.y - o.y) / od * 1.2; }
  }
  const slow = d < 90 ? 0.35 : 1;
  step(s, { x: ix * slow, y: iy * slow, boost: d > 420 }, 1 / 120);
  s.events.length = 0;
}
console.log("simulated dive: status=" + s.status + " banked=" + s.banked + "/" + CFG.ITEMS +
  " score=" + s.score + " hull=" + s.hull + " time=" + s.time.toFixed(0) + "s");
ok(s.banked >= 3, "simulated pilot banks at least one full cargo");
ok(s.score > 0, "simulated pilot scores");

console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
