/* Moonlight Acres — farming life sim engine (moonlight-acres-1, expansion 2)
   Pure logic, no DOM. Browser global + Node export.
   Save v2 migrates v1 in place — never wipes coins/inventory/animals. */
(function (global) {
  'use strict';
  var MARKER = 'moonlight-acres-1';
  var SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
  var DAYS_PER_SEASON = 7;
  // seed price / sell price: sell <= 1.7x seed, quality+market capped at 1.8x total
  var CROPS = {
    turnip:    { name: 'Turnip',    icon: '🥬', seed: 10, sell: 16, days: 2, seasons: [0, 3], color: '#e8e3c8' },
    strawberry:{ name: 'Strawberry',icon: '🍓', seed: 20, sell: 34, days: 4, seasons: [0, 1], color: '#e23b4e', regrow: 2 },
    potato:    { name: 'Potato',    icon: '🥔', seed: 12, sell: 20, days: 3, seasons: [0, 2], color: '#c8a165' },
    carrot:    { name: 'Carrot',    icon: '🥕', seed: 14, sell: 23, days: 3, seasons: [0, 1, 2], color: '#ef7d31' },
    tomato:    { name: 'Tomato',    icon: '🍅', seed: 18, sell: 30, days: 4, seasons: [1], color: '#d93a2b', regrow: 2 },
    corn:      { name: 'Corn',      icon: '🌽', seed: 22, sell: 37, days: 5, seasons: [1, 2], color: '#f2c230', regrow: 3 },
    melon:     { name: 'Melon',     icon: '🍈', seed: 40, sell: 68, days: 6, seasons: [1], color: '#9fd66e' },
    pumpkin:   { name: 'Pumpkin',   icon: '🎃', seed: 30, sell: 51, days: 6, seasons: [2], color: '#e8730c' },
    grape:     { name: 'Grape',     icon: '🍇', seed: 26, sell: 44, days: 5, seasons: [2], color: '#7b4ba8', regrow: 3 },
    wheat:     { name: 'Wheat',     icon: '🌾', seed: 8,  sell: 13, days: 3, seasons: [0, 1, 2], color: '#e3c878' },
    blueberry: { name: 'Blueberry', icon: '🫐', seed: 24, sell: 40, days: 5, seasons: [1, 2], color: '#4a5fc1', regrow: 2 },
    cabbage:   { name: 'Cabbage',   icon: '🥦', seed: 16, sell: 27, days: 4, seasons: [0, 2, 3], color: '#5da85f' },
    pepper:    { name: 'Pepper',    icon: '🫑', seed: 20, sell: 34, days: 4, seasons: [1], color: '#3f9e4d', regrow: 2 },
    onion:     { name: 'Onion',     icon: '🧅', seed: 12, sell: 20, days: 3, seasons: [0, 2, 3], color: '#d9c6a5' },
    sunflower: { name: 'Sunflower', icon: '🌻', seed: 18, sell: 30, days: 4, seasons: [1, 2], color: '#f7b731' },
    snowpea:   { name: 'Snow Pea',  icon: '🫛', seed: 16, sell: 27, days: 3, seasons: [3, 0], color: '#7fc97f' }
  };
  var ITEMS = {
    egg: { name: 'Egg', icon: '🥚', sell: 12 }, milk: { name: 'Milk', icon: '🥛', sell: 22 },
    wool: { name: 'Wool', icon: '🧶', sell: 30 }, honey: { name: 'Honey', icon: '🍯', sell: 36 },
    fish: { name: 'Lake Fish', icon: '🐟', sell: 28 }, mushroom: { name: 'Mushroom', icon: '🍄', sell: 18 },
    berry: { name: 'Wild Berry', icon: '🫐', sell: 14 }, wood: { name: 'Wood', icon: '🪵', sell: 6 },
    stone: { name: 'Stone', icon: '🪨', sell: 6 }, hay: { name: 'Hay', icon: '🌾', sell: 5 },
    cheese: { name: 'Cheese', icon: '🧀', sell: 60 },
    agedCheese: { name: 'Aged Cheese', icon: '🧀', sell: 78 },
    beef: { name: 'Beef', icon: '🥩', sell: 90 },
    pork: { name: 'Pork', icon: '🍖', sell: 55 },
    bacon: { name: 'Bacon', icon: '🥓', sell: 88 },
    truffle: { name: 'Truffle', icon: '🟤', sell: 45 }
  };
  // kg per unit — bag weight feedback / movement feel
  var WEIGHTS = { egg: 0.1, milk: 1, wool: 0.5, honey: 0.5, fish: 1, mushroom: 0.2, berry: 0.1,
    wood: 2, stone: 3, hay: 1, cheese: 1, agedCheese: 1, beef: 2, pork: 1.5, bacon: 0.5, truffle: 0.2,
    melon: 4, pumpkin: 5, cabbage: 1.5, corn: 0.5 };
  // Processing: output sell <= 1.8x raw ingredient sell value (net of fee even lower).
  // rawValue = cumulative raw sell value, so aged cheese is capped vs the milk it came from.
  var PROCESSING = {
    cheese:     { name: 'Cheese Press', icon: '🧀', needs: { milk: 2 },   out: 'cheese',     qty: 1, days: 1, fee: 10, building: 'cheesePress', rawValue: 44 },
    agedCheese: { name: 'Age Cheese',   icon: '🧀', needs: { cheese: 1 }, out: 'agedCheese', qty: 1, days: 2, fee: 5,  building: 'cheesePress', rawValue: 44 },
    bacon:      { name: 'Smoke Bacon',  icon: '🥓', needs: { pork: 1 },   out: 'bacon',      qty: 1, days: 1, fee: 8,  building: 'butcher',     rawValue: 55 }
  };
  // cooked sell <= 1.8x ingredient sell value
  var RECIPES = {
    omelette: { name: 'Omelette', icon: '🍳', needs: { egg: 2, pepper: 1 }, sell: 84, energy: 40 },
    jam:      { name: 'Berry Jam', icon: '🫙', needs: { strawberry: 2 }, sell: 110, energy: 25 },
    soup:     { name: 'Harvest Soup', icon: '🍲', needs: { carrot: 1, potato: 1, onion: 1 }, sell: 104, energy: 50 },
    pie:      { name: 'Pumpkin Pie', icon: '🥧', needs: { pumpkin: 1, wheat: 1, egg: 1 }, sell: 130, energy: 45 },
    salad:    { name: 'Garden Salad', icon: '🥗', needs: { tomato: 1, cabbage: 1, carrot: 1 }, sell: 135, energy: 35 },
    grilledfish: { name: 'Grilled Fish', icon: '🍽️', needs: { fish: 1, snowpea: 1 }, sell: 92, energy: 55 },
    beefStew: { name: 'Beef Stew', icon: '🍲', needs: { beef: 1, potato: 1, carrot: 1 }, sell: 210, energy: 70 },
    baconBreakfast: { name: 'Bacon & Eggs', icon: '🍳', needs: { bacon: 1, egg: 1 }, sell: 160, energy: 60 },
    cheeseBoard: { name: 'Cheese Board', icon: '🧀', needs: { cheese: 1, grape: 1 }, sell: 170, energy: 45 }
  };
  var ANIMALS = {
    chicken: { name: 'Chicken', icon: '🐔', price: 150, product: 'egg', every: 1, speed: 0.9, startWeight: 2, maxWeight: 4, growPerDay: 0.1 },
    cow:     { name: 'Cow', icon: '🐄', price: 600, product: 'milk', every: 1, speed: 0.35, startWeight: 320, maxWeight: 520, growPerDay: 8 },
    sheep:   { name: 'Sheep', icon: '🐑', price: 450, product: 'wool', every: 2, speed: 0.5, startWeight: 45, maxWeight: 70, growPerDay: 1 },
    bee:     { name: 'Beehive', icon: '🐝', price: 350, product: 'honey', every: 2, speed: 0, startWeight: 20, maxWeight: 20, growPerDay: 0 },
    pig:     { name: 'Pig', icon: '🐷', price: 400, product: 'truffle', every: 3, speed: 0.55, startWeight: 70, maxWeight: 130, growPerDay: 4 }
  };
  // Butcher: fee + 1 day. Max yield value minus fee stays below purchase price,
  // so buy->butcher can never profit; profit comes from milk/truffles/time first.
  var BUTCHER = {
    cow: { out: 'beef', fee: 50, days: 1, baseYield: 3, maxYield: 5 },
    pig: { out: 'pork', fee: 30, days: 1, baseYield: 3, maxYield: 4 }
  };
  var NPCS = [
    { id: 'mabel', name: 'Mabel', role: 'Shopkeeper', icon: '👵', likes: 'strawberry' },
    { id: 'finn', name: 'Finn', role: 'Fisher', icon: '🎣', likes: 'fish' },
    { id: 'rosa', name: 'Rosa', role: 'Baker', icon: '👩‍🍳', likes: 'wheat' },
    { id: 'bram', name: 'Bram', role: 'Carpenter', icon: '🧔', likes: 'wood' },
    { id: 'luna', name: 'Luna', role: 'Herbalist', icon: '🌙', likes: 'mushroom' },
    { id: 'pip', name: 'Pip', role: 'Kid', icon: '🧒', likes: 'berry' },
    { id: 'otto', name: 'Otto', role: 'Butcher', icon: '🥩', likes: 'beef' },
    { id: 'clover', name: 'Clover', role: 'Cheesemonger', icon: '🧀', likes: 'cheese' }
  ];
  var QUESTS = [
    { id: 'q1', npc: 'mabel', text: 'Sell 3 crops at market', check: function (s) { return s.stats.sold >= 3; }, reward: 60 },
    { id: 'q2', npc: 'rosa', text: 'Harvest 5 crops', check: function (s) { return s.stats.harvested >= 5; }, reward: 80 },
    { id: 'q3', npc: 'finn', text: 'Catch 2 lake fish', check: function (s) { return s.stats.fished >= 2; }, reward: 90 },
    { id: 'q4', npc: 'bram', text: 'Gather 10 wood', check: function (s) { return s.stats.wood >= 10; }, reward: 100 },
    { id: 'q5', npc: 'luna', text: 'Forage 4 forest items', check: function (s) { return s.stats.foraged >= 4; }, reward: 110 },
    { id: 'q6', npc: 'pip', text: 'Befriend a villager (2 hearts)', check: function (s) { return NPCS.some(function (n) { return hearts(s, n.id) >= 2; }); }, reward: 120 },
    { id: 'q7', npc: 'mabel', text: 'Cook 2 dishes', check: function (s) { return s.stats.cooked >= 2; }, reward: 140 },
    { id: 'q8', npc: 'rosa', text: 'Own 3 animals', check: function (s) { return s.animals.length >= 3; }, reward: 200 },
    { id: 'q9', npc: 'bram', text: 'Upgrade house or barn', check: function (s) { return s.upgrades.house > 0 || s.upgrades.barn > 0; }, reward: 250 },
    { id: 'q10', npc: 'luna', text: 'Attend a seasonal festival', check: function (s) { return s.stats.festivals >= 1; }, reward: 300 },
    { id: 'q11', npc: 'finn', text: 'Earn 2,000 coins total', check: function (s) { return s.stats.earned >= 2000; }, reward: 400 },
    { id: 'q12', npc: 'mabel', text: 'Restore Moonlight Acres (first 11 quests)', check: function (s) {
        return s.questsDone.filter(function (id) { return ['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10','q11'].indexOf(id) >= 0; }).length >= 11;
      }, reward: 1000 },
    { id: 'q13', npc: 'clover', text: 'Press your first cheese', check: function (s) { return (s.stats.cheeseMade || 0) >= 1; }, reward: 250 },
    { id: 'q14', npc: 'otto', text: 'Raise a pig (build a pig pen)', check: function (s) { return s.animals.some(function (a) { return a.type === 'pig'; }) || (s.stats.butchered || 0) >= 1; }, reward: 300 },
    { id: 'q15', npc: 'bram', text: 'Expand the village (butcher, cheese press, pig pen or new plots)', check: function (s) {
        return s.upgrades.butcher > 0 || s.upgrades.cheesePress > 0 || s.upgrades.pigpen > 0 || s.upgrades.plots > 0;
      }, reward: 400 }
  ];
  var UPGRADES = {
    house: [{ cost: 800, wood: 20, name: 'Cosy Cottage (+energy)' }, { cost: 2000, wood: 40, stone: 20, name: 'Moonlight Manor' }],
    barn: [{ cost: 600, wood: 30, name: 'Big Barn (+animal room)' }, { cost: 1500, wood: 50, stone: 30, name: 'Grand Barn' }],
    sprinkler: [{ cost: 500, stone: 10, name: 'Sprinklers (auto-water radius)' }, { cost: 900, stone: 20, name: 'Wide Sprinklers (bigger spray)' }],
    tools: [{ cost: 400, stone: 15, name: 'Steel Tools (less energy)' }, { cost: 1000, stone: 30, name: 'Moonsteel Tools' }],
    pigpen: [{ cost: 500, wood: 30, name: 'Pig Pen (unlock pigs & truffles)' }],
    cheesePress: [{ cost: 700, wood: 20, stone: 20, name: 'Cheese Press & Shop (milk → cheese → aged)' }],
    butcher: [{ cost: 900, wood: 40, stone: 30, name: 'Village Butcher (beef, pork, bacon)' }],
    plots: [{ cost: 600, wood: 30, name: 'Expanded Plots (+16 crop plots)' }]
  };
  // World geometry shared by engine proximity logic and the canvas renderer (tile coords).
  var WORLD = {
    plotX: 4, plotY: 15, plotCols: 8, plotRows: 8, basePlots: 48,
    barnPen: { x: 18, y: 13.6, w: 8, h: 3.6 },
    pigPen: { x: 29, y: 13.6, w: 6, h: 3.6 },
    house: { x: 10, y: 8.5 }, barn: { x: 21.5, y: 8.5 },
    market: { x: 56.5, y: 9.5 }, butcher: { x: 71, y: 16.5 },
    cheeseShop: { x: 71, y: 23.5 }, cheesePress: { x: 31, y: 8.5 },
    square: { x: 56, y: 18 }, dock: { x: 50, y: 40 },
    npc: { mabel: { x: 55, y: 13 }, finn: { x: 49, y: 38 }, rosa: { x: 64, y: 12 },
      bram: { x: 46, y: 18 }, luna: { x: 20, y: 38 }, pip: { x: 60, y: 21 },
      otto: { x: 68.5, y: 19.5 }, clover: { x: 68.5, y: 26 } }
  };
  var KEEP_ITEMS = { hay: 1, wood: 1, stone: 1 }; // never auto/one-tap sold (feed + building)

  function seasonOf(day) { return Math.floor(((day - 1) % (DAYS_PER_SEASON * 4)) / DAYS_PER_SEASON); }
  function dayOfSeason(day) { return ((day - 1) % DAYS_PER_SEASON) + 1; }
  function weatherOf(day) { // deterministic
    var h = (day * 2654435761) >>> 0; h ^= h >> 13;
    var r = h % 100, s = seasonOf(day);
    if (s === 3) return r < 45 ? 'snow' : (r < 70 ? 'cloudy' : 'sunny');
    return r < 30 ? 'rain' : (r < 55 ? 'cloudy' : 'sunny');
  }
  function priceFactor(day, item) { // 0.9..1.1 deterministic daily market
    var h = 0, str = day + ':' + item;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return 0.9 + (h % 21) / 100;
  }
  function baseSell(item) {
    return CROPS[item] ? CROPS[item].sell : (ITEMS[item] ? ITEMS[item].sell : (RECIPES[item] ? RECIPES[item].sell : 0));
  }
  function rawValue(item) { // cumulative raw-ingredient sell value for processed/cooked goods
    for (var k in PROCESSING) if (PROCESSING[k].out === item) return PROCESSING[k].rawValue;
    if (RECIPES[item]) {
      var t = 0;
      for (var n in RECIPES[item].needs) t += baseSell(n) * RECIPES[item].needs[n];
      return t;
    }
    return baseSell(item);
  }
  // Combined market x quality x village bonus, hard-capped well under the 8x ceiling.
  function combinedMultiplier(s, item, quality) {
    var m = priceFactor(s.day, item) * (quality === 2 ? 1.25 : quality === 1 ? 1.1 : 1);
    if ((item === 'cheese' || item === 'agedCheese') && s.upgrades && s.upgrades.cheesePress > 0) m *= 1.1;
    if ((item === 'beef' || item === 'pork' || item === 'bacon') && s.upgrades && s.upgrades.butcher > 0) m *= 1.1;
    return Math.min(m, 8);
  }
  function sellPrice(s, item, quality) {
    var base = baseSell(item);
    if (!base) return 0;
    var p = base * combinedMultiplier(s, item, quality);
    if (CROPS[item]) p = Math.min(p, CROPS[item].seed * 1.8); // economy cap
    // processed/cooked: never above 1.8x cumulative raw value
    if (PROCESSING[item] || RECIPES[item] || item === 'agedCheese') p = Math.min(p, rawValue(item) * 1.8);
    return Math.max(1, Math.floor(p));
  }
  function hearts(s, id) { return Math.min(10, Math.floor((s.relationships[id] || 0) / 50)); }
  function itemInfo(item) { return CROPS[item] || ITEMS[item] || RECIPES[item] || { name: item, icon: '📦' }; }
  function bagWeight(s) {
    var t = 0;
    for (var k in s.inventory) t += (WEIGHTS[k] || 0.5) * s.inventory[k];
    return Math.round(t * 10) / 10;
  }

  function penFor(type) { return type === 'pig' ? WORLD.pigPen : WORLD.barnPen; }
  function makeAnimal(type, id) {
    var a = ANIMALS[type], pen = penFor(type);
    var slot = (id || 0) % 6;
    return { id: id || 0, type: type, fed: false, ready: false, timer: 0,
      age: 0, weight: a.startWeight, happiness: 50,
      px: pen.x + 1 + (slot % 3) * 2.2, py: pen.y + 0.8 + Math.floor(slot / 3) * 1.6,
      tx: pen.x + 1 + (slot % 3) * 2.2, ty: pen.y + 0.8 + Math.floor(slot / 3) * 1.6,
      mode: 'graze', modeTimer: 2 + slot, facing: 1, bob: slot * 1.3 };
  }
  function blankPlot() { return { tilled: false, crop: null, growth: 0, watered: false, quality: 0 }; }
  function freshStats() {
    return { harvested: 0, sold: 0, earned: 0, fished: 0, foraged: 0, wood: 0, cooked: 0,
      festivals: 0, gifts: 0, collected: 0, fed: 0, butchered: 0, processed: 0, cheeseMade: 0, autoCollected: 0 };
  }
  function newGame() {
    var plots = [];
    for (var i = 0; i < WORLD.plotCols * WORLD.plotRows; i++) plots.push(blankPlot());
    var first = makeAnimal('chicken', 1); first.fed = true;
    return {
      v: 2, marker: MARKER, coins: 250, day: 1, minute: 360, energy: 100,
      x: 10, y: 10, area: 'farm',
      inventory: { turnip: 0 }, seeds: { turnip: 6, potato: 4, carrot: 4 },
      plots: plots, animals: [first], nextAnimalId: 2,
      relationships: {}, talkedToday: {}, giftedToday: {},
      questsDone: [], upgrades: { house: 0, barn: 0, sprinkler: 0, tools: 0, pigpen: 0, cheesePress: 0, butcher: 0, plots: 0 },
      stats: freshStats(), processing: [], settings: { autoSell: false, autoCollect: true },
      ledger: [], txSeen: {}, festivalDay: 0, forageLeft: 6, treesLeft: 8
    };
  }
  function maxEnergy(s) { return 100 + s.upgrades.house * 25; }
  function spendEnergy(s, n) {
    var cost = Math.max(1, n - s.upgrades.tools);
    if (s.energy < cost) return false;
    s.energy -= cost; return true;
  }
  function addInv(s, item, n) { s.inventory[item] = (s.inventory[item] || 0) + n; if (s.inventory[item] <= 0) delete s.inventory[item]; }
  function earn(s, amount, why, txId) {
    if (txId) { if (s.txSeen[txId]) return 0; s.txSeen[txId] = 1; }
    s.coins += amount; if (amount > 0) s.stats.earned += amount;
    s.ledger.push({ day: s.day, amount: amount, why: why, tx: txId || null });
    if (s.ledger.length > 200) s.ledger.shift();
    return amount;
  }
  function spend(s, amount, why) {
    if (amount < 0 || s.coins < amount) return false;
    s.coins -= amount; s.ledger.push({ day: s.day, amount: -amount, why: why });
    return true;
  }

  function plotLocked(s, i) { return i >= WORLD.basePlots && !(s.upgrades && s.upgrades.plots > 0); }
  function plotCenter(i) {
    return { x: WORLD.plotX + (i % WORLD.plotCols) + 0.5, y: WORLD.plotY + Math.floor(i / WORLD.plotCols) + 0.5 };
  }
  function till(s, i) {
    var p = s.plots[i]; if (!p || p.tilled) return { ok: false, msg: 'Already tilled' };
    if (plotLocked(s, i)) return { ok: false, msg: '🔒 Expanded plots — build them first (Build menu)' };
    if (!spendEnergy(s, 2)) return { ok: false, msg: 'Too tired — sleep or eat' };
    p.tilled = true; return { ok: true, msg: 'Tilled soil' };
  }
  function plant(s, i, crop) {
    var p = s.plots[i], c = CROPS[crop];
    if (!p || !c) return { ok: false, msg: 'No plot/crop' };
    if (plotLocked(s, i)) return { ok: false, msg: '🔒 Expanded plots — build them first' };
    if (!p.tilled) return { ok: false, msg: 'Till first' };
    if (p.crop) return { ok: false, msg: 'Already planted' };
    if (c.seasons.indexOf(seasonOf(s.day)) < 0) return { ok: false, msg: c.name + ' will not grow in ' + SEASONS[seasonOf(s.day)] };
    if (!s.seeds[crop]) return { ok: false, msg: 'No ' + c.name + ' seeds — buy at market' };
    if (!spendEnergy(s, 1)) return { ok: false, msg: 'Too tired' };
    s.seeds[crop]--; if (!s.seeds[crop]) delete s.seeds[crop];
    p.crop = crop; p.growth = 0; p.watered = false; p.quality = 0;
    return { ok: true, msg: 'Planted ' + c.name };
  }
  function water(s, i) {
    var p = s.plots[i]; if (!p || !p.crop) return { ok: false, msg: 'Nothing to water' };
    if (p.watered) return { ok: false, msg: 'Already watered' };
    if (!spendEnergy(s, 1)) return { ok: false, msg: 'Too tired' };
    p.watered = true; return { ok: true, msg: 'Watered' };
  }
  function isRipe(p) { return !!(p && p.crop && CROPS[p.crop] && p.growth >= CROPS[p.crop].days); }
  function harvestPlot(s, i) { // shared by manual + proximity; caller handles energy
    var p = s.plots[i], crop = p.crop;
    addInv(s, crop, 1); s.stats.harvested++;
    if (CROPS[crop].regrow) { p.growth = CROPS[crop].days - CROPS[crop].regrow; p.watered = false; }
    else { p.crop = null; p.growth = 0; p.watered = false; p.quality = 0; }
    return crop;
  }
  function harvest(s, i) {
    var p = s.plots[i]; if (!p || !isRipe(p)) return { ok: false, msg: 'Not ripe yet' };
    if (!spendEnergy(s, 2)) return { ok: false, msg: 'Too tired' };
    var crop = harvestPlot(s, i);
    return { ok: true, msg: 'Harvested ' + CROPS[crop].name, item: crop };
  }
  function buySeed(s, crop, n) {
    n = n || 1; var c = CROPS[crop]; if (!c) return { ok: false, msg: 'Unknown seed' };
    if (!spend(s, c.seed * n, 'seeds:' + crop)) return { ok: false, msg: 'Not enough coins' };
    s.seeds[crop] = (s.seeds[crop] || 0) + n;
    return { ok: true, msg: 'Bought ' + n + ' ' + c.name + ' seeds' };
  }
  function sell(s, item, n) {
    n = Math.min(n || 1, s.inventory[item] || 0);
    if (n <= 0) return { ok: false, msg: 'Nothing to sell' };
    var total = sellPrice(s, item, 0) * n;
    addInv(s, item, -n); s.stats.sold += n;
    earn(s, total, 'sell:' + item);
    return { ok: true, msg: 'Sold ' + n + ' for ' + total + ' coins', total: total };
  }
  // One-tap / auto sell: everything except feed & building materials. Idempotent.
  function sellable(s) {
    var items = [], count = 0, value = 0;
    for (var k in s.inventory) {
      if (KEEP_ITEMS[k] || !(s.inventory[k] > 0)) continue;
      items.push(k); count += s.inventory[k]; value += sellPrice(s, k, 0) * s.inventory[k];
    }
    return { items: items, count: count, value: value };
  }
  function sellAll(s) {
    var plan = sellable(s);
    if (!plan.count) return { ok: false, msg: 'Nothing to sell (hay/wood/stone are kept)', total: 0, count: 0 };
    var total = 0;
    plan.items.forEach(function (k) { var r = sell(s, k, 999); if (r.ok) total += r.total; });
    return { ok: true, msg: '🪙 Sold ' + plan.count + ' items for ' + total + ' coins', total: total, count: plan.count };
  }
  function cook(s, recipe) {
    var r = RECIPES[recipe]; if (!r) return { ok: false, msg: 'Unknown recipe' };
    for (var k in r.needs) if ((s.inventory[k] || 0) < r.needs[k]) return { ok: false, msg: 'Missing ' + k };
    if (!spendEnergy(s, 3)) return { ok: false, msg: 'Too tired' };
    for (var k2 in r.needs) addInv(s, k2, -r.needs[k2]);
    addInv(s, recipe, 1); s.stats.cooked++;
    return { ok: true, msg: 'Cooked ' + r.name };
  }
  function eat(s, item) {
    var r = RECIPES[item]; if (!r || !s.inventory[item]) return { ok: false, msg: 'Nothing to eat' };
    addInv(s, item, -1); s.energy = Math.min(maxEnergy(s), s.energy + r.energy);
    return { ok: true, msg: 'Ate ' + r.name + ' (+' + r.energy + ' energy)' };
  }
  function animalCap(s) { return 4 + s.upgrades.barn * 4 + (s.upgrades.pigpen > 0 ? 4 : 0); }
  function buyAnimal(s, type) {
    var a = ANIMALS[type]; if (!a) return { ok: false, msg: 'Unknown animal' };
    if (type === 'pig' && !(s.upgrades.pigpen > 0)) return { ok: false, msg: 'Build a Pig Pen first (Build menu)' };
    if (s.animals.length >= animalCap(s)) return { ok: false, msg: 'Barn full — upgrade barn / pig pen' };
    if (!spend(s, a.price, 'animal:' + type)) return { ok: false, msg: 'Not enough coins' };
    var id = s.nextAnimalId || (s.animals.length + 1);
    s.nextAnimalId = id + 1;
    s.animals.push(makeAnimal(type, id));
    return { ok: true, msg: 'Welcome, ' + a.name + '!' };
  }
  function feedOne(s, a) { // consumes 1 hay/wheat if available
    if (a.fed) return false;
    if ((s.inventory.hay || 0) > 0) addInv(s, 'hay', -1);
    else if ((s.inventory.wheat || 0) > 0) addInv(s, 'wheat', -1);
    else return false;
    a.fed = true; a.happiness = Math.min(100, (a.happiness || 50) + 8);
    s.stats.fed = (s.stats.fed || 0) + 1;
    return true;
  }
  function feedAnimals(s) {
    var need = s.animals.filter(function (a) { return !a.fed; }).length;
    if (!need) return { ok: false, msg: 'All fed' };
    var hay = s.inventory.hay || 0, wheat = s.inventory.wheat || 0;
    if (hay + wheat < need) return { ok: false, msg: 'Need ' + need + ' hay/wheat (buy hay at market, 5c)' };
    s.animals.forEach(function (a) { feedOne(s, a); });
    return { ok: true, msg: 'Fed ' + need + ' animals' };
  }
  function buyHay(s, n) {
    n = n || 5;
    if (!spend(s, 5 * n, 'hay')) return { ok: false, msg: 'Not enough coins' };
    addInv(s, 'hay', n); return { ok: true, msg: 'Bought ' + n + ' hay' };
  }
  function collectAnimals(s) {
    var got = 0;
    s.animals.forEach(function (a) {
      if (a.ready) { addInv(s, ANIMALS[a.type].product, 1); a.ready = false; got++; }
    });
    s.stats.collected = (s.stats.collected || 0) + got;
    return got ? { ok: true, msg: 'Collected ' + got + ' products', got: got } : { ok: false, msg: 'No products ready' };
  }

  /* ---------- processing (cheese / aged / bacon) + butcher ---------- */
  function processingReady(s, entry) { return s.day >= entry.readyDay; }
  function startProcessing(s, kind) {
    var p = PROCESSING[kind]; if (!p) return { ok: false, msg: 'Unknown processing' };
    if (!(s.upgrades[p.building] > 0)) {
      return { ok: false, msg: p.building === 'butcher' ? 'Build the Village Butcher first' : 'Build the Cheese Press first' };
    }
    for (var k in p.needs) if ((s.inventory[k] || 0) < p.needs[k]) return { ok: false, msg: 'Need ' + p.needs[k] + ' ' + itemInfo(k).name };
    if (s.coins < p.fee) return { ok: false, msg: 'Need ' + p.fee + ' coins fee' };
    if (!spendEnergy(s, 2)) return { ok: false, msg: 'Too tired' };
    for (var k2 in p.needs) addInv(s, k2, -p.needs[k2]);
    spend(s, p.fee, 'process:' + kind);
    var entry = { id: 'proc:' + kind + ':' + s.day + ':' + (s.processing.length) + ':' + Math.floor(Math.random() * 1e9),
      kind: kind, out: p.out, qty: p.qty, readyDay: s.day + p.days, building: p.building };
    s.processing.push(entry);
    s.stats.processed = (s.stats.processed || 0) + 1;
    if (kind === 'cheese') s.stats.cheeseMade = (s.stats.cheeseMade || 0) + 1;
    return { ok: true, msg: p.icon + ' ' + p.name + ' started — ready day ' + entry.readyDay, entry: entry };
  }
  function collectProcessing(s, building) {
    var events = [], keep = [];
    s.processing.forEach(function (e) {
      if (processingReady(s, e) && (!building || e.building === building)) {
        addInv(s, e.out, e.qty);
        s.stats.collected = (s.stats.collected || 0) + e.qty;
        events.push({ item: e.out, qty: e.qty, kind: 'processing', building: e.building });
      } else keep.push(e);
    });
    s.processing = keep;
    return events;
  }
  function butcherYield(a) {
    var b = BUTCHER[a.type]; if (!b) return 0;
    var y = b.baseYield;
    if (a.type === 'cow') { if ((a.weight || 0) >= 420) y++; if ((a.weight || 0) >= 500) y++; }
    if (a.type === 'pig' && (a.weight || 0) >= 110) y++;
    return Math.min(y, b.maxYield);
  }
  function butcherAnimal(s, animalId) {
    if (!(s.upgrades.butcher > 0)) return { ok: false, msg: 'Build the Village Butcher first (Build menu)' };
    var idx = -1;
    s.animals.forEach(function (a, i) { if (a.id === animalId) idx = i; });
    if (idx < 0) return { ok: false, msg: 'Animal not found' };
    var a = s.animals[idx], b = BUTCHER[a.type];
    if (!b) return { ok: false, msg: ANIMALS[a.type].name + 's are not butchered — only cows & pigs' };
    if (s.coins < b.fee) return { ok: false, msg: 'Need ' + b.fee + ' coins butcher fee' };
    if (!spendEnergy(s, 2)) return { ok: false, msg: 'Too tired' };
    var qty = butcherYield(a);
    spend(s, b.fee, 'butcher:' + a.type);
    s.animals.splice(idx, 1);
    var entry = { id: 'butcher:' + a.id + ':' + s.day, kind: 'butcher:' + a.type, out: b.out, qty: qty,
      readyDay: s.day + b.days, building: 'butcher' };
    s.processing.push(entry);
    s.stats.butchered = (s.stats.butchered || 0) + 1;
    return { ok: true, msg: '🥩 Otto is preparing ' + qty + ' ' + itemInfo(b.out).name + ' — ready day ' + entry.readyDay, entry: entry, qty: qty };
  }

  /* ---------- animal movement: wander / graze with weighty speeds ---------- */
  function stepAnimals(s, dt, rng) {
    rng = rng || Math.random;
    s.animals.forEach(function (a) {
      var info = ANIMALS[a.type]; if (!info || !info.speed) return;
      var pen = penFor(a.type);
      if (typeof a.px !== 'number') { var m = makeAnimal(a.type, a.id || 1); a.px = m.px; a.py = m.py; a.tx = m.tx; a.ty = m.ty; }
      a.bob = (a.bob || 0) + dt * (a.mode === 'wander' ? 7 : 2);
      a.modeTimer = (a.modeTimer || 0) - dt;
      if (a.modeTimer <= 0) {
        if (a.mode === 'wander' || rng() < 0.45) { a.mode = 'graze'; a.modeTimer = 1.5 + rng() * 3; }
        else {
          a.mode = 'wander'; a.modeTimer = 4 + rng() * 4;
          a.tx = pen.x + 0.6 + rng() * Math.max(0.1, pen.w - 1.2);
          a.ty = pen.y + 0.5 + rng() * Math.max(0.1, pen.h - 1);
        }
      }
      if (a.mode === 'wander') {
        var dx = a.tx - a.px, dy = a.ty - a.py, d = Math.hypot(dx, dy);
        if (d < 0.08) { a.mode = 'graze'; a.modeTimer = 1.5 + rng() * 3; }
        else {
          var step = Math.min(d, info.speed * dt);
          a.px += dx / d * step; a.py += dy / d * step;
          if (Math.abs(dx) > 0.05) a.facing = dx > 0 ? 1 : -1;
        }
      }
      a.px = Math.max(pen.x + 0.3, Math.min(pen.x + pen.w - 0.3, a.px));
      a.py = Math.max(pen.y + 0.3, Math.min(pen.y + pen.h - 0.3, a.py));
    });
  }

  /* ---------- sprinklers: auto-water a radius, spray visuals in renderer ---------- */
  function sprinklerPositions(s) {
    if (!(s.upgrades.sprinkler > 0)) return [];
    var r = s.upgrades.sprinkler >= 2 ? 4.2 : 3.2;
    return [
      { x: 6, y: 17, radius: r }, { x: 10, y: 17, radius: r },
      { x: 6, y: 21, radius: r }, { x: 10, y: 21, radius: r }
    ];
  }
  function applySprinklers(s) {
    var heads = sprinklerPositions(s), watered = 0;
    if (!heads.length) return 0;
    s.plots.forEach(function (p, i) {
      if (!p.crop || p.watered) return;
      var c = plotCenter(i);
      var hit = heads.some(function (h) { return Math.hypot(c.x - h.x, c.y - h.y) <= h.radius; });
      if (hit) { p.watered = true; watered++; }
    });
    return watered;
  }

  /* ---------- proximity: walk near = collect / feed; talk & sell are one-tap prompts ---------- */
  function dist(x, y, o) { return Math.hypot(x - o.x, y - o.y); }
  function autoCollectNear(s, x, y, radius) {
    radius = radius || 1.7;
    var events = [];
    // ripe crops
    s.plots.forEach(function (p, i) {
      if (!isRipe(p)) return;
      var c = plotCenter(i);
      if (Math.hypot(x - c.x, y - c.y) <= radius) {
        var crop = harvestPlot(s, i);
        events.push({ item: crop, qty: 1, x: c.x, y: c.y, kind: 'crop' });
      }
    });
    // ready animal products (eggs / milk / wool / honey / truffles)
    s.animals.forEach(function (a) {
      if (!a.ready) return;
      var ax = typeof a.px === 'number' ? a.px : penFor(a.type).x + 2;
      var ay = typeof a.py === 'number' ? a.py : penFor(a.type).y + 1;
      if (Math.hypot(x - ax, y - ay) <= radius + 0.4) {
        a.ready = false;
        var item = ANIMALS[a.type].product;
        addInv(s, item, 1);
        events.push({ item: item, qty: 1, x: ax, y: ay, kind: 'animal' });
      }
    });
    // finished processing near the press / butcher (village cheese shop counts too)
    var spots = [
      { building: 'cheesePress', at: WORLD.cheesePress }, { building: 'cheesePress', at: WORLD.cheeseShop },
      { building: 'butcher', at: WORLD.butcher }
    ];
    spots.forEach(function (spot) {
      if (dist(x, y, spot.at) <= radius + 1.2) {
        collectProcessing(s, spot.building).forEach(function (e) {
          e.x = spot.at.x; e.y = spot.at.y; events.push(e);
        });
      }
    });
    if (events.length) {
      var n = events.reduce(function (t, e) { return t + (e.kind === 'processing' ? 0 : e.qty); }, 0); // processing already counted in collectProcessing
      s.stats.collected = (s.stats.collected || 0) + n;
      s.stats.autoCollected = (s.stats.autoCollected || 0) + events.reduce(function (t, e) { return t + e.qty; }, 0);
    }
    events.forEach(function (e) {
      var info = itemInfo(e.item);
      e.label = info.icon + ' +' + e.qty + ' ' + info.name;
    });
    return events;
  }
  function autoFeedNear(s, x, y, radius) {
    radius = radius || 2.1;
    var fed = [], hungryNear = 0;
    s.animals.forEach(function (a) {
      if (a.fed) return;
      var ax = typeof a.px === 'number' ? a.px : penFor(a.type).x + 2;
      var ay = typeof a.py === 'number' ? a.py : penFor(a.type).y + 1;
      if (Math.hypot(x - ax, y - ay) <= radius) {
        hungryNear++;
        if (feedOne(s, a)) fed.push({ animal: a, x: ax, y: ay, label: '🌾 ' + ANIMALS[a.type].name + ' fed ❤️' });
      }
    });
    return { fed: fed, hungryNear: hungryNear, needFeed: hungryNear > fed.length };
  }
  function proximityHints(s, x, y) {
    var hints = [];
    NPCS.forEach(function (n) {
      var pos = WORLD.npc[n.id];
      if (pos && dist(x, y, pos) <= 2.6) {
        hints.push({ kind: 'npc', npc: n, d: dist(x, y, pos),
          label: s.talkedToday[n.id] ? n.icon + ' Gift for ' + n.name : '💬 Talk to ' + n.name });
      }
    });
    if (dist(x, y, WORLD.market) <= 3.4) {
      var plan = sellable(s);
      hints.push({ kind: 'market', d: dist(x, y, WORLD.market),
        label: plan.count ? '🪙 Sell ' + plan.count + ' items (~' + plan.value + 'c)' : '🛒 Market: buy seeds & hay',
        sellCount: plan.count, sellValue: plan.value });
    }
    if (dist(x, y, WORLD.butcher) <= 3.4) hints.push({ kind: 'butcher', d: dist(x, y, WORLD.butcher),
      label: s.upgrades.butcher > 0 ? '🥩 Otto\'s Butcher: beef / pork / bacon' : '🔒 Butcher plot — build it (Build menu)' });
    if (dist(x, y, WORLD.cheeseShop) <= 3.4 || dist(x, y, WORLD.cheesePress) <= 3.2) {
      var d = Math.min(dist(x, y, WORLD.cheeseShop), dist(x, y, WORLD.cheesePress));
      hints.push({ kind: 'cheese', d: d,
        label: s.upgrades.cheesePress > 0 ? '🧀 Cheese press: milk → cheese → aged' : '🔒 Cheese press — build it (Build menu)' });
    }
    hints.sort(function (a, b) { return a.d - b.d; });
    return hints;
  }

  function forage(s, rng) {
    if (s.forageLeft <= 0) return { ok: false, msg: 'Forest picked clean today' };
    if (!spendEnergy(s, 3)) return { ok: false, msg: 'Too tired' };
    s.forageLeft--; s.stats.foraged++;
    var item = (rng || Math.random)() < 0.5 ? 'berry' : 'mushroom';
    addInv(s, item, 1);
    return { ok: true, msg: 'Found ' + ITEMS[item].name, item: item };
  }
  function chop(s) {
    if (s.treesLeft <= 0) return { ok: false, msg: 'No trees left today' };
    if (!spendEnergy(s, 4)) return { ok: false, msg: 'Too tired' };
    s.treesLeft--; s.stats.wood += 2; addInv(s, 'wood', 2);
    if (s.treesLeft % 3 === 0) addInv(s, 'stone', 1);
    return { ok: true, msg: '+2 wood' };
  }
  function fish(s, rng) {
    if (!spendEnergy(s, 4)) return { ok: false, msg: 'Too tired' };
    var r = (rng || Math.random)();
    if (r < 0.25) return { ok: true, msg: 'It got away…', caught: false };
    addInv(s, 'fish', 1); s.stats.fished++;
    return { ok: true, msg: 'Caught a lake fish!', caught: true };
  }
  function talk(s, npcId) {
    var npc = NPCS.filter(function (n) { return n.id === npcId; })[0];
    if (!npc) return { ok: false, msg: 'Who?' };
    if (!s.talkedToday[npcId]) { s.talkedToday[npcId] = 1; s.relationships[npcId] = (s.relationships[npcId] || 0) + 10; }
    var lines = {
      otto: 'Otto: "Fine animals make fine beef. Feed \'em well first!"',
      clover: 'Clover: "Two milks in the press, a day of patience — cheese!"'
    };
    return { ok: true, msg: lines[npcId] || (npc.name + ': "Lovely day on the Acres!"'), hearts: hearts(s, npcId) };
  }
  function gift(s, npcId, item) {
    var npc = NPCS.filter(function (n) { return n.id === npcId; })[0];
    if (!npc || !s.inventory[item]) return { ok: false, msg: 'No gift to give' };
    if (s.giftedToday[npcId]) return { ok: false, msg: npc.name + ' already got a gift today' };
    addInv(s, item, -1); s.giftedToday[npcId] = 1; s.stats.gifts++;
    var pts = item === npc.likes ? 50 : 20;
    s.relationships[npcId] = (s.relationships[npcId] || 0) + pts;
    return { ok: true, msg: npc.name + (pts === 50 ? ' loves it! ❤️' : ' thanks you'), hearts: hearts(s, npcId) };
  }
  function claimQuests(s) {
    var claimed = [];
    QUESTS.forEach(function (q) {
      if (s.questsDone.indexOf(q.id) < 0 && q.check(s)) {
        s.questsDone.push(q.id);
        earn(s, q.reward, 'quest:' + q.id, 'quest:' + q.id);
        claimed.push(q);
      }
    });
    return claimed;
  }
  function upgrade(s, kind) {
    var list = UPGRADES[kind]; if (!list) return { ok: false, msg: 'Unknown upgrade' };
    var lvl = s.upgrades[kind] || 0;
    if (lvl >= list.length) return { ok: false, msg: 'Max level' };
    var u = list[lvl];
    if (s.coins < u.cost) return { ok: false, msg: 'Need ' + u.cost + ' coins' };
    if (u.wood && (s.inventory.wood || 0) < u.wood) return { ok: false, msg: 'Need ' + u.wood + ' wood' };
    if (u.stone && (s.inventory.stone || 0) < u.stone) return { ok: false, msg: 'Need ' + u.stone + ' stone' };
    spend(s, u.cost, 'upgrade:' + kind);
    if (u.wood) addInv(s, 'wood', -u.wood);
    if (u.stone) addInv(s, 'stone', -u.stone);
    s.upgrades[kind] = lvl + 1;
    return { ok: true, msg: 'Built: ' + u.name };
  }
  function isFestivalDay(day) { return dayOfSeason(day) === DAYS_PER_SEASON; }
  function attendFestival(s) {
    if (!isFestivalDay(s.day)) return { ok: false, msg: 'Festival is on day ' + DAYS_PER_SEASON + ' of each season' };
    if (s.festivalDay === s.day) return { ok: false, msg: 'Already celebrated today' };
    s.festivalDay = s.day; s.stats.festivals++;
    var prize = 100 + seasonOf(s.day) * 50;
    earn(s, prize, 'festival', 'festival:' + s.day);
    NPCS.forEach(function (n) { s.relationships[n.id] = (s.relationships[n.id] || 0) + 15; });
    return { ok: true, msg: SEASONS[seasonOf(s.day)] + ' Festival! +' + prize + ' coins, everyone +friendship', prize: prize };
  }
  function sleep(s) {
    var report = { day: s.day + 1, grown: 0, withered: 0, products: 0, weather: null, seasonChanged: false, processingReady: 0, sprinkled: 0 };
    var oldSeason = seasonOf(s.day);
    s.day++; s.minute = 360; s.energy = maxEnergy(s);
    s.talkedToday = {}; s.giftedToday = {}; s.forageLeft = 6; s.treesLeft = 8;
    report.weather = weatherOf(s.day);
    report.seasonChanged = seasonOf(s.day) !== oldSeason;
    var rainy = report.weather === 'rain' || report.weather === 'snow';
    report.sprinkled = applySprinklers(s);
    s.plots.forEach(function (p) {
      if (!p.crop) return;
      if (CROPS[p.crop].seasons.indexOf(seasonOf(s.day)) < 0) { p.crop = null; p.growth = 0; report.withered++; return; }
      if (p.watered || rainy) {
        if (!isRipe(p)) { p.growth++; report.grown++; }
        if (p.watered && p.quality < 2 && p.growth % 2 === 0) p.quality++;
      }
      p.watered = false;
    });
    s.animals.forEach(function (a) {
      var info = ANIMALS[a.type];
      a.age = (a.age || 0) + 1;
      if (a.fed) {
        a.timer++;
        a.weight = Math.min(info.maxWeight, (a.weight || info.startWeight) + info.growPerDay);
        a.happiness = Math.min(100, (a.happiness || 50) + 4);
        if (a.timer >= info.every) { a.ready = true; a.timer = 0; report.products++; }
      } else {
        a.happiness = Math.max(0, (a.happiness || 50) - 6);
      }
      a.fed = false;
    });
    report.processingReady = s.processing.filter(function (e) { return processingReady(s, e); }).length;
    return report;
  }
  function serialize(s) { return JSON.stringify(s); }
  function migrate(s) {
    var fresh = newGame();
    for (var k in fresh) if (s[k] === undefined) s[k] = fresh[k];
    // plots 48 -> 64 (expanded rows appended, existing plots untouched)
    while (s.plots.length < WORLD.plotCols * WORLD.plotRows) s.plots.push(blankPlot());
    s.plots.forEach(function (p) {
      if (p.tilled === undefined) p.tilled = false;
      if (p.crop === undefined) p.crop = null;
      if (p.growth === undefined) p.growth = 0;
      if (p.watered === undefined) p.watered = false;
      if (p.quality === undefined) p.quality = 0;
    });
    // deep-merge new fields without touching earned values
    var fs = freshStats();
    for (var sk in fs) if (typeof s.stats[sk] !== 'number') s.stats[sk] = fs[sk];
    for (var uk in fresh.upgrades) if (typeof s.upgrades[uk] !== 'number') s.upgrades[uk] = 0;
    if (!s.settings || typeof s.settings !== 'object') s.settings = fresh.settings;
    if (s.settings.autoSell === undefined) s.settings.autoSell = false;
    if (s.settings.autoCollect === undefined) s.settings.autoCollect = true;
    if (!Array.isArray(s.processing)) s.processing = [];
    s.processing = s.processing.filter(function (e) { return e && e.out && typeof e.readyDay === 'number'; });
    // animals gain identity / weight / position; type, fed, ready, timer preserved
    var maxId = 0;
    s.animals.forEach(function (a, i) {
      if (!ANIMALS[a.type]) a.type = 'chicken';
      if (!a.id) a.id = i + 1;
      maxId = Math.max(maxId, a.id);
      var m = makeAnimal(a.type, a.id);
      ['age', 'weight', 'happiness', 'px', 'py', 'tx', 'ty', 'mode', 'modeTimer', 'facing', 'bob'].forEach(function (f) {
        if (a[f] === undefined) a[f] = m[f];
      });
      if (a.fed === undefined) a.fed = false;
      if (a.ready === undefined) a.ready = false;
      if (a.timer === undefined) a.timer = 0;
    });
    if (!s.nextAnimalId || s.nextAnimalId <= maxId) s.nextAnimalId = maxId + 1;
    s.v = 2;
    return s;
  }
  function deserialize(json) {
    try {
      var s = typeof json === 'string' ? JSON.parse(json) : json;
      if (!s || (s.v !== 1 && s.v !== 2) || !Array.isArray(s.plots)) return null;
      if (s.plots.length !== 48 && s.plots.length !== WORLD.plotCols * WORLD.plotRows) return null;
      if (!Array.isArray(s.animals)) s.animals = [];
      return migrate(s);
    } catch (e) { return null; }
  }
  function totalInventoryValue(s) {
    var t = s.coins;
    for (var k in s.inventory) t += sellPrice(s, k, 0) * s.inventory[k];
    for (var k2 in s.seeds) if (CROPS[k2]) t += CROPS[k2].seed * s.seeds[k2];
    return t;
  }

  var api = {
    MARKER: MARKER, SEASONS: SEASONS, DAYS_PER_SEASON: DAYS_PER_SEASON, CROPS: CROPS,
    ITEMS: ITEMS, RECIPES: RECIPES, ANIMALS: ANIMALS, NPCS: NPCS, QUESTS: QUESTS, UPGRADES: UPGRADES,
    PROCESSING: PROCESSING, BUTCHER: BUTCHER, WORLD: WORLD, WEIGHTS: WEIGHTS,
    seasonOf: seasonOf, dayOfSeason: dayOfSeason, weatherOf: weatherOf, priceFactor: priceFactor,
    sellPrice: sellPrice, combinedMultiplier: combinedMultiplier, rawValue: rawValue, baseSell: baseSell,
    hearts: hearts, itemInfo: itemInfo, bagWeight: bagWeight, newGame: newGame, maxEnergy: maxEnergy,
    till: till, plant: plant, water: water, isRipe: isRipe, harvest: harvest, plotLocked: plotLocked, plotCenter: plotCenter,
    buySeed: buySeed, sell: sell, sellable: sellable, sellAll: sellAll, cook: cook, eat: eat,
    buyAnimal: buyAnimal, animalCap: animalCap, feedAnimals: feedAnimals, buyHay: buyHay, collectAnimals: collectAnimals,
    startProcessing: startProcessing, collectProcessing: collectProcessing, processingReady: processingReady,
    butcherAnimal: butcherAnimal, butcherYield: butcherYield,
    stepAnimals: stepAnimals, sprinklerPositions: sprinklerPositions, applySprinklers: applySprinklers,
    autoCollectNear: autoCollectNear, autoFeedNear: autoFeedNear, proximityHints: proximityHints,
    forage: forage, chop: chop, fish: fish, talk: talk, gift: gift,
    claimQuests: claimQuests, upgrade: upgrade, isFestivalDay: isFestivalDay,
    attendFestival: attendFestival, sleep: sleep, serialize: serialize,
    deserialize: deserialize, migrate: migrate, totalInventoryValue: totalInventoryValue, earn: earn
  };
  global.MoonlightAcres = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
