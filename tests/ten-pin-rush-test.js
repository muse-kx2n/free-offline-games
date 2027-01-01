"use strict";
/* Ten Pin Rush tests: extract the game's own core script and exercise it. */
const fs = require("fs");
const path = require("path");
const htmlPath = path.join(__dirname, "..", "ten-pin-rush", "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const htmlNoShared = html.replace(/<script src=\"\.\.\/arcade\/(boot|passport|save-guard)\.js\?v=[^\"]*\"><\/script>/g, ''); // shared arcade scripts allowed
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (!scripts.length) { console.error("FAIL no script found"); process.exit(1); }
const core = eval(scripts[0] + ";TenPinCore");
const { CFG } = core;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log("PASS", name); }
  else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-9); }

/* constants */
ok("90 second rush", CFG.TIME === 90);
ok("portrait logical canvas", CFG.W === 480 && CFG.H === 854);
ok("ball bigger than pin", CFG.BALL_R > CFG.PIN_R);
ok("speed range sane", CFG.MIN_SPEED < CFG.MAX_SPEED && CFG.MAX_SPEED <= 12);
ok("no external references", !/https?:\/\/|\bsrc\s*=|\bhref\s*=|@import|url\(/.test(htmlNoShared));

/* rack geometry */
const rack = core.createRack(7);
ok("10 pins", rack.pins.length === 10);
ok("head pin centred", near(rack.pins[0].homeX, 0) && near(rack.pins[0].homeY, CFG.HEAD_PIN_Y));
ok("back row 4 pins wide", near(rack.pins[9].homeX - rack.pins[6].homeX, 3 * CFG.PIN_DX, 1e-9));
ok("rows step back", rack.pins[9].homeY > rack.pins[0].homeY);
let overlap = false;
for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
  const a = rack.pins[i], b = rack.pins[j];
  if (Math.hypot(a.homeX - b.homeX, a.homeY - b.homeY) < 2 * CFG.PIN_R) overlap = true;
}
ok("pins do not overlap", !overlap);

/* golden pin determinism */
let goldenSeen = 0;
for (let seed = 1; seed <= 200; seed++) if (core.createRack(seed).goldenId >= 0) goldenSeen++;
ok("golden pin appears sometimes, not always", goldenSeen > 20 && goldenSeen < 180, goldenSeen);
ok("same seed same golden pin", core.createRack(42).goldenId === core.createRack(42).goldenId);

/* hook curve */
ok("no hook early on lane (oil)", Math.abs(core.hookAccel(1, 2)) < 0.01);
ok("hook bites late", core.hookAccel(1, 18) > 0.9);
ok("hook sign flips", core.hookAccel(-1, 18) < -0.9);
const straight = core.previewPath(0, 0.8, 0);
ok("straight preview stays centred", straight.every(p => Math.abs(p.x) < 1e-9));
const hooked = core.previewPath(-0.3, 0.8, 0.8);
ok("hooked preview curves across", hooked[hooked.length - 1].x > -0.05, hooked[hooked.length - 1]);

/* throws */
const centre = core.simulateThrow({ seed: 7, startX: 0, hook: 0, power: 0.8 });
ok("straight centre ball knocks pins but splits", centre.pinsDown >= 5 && centre.pinsDown < 10, centre.pinsDown);
const gutter = core.simulateThrow({ seed: 7, startX: 0.45, hook: 0.9, power: 0.8 });
ok("gutter ball detected", gutter.gutter === true && gutter.pinsDown === 0);
const weak = core.simulateThrow({ seed: 7, startX: 0, hook: 0, power: 0 });
ok("weak ball still reaches pins slowly or stops short safely", weak.world.settled === true);

/* strike exists in a reasonable search window */
let strikes = 0, total = 0, example = null;
for (let sx = -0.4; sx <= 0.4; sx += 0.04)
  for (let hook = -0.9; hook <= 0.9; hook += 0.1)
    for (let power = 0.55; power <= 1; power += 0.15) {
      total++;
      const r = core.simulateThrow({ seed: 7, startX: sx, hook, power });
      if (r.pinsDown === 10) { strikes++; if (!example) example = { sx, hook, power }; }
    }
ok("strike is achievable", strikes > 0, { strikes, total, example });
ok("strike is not trivial", strikes / total < 0.25, { strikes, total });

/* spare: clear a small standing subset */
let spareFound = false;
outer:
for (let sx = -0.4; sx <= 0.4; sx += 0.04)
  for (let hook = -0.8; hook <= 0.8; hook += 0.1) {
    const r = core.simulateThrow({ seed: 7, startX: sx, hook, power: 0.8, standingIds: [8, 9] });
    if (r.pinsDown === 2) { spareFound = true; break outer; }
  }
ok("adjacent-pin spare is makeable", spareFound);

/* scoring / combo */
const sStrike = core.scoreThrow({ pinsDown: 10, firstBall: true, standingBefore: 10, streak: 0 });
ok("strike scores pins + bonus", sStrike.kind === "strike" && sStrike.points === 250 && sStrike.streak === 1, sStrike);
const sStrike2 = core.scoreThrow({ pinsDown: 10, firstBall: true, standingBefore: 10, streak: 2 });
ok("strike streak combo grows", sStrike2.points === 300 && sStrike2.streak === 3, sStrike2);
const sSpare = core.scoreThrow({ pinsDown: 3, firstBall: false, standingBefore: 3, streak: 1 });
ok("spare scores pins + bonus + streak", sSpare.kind === "spare" && sSpare.points === 120, sSpare);
const sGutter = core.scoreThrow({ pinsDown: 0, firstBall: true, standingBefore: 10, streak: 3, gutter: true });
ok("gutter resets streak", sGutter.kind === "gutter" && sGutter.points === 0 && sGutter.streak === 0);
const sGolden = core.scoreThrow({ pinsDown: 1, firstBall: false, standingBefore: 4, goldenDown: true, streak: 0 });
ok("golden pin bonus", sGolden.points === 110, sGolden);
const sOpen = core.scoreThrow({ pinsDown: 7, firstBall: true, standingBefore: 10, streak: 2 });
ok("open frame pins only, streak reset", sOpen.points === 70 && sOpen.streak === 0);

/* determinism */
const a = core.simulateThrow({ seed: 99, startX: 0.18, hook: -0.35, power: 0.78 });
const b = core.simulateThrow({ seed: 99, startX: 0.18, hook: -0.35, power: 0.78 });
ok("same throw, same result", a.pinsDown === b.pinsDown &&
  JSON.stringify(a.downIds) === JSON.stringify(b.downIds) && near(a.ballX, b.ballX, 1e-12));
ok("default aim is a good shot", a.pinsDown >= 7, a.pinsDown);

/* physics sanity: pins stay finite, ball ends past deck or stopped */
ok("world settles finite", a.world.settled && a.world.pins.every(p => isFinite(p.x) && isFinite(p.y)));

console.log("\n" + pass + " PASS, " + fail + " FAIL");
process.exit(fail ? 1 : 0);
