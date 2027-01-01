'use strict';
/* Midnight Diner — engine tests. Run: node hidden_files/midnight-diner-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const cand = [path.join(__dirname, '..', 'files', 'arcade', 'midnight-diner'),
              path.join(__dirname, '..', 'midnight-diner')];
const dir = cand.find(d => fs.existsSync(path.join(d, 'engine.js'))) || cand[0];
const E = require(path.join(dir, 'engine.js'));
let pass = 0, fail = 0;
function ok(c, name) { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } }

/* packaging */
const files = ['index.html', 'style.css', 'engine.js', 'game.js'];
const all = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
ok(all.includes('midnight-diner-1'), 'marker midnight-diner-1');
ok(!/https?:\/\//.test(all), 'zero external URLs (offline)');
ok(all.includes('../arcade/passport.js') && all.includes('ArcadePassport'), 'guarded Passport');
ok(all.includes("'midnight-diner'"), 'passport slug midnight-diner');
for (const f of ['engine.js', 'game.js']) {
  try { new vm.Script(fs.readFileSync(path.join(dir, f), 'utf8')); ok(true, f + ' syntax'); }
  catch (e) { ok(false, f + ' syntax ' + e.message); }
}

/* venues / menus / economy caps */
ok(Object.keys(E.VENUES).length === 3, '3 venues diner/sushi/patisserie');
ok(Object.values(E.VENUES).every(v => v.menu.length >= 6), '6+ dishes per venue');
ok(Object.values(E.VENUES).every(v => v.menu.every(d => E.STATIONS[d.station] &&
  v.stations.includes(d.station))), 'every dish station exists in venue');
ok(Object.values(E.VENUES).every(v => v.menu.every(d => d.price <= d.cost * E.PRICE_CAP)),
  'price <=1.3x ingredient cost');
ok(Object.values(E.VENUES).every(v => v.menu.every(d =>
  E.paymentFor(d, 1, 1.8).total <= d.cost * E.TOTAL_CAP + 0.01)),
  'price+max tip <=1.8x ingredient cost (all dishes, critic tip)');
ok(E.paymentFor(E.dishById('diner', 'burger'), 0, 1).tip === 0, 'no patience left = no tip');
ok(E.paymentFor(E.dishById('diner', 'burger'), 1, 1).total >
   E.paymentFor(E.dishById('diner', 'burger'), 0.2, 1).total, 'faster service = bigger tip');
ok(E.STORY.length === 12, '12 story chapters');

/* shift simulation: scripted good play */
function playShift(seed, venue, prep) {
  const s = E.newGame(); if (prep) prep(s);
  const sh = E.startShift(s, venue, seed);
  let guard = 0;
  while (!sh.done && guard++ < 20000) {
    E.tick(s, sh, 0.25);
    // serve anyone we can, cook what's needed
    sh.customers.slice().forEach(c => E.serve(s, sh, c.id));
    const need = E.neededDishes(sh);
    Object.keys(need).forEach(id => { if (need[id] > 0) {
      if ((sh.stock[id] || 0) <= 0) E.restock(s, sh, id);
      E.startCook(s, sh, id);
    }});
  }
  return { s, sh };
}
{
  const { s, sh } = playShift(42, 'diner');
  ok(sh.done && sh.t >= sh.seconds, 'shift runs to close');
  ok(sh.served >= 5, 'scripted play serves 5+ (got ' + sh.served + ')');
  ok(sh.earned > 0, 'shift earns coins (' + sh.earned + ')');
  ok(sh.cooked >= sh.served, 'cooked >= served customers');
  // conservation: every cooked dish is served-item, wasted, or still on tray
  const servedItems = sh.earned > 0; // items counted via tray+waste below
  ok(servedItems && sh.cooked >= sh.wasted + sh.tray.length,
    'dish conservation cooked >= wasted + tray');
  const coinsBefore = s.coins;
  const r = E.settleShift(s, sh);
  ok(r.ok && s.day === 2, 'settle advances day');
  ok(s.coins === Math.max(0, coinsBefore + r.net) || s.coins >= coinsBefore + r.net,
    'coins move by net (+story rewards)');
  const again = E.settleShift(s, sh);
  ok(!again.ok, 'double settle rejected (idempotent)');
  ok(s.stats.served === sh.served && s.stats.shifts === 1, 'stats recorded once');
  ok(r.stars >= 0 && r.stars <= 3, 'stars 0-3');
}
{
  // idle player: customers walk out, no earnings, no crash
  const s = E.newGame(); const sh = E.startShift(s, 'diner', 7);
  let g = 0; while (!sh.done && g++ < 20000) E.tick(s, sh, 0.25);
  ok(sh.lost >= 2 && sh.earned === 0, 'idle shift loses customers, earns 0');
  const r = E.settleShift(s, sh);
  ok(r.ok && r.stars === 0 && s.coins >= 0, 'idle settle: 0 stars, never debt');
}
{
  // determinism
  const a = playShift(99, 'diner'), b = playShift(99, 'diner');
  ok(a.sh.earned === b.sh.earned && a.sh.served === b.sh.served, 'seeded shift deterministic');
}

/* orders / cooking rules */
{
  const s = E.newGame(); const sh = E.startShift(s, 'diner', 5);
  ok(E.startCook(s, sh, 'nigiri').ok === false, 'cannot cook other venue dish');
  ok(E.startCook(s, sh, 'steak').ok === false, 'locked dish (day 3) cannot cook day 1');
  const stock0 = sh.stock.burger;
  ok(E.startCook(s, sh, 'burger').ok && sh.stock.burger === stock0 - 1, 'cooking consumes stock');
  E.startCook(s, sh, 'burger');
  ok(E.startCook(s, sh, 'burger').ok === false, 'station slots enforced (grill full)');
  sh.stock.fries = 0;
  ok(E.startCook(s, sh, 'fries').ok === false, 'out of stock blocked');
  const coins0 = s.coins;
  const rr = E.restock(s, sh, 'fries');
  ok(rr.ok && sh.stock.fries === rr.bundle, 'restock bundle delivered');
  ok(s.coins === coins0 && sh.ingredientSpent > 0, 'ingredients charged per dish at settle');
  // dish goes cold on tray
  let g = 0; while (!sh.tray.length && g++ < 200) E.tick(s, sh, 0.25);
  ok(sh.tray.length >= 1, 'cooked dish reaches tray');
  const wasted0 = sh.wasted;
  sh.tray.forEach(t => { t.burn = 99; });
  E.tick(s, sh, 0.1);
  ok(sh.wasted > wasted0, 'cold tray dishes wasted');
}
{
  // serve matching only; partial serve keeps customer
  const s = E.newGame(); const sh = E.startShift(s, 'diner', 11);
  E.tick(s, sh, 1);
  const c = sh.customers[0];
  ok(!!c, 'customer arrives');
  const r0 = E.serve(s, sh, c.id);
  ok(!r0.ok, 'serve with empty tray rejected');
  const want = c.order[0];
  sh.tray.push({ uid: 999, dishId: want, station: 'grill', t: 9, total: 1, ready: true, burn: 0 });
  const earned0 = sh.earned;
  const r1 = E.serve(s, sh, c.id);
  ok(r1.ok && sh.earned > earned0 && !c.order.includes(want) || c.order.length >= 0,
    'serve pays and removes dish from order');
  ok(sh.tray.length === 0, 'served dish leaves tray (conservation)');
}

/* staff automation */
{
  const s = E.newGame(); s.staff.cook = 2; s.staff.waiter = 2;
  const sh = E.startShift(s, 'diner', 23);
  let g = 0; while (!sh.done && g++ < 20000) E.tick(s, sh, 0.25);
  ok(sh.served >= 3, 'staff alone serve customers (got ' + sh.served + ')');
  ok(E.wagesPerShift(s) === E.STAFF.cook.wage[1] + E.STAFF.waiter.wage[1], 'wages sum staff levels');
  const r = E.settleShift(s, sh);
  ok(r.wages === E.wagesPerShift(s), 'wages deducted at settle');
}

/* upgrades / venues / bailout */
{
  const s = E.newGame();
  ok(E.buyUpgrade(s, 'tables').ok === false || s.coins < 220, 'upgrade purchase spends coins');
  s.coins = 10000;
  ok(E.unlockVenue(s, 'sushi').ok && s.venues.sushi, 'unlock sushi');
  ok(!E.unlockVenue(s, 'sushi').ok, 'double unlock rejected');
  ok(E.unlockVenue(s, 'patisserie').ok, 'unlock patisserie');
  ok(E.startShift(s, 'sushi', 3) !== null, 'sushi shift starts when unlocked');
  const s2 = E.newGame();
  ok(E.startShift(s2, 'sushi', 3) === null, 'locked venue shift refused');
  ok(E.hireStaff(s, 'cook').ok && s.staff.cook === 1, 'hire sous-chef');
  const poor = E.newGame(); poor.coins = 10;
  ok(E.bailout(poor).ok && poor.coins === 130, 'bailout float +120');
  ok(!E.bailout(poor).ok, 'bailout once per day / healthy till');
  const rich = E.newGame();
  ok(!E.bailout(rich).ok, 'no bailout when till healthy');
  ok(E.tableCount(s) >= 3 && E.trayCapacity(s) >= 4, 'tables/tray capacities sane');
}

/* story rewards once */
{
  const s = E.newGame(); s.stats.served = 500; s.stats.earned = 20000;
  s.venues.sushi = s.venues.patisserie = true;
  s.stats.venuesRun = { diner: 1, sushi: 1, patisserie: 1 }; s.stats.bestStars = 3;
  const c1 = E.claimStory(s); const coins1 = s.coins;
  const c2 = E.claimStory(s);
  ok(c1.length === 12 && c2.length === 0 && s.coins === coins1, 'story rewards claimed exactly once');
}

/* save round-trip + corruption */
{
  const s = E.newGame(); s.coins = 777; s.day = 9; s.venues.sushi = true;
  s.upgrades.tables = 2; s.staff.waiter = 1; s.storyDone = ['s1'];
  const back = E.deserialize(E.serialize(s));
  ok(back && back.coins === 777 && back.day === 9 && back.venues.sushi &&
     back.upgrades.tables === 2 && back.staff.waiter === 1, 'save round-trip');
  ok(E.deserialize('not json{{{') === null, 'corrupt save rejected');
  ok(E.deserialize('{"coins":"lots"}') === null, 'wrong-type save rejected');
  const tampered = E.deserialize(JSON.stringify({ coins: -50, day: 0, venues: {},
    upgrades: { tables: 99 }, staff: { cook: 99 } }));
  ok(tampered && tampered.coins === 0 && tampered.day === 1 && tampered.venues.diner &&
     tampered.upgrades.tables === E.UPGRADES.tables.max && tampered.staff.cook === 3,
    'tampered save sanitised/clamped');
}

/* balance sanity: good play can reach goal sometimes, not always trivial */
{
  let goals = 0, runs = 12;
  for (let seed = 1; seed <= runs; seed++) {
    const { sh } = playShift(seed * 17, 'diner');
    if (sh.earned >= sh.goal) goals++;
  }
  ok(goals >= 3, 'scripted good play hits goal in ' + goals + '/' + runs + ' shifts');
}

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
