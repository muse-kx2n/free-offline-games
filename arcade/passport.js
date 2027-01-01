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
  function load() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(KEY);
      if (!raw) return blank();
      var p = JSON.parse(raw), b = blank();
      for (var k in b) if (p[k] === undefined) p[k] = b[k];
      return p;
    } catch (e) { return blank(); }
  }
  function save(p) {
    try { if (global.localStorage) global.localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
    return p;
  }
  function rankFor(xp) {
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
    if (typeof result.medal === "number") result.medal = [null,"bronze","silver","gold"][result.medal] || undefined;
    if (result.completed === undefined) result.completed = !!(result.finished || result.won);
    var p = load(), xp = 0, tokens = 0;
    p.plays[result.game] = (p.plays[result.game] || 0) + 1;
    p.lastGame = result.game;
    if (result.completed && !p.completed[result.game]) {
      p.completed[result.game] = true; xp += 100; tokens += 10; // first completion only
    }
    if (result.medal && MEDAL_RANK[result.medal]) {
      var old = p.medals[result.game] || "none";
      if (MEDAL_RANK[result.medal] > MEDAL_RANK[old]) { // upgrade delta only, no farming
        xp += MEDAL_XP[result.medal] - (MEDAL_XP[old] || 0);
        tokens += MEDAL_TOKENS[result.medal] - (MEDAL_TOKENS[old] || 0);
        p.medals[result.game] = result.medal;
      }
    }
    if (typeof result.score === "number" && result.score > (p.best[result.game] || 0)) {
      if (p.best[result.game] !== undefined) xp += 10; // new personal best, flat
      p.best[result.game] = result.score;
    }
    var today = new Date().toISOString().slice(0, 10);
    if (result.daily && result.completed && !(p.daily.date === today && p.daily.done)) {
      p.daily = { date: today, done: true }; xp += 150; tokens += 15;
    }
    p.xp += xp; p.tokens += tokens;
    var newly = checkAchievements(p, new Date().getHours());
    save(p);
    return { xpAwarded: xp, tokensAwarded: tokens, newAchievements: newly, profile: p };
  }
  function dailyChallenge(date) {
    var d = (date || new Date()).toISOString().slice(0, 10);
    var h = 0; for (var i = 0; i < d.length; i++) h = (h * 31 + d.charCodeAt(i)) >>> 0;
    var game = GAMES[h % GAMES.length];
    var variation = VARIATIONS[Math.floor(h / GAMES.length) % VARIATIONS.length];
    var route = "../" + game + "/";
    return { date: d, game: game, variation: variation,
             url: route + "?seed=" + d.replace(/-/g, "") + "&challenge=daily" };
  }
  function surprise(challenge) {
    var p = load();
    var pool = GAMES.filter(function (g) { return g !== p.lastGame; });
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
    GAMES: GAMES, RANKS: RANKS, ACHIEVEMENTS: ACHIEVEMENTS, COSMETICS: COSMETICS,
    load: load, save: save, blank: blank, rankFor: rankFor,
    submitResult: submitResult, dailyChallenge: dailyChallenge,
    surprise: surprise, buyCosmetic: buyCosmetic,
    exportProfile: function () { return JSON.stringify(load(), null, 2); },
    importProfile: function (json) {
      var p = JSON.parse(json);
      if (!p || p.v !== 1 || typeof p.xp !== "number") throw new Error("Invalid passport file");
      var b = blank(); for (var k in b) if (p[k] === undefined) p[k] = b[k];
      return save(p);
    }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = global.ArcadePassport;
})(typeof window !== "undefined" ? window : globalThis);
