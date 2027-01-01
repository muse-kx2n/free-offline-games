/* Midnight Arcade Passport — shared profile for all games.
   Include from a game page:  <script src="../arcade/passport.js"></script>
   Then report a finished run:
     window.ArcadePassport.submitResult({
       game: "pocket-pool",      // game id (route slug)
       score: 1234,              // number, optional
       medal: "gold",            // "bronze" | "silver" | "gold", optional
       completed: true,          // finished a run/level, optional
       daily: false              // was this the daily challenge, optional
     });
   Returns { xpAwarded, tokensAwarded, newAchievements, profile } or null.
   Safe standalone: no-ops gracefully if localStorage is unavailable.
   Tokens are earned only and buy cosmetics only. No purchases, ever. */
(function (global) {
  "use strict";
  var KEY = "midnight-passport-v1";
  var CORRUPT_KEY = KEY + "-corrupt-backup"; // unparseable profile preserved here, never silently destroyed
  var saveOk = true;
  var GAMES = ["rocket-jubilee","pocket-pool","streetball","clayline","harbor-run","apex-drift","bankshot","penalty-panic","ten-pin-rush","big-air-bmx","forklift-frenzy","deep-sea-salvage","timber-3d",
    "apex-drift-afterlight", /* Apex Drift: Afterlight Rally */
    "midnight-chess",        /* Midnight Chess Academy */
    "motherlode-mine",       /* Motherlode: Deep Mining World */
    "midnight-fishing",      /* Midnight Fishing */
    "money-tycoon",          /* Money Tycoon: Midnight Empire */
    "lanternwatch",          /* Lanternwatch */
    "nightline-express",     /* Nightline Express: Railway World */
    "midnight-pool",         /* Midnight Pool Masters */
    "midnight-ludo",         /* Midnight Ludo */
    "timber-empire",         /* Timber Empire */
    "candy-kingdom",        /* Sugarfall Kingdom */
    "moondeep-delve",        /* Moondeep Delve */
    "moonlight-acres",       /* Moonlight Acres */
    "emberhold-defense",     /* Emberhold Defense */
    "midnight-cards",       /* Midnight Cards */
    "deadfall-homestead",    /* Deadfall Homestead */
    "starfall-runner",       /* Starfall Runner */
    "midnight-diner",        /* Midnight Diner */
    "castlefall-siege"];     /* Castlefall Siege */       /* Midnight Diner */      /* Starfall Runner */  /* Deadfall Homestead */       /* Midnight Cards */    /* Emberhold Defense */
  /* Admission rule (hub32 truthful): Daily / Surprise pools = VERIFIED games only
     (Flagship/Premium + complete in arcade/games.json). Lab/beta games — Clayline
     included — are NOT admitted until promoted to Premium/Flagship and verified;
     promotion in the manifest is what admits them. GAMES stays all 32 for medals. */
  var VERIFIED = ["timber-empire","motherlode-mine","nightline-express","midnight-pool","money-tycoon","midnight-chess","midnight-fishing","lanternwatch","apex-drift-afterlight","midnight-ludo","midnight-cards","moonlight-acres","emberhold-defense"];
  var DAILY_POOL = VERIFIED.slice();
  var SURPRISE_POOL = VERIFIED.slice();
  var LAB = GAMES.filter(function (g) { return VERIFIED.indexOf(g) < 0; });
  var RANKS = [[0,"Rookie"],[200,"Night Player"],[500,"Arcade Regular"],[1000,"Midnight Pro"],[2000,"Neon Legend"],[4000,"Night Champion"]];
  var MEDAL_XP = { bronze: 50, silver: 100, gold: 200 };
  var MEDAL_TOKENS = { bronze: 5, silver: 10, gold: 20 };
  var MEDAL_RANK = { none: 0, bronze: 1, silver: 2, gold: 3 };
  var ACHIEVEMENTS = [
    { id: "all-rounder", name: "All-Rounder", desc: "Complete a run in 6 different games", icon: "🎲" },
    { id: "perfectionist", name: "Perfectionist", desc: "Earn 3 gold medals", icon: "✨" },
    { id: "night-owl", name: "Night Owl", desc: "Finish a game between midnight and 4am", icon: "🦉" },
    { id: "collector", name: "Collector", desc: "Earn a medal in every game", icon: "🏅" },
    { id: "master", name: "Master of the Arcade", desc: "Reach Night Champion rank", icon: "👑" }
  ];
  var COSMETICS = [
    { id: "gold-cabinet", name: "Golden Cabinet Frame", icon: "🖼️", cost: 30 },
    { id: "neon-sign", name: "Neon Arcade Sign", icon: "💡", cost: 60 },
    { id: "star-curtain", name: "Star Curtain", icon: "🌠", cost: 100 },
    { id: "champion-crown", name: "Champion Crown", icon: "👑", cost: 200 }
  ];
  var VARIATIONS = ["Beat your best score","No-miss run","Speed run","Golden targets only","One-life challenge","Streak master","Underdog mode","Perfect finish"];

  function blank() {
    return { v: 1, xp: 0, tokens: 0, medals: {}, best: {}, completed: {}, plays: {},
             achievements: {}, cosmetics: [], daily: { date: "", done: false },
             lastGame: "", created: Date.now() };
  }
  function isObj(x) { return !!x && typeof x === "object" && !Array.isArray(x); }
  function num(x, max) { return (typeof x === "number" && isFinite(x) && x > 0) ? Math.min(x, max) : 0; }
  /* Coerce any stored/imported value into a valid profile. Unknown games,
     invalid medals, wrong-typed fields are dropped instead of bricking
     submitResult (a string `medals` used to throw on every game finish). */
  function sanitize(p) {
    var b = blank();
    if (!isObj(p)) return b;
    b.xp = num(p.xp, 100000000); b.tokens = num(p.tokens, 100000000);
    if (isObj(p.medals)) GAMES.forEach(function (g) { if (MEDAL_RANK[p.medals[g]]) b.medals[g] = p.medals[g]; });
    if (isObj(p.best)) GAMES.forEach(function (g) {
      var s = p.best[g];
      if (typeof s === "number" && isFinite(s)) b.best[g] = Math.max(-1e12, Math.min(1e12, s));
    });
    if (isObj(p.completed)) GAMES.forEach(function (g) { if (p.completed[g]) b.completed[g] = true; });
    if (isObj(p.plays)) GAMES.forEach(function (g) { var n = num(p.plays[g], 1000000); if (n) b.plays[g] = Math.floor(n); });
    if (isObj(p.achievements)) ACHIEVEMENTS.forEach(function (a) {
      var ts = p.achievements[a.id];
      if (typeof ts === "number" && isFinite(ts) && ts > 0) b.achievements[a.id] = ts;
    });
    if (Array.isArray(p.cosmetics)) COSMETICS.forEach(function (c) {
      if (p.cosmetics.indexOf(c.id) >= 0) b.cosmetics.push(c.id);
    });
    if (isObj(p.daily) && /^\d{4}-\d{2}-\d{2}$/.test(p.daily.date || ""))
      b.daily = { date: p.daily.date, done: !!p.daily.done };
    if (GAMES.indexOf(p.lastGame) >= 0) b.lastGame = p.lastGame;
    if (typeof p.created === "number" && isFinite(p.created) && p.created > 0) b.created = p.created;
    return b;
  }
  function load() {
    var raw = null;
    try { raw = global.localStorage && global.localStorage.getItem(KEY); } catch (e) {}
    if (!raw) return blank();
    try { return sanitize(JSON.parse(raw)); }
    catch (e) {
      // Preserve the unreadable bytes before anything overwrites them.
      try {
        if (global.localStorage && global.localStorage.getItem(CORRUPT_KEY) !== raw)
          global.localStorage.setItem(CORRUPT_KEY, raw);
      } catch (e2) {}
      return blank();
    }
  }
  function save(p) {
    var clean = sanitize(p), json = JSON.stringify(clean);
    saveOk = false;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(KEY, json);
        saveOk = global.localStorage.getItem(KEY) === json; // read-back verify
      }
    } catch (e) { saveOk = false; }
    return clean;
  }
  function rankFor(xp) {
    xp = num(xp, 100000000);
    var cur = RANKS[0], next = null;
    for (var i = 0; i < RANKS.length; i++) {
      if (xp >= RANKS[i][0]) cur = RANKS[i];
      else { next = RANKS[i]; break; }
    }
    return { title: cur[1], floor: cur[0], nextTitle: next ? next[1] : null,
             nextAt: next ? next[0] : null,
             progress: next ? Math.min(1, (xp - cur[0]) / (next[0] - cur[0])) : 1 };
  }
  function checkAchievements(p, hour) {
    var newly = [];
    function grant(id) { if (!p.achievements[id]) { p.achievements[id] = Date.now(); newly.push(id); } }
    var completedGames = GAMES.filter(function (g) { return p.completed[g]; }).length;
    var golds = GAMES.filter(function (g) { return p.medals[g] === "gold"; }).length;
    var medalled = GAMES.filter(function (g) { return p.medals[g]; }).length;
    if (completedGames >= 6) grant("all-rounder");
    if (golds >= 3) grant("perfectionist");
    if (hour !== undefined && hour >= 0 && hour < 4) grant("night-owl");
    if (medalled >= GAMES.length) grant("collector");
    if (rankFor(p.xp).title === "Night Champion") grant("master");
    return newly;
  }
  function submitResult(result) {
    if (!result || GAMES.indexOf(result.game) < 0) return null;
    var medal = result.medal; // never mutate the caller's object
    if (typeof medal === "number") medal = [null,"bronze","silver","gold"][medal] || undefined;
    var completed = result.completed === undefined ? !!(result.finished || result.won) : !!result.completed;
    var p = load(), xp = 0, tokens = 0;
    p.plays[result.game] = (p.plays[result.game] || 0) + 1;
    p.lastGame = result.game;
    if (completed && !p.completed[result.game]) {
      p.completed[result.game] = true; xp += 100; tokens += 10; // first completion only
    }
    if (medal && MEDAL_RANK[medal]) {
      var old = p.medals[result.game] || "none";
      if (MEDAL_RANK[medal] > MEDAL_RANK[old]) { // upgrade delta only, no farming
        xp += MEDAL_XP[medal] - (MEDAL_XP[old] || 0);
        tokens += MEDAL_TOKENS[medal] - (MEDAL_TOKENS[old] || 0);
        p.medals[result.game] = medal;
      }
    }
    if (typeof result.score === "number" && isFinite(result.score)) {
      if (p.best[result.game] === undefined) p.best[result.game] = result.score; // first score, even 0/negative
      else if (result.score > p.best[result.game]) { xp += 10; p.best[result.game] = result.score; } // new personal best, flat
    }
    var today = new Date().toISOString().slice(0, 10);
    if (result.daily && completed && !(p.daily.date === today && p.daily.done)) {
      p.daily = { date: today, done: true }; xp += 150; tokens += 15;
    }
    p.xp += xp; p.tokens += tokens;
    var newly = checkAchievements(p, new Date().getHours());
    p = save(p); // sanitized copy actually persisted; check lastSaveOk() for write failure
    return { xpAwarded: xp, tokensAwarded: tokens, newAchievements: newly, profile: p };
  }
  function dailyChallenge(date) {
    var d = (date || new Date()).toISOString().slice(0, 10);
    var h = 0; for (var i = 0; i < d.length; i++) h = (h * 31 + d.charCodeAt(i)) >>> 0;
    var game = DAILY_POOL[h % DAILY_POOL.length];
    var variation = VARIATIONS[Math.floor(h / DAILY_POOL.length) % VARIATIONS.length];
    var route = "../" + game + "/";
    return { date: d, game: game, variation: variation,
             url: route + "?seed=" + d.replace(/-/g, "") + "&challenge=daily" };
  }
  function surprise(challenge) {
    var p = load();
    var pool = SURPRISE_POOL.filter(function (g) { return g !== p.lastGame; });
    var game = pool[Math.floor(Math.random() * pool.length)];
    var route = "../" + game + "/";
    if (challenge) {
      var v = VARIATIONS[Math.floor(Math.random() * VARIATIONS.length)];
      return { game: game, variation: v,
               url: route + "?seed=" + Math.floor(Math.random() * 1e9) + "&challenge=surprise" };
    }
    return { game: game, url: route };
  }
  function buyCosmetic(id) {
    var p = load();
    var item = COSMETICS.filter(function (c) { return c.id === id; })[0];
    if (!item || p.cosmetics.indexOf(id) >= 0 || p.tokens < item.cost) return null;
    p.tokens -= item.cost; p.cosmetics.push(id); save(p); return p;
  }

  global.ArcadePassport = {
    GAMES: GAMES, VERIFIED: VERIFIED, DAILY_POOL: DAILY_POOL, SURPRISE_POOL: SURPRISE_POOL, LAB: LAB, RANKS: RANKS, ACHIEVEMENTS: ACHIEVEMENTS, COSMETICS: COSMETICS,
    load: load, save: save, blank: blank, rankFor: rankFor,
    submitResult: submitResult, dailyChallenge: dailyChallenge,
    surprise: surprise, buyCosmetic: buyCosmetic,
    exportProfile: function () { return JSON.stringify(load(), null, 2); },
    importProfile: function (json) {
      var p = JSON.parse(json);
      if (!isObj(p) || p.v !== 1 || typeof p.xp !== "number" || !isFinite(p.xp) || p.xp < 0)
        throw new Error("Invalid passport file");
      return save(p); // save() sanitizes every other field
    },
    sanitize: sanitize,
    lastSaveOk: function () { return saveOk; }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = global.ArcadePassport;
})(typeof window !== "undefined" ? window : globalThis);
