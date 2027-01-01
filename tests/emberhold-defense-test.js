/* Emberhold Defense tests — node hidden_files/emberhold-defense-test.js */
"use strict";
const E = require("../files/arcade/emberhold-defense/engine.js");
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; }
  else { fail++; console.log("FAIL:", name); }
}
function near(a, b, eps, name) { ok(Math.abs(a - b) <= (eps || 1e-6), name + " (" + a + " vs " + b + ")"); }

/* campaign structure */
ok(E.CAMPAIGN.length === 24, "24 campaign levels");
ok(E.WORLDS.length === 4, "4 worlds");
ok(E.CAMPAIGN.filter(l => l.boss).length === 4, "4 boss levels");
ok(E.TOWER_KEYS.length >= 6, "6+ tower types");
for (let id = 1; id <= 24; id++) {
  const d = E.levelDef(id);
  ok(d.waves >= 8 && d.startGold > 0 && d.lives === 20, "level " + id + " sane");
}
ok(E.levelDef(1).world === 0 && E.levelDef(24).world === 3, "world mapping");

/* paths */
E.LAYOUTS.forEach((layout, li) => {
  layout.forEach((wp, pi) => {
    const path = E.buildPath(wp);
    ok(path.total > 600, "layout " + li + " path " + pi + " length " + Math.round(path.total));
    const start = E.posAt(path, 0), end = E.posAt(path, path.total);
    ok(start.x < E.CELL, "layout " + li + " starts off-grid left");
    ok(end.x > E.W - E.CELL, "layout " + li + " ends at right gate");
    // monotonic progress: sampled positions stay in/near field vertically
    for (let d = 0; d <= path.total; d += 60) {
      const p = E.posAt(path, d);
      if (!(p.y > -E.CELL && p.y < E.H + E.CELL)) { ok(false, "layout " + li + " y in field"); break; }
    }
  });
  const cells = E.pathCells(li);
  ok(Object.keys(cells).length >= 20, "layout " + li + " blocks path cells");
});

/* build rules + economy */
{
  const g = E.createGame({ level: 1, seed: 7 });
  const gold0 = g.gold;
  // find a buildable + a path cell
  let bx = -1, by = -1, px = -1, py = -1;
  for (let y = 0; y < E.ROWS; y++) for (let x = 0; x < E.COLS; x++) {
    if (bx < 0 && E.canBuild(g, x, y)) { bx = x; by = y; }
    if (px < 0 && g.blocked[x + "," + y]) { px = x; py = y; }
  }
  ok(E.placeTower(g, "arrow", px, py) === null, "cannot build on path");
  ok(g.gold === gold0, "failed build does not charge");
  const t = E.placeTower(g, "arrow", bx, by);
  ok(!!t && g.gold === gold0 - E.TOWERS.arrow.cost, "build charges cost");
  ok(E.placeTower(g, "arrow", bx, by) === null, "cannot stack towers");
  ok(E.placeTower(g, "nope", 0, 0) === null, "unknown tower rejected");
  g.gold = 10;
  ok(E.placeTower(g, "cannon", 0, 9) === null || g.gold === 10, "cannot afford = no build");
  // upgrade + spec
  g.gold = 10000;
  ok(E.upgradeTower(g, t) && t.level === 2, "upgrade to lv2");
  ok(!E.upgradeTower(g, t), "lv3 requires spec choice");
  ok(E.upgradeTower(g, t, "A") && t.level === 3 && t.spec === "A", "specialise A");
  ok(!E.upgradeTower(g, t, "B"), "no upgrade past lv3");
  const s = E.towerStats(t);
  ok(s.pierce && s.rate > E.TOWERS.arrow.rate, "arrow A: pierce + rate");
  const refund = E.sellTower(g, t);
  ok(refund === Math.floor(t.invested * 0.7), "sell refunds 70%");
  ok(E.canBuild(g, bx, by), "cell freed after sell");
}
/* every spec changes stats */
E.TOWER_KEYS.forEach(key => {
  ["A", "B"].forEach(spec => {
    const t = { type: key, level: 3, spec };
    const s = E.towerStats(t), base = E.towerStats({ type: key, level: 2, spec: null });
    const changed = JSON.stringify(s) !== JSON.stringify(base);
    ok(changed, key + spec + " specialisation changes stats");
  });
});

/* targeting */
{
  const g = E.createGame({ level: 1, seed: 3 });
  g.gold = 10000;
  let cell = null;
  for (let y = 0; y < E.ROWS && !cell; y++) for (let x = 0; x < E.COLS; x++)
    if (E.canBuild(g, x, y)) { cell = [x, y]; break; }
  const t = E.placeTower(g, "cannon", cell[0], cell[1]); // ground only
  const flyer = E.spawnEnemy(g, "flyer");
  flyer.x = t.x + 40; flyer.y = t.y;
  ok(E.pickTarget(g, t, E.towerStats(t)) === null, "cannon cannot target air");
  const grunt = E.spawnEnemy(g, "grunt");
  grunt.x = t.x + 50; grunt.y = t.y; grunt.dist = 100;
  const runner = E.spawnEnemy(g, "runner");
  runner.x = t.x + 30; runner.y = t.y; runner.dist = 300;
  t.targetMode = "first";
  ok(E.pickTarget(g, t, E.towerStats(t)) === runner, "first = furthest along path");
  t.targetMode = "close";
  ok(E.pickTarget(g, t, E.towerStats(t)) === runner, "close = nearest");
  grunt.hp = 99999; t.targetMode = "strong";
  ok(E.pickTarget(g, t, E.towerStats(t)) === grunt, "strong = most HP");
  runner.x = t.x + 900;
  t.targetMode = "first";
  ok(E.pickTarget(g, t, E.towerStats(t)) === grunt, "out of range not targeted");
}

/* damage: armour, shield, poison true damage, bounty once */
{
  const g = E.createGame({ level: 1, seed: 5 });
  const tank = E.spawnEnemy(g, "tank"); // 35% armour
  const hp0 = tank.hp;
  E.damage(g, tank, 100);
  near(hp0 - tank.hp, 65, 0.01, "armour reduces damage");
  E.damage(g, tank, 100, { trueDmg: true });
  near(hp0 - tank.hp, 165, 0.01, "true damage ignores armour");
  const ward = E.spawnEnemy(g, "shield");
  const whp = ward.hp, wsh = ward.shield;
  E.damage(g, ward, 50);
  ok(ward.hp === whp && ward.shield === wsh - 50, "shield absorbs first");
  const gold0 = g.gold, kills0 = g.kills;
  const imp = E.spawnEnemy(g, "swarm");
  E.damage(g, imp, 99999); E.damage(g, imp, 99999);
  ok(g.kills === kills0 + 1, "kill counted once");
  ok(g.gold === gold0 + imp.bounty, "bounty paid once");
}

/* waves: scaling + composition */
{
  ok(E.waveHpMul(1, 1) === 1, "wave1 level1 hp x1");
  ok(E.waveHpMul(1, 10) > E.waveHpMul(1, 5), "hp scales with wave");
  ok(E.waveHpMul(24, 1) > E.waveHpMul(12, 1), "hp scales with level");
  const early = E.waveComp(1, 1, 8, false).map(g => g.type);
  ok(!early.includes("flyer") && !early.includes("boss"), "level1 wave1 gentle");
  const bossWave = E.waveComp(6, 18, 18, true);
  ok(bossWave.some(g => g.type === "boss" && g.count === 1), "boss on final boss-level wave");
  const late = E.waveComp(20, 10, 20, false).map(g => g.type);
  ["flyer", "healer", "shield", "tank"].forEach(t => ok(late.includes(t), "late waves include " + t));
  const total = w => E.waveComp(12, w, 20, false).reduce((a, g) => a + g.count, 0);
  ok(total(12) > total(2), "wave size grows");
}

/* full-wave simulation: leak, win, lose, bank income, abilities */
function autoPlay(level, seed, maxWaves) {
  const g = E.createGame({ level, seed });
  const coverage = (cx, cy) => {
    let n = 0;
    for (const k in g.blocked) { const [x, y] = k.split(",").map(Number);
      if (Math.hypot((x - cx) * 60, (y - cy) * 60) < 155) n++; }
    return n;
  };
  const cells = [];
  for (let y = 0; y < E.ROWS; y++) for (let x = 0; x < E.COLS; x++)
    if (E.canBuild(g, x, y)) cells.push([coverage(x, y), x, y]);
  cells.sort((a, b) => b[0] - a[0]);
  const plan = ["arrow", "cannon", "frost", "arrow", "storm", "venom", "sniper", "bank",
                "cannon", "arrow", "storm", "frost", "sniper", "cannon", "storm", "arrow",
                "venom", "sniper", "cannon", "storm"];
  let pi = 0;
  const spend = () => {
    let acted = true;
    while (acted) {
      acted = false;
      if (pi < plan.length) {
        const c = cells.find(c => E.canBuild(g, c[1], c[2]));
        if (c && g.gold >= E.TOWERS[plan[pi]].cost) { E.placeTower(g, plan[pi], c[1], c[2]); pi++; acted = true; continue; }
      }
      const up = g.towers.filter(t => t.level < 3)
        .sort((a, b) => E.upgradeCost(a) - E.upgradeCost(b))[0];
      if (up && g.gold >= E.upgradeCost(up)) {
        E.upgradeTower(g, up, up.level === 2 ? (g.towers.indexOf(up) % 2 ? "B" : "A") : undefined);
        acted = true;
      }
    }
  };
  let guard = 0;
  while (g.state !== "won" && g.state !== "lost" && guard++ < (maxWaves || 40)) {
    spend();
    if (!E.startWave(g)) break;
    let t = 0;
    while (g.waveActive && t < 300) {
      E.step(g, 1 / 30); g.events.length = 0; t += 1 / 30; spend();
      if (g.enemies.length) {
        const e = g.enemies.reduce((a, b) => (b.dist > a.dist ? b : a));
        g.hero.tx = e.x; g.hero.ty = e.y;
      }
      if (g.enemies.length > 9) {
        const e = g.enemies[Math.floor(g.enemies.length / 2)];
        E.castAbility(g, "meteor", e.x, e.y);
        E.castAbility(g, "freeze"); E.castAbility(g, "nova"); E.castAbility(g, "bounty");
      }
    }
  }
  return g;
}
{
  const g1 = autoPlay(1, 42);
  ok(g1.state === "won", "bot wins level 1 (lives " + g1.lives + ")");
  ok(g1.kills > 150, "level 1 kills counted: " + g1.kills);
  const g3 = autoPlay(3, 42);
  ok(g3.state === "won", "bot wins level 3 (lives " + g3.lives + ")");
  const g9 = autoPlay(9, 42);
  ok(g9.state === "won" || g9.wave >= 10, "bot competitive level 9 (wave " + g9.wave + ", " + g9.state + ")");
  // no towers = lose
  const idle = E.createGame({ level: 1, seed: 1 });
  let guard = 0;
  while (idle.state !== "lost" && guard++ < 30) {
    if (!E.startWave(idle)) break;
    let t = 0;
    while (idle.waveActive && t < 300) { E.step(idle, 1 / 20); idle.events.length = 0; t += 1 / 20; }
    idle.hero.tx = 30; idle.hero.ty = 30; // hero hides in corner
  }
  ok(idle.state === "lost" && idle.lives === 0, "undefended road falls");
  ok(idle.leaked > 0, "leaks counted");
}
/* bank income + interest cap */
{
  const g = E.createGame({ level: 1, seed: 9 });
  g.gold = 100000;
  let placed = 0;
  for (let y = 0; y < E.ROWS && placed < 2; y++) for (let x = 0; x < E.COLS && placed < 2; x++)
    if (E.canBuild(g, x, y)) { const t = E.placeTower(g, "bank", x, y); if (t) { t.level = 3; t.spec = "B"; placed++; } }
  const before = g.gold;
  E.startWave(g);
  const gained = g.gold - before;
  ok(gained > 0 && gained <= 2 * (14 * 1.8 + 50) + 1, "bank income paid, interest capped: +" + gained);
}
/* abilities */
{
  const g = E.createGame({ level: 1, seed: 11 });
  E.startWave(g);
  for (let i = 0; i < 90; i++) { E.step(g, 1 / 30); }
  g.events.length = 0;
  ok(g.enemies.length > 0, "enemies spawned");
  const e = g.enemies[0];
  ok(E.castAbility(g, "meteor", e.x, e.y), "meteor casts");
  ok(!E.castAbility(g, "meteor", e.x, e.y), "meteor on cooldown");
  ok(E.castAbility(g, "freeze"), "freeze casts");
  ok(g.enemies.every(en => en.dead || g.time < en.frozenUntil), "freeze applies to all");
  ok(E.castAbility(g, "bounty") && g.time < g.bountyUntil, "golden hour active");
  ok(!E.castAbility(g, "nope"), "unknown ability rejected");
}
/* hero */
{
  const g = E.createGame({ level: 1, seed: 13 });
  const hx = g.hero.x, hy = g.hero.y;
  g.hero.tx = hx + 300; g.hero.ty = hy;
  for (let i = 0; i < 60; i++) E.step(g, 1 / 30);
  ok(g.hero.x > hx + 200, "hero moves to rally point");
  g.events.length = 0;
}
/* endless */
{
  const g = E.createGame({ endless: true, world: 2, seed: 17 });
  ok(g.endless && g.def.waves === Infinity, "endless config");
  const comp = E.waveComp(24, 10, Infinity, true);
  ok(comp.some(c => c.type === "boss"), "endless boss every 10");
}
/* stars + score */
{
  const g = E.createGame({ level: 1, seed: 19 });
  g.lives = 20; ok(E.starsFor(g) === 3, "3 stars full lives");
  g.lives = 12; ok(E.starsFor(g) === 2, "2 stars 60% lives");
  g.lives = 3; ok(E.starsFor(g) === 1, "1 star survived");
  g.lives = 0; ok(E.starsFor(g) === 0, "0 stars fallen");
  ok(E.scoreFor(g) >= 0, "score non-negative");
}
/* profile save / load / backup / corrupt */
{
  const store = {};
  const storage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  let p = E.loadProfile(storage);
  ok(p.unlocked === 1 && E.totalStars(p) === 0, "blank profile");
  E.recordWin(p, 1, 3);
  ok(p.unlocked === 2 && p.stars[1] === 3, "record win unlocks next");
  E.recordWin(p, 1, 1);
  ok(p.stars[1] === 3, "stars never downgrade");
  E.saveProfile(storage, p);
  p = E.loadProfile(storage);
  ok(p.unlocked === 2 && E.totalStars(p) === 3, "profile round-trips");
  E.recordWin(p, 2, 2); E.saveProfile(storage, p); // creates backup of previous
  store[E.SAVE_KEY] = "{corrupt";
  p = E.loadProfile(storage);
  ok(p.unlocked >= 2, "corrupt main save falls back safely (unlocked " + p.unlocked + ")");
  const p2 = E.loadProfile(null);
  ok(p2.unlocked === 1, "no storage = blank, no crash");
}
/* determinism */
{
  const a = E.createGame({ level: 5, seed: 99 });
  const b = E.createGame({ level: 5, seed: 99 });
  ok(JSON.stringify(a.decor) === JSON.stringify(b.decor), "same seed same decor");
  E.startWave(a); E.startWave(b);
  for (let i = 0; i < 300; i++) { E.step(a, 1 / 30); E.step(b, 1 / 30); }
  ok(a.enemies.length === b.enemies.length && a.kills === b.kills, "same seed same battle");
}

console.log("Emberhold Defense: " + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
