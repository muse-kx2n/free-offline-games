/* Castlefall Siege tests — node hidden_files/castlefall-siege-test.js */
"use strict";
const E = require("../castlefall-siege/engine.js");
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log("FAIL:", name); } }
function clone(g) { return JSON.parse(JSON.stringify(g)); }

/* --- catalogue shape --- */
ok(E.marker === "castlefall-1", "marker");
ok(E.WORLDS.length === 5, "5 worlds");
let names = new Set();
for (let i = 0; i < 40; i++) {
  const d = E.levelDef(i);
  ok(d.name && !names.has(d.name), "unique level name " + i); names.add(d.name);
  ok(d.ammo.length >= 4 && d.ammo.every(a => E.AMMO[a]), "ammo valid " + i);
  const g = E.createGame(i, E.blankProfile());
  ok(g.knightsTotal >= 2, "knights present " + i);
  ok(g.bodies.every(b => b.y + b.h / 2 <= E.GROUND + 1), "bodies above ground " + i);
  ok(g.bodies.every(b => b.x > 420 && b.x < E.W), "castle clear of catapult " + i);
}
ok(E.levelDef(7).boss && E.levelDef(39).boss && !E.levelDef(0).boss, "boss flags");

/* --- determinism: same shot, same outcome, bit for bit --- */
function runShot(idx, ang, pow) {
  const g = E.createGame(idx, E.blankProfile());
  E.simulateShot(g, ang, pow);
  return JSON.stringify(g.bodies.map(b => [b.id, +b.x.toFixed(4), +b.y.toFixed(4), +b.hp.toFixed(4), b.dead])) + "|" + g.score + "|" + g.phase;
}
ok(runShot(5, 42, 0.8) === runShot(5, 42, 0.8), "physics deterministic (barrels level)");
ok(runShot(21, 55, 0.65) === runShot(21, 55, 0.65), "physics deterministic (frost level)");
ok(runShot(39, 38, 0.95) === runShot(39, 38, 0.95), "physics deterministic (final boss)");

/* --- structures are stable at rest (no spontaneous collapse) --- */
for (let i = 0; i < 40; i++) {
  const g = E.createGame(i, E.blankProfile());
  g.phase = "flying"; // let step() run physics without a shot... settle check needs projectiles empty
  for (let t = 0; t < 180; t++) E.step(g, 1 / 60);
  ok(g.destroyed === 0 && g.knightsDown === 0, "level " + i + " stable at rest");
}

/* --- ballistics & wind --- */
{
  const g = E.createGame(0, E.blankProfile());
  const pts = E.trajectory(g, 45, 0.8, 30);
  ok(pts.length > 5 && pts[pts.length - 1].x > 500, "trajectory travels");
  const gWind = E.createGame(9, E.blankProfile()); // desert, wind != 0
  ok(gWind.def.wind !== 0, "wind level has wind");
  const p1 = E.trajectory(gWind, 45, 0.8, 14);
  const saveWind = gWind.def.wind; gWind.def.wind = 0;
  const p0 = E.trajectory(gWind, 45, 0.8, 14);
  ok(Math.sign(p1[p1.length - 1].x - p0[p0.length - 1].x) === Math.sign(saveWind), "wind pushes shot its way");
}

/* --- launch rules --- */
{
  const g = E.createGame(0, E.blankProfile());
  ok(E.currentAmmo(g) === "stone" && E.shotsLeft(g) === g.ammo.length, "ammo queue");
  const p = E.launch(g, 45, 0.8);
  ok(p && g.phase === "flying" && g.shotIdx === 1, "launch consumes shot");
  ok(E.launch(g, 45, 0.8) === null, "cannot launch mid-flight");
  let t = 0; while (g.phase === "flying" && t < 20) { E.step(g, 1 / 60); t += 1 / 60; }
  ok(g.phase === "aim" || g.phase === "won", "settles back to aim/won, got " + g.phase);
}

/* --- ammo specials --- */
{ // bomb explodes and damages a tower
  const g = E.createGame(24, E.blankProfile()); // Emberdeep starts with bomb
  ok(E.currentAmmo(g) === "bomb", "bomb first in Emberdeep");
  let best = 0;
  for (let ang = 25; ang <= 65; ang += 2.5) for (let pow = 0.5; pow <= 1; pow += 0.05) {
    const c = clone(g); E.simulateShot(c, ang, pow);
    best = Math.max(best, c.destroyed + c.knightsDown * 3);
  }
  ok(best >= 3, "bomb shot can wreck structure (best " + best + ")");
}
{ // fire burns wood / ignites barrel
  const g = E.createGame(1, E.blankProfile());
  g.ammo = ["fire"]; g.shotIdx = 0;
  let burned = false;
  for (let ang = 25; ang <= 65 && !burned; ang += 2) for (let pow = 0.5; pow <= 1 && !burned; pow += 0.05) {
    const c = clone(g);
    E.launch(c, ang, pow);
    for (let t = 0; t < 60 * 6 && c.phase === "flying"; t++) {
      E.step(c, 1 / 60);
      if (c.bodies.some(b => b.burning > 0) || c.events.some(e => e.kind === "explosion")) burned = true;
    }
  }
  ok(burned, "fire shot ignites wood or barrel");
}
{ // frost embrittles / shatters glass
  const g = E.createGame(16, E.blankProfile());
  g.ammo = ["frost"]; g.shotIdx = 0;
  let frosted = false;
  for (let ang = 25; ang <= 65 && !frosted; ang += 2) for (let pow = 0.5; pow <= 1 && !frosted; pow += 0.05) {
    const c = clone(g); E.simulateShot(c, ang, pow);
    // brittle may have expired; check via fresh short run instead
    const c2 = clone(g); E.launch(c2, ang, pow);
    for (let t = 0; t < 60 * 4 && c2.phase === "flying"; t++) {
      E.step(c2, 1 / 60);
      if (c2.bodies.some(b => b.brittle > 0)) frosted = true;
    }
    void c;
  }
  ok(frosted, "frost shot embrittles blocks");
}
{ // triple splits into 3
  const g = E.createGame(32, E.blankProfile());
  ok(E.currentAmmo(g) === "triple", "triple first in Moonspire");
  const p = E.launch(g, 50, 0.85);
  ok(E.splitProjectile(g, p) === true, "manual split");
  ok(g.projectiles.length === 3, "three projectiles after split");
  ok(E.splitProjectile(g, p) === false, "no double split");
}
{ // explosion chains barrels, score/coins only increase, knights counted once
  const g = E.createGame(7, E.blankProfile());
  const barrel = g.bodies.find(b => b.type === "barrel");
  E.explode(g, barrel.x, barrel.y, 160, 260);
  for (let t = 0; t < 60 * 8; t++) E.step(g, 1 / 60);
  ok(g.destroyed >= 1, "explosion destroys");
  ok(g.knightsDown <= g.knightsTotal, "knights counted at most once");
  ok(g.score > 0 && g.coinsEarned >= 0, "score/coins sane");
}

/* --- win/lose/stars --- */
{
  const g = E.createGame(0, E.blankProfile());
  g.bodies.filter(b => b.type === "knight").forEach(b => { b.dead = true; });
  g.knightsDown = g.knightsTotal; g.phase = "flying";
  for (let t = 0; t < 60 * 4 && g.phase === "flying"; t++) E.step(g, 1 / 60);
  ok(g.phase === "won", "all knights down = won");
  ok(E.starsFor(g) >= 2, "win with shots spare >= 2 stars");
  ok(E.finalScore(g) === g.score + E.shotsLeft(g) * 500, "spare-shot bonus in final score");
  ok(g.coinsEarned > 0, "win pays coins");
}
{
  const g = E.createGame(0, E.blankProfile());
  g.ammo = ["stone"]; g.shotIdx = 0;
  E.simulateShot(g, 85, 0.12); // lob it straight up, harmless
  ok(g.phase === "lost" || g.phase === "won", "last shot settles to end state, got " + g.phase);
  if (g.knightsDown < g.knightsTotal) ok(g.phase === "lost", "knights standing + no shots = lost");
  ok(E.starsFor(g) === (g.phase === "won" ? E.starsFor(g) : 0), "no stars on loss");
}

/* --- upgrades & economy --- */
{
  const p = E.blankProfile();
  ok(E.buyUpgrade(p, "power").ok === false, "cannot buy without coins");
  p.coins = 100000;
  const before = p.coins;
  const r = E.buyUpgrade(p, "power");
  ok(r.ok && p.upgrades.power === 1 && p.coins === before - r.cost, "buy power deducts once");
  for (let i = 0; i < 10; i++) E.buyUpgrade(p, "power");
  ok(p.upgrades.power === E.UPGRADES.power.max, "upgrade capped at max");
  ok(E.buyUpgrade(p, "nope").ok === false, "unknown upgrade rejected");
  const g = E.createGame(0, p);
  ok(g.powerMul > 1.39 && g.powerMul < 1.41, "power upgrade applies (+40% at max)");
  const p2 = E.blankProfile(); p2.coins = 100000; E.buyUpgrade(p2, "ammo"); E.buyUpgrade(p2, "ammo");
  ok(E.createGame(0, p2).ammo.length === E.levelDef(0).ammo.length + 2, "extra-shot upgrade adds ammo");
}

/* --- save: round-trip, corruption, backup, sanitisation --- */
{
  const store = { d: {}, getItem(k) { return this.d[k] || null; }, setItem(k, v) { this.d[k] = v; } };
  const p = E.blankProfile();
  p.coins = 777; p.stars = { 0: 3, 1: 2 }; p.unlocked = 5; p.upgrades.power = 2;
  E.saveProfile(store, p);
  const loaded = E.loadProfile(store);
  ok(loaded.coins === 777 && loaded.stars[0] === 3 && loaded.unlocked === 5 && loaded.upgrades.power === 2, "save round-trip");
  ok(E.totalStars(loaded) === 5, "totalStars");
  p.coins = 888; E.saveProfile(store, p); // backup now holds 777 version
  store.d[E.SAVE_KEY] = "{corrupt!!";
  ok(E.loadProfile(store).coins === 777, "corrupt save falls back to backup");
  store.d[E.SAVE_KEY + "-bak"] = "also bad";
  ok(E.loadProfile(store).coins === 0, "both corrupt = blank profile, no crash");
  const evil = E.sanitizeProfile({ coins: -50, unlocked: 9999, stars: { 0: 99, x: "y" }, upgrades: { power: 99 } });
  ok(evil.coins === 0 && evil.unlocked === 40 && evil.stars[0] === 3 && evil.upgrades.power === E.UPGRADES.power.max, "sanitise clamps");
}

/* --- SOLVABILITY: greedy solver wins every level with base profile --- */
let solverShots = [];
for (let idx = 0; idx < 40; idx++) {
  let g = E.createGame(idx, E.blankProfile());
  let shots = 0;
  while (g.phase === "aim" && shots < 12) {
    let best = null;
    for (let ang = 18; ang <= 72; ang += 3) for (let pow = 0.45; pow <= 1.001; pow += 0.055) {
      const c = clone(g); c.events = [];
      E.simulateShot(c, ang, pow);
      const val = c.knightsDown * 100000 + c.score + (c.phase === "won" ? 50000 : 0);
      if (!best || val > best.val) best = { val, c };
    }
    g = best.c; shots++;
    if (g.phase === "won" || g.phase === "lost") break;
  }
  solverShots.push(shots);
  ok(g.phase === "won", "solver wins level " + idx + " (" + g.def.name + ") in " + shots + "/" + g.ammo.length);
  ok(E.starsFor(g) >= 2, "solver earns >=2 stars level " + idx + " (score " + E.finalScore(g) + " vs " + g.def.starScore + ")");
}
console.log("solver shots per level:", solverShots.join(","));
console.log(`\nCastlefall Siege: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
