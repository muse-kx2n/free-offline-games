'use strict';
/* Sugarfall Kingdom — presentation layer. Marker: candy-kingdom-1 */
(function () {
  var E = window.SugarfallEngine;
  var $ = function (id) { return document.getElementById(id); };
  var PALETTE = [
    { main: '#ff3b57', light: '#ff8fa3', dark: '#c2183a', shape: 'heart' },
    { main: '#ff8c2e', light: '#ffb877', dark: '#d95f06', shape: 'drop' },
    { main: '#ffd23e', light: '#ffe98a', dark: '#e0a800', shape: 'lemon' },
    { main: '#2fd67a', light: '#8bf0b4', dark: '#12a150', shape: 'square' },
    { main: '#3e9bff', light: '#93c9ff', dark: '#1668cc', shape: 'hex' },
    { main: '#b45cff', light: '#d7a6ff', dark: '#7e2ee0', shape: 'star' }
  ];
  var save = loadSave();
  var game = null, busy = false, selected = -1, armedBooster = null, hintCells = null;
  var display = {}; /* id -> {x,y,scale} in cell units */
  var particles = [], floaters = [], ghosts = [];
  var canvas = $('board'), ctx = canvas.getContext('2d');
  var cellPx = 60, dpr = 1;

  function loadSave() {
    try { return E.sanitizeSave(JSON.parse(localStorage.getItem(E.SAVE_KEY) || 'null')); }
    catch (e) { return E.defaultSave(); }
  }
  function persist() { try { localStorage.setItem(E.SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  function today() { return new Date().toISOString().slice(0, 10); }

  /* ---------- audio (WebAudio, synthesized) ---------- */
  var AC = null;
  function audio() {
    if (!save.sound) return null;
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(freq, dur, type, vol, slide) {
    var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, ac.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, ac.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.12, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  }
  var sfx = {
    swap: function () { tone(420, .12, 'sine', .08, 640); },
    bad: function () { tone(220, .16, 'square', .05, 160); },
    pop: function (combo) { tone(520 + combo * 90, .14, 'triangle', .14, 900 + combo * 120);
      tone(780 + combo * 90, .1, 'sine', .08); },
    special: function () { [660, 880, 1100, 1320].forEach(function (f, i) {
      setTimeout(function () { tone(f, .16, 'triangle', .12); }, i * 60); }); },
    boom: function () { tone(160, .4, 'sawtooth', .16, 50); tone(90, .5, 'sine', .2, 40); },
    coin: function () { tone(1180, .1, 'square', .06); setTimeout(function () { tone(1560, .16, 'square', .06); }, 70); },
    win: function () { [523, 659, 784, 1046, 1318].forEach(function (f, i) {
      setTimeout(function () { tone(f, .3, 'triangle', .14); }, i * 110); }); },
    lose: function () { [440, 380, 320, 240].forEach(function (f, i) {
      setTimeout(function () { tone(f, .3, 'sine', .12); }, i * 140); }); }
  };

  /* ---------- toast / modal ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }
  function modal(html) { $('modal').innerHTML = html; $('modal-back').classList.remove('hidden'); }
  function closeModal() { $('modal-back').classList.add('hidden'); }
  $('modal-back').addEventListener('click', function (e) { if (e.target === this) closeModal(); });

  /* ---------- map ---------- */
  function renderWallet() {
    $('coins').textContent = '🪙 ' + save.coins;
    $('stars-total').textContent = '⭐ ' + E.totalStars(save) + '/' + E.LEVELS.length * 3;
    $('btn-sound').textContent = save.sound ? '🔊' : '🔇';
  }
  function worldUnlocked(wi) { return save.unlocked > wi * E.LEVELS_PER_WORLD; }
  function renderMap() {
    renderWallet();
    var current = Math.min(save.unlocked, E.LEVELS.length);
    var curWorld = E.WORLDS[E.LEVELS[current - 1].world];
    $('story-line').textContent = curWorld.story;
    $('btn-continue').textContent = '▶ Play Level ' + current + ' · ' + curWorld.name;
    $('btn-daily').textContent = save.lastDaily === today() ? '🎁 Daily claimed ✓' : '🎁 Daily reward';
    var html = '';
    E.WORLDS.forEach(function (world, wi) {
      var unlocked = worldUnlocked(wi);
      html += '<section class="world' + (unlocked ? '' : ' locked') + '">' +
        '<div class="world-head" style="background:linear-gradient(135deg,' + world.sky[0] + ',' + world.sky[1] + ')">' +
        '<h2>' + world.icon + ' ' + world.name + (unlocked ? '' : ' 🔒') + '</h2><p>' + world.story + '</p></div>' +
        '<div class="path" style="background:linear-gradient(180deg,' + world.sky[1] + '33,' + world.ground + '55)"><div class="nodes">';
      for (var i = 0; i < E.LEVELS_PER_WORLD; i++) {
        var lv = E.LEVELS[wi * E.LEVELS_PER_WORLD + i];
        var done = (save.stars[lv.n] || 0) > 0, open = lv.n <= save.unlocked;
        var cls = 'node' + (lv.boss ? ' boss' : '') + (done ? ' done' : open ? '' : ' locked') +
          (lv.n === current ? ' current' : '');
        var stars = save.stars[lv.n] || 0;
        html += '<button class="' + cls + '" data-level="' + (lv.n - 1) + '"' + (open ? '' : ' disabled') + '>' +
          (lv.boss ? '👑<br>' + lv.n : lv.n) +
          '<span class="nstars">' + (stars ? '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars) : '') + '</span></button>';
      }
      html += '</div></div></section>';
    });
    $('worlds').innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll('.node:not(.locked)'), function (btn) {
      btn.addEventListener('click', function () { levelIntro(+btn.getAttribute('data-level')); });
    });
  }
  function goalText(lv) {
    if (lv.type === 'score') return '🎯 Score ' + lv.target.toLocaleString() + ' in ' + lv.moves + ' moves';
    if (lv.type === 'jelly') return '🫧 Clear all the jelly in ' + lv.moves + ' moves';
    return '🍒 Drop ' + lv.target + ' cherries to the bottom in ' + lv.moves + ' moves';
  }
  function levelIntro(li) {
    var lv = E.LEVELS[li], world = E.WORLDS[lv.world];
    var mech = { none: '', chocolate: '🍫 Crack chocolate boulders with matches beside them.',
      jelly2: '🫧 Double jelly needs two matches to clear.',
      frost: '❄️ Frozen candies cannot swap — thaw them with matches beside them.',
      volcano: '🔒 Locked candies cannot move — break locks with matches beside them.' }[world.mechanic];
    modal('<h2>' + world.icon + ' Level ' + lv.n + (lv.boss ? ' 👑 BOSS' : '') + '</h2>' +
      '<p><b>' + world.name + '</b></p><p>' + goalText(lv) + '</p>' +
      (mech ? '<p>' + mech + '</p>' : '') +
      '<p>Match 4 for a striped candy, 5 for a colour bomb, L/T shapes for a wrapped bomb.</p>' +
      '<div class="row"><button class="btn big" id="m-play">▶ Play</button>' +
      '<button class="btn alt" id="m-close">Map</button></div>');
    $('m-play').onclick = function () { closeModal(); startLevel(li); };
    $('m-close').onclick = closeModal;
  }

  /* ---------- shop / daily ---------- */
  function openShop() {
    var html = '<h2>🛒 Booster Shop</h2><p>Coins are earned by playing — no real money, ever. Balance: 🪙 ' + save.coins + '</p>';
    Object.keys(E.SHOP).forEach(function (key) {
      var item = E.SHOP[key];
      html += '<div class="shop-item"><span class="ic">' + item.icon + '</span><div class="grow"><b>' +
        item.name + '</b> ×' + save.boosters[key] + '<small>' + item.desc + '</small></div>' +
        '<button class="btn" data-buy="' + key + '"' + (save.coins < item.cost ? ' disabled' : '') + '>🪙 ' + item.cost + '</button></div>';
    });
    html += '<div class="row"><button class="btn alt" id="m-close">Close</button></div>';
    modal(html);
    Array.prototype.forEach.call(document.querySelectorAll('[data-buy]'), function (btn) {
      btn.onclick = function () {
        var r = E.buyBooster(save, btn.getAttribute('data-buy'));
        if (r.ok) { persist(); sfx.coin(); renderWallet(); renderBoosters(); openShop(); }
        else toast('Not enough coins — win levels to earn more!');
      };
    });
    $('m-close').onclick = closeModal;
  }
  $('btn-shop-map').onclick = openShop;
  $('btn-daily').onclick = function () {
    var r = E.claimDaily(save, today());
    if (r.ok) { persist(); sfx.coin(); renderMap();
      toast('🎁 Daily reward: +' + r.coins + ' coins (streak day ' + r.streak + ')'); }
    else toast('Daily reward already claimed — come back tomorrow!');
  };
  $('btn-sound').onclick = function () { save.sound = !save.sound; persist(); renderWallet(); if (save.sound) sfx.coin(); };
  $('btn-continue').onclick = function () { levelIntro(Math.min(save.unlocked, E.LEVELS.length) - 1); };

  /* ---------- game setup ---------- */
  function show(screen) {
    $('screen-map').classList.toggle('hidden', screen !== 'map');
    $('screen-game').classList.toggle('hidden', screen !== 'game');
    window.scrollTo(0, 0);
  }
  function startLevel(li) {
    game = E.createGame(li);
    display = {}; particles = []; floaters = []; ghosts = [];
    selected = -1; armedBooster = null; hintCells = null; busy = false;
    if (save.boosters.bomb > 0 && li > 0) { /* offer via booster bar instead */ }
    show('game'); resize(); syncDisplay(true); renderHud(); renderBoosters();
    var world = E.WORLDS[game.level.world];
    $('tip').textContent = save.tutorialDone ? goalText(game.level)
      : '👆 Swipe or tap two neighbouring candies to swap. Match 3+ of a colour!';
    toast(world.icon + ' ' + world.name + ' — Level ' + game.level.n);
  }
  $('btn-quit').onclick = function () { game = null; show('map'); renderMap(); };
  $('btn-hint').onclick = function () {
    if (!game || busy) return;
    hintCells = E.hint(game.board);
    if (hintCells) { toast('💡 Try the glowing candies'); setTimeout(function () { hintCells = null; }, 2200); }
  };

  function renderBoosters() {
    if (!game) return;
    var defs = [['hammer', '🔨 Hammer'], ['shuffle', '🔀 Shuffle'], ['moves', '➕ Moves'], ['bomb', '🍬 Bomb']];
    $('boosters').innerHTML = defs.map(function (d) {
      return '<button class="booster' + (armedBooster === d[0] ? ' armed' : '') + '" data-booster="' + d[0] + '">' +
        d[1] + ' ×' + save.boosters[d[0]] + '</button>';
    }).join('') + '<button class="booster" id="btn-shop-game">🛒 Shop</button>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-booster]'), function (btn) {
      btn.onclick = function () { useBooster(btn.getAttribute('data-booster')); };
    });
    $('btn-shop-game').onclick = openShop;
  }
  function useBooster(key) {
    if (!game || busy) return;
    if (save.boosters[key] <= 0) { toast('No ' + E.SHOP[key].name + ' left — visit the shop!'); openShop(); return; }
    if (key === 'hammer') { armedBooster = armedBooster === 'hammer' ? null : 'hammer';
      toast(armedBooster ? '🔨 Tap a candy to smash it' : 'Hammer put away'); renderBoosters(); return; }
    save.boosters[key]--; persist();
    if (key === 'shuffle') { E.shuffleBoard(game); syncDisplay(false); toast('🔀 Shuffled!'); sfx.swap(); }
    if (key === 'moves') { E.extraMoves(game, 5); toast('➕ +5 moves'); sfx.coin(); }
    if (key === 'bomb') {
      var spots = [];
      game.board.forEach(function (c, i) { if (E.isCandy(c) && !c.s && !c.jelly && !c.frozen && !c.lock) spots.push(i); });
      if (spots.length) { var at = spots[Math.floor(Math.random() * spots.length)];
        game.board[at] = { id: Date.now() % 100000000, c: -1, s: 'bomb', jelly: 0, frozen: 0, lock: 0 };
        syncDisplay(false); toast('🍬 Colour bomb placed — swap it with a candy!'); sfx.special(); }
    }
    renderHud(); renderBoosters();
  }

  function renderHud() {
    if (!game) return;
    var lv = game.level, world = E.WORLDS[lv.world];
    $('hud-level').textContent = world.icon + ' Level ' + lv.n + (lv.boss ? ' 👑' : '');
    $('hud-goal').textContent = lv.type === 'score' ? '🎯 ' + lv.target.toLocaleString()
      : lv.type === 'jelly' ? '🫧 Jelly left: ' + game.jellyLeft
      : '🍒 Cherries: ' + game.collected + '/' + lv.target;
    var mv = $('hud-moves'); mv.textContent = game.movesLeft;
    mv.className = game.movesLeft <= 5 ? 'low' : '';
    $('hud-score').textContent = game.score.toLocaleString();
    var pct = Math.min(100, game.score / lv.stars[2] * 100);
    $('starfill').style.width = pct + '%';
    [0, 1, 2].forEach(function (i) {
      var mark = $('sm' + (i + 1));
      mark.style.left = (lv.stars[i] / lv.stars[2] * 100) + '%';
      mark.className = 'starmark' + (game.score >= lv.stars[i] ? ' lit' : '');
    });
  }

  /* ---------- canvas rendering ---------- */
  function resize() {
    var wrap = $('board-wrap'), size = wrap.clientWidth || 360;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr; canvas.height = size * dpr;
    cellPx = canvas.width / E.W;
  }
  window.addEventListener('resize', resize);
  function syncDisplay(snap) {
    if (!game) return;
    game.board.forEach(function (cell, i) {
      if (!cell) return;
      var p = E.xy(i);
      if (!display[cell.id] || snap) display[cell.id] = { x: p.x, y: p.y, tx: p.x, ty: p.y };
      else { display[cell.id].tx = p.x; display[cell.id].ty = p.y; }
    });
  }
  function shapePath(shape, r) {
    ctx.beginPath();
    if (shape === 'heart') {
      ctx.moveTo(0, r * .85);
      ctx.bezierCurveTo(-r * 1.25, r * .1, -r * .8, -r * .95, 0, -r * .4);
      ctx.bezierCurveTo(r * .8, -r * .95, r * 1.25, r * .1, 0, r * .85);
    } else if (shape === 'drop') {
      ctx.moveTo(0, -r);
      ctx.bezierCurveTo(r * .95, -r * .1, r * .8, r * .95, 0, r * .95);
      ctx.bezierCurveTo(-r * .8, r * .95, -r * .95, -r * .1, 0, -r);
    } else if (shape === 'lemon') { ctx.ellipse(0, 0, r * 1.02, r * .78, -.5, 0, Math.PI * 2); }
    else if (shape === 'square') {
      var q = r * .86, rad = r * .34;
      ctx.roundRect(-q, -q, q * 2, q * 2, rad);
    } else if (shape === 'hex' || shape === 'star') {
      var points = shape === 'hex' ? 6 : 5;
      for (var i = 0; i < points * (shape === 'star' ? 2 : 1); i++) {
        var ang = -Math.PI / 2 + i * Math.PI / (shape === 'star' ? 5 : 3);
        var rr = shape === 'star' && i % 2 ? r * .55 : r;
        var px = Math.cos(ang) * rr, py = Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else ctx.arc(0, 0, r, 0, Math.PI * 2);
  }
  function drawCandy(cell, cx, cy, r, t) {
    ctx.save(); ctx.translate(cx, cy);
    if (E.isBlocker(cell)) {
      var g0 = ctx.createLinearGradient(-r, -r, r, r);
      g0.addColorStop(0, '#8a5a33'); g0.addColorStop(1, '#4a2c14');
      ctx.fillStyle = g0; ctx.beginPath(); ctx.roundRect(-r * .95, -r * .95, r * 1.9, r * 1.9, r * .3); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = r * .08;
      ctx.beginPath(); ctx.moveTo(-r * .6, -r * .2); ctx.lineTo(-r * .1, r * .25); ctx.lineTo(r * .45, -r * .35); ctx.stroke();
      if (cell.blocker > 1) { ctx.fillStyle = '#ffd98a'; ctx.font = '900 ' + r * .8 + 'px system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(cell.blocker, 0, r * .45); }
      ctx.restore(); return;
    }
    if (E.isIngredient(cell)) {
      ctx.strokeStyle = '#2fae62'; ctx.lineWidth = r * .14;
      ctx.beginPath(); ctx.moveTo(0, -r * .2); ctx.quadraticCurveTo(r * .4, -r, r * .75, -r * .95); ctx.stroke();
      [[-r * .38, r * .35], [r * .4, r * .5]].forEach(function (p) {
        var gg = ctx.createRadialGradient(p[0] - r * .2, p[1] - r * .25, r * .1, p[0], p[1], r * .62);
        gg.addColorStop(0, '#ff8fa3'); gg.addColorStop(.45, '#e0113c'); gg.addColorStop(1, '#8f0a28');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(p[0], p[1], r * .58, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.ellipse(p[0] - r * .2, p[1] - r * .25, r * .16, r * .1, -.6, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore(); return;
    }
    if (cell.s === 'bomb') {
      var gb = ctx.createRadialGradient(-r * .35, -r * .4, r * .15, 0, 0, r * 1.05);
      gb.addColorStop(0, '#6b4a2f'); gb.addColorStop(1, '#241207');
      ctx.fillStyle = gb; ctx.beginPath(); ctx.arc(0, 0, r * .98, 0, Math.PI * 2); ctx.fill();
      var spr = ['#ff5d8f', '#ffd23e', '#2fd67a', '#3e9bff', '#b45cff', '#ff8c2e'];
      for (var i = 0; i < 16; i++) {
        var a = i * 2.399, d = r * (0.25 + (i % 5) * .16);
        ctx.save(); ctx.translate(Math.cos(a) * d, Math.sin(a) * d); ctx.rotate(a + t / 900);
        ctx.fillStyle = spr[i % spr.length];
        ctx.beginPath(); ctx.roundRect(-r * .16, -r * .05, r * .32, r * .1, r * .05); ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath(); ctx.ellipse(-r * .38, -r * .48, r * .3, r * .17, -.7, 0, Math.PI * 2); ctx.fill();
      ctx.restore(); return;
    }
    var pal = PALETTE[cell.c];
    var grad = ctx.createRadialGradient(-r * .35, -r * .45, r * .15, 0, 0, r * 1.15);
    grad.addColorStop(0, pal.light); grad.addColorStop(.5, pal.main); grad.addColorStop(1, pal.dark);
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = r * .25; ctx.shadowOffsetY = r * .12;
    shapePath(pal.shape, r * .92); ctx.fillStyle = grad; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = r * .06; ctx.stroke();
    if (cell.s === 'h' || cell.s === 'v') {
      ctx.save(); shapePath(pal.shape, r * .92); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      [-0.45, 0, 0.45].forEach(function (o) {
        if (cell.s === 'h') ctx.fillRect(-r, o * r - r * .11, r * 2, r * .22);
        else ctx.fillRect(o * r - r * .11, -r, r * .22, r * 2);
      });
      ctx.restore();
    }
    if (cell.s === 'wrap') {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = r * .13;
      ctx.beginPath(); ctx.arc(0, 0, r * .68, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '900 ' + r * .75 + 'px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('✦', 0, r * .04);
    }
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath(); ctx.ellipse(-r * .34, -r * .48, r * .3, r * .16, -.7, 0, Math.PI * 2); ctx.fill();
    if (cell.frozen) {
      ctx.fillStyle = 'rgba(190,230,255,' + (0.35 + cell.frozen * 0.18) + ')';
      ctx.beginPath(); ctx.roundRect(-r * .96, -r * .96, r * 1.92, r * 1.92, r * .3); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = r * .07; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = r * .7 + 'px system-ui'; ctx.textAlign = 'center';
      ctx.textBaseline = 'middle'; ctx.fillText('❄', r * .55, -r * .55);
    }
    if (cell.lock) {
      ctx.strokeStyle = '#2a2a33'; ctx.lineWidth = r * .16;
      ctx.beginPath(); ctx.moveTo(-r * .95, -r * .95); ctx.lineTo(r * .95, r * .95);
      ctx.moveTo(r * .95, -r * .95); ctx.lineTo(-r * .95, r * .95); ctx.stroke();
      ctx.font = r * .85 + 'px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🔒', 0, 0);
    }
    ctx.restore();
  }
  function draw(t) {
    requestAnimationFrame(draw);
    if (!game || $('screen-game').classList.contains('hidden')) return;
    var world = E.WORLDS[game.level.world];
    var bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bg.addColorStop(0, world.sky[0]); bg.addColorStop(1, world.sky[1]);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
    /* checker + jelly */
    for (var y = 0; y < E.H; y++) for (var x = 0; x < E.W; x++) {
      if ((x + y) % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.14)';
        ctx.fillRect(x * cellPx, y * cellPx, cellPx, cellPx); }
      var cell = game.board[E.idx(x, y)];
      if (cell && cell.jelly) {
        ctx.fillStyle = cell.jelly > 1 ? 'rgba(255,93,190,.55)' : 'rgba(255,150,215,.4)';
        ctx.beginPath();
        ctx.roundRect(x * cellPx + cellPx * .06, y * cellPx + cellPx * .06, cellPx * .88, cellPx * .88, cellPx * .22);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
    /* candies (lerp display positions) */
    game.board.forEach(function (cell, i) {
      if (!cell) return;
      var d = display[cell.id];
      if (!d) { var p = E.xy(i); d = display[cell.id] = { x: p.x, y: p.y - 3, tx: p.x, ty: p.y }; }
      d.x += (d.tx - d.x) * 0.32; d.y += (d.ty - d.y) * 0.32;
      var wobble = selected === i ? Math.sin(t / 90) * cellPx * 0.035 : 0;
      var cx = (d.x + .5) * cellPx, cy = (d.y + .5) * cellPx + wobble;
      if (selected === i || (hintCells && hintCells.indexOf(i) >= 0)) {
        ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(cx, cy, cellPx * .47 + Math.sin(t / 120) * 2, 0, Math.PI * 2); ctx.stroke();
      }
      drawCandy(cell, cx, cy, cellPx * .42, t);
    });
    /* ghosts + particles + floaters */
    ghosts = ghosts.filter(function (g) { return t - g.born < 260; });
    ghosts.forEach(function (g) {
      var k = 1 - (t - g.born) / 260;
      ctx.globalAlpha = k; drawCandy(g.cell, (g.x + .5) * cellPx, (g.y + .5) * cellPx, cellPx * .42 * (1.25 - k * .25), t);
      ctx.globalAlpha = 1;
    });
    particles = particles.filter(function (p) { return t - p.born < p.life; });
    particles.forEach(function (p) {
      var age = (t - p.born) / 1000;
      ctx.globalAlpha = Math.max(0, 1 - (t - p.born) / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x + p.vx * age, p.y + p.vy * age + 320 * age * age, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    });
    floaters = floaters.filter(function (f) { return t - f.born < 900; });
    floaters.forEach(function (f) {
      var k = (t - f.born) / 900;
      ctx.globalAlpha = 1 - k; ctx.fillStyle = '#fff';
      ctx.font = '1000 ' + cellPx * .42 + 'px system-ui'; ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x, f.y - k * cellPx * 1.1);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    });
  }
  requestAnimationFrame(draw);

  function burst(at, color) {
    var p = E.xy(at), cx = (p.x + .5) * cellPx, cy = (p.y + .5) * cellPx;
    for (var i = 0; i < 14; i++) {
      var a = Math.random() * Math.PI * 2, sp = cellPx * (1 + Math.random() * 2.6);
      particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - cellPx,
        r: 3 + Math.random() * cellPx * .07, color: color, born: performance.now(), life: 550 + Math.random() * 350 });
    }
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  async function resolveAll() {
    var guard = 0;
    while (guard++ < 80) {
      var step = E.resolveStep(game);
      step.cleared.forEach(function (c) {
        var p = E.xy(c.at);
        ghosts.push({ cell: { c: c.c, s: c.s, jelly: 0, frozen: 0, lock: 0 }, x: p.x, y: p.y, born: performance.now() });
        burst(c.at, c.c >= 0 ? PALETTE[c.c].main : '#ffd98a');
        delete display[c.id];
      });
      step.events.forEach(function (e) {
        if (e.type === 'special') { sfx.special(); burst(e.at, '#ffffff'); }
        if (e.type === 'ingredient') { sfx.coin(); toast('🍒 Cherry collected! ' + e.collected + '/' + game.level.target); }
        if (e.type === 'blocker-gone') burst(e.at, '#8a5a33');
        if (e.type === 'shuffle') toast('🔀 No moves left — board shuffled free!');
      });
      if (step.cleared.length) {
        sfx.pop(step.combo);
        if (step.combo >= 2) {
          var pop = $('combo-pop');
          pop.textContent = ['Sweet!', 'Tasty!', 'Divine!', 'Sugar Crush!'][Math.min(3, step.combo - 2)] + ' ×' + step.combo;
          pop.classList.remove('hidden');
          pop.style.animation = 'none'; void pop.offsetWidth; pop.style.animation = '';
          setTimeout(function () { pop.classList.add('hidden'); }, 700);
        }
        var mid = step.cleared[Math.floor(step.cleared.length / 2)], mp = E.xy(mid.at);
        floaters.push({ text: '+' + step.gain, x: (mp.x + .5) * cellPx, y: (mp.y + .5) * cellPx, born: performance.now() });
      }
      syncDisplay(false); renderHud();
      if (step.done) break;
      await wait(step.cleared.length ? 300 : 160);
    }
    renderHud();
    if (game.status === 'won') onWin();
    else if (game.status === 'lost') onLose();
  }
  function passport(score, medal) {
    try {
      if (window.ArcadePassport) window.ArcadePassport.submitResult(
        { game: 'candy-kingdom', score: score, medal: medal, completed: true });
    } catch (e) {}
  }
  function onWin() {
    sfx.win();
    var r = E.completeLevel(save, game.levelIndex, game.score);
    persist(); renderWallet();
    passport(game.score, r.stars === 3 ? 'gold' : r.stars === 2 ? 'silver' : 'bronze');
    var next = game.levelIndex + 1;
    var worldDone = game.level.boss;
    modal('<h2>' + (worldDone ? '👑 World Complete!' : '🎉 Level Complete!') + '</h2>' +
      '<div class="big-stars">' + '★'.repeat(r.stars) + '<span class="off">' + '★'.repeat(3 - r.stars) + '</span></div>' +
      '<p>Score <b>' + game.score.toLocaleString() + '</b> · +' + r.coins + ' 🪙</p>' +
      (worldDone && next < E.LEVELS.length
        ? '<p>' + E.WORLDS[E.LEVELS[next].world].icon + ' Next world: <b>' + E.WORLDS[E.LEVELS[next].world].name + '</b><br>' +
          E.WORLDS[E.LEVELS[next].world].story + '</p>' : '') +
      (next >= E.LEVELS.length ? '<p>🏰 You freed the Sugarfall and saved the kingdom, G!</p>' : '') +
      '<div class="row">' + (next < E.LEVELS.length ? '<button class="btn big" id="m-next">▶ Level ' + (next + 1) + '</button>' : '') +
      '<button class="btn alt" id="m-map">Map</button></div>');
    if (next < E.LEVELS.length) $('m-next').onclick = function () { closeModal(); startLevel(next); };
    $('m-map').onclick = function () { closeModal(); game = null; show('map'); renderMap(); };
  }
  function onLose() {
    sfx.lose();
    passport(game.score, null);
    modal('<h2>💔 Out of moves</h2><p>' + goalText(game.level) + '</p>' +
      '<p>Score <b>' + game.score.toLocaleString() + '</b>. So close — try again, or use a booster!</p>' +
      '<div class="row"><button class="btn big" id="m-retry">↻ Retry</button>' +
      (save.boosters.moves > 0 ? '<button class="btn" id="m-moves">➕ Use +5 moves</button>' : '') +
      '<button class="btn alt" id="m-map">Map</button></div>');
    $('m-retry').onclick = function () { closeModal(); startLevel(game.levelIndex); };
    var mv = $('m-moves');
    if (mv) mv.onclick = function () {
      save.boosters.moves--; persist(); E.extraMoves(game, 5);
      closeModal(); renderHud(); renderBoosters(); toast('➕ +5 moves — you can do it!');
    };
    $('m-map').onclick = function () { closeModal(); game = null; show('map'); renderMap(); };
  }

  /* ---------- input ---------- */
  function cellFromEvent(e) {
    var rect = canvas.getBoundingClientRect();
    var x = Math.floor((e.clientX - rect.left) / rect.width * E.W);
    var y = Math.floor((e.clientY - rect.top) / rect.height * E.H);
    if (x < 0 || x >= E.W || y < 0 || y >= E.H) return -1;
    return E.idx(x, y);
  }
  var dragStart = null;
  canvas.addEventListener('pointerdown', function (e) {
    if (!game || busy) return;
    var at = cellFromEvent(e); if (at < 0) return;
    dragStart = { at: at, x: e.clientX, y: e.clientY };
    if (armedBooster === 'hammer') { doHammer(at); dragStart = null; return; }
    if (selected >= 0 && selected !== at) {
      var a = selected; selected = -1; attemptSwap(a, at); dragStart = null; return;
    }
    selected = at; sfx.swap();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!dragStart || !game || busy) return;
    var dx = e.clientX - dragStart.x, dy = e.clientY - dragStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    var p = E.xy(dragStart.at);
    var nx = p.x + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0);
    var ny = p.y + (Math.abs(dy) >= Math.abs(dx) ? Math.sign(dy) : 0);
    var from = dragStart.at; dragStart = null; selected = -1;
    if (nx >= 0 && nx < E.W && ny >= 0 && ny < E.H) attemptSwap(from, E.idx(nx, ny));
  });
  canvas.addEventListener('pointerup', function () { dragStart = null; });

  async function doHammer(at) {
    busy = true; armedBooster = null;
    var r = E.hammer(game, at);
    if (r.ok) {
      save.boosters.hammer--; persist(); sfx.boom(); burst(at, '#ffd98a');
      renderBoosters(); await resolveAll();
    } else toast('🔨 Cannot smash that');
    busy = false; renderBoosters();
  }
  async function attemptSwap(a, b) {
    if (busy || !game) return;
    busy = true; hintCells = null;
    var A = game.board[a], B = game.board[b];
    var pa = E.xy(a), pb = E.xy(b);
    if (A && display[A.id]) { display[A.id].tx = pb.x; display[A.id].ty = pb.y; }
    if (B && display[B.id]) { display[B.id].tx = pa.x; display[B.id].ty = pa.y; }
    sfx.swap();
    await wait(170);
    var r = E.trySwap(game, a, b);
    if (!r.ok) {
      sfx.bad();
      if (r.reason === 'frozen') toast('❄️ Frozen! Match beside it to thaw');
      if (r.reason === 'locked') toast('🔒 Locked! Match beside it to break the lock');
      syncDisplay(false); await wait(170); busy = false; return;
    }
    if (!save.tutorialDone) { save.tutorialDone = true; persist(); $('tip').textContent = goalText(game.level); }
    if (r.bomb) sfx.boom();
    syncDisplay(false); renderHud();
    await resolveAll();
    busy = false;
  }

  /* ---------- boot ---------- */
  renderMap(); show('map');
  if (save.lastDaily !== today()) setTimeout(function () { toast('🎁 Daily reward waiting on the map!'); }, 800);

window.__saveNow=function(){try{persist()}catch(e){}};/*save-guard*/
})();
