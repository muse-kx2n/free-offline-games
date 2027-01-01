/* FOG-RECOVERY-01: save-guard + passport + export/import integrity.
   Run: node tests/save-integrity-test.js  (from repo root) */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log("ok  " + name); } else { fail++; console.log("FAIL " + name); } }
function throws(fn, name) { try { fn(); ok(false, name + " (did not throw)"); } catch (e) { ok(true, name); } }

function fakeStorage(quota) {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      v = String(v);
      let total = v.length; for (const [kk, vv] of m) if (kk !== k) total += vv.length;
      if (quota && total > quota) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; }
      m.set(k, v);
    },
    removeItem: k => m.delete(k),
    _map: m
  };
}

/* ---------- Passport ---------- */
const P = require(path.join(root, "arcade/passport.js"));
function freshPassport(seed) {
  global.localStorage = fakeStorage();
  if (seed !== undefined) global.localStorage.setItem("midnight-passport-v1", seed);
  return global.localStorage;
}

// corrupt JSON: blank profile, original preserved, submit still works
let ls = freshPassport("{not json!!");
let p = P.load();
ok(p.xp === 0 && p.v === 1, "passport corrupt JSON -> blank");
ok(ls.getItem("midnight-passport-v1-corrupt-backup") === "{not json!!", "passport corrupt JSON preserved in backup key");
ok(P.submitResult({ game: "clayline", completed: true }).xpAwarded === 100, "passport submit works after corruption");

// type-corrupt fields must not brick/crash submit
freshPassport(JSON.stringify({ v: 1, xp: "lots", tokens: -5, medals: "gold", best: null, completed: [1], plays: "x", achievements: 7, cosmetics: "gold-cabinet", daily: null, lastGame: 42 }));
p = P.load();
ok(typeof p.xp === "number" && p.tokens === 0 && typeof p.medals === "object" && Array.isArray(p.cosmetics), "passport type-corrupt fields sanitized");
let r; try { r = P.submitResult({ game: "clayline", completed: true, medal: "gold", score: 10 }); } catch (e) { r = null; }
ok(r && r.xpAwarded === 300 && P.load().medals.clayline === "gold", "passport submit survives type-corrupt profile");

// array profile must not silently lose every save
freshPassport(JSON.stringify([1, 2, 3]));
P.submitResult({ game: "clayline", completed: true });
ok(P.load().xp === 100, "passport array profile sanitized and persists");

// import validation + sanitization
freshPassport();
throws(() => P.importProfile(JSON.stringify([1])), "passport import rejects array");
throws(() => P.importProfile(JSON.stringify({ v: 2, xp: 5 })), "passport import rejects future version");
throws(() => P.importProfile(JSON.stringify({ v: 1, xp: "5" })), "passport import rejects string xp");
throws(() => P.importProfile(JSON.stringify({ v: 1, xp: -1 })), "passport import rejects negative xp");
p = P.importProfile(JSON.stringify({ v: 1, xp: 250, tokens: -9, medals: { clayline: "gold", "no-such-game": "gold", bankshot: "platinum" }, cosmetics: ["gold-cabinet", "gold-cabinet", "bogus"], best: { clayline: "hi", bankshot: 42 }, daily: { date: "junk", done: true } }));
ok(p.xp === 250 && p.tokens === 0 && p.medals.clayline === "gold" && !p.medals["no-such-game"] && !p.medals.bankshot, "passport import sanitizes medals/tokens");
ok(p.cosmetics.length === 1 && p.best.bankshot === 42 && p.best.clayline === undefined && p.daily.date === "", "passport import sanitizes cosmetics/best/daily");

// scores: 0 and negative first scores recorded; NaN/Infinity ignored
freshPassport();
P.submitResult({ game: "clayline", score: 0 });
ok(P.load().best.clayline === 0, "passport first score 0 recorded");
P.submitResult({ game: "bankshot", score: -3 });
ok(P.load().best.bankshot === -3, "passport first negative score recorded");
P.submitResult({ game: "clayline", score: Infinity });
P.submitResult({ game: "clayline", score: NaN });
ok(P.load().best.clayline === 0, "passport Infinity/NaN score ignored");

// medal delta only, numeric medal, caller object untouched, daily once
freshPassport();
const input = { game: "clayline", medal: 3, completed: true, daily: true };
r = P.submitResult(input);
ok(input.medal === 3, "passport does not mutate caller result");
ok(r.xpAwarded === 100 + 200 + 150, "passport gold+complete+daily xp");
r = P.submitResult({ game: "clayline", medal: "gold", completed: true, daily: true });
ok(r.xpAwarded === 0, "passport no medal/daily farming on repeat");

// rankFor garbage input
ok(isFinite(P.rankFor(NaN).progress) && P.rankFor(-5).progress >= 0, "passport rankFor NaN/negative safe");

// save failure is reported, not silent, and does not crash submit
ls = freshPassport();
const realSet = ls.setItem; ls.setItem = () => { throw new Error("quota"); };
try { P.submitResult({ game: "clayline", completed: true }); ok(true, "passport submit survives storage failure"); }
catch (e) { ok(false, "passport submit survives storage failure"); }
ok(typeof P.lastSaveOk === "function" && P.lastSaveOk() === false, "passport lastSaveOk false on write failure");
ls.setItem = realSet; P.save(P.load());
ok(P.lastSaveOk() === true, "passport lastSaveOk true after good write");

// cosmetics + export/import roundtrip
freshPassport();
ok(P.buyCosmetic("gold-cabinet") === null, "passport buy without tokens -> null");
P.importProfile(JSON.stringify({ v: 1, xp: 500, tokens: 100, medals: { clayline: "silver" } }));
ok(P.buyCosmetic("gold-cabinet").tokens === 70 && P.buyCosmetic("gold-cabinet") === null, "passport buy deducts once, owned -> null");
const exported = P.exportProfile();
freshPassport(); P.importProfile(exported);
ok(P.load().xp === 500 && P.load().medals.clayline === "silver", "passport export/import roundtrip");

/* ---------- SaveGuard ---------- */
function freshGuard(quota) {
  const storage = fakeStorage(quota);
  class Storage {}
  // route prototype methods to the fake instance store
  const listeners = {};
  const sandbox = {
    console, setInterval: () => 0, setTimeout, clearTimeout, CustomEvent: class { constructor(t) { this.type = t; } },
    Storage, location: { origin: "https://example.test" },
    document: {
      visibilityState: "visible", body: { appendChild() {} }, documentElement: { appendChild() {} },
      getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {} }),
      addEventListener: (t, f) => { listeners[t] = f; }
    }
  };
  sandbox.window = sandbox;
  sandbox.localStorage = storage; sandbox.sessionStorage = fakeStorage();
  sandbox.addEventListener = (t, f) => { listeners[t] = f; };
  sandbox.dispatchEvent = () => true;
  Storage.prototype.setItem = function (k, v) { (this === sandbox.localStorage ? storage : sandbox.sessionStorage).setItem(k, v); };
  Storage.prototype.removeItem = function (k) { (this === sandbox.localStorage ? storage : sandbox.sessionStorage).removeItem(k); };
  // make `this === window.localStorage` work: guard patches Storage.prototype and
  // calls origSet with localStorage as this; our prototype fn routes by identity,
  // but localStorage itself needs setItem/removeItem bound through the prototype:
  Object.setPrototypeOf(storage, Storage.prototype);
  Object.setPrototypeOf(sandbox.sessionStorage, Storage.prototype);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "arcade/save-guard.js"), "utf8"), sandbox);
  return { SG: sandbox.SaveGuard, ls: storage, sandbox };
}

let g = freshGuard();
g.ls.setItem("timber-3d-save-v1", "{}"); g.ls.setItem("midnight-passport-v1", "{}");
g.ls.setItem("auth-token", "x"); g.ls.setItem("api-key", "x"); g.ls.setItem("user-session", "x");
g.ls.setItem("my-password", "x"); g.ls.setItem("fog-import-backup-v1", "x");
let data = JSON.parse(g.SG.exportAll());
ok(data.app === "free-offline-games" && data.version === 1 && data.saves["timber-3d-save-v1"] === "{}", "guard export envelope + game save");
ok(!("auth-token" in data.saves) && !("api-key" in data.saves) && !("user-session" in data.saves) && !("my-password" in data.saves) && !("fog-import-backup-v1" in data.saves), "guard export excludes secret-like + backup keys");

// flush-before-export picks up in-memory state
g.sandbox.__saveNow = () => g.ls.setItem("clayline-best", "99");
data = JSON.parse(g.SG.exportAll());
ok(data.saves["clayline-best"] === "99", "guard export flushes __saveNow first");

// import validation: nothing written on rejection
g = freshGuard(); g.ls.setItem("keep", "1");
throws(() => g.SG.importAll("{nope"), "guard import invalid JSON throws");
throws(() => g.SG.importAll(JSON.stringify([1, 2])), "guard import array throws");
throws(() => g.SG.importAll(JSON.stringify({ app: "other", kind: "all-saves", version: 1, saves: { a: "1" } })), "guard import wrong app throws");
throws(() => g.SG.importAll(JSON.stringify({ app: "free-offline-games", kind: "all-saves", version: 2, saves: { a: "1" } })), "guard import future version throws");
throws(() => g.SG.importAll(JSON.stringify({ app: "free-offline-games", kind: "all-saves", version: 1, saves: {} })), "guard import empty saves throws");
throws(() => g.SG.importAll(JSON.stringify({ a: "x".repeat(3000000) })), "guard import oversized value throws");
ok(g.ls.getItem("keep") === "1" && g.ls.getItem("a") === null, "guard rejected imports write nothing");

// import skips secrets/non-strings, bare-object legacy format still works
let n = g.SG.importAll(JSON.stringify({ "timber-3d-save-v1": "{}", "auth-token": "x", num: 5, ok2: "v" }));
ok(n === 2 && g.ls.getItem("auth-token") === null && g.ls.getItem("ok2") === "v", "guard import skips secret/non-string, counts written");

// undo: restores overwritten, removes newly added
g = freshGuard(); g.ls.setItem("a", "old");
g.SG.importAll(JSON.stringify({ app: "free-offline-games", kind: "all-saves", version: 1, saves: { a: "new", b: "added" } }));
ok(g.ls.getItem("a") === "new" && g.ls.getItem("b") === "added", "guard import overwrites + adds");
ok(typeof g.SG.undoImport === "function" && g.SG.undoImport() === true && g.ls.getItem("a") === "old" && g.ls.getItem("b") === null, "guard undoImport restores pre-import state");

// atomic rollback on quota failure mid-import
g = freshGuard(60); g.ls.setItem("a", "old-value");
throws(() => g.SG.importAll(JSON.stringify({ a: "x".repeat(40), b: "y".repeat(40) })), "guard import quota failure throws");
ok(g.ls.getItem("a") === "old-value" && g.ls.getItem("b") === null, "guard import rolls back on quota failure");

// flush error handling, register dedupe/unregister, reentrancy
g = freshGuard();
let calls = 0; const hook = () => { calls++; };
const un = g.SG.register(hook); g.SG.register(hook);
g.SG.flush(); ok(calls === 1, "guard register dedupes same hook");
if (typeof un === "function") un();
g.SG.flush(); ok(calls === 1, "guard unregister works");
let attempts = 0;
g.sandbox.__saveNow = () => { attempts++; if (attempts === 1) throw new Error("boom"); g.ls.setItem("s", "1"); };
ok(g.SG.flush() === false, "guard flush reports failure when __saveNow throws");
ok(g.SG.flush() === true && g.ls.getItem("s") === "1", "guard flush retries after failure");
g.sandbox.__saveNow = () => { g.SG.flush(); };
ok(g.SG.flush() === true, "guard flush reentrancy-safe");

console.log(`\nsave-integrity: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
