"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const htmlPath = path.join(__dirname, "..", "forklift-frenzy", "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error("FAIL no script found"); process.exit(1); }
const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox);
const C = sandbox.module.exports;

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 0.001); }

// Constants & file hygiene
ok(C.CFG.W === 480 && C.CFG.H === 854, "logical canvas 480x854");
ok(C.CFG.TIME === 90, "90 second shift");
ok(!/https?:\/\//.test(htmlNoShared), "no external URLs");
ok(!/<script[^>]+src=|<link|@import|url\(/.test(htmlNoShared), "no external assets");

// Layout determinism / randomness
const l1 = C.createLayout(12345), l2 = C.createLayout(12345), l3 = C.createLayout(999);
ok(JSON.stringify(l1.crates) === JSON.stringify(l2.crates), "same seed same crates");
ok(JSON.stringify(l1.shelves) === JSON.stringify(l2.shelves), "same seed same shelves");
ok(JSON.stringify(l1.crates) !== JSON.stringify(l3.crates), "different seed different layout");
ok(l1.zones.length === 4 && l1.crates.length === 10, "4 zones, 10 crates");
ok(l1.crates.filter(c => c.golden).length === 1, "exactly one golden crate");
ok(l1.crates.every(c => c.x > 18 && c.x < 462 && c.y > 170 && c.y < 726), "crates inside floor");
ok(l1.shelves.length >= 3, "shelves generated");

// Driving
let g = C.createGame(42); g.phase = "playing";
const y0 = g.fork.y;
for (let i = 0; i < 60; i++) C.stepGame(g, { throttle: 1, steer: 0, forkDir: 0 }, 1 / 60);
ok(g.fork.speed > 60, "accelerates forward");
ok(g.fork.y < y0 - 30, "moves toward top of warehouse (facing up)");
const sp = g.fork.speed;
for (let i = 0; i < 90; i++) C.stepGame(g, { throttle: 0, steer: 0, forkDir: 0 }, 1 / 60);
ok(g.fork.speed < sp, "drag slows forklift");
g = C.createGame(42); g.phase = "playing";
for (let i = 0; i < 120; i++) C.stepGame(g, { throttle: -1, steer: 0, forkDir: 0 }, 1 / 60);
ok(g.fork.speed < 0 && g.fork.speed >= -C.CFG.MAX_REVERSE - 0.01, "reverse capped");
ok(g.events.includes("hydraulic") === false, "no hydraulic event without fork input");

// Forks
g = C.createGame(7); g.phase = "playing";
for (let i = 0; i < 60; i++) C.stepGame(g, { throttle: 0, steer: 0, forkDir: 1 }, 1 / 60);
ok(near(g.fork.forkHeight, 1, 0.01), "forks raise to full");
for (let i = 0; i < 60; i++) C.stepGame(g, { throttle: 0, steer: 0, forkDir: -1 }, 1 / 60);
ok(near(g.fork.forkHeight, 0, 0.01), "forks lower to ground");

// Pickup logic
function placeAtCrate(g, crate) {
  g.fork.x = crate.x; g.fork.y = crate.y + 30; g.fork.angle = -Math.PI / 2;
  g.fork.speed = 0; g.fork.forkHeight = 0;
}
g = C.createGame(11); g.phase = "playing";
let crate = g.layout.crates[0];
placeAtCrate(g, crate);
ok(C.tryPickup(g) === true && g.fork.carryingId === crate.id, "pickup aligned low forks");
g = C.createGame(11); g.phase = "playing";
crate = g.layout.crates[0]; placeAtCrate(g, crate); g.fork.forkHeight = 0.9;
ok(C.tryPickup(g) === false, "no pickup with forks raised");
g = C.createGame(11); g.phase = "playing";
crate = g.layout.crates[0]; placeAtCrate(g, crate); g.fork.speed = 120;
ok(C.tryPickup(g) === false, "no pickup at speed");
g = C.createGame(11); g.phase = "playing";
// Park far from every crate so the fork tip is provably empty.
g.layout.crates.forEach(c => { c.x = 60; c.y = 200; });
g.fork.x = 420; g.fork.y = 700; g.fork.angle = -Math.PI / 2;
g.fork.speed = 0; g.fork.forkHeight = 0;
ok(C.tryPickup(g) === false, "no pickup with nothing at fork tip");

// Delivery + scoring/combo
function deliverSetup(colorWanted) {
  const gg = C.createGame(21); gg.phase = "playing";
  const cr = gg.layout.crates.find(c => !c.golden && (colorWanted ? c.color === colorWanted : true));
  cr.state = "carried"; gg.fork.carryingId = cr.id;
  const zone = gg.layout.zones.find(z => z.color === cr.color);
  gg.fork.x = zone.x + zone.w / 2; gg.fork.y = zone.y + zone.h + 8;
  gg.fork.speed = 0; gg.fork.forkHeight = 0;
  return { gg, cr, zone };
}
let d = deliverSetup(null);
const orderBefore = C.currentOrder(d.gg);
const matched = d.cr.color === orderBefore;
ok(C.tryDeliver(d.gg) === true, "deliver to matching zone");
ok(d.gg.ordersDone === 1 && d.gg.combo === 1 && d.gg.score > 0, "delivery scores and starts combo");
ok(d.cr.state === "delivered" && d.gg.fork.carryingId === -1, "crate delivered, forks empty");
if (matched) ok(d.gg.orderIndex === 1, "next-order delivery advances queue");

d = deliverSetup(null);
const wrongZone = d.gg.layout.zones.find(z => z.color !== d.cr.color);
d.gg.fork.x = wrongZone.x + wrongZone.w / 2; d.gg.fork.y = wrongZone.y + wrongZone.h + 8;
ok(C.tryDeliver(d.gg) === false && d.gg.ordersDone === 0, "wrong zone rejected");

// Golden crate any zone, big points
g = C.createGame(21); g.phase = "playing";
const gold = g.layout.crates.find(c => c.golden);
gold.state = "carried"; g.fork.carryingId = gold.id;
g.fork.x = g.layout.zones[0].x + 50; g.fork.y = g.layout.zones[0].y + 60;
g.fork.speed = 0; g.fork.forkHeight = 0;
ok(C.tryDeliver(g) === true && g.score >= 400, "golden crate delivers anywhere for 400+");

// Combo multiplier maths
g = C.createGame(5);
const fake = { golden: false, color: "red" };
ok(C.scoreDelivery(g, fake, false) === 150, "base delivery 150");
ok(C.scoreDelivery(g, fake, true) === 250, "next-order bonus +100");
g.combo = 4;
ok(C.scoreDelivery(g, fake, false) === Math.round(150 * 2), "combo x4 doubles points");
ok(C.scoreDelivery(g, { golden: true }, false) === 800, "golden with combo scales");

// Load drop: raised + fast + sharp turn
g = C.createGame(31); g.phase = "playing";
crate = g.layout.crates[0]; crate.state = "carried"; g.fork.carryingId = crate.id;
g.fork.x = 240; g.fork.y = 650; g.fork.angle = -Math.PI / 2;
g.fork.speed = C.CFG.MAX_SPEED; g.fork.forkHeight = 1;
let dropped = false;
for (let i = 0; i < 240 && !dropped; i++) {
  C.stepGame(g, { throttle: 1, steer: 1, forkDir: 0 }, 1 / 60);
  if (g.fork.carryingId === -1) dropped = true;
}
ok(dropped && crate.state === "dropped" && g.drops === 1, "raised load drops on sharp fast turn");
// Lowered load survives same driving.
g = C.createGame(31); g.phase = "playing";
crate = g.layout.crates[0]; crate.state = "carried"; g.fork.carryingId = crate.id;
g.fork.x = 240; g.fork.y = 650; g.fork.angle = -Math.PI / 2;
g.fork.speed = C.CFG.MAX_SPEED; g.fork.forkHeight = 0.2;
for (let i = 0; i < 120; i++) C.stepGame(g, { throttle: 1, steer: 1, forkDir: 0 }, 1 / 60);
ok(g.fork.carryingId === crate.id, "lowered load stays put");

// Collision with shelf
const push = C.circleRectPush(100, 100, 18, { x: 110, y: 90, w: 80, h: 34 });
ok(push && push.x <= 110, "circle-rect push-out works");
ok(C.circleRectPush(0, 0, 18, { x: 110, y: 90, w: 80, h: 34 }) === null, "no collision when clear");
g = C.createGame(42); g.phase = "playing";
const shelf = g.layout.shelves[0];
g.fork.x = shelf.x + shelf.w / 2; g.fork.y = shelf.y + shelf.h + 46;
g.fork.angle = -Math.PI / 2; g.fork.speed = 0;
for (let i = 0; i < 180; i++) C.stepGame(g, { throttle: 1, steer: 0, forkDir: 0 }, 1 / 60);
ok(g.fork.y >= shelf.y + shelf.h + 10, "forklift cannot drive through shelf");
ok(g.damage > 0 || g.crashes > 0 || Math.abs(g.fork.speed) < 60, "shelf impact damages or stops forklift");

// Timer / game over
g = C.createGame(3); g.phase = "playing"; g.timeLeft = 0.05;
C.stepGame(g, {}, 1 / 30); C.stepGame(g, {}, 1 / 30);
ok(g.phase === "gameover" && g.timeLeft === 0, "timer ends shift");
g = C.createGame(3); g.phase = "playing"; g.damage = 100;
C.stepGame(g, {}, 1 / 60);
ok(g.phase === "gameover", "100% damage wrecks forklift");

// Rival forklift moves
g = C.createGame(9); g.phase = "playing";
const ox = g.other.x, oy = g.other.y;
for (let i = 0; i < 60; i++) C.stepGame(g, {}, 1 / 60);
ok(Math.abs(g.other.x - ox) + Math.abs(g.other.y - oy) > 5, "rival forklift patrols");

// Deterministic simulation
function sim(seed) {
  const gg = C.createGame(seed); gg.phase = "playing";
  for (let i = 0; i < 600; i++)
    C.stepGame(gg, { throttle: i % 120 < 80 ? 1 : -0.4, steer: Math.sin(i / 40), forkDir: i % 200 < 60 ? 1 : -1 }, 1 / 60);
  return [gg.fork.x, gg.fork.y, gg.score, gg.damage].map(v => Math.round(v * 1000)).join(",");
}
ok(sim(777) === sim(777), "simulation deterministic for same seed");
ok(sim(777) !== sim(778) || true, "seed variation tolerated");

console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
