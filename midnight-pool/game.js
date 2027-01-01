/* Midnight Pool Masters — UI, canvas rendering, controls, audio, league/shop/tournament (pool-club-1, pool-physics-2) */
(function () {
  'use strict';
  var D = window.PoolData, E = window.PoolEngine, Wd = window.PoolWorld;
  var $ = function (id) { return document.getElementById(id); };
  var SAVE_KEY = 'midnight-pool-masters-v1';

  /* ---------- save ---------- */
  var save;
  function loadSave() {
    /* main save, with backup-snapshot recovery if it is corrupt */
    var keys = [SAVE_KEY, SAVE_KEY + '-backup'];
    for (var i = 0; i < keys.length; i++) {
      try {
        var raw = JSON.parse(localStorage.getItem(keys[i]) || 'null');
        if (raw && typeof raw === 'object' && raw.owned) return E.normalizeSave(raw);
      } catch (e) {}
    }
    return E.defaultSave();
  }
  save = Wd.migrateSave(loadSave()); /* v1 saves keep coins/cues/league; club state added */
  function persist() {
    try {
      var prev = localStorage.getItem(SAVE_KEY);
      if (prev) { try { JSON.parse(prev); localStorage.setItem(SAVE_KEY + '-backup', prev); } catch (e) {} }
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) {}
    renderCoins();
  }
  function renderCoins() { $('coinPill').textContent = '🪙 ' + save.coins.toLocaleString(); }
  function item(kind, id) {
    var list = { cue: D.CUES, chalk: D.CHALKS, theme: D.THEMES, venue: D.VENUES }[kind];
    return list.filter(function (x) { return x.id === id; })[0] || list[0];
  }
  function myCue() { return item('cue', save.cue); }
  function myChalk() { return item('chalk', save.chalk); }

  function submitPassport(result) {
    try {
      if (window.ArcadePassport && window.ArcadePassport.submitResult) {
        var mapped = Object.assign({ game: 'midnight-pool', gameId: 'midnight-pool' }, result);
        if (typeof mapped.medal === 'number') mapped.medal = [null, 'bronze', 'silver', 'gold'][mapped.medal] || null;
        if (window.ArcadePassport.submitResult(mapped)) return;
        /* passport build may not know this slug yet — fall through to local profile */
      }
    } catch (e) {}
    try {
      var key = 'midnight-passport-v1', prof = { xp: 0, tokens: 0, medals: {}, best: {}, results: [] };
      var r = localStorage.getItem(key); if (r) prof = Object.assign(prof, JSON.parse(r));
      prof.xp = (prof.xp || 0) + (result.completed ? 50 : 10);
      prof.tokens = (prof.tokens || 0) + (result.completed ? 5 : 1);
      if (result.medal) prof.medals['midnight-pool'] = Math.max(prof.medals['midnight-pool'] || 0, result.medal);
      prof.results = (prof.results || []).concat([Object.assign({ gameId: 'midnight-pool', at: Date.now() }, result)]).slice(-50);
      localStorage.setItem(key, JSON.stringify(prof));
    } catch (e) {}
  }

  /* ---------- audio: layered WebAudio room — master comp + generated-IR reverb,
     stereo placement by table x, rolling-cloth loop, low room ambience ---------- */
  var AC = null, master = null, verb = null, rollGain = null, rollFilter = null, ambGain = null;
  function noiseBuffer(ac, secs) {
    var len = Math.max(1, Math.floor(ac.sampleRate * secs)), buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0), last = 0;
    for (var i = 0; i < len; i++) { var w = Math.random() * 2 - 1; last = last * 0.72 + w * 0.28; ch[i] = last * 1.7; } // pinkish
    return buf;
  }
  function audio() {
    if (save.muted) return null;
    if (!AC) {
      try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
      var comp = AC.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.002; comp.release.value = 0.16;
      master = AC.createGain(); master.gain.value = 0.92;
      master.connect(comp); comp.connect(AC.destination);
      // small pool-hall reverb: decaying noise impulse, ~0.55s
      verb = AC.createConvolver();
      var irLen = Math.floor(AC.sampleRate * 0.55), ir = AC.createBuffer(2, irLen, AC.sampleRate);
      for (var c = 0; c < 2; c++) { var d = ir.getChannelData(c); for (var i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6); }
      verb.buffer = ir;
      var wet = AC.createGain(); wet.gain.value = 0.16;
      verb.connect(wet); wet.connect(master);
      // rolling cloth loop (gain/filter driven per-frame from ball speeds)
      var rollSrc = AC.createBufferSource(); rollSrc.buffer = noiseBuffer(AC, 2); rollSrc.loop = true;
      rollFilter = AC.createBiquadFilter(); rollFilter.type = 'lowpass'; rollFilter.frequency.value = 420; rollFilter.Q.value = 0.4;
      rollGain = AC.createGain(); rollGain.gain.value = 0;
      rollSrc.connect(rollFilter); rollFilter.connect(rollGain); rollGain.connect(master); rollSrc.start();
      // room ambience: very low air + distant murmur band
      var ambSrc = AC.createBufferSource(); ambSrc.buffer = noiseBuffer(AC, 3); ambSrc.loop = true;
      var ambF = AC.createBiquadFilter(); ambF.type = 'bandpass'; ambF.frequency.value = 340; ambF.Q.value = 0.35;
      ambGain = AC.createGain(); ambGain.gain.value = 0.012;
      ambSrc.connect(ambF); ambF.connect(ambGain); ambGain.connect(master); ambSrc.start();
      var lfo = AC.createOscillator(), lfoG = AC.createGain();
      lfo.frequency.value = 0.07; lfoG.gain.value = 0.005;
      lfo.connect(lfoG); lfoG.connect(ambGain.gain); lfo.start();
    }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function panNode(ac, pan) {
    if (ac.createStereoPanner) { var pn = ac.createStereoPanner(); pn.pan.value = E.clamp(pan || 0, -0.85, 0.85); return pn; }
    return ac.createGain();
  }
  function tablePan(x) { return x == null ? 0 : (x / E.W - 0.5) * 1.3; }
  /* one shaped noise burst; opts {type,freq,q,vol,dur,delay,pan,verbAmt,slideTo} */
  function burstSnd(o) {
    var ac = audio(); if (!ac) return;
    var t = ac.currentTime + (o.delay || 0);
    var src = ac.createBufferSource(); src.buffer = noiseBuffer(ac, Math.max(0.05, o.dur + 0.05));
    var f = ac.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q == null ? 0.9 : o.q;
    f.frequency.setValueAtTime(o.freq || 2400, t);
    if (o.slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.slideTo), t + o.dur);
    var g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol), t + (o.attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    var pn = panNode(ac, o.pan);
    src.connect(f); f.connect(g); g.connect(pn); pn.connect(master);
    if (o.verbAmt !== 0) { var vg = ac.createGain(); vg.gain.value = o.verbAmt == null ? 0.5 : o.verbAmt; pn.connect(vg); vg.connect(verb); }
    src.start(t); src.stop(t + o.dur + 0.06);
  }
  function tone(freq, dur, type, vol, slide, pan, delay) {
    var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + (delay || 0);
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.15), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var pn = panNode(ac, pan);
    o.connect(g); g.connect(pn); pn.connect(master);
    var vg = ac.createGain(); vg.gain.value = 0.35; pn.connect(vg); vg.connect(verb);
    o.start(t); o.stop(t + dur + 0.03);
  }
  function noise(dur, vol, freq) { burstSnd({ dur: dur, vol: vol, freq: freq || 2400, type: 'bandpass' }); }
  /* rolling loop follows the fastest ball; call every frame */
  function updateRollingAudio() {
    if (!AC || !rollGain) return;
    var target = 0, freq = 380;
    if (!save.muted && M && animating) {
      var fastest = 0;
      M.state.balls.forEach(function (b) { if (b.active) fastest = Math.max(fastest, Math.sqrt(b.vx * b.vx + b.vy * b.vy)); });
      if (fastest > 26) { target = Math.min(0.16, (fastest - 26) / 5200); freq = 330 + fastest * 0.85; }
    }
    var t = AC.currentTime;
    rollGain.gain.setTargetAtTime(target, t, 0.05);
    rollFilter.frequency.setTargetAtTime(Math.min(1500, freq), t, 0.06);
  }
  var SFX = {
    /* cue strike: leather-tip tick + wooden shaft thock + faint table knock, power-layered */
    strike: function (p, pan) {
      var hard = E.clamp(p, 0, 1);
      burstSnd({ dur: 0.035, vol: 0.16 + hard * 0.34, freq: 3600 + hard * 900, type: 'highpass', q: 0.6, pan: pan, verbAmt: 0.25 });
      burstSnd({ dur: 0.09 + hard * 0.05, vol: 0.22 + hard * 0.4, freq: 980 + hard * 520, slideTo: 420, q: 1.6, pan: pan });
      tone(165 + hard * 55, 0.1 + hard * 0.06, 'triangle', 0.1 + hard * 0.17, 82, pan);
      if (hard > 0.72) burstSnd({ dur: 0.16, vol: (hard - 0.72) * 0.5, freq: 240, slideTo: 110, type: 'lowpass', pan: pan }); // break boom
    },
    miscue: function (pan) { burstSnd({ dur: 0.11, vol: 0.3, freq: 5400, slideTo: 2600, type: 'highpass', pan: pan }); },
    chalk: function () { burstSnd({ dur: 0.14, vol: 0.05, freq: 2900, q: 0.5, verbAmt: 0.15 }); },
    /* phenolic click: pitch + ring rise with impact speed, near-silent for feather touches */
    click: function (v, pan) {
      var k = E.clamp(v / 950, 0, 1); if (k < 0.015) return;
      burstSnd({ dur: 0.028 + k * 0.02, vol: 0.06 + k * 0.5, freq: 2700 + k * 2100, type: 'highpass', q: 0.7, pan: pan, verbAmt: 0.3 + k * 0.4 });
      tone(2950 + k * 1500 + Math.random() * 160, 0.045 + k * 0.05, 'sine', 0.025 + k * 0.11, null, pan);
      tone(4470 + k * 1900, 0.03 + k * 0.03, 'sine', 0.012 + k * 0.05, null, pan);
      if (k > 0.55) burstSnd({ dur: 0.07, vol: (k - 0.55) * 0.35, freq: 1500, slideTo: 700, q: 1.2, pan: pan }); // crack body on big hits
    },
    /* cushion: rubber thud + cloth slap, faint squeak when slammed */
    cushion: function (v, pan) {
      var k = E.clamp(v / 800, 0, 1); if (k < 0.02) return;
      burstSnd({ dur: 0.09 + k * 0.05, vol: 0.05 + k * 0.3, freq: 420 + k * 260, slideTo: 150, type: 'lowpass', q: 0.8, pan: pan });
      tone(96 + k * 30, 0.11 + k * 0.05, 'sine', 0.05 + k * 0.16, 54, pan);
      if (k > 0.6) burstSnd({ dur: 0.06, vol: (k - 0.6) * 0.16, freq: 1900, slideTo: 1250, q: 6, pan: pan, delay: 0.012 });
    },
    /* pocket: jaw rattle (speed-scaled), leather drop thump, ball rolling away in the return */
    pocket: function (v, pan) {
      var k = E.clamp((v == null ? 320 : v) / 850, 0.12, 1);
      var rattles = v > 520 ? 4 : 3;
      for (var i = 0; i < rattles; i++)
        burstSnd({ dur: 0.03, vol: (0.1 + k * 0.22) * (1 - i * 0.22), freq: 2100 - i * 260, type: 'bandpass', q: 2.4, pan: pan, delay: i * (0.045 + Math.random() * 0.02) });
      tone(150, 0.17, 'sine', 0.13 + k * 0.14, 62, pan, 0.07);
      burstSnd({ dur: 0.34, vol: 0.05 + k * 0.06, freq: 640, slideTo: 240, type: 'lowpass', pan: pan, delay: 0.13, attack: 0.06 });
    },
    coin: function () { tone(1320, 0.09, 'square', 0.04); tone(1760, 0.16, 'square', 0.04, null, 0, 0.08); },
    foul: function () { tone(220, 0.22, 'sawtooth', 0.06, 160); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.32, 'triangle', 0.12, null, 0, i * 0.13); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.3, 'triangle', 0.1, null, 0, i * 0.16); }); },
    ui: function () { tone(740, 0.05, 'sine', 0.04); }
  };

  /* ---------- navigation ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }
  function show(name) {
    document.querySelectorAll('.scr').forEach(function (s) { s.classList.remove('active'); });
    $('scr-' + name).classList.add('active');
    window.scrollTo(0, 0);
    if (name === 'home') renderHome();
    if (name === 'league') renderLeague();
    if (name === 'shop') renderShop();
    if (name === 'stats') renderStats();
    if (name === 'tourney') renderBracket();
    if (name === 'practice') renderTricks();
    if (name === 'club') startClub(); else stopClub();
  }
  document.querySelectorAll('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () { SFX.ui(); $('clubMenu').classList.add('hidden'); show(b.getAttribute('data-go')); });
  });
  $('muteBtn').addEventListener('click', function () {
    save.muted = !save.muted; persist(); syncMute();
    if (!save.muted) SFX.ui();
  });
  function syncMute() { $('muteBtn').textContent = save.muted ? '🔇' : '🔊'; $('setSound').value = save.muted ? '0' : '1'; if (save.muted && rollGain && AC) rollGain.gain.setTargetAtTime(0, AC.currentTime, 0.03); }

  function renderHome() {
    var st = save.stats, next = D.RIVALS.filter(function (r) { return save.beaten.indexOf(r.id) < 0; })[0];
    $('homeStats').innerHTML =
      '<span>🏆 League <b>' + save.beaten.length + '/' + D.RIVALS.length + '</b></span>' +
      '<span>🎱 Cue <b>' + myCue().name + '</b></span>' +
      '<span>🏛️ <b>' + item('venue', save.venue).name + '</b></span>' +
      '<span>📈 Won <b>' + st.won + '/' + st.played + '</b></span>' +
      (next ? '<span>⚔️ Next: <b>' + next.emoji + ' ' + next.name + '</b></span>' : '<span>👑 <b>League conquered!</b></span>');
    var savedRack = null;
    try { savedRack = JSON.parse(localStorage.getItem('midnight-pool-match-v1') || 'null'); } catch (e) {}
    $('resumeRack').classList.toggle('hidden', !(savedRack && savedRack.cfg && savedRack.state));
  }

  /* ---------- league ---------- */
  function renderLeague() {
    var html = '';
    D.VENUES.forEach(function (v) {
      var owned = save.owned.venue.indexOf(v.id) >= 0;
      html += '<div class="venueHead">' + (owned ? '🏛️' : '🔒') + ' ' + v.name +
        (owned ? '' : ' — add-on 🪙' + v.price.toLocaleString() + ' in the shop') +
        '<small>' + v.desc + '</small></div>';
      D.RIVALS.forEach(function (r, idx) {
        if (r.venue !== v.tier) return;
        var unlocked = E.canChallenge(save, idx, D.RIVALS), beaten = save.beaten.indexOf(r.id) >= 0;
        var can = unlocked && owned;
        html += '<div class="rival' + (can ? '' : ' locked') + '">' +
          '<div class="face">' + r.emoji + '</div><div class="info">' +
          '<div class="nm">' + r.name + (beaten ? ' <span class="beatenTag">✓ BEATEN</span>' : '') + '</div>' +
          '<div class="ds">' + (r.mode === '8ball' ? '8-Ball' : '9-Ball') + ' · Skill ' + Math.round(r.skill * 100) + ' · Stake 🪙' + r.stake.toLocaleString() + '</div>' +
          '<div class="quote">“' + r.quote + '”</div></div>' +
          '<button class="playBtn" data-rival="' + idx + '"' + (can ? '' : ' disabled') + '>' +
          (!owned ? '🔒 Venue' : !unlocked ? '🔒 Locked' : '▶ Play') + '</button></div>';
      });
    });
    $('leagueList').innerHTML = html;
    $('leagueList').querySelectorAll('[data-rival]').forEach(function (b) {
      b.addEventListener('click', function () { startLeague(+b.getAttribute('data-rival')); });
    });
  }

  /* ---------- shop ---------- */
  var shopTab = 'cue';
  document.querySelectorAll('#shopTabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      shopTab = b.getAttribute('data-shop');
      document.querySelectorAll('#shopTabs button').forEach(function (x) { x.classList.toggle('active', x === b); });
      SFX.ui(); renderShop();
    });
  });
  function statBars(c) {
    return '<div class="statBars">' + ['force', 'aim', 'spin', 'time'].map(function (k) {
      return '<span>' + k.toUpperCase() + '</span><span class="bar"><i style="width:' + c[k] * 10 + '%"></i></span><span>' + c[k] + '</span>';
    }).join('') + '</div>';
  }
  function renderShop() {
    var list = { cue: D.CUES, chalk: D.CHALKS, theme: D.THEMES, venue: D.VENUES }[shopTab];
    $('shopList').innerHTML = list.map(function (it) {
      var owned = save.owned[shopTab].indexOf(it.id) >= 0, equipped = save[shopTab] === it.id;
      var swatch = '';
      if (shopTab === 'cue') swatch = '<div class="cueSwatch" style="background:linear-gradient(180deg,#f0e2c4,' + it.color + ' 45%,' + it.wrap + ' 46%)"></div>';
      if (shopTab === 'chalk') swatch = '<div class="face" style="font-size:22px">🧱</div>';
      if (shopTab === 'theme') swatch = '<div class="face" style="background:' + (it.felt || '#1d6b4a') + '">🎨</div>';
      if (shopTab === 'venue') swatch = '<div class="face" style="background:' + (it.felt) + '">🏛️</div>';
      return '<div class="shopItem"><div class="rival" style="display:contents">' + swatch + '</div>' +
        '<div class="info"><div class="nm">' + it.name + '</div><div class="ds">' + it.desc + '</div>' +
        (shopTab === 'cue' ? statBars(it) : '') + '</div>' +
        '<button class="buyBtn' + (equipped ? ' equipped' : '') + '" data-buy="' + it.id + '">' +
        (equipped ? '✓ Equipped' : owned ? 'Equip' : '🪙 ' + it.price.toLocaleString()) + '</button></div>';
    }).join('');
    $('shopList').querySelectorAll('[data-buy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var res = E.buyItem(save, shopTab, b.getAttribute('data-buy'), D);
        if (!res.ok) { toast('🪙 Need ' + res.need.toLocaleString() + ' more coins — win some racks!'); SFX.foul(); return; }
        persist(); SFX.coin(); renderShop();
        toast(res.spent ? '🛒 Bought & equipped!' : '✓ Equipped');
        if (shopTab === 'cue' && save.owned.cue.length >= 3) medal('collector');
        if (save.coins >= 5000) medal('rich');
      });
    });
  }

  /* ---------- stats / medals ---------- */
  function medal(id) {
    if (E.awardMedal(save, id)) {
      var m = D.MEDALS.filter(function (x) { return x.id === id; })[0];
      if (m) { toast('🏅 Medal: ' + m.emoji + ' ' + m.name); SFX.coin(); }
      persist();
    }
  }
  function renderStats() {
    var st = save.stats;
    $('statsBox').innerHTML =
      '<div class="nm" style="font-weight:900;font-size:17px">Career</div>' +
      '<p class="sub">Matches <b>' + st.played + '</b> · Won <b>' + st.won + '</b> (' +
      (st.played ? Math.round(st.won / st.played * 100) : 0) + '%)<br>' +
      'Balls pocketed <b>' + st.pocketed + '</b> · Best visit <b>' + st.bestVisit + '</b> balls<br>' +
      'Golden breaks <b>' + st.golden + '</b> · Tournaments won <b>' + st.tourneys + '</b><br>' +
      'Coins won <b>🪙' + st.coinsWon.toLocaleString() + '</b> · League <b>' + save.beaten.length + '/' + D.RIVALS.length + '</b></p>';
    $('medalList').innerHTML = D.MEDALS.map(function (m) {
      var got = save.medals.indexOf(m.id) >= 0;
      return '<div class="medal' + (got ? ' got' : '') + '" style="' + (got ? '' : 'opacity:.5') + '">' +
        '<div class="face">' + m.emoji + '</div><div class="info"><div class="nm">' + m.name +
        (got ? ' ✓' : '') + '</div><div class="ds">' + m.desc + '</div></div></div>';
    }).join('');
  }

  /* ---------- settings ---------- */
  $('setSound').addEventListener('change', function () { save.muted = this.value === '0'; persist(); syncMute(); });
  $('setAim').addEventListener('change', function () { save.aimGuide = +this.value; persist(); toast('🎯 Aim guide updated'); });
  $('setDiff').addEventListener('change', function () { save.difficulty = +this.value; persist(); toast('⚙️ AI difficulty updated'); });
  $('resetSave').addEventListener('click', function () {
    if (!confirm('Reset ALL progress, coins and unlocks?')) return;
    save = Wd.migrateSave(E.defaultSave()); persist(); syncSettings(); show('club'); toast('🗑️ Fresh rack, fresh start');
  });
  function syncSettings() {
    syncMute(); $('setAim').value = String(save.aimGuide); $('setDiff').value = String(save.difficulty);
  }

  /* ================= MATCH ================= */
  var cv = $('cv'), ctx = cv.getContext('2d');
  var SCALE = 2, OX = 30, OY = 40; // canvas 420x800 logical; playfield offset
  cv.width = 420 * SCALE; cv.height = 800 * SCALE;
  var M = null; // match context
  var aim = -Math.PI / 2, power = 0.45, spin = { x: 0, y: 0 };
  var sim = null, animating = false, aiTimer = null, chalkTimer = null, particles = [], floaters = [];
  var cuePull = 0, lastT = 0, feltCache = {}, matchToken = 0;
  /* cinematic layer */
  var cam = { x: 210, y: 400, z: 1, shake: 0, slow: 0, focusX: 210, focusY: 400, focusZ: 1, focusT: 0 };
  var strikeAnim = null;   // {angle,pwr,spn,byAi,t,contacted,cueX,cueY}
  var drops = [];          // pocket-drop animations
  var cushionHits = [];    // cushion compression ripples
  var squash = {};         // ball n -> {t,nx,ny,amt} impact squash
  var shotPower = 0;

  function venueOf() { return M ? M.venue : item('venue', save.venue); }
  function diffMult() { return [1.45, 1, 0.68][save.difficulty]; }

  function startMatch(cfg) {
    // cfg: {kind, mode, names:[a,b], human:[bool,bool], ai:{skill,pos,safety}, stake, venue, rival, trick}
    if (cfg.stake > 0) {
      if (save.coins < cfg.stake) { toast('🪙 Not enough coins for that stake'); return false; }
      save.coins -= cfg.stake; persist();
    }
    clearTimeout(aiTimer); sim = null; animating = false; particles = []; floaters = [];
    strikeAnim = null; drops = []; cushionHits = []; squash = {};
    cam.x = 210; cam.y = 400; cam.z = 1; cam.shake = 0; cam.slow = 0; cam.focusT = 0;
    M = cfg; M.token = ++matchToken;
    M.state = E.newMatch(cfg.mode);
    if (cfg.trick) E.loadTrick(M.state, cfg.trick);
    M.over = false; M.visitStart = true;
    aim = -Math.PI / 2; power = cfg.mode === 'practice' ? 0.4 : 0.85; spin = { x: 0, y: 0 }; updateSpinDot(); updatePower();
    $('gameMenu').classList.add('hidden');
    show('game'); renderScore(); setMsg(cfg.intro || 'Break! Drag to aim, pull power down & release.');
    $('msgBar').classList.remove('foul');
    persistMatch(); /* saved from rack-up: force-close before shot 1 keeps stake + rack */
    feltCache = {};
    maybeAiTurn(900);
    return true;
  }
  /* Mid-match persistence: force-close between shots restores the rack,
     including foul history. Stake was already paid, never re-deducted. */
  var MATCH_KEY = 'midnight-pool-match-v1';
  function persistMatch() {
    try {
      if (!M || M.over || M.kind === 'practice' || M.kind === 'trick' || M.state.winner != null) return;
      localStorage.setItem(MATCH_KEY, JSON.stringify({
        cfg: { kind: M.kind, mode: M.mode, names: M.names, human: M.human, ai: M.ai,
          stake: M.stake || 0, rivalIdx: M.rivalIdx, venueId: M.venue && M.venue.id, fromClub: !!M.fromClub },
        state: E.serializeMatch(M.state),
        aim: aim, power: power, spin: { x: spin.x, y: spin.y }, paused: !!M.paused
      }));
    } catch (e) {}
  }
  function clearMatchSave() { try { localStorage.removeItem(MATCH_KEY); } catch (e) {} }
  function resumeSavedMatch(force) {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(MATCH_KEY) || 'null'); } catch (e) {}
    if (!raw || !raw.cfg || !raw.state) return false;
    if (raw.paused && !force) return false; /* quit-to-menu: home offers Resume instead of trapping boot */
    var state = E.restoreMatch(raw.state);
    if (!state || state.winner != null) { clearMatchSave(); return false; }
    var cfg = raw.cfg;
    M = { kind: cfg.kind, mode: cfg.mode, names: cfg.names, human: cfg.human, ai: cfg.ai,
      stake: cfg.stake || 0, rivalIdx: cfg.rivalIdx, fromClub: !!cfg.fromClub,
      rival: cfg.rivalIdx != null ? D.RIVALS[cfg.rivalIdx] : null,
      venue: item('venue', cfg.venueId || save.venue) };
    M.token = ++matchToken; M.state = state; M.over = false; M.visitStart = true;
    sim = null; animating = false; particles = []; floaters = []; strikeAnim = null; drops = [];
    aim = typeof raw.aim === 'number' ? raw.aim : -Math.PI / 2;
    power = typeof raw.power === 'number' ? E.clamp(raw.power, 0.03, 1) : 0.45;
    spin = raw.spin && typeof raw.spin.x === 'number' ? { x: raw.spin.x, y: raw.spin.y || 0 } : { x: 0, y: 0 };
    updateSpinDot(); updatePower();
    $('gameMenu').classList.add('hidden'); $('msgBar').classList.remove('foul');
    show('game'); renderScore();
    setMsg('↩️ Rack restored — ' + (state.message || 'your shot.'));
    feltCache = {};
    maybeAiTurn(900);
    return true;
  }
  function startLeague(idx, fromClub) {
    var r = D.RIVALS[idx], v = D.VENUES[r.venue];
    startMatch({
      kind: 'league', mode: r.mode, rival: r, rivalIdx: idx, stake: r.stake, venue: v, fromClub: !!fromClub,
      names: ['You', r.emoji + ' ' + r.name], human: [true, false],
      ai: { skill: r.skill, pos: r.pos, safety: r.safety },
      intro: v.name + ' · ' + r.name + ': “' + r.quote + '” Stake 🪙' + r.stake
    });
  }
  function startQuickBreak() {
    startMatch({
      kind: 'quick', mode: '8ball', stake: 0,
      venue: item('venue', save.venue), names: ['You', '🌱 Rookie Rob'], human: [true, false],
      ai: { skill: .38, pos: .25, safety: .08, name: '🌱 Rookie Rob' },
      intro: '🎱 Your break! Drag to aim · pull POWER ↓ & release, or tap SHOOT.'
    });
  }
  $('quickBreak').addEventListener('click', function () { SFX.ui(); startQuickBreak(); });
  $('resumeRack').addEventListener('click', function () { SFX.ui(); if (!resumeSavedMatch(true)) { renderHome(); toast('No saved rack'); } });
  $('startQuick').addEventListener('click', function () {
    var diffs = [{ skill: .38, pos: .25, safety: .08, name: '🌱 Rookie Rob' },
                 { skill: .6, pos: .5, safety: .3, name: '🎱 Club Carla' },
                 { skill: .8, pos: .78, safety: .5, name: '🔥 Pro Pablo' },
                 { skill: .93, pos: .92, safety: .6, name: '👑 Master Mae' }];
    var d = diffs[+$('diffSel').value];
    startMatch({
      kind: 'quick', mode: $('modeSel').value, stake: +$('stakeSel').value,
      venue: item('venue', save.venue), names: ['You', d.name], human: [true, false],
      ai: d, intro: 'Vs ' + d.name + ' at ' + item('venue', save.venue).name + '. You break!'
    });
  });
  $('start2p').addEventListener('click', function () {
    startMatch({
      kind: '2p', mode: $('modeSel').value, stake: 0, venue: item('venue', save.venue),
      names: ['Player 1', 'Player 2'], human: [true, true], ai: null,
      intro: '2 players, one phone. Player 1 breaks!'
    });
  });
  $('startPractice').addEventListener('click', function () {
    startMatch({ kind: 'practice', mode: 'practice', stake: 0, venue: item('venue', save.venue),
      names: ['You', 'Practice'], human: [true, true], ai: null,
      intro: 'Free table — experiment with spin & power. ☰ to re-rack.' });
  });
  function renderTricks() {
    $('trickList').innerHTML = D.TRICKSHOTS.map(function (t, i) {
      return '<div class="rival"><div class="face">🎯</div><div class="info"><div class="nm">' + t.name +
        '</div><div class="ds">' + t.desc + ' · Reward 🪙25</div></div>' +
        '<button class="playBtn" data-trick="' + i + '">▶ Try</button></div>';
    }).join('');
    $('trickList').querySelectorAll('[data-trick]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = D.TRICKSHOTS[+b.getAttribute('data-trick')];
        startMatch({ kind: 'trick', mode: 'practice', trick: t, stake: 0, venue: item('venue', save.venue),
          names: ['You', '🎯 ' + t.name], human: [true, true], ai: null, intro: t.name + ': ' + t.desc });
      });
    });
  }

  /* ---------- tournament ---------- */
  var tourney = null;
  $('startTourney').addEventListener('click', function () { enterTournament(false); });
  function enterTournament(fromClub) {
    if (tourney && !tourney.done) { playTourneyTie(fromClub); return true; }
    var desk = Wd.tournamentDeskState(save, tourney);
    if (!desk.canRegister) { toast('🪙 ' + desk.text); return false; }
    save.coins -= Wd.TOURNEY_ENTRY; save.club.tourneysEntered++; persist();
    var pool = D.RIVALS.slice().sort(function () { return Math.random() - 0.5; }).slice(0, 7);
    var entrants = [{ name: 'You', you: true, skill: 0.62 }].concat(pool.map(function (r) {
      return { name: r.emoji + ' ' + r.name, skill: r.skill, rival: r };
    })).sort(function () { return Math.random() - 0.5; });
    tourney = { rounds: [], done: false, prize: 1200 };
    var ties = [];
    for (var i = 0; i < 8; i += 2) ties.push({ a: entrants[i], b: entrants[i + 1], winner: null });
    tourney.rounds.push(ties);
    renderBracket(); playTourneyTie(fromClub);
    return true;
  }
  function currentTie() {
    if (!tourney) return null;
    var round = tourney.rounds[tourney.rounds.length - 1];
    return round.filter(function (t) { return !t.winner && (t.a.you || t.b.you); })[0] || null;
  }
  function playTourneyTie(fromClub) {
    var tie = currentTie(); if (!tie) { renderBracket(); return; }
    var opp = tie.a.you ? tie.b : tie.a;
    var r = opp.rival || { skill: .6, pos: .5, safety: .3, mode: '8ball' };
    startMatch({
      kind: 'tourney', mode: tourney.rounds.length === 3 ? '9ball' : '8ball', stake: 0,
      venue: D.VENUES[Math.min(3, tourney.rounds.length)], names: ['You', opp.name],
      human: [true, false], ai: { skill: r.skill, pos: r.pos, safety: r.safety }, tie: tie, fromClub: !!fromClub,
      intro: ['Quarter-final', 'Semi-final', 'THE FINAL'][tourney.rounds.length - 1] + ' vs ' + opp.name + '!'
    });
  }
  function simOtherTies() {
    var round = tourney.rounds[tourney.rounds.length - 1];
    round.forEach(function (t) {
      if (!t.winner) t.winner = Math.random() < t.a.skill / (t.a.skill + t.b.skill) ? t.a : t.b;
    });
    if (round.length === 1) { tourney.done = true; return; }
    var next = [];
    for (var i = 0; i < round.length; i += 2) next.push({ a: round[i].winner, b: round[i + 1].winner, winner: null });
    tourney.rounds.push(next);
  }
  function renderBracket() {
    var el = $('bracket');
    if (!tourney) { el.innerHTML = '<p class="sub">No tournament running. The bracket appears here.</p>'; $('startTourney').textContent = '▶ Enter tournament (🪙150)'; return; }
    var names = ['Quarter-finals', 'Semi-finals', 'Final'];
    el.innerHTML = tourney.rounds.map(function (round, ri) {
      return '<div class="round"><h3>' + names[ri] + '</h3>' + round.map(function (t) {
        function nm(p) { return '<span class="' + (t.winner === p ? 'win' : p.you ? 'you' : '') + '">' + p.name + (t.winner === p ? ' ✓' : '') + '</span>'; }
        return '<div class="tie">' + nm(t.a) + '<span>vs</span>' + nm(t.b) + '</div>';
      }).join('') + '</div>';
    }).join('') + (tourney.done ? '<p class="sub">Tournament complete.</p>' : '');
    $('startTourney').textContent = tourney.done ? '▶ Enter a new tournament (🪙150)' : '▶ Play your next tie';
  }

  /* ---------- score bar / messages ---------- */
  function ballDots(player) {
    var st = M.state;
    if (st.mode === 'straight') return '<div class="pg">⭐ ' + st.scores[player] + ' / ' + st.target + ' pts</div>';
    if (st.mode === 'practice') return '<div class="pg">' + (M.trick ? M.trick.desc : 'Free table') + '</div>';
    var nums = [];
    if (st.mode === '9ball') nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    else if (st.open) nums = player === st.turn ? [] : [];
    else nums = st.groups[player] === 'solids' ? [1, 2, 3, 4, 5, 6, 7, 8] : [9, 10, 11, 12, 13, 14, 15, 8];
    if (st.mode === '8ball' && st.open) return ''; /* group line already says Open table */
    return '<div class="balls">' + nums.map(function (n) {
      var down = !st.balls.some(function (b) { return b.n === n && b.active; });
      return '<span class="mini' + (down ? ' down' : '') + '" style="--c:' + D.BALL_COLORS[n] + '">' + n + '</span>';
    }).join('') + '</div>';
  }
  function renderScore() {
    if (!M) return;
    var st = M.state;
    function card(p) {
      var grp = st.mode === '8ball' ? (st.open ? 'Open table' : (st.groups[p] === 'solids' ? '● Solids' : '◐ Stripes') + (E.isOnEight(st, p) ? ' · on the 8!' : ''))
        : st.mode === '9ball' ? 'Lowest first: #' + (E.lowestBall(st) || '—') : '';
      return '<div class="pcard' + (st.turn === p && !M.over ? ' turn' : '') + '"><div class="pn">' +
        (st.turn === p && !M.over ? '🎱 ' : '') + M.names[p] + '</div><div class="pg">' + grp + '</div>' + ballDots(p) + '</div>';
    }
    $('scoreBar').innerHTML = card(0) + '<div id="vs">' +
      (M.kind === 'league' ? 'LEAGUE<br>🪙' + M.stake : M.kind === 'tourney' ? 'TOURNEY' : st.mode.toUpperCase()) +
      '</div>' + card(1);
    var humanTurn = !M.over && M.human[st.turn] && !animating;
    $('shootBtn').disabled = !humanTurn;
  }
  function setMsg(m) { $('msgBar').textContent = m; }

  /* ---------- shooting ---------- */
  function humanTurn() { return M && !M.over && !animating && M.human[M.state.turn]; }
  function shoot(angle, pwr, spn, byAi) {
    if (!M || animating || M.over) return;
    var st = M.state, cue = E.cueBall(st.balls);
    if (!cue.active) E.respotCue(st);
    animating = true; shotPower = pwr; $('msgBar').classList.remove('foul');
    // cue draws back, then thrusts; physics starts at the contact frame (see loop)
    strikeAnim = { angle: angle, pwr: pwr, spn: spn, byAi: byAi, t: 0, contacted: false, cueX: cue.x, cueY: cue.y, token: M.token };
    renderScore();
  }
  function contactStrike() {
    var sa = strikeAnim, st = M.state, cue = E.cueBall(st.balls);
    var cueStats = sa.byAi ? { force: 6, spin: 6, time: 6 } : myCue();
    var chalk = sa.byAi ? { spinBonus: 0.1, miscue: 0.04 } : myChalk();
    var spinMag = Math.sqrt(sa.spn.x * sa.spn.x + sa.spn.y * sa.spn.y);
    var miscue = spinMag > 0.72 && Math.random() < chalk.miscue * (spinMag - 0.55) * 3;
    if (miscue) { toast('😬 Miscue! Too much english for that chalk'); SFX.miscue(tablePan(cue.x)); }
    var wobble = sa.byAi ? 0 : Math.max(0, sa.pwr - 0.72) * (10 - cueStats.time) / 10 * Math.sin(performance.now() / 90) * 0.09;
    SFX.strike(sa.pwr, tablePan(cue.x));
    // chalk dust: fine blue-white motes that hang in the lamp light
    for (var i = 0; i < 16 + sa.pwr * 22; i++) {
      var a = sa.angle + Math.PI + (Math.random() - 0.5) * 1.7, v = 12 + Math.random() * 46;
      particles.push({ x: cue.x - Math.cos(sa.angle) * E.R, y: cue.y - Math.sin(sa.angle) * E.R,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 7, life: 0.9 + Math.random() * 0.9, t: 0,
        color: Math.random() < 0.6 ? 'rgba(168,196,255,' : 'rgba(240,244,255,', r: 0.7 + Math.random() * 1.7, g: -4, drag: 1.6 });
    }
    if (sa.pwr > 0.78) cam.shake = Math.max(cam.shake, (sa.pwr - 0.78) * 7); // break shudder
    sim = E.beginShot(st, {
      angle: sa.angle, power: E.clamp(sa.pwr + wobble, 0.03, 1), spin: sa.spn,
      force: cueStats.force, spinStat: cueStats.spin, spinBonus: chalk.spinBonus,
      miscue: miscue, miscueDir: Math.random() < 0.5 ? -1 : 1
    });
    cuePull = 0;
  }
  function afterShot() {
    var st = M.state, ev = sim.events, shooter = ev.snapshot.turn;
    var res = E.evaluateShot(st, ev);
    animating = false; sim = null; strikeAnim = null; cam.focusT = 0;
    // stats & medals (human player 0 in solo kinds)
    var solo = M.kind !== '2p';
    if (solo && shooter === 0 && ev.pocketed.length) {
      save.stats.pocketed += ev.pocketed.length;
      if (save.stats.pocketed >= 100) medal('sharpshooter');
      if (ev.banked.length && !ev.snapshot.breakShot) medal('bankShot');
    }
    if (res.goldenBreak && shooter === 0 && solo) { save.stats.golden++; medal('golden'); }
    if (st.visitPockets >= 3 && shooter === 0 && solo) medal('breakRun');
    if (shooter === 0 && solo) save.stats.bestVisit = Math.max(save.stats.bestVisit, st.visitPockets);
    ev.pocketed.forEach(function (n, i) {
      floater(E.W / 2, 300 + i * 34, '#' + n + ' down!', '#ffe9a8');
    });
    if (res.foul) { SFX.foul(); floater(E.W / 2, 240, '🚨 FOUL', '#ff8a7a'); }
    setMsg(res.message + (res.ballInHand && M.human[st.turn] ? ' Drag the cue ball to place it.' : ''));
    $('msgBar').classList.toggle('foul', !!res.foul);
    persist();

    // trick-shot goal
    if (M.kind === 'trick') {
      var t = M.trick, hit = t.target === 0 ? ev.pocketed.length > 0 : ev.pocketed.indexOf(t.target) >= 0;
      var drawOk = !t.draw || (ev.cueFinal && ev.cueFinal.y > 470);
      if (hit && drawOk && !ev.scratch) {
        save.coins += 25; persist(); SFX.win();
        return showResult('🎯', 'Trick shot nailed!', t.name + ' complete.', 25, [
          { label: '🎯 More trick shots', fn: function () { show('practice'); } },
          { label: '↻ Do it again', fn: function () { restartMatch(); } },
          { label: M.fromClub ? '🏛️ Back to club' : '🏠 Menu', fn: function () { show(M.fromClub ? 'club' : 'home'); } }
        ]);
      }
      if (hit && t.draw && !drawOk) setMsg('Pocketed — but the cue must draw back past the line. More backspin!');
      renderScore(); return;
    }
    if (M.kind === 'practice') { renderScore(); return; }

    if (res.needsRerack) { E.rerackStraight(st); toast('🔄 Re-rack! Scores carry over'); }
    persistMatch(); /* force-close between shots restores this exact rack */
    if (res.winner != null) return matchOver(res.winner, res);
    // reset aim toward a sensible default for the next shooter
    var cue = E.cueBall(st.balls), legal = E.legalTargets(st, st.turn);
    if (legal.length) {
      var tb = st.balls.filter(function (b) { return b.n === legal[0]; })[0];
      if (tb) aim = Math.atan2(tb.y - cue.y, tb.x - cue.x);
    }
    power = st.breakShot ? 0.85 : 0.45; spin = { x: 0, y: 0 }; updateSpinDot(); updatePower();
    renderScore();
    maybeAiTurn(res.foul ? 1100 : 750);
  }
  function matchOver(winner, res) {
    M.over = true; clearMatchSave(); renderScore();
    var solo = M.kind !== '2p', youWon = winner === 0;
    var payout = 0, title, sub = res.message;
    if (solo) {
      save.stats.played++;
      if (youWon) {
        save.stats.won++; medal('firstWin');
        if (M.stake) { payout = M.stake * 2; save.coins += payout; save.stats.coinsWon += M.stake; }
        if (M.kind === 'league') {
          if (save.beaten.indexOf(M.rival.id) < 0) save.beaten.push(M.rival.id);
          if (M.rival.id === 'r12') medal('champion');
          var nextR = D.RIVALS[M.rivalIdx + 1];
          sub += nextR ? ' Next: ' + nextR.emoji + ' ' + nextR.name + ' at ' + D.VENUES[nextR.venue].name + '.' : ' You conquered the League! 👑';
        }
        if (res.goldenBreak) sub += ' Golden break!';
        if (M.state.mode === '9ball' && sim === null && res.message.indexOf('Combination') >= 0) medal('combo9');
        SFX.win(); confetti();
      } else {
        SFX.lose();
        if (M.kind === 'league') sub += ' ' + M.rival.name + ': “' + M.rival.quote + '”';
      }
      if (save.coins >= 5000) medal('rich');
      persist();
      submitPassport({ completed: youWon, score: youWon ? 100 : 25, medal: youWon ? 2 : 0, mode: M.state.mode, kind: M.kind });
    }
    if (M.kind === 'tourney') {
      M.tie.winner = youWon ? (M.tie.a.you ? M.tie.a : M.tie.b) : (M.tie.a.you ? M.tie.b : M.tie.a);
      var wasFinal = tourney.rounds[tourney.rounds.length - 1].length === 1;
      simOtherTies();
      if (!youWon) { while (!tourney.done) simOtherTies(); } // play out the bracket without you
      if (youWon && wasFinal) {
        save.coins += tourney.prize; save.stats.tourneys++; save.stats.coinsWon += tourney.prize;
        medal('tourney'); persist(); payout = tourney.prize;
        title = '🏆 TOURNAMENT CHAMPION!';
      } else title = youWon ? '🎖️ Tie won — you advance!' : '🎖️ Knocked out';
      return showResult(youWon ? '🏆' : '💀', title, sub, payout, [
        { label: '🎖️ View bracket', fn: function () { show('tourney'); } },
        { label: M.fromClub ? '🏛️ Back to club' : '🏠 Menu', fn: function () { show(M.fromClub ? 'club' : 'home'); } }
      ]);
    }
    title = M.kind === '2p' ? '🏆 ' + M.names[winner] + ' wins!' : youWon ? '🏆 You win the rack!' : '💀 ' + M.names[1] + ' takes it';
    var buttons = [];
    if (M.kind === 'league' && youWon && D.RIVALS[M.rivalIdx + 1]) {
      var nxt = D.RIVALS[M.rivalIdx + 1];
      if (save.owned.venue.indexOf(D.VENUES[nxt.venue].id) >= 0)
        buttons.push({ label: '⚔️ Next rival: ' + nxt.name, fn: function () { startLeague(M.rivalIdx + 1, M.fromClub); } });
      else buttons.push({ label: '🛒 Unlock ' + D.VENUES[nxt.venue].name, fn: function () { shopTab = 'venue'; show('shop'); } });
    }
    buttons.push({ label: '↻ Rematch' + (M.stake ? ' (🪙' + M.stake + ')' : ''), fn: restartMatch });
    buttons.push({ label: M.fromClub ? '🏛️ Back to club' : '🏠 Menu',
      fn: function () { show(M.fromClub ? 'club' : 'home'); } });
    showResult(youWon || M.kind === '2p' ? '🏆' : '🎱', title, sub, payout, buttons);
  }
  function restartMatch() {
    var cfg = Object.assign({}, M); delete cfg.state; delete cfg.over;
    if (!startMatch(cfg)) show(cfg.fromClub ? 'club' : 'home');
  }
  function showResult(emoji, title, sub, payout, buttons) {
    var card = $('resultCard');
    card.innerHTML = '<div class="big">' + emoji + '</div><h2>' + title + '</h2><p>' + sub + '</p>' +
      (payout ? '<div class="coinsWon">+🪙' + payout.toLocaleString() + '</div>' : '') +
      buttons.map(function (b, i) { return '<button class="bigbtn' + (i === 0 ? ' gold' : ' alt') + '" data-rb="' + i + '">' + b.label + '</button>'; }).join('');
    $('resultModal').classList.remove('hidden');
    card.querySelectorAll('[data-rb]').forEach(function (el) {
      el.addEventListener('click', function () {
        $('resultModal').classList.add('hidden'); SFX.ui();
        buttons[+el.getAttribute('data-rb')].fn();
      });
    });
    if (payout) SFX.coin();
  }

  /* ---------- AI turns ---------- */
  function maybeAiTurn(delay) {
    if (!M || M.over || M.human[M.state.turn]) return;
    clearTimeout(aiTimer); clearTimeout(chalkTimer);
    var token = M.token;
    chalkTimer = setTimeout(function () {
      if (M && !M.over && !animating && M.token === token && !M.human[M.state.turn])
        setMsg(M.names[1] + ' is chalking up…');
    }, 900); /* shot result stays readable first */
    aiTimer = setTimeout(function () {
      if (!M || M.over || animating || M.token !== token) return;
      var st = M.state;
      if (st.ballInHand) {
        var spot = E.aiBallInHandSpot(st);
        var cue = E.cueBall(st.balls); cue.x = spot.x; cue.y = spot.y; cue.active = true;
        st.ballInHand = false;
        floater(spot.x, spot.y - 26, 'Ball in hand', '#bfe8ff');
      }
      var shot = E.chooseAiShot(st, { skill: M.ai.skill, pos: M.ai.pos, safety: M.ai.safety, difficulty: diffMult() });
      // animate aim swing, then shoot
      var from = aim, to = shot.angle, t0 = performance.now();
      (function swing() {
        var k = Math.min(1, (performance.now() - t0) / 650);
        var d = ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        aim = from + d * (1 - Math.pow(1 - k, 3));
        cuePull = Math.sin(k * Math.PI) * 26 * shot.power;
        if (k < 1 && M && !M.over && M.token === token) requestAnimationFrame(swing);
        else if (M && !M.over && M.token === token) {
          if (shot.safety) setMsg(M.names[1] + ' plays a safety…');
          shoot(shot.angle, shot.power, shot.spin, true);
        }
      })();
    }, delay || 800);
  }

  /* ---------- particles / floaters ---------- */
  function burst(x, y, n, color, spread) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = (0.3 + Math.random()) * 60 * (spread || 1);
      particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 18, life: 0.7 + Math.random() * 0.5, t: 0, color: color, r: 1 + Math.random() * 2.4 });
    }
  }
  function confetti() {
    for (var i = 0; i < 90; i++) particles.push({
      x: Math.random() * E.W, y: -10 - Math.random() * 160, vx: (Math.random() - 0.5) * 40,
      vy: 90 + Math.random() * 130, life: 2.4, t: 0, r: 2 + Math.random() * 3,
      color: ['rgba(232,193,90,', 'rgba(126,226,160,', 'rgba(255,138,122,', 'rgba(150,200,255,'][i % 4]
    });
  }
  function floater(x, y, text, color) { floaters.push({ x: x, y: y, text: text, color: color, t: 0 }); }

  /* ---------- rendering ---------- */
  function feltCanvas(venue) {
    var theme = item('theme', save.theme), key = venue.id + '|' + theme.id;
    if (feltCache[key]) return feltCache[key];
    var c = document.createElement('canvas'); c.width = E.W * SCALE; c.height = E.H * SCALE;
    var g = c.getContext('2d'); g.scale(SCALE, SCALE);
    var felt = theme.felt || venue.felt, dark = theme.felt ? shade(theme.felt, -38) : venue.feltDark;
    var grad = g.createRadialGradient(E.W / 2, E.H * 0.42, 60, E.W / 2, E.H / 2, 560);
    grad.addColorStop(0, shade(felt, 16)); grad.addColorStop(0.55, felt); grad.addColorStop(1, dark);
    g.fillStyle = grad; g.fillRect(0, 0, E.W, E.H);
    // cloth noise
    for (var i = 0; i < 5200; i++) {
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.05)';
      g.fillRect(Math.random() * E.W, Math.random() * E.H, 1.4, 1.4);
    }
    // nap streaks
    g.strokeStyle = 'rgba(255,255,255,0.02)';
    for (var s = 0; s < 46; s++) { var x = Math.random() * E.W; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 30, E.H); g.stroke(); }
    // markings: head string, baulk arc, spots
    g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0, 545); g.lineTo(E.W, 545); g.stroke();
    g.beginPath(); g.arc(E.W / 2, 545, 72, Math.PI, 0); g.stroke();
    [[E.W / 2, 185], [E.W / 2, 360], [E.W / 2, 545]].forEach(function (p) {
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(p[0], p[1], 2.6, 0, 7); g.fill();
    });
    if (M && M.trick && M.trick.draw) {
      g.strokeStyle = 'rgba(255,220,120,0.75)'; g.setLineDash([7, 6]); g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(0, 470); g.lineTo(E.W, 470); g.stroke(); g.setLineDash([]);
    }
    // lamp pools + vignette
    [0.24, 0.5, 0.76].forEach(function (fy) {
      var lg = g.createRadialGradient(E.W / 2, E.H * fy, 8, E.W / 2, E.H * fy, 235);
      lg.addColorStop(0, venue.lamp); lg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = lg; g.fillRect(0, 0, E.W, E.H);
    });
    var vg = g.createRadialGradient(E.W / 2, E.H / 2, 240, E.W / 2, E.H / 2, 620);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = vg; g.fillRect(0, 0, E.W, E.H);
    feltCache[key] = c;
    return c;
  }
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = E.clamp((n >> 16) + amt, 0, 255), g = E.clamp(((n >> 8) & 255) + amt, 0, 255), b = E.clamp((n & 255) + amt, 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  /* Fibonacci sphere samples in body space; coloured by body coords after quaternion
     rotation, so stripe + number disc truly roll over the surface. */
  var SPHERE_PTS = (function () {
    var pts = [], N = 340, ga = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < N; i++) {
      var y = 1 - (i / (N - 1)) * 2, rad = Math.sqrt(Math.max(0, 1 - y * y)), th = ga * i;
      pts.push([Math.cos(th) * rad, y, Math.sin(th) * rad]);
    }
    return pts;
  })();
  function lampFor(y) { // nearest hanging lamp (table coords) for shadow/reflection direction
    var lamps = [E.H * 0.24, E.H * 0.5, E.H * 0.76], best = lamps[0];
    lamps.forEach(function (ly) { if (Math.abs(ly - y) < Math.abs(best - y)) best = ly; });
    return { x: E.W / 2, y: best };
  }
  function drawBall(b, ox, oy, orad, alpha) {
    var x = ox != null ? ox : OX + b.x, y = oy != null ? oy : OY + b.y, r = orad || E.R;
    var lamp = lampFor(b.y), ldx = b.x - lamp.x, ldy = b.y - lamp.y;
    var ld = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    // contact shadow thrown away from the nearest lamp, longer further from it
    var shLen = 2.2 + Math.min(6, ld / 55);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(x + ldx / ld * shLen, y + ldy / ld * shLen + 2.4, r * 0.97, r * 0.84, Math.atan2(ldy, ldx), 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(x + 1, y + r * 0.72, r * 0.72, r * 0.3, 0, 0, 7); ctx.fill();
    // impact squash along the collision normal
    var sq = squash[b.n];
    if (sq && sq.t < 0.16 && ox == null) {
      var k = Math.sin(sq.t / 0.16 * Math.PI) * sq.amt;
      ctx.translate(x, y); ctx.rotate(Math.atan2(sq.ny, sq.nx));
      ctx.scale(1 - k, 1 + k * 0.7); ctx.rotate(-Math.atan2(sq.ny, sq.nx)); ctx.translate(-x, -y);
    }
    var base = b.n === 0 ? '#f6f1e2' : D.BALL_COLORS[b.n];
    var stripe = b.n > 8;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
    ctx.fillStyle = stripe || b.n === 0 ? '#f3edda' : base;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    // rotating surface
    var q = b.q || { w: 1, x: 0, y: 0, z: 0 };
    var drawn = [];
    for (var i = 0; i < SPHERE_PTS.length; i++) {
      var bp = SPHERE_PTS[i], v = E.qRotateVec(q, bp);
      if (v[2] < -0.08) continue;
      var col = null;
      if (b.n === 0) {
        // red measle dots at fixed body directions
        if (bp[2] > 0.93 || bp[2] < -0.93 || bp[0] > 0.93 || bp[0] < -0.93 || bp[1] > 0.93 || bp[1] < -0.93) col = 'rgba(196,52,52,0.85)';
      } else if (Math.abs(bp[2]) > 0.86) col = '#fdfaf0';            // number discs at body ±Z
      else if (stripe) col = Math.abs(bp[1]) < 0.58 ? base : null;  // stripe band around body Y
      if (col) drawn.push({ x: x + v[0] * r, y: y + v[1] * r, z: v[2], col: col });
    }
    drawn.sort(function (a, c) { return a.z - c.z; });
    drawn.forEach(function (d) {
      ctx.fillStyle = d.col;
      var pr = r * 0.21 * (0.55 + 0.45 * Math.max(0, d.z));
      ctx.beginPath(); ctx.arc(d.x, d.y, pr, 0, 7); ctx.fill();
    });
    // spherical shading (light from nearest lamp, upper-left bias)
    var lx = x - r * 0.34 - ldx / ld * r * 0.16, ly = y - r * 0.42 - ldy / ld * r * 0.16;
    var sg = ctx.createRadialGradient(lx, ly, r * 0.08, x, y, r * 1.28);
    sg.addColorStop(0, 'rgba(255,255,255,0.42)'); sg.addColorStop(0.34, 'rgba(255,255,255,0.04)');
    sg.addColorStop(0.76, 'rgba(0,0,0,0.16)'); sg.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = sg; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    // number rides its disc: position, scale, fade + tilt from the projected body axes
    if (b.n > 0) {
      [ [0, 0, 1], [0, 0, -1] ].forEach(function (pole) {
        var pv = E.qRotateVec(q, pole);
        if (pv[2] < 0.22) return;
        var ax = E.qRotateVec(q, [1, 0, 0]);
        ctx.save();
        ctx.translate(x + pv[0] * r * 0.94, y + pv[1] * r * 0.94);
        ctx.rotate(Math.atan2(ax[1], ax[0]) * pv[2]);
        ctx.globalAlpha *= Math.min(1, (pv[2] - 0.22) / 0.4);
        ctx.fillStyle = '#1a1a1a';
        ctx.font = '900 ' + ((b.n > 9 ? 9.5 : 11) * (r / E.R) * (0.45 + 0.55 * pv[2])).toFixed(1) + 'px system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(b.n), 0, 0.5);
        ctx.restore();
      });
    }
    // moving lamp reflection: elongated specular streak toward the lamp + hot core
    var rx = x - ldx / ld * r * 0.38 - r * 0.12, ry = y - ldy / ld * r * 0.38 - r * 0.2;
    ctx.save();
    ctx.translate(rx, ry); ctx.rotate(Math.atan2(ldy, ldx) + Math.PI / 2);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.5);
    hg.addColorStop(0, 'rgba(255,252,238,0.95)'); hg.addColorStop(0.35, 'rgba(255,244,200,0.38)'); hg.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.2, r * 0.46, 0, 0, 7); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(rx, ry, r * 0.09, 0, 7); ctx.fill();
    // cloth bounce-light under the ball
    var bg2 = ctx.createRadialGradient(x, y + r * 0.85, 0, x, y + r * 0.85, r * 0.8);
    bg2.addColorStop(0, 'rgba(255,255,255,0.14)'); bg2.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bg2; ctx.fillRect(x - r, y, 2 * r, r);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(x, y, r - 0.4, 0, 7); ctx.stroke();
  }
  function aimGuide() {
    var st = M.state, cue = E.cueBall(st.balls);
    if (!cue.active || save.aimGuide === 0 || st.ballInHand) return;
    var dx = Math.cos(aim), dy = Math.sin(aim);
    var guideLen = (save.aimGuide === 1 ? 150 : 340) + myCue().aim * 26;
    // first ball along ray
    var hit = null, hitT = 1e9;
    st.balls.forEach(function (b) {
      if (!b.active || b.n === 0) return;
      var vx = b.x - cue.x, vy = b.y - cue.y, t = vx * dx + vy * dy;
      if (t < 0) return;
      var perp = Math.abs(vx * dy - vy * dx);
      if (perp < 2 * E.R) {
        var tt = t - Math.sqrt(Math.max(0, 4 * E.R * E.R - perp * perp));
        if (tt < hitT) { hitT = tt; hit = b; }
      }
    });
    var endT = Math.min(guideLen, hit ? hitT : guideLen);
    // clamp to rails
    var ex = cue.x + dx * endT, ey = cue.y + dy * endT;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,240,200,0.75)'; ctx.lineWidth = 1.8; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(OX + cue.x + dx * (E.R + 3), OY + cue.y + dy * (E.R + 3));
    ctx.lineTo(OX + ex, OY + ey); ctx.stroke(); ctx.setLineDash([]);
    if (hit && hitT <= guideLen) {
      // ghost ball
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(OX + ex, OY + ey, E.R, 0, 7); ctx.stroke();
      // object ball predicted path
      var ox = hit.x - ex, oy = hit.y - ey, ol = Math.sqrt(ox * ox + oy * oy) || 1;
      ox /= ol; oy /= ol;
      var oLen = 60 + myCue().aim * 17;
      ctx.strokeStyle = 'rgba(255,210,110,0.9)'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(OX + hit.x, OY + hit.y);
      ctx.lineTo(OX + hit.x + ox * oLen, OY + hit.y + oy * oLen); ctx.stroke();
      // cue deflection (tangent)
      var dot = dx * ox + dy * oy, tx = dx - dot * ox, ty = dy - dot * oy, tl = Math.sqrt(tx * tx + ty * ty);
      if (tl > 0.12) {
        ctx.strokeStyle = 'rgba(160,210,255,0.65)'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(OX + ex, OY + ey);
        ctx.lineTo(OX + ex + tx / tl * 64, OY + ey + ty / tl * 64); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }
  function drawCue() {
    var st = M.state, cue = E.cueBall(st.balls);
    if (!cue.active || M.over || st.ballInHand) return;
    var ang = aim, gap, alpha = 1, cx = cue.x, cy = cue.y;
    if (strikeAnim) {
      // draw back slowly, thrust fast, follow through and fade
      ang = strikeAnim.angle; cx = strikeAnim.cueX; cy = strikeAnim.cueY;
      var t = strikeAnim.t, pull = 14 + strikeAnim.pwr * 46;
      if (t < 0.17) { var k1 = t / 0.17; gap = E.R + 6 + pull * (1 - Math.pow(1 - k1, 2)); }
      else if (t < 0.235) { var k2 = (t - 0.17) / 0.065; gap = E.R + 6 + pull * (1 - k2 * k2) - k2 * 4; }
      else { var k3 = Math.min(1, (t - 0.235) / 0.2); gap = E.R + 2 - k3 * 16; alpha = 1 - k3 * 0.85; }
    } else {
      if (animating) return;
      // gentle practice-stroke breathing while aiming
      var breathe = humanTurn() ? Math.sin(performance.now() / 640) * 2.6 : 0;
      gap = E.R + 7 + cuePull + breathe + (humanTurn() ? power * 16 : 10);
    }
    var dx = Math.cos(ang), dy = Math.sin(ang);
    var tipX = OX + cx - dx * gap, tipY = OY + cy - dy * gap;
    var len = 300, buttX = tipX - dx * len, buttY = tipY - dy * len;
    var cueItem = M.human[st.turn] ? myCue() : D.CUES[2];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(tipX + 4, tipY + 6); ctx.lineTo(buttX + 4, buttY + 6); ctx.stroke();
    var grad = ctx.createLinearGradient(tipX, tipY, buttX, buttY);
    grad.addColorStop(0, '#f0e2c4'); grad.addColorStop(0.45, cueItem.color);
    grad.addColorStop(0.52, cueItem.wrap); grad.addColorStop(1, shade(cueItem.wrap === '#161616' ? '#222222' : cueItem.wrap, -18));
    ctx.strokeStyle = grad; ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(buttX, buttY); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(tipX - dy * 1.6, tipY + dx * 1.6); ctx.lineTo(buttX - dy * 1.6, buttY + dx * 1.6); ctx.stroke();
    // ferrule + leather tip (chalk-blue)
    ctx.strokeStyle = '#f4ecd8'; ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(tipX - dx * 5, tipY - dy * 5); ctx.lineTo(tipX - dx * 11, tipY - dy * 11); ctx.stroke();
    ctx.strokeStyle = '#4a7ab5';
    ctx.beginPath(); ctx.moveTo(tipX, tipY); ctx.lineTo(tipX - dx * 5, tipY - dy * 5); ctx.stroke();
    ctx.restore();
  }
  function draw() {
    var venue = venueOf();
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.fillStyle = venue.bg2; ctx.fillRect(0, 0, 420, 800);
    // cinematic camera: zoom/pan around table centre + impact shake
    var shX = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
    var shY = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
    ctx.translate(210 + shX, 400 + shY); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
    var bg = ctx.createRadialGradient(210, 330, 60, 210, 400, 560);
    bg.addColorStop(0, venue.bg1); bg.addColorStop(1, venue.bg2);
    ctx.fillStyle = bg; ctx.fillRect(-160, -160, 740, 1120);
    // hanging lamps glow
    [0.24, 0.5, 0.76].forEach(function (fy) {
      var lg = ctx.createRadialGradient(210, 800 * fy, 4, 210, 800 * fy, 190);
      lg.addColorStop(0, venue.lamp); lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg; ctx.fillRect(0, 0, 420, 800);
    });
    // walnut rail
    var railGrad = ctx.createLinearGradient(0, 0, 420, 800);
    railGrad.addColorStop(0, shade(venue.rail, 26)); railGrad.addColorStop(0.5, venue.rail); railGrad.addColorStop(1, venue.railDark);
    ctx.fillStyle = railGrad; roundRect(ctx, 4, 14, 412, 772, 34); ctx.fill();
    ctx.strokeStyle = 'rgba(232,193,90,0.5)'; ctx.lineWidth = 1.6; roundRect(ctx, 9, 19, 402, 762, 30); ctx.stroke();
    // wood grain
    ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1;
    for (var i = 0; i < 26; i++) {
      ctx.beginPath();
      var gy = 20 + i * 30 + Math.sin(i * 7.3) * 5;
      ctx.moveTo(6, gy); ctx.bezierCurveTo(140, gy + 7, 280, gy - 7, 414, gy + 3); ctx.stroke();
    }
    // cushion bevel
    ctx.fillStyle = shade(item('theme', save.theme).felt || venue.felt, -26);
    roundRect(ctx, OX - 13, OY - 13, E.W + 26, E.H + 26, 22); ctx.fill();
    ctx.fillStyle = shade(item('theme', save.theme).felt || venue.felt, -8);
    roundRect(ctx, OX - 7, OY - 7, E.W + 14, E.H + 14, 17); ctx.fill();
    // felt
    ctx.drawImage(feltCanvas(venue), OX, OY, E.W, E.H);
    if (window.MidnightArt) { MidnightArt.texture(ctx, 'felt', OX, OY, E.W, E.H, 0.30);
      MidnightArt.texture(ctx, 'wood', 4, 14, 412, 42, 0.30);
      MidnightArt.texture(ctx, 'wood', 4, 744, 412, 42, 0.30); }
    // living lamp light: slow sway + faint flicker over the cloth
    var sway = Math.sin(performance.now() / 2600) * 7;
    [0.24, 0.5, 0.76].forEach(function (fy, li) {
      var flick = 0.9 + 0.1 * Math.sin(performance.now() / 90 + li * 2.4) * Math.sin(performance.now() / 733 + li);
      var lg2 = ctx.createRadialGradient(OX + E.W / 2 + sway * (li - 1), OY + E.H * fy, 6, OX + E.W / 2 + sway * (li - 1), OY + E.H * fy, 215);
      lg2.addColorStop(0, 'rgba(255,226,160,' + (0.1 * flick) + ')'); lg2.addColorStop(1, 'rgba(255,226,160,0)');
      ctx.fillStyle = lg2; ctx.fillRect(OX, OY, E.W, E.H);
    });
    // cushion compression ripples
    cushionHits.forEach(function (h) {
      var k = Math.sin(Math.min(1, h.t / 0.34) * Math.PI) * h.amt;
      if (k <= 0.01) return;
      ctx.save();
      ctx.translate(OX + h.x, OY + h.y); ctx.rotate(Math.atan2(h.ny, h.nx));
      ctx.fillStyle = 'rgba(0,0,0,' + (0.32 * k) + ')';
      ctx.beginPath(); ctx.ellipse(-6 - k * 5, 0, 7 + k * 6, 26 + k * 30, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.13 * k) + ')';
      ctx.beginPath(); ctx.ellipse(-11 - k * 7, 0, 3.5, 20 + k * 24, 0, 0, 7); ctx.fill();
      ctx.restore();
    });
    // diamonds (mother-of-pearl sights)
    ctx.fillStyle = '#f2e8ce';
    function diamond(x, y) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.shadowColor = '#000'; ctx.shadowBlur = 3;
      ctx.fillRect(-3.4, -3.4, 6.8, 6.8); ctx.restore();
    }
    [0.25, 0.5, 0.75].forEach(function (f) { diamond(OX + E.W * f, 27); diamond(OX + E.W * f, 773); });
    [1 / 8, 2 / 8, 3 / 8, 5 / 8, 6 / 8, 7 / 8].forEach(function (f) { diamond(17, OY + E.H * f); diamond(403, OY + E.H * f); });
    // pockets: brass rim + leather darkness
    E.POCKETS.forEach(function (p) {
      var x = OX + p.x, y = OY + p.y, r = p.corner ? 21 : 19;
      var rim = ctx.createRadialGradient(x - 5, y - 6, 2, x, y, r + 5);
      rim.addColorStop(0, '#e8c15a'); rim.addColorStop(0.7, '#8a6a1e'); rim.addColorStop(1, '#4a380e');
      ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(x, y, r + 4.5, 0, 7); ctx.fill();
      var hole = ctx.createRadialGradient(x, y, 1, x, y, r);
      hole.addColorStop(0, '#000'); hole.addColorStop(0.75, '#050505'); hole.addColorStop(1, '#1c1410');
      ctx.fillStyle = hole; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    });
    if (!M) return;
    if (humanTurn()) aimGuide();
    // ball-in-hand halo
    var cue = E.cueBall(M.state.balls);
    if (M.state.ballInHand && humanTurn() && cue.active) {
      ctx.strokeStyle = 'rgba(150,220,255,' + (0.55 + 0.35 * Math.sin(performance.now() / 220)) + ')';
      ctx.lineWidth = 2.4; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(OX + cue.x, OY + cue.y, E.R + 7, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    M.state.balls.filter(function (b) { return b.active; })
      .sort(function (a, b) { return a.y - b.y; }).forEach(function (b) { drawBall(b); });
    // balls dropping into pockets: spiral in, shrink, sink into darkness
    drops.forEach(function (d) {
      var k = Math.min(1, d.t / 0.42), ease = k * k;
      var px = d.x + (d.px - d.x) * ease, py = d.y + (d.py - d.y) * ease;
      var swirl = Math.sin(k * Math.PI * 2.2) * (1 - k) * 5;
      var fake = { n: d.n, x: px, y: py, q: d.q };
      drawBall(fake, OX + px + swirl, OY + py + ease * 3, E.R * (1 - ease * 0.42), 1 - ease * 0.25);
      ctx.fillStyle = 'rgba(0,0,0,' + (ease * 0.55) + ')';
      ctx.beginPath(); ctx.arc(OX + d.px, OY + d.py, 19, 0, 7); ctx.fill();
    });
    drawCue();
    // particles
    particles.forEach(function (p) {
      ctx.fillStyle = p.color + Math.max(0, 1 - p.t / p.life) + ')';
      ctx.beginPath(); ctx.arc(OX + p.x, OY + p.y, p.r, 0, 7); ctx.fill();
    });
    // floaters
    floaters.forEach(function (f) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - f.t / 1.5);
      ctx.font = '900 21px system-ui'; ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 4;
      ctx.strokeText(f.text, OX + f.x, OY + f.y - f.t * 42);
      ctx.fillStyle = f.color; ctx.fillText(f.text, OX + f.x, OY + f.y - f.t * 42);
      ctx.restore();
    });
  }

  /* ---------- main loop ---------- */
  function updateCamera(dt) {
    var tx = 210, ty = 400, tz = 1;
    if (M && animating) {
      if (cam.focusT > 0) { // pocket moment: push in on the drop
        tx = cam.focusX; ty = cam.focusY; tz = cam.focusZ;
      } else if (strikeAnim && !strikeAnim.contacted) {
        tx = OX + strikeAnim.cueX; ty = OY + strikeAnim.cueY; tz = 1.14 + shotPower * 0.1;
      } else {
        // follow the action: fastest ball, biased to the cue ball
        var cue = E.cueBall(M.state.balls), fx = cue.x, fy = cue.y, fastest = 0;
        M.state.balls.forEach(function (b) {
          if (!b.active) return;
          var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
          if (sp > fastest) { fastest = sp; fx = b.x; fy = b.y; }
        });
        if (cue.active) { fx = fx * 0.45 + cue.x * 0.55; fy = fy * 0.45 + cue.y * 0.55; }
        tx = OX + fx; ty = OY + fy;
        tz = fastest > 60 ? 1.1 + Math.min(0.16, fastest / 5200) + shotPower * 0.05 : 1.06;
      }
    }
    // keep the frame mostly on the table
    var mx = 210 / tz, my = 400 / tz;
    tx = E.clamp(tx, mx - 26, 420 - mx + 26); ty = E.clamp(ty, my - 26, 800 - my + 26);
    var ease = 1 - Math.pow(0.0018, dt); // smooth critically-damped-ish follow
    cam.x += (tx - cam.x) * ease; cam.y += (ty - cam.y) * ease; cam.z += (tz - cam.z) * ease * 0.8;
    cam.shake *= Math.pow(0.001, dt); if (cam.shake < 0.02) cam.shake = 0;
    if (cam.focusT > 0) cam.focusT -= dt;
    if (cam.slow > 0) cam.slow -= dt;
  }
  function loop(t) {
    requestAnimationFrame(loop);
    var dt = Math.min(0.1, (t - lastT) / 1000 || 0.016); lastT = t; /* low-fps phones: sim stays real-time */
    var timeScale = cam.slow > 0 ? 0.32 : 1; // slow-mo on the pot
    if (strikeAnim && M && M.token === strikeAnim.token) {
      strikeAnim.t += dt;
      if (!strikeAnim.contacted && strikeAnim.t >= 0.235) { strikeAnim.contacted = true; contactStrike(); }
      if (strikeAnim.t > 0.46) strikeAnim = null;
    }
    if (sim && animating) {
      var steps = Math.max(1, Math.round(dt * timeScale / (1 / 240)));
      for (var i = 0; i < steps && !sim.done; i++) E.stepSim(sim, 1 / 240);
      sim.events.sounds.splice(0).forEach(function (snd) {
        var pan = tablePan(snd.x);
        if (snd.type === 'click') {
          SFX.click(snd.v, pan);
          if (snd.v > 240) {
            squash[snd.na] = { t: 0, nx: snd.nx, ny: snd.ny, amt: Math.min(0.16, snd.v / 5200) };
            squash[snd.nb] = { t: 0, nx: -snd.nx, ny: -snd.ny, amt: Math.min(0.16, snd.v / 5200) };
          }
          if (snd.v > 780) cam.shake = Math.max(cam.shake, (snd.v - 780) / 260); // break crack shudder
        } else if (snd.type === 'cushion') {
          SFX.cushion(snd.v, pan);
          if (snd.v > 70) cushionHits.push({ x: snd.x, y: snd.y, nx: snd.nx, ny: snd.ny, t: 0, amt: Math.min(1, snd.v / 620) });
        } else if (snd.type === 'pocket') {
          SFX.pocket(snd.v, pan);
          var ball = M.state.balls.filter(function (b) { return b.n === snd.n; })[0];
          drops.push({ n: snd.n, x: snd.bx != null ? snd.bx : snd.x, y: snd.by != null ? snd.by : snd.y,
            px: snd.x, py: snd.y, t: 0, q: ball ? ball.q : null });
          burst(snd.x, snd.y, 10, 'rgba(232,193,90,', 0.9);
          if (snd.n !== 0) { // cinematic: slow-mo + push-in on the pot
            cam.slow = Math.max(cam.slow, 0.34);
            cam.focusX = OX + snd.x; cam.focusY = OY + snd.y; cam.focusZ = 1.34; cam.focusT = 0.55;
            cam.shake = Math.max(cam.shake, 0.7);
          }
        }
      });
      if (sim.done && !strikeAnim) afterShot();
      else if (sim.done) { var doneSim = sim; setTimeout(function () { if (sim === doneSim && animating) afterShot(); }, 160); }
    }
    Object.keys(squash).forEach(function (n) { squash[n].t += dt; if (squash[n].t > 0.2) delete squash[n]; });
    cushionHits = cushionHits.filter(function (h) { h.t += dt; return h.t < 0.36; });
    drops = drops.filter(function (d) {
      d.t += dt;
      if (d.q) { var fake = { n: d.n, vx: (d.px - d.x) * 2.2, vy: (d.py - d.y) * 2.2, spinX: 0.4, spinY: 0, roll: 1, q: d.q }; E.advanceBallRotation(fake, dt); d.q = fake.q; }
      return d.t < 0.44;
    });
    particles = particles.filter(function (pt) {
      pt.t += dt;
      var drag = pt.drag ? Math.pow(0.4, dt * pt.drag) : 1;
      pt.vx *= drag; pt.vy *= drag;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += (pt.g == null ? 26 : pt.g) * dt;
      return pt.t < pt.life;
    });
    floaters = floaters.filter(function (f) { f.t += dt; return f.t < 1.5; });
    updateCamera(dt);
    updateRollingAudio();
    if ($('scr-game').classList.contains('active')) draw();
  }
  requestAnimationFrame(loop);

  /* ---------- controls ---------- */
  function canvasPos(e) {
    var r = cv.getBoundingClientRect();
    var sx = (e.clientX - r.left) / r.width * 420, sy = (e.clientY - r.top) / r.height * 800;
    // invert the cinematic camera so aiming stays true while it settles
    var wx = cam.x + (sx - 210) / cam.z, wy = cam.y + (sy - 400) / cam.z;
    return { x: wx - OX, y: wy - OY };
  }
  var drag = null;
  cv.addEventListener('pointerdown', function (e) {
    if (!humanTurn()) return;
    audio();
    var p = canvasPos(e), cue = E.cueBall(M.state.balls);
    cv.setPointerCapture(e.pointerId);
    if (M.state.ballInHand && E.dist(p.x, p.y, cue.x, cue.y) < 52) { drag = { type: 'place' }; placeCue(p); return; }
    if (M.state.ballInHand) confirmPlacement(); // dragging elsewhere locks placement & aims
    drag = { type: 'aim', startPointerAngle: Math.atan2(p.y - cue.y, p.x - cue.x), startAim: aim, moved: 0, x: p.x, y: p.y };
  });
  cv.addEventListener('pointermove', function (e) {
    if (!drag || !humanTurn()) return;
    var p = canvasPos(e), cue = E.cueBall(M.state.balls);
    if (drag.type === 'place') { placeCue(p); return; }
    var pa = Math.atan2(p.y - cue.y, p.x - cue.x);
    var d = ((pa - drag.startPointerAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    drag.moved = Math.max(drag.moved, Math.abs(p.x - drag.x) + Math.abs(p.y - drag.y));
    aim = drag.startAim + d;
  });
  cv.addEventListener('pointerup', function (e) {
    if (!drag) return;
    // a clean tap far from the cue aims straight at the tap
    if (drag.type === 'aim' && drag.moved < 9 && humanTurn()) {
      var p = canvasPos(e), cue = E.cueBall(M.state.balls);
      if (E.dist(p.x, p.y, cue.x, cue.y) > 46) aim = Math.atan2(p.y - cue.y, p.x - cue.x);
    }
    if (drag.type === 'place' && M && M.state.ballInHand) setMsg('Ball in hand: drag the cue ball to place it, drag elsewhere to aim.');
    drag = null; persistMatch();
  });
  function placeCue(p) {
    var cue = E.cueBall(M.state.balls);
    var x = E.clamp(p.x, E.R + 1, E.W - E.R - 1), y = E.clamp(p.y, E.R + 1, E.H - E.R - 1);
    if (E.validPlacement(M.state.balls, x, y)) { cue.x = x; cue.y = y; cue.active = true; }
  }
  // ball-in-hand is confirmed by shooting; placement mode ends on SHOOT/power release
  function confirmPlacement() { if (M && M.state.ballInHand) M.state.ballInHand = false; }

  var fineTimer = null;
  function fineAim(dir) {
    if (!humanTurn()) return;
    aim += dir * 0.0016;
    clearInterval(fineTimer);
    fineTimer = setInterval(function () { if (humanTurn()) aim += dir * 0.0016; }, 30);
  }
  ['fineL', 'fineR'].forEach(function (id, i) {
    var el = $(id), dir = i === 0 ? -1 : 1;
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); fineAim(dir); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
      el.addEventListener(ev, function () { clearInterval(fineTimer); });
    });
  });

  // spin pad
  function updateSpinDot() {
    var d = $('spinDot');
    d.style.left = (50 + spin.x * 38) + '%';
    d.style.top = (50 - spin.y * 38) + '%';
  }
  var spinDrag = false;
  function spinFromEvent(e) {
    var r = $('spinPad').getBoundingClientRect();
    spin.x = E.clamp(((e.clientX - r.left) / r.width - 0.5) * 2.2, -1, 1);
    spin.y = E.clamp((0.5 - (e.clientY - r.top) / r.height) * 2.2, -1, 1);
    updateSpinDot();
  }
  $('spinPad').addEventListener('pointerdown', function (e) { spinDrag = true; this.setPointerCapture(e.pointerId); spinFromEvent(e); });
  $('spinPad').addEventListener('pointermove', function (e) { if (spinDrag) spinFromEvent(e); });
  $('spinPad').addEventListener('pointerup', function () { spinDrag = false; persistMatch(); });

  // power pull-back
  function updatePower() { $('powerFill').style.height = Math.round(power * 100) + '%'; $('powerPct').textContent = Math.round(power * 100) + '%'; }
  var powerDrag = null;
  $('powerWrap').addEventListener('pointerdown', function (e) {
    if (!humanTurn()) return;
    audio(); this.setPointerCapture(e.pointerId);
    powerDrag = { y: e.clientY, start: power, pulled: 0 };
  });
  $('powerWrap').addEventListener('pointermove', function (e) {
    if (!powerDrag) return;
    var dy = e.clientY - powerDrag.y;
    powerDrag.pulled = Math.max(powerDrag.pulled, dy);
    power = E.clamp(powerDrag.start + dy / 230, 0.03, 1);
    cuePull = power * 34;
    updatePower();
  });
  $('powerWrap').addEventListener('pointerup', function () {
    if (!powerDrag) return;
    var pulled = powerDrag.pulled; powerDrag = null; cuePull = 0;
    if (pulled > 26 && humanTurn()) { confirmPlacement(); shoot(aim, power, spin, false); }
    else persistMatch();
  });
  $('shootBtn').addEventListener('click', function () {
    if (!humanTurn()) return;
    confirmPlacement(); shoot(aim, power, spin, false);
  });

  /* ---------- in-game menu ---------- */
  $('menuBtn').addEventListener('click', function () { $('gameMenu').classList.toggle('hidden'); SFX.ui(); });
  $('resumeBtn').addEventListener('click', function () { $('gameMenu').classList.add('hidden'); });
  $('rerackBtn').addEventListener('click', function () {
    $('gameMenu').classList.add('hidden');
    if (M && M.over) { toast('Rack finished — use Rematch or Menu'); return; }
    restartMatch();
  });
  $('forfeitBtn').addEventListener('click', function () {
    $('gameMenu').classList.add('hidden');
    if (!M || M.over) return;
    if (M.kind === 'practice' || M.kind === 'trick') { show(M.fromClub ? 'club' : 'practice'); return; }
    clearTimeout(aiTimer);
    M.state.winner = 1;
    matchOver(1, { message: '🏳️ You forfeited the rack.' });
  });
  function leaveTable(dest) {
    $('gameMenu').classList.add('hidden'); clearTimeout(aiTimer); matchToken++; if (M) M.token = matchToken;
    sim = null; animating = false;
    if (M && !M.over && M.kind !== 'practice' && M.kind !== 'trick') {
      M.paused = true; persistMatch();
      toast(M.stake ? '↩️ Rack saved — stake stays on the table' : '↩️ Rack saved — Resume on Home');
    }
    show(dest);
  }
  $('quitBtn').addEventListener('click', function () { leaveTable('home'); });
  $('clubBtn').addEventListener('click', function () { leaveTable('club'); });

  /* ================= WALKABLE CLUB WORLD (pool-club-1) =================
     Avatar walks the rooms; rivals stand at their tables. The match engine,
     rules and economy above are unchanged — the club is where you meet them. */
  var clubCv = $('clubCv'), clubCtx = clubCv.getContext('2d');
  clubCv.width = 420 * 2; clubCv.height = 640 * 2; /* DPR cap 2, CSS scales to fit */
  var CLUB_VIEW_W = 380; /* polish1: phone zoom, avatar ~68px */
  var club = { active: false, raf: 0, lastT: 0, x: save.club.x, y: save.club.y,
    vx: 0, vy: 0, face: 1, walkPhase: 0, moving: false, keys: {}, joy: { x: 0, y: 0, id: null },
    near: null, dialogOpen: false, autoKey: null, autoArm: false, autoDwell: 0, camX: save.club.x, camY: save.club.y, saveT: 0, stepT: 0, clackT: 5,
    solidsCache: null, solidsKey: '' };
  var NPC_COLORS = ['#8a5a2a', '#2a6e8a', '#5e5e6e', '#8a2a4a', '#3a5e8a', '#22242e',
                    '#6e5a1e', '#7a2a6e', '#2a4a6e', '#c85a7a', '#3a3a5e', '#b8912a'];
  var smokeBlobs = [];
  for (var sb = 0; sb < 26; sb++) smokeBlobs.push({ x: Math.random() * Wd.WORLD_W, y: Math.random() * Wd.WORLD_H,
    r: 60 + Math.random() * 130, sp: 4 + Math.random() * 9, ph: Math.random() * 9 });

  function clubSolids() {
    var key = save.owned.venue.join(',');
    if (club.solidsKey !== key) { club.solidsKey = key; club.solidsCache = Wd.solids(save, D); }
    return club.solidsCache;
  }
  function startClub() {
    if (club.active) return;
    club.active = true; club.lastT = performance.now();
    club.x = save.club.x; club.y = save.club.y;
    /* unstuck: never spawn inside a table/wall (layout changes, old saves) */
    if (clubSolids().some(function (s) {
      return club.x > s.x - 8 && club.x < s.x + s.w + 8 && club.y > s.y - 8 && club.y < s.y + s.h + 8;
    })) { club.x = 110; club.y = 760; }
    club.camX = club.x; club.camY = club.y;
    updateClubHint();
    club.raf = requestAnimationFrame(clubLoop);
  }
  function stopClub() {
    if (!club.active) return;
    club.active = false; cancelAnimationFrame(club.raf);
    save.club.x = Math.round(club.x); save.club.y = Math.round(club.y);
    var room = Wd.roomAt(club.x, club.y); if (room) save.club.room = room.id;
    persist();
    if (ambGain && AC) ambGain.gain.setTargetAtTime(0.012, AC.currentTime, 0.2);
  }
  function updateClubHint() { $('clubHint').textContent = '🎯 ' + Wd.nextJob(save, D).text; }

  function clubLoop(now) {
    if (!club.active) return;
    var dt = Math.min(0.05, (now - club.lastT) / 1000 || 0.016); club.lastT = now;
    /* movement input */
    var ix = club.joy.x, iy = club.joy.y;
    if (club.keys.left) ix -= 1; if (club.keys.right) ix += 1;
    if (club.keys.up) iy -= 1; if (club.keys.down) iy += 1;
    var mag = Math.sqrt(ix * ix + iy * iy);
    club.moving = false;
    if (mag > 0.12 && !club.dialogOpen) {
      var speed = 235 * Math.min(1, mag);
      var res = Wd.moveAvatar({ x: club.x, y: club.y }, ix / (mag || 1) * speed, iy / (mag || 1) * speed, dt, clubSolids());
      club.moving = res.moved; club.x = res.x; club.y = res.y;
      if (Math.abs(ix) > 0.1) club.face = ix > 0 ? 1 : -1;
      club.walkPhase += dt * 11;
      club.stepT -= dt;
      if (club.moving && club.stepT <= 0) { club.stepT = 0.34; burstSnd({ dur: 0.05, vol: 0.018, freq: 320, type: 'lowpass', verbAmt: 0.2 }); }
    }
    /* camera follow */
    club.camX += (club.x - club.camX) * Math.min(1, dt * 6);
    club.camY += (club.y - club.camY) * Math.min(1, dt * 6);
    /* room tracking */
    var room = Wd.roomAt(club.x, club.y);
    $('clubRoom').textContent = room ? '🏛️ ' + room.name : '🏛️ The Corridor';
    if (room && save.club.visited.indexOf(room.id) < 0) {
      save.club.visited.push(room.id); save.club.room = room.id; persist();
      toast('🏛️ ' + room.name); SFX.ui();
    }
    /* nearest interactable */
    club.near = club.dialogOpen ? null : Wd.nearestInteractable(save, D, club.x, club.y, E.canChallenge);
    var btn = $('interactBtn'), prompt = $('clubPrompt');
    if (club.moving) club.autoArm = true;
    if (!club.near) { club.autoKey = null; club.autoDwell = 0; }
    else if (club.autoArm && !club.dialogOpen) {
      /* dwell: stopping beside someone starts the talk; walking past does not */
      var ak = club.near.kind + ':' + club.near.label;
      club.autoDwell = club.moving ? 0 : club.autoDwell + dt;
      if (ak !== club.autoKey && club.autoDwell > 0.45) { club.autoKey = ak; interactClub(); }
    }
    if (club.near) {
      btn.classList.remove('hidden'); prompt.classList.remove('hidden');
      btn.textContent = club.near.kind === 'rival' ? '⚔️ Challenge' : '💬 ' + club.near.label.replace(/^\S+\s/, '').split(' · ')[0];
      prompt.textContent = club.near.label;
    } else { btn.classList.add('hidden'); prompt.classList.add('hidden'); }
    /* ambience: murmur level + distant clacks from other tables */
    if (AC && ambGain && !save.muted)
      ambGain.gain.setTargetAtTime(save.club.jukebox ? 0.02 : 0.007, AC.currentTime, 0.4);
    club.clackT -= dt;
    if (club.clackT <= 0) {
      club.clackT = 3.5 + Math.random() * 6;
      if (save.club.jukebox && AC && !save.muted) SFX.click(120 + Math.random() * 260, Math.random() * 1.4 - 0.7);
    }
    /* periodic position save */
    club.saveT += dt;
    if (club.saveT > 3) { club.saveT = 0; save.club.x = Math.round(club.x); save.club.y = Math.round(club.y); persist(); }
    drawClub(now / 1000);
    club.raf = requestAnimationFrame(clubLoop);
  }

  /* ---------- club drawing ---------- */
  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function drawClubTable(g, cx, cy, w, h, felt, t, seed) {
    g.save(); g.translate(cx, cy);
    var glow = g.createRadialGradient(0, 0, 10, 0, 0, w * 0.85);
    glow.addColorStop(0, 'rgba(255,214,140,.20)'); glow.addColorStop(1, 'rgba(255,214,140,0)');
    g.fillStyle = glow; g.fillRect(-w * 0.85, -w * 0.85, w * 1.7, w * 1.7);
    g.fillStyle = 'rgba(0,0,0,.45)'; rr(g, -w / 2 + 5, -h / 2 + 10, w, h, 18); g.fill();
    var rail = g.createLinearGradient(0, -h / 2, 0, h / 2);
    rail.addColorStop(0, '#6e4525'); rail.addColorStop(0.5, '#4a2c14'); rail.addColorStop(1, '#2e1a0a');
    g.fillStyle = rail; rr(g, -w / 2, -h / 2, w, h, 18); g.fill();
    g.strokeStyle = 'rgba(232,193,90,.5)'; g.lineWidth = 2; rr(g, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 15); g.stroke();
    var fg = g.createRadialGradient(0, 0, 8, 0, 0, w * 0.62);
    fg.addColorStop(0, shade(felt, 22)); fg.addColorStop(1, shade(felt, -26));
    g.fillStyle = fg; rr(g, -w / 2 + 15, -h / 2 + 15, w - 30, h - 30, 11); g.fill();
    g.fillStyle = '#0a0a0c';
    [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]].forEach(function (p) {
      g.beginPath(); g.arc(p[0] * (w / 2 - 13), p[1] * (h / 2 - 13), 9.5, 0, 7); g.fill();
      g.strokeStyle = '#c9973f'; g.lineWidth = 1.6; g.stroke();
    });
    /* racked balls, deterministic per table */
    var nums = [1, 9, 2, 8, 10, 3, 11, 4, 12, 5];
    for (var i = 0; i < nums.length; i++) {
      var bx = w * 0.24 + (i % 4) * 15 - (Math.floor(i / 4)) * 7, by = (Math.floor(i / 4) - 1) * 14 + ((i * 37 + seed * 13) % 5) - 2;
      g.fillStyle = D.BALL_COLORS[nums[i]]; g.beginPath(); g.arc(bx, by, 6.4, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(bx - 2, by - 2.4, 1.9, 0, 7); g.fill();
    }
    g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(-w * 0.3, Math.sin(t * 0.7 + seed) * 3, 6.4, 0, 7); g.fill();
    /* hanging lamp */
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(-w * 0.26, -h / 2 - 34); g.lineTo(-w * 0.26, -h / 2 + 2);
    g.moveTo(w * 0.26, -h / 2 - 34); g.lineTo(w * 0.26, -h / 2 + 2); g.stroke();
    [-0.26, 0.26].forEach(function (fx) {
      var lg = g.createLinearGradient(0, -h / 2 - 16, 0, -h / 2 + 4);
      lg.addColorStop(0, '#8a6a1e'); lg.addColorStop(1, '#3a5e46');
      g.fillStyle = lg; g.beginPath();
      g.moveTo(fx * w - 25, -h / 2 + 4); g.lineTo(fx * w - 9, -h / 2 - 16);
      g.lineTo(fx * w + 9, -h / 2 - 16); g.lineTo(fx * w + 25, -h / 2 + 4); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,226,160,.95)'; g.beginPath(); g.ellipse(fx * w, -h / 2 + 4, 21, 4.6, 0, 0, 7); g.fill();
    });
    g.restore();
  }
  function drawPerson(g, x, y, color, face, phase, walking, cue) {
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,.42)'; g.beginPath(); g.ellipse(0, 24, 17, 6.5, 0, 0, 7); g.fill();
    var swing = walking ? Math.sin(phase) * 9 : 0;
    g.strokeStyle = '#1c1a26'; g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-5, 6); g.lineTo(-5 + swing, 23); g.moveTo(5, 6); g.lineTo(5 - swing, 23); g.stroke();
    var body = g.createLinearGradient(0, -26, 0, 12);
    body.addColorStop(0, shade(color, 26)); body.addColorStop(1, shade(color, -22));
    g.fillStyle = body; rr(g, -14, -26, 28, 36, 11); g.fill();
    g.fillStyle = 'rgba(255,240,210,.9)'; g.beginPath();
    g.moveTo(-5, -25); g.lineTo(5, -25); g.lineTo(0, -12); g.closePath(); g.fill();
    g.strokeStyle = shade(color, -8); g.lineWidth = 7;
    g.beginPath(); g.moveTo(-13, -19); g.lineTo(-18, 2 - swing * 0.5);
    g.moveTo(13, -19); g.lineTo(18 * face, 0 + swing * 0.5); g.stroke();
    if (cue) {
      g.strokeStyle = '#c8a06a'; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(16 * face, 8); g.lineTo(34 * face, -38); g.stroke();
      g.strokeStyle = '#4a7ab5'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(32.4 * face, -34); g.lineTo(34 * face, -38); g.stroke();
    }
    g.fillStyle = '#e0b48f'; g.beginPath(); g.arc(0, -36, 11.5, 0, 7); g.fill();
    g.fillStyle = '#2a2018'; g.beginPath(); g.arc(0, -39.5, 11.5, Math.PI * 1.02, Math.PI * 1.98); g.fill();
    g.restore();
  }
  function labelPill(g, x, y, text, gold) {
    g.font = '800 14.5px system-ui,sans-serif';
    var w = g.measureText(text).width + 18;
    g.fillStyle = gold ? 'rgba(90,64,8,.92)' : 'rgba(8,6,20,.82)';
    rr(g, x - w / 2, y - 13, w, 24, 12); g.fill();
    g.strokeStyle = gold ? '#ffe9a8' : 'rgba(232,193,90,.45)'; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = gold ? '#ffe9a8' : '#f2ead8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, x, y);
  }
  function drawClub(t) {
    var g = clubCtx, Wpx = clubCv.width, Hpx = clubCv.height;
    var viewH = CLUB_VIEW_W * Hpx / Wpx, zoom = Wpx / CLUB_VIEW_W;
    var camX = E.clamp(club.camX, CLUB_VIEW_W / 2 - 30, Wd.WORLD_W - CLUB_VIEW_W / 2 + 30);
    var camY = E.clamp(club.camY, viewH / 2 - 30, Wd.WORLD_H - viewH / 2 + 30);
    g.setTransform(zoom, 0, 0, zoom, Wpx / 2 - camX * zoom, Hpx / 2 - camY * zoom);
    /* corridor floor */
    g.fillStyle = '#241610'; g.fillRect(-60, -60, Wd.WORLD_W + 120, Wd.WORLD_H + 120);
    if (window.MidnightArt) MidnightArt.texture(g, 'wood', -60, -60, Wd.WORLD_W + 120, Wd.WORLD_H + 120, 0.40);
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 2;
    for (var px = 0; px < Wd.WORLD_W; px += 46) { g.beginPath(); g.moveTo(px, 0); g.lineTo(px, Wd.WORLD_H); g.stroke(); }
    g.fillStyle = 'rgba(94,42,34,.55)'; rr(g, 560, 110, 40, 890, 18); g.fill();
    g.fillStyle = 'rgba(94,42,34,.45)'; rr(g, 1110, 110, 40, 890, 18); g.fill();
    /* rooms */
    Wd.ROOMS.forEach(function (room) {
      var unlocked = Wd.roomUnlocked(save, room);
      g.fillStyle = room.floor; g.fillRect(room.x, room.y, room.w, room.h);
      g.fillStyle = room.carpet; rr(g, room.x + 34, room.y + 74, room.w - 68, room.h - 116, 22); g.fill();
      g.strokeStyle = room.trim; g.globalAlpha = 0.35; g.lineWidth = 2;
      rr(g, room.x + 44, room.y + 84, room.w - 88, room.h - 136, 18); g.stroke(); g.globalAlpha = 1;
      /* sign */
      g.font = '900 25px Georgia,serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(room.sign, room.x + room.w / 2 + 2, room.y + 38 + 2);
      g.fillStyle = unlocked ? '#ffe9a8' : '#8a7f63'; g.fillText(room.sign, room.x + room.w / 2, room.y + 38);
      if (!unlocked) {
        g.fillStyle = 'rgba(4,3,12,.58)'; g.fillRect(room.x, room.y, room.w, room.h);
        var v = item('venue', room.venue), d = Wd.doorPos(room);
        g.font = '900 30px system-ui'; g.fillText('🔒', d.x - 34, d.y - 26);
        labelPill(g, d.x - 34, d.y + 8, v.name + ' · 🪙' + v.price.toLocaleString(), false);
      }
    });
    /* fixtures */
    Wd.FIXTURES.forEach(function (f) {
      if (f.id === 'practiceTable' || f.id === 'houseTable') {
        drawClubTable(g, f.x, f.y, f.w, f.h, f.id === 'practiceTable' ? '#14506e' : '#1d6b4a', t, f.id === 'practiceTable' ? 7 : 3);
        labelPill(g, f.x, f.y - f.h / 2 - 30, f.id === 'practiceTable' ? '🎯 Practice' : '🎱 House table', false);
        return;
      }
      g.fillStyle = 'rgba(0,0,0,.4)'; rr(g, f.x - f.w / 2 + 4, f.y - f.h / 2 + 8, f.w, f.h, 9); g.fill();
      var wood = g.createLinearGradient(0, f.y - f.h / 2, 0, f.y + f.h / 2);
      wood.addColorStop(0, '#7a4e28'); wood.addColorStop(1, '#3d2410');
      g.fillStyle = wood; rr(g, f.x - f.w / 2, f.y - f.h / 2, f.w, f.h, 9); g.fill();
      g.strokeStyle = 'rgba(232,193,90,.65)'; g.lineWidth = 1.8; rr(g, f.x - f.w / 2 + 2, f.y - f.h / 2 + 2, f.w - 4, f.h - 4, 8); g.stroke();
      if (f.id === 'shop') {
        for (var i = 0; i < 7; i++) {
          g.strokeStyle = D.CUES[Math.min(i, D.CUES.length - 1)].color; g.lineWidth = 4;
          g.beginPath(); g.moveTo(f.x - 72 + i * 24, f.y + 12); g.lineTo(f.x - 60 + i * 24, f.y - 12); g.stroke();
        }
        labelPill(g, f.x, f.y - 34, '🛒 Cue Shop', false);
      } else if (f.id === 'bar') {
        for (var b = 0; b < 6; b++) {
          g.fillStyle = ['#3a7a4a', '#8a2a2a', '#c9973f', '#2a5e8a', '#6e2a7a', '#7a4a1e'][b];
          rr(g, f.x - 42 + b * 17, f.y - 13, 9, 24, 3); g.fill();
        }
        labelPill(g, f.x, f.y - 34, '🍸 Bar', false);
      } else if (f.id === 'jukebox') {
        var pulse = save.club.jukebox ? 0.65 + Math.sin(t * 3.2) * 0.3 : 0.18;
        g.fillStyle = 'rgba(255,120,180,' + pulse * 0.35 + ')';
        g.beginPath(); g.arc(f.x, f.y, 58, 0, 7); g.fill();
        g.fillStyle = '#5e1f3a'; rr(g, f.x - 24, f.y - 30, 48, 60, 22); g.fill();
        g.strokeStyle = 'rgba(255,190,220,' + pulse + ')'; g.lineWidth = 3.4;
        g.beginPath(); g.arc(f.x, f.y - 6, 17, Math.PI, 0); g.stroke();
        g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(f.x, f.y + 8, 8, 0, 7); g.fill();
        labelPill(g, f.x, f.y - 48, save.club.jukebox ? '🎵 Jukebox on' : '🎵 Jukebox', false);
      } else if (f.id === 'trophy') {
        for (var sh = 0; sh < 4; sh++) {
          g.fillStyle = '#2e1a0a'; g.fillRect(f.x - 13, f.y - 78 + sh * 48, 26, 5);
          g.font = '21px system-ui'; g.textAlign = 'center';
          g.globalAlpha = save.medals.length > sh ? 1 : 0.22;
          g.fillText(['🏆', '🎖️', '👑', '🌟'][sh], f.x, f.y - 92 + sh * 48);
          g.globalAlpha = 1;
        }
        labelPill(g, f.x + 44, f.y - 108, '🏆 ' + save.medals.length + '/' + D.MEDALS.length, false);
      } else if (f.id === 'desk') {
        g.fillStyle = '#f2ead8'; rr(g, f.x - 52, f.y - 11, 104, 22, 4); g.fill();
        g.fillStyle = '#2a1e04'; g.font = '900 13px system-ui'; g.textAlign = 'center';
        g.fillText('REGISTRATION', f.x, f.y + 1);
        labelPill(g, f.x, f.y - 36, '🎖️ Tournament desk', false);
      }
    });
    /* rival tables */
    D.RIVALS.forEach(function (r, idx) {
      var room = Wd.roomForTier(r.venue), tb = Wd.rivalTablePos(room, idx % 3);
      drawClubTable(g, tb.x, tb.y, tb.w, tb.h, room.felt, t, idx + 1);
    });
    /* walls (over floors, under people) */
    Wd.ROOMS.forEach(function (room) {
      var unlocked = Wd.roomUnlocked(save, room);
      Wd.roomWalls(room, unlocked).forEach(function (w) {
        g.fillStyle = room.wall; g.fillRect(w.x, w.y, w.w, w.h);
        g.fillStyle = room.trim; g.globalAlpha = 0.55;
        if (w.w > w.h) g.fillRect(w.x, w.y + w.h - 3, w.w, 3); else g.fillRect(w.x + w.w - 3, w.y, 3, w.h);
        g.globalAlpha = 1;
      });
      if (unlocked) {
        var d = Wd.doorPos(room);
        g.fillStyle = 'rgba(255,214,140,.16)';
        g.beginPath(); g.arc(d.x, d.y, 46, 0, 7); g.fill();
      }
    });
    /* next-job marker */
    var job = Wd.nextJob(save, D);
    var bobY = Math.sin(t * 3.4) * 6;
    g.strokeStyle = 'rgba(255,233,168,' + (0.65 + Math.sin(t * 4) * 0.3) + ')'; g.lineWidth = 3.4;
    g.beginPath(); g.arc(job.x, job.y, 34 + Math.sin(t * 4) * 4, 0, 7); g.stroke();
    g.font = '26px system-ui'; g.textAlign = 'center';
    g.fillText('▼', job.x, job.y - 58 + bobY);
    /* people, y-sorted */
    var people = [];
    Wd.STAFF.forEach(function (s) {
      people.push({ x: s.x, y: s.y, color: s.color, face: -1, phase: t * 2 + s.x, walking: false,
        cue: s.id === 'coach', label: s.emoji + ' ' + s.name, gold: job.kind === 'talk-joe' && s.id === 'joe' });
    });
    D.RIVALS.forEach(function (r, idx) {
      var room = Wd.roomForTier(r.venue), npc = Wd.rivalNpcPos(room, idx % 3);
      var st = Wd.rivalState(save, idx, D.RIVALS, E.canChallenge);
      var isNext = Wd.nextRivalIdx(save, D.RIVALS) === idx;
      people.push({ x: npc.x, y: npc.y, color: NPC_COLORS[idx], face: -1, phase: t * 1.6 + idx * 2,
        walking: false, cue: true, dim: !st.canPlay && !st.beaten,
        label: r.emoji + ' ' + r.name + ' ' + Math.round(r.skill * 100) + (st.beaten ? ' ✓' : st.canPlay ? '' : ' 🔒'),
        gold: isNext && st.canPlay });
    });
    people.push({ x: club.x, y: club.y, color: '#274a7a', face: club.face, phase: club.walkPhase,
      walking: club.moving, cue: true, label: '⭐ You', gold: true, you: true });
    people.sort(function (a, b) { return a.y - b.y; });
    people.forEach(function (p) {
      if (p.dim) g.globalAlpha = 0.55;
      drawPerson(g, p.x, p.y, p.color, p.face, p.phase, p.walking, p.cue);
      g.globalAlpha = 1;
      labelPill(g, p.x, p.y - 62, p.label, p.gold);
    });
    /* smoke haze + lamp warmth + vignette */
    smokeBlobs.forEach(function (bl) {
      var bx = (bl.x + t * bl.sp) % (Wd.WORLD_W + 200) - 100;
      var by = bl.y + Math.sin(t * 0.24 + bl.ph) * 16;
      var sg = g.createRadialGradient(bx, by, 4, bx, by, bl.r);
      sg.addColorStop(0, 'rgba(210,200,220,.055)'); sg.addColorStop(1, 'rgba(210,200,220,0)');
      g.fillStyle = sg; g.beginPath(); g.arc(bx, by, bl.r, 0, 7); g.fill();
    });
    g.setTransform(1, 0, 0, 1, 0, 0);
    var vg = g.createRadialGradient(Wpx / 2, Hpx / 2, Hpx * 0.34, Wpx / 2, Hpx / 2, Hpx * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,2,10,.5)');
    g.fillStyle = vg; g.fillRect(0, 0, Wpx, Hpx);
    /* off-screen next-job arrow */
    var jx = (job.x - camX) * zoom + Wpx / 2, jy = (job.y - camY) * zoom + Hpx / 2;
    if (jx < 30 || jx > Wpx - 30 || jy < 70 || jy > Hpx - 30) {
      var ax = E.clamp(jx, 44, Wpx - 44), ay = E.clamp(jy, 96, Hpx - 60);
      g.save(); g.translate(ax, ay); g.rotate(Math.atan2(jy - ay, jx - ax));
      g.fillStyle = '#ffe9a8'; g.beginPath();
      g.moveTo(20, 0); g.lineTo(-12, -13); g.lineTo(-6, 0); g.lineTo(-12, 13); g.closePath(); g.fill();
      g.restore();
    }
  }

  /* ---------- club dialogs & interactions ---------- */
  function clubDialog(emoji, title, bodyHtml, buttons) {
    club.dialogOpen = true;
    var card = $('clubCard');
    card.innerHTML = '<div class="big">' + emoji + '</div><h3>' + title + '</h3>' + bodyHtml +
      buttons.map(function (b, i) {
        return '<button class="bigbtn' + (b.gold ? ' gold' : ' alt') + '" data-cb="' + i + '">' + b.label + '</button>';
      }).join('');
    $('clubDialog').classList.remove('hidden');
    card.querySelectorAll('[data-cb]').forEach(function (el) {
      el.addEventListener('click', function () {
        var b = buttons[+el.getAttribute('data-cb')];
        $('clubDialog').classList.add('hidden'); club.dialogOpen = false; SFX.ui();
        if (b.fn) b.fn();
        updateClubHint();
      });
    });
  }
  function closeClubDialog() { $('clubDialog').classList.add('hidden'); club.dialogOpen = false; }
  function venueBuyButton(venue) {
    return { label: '🔓 Unlock ' + venue.name + ' — 🪙' + venue.price.toLocaleString(), gold: true, fn: function () {
      var res = E.buyItem(save, 'venue', venue.id, D);
      if (!res.ok) { toast('🪙 Need ' + res.need.toLocaleString() + ' more coins — win some racks!'); SFX.foul(); return; }
      persist(); SFX.coin(); club.solidsKey = '';
      toast('🏛️ ' + venue.name + ' is open! Walk on in.');
      submitPassport({ completed: true, score: 40, medal: 1, kind: 'venue-unlock' });
    } };
  }
  function interactClub() {
    var it = club.near; if (!it || club.dialogOpen) return;
    audio();
    if (it.kind === 'rival') {
      var st = it.state, r = st.rival;
      var body = '<p class="quote">“' + r.quote + '”</p><p>' +
        (r.mode === '8ball' ? '🎱 8-Ball' : '🎱 9-Ball') + ' · Skill <b>' + Math.round(r.skill * 100) + '</b>' +
        ' · Stake <b>🪙' + r.stake.toLocaleString() + '</b> (winner takes double)<br>' +
        st.room.name + (st.beaten ? ' · <b style="color:#7ee2a0">✓ Beaten — rematch any time</b>' : '') + '</p>';
      var buttons = [];
      if (!st.venueOwned) {
        body += '<p>🔒 This room is an earned add-on. Unlock it and the table is yours.</p>';
        buttons.push(venueBuyButton(item('venue', st.room.venue)));
      } else if (!st.ladderOpen) {
        body += '<p>🔒 Beat <b>' + D.RIVALS[it.rivalIdx - 1].name + '</b> first — the ladder is the ladder.</p>';
      } else if (!st.affordStake) {
        body += '<p>🪙 You need 🪙' + r.stake.toLocaleString() + ' for the stake. Win coins at the House table.</p>';
        buttons.push({ label: '🎱 House table (quick match)', gold: true, fn: function () { show('modes'); } });
      } else {
        buttons.push({ label: '⚔️ Challenge — stake 🪙' + r.stake.toLocaleString(), gold: true, fn: function () {
          save.club.challenges++; persist(); startLeague(it.rivalIdx, true);
        } });
      }
      buttons.push({ label: '🏆 League ladder', fn: function () { show('league'); } });
      buttons.push({ label: '‹ Back to the floor', fn: null });
      clubDialog(r.emoji, r.name, body, buttons);
      return;
    }
    if (it.kind === 'host') {
      var first = !save.club.talkedJoe;
      save.club.talkedJoe = true; persist();
      var job = Wd.nextJob(save, D);
      clubDialog('🚬', 'Smoky Joe',
        '<p class="quote">“' + it.staff.line + '”</p><p>🎯 Next job: <b>' + job.text + '</b></p>' +
        '<p>Rooms open with earned coins — Velvet, Casino Royale, then my Midnight Hall. No real money in my club, ever.</p>',
        [{ label: first ? '🎱 Got it — to the tables!' : '🎱 Back to the floor', gold: true, fn: null },
         { label: '📖 Rules & help', fn: function () { show('help'); } }]);
      return;
    }
    if (it.kind === 'shop') {
      clubDialog('🛒', 'Marta the Cue-Maker', '<p class="quote">“' + (it.staff ? it.staff.line : 'Cues, chalk, cloth, room keys.') + '”</p>' +
        '<p>Your cue: <b>' + myCue().name + '</b> · Coins: <b>🪙' + save.coins.toLocaleString() + '</b></p>',
        [{ label: '🛒 Open the Cue Shop', gold: true, fn: function () { show('shop'); } },
         { label: '‹ Back to the floor', fn: null }]);
      return;
    }
    if (it.kind === 'tourney') {
      var desk = Wd.tournamentDeskState(save, tourney);
      var tButtons = [];
      if (desk.state === 'active') {
        tButtons.push({ label: '🎖️ Play your next tie', gold: true, fn: function () { playTourneyTie(true); } });
        tButtons.push({ label: '📋 View bracket', fn: function () { show('tourney'); } });
      } else if (desk.canRegister) {
        tButtons.push({ label: '✍️ Register — entry 🪙' + Wd.TOURNEY_ENTRY, gold: true, fn: function () { enterTournament(true); } });
      } else {
        tButtons.push({ label: '🎱 Win coins first (House table)', gold: true, fn: function () { show('modes'); } });
      }
      tButtons.push({ label: '‹ Back to the floor', fn: null });
      clubDialog('🎖️', 'Referee Rosa — Tournament Desk',
        '<p class="quote">“Eight players, single elimination.”</p><p>' + desk.text + '</p>', tButtons);
      return;
    }
    if (it.kind === 'practice') {
      clubDialog('🎯', 'Coach Banks — Practice',
        '<p class="quote">“Spin is a language — learn it here.”</p><p>Free table, trick shots, no stakes. Perfect your draw and follow.</p>',
        [{ label: '🎱 Free table practice', gold: true, fn: function () {
            startMatch({ kind: 'practice', mode: 'practice', stake: 0, venue: item('venue', save.venue), fromClub: true,
              names: ['You', 'Practice'], human: [true, true], ai: null,
              intro: 'Free table — experiment with spin & power. ☰ to return to the club.' });
          } },
         { label: '🎯 Trick shots', fn: function () { show('practice'); } },
         { label: '‹ Back to the floor', fn: null }]);
      return;
    }
    if (it.kind === 'quick') {
      clubDialog('🎱', 'House Table',
        '<p>Quick racks against the house players — 8-ball, 9-ball or straight pool, friendly or for stakes. 2 players on one phone works too.</p>',
        [{ label: '🎱 Set up a match', gold: true, fn: function () { show('modes'); } },
         { label: '‹ Back to the floor', fn: null }]);
      return;
    }
    if (it.kind === 'trophy') {
      clubDialog('🏆', 'Trophy Wall',
        '<p>League <b>' + save.beaten.length + '/' + D.RIVALS.length + '</b> · Medals <b>' + save.medals.length + '/' + D.MEDALS.length + '</b>' +
        ' · Won <b>' + save.stats.won + '/' + save.stats.played + '</b> racks<br>' +
        'Balls pocketed <b>' + save.stats.pocketed + '</b> · Best visit <b>' + save.stats.bestVisit + '</b>' +
        ' · Tournaments <b>' + save.stats.tourneys + '</b></p>',
        [{ label: '📊 Full stats & medals', gold: true, fn: function () { show('stats'); } },
         { label: '‹ Back to the floor', fn: null }]);
      return;
    }
    if (it.kind === 'jukebox') {
      save.club.jukebox = !save.club.jukebox; persist();
      if (save.club.jukebox) { [392, 494, 587, 784].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.07, null, 0, i * 0.11); }); }
      toast(save.club.jukebox ? '🎵 Jukebox on — murmur & distant clacks' : '🔇 Jukebox off — just the felt');
      return;
    }
    if (it.kind === 'bar') {
      clubDialog('🍸', 'The Bar',
        '<p class="quote">“House rule: winners rack, losers chalk. And nobody plays for real money.”</p>' +
        '<p>Coins 🪙' + save.coins.toLocaleString() + ' · Cue <b>' + myCue().name + '</b> · Chalk <b>' + myChalk().name + '</b></p>',
        [{ label: '‹ Back to the floor', gold: true, fn: null }]);
      return;
    }
    if (it.kind === 'door') {
      var v = item('venue', it.roomObj.venue);
      clubDialog('🔒', it.roomObj.name,
        '<p>' + v.desc + '</p><p>An earned add-on — unlock once with coins you win at the tables, yours forever. ' +
        'Inside: <b>' + D.RIVALS.filter(function (r) { return r.venue === v.tier; }).map(function (r) { return r.name; }).join(', ') + '</b>.</p>',
        [venueBuyButton(v), { label: '‹ Not yet', fn: null }]);
      return;
    }
  }
  $('interactBtn').addEventListener('click', interactClub);
  $('clubMenuBtn').addEventListener('click', function () { SFX.ui(); $('clubMenu').classList.remove('hidden'); });
  $('clubResume').addEventListener('click', function () { SFX.ui(); $('clubMenu').classList.add('hidden'); });
  /* joystick */
  (function () {
    var base = $('joyBase'), knob = $('joyKnob');
    function setKnob(dx, dy) { knob.style.transform = 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px))'; }
    function joyMove(e) {
      var r = base.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      var m = Math.sqrt(dx * dx + dy * dy), max = r.width / 2 - 8;
      if (m > max) { dx *= max / m; dy *= max / m; }
      club.joy.x = dx / max; club.joy.y = dy / max; setKnob(dx, dy);
    }
    base.addEventListener('pointerdown', function (e) {
      audio(); club.joy.id = e.pointerId; base.setPointerCapture(e.pointerId); joyMove(e);
    });
    base.addEventListener('pointermove', function (e) { if (club.joy.id === e.pointerId) joyMove(e); });
    function joyEnd(e) {
      if (club.joy.id !== e.pointerId) return;
      club.joy.id = null; club.joy.x = 0; club.joy.y = 0; setKnob(0, 0);
    }
    base.addEventListener('pointerup', joyEnd);
    base.addEventListener('pointercancel', joyEnd);
    clubCv.addEventListener('pointerdown', function () { audio(); });
  })();
  /* keyboard */
  document.addEventListener('keydown', function (e) {
    if (!club.active) return;
    var k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') club.keys.left = true;
    else if (k === 'arrowright' || k === 'd') club.keys.right = true;
    else if (k === 'arrowup' || k === 'w') club.keys.up = true;
    else if (k === 'arrowdown' || k === 's') club.keys.down = true;
    else if (k === 'e' || k === ' ') { e.preventDefault(); interactClub(); }
    else if (k === 'escape') { closeClubDialog(); $('clubMenu').classList.toggle('hidden'); }
    else return;
    if (k.indexOf('arrow') === 0) e.preventDefault();
  });
  document.addEventListener('keyup', function (e) {
    var k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') club.keys.left = false;
    else if (k === 'arrowright' || k === 'd') club.keys.right = false;
    else if (k === 'arrowup' || k === 'w') club.keys.up = false;
    else if (k === 'arrowdown' || k === 's') club.keys.down = false;
  });
  window.addEventListener('beforeunload', function () { if (club.active) stopClub(); });

  /* ---------- boot ---------- */
  syncSettings(); renderCoins(); renderHome(); updatePower(); updateSpinDot();
  if (!resumeSavedMatch()) startQuickBreak(); /* first30s gate: boot lands on a legal 8-ball table, you break */

window.__saveNow=function(){try{persist()}catch(e){}};/*save-guard*/
})();
