/* Starfall Runner engine tests — node hidden_files/starfall-runner-test.js */
"use strict";
const E = require("../starfall-runner/engine.js");
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.log("FAIL:", name); } }
const DT = 1 / 120;
const idle = { left: false, right: false, jump: false, jumpPressed: false, down: false, dashPressed: false };
function steps(run, input, n) { for (let i = 0; i < n; i++) { E.step(run, input, DT); input.jumpPressed = false; input.dashPressed = false; } }

// catalogue shape
ok(E.WORLDS.length === 5, "5 worlds");
ok(E.TOTAL_LEVELS === 30 && E.TOTAL_LEVELS >= 25, "30 levels >= 25");
ok(Object.keys(E.ABILITIES).length === 4, "4 unlockable abilities");

// every level completable + deterministic
for (let w = 0; w < 5; w++) for (let l = 0; l < 6; l++) {
  const L = E.generateLevel(w, l);
  const c = E.checkCompletable(L);
  ok(c.ok, `completable ${w}-${l} ${c.reason || ""}`);
  const L2 = E.generateLevel(w, l);
  ok(JSON.stringify(L.platforms) === JSON.stringify(L2.platforms) && L.width === L2.width, `deterministic ${w}-${l}`);
  ok(L.goal && L.start, `start/goal ${w}-${l}`);
  if (l < 5) ok(L.stars.length >= 1 && L.shards.length >= 3 && L.checkpoints.length >= 2, `collectibles/checkpoints ${w}-${l}`);
  if (l === 5) ok(L.isBoss && L.boss && L.boss.hp >= 5, `boss ${w}`);
}
// abilities unlock progression
ok(!E.abilitiesForWorld(0).doubleJump, "world1 no double jump");
ok(E.abilitiesForWorld(1).doubleJump && !E.abilitiesForWorld(1).dash, "world2 double jump only");
ok(E.abilitiesForWorld(4).doubleJump && E.abilitiesForWorld(4).dash && E.abilitiesForWorld(4).glide && E.abilitiesForWorld(4).stomp, "world5 all abilities");

// physics: gravity, landing, run speed cap
let run = E.newRun(0, 0);
steps(run, idle, 60);
ok(run.player.grounded, "lands on ground");
ok(Math.abs(run.player.y + run.player.h - 600) < 2, "stands on start platform");
steps(run, { ...idle, right: true }, 240);
ok(run.player.vx <= E.PHYS.moveSpeed + 1, "run speed capped");
ok(run.player.x > 200, "moved right");

// jump height matches envelope, variable height
run = E.newRun(0, 0); steps(run, idle, 30);
let minY = run.player.y;
E.step(run, { ...idle, jump: true, jumpPressed: true }, DT);
for (let i = 0; i < 140; i++) { E.step(run, { ...idle, jump: true }, DT); minY = Math.min(minY, run.player.y); }
const rise = (600 - E.PHYS.playerH) - minY;
ok(rise > E.PHYS.jumpHeight * 0.8 && rise < E.PHYS.jumpHeight * 1.25, `jump rise ${rise.toFixed(0)} ~ ${E.PHYS.jumpHeight.toFixed(0)}`);
ok(run.player.grounded, "lands after jump");

// double jump only when unlocked
run = E.newRun(0, 0); steps(run, idle, 30);
E.step(run, { ...idle, jump: true, jumpPressed: true }, DT); steps(run, { ...idle, jump: true }, 30);
const vyBefore = run.player.vy;
E.step(run, { ...idle, jump: true, jumpPressed: true }, DT);
ok(run.player.vy > vyBefore - 50, "no double jump in world 1");
run = E.newRun(1, 0); steps(run, idle, 30);
E.step(run, { ...idle, jump: true, jumpPressed: true }, DT); steps(run, { ...idle, jump: true }, 40);
E.step(run, { ...idle, jump: true, jumpPressed: true }, DT);
ok(run.player.vy < -600, "double jump in world 2");

// dash
run = E.newRun(2, 0); steps(run, idle, 30);
run.player.face = 1;
E.step(run, { ...idle, right: true, dashPressed: true }, DT);
ok(run.player.vx >= E.PHYS.dashSpeed - 1, "dash speed");
const dashX = run.player.x; steps(run, { ...idle, right: true }, 20);
ok(run.player.x - dashX > 90, "dash travels");

// glide caps fall speed; stomp slams
run = E.newRun(3, 0);
run.player.x = 400; run.player.y = 100; run.player.vy = 800; run.player.jumps = 2;
steps(run, { ...idle, jump: true }, 30);
ok(run.player.vy <= E.PHYS.glideFall + 1, "glide caps fall");
run = E.newRun(4, 0);
run.player.x = 400; run.player.y = 200; run.player.vy = 0;
E.step(run, { ...idle, down: true }, DT);
ok(run.player.vy >= E.PHYS.stompVel - 1, "stomp velocity");

// coyote + buffer exist (constants sane)
ok(E.PHYS.coyote > 0 && E.PHYS.jumpBuffer > 0, "coyote/buffer");

// enemy stomp kills, side contact hurts
run = E.newRun(0, 0); steps(run, idle, 30);
const e = run.level.enemies.find(en => en.kind === "walker") || run.level.enemies[0];
e.x = run.player.x + 2; e.y = 600 - e.h; e.minX = e.x - 5; e.maxX = e.x + 5; e.speed = 0;
run.player.y = e.y - run.player.h - 30; run.player.vy = 500; run.player.grounded = false;
steps(run, idle, 12);
ok(!e.alive || e.hp < 1, "stomp damages enemy");
ok(run.player.hp === 3, "stomp does not hurt player");
run = E.newRun(0, 0); steps(run, idle, 30);
const e2 = run.level.enemies[0];
e2.x = run.player.x + 10; e2.y = run.player.y; e2.minX = e2.x - 5; e2.maxX = e2.x + 5; e2.speed = 0;
steps(run, idle, 5);
ok(run.player.hp === 2, "side contact hurts");

// fall respawns at checkpoint, death counted
run = E.newRun(0, 0);
run.player.y = run.level.height + 200;
E.step(run, idle, DT);
ok(run.deaths === 1 && run.player.x === run.respawn.x, "fall respawn");

// goal finishes level (non-boss), score awarded
run = E.newRun(0, 0);
run.player.x = run.level.goal.x - 13; run.player.y = run.level.goal.y - 19;
E.step(run, idle, DT);
ok(run.finished && run.score > 0, "goal finishes");

// boss: goal locked until defeated; stomps damage; defeat unlocks
run = E.newRun(0, 5);
run.player.x = run.level.goal.x - 13; run.player.y = run.level.goal.y - 19;
E.step(run, idle, DT);
ok(!run.finished, "boss goal locked");
const boss = run.level.boss;
for (let hit = 0; hit < boss.maxHp; hit++) {
  boss.hurtT = 0; boss.state = "tired"; boss.t = 0;
  run.player.x = boss.x + 20; run.player.y = boss.y - run.player.h - 4;
  run.player.vy = 600; run.player.hurtT = 0;
  steps(run, idle, 8);
}
ok(!boss.alive && run.bossDefeated, "boss defeated by stomps");
run.player.x = run.level.goal.x - 13; run.player.y = run.level.goal.y - 19; run.player.vy = 0;
E.step(run, idle, DT);
ok(run.finished, "goal after boss");

// collectibles + checkpoint
run = E.newRun(0, 0);
const shard = run.level.shards[0];
run.player.x = shard.x - 13; run.player.y = shard.y - 19;
E.step(run, idle, DT);
ok(run.shards === 1 && shard.taken, "shard collected once");
E.step(run, idle, DT);
ok(run.shards === 1, "shard not double-counted");
const cp = run.level.checkpoints[0];
run.player.x = cp.x; run.player.y = cp.y - run.player.h;
E.step(run, idle, DT);
ok(cp.hit && run.respawn.x === cp.x, "checkpoint sets respawn");

// save sanitize + recordResult unlock/ability/medal
let save = E.sanitizeSave(null);
ok(save.unlocked === 1, "default save");
save = E.sanitizeSave({ unlocked: 9999, totalShards: -5, completed: "x" });
ok(save.unlocked === E.TOTAL_LEVELS && save.totalShards === 0, "sanitize clamps");
save = E.defaultSave();
run = E.newRun(0, 5); run.finished = true; run.score = 2000; run.shards = 4; run.stars = 0; run.deaths = 0;
const res = E.recordResult(save, 0, 5, run);
ok(save.unlocked === 7, "boss clear unlocks next world");
ok(res.newAbility === "doubleJump", "ability granted after world 1 boss");
ok(save.totalShards === 4 && save.completed["0-5"], "result recorded");
const res2 = E.recordResult(save, 4, 5, run);
ok(res2.newAbility === null && save.unlocked === E.TOTAL_LEVELS, "final boss no overflow");

// medal tiers
run = E.newRun(0, 0); run.stars = run.level.stars.length; run.deaths = 0;
ok(E.medalFor(run) === "gold", "gold medal");
run.stars = 0; run.deaths = 5;
ok(E.medalFor(run) === "bronze", "bronze medal");

// bot smoke: run right + jump at edges for 20s sim, must progress & not crash/NaN
run = E.newRun(0, 0);
for (let i = 0; i < 2400 && !run.finished; i++) {
  const p = run.player;
  const inp = { ...idle, right: true, jump: true };
  // jump if no ground ahead-below
  const aheadX = p.x + p.w + 26, belowY = p.y + p.h + 30;
  const groundAhead = run.level.platforms.concat(run.level.movers)
    .some(s => aheadX > s.x && aheadX < s.x + s.w && belowY > s.y && belowY < s.y + 160);
  if (p.grounded && !groundAhead) inp.jumpPressed = true;
  E.step(run, inp, DT);
}
ok(Number.isFinite(run.player.x) && run.player.x > 900, `bot progressed to x=${Math.round(run.player.x)} deaths=${run.deaths}`);

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
