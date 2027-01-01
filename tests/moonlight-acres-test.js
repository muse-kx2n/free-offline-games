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
ok(E.NPCS.length === 6 && E.QUESTS.length === 12, '6 NPCs, 12 quests');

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

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
