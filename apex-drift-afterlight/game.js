/* Apex Drift: Afterlight Rally — deep campaign vertical slice (Harbor chapter).
   Custom canvas pseudo-3D engine: lighter than Phaser (~315KB gz) and purpose-built
   for this road renderer, so initial load stays tiny and 60fps on phone is easy. */
(function () {
  'use strict';
  var D = window.AfterlightData;
  var SAVE_KEY = 'apex-afterlight-save-v1';
  var PASSPORT_KEY = 'midnight-passport-v1';

  // ---------- save ----------
  var BACKUP_KEY = 'apex-afterlight-save-backup';
  function loadSave() {
    try { return D.normalizeSave(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); }
    catch (e) {
      try { return D.normalizeSave(JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null')); }
      catch (e2) { return D.defaultSave(); }
    }
  }
  var save = loadSave();
  function storeSave() {
    try {
      var prev = localStorage.getItem(SAVE_KEY);
      if (prev) { try { JSON.parse(prev); localStorage.setItem(BACKUP_KEY, prev); } catch (e) {} }
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) {}
  }

  function submitPassport(result) {
    var payload = {
      game: 'apex-drift-afterlight', gameId: 'apex-drift-afterlight', score: result.score || 0,
      medal: result.medal || 0, xp: result.xp || 0, tokens: result.pay || 0,
      eventId: result.eventId || null, finished: !!result.finished, at: Date.now()
    };
    try {
      if (window.ArcadePassport && typeof window.ArcadePassport.submitResult === 'function') {
        window.ArcadePassport.submitResult(payload); return;
      }
    } catch (e) {}
    try {
      var p = JSON.parse(localStorage.getItem(PASSPORT_KEY) || '{}');
      p.xp = (p.xp || 0) + payload.xp;
      p.tokens = (p.tokens || 0) + payload.tokens;
      p.medals = p.medals || {};
      if (payload.medal > 0) p.medals[payload.gameId] = Math.max(p.medals[payload.gameId] || 0, payload.medal);
      p.best = p.best || {};
      p.best[payload.gameId] = Math.max(p.best[payload.gameId] || 0, payload.score);
      p.results = (p.results || []).concat([payload]).slice(-50);
      localStorage.setItem(PASSPORT_KEY, JSON.stringify(p));
    } catch (e) {}
  }

  // ---------- dom / canvas ----------
  var stage = document.getElementById('stage');
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var screenEl = document.getElementById('screen');
  var hud = document.getElementById('hud');
  var touchUI = document.getElementById('touchUI');
  var W = 420, H = 760, DPR = 1;
  function resize() {
    var vw = window.innerWidth, vh = window.innerHeight;
    var scale = Math.min(vw / 420, vh / 760);
    W = Math.round(420 * scale); H = Math.round(760 * scale);
    if (vw < 420 && vh / vw > 760 / 420) { W = vw; H = vh; }
    DPR = Math.min(2, window.devicePixelRatio || 1);
    stage.style.width = W + 'px'; stage.style.height = H + 'px';
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  }
  window.addEventListener('resize', resize); resize();

  function el(html) { screenEl.innerHTML = html; screenEl.scrollTop = 0; }
  function toast(msg) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2400);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function medalStr(m) { return '★★★'.slice(0, m) + '☆☆☆'.slice(0, 3 - m); }
  function walletHtml() {
    return '<div class="wallet"><span class="pill">🪙 <b>' + save.credits + '</b> credits</span>' +
      '<span class="pill">⭐ <b>' + D.totalMedals(save) + '</b>/45 medals</span>' +
      '<span class="pill">XP <b>' + save.xp + '</b></span></div>';
  }

  // ---------- audio (synth, no assets) ----------
  var audio = { ctx: null, muted: false, engineOsc: null, engineGain: null, driftGain: null };
  function initAudio() {
    if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      audio.ctx = new AC();
      audio.engineOsc = audio.ctx.createOscillator(); audio.engineOsc.type = 'sawtooth';
      var filt = audio.ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 700;
      audio.engineGain = audio.ctx.createGain(); audio.engineGain.gain.value = 0;
      audio.engineOsc.connect(filt); filt.connect(audio.engineGain); audio.engineGain.connect(audio.ctx.destination);
      audio.engineOsc.start();
      var len = audio.ctx.sampleRate * 1, buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      var noise = audio.ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
      var bp = audio.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400;
      audio.driftGain = audio.ctx.createGain(); audio.driftGain.gain.value = 0;
      noise.connect(bp); bp.connect(audio.driftGain); audio.driftGain.connect(audio.ctx.destination);
      noise.start();
    } catch (e) {}
  }
  function beep(freq, dur, type, vol, slide) {
    if (!audio.ctx || audio.muted) return;
    var o = audio.ctx.createOscillator(), g = audio.ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, audio.ctx.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.12, audio.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.ctx.currentTime + dur);
    o.connect(g); g.connect(audio.ctx.destination); o.start(); o.stop(audio.ctx.currentTime + dur);
  }
  function chime() { [660, 880, 1320].forEach(function (f, i) { setTimeout(function () { beep(f, 0.35, 'sine', 0.1); }, i * 90); }); }
  document.getElementById('muteBtn').addEventListener('click', function () {
    audio.muted = !audio.muted; this.textContent = audio.muted ? '🔇' : '🔊';
    if (audio.engineGain) audio.engineGain.gain.value = 0;
    if (audio.driftGain) audio.driftGain.gain.value = 0;
  });

  // ---------- screens ----------
  function showMenu() {
    stopRace(); hud.classList.add('hidden'); touchUI.classList.add('hidden');
    document.getElementById('pauseBtn').classList.add('hidden');
    var next = D.EVENTS.filter(function (e) { return D.isUnlocked(save, e.id) && !save.completed[e.id]; })[0];
    el('<div class="kicker">G’S MIDNIGHT ARCADE · FLAGSHIP</div>' +
      '<h1 class="title">APEX DRIFT<br><em>AFTERLIGHT</em> RALLY</h1>' +
      '<p class="sub">A blackout storm killed the legendary night circuit for a year. Three districts. Fifteen events. One old coupe. Champion <b>Vex</b> is waiting on the mountain.</p>' +
      walletHtml() +
      (next ? '<button class="menuBtn primary" id="mContinue">▶ Continue — Event ' + next.id + ': ' + esc(next.name) + '<small>' + esc(next.district) + ' district · rival ' + esc(next.rival) + '</small></button>'
            : '<button class="menuBtn primary" id="mContinue">🏆 Harbor chapter complete<small>Replay events for gold medals, or Free Drive</small></button>') +
      '<button class="menuBtn" id="mMap">🗺 Campaign Map<small>15 events · Harbor → Foundry → Alpine</small></button>' +
      '<button class="menuBtn" id="mGarage">🔧 Garage<small>Tires · Brakes · Engine · Turbo · Suspension</small></button>' +
      '<button class="menuBtn" id="mFree">🎲 Free Drive<small>Random wet-night track · best ' + Math.round(save.freeBest) + '</small></button>' +
      '<div class="howto"><b>How to play:</b> ◀ ▶ or drag to steer · GAS to accelerate · hold <b>DRIFT</b> + steer through corners to score and charge BOOST (auto-fires when full) · beat the rival ghost, earn credits even if you DNF, spend them in the Garage. Keyboard: arrows/WASD, Space = drift, Shift = boost.</div>');
    document.getElementById('mContinue').onclick = function () { initAudio(); if (next) startEventFlow(next); else showMap(); };
    document.getElementById('mMap').onclick = function () { initAudio(); showMap(); };
    document.getElementById('mGarage').onclick = function () { initAudio(); showGarage(); };
    document.getElementById('mFree').onclick = function () { initAudio(); startFreeDrive(); };
    drawBackdrop(0);
  }

  function showMap() {
    stopRace(); hud.classList.add('hidden'); touchUI.classList.add('hidden');
    var html = '<button class="backBtn" id="back">← Menu</button><h2 class="screenTitle">Campaign Map</h2>' + walletHtml();
    D.DISTRICTS.forEach(function (dist) {
      html += '<div class="district"><h3>' + esc(dist.name.toUpperCase()) + (dist.playable ? '' : ' · COMING SOON') + '</h3><p>' + esc(dist.tagline) + ' Rival: ' + esc(dist.rival) + '.</p>';
      D.EVENTS.filter(function (e) { return e.district === dist.id; }).forEach(function (ev) {
        var unlocked = D.isUnlocked(save, ev.id);
        var done = !!save.completed[ev.id];
        var lockNote = ev.coming ? '🔒 Coming soon — district not reopened yet' :
          (!unlocked ? '🔒 Finish Event ' + (ev.id - 1) + ' to unlock' :
            ev.type.toUpperCase() + ' · vs ' + ev.rival + ' ghost · reward ' + ev.reward + '🪙' + (save.best[ev.id] ? ' · best ' + Math.round(save.best[ev.id]) : ''));
        html += '<button class="node' + (done ? ' done' : '') + (unlocked ? '' : ' locked') + '" data-ev="' + ev.id + '">' +
          '<span class="num">' + ev.id + '</span><span class="meta"><span class="name">' + esc(ev.name) + '</span>' +
          '<span class="desc" style="display:block">' + lockNote + '</span></span>' +
          '<span class="medals">' + medalStr(save.medals[ev.id] || 0) + '</span></button>';
      });
      html += '</div>';
    });
    el(html);
    document.getElementById('back').onclick = showMenu;
    Array.prototype.forEach.call(screenEl.querySelectorAll('.node'), function (n) {
      n.onclick = function () {
        var ev = D.eventById(+n.getAttribute('data-ev'));
        if (!D.isUnlocked(save, ev.id)) { toast(ev.coming ? 'District opening soon 🏗' : 'Finish the previous event first'); return; }
        initAudio(); startEventFlow(ev);
      };
    });
    drawBackdrop(1);
  }

  function showGarage() {
    stopRace(); hud.classList.add('hidden'); touchUI.classList.add('hidden');
    var stats = D.carStats(save.upgrades);
    var html = '<button class="backBtn" id="back">← Menu</button><h2 class="screenTitle">🔧 Garage</h2>' +
      '<p class="sub">Mara’s workshop. Every upgrade changes how the coupe drives — feel it next race.</p>' + walletHtml() +
      '<div class="card"><b>Your coupe</b><div class="statGrid" style="margin:10px 0 0">' +
      '<div><b>' + Math.round(stats.topSpeed) + '</b><span>TOP KM/H</span></div>' +
      '<div><b>' + stats.grip.toFixed(2) + '×</b><span>GRIP</span></div>' +
      '<div><b>' + Math.round(stats.boostPower) + '</b><span>BOOST</span></div>' +
      '<div><b>' + stats.stability.toFixed(2) + '×</b><span>STABILITY</span></div></div></div><div class="card">';
    D.UPGRADES.forEach(function (u) {
      var lvl = save.upgrades[u.id], cost = D.upgradeCost(u.id, lvl);
      html += '<div class="upRow"><div class="upIcon">' + u.icon + '</div><div class="upMeta"><b>' + u.name + '</b>' +
        '<p>' + u.desc + '</p><div class="pips">' + '●'.repeat(lvl) + '○'.repeat(u.max - lvl) + '</div></div>' +
        (cost === null ? '<button class="buyBtn" disabled>MAX</button>'
          : '<button class="buyBtn" data-up="' + u.id + '"' + (save.credits < cost ? ' disabled' : '') + '>🪙 ' + cost + '</button>') + '</div>';
    });
    html += '</div><p class="sub">Short on credits? Every race pays — even a DNF. Drift more, earn more.</p>';
    el(html);
    document.getElementById('back').onclick = showMenu;
    Array.prototype.forEach.call(screenEl.querySelectorAll('[data-up]'), function (b) {
      b.onclick = function () {
        var r = D.buyUpgrade(save, b.getAttribute('data-up'));
        if (r.ok) { storeSave(); beep(880, 0.2, 'triangle', 0.12, 1320); toast('Upgraded to level ' + r.level + ' 🔧'); showGarage(); }
        else toast(r.reason === 'credits' ? 'Need ' + r.cost + ' credits' : 'Already maxed');
      };
    });
    drawBackdrop(2);
  }

  function showStory(lines, doneLabel, onDone) {
    var i = 0;
    function render() {
      var who = lines[i][0], text = lines[i][1];
      var role = who === 'Mara' ? 'YOUR MECHANIC' : who === 'Vex' ? 'CHAMPION OF THE MOUNTAIN' : 'RIVAL';
      el('<div style="height:16vh"></div><div class="storyCard"><div class="speaker">' +
        '<div class="avatar ' + esc(who) + '">' + esc(who[0]) + '</div><div><b>' + esc(who) + '</b><span>' + role + '</span></div></div>' +
        '<p class="storyText">“' + esc(text) + '”</p></div>' +
        '<button class="menuBtn primary" id="storyNext">' + (i < lines.length - 1 ? 'Next ▶' : doneLabel) + '</button>' +
        (lines.length > 1 ? '<button class="menuBtn" id="storySkip">Skip story</button>' : ''));
      document.getElementById('storyNext').onclick = function () { i++; if (i >= lines.length) onDone(); else render(); };
      var skip = document.getElementById('storySkip');
      if (skip) skip.onclick = onDone;
    }
    if (!lines || !lines.length) { onDone(); return; }
    render();
  }

  function startEventFlow(ev) {
    var firstTime = !save.seenStory['before' + ev.id];
    if (firstTime && ev.storyBefore.length) {
      save.seenStory['before' + ev.id] = true; storeSave();
      showStory(ev.storyBefore, '🏁 To the start line', function () { startRace(ev, false); });
    } else startRace(ev, false);
  }

  // ---------- track generation (seeded, deterministic) ----------
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  var SEG = 6; // metres per segment
  function buildTrack(seed, segCount, curveAmp, trafficCount) {
    var rand = rng(seed), segs = [], y = 0, curve = 0;
    var i, run = 0;
    for (i = 0; i < segCount; i++) {
      if (run <= 0) { curve = (rand() * 2 - 1) * 3.2 * curveAmp; run = 18 + Math.floor(rand() * 30); }
      run--;
      var dy = Math.sin(i / 22) * 0.55 + Math.sin(i / 57) * 0.9;
      y += dy;
      var sprites = [];
      if (i % 4 === 0) sprites.push({ type: 'lamp', side: i % 8 === 0 ? -1 : 1, off: 1.55 });
      if (i % 13 === 0) sprites.push({ type: rand() < 0.5 ? 'container' : 'sign', side: rand() < 0.5 ? -1 : 1, off: 2.1 + rand() * 1.4, hue: Math.floor(rand() * 360) });
      if (i % 29 === 0) sprites.push({ type: 'crane', side: rand() < 0.5 ? -1 : 1, off: 4.5 + rand() * 2 });
      if (Math.abs(curve) > 2.2 && i % 3 === 0) sprites.push({ type: 'cone', side: curve > 0 ? 1 : -1, off: 1.18 });
      segs.push({ curve: curve, y: y, sprites: sprites });
    }
    var cars = [];
    for (i = 0; i < trafficCount; i++) {
      cars.push({
        z: 40 + rand() * (segCount - 80), x: (rand() * 2 - 1) * 0.62,
        speed: 3.2 + rand() * 1.6, hue: Math.floor(rand() * 360), passed: false
      });
    }
    return { segs: segs, cars: cars, length: segCount };
  }

  // ---------- race state ----------
  var race = null, raf = null, lastTs = 0;
  var input = { left: false, right: false, gas: false, brake: false, hand: false, boost: false, dragSteer: 0 };
  var particles = [];

  function startFreeDrive() {
    var seed = Math.floor(Math.random() * 1e9);
    startRace({ id: 0, name: 'Free Drive', district: 'harbor', seed: seed, length: 420, curves: 1.05, traffic: 10, timeLimit: 120, rival: 'Ghost', rivalPace: 0.95, medalScore: [0, 0, 0], reward: 0, free: true }, true);
  }

  function startRace(ev, isFree) {
    var stats = D.carStats(save.upgrades);
    race = {
      ev: ev, free: !!isFree, stats: stats,
      track: buildTrack(ev.seed, ev.length, ev.curves, ev.traffic),
      z: 0, x: 0, speed: 0, // speed in segments/sec
      maxSpeed: stats.topSpeed / 13.5,
      time: 0, timeLeft: ev.timeLimit, countdown: 3.6,
      driftScore: 0, score: 0, combo: 1, drifting: false, driftAngle: 0,
      boost: 35, boosting: false, rivalZ: 0, rivalSpeed: 0,
      nearMisses: 0, crashes: 0, finished: false, paused: false, shake: 0,
      skyOffset: 0, message: '', messageT: 0
    };
    particles = [];
    screenEl.innerHTML = '';
    hud.classList.remove('hidden'); touchUI.classList.remove('hidden');
    document.getElementById('pauseBtn').classList.remove('hidden');
    document.getElementById('hudEvent').textContent = isFree ? 'FREE DRIVE' : 'EVENT ' + ev.id;
    document.getElementById('rivalName').textContent = ev.rival.toUpperCase();
    lastTs = performance.now();
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function stopRace() {
    if (raf) cancelAnimationFrame(raf);
    raf = null; race = null;
    if (audio.engineGain) audio.engineGain.gain.value = 0;
    if (audio.driftGain) audio.driftGain.gain.value = 0;
  }

  document.getElementById('pauseBtn').addEventListener('click', function () {
    if (!race) return;
    race.paused = !race.paused;
    this.textContent = race.paused ? '▶' : '⏸';
    if (race.paused) {
      el('<div style="height:22vh"></div><h2 class="screenTitle">Paused</h2>' +
        '<button class="menuBtn primary" id="pResume">▶ Resume</button>' +
        '<button class="menuBtn" id="pRestart">↻ Restart event</button>' +
        '<button class="menuBtn" id="pQuit">✕ Quit to menu</button>');
      document.getElementById('pResume').onclick = function () { screenEl.innerHTML = ''; race.paused = false; document.getElementById('pauseBtn').textContent = '⏸'; };
      document.getElementById('pRestart').onclick = function () { var ev = race.ev, f = race.free; startRace(ev, f); };
      document.getElementById('pQuit').onclick = showMenu;
    } else screenEl.innerHTML = '';
  });

  function finishRace(finished) {
    var ev = race.ev;
    var progress = Math.min(1, race.z / race.track.length);
    var timeBonus = finished ? Math.round(race.timeLeft * 22) : 0;
    var score = Math.round(race.driftScore + race.nearMisses * 120 + timeBonus);
    var beatRival = finished && race.z >= race.rivalZ;
    var result = { finished: finished, progress: progress, driftScore: Math.round(race.driftScore), score: score, beatRival: beatRival, eventId: ev.id };
    stopRace(); hud.classList.add('hidden'); touchUI.classList.add('hidden');
    document.getElementById('pauseBtn').classList.add('hidden');
    if (audio.ctx && !audio.muted) { if (finished) chime(); else beep(220, 0.5, 'triangle', 0.12, 140); }

    if (raceFreeFlag(ev)) {
      var pay = Math.max(20, Math.round(score / 40));
      save.credits += pay; save.races++;
      if (score > save.freeBest) save.freeBest = score;
      storeSave();
      submitPassport({ score: score, medal: 0, xp: 30, pay: pay, finished: finished, eventId: 0 });
      showResults(ev, result, { pay: pay, xp: 30, medal: 0 }, true);
      return;
    }
    var summary = D.applyResult(save, ev, result);
    storeSave();
    submitPassport({ score: score, medal: summary.medal, xp: summary.xp, pay: summary.pay, finished: finished, eventId: ev.id });
    var after = function () { showResults(ev, result, summary, false); };
    if (finished && ev.storyAfter.length && !save.seenStory['after' + ev.id]) {
      save.seenStory['after' + ev.id] = true; storeSave();
      showStory(ev.storyAfter, '🏆 See results', after);
    } else after();
  }
  function raceFreeFlag(ev) { return ev.id === 0; }

  function showResults(ev, result, summary, isFree) {
    var title = isFree ? 'Free Drive done' : (result.finished ? '🏁 Finished!' : '⏱ Time up — DNF');
    var next = !isFree && result.finished ? D.eventById(ev.id + 1) : null;
    el('<div class="kicker">' + esc(isFree ? 'FREE DRIVE' : 'EVENT ' + ev.id + ' · ' + ev.name.toUpperCase()) + '</div>' +
      '<div class="resultBig">' + title + '</div>' +
      (isFree ? '' : '<div class="resultMedals">' + medalStr(summary.medal) + '</div>' +
        '<p class="sub">' + (summary.medal === 3 ? 'Gold! ' + ev.rival + ' is speechless.' : summary.medal === 2 ? 'Silver — gold is ' + ev.medalScore[2] + ' pts.' : summary.medal === 1 ? 'Bronze — silver is ' + ev.medalScore[1] + ' pts.' : result.finished ? 'Finished below bronze (' + ev.medalScore[0] + ' pts) — event still counts, upgrade and retry!' : 'Fail-forward: you still earned credits. Upgrade and go again.') + '</p>') +
      '<div class="statGrid">' +
      '<div><b>' + result.score + '</b><span>SCORE</span></div>' +
      '<div><b>' + result.driftScore + '</b><span>DRIFT PTS</span></div>' +
      '<div><b>🪙 +' + summary.pay + '</b><span>CREDITS EARNED</span></div>' +
      '<div><b>+' + summary.xp + '</b><span>XP</span></div>' +
      '<div><b>' + (result.beatRival ? '✅ Beat ' + esc(ev.rival) : '👻 ' + esc(ev.rival) + ' ahead') + '</b><span>RIVAL GHOST</span></div>' +
      '<div><b>' + Math.round(result.progress * 100) + '%</b><span>DISTANCE</span></div></div>' +
      walletHtml() +
      (next && !next.coming ? '<button class="menuBtn primary" id="rNext">▶ Next — Event ' + next.id + ': ' + esc(next.name) + '</button>' : '') +
      (next && next.coming ? '<p class="sub">🏗 Next district (' + esc(next.district) + ') is being reopened — coming soon. Replay for gold or Free Drive meanwhile.</p>' : '') +
      '<button class="menuBtn" id="rRetry">↻ Retry event</button>' +
      '<button class="menuBtn" id="rGarage">🔧 Garage (spend 🪙 ' + save.credits + ')</button>' +
      '<button class="menuBtn" id="rMap">🗺 Campaign Map</button>' +
      '<button class="menuBtn" id="rMenu">🏠 Menu</button>');
    var nb = document.getElementById('rNext');
    if (nb) nb.onclick = function () { startEventFlow(next); };
    document.getElementById('rRetry').onclick = function () { isFree ? startFreeDrive() : startRace(ev, false); };
    document.getElementById('rGarage').onclick = showGarage;
    document.getElementById('rMap').onclick = showMap;
    document.getElementById('rMenu').onclick = showMenu;
    drawBackdrop(3);
  }

  // ---------- input ----------
  function bindBtn(id, key) {
    var b = document.getElementById(id);
    function on(e) { e.preventDefault(); input[key] = true; b.classList.add('on'); initAudio(); }
    function off(e) { e.preventDefault(); input[key] = false; b.classList.remove('on'); }
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointerleave', off);
    b.addEventListener('pointercancel', off);
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  bindBtn('btnLeft', 'left'); bindBtn('btnRight', 'right');
  bindBtn('btnGas', 'gas'); bindBtn('btnBrake', 'brake'); bindBtn('btnHand', 'hand');

  var dragStartX = null;
  canvas.addEventListener('pointerdown', function (e) { dragStartX = e.clientX; initAudio(); });
  canvas.addEventListener('pointermove', function (e) {
    if (dragStartX === null) return;
    input.dragSteer = Math.max(-1, Math.min(1, (e.clientX - dragStartX) / 70));
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
    canvas.addEventListener(t, function () { dragStartX = null; input.dragSteer = 0; });
  });

  var keyMap = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand', ShiftLeft: 'boost', ShiftRight: 'boost' };
  window.addEventListener('keydown', function (e) { if (keyMap[e.code]) { input[keyMap[e.code]] = true; e.preventDefault(); } });
  window.addEventListener('keyup', function (e) { if (keyMap[e.code]) input[keyMap[e.code]] = false; });

  // ---------- simulation ----------
  function segAt(z) {
    var i = Math.floor(z) % race.track.length;
    if (i < 0) i += race.track.length;
    return race.track.segs[i];
  }
  function update(dt) {
    var r = race, st = r.stats;
    if (r.countdown > 0) {
      var prev = Math.ceil(r.countdown);
      r.countdown -= dt;
      var cd = document.getElementById('countdown');
      if (r.countdown > 0.6) { cd.classList.remove('hidden'); cd.textContent = Math.ceil(r.countdown - 0.6); }
      else if (r.countdown > 0) { cd.textContent = 'GO!'; if (prev !== 1) beep(880, 0.4, 'square', 0.1); }
      else cd.classList.add('hidden');
      if (r.countdown > 0.6) { updateAudio(0, false); return; }
    }
    r.time += dt; r.timeLeft -= dt;
    var seg = segAt(r.z);
    var steer = (input.right ? 1 : 0) - (input.left ? 1 : 0) + input.dragSteer;
    steer = Math.max(-1, Math.min(1, steer));
    var speedPct = r.speed / r.maxSpeed;

    // boost: auto at full while gas, or Shift
    r.boosting = r.boost > 1 && ((r.boost >= 99 && input.gas) || input.boost);
    if (r.boosting) r.boost = Math.max(0, r.boost - 26 * dt);

    var top = r.maxSpeed + (r.boosting ? st.boostPower / 13.5 : 0);
    if (input.gas) r.speed += (st.accel / 13.5) * dt * (1 - speedPct * 0.55);
    else r.speed -= 1.6 * dt;
    if (input.brake) r.speed -= (st.brake / 13.5) * dt;
    if (input.hand) r.speed -= 1.1 * dt;
    r.speed = Math.max(0, Math.min(top, r.speed));

    // drift state
    var wantDrift = input.hand && Math.abs(steer) > 0.25 && r.speed > r.maxSpeed * 0.38;
    r.drifting = wantDrift;
    if (r.drifting) {
      r.combo = Math.min(5, r.combo + dt * 0.55);
      var pts = r.speed * 14 * r.combo * st.driftHold * dt;
      r.driftScore += pts;
      r.boost = Math.min(100, r.boost + st.boostRefill * dt);
      r.driftAngle += ((steer * 0.55) - r.driftAngle) * Math.min(1, dt * 7);
      spawnSmoke(steer);
      showDriftPop('DRIFT ×' + r.combo.toFixed(1));
    } else {
      r.combo = Math.max(1, r.combo - dt * 1.4);
      r.driftAngle += (steer * 0.08 - r.driftAngle) * Math.min(1, dt * 6);
      hideDriftPop();
    }

    // lateral movement: steering + centrifugal push
    var lat = steer * dt * (1.55 * st.grip) * (0.35 + speedPct) * (r.drifting ? 1.25 * st.handbrake : 1);
    r.x += lat;
    r.x -= seg.curve * speedPct * dt * 0.16 / st.stability;
    if (Math.abs(r.x) > 1.05) { // offroad / barrier
      r.speed -= r.speed * st.offroadLoss * dt * 1.6;
      r.shake = Math.max(r.shake, 0.25);
      if (Math.abs(r.x) > 1.7) r.x = Math.sign(r.x) * 1.7;
    }
    r.z += r.speed * dt;
    r.skyOffset += seg.curve * speedPct * dt * 14;

    // rival ghost
    var rivalSeg = segAt(r.rivalZ);
    var rivalTop = r.maxSpeed * r.ev.rivalPace * 0.94;
    var rivalTarget = rivalTop * (1 - Math.min(0.34, Math.abs(rivalSeg.curve) * 0.07));
    r.rivalSpeed += (rivalTarget - r.rivalSpeed) * Math.min(1, dt * 0.8);
    if (r.time > 0.4) r.rivalZ += r.rivalSpeed * dt;

    // traffic
    r.track.cars.forEach(function (car) {
      car.z += car.speed * dt;
      var dz = car.z - r.z;
      if (!car.passed && dz < -0.5) {
        car.passed = true;
        if (Math.abs(car.x - r.x) < 0.85 && r.speed > car.speed + 2) {
          r.nearMisses++; r.boost = Math.min(100, r.boost + 9);
          showDriftPop('NEAR MISS +120', true); beep(1180, 0.18, 'sine', 0.08, 1560);
        }
      }
      if (Math.abs(dz) < 0.55 && Math.abs(car.x - r.x) < 0.52 && r.speed > car.speed) {
        r.speed = car.speed * 0.82; r.crashes++; r.shake = 0.7; r.combo = 1;
        r.x += (r.x < car.x ? -0.25 : 0.25);
        beep(90, 0.35, 'sawtooth', 0.16, 45);
        if (navigator.vibrate) navigator.vibrate(60);
      }
    });

    r.shake = Math.max(0, r.shake - dt * 2.2);
    updateParticles(dt);
    updateHud();
    updateAudio(speedPct, r.drifting);

    if (r.z >= r.track.length) { finishRace(true); return; }
    if (r.timeLeft <= 0) { finishRace(false); return; }
  }

  var driftPopTimer = null;
  function showDriftPop(text, flash) {
    var d = document.getElementById('driftPop');
    d.textContent = text; d.classList.remove('hidden');
    if (flash) {
      clearTimeout(driftPopTimer);
      driftPopTimer = setTimeout(hideDriftPop, 900);
    }
  }
  function hideDriftPop() { document.getElementById('driftPop').classList.add('hidden'); }

  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  function updateHud() {
    var r = race;
    document.getElementById('hudScore').textContent = Math.round(r.driftScore + r.nearMisses * 120);
    document.getElementById('hudTime').textContent = fmtTime(r.timeLeft);
    document.getElementById('hudTime').style.color = r.timeLeft < 10 ? '#ff7d7d' : '';
    document.getElementById('hudSpeed').textContent = Math.round(r.speed * 13.5);
    document.getElementById('boostFill').style.width = r.boost + '%';
    var you = Math.min(100, r.z / r.track.length * 100);
    var ghost = Math.min(100, r.rivalZ / r.track.length * 100);
    document.getElementById('rivalYou').style.left = you + '%';
    document.getElementById('rivalGhost').style.left = ghost + '%';
    var gap = Math.round((r.z - r.rivalZ) * SEG);
    document.getElementById('rivalGap').textContent = gap >= 0 ? '+' + gap + 'm' : gap + 'm';
    document.getElementById('rivalGap').style.color = gap >= 0 ? '#8dffb0' : '#ff9d9d';
  }

  function updateAudio(speedPct, drifting) {
    if (!audio.ctx || audio.muted) return;
    var t = audio.ctx.currentTime;
    audio.engineOsc.frequency.setTargetAtTime(55 + speedPct * 165 + (race && race.boosting ? 40 : 0), t, 0.06);
    audio.engineGain.gain.setTargetAtTime(race ? 0.028 + speedPct * 0.05 : 0, t, 0.09);
    audio.driftGain.gain.setTargetAtTime(drifting ? 0.07 : 0, t, 0.05);
  }

  function spawnSmoke(steer) {
    for (var i = 0; i < 2; i++) {
      particles.push({
        x: W / 2 + (Math.random() * 90 - 45) - steer * 30, y: H * 0.86 + Math.random() * 16,
        vx: -steer * 60 + (Math.random() * 40 - 20), vy: 30 + Math.random() * 50,
        life: 0.7 + Math.random() * 0.5, size: 8 + Math.random() * 16, type: 'smoke'
      });
    }
    if (particles.length > 220) particles.splice(0, particles.length - 220);
  }
  function updateParticles(dt) {
    particles = particles.filter(function (p) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.size += 26 * dt;
      return p.life > 0;
    });
  }

  // ---------- rendering: layered procedural 2.5D ----------
  var stars = [];
  (function () { var r = rng(777); for (var i = 0; i < 130; i++) stars.push({ x: r(), y: r() * 0.42, s: r() * 1.6 + 0.4, tw: r() * 6.28 }); })();
  var buildingsFar = [], buildingsNear = [];
  (function () {
    var r = rng(4242), x = 0;
    while (x < 1.6) { var w = 0.05 + r() * 0.09; buildingsFar.push({ x: x, w: w, h: 0.1 + r() * 0.2, seed: r() }); x += w + 0.008; }
    x = 0;
    while (x < 1.6) { var w2 = 0.07 + r() * 0.12; buildingsNear.push({ x: x, w: w2, h: 0.06 + r() * 0.15, seed: r() }); x += w2 + 0.015; }
  })();

  function drawSkyline(buildings, offset, baseY, color, winColor, t) {
    var span = W * 1.6;
    buildings.forEach(function (b) {
      var bx = ((b.x * span - offset) % span + span) % span - W * 0.3;
      var bw = b.w * span, bh = b.h * H;
      ctx.fillStyle = color;
      ctx.fillRect(bx, baseY - bh, bw, bh);
      // lit windows (deterministic per building)
      var r = rng(Math.floor(b.seed * 1e6));
      ctx.fillStyle = winColor;
      var cols = Math.max(2, Math.floor(bw / 13)), rows = Math.max(2, Math.floor(bh / 17));
      for (var cx = 0; cx < cols; cx++) for (var cy = 0; cy < rows; cy++) {
        if (r() < 0.42) ctx.fillRect(bx + 4 + cx * 13, baseY - bh + 6 + cy * 17, 5, 7);
      }
    });
  }

  function drawBackdrop(variant) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawScene(0, variant * 40, 0, true);
    drawCar(W / 2, H * 0.88, Math.min(W * 0.62, 300), 0, false, false);
  }

  function drawScene(curveShift, skyOff, t, menuMode) {
    var horizon = H * 0.44;
    var sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.15);
    sky.addColorStop(0, '#050a1e'); sky.addColorStop(0.55, '#10224d'); sky.addColorStop(0.85, '#274b7d'); sky.addColorStop(1, '#c96a2e');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon + 2);
    // stars + moon
    stars.forEach(function (s) {
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 1.6 + s.tw);
      ctx.fillStyle = '#dfeaff'; ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
    });
    ctx.globalAlpha = 1;
    var moonX = W * 0.8 - skyOff * 0.12, moonY = H * 0.11;
    var glow = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, 64);
    glow.addColorStop(0, 'rgba(240,246,255,.95)'); glow.addColorStop(0.25, 'rgba(190,214,255,.35)'); glow.addColorStop(1, 'rgba(190,214,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(moonX, moonY, 64, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#eef4ff'; ctx.beginPath(); ctx.arc(moonX, moonY, 17, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(160,180,220,.5)';
    ctx.beginPath(); ctx.arc(moonX - 6, moonY - 4, 3.4, 0, 6.29); ctx.arc(moonX + 5, moonY + 6, 2.6, 0, 6.29); ctx.fill();
    // parallax skyline layers
    drawSkyline(buildingsFar, skyOff * 0.35, horizon, '#0c1836', 'rgba(255,205,120,.75)', t);
    drawSkyline(buildingsNear, skyOff * 0.8, horizon + 4, '#070f24', 'rgba(160,215,255,.8)', t);
    // harbor water sheen below horizon (sides of road)
    var water = ctx.createLinearGradient(0, horizon, 0, H);
    water.addColorStop(0, '#13294f'); water.addColorStop(0.4, '#0a1834'); water.addColorStop(1, '#050b1c');
    ctx.fillStyle = water; ctx.fillRect(0, horizon, W, H - horizon);
    ctx.strokeStyle = 'rgba(150,200,255,.16)'; ctx.lineWidth = 1;
    for (var i = 0; i < 26; i++) {
      var wy = horizon + 8 + i * i * 0.55, len = 14 + i * 3.4;
      var wx = ((i * 137 - skyOff * 2.2) % (W + 120) + W + 120) % (W + 120) - 60;
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + len, wy); ctx.stroke();
    }
    if (menuMode) { // ground for menu car
      var g = ctx.createLinearGradient(0, H * 0.62, 0, H);
      g.addColorStop(0, 'rgba(10,18,40,0)'); g.addColorStop(1, '#0a1226');
      ctx.fillStyle = g; ctx.fillRect(0, H * 0.62, W, H * 0.38);
    }
  }

  function poly(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
    ctx.closePath(); ctx.fill();
  }

  function project(z, camZ, camX, camY) {
    var dz = Math.max(0.35, z - camZ);
    var scale = 1 / dz;
    return {
      x: W / 2 + (0 - camX) * scale * W * 0.42,
      y: H * 0.44 - (0 - camY) * scale * H * 0.335,
      w: scale * W * 0.46, scale: scale
    };
  }

  function renderRace(t) {
    var r = race;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (r.shake > 0) ctx.translate((Math.random() - 0.5) * r.shake * 14, (Math.random() - 0.5) * r.shake * 10);
    drawScene(0, r.skyOffset, t, false);

    var camZ = r.z - 2.1;
    var baseSeg = Math.floor(r.z);
    var camY = segAt(r.z).y + 2.6;
    var x = 0, dx = -(segAt(r.z).curve * (r.z - baseSeg));
    var drawDist = 72, maxY = H;
    var projected = [];

    for (var n = 0; n < drawDist; n++) {
      var idx = baseSeg + n;
      var seg = r.track.segs[Math.min(idx, r.track.length - 1)];
      var isFinish = idx >= r.track.length;
      var p1 = project(idx, camZ, r.x + x, camY - seg.y);
      x += dx; dx += seg.curve * 0.012;
      var seg2 = r.track.segs[Math.min(idx + 1, r.track.length - 1)];
      var p2 = project(idx + 1, camZ, r.x + x, camY - seg2.y);
      projected.push({ seg: seg, p1: p1, p2: p2, idx: idx });
      if (p1.y >= maxY && n > 4) { /* still record for sprites */ }
      if (p2.y >= p1.y) continue;
      var band = Math.floor(idx / 2) % 2 === 0;
      // shoulder / dock apron
      poly(p1.x - p1.w * 2.5, p1.y, p1.x + p1.w * 2.5, p1.y, p2.x + p2.w * 2.5, p2.y, p2.x - p2.w * 2.5, p2.y,
        band ? '#101c38' : '#0c162e');
      // kerbs
      var kw1 = p1.w * 0.09, kw2 = p2.w * 0.09;
      var kerb = band ? '#c33' : '#e8ecf4';
      poly(p1.x - p1.w - kw1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - kw2, p2.y, kerb);
      poly(p1.x + p1.w, p1.y, p1.x + p1.w + kw1, p1.y, p2.x + p2.w + kw2, p2.y, p2.x + p2.w, p2.y, kerb);
      // wet asphalt with subtle banding + finish checker
      var road = isFinish && idx < r.track.length + 2 ? (band ? '#f2f2f2' : '#14161c') : (band ? '#232b3d' : '#1f2739');
      poly(p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, road);
      // reflective lane lines
      if (band && p1.w > 6) {
        [-0.34, 0.34].forEach(function (lane) {
          var lw1 = Math.max(1, p1.w * 0.018), lw2 = Math.max(1, p2.w * 0.018);
          poly(p1.x + p1.w * lane - lw1, p1.y, p1.x + p1.w * lane + lw1, p1.y,
               p2.x + p2.w * lane + lw2, p2.y, p2.x + p2.w * lane - lw2, p2.y, 'rgba(210,230,255,.75)');
        });
        // centre glow line
        poly(p1.x - Math.max(1, p1.w * 0.012), p1.y, p1.x + Math.max(1, p1.w * 0.012), p1.y,
             p2.x + Math.max(1, p2.w * 0.012), p2.y, p2.x - Math.max(1, p2.w * 0.012), p2.y, 'rgba(255,200,90,.55)');
      }
      maxY = Math.min(maxY, p1.y);
    }

    // sprites + traffic + ghost, far to near
    for (var m = projected.length - 1; m >= 0; m--) {
      var pr = projected[m];
      pr.seg.sprites.forEach(function (sp) {
        var sx = pr.p1.x + sp.side * sp.off * pr.p1.w;
        drawSprite(sp, sx, pr.p1.y, pr.p1.scale);
      });
      r.track.cars.forEach(function (car) {
        if (Math.floor(car.z) === pr.idx) {
          var cx = pr.p1.x + car.x * pr.p1.w;
          drawTrafficCar(cx, pr.p1.y, pr.p1.w * 0.52, car.hue);
        }
      });
      if (Math.floor(r.rivalZ) === pr.idx && Math.abs(r.rivalZ - r.z) > 0.7) {
        ctx.globalAlpha = 0.55;
        drawCar(pr.p1.x + Math.sin(r.rivalZ * 0.35) * 0.3 * pr.p1.w, pr.p1.y, pr.p1.w * 0.58, 0, false, true);
        ctx.globalAlpha = 1;
      }
    }

    // rain streaks
    ctx.strokeStyle = 'rgba(180,215,255,.28)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (var i = 0; i < 46; i++) {
      var rx = ((i * 173 + t * 420) % (W + 60)) - 30;
      var ry = ((i * 271 + t * 980) % (H + 40)) - 20;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 13);
    }
    ctx.stroke();

    // smoke particles behind car
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life) * 0.4;
      ctx.fillStyle = '#cfd8e8';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
    });
    ctx.globalAlpha = 1;

    // player car
    var carW = Math.min(W * 0.52, 250);
    var bounce = Math.sin(t * 22) * Math.min(2.2, r.speed * 0.22);
    drawCar(W / 2 + r.driftAngle * 26, H * 0.862 + bounce, carW, r.driftAngle, r.boosting, false);

    // speed vignette + boost flames tint
    if (r.boosting) {
      var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
      vg.addColorStop(0, 'rgba(80,200,255,0)'); vg.addColorStop(1, 'rgba(60,170,255,.32)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    }
  }

  function drawSprite(sp, x, groundY, scale) {
    var s = Math.min(scale * H, H * 0.2);
    if (s < 2 || scale > 0.34) return; // passing sprite: don't fill the screen
    if (sp.type === 'lamp') {
      var lh = s * 0.85;
      ctx.strokeStyle = '#2a3858'; ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath(); ctx.moveTo(x, groundY); ctx.lineTo(x, groundY - lh); ctx.stroke();
      var g = ctx.createRadialGradient(x, groundY - lh, 1, x, groundY - lh, s * 0.5);
      g.addColorStop(0, 'rgba(255,214,140,.95)'); g.addColorStop(0.3, 'rgba(255,190,100,.35)'); g.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, groundY - lh, s * 0.5, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#ffe2ae'; ctx.beginPath(); ctx.arc(x, groundY - lh, Math.max(1.5, s * 0.045), 0, 6.29); ctx.fill();
      // wet reflection
      ctx.fillStyle = 'rgba(255,200,110,.18)';
      ctx.fillRect(x - s * 0.03, groundY, s * 0.06, s * 0.5);
    } else if (sp.type === 'container') {
      var cw = s * 1.15, ch = s * 0.52;
      ctx.fillStyle = 'hsl(' + sp.hue + ',45%,26%)';
      ctx.fillRect(x - cw / 2, groundY - ch, cw, ch);
      ctx.fillStyle = 'hsl(' + sp.hue + ',50%,34%)';
      ctx.fillRect(x - cw / 2, groundY - ch, cw, ch * 0.16);
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1, s * 0.015);
      for (var i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x - cw / 2 + cw * i / 6, groundY - ch); ctx.lineTo(x - cw / 2 + cw * i / 6, groundY); ctx.stroke(); }
    } else if (sp.type === 'sign') {
      var sh = s * 0.7;
      ctx.strokeStyle = '#33436b'; ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath(); ctx.moveTo(x, groundY); ctx.lineTo(x, groundY - sh); ctx.stroke();
      ctx.fillStyle = '#0e2c5c'; ctx.fillRect(x - s * 0.34, groundY - sh - s * 0.3, s * 0.68, s * 0.3);
      ctx.strokeStyle = '#7db6ff'; ctx.strokeRect(x - s * 0.34, groundY - sh - s * 0.3, s * 0.68, s * 0.3);
      if (s > 26) { ctx.fillStyle = '#cfe6ff'; ctx.font = '900 ' + Math.round(s * 0.17) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('HARBOR', x, groundY - sh - s * 0.09); }
    } else if (sp.type === 'crane') {
      var kh = s * 1.7;
      ctx.strokeStyle = 'rgba(20,32,58,.95)'; ctx.lineWidth = Math.max(1.5, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(x - s * 0.3, groundY); ctx.lineTo(x - s * 0.18, groundY - kh);
      ctx.moveTo(x + s * 0.3, groundY); ctx.lineTo(x + s * 0.18, groundY - kh);
      ctx.moveTo(x - s * 0.75, groundY - kh); ctx.lineTo(x + s * 0.85, groundY - kh);
      ctx.moveTo(x + s * 0.55, groundY - kh); ctx.lineTo(x + s * 0.55, groundY - kh * 0.72);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,90,70,.9)';
      ctx.beginPath(); ctx.arc(x - s * 0.75, groundY - kh, Math.max(1.5, s * 0.04), 0, 6.29); ctx.fill();
    } else if (sp.type === 'cone') {
      var cs = s * 0.16;
      ctx.fillStyle = '#ff7a2e';
      ctx.beginPath(); ctx.moveTo(x, groundY - cs * 1.7); ctx.lineTo(x - cs * 0.55, groundY); ctx.lineTo(x + cs * 0.55, groundY); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(x - cs * 0.34, groundY - cs * 0.95, cs * 0.68, cs * 0.3);
    }
  }

  function drawTrafficCar(x, groundY, w, hue) {
    if (w < 5) return;
    var h = w * 0.46;
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.ellipse(x, groundY, w * 0.55, h * 0.14, 0, 0, 6.29); ctx.fill();
    var body = ctx.createLinearGradient(x, groundY - h, x, groundY);
    body.addColorStop(0, 'hsl(' + hue + ',55%,52%)'); body.addColorStop(1, 'hsl(' + hue + ',60%,26%)');
    ctx.fillStyle = body;
    roundRect(x - w / 2, groundY - h * 0.72, w, h * 0.72, w * 0.1); ctx.fill();
    ctx.fillStyle = 'hsl(' + hue + ',50%,38%)';
    roundRect(x - w * 0.36, groundY - h, w * 0.72, h * 0.42, w * 0.09); ctx.fill();
    ctx.fillStyle = 'rgba(170,220,255,.85)';
    roundRect(x - w * 0.3, groundY - h * 0.94, w * 0.6, h * 0.26, w * 0.05); ctx.fill();
    ctx.fillStyle = '#ff3b30';
    ctx.shadowColor = '#ff3b30'; ctx.shadowBlur = w * 0.12;
    roundRect(x - w * 0.44, groundY - h * 0.52, w * 0.2, h * 0.13, 3); ctx.fill();
    roundRect(x + w * 0.24, groundY - h * 0.52, w * 0.2, h * 0.13, 3); ctx.fill();
    ctx.shadowBlur = 0;
  }

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  // Detailed rear coupe, drawn in code with shading/reflections.
  function drawCar(cx, groundY, w, angle, boosting, ghost) {
    var h = w * 0.5;
    ctx.save();
    ctx.translate(cx, groundY);
    ctx.rotate(angle * 0.16);
    ctx.scale(1 - Math.abs(angle) * 0.1, 1);
    // wet reflection
    ctx.globalAlpha = ghost ? 0.25 : 0.34;
    var refl = ctx.createLinearGradient(0, 0, 0, h * 0.55);
    refl.addColorStop(0, ghost ? 'rgba(255,205,110,.8)' : 'rgba(70,150,255,.75)');
    refl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = refl;
    ctx.beginPath(); ctx.ellipse(0, h * 0.22, w * 0.52, h * 0.3, 0, 0, 6.29); ctx.fill();
    ctx.globalAlpha = 1;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.ellipse(0, -h * 0.02, w * 0.54, h * 0.13, 0, 0, 6.29); ctx.fill();
    // wheels
    [-0.4, 0.4].forEach(function (wx) {
      ctx.fillStyle = '#0a0c12';
      roundRect(w * wx - w * 0.075, -h * 0.34, w * 0.15, h * 0.34, w * 0.04); ctx.fill();
      ctx.fillStyle = '#39445e';
      ctx.beginPath(); ctx.arc(w * wx, -h * 0.13, w * 0.045, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#aebdd8';
      ctx.beginPath(); ctx.arc(w * wx, -h * 0.13, w * 0.02, 0, 6.29); ctx.fill();
    });
    // body
    var bodyGrad = ctx.createLinearGradient(0, -h, 0, 0);
    if (ghost) { bodyGrad.addColorStop(0, '#ffe1a0'); bodyGrad.addColorStop(1, '#c47b12'); }
    else { bodyGrad.addColorStop(0, '#4f9dff'); bodyGrad.addColorStop(0.45, '#1c5fd6'); bodyGrad.addColorStop(1, '#0b2c6e'); }
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.1);
    ctx.quadraticCurveTo(-w * 0.52, -h * 0.52, -w * 0.4, -h * 0.58);
    ctx.lineTo(w * 0.4, -h * 0.58);
    ctx.quadraticCurveTo(w * 0.52, -h * 0.52, w * 0.5, -h * 0.1);
    ctx.quadraticCurveTo(w * 0.3, 0, 0, 0);
    ctx.quadraticCurveTo(-w * 0.3, 0, -w * 0.5, -h * 0.1);
    ctx.closePath(); ctx.fill();
    // cabin / glasshouse
    var glass = ctx.createLinearGradient(0, -h, 0, -h * 0.55);
    glass.addColorStop(0, '#bfe4ff'); glass.addColorStop(0.5, '#2b5f9e'); glass.addColorStop(1, '#0d2447');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.56);
    ctx.quadraticCurveTo(-w * 0.3, -h * 0.94, -w * 0.12, -h * 0.98);
    ctx.lineTo(w * 0.12, -h * 0.98);
    ctx.quadraticCurveTo(w * 0.3, -h * 0.94, w * 0.34, -h * 0.56);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.26, -h * 0.58); ctx.lineTo(-w * 0.1, -h * 0.95); ctx.lineTo(w * 0.02, -h * 0.95); ctx.lineTo(-w * 0.12, -h * 0.58);
    ctx.closePath(); ctx.fill();
    // roof stripe + spoiler
    ctx.fillStyle = ghost ? '#8a5a10' : '#ffd76a';
    ctx.fillRect(-w * 0.035, -h * 0.99, w * 0.07, h * 0.42);
    ctx.fillStyle = '#0d1526';
    roundRect(-w * 0.46, -h * 0.78, w * 0.92, h * 0.09, w * 0.03); ctx.fill();
    ctx.fillRect(-w * 0.34, -h * 0.7, w * 0.05, h * 0.16);
    ctx.fillRect(w * 0.29, -h * 0.7, w * 0.05, h * 0.16);
    ctx.fillStyle = 'rgba(255,215,106,.9)';
    ctx.fillRect(-w * 0.46, -h * 0.78, w * 0.92, h * 0.025);
    // haunch highlights
    ctx.strokeStyle = 'rgba(200,230,255,.55)'; ctx.lineWidth = Math.max(1, w * 0.008);
    ctx.beginPath(); ctx.moveTo(-w * 0.48, -h * 0.42); ctx.quadraticCurveTo(-w * 0.3, -h * 0.55, -w * 0.08, -h * 0.56); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.48, -h * 0.42); ctx.quadraticCurveTo(w * 0.3, -h * 0.55, w * 0.08, -h * 0.56); ctx.stroke();
    // full-width tail light bar
    ctx.shadowColor = '#ff2d55'; ctx.shadowBlur = w * 0.07;
    var tail = ctx.createLinearGradient(-w * 0.44, 0, w * 0.44, 0);
    tail.addColorStop(0, '#ff2d55'); tail.addColorStop(0.5, '#ff7d95'); tail.addColorStop(1, '#ff2d55');
    ctx.fillStyle = tail;
    roundRect(-w * 0.44, -h * 0.47, w * 0.88, h * 0.1, h * 0.05); ctx.fill();
    ctx.shadowBlur = 0;
    // plate + diffuser + exhausts
    ctx.fillStyle = '#e9eef7'; roundRect(-w * 0.11, -h * 0.33, w * 0.22, h * 0.13, 3); ctx.fill();
    ctx.fillStyle = '#16233f'; ctx.font = '900 ' + Math.round(w * 0.055) + 'px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('G·AFTER', 0, -h * 0.225);
    ctx.fillStyle = '#070b16';
    roundRect(-w * 0.42, -h * 0.16, w * 0.84, h * 0.15, w * 0.03); ctx.fill();
    [-0.3, -0.19, 0.19, 0.3].forEach(function (ex) {
      ctx.fillStyle = '#8fa2c2';
      ctx.beginPath(); ctx.ellipse(w * ex, -h * 0.085, w * 0.035, h * 0.04, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#10141f';
      ctx.beginPath(); ctx.ellipse(w * ex, -h * 0.085, w * 0.022, h * 0.026, 0, 0, 6.29); ctx.fill();
    });
    if (boosting) {
      [-0.245, 0.245].forEach(function (ex) {
        var fl = h * (0.5 + Math.random() * 0.45);
        var fg = ctx.createLinearGradient(0, 0, 0, fl);
        fg.addColorStop(0, 'rgba(255,255,255,.95)'); fg.addColorStop(0.3, 'rgba(110,220,255,.9)'); fg.addColorStop(1, 'rgba(40,110,255,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(w * ex - w * 0.045, -h * 0.05); ctx.lineTo(w * ex, fl); ctx.lineTo(w * ex + w * 0.045, -h * 0.05);
        ctx.closePath(); ctx.fill();
      });
    }
    ctx.restore();
  }

  function loop(ts) {
    if (!race) return;
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    if (!race.paused) update(dt);
    if (race) { renderRace(ts / 1000); raf = requestAnimationFrame(loop); }
  }

  showMenu();

window.__saveNow=function(){try{storeSave()}catch(e){}};/*save-guard*/
})();
