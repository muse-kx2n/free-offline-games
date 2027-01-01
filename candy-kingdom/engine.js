'use strict';
/* Sugarfall Kingdom — original match-3 engine. Marker: candy-kingdom-1
   Pure logic, no DOM. Browser global SugarfallEngine + Node module.
   Worlds are data-driven: add a world object to WORLDS to extend the kingdom. */
(function (global) {
  var W = 8, H = 8;
  var COLORS = ['ruby', 'amber', 'lemon', 'mint', 'berry', 'grape'];

  /* ---------------- worlds (extensible) ----------------
     mechanic: none | chocolate (blockers) | jelly2 (double jelly)
               | frost (frozen candies) | volcano (locks + 6 colours)
     Each world: 8 levels, level 8 is the boss. */
  var WORLDS = [
    { id: 'meadows', name: 'Sugar Meadows', icon: '🌼', mechanic: 'none',
      sky: ['#7ec8f7', '#c9f2d8'], ground: '#58b368', accent: '#ff7eb6',
      story: 'The Sugarfall has stopped! Princess Praline asks you to restore the sweet river, one match at a time.' },
    { id: 'caves', name: 'Chocolate Caves', icon: '🍫', mechanic: 'chocolate',
      sky: ['#3a2418', '#6b4226'], ground: '#2a1a10', accent: '#ffb35c',
      story: 'Deep below the meadows, chocolate boulders block the river. Crack them with matches beside them!' },
    { id: 'coast', name: 'Jelly Coast', icon: '🌊', mechanic: 'jelly2',
      sky: ['#2a7fbf', '#a8e6e0'], ground: '#f2d38a', accent: '#ff6b9d',
      story: 'The coast is flooded with wobbly double jelly. Clear every last wobble to sail on.' },
    { id: 'peaks', name: 'Frosting Peaks', icon: '❄️', mechanic: 'frost',
      sky: ['#a8c8ec', '#eef6ff'], ground: '#ffffff', accent: '#7ec8f7',
      story: 'Candies are frozen solid on the peaks. Matches beside them thaw the frost.' },
    { id: 'volcano', name: 'Liquorice Volcano', icon: '🌋', mechanic: 'volcano',
      sky: ['#2a0f14', '#7a1f2b'], ground: '#1a0a0e', accent: '#ff8c42',
      story: 'Baron Bitter has locked the Sugarfall source inside the volcano. Break his locks and free the kingdom!' }
  ];
  var LEVELS_PER_WORLD = 8;

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Level table generated from world data — deterministic, extensible. */
  function buildLevels() {
    var levels = [];
    WORLDS.forEach(function (world, wi) {
      for (var i = 0; i < LEVELS_PER_WORLD; i++) {
        var n = wi * LEVELS_PER_WORLD + i + 1;
        var boss = i === LEVELS_PER_WORLD - 1;
        var types = ['score', 'jelly', 'collect', 'score', 'jelly', 'collect', 'jelly', 'score'];
        var type = boss ? (wi % 2 ? 'collect' : 'jelly') : types[i];
        var colors = Math.min(6, [4,4,4,5,6][wi] + (i >= 6 && wi < 4 ? 1 : 0));
        if (world.mechanic === 'volcano') colors = 6;
        var moves = (boss ? 36 : 30 + wi) + (type === 'collect' ? 6 : 0);
        var target = type === 'score' ? 4500 + n * 320 + (boss ? 4000 : 0)
          : type === 'collect' ? Math.min(4, 2 + Math.floor(i / 3) + (boss ? 1 : 0)) : 0;
        levels.push({
          n: n, world: wi, idx: i, boss: boss, type: type, colors: colors,
          moves: moves, target: target,
          stars: [Math.round((type === 'score' ? target : 6000 + n * 500) * 1),
                  Math.round((type === 'score' ? target : 6000 + n * 500) * 1.8),
                  Math.round((type === 'score' ? target : 6000 + n * 500) * 2.8)],
          seed: 1000 + n * 7919
        });
      }
    });
    return levels;
  }
  var LEVELS = buildLevels();

  var uidSeq = 1;
  function candy(color) { return { id: uidSeq++, c: color, s: null, jelly: 0, frozen: 0, lock: 0 }; }
  function idx(x, y) { return y * W + x; }
  function xy(i) { return { x: i % W, y: Math.floor(i / W) }; }
  function inB(x, y) { return x >= 0 && x < W && y >= 0 && y < H; }
  function isCandy(cell) { return !!cell && typeof cell.c === 'number' && (cell.c >= 0 || cell.s === 'bomb'); }
  function isBlocker(cell) { return !!cell && cell.blocker > 0; }
  function isIngredient(cell) { return !!cell && cell.c === -2; }

  function findMatches(board) {
    var groups = [], x, y, run;
    for (y = 0; y < H; y++) { run = [idx(0, y)];
      for (x = 1; x <= W; x++) {
        var cur = x < W ? board[idx(x, y)] : null, prev = board[run[0]];
        if (cur && isCandy(cur) && isCandy(prev) && cur.c === prev.c && !cur.lock) run.push(idx(x, y));
        else { if (run.length >= 3 && isCandy(board[run[0]]) && board[run[0]].c >= 0 && !board[run[0]].lock)
                 groups.push({ cells: run.slice(), dir: 'h', color: board[run[0]].c });
               run = x < W ? [idx(x, y)] : []; }
      } }
    for (x = 0; x < W; x++) { run = [idx(x, 0)];
      for (y = 1; y <= H; y++) {
        var cur2 = y < H ? board[idx(x, y)] : null, prev2 = board[run[0]];
        if (cur2 && isCandy(cur2) && isCandy(prev2) && cur2.c === prev2.c && !cur2.lock) run.push(idx(x, y));
        else { if (run.length >= 3 && isCandy(board[run[0]]) && board[run[0]].c >= 0 && !board[run[0]].lock)
                 groups.push({ cells: run.slice(), dir: 'v', color: board[run[0]].c });
               run = y < H ? [idx(x, y)] : []; }
      } }
    return groups;
  }

  function legalMoves(board) {
    var moves = [];
    function test(a, b) {
      var A = board[a], B = board[b];
      if (!A || !B || isBlocker(A) || isBlocker(B) || isIngredient(A) || isIngredient(B)) return;
      if (A.frozen || B.frozen || A.lock || B.lock) return;
      if (A.s === 'bomb' || B.s === 'bomb') { moves.push([a, b]); return; }
      board[a] = B; board[b] = A;
      if (findMatches(board).length) moves.push([a, b]);
      board[a] = A; board[b] = B;
    }
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      if (x + 1 < W) test(idx(x, y), idx(x + 1, y));
      if (y + 1 < H) test(idx(x, y), idx(x, y + 1));
    }
    return moves;
  }
  function hasMove(board) { return legalMoves(board).length > 0; }
  function hint(board) { var m = legalMoves(board); return m.length ? m[0] : null; }

  function randomColor(rng, colors) { return Math.floor(rng() * colors); }

  function fillBoard(state) {
    var rng = state.rng, lv = state.level, board = new Array(W * H);
    var world = WORLDS[lv.world];
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var c;
      do { c = randomColor(rng, lv.colors); }
      while ((x >= 2 && board[idx(x - 1, y)] && board[idx(x - 1, y)].c === c && board[idx(x - 2, y)] && board[idx(x - 2, y)].c === c) ||
             (y >= 2 && board[idx(x, y - 1)] && board[idx(x, y - 1)].c === c && board[idx(x, y - 2)] && board[idx(x, y - 2)].c === c));
      board[idx(x, y)] = candy(c);
    }
    /* jelly layer */
    if (lv.type === 'jelly' || world.mechanic === 'jelly2') {
      var jellyCount = lv.type === 'jelly' ? 10 + lv.idx + (lv.boss ? 6 : 0) : 6;
      var placed = 0, guard = 0;
      while (placed < jellyCount && guard++ < 500) {
        var j = Math.floor(rng() * W * H);
        if (!board[j].jelly) { board[j].jelly = world.mechanic === 'jelly2' && rng() < 0.35 ? 2 : 1; placed++; }
      }
    }
    /* world mechanics */
    if (world.mechanic === 'chocolate') {
      var choc = 4 + lv.idx + (lv.boss ? 4 : 0); placed = 0; guard = 0;
      while (placed < choc && guard++ < 500) {
        var b = idx(Math.floor(rng() * W), 2 + Math.floor(rng() * (H - 3)));
        if (!isBlocker(board[b]) && !board[b].jelly) { board[b] = { id: uidSeq++, blocker: lv.boss && rng() < 0.4 ? 2 : 1, jelly: 0 }; placed++; }
      }
    }
    if (world.mechanic === 'frost') {
      var frost = 6 + lv.idx * 2; placed = 0; guard = 0;
      while (placed < frost && guard++ < 500) {
        var f = Math.floor(rng() * W * H);
        if (isCandy(board[f]) && !board[f].frozen) { board[f].frozen = rng() < 0.3 ? 2 : 1; placed++; }
      }
    }
    if (world.mechanic === 'volcano') {
      var locks = 4 + lv.idx; placed = 0; guard = 0;
      while (placed < locks && guard++ < 500) {
        var l = Math.floor(rng() * W * H);
        if (isCandy(board[l]) && !board[l].lock && !board[l].jelly) { board[l].lock = 1; placed++; }
      }
    }
    /* ingredients drop from the top */
    state.ingredientsLeft = lv.type === 'collect' ? lv.target : 0;
    if (lv.type === 'collect') {
      var cols = {};
      for (var k = 0; k < Math.min(lv.target, 3); k++) {
        var col, guard2 = 0;
        do { col = Math.floor(rng() * W); guard2++; }
        while ((cols[col] || columnHasBlocker(board, col)) && guard2 < 60);
        cols[col] = 1;
        var cell = { id: uidSeq++, c: -2, s: null, jelly: 0, frozen: 0, lock: 0 };
        board[idx(col, k % 2)] = cell;
      }
      state.ingredientsOnBoard = Math.min(lv.target, 3);
    } else state.ingredientsOnBoard = 0;
    return board;
  }

  function columnHasBlocker(board, x) {
    for (var y = 0; y < H; y++) if (isBlocker(board[idx(x, y)])) return true;
    return false;
  }
  function createGame(levelIndex, seedOverride) {
    var lv = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex))];
    var state = {
      level: lv, levelIndex: lv.n - 1, rng: mulberry32(seedOverride != null ? seedOverride : lv.seed),
      board: null, score: 0, movesLeft: lv.moves, collected: 0,
      combo: 0, status: 'playing', lastSwap: null, pendingSpecial: null,
      ingredientsLeft: 0, ingredientsOnBoard: 0, shuffled: 0
    };
    var tries = 0;
    do { state.board = fillBoard(state); tries++; } while (!hasMove(state.board) && tries < 60);
    state.jellyLeft = countJelly(state.board);
    return state;
  }
  function countJelly(board) { var s = 0; board.forEach(function (c) { if (c) s += c.jelly || 0; }); return s; }

  function shuffleBoard(state) {
    var candies = [], spots = [];
    state.board.forEach(function (cell, i) {
      if (isCandy(cell) && !cell.lock && !cell.frozen) { candies.push(cell); spots.push(i); }
    });
    for (var attempt = 0; attempt < 200; attempt++) {
      for (var i = candies.length - 1; i > 0; i--) {
        var j = Math.floor(state.rng() * (i + 1)), t = candies[i]; candies[i] = candies[j]; candies[j] = t;
      }
      spots.forEach(function (s, k) { var jelly = state.board[s].jelly; state.board[s] = candies[k]; state.board[s].jelly = jelly; });
      if (!findMatches(state.board).length && hasMove(state.board)) { state.shuffled++; return true; }
    }
    return false;
  }

  /* Expand a clear set through special candies (chain reactions). */
  function expandClears(state, clearSet) {
    var queue = Object.keys(clearSet).map(Number), seen = {};
    while (queue.length) {
      var i = queue.pop();
      if (seen[i]) continue; seen[i] = 1;
      var cell = state.board[i];
      if (!cell || !isCandy(cell)) continue;
      var p = xy(i), extra = [];
      if (cell.s === 'h') { for (var x = 0; x < W; x++) extra.push(idx(x, p.y)); }
      else if (cell.s === 'v') { for (var y = 0; y < H; y++) extra.push(idx(p.x, y)); }
      else if (cell.s === 'wrap') {
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++)
          if (inB(p.x + dx, p.y + dy)) extra.push(idx(p.x + dx, p.y + dy));
      } else if (cell.s === 'bomb') {
        var best = 0, counts = {};
        state.board.forEach(function (c) { if (isCandy(c) && c.s !== 'bomb') counts[c.c] = (counts[c.c] || 0) + 1; });
        Object.keys(counts).forEach(function (k) { if (counts[k] > (counts[best] || 0)) best = +k; });
        state.board.forEach(function (c, j) { if (isCandy(c) && c.c === best) extra.push(j); });
      }
      extra.forEach(function (j) {
        var c2 = state.board[j];
        if (c2 && isCandy(c2) && !clearSet[j]) { clearSet[j] = 1; queue.push(j); }
      });
    }
    return clearSet;
  }

  /* Gravity per column segment (blockers split segments), refill from top. */
  function applyGravity(state) {
    var fallen = [];
    for (var x = 0; x < W; x++) {
      var segBottom = H - 1;
      while (segBottom >= 0) {
        var segTop = segBottom;
        while (segTop >= 0 && !isBlocker(state.board[idx(x, segTop)])) segTop--;
        segTop++; /* first cell of segment */
        var write = segBottom;
        for (var y = segBottom; y >= segTop; y--) {
          var cell = state.board[idx(x, y)];
          if (cell) {
            if (write !== y) {
              state.board[idx(x, write)] = cell;
              state.board[idx(x, y)] = null;
              fallen.push({ id: cell.id, from: idx(x, y), to: idx(x, write) });
            }
            write--;
          }
        }
        for (var y2 = write; y2 >= segTop; y2--) {
          var nc = candy(randomColor(state.rng, state.level.colors));
          state.board[idx(x, y2)] = nc;
          fallen.push({ id: nc.id, from: idx(x, segTop - (write - y2 + 2)), to: idx(x, y2), fresh: true });
        }
        segBottom = segTop - 2; /* skip blocker */
      }
    }
    return fallen;
  }

  function collectIngredients(state, events) {
    for (var x = 0; x < W; x++) {
      var i = idx(x, H - 1), cell = state.board[i];
      if (isIngredient(cell)) {
        state.board[i] = null; state.collected++; state.ingredientsOnBoard--;
        state.score += 1000;
        events.push({ type: 'ingredient', at: i, collected: state.collected });
      }
    }
    /* drop next ingredient if more are owed */
    if (state.level.type === 'collect' &&
        state.collected + state.ingredientsOnBoard < state.level.target) {
      var col = Math.floor(state.rng() * W), guard3 = 0;
      while (columnHasBlocker(state.board, col) && guard3++ < 20) col = Math.floor(state.rng() * W);
      if (!columnHasBlocker(state.board, col) && isCandy(state.board[idx(col, 0)]) && !state.board[idx(col, 0)].jelly) {
        state.board[idx(col, 0)] = { id: uidSeq++, c: -2, s: null, jelly: 0, frozen: 0, lock: 0 };
        state.ingredientsOnBoard++;
        events.push({ type: 'ingredient-drop', at: idx(col, 0) });
      }
    }
  }

  function damageNeighbours(state, clearSet, events) {
    var hit = {};
    Object.keys(clearSet).forEach(function (k) {
      var p = xy(+k);
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function (d) {
        var nx = p.x + d[0], ny = p.y + d[1];
        if (!inB(nx, ny)) return;
        var j = idx(nx, ny), cell = state.board[j];
        if (!cell || hit[j] || clearSet[j]) return;
        if (isBlocker(cell)) { hit[j] = 1; cell.blocker--; state.score += 200;
          events.push({ type: 'blocker-hit', at: j, left: cell.blocker });
          if (cell.blocker <= 0) { state.board[j] = null; events.push({ type: 'blocker-gone', at: j }); } }
        else if (isCandy(cell) && cell.frozen) { hit[j] = 1; cell.frozen--; state.score += 100;
          events.push({ type: 'thaw', at: j, left: cell.frozen }); }
        else if (isCandy(cell) && cell.lock) { hit[j] = 1; cell.lock = 0; state.score += 150;
          events.push({ type: 'unlock', at: j }); }
      });
    });
  }

  function goalMet(state) {
    var lv = state.level;
    if (lv.type === 'score') return state.score >= lv.target;
    if (lv.type === 'jelly') return state.jellyLeft <= 0;
    if (lv.type === 'collect') return state.collected >= lv.target;
    return false;
  }
  function checkEnd(state, events) {
    if (goalMet(state)) { state.status = 'won'; events.push({ type: 'won', score: state.score }); }
    else if (state.movesLeft <= 0) { state.status = 'lost'; events.push({ type: 'lost', score: state.score }); }
    else if (!hasMove(state.board)) {
      if (shuffleBoard(state)) events.push({ type: 'shuffle' });
    }
  }

  /* One cascade step. Returns events; call until {done:true}. */
  function resolveStep(state) {
    var events = [];
    if (state.pendingClear) { /* bomb swap / booster clear queued */
      var pc = state.pendingClear; state.pendingClear = null;
      return doClear(state, pc, events, null);
    }
    var groups = findMatches(state.board);
    if (!groups.length) {
      collectIngredients(state, events);
      if (events.some(function (e) { return e.type === 'ingredient'; })) {
        var fallen0 = applyGravity(state);
        return { done: false, events: events, cleared: [], fallen: fallen0, combo: state.combo };
      }
      state.combo = 0;
      checkEnd(state, events);
      return { done: true, events: events, cleared: [], fallen: [], combo: 0 };
    }
    state.combo++;
    var clearSet = {}, creations = [];
    /* special creation: 5 = bomb, intersection = wrapped, 4 = striped */
    var cellGroups = {};
    groups.forEach(function (g, gi) { g.cells.forEach(function (c) { (cellGroups[c] = cellGroups[c] || []).push(gi); }); });
    var usedCreation = {};
    groups.forEach(function (g) {
      g.cells.forEach(function (c) { clearSet[c] = 1; });
      var anchor = state.lastSwap && g.cells.indexOf(state.lastSwap) >= 0 ? state.lastSwap
        : g.cells[Math.floor(g.cells.length / 2)];
      var crosses = g.cells.filter(function (c) { return cellGroups[c].length > 1; });
      if (g.cells.length >= 5 && !usedCreation[anchor]) {
        creations.push({ at: anchor, s: 'bomb', color: -1 }); usedCreation[anchor] = 1;
      } else if (crosses.length && !usedCreation[crosses[0]]) {
        creations.push({ at: crosses[0], s: 'wrap', color: g.color }); usedCreation[crosses[0]] = 1;
      } else if (g.cells.length === 4 && !usedCreation[anchor]) {
        creations.push({ at: anchor, s: g.dir === 'h' ? 'v' : 'h', color: g.color }); usedCreation[anchor] = 1;
      }
    });
    creations.forEach(function (cr) { delete clearSet[cr.at]; });
    return doClear(state, clearSet, events, creations);
  }

  function doClear(state, clearSet, events, creations) {
    expandClears(state, clearSet);
    if (creations) creations.forEach(function (cr) { delete clearSet[cr.at]; });
    var cleared = [];
    Object.keys(clearSet).forEach(function (k) {
      var i = +k, cell = state.board[i];
      if (!cell || !isCandy(cell)) return;
      if (cell.lock) { cell.lock = 0; events.push({ type: 'unlock', at: i }); return; }
      cleared.push({ at: i, id: cell.id, c: cell.c, s: cell.s });
      if (cell.jelly > 0) { cell.jelly--; state.jellyLeft--; }
      state.board[i] = null;
    });
    var mult = Math.min(4, Math.max(1, state.combo));
    var gain = cleared.length * 40 * mult + (creations ? creations.length * 300 : 0);
    state.score += gain;
    damageNeighbours(state, clearSet, events);
    if (creations) creations.forEach(function (cr) {
      var old = state.board[cr.at];
      var nc = candy(cr.s === 'bomb' ? -1 : cr.color);
      nc.s = cr.s; nc.jelly = old ? old.jelly : 0;
      if (cr.s === 'bomb') nc.c = -1;
      state.board[cr.at] = nc;
      events.push({ type: 'special', at: cr.at, s: cr.s });
    });
    collectIngredients(state, events);
    var fallen = applyGravity(state);
    return { done: false, events: events, cleared: cleared, fallen: fallen, combo: state.combo, gain: gain };
  }

  function trySwap(state, a, b) {
    if (state.status !== 'playing') return { ok: false, reason: 'over' };
    var pa = xy(a), pb = xy(b);
    if (Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y) !== 1) return { ok: false, reason: 'not-adjacent' };
    var A = state.board[a], B = state.board[b];
    if (!A || !B || isBlocker(A) || isBlocker(B) || isIngredient(A) || isIngredient(B))
      return { ok: false, reason: 'blocked' };
    if (A.frozen || B.frozen) return { ok: false, reason: 'frozen' };
    if (A.lock || B.lock) return { ok: false, reason: 'locked' };
    state.board[a] = B; state.board[b] = A;
    if (A.s === 'bomb' || B.s === 'bomb') {
      state.movesLeft--; state.combo = 1; state.lastSwap = b;
      var clearSet = {};
      if (A.s === 'bomb' && B.s === 'bomb') {
        state.board.forEach(function (c, i) { if (isCandy(c)) clearSet[i] = 1; });
      } else {
        var bombAt = A.s === 'bomb' ? b : a, other = A.s === 'bomb' ? B : A;
        clearSet[bombAt] = 1;
        state.board.forEach(function (c, i) { if (isCandy(c) && c.c === other.c) clearSet[i] = 1; });
      }
      state.pendingClear = clearSet;
      return { ok: true, bomb: true };
    }
    if (!findMatches(state.board).length) {
      state.board[a] = A; state.board[b] = B;
      return { ok: false, reason: 'no-match' };
    }
    state.movesLeft--; state.lastSwap = b;
    return { ok: true };
  }

  /* Boosters (engine side) */
  function hammer(state, at) {
    var cell = state.board[at];
    if (!cell || state.status !== 'playing') return { ok: false };
    if (isBlocker(cell)) { cell.blocker = 0; state.board[at] = null; state.score += 200;
      state.pendingClear = {}; return { ok: true, blocker: true }; }
    if (!isCandy(cell)) return { ok: false };
    var clearSet = {}; clearSet[at] = 1;
    state.combo = 1; state.pendingClear = clearSet;
    return { ok: true };
  }
  function extraMoves(state, n) { state.movesLeft += n; if (state.status === 'lost') state.status = 'playing'; return state.movesLeft; }

  function starsFor(level, score) {
    if (score >= level.stars[2]) return 3;
    if (score >= level.stars[1]) return 2;
    if (score >= level.stars[0]) return 1;
    return 1; /* completing always earns at least one star */
  }

  /* ---------------- save / meta ---------------- */
  var SAVE_KEY = 'sugarfall-kingdom-save-v1';
  var SHOP = {
    hammer: { name: 'Sugar Hammer', icon: '🔨', cost: 150, desc: 'Smash any one candy or blocker' },
    shuffle: { name: 'Candy Shuffle', icon: '🔀', cost: 100, desc: 'Shuffle the board, free move' },
    moves: { name: '+5 Moves', icon: '➕', cost: 200, desc: 'Five extra moves this level' },
    bomb: { name: 'Colour Bomb', icon: '🍬', cost: 300, desc: 'Start a level with a colour bomb' }
  };
  function defaultSave() {
    return { v: 1, unlocked: 1, stars: {}, best: {}, coins: 250,
      boosters: { hammer: 1, shuffle: 1, moves: 0, bomb: 0 },
      lastDaily: '', dailyStreak: 0, sound: true, tutorialDone: false, totalScore: 0 };
  }
  function sanitizeSave(raw) {
    var s = defaultSave();
    if (!raw || typeof raw !== 'object') return s;
    if (typeof raw.unlocked === 'number') s.unlocked = Math.max(1, Math.min(LEVELS.length, raw.unlocked | 0));
    if (raw.stars && typeof raw.stars === 'object') s.stars = raw.stars;
    if (raw.best && typeof raw.best === 'object') s.best = raw.best;
    if (typeof raw.coins === 'number' && raw.coins >= 0) s.coins = raw.coins | 0;
    if (raw.boosters) Object.keys(SHOP).forEach(function (k) {
      if (typeof raw.boosters[k] === 'number') s.boosters[k] = Math.max(0, raw.boosters[k] | 0);
    });
    if (typeof raw.lastDaily === 'string') s.lastDaily = raw.lastDaily;
    if (typeof raw.dailyStreak === 'number') s.dailyStreak = Math.max(0, raw.dailyStreak | 0);
    s.sound = raw.sound !== false;
    s.tutorialDone = !!raw.tutorialDone;
    if (typeof raw.totalScore === 'number') s.totalScore = raw.totalScore | 0;
    return s;
  }
  function completeLevel(save, levelIndex, score) {
    var lv = LEVELS[levelIndex], stars = starsFor(lv, score);
    var prevStars = save.stars[lv.n] || 0;
    var coins = 40 + stars * 30 + (lv.boss ? 150 : 0) + Math.max(0, stars - prevStars) * 50;
    save.stars[lv.n] = Math.max(prevStars, stars);
    save.best[lv.n] = Math.max(save.best[lv.n] || 0, score);
    save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, lv.n + 1));
    save.coins += coins; save.totalScore += score;
    return { stars: stars, coins: coins };
  }
  function buyBooster(save, key) {
    var item = SHOP[key];
    if (!item || save.coins < item.cost) return { ok: false, reason: 'coins' };
    save.coins -= item.cost; save.boosters[key]++;
    return { ok: true, coins: save.coins };
  }
  function claimDaily(save, today) {
    if (save.lastDaily === today) return { ok: false, reason: 'claimed' };
    var yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
    save.dailyStreak = save.lastDaily === yesterday ? save.dailyStreak + 1 : 1;
    save.lastDaily = today;
    var coins = 50 + Math.min(6, save.dailyStreak - 1) * 25;
    save.coins += coins;
    if (save.dailyStreak % 3 === 0) save.boosters.hammer++;
    return { ok: true, coins: coins, streak: save.dailyStreak };
  }
  function totalStars(save) {
    return Object.keys(save.stars).reduce(function (s, k) { return s + save.stars[k]; }, 0);
  }

  var api = {
    W: W, H: H, COLORS: COLORS, WORLDS: WORLDS, LEVELS: LEVELS,
    LEVELS_PER_WORLD: LEVELS_PER_WORLD, SHOP: SHOP, SAVE_KEY: SAVE_KEY,
    mulberry32: mulberry32, createGame: createGame, findMatches: findMatches,
    legalMoves: legalMoves, hasMove: hasMove, hint: hint, trySwap: trySwap,
    resolveStep: resolveStep, shuffleBoard: shuffleBoard, hammer: hammer,
    extraMoves: extraMoves, goalMet: goalMet, countJelly: countJelly,
    starsFor: starsFor, defaultSave: defaultSave, sanitizeSave: sanitizeSave,
    completeLevel: completeLevel, buyBooster: buyBooster, claimDaily: claimDaily,
    totalStars: totalStars, idx: idx, xy: xy, isCandy: isCandy, isBlocker: isBlocker,
    isIngredient: isIngredient
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SugarfallEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
