'use strict';
/* Midnight Cards — engine tests. Run: node hidden_files/midnight-cards-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'files', 'arcade', 'midnight-cards');
const E = require(path.join(dir, 'engine.js'));
let pass = 0, fail = 0;
function ok(c, name) { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } }

/* packaging */
const files = ['index.html', 'style.css', 'engine.js', 'game.js'];
const all = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
ok(all.includes('midnight-cards-1'), 'marker midnight-cards-1');
ok(!/https?:\/\//.test(all), 'zero external URLs (offline)');
ok(all.includes('../arcade/passport.js') && all.includes('ArcadePassport'), 'guarded Passport');
ok(all.includes("'midnight-cards'"), 'passport slug midnight-cards');
for (const f of ['engine.js', 'game.js']) {
  try { new vm.Script(fs.readFileSync(path.join(dir, f), 'utf8')); ok(true, f + ' syntax'); }
  catch (e) { ok(false, f + ' syntax ' + e.message); }
}
ok(E.ROOMS.length === 4 && E.RIVALS.length === 8, '4 rooms, 8 rivals');
ok(E.SHOP.every(i => i.cost >= 0), 'shop cosmetics priced in earned chips');

/* deck + shuffle */
const deck = E.makeDeck();
ok(deck.length === 52 && new Set(deck.map(c => c.id)).size === 52, 'deck 52 unique');
const s1 = E.shuffle(deck, E.mulberry32(5)).map(c => c.id).join(',');
const s2 = E.shuffle(deck, E.mulberry32(5)).map(c => c.id).join(',');
const s3 = E.shuffle(deck, E.mulberry32(6)).map(c => c.id).join(',');
ok(s1 === s2 && s1 !== s3, 'shuffle deterministic per seed');
{ /* fairness: position of A♠ roughly uniform over 5200 shuffles */
  const buckets = new Array(13).fill(0);
  for (let i = 0; i < 5200; i++) {
    const d = E.shuffle(deck, E.mulberry32(i * 31 + 7));
    buckets[Math.floor(d.findIndex(c => c.id === 's1') / 4)]++;
  }
  ok(buckets.every(b => b > 280 && b < 540), 'shuffle fairness buckets ' + buckets.join('/'));
}

/* solitaire */
{
  const g = E.newSolitaire(42, 1);
  ok(g.tableau.map(c => c.length).join(',') === '1,2,3,4,5,6,7', 'klondike tableau shape');
  ok(g.stock.length === 24, 'klondike stock 24');
  ok(g.tableau.every(col => col[col.length - 1].up && col.slice(0, -1).every(c => !c.up)), 'only top cards face up');
  const allCards = [...g.stock, ...g.tableau.flat()].map(c => c.id);
  ok(new Set(allCards).size === 52, 'klondike conserves 52 cards');
  ok(E.solDraw(g) && g.waste.length === 1, 'draw 1');
  const g3 = E.newSolitaire(42, 3);
  E.solDraw(g3); ok(g3.waste.length === 3, 'draw 3');
  /* illegal: red on red / wrong rank */
  const bad = E.newSolitaire(1, 1);
  bad.tableau = [[{ id: 'h7', suit: 'h', rank: 7, up: true }], [{ id: 'd8', suit: 'd', rank: 8, up: true }], [], [], [], [], []];
  bad.waste = []; bad.stock = [];
  ok(!E.solMove(bad, { zone: 'tableau', col: 0, idx: 0 }, { zone: 'tableau', col: 1 }).ok, 'red-on-red rejected');
  bad.tableau[1] = [{ id: 's8', suit: 's', rank: 8, up: true }];
  ok(E.solMove(bad, { zone: 'tableau', col: 0, idx: 0 }, { zone: 'tableau', col: 1 }).ok, 'red 7 on black 8 legal');
  ok(E.solUndo(bad) && bad.tableau[0].length === 1, 'undo restores');
  /* king to empty, queen rejected */
  bad.tableau = [[{ id: 's13', suit: 's', rank: 13, up: true }], [{ id: 'h12', suit: 'h', rank: 12, up: true }], [], [], [], [], []];
  ok(!E.solMove(bad, { zone: 'tableau', col: 1, idx: 0 }, { zone: 'tableau', col: 2 }).ok, 'queen to empty rejected');
  ok(E.solMove(bad, { zone: 'tableau', col: 0, idx: 0 }, { zone: 'tableau', col: 2 }).ok, 'king to empty legal');
  /* foundation order + win */
  const w = E.newSolitaire(2, 1);
  w.tableau = [[], [], [], [], [], [], []]; w.stock = []; w.waste = [];
  for (const s of E.SUITS) for (let r = 1; r <= 12; r++) w.foundations[s].push({ id: s + r, suit: s, rank: r, up: true });
  w.waste = E.SUITS.map(s => ({ id: s + '13', suit: s, rank: 13, up: true }));
  let r;
  for (let i = 0; i < 4; i++) r = E.solMove(w, { zone: 'waste' }, { zone: 'foundation' });
  ok(r.ok && r.won && E.solWon(w), 'foundation completion wins');
  ok(E.solScore(w, 240) > 0, 'win score positive');
  ok(typeof E.solHint(E.newSolitaire(9, 1)) === 'string', 'hint returns text');
  /* recycle waste */
  const rec = E.newSolitaire(3, 1);
  while (rec.stock.length) E.solDraw(rec);
  ok(E.solDraw(rec) && rec.stock.length === 24 && rec.redeals === 1, 'waste recycles to stock');
}

/* hearts */
{
  const m = E.newHeartsMatch(7);
  E.dealHeartsHand(m);
  ok(m.hand.hands.every(h => h.length === 13), 'hearts 13 each');
  ok(E.heartsLegal(m.hand, m.hand.turn).every(c => c.id === 'c2'), '2 of clubs must lead');
  ok(!E.heartsPlay(m, (m.hand.turn + 1) % 4, 'c2').ok, 'out-of-turn rejected');
  /* full AI match: only legal plays, points conserved per hand */
  let guard = 0, pointsOk = true;
  const m2 = E.newHeartsMatch(123);
  while (!m2.over && guard++ < 60) {
    E.dealHeartsHand(m2);
    let steps = 0;
    while (!m2.hand.done && steps++ < 60) {
      const p = m2.hand.turn;
      const view = E.heartsViewFor(m2, p);
      if (view.hand.length !== m2.hand.hands[p].length) ok(false, 'hearts view own hand only');
      const card = E.heartsAIChoose(view, E.mulberry32(guard * 100 + steps));
      const legalIds = E.heartsLegal(m2.hand, p).map(c => c.id);
      if (!legalIds.includes(card.id)) { ok(false, 'AI chose illegal card'); break; }
      const res = E.heartsPlay(m2, p, card.id);
      if (!res.ok) { ok(false, 'hearts play rejected ' + res.reason); break; }
    }
    const hist = m2.history[m2.history.length - 1];
    if (hist.points.reduce((a, b) => a + b, 0) !== 26) pointsOk = false;
    if (hist.shooter < 0 && hist.delta.reduce((a, b) => a + b, 0) !== 26) pointsOk = false;
    if (hist.shooter >= 0 && hist.delta.reduce((a, b) => a + b, 0) !== 52) pointsOk = false;
  }
  ok(pointsOk, 'hearts 26 points conserved every hand');
  ok(m2.over && m2.scores[m2.winner] === Math.min(...m2.scores), 'hearts match ends, lowest wins');
  /* follow suit + hearts broken */
  const m3 = E.newHeartsMatch(5); E.dealHeartsHand(m3);
  m3.hand.hands[0] = [{ id: 'h5', suit: 'h', rank: 5 }, { id: 's3', suit: 's', rank: 3 }];
  m3.hand.trick = []; m3.hand.firstTrick = false; m3.hand.heartsBroken = false; m3.hand.turn = 0;
  ok(E.heartsLegal(m3.hand, 0).every(c => c.suit !== 'h'), 'cannot lead hearts before broken');
  m3.hand.trick = [{ player: 3, card: { id: 's9', suit: 's', rank: 9 } }];
  ok(E.heartsLegal(m3.hand, 0).map(c => c.id).join() === 's3', 'must follow suit');
  /* AI information set: view has no other hands */
  const v = E.heartsViewFor(m3, 0);
  ok(!('hands' in v) && v.hand.length === 2, 'hearts AI cannot see hidden cards');
}

/* poker evaluator */
{
  const C = (s, r) => ({ id: s + r, suit: s, rank: r });
  const royal = E.evalSeven([C('s', 1), C('s', 13), C('s', 12), C('s', 11), C('s', 10), C('h', 2), C('d', 3)]);
  const quads = E.evalSeven([C('s', 9), C('h', 9), C('d', 9), C('c', 9), C('s', 13), C('h', 2), C('d', 3)]);
  const boat = E.evalSeven([C('s', 9), C('h', 9), C('d', 9), C('c', 13), C('s', 13), C('h', 2), C('d', 3)]);
  const flush = E.evalSeven([C('h', 2), C('h', 5), C('h', 9), C('h', 11), C('h', 13), C('s', 13), C('d', 3)]);
  const wheel = E.evalSeven([C('s', 1), C('h', 2), C('d', 3), C('c', 4), C('s', 5), C('h', 13), C('d', 12)]);
  const pairA = E.evalSeven([C('s', 1), C('h', 1), C('d', 3), C('c', 4), C('s', 9), C('h', 13), C('d', 12)]);
  const pairK = E.evalSeven([C('s', 13), C('h', 13), C('d', 3), C('c', 4), C('s', 9), C('h', 11), C('d', 12)]);
  ok(royal.category === 8 && royal.name === 'Straight flush', 'royal = straight flush');
  ok(royal.score > quads.score && quads.score > boat.score && boat.score > flush.score, 'category ordering SF>quads>boat>flush');
  ok(wheel.category === 4 && wheel.tie[0] === 5, 'wheel straight 5-high');
  ok(pairA.score > pairK.score, 'pair of aces beats pair of kings');
  ok(E.preflopStrength([C('s', 1), C('h', 1)]) > E.preflopStrength([C('s', 7), C('h', 2)]), 'AA stronger than 72o');
}

/* poker table: conservation + legal actions + AI info-set */
{
  const t = E.newPokerTable({ seed: 9, stack: 1000, smallBlind: 10, bigBlind: 20 });
  const total = E.totalChips(t);
  ok(total === 6000, 'table total 6000');
  let hands = 0, conserved = true, legalOk = true;
  for (let hand = 0; hand < 60; hand++) {
    const s = E.startPokerHand(t);
    if (!s.ok) break;
    hands++;
    let steps = 0;
    while (t.street !== 'showdown' && steps++ < 400) {
      const seat = t.turn;
      if (seat < 0) break;
      const view = E.pokerViewFor(t, seat);
      if (view.opponents.some(o => 'hole' in o)) legalOk = false;
      const a = E.pokerAIChoose(view, E.mulberry32(hand * 1000 + steps));
      const r = E.pokerAct(t, seat, a.action, a.raiseTo);
      if (!r.ok) { legalOk = false; console.log('  illegal AI action', a, r.reason); break; }
      if (E.totalChips(t) !== total) conserved = false;
    }
    if (E.totalChips(t) !== total) conserved = false;
    if (t.players[0].stack <= 0) break;
    if (t.players.filter(p => !p.out).length < 2) break;
  }
  ok(conserved, 'poker chips conserved every action (' + hands + ' hands)');
  ok(legalOk, 'poker AI legal actions + no hidden-card access');
  /* heads-up + blinds */
  const hu = E.newPokerTable({ seed: 3, stack: 500, smallBlind: 5, bigBlind: 10, seats: 2 });
  E.startPokerHand(hu);
  ok(hu.pot === 15 && hu.currentBet === 10, 'heads-up blinds posted');
  ok(!E.pokerAct(hu, (hu.turn + 1) % 2, 'call').ok, 'out-of-turn poker rejected');
  /* min raise enforced */
  const mr = E.newPokerTable({ seed: 4, stack: 1000, smallBlind: 10, bigBlind: 20 });
  E.startPokerHand(mr);
  ok(!E.pokerAct(mr, mr.turn, 'raise', 30).ok, 'below min-raise rejected');
  ok(E.pokerAct(mr, mr.turn, 'raise', 60).ok, 'legal raise accepted');
  /* fold to winner */
  const fw = E.newPokerTable({ seed: 6, stack: 1000, smallBlind: 10, bigBlind: 20 });
  E.startPokerHand(fw);
  let guard = 0;
  while (fw.street !== 'showdown' && guard++ < 20) E.pokerAct(fw, fw.turn, 'fold');
  ok(fw.street === 'showdown' && E.totalChips(fw) === 6000, 'fold-out settles, chips conserved');
  ok(E.tournamentBlinds(1).bigBlind === 20 && E.tournamentBlinds(7).bigBlind === 40 && E.tournamentBlinds(13).bigBlind === 80, 'tournament blinds escalate');
}

/* save / shop / economy */
{
  const s = E.blankSave();
  ok(s.chips === 1000, 'starting chips 1000');
  ok(!E.buyItem(s, 'back-royal').ok, 'cannot buy beyond chips');
  E.award(s, 5000);
  ok(E.buyItem(s, 'back-royal').ok && s.back === 'back-royal' && s.chips === 4000, 'buy + equip card back');
  ok(E.buyItem(s, 'back-classic').ok && s.chips === 4000, 're-equip owned is free');
  const round = E.normalizeSave(JSON.parse(JSON.stringify(s)));
  ok(round.chips === s.chips && round.back === 'back-classic' && round.owned.includes('back-royal'), 'save round-trip');
  ok(E.normalizeSave(null).chips === 1000 && E.normalizeSave({ chips: 'x' }).chips === 1000, 'corrupt save falls back');
  ok(E.normalizeSave({ chips: -50 }).chips === 0, 'negative chips clamped');
  const broke = E.blankSave(); broke.chips = 20;
  ok(E.recoveryStake(broke).ok && broke.chips === 500, 'bankruptcy recovery stake');
  ok(!E.recoveryStake(s).ok, 'no recovery when solvent');
  ok(E.rankFor(0) === 'Club Guest' && E.rankFor(60000) === 'Midnight Champion', 'ranks');
  const d1 = E.dailyChallenge('2027-01-01'), d2 = E.dailyChallenge('2027-01-01');
  ok(d1.kind === d2.kind && d1.seed === d2.seed && d1.bonus === 300, 'daily challenge deterministic');
}

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
