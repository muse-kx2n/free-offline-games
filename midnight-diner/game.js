/* Midnight Diner — renderer + input (midnight-diner-1) */
(function () {
  'use strict';
  var E = window.MidnightDiner;
  var SAVE = E.SAVE_KEY, BACKUP = SAVE + '-backup';
  var state = load() || E.newGame();
  var venue = 'diner';
  var shift = null, lastTs = 0, soundOn = true, audio = null;
  var avatar = { x: 480, y: 430, tx: 480, ty: 430, face: 1 };
  var keys = {}, joyVec = { x: 0, y: 0 };
  var floaters = [];

  var THEMES = {
    diner:      { floor: '#2b2340', floor2: '#241c36', wall: '#171233', accent: '#ff9d45', neon: '#ffd97a', table: '#6e4a2f' },
    sushi:      { floor: '#1d2b33', floor2: '#18242b', wall: '#101c22', accent: '#e88ca0', neon: '#ffb7c9', table: '#4a3b2c' },
    patisserie: { floor: '#33263a', floor2: '#2a1f31', wall: '#1e1626', accent: '#e8c87a', neon: '#ffe9b0', table: '#7a5c48' }
  };

  var canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  var W = 960, H = 600;
  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  }
  window.addEventListener('resize', resize);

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
      if (prev) localStorage.setItem(BACKUP, prev);
      localStorage.setItem(SAVE, E.serialize(state));
    } catch (e) { /* private mode */ }
  }

  /* ---------- sound ---------- */
  function beep(freq, dur, type, vol, slide) {
    if (!soundOn) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + dur);
    } catch (e) { /* no audio */ }
  }
  function sfx(kind) {
    if (kind === 'arrive') beep(880, 0.12, 'sine', 0.05);
    else if (kind === 'cook') beep(220, 0.18, 'sawtooth', 0.025, 160);
    else if (kind === 'ready') { beep(1320, 0.1, 'sine', 0.07); setTimeout(function () { beep(1760, 0.12, 'sine', 0.06); }, 90); }
    else if (kind === 'serve') beep(990, 0.12, 'triangle', 0.08, 1320);
    else if (kind === 'happy') { beep(784, 0.12, 'triangle', 0.08); setTimeout(function () { beep(1047, 0.16, 'triangle', 0.08); }, 110); }
    else if (kind === 'left') beep(330, 0.3, 'sine', 0.07, 196);
    else if (kind === 'cash') beep(1568, 0.09, 'square', 0.035);
    else if (kind === 'cold' || kind === 'waste') beep(262, 0.2, 'sine', 0.05, 180);
  }

  /* ---------- layout ---------- */
  function stationPos() {
    var list = E.VENUES[venue].stations, out = {};
    list.forEach(function (id, i) {
      out[id] = { x: 90 + i * ((W - 180) / Math.max(1, list.length - 1 || 1)), y: 92 };
      if (list.length === 1) out[id].x = W / 2;
    });
    return out;
  }
  function tablePos(i) {
    var n = E.tableCount(state);
    var cols = Math.ceil(n / 2), row = Math.floor(i / cols), col = i % cols;
    return { x: 150 + col * ((W - 300) / Math.max(1, cols - 1 || 1)) + (row ? 40 : 0),
             y: 300 + row * 150 };
  }

  /* ---------- HUD / tray bar ---------- */
  var $ = function (id) { return document.getElementById(id); };
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast._h);
    toast._h = setTimeout(function () { t.classList.add('hidden'); }, 2200);
  }
  function refreshHud() {
    $('coins').textContent = state.coins + (shift ? ' (+' + shift.earned + ')' : '');
    $('hud-day').textContent = 'Day ' + state.day;
    $('hud-venue').textContent = E.VENUES[venue].icon + ' ' + E.VENUES[venue].name;
    $('hud-rep').textContent = '⭐ ' + state.reputation;
    if (shift) {
      var left = Math.max(0, Math.ceil(shift.seconds - shift.t));
      $('hud-clock').textContent = '⏰ ' + Math.floor(left / 60) + ':' + ('0' + (left % 60)).slice(-2);
      $('hud-goal').textContent = '🎯 ' + shift.earned + ' / ' + shift.goal + ' 🪙 · served ' + shift.served + ' · lost ' + shift.lost;
    } else {
      $('hud-clock').textContent = '';
      $('hud-goal').textContent = 'Served ' + state.stats.served + ' · earned ' + state.stats.earned + ' 🪙 total';
    }
  }
  function refreshTray() {
    var bar = $('traybar'); bar.innerHTML = '';
    if (!shift) {
      var b = document.createElement('button');
      b.className = 'dish-btn needed'; b.style.fontSize = '18px'; b.style.padding = '14px 26px';
      var plan = E.shiftPlan(state, venue);
      b.innerHTML = '▶ Start Day ' + state.day + ' shift<small>goal ' + plan.goal + ' 🪙 · wages ' + E.wagesPerShift(state) + ' 🪙</small>';
      b.onclick = startShift;
      bar.appendChild(b);
      if (state.coins < 60) {
        var bb = document.createElement('button');
        bb.className = 'dish-btn'; bb.innerHTML = '💌 Aunt Rosa float<small>+120 🪙, once a day</small>';
        bb.onclick = function () {
          var r = E.bailout(state);
          toast(r.ok ? 'Aunt Rosa slips you 120 🪙' : r.why); save(); refreshAll();
        };
        bar.appendChild(bb);
      }
      return;
    }
    var need = E.neededDishes(shift);
    E.menuFor(state, venue).forEach(function (d) {
      var b = document.createElement('button');
      b.className = 'dish-btn' + (need[d.id] > 0 ? ' needed' : '');
      var stock = shift.stock[d.id] || 0;
      b.innerHTML = d.icon + ' ' + d.name + '<small>' + E.STATIONS[d.station].icon + ' ' +
        d.cook + 's · sells ' + d.price + ' 🪙</small><span class="stock ' + (stock > 2 ? 'ok' : '') + '">' + stock + '</span>';
      b.onclick = function () {
        if (stock <= 0) {
          var r = E.restock(state, shift, d.id);
          toast(r.ok ? 'Restocked +' + r.bundle + ' (ingredients charged per dish)' : r.why);
        } else {
          var r2 = E.startCook(state, shift, d.id);
          if (!r2.ok) toast(r2.why);
        }
        refreshAll();
      };
      bar.appendChild(b);
    });
    var label = document.createElement('span');
    label.className = 'tray-label'; label.textContent = 'Tray:';
    bar.appendChild(label);
    if (!shift.tray.length) {
      var none = document.createElement('span');
      none.className = 'tray-label'; none.textContent = '—';
      bar.appendChild(none);
    }
    shift.tray.forEach(function (item) {
      var d = E.dishById(venue, item.dishId);
      var c = document.createElement('button');
      c.className = 'tray-chip'; c.textContent = d.icon;
      c.title = d.name + ' (tap to bin)';
      c.onclick = function () { E.trashDish(shift, item.uid); toast('Binned ' + d.name); refreshAll(); };
      bar.appendChild(c);
    });
  }
  function refreshAll() { refreshHud(); refreshTray(); }

  /* ---------- shift flow ---------- */
  function startShift() {
    shift = E.startShift(state, venue);
    if (!shift) { toast('Venue locked'); return; }
    toast('Day ' + state.day + ' at ' + E.VENUES[venue].name + ' — goal ' + shift.goal + ' 🪙');
    sfx('arrive'); refreshAll();
  }
  function endShift() {
    var r = E.settleShift(state, shift);
    shift = null; save();
    if (!r.ok) { refreshAll(); return; }
    sfx('cash');
    try {
      if (window.ArcadePassport) window.ArcadePassport.submitResult({
        game: 'midnight-diner', score: r.earned,
        medal: r.stars >= 3 ? 'gold' : r.stars === 2 ? 'silver' : r.stars === 1 ? 'bronze' : undefined,
        completed: r.stars >= 1
      });
    } catch (e) { /* passport optional */ }
    var stars = '⭐'.repeat(r.stars) + '☆'.repeat(3 - r.stars);
    var storyHtml = r.story.map(function (ch) {
      return '<p>📜 <b>' + ch.title + '</b> complete! +' + ch.reward + ' 🪙<br><small>' + ch.text + '</small></p>';
    }).join('');
    showModal('<h2>Shift over</h2><div class="stars">' + stars + '</div>' +
      '<p>Earned <b>' + r.earned + ' 🪙</b> (tips ' + r.tips + ') · goal ' + r.goal + '<br>' +
      'Served ' + r.served + ' · lost ' + r.lost + '<br>' +
      'Wages −' + r.wages + ' · ingredients −' + r.ingredients + ' · <b>net ' + (r.net >= 0 ? '+' : '') + r.net + ' 🪙</b></p>' +
      storyHtml +
      '<button class="big" id="m-next">Day ' + state.day + ' — next shift ▶</button>' +
      '<button class="big" id="m-close" style="background:#232c5c">Back to the floor</button>');
    $('m-next').onclick = function () { hideModal(); startShift(); };
    $('m-close').onclick = function () { hideModal(); refreshAll(); };
    refreshAll();
  }

  /* ---------- modals ---------- */
  function showModal(html) { $('modal').innerHTML = html; $('modal-back').classList.remove('hidden'); }
  function hideModal() { $('modal-back').classList.add('hidden'); }
  $('modal-back').addEventListener('click', function (e) { if (e.target === this) hideModal(); });

  function venuesModal() {
    var rows = Object.keys(E.VENUES).map(function (id) {
      var v = E.VENUES[id], open = state.venues[id];
      return '<div class="row"><div>' + v.icon + ' <b>' + v.name + '</b><small>' + v.tagline + '<br>' +
        v.menu.length + ' dishes · ' + v.stations.length + ' stations</small></div>' +
        (open
          ? '<button class="buy" data-venue="' + id + '">' + (venue === id ? 'Here ✓' : 'Go →') + '</button>'
          : '<button class="buy" data-unlock="' + id + '" ' + (state.coins < v.unlockCost ? 'disabled' : '') +
            '>Unlock ' + v.unlockCost + ' 🪙</button>') + '</div>';
    }).join('');
    showModal('<h2>🏪 Venues</h2><p>Three kitchens on the Midnight Mile. New venues bring new menus, stations and hungrier customers.</p>' + rows +
      '<button class="big" id="m-close">Close</button>');
    $('m-close').onclick = hideModal;
    Array.prototype.forEach.call(document.querySelectorAll('[data-venue]'), function (b) {
      b.onclick = function () {
        if (shift) { toast('Finish the shift first'); return; }
        venue = b.getAttribute('data-venue'); hideModal(); refreshAll();
        toast(E.VENUES[venue].icon + ' ' + E.VENUES[venue].name);
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-unlock]'), function (b) {
      b.onclick = function () {
        var r = E.unlockVenue(state, b.getAttribute('data-unlock'));
        toast(r.ok ? 'Unlocked! 🎉' : r.why); save(); refreshAll(); venuesModal();
      };
    });
  }
  function upgradesModal() {
    var rows = Object.keys(E.UPGRADES).map(function (id) {
      var u = E.UPGRADES[id], lvl = state.upgrades[id];
      return '<div class="row"><div>' + u.icon + ' <b>' + u.name + '</b> Lv' + lvl + '/' + u.max +
        '<small>' + u.desc + '</small></div>' +
        (lvl >= u.max ? '<span>MAX</span>'
          : '<button class="buy" data-up="' + id + '" ' + (state.coins < u.costs[lvl] ? 'disabled' : '') +
            '>' + u.costs[lvl] + ' 🪙</button>') + '</div>';
    }).join('');
    showModal('<h2>🔨 Upgrades</h2><p>Coins: <b>' + state.coins + ' 🪙</b> — earned only, as always.</p>' + rows +
      '<button class="big" id="m-close">Close</button>');
    $('m-close').onclick = hideModal;
    Array.prototype.forEach.call(document.querySelectorAll('[data-up]'), function (b) {
      b.onclick = function () {
        var r = E.buyUpgrade(state, b.getAttribute('data-up'));
        toast(r.ok ? 'Upgraded to Lv' + r.level + ' 🎉' : r.why); save(); refreshAll(); upgradesModal();
      };
    });
  }
  function staffModal() {
    var rows = Object.keys(E.STAFF).map(function (id) {
      var st = E.STAFF[id], lvl = state.staff[id];
      return '<div class="row"><div>' + st.icon + ' <b>' + st.name + '</b> Lv' + lvl + '/3' +
        '<small>' + st.desc + (lvl ? '<br>Wage ' + st.wage[lvl - 1] + ' 🪙/shift' : '') + '</small></div>' +
        (lvl >= 3 ? '<span>MAX</span>'
          : '<button class="buy" data-hire="' + id + '" ' + (state.coins < st.hire[lvl] ? 'disabled' : '') +
            (lvl ? 'Train ' : 'Hire ') + st.hire[lvl] + ' 🪙</button>') + '</div>';
    }).join('');
    showModal('<h2>👥 Staff</h2><p>Staff work every shift and draw wages at close (' +
      E.wagesPerShift(state) + ' 🪙/shift now). A sous-chef cooks what tables need; a waiter serves the tray.</p>' + rows +
      '<button class="big" id="m-close">Close</button>');
    $('m-close').onclick = hideModal;
    Array.prototype.forEach.call(document.querySelectorAll('[data-hire]'), function (b) {
      b.onclick = function () {
        var r = E.hireStaff(state, b.getAttribute('data-hire'));
        toast(r.ok ? 'Level ' + r.level + ' 🎉' : r.why); save(); refreshAll(); staffModal();
      };
    });
  }
  function storyModal() {
    var rows = E.STORY.map(function (ch) {
      var done = state.storyDone.indexOf(ch.id) >= 0;
      var next = !done && E.STORY.filter(function (c) { return state.storyDone.indexOf(c.id) < 0; })[0] === ch;
      return '<div class="row"><div>' + (done ? '✅' : next ? '▶️' : '🔒') + ' <b>' + ch.title + '</b>' +
        '<small>' + ch.text + '</small></div><span>' + ch.reward + ' 🪙</span></div>';
    }).join('');
    showModal('<h2>📜 The Midnight Mile</h2><p>Aunt Rosa’s diner, Kenji’s sushi counter, Colette’s patisserie — and the Velvet Fork across the street.</p>' + rows +
      '<button class="big" id="m-close">Close</button>');
    $('m-close').onclick = hideModal;
  }
  function helpModal() {
    showModal('<h2>❓ How to play</h2>' +
      '<p>▶ Start a shift. Customers sit and order — the bubble shows their dishes and a patience ring.</p>' +
      '<p>🍳 Tap a dish button (glowing = needed) to cook it at its station. Ready dishes land on the tray; leave them too long and they go cold.</p>' +
      '<p>🍽️ Tap a table to serve everything ready for them. Fast service = bigger tips. Empty patience = they walk out.</p>' +
      '<p>🚶 Or walk the floor: joystick / WASD, press <b>Use</b> near a table to serve, near a station to cook what’s needed.</p>' +
      '<p>🥫 Stock runs out — tap a dish at 0 stock to restock. Ingredient costs come out at close. Hire staff, upgrade the kitchen, unlock Sushi Moon and Patisserie Lune.</p>' +
      '<p>⭐ Beat the coin goal for stars. Wages and ingredients come out at close. No offline earnings — the diner only earns while you work it.</p>' +
      '<button class="big" id="m-close">Let’s cook</button>');
    $('m-close').onclick = hideModal;
  }

  document.querySelectorAll('#actions button').forEach(function (b) {
    b.onclick = function () {
      var act = b.getAttribute('data-act');
      if (act === 'venues') venuesModal();
      else if (act === 'upgrades') upgradesModal();
      else if (act === 'staff') staffModal();
      else if (act === 'story') storyModal();
      else if (act === 'help') helpModal();
      else if (act === 'sound') { soundOn = !soundOn; b.textContent = soundOn ? '🔊' : '🔇'; }
    };
  });

  /* ---------- input ---------- */
  window.addEventListener('keydown', function (e) { keys[e.key.toLowerCase()] = true; if (e.key === 'e' || e.key === 'E' || e.key === ' ') interact(); });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  var joy = $('joy'), knob = $('joy-knob'), joyId = null;
  function joyMove(e) {
    var r = joy.getBoundingClientRect();
    var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    var m = Math.hypot(dx, dy), max = r.width / 2 - 8;
    if (m > max) { dx *= max / m; dy *= max / m; }
    knob.style.left = (32 + dx) + 'px'; knob.style.top = (32 + dy) + 'px';
    joyVec.x = dx / max; joyVec.y = dy / max;
  }
  joy.addEventListener('pointerdown', function (e) { joyId = e.pointerId; joy.setPointerCapture(joyId); joyMove(e); });
  joy.addEventListener('pointermove', function (e) { if (e.pointerId === joyId) joyMove(e); });
  function joyEnd() { joyId = null; joyVec.x = joyVec.y = 0; knob.style.left = '32px'; knob.style.top = '32px'; }
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);

  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  }
  canvas.addEventListener('pointerdown', function (e) {
    var p = toWorld(e);
    avatar.tx = p.x; avatar.ty = p.y;
    if (!shift) return;
    /* tap table -> serve */
    var served = false;
    shift.customers.forEach(function (c) {
      var tp = tablePos(c.table);
      if (Math.hypot(p.x - tp.x, p.y - tp.y) < 78) {
        var r = E.serve(state, shift, c.id);
        if (r.ok) { floater(tp.x, tp.y - 70, '+' + r.paid + ' 🪙', '#ffd97a'); }
        else toast(r.why);
        served = true;
      }
    });
    if (served) { refreshAll(); return; }
    /* tap station -> cook needed dish there */
    var pos = stationPos(), need = E.neededDishes(shift);
    Object.keys(pos).forEach(function (id) {
      if (Math.hypot(p.x - pos[id].x, p.y - pos[id].y) < 62) {
        var dish = E.menuFor(state, venue).filter(function (d) {
          return d.station === id && need[d.id] > 0;
        })[0] || E.menuFor(state, venue).filter(function (d) { return d.station === id; })[0];
        if (dish) {
          var r = (shift.stock[dish.id] || 0) > 0 ? E.startCook(state, shift, dish.id)
                                                  : E.restock(state, shift, dish.id);
          if (!r.ok) toast(r.why);
          refreshAll();
        }
      }
    });
  });

  function interact() {
    if (!shift) { startShift(); return; }
    var best = null, bestD = 130;
    shift.customers.forEach(function (c) {
      var tp = tablePos(c.table), d = Math.hypot(avatar.x - tp.x, avatar.y - tp.y);
      if (d < bestD) { bestD = d; best = { kind: 'table', c: c, tp: tp }; }
    });
    var pos = stationPos();
    Object.keys(pos).forEach(function (id) {
      var d = Math.hypot(avatar.x - pos[id].x, avatar.y - pos[id].y);
      if (d < bestD) { bestD = d; best = { kind: 'station', id: id }; }
    });
    if (!best) { toast('Walk to a table or station'); return; }
    if (best.kind === 'table') {
      var r = E.serve(state, shift, best.c.id);
      if (r.ok) floater(best.tp.x, best.tp.y - 70, '+' + r.paid + ' 🪙', '#ffd97a');
      else toast(r.why);
    } else {
      var need = E.neededDishes(shift);
      var dish = E.menuFor(state, venue).filter(function (d) {
        return d.station === best.id && need[d.id] > 0;
      })[0];
      if (!dish) { toast('Nothing needed from ' + E.STATIONS[best.id].name); return; }
      var r2 = (shift.stock[dish.id] || 0) > 0 ? E.startCook(state, shift, dish.id)
                                               : E.restock(state, shift, dish.id);
      if (!r2.ok) toast(r2.why);
    }
    refreshAll();
  }
  $('btn-interact').addEventListener('click', interact);

  function floater(x, y, text, color) { floaters.push({ x: x, y: y, text: text, color: color, t: 0 }); }

  /* ---------- draw ---------- */
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function draw() {
    var scaleX = canvas.width / W, scaleY = canvas.height / H;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    var th = THEMES[venue];
    /* floor checker */
    for (var gx = 0; gx < 12; gx++) for (var gy = 0; gy < 8; gy++) {
      ctx.fillStyle = (gx + gy) % 2 ? th.floor : th.floor2;
      ctx.fillRect(gx * 80, gy * 75, 80, 75);
    }
    /* kitchen wall */
    ctx.fillStyle = th.wall; ctx.fillRect(0, 0, W, 150);
    ctx.fillStyle = th.accent; ctx.fillRect(0, 150, W, 5);
    ctx.font = 'bold 30px Georgia'; ctx.textAlign = 'center';
    ctx.fillStyle = th.neon;
    ctx.shadowColor = th.accent; ctx.shadowBlur = 16;
    ctx.fillText(E.VENUES[venue].icon + ' ' + E.VENUES[venue].name.toUpperCase(), W / 2, 42);
    ctx.shadowBlur = 0;
    /* stations */
    var pos = stationPos();
    Object.keys(pos).forEach(function (id) {
      var p = pos[id];
      ctx.fillStyle = '#232c5c'; roundRect(p.x - 52, p.y - 26, 104, 62, 12); ctx.fill();
      ctx.strokeStyle = '#8a6d2f'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '26px serif'; ctx.fillText(E.STATIONS[id].icon, p.x, p.y + 4);
      ctx.font = '13px Georgia'; ctx.fillStyle = '#cfd6f2';
      ctx.fillText(E.STATIONS[id].name, p.x, p.y + 26);
      if (shift) {
        var cooking = shift.cooking.filter(function (c) { return c.station === id; });
        cooking.forEach(function (c, i) {
          var d = E.dishById(venue, c.dishId);
          var cx = p.x - 30 + i * 30, cy = p.y - 44;
          ctx.font = '22px serif'; ctx.fillText(d.icon, cx, cy);
          ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(cx - 14, cy + 5, 28, 5);
          ctx.fillStyle = '#ffd97a'; ctx.fillRect(cx - 14, cy + 5, 28 * Math.min(1, c.t / c.total), 5);
        });
      }
    });
    /* tables + customers */
    var n = E.tableCount(state);
    for (var i = 0; i < n; i++) {
      var tp = tablePos(i);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(tp.x, tp.y + 34, 58, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = th.table;
      ctx.beginPath(); ctx.ellipse(tp.x, tp.y, 56, 34, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c9a44c'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '18px serif'; ctx.fillText('🕯️', tp.x, tp.y + 6);
    }
    if (shift) shift.customers.forEach(function (c) {
      var tp = tablePos(c.table);
      ctx.font = '44px serif'; ctx.fillText(c.icon, tp.x, tp.y - 34);
      /* order bubble */
      var bw = 26 + c.order.length * 34;
      ctx.fillStyle = 'rgba(245,236,215,.96)';
      roundRect(tp.x - bw / 2, tp.y - 118, bw, 46, 12); ctx.fill();
      ctx.font = '26px serif';
      c.order.forEach(function (id, k) {
        ctx.fillText(E.dishById(venue, id).icon, tp.x - bw / 2 + 30 + k * 34, tp.y - 86);
      });
      /* patience bar */
      var frac = Math.max(0, c.patience / c.patienceMax);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(tp.x - bw / 2, tp.y - 68, bw, 7);
      ctx.fillStyle = frac > 0.5 ? '#58c472' : frac > 0.25 ? '#f2c230' : '#e23b4e';
      ctx.fillRect(tp.x - bw / 2, tp.y - 68, bw * frac, 7);
    });
    /* staff */
    if (state.staff.cook) { ctx.font = '36px serif'; ctx.fillText('👨‍🍳', 60, 205); }
    if (state.staff.waiter) { ctx.font = '36px serif'; ctx.fillText('🤵', W - 60, 205); }
    /* avatar */
    ctx.fillStyle = 'rgba(0,0,0,.4)';
    ctx.beginPath(); ctx.ellipse(avatar.x, avatar.y + 26, 26, 9, 0, 0, 7); ctx.fill();
    ctx.font = '46px serif'; ctx.fillText('🧑‍🍳', avatar.x, avatar.y + 14);
    /* floaters */
    floaters = floaters.filter(function (f) { return f.t < 1.4; });
    floaters.forEach(function (f) {
      ctx.font = 'bold 24px Georgia';
      ctx.fillStyle = f.color; ctx.globalAlpha = 1 - f.t / 1.4;
      ctx.fillText(f.text, f.x, f.y - f.t * 46);
      ctx.globalAlpha = 1;
    });
    if (!shift) {
      ctx.font = '20px Georgia'; ctx.fillStyle = '#cfd6f2';
      ctx.fillText('The floor is quiet… start the shift when ready.', W / 2, 545);
    }
  }

  /* ---------- loop ---------- */
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    /* avatar movement */
    var mx = joyVec.x, my = joyVec.y;
    if (keys['a'] || keys['arrowleft']) mx -= 1;
    if (keys['d'] || keys['arrowright']) mx += 1;
    if (keys['w'] || keys['arrowup']) my -= 1;
    if (keys['s'] || keys['arrowdown']) my += 1;
    if (mx || my) {
      var m = Math.hypot(mx, my) || 1;
      avatar.x += mx / m * 260 * dt; avatar.y += my / m * 260 * dt;
      avatar.tx = avatar.x; avatar.ty = avatar.y;
    } else {
      var dx = avatar.tx - avatar.x, dy = avatar.ty - avatar.y, dist = Math.hypot(dx, dy);
      if (dist > 6) { avatar.x += dx / dist * Math.min(dist, 260 * dt); avatar.y += dy / dist * Math.min(dist, 260 * dt); }
    }
    avatar.x = Math.max(36, Math.min(W - 36, avatar.x));
    avatar.y = Math.max(180, Math.min(H - 30, avatar.y));
    floaters.forEach(function (f) { f.t += dt; });

    if (shift) {
      var before = shift.events.length;
      E.tick(state, shift, dt);
      var evs = shift.events.splice(0, shift.events.length);
      var dirty = evs.length > 0;
      evs.forEach(function (ev) {
        sfx(ev.kind);
        if (ev.kind === 'left') toast('A customer walked out! 😠');
        if (ev.kind === 'cold') toast('A dish went cold 🥶');
      });
      void before;
      if (shift.done) { draw(); endShift(); return; }
      if (dirty || Math.floor(ts / 500) !== Math.floor((ts - dt * 1000) / 500)) refreshAll();
    }
    draw();
  }

  resize(); refreshAll();
  requestAnimationFrame(frame);
  if (state.stats.shifts === 0) setTimeout(helpModal, 400);
})();
