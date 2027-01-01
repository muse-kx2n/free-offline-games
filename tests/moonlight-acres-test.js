'use strict';
/* Moonlight Acres — engine tests. Run: node hidden_files/moonlight-acres-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'files', 'arcade', 'moonlight-acres');
const E = require(path.join(dir, 'engine.js'));
let pass = 0, fail = 0;
function ok(c, name) { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } }

/* packaging */
const files = ['index.html', 'style.css', 'engine.js', 'game.js'];
const all = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
ok(all.includes('moonlight-acres-1'), 'marker moonlight-acres-1');
ok(!/https?:\/\//.test(all), 'zero external URLs (offline)');
ok(all.includes('../arcade/passport.js') && all.includes('ArcadePassport'), 'guarded Passport');
ok(all.includes("'moonlight-acres'"), 'passport slug moonlight-acres');
for (const f of ['engine.js', 'game.js']) {
  try { new vm.Script(fs.readFileSync(path.join(dir, f), 'utf8')); ok(true, f + ' syntax'); }
  catch (e) { ok(false, f + ' syntax ' + e.message); }
}

/* catalogue / economy caps */
ok(Object.keys(E.CROPS).length >= 16, '16+ crops');
ok(Object.values(E.CROPS).every(c => c.sell <= c.seed * 1.7 + 0.01), 'crop sell <=1.7x seed');
{
  const s = E.newGame(); let capped = true;
  for (let d = 1; d <= 56; d++) { s.day = d;
    for (const id in E.CROPS) if (E.sellPrice(s, id, 2) > E.CROPS[id].seed * 1.8 + 0.01) capped = false; }
  ok(capped, 'quality+market sell capped 1.8x seed all year');
}
ok(Object.values(E.RECIPES).every(r => {
  const base = Object.entries(r.needs).reduce((t, [k, n]) =>
    t + (E.CROPS[k] ? E.CROPS[k].sell : E.ITEMS[k].sell) * n, 0);
  return r.sell <= base * 1.8 + 0.01;
}), 'cooked sell <=1.8x ingredient value');
ok(E.NPCS.length === 8 && E.QUESTS.length === 15, '8 NPCs, 15 quests (expansion)');

/* seasons / weather determinism */
ok(E.seasonOf(1) === 0 && E.seasonOf(8) === 1 && E.seasonOf(15) === 2 && E.seasonOf(22) === 3 && E.seasonOf(29) === 0, 'season cycle 7d');
ok(E.weatherOf(5) === E.weatherOf(5) && E.priceFactor(5, 'turnip') === E.priceFactor(5, 'turnip'), 'deterministic weather/prices');
ok(E.priceFactor(3, 'corn') >= 0.9 && E.priceFactor(3, 'corn') <= 1.1, 'market factor 0.9-1.1');
ok(E.isFestivalDay(7) && E.isFestivalDay(14) && !E.isFestivalDay(8), 'festival last day of season');

/* farming loop */
{
  const s = E.newGame();
  ok(!E.plant(s, 0, 'turnip').ok, 'cannot plant untilled');
  ok(E.till(s, 0).ok && !E.till(s, 0).ok, 'till once');
  ok(!E.plant(s, 0, 'tomato').ok, 'out-of-season planting rejected (tomato in spring)');
  const seedsBefore = s.seeds.turnip;
  ok(E.plant(s, 0, 'turnip').ok && s.seeds.turnip === seedsBefore - 1, 'plant consumes seed');
  ok(!E.harvest(s, 0).ok, 'cannot harvest unripe');
  // unwatered + no rain/sprinkler: may grow if rain; force dry by checking growth logic over sleeps with water
  E.water(s, 0); E.sleep(s);
  ok(s.plots[0].growth === 1, 'watered crop grows overnight');
  E.water(s, 0); E.sleep(s);
  ok(E.isRipe(s.plots[0]), 'turnip ripe after 2 watered days');
  const invBefore = s.inventory.turnip || 0;
  ok(E.harvest(s, 0).ok && s.inventory.turnip === invBefore + 1, 'harvest adds exactly 1');
  ok(s.plots[0].crop === null && s.plots[0].tilled, 'plot cleared, stays tilled');
}
/* regrow crop */
{
  const s = E.newGame(); s.day = 8; // summer
  s.seeds.tomato = 1; E.till(s, 1); E.plant(s, 1, 'tomato');
  for (let i = 0; i < 4; i++) { E.water(s, 1); E.sleep(s); }
  ok(E.isRipe(s.plots[1]), 'tomato ripe');
  E.harvest(s, 1);
  ok(s.plots[1].crop === 'tomato' && !E.isRipe(s.plots[1]), 'regrow crop stays planted');
}
/* season wither */
{
  const s = E.newGame(); s.day = 7; s.seeds.turnip = 1;
  E.till(s, 2); E.plant(s, 2, 'turnip'); // spring ok
  const r = E.sleep(s); // -> summer, turnip seasons spring/winter
  ok(r.withered === 1 && s.plots[2].crop === null, 'out-of-season crop withers at season turn');
}
/* sprinkler */
{
  const s = E.newGame(); s.upgrades.sprinkler = 1;
  E.till(s, 3); E.plant(s, 3, 'potato'); E.sleep(s);
  ok(s.plots[3].growth === 1, 'sprinkler grows unwatered crop');
}

/* market conservation */
{
  const s = E.newGame();
  const coins0 = s.coins;
  ok(E.buySeed(s, 'carrot', 2).ok && s.coins === coins0 - 28 && s.seeds.carrot === 6, 'buy seeds exact');
  s.coins = 5; ok(!E.buySeed(s, 'melon', 1).ok && s.coins === 5, 'cannot overspend');
  s.inventory.turnip = 3; const c0 = s.coins;
  const r = E.sell(s, 'turnip', 99);
  ok(r.ok && !s.inventory.turnip && s.coins === c0 + r.total && s.stats.sold === 3, 'sell all conserves coins/items');
  ok(!E.sell(s, 'turnip', 1).ok, 'cannot sell unpossessed');
}

/* animals */
{
  const s = E.newGame(); s.animals[0].fed = false;
  ok(!E.feedAnimals(s).ok, 'feed fails without hay/wheat');
  E.buyHay(s, 5);
  ok(E.feedAnimals(s).ok && s.inventory.hay === 4, 'feed consumes 1 hay for 1 chicken');
  E.sleep(s);
  ok(s.animals[0].ready, 'fed chicken produces egg overnight');
  const r = E.collectAnimals(s);
  ok(r.ok && s.inventory.egg === 1 && !E.collectAnimals(s).ok, 'collect once only');
  s.coins = 10000;
  let bought = 0; while (E.buyAnimal(s, 'chicken').ok) bought++;
  ok(s.animals.length === 4, 'barn capacity enforced');
  s.upgrades.barn = 1; ok(E.buyAnimal(s, 'cow').ok, 'barn upgrade raises capacity');
}

/* cooking / eating */
{
  const s = E.newGame(); s.inventory = { egg: 2, pepper: 1 };
  ok(E.cook(s, 'omelette').ok && s.inventory.omelette === 1 && !s.inventory.egg, 'cook consumes ingredients');
  s.energy = 10; ok(E.eat(s, 'omelette').ok && s.energy === 50, 'eat restores energy');
  ok(!E.cook(s, 'pie').ok, 'cook missing ingredients rejected');
}

/* forage / chop / fish */
{
  const s = E.newGame();
  ok(E.forage(s, () => 0.1).item === 'berry', 'forage berry');
  ok(E.chop(s).ok && s.inventory.wood === 2, 'chop +2 wood');
  ok(E.fish(s, () => 0.9).caught && s.inventory.fish === 1, 'fish caught');
  ok(!E.fish(s, () => 0.1).caught, 'fish escapes sometimes');
  s.energy = 0; ok(!E.chop(s).ok && !E.fish(s).ok, 'no energy no work');
}

/* NPCs / gifts */
{
  const s = E.newGame(); s.inventory.strawberry = 2;
  E.talk(s, 'mabel'); E.talk(s, 'mabel');
  ok(s.relationships.mabel === 10, 'talk friendship once per day');
  ok(E.gift(s, 'mabel', 'strawberry').ok && s.relationships.mabel === 60, 'loved gift +50');
  ok(!E.gift(s, 'mabel', 'strawberry').ok, 'one gift per day');
  ok(E.hearts(s, 'mabel') === 1, 'hearts from points');
  E.sleep(s); ok(E.gift(s, 'mabel', 'strawberry').ok, 'gift again next day');
}

/* quests idempotent + festival */
{
  const s = E.newGame(); s.stats.sold = 3;
  const c0 = s.coins;
  const claimed = E.claimQuests(s);
  ok(claimed.length === 1 && s.coins === c0 + 60, 'quest reward paid');
  ok(E.claimQuests(s).length === 0 && s.coins === c0 + 60, 'quest not double-paid');
  s.day = 7; const c1 = s.coins;
  ok(E.attendFestival(s).ok && s.coins > c1, 'festival prize');
  const c2 = s.coins; ok(!E.attendFestival(s).ok && s.coins === c2, 'festival once per day');
  s.day = 8; ok(!E.attendFestival(s).ok, 'no festival off-day');
}

/* upgrades */
{
  const s = E.newGame(); s.coins = 5000; s.inventory.wood = 20;
  ok(E.upgrade(s, 'house').ok && E.maxEnergy(s) === 125 && !s.inventory.wood, 'house upgrade consumes wood, +energy');
  ok(!E.upgrade(s, 'house').ok, 'next house needs more wood/stone');
  s.inventory.wood = 40; s.inventory.stone = 20;
  ok(E.upgrade(s, 'house').ok && !E.upgrade(s, 'house').ok, 'house max level');
}

/* sleep / energy */
{
  const s = E.newGame(); s.energy = 3; s.minute = 1200;
  const r = E.sleep(s);
  ok(s.day === 2 && s.energy === E.maxEnergy(s) && s.minute === 360 && r.day === 2, 'sleep resets day/energy');
}

/* save round-trip + corruption */
{
  const s = E.newGame(); E.till(s, 0); E.plant(s, 0, 'carrot'); s.coins = 777;
  const back = E.deserialize(E.serialize(s));
  ok(back && back.coins === 777 && back.plots[0].crop === 'carrot', 'save round-trip');
  ok(E.deserialize('not json') === null && E.deserialize('{"v":9}') === null, 'corrupt save rejected');
  const old = JSON.parse(E.serialize(s)); delete old.festivalDay;
  ok(E.deserialize(JSON.stringify(old)).festivalDay === 0, 'missing fields migrated');
}

/* long-run economy simulation: no negative coins, conservation sane */
{
  const s = E.newGame(); let rngState = 42;
  const rng = () => { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState / 0x7fffffff; };
  for (let d = 0; d < 56; d++) {
    const season = E.seasonOf(s.day);
    const cropId = Object.keys(E.CROPS).find(id => E.CROPS[id].seasons.includes(season) && E.CROPS[id].days <= 4);
    for (let i = 0; i < 12; i++) {
      if (!s.plots[i].tilled) E.till(s, i);
      if (!s.plots[i].crop) { if (!s.seeds[cropId]) E.buySeed(s, cropId, 4); E.plant(s, i, cropId); }
      if (s.plots[i].crop && E.isRipe(s.plots[i])) E.harvest(s, i);
      if (s.plots[i].crop) E.water(s, i);
    }
    E.buyHay(s, 2); E.feedAnimals(s); E.collectAnimals(s);
    for (const k of Object.keys(s.inventory)) E.sell(s, k, 999);
    E.claimQuests(s);
    if (E.isFestivalDay(s.day)) E.attendFestival(s);
    E.sleep(s);
    if (s.coins < 0) { ok(false, 'coins never negative'); break; }
    if (d === 55) ok(true, '56-day sim: coins never negative');
  }
  ok(s.stats.earned > 500, '56-day sim earns (' + s.stats.earned + ')');
  ok(s.questsDone.length >= 3, '56-day sim completes quests (' + s.questsDone.length + ')');
  ok(Number.isFinite(E.totalInventoryValue(s)), 'inventory value finite');
}


/* ===== expansion 2: pigs / cheese / butcher / proximity / sprinklers / village ===== */
ok(E.ANIMALS.pig && E.ITEMS.cheese && E.ITEMS.agedCheese && E.ITEMS.beef && E.ITEMS.pork && E.ITEMS.bacon && E.ITEMS.truffle,
  'expansion catalogue: pig, cheese, aged, beef, pork, bacon, truffle');
ok(all.includes('navigator.vibrate') && all.includes('autoCollectNear') && all.includes('autoFeedNear'),
  'game wires guarded haptics + proximity auto-collect/feed');
ok(all.includes('popSound') && all.includes('floaters') && all.includes('stepAnimals') && all.includes('sprinklerPositions'),
  'game wires collect pop, floating labels, animal movement, sprinkler spray');

/* economy caps: processed <=1.8x raw net, combined multiplier <=8x, butcher no profit loop */
ok(Object.values(E.PROCESSING).every(p => E.ITEMS[p.out].sell <= p.rawValue * 1.8 + 0.01),
  'processed sell <=1.8x cumulative raw value');
ok(E.ITEMS.agedCheese.sell <= 2 * E.ITEMS.milk.sell * 1.8 + 0.01, 'aged cheese capped vs milk it came from');
{
  const s = E.newGame(); s.upgrades.cheesePress = 1; s.upgrades.butcher = 1;
  let okCap = true, okMult = true;
  for (let d = 1; d <= 56; d++) { s.day = d;
    for (const id of ['cheese', 'agedCheese', 'bacon', 'beefStew', 'baconBreakfast', 'cheeseBoard']) {
      if (E.sellPrice(s, id, 2) > E.rawValue(id) * 1.8 + 0.01) okCap = false;
      if (E.combinedMultiplier(s, id, 2) > 8) okMult = false;
    }
    for (const id in E.CROPS) if (E.combinedMultiplier(s, id, 2) > 8) okMult = false;
  }
  ok(okCap, 'processed/cooked market price capped 1.8x raw all year');
  ok(okMult, 'combined price multiplier <=8x everywhere');
}
ok(E.BUTCHER.cow.maxYield * E.ITEMS.beef.sell - E.BUTCHER.cow.fee < E.ANIMALS.cow.price,
  'buy cow -> butcher cannot profit (max beef net < price)');
ok(E.BUTCHER.pig.maxYield * E.ITEMS.bacon.sell - E.BUTCHER.pig.fee - E.BUTCHER.pig.maxYield * E.PROCESSING.bacon.fee < E.ANIMALS.pig.price,
  'buy pig -> pork -> bacon cannot profit');

/* pig pen gate + pig/truffle loop */
{
  const s = E.newGame(); s.coins = 5000;
  ok(!E.buyAnimal(s, 'pig').ok && s.coins === 5000, 'pig requires pig pen, no charge');
  s.inventory.wood = 30;
  ok(E.upgrade(s, 'pigpen').ok && E.buyAnimal(s, 'pig').ok, 'build pig pen, buy pig');
  const pig = s.animals.find(a => a.type === 'pig');
  ok(pig.weight === 70 && pig.px >= E.WORLD.pigPen.x && pig.px <= E.WORLD.pigPen.x + E.WORLD.pigPen.w, 'pig starts in pig pen with weight');
  s.inventory.hay = 5;
  for (let d = 0; d < 3; d++) { E.feedAnimals(s); E.sleep(s); }
  ok(pig.ready && pig.weight > 70, 'fed pig gains weight, truffle ready after 3 days');
  const ev = E.autoCollectNear(s, pig.px, pig.py);
  ok(ev.some(e => e.item === 'truffle') && s.inventory.truffle === 1 && !pig.ready, 'proximity collects truffle');
  ok(E.autoCollectNear(s, pig.px, pig.py).length === 0, 'auto-collect idempotent (no double truffle)');
}

/* cheese press: milk -> cheese -> aged, time + fee + conservation */
{
  const s = E.newGame(); s.coins = 5000; s.inventory = { milk: 3, wood: 20, stone: 20 };
  ok(!E.startProcessing(s, 'cheese').ok && s.inventory.milk === 3, 'cheese needs press built, milk kept');
  ok(E.upgrade(s, 'cheesePress').ok, 'build cheese press');
  const c0 = s.coins;
  const r = E.startProcessing(s, 'cheese');
  ok(r.ok && s.inventory.milk === 1 && s.coins === c0 - 10 && s.processing.length === 1, 'press consumes 2 milk + 10c fee');
  ok(E.collectProcessing(s).length === 0 && !s.inventory.cheese, 'cheese not ready same day');
  E.sleep(s);
  const got = E.collectProcessing(s);
  ok(got.length === 1 && s.inventory.cheese === 1 && E.collectProcessing(s).length === 0, 'cheese ready next day, collected once');
  ok(E.startProcessing(s, 'agedCheese').ok && !s.inventory.cheese, 'age the cheese');
  E.sleep(s); ok(E.collectProcessing(s).length === 0, 'aged cheese takes 2 days');
  E.sleep(s); E.collectProcessing(s);
  ok(s.inventory.agedCheese === 1, 'aged cheese collected');
  s.coins = 0; s.inventory.milk = 2;
  ok(!E.startProcessing(s, 'cheese').ok && s.inventory.milk === 2, 'cannot overspend processing fee');
}

/* butcher: cow beef + pig pork/bacon, cost/time, guards */
{
  const s = E.newGame(); s.coins = 9000; s.inventory = { wood: 40, stone: 30, hay: 20 };
  s.upgrades.barn = 2; s.upgrades.pigpen = 1;
  E.buyAnimal(s, 'cow'); E.buyAnimal(s, 'pig');
  const cow = s.animals.find(a => a.type === 'cow'), pig = s.animals.find(a => a.type === 'pig');
  ok(!E.butcherAnimal(s, cow.id).ok && s.animals.includes(cow), 'butcher requires building, cow kept');
  ok(E.upgrade(s, 'butcher').ok, 'build village butcher');
  ok(!E.butcherAnimal(s, s.animals[0].id).ok, 'chickens are not butchered');
  cow.weight = 520; // well-fed heavy cow -> max yield
  const c0 = s.coins, n0 = s.animals.length;
  const r = E.butcherAnimal(s, cow.id);
  ok(r.ok && r.qty === 5 && s.animals.length === n0 - 1 && s.coins === c0 - 50, 'heavy cow -> 5 beef, fee paid, animal removed');
  ok(!E.butcherAnimal(s, cow.id).ok, 'cannot butcher same animal twice');
  ok(E.collectProcessing(s, 'butcher').length === 0, 'beef not ready same day');
  E.sleep(s);
  const ev = E.autoCollectNear(s, E.WORLD.butcher.x, E.WORLD.butcher.y);
  ok(ev.some(e => e.item === 'beef' && e.qty === 5) && s.inventory.beef === 5, 'walk to butcher auto-collects beef');
  pig.weight = 130;
  const rp = E.butcherAnimal(s, pig.id);
  ok(rp.ok && rp.qty === 4, 'heavy pig -> 4 pork');
  E.sleep(s); E.collectProcessing(s, 'butcher');
  ok(s.inventory.pork === 4, 'pork collected');
  ok(E.startProcessing(s, 'bacon').ok, 'smoke bacon from pork');
  E.sleep(s); E.collectProcessing(s, 'butcher');
  ok(s.inventory.bacon === 1 && s.inventory.pork === 3, 'bacon ready next day, pork conserved');
  const s2 = E.newGame(); s2.upgrades.butcher = 1; s2.upgrades.barn = 1; s2.coins = 600;
  E.buyAnimal(s2, 'cow'); const cow2 = s2.animals.find(a => a.type === 'cow');
  ok(!E.butcherAnimal(s2, cow2.id).ok && s2.animals.includes(cow2) && s2.coins === 0, 'cannot overspend butcher fee');
}

/* proximity auto-collect crops + auto-feed + hints */
{
  const s = E.newGame();
  E.till(s, 0); E.plant(s, 0, 'turnip');
  s.plots[0].growth = 2; // ripe
  const c = E.plotCenter(0);
  ok(E.autoCollectNear(s, c.x + 6, c.y).length === 0 && E.isRipe(s.plots[0]), 'far away: no auto-collect');
  const ev = E.autoCollectNear(s, c.x, c.y);
  ok(ev.length === 1 && ev[0].item === 'turnip' && ev[0].label.includes('Turnip') && s.inventory.turnip === 1,
    'walk over ripe crop auto-collects with label');
  ok(E.autoCollectNear(s, c.x, c.y).length === 0 && s.inventory.turnip === 1, 'crop auto-collect idempotent');
  // regrow crop auto-collect keeps plant
  s.day = 8; s.seeds.tomato = 1; E.till(s, 1); E.plant(s, 1, 'tomato'); s.plots[1].growth = 4;
  const c1 = E.plotCenter(1);
  E.autoCollectNear(s, c1.x, c1.y);
  ok(s.inventory.tomato === 1 && s.plots[1].crop === 'tomato', 'regrow crop auto-collects, plant stays');
  // auto-feed
  const s3 = E.newGame(); s3.animals[0].fed = false; s3.inventory.hay = 2;
  const a = s3.animals[0];
  const fr = E.autoFeedNear(s3, a.px, a.py);
  ok(fr.fed.length === 1 && a.fed && s3.inventory.hay === 1, 'walk near hungry animal auto-feeds from hay');
  a.fed = false; s3.inventory.hay = 0;
  const fr2 = E.autoFeedNear(s3, a.px, a.py);
  ok(fr2.fed.length === 0 && fr2.needFeed && !a.fed, 'no hay: needFeed hint, animal unfed, nothing consumed');
  // hints: talk + sell one-tap
  const s4 = E.newGame(); s4.inventory = { turnip: 2, hay: 3, wood: 5 };
  const hints = E.proximityHints(s4, E.WORLD.market.x, E.WORLD.market.y);
  ok(hints.some(h => h.kind === 'market' && h.sellCount === 2 && h.sellValue > 0), 'market hint shows one-tap sell count/value');
  const npcHints = E.proximityHints(s4, E.WORLD.npc.otto.x, E.WORLD.npc.otto.y);
  ok(npcHints.some(h => h.kind === 'npc' && h.npc.id === 'otto'), 'talk hint near Otto');
  const c0 = s4.coins, r = E.sellAll(s4);
  ok(r.ok && r.count === 2 && s4.coins === c0 + r.total && s4.inventory.hay === 3 && s4.inventory.wood === 5,
    'sell-all sells produce, keeps hay/wood');
  ok(!E.sellAll(s4).ok && s4.coins === c0 + r.total, 'sell-all idempotent, no unpossessed sales');
}

/* animal movement: wander/graze inside pen, deterministic rng */
{
  const s = E.newGame(); s.coins = 5000; s.upgrades.barn = 2; s.upgrades.pigpen = 1;
  E.buyAnimal(s, 'cow'); E.buyAnimal(s, 'pig');
  let seed = 7; const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const before = s.animals.map(a => [a.px, a.py]);
  for (let i = 0; i < 600; i++) E.stepAnimals(s, 0.1, rng);
  ok(s.animals.every(a => {
    const pen = a.type === 'pig' ? E.WORLD.pigPen : E.WORLD.barnPen;
    return a.px >= pen.x && a.px <= pen.x + pen.w && a.py >= pen.y && a.py <= pen.y + pen.h;
  }), 'animals stay inside their pens while wandering');
  ok(s.animals.some((a, i) => Math.hypot(a.px - before[i][0], a.py - before[i][1]) > 0.3), 'animals actually move');
  ok(s.animals.every(a => a.mode === 'graze' || a.mode === 'wander'), 'animals graze or wander');
}

/* sprinklers: radius auto-water */
{
  const s = E.newGame();
  ok(E.sprinklerPositions(s).length === 0 && E.applySprinklers(s) === 0, 'no sprinklers before upgrade');
  s.upgrades.sprinkler = 1;
  E.till(s, 0); E.plant(s, 0, 'turnip');
  E.till(s, 63); // locked expanded plot
  ok(E.applySprinklers(s) === 1 && s.plots[0].watered, 'sprinkler auto-waters planted plot in radius');
  ok(E.applySprinklers(s) === 0, 'sprinkler watering idempotent');
  const heads = E.sprinklerPositions(s);
  ok(heads.length === 4 && heads.every(h => h.radius > 0), 'four sprinkler heads with radius');
  s.upgrades.sprinkler = 2;
  ok(E.sprinklerPositions(s)[0].radius > heads[0].radius, 'sprinkler level 2 widens spray');
  const s2 = E.newGame(); s2.upgrades.sprinkler = 1;
  E.till(s2, 3); E.plant(s2, 3, 'potato'); E.sleep(s2);
  ok(s2.plots[3].growth === 1, 'sprinkler grows crop overnight (radius covers field)');
}

/* village expansion: expanded plots + new NPCs/quests */
{
  const s = E.newGame(); s.coins = 5000;
  ok(s.plots.length === 64 && E.plotLocked(s, 48) && !E.plotLocked(s, 47), '64 plots, expanded rows locked');
  ok(!E.till(s, 48).ok, 'cannot till locked expanded plot');
  s.inventory.wood = 30;
  ok(E.upgrade(s, 'plots').ok && !E.plotLocked(s, 48) && E.till(s, 48).ok, 'build expanded plots, till them');
  ok(E.NPCS.some(n => n.id === 'otto') && E.NPCS.some(n => n.id === 'clover'), 'Otto + Clover join village');
  s.inventory.beef = 1;
  ok(E.gift(s, 'otto', 'beef').ok && s.relationships.otto === 50, 'Otto loves beef gift');
  ok(E.talk(s, 'clover').msg.includes('cheese'), 'Clover talks cheese');
  const s2 = E.newGame(); s2.stats.cheeseMade = 1;
  ok(E.claimQuests(s2).some(q => q.id === 'q13'), 'cheese quest completes');
  const c = s2.coins; E.claimQuests(s2);
  ok(s2.coins === c, 'expansion quest reward idempotent');
}

/* save migration v1 -> v2 never wipes */
{
  const v1 = {
    v: 1, marker: 'moonlight-acres-1', coins: 1234, day: 9, minute: 700, energy: 55, x: 12, y: 14, area: 'farm',
    inventory: { milk: 4, egg: 2, wood: 11 }, seeds: { corn: 3 },
    plots: Array.from({ length: 48 }, (_, i) => i === 0
      ? { tilled: true, crop: 'corn', growth: 2, watered: true, quality: 1 }
      : { tilled: false, crop: null, growth: 0, watered: false, quality: 0 }),
    animals: [{ type: 'cow', fed: true, ready: true, timer: 0 }, { type: 'chicken', fed: false, ready: false, timer: 0 }],
    relationships: { mabel: 120 }, talkedToday: {}, giftedToday: {}, questsDone: ['q1', 'q2'],
    upgrades: { house: 1, barn: 1, sprinkler: 1, tools: 0 },
    stats: { harvested: 20, sold: 15, earned: 3000, fished: 2, foraged: 3, wood: 25, cooked: 2, festivals: 1, gifts: 4 },
    ledger: [], txSeen: { 'quest:q1': 1 }, festivalDay: 7, forageLeft: 4, treesLeft: 5
  };
  const s = E.deserialize(JSON.stringify(v1));
  ok(!!s && s.v === 2, 'v1 save migrates to v2');
  ok(s.coins === 1234 && s.day === 9 && s.inventory.milk === 4 && s.inventory.wood === 11 && s.seeds.corn === 3,
    'migration preserves coins/day/inventory/seeds');
  ok(s.plots.length === 64 && s.plots[0].crop === 'corn' && s.plots[0].growth === 2, 'migration pads plots, keeps crops');
  ok(s.animals.length === 2 && s.animals[0].type === 'cow' && s.animals[0].ready && s.animals[0].weight > 0 && s.animals[0].id,
    'migration preserves animals, adds id/weight/position');
  ok(s.relationships.mabel === 120 && s.questsDone.length === 2 && s.upgrades.house === 1 && s.upgrades.sprinkler === 1,
    'migration preserves relationships/quests/upgrades');
  ok(s.upgrades.pigpen === 0 && s.upgrades.butcher === 0 && Array.isArray(s.processing) && s.settings.autoSell === false,
    'migration adds expansion defaults');
  ok(s.stats.harvested === 20 && s.stats.cheeseMade === 0, 'migration preserves stats, adds new counters');
  const again = E.deserialize(E.serialize(s));
  ok(again.coins === 1234 && again.plots.length === 64, 'migrated save round-trips');
  ok(E.deserialize('{"v":3,"plots":[]}') === null, 'future-version save rejected, not wiped silently');
}

/* bag weight feedback */
{
  const s = E.newGame(); s.inventory = { pumpkin: 2, milk: 3 };
  ok(E.bagWeight(s) === 13, 'bag weight sums item weights');
}

/* expansion long-run: cheese + butcher economy stays sane, coins never negative */
{
  const s = E.newGame(); s.coins = 20000; s.inventory = { wood: 200, stone: 100, hay: 200 };
  s.upgrades.barn = 2;
  E.upgrade(s, 'pigpen'); E.upgrade(s, 'cheesePress'); E.upgrade(s, 'butcher'); E.upgrade(s, 'sprinkler'); E.upgrade(s, 'plots');
  E.buyAnimal(s, 'cow'); E.buyAnimal(s, 'cow'); E.buyAnimal(s, 'pig');
  for (let d = 0; d < 28; d++) {
    E.feedAnimals(s);
    s.animals.slice().forEach(a => E.autoCollectNear(s, a.px, a.py)); // walk to each animal
    E.autoCollectNear(s, E.WORLD.cheesePress.x, E.WORLD.cheesePress.y);
    E.autoCollectNear(s, E.WORLD.butcher.x, E.WORLD.butcher.y);
    while ((s.inventory.milk || 0) >= 2) { if (!E.startProcessing(s, 'cheese').ok) break; }
    if ((s.inventory.pork || 0) > 0) E.startProcessing(s, 'bacon');
    if (d === 20) { const pig = s.animals.find(a => a.type === 'pig'); if (pig) E.butcherAnimal(s, pig.id); }
    E.sellAll(s);
    if ((s.inventory.hay || 0) < 10) E.buyHay(s, 10);
    E.claimQuests(s);
    E.sleep(s);
    if (s.coins < 0) { ok(false, 'expansion sim coins never negative'); break; }
    if (d === 27) ok(true, '28-day expansion sim: coins never negative');
  }
  ok(s.stats.cheeseMade >= 3, 'expansion sim makes cheese (' + s.stats.cheeseMade + ')');
  ok(s.stats.butchered === 1 && s.stats.earned > 500, 'expansion sim butchers + earns (' + s.stats.earned + ')');
  ok(Number.isFinite(E.totalInventoryValue(s)) && s.coins >= 0, 'expansion sim value finite');
}

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
