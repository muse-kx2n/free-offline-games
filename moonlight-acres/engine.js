/* Moonlight Acres — farming life sim engine (moonlight-acres-1)
   Pure logic, no DOM. Browser global + Node export. */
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
    stone: { name: 'Stone', icon: '🪨', sell: 6 }, hay: { name: 'Hay', icon: '🌾', sell: 5 }
  };
  // cooked sell <= 1.8x ingredient sell value
  var RECIPES = {
    omelette: { name: 'Omelette', icon: '🍳', needs: { egg: 2, pepper: 1 }, sell: 84, energy: 40 },
    jam:      { name: 'Berry Jam', icon: '🫙', needs: { strawberry: 2 }, sell: 110, energy: 25 },
    soup:     { name: 'Harvest Soup', icon: '🍲', needs: { carrot: 1, potato: 1, onion: 1 }, sell: 104, energy: 50 },
    pie:      { name: 'Pumpkin Pie', icon: '🥧', needs: { pumpkin: 1, wheat: 1, egg: 1 }, sell: 130, energy: 45 },
    salad:    { name: 'Garden Salad', icon: '🥗', needs: { tomato: 1, cabbage: 1, carrot: 1 }, sell: 135, energy: 35 },
    grilledfish: { name: 'Grilled Fish', icon: '🍽️', needs: { fish: 1, snowpea: 1 }, sell: 92, energy: 55 }
  };
  var ANIMALS = {
    chicken: { name: 'Chicken', icon: '🐔', price: 150, product: 'egg', every: 1 },
    cow:     { name: 'Cow', icon: '🐄', price: 600, product: 'milk', every: 1 },
    sheep:   { name: 'Sheep', icon: '🐑', price: 450, product: 'wool', every: 2 },
    bee:     { name: 'Beehive', icon: '🐝', price: 350, product: 'honey', every: 2 }
  };
  var NPCS = [
    { id: 'mabel', name: 'Mabel', role: 'Shopkeeper', icon: '👵', likes: 'strawberry' },
    { id: 'finn', name: 'Finn', role: 'Fisher', icon: '🎣', likes: 'fish' },
    { id: 'rosa', name: 'Rosa', role: 'Baker', icon: '👩‍🍳', likes: 'wheat' },
    { id: ' Bram'.trim().toLowerCase(), name: 'Bram', role: 'Carpenter', icon: '🧔', likes: 'wood' },
    { id: 'luna', name: 'Luna', role: 'Herbalist', icon: '🌙', likes: 'mushroom' },
    { id: 'pip', name: 'Pip', role: 'Kid', icon: '🧒', likes: 'berry' }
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
    { id: 'q12', npc: 'mabel', text: 'Restore Moonlight Acres (all above)', check: function (s) { return s.questsDone.length >= 11; }, reward: 1000 }
  ];
  var UPGRADES = {
    house: [{ cost: 800, wood: 20, name: 'Cosy Cottage (+energy)' }, { cost: 2000, wood: 40, stone: 20, name: 'Moonlight Manor' }],
    barn: [{ cost: 600, wood: 30, name: 'Big Barn (+animal room)' }, { cost: 1500, wood: 50, stone: 30, name: 'Grand Barn' }],
    sprinkler: [{ cost: 500, stone: 10, name: 'Sprinklers (auto-water)' }],
    tools: [{ cost: 400, stone: 15, name: 'Steel Tools (less energy)' }, { cost: 1000, stone: 30, name: 'Moonsteel Tools' }]
  };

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
  function sellPrice(s, item, quality) {
    var base = CROPS[item] ? CROPS[item].sell : (ITEMS[item] ? ITEMS[item].sell : (RECIPES[item] ? RECIPES[item].sell : 0));
    var p = base * priceFactor(s.day, item) * (quality === 2 ? 1.25 : quality === 1 ? 1.1 : 1);
    if (CROPS[item]) p = Math.min(p, CROPS[item].seed * 1.8); // economy cap
    return Math.max(1, Math.floor(p));
  }
  function hearts(s, id) { return Math.min(10, Math.floor((s.relationships[id] || 0) / 50)); }

  function newGame() {
    var plots = [];
    for (var i = 0; i < 48; i++) plots.push({ tilled: false, crop: null, growth: 0, watered: false, quality: 0 });
    return {
      v: 1, marker: MARKER, coins: 250, day: 1, minute: 360, energy: 100,
      x: 10, y: 10, area: 'farm',
      inventory: { turnip: 0 }, seeds: { turnip: 6, potato: 4, carrot: 4 },
      plots: plots, animals: [{ type: 'chicken', fed: true, ready: false, timer: 0 }],
      relationships: {}, talkedToday: {}, giftedToday: {},
      questsDone: [], upgrades: { house: 0, barn: 0, sprinkler: 0, tools: 0 },
      stats: { harvested: 0, sold: 0, earned: 0, fished: 0, foraged: 0, wood: 0, cooked: 0, festivals: 0, gifts: 0 },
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
    if (s.coins < amount) return false;
    s.coins -= amount; s.ledger.push({ day: s.day, amount: -amount, why: why });
    return true;
  }

  function till(s, i) {
    var p = s.plots[i]; if (!p || p.tilled) return { ok: false, msg: 'Already tilled' };
    if (!spendEnergy(s, 2)) return { ok: false, msg: 'Too tired — sleep or eat' };
    p.tilled = true; return { ok: true, msg: 'Tilled soil' };
  }
  function plant(s, i, crop) {
    var p = s.plots[i], c = CROPS[crop];
    if (!p || !c) return { ok: false, msg: 'No plot/crop' };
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
  function isRipe(p) { return p.crop && p.growth >= CROPS[p.crop].days; }
  function harvest(s, i) {
    var p = s.plots[i]; if (!p || !isRipe(p)) return { ok: false, msg: 'Not ripe yet' };
    if (!spendEnergy(s, 2)) return { ok: false, msg: 'Too tired' };
    var crop = p.crop;
    addInv(s, crop, 1); s.stats.harvested++;
    if (CROPS[crop].regrow) { p.growth = CROPS[crop].days - CROPS[crop].regrow; p.watered = false; }
    else { p.crop = null; p.growth = 0; p.watered = false; p.quality = 0; }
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
  function buyAnimal(s, type) {
    var a = ANIMALS[type]; if (!a) return { ok: false, msg: 'Unknown animal' };
    var cap = 4 + s.upgrades.barn * 4;
    if (s.animals.length >= cap) return { ok: false, msg: 'Barn full — upgrade barn' };
    if (!spend(s, a.price, 'animal:' + type)) return { ok: false, msg: 'Not enough coins' };
    s.animals.push({ type: type, fed: false, ready: false, timer: 0 });
    return { ok: true, msg: 'Welcome, ' + a.name + '!' };
  }
  function feedAnimals(s) {
    var need = s.animals.filter(function (a) { return !a.fed; }).length;
    if (!need) return { ok: false, msg: 'All fed' };
    var hay = s.inventory.hay || 0, wheat = s.inventory.wheat || 0;
    if (hay + wheat < need) return { ok: false, msg: 'Need ' + need + ' hay/wheat (buy hay at market, 5c)' };
    var useHay = Math.min(hay, need); addInv(s, 'hay', -useHay); addInv(s, 'wheat', -(need - useHay));
    s.animals.forEach(function (a) { a.fed = true; });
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
    return got ? { ok: true, msg: 'Collected ' + got + ' products', got: got } : { ok: false, msg: 'No products ready' };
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
    return { ok: true, msg: npc.name + ': "Lovely day on the Acres!"', hearts: hearts(s, npcId) };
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
    var lvl = s.upgrades[kind];
    if (lvl >= list.length) return { ok: false, msg: 'Max level' };
    var u = list[lvl];
    if (s.coins < u.cost) return { ok: false, msg: 'Need ' + u.cost + ' coins' };
    if (u.wood && (s.inventory.wood || 0) < u.wood) return { ok: false, msg: 'Need ' + u.wood + ' wood' };
    if (u.stone && (s.inventory.stone || 0) < u.stone) return { ok: false, msg: 'Need ' + u.stone + ' stone' };
    spend(s, u.cost, 'upgrade:' + kind);
    if (u.wood) addInv(s, 'wood', -u.wood);
    if (u.stone) addInv(s, 'stone', -u.stone);
    s.upgrades[kind]++;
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
    var report = { day: s.day + 1, grown: 0, withered: 0, products: 0, weather: null, seasonChanged: false };
    var oldSeason = seasonOf(s.day);
    s.day++; s.minute = 360; s.energy = maxEnergy(s);
    s.talkedToday = {}; s.giftedToday = {}; s.forageLeft = 6; s.treesLeft = 8;
    report.weather = weatherOf(s.day);
    report.seasonChanged = seasonOf(s.day) !== oldSeason;
    var rainy = report.weather === 'rain' || report.weather === 'snow';
    s.plots.forEach(function (p) {
      if (!p.crop) return;
      if (CROPS[p.crop].seasons.indexOf(seasonOf(s.day)) < 0) { p.crop = null; p.growth = 0; report.withered++; return; }
      if (p.watered || rainy || s.upgrades.sprinkler > 0) {
        if (!isRipe(p)) { p.growth++; report.grown++; }
        if (p.watered && p.quality < 2 && p.growth % 2 === 0) p.quality++;
      }
      p.watered = false;
    });
    s.animals.forEach(function (a) {
      if (a.fed) { a.timer++; if (a.timer >= ANIMALS[a.type].every) { a.ready = true; a.timer = 0; report.products++; } }
      a.fed = false;
    });
    return report;
  }
  function serialize(s) { return JSON.stringify(s); }
  function deserialize(json) {
    try {
      var s = typeof json === 'string' ? JSON.parse(json) : json;
      if (!s || s.v !== 1 || !Array.isArray(s.plots) || s.plots.length !== 48) return null;
      var fresh = newGame();
      for (var k in fresh) if (s[k] === undefined) s[k] = fresh[k];
      return s;
    } catch (e) { return null; }
  }
  function totalInventoryValue(s) {
    var t = s.coins;
    for (var k in s.inventory) t += sellPrice(s, k, 0) * s.inventory[k];
    for (var k2 in s.seeds) t += CROPS[k2].seed * s.seeds[k2];
    return t;
  }

  var api = {
    MARKER: MARKER, SEASONS: SEASONS, DAYS_PER_SEASON: DAYS_PER_SEASON, CROPS: CROPS,
    ITEMS: ITEMS, RECIPES: RECIPES, ANIMALS: ANIMALS, NPCS: NPCS, QUESTS: QUESTS, UPGRADES: UPGRADES,
    seasonOf: seasonOf, dayOfSeason: dayOfSeason, weatherOf: weatherOf, priceFactor: priceFactor,
    sellPrice: sellPrice, hearts: hearts, newGame: newGame, maxEnergy: maxEnergy,
    till: till, plant: plant, water: water, isRipe: isRipe, harvest: harvest,
    buySeed: buySeed, sell: sell, cook: cook, eat: eat, buyAnimal: buyAnimal,
    feedAnimals: feedAnimals, buyHay: buyHay, collectAnimals: collectAnimals,
    forage: forage, chop: chop, fish: fish, talk: talk, gift: gift,
    claimQuests: claimQuests, upgrade: upgrade, isFestivalDay: isFestivalDay,
    attendFestival: attendFestival, sleep: sleep, serialize: serialize,
    deserialize: deserialize, totalInventoryValue: totalInventoryValue, earn: earn
  };
  global.MoonlightAcres = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
