/* Apex Drift: Afterlight Rally — campaign data + pure economy/progression logic.
   Works in browser (window.AfterlightData) and Node (module.exports) for tests. */
(function (root) {
  'use strict';

  var DISTRICTS = [
    { id: 'harbor',  name: 'Harbor District',  tagline: 'Wet docks, container canyons, first lights back on.', rival: 'Rook', playable: true },
    { id: 'foundry', name: 'Foundry District', tagline: 'Furnace glow and iron bridges. Opening soon.', rival: 'Sable', playable: false },
    { id: 'alpine',  name: 'Alpine District',  tagline: 'The summit circuit. Vex is waiting. Opening soon.', rival: 'Vex', playable: false }
  ];

  // 15 handcrafted events. Chapter 1 (1-5) playable in this slice; 6-15 data-ready, locked "coming".
  // medalScore: drift+finish score thresholds. timeLimit seconds. rivalPace: ghost speed factor.
  var EVENTS = [
    { id: 1, district: 'harbor', name: 'First Light', type: 'sprint', seed: 1101, length: 260, curves: 0.55, traffic: 4, timeLimit: 75, rival: 'Rook', rivalPace: 0.86, medalScore: [900, 1600, 2400], reward: 220,
      storyBefore: [['Mara', 'Storm took the whole circuit dark for a year. Tonight the Harbor lights come back — and you are driving the reopening run.'], ['Rook', 'That old coupe? Cute. Try to keep my taillights in sight, newcomer.']],
      storyAfter: [['Mara', 'You finished. The crowd remembered how to cheer. Rook noticed too.']] },
    { id: 2, district: 'harbor', name: 'Container Canyon', type: 'drift', seed: 1207, length: 300, curves: 0.8, traffic: 6, timeLimit: 85, rival: 'Rook', rivalPace: 0.90, medalScore: [1400, 2300, 3400], reward: 280,
      storyBefore: [['Mara', 'Containers make walls. Drift score is what the sponsors watch — slide clean, do not kiss the steel.']],
      storyAfter: [['Rook', 'Okay. The coupe can dance. Canyon rematch is mine though.']] },
    { id: 3, district: 'harbor', name: 'Ferry Slip Slalom', type: 'sprint', seed: 1313, length: 320, curves: 0.95, traffic: 9, timeLimit: 90, rival: 'Rook', rivalPace: 0.94, medalScore: [1500, 2500, 3700], reward: 340,
      storyBefore: [['Mara', 'Ferry traffic, wet paint, narrow slips. Brakes are a skill, not a suggestion.']],
      storyAfter: [['Mara', 'Clean through the slips. Your suspension is begging for an upgrade, by the way.']] },
    { id: 4, district: 'harbor', name: 'Rook’s Wake', type: 'duel', seed: 1429, length: 360, curves: 1.05, traffic: 8, timeLimit: 100, rival: 'Rook', rivalPace: 1.0, medalScore: [1900, 3100, 4500], reward: 450,
      storyBefore: [['Rook', 'No more warm-ups. Beat my ghost through the wake and the Harbor is yours.'], ['Mara', 'His ghost line is perfect. Yours can be braver. Handbrake late, throttle early.']],
      storyAfter: [['Rook', '...You actually did it. Fine. Harbor champion. Vex will hear about this.']] },
    { id: 5, district: 'harbor', name: 'Harbor Finale: Afterlight', type: 'finale', seed: 1543, length: 420, curves: 1.15, traffic: 11, timeLimit: 115, rival: 'Rook', rivalPace: 1.04, medalScore: [2400, 3900, 5600], reward: 650,
      storyBefore: [['Mara', 'Full Harbor loop under the reopening fireworks. Win this and the Foundry district has to open its gates.'], ['Rook', 'I will be right behind you. Or in front. Let us see.']],
      storyAfter: [['Mara', 'Harbor reopened — and you lit it. Foundry next, when the furnaces are ready.'], ['Vex', 'Message received, little coupe. The mountain is patient. I am not.']] },

    { id: 6,  district: 'foundry', name: 'Furnace Row', type: 'sprint', seed: 2101, length: 340, curves: 0.9, traffic: 8, timeLimit: 95, rival: 'Sable', rivalPace: 1.02, medalScore: [2100, 3400, 4900], reward: 520, coming: true, storyBefore: [['Mara', 'Foundry heat shimmers off the iron. Sable runs this district like a ledger — nothing wasted.']], storyAfter: [] },
    { id: 7,  district: 'foundry', name: 'Slag Drift', type: 'drift', seed: 2213, length: 360, curves: 1.1, traffic: 7, timeLimit: 100, rival: 'Sable', rivalPace: 1.05, medalScore: [2600, 4100, 5900], reward: 580, coming: true, storyBefore: [], storyAfter: [] },
    { id: 8,  district: 'foundry', name: 'Iron Bridge', type: 'sprint', seed: 2327, length: 380, curves: 1.0, traffic: 12, timeLimit: 105, rival: 'Sable', rivalPace: 1.08, medalScore: [2600, 4200, 6000], reward: 640, coming: true, storyBefore: [], storyAfter: [] },
    { id: 9,  district: 'foundry', name: 'Sable’s Ledger', type: 'duel', seed: 2437, length: 400, curves: 1.2, traffic: 10, timeLimit: 110, rival: 'Sable', rivalPace: 1.12, medalScore: [3000, 4700, 6700], reward: 800, coming: true, storyBefore: [], storyAfter: [] },
    { id: 10, district: 'foundry', name: 'Foundry Finale: White Heat', type: 'finale', seed: 2549, length: 460, curves: 1.3, traffic: 13, timeLimit: 125, rival: 'Sable', rivalPace: 1.16, medalScore: [3500, 5500, 7800], reward: 1000, coming: true, storyBefore: [], storyAfter: [] },

    { id: 11, district: 'alpine', name: 'Switchback Dawn', type: 'sprint', seed: 3101, length: 400, curves: 1.35, traffic: 8, timeLimit: 115, rival: 'Vex', rivalPace: 1.14, medalScore: [3400, 5300, 7500], reward: 900, coming: true, storyBefore: [['Mara', 'Thin air, thinner guardrails. Vex built this road to break champions.']], storyAfter: [] },
    { id: 12, district: 'alpine', name: 'Glacier Drift', type: 'drift', seed: 3217, length: 420, curves: 1.45, traffic: 7, timeLimit: 120, rival: 'Vex', rivalPace: 1.18, medalScore: [4000, 6200, 8800], reward: 980, coming: true, storyBefore: [], storyAfter: [] },
    { id: 13, district: 'alpine', name: 'The Long Descent', type: 'sprint', seed: 3331, length: 460, curves: 1.4, traffic: 12, timeLimit: 130, rival: 'Vex', rivalPace: 1.22, medalScore: [4200, 6500, 9200], reward: 1100, coming: true, storyBefore: [], storyAfter: [] },
    { id: 14, district: 'alpine', name: 'Vex, Sector One', type: 'duel', seed: 3449, length: 480, curves: 1.55, traffic: 10, timeLimit: 140, rival: 'Vex', rivalPace: 1.27, medalScore: [4800, 7400, 10400], reward: 1400, coming: true, storyBefore: [], storyAfter: [] },
    { id: 15, district: 'alpine', name: 'Afterlight Grand Finale', type: 'finale', seed: 3571, length: 560, curves: 1.65, traffic: 14, timeLimit: 160, rival: 'Vex', rivalPace: 1.32, medalScore: [5800, 9000, 12600], reward: 2200, coming: true, storyBefore: [['Vex', 'Three sectors. My ghost. Your old coupe. Let the mountain decide.']], storyAfter: [['Mara', 'Champion of the Afterlight. The circuit is lit again — all of it.']] }
  ];

  var UPGRADES = [
    { id: 'tires',      name: 'Tires',      icon: '◎', desc: 'Grip + drift control. Slides hold longer, recover cleaner.', max: 5, base: 180 },
    { id: 'brakes',     name: 'Brakes',     icon: '◉', desc: 'Stop later, rotate sharper with the handbrake.', max: 5, base: 160 },
    { id: 'engine',     name: 'Engine',     icon: '⚙', desc: 'Top speed and acceleration out of every corner.', max: 5, base: 240 },
    { id: 'turbo',      name: 'Turbo',      icon: '✦', desc: 'Boost power and refill speed when drifting.', max: 5, base: 260 },
    { id: 'suspension', name: 'Suspension', icon: '≋', desc: 'Stability over crests, less speed lost off-line.', max: 5, base: 170 }
  ];

  function upgradeCost(id, level) { // level = current level (0-based), cost to buy next
    var u = null;
    for (var i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) u = UPGRADES[i];
    if (!u || level >= u.max) return null;
    return Math.round(u.base * Math.pow(1.55, level) / 10) * 10;
  }

  function defaultSave() {
    return {
      version: 1, credits: 300, xp: 0,
      upgrades: { tires: 0, brakes: 0, engine: 0, turbo: 0, suspension: 0 },
      medals: {}, best: {}, completed: {}, seenStory: {}, freeBest: 0, races: 0
    };
  }

  function normalizeSave(raw) {
    var s = defaultSave();
    if (!raw || typeof raw !== 'object') return s;
    if (isFinite(raw.credits)) s.credits = Math.max(0, Math.floor(raw.credits));
    if (isFinite(raw.xp)) s.xp = Math.max(0, Math.floor(raw.xp));
    if (raw.upgrades) for (var k in s.upgrades) {
      var v = raw.upgrades[k];
      if (isFinite(v)) s.upgrades[k] = Math.max(0, Math.min(5, Math.floor(v)));
    }
    ['medals', 'best', 'completed', 'seenStory'].forEach(function (f) {
      if (raw[f] && typeof raw[f] === 'object' && !Array.isArray(raw[f])) {
        for (var id in raw[f]) {
          var val = raw[f][id];
          if (f === 'medals' && isFinite(val)) s[f][id] = Math.max(0, Math.min(3, Math.floor(val)));
          else if (f === 'best' && isFinite(val)) s[f][id] = Math.max(0, val);
          else if ((f === 'completed' || f === 'seenStory') && val) s[f][id] = true;
        }
      }
    });
    if (isFinite(raw.freeBest)) s.freeBest = Math.max(0, raw.freeBest);
    if (isFinite(raw.races)) s.races = Math.max(0, Math.floor(raw.races));
    return s;
  }

  function eventById(id) {
    for (var i = 0; i < EVENTS.length; i++) if (EVENTS[i].id === id) return EVENTS[i];
    return null;
  }

  // Event unlocked if playable district and previous event completed (event 1 always).
  function isUnlocked(save, id) {
    var ev = eventById(id);
    if (!ev || ev.coming) return false;
    if (id === 1) return true;
    return !!save.completed[id - 1];
  }

  function medalFor(ev, score, finished) {
    if (!finished) return 0;
    if (score >= ev.medalScore[2]) return 3;
    if (score >= ev.medalScore[1]) return 2;
    if (score >= ev.medalScore[0]) return 1;
    return 0; // finished but below bronze still completes the event
  }

  // Fail-forward: even a DNF pays for distance + drift. Finishing pays reward scaled by medal.
  function earnings(ev, result) {
    var progressPay = Math.round(120 * Math.max(0, Math.min(1, result.progress || 0)));
    var driftPay = Math.round((result.driftScore || 0) / 25);
    if (!result.finished) return Math.max(25, progressPay + driftPay);
    var medalBonus = [0.6, 1, 1.35, 1.8][result.medal || 0];
    var rivalBonus = result.beatRival ? 150 : 0;
    return Math.round(ev.reward * medalBonus) + driftPay + rivalBonus;
  }

  function xpFor(result) {
    return Math.round(40 * (result.progress || 0)) + (result.finished ? 60 + 40 * (result.medal || 0) : 0) + (result.beatRival ? 50 : 0);
  }

  // Apply a race result to save (mutates + returns summary). Pure aside from mutation.
  function applyResult(save, ev, result) {
    result.medal = medalFor(ev, result.score || 0, !!result.finished);
    var pay = earnings(ev, result);
    var xp = xpFor(result);
    save.credits += pay;
    save.xp += xp;
    save.races += 1;
    var newMedal = false;
    if (result.finished) {
      save.completed[ev.id] = true;
      if (result.medal > (save.medals[ev.id] || 0)) { save.medals[ev.id] = result.medal; newMedal = result.medal > 0; }
      if (!save.best[ev.id] || result.score > save.best[ev.id]) save.best[ev.id] = result.score;
    }
    return { pay: pay, xp: xp, medal: result.medal, newMedal: newMedal, unlockedNext: result.finished && !!eventById(ev.id + 1) && !eventById(ev.id + 1).coming };
  }

  function buyUpgrade(save, id) {
    var lvl = save.upgrades[id];
    if (lvl === undefined) return { ok: false, reason: 'unknown' };
    var cost = upgradeCost(id, lvl);
    if (cost === null) return { ok: false, reason: 'maxed' };
    if (save.credits < cost) return { ok: false, reason: 'credits', cost: cost };
    save.credits -= cost;
    save.upgrades[id] = lvl + 1;
    return { ok: true, cost: cost, level: lvl + 1 };
  }

  // Derived car stats from upgrades — single source of truth for race + garage display.
  function carStats(up) {
    return {
      topSpeed: 118 + up.engine * 7,          // km/h display-ish units
      accel: 26 + up.engine * 3.2,
      grip: 1 + up.tires * 0.09,
      driftHold: 1 + up.tires * 0.12,
      brake: 55 + up.brakes * 9,
      handbrake: 1 + up.brakes * 0.1,
      boostPower: 34 + up.turbo * 7,
      boostRefill: 7 + up.turbo * 2.2,
      stability: 1 + up.suspension * 0.1,
      offroadLoss: Math.max(0.35, 0.75 - up.suspension * 0.08)
    };
  }

  function totalMedals(save) {
    var n = 0; for (var k in save.medals) n += save.medals[k] || 0; return n;
  }

  var api = {
    DISTRICTS: DISTRICTS, EVENTS: EVENTS, UPGRADES: UPGRADES,
    upgradeCost: upgradeCost, defaultSave: defaultSave, normalizeSave: normalizeSave,
    eventById: eventById, isUnlocked: isUnlocked, medalFor: medalFor,
    earnings: earnings, xpFor: xpFor, applyResult: applyResult,
    buyUpgrade: buyUpgrade, carStats: carStats, totalMedals: totalMedals
  };
  root.AfterlightData = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
