/* Moonlight Acres — canvas world (moonlight-acres-1, expansion 2: pigs, cheese, butcher, proximity) */
(function () {
  'use strict';
  var E = window.MoonlightAcres;
  var SAVE = 'moonlight-acres-save-v1', BACKUP = SAVE + '-backup';
  var canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  var TILE = 34, W = 76, H = 56;
  var state = load() || E.newGame();
  var keys = {}, joy = { x: 0, y: 0 }, soundOn = true, audio = null;
  var facing = 1, walkPhase = 0, lastSave = 0, particles = [], floaters = [];
  var combo = 0, comboAt = 0, lastAuto = 0, lastSpray = 0, sellArmed = true, feedHintAt = 0;

  // world anchors (tile coords)
  var PLOT_X = 4, PLOT_Y = 15; // 8x6
  var HOUSE = { x: 7, y: 6, w: 6, h: 5, label: '🏠 Your House' };
  var BARN = { x: 18, y: 6, w: 7, h: 5, label: '🐄 Barn' };
  var MARKET = { x: 53, y: 7, w: 7, h: 5, label: '🛒 Market' };
  var SQUARE = { x: 56, y: 18, label: '🎪 Festival Square' };
  var DOCK = { x: 50, y: 40, label: '🎣 Lake Dock' };
  var npcPos = E.WORLD.npc;
  var BUTCHER_B = { x: 68, y: 14, w: 6, h: 5, label: '🥩 Butcher' };
  var CHEESE_B = { x: 68, y: 21, w: 6, h: 5, label: '🧀 Cheese Shop' };
  var PRESS_B = { x: 28, y: 6, w: 6, h: 5, label: '🧀 Cheese Press' };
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
  function beep(freq, dur, type, slideTo) {
    if (!soundOn) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      var o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + (dur || 0.15));
      g.gain.setValueAtTime(0.12, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + (dur || 0.15));
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(t0 + (dur || 0.15));
    } catch (e) {}
  }
  function haptic(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 18); } catch (e) {} }
  function popSound() { // satisfying collect pop, pitch climbs with combo
    var base = 520 + Math.min(combo, 10) * 55;
    beep(base, 0.12, 'sine', base * 1.9);
    setTimeout(function () { beep(base * 1.5, 0.1, 'triangle', base * 2.2); }, 45);
  }
  function floater(x, y, text, color) {
    floaters.push({ x: x, y: y, text: text, life: 1.25, color: color || '#fff7d6' });
    if (floaters.length > 24) floaters.shift();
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
    haptic(result.ok ? 16 : [30, 40, 30]);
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
  function burst(tx, ty, colors, n) {
    colors = colors || ['#ffd98a', '#7ee787', '#ff8fab'];
    for (var i = 0; i < (n || 12); i++) particles.push({
      x: tx, y: ty, vx: (Math.random() - 0.5) * 3.4, vy: -Math.random() * 3.4 - 1,
      life: 0.55 + Math.random() * 0.4, c: colors[i % colors.length], r: 2.5 + Math.random() * 3
    });
    if (particles.length > 320) particles.splice(0, particles.length - 320);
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
    if (px >= 0 && px < 8 && py >= 0 && py < 8) {
      var i = py * 8 + px, p = state.plots[i];
      var label = E.plotLocked(state, i) ? '🔒 Expanded plots (Build menu)' :
        !p.tilled ? '⛏️ Till soil' : !p.crop ? '🌱 Plant seeds' :
        E.isRipe(p) ? '✨ ' + E.CROPS[p.crop].name + ' — walk over to collect!' :
        p.watered ? '🌿 ' + E.CROPS[p.crop].name + ' growing…' : '💧 Water ' + E.CROPS[p.crop].name;
      consider(0.5, { kind: 'plot', i: i, label: label });
    }
    function dist(o) { return Math.hypot(x - (o.x + (o.w || 0) / 2), y - (o.y + (o.h || 0) / 2)); }
    consider(dist(HOUSE), { kind: 'house', label: '😴 Sleep (next day)' });
    consider(dist(BARN), { kind: 'barn', label: '🐄 Animals: feed / collect / buy' });
    consider(Math.hypot(x - 32, y - 15.5), { kind: 'barn', label: state.upgrades.pigpen > 0 ? '🐷 Pig pen — walk near to feed & collect truffles' : '🔒 Pig pen plot (Build menu)' });
    E.proximityHints(state, x, y).forEach(function (h) {
      consider(h.d, { kind: h.kind, npc: h.npc, label: h.label, sellCount: h.sellCount, sellValue: h.sellValue });
    });
    consider(Math.hypot(x - SQUARE.x, y - SQUARE.y), { kind: 'festival', label: E.isFestivalDay(state.day) ? '🎪 Join the festival!' : '🎪 Festival Square (day ' + E.DAYS_PER_SEASON + ')' });
    consider(Math.hypot(x - DOCK.x, y - DOCK.y), { kind: 'fish', label: '🎣 Fish the lake' });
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
    else if (n.kind === 'butcher') butcherModal();
    else if (n.kind === 'cheese') cheeseModal();
    else if (n.kind === 'market') {
      if (n.sellCount > 0) { // one-tap sell, no menu hunting; hay/wood/stone kept
        var sold = act(E.sellAll(state), 988);
        if (sold.ok) { floater(state.x, state.y - 1, '🪙 +' + sold.total, '#ffd98a'); burst(state.x, state.y, ['#ffd98a', '#fff2cf'], 18); }
      } else shopModal();
    }
    else if (n.kind === 'festival') { var r = act(E.attendFestival(state), 988); if (r.ok) passport('silver'); }
    else if (n.kind === 'fish') act(E.fish(state), 587);
    else if (n.kind === 'chop') act(E.chop(state), 240);
    else if (n.kind === 'forage') act(E.forage(state), 698);
    else if (n.kind === 'npc') {
      if (!state.talkedToday[n.npc.id]) { // one-tap talk; tap again for gifts
        var tr = act(E.talk(state, n.npc.id), 587);
        if (tr.ok) { floater(state.x, state.y - 1.2, '💬 ' + '❤️'.repeat(Math.min(5, tr.hearts)), '#ff8fab'); burst(state.x, state.y, ['#ff8fab', '#ffd98a'], 8); }
      } else npcModal(n.npc);
    }
    renderHud();
  }
  function sleepNow() {
    var r = E.sleep(state);
    save(); renderHud(); beep(392, 0.4);
    var msg = '🌅 Day ' + r.day + ' — ' + E.SEASONS[E.seasonOf(state.day)] + ', ' + r.weather + '. ' +
      r.grown + ' crops grew' + (r.withered ? ', ' + r.withered + ' withered (out of season)' : '') +
      (r.products ? ', ' + r.products + ' animal products ready' : '') + '. Energy restored!';
    if (r.processingReady) msg += ' 🧀🥩 ' + r.processingReady + ' processed goods ready — walk to the press/butcher to collect!';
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
    openModal('<h2>🎒 Bag · ' + E.bagWeight(state) + ' kg</h2><p>Seeds: ' + esc(seeds) + '</p><p>Heavy bags slow you a little. Walk near ripe crops & animals to auto-collect — no tapping needed.</p>' + rows);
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
    var plan = E.sellable(state);
    openModal('<h2>🛒 Village Market</h2><p>🪙 ' + state.coins + ' coins · ' + E.SEASONS[season] + '</p>' +
      '<div class="row"><button class="btn grow" id="sell-all"' + (plan.count ? '' : ' disabled') + '>🪙 Sell all ' + plan.count + ' items (~' + plan.value + 'c, keeps hay/wood/stone)</button></div>' +
      '<div class="row"><div class="grow"><strong>Auto-sell at market</strong><small>Walk into the market and everything sellable sells itself</small></div>' +
      '<button class="btn alt" id="auto-sell">' + (state.settings.autoSell ? '✅ On' : 'Off') + '</button></div>' +
      '<div class="row"><div class="grow"><strong>🌾 Hay ×5</strong><small>animal feed · 25c</small></div><button class="btn" id="buy-hay">Buy</button></div>' +
      '<h2 style="margin-top:14px">Sell</h2>' + sellRows + '<h2 style="margin-top:14px">Seeds</h2>' + seedRows);
    document.getElementById('buy-hay').onclick = function () { act(E.buyHay(state, 5)); shopModal(); };
    document.getElementById('sell-all').onclick = function () { act(E.sellAll(state), 988); shopModal(); };
    document.getElementById('auto-sell').onclick = function () {
      state.settings.autoSell = !state.settings.autoSell; sellArmed = true; save();
      toast(state.settings.autoSell ? '🪙 Auto-sell ON — walk to the market' : 'Auto-sell off'); shopModal();
    };
    modal.querySelectorAll('[data-seed]').forEach(function (b) { b.onclick = function () { act(E.buySeed(state, b.getAttribute('data-seed'), 1)); shopModal(); }; });
    modal.querySelectorAll('[data-sell]').forEach(function (b) { b.onclick = function () { act(E.sell(state, b.getAttribute('data-sell'), 1), 988); shopModal(); }; });
    modal.querySelectorAll('[data-sellall]').forEach(function (b) { b.onclick = function () { act(E.sell(state, b.getAttribute('data-sellall'), 999), 988); shopModal(); }; });
  }
  function barnModal() {
    var list = state.animals.map(function (a) {
      var info = E.ANIMALS[a.type];
      var canButcher = E.BUTCHER[a.type] && state.upgrades.butcher > 0;
      return '<div class="row"><div style="font-size:26px">' + info.icon + '</div><div class="grow"><strong>' + info.name + '</strong>' +
        '<small>' + Math.round(a.weight || info.startWeight) + ' kg · age ' + (a.age || 0) + 'd · ' + (a.happiness >= 70 ? '😊 happy' : a.happiness >= 35 ? '🙂 ok' : '😟 hungry/sad') + ' · ' +
        (a.ready ? '🎁 ' + E.ITEMS[info.product].name + ' ready — walk near to collect!' : a.fed ? 'fed, producing…' : 'hungry — walk near with hay to auto-feed') + '</small></div>' +
        (canButcher ? '<button class="btn alt" data-butcher="' + a.id + '">🥩 Butcher → ' + E.butcherYield(a) + ' ' + E.ITEMS[E.BUTCHER[a.type].out].name + ' (' + E.BUTCHER[a.type].fee + 'c, 1d)</button>' : '') + '</div>';
    }).join('');
    var buy = Object.keys(E.ANIMALS).map(function (id) {
      var a = E.ANIMALS[id];
      return '<div class="row"><div style="font-size:26px">' + a.icon + '</div><div class="grow"><strong>' + a.name + '</strong>' +
        '<small>' + a.price + 'c · ' + E.ITEMS[a.product].name + ' every ' + a.every + 'd' +
        (id === 'pig' && !(state.upgrades.pigpen > 0) ? ' · 🔒 needs Pig Pen' : '') +
        (id === 'cow' ? ' · milk daily, beef at the butcher' : '') + '</small></div>' +
        '<button class="btn" data-animal="' + id + '">Buy</button></div>';
    }).join('');
    openModal('<h2>🐄 Barn & Pig Pen (' + state.animals.length + '/' + E.animalCap(state) + ')</h2>' + list +
      '<div class="row"><button class="btn grow" id="feed">🌾 Feed all</button><button class="btn grow" id="collect">🧺 Collect products</button></div>' + buy);
    document.getElementById('feed').onclick = function () { act(E.feedAnimals(state)); barnModal(); };
    document.getElementById('collect').onclick = function () { act(E.collectAnimals(state), 784); barnModal(); };
    modal.querySelectorAll('[data-animal]').forEach(function (b) { b.onclick = function () { act(E.buyAnimal(state, b.getAttribute('data-animal'))); barnModal(); }; });
    modal.querySelectorAll('[data-butcher]').forEach(function (b) {
      b.onclick = function () { act(E.butcherAnimal(state, Number(b.getAttribute('data-butcher'))), 330); barnModal(); };
    });
  }
  function processingRows(building) {
    var rows = Object.keys(E.PROCESSING).filter(function (id) { return E.PROCESSING[id].building === building; }).map(function (id) {
      var pr = E.PROCESSING[id];
      var needs = Object.keys(pr.needs).map(function (k) {
        return E.itemInfo(k).icon + ' ' + E.itemInfo(k).name + ' ' + (state.inventory[k] || 0) + '/' + pr.needs[k];
      }).join(' · ');
      var can = Object.keys(pr.needs).every(function (k) { return (state.inventory[k] || 0) >= pr.needs[k]; }) && state.coins >= pr.fee;
      return '<div class="row"><div style="font-size:26px">' + pr.icon + '</div><div class="grow"><strong>' + pr.name + ' → ' + E.itemInfo(pr.out).name + '</strong>' +
        '<small>' + needs + ' · fee ' + pr.fee + 'c · ready in ' + pr.days + 'd · sells ~' + E.sellPrice(state, pr.out, 0) + 'c</small></div>' +
        '<button class="btn" data-process="' + id + '"' + (can ? '' : ' disabled') + '>Start</button></div>';
    }).join('');
    var queue = state.processing.filter(function (e) { return e.building === building; }).map(function (e) {
      var ready = E.processingReady(state, e);
      return '<div class="row"><div style="font-size:24px">' + E.itemInfo(e.out).icon + '</div><div class="grow"><strong>' +
        E.itemInfo(e.out).name + ' ×' + e.qty + '</strong><small>' + (ready ? '✅ ready — walk near to auto-collect' : '⏳ ready day ' + e.readyDay) + '</small></div></div>';
    }).join('');
    return rows + (queue ? '<h2 style="margin-top:12px">In progress</h2>' + queue : '');
  }
  function bindProcessing(reopen) {
    modal.querySelectorAll('[data-process]').forEach(function (b) {
      b.onclick = function () { act(E.startProcessing(state, b.getAttribute('data-process')), 698); reopen(); };
    });
  }
  function cheeseModal() {
    if (!(state.upgrades.cheesePress > 0)) {
      openModal('<h2>🧀 Cheese Press & Shop</h2><p>Clover dreams of a cheese shop here. Build the <strong>Cheese Press</strong> (Build menu: 700c + 20 wood + 20 stone) to turn 2 milk into cheese, then age it for more.</p>');
      return;
    }
    openModal('<h2>🧀 Cheese Press</h2><p>Walk near your cows to auto-collect milk. Press 2 milk → cheese (1 day), age cheese → aged cheese (2 days). Finished cheese auto-collects when you walk by.</p>' + processingRows('cheesePress'));
    bindProcessing(cheeseModal);
  }
  function butcherModal() {
    if (!(state.upgrades.butcher > 0)) {
      openModal('<h2>🥩 Village Butcher</h2><p>Otto is ready to open shop. Build the <strong>Village Butcher</strong> (Build menu: 900c + 40 wood + 30 stone) for beef from cows, pork from pigs, and smoked bacon.</p>');
      return;
    }
    var stock = state.animals.filter(function (a) { return E.BUTCHER[a.type]; }).map(function (a) {
      var b = E.BUTCHER[a.type];
      return '<div class="row"><div style="font-size:26px">' + E.ANIMALS[a.type].icon + '</div><div class="grow"><strong>' + E.ANIMALS[a.type].name + '</strong>' +
        '<small>' + Math.round(a.weight) + ' kg · yields ' + E.butcherYield(a) + ' ' + E.itemInfo(b.out).name + ' · fee ' + b.fee + 'c · ready next day. Heavier = more meat — feed them first!</small></div>' +
        '<button class="btn alt" data-butcher="' + a.id + '">🥩 Butcher</button></div>';
    }).join('') || '<p>No cows or pigs yet. Buy them at the barn / pig pen.</p>';
    openModal('<h2>🥩 Otto\'s Butcher</h2><p>Meat is ready the next day and auto-collects when you walk by. Smoke pork into bacon below.</p>' + stock +
      '<h2 style="margin-top:12px">Smokehouse</h2>' + processingRows('butcher'));
    bindProcessing(butcherModal);
    modal.querySelectorAll('[data-butcher]').forEach(function (b) {
      b.onclick = function () { act(E.butcherAnimal(state, Number(b.getAttribute('data-butcher'))), 330); butcherModal(); };
    });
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
      var names = { house: '🏠 House', barn: '🐄 Barn', sprinkler: '💦 Sprinklers', tools: '⛏️ Tools',
        pigpen: '🐷 Pig Pen', cheesePress: '🧀 Cheese Press', butcher: '🥩 Butcher', plots: '🌱 Expanded Plots' };
      return '<div class="row"><div class="grow"><strong>' + (names[kind] || kind) + ' Lv' + lvl + '</strong>' +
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
      '🐄 <strong>Barn & pig pen</strong>: animals wander and graze. Walk near them to auto-feed (carry hay) and auto-collect eggs/milk/wool/honey/truffles. Ripe crops pop into your bag as you walk over them!<br>' +
      '🧀 <strong>Cheese press</strong> (build it): 2 milk → cheese → aged cheese. 🥩 <strong>Butcher</strong> (build it): cows → beef, pigs → pork → bacon. Heavier, well-fed animals yield more.<br>' +
      '💦 <strong>Sprinklers</strong> auto-water crops in their spray radius. 🪙 At the market, one tap sells everything (hay/wood/stone kept) — or switch auto-sell on in the market.<br>' +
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
    if (window.MidnightArt) MidnightArt.texture(ctx, 'wood', x, y + h * 0.35, w, h * 0.65, 0.30);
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
    var scale = vw / ((canvas.clientWidth<700?9.5:14) * TILE); /* polish1 phone zoom */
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
    for (var py = 0; py < 8; py++) for (var px = 0; px < 8; px++) {
      var idx = py * 8 + px, p = state.plots[idx];
      var x = (PLOT_X + px) * TILE - camX, y = (PLOT_Y + py) * TILE - camY;
      if (E.plotLocked(state, idx)) {
        ctx.fillStyle = season === 3 ? '#d7e2e8' : '#6f9e57';
        ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = 'rgba(90,58,34,.55)'; ctx.setLineDash([5, 4]);
        ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6); ctx.setLineDash([]);
        if (px === 3 && py === 6) { ctx.font = '15px system-ui'; ctx.fillText('🔒', x + TILE / 2, y + 20); }
        continue;
      }
      ctx.fillStyle = p.tilled ? (p.watered ? '#4e3421' : '#6d4c2f') : (season === 3 ? '#e6eef2' : '#8fbf6f');
      ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
      if (p.tilled) { ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4); }
      if (p.crop) {
        var c = E.CROPS[p.crop], frac = Math.min(1, p.growth / c.days);
        var pulse = E.isRipe(p) ? 1 + Math.sin(now / 180 + idx) * 0.13 : 1;
        ctx.font = ((12 + frac * 16) * pulse) + 'px system-ui';
        ctx.fillText(E.isRipe(p) ? c.icon : '🌱', x + TILE / 2, y + TILE / 2 + 8);
        if (E.isRipe(p)) { ctx.font = '13px system-ui'; ctx.fillText('✨', x + TILE - 8, y + 14); }
      }
    }
    // sprinklers: heads + rotating spray arcs
    E.sprinklerPositions(state).forEach(function (h, hi) {
      var hx = h.x * TILE - camX, hy = h.y * TILE - camY;
      ctx.strokeStyle = 'rgba(140,200,255,.28)'; ctx.lineWidth = 7;
      ctx.beginPath();
      var a0 = now / 420 + hi * 1.7;
      ctx.arc(hx, hy, h.radius * TILE * 0.92, a0, a0 + 1.15); ctx.stroke();
      ctx.fillStyle = '#9db7c9'; ctx.beginPath(); ctx.arc(hx, hy, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3d7ea6'; ctx.beginPath(); ctx.arc(hx, hy, 3, 0, Math.PI * 2); ctx.fill();
      ctx.font = '13px system-ui'; ctx.fillText('💦', hx, hy - 10);
    });
    // buildings
    drawBuilding(camX, camY, HOUSE, state.upgrades.house ? '#7b4ba8' : '#a63d40', '#f2e3c6');
    drawBuilding(camX, camY, BARN, '#8c3b2e', '#c96f4a');
    drawBuilding(camX, camY, MARKET, '#2e6f6a', '#f2e3c6');
    drawBuilding(camX, camY, { x: 63, y: 7, w: 6, h: 5, label: '🍞 Bakery' }, '#b8860b', '#f7ead2');
    drawBuilding(camX, camY, { x: 44, y: 7, w: 6, h: 5, label: '🔨 Smithy' }, '#555f6e', '#d8d2c4');
    if (state.upgrades.butcher > 0) drawBuilding(camX, camY, BUTCHER_B, '#7a2e35', '#f0ddc8');
    else drawBuilding(camX, camY, { x: 68, y: 14, w: 6, h: 5, label: '🔒 Butcher (build)' }, '#6e6259', '#cfc4ae');
    if (state.upgrades.cheesePress > 0) {
      drawBuilding(camX, camY, CHEESE_B, '#c9920e', '#fdf3d0');
      drawBuilding(camX, camY, PRESS_B, '#c9920e', '#fdf3d0');
    } else {
      drawBuilding(camX, camY, { x: 68, y: 21, w: 6, h: 5, label: '🔒 Cheese Shop (build)' }, '#6e6259', '#cfc4ae');
      drawBuilding(camX, camY, { x: 28, y: 6, w: 6, h: 5, label: '🔒 Cheese Press (build)' }, '#6e6259', '#cfc4ae');
    }
    // animal pens (barn + pig pen with mud)
    ctx.strokeStyle = '#8a6f4d'; ctx.lineWidth = 4;
    ctx.strokeRect(17.6 * TILE - camX, 13.2 * TILE - camY, 9 * TILE, 4.6 * TILE);
    ctx.fillStyle = state.upgrades.pigpen > 0 ? '#8a6a4a' : 'rgba(120,110,90,.35)';
    ctx.fillRect(28.6 * TILE - camX, 13.2 * TILE - camY, 7 * TILE, 4.6 * TILE);
    if (state.upgrades.pigpen > 0) {
      ctx.fillStyle = '#6d4c2f';
      ctx.beginPath(); ctx.ellipse(32 * TILE - camX, 15.8 * TILE - camY, 1.7 * TILE, 0.75 * TILE, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
      ctx.strokeText('🔒 Pig Pen (build)', 32.1 * TILE - camX, 15.6 * TILE - camY);
      ctx.fillText('🔒 Pig Pen (build)', 32.1 * TILE - camX, 15.6 * TILE - camY);
    }
    ctx.strokeRect(28.6 * TILE - camX, 13.2 * TILE - camY, 7 * TILE, 4.6 * TILE);
    var sortedAnimals = state.animals.slice().sort(function (a, b) { return (a.py || 0) - (b.py || 0); });
    sortedAnimals.forEach(function (a) {
      var ax = (a.px || 20) * TILE - camX, ay = (a.py || 15) * TILE - camY;
      var grazing = a.mode !== 'wander';
      var bobY = grazing ? Math.abs(Math.sin((a.bob || 0) * 0.9)) * 2.5 : Math.abs(Math.sin(a.bob || 0)) * 4;
      var size = a.type === 'cow' ? 34 : a.type === 'pig' ? 30 : a.type === 'sheep' ? 28 : 24;
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.beginPath(); ctx.ellipse(ax, ay + 7, size * 0.42, 5, 0, 0, Math.PI * 2); ctx.fill();
      if (window.MidnightArt && a.type !== 'bee') {
        ctx.save(); ctx.translate(ax, ay + 12 - bobY); ctx.scale(a.facing || 1, 1);
        MidnightArt.animal(ctx, 0, 0, a.type === 'cow' ? 0.88 : a.type === 'pig' ? 0.82 : a.type === 'chicken' ? 0.82 : 0.78,
          a.type, now + (a.id || 0) * 400);
        ctx.restore();
      } else {
        ctx.font = size + 'px system-ui';
        ctx.save(); ctx.translate(ax, ay - bobY); ctx.scale(a.facing || 1, 1);
        if (grazing && a.type !== 'bee') ctx.rotate(0.1 * Math.sin((a.bob || 0) * 0.9));
        ctx.fillText(E.ANIMALS[a.type].icon, 0, 8); ctx.restore();
      }
      if (a.ready) {
        var pop = 1 + Math.sin(now / 160 + (a.id || 0)) * 0.18;
        ctx.font = (16 * pop) + 'px system-ui';
        ctx.fillText(E.ITEMS[E.ANIMALS[a.type].product].icon, ax + 15, ay - 18 - Math.abs(Math.sin(now / 300)) * 4);
      } else if (!a.fed) {
        ctx.font = '13px system-ui'; ctx.fillText('🌾', ax + 14, ay - 16);
      }
    });
    // trees + forage
    trees.forEach(function (t) {
      var x = t.x * TILE - camX, y = t.y * TILE - camY;
      if (x < -60 || y < -80 || x > viewW + 60 || y > viewH + 60) return;
      if (window.MidnightArt) MidnightArt.tree(ctx, x, y + 8, 0.62 * t.s,
        season === 3 ? 'frost' : season === 2 ? 'autumn' : null, now);
      else { ctx.fillStyle = '#5a3a22'; ctx.fillRect(x - 3, y - 8, 6, 14);
        ctx.fillStyle = season === 3 ? '#9db8a6' : season === 2 ? '#c07a2e' : '#2f6b35';
        ctx.beginPath(); ctx.arc(x, y - 22 * t.s, 17 * t.s, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x - 11 * t.s, y - 12 * t.s, 12 * t.s, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + 11 * t.s, y - 12 * t.s, 12 * t.s, 0, Math.PI * 2); ctx.fill(); }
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
      if (window.MidnightArt) MidnightArt.person(ctx, x, y + 16, 0.82,
        { t: now + idx * 500, body: ['#7a4ba8','#2c6b8a','#c96f4a','#3d7a4a','#a83d5e','#5e6e8a'][idx % 6],
          hat: idx % 2 ? '#d8b078' : null });
      else { ctx.font = '38px system-ui'; ctx.fillText(n.icon, x, y); }
      ctx.font = 'bold 11px system-ui'; ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
      ctx.strokeText(n.name, x, y - 24); ctx.fillText(n.name, x, y - 24);
    });
    // avatar
    var ax2 = state.x * TILE - camX, ay2 = state.y * TILE - camY;
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(ax2, ay2 + 8, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
    var bob = Math.abs(Math.sin(walkPhase)) * 3;
    ctx.font = '46px system-ui';
    if (window.MidnightArt) MidnightArt.person(ctx, ax2, ay2 + 14, 0.92,
      { t: now, moving: bob > 0.6, face: facing, body: '#3d7a4a', bodyDark: '#26502e', hat: '#d8b078' });
    else { ctx.save(); ctx.translate(ax2, ay2 - bob); ctx.scale(facing, 1);
      ctx.fillText('🧑‍🌾', 0, 6); ctx.restore(); }
    // particles
    particles = particles.filter(function (p) { return p.life > 0; });
    particles.forEach(function (p) {
      ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.beginPath(); ctx.arc(p.x * TILE - camX, p.y * TILE - camY, p.r || 4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    });
    floaters.forEach(function (f) {
      var age = 1.25 - f.life;
      var scale = age < 0.16 ? 0.6 + (age / 0.16) * 0.55 : 1.15 - Math.min(0.15, (age - 0.16) * 0.2);
      ctx.save();
      ctx.translate(f.x * TILE - camX, f.y * TILE - camY);
      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
      ctx.font = 'bold 15px system-ui';
      ctx.strokeStyle = 'rgba(5,8,20,.8)'; ctx.lineWidth = 4;
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
      ctx.restore(); ctx.globalAlpha = 1;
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

  var last = performance.now(), autoKey=null, autoT=0;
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
      var load = Math.max(0.72, 1 - E.bagWeight(state) / 260);
      var speed = 5.2 * load * dt / Math.max(1, mag);
      state.x = Math.max(1, Math.min(W - 1, state.x + mx * speed));
      state.y = Math.max(1, Math.min(H - 1, state.y + my * speed));
      if (mx) facing = mx > 0 ? 1 : -1;
      walkPhase += dt * 11;
    }
    if (!modalOpen) {
      state.minute = Math.min(23 * 60 + 50, state.minute + dt * 2); // 1 game hour ≈ 30s
      particles.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 4 * dt; p.life -= dt; });
      floaters.forEach(function (f) { f.y -= dt * 0.85; f.life -= dt; });
      floaters = floaters.filter(function (f) { return f.life > 0; });
      E.stepAnimals(state, dt);
      if (state.upgrades.sprinkler > 0 && now - lastSpray > 130) {
        lastSpray = now; E.applySprinklers(state);
        E.sprinklerPositions(state).forEach(function (h, hi) {
          var ang = now / 420 + hi * 1.7 + Math.random() * 1.1;
          var dist = h.radius * (0.45 + Math.random() * 0.5);
          particles.push({ x: h.x + Math.cos(ang) * dist, y: h.y + Math.sin(ang) * dist,
            vx: Math.cos(ang) * 0.7, vy: 1.4, life: 0.5, c: '#a8d8ff', r: 2.2 });
        });
      }
      if (now - lastAuto > 140) {
        lastAuto = now;
        if (now - comboAt > 2200) combo = 0;
        var changed = false;
        if (state.settings.autoCollect !== false) {
          E.autoCollectNear(state, state.x, state.y).forEach(function (e) {
            changed = true; combo++; comboAt = now;
            floater(e.x, e.y - 0.7, e.label + (combo > 2 ? ' ×' + combo : ''));
            burst(e.x, e.y, ['#ffd98a', '#7ee787', '#fff2cf'], 10);
            popSound(); haptic(14);
          });
          var feedRes = E.autoFeedNear(state, state.x, state.y);
          feedRes.fed.forEach(function (f) {
            changed = true;
            floater(f.x, f.y - 0.8, f.label, '#b7f0a8');
            burst(f.x, f.y, ['#7ee787', '#ff8fab'], 8);
            beep(f.animal.type === 'cow' ? 196 : f.animal.type === 'pig' ? 300 : 520, 0.22, 'triangle',
              f.animal.type === 'cow' ? 130 : f.animal.type === 'pig' ? 180 : 700);
            haptic(12);
          });
          if (feedRes.needFeed && now - feedHintAt > 9000) {
            feedHintAt = now; toast('🌾 Hungry animals nearby — buy hay at the market, then walk near them');
          }
        }
        var nearMarket = Math.hypot(state.x - E.WORLD.market.x, state.y - E.WORLD.market.y) <= 3.4;
        if (!nearMarket) sellArmed = true;
        if (nearMarket && sellArmed && state.settings.autoSell) {
          sellArmed = false;
          var plan = E.sellable(state);
          if (plan.count) {
            var sold = E.sellAll(state);
            if (sold.ok) {
              changed = true;
              floater(state.x, state.y - 1, '🪙 +' + sold.total, '#ffd98a');
              burst(state.x, state.y, ['#ffd98a', '#fff2cf'], 18);
              beep(988, 0.18, 'sine', 1568); haptic([16, 40, 16]);
              toast(sold.msg);
            }
          }
        }
        if (changed) {
          E.claimQuests(state).forEach(function (q) {
            toast('📜 Quest done: ' + q.text + ' (+' + q.reward + ' coins)');
            beep(880, 0.25); setTimeout(function () { beep(1174, 0.3); }, 140);
          });
          save(); renderHud();
        }
      }
      if (now - lastSave > 5000) { lastSave = now; save(); renderHud(); }
    }
    var n = nearest();
    /* polish1 proximity auto: farm/chop/forage/fish repeat; NPC/building modal once per entry; sleep never auto */
    autoT-=dt;
    if(!n) autoKey=null;
    else if(!modalOpen&&mag<=0.12){ /* dwell: stop near = auto */
      var ak=n.kind+':'+(n.i!==undefined?n.i:(n.npc?n.npc.id:''));
      var repeat=['chop','forage','fish'].indexOf(n.kind)>=0 ||
        (n.kind==='plot'&&(!state.plots[n.i].tilled||E.isRipe(state.plots[n.i])||
          (state.plots[n.i].crop&&!state.plots[n.i].watered)));
      if(repeat){ if(autoT<=0){ interact(); autoT=0.8; } autoKey=ak; }
      else if(n.kind!=='house'&&ak!==autoKey){ autoKey=ak; interact(); }
    }
    document.getElementById('prompt').textContent = n ? (n.kind==='house'?'':'⚡ Auto · ') + n.label + '  ·  ✋ Use' : '';
    draw(now);
    requestAnimationFrame(frame);
  }
  renderHud();
  if (state.day === 1 && state.stats.harvested === 0) {
    setTimeout(function () { toast('🌙 Welcome! Till, plant, water, sleep — then just walk over ripe crops & animals to auto-collect. Build a pig pen, cheese press & butcher to expand the village!'); }, 500);
  }
  requestAnimationFrame(frame);

window.__saveNow=function(){try{save()}catch(e){}};/*save-guard*/
})();
