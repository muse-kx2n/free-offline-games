/* Midnight Diner — cooking time-management engine (midnight-diner-1)
   Pure logic, no DOM. Browser global + Node export.
   Council economy caps: dish price <= 1.3x ingredient cost, tip <= 38% of
   price, so total payment <= 1.8x ingredient cost. Earned currency only,
   no offline earnings (active shifts only), idempotent settlement. */
(function (global) {
  'use strict';
  var MARKER = 'midnight-diner-1';
  var SAVE_KEY = 'midnight-diner-save-v1';
  var TIP_MAX = 0.38;            // of price
  var PRICE_CAP = 1.3;           // x ingredient cost
  var TOTAL_CAP = 1.8;           // x ingredient cost incl. tip

  var STATIONS = {
    grill:   { name: 'Grill',    icon: '🔥' },
    fryer:   { name: 'Fryer',    icon: '🍟' },
    griddle: { name: 'Griddle',  icon: '🥞' },
    blender: { name: 'Blender',  icon: '🥤' },
    cold:    { name: 'Cold Bar', icon: '🥗' },
    stove:   { name: 'Stove',    icon: '🍲' },
    oven:    { name: 'Oven',     icon: '♨️' },
    rice:    { name: 'Rice Bar', icon: '🍚' },
    drinks:  { name: 'Drinks',   icon: '☕' }
  };

  /* price is derived: round(cost * 1.25) — always under PRICE_CAP */
  function dish(id, name, icon, station, cost, cook, unlockDay) {
    return { id: id, name: name, icon: icon, station: station, cost: cost,
             price: Math.floor(cost * 1.25), cook: cook, unlockDay: unlockDay || 1 };
  }

  var VENUES = {
    diner: {
      id: 'diner', name: 'Midnight Diner', icon: '🍔', unlockCost: 0,
      tagline: 'Aunt Rosa’s neon diner, open all night.',
      stations: ['grill', 'fryer', 'griddle', 'blender', 'cold', 'stove', 'oven'],
      menu: [
        dish('burger', 'Moon Burger', '🍔', 'grill', 16, 6),
        dish('fries', 'Star Fries', '🍟', 'fryer', 8, 4),
        dish('pancakes', 'Night Pancakes', '🥞', 'griddle', 10, 5),
        dish('shake', 'Comet Shake', '🥤', 'blender', 9, 3),
        dish('salad', 'Garden Salad', '🥗', 'cold', 11, 3),
        dish('soup', 'Tomato Soup', '🍲', 'stove', 12, 7, 2),
        dish('steak', 'Midnight Steak', '🥩', 'grill', 28, 10, 3),
        dish('pie', 'Moon Pie', '🥧', 'oven', 14, 8, 4)
      ]
    },
    sushi: {
      id: 'sushi', name: 'Sushi Moon', icon: '🍣', unlockCost: 600,
      tagline: 'Kenji’s quiet counter under paper lanterns.',
      stations: ['rice', 'cold', 'fryer', 'stove', 'drinks'],
      menu: [
        dish('nigiri', 'Salmon Nigiri', '🍣', 'rice', 18, 5),
        dish('maki', 'Moon Maki', '🍙', 'rice', 14, 6),
        dish('sashimi', 'Sashimi Plate', '🐟', 'cold', 26, 4),
        dish('miso', 'Miso Soup', '🍵', 'stove', 8, 4),
        dish('tempura', 'Prawn Tempura', '🍤', 'fryer', 20, 7, 2),
        dish('ramen', 'Midnight Ramen', '🍜', 'stove', 22, 9, 3),
        dish('tea', 'Jasmine Tea', '🫖', 'drinks', 6, 2)
      ]
    },
    patisserie: {
      id: 'patisserie', name: 'Patisserie Lune', icon: '🧁', unlockCost: 1500,
      tagline: 'Colette’s brass-and-marble cake salon.',
      stations: ['oven', 'cold', 'drinks', 'stove'],
      menu: [
        dish('croissant', 'Butter Croissant', '🥐', 'oven', 10, 6),
        dish('eclair', 'Chocolate Éclair', '🍫', 'cold', 14, 5),
        dish('tart', 'Berry Tart', '🫐', 'oven', 18, 8),
        dish('macaron', 'Macaron Box', '🌸', 'cold', 20, 6, 2),
        dish('souffle', 'Moon Soufflé', '🍮', 'oven', 24, 10, 3),
        dish('chocolat', 'Hot Chocolate', '☕', 'drinks', 9, 3),
        dish('creme', 'Crème Brûlée', '🔥', 'stove', 22, 9, 4)
      ]
    }
  };

  var CUSTOMER_TYPES = [
    { id: 'regular',  name: 'Regular',  icon: '🧑', patience: 1.0, tip: 1.0, weight: 55 },
    { id: 'impatient',name: 'In a Hurry', icon: '🏃', patience: 0.62, tip: 1.5, weight: 15 },
    { id: 'foodie',   name: 'Foodie',   icon: '🤤', patience: 1.15, tip: 1.35, weight: 15 },
    { id: 'kid',      name: 'Kid',      icon: '🧒', patience: 0.85, tip: 0.6, weight: 10 },
    { id: 'critic',   name: 'Critic',   icon: '🎩', patience: 1.3, tip: 1.8, weight: 5 }
  ];

  var UPGRADES = {
    tables:  { name: 'Extra Tables', icon: '🪑', max: 3, costs: [200, 450, 900],
               desc: '+1 table each level (more customers at once)' },
    kitchen: { name: 'Kitchen Gear', icon: '👨‍🍳', max: 3, costs: [250, 550, 1100],
               desc: 'Cook 20% faster per level, +1 slot per station at Lv2' },
    decor:   { name: 'Cosy Decor', icon: '🛋️', max: 3, costs: [180, 400, 850],
               desc: 'Customers 15% more patient per level' },
    tray:    { name: 'Big Tray', icon: '🍽️', max: 2, costs: [150, 400],
               desc: '+3 tray spaces per level' },
    pantry:  { name: 'Big Pantry', icon: '🥫', max: 2, costs: [150, 350],
               desc: 'Cheaper restock bundles, fewer stock-outs' }
  };

  var STAFF = {
    cook:   { name: 'Sous-Chef', icon: '👨‍🍳', hire: [300, 700, 1400], wage: [18, 30, 45],
              desc: 'Auto-starts cooking the oldest needed dish' },
    waiter: { name: 'Waiter', icon: '🤵', hire: [300, 700, 1400], wage: [16, 28, 42],
              desc: 'Auto-serves ready dishes to waiting tables' }
  };

  var STORY = [
    { id: 's1', title: 'The Keys to the Diner', text: 'Aunt Rosa hands you the Midnight Diner. Serve 8 customers.',
      check: function (s) { return s.stats.served >= 8; }, reward: 80 },
    { id: 's2', title: 'First Regulars', text: 'The night-bus drivers keep coming back. Earn 300 coins total.',
      check: function (s) { return s.stats.earned >= 300; }, reward: 100 },
    { id: 's3', title: 'The Velvet Fork', text: 'A rival restaurant opens across the street. Earn a 3-star shift.',
      check: function (s) { return s.stats.bestStars >= 3; }, reward: 150 },
    { id: 's4', title: 'Soup Weather', text: 'Rainy season. Serve 40 customers in total.',
      check: function (s) { return s.stats.served >= 40; }, reward: 180 },
    { id: 's5', title: 'Kenji’s Offer', text: 'Chef Kenji will teach you sushi — if you can afford the counter. Unlock Sushi Moon.',
      check: function (s) { return !!s.venues.sushi; }, reward: 200 },
    { id: 's6', title: 'Knife Skills', text: 'Kenji nods approvingly. Serve 100 customers in total.',
      check: function (s) { return s.stats.served >= 100; }, reward: 250 },
    { id: 's7', title: 'A Critic Visits', text: 'Word travels. Earn 2,500 coins total.',
      check: function (s) { return s.stats.earned >= 2500; }, reward: 300 },
    { id: 's8', title: 'Colette’s Salon', text: 'Patissière Colette offers her marble salon. Unlock Patisserie Lune.',
      check: function (s) { return !!s.venues.patisserie; }, reward: 400 },
    { id: 's9', title: 'Three Kitchens', text: 'Run a shift in every venue.',
      check: function (s) { return s.stats.venuesRun.diner && s.stats.venuesRun.sushi && s.stats.venuesRun.patisserie; }, reward: 450 },
    { id: 's10', title: 'The Night Festival', text: 'The whole street eats at your tables. Serve 250 customers.',
      check: function (s) { return s.stats.served >= 250; }, reward: 600 },
    { id: 's11', title: 'Velvet Fork Falls', text: 'Your rival closes; their chef asks for a job. Earn 8,000 coins total.',
      check: function (s) { return s.stats.earned >= 8000; }, reward: 800 },
    { id: 's12', title: 'Legend of the Midnight Mile', text: 'Three venues, one legend. Earn 15,000 coins total.',
      check: function (s) { return s.stats.earned >= 15000; }, reward: 1500 }
  ];

  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function newGame() {
    return {
      v: 1, coins: 220, day: 1, reputation: 0,
      venues: { diner: true, sushi: false, patisserie: false },
      upgrades: { tables: 0, kitchen: 0, decor: 0, tray: 0, pantry: 0 },
      staff: { cook: 0, waiter: 0 },
      storyDone: [], settledShifts: [], ledger: [], bailoutDay: 0,
      stats: { served: 0, lost: 0, earned: 0, shifts: 0, bestStars: 0, cooked: 0,
               wasted: 0, venuesRun: { diner: 0, sushi: 0, patisserie: 0 } }
    };
  }

  function ledgerPush(s, tx, amount, why) {
    if (s.ledger.some(function (e) { return e.tx === tx; })) return false;
    s.ledger.push({ tx: tx, amount: amount, why: why, day: s.day });
    if (s.ledger.length > 300) s.ledger = s.ledger.slice(-300);
    s.coins += amount;
    return true;
  }

  function menuFor(s, venueId) {
    return VENUES[venueId].menu.filter(function (d) { return d.unlockDay <= s.day; });
  }
  function dishById(venueId, id) {
    var m = VENUES[venueId].menu;
    for (var i = 0; i < m.length; i++) if (m[i].id === id) return m[i];
    return null;
  }
  function tableCount(s) { return 3 + s.upgrades.tables; }
  function trayCapacity(s) { return 4 + s.upgrades.tray * 3; }
  function stationSlots(s) { return s.upgrades.kitchen >= 2 ? 3 : 2; }
  function cookSpeed(s) { return 1 + s.upgrades.kitchen * 0.2; }
  function patienceMul(s) { return 1 + s.upgrades.decor * 0.15; }
  function wagesPerShift(s) {
    var w = 0;
    if (s.staff.cook) w += STAFF.cook.wage[s.staff.cook - 1];
    if (s.staff.waiter) w += STAFF.waiter.wage[s.staff.waiter - 1];
    return w;
  }
  /* shift length + customer flow scale gently with day */
  function shiftPlan(s, venueId) {
    var day = s.day;
    return {
      seconds: 105,
      goal: Math.round((200 + day * 30) * (venueId === 'diner' ? 1 : venueId === 'sushi' ? 1.35 : 1.6)),
      arriveEvery: clamp(9.5 - day * 0.35, 4.2, 9.5),
      maxOrder: day >= 4 ? 3 : 2
    };
  }

  var shiftSeq = 0;
  function startShift(s, venueId, seed) {
    if (!VENUES[venueId] || !s.venues[venueId]) return null;
    var plan = shiftPlan(s, venueId);
    var rand = rng(seed == null ? (Date.now() % 2147483647) : seed);
    var stock = {};
    VENUES[venueId].menu.forEach(function (d) { stock[d.id] = 6 + s.upgrades.pantry * 4; });
    return {
      id: 'shift-' + s.day + '-' + venueId + '-' + (++shiftSeq) + '-' + Math.floor(rand() * 1e9),
      venue: venueId, day: s.day, t: 0, seconds: plan.seconds, goal: plan.goal,
      arriveEvery: plan.arriveEvery, maxOrder: plan.maxOrder, nextArrive: 0.5,
      rand: rand, customers: [], cooking: [], tray: [], stock: stock,
      earned: 0, tips: 0, served: 0, lost: 0, cooked: 0, wasted: 0,
      restockSpent: 0, ingredientSpent: 0, done: false, events: [], custSeq: 0, dishSeq: 0,
      staffTimer: 0, criticServed: 0
    };
  }

  function pickType(rand) {
    var total = CUSTOMER_TYPES.reduce(function (t, c) { return t + c.weight; }, 0);
    var r = rand() * total;
    for (var i = 0; i < CUSTOMER_TYPES.length; i++) {
      r -= CUSTOMER_TYPES[i].weight;
      if (r <= 0) return CUSTOMER_TYPES[i];
    }
    return CUSTOMER_TYPES[0];
  }

  function arrive(s, sh) {
    var seated = sh.customers.filter(function (c) { return c.state === 'waiting'; }).length;
    if (seated >= tableCount(s)) return null;
    var menu = menuFor(s, sh.venue);
    var type = pickType(sh.rand);
    var n = 1 + Math.floor(sh.rand() * sh.maxOrder);
    if (type.id === 'foodie') n = Math.min(3, n + 1);
    var order = [];
    for (var i = 0; i < n; i++) order.push(menu[Math.floor(sh.rand() * menu.length)].id);
    var patience = 46 * type.patience * patienceMul(s);
    var c = { id: ++sh.custSeq, type: type.id, icon: type.icon, name: type.name,
              order: order, servedItems: [], patience: patience, patienceMax: patience,
              state: 'waiting', table: seated };
    sh.customers.push(c);
    sh.events.push({ kind: 'arrive', id: c.id });
    return c;
  }

  function neededDishes(sh) {
    var need = {};
    sh.customers.forEach(function (c) {
      if (c.state !== 'waiting') return;
      c.order.forEach(function (id) { need[id] = (need[id] || 0) + 1; });
    });
    sh.tray.forEach(function (d) { if (need[d.dishId]) need[d.dishId]--; });
    sh.cooking.forEach(function (d) { if (need[d.dishId]) need[d.dishId]--; });
    return need;
  }

  function startCook(s, sh, dishId) {
    if (sh.done) return { ok: false, why: 'shift over' };
    var d = dishById(sh.venue, dishId);
    if (!d || d.unlockDay > s.day) return { ok: false, why: 'not on menu' };
    var busy = sh.cooking.filter(function (c) { return c.station === d.station; }).length;
    if (busy >= stationSlots(s)) return { ok: false, why: 'station busy' };
    if (sh.tray.length + sh.cooking.length >= trayCapacity(s) + stationSlots(s) * 2)
      return { ok: false, why: 'no counter space' };
    if ((sh.stock[dishId] || 0) <= 0) return { ok: false, why: 'out of stock — restock' };
    sh.stock[dishId]--; sh.ingredientSpent += d.cost;
    var item = { uid: ++sh.dishSeq, dishId: dishId, station: d.station,
                 t: 0, total: d.cook / cookSpeed(s), ready: false, burn: 0 };
    sh.cooking.push(item);
    sh.events.push({ kind: 'cook', dishId: dishId });
    return { ok: true, item: item };
  }

  function restock(s, sh, dishId) {
    var d = dishById(sh.venue, dishId);
    if (!d) return { ok: false, why: 'unknown dish' };
    var bundle = 5 + s.upgrades.pantry * 3;
    var cost = 0; // delivery is free; ingredients are charged per dish cooked
    sh.stock[dishId] = (sh.stock[dishId] || 0) + bundle;
    sh.events.push({ kind: 'restock', dishId: dishId });
    return { ok: true, bundle: bundle, cost: cost };
  }

  /* payment for one dish: price + tip by remaining patience, capped */
  function paymentFor(d, patienceFrac, typeTip) {
    var tip = Math.round(d.price * TIP_MAX * clamp(patienceFrac, 0, 1) * (typeTip || 1));
    tip = Math.min(tip, Math.round(d.price * TIP_MAX));
    var total = Math.min(d.price + tip, Math.floor(d.cost * TOTAL_CAP));
    return { price: d.price, tip: total - d.price, total: total };
  }

  function serve(s, sh, customerId) {
    var c = null;
    sh.customers.forEach(function (x) { if (x.id === customerId) c = x; });
    if (!c || c.state !== 'waiting') return { ok: false, why: 'no such customer' };
    var type = CUSTOMER_TYPES.filter(function (t) { return t.id === c.type; })[0];
    var servedNow = 0, paid = 0;
    for (var i = c.order.length - 1; i >= 0; i--) {
      var dishId = c.order[i];
      var ti = -1;
      for (var j = 0; j < sh.tray.length; j++) if (sh.tray[j].dishId === dishId) { ti = j; break; }
      if (ti < 0) continue;
      sh.tray.splice(ti, 1);
      c.order.splice(i, 1);
      c.servedItems.push(dishId);
      var pay = paymentFor(dishById(sh.venue, dishId), c.patience / c.patienceMax, type.tip);
      sh.earned += pay.total; sh.tips += pay.tip; paid += pay.total; servedNow++;
      c.patience = Math.min(c.patienceMax, c.patience + 6); // food calms them
    }
    if (!servedNow) return { ok: false, why: 'nothing ready for them' };
    sh.events.push({ kind: 'serve', id: c.id, paid: paid });
    if (c.order.length === 0) {
      c.state = 'happy'; sh.served++;
      if (c.type === 'critic') sh.criticServed++;
      sh.events.push({ kind: 'happy', id: c.id });
    }
    return { ok: true, served: servedNow, paid: paid, complete: c.order.length === 0 };
  }

  function trashDish(sh, uid) {
    var i = sh.tray.findIndex(function (d) { return d.uid === uid; });
    if (i < 0) return false;
    sh.tray.splice(i, 1); sh.wasted++;
    sh.events.push({ kind: 'trash' });
    return true;
  }

  function staffAct(s, sh) {
    if (s.staff.cook) {
      var need = neededDishes(sh);
      var oldest = null;
      sh.customers.forEach(function (c) {
        if (c.state === 'waiting' && !oldest)
          c.order.forEach(function (id) { if (!oldest && need[id] > 0) oldest = id; });
      });
      if (oldest) startCook(s, sh, oldest);
      if (s.staff.cook >= 3) { // master chef starts a second dish
        var need2 = neededDishes(sh), second = null;
        Object.keys(need2).forEach(function (id) { if (!second && need2[id] > 0) second = id; });
        if (second) startCook(s, sh, second);
      }
    }
    if (s.staff.waiter) {
      sh.customers.slice().forEach(function (c) {
        if (c.state === 'waiting') serve(s, sh, c.id);
      });
    }
  }

  function tick(s, sh, dt) {
    if (sh.done) return sh;
    dt = clamp(dt, 0, 1);
    sh.t += dt;
    sh.nextArrive -= dt;
    if (sh.nextArrive <= 0 && sh.t < sh.seconds - 8) {
      arrive(s, sh);
      sh.nextArrive = sh.arriveEvery * (0.7 + sh.rand() * 0.6);
    }
    /* cooking -> tray, then burn if left */
    for (var i = sh.cooking.length - 1; i >= 0; i--) {
      var item = sh.cooking[i];
      item.t += dt;
      if (!item.ready && item.t >= item.total) {
        item.ready = true; item.burn = 0; sh.cooked++;
        sh.cooking.splice(i, 1);
        if (sh.tray.length < trayCapacity(s)) {
          sh.tray.push(item);
          sh.events.push({ kind: 'ready', dishId: item.dishId });
        } else { sh.wasted++; sh.events.push({ kind: 'waste', dishId: item.dishId }); }
      }
    }
    for (var j = sh.tray.length - 1; j >= 0; j--) {
      sh.tray[j].burn += dt;
      if (sh.tray[j].burn > 26) { // goes cold
        sh.events.push({ kind: 'cold', dishId: sh.tray[j].dishId });
        sh.tray.splice(j, 1); sh.wasted++;
      }
    }
    /* patience */
    sh.customers.forEach(function (c) {
      if (c.state !== 'waiting') return;
      c.patience -= dt;
      if (c.patience <= 0) {
        c.state = 'left'; sh.lost++;
        sh.events.push({ kind: 'left', id: c.id });
      }
    });
    sh.customers = sh.customers.filter(function (c) { return c.state === 'waiting'; });
    /* staff act on a cadence, faster at higher level */
    sh.staffTimer -= dt;
    if (sh.staffTimer <= 0) {
      staffAct(s, sh);
      var lvl = Math.max(s.staff.cook, s.staff.waiter, 1);
      sh.staffTimer = 2.6 - lvl * 0.5;
    }
    if (sh.t >= sh.seconds) sh.done = true;
    return sh;
  }

  function starsFor(sh) {
    if (sh.earned >= sh.goal * 1.45 && sh.lost <= 1) return 3;
    if (sh.earned >= sh.goal) return 2;
    if (sh.earned >= sh.goal * 0.55) return 1;
    return 0;
  }

  /* settle once per shift id; wages + restock deducted, reputation moves */
  function settleShift(s, sh) {
    if (s.settledShifts.indexOf(sh.id) >= 0) return { ok: false, why: 'already settled' };
    var stars = starsFor(sh);
    var wages = wagesPerShift(s);
    var net = sh.earned - wages - sh.ingredientSpent;
    s.settledShifts.push(sh.id);
    if (s.settledShifts.length > 200) s.settledShifts = s.settledShifts.slice(-200);
    ledgerPush(s, 'shift:' + sh.id, net, 'shift ' + sh.venue + ' day ' + sh.day);
    if (s.coins < 0) s.coins = 0; // never debt; wages capped by till
    s.stats.served += sh.served; s.stats.lost += sh.lost;
    s.stats.earned += sh.earned; s.stats.shifts++;
    s.stats.cooked += sh.cooked; s.stats.wasted += sh.wasted;
    s.stats.bestStars = Math.max(s.stats.bestStars, stars);
    s.stats.venuesRun[sh.venue] = (s.stats.venuesRun[sh.venue] || 0) + 1;
    s.reputation = clamp(s.reputation + stars - (sh.lost >= 3 ? 1 : 0) + sh.criticServed, 0, 999);
    s.day++;
    var story = claimStory(s);
    return { ok: true, stars: stars, earned: sh.earned, tips: sh.tips, wages: wages,
             restock: sh.ingredientSpent, ingredients: sh.ingredientSpent, net: net, served: sh.served, lost: sh.lost,
             goal: sh.goal, story: story };
  }

  function claimStory(s) {
    var claimed = [];
    STORY.forEach(function (ch) {
      if (s.storyDone.indexOf(ch.id) < 0 && ch.check(s)) {
        s.storyDone.push(ch.id);
        ledgerPush(s, 'story:' + ch.id, ch.reward, ch.title);
        claimed.push(ch);
      }
    });
    return claimed;
  }

  function buyUpgrade(s, id) {
    var u = UPGRADES[id];
    if (!u) return { ok: false, why: 'unknown upgrade' };
    var lvl = s.upgrades[id];
    if (lvl >= u.max) return { ok: false, why: 'max level' };
    var cost = u.costs[lvl];
    if (s.coins < cost) return { ok: false, why: 'not enough coins' };
    s.upgrades[id]++;
    ledgerPush(s, 'upgrade:' + id + ':' + s.upgrades[id], -cost, u.name);
    return { ok: true, level: s.upgrades[id], cost: cost };
  }

  function hireStaff(s, id) {
    var st = STAFF[id];
    if (!st) return { ok: false, why: 'unknown staff' };
    var lvl = s.staff[id];
    if (lvl >= 3) return { ok: false, why: 'max level' };
    var cost = st.hire[lvl];
    if (s.coins < cost) return { ok: false, why: 'not enough coins' };
    s.staff[id]++;
    ledgerPush(s, 'hire:' + id + ':' + s.staff[id], -cost, st.name);
    return { ok: true, level: s.staff[id], cost: cost };
  }

  function unlockVenue(s, id) {
    var v = VENUES[id];
    if (!v) return { ok: false, why: 'unknown venue' };
    if (s.venues[id]) return { ok: false, why: 'already open' };
    if (s.coins < v.unlockCost) return { ok: false, why: 'not enough coins' };
    s.venues[id] = true;
    ledgerPush(s, 'venue:' + id, -v.unlockCost, v.name);
    claimStory(s);
    return { ok: true, cost: v.unlockCost };
  }

  /* one-action recovery: Aunt Rosa's float, once per day, no debt */
  function bailout(s) {
    if (s.coins >= 60) return { ok: false, why: 'till is healthy' };
    if (s.bailoutDay === s.day) return { ok: false, why: 'already used today' };
    s.bailoutDay = s.day;
    ledgerPush(s, 'bailout:' + s.day, 120, 'Aunt Rosa float');
    return { ok: true, amount: 120 };
  }

  function serialize(s) { return JSON.stringify(s); }
  function deserialize(raw) {
    try {
      var s = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!s || typeof s !== 'object' || typeof s.coins !== 'number') return null;
      var base = newGame();
      Object.keys(base).forEach(function (k) { if (s[k] == null) s[k] = base[k]; });
      s.coins = clamp(Math.floor(s.coins), 0, 1e9);
      s.day = clamp(Math.floor(s.day) || 1, 1, 100000);
      ['diner', 'sushi', 'patisserie'].forEach(function (v) { s.venues[v] = !!s.venues[v]; });
      s.venues.diner = true;
      Object.keys(UPGRADES).forEach(function (k) {
        s.upgrades[k] = clamp(Math.floor(s.upgrades[k]) || 0, 0, UPGRADES[k].max);
      });
      Object.keys(STAFF).forEach(function (k) {
        s.staff[k] = clamp(Math.floor(s.staff[k]) || 0, 0, 3);
      });
      if (!Array.isArray(s.storyDone)) s.storyDone = [];
      if (!Array.isArray(s.settledShifts)) s.settledShifts = [];
      if (!Array.isArray(s.ledger)) s.ledger = [];
      return s;
    } catch (e) { return null; }
  }

  var api = {
    MARKER: MARKER, SAVE_KEY: SAVE_KEY, STATIONS: STATIONS, VENUES: VENUES,
    CUSTOMER_TYPES: CUSTOMER_TYPES, UPGRADES: UPGRADES, STAFF: STAFF, STORY: STORY,
    TIP_MAX: TIP_MAX, PRICE_CAP: PRICE_CAP, TOTAL_CAP: TOTAL_CAP,
    newGame: newGame, menuFor: menuFor, dishById: dishById, tableCount: tableCount,
    trayCapacity: trayCapacity, stationSlots: stationSlots, wagesPerShift: wagesPerShift,
    shiftPlan: shiftPlan, startShift: startShift, tick: tick, arrive: arrive,
    startCook: startCook, restock: restock, serve: serve, trashDish: trashDish,
    neededDishes: neededDishes, paymentFor: paymentFor, starsFor: starsFor,
    settleShift: settleShift, claimStory: claimStory, buyUpgrade: buyUpgrade,
    hireStaff: hireStaff, unlockVenue: unlockVenue, bailout: bailout,
    serialize: serialize, deserialize: deserialize
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.MidnightDiner = api;
})(typeof window !== 'undefined' ? window : globalThis);
