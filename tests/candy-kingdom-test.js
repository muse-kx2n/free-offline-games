'use strict';
/* Sugarfall Kingdom — engine tests. Run: node hidden_files/candy-kingdom-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'files', 'arcade', 'candy-kingdom');
const E = require(path.join(dir, 'engine.js'));
let pass = 0, fail = 0;
function ok(c, name) { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } }
function resolveAll(g) { let n = 0; while (n++ < 80) { if (E.resolveStep(g).done) break; } }
function blankBoard(fill) {
  const b = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)
    b.push({ id: y * 8 + x + 5000, c: fill(x, y), s: null, jelly: 0, frozen: 0, lock: 0 });
  return b;
}

/* packaging */
const files = ['index.html', 'style.css', 'engine.js', 'game.js'];
const all = files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
ok(all.includes('candy-kingdom-1'), 'marker candy-kingdom-1');
ok(!/https?:\/\//.test(all), 'zero external URLs (offline)');
ok(all.includes('../arcade/passport.js') && all.includes('ArcadePassport'), 'guarded Passport');
ok(all.includes("'candy-kingdom'"), 'passport slug candy-kingdom');
for (const f of ['engine.js', 'game.js']) {
  try { new vm.Script(fs.readFileSync(path.join(dir, f), 'utf8')); ok(true, f + ' syntax'); }
  catch (e) { ok(false, f + ' syntax ' + e.message); }
}

/* worlds / levels */
ok(E.WORLDS.length === 5, '5 themed worlds');
ok(E.WORLDS.map(w => w.name).join('|') ===
  'Sugar Meadows|Chocolate Caves|Jelly Coast|Frosting Peaks|Liquorice Volcano', 'world names');
ok(new Set(E.WORLDS.map(w => w.mechanic)).size === 5, 'each world distinct mechanic');
ok(E.LEVELS.length === 40, '40 levels (5 worlds x 8)');
ok(E.LEVELS.filter(l => l.boss).length === 5, 'boss level per world');
ok(E.LEVELS.every(l => l.moves >= 28 && l.colors >= 4 && l.colors <= 6), 'moves/colours sane');
ok(new Set(E.LEVELS.map(l => l.type)).size === 3, 'score/jelly/collect level types');

/* board generation */
for (let li = 0; li < 40; li++) {
  const g = E.createGame(li);
  if (g.board.length !== 64 || g.board.some(c => !c)) { ok(false, 'level ' + (li + 1) + ' full board'); break; }
  if (E.findMatches(g.board).length) { ok(false, 'level ' + (li + 1) + ' no starting matches'); break; }
  if (!E.hasMove(g.board)) { ok(false, 'level ' + (li + 1) + ' has a move'); break; }
  if (li === 39) ok(true, 'all 40 levels: full board, no free matches, has move');
}
ok(E.createGame(8).board.some(c => E.isBlocker(c)), 'chocolate caves have blockers');
ok(E.createGame(17).board.some(c => c.jelly === 2), 'jelly coast has double jelly');
ok(E.createGame(24).board.some(c => c.frozen > 0), 'frosting peaks have frozen candies');
ok(E.createGame(32).board.some(c => c.lock > 0), 'volcano has locked candies');
ok(E.createGame(2).board.some(c => E.isIngredient(c)), 'collect level has cherries');

/* match detection */
{
  const b = blankBoard((x, y) => (x + y * 2) % 4);
  b[E.idx(1, 1)].c = 0; b[E.idx(2, 1)].c = 0; b[E.idx(3, 1)].c = 0;
  const m = E.findMatches(b);
  ok(m.some(g => g.dir === 'h' && g.cells.length >= 3 && g.color === 0), 'horizontal match detected');
  const b2 = blankBoard((x, y) => (x + y * 2) % 4);
  b2[E.idx(5, 1)].c = 2; b2[E.idx(5, 2)].c = 1; b2[E.idx(5, 3)].c = 1; b2[E.idx(5, 4)].c = 1; b2[E.idx(5, 5)].c = 1; b2[E.idx(5, 6)].c = 3;
  ok(E.findMatches(b2).some(g => g.dir === 'v' && g.cells.length === 4), 'vertical match-4 detected');
}

/* swap rules */
{
  const g = E.createGame(0);
  ok(!E.trySwap(g, 0, 9).ok, 'non-adjacent swap rejected');
  const moves = E.legalMoves(g.board);
  const before = g.movesLeft;
  const r = E.trySwap(g, moves[0][0], moves[0][1]);
  ok(r.ok && g.movesLeft === before - 1, 'legal swap consumes a move');
  resolveAll(g);
  ok(g.board.every(c => !!c), 'board refilled after cascade');
  ok(g.score > 0, 'cascade scored');
}
{
  /* invalid swap swaps back */
  const g = E.createGame(0, 12345);
  let bad = null;
  outer: for (let y = 0; y < 8; y++) for (let x = 0; x < 7; x++) {
    const a = E.idx(x, y), b = E.idx(x + 1, y);
    const A = g.board[a], B = g.board[b];
    g.board[a] = B; g.board[b] = A;
    const has = E.findMatches(g.board).length;
    g.board[a] = A; g.board[b] = B;
    if (!has && A.c !== B.c) { bad = [a, b, A.id, B.id]; break outer; }
  }
  const r = E.trySwap(g, bad[0], bad[1]);
  ok(!r.ok && g.board[bad[0]].id === bad[2] && g.board[bad[1]].id === bad[3], 'no-match swap reverts');
}

/* specials: match-4 striped, match-5 bomb, L wrapped */
function craftedGame() {
  const g = E.createGame(0, 777);
  g.board = blankBoard((x, y) => (x * 2 + y) % 4 === 0 ? 1 : (x + y) % 3 + 1);
  g.jellyLeft = 0; g.movesLeft = 20; g.status = 'playing'; g.score = 0;
  return g;
}
{
  const g = craftedGame();
  [1, 2, 3, 4].forEach(x => { g.board[E.idx(x, 3)].c = 0; });
  g.lastSwap = E.idx(2, 3);
  E.resolveStep(g);
  ok(g.board.some(c => c && (c.s === 'h' || c.s === 'v')), 'match-4 creates striped candy');
}
{
  const g = craftedGame();
  [1, 2, 3, 4, 5].forEach(x => { g.board[E.idx(x, 3)].c = 0; });
  g.lastSwap = E.idx(3, 3);
  E.resolveStep(g);
  ok(g.board.some(c => c && c.s === 'bomb'), 'match-5 creates colour bomb');
}
{
  const g = craftedGame();
  [2, 3, 4].forEach(x => { g.board[E.idx(x, 3)].c = 0; });
  [4, 5].forEach(y => { g.board[E.idx(3, y)].c = 0; });
  g.lastSwap = E.idx(3, 3);
  E.resolveStep(g);
  ok(g.board.some(c => c && c.s === 'wrap'), 'L/T match creates wrapped candy');
}
{
  /* striped clears its line when matched */
  const g = craftedGame();
  g.board[E.idx(2, 3)] = { id: 9991, c: 0, s: 'h', jelly: 0, frozen: 0, lock: 0 };
  g.board[E.idx(3, 3)].c = 0; g.board[E.idx(4, 3)].c = 0;
  const step = E.resolveStep(g);
  ok(step.cleared.length >= 8, 'striped candy clears whole row (' + step.cleared.length + ')');
}
{
  /* bomb swap clears a colour */
  const g = craftedGame();
  g.board[E.idx(3, 3)] = { id: 9992, c: -1, s: 'bomb', jelly: 0, frozen: 0, lock: 0 };
  const target = g.board[E.idx(4, 3)].c;
  const countBefore = g.board.filter(c => c.c === target).length;
  const r = E.trySwap(g, E.idx(3, 3), E.idx(4, 3));
  ok(r.ok && r.bomb, 'bomb swap accepted');
  const step = E.resolveStep(g);
  ok(step.cleared.length >= countBefore, 'bomb clears all of swapped colour');
}

/* mechanics */
{
  const g = craftedGame();
  g.board[E.idx(3, 3)] = { id: 9993, blocker: 1, jelly: 0 };
  [2, 3, 4].forEach(x => { g.board[E.idx(x, 4)].c = 0; });
  const step = E.resolveStep(g);
  ok(step.events.some(e => e.type === 'blocker-gone'), 'adjacent match cracks chocolate blocker');
  ok(g.board.every(c => !!c), 'gravity refills around blocker segment');
}
{
  const g = craftedGame();
  g.board[E.idx(3, 3)].frozen = 1;
  ok(!E.trySwap(g, E.idx(3, 3), E.idx(4, 3)).ok, 'frozen candy cannot swap');
  [2, 3, 4].forEach(x => { g.board[E.idx(x, 4)].c = 0; });
  const step = E.resolveStep(g);
  ok(step.events.some(e => e.type === 'thaw'), 'adjacent match thaws frozen candy');
}
{
  const g = craftedGame();
  g.board[E.idx(3, 3)].lock = 1;
  ok(!E.trySwap(g, E.idx(3, 3), E.idx(4, 3)).ok, 'locked candy cannot swap');
  [2, 3, 4].forEach(x => { g.board[E.idx(x, 4)].c = 0; });
  const step = E.resolveStep(g);
  ok(step.events.some(e => e.type === 'unlock'), 'adjacent match breaks lock');
}
{
  const g = E.createGame(1); /* jelly */
  ok(g.jellyLeft > 0, 'jelly level tracks jelly');
  const g2 = craftedGame();
  g2.board[E.idx(2, 3)].jelly = 2; g2.jellyLeft = 2;
  [2, 3, 4].forEach(x => { g2.board[E.idx(x, 3)].c = 0; });
  E.resolveStep(g2);
  ok(g2.jellyLeft === 1, 'double jelly loses one layer per match');
}
{
  /* ingredient collects at bottom */
  const g = E.createGame(2);
  g.board[E.idx(0, 7)] = { id: 9994, c: -2, s: null, jelly: 0, frozen: 0, lock: 0 };
  g.ingredientsOnBoard++;
  resolveAll(g);
  ok(g.collected >= 1, 'cherry collected at bottom row');
}

/* win / lose */
{
  const g = E.createGame(0);
  g.score = g.level.target; g.movesLeft = 3;
  resolveAll(g);
  ok(g.status === 'won', 'score target wins');
  const g2 = E.createGame(0);
  g2.movesLeft = 0; g2.score = 0;
  resolveAll(g2);
  ok(g2.status === 'lost', 'out of moves loses');
  E.extraMoves(g2, 5);
  ok(g2.status === 'playing' && g2.movesLeft === 5, '+5 moves booster revives');
}
{
  /* full random-bot playthrough never crashes / holes */
  let wins = 0, clean = true;
  for (let li = 0; li < 40; li++) {
    const g = E.createGame(li), rng = E.mulberry32(li * 99 + 7);
    let steps = 0;
    while (g.status === 'playing' && steps++ < 200) {
      const ms = E.legalMoves(g.board);
      if (!ms.length) { clean = false; break; }
      const m = ms[Math.floor(rng() * ms.length)];
      if (!E.trySwap(g, m[0], m[1]).ok) { clean = false; break; }
      resolveAll(g);
      if (g.board.some(c => !c)) { clean = false; break; }
    }
    if (g.status === 'won') wins++;
  }
  ok(clean, '40-level random playthrough: no holes, no dead boards');
  ok(wins >= 12, 'random bot wins a fair share (' + wins + '/40), humans aim better');
}

/* boosters + save/meta */
{
  const g = E.createGame(0);
  ok(E.hammer(g, 27).ok, 'hammer queues clear');
  resolveAll(g);
  ok(g.board.every(c => !!c), 'board refills after hammer');
  ok(E.shuffleBoard(g) && !E.findMatches(g.board).length && E.hasMove(g.board), 'shuffle: no free matches, has move');
}
{
  let s = E.defaultSave();
  ok(s.unlocked === 1 && s.coins > 0, 'default save');
  const r = E.completeLevel(s, 0, 99999);
  ok(r.stars === 3 && s.unlocked === 2 && s.coins > 250, 'complete level: stars/coins/unlock');
  const coinsBefore = s.coins;
  ok(E.buyBooster(s, 'hammer').ok && s.coins === coinsBefore - E.SHOP.hammer.cost, 'shop purchase deducts coins');
  s.coins = 0;
  ok(!E.buyBooster(s, 'bomb').ok, 'cannot buy without coins');
  const d1 = E.claimDaily(s, '2027-01-01');
  ok(d1.ok && d1.coins >= 50, 'daily reward claim');
  ok(!E.claimDaily(s, '2027-01-01').ok, 'daily cannot double-claim');
  const d2 = E.claimDaily(s, '2027-01-02');
  ok(d2.ok && d2.streak === 2 && d2.coins > d1.coins, 'daily streak grows reward');
  const bad = E.sanitizeSave({ unlocked: 9999, coins: -50, boosters: { hammer: -3 }, stars: 'x' });
  ok(bad.unlocked === 40 && bad.coins === 250 && bad.boosters.hammer === 0, 'corrupt save sanitized');
  ok(E.sanitizeSave(null).unlocked === 1, 'null save defaults');
  const round = E.sanitizeSave(JSON.parse(JSON.stringify(s)));
  ok(round.unlocked === s.unlocked && round.coins === s.coins, 'save JSON round-trip');
}

console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
