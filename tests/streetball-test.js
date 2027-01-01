"use strict";
/* Physics tests for Streetball: Buzzer Beater. Extracts the game's own
   script from index.html and runs its pure physics core under Node. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const htmlPath = path.join(__dirname, "..", "streetball", "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
const match = html.match(/<script>([\s\S]*?)<\/script>/);
if (!match) { console.error("FAIL no script found"); process.exit(1); }

const sandbox = { module: { exports: {} }, console, window: {} };
vm.createContext(sandbox);
vm.runInContext(match[1], sandbox);
const { SPEC, createBall, launchBall, stepPhysics, simulateShot } = sandbox.module.exports;

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name); }
}

/* Spec constants */
ok(SPEC.W === 480 && SPEC.H === 854, "logical canvas 480x854");
ok(SPEC.BALL_X === 95 && SPEC.BALL_Y === 680 && SPEC.BALL_R === 17, "ball start/radius");
ok(SPEC.HOOP_X === 365 && SPEC.HOOP_Y === 454, "hoop centre");
ok(SPEC.BOARD_X === 405 && SPEC.FLOOR_Y === 760, "backboard/floor");
ok(SPEC.GRAVITY === 1200, "gravity 1200");
ok(SPEC.MIN_SPEED === 650 && SPEC.MAX_SPEED === 900, "launch speed range");
ok(SPEC.MIN_ANGLE === 48 && SPEC.MAX_ANGLE === 68, "angle clamp range");
ok(Math.abs(SPEC.STEP - 1 / 120) < 1e-12 && SPEC.MAX_FRAME_DT === 0.05, "fixed step + dt cap");
ok(!/https?:\/\//.test(htmlNoShared) && !/\bsrc=/.test(htmlNoShared) && !/\bhref=/.test(htmlNoShared), "no external references");

/* Known good shot scores (and swishes) */
const good = simulateShot(850, 60, 3);
ok(good.scored, "850px/s at 60deg scores");
ok(good.swish, "850px/s at 60deg is a swish (no rim/board contact)");
ok(good.scoredAt > 0.4 && good.scoredAt < 1.0, "score happens in flight window");

/* Weak shot misses */
const weak = simulateShot(650, 48, 3);
ok(!weak.scored, "weak 650px/s at 48deg misses");

/* Rim collision deflects */
{
  const ball = createBall();
  ball.x = SPEC.HOOP_X - SPEC.RIM_HALF - 10; ball.y = SPEC.HOOP_Y - 14;
  ball.vx = 260; ball.vy = 120;
  const vxBefore = ball.vx;
  let rimHit = false;
  for (let i = 0; i < 30 && !rimHit; i++) rimHit = stepPhysics(ball, SPEC.STEP).rim;
  ok(rimHit, "ball striking rim registers rim collision");
  ok(ball.vx < vxBefore, "rim collision deflects ball (vx reduced/reversed)");
  ok(ball.contactRim, "rim contact flag set (no swish bonus)");
}

/* Backboard bounce loses energy */
{
  const ball = createBall();
  ball.x = SPEC.BOARD_X - SPEC.BALL_R - 4; ball.y = 400;
  ball.vx = 500; ball.vy = 0;
  let boardHit = false;
  for (let i = 0; i < 30 && !boardHit; i++) boardHit = stepPhysics(ball, SPEC.STEP).board;
  ok(boardHit, "ball striking backboard registers board collision");
  ok(ball.vx < 0 && Math.abs(ball.vx) < 500, "backboard bounce reverses vx with energy loss");
  ok(Math.abs(ball.vx) > 200 && Math.abs(ball.vx) < 320, "backboard restitution about 0.55");
}

/* Scoring only downward through the hoop */
{
  const up = createBall();
  up.x = SPEC.HOOP_X; up.y = SPEC.HOOP_Y + 26; up.vx = 0; up.vy = -620;
  let scoredUp = false;
  for (let i = 0; i < 60; i++) { if (stepPhysics(up, SPEC.STEP).scored) scoredUp = true; }
  ok(!scoredUp && !up.scored, "ball travelling up through hoop does not score");

  const down = createBall();
  down.x = SPEC.HOOP_X; down.y = SPEC.HOOP_Y - 40; down.vx = 0; down.vy = 300;
  let scoredDown = false;
  for (let i = 0; i < 60 && !scoredDown; i++) scoredDown = stepPhysics(down, SPEC.STEP).scored;
  ok(scoredDown, "ball dropping down through hoop scores");

  const wide = createBall();
  wide.x = SPEC.HOOP_X - SPEC.RIM_HALF - 30; wide.y = SPEC.HOOP_Y - 40; wide.vx = 0; wide.vy = 300;
  let scoredWide = false;
  for (let i = 0; i < 90; i++) { if (stepPhysics(wide, SPEC.STEP).scored) scoredWide = true; }
  ok(!scoredWide, "ball dropping outside rim points does not score");
}

/* Floor bounce + settle */
{
  const ball = createBall();
  ball.x = 200; ball.y = SPEC.FLOOR_Y - SPEC.BALL_R - 30; ball.vx = 40; ball.vy = 500;
  let bounced = false;
  for (let i = 0; i < 240; i++) { const ev = stepPhysics(ball, SPEC.STEP); if (ev.floor) bounced = true; }
  ok(bounced, "ball bounces on floor");
  ok(ball.y <= SPEC.FLOOR_Y - SPEC.BALL_R + 0.001, "ball never sinks below floor");
}

/* Determinism */
{
  const a = simulateShot(820, 57, 3), b = simulateShot(820, 57, 3);
  ok(a.ball.x === b.ball.x && a.ball.y === b.ball.y && a.scored === b.scored,
     "identical inputs give identical results");
  const c = simulateShot(850, 60, 3);
  ok(c.scored === good.scored && c.ball.x === good.ball.x, "good shot repeatable");
}

console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
