/* Midnight Ludo — UI, audio, modes, shop, league, persistence. */
(function () {
  'use strict';
  var L = window.LudoLogic, D = window.LudoData;
  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  /* ---------- profile / persistence ---------- */
  var PKEY = 'midnight-ludo-v1', RKEY = 'midnight-ludo-resume-v1';
  function defaultProfile() {
    return { coins: 500, owned: ['theme:midnight', 'dice:ivory', 'pawn:classic'],
      equipped: { theme: 'midnight', dice: 'ivory', pawn: 'classic' }, league: 0, heroColor: 0,
      stats: { games: 0, wins: 0, captures: 0, sixes: 0, finished: 0, streak: 0, bestStreak: 0 },
      settings: { sound: true, ambience: false, anim: true, vibrate: true, threesix: true, blockade: false },
      dailyClaimed: '' };
  }
  var profile = defaultProfile();
  try {
    var saved = JSON.parse(localStorage.getItem(PKEY) || 'null');
    if (saved) { var d = defaultProfile(); profile = Object.assign(d, saved);
      profile.stats = Object.assign(defaultProfile().stats, saved.stats || {});
      profile.settings = Object.assign(defaultProfile().settings, saved.settings || {});
      profile.equipped = Object.assign(defaultProfile().equipped, saved.equipped || {}); }
  } catch (e) {}
  function saveProfile() { try { localStorage.setItem(PKEY, JSON.stringify(profile)); } catch (e) {} }
  function saveResume() {
    try {
      if (game && game.state.winner < 0) localStorage.setItem(RKEY, JSON.stringify({ state: game.state, config: game.config }));
      else localStorage.removeItem(RKEY);
    } catch (e) {}
  }
  function loadResume() { try { return JSON.parse(localStorage.getItem(RKEY) || 'null'); } catch (e) { return null; } }

  /* ---------- audio (WebAudio synth) ---------- */
  var AC = null, ambNodes = null;
  function audio() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (AC && AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(freq, dur, type, gain, slideTo, delay) {
    if (!profile.settings.sound) return;
    var ac = audio(); if (!ac) return;
    var t = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain || 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, gain, delay) {
    if (!profile.settings.sound) return;
    var ac = audio(); if (!ac) return;
    var t = ac.currentTime + (delay || 0), len = Math.floor(ac.sampleRate * dur);
    var buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ac.createBufferSource(); src.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800;
    var g = ac.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(ac.destination); src.start(t);
  }
  var SFX = {
    click: function () { tone(660, 0.07, 'triangle', 0.06); },
    dice: function () { noise(0.09, 0.16); noise(0.08, 0.13, 0.13); noise(0.1, 0.18, 0.27); tone(190, 0.1, 'sine', 0.1, 90, 0.42); },
    hop: function () { tone(420 + Math.random() * 160, 0.07, 'sine', 0.05, 700); },
    enter: function () { tone(523, 0.14, 'triangle', 0.1); tone(784, 0.18, 'triangle', 0.1, null, 0.09); },
    six: function () { tone(880, 0.16, 'triangle', 0.1); tone(1174, 0.22, 'triangle', 0.1, null, 0.1); },
    capture: function () { tone(220, 0.28, 'sawtooth', 0.1, 55); noise(0.16, 0.14); },
    finish: function () { [659, 784, 1046].forEach(function (f, i) { tone(f, 0.2, 'triangle', 0.1, null, i * 0.09); }); },
    coin: function () { tone(1318, 0.1, 'square', 0.045); tone(1760, 0.22, 'square', 0.045, null, 0.08); },
    win: function () { [523, 659, 784, 1046, 784, 1046, 1318].forEach(function (f, i) { tone(f, 0.34, 'triangle', 0.12, null, i * 0.14); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.32, 'triangle', 0.1, null, i * 0.17); }); }
  };
  function setAmbience(on) {
    if (ambNodes) { ambNodes.forEach(function (n) { try { n.stop(); } catch (e) {} }); ambNodes = null; }
    if (!on) return;
    var ac = audio(); if (!ac) return;
    var g = ac.createGain(); g.gain.value = 0.028; g.connect(ac.destination);
    var lfo = ac.createOscillator(), lg = ac.createGain();
    lfo.frequency.value = 0.07; lg.gain.value = 0.014; lfo.connect(lg); lg.connect(g.gain); lfo.start();
    ambNodes = [lfo];
    [110, 164.8, 220, 277.2].forEach(function (f) {
      var o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(); ambNodes.push(o);
    });
  }
  function buzz(ms) { if (profile.settings.vibrate && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) {} }

  /* ---------- helpers ---------- */
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast._h); toast._h = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }
  function show(id) {
    $$('.screen').forEach(function (s) { s.classList.toggle('active', s.id === 'screen-' + id); });
    window.scrollTo(0, 0);
    if (id === 'menu') refreshMenu();
    if (id === 'league') renderLeague();
    if (id === 'shop') renderShop();
    if (id === 'stats') renderStats();
  }
  function applyLook() {
    document.body.dataset.theme = profile.equipped.theme;
    document.body.dataset.dice = profile.equipped.dice;
    document.body.dataset.pawns = profile.equipped.pawn;
    document.body.classList.toggle('no-anim', !profile.settings.anim);
    $('#btn-mute').textContent = profile.settings.sound ? '🔊' : '🔇';
    $$('.coins-val').forEach(function (e) { e.textContent = profile.coins; });
    $('#menu-coins').textContent = profile.coins;
  }
  function pawnGlyph() {
    var p = D.PAWNS.filter(function (x) { return x.id === profile.equipped.pawn; })[0];
    return p ? p.glyph : '';
  }
  function mulberry(seed) { // seeded RNG for the daily match; state kept in config
    seed = (seed + 0x6D2B79F5) >>> 0;
    var t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return { state: seed, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
  }

  /* ---------- board rendering ---------- */
  function buildBoard() {
    var board = $('#board'); board.innerHTML = '';
    var homeMap = {}, startMap = {};
    L.COLORS.forEach(function (c) {
      c.home.forEach(function (rc) { homeMap[rc[0] + ',' + rc[1]] = c.id; });
      var s = L.TRACK[c.start]; startMap[s[0] + ',' + s[1]] = c.id;
    });
    var arrows = { '7,0': '➜', '0,7': '➜', '7,14': '➜', '14,7': '➜' };
    var arrowRot = { '7,0': 0, '0,7': 90, '7,14': 180, '14,7': 270 };
    for (var r = 0; r < 15; r++) for (var c = 0; c < 15; c++) {
      var cell = document.createElement('div'); cell.className = 'cell';
      var key = r + ',' + c;
      var quad = r < 6 && c < 6 ? 'ruby' : r < 6 && c > 8 ? 'emerald' : r > 8 && c > 8 ? 'amber' : r > 8 && c < 6 ? 'sapphire' : null;
      if (quad) {
        cell.classList.add('base', 'base-' + quad);
        var br = r % 9, bc = c % 9; // position inside 6x6 quadrant (rows/cols 9-14 -> 0-5)
        if (br >= 1 && br <= 4 && bc >= 1 && bc <= 4) cell.classList.add('base-inner');
      } else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
        cell.style.background = 'transparent'; cell.style.border = 'none';
      } else if (homeMap[key]) cell.classList.add('home-' + homeMap[key]);
      else if (startMap[key]) { cell.classList.add('start-' + startMap[key]); cell.textContent = '✦'; }
      else {
        var gi = -1;
        for (var i = 0; i < 52; i++) if (L.TRACK[i][0] === r && L.TRACK[i][1] === c) { gi = i; break; }
        if (gi >= 0 && L.STAR[gi]) cell.textContent = '★';
        if (arrows[key]) { cell.classList.add('arrow'); cell.textContent = arrows[key]; cell.style.transform = 'rotate(' + arrowRot[key] + 'deg)'; }
      }
      board.appendChild(cell);
    }
    // base slot rings
    L.COLORS.forEach(function (col, ci) {
      for (var qi = 0; qi < 4; qi++) {
        var rc = L.coordFor(ci, qi, -1), ring = document.createElement('div');
        ring.style.cssText = 'position:absolute;width:5.6%;aspect-ratio:1;border-radius:50%;z-index:1;' +
          'background:#00000018;box-shadow:inset 0 2px 6px #0005,inset 0 -1px 2px #fffb;' +
          'left:' + ((rc[1] + 0.5) / 15 * 100) + '%;top:' + ((rc[0] + 0.5) / 15 * 100) + '%;transform:translate(-50%,-50%)';
        board.appendChild(ring);
      }
    });
    var centre = document.createElement('div'); centre.id = 'centre';
    centre.innerHTML = '<span>♛</span>'; board.appendChild(centre);
  }

  /* dice cube */
  var DICE_ROT = { 1: [0, 0], 2: [-90, 0], 3: [0, -90], 4: [0, 90], 5: [90, 0], 6: [0, 180] };
  var diceSpin = 0;
  function buildDice() {
    var pipMap = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    var transforms = { 1: 'rotateY(0deg)', 6: 'rotateY(180deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)' };
    var dice = $('#dice'); dice.innerHTML = '';
    [1, 6, 3, 4, 2, 5].forEach(function (v) {
      var f = document.createElement('div'); f.className = 'face';
      f.style.transform = transforms[v] + ' translateZ(33px)';
      for (var i = 0; i < 9; i++) {
        var pip = document.createElement('i');
        if (pipMap[v].indexOf(i) < 0) pip.className = 'off';
        f.appendChild(pip);
      }
      dice.appendChild(f);
    });
    setDice(6, false);
  }
  function setDice(v, animate) {
    var rot = DICE_ROT[v];
    if (animate && profile.settings.anim) diceSpin += 720;
    $('#dice').style.transitionDuration = animate && profile.settings.anim ? '.85s' : '.01s';
    $('#dice').style.transform = 'rotateX(' + (rot[0] + diceSpin) + 'deg) rotateY(' + (rot[1] + diceSpin) + 'deg)';
  }

  /* ---------- game session ---------- */
  var game = null, gameGen = 0, busy = false, pendingRoll = null;
  function sleep(ms) { return new Promise(function (res) { setTimeout(res, profile.settings.anim ? ms : Math.min(ms, 40)); }); }

  function seating(heroColor, count) {
    if (count === 2) return [heroColor, (heroColor + 2) % 4];
    var out = []; for (var i = 0; i < count; i++) out.push((heroColor + i) % 4);
    return out;
  }
  function startGame(config, restoredState) {
    gameGen++; busy = false; pendingRoll = null;
    var state = restoredState || L.createGame({
      colors: config.colors, names: config.names, kinds: config.kinds,
      difficulties: config.difficulties, personalities: config.personalities,
      piecesPerPlayer: config.pieces, threeSixForfeit: config.threesix, blockades: config.blockades
    });
    game = { state: state, config: config, pawnEls: [] };
    $('#game-title').textContent = config.title;
    buildChips(); buildPawns(); renderPawns(); setDice(6, false);
    log(config.intro || 'Good luck! Roll a 6 to bring a pawn out.');
    show('game'); saveResume(); refreshTurnUI();
    maybeAiTurn();
  }
  function buildChips() {
    var wrap = $('#player-chips'); wrap.innerHTML = '';
    game.state.players.forEach(function (p, i) {
      var chip = document.createElement('div'); chip.className = 'chip'; chip.id = 'chip-' + i;
      chip.innerHTML = '<span class="dot ' + L.COLORS[p.color].id + '"></span><span class="cname"></span><span class="cfin"></span>';
      chip.querySelector('.cname').textContent = p.name + (p.kind === 'ai' ? ' 🤖' : '');
      wrap.appendChild(chip);
    });
  }
  function buildPawns() {
    var layer = $('#pawn-layer'); layer.innerHTML = ''; game.pawnEls = [];
    game.state.players.forEach(function (p, pi) {
      game.pawnEls.push(p.pieces.map(function (_, qi) {
        var el = document.createElement('div');
        el.className = 'pawn ' + L.COLORS[p.color].id;
        el.textContent = pawnGlyph();
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', p.name + ' pawn ' + (qi + 1));
        el.addEventListener('click', function () { onPawnTap(pi, qi); });
        layer.appendChild(el);
        return el;
      }));
    });
  }
  function pawnKey(pi, qi) {
    var p = game.state.players[pi], prog = p.pieces[qi];
    if (prog === -1 || prog === L.FINISH) return 'solo-' + pi + '-' + qi;
    var rc = L.coordFor(p.color, qi, prog);
    return rc[0] + ',' + rc[1];
  }
  function placePawn(pi, qi, rc, stackIdx, stackCount) {
    var el = game.pawnEls[pi][qi];
    var dx = 0, dy = 0;
    if (stackCount > 1) {
      var offs = [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17], [0, 0], [-0.2, 0], [0.2, 0], [0, -0.2]];
      var o = offs[stackIdx % offs.length]; dx = o[0]; dy = o[1];
      el.classList.add('small');
    } else el.classList.remove('small');
    el.style.left = ((rc[1] + 0.5 + dx) / 15 * 100) + '%';
    el.style.top = ((rc[0] + 0.5 + dy) / 15 * 100) + '%';
    el.style.zIndex = 5 + Math.round(rc[0]);
  }
  function renderPawns() {
    var groups = {};
    game.state.players.forEach(function (p, pi) {
      p.pieces.forEach(function (_, qi) {
        var k = pawnKey(pi, qi);
        (groups[k] = groups[k] || []).push([pi, qi]);
      });
    });
    Object.keys(groups).forEach(function (k) {
      groups[k].forEach(function (pair, idx) {
        var pi = pair[0], qi = pair[1], p = game.state.players[pi];
        placePawn(pi, qi, L.coordFor(p.color, qi, p.pieces[qi]), idx, groups[k].length);
      });
    });
    game.state.players.forEach(function (p, i) {
      var chip = $('#chip-' + i); if (!chip) return;
      chip.classList.toggle('turn', game.state.turn === i && game.state.winner < 0);
      var fin = p.pieces.filter(function (x) { return x === L.FINISH; }).length;
      chip.querySelector('.cfin').textContent = fin ? '♛×' + fin : '';
    });
  }
  function log(msg) { $('#log').textContent = msg; }
  function currentPlayer() { return game.state.players[game.state.turn]; }
  function refreshTurnUI() {
    var p = currentPlayer(), human = p.kind === 'human';
    $('#turn-banner').innerHTML = game.state.winner >= 0 ? '🏆 ' + game.state.players[game.state.winner].name + ' wins!'
      : human ? (game.config.kinds.filter(function (k) { return k === 'human'; }).length > 1
          ? '<b>' + p.name + '</b> — your roll' : 'Your turn — roll the dice')
      : '<b>' + p.name + '</b> is thinking…';
    var btn = $('#btn-roll');
    btn.disabled = !human || busy || pendingRoll !== null || game.state.winner >= 0;
    btn.classList.toggle('ready', !btn.disabled);
    btn.textContent = pendingRoll !== null && human ? 'Tap a glowing pawn' : 'Roll dice 🎲';
    renderPawns();
  }
  function clearLegal() { $$('.pawn.legal').forEach(function (e) { e.classList.remove('legal'); }); }

  function nextDiceValue() {
    if (game.config.mode === 'daily' && typeof game.config.rngState === 'number') {
      var r = mulberry(game.config.rngState);
      game.config.rngState = r.state;
      return 1 + Math.floor(r.value * 6);
    }
    return 1 + Math.floor(Math.random() * 6);
  }

  async function doRoll() {
    if (busy || !game || game.state.winner >= 0 || pendingRoll !== null) return;
    var gen = gameGen, player = game.state.turn;
    busy = true; refreshTurnUI();
    var roll = nextDiceValue();
    SFX.dice(); setDice(roll, true);
    await sleep(900); if (gen !== gameGen) return;
    var ev = L.evaluateRoll(game.state, player, roll);
    var p = game.state.players[player];
    if (roll === 6) SFX.six();
    if (ev.forfeit) {
      log('⚠️ Three 6s in a row — ' + p.name + ' forfeits the turn!');
      buzz(80); await sleep(950); if (gen !== gameGen) return;
      game.state = L.passTurn(game.state); busy = false; saveResume(); refreshTurnUI(); maybeAiTurn(); return;
    }
    if (!ev.moves.length) {
      log(p.name + ' rolled ' + roll + ' — no pawn can move.');
      await sleep(900); if (gen !== gameGen) return;
      game.state = L.passTurn(game.state); busy = false; saveResume(); refreshTurnUI(); maybeAiTurn(); return;
    }
    pendingRoll = roll; busy = false;
    if (p.kind === 'human') {
      log(p.name + ' rolled ' + roll + (roll === 6 ? ' — a six! Extra roll after this move.' : '. Choose a pawn.'));
      ev.moves.forEach(function (qi) { game.pawnEls[player][qi].classList.add('legal'); });
      refreshTurnUI();
      if (ev.moves.length === 1) { /* still let the player tap it */ }
    } else {
      refreshTurnUI();
      await sleep(620); if (gen !== gameGen) return;
      var choice = L.chooseMove(game.state, player, roll, p.difficulty, p.personality);
      log(p.name + ' rolled ' + roll + '.');
      await animateMove(player, choice, roll, gen);
    }
  }
  function onPawnTap(pi, qi) {
    if (!game || busy || pendingRoll === null) return;
    if (pi !== game.state.turn || currentPlayer().kind !== 'human') return;
    if (!L.legalMoves(game.state, pi, pendingRoll).includes(qi)) { toast('That pawn can\'t move — pick a glowing one.'); return; }
    animateMove(pi, qi, pendingRoll, gameGen);
  }
  function burst(rc, colorId) {
    if (!profile.settings.anim) return;
    var layer = $('#fx-layer');
    var colors = { ruby: '#ff7a89', emerald: '#4cc98c', amber: '#ffce54', sapphire: '#6aa9ec' };
    for (var i = 0; i < 14; i++) {
      var s = document.createElement('span'); s.className = 'burst';
      var ang = Math.random() * Math.PI * 2, dist = 26 + Math.random() * 42;
      s.style.left = ((rc[1] + 0.5) / 15 * 100) + '%';
      s.style.top = ((rc[0] + 0.5) / 15 * 100) + '%';
      s.style.background = colors[colorId] || '#ffe29a';
      s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
      s.style.setProperty('--dy', Math.sin(ang) * dist + 'px');
      layer.appendChild(s);
      (function (el) { setTimeout(function () { el.remove(); }, 650); })(s);
    }
  }
  async function animateMove(player, pieceIdx, roll, gen) {
    busy = true; clearLegal(); pendingRoll = null; refreshTurnUI();
    var before = game.state, p = before.players[player];
    var result = L.applyMove(before, player, pieceIdx, roll);
    var ev = result.events, el = game.pawnEls[player][pieceIdx];
    el.style.zIndex = 30;
    if (ev.entered) {
      placePawn(player, pieceIdx, L.coordFor(p.color, pieceIdx, 0), 0, 1);
      el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
      SFX.enter(); await sleep(300);
    } else {
      for (var prog = ev.from + 1; prog <= ev.to; prog++) {
        if (gen !== gameGen) return;
        placePawn(player, pieceIdx, L.coordFor(p.color, pieceIdx, prog), 0, 1);
        el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
        SFX.hop(); await sleep(195);
      }
    }
    if (gen !== gameGen) return;
    game.state = result.state;
    var destRc = L.coordFor(p.color, pieceIdx, ev.to);
    if (ev.captured.length) {
      SFX.capture(); buzz(70); burst(destRc, L.COLORS[p.color].id);
      ev.captured.forEach(function (cap) {
        var cel = game.pawnEls[cap.player][cap.piece];
        cel.classList.remove('captured'); void cel.offsetWidth; cel.classList.add('captured');
      });
      await sleep(520); if (gen !== gameGen) return;
    }
    if (ev.finishedPiece) { SFX.finish(); burst(destRc, L.COLORS[p.color].id); }
    renderPawns();
    var msgs = [];
    if (ev.entered) msgs.push(p.name + ' brings a pawn out!');
    if (ev.captured.length) msgs.push('⚔️ ' + p.name + ' captures ' + ev.captured.map(function (c) { return game.state.players[c.player].name; }).join(' & ') + ' — back to base!');
    if (ev.safe && !ev.entered) msgs.push('⭐ ' + p.name + ' shelters on a safe square.');
    if (ev.enteredHomeColumn) msgs.push('🏠 ' + p.name + ' enters the home column!');
    if (ev.finishedPiece && !ev.won) msgs.push('♛ ' + p.name + ' brings a pawn home!');
    if (ev.extraTurn) msgs.push('🔁 ' + p.name + ' rolls again.');
    if (msgs.length) log(msgs.join(' '));
    busy = false; saveResume(); refreshTurnUI();
    if (ev.won) { await sleep(650); if (gen === gameGen) endGame(player); return; }
    maybeAiTurn();
  }
  function maybeAiTurn() {
    if (!game || game.state.winner >= 0 || busy || pendingRoll !== null) return;
    if (currentPlayer().kind === 'ai') {
      var gen = gameGen;
      setTimeout(function () { if (gen === gameGen) doRoll(); }, profile.settings.anim ? 750 : 120);
    }
  }

  /* ---------- end of game / rewards / passport ---------- */
  function submitPassport(result) {
    try {
      if (window.ArcadePassport && window.ArcadePassport.submitResult) {
        window.ArcadePassport.submitResult(Object.assign({ game: 'midnight-ludo', gameId: 'midnight-ludo' }, result));
        return;
      }
    } catch (e) {}
    try {
      var key = 'midnight-passport-v1';
      var prof = JSON.parse(localStorage.getItem(key) || 'null') || { xp: 0, tokens: 0, medals: {}, best: {}, results: [] };
      prof.xp = (prof.xp || 0) + (result.xp || 0);
      prof.tokens = (prof.tokens || 0) + (result.coins || 0);
      prof.best = prof.best || {}; prof.results = prof.results || [];
      if (!prof.best['midnight-ludo'] || result.score > prof.best['midnight-ludo']) prof.best['midnight-ludo'] = result.score;
      prof.results.push(Object.assign({ game: 'midnight-ludo', at: Date.now() }, result));
      if (prof.results.length > 50) prof.results = prof.results.slice(-50);
      localStorage.setItem(key, JSON.stringify(prof));
    } catch (e) {}
  }
  function confetti() {
    if (!profile.settings.anim) return;
    var cv = $('#confetti'); cv.classList.remove('hidden');
    cv.width = innerWidth; cv.height = innerHeight;
    var ctx = cv.getContext('2d'), parts = [], cols = ['#e8c15a', '#e23b4e', '#1fae6b', '#f2b01e', '#2f7fe0', '#fff'];
    for (var i = 0; i < 160; i++) parts.push({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.4,
      w: 6 + Math.random() * 7, h: 8 + Math.random() * 8, vy: 2.4 + Math.random() * 3.4, vx: -1.6 + Math.random() * 3.2,
      rot: Math.random() * 6.3, vr: -0.12 + Math.random() * 0.24, c: cols[i % cols.length] });
    var t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      parts.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (t - t0 < 3200) requestAnimationFrame(frame);
      else { cv.classList.add('hidden'); ctx.clearRect(0, 0, cv.width, cv.height); }
    })(t0);
  }
  function endGame(winnerIdx) {
    var cfg = game.config, hero = cfg.heroIdx;
    var heroWon = winnerIdx === hero;
    var passPlay = cfg.kinds.every(function (k) { return k === 'human'; });
    var hs = game.state.stats[hero];
    var coins = 0, lines = [];
    if (heroWon || passPlay) {
      if (cfg.mode === 'league') coins = cfg.prize;
      else if (cfg.mode === 'daily') coins = profile.dailyClaimed === cfg.dailyDate ? 40 : 150;
      else if (cfg.mode === 'quick') coins = 70;
      else coins = 60 + cfg.colors.length * 25;
      var bonus = hs.captures * 5 + hs.sixes * 2;
      coins += bonus;
      if (cfg.mode === 'daily' && profile.dailyClaimed !== cfg.dailyDate) {
        coins += 100; profile.dailyClaimed = cfg.dailyDate; lines.push('🌙 Daily bonus +100');
      }
      if (cfg.mode === 'league' && cfg.leagueIdx === profile.league) {
        profile.league = Math.min(D.LEAGUE.length, profile.league + 1);
        lines.push(profile.league >= D.LEAGUE.length ? '👑 You are the Midnight Champion!' : '🏆 Venue cleared — the next rival awaits.');
      }
    } else {
      coins = 15 + hs.captures * 3;
      lines.push('Consolation coins for a brave race.');
    }
    profile.coins += coins;
    profile.stats.games++;
    profile.stats.captures += hs.captures; profile.stats.sixes += hs.sixes; profile.stats.finished += hs.finished;
    if (heroWon && !passPlay) { profile.stats.wins++; profile.stats.streak++; }
    else if (!passPlay) profile.stats.streak = 0;
    profile.stats.bestStreak = Math.max(profile.stats.bestStreak, profile.stats.streak);
    saveProfile(); applyLook();
    try { localStorage.removeItem(RKEY); } catch (e) {}
    var score = (heroWon ? 1000 : 0) + hs.captures * 40 + hs.finished * 60 + hs.sixes * 10;
    submitPassport({ score: score, won: heroWon, coins: coins, xp: heroWon ? 60 : 20, mode: cfg.mode });
    checkMedals();
    if (heroWon || passPlay) { SFX.win(); confetti(); buzz([60, 60, 120]); } else SFX.lose();
    setTimeout(function () { SFX.coin(); }, 700);

    var winner = game.state.players[winnerIdx];
    $('#modal-emoji').textContent = heroWon || passPlay ? '🏆' : '🌙';
    $('#modal-title').textContent = passPlay ? winner.name + ' wins!' : heroWon ? 'Victory!' : winner.name + ' takes it';
    $('#modal-body').textContent = cfg.mode === 'league'
      ? (heroWon ? 'You beat ' + cfg.rival + ' at ' + cfg.venue + '.' : cfg.rival + ' defends ' + cfg.venue + '. Run it back?')
      : heroWon || passPlay ? 'All pawns home. The midnight board bows to you.' : 'So close — the dice owe you one.';
    $('#modal-rewards').innerHTML = '<span class="coin">●</span> +' + coins + ' coins' +
      (lines.length ? '<div style="font-size:14px;color:var(--muted);margin-top:4px">' + lines.join('<br>') + '</div>' : '');
    $('#modal-ranks').innerHTML = L.rankings(game.state).map(function (r, i) {
      var p = game.state.players[r.player];
      return '<div class="rank-row"><b>' + (i + 1) + '.</b><span class="dot ' + L.COLORS[p.color].id + '"></span>' +
        '<span></span><span>♛×' + r.finished + ' · ' + r.progress + ' steps</span></div>';
    }).join('');
    $$('#modal-ranks .rank-row').forEach(function (row, i) {
      row.children[2].textContent = game.state.players[L.rankings(game.state)[i].player].name;
    });
    var primary = $('#modal-primary');
    if (cfg.mode === 'league' && heroWon && profile.league < D.LEAGUE.length) primary.textContent = 'Next venue ›';
    else if (cfg.mode === 'league') primary.textContent = 'Rematch';
    else primary.textContent = 'Play again';
    primary.onclick = function () {
      $('#modal').classList.add('hidden'); SFX.click();
      if (cfg.mode === 'league') startLeague(heroWon && profile.league < D.LEAGUE.length ? profile.league : cfg.leagueIdx);
      else if (cfg.mode === 'daily') startDaily();
      else startGame(cfg);
    };
    $('#modal-secondary').onclick = function () { $('#modal').classList.add('hidden'); show('menu'); };
    $('#modal').classList.remove('hidden');
    refreshTurnUI();
  }
  function checkMedals() {
    D.MEDALS.forEach(function (m) {
      if (m.test(profile.stats, profile) && !checkMedals.seen[m.id]) {
        checkMedals.seen[m.id] = 1;
        if (checkMedals.ready) toast('🏅 Medal earned: ' + m.name);
      }
    });
    checkMedals.ready = true;
  }
  checkMedals.seen = {};

  /* ---------- menu / setup ---------- */
  function refreshMenu() {
    applyLook();
    var s = profile.stats;
    $('#menu-record').textContent = s.games ? s.wins + ' wins / ' + s.games + ' games' : 'No games yet';
    $('#league-sub').textContent = profile.league >= D.LEAGUE.length
      ? '👑 Champion — replay venues for coins'
      : 'Venue ' + (profile.league + 1) + ' of 8 · next: ' + D.LEAGUE[profile.league].rival;
    var today = new Date().toISOString().slice(0, 10);
    $('#daily-sub').textContent = profile.dailyClaimed === today
      ? 'Bonus claimed today · replay for fun' : 'Today\'s seeded board · +100 bonus coins';
    var resume = loadResume();
    $('#btn-resume').classList.toggle('hidden', !resume);
    if (resume) $('#resume-sub').textContent = resume.config.title + ' · ' +
      resume.state.players[resume.state.turn].name + ' to move';
  }
  var setup = { mode: 'classic', color: profile.heroColor || 0, count: 4, kind: 'ai', diff: 'normal', personality: 'mixed' };
  function segBind(id, key, parse) {
    $(id).addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      $$(id + ' button').forEach(function (x) { x.classList.toggle('on', x === b); });
      setup[key] = parse ? parse(b.dataset.v) : b.dataset.v;
      SFX.click();
      if (id === '#opponent-kind') $('#ai-options').style.display = setup.kind === 'ai' ? '' : 'none';
    });
  }
  function buildColorPick() {
    var wrap = $('#color-pick'); wrap.innerHTML = '';
    L.COLORS.forEach(function (c, i) {
      var b = document.createElement('button');
      b.className = 'swatch ' + c.id + (i === setup.color ? ' on' : '');
      b.innerHTML = '<small>' + c.name + '</small>';
      b.onclick = function () {
        setup.color = i; profile.heroColor = i; saveProfile(); buildColorPick(); SFX.click();
      };
      wrap.appendChild(b);
    });
  }
  function rivalNames(n) {
    var pool = D.RIVAL_NAMES.slice();
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    return pool.slice(0, n);
  }
  function makeConfig(o) {
    var colors = seating(o.heroColor, o.count);
    var personalities = ['aggressive', 'defensive', 'rusher'];
    var names = [], kinds = [], diffs = [], pers = [];
    var aiNames = o.aiNames || rivalNames(o.count);
    for (var i = 0; i < o.count; i++) {
      var isHero = i === 0;
      kinds.push(isHero || o.kind === 'pass' ? 'human' : 'ai');
      names.push(isHero ? 'You' : o.kind === 'pass' ? 'Player ' + (i + 1) : aiNames[i - 1] || 'Rival');
      diffs.push(i === 1 && o.rivalDifficulty ? o.rivalDifficulty : o.diff);
      pers.push(i === 1 && o.rivalPersonality ? o.rivalPersonality
        : o.personality === 'mixed' ? personalities[(i - 1 + 3) % 3] : o.personality);
    }
    return { mode: o.mode, title: o.title, colors: colors, names: names, kinds: kinds,
      difficulties: diffs, personalities: pers, pieces: o.pieces || 4, heroIdx: 0,
      threesix: o.threesix, blockades: o.blockades, leagueIdx: o.leagueIdx, prize: o.prize,
      rival: o.rival, venue: o.venue, dailyDate: o.dailyDate, rngState: o.rngState, intro: o.intro };
  }
  function startFromSetup() {
    var cfg = makeConfig({ mode: setup.mode, title: setup.mode === 'quick' ? 'Quick Match' : 'Classic',
      heroColor: setup.color, count: setup.count, kind: setup.kind, diff: setup.diff,
      personality: setup.personality, pieces: setup.mode === 'quick' ? 2 : 4,
      threesix: $('#opt-threesix').checked, blockades: $('#opt-blockade').checked,
      intro: setup.mode === 'quick' ? 'Quick match — 2 pawns each. First to bring both home wins!' : null });
    startGame(cfg);
  }
  function startLeague(idx) {
    var v = D.LEAGUE[idx];
    var free = profile.coins < v.stake;
    if (!free && v.stake > 0) { profile.coins -= v.stake; saveProfile(); applyLook(); toast('Stake paid: ' + v.stake + ' coins'); }
    if (free && v.stake > 0) toast('Free entry — prize halved');
    var cfg = makeConfig({ mode: 'league', title: v.name, heroColor: profile.heroColor || 0,
      count: v.players, kind: 'ai', diff: 'normal', personality: 'mixed',
      aiNames: [v.rival].concat(rivalNames(v.players - 1)),
      rivalDifficulty: v.difficulty, rivalPersonality: v.personality,
      threesix: true, blockades: idx >= 4, leagueIdx: idx,
      prize: free ? Math.floor(v.prize / 2) : v.prize, rival: v.rival, venue: v.venue,
      intro: v.story });
    startGame(cfg);
  }
  function startDaily() {
    var today = new Date().toISOString().slice(0, 10);
    var seed = 0; for (var i = 0; i < today.length; i++) seed = (Math.imul(seed, 31) + today.charCodeAt(i)) >>> 0;
    var cfg = makeConfig({ mode: 'daily', title: 'Daily · ' + today, heroColor: profile.heroColor || 0,
      count: 4, kind: 'ai', diff: 'normal', personality: 'mixed',
      threesix: profile.settings.threesix, blockades: profile.settings.blockade,
      dailyDate: today, rngState: seed,
      intro: '🌙 Daily match — everyone gets this exact dice sequence today. Win for a +100 bonus!' });
    startGame(cfg);
  }

  /* ---------- league / shop / stats screens ---------- */
  function renderLeague() {
    applyLook();
    var wrap = $('#league-list'); wrap.innerHTML = '';
    D.LEAGUE.forEach(function (v, i) {
      var locked = i > profile.league, done = i < profile.league;
      var card = document.createElement('div');
      card.className = 'league-card' + (locked ? ' locked' : '') + (done ? ' done' : '');
      card.innerHTML = '<div class="lc-num">' + (done ? '✓' : i + 1) + '</div><div class="lc-body">' +
        '<b></b><small class="venue"></small><small class="story"></small>' +
        '<div class="lc-meta">' + v.players + ' players · ' + v.difficulty + ' · ' + v.personality +
        (idxBlockade(i) ? ' · blockades' : '') + '<br>Stake ' + v.stake + ' · Prize <span class="coin">●</span> ' + v.prize + '</div></div>';
      card.querySelector('b').textContent = v.name + ' — vs ' + v.rival;
      card.querySelector('.venue').textContent = '📍 ' + v.venue;
      card.querySelector('.story').textContent = v.story;
      var btn = document.createElement('button');
      btn.className = 'play-btn'; btn.textContent = locked ? '🔒' : done ? 'Replay' : 'Play';
      btn.disabled = locked;
      btn.onclick = function () { SFX.click(); startLeague(i); };
      card.appendChild(btn);
      wrap.appendChild(card);
    });
    function idxBlockade(i) { return i >= 4; }
  }
  var THEME_PREVIEW = { midnight: 'linear-gradient(145deg,#6b4423,#141b3d)', emerald: 'linear-gradient(145deg,#1d6b47,#0d3524)',
    sapphire: 'linear-gradient(145deg,#27449e,#101d4d)', rosewood: 'linear-gradient(145deg,#7c3524,#40160f)', obsidian: 'linear-gradient(145deg,#23233a,#050508)' };
  var DICE_PREVIEW = { ivory: '⚀', gold: '⚂', ruby: '⚄', galaxy: '⚅', diamond: '⚁' };
  function renderShop() {
    applyLook();
    var wrap = $('#shop-list'); wrap.innerHTML = '';
    [['Board themes', 'theme', D.THEMES], ['Dice skins', 'dice', D.DICE], ['Pawn styles', 'pawn', D.PAWNS]].forEach(function (sec) {
      var h = document.createElement('h3'); h.className = 'section-h'; h.textContent = sec[0]; wrap.appendChild(h);
      sec[2].forEach(function (item) {
        var key = sec[1] + ':' + item.id, owned = profile.owned.includes(key), equipped = profile.equipped[sec[1]] === item.id;
        var card = document.createElement('div'); card.className = 'shop-card';
        var prev = document.createElement('div'); prev.className = 'preview';
        if (sec[1] === 'theme') prev.style.background = THEME_PREVIEW[item.id];
        if (sec[1] === 'dice') { prev.textContent = DICE_PREVIEW[item.id]; prev.style.background = '#00000044'; }
        if (sec[1] === 'pawn') {
          prev.innerHTML = '<span class="dot ruby" style="width:34px;height:34px;display:grid;place-items:center;color:#fff;font-size:17px">' + (item.glyph || '') + '</span>';
          prev.style.background = '#00000044';
        }
        var body = document.createElement('div'); body.className = 'lc-body';
        body.innerHTML = '<b></b><small></small>';
        body.querySelector('b').textContent = item.name;
        body.querySelector('small').textContent = item.desc;
        var btn = document.createElement('button'); btn.className = 'play-btn';
        btn.textContent = equipped ? 'Equipped ✓' : owned ? 'Equip' : '● ' + item.price;
        btn.disabled = equipped;
        btn.onclick = function () {
          if (!owned) {
            if (profile.coins < item.price) { toast('Not enough coins — win games to earn more!'); return; }
            profile.coins -= item.price; profile.owned.push(key); SFX.coin();
            toast('Unlocked: ' + item.name);
          } else SFX.click();
          profile.equipped[sec[1]] = item.id;
          saveProfile(); applyLook(); renderShop(); checkMedals();
          if (game) buildPawns(), renderPawns();
        };
        card.appendChild(prev); card.appendChild(body); card.appendChild(btn);
        wrap.appendChild(card);
      });
    });
  }
  function renderStats() {
    applyLook();
    var s = profile.stats;
    var boxes = [[s.games, 'Games'], [s.wins, 'Wins'], [s.games ? Math.round(s.wins / s.games * 100) + '%' : '—', 'Win rate'],
      [s.captures, 'Captures'], [s.sixes, 'Sixes'], [s.finished, 'Pawns home'],
      [s.bestStreak, 'Best streak'], [Math.min(profile.league, 8) + '/8', 'League'], [profile.coins, 'Coins']];
    $('#stats-grid').innerHTML = boxes.map(function (b) {
      return '<div class="stat-box"><b>' + b[0] + '</b><small>' + b[1] + '</small></div>';
    }).join('');
    $('#medal-list').innerHTML = D.MEDALS.map(function (m) {
      var earned = m.test(s, profile);
      return '<div class="medal' + (earned ? ' earned' : '') + '"><span class="m-icon">🏅</span><div><b>' + m.name + '</b><small>' + m.desc + (earned ? ' · earned' : '') + '</small></div></div>';
    }).join('');
  }

  /* ---------- wiring ---------- */
  $$('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () {
      SFX.click();
      if (b.dataset.mode) {
        setup.mode = b.dataset.mode;
        $('#setup-title').textContent = setup.mode === 'quick' ? 'Quick Match' : 'Classic';
        $('#opt-threesix').checked = profile.settings.threesix;
        $('#opt-blockade').checked = profile.settings.blockade;
        buildColorPick();
      }
      show(b.dataset.go);
    });
  });
  segBind('#player-count', 'count', Number);
  segBind('#opponent-kind', 'kind');
  segBind('#ai-diff', 'diff');
  segBind('#ai-personality', 'personality');
  $('#btn-start').addEventListener('click', function () { SFX.click(); startFromSetup(); });
  $('#btn-daily').addEventListener('click', function () { SFX.click(); startDaily(); });
  $('#btn-resume').addEventListener('click', function () {
    var r = loadResume(); if (!r) return;
    SFX.click(); r.config.intro = 'Welcome back — game resumed.';
    startGame(r.config, r.state);
  });
  $('#btn-roll').addEventListener('click', doRoll);
  $('#btn-quit').addEventListener('click', function () {
    gameGen++; busy = false; pendingRoll = null; clearLegal(); saveResume(); SFX.click(); show('menu');
    toast('Game saved — resume any time.');
  });
  $('#btn-mute').addEventListener('click', function () {
    profile.settings.sound = !profile.settings.sound;
    $('#set-sound').checked = profile.settings.sound;
    saveProfile(); applyLook(); if (profile.settings.sound) SFX.click();
  });
  [['#set-sound', 'sound'], ['#set-anim', 'anim'], ['#set-vibrate', 'vibrate'],
   ['#set-threesix', 'threesix'], ['#set-blockade', 'blockade']].forEach(function (pair) {
    var el = $(pair[0]); el.checked = !!profile.settings[pair[1]];
    el.addEventListener('change', function () {
      profile.settings[pair[1]] = el.checked; saveProfile(); applyLook(); SFX.click();
    });
  });
  var amb = $('#set-ambience'); amb.checked = !!profile.settings.ambience;
  amb.addEventListener('change', function () {
    profile.settings.ambience = amb.checked; saveProfile(); setAmbience(amb.checked);
  });
  $('#btn-reset').addEventListener('click', function () {
    if (!confirm('Reset all Midnight Ludo progress, coins and unlocks?')) return;
    profile = defaultProfile(); saveProfile();
    try { localStorage.removeItem(RKEY); } catch (e) {}
    setAmbience(false); applyLook(); buildColorPick(); show('menu'); toast('Progress reset.');
  });
  document.addEventListener('pointerdown', function once() {
    audio(); if (profile.settings.ambience) setAmbience(true);
    document.removeEventListener('pointerdown', once);
  });

  buildBoard(); buildDice(); buildColorPick(); applyLook(); checkMedals(); refreshMenu();

window.__saveNow=function(){try{saveProfile();saveResume()}catch(e){}};/*save-guard*/
})();
