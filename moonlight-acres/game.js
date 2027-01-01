/* Moonlight Acres — canvas world (moonlight-acres-1) */
(function () {
  'use strict';
  var E = window.MoonlightAcres;
  var SAVE = 'moonlight-acres-save-v1', BACKUP = SAVE + '-backup';
  var canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  var TILE = 34, W = 76, H = 56;
  var state = load() || E.newGame();
  var keys = {}, joy = { x: 0, y: 0 }, soundOn = true, audio = null;
  var facing = 1, walkPhase = 0, lastSave = 0, particles = [];

  // world anchors (tile coords)
  var PLOT_X = 4, PLOT_Y = 15; // 8x6
  var HOUSE = { x: 7, y: 6, w: 6, h: 5, label: '🏠 Your House' };
  var BARN = { x: 18, y: 6, w: 7, h: 5, label: '🐄 Barn' };
  var MARKET = { x: 53, y: 7, w: 7, h: 5, label: '🛒 Market' };
  var SQUARE = { x: 56, y: 18, label: '🎪 Festival Square' };
  var DOCK = { x: 50, y: 40, label: '🎣 Lake Dock' };
  var npcPos = {
    mabel: { x: 55, y: 13 }, finn: { x: 49, y: 38 }, rosa: { x: 64, y: 12 },
    bram: { x: 46, y: 18 }, luna: { x: 20, y: 38 }, pip: { x: 60, y: 21 }
  };
  var trees = [], forageSpots = [];
  (function () {
    var seed = 1234567;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
    for (var i = 0; i < 90; i++) trees.push({ x: 2 + rnd() * 32, y: 32 + rnd() * 21, s: 0.8 + rnd() * 0.7 });
    for (var j = 0; j < 14; j++) forageSpots.push({ x: 3 + rnd() * 30, y: 33 + rnd() * 19 });
    for (var k = 0; k < 26; k++) trees.push({ x: 38 + rnd() * 34, y: 2 + rnd() * 24, s: 0.7 + rnd() * 0.6 });
  })();

  function load() {
    try {
      var s = E.deserialize(localStorage.getItem(SAVE));
      if (s) return s;
      return E.deserialize(localStorage.getItem(BACKUP));
    } catch (e) { return null; }
  }
  function save() {
    try {
      var prev = localStorage.getItem(SAVE);
      if (prev && E.deserialize(prev)) localStorage.setItem(BACKUP, prev);
      localStorage.setItem(SAVE, E.serialize(state));
    } catch (e) {}
  }
  function beep(freq, dur, type) {
    if (!soundOn) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (dur || 0.15));
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + (dur || 0.15));
    } catch (e) {}
  }
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg; el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2600);
  }
  function act(result, freq) {
    toast(result.msg);
    beep(result.ok ? (freq || 660) : 180, 0.16, result.ok ? 'sine' : 'square');
    if (result.ok) {
      burst(state.x, state.y);
      var claimed = E.claimQuests(state);
      claimed.forEach(function (q) {
        toast('📜 Quest done: ' + q.text + ' (+' + q.reward + ' coins)');
        beep(880, 0.25); setTimeout(function () { beep(1174, 0.3); }, 140);
        passport(state.questsDone.length >= 12 ? 'gold' : state.questsDone.length >= 6 ? 'silver' : 'bronze');
      });
      save(); renderHud();
    }
    return result;
  }
  function passport(medal) {
    try {
      if (window.ArcadePassport) window.ArcadePassport.submitResult({
        game: 'moonlight-acres', score: state.stats.earned, medal: medal,
        completed: state.questsDone.length >= 1
      });
    } catch (e) {}
  }
  function burst(tx, ty) {
    for (var i = 0; i < 12; i++) particles.push({
      x: tx, y: ty, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 3 - 1,
      life: 0.7, c: ['#ffd98a', '#7ee787', '#ff8fab'][i % 3]
    });
  }
  function areaOf(x, y) {
    if (x >= 40 && y < 29) return '🏘️ Village';
    if (y >= 30 && x >= 40) return '🌊 Moon Lake';
    if (y >= 30) return '🌲 Pine Forest';
    return '🏡 Farm';
  }
  function renderHud() {
    var season = E.seasonOf(state.day);
    document.getElementById('coins').textContent = state.coins;
    document.getElementById('hud-day').textContent = '📅 Day ' + state.day + ' (' + E.dayOfSeason(state.day) + '/' + E.DAYS_PER_SEASON + ')';
    document.getElementById('hud-season').textContent = ['🌱', '☀️', '🍂', '❄️'][season] + ' ' + E.SEASONS[season] +
      (E.isFestivalDay(state.day) ? ' 🎪 Festival today!' : '');
    document.getElementById('hud-weather').textContent =
      { sunny: '☀️ Sunny', cloudy: '☁️ Cloudy', rain: '🌧️ Rain', snow: '🌨️ Snow' }[E.weatherOf(state.day)];
    var hh = Math.floor(state.minute / 60), mm = Math.floor(state.minute % 60);
    document.getElementById('hud-clock').textContent = '🕐 ' + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
    document.getElementById('hud-area').textContent = areaOf(state.x, state.y);
    document.getElementById('energy-fill').style.width =
      Math.max(0, Math.min(100, state.energy / E.maxEnergy(state) * 100)) + '%';
  }

  function nearest() {
    var x = state.x, y = state.y, best = null;
    function consider(d, obj) { if (d < 2.6 && (!best || d < best.d)) { obj.d = d; best = obj; } }
    // plots
    var px = Math.floor(x) - PLOT_X, py = Math.floor(y) - PLOT_Y;
    if (px >= 0 && px < 8 && py >= 0 && py < 6) {
      var i = py * 8 + px, p = state.plots[i];
      var label = !p.tilled ? '⛏️ Till soil' : !p.crop ? '🌱 Plant seeds' :
        E.isRipe(p) ? '🧺 Harvest ' + E.CROPS[p.crop].name :
        p.watered ? '🌿 ' + E.CROPS[p.crop].name + ' growing…' : '💧 Water ' + E.CROPS[p.crop].name;
      consider(0.5, { kind: 'plot', i: i, label: label });
    }
    function dist(o) { return Math.hypot(x - (o.x + (o.w || 0) / 2), y - (o.y + (o.h || 0) / 2)); }
    consider(dist(HOUSE), { kind: 'house', label: '😴 Sleep (next day)' });
    consider(dist(BARN), { kind: 'barn', label: '🐄 Animals: feed / collect / buy' });
    consider(dist(MARKET), { kind: 'market', label: '🛒 Market: buy seeds, sell goods' });
    consider(Math.hypot(x - SQUARE.x, y - SQUARE.y), { kind: 'festival', label: E.isFestivalDay(state.day) ? '🎪 Join the festival!' : '🎪 Festival Square (day ' + E.DAYS_PER_SEASON + ')' });
    consider(Math.hypot(x - DOCK.x, y - DOCK.y), { kind: 'fish', label: '🎣 Fish the lake' });
    E.NPCS.forEach(function (n) {
      var pos = npcPos[n.id];
      consider(Math.hypot(x - pos.x, y - pos.y), { kind: 'npc', npc: n, label: n.icon + ' Talk to ' + n.name });
    });
    trees.forEach(function (t) {
      if (t.y > 30) consider(Math.hypot(x - t.x, y - t.y), { kind: 'chop', label: '🪓 Chop wood (' + state.treesLeft + ' today)' });
    });
    forageSpots.forEach(function (f) {
      consider(Math.hypot(x - f.x, y - f.y), { kind: 'forage', label: '🍄 Forage (' + state.forageLeft + ' today)' });
    });
    return best;
  }

  function interact() {
    var n = nearest();
    if (!n) { toast('Walk to soil, animals, villagers, trees or the lake'); return; }
    if (n.kind === 'plot') {
      var p = state.plots[n.i];
      if (!p.tilled) act(E.till(state, n.i), 320);
      else if (!p.crop) seedPicker(n.i);
      else if (E.isRipe(p)) act(E.harvest(state, n.i), 784);
      else if (!p.watered) act(E.water(state, n.i), 523);
      else toast(E.CROPS[p.crop].name + ': day ' + p.growth + '/' + E.CROPS[p.crop].days + ' — sleep to grow');
    } else if (n.kind === 'house') sleepNow();
    else if (n.kind === 'barn') barnModal();
    else if (n.kind === 'market') shopModal();
    else if (n.kind === 'festival') { var r = act(E.attendFestival(state), 988); if (r.ok) passport('silver'); }
    else if (n.kind === 'fish') act(E.fish(state), 587);
    else if (n.kind === 'chop') act(E.chop(state), 240);
    else if (n.kind === 'forage') act(E.forage(state), 698);
    else if (n.kind === 'npc') npcModal(n.npc);
    renderHud();
  }
  function sleepNow() {
    var r = E.sleep(state);
    save(); renderHud(); beep(392, 0.4);
    var msg = '🌅 Day ' + r.day + ' — ' + E.SEASONS[E.seasonOf(state.day)] + ', ' + r.weather + '. ' +
      r.grown + ' crops grew' + (r.withered ? ', ' + r.withered + ' withered (out of season)' : '') +
      (r.products ? ', ' + r.products + ' animal products ready' : '') + '. Energy restored!';
    if (E.isFestivalDay(state.day)) msg += ' 🎪 Festival today at the village square!';
    toast(msg);
  }

  // ---------- modals ----------
  var modalBack = document.getElementById('modal-back'), modal = document.getElementById('modal');
  function openModal(html) { modal.innerHTML = html + '<button class="btn alt close" id="modal-close">Close</button>'; modalBack.classList.remove('hidden'); document.getElementById('modal-close').onclick = closeModal; }
  function closeModal() { modalBack.classList.add('hidden'); renderHud(); }
  modalBack.addEventListener('click', function (e) { if (e.target === modalBack) closeModal(); });
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function seedPicker(plot) {
    var season = E.seasonOf(state.day);
    var rows = Object.keys(E.CROPS).map(function (id) {
      var c = E.CROPS[id], have = state.seeds[id] || 0, inSeason = c.seasons.indexOf(season) >= 0;
      return '<div class="row"><div style="font-size:26px">' + c.icon + '</div><div class="grow"><strong>' + c.name + '</strong>' +
        '<small>' + c.days + ' days · sells ~' + E.sellPrice(state, id, 0) + 'c · seed ' + c.seed + 'c · you have ' + have +
        (inSeason ? '' : ' · ❌ not in ' + E.SEASONS[season]) + '</small></div>' +
        '<button class="btn" data-plant="' + id + '"' + (have && inSeason ? '' : ' disabled') + '>Plant</button></div>';
    }).join('');
    openModal('<h2>🌱 Choose seeds</h2><p>Water daily (rain & sprinklers help). Quality rises with watering. Buy more at the village market.</p>' + rows);
    modal.querySelectorAll('[data-plant]').forEach(function (b) {
      b.onclick = function () { closeModal(); act(E.plant(state, plot, b.getAttribute('data-plant')), 587); };
    });
  }
  function bagModal() {
    var items = Object.keys(state.inventory).filter(function (k) { return state.inventory[k] > 0; });
    var rows = items.length ? items.map(function (id) {
      var info = E.CROPS[id] || E.ITEMS[id] || E.RECIPES[id] || { name: id, icon: '📦' };
      return '<div class="row"><div style="font-size:26px">' + info.icon + '</div><div class="grow"><strong>' + info.name + ' ×' + state.inventory[id] + '</strong>' +
        '<small>sells ~' + E.sellPrice(state, id, 0) + 'c each at market</small></div>' +
        (E.RECIPES[id] ? '<button class="btn" data-eat="' + id + '">Eat +' + E.RECIPES[id].energy + '⚡</button>' : '') + '</div>';
    }).join('') : '<p>Empty bag. Harvest, forage, fish and collect from animals.</p>';
    var seeds = Object.keys(state.seeds).map(function (id) { return E.CROPS[id].icon + ' ' + E.CROPS[id].name + ' ×' + state.seeds[id]; }).join(' · ') || 'none';
    openModal('<h2>🎒 Bag</h2><p>Seeds: ' + esc(seeds) + '</p>' + rows);
    modal.querySelectorAll('[data-eat]').forEach(function (b) {
      b.onclick = function () { act(E.eat(state, b.getAttribute('data-eat'))); bagModal(); };
    });
  }
  function shopModal() {
    var season = E.seasonOf(state.day);
    var seedRows = Object.keys(E.CROPS).map(function (id) {
      var c = E.CROPS[id];
      return '<div class="row"><div style="font-size:24px">' + c.icon + '</div><div class="grow"><strong>' + c.name + ' seeds</strong>' +
        '<small>' + c.seed + 'c · ' + c.days + 'd · ' + c.seasons.map(function (s) { return E.SEASONS[s]; }).join('/') +
        (c.seasons.indexOf(season) >= 0 ? ' · ✅ in season' : '') + ' · have ' + (state.seeds[id] || 0) + '</small></div>' +
        '<button class="btn" data-seed="' + id + '">Buy</button></div>';
    }).join('');
    var sellRows = Object.keys(state.inventory).filter(function (k) { return state.inventory[k] > 0; }).map(function (id) {
      var info = E.CROPS[id] || E.ITEMS[id] || E.RECIPES[id] || { name: id, icon: '📦' };
      return '<div class="row"><div style="font-size:24px">' + info.icon + '</div><div class="grow"><strong>' + info.name + ' ×' + state.inventory[id] + '</strong>' +
        '<small>today ~' + E.sellPrice(state, id, 0) + 'c each (prices move daily)</small></div>' +
        '<button class="btn" data-sell="' + id + '">Sell 1</button><button class="btn alt" data-sellall="' + id + '">All</button></div>';
    }).join('') || '<p>Nothing to sell yet.</p>';
    openModal('<h2>🛒 Village Market</h2><p>🪙 ' + state.coins + ' coins · ' + E.SEASONS[season] + '</p>' +
      '<div class="row"><div class="grow"><strong>🌾 Hay ×5</strong><small>animal feed · 25c</small></div><button class="btn" id="buy-hay">Buy</button></div>' +
      '<h2 style="margin-top:14px">Sell</h2>' + sellRows + '<h2 style="margin-top:14px">Seeds</h2>' + seedRows);
    document.getElementById('buy-hay').onclick = function () { act(E.buyHay(state, 5)); shopModal(); };
    modal.querySelectorAll('[data-seed]').forEach(function (b) { b.onclick = function () { act(E.buySeed(state, b.getAttribute('data-seed'), 1)); shopModal(); }; });
    modal.querySelectorAll('[data-sell]').forEach(function (b) { b.onclick = function () { act(E.sell(state, b.getAttribute('data-sell'), 1), 988); shopModal(); }; });
    modal.querySelectorAll('[data-sellall]').forEach(function (b) { b.onclick = function () { act(E.sell(state, b.getAttribute('data-sellall'), 999), 988); shopModal(); }; });
  }
  function barnModal() {
    var list = state.animals.map(function (a) {
      var info = E.ANIMALS[a.type];
      return '<div class="row"><div style="font-size:26px">' + info.icon + '</div><div class="grow"><strong>' + info.name + '</strong>' +
        '<small>' + (a.ready ? '🎁 ' + E.ITEMS[info.product].name + ' ready!' : a.fed ? 'fed, producing…' : 'hungry — feed hay/wheat') + '</small></div></div>';
    }).join('');
    var buy = Object.keys(E.ANIMALS).map(function (id) {
      var a = E.ANIMALS[id];
      return '<div class="row"><div style="font-size:26px">' + a.icon + '</div><div class="grow"><strong>' + a.name + '</strong>' +
        '<small>' + a.price + 'c · ' + E.ITEMS[a.product].name + ' every ' + a.every + 'd</small></div>' +
        '<button class="btn" data-animal="' + id + '">Buy</button></div>';
    }).join('');
    openModal('<h2>🐄 Barn (' + state.animals.length + '/' + (4 + state.upgrades.barn * 4) + ')</h2>' + list +
      '<div class="row"><button class="btn grow" id="feed">🌾 Feed all</button><button class="btn grow" id="collect">🧺 Collect products</button></div>' + buy);
    document.getElementById('feed').onclick = function () { act(E.feedAnimals(state)); barnModal(); };
    document.getElementById('collect').onclick = function () { act(E.collectAnimals(state), 784); barnModal(); };
    modal.querySelectorAll('[data-animal]').forEach(function (b) { b.onclick = function () { act(E.buyAnimal(state, b.getAttribute('data-animal'))); barnModal(); }; });
  }
  function cookModal() {
    var rows = Object.keys(E.RECIPES).map(function (id) {
      var r = E.RECIPES[id];
      var needs = Object.keys(r.needs).map(function (k) {
        var info = E.CROPS[k] || E.ITEMS[k];
        return info.icon + ' ' + info.name + ' ' + (state.inventory[k] || 0) + '/' + r.needs[k];
      }).join(' · ');
      var can = Object.keys(r.needs).every(function (k) { return (state.inventory[k] || 0) >= r.needs[k]; });
      return '<div class="row"><div style="font-size:26px">' + r.icon + '</div><div class="grow"><strong>' + r.name + '</strong>' +
        '<small>' + needs + ' · sells ~' + E.sellPrice(state, id, 0) + 'c · eat +' + r.energy + '⚡</small></div>' +
        '<button class="btn" data-cook="' + id + '"' + (can ? '' : ' disabled') + '>Cook</button></div>';
    }).join('');
    openModal('<h2>🍳 Farmhouse Kitchen</h2><p>Cooked dishes sell for more and restore energy.</p>' + rows);
    modal.querySelectorAll('[data-cook]').forEach(function (b) { b.onclick = function () { act(E.cook(state, b.getAttribute('data-cook')), 698); cookModal(); }; });
  }
  function buildModal() {
    var rows = Object.keys(E.UPGRADES).map(function (kind) {
      var lvl = state.upgrades[kind], list = E.UPGRADES[kind];
      var next = list[lvl];
      return '<div class="row"><div class="grow"><strong>' + kind[0].toUpperCase() + kind.slice(1) + ' Lv' + lvl + '</strong>' +
        '<small>' + (next ? next.name + ' · ' + next.cost + 'c' + (next.wood ? ' + ' + next.wood + ' wood' : '') + (next.stone ? ' + ' + next.stone + ' stone' : '') : 'Max level ⭐') + '</small></div>' +
        (next ? '<button class="btn" data-up="' + kind + '">Build</button>' : '') + '</div>';
    }).join('');
    openModal('<h2>🔨 Build & Upgrade</h2><p>Wood from forest trees, stone drops while chopping. 🪙 ' + state.coins + '</p>' + rows);
    modal.querySelectorAll('[data-up]').forEach(function (b) { b.onclick = function () { act(E.upgrade(state, b.getAttribute('data-up')), 440); buildModal(); }; });
  }
  function questsModal() {
    var rows = E.QUESTS.map(function (q) {
      var done = state.questsDone.indexOf(q.id) >= 0;
      var npc = E.NPCS.filter(function (n) { return n.id === q.npc; })[0];
      return '<div class="row"><div style="font-size:24px">' + (done ? '✅' : npc.icon) + '</div><div class="grow"><strong>' + esc(q.text) + '</strong>' +
        '<small>' + npc.name + ' · reward ' + q.reward + 'c' + (done ? ' · done' : '') + '</small></div></div>';
    }).join('');
    openModal('<h2>📜 Village Restoration (' + state.questsDone.length + '/' + E.QUESTS.length + ')</h2>' + rows);
  }
  function npcModal(npc) {
    var h = E.hearts(state, npc.id);
    var giftItems = Object.keys(state.inventory).filter(function (k) { return state.inventory[k] > 0; });
    var gifts = giftItems.map(function (id) {
      var info = E.CROPS[id] || E.ITEMS[id] || E.RECIPES[id] || { name: id, icon: '📦' };
      return '<button class="btn alt" data-gift="' + id + '">' + info.icon + ' ' + info.name + '</button>';
    }).join(' ') || '<p>No gifts in bag.</p>';
    openModal('<h2>' + npc.icon + ' ' + npc.name + ' · ' + npc.role + '</h2>' +
      '<p class="hearts">' + '❤️'.repeat(h) + '🤍'.repeat(10 - h) + '</p>' +
      '<p>' + npc.name + ' loves ' + ((E.CROPS[npc.likes] || E.ITEMS[npc.likes] || {}).name || npc.likes) + '. One gift per day.</p>' +
      '<div class="row"><button class="btn grow" id="talk">💬 Talk</button></div><p>🎁 Give:</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' + gifts + '</div>');
    document.getElementById('talk').onclick = function () { act(E.talk(state, npc.id), 587); npcModal(npc); };
    modal.querySelectorAll('[data-gift]').forEach(function (b) {
      b.onclick = function () { act(E.gift(state, npc.id, b.getAttribute('data-gift')), 988); npcModal(npc); };
    });
  }
  function helpModal() {
    openModal('<h2>🌙 Moonlight Acres</h2><p>You inherited a run-down farm. Restore it and the village across four seasons.</p>' +
      '<p style="margin-top:8px">🌱 <strong>Farm</strong> (west): till → plant in-season seeds → water daily → harvest → sell at market.<br>' +
      '🐄 <strong>Barn</strong>: feed animals hay, collect eggs/milk/wool/honey.<br>' +
      '🏘️ <strong>Village</strong> (east): market, villagers (talk/gift for hearts), festival square on day ' + E.DAYS_PER_SEASON + ' of each season.<br>' +
      '🌲 <strong>Forest</strong> (south-west): chop wood/stone, forage berries & mushrooms.<br>' +
      '🌊 <strong>Lake</strong> (south-east): fish from the dock.<br>' +
      '🍳 Cook dishes to sell for more or eat for energy. 😴 Sleep at home to grow crops and restore energy. Rain waters for you; out-of-season crops wither when the season turns.</p>' +
      '<p style="margin-top:8px">Progress saves automatically on this device. Works fully offline.</p>');
  }

  document.querySelectorAll('#actions button').forEach(function (b) {
    b.onclick = function () {
      var a = b.getAttribute('data-act');
      if (a === 'bag') bagModal(); else if (a === 'shop') shopModal();
      else if (a === 'quests') questsModal(); else if (a === 'cook') cookModal();
      else if (a === 'build') buildModal(); else if (a === 'help') helpModal();
      else if (a === 'sound') { soundOn = !soundOn; b.textContent = soundOn ? '🔊' : '🔇'; }
    };
  });
  document.getElementById('btn-interact').addEventListener('click', interact);
  window.addEventListener('keydown', function (e) {
    keys[e.key.toLowerCase()] = true;
    if (e.key === ' ' || e.key.toLowerCase() === 'e') { e.preventDefault(); interact(); }
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });

  // joystick
  var joyEl = document.getElementById('joy'), knob = document.getElementById('joy-knob'), joyId = null;
  function joyMove(e) {
    var r = joyEl.getBoundingClientRect();
    var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    var m = Math.hypot(dx, dy), max = 36;
    if (m > max) { dx *= max / m; dy *= max / m; }
    knob.style.left = (32 + dx) + 'px'; knob.style.top = (32 + dy) + 'px';
    joy.x = dx / max; joy.y = dy / max;
  }
  joyEl.addEventListener('pointerdown', function (e) { joyId = e.pointerId; joyEl.setPointerCapture(joyId); joyMove(e); });
  joyEl.addEventListener('pointermove', function (e) { if (e.pointerId === joyId) joyMove(e); });
  function joyEnd() { joyId = null; joy.x = joy.y = 0; knob.style.left = '32px'; knob.style.top = '32px'; }
  joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);

  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  }
  window.addEventListener('resize', resize); resize();

  function drawBuilding(camX, camY, b, roof, wall) {
    var x = b.x * TILE - camX, y = b.y * TILE - camY, w = b.w * TILE, h = b.h * TILE;
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x + 4, y + h - 6, w, 10);
    ctx.fillStyle = wall; ctx.fillRect(x, y + h * 0.35, w, h * 0.65);
    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.moveTo(x - 8, y + h * 0.38); ctx.lineTo(x + w / 2, y - 14); ctx.lineTo(x + w + 8, y + h * 0.38); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(x + w / 2 - 11, y + h - 42, 22, 42);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(x + 14, y + h * 0.5, 20, 18); ctx.fillRect(x + w - 34, y + h * 0.5, 20, 18);
    ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(5,8,20,.75)';
    var tw = ctx.measureText(b.label).width + 16;
    ctx.fillRect(x + w / 2 - tw / 2, y - 38, tw, 20);
    ctx.fillStyle = '#ffd98a'; ctx.fillText(b.label, x + w / 2, y - 24);
  }
  function draw(now) {
    var vw = canvas.width, vh = canvas.height;
    var scale = vw / (14 * TILE); // ~14 tiles across
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    var viewW = vw / scale, viewH = vh / scale;
    var camX = Math.max(0, Math.min(W * TILE - viewW, state.x * TILE - viewW / 2));
    var camY = Math.max(0, Math.min(H * TILE - viewH, state.y * TILE - viewH / 2));
    var season = E.seasonOf(state.day);
    var grass = ['#7cb45e', '#69a84f', '#b08a4a', '#dfe8ee'][season];
    var forest = ['#4e7d46', '#41703c', '#7d6438', '#c3d2da'][season];
    ctx.fillStyle = grass; ctx.fillRect(0, 0, viewW, viewH);
    // zones
    ctx.fillStyle = forest; ctx.fillRect(-camX, 30 * TILE - camY, 38 * TILE, 26 * TILE);
    ctx.fillStyle = '#cbb98a'; ctx.fillRect(40 * TILE - camX, -camY, 36 * TILE, 29 * TILE); // village
    ctx.fillStyle = '#8a6f4d'; ctx.fillRect(38 * TILE - camX, -camY, 2.2 * TILE, H * TILE); // road
    ctx.fillRect(-camX, 28 * TILE - camY, W * TILE, 2 * TILE);
    // lake
    ctx.fillStyle = '#3d7ea6';
    ctx.beginPath(); ctx.ellipse(60 * TILE - camX, 43 * TILE - camY, 13 * TILE, 9 * TILE, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    for (var i = 0; i < 8; i++) {
      var lx = (50 + i * 2.6) * TILE - camX + Math.sin(now / 700 + i) * 6;
      ctx.fillRect(lx, (38 + (i % 5) * 2.4) * TILE - camY, 26, 3);
    }
    // dock
    ctx.fillStyle = '#8a6f4d'; ctx.fillRect(47 * TILE - camX, 39.6 * TILE - camY, 4 * TILE, 14);
    // festival square
    ctx.fillStyle = '#d9c49a'; ctx.beginPath();
    ctx.arc(SQUARE.x * TILE - camX, SQUARE.y * TILE - camY, 2.6 * TILE, 0, Math.PI * 2); ctx.fill();
    ctx.font = '26px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('🎪', SQUARE.x * TILE - camX, SQUARE.y * TILE - camY + 8);
    if (E.isFestivalDay(state.day)) {
      ctx.font = '20px system-ui';
      for (var f = 0; f < 8; f++) ctx.fillText(['🎈', '🏮', '🎉'][f % 3],
        (SQUARE.x + Math.cos(f / 8 * Math.PI * 2) * 2.4) * TILE - camX,
        (SQUARE.y + Math.sin(f / 8 * Math.PI * 2) * 2.4) * TILE - camY);
    }
    // plots
    for (var py = 0; py < 6; py++) for (var px = 0; px < 8; px++) {
      var p = state.plots[py * 8 + px];
      var x = (PLOT_X + px) * TILE - camX, y = (PLOT_Y + py) * TILE - camY;
      ctx.fillStyle = p.tilled ? (p.watered ? '#4e3421' : '#6d4c2f') : (season === 3 ? '#e6eef2' : '#8fbf6f');
      ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
      if (p.tilled) { ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4); }
      if (p.crop) {
        var c = E.CROPS[p.crop], frac = Math.min(1, p.growth / c.days);
        ctx.font = (12 + frac * 16) + 'px system-ui';
        ctx.fillText(E.isRipe(p) ? c.icon : '🌱', x + TILE / 2, y + TILE / 2 + 8);
        if (E.isRipe(p)) { ctx.font = '13px system-ui'; ctx.fillText('✨', x + TILE - 8, y + 14); }
      }
    }
    // buildings
    drawBuilding(camX, camY, HOUSE, state.upgrades.house ? '#7b4ba8' : '#a63d40', '#f2e3c6');
    drawBuilding(camX, camY, BARN, '#8c3b2e', '#c96f4a');
    drawBuilding(camX, camY, MARKET, '#2e6f6a', '#f2e3c6');
    drawBuilding(camX, camY, { x: 63, y: 7, w: 6, h: 5, label: '🍞 Bakery' }, '#b8860b', '#f7ead2');
    drawBuilding(camX, camY, { x: 44, y: 7, w: 6, h: 5, label: '🔨 Smithy' }, '#555f6e', '#d8d2c4');
    // animal pen
    ctx.strokeStyle = '#8a6f4d'; ctx.lineWidth = 4;
    ctx.strokeRect(17 * TILE - camX, 13 * TILE - camY, 10 * TILE, 5 * TILE);
    state.animals.forEach(function (a, idx) {
      var ax = (18.5 + (idx % 5) * 1.7) * TILE - camX + Math.sin(now / 900 + idx * 2) * 5;
      var ay = (14.6 + Math.floor(idx / 5) * 1.6) * TILE - camY;
      ctx.font = '26px system-ui'; ctx.fillText(E.ANIMALS[a.type].icon, ax, ay);
      if (a.ready) { ctx.font = '15px system-ui'; ctx.fillText('🎁', ax + 14, ay - 16); }
    });
    // trees + forage
    trees.forEach(function (t) {
      var x = t.x * TILE - camX, y = t.y * TILE - camY;
      if (x < -60 || y < -80 || x > viewW + 60 || y > viewH + 60) return;
      ctx.fillStyle = '#5a3a22'; ctx.fillRect(x - 3, y - 8, 6, 14);
      ctx.fillStyle = season === 3 ? '#9db8a6' : season === 2 ? '#c07a2e' : '#2f6b35';
      ctx.beginPath(); ctx.arc(x, y - 22 * t.s, 17 * t.s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x - 11 * t.s, y - 12 * t.s, 12 * t.s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 11 * t.s, y - 12 * t.s, 12 * t.s, 0, Math.PI * 2); ctx.fill();
    });
    forageSpots.forEach(function (f, idx) {
      ctx.font = '19px system-ui';
      ctx.fillText(idx % 2 ? '🍄' : '🫐', f.x * TILE - camX, f.y * TILE - camY);
    });
    // NPCs (gentle wander around home spot)
    E.NPCS.forEach(function (n, idx) {
      var pos = npcPos[n.id];
      var x = (pos.x + Math.sin(now / 2400 + idx * 1.7) * 0.8) * TILE - camX;
      var y = (pos.y + Math.cos(now / 3000 + idx) * 0.5) * TILE - camY;
      ctx.font = '27px system-ui'; ctx.fillText(n.icon, x, y);
      ctx.font = 'bold 11px system-ui'; ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
      ctx.strokeText(n.name, x, y - 24); ctx.fillText(n.name, x, y - 24);
    });
    // avatar
    var ax2 = state.x * TILE - camX, ay2 = state.y * TILE - camY;
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(ax2, ay2 + 8, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
    var bob = Math.abs(Math.sin(walkPhase)) * 3;
    ctx.font = '32px system-ui';
    ctx.save(); ctx.translate(ax2, ay2 - bob); ctx.scale(facing, 1);
    ctx.fillText('🧑‍🌾', 0, 6); ctx.restore();
    // particles
    particles = particles.filter(function (p) { return p.life > 0; });
    particles.forEach(function (p) {
      ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath(); ctx.arc(p.x * TILE - camX, p.y * TILE - camY, 4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    });
    // weather
    var weather = E.weatherOf(state.day);
    if (weather === 'rain' || weather === 'snow') {
      ctx.strokeStyle = weather === 'rain' ? 'rgba(170,200,255,.7)' : 'rgba(255,255,255,.9)';
      ctx.lineWidth = 2;
      for (var wI = 0; wI < 70; wI++) {
        var wx = ((wI * 137 + now * (weather === 'rain' ? 0.45 : 0.08)) % viewW);
        var wy = ((wI * 89 + now * (weather === 'rain' ? 0.6 : 0.12)) % viewH);
        ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx - 3, wy + (weather === 'rain' ? 13 : 3)); ctx.stroke();
      }
    }
    // day/night tint
    var hour = state.minute / 60;
    var dark = hour < 6 ? 0.45 : hour < 8 ? 0.45 - (hour - 6) * 0.22 : hour > 19 ? Math.min(0.5, (hour - 19) * 0.14) : 0;
    if (dark > 0) { ctx.fillStyle = 'rgba(8,12,44,' + dark + ')'; ctx.fillRect(0, 0, viewW, viewH); }
    if (hour > 18.5 || hour < 6.5) { ctx.font = '30px system-ui'; ctx.fillText('🌙', viewW - 44, 44); }
  }

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    var modalOpen = !modalBack.classList.contains('hidden');
    var mx = joy.x, my = joy.y;
    if (keys.a || keys.arrowleft) mx -= 1;
    if (keys.d || keys.arrowright) mx += 1;
    if (keys.w || keys.arrowup) my -= 1;
    if (keys.s || keys.arrowdown) my += 1;
    var mag = Math.hypot(mx, my);
    if (!modalOpen && mag > 0.12) {
      var speed = 5.2 * dt / Math.max(1, mag);
      state.x = Math.max(1, Math.min(W - 1, state.x + mx * speed));
      state.y = Math.max(1, Math.min(H - 1, state.y + my * speed));
      if (mx) facing = mx > 0 ? 1 : -1;
      walkPhase += dt * 11;
    }
    if (!modalOpen) {
      state.minute = Math.min(23 * 60 + 50, state.minute + dt * 2); // 1 game hour ≈ 30s
      particles.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 4 * dt; p.life -= dt; });
      if (now - lastSave > 5000) { lastSave = now; save(); renderHud(); }
    }
    var n = nearest();
    document.getElementById('prompt').textContent = n ? n.label + '  ·  ✋ Use' : '';
    draw(now);
    requestAnimationFrame(frame);
  }
  renderHud();
  if (state.day === 1 && state.stats.harvested === 0) {
    setTimeout(function () { toast('🌙 Welcome to Moonlight Acres! Till the soil south of your house, plant turnips, water them, then sleep.'); }, 500);
  }
  requestAnimationFrame(frame);
})();
