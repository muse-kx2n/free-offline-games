'use strict';
/* Midnight Cards — card club world engine. Marker: midnight-cards-1
   Pure logic, no DOM. Browser global MidnightCardsEngine + Node module.
   Games: Klondike Solitaire, Hearts (vs AI), Texas Hold'em (vs AI).
   Chips are earned in-game only. No real money, ever. */
(function (global) {
  var SUITS = ['s', 'h', 'd', 'c'];
  var SUIT_GLYPH = { s: '♠', h: '♥', d: '♦', c: '♣' };
  var RANK_LABEL = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hashSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < String(str).length; i++) { h ^= String(str).charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function cardId(suit, rank) { return suit + rank; }
  function makeDeck() {
    var d = [];
    SUITS.forEach(function (s) { for (var r = 1; r <= 13; r++) d.push({ id: cardId(s, r), suit: s, rank: r }); });
    return d;
  }
  function shuffle(deck, rng) {
    var d = deck.slice();
    for (var i = d.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = d[i]; d[i] = d[j]; d[j] = t;
    }
    return d;
  }
  function isRed(c) { return c.suit === 'h' || c.suit === 'd'; }
  function label(c) { return (RANK_LABEL[c.rank] || c.rank) + SUIT_GLYPH[c.suit]; }

  /* ---------------- club data ---------------- */
  var ROOMS = [
    { id: 'saloon', name: 'The Saloon', icon: '🤠', desc: 'Friendly low-stakes tables and solitaire nooks.', unlockChips: 0 },
    { id: 'velvet', name: 'Velvet Parlour', icon: '🛋️', desc: 'Hearts sharps and mid-stakes poker under brass lamps.', unlockChips: 1500 },
    { id: 'highroller', name: 'High Roller Suite', icon: '💎', desc: 'Big blinds, cool heads, bigger pots.', unlockChips: 6000 },
    { id: 'tournament', name: 'Tournament Hall', icon: '🏆', desc: 'Sit & go trophies and the daily challenge board.', unlockChips: 0 }
  ];
  var RIVALS = [
    { name: 'Vera Velvet', icon: '🦊', style: 'tight', aggression: 0.35, bluff: 0.08, skill: 0.8, tell: 'Folds weak hands, punishes loose calls.' },
    { name: 'Saloon Sam', icon: '🤠', style: 'loose', aggression: 0.6, bluff: 0.2, skill: 0.45, tell: 'Plays almost anything, loves a raise.' },
    { name: 'The Accountant', icon: '🧮', style: 'tight', aggression: 0.45, bluff: 0.05, skill: 0.9, tell: 'Counts every chip twice.' },
    { name: 'Madame Noir', icon: '🖤', style: 'tricky', aggression: 0.7, bluff: 0.35, skill: 0.75, tell: 'Bluffs in velvet gloves.' },
    { name: 'Old Bram', icon: '🎣', style: 'loose', aggression: 0.3, bluff: 0.1, skill: 0.5, tell: 'Patient as a fisherman.' },
    { name: 'Captain Rook', icon: '♟️', style: 'tricky', aggression: 0.55, bluff: 0.25, skill: 0.7, tell: 'Thinks three streets ahead.' },
    { name: 'Lucky Lou', icon: '🍀', style: 'loose', aggression: 0.8, bluff: 0.3, skill: 0.4, tell: 'All heart, no fold button.' },
    { name: 'Professor Plum', icon: '🎓', style: 'tight', aggression: 0.4, bluff: 0.12, skill: 0.85, tell: 'Lectures on pot odds mid-hand.' }
  ];
  var SHOP = [
    { id: 'back-classic', kind: 'back', name: 'Classic Midnight Back', icon: '🂠', cost: 0, css: 'back-classic' },
    { id: 'back-brass', kind: 'back', name: 'Brass Filigree Back', icon: '✨', cost: 400, css: 'back-brass' },
    { id: 'back-velvet', kind: 'back', name: 'Velvet Rose Back', icon: '🌹', cost: 900, css: 'back-velvet' },
    { id: 'back-royal', kind: 'back', name: 'Royal Crown Back', icon: '👑', cost: 2000, css: 'back-royal' },
    { id: 'felt-green', kind: 'felt', name: 'Saloon Green Felt', icon: '🟩', cost: 0, css: 'felt-green' },
    { id: 'felt-blue', kind: 'felt', name: 'Midnight Blue Felt', icon: '🟦', cost: 500, css: 'felt-blue' },
    { id: 'felt-wine', kind: 'felt', name: 'Wine Parlour Felt', icon: '🍷', cost: 1100, css: 'felt-wine' },
    { id: 'felt-noir', kind: 'felt', name: 'Noir Gold Felt', icon: '🖤', cost: 2500, css: 'felt-noir' }
  ];
  var RANKS = [[0, 'Club Guest'], [1000, 'Regular'], [3000, 'Card Sharp'], [8000, 'High Roller'], [20000, 'Club Legend'], [50000, 'Midnight Champion']];
  function rankFor(chipsEarned) {
    var r = RANKS[0][1];
    RANKS.forEach(function (x) { if (chipsEarned >= x[0]) r = x[1]; });
    return r;
  }

  /* ---------------- save ---------------- */
  function blankSave() {
    return {
      v: 1, chips: 1000, chipsEarned: 0, back: 'back-classic', felt: 'felt-green',
      owned: ['back-classic', 'felt-green'], sound: true, drawCount: 1,
      stats: { solPlayed: 0, solWon: 0, heartsPlayed: 0, heartsWon: 0, pokerHands: 0, pokerWon: 0, biggestPot: 0, tourneyPlayed: 0, tourneyWon: 0, dailyDone: '' },
      daily: { date: '', done: false }
    };
  }
  function normalizeSave(raw) {
    var s = blankSave();
    if (!raw || typeof raw !== 'object') return s;
    if (typeof raw.chips === 'number' && isFinite(raw.chips)) s.chips = Math.max(0, Math.floor(raw.chips));
    if (typeof raw.chipsEarned === 'number' && isFinite(raw.chipsEarned)) s.chipsEarned = Math.max(0, Math.floor(raw.chipsEarned));
    if (Array.isArray(raw.owned)) s.owned = raw.owned.filter(function (id) { return SHOP.some(function (i) { return i.id === id; }); });
    ['back-classic', 'felt-green'].forEach(function (id) { if (s.owned.indexOf(id) < 0) s.owned.push(id); });
    if (s.owned.indexOf(raw.back) >= 0) s.back = raw.back;
    if (s.owned.indexOf(raw.felt) >= 0) s.felt = raw.felt;
    if (typeof raw.sound === 'boolean') s.sound = raw.sound;
    if (raw.drawCount === 3) s.drawCount = 3;
    if (raw.stats && typeof raw.stats === 'object') {
      Object.keys(s.stats).forEach(function (k) {
        if (typeof raw.stats[k] === typeof s.stats[k]) s.stats[k] = raw.stats[k];
      });
    }
    if (raw.daily && typeof raw.daily.date === 'string') s.daily = { date: raw.daily.date, done: !!raw.daily.done };
    return s;
  }
  function buyItem(save, id) {
    var item = SHOP.filter(function (i) { return i.id === id; })[0];
    if (!item) return { ok: false, reason: 'unknown' };
    if (save.owned.indexOf(id) >= 0) { equip(save, item); return { ok: true, equipped: true }; }
    if (save.chips < item.cost) return { ok: false, reason: 'insufficient' };
    save.chips -= item.cost; save.owned.push(id); equip(save, item);
    return { ok: true, bought: true };
  }
  function equip(save, item) { if (item.kind === 'back') save.back = item.id; else save.felt = item.id; }
  /* One-action bankruptcy recovery: free-play stake, never debt. */
  function recoveryStake(save) {
    if (save.chips >= 100) return { ok: false, reason: 'not-broke' };
    save.chips = 500;
    return { ok: true, chips: save.chips };
  }
  function award(save, amount) {
    amount = Math.max(0, Math.floor(amount));
    save.chips += amount; save.chipsEarned += amount;
    return amount;
  }
  function dailyChallenge(dateStr) {
    var kinds = ['solitaire', 'hearts', 'poker'];
    var seed = hashSeed('midnight-cards-daily-' + dateStr);
    return { date: dateStr, kind: kinds[seed % 3], seed: seed, bonus: 300 };
  }

  /* ---------------- Klondike Solitaire ---------------- */
  function newSolitaire(seed, drawCount) {
    var rng = mulberry32(seed >>> 0);
    var deck = shuffle(makeDeck(), rng);
    var tableau = [[], [], [], [], [], [], []];
    var idx = 0;
    for (var col = 0; col < 7; col++) {
      for (var row = 0; row <= col; row++) {
        var c = deck[idx++];
        tableau[col].push({ id: c.id, suit: c.suit, rank: c.rank, up: row === col });
      }
    }
    var stock = deck.slice(idx).map(function (c) { return { id: c.id, suit: c.suit, rank: c.rank, up: false }; });
    return {
      seed: seed >>> 0, drawCount: drawCount === 3 ? 3 : 1,
      tableau: tableau, stock: stock, waste: [],
      foundations: { s: [], h: [], d: [], c: [] },
      moves: 0, redeals: 0, won: false, history: []
    };
  }
  function solSnapshot(g) {
    return JSON.stringify({ t: g.tableau, s: g.stock, w: g.waste, f: g.foundations, m: g.moves, r: g.redeals });
  }
  function solRestore(g, snap) {
    var o = JSON.parse(snap);
    g.tableau = o.t; g.stock = o.s; g.waste = o.w; g.foundations = o.f; g.moves = o.m; g.redeals = o.r; g.won = solWon(g);
  }
  function solPushHistory(g) { g.history.push(solSnapshot(g)); if (g.history.length > 200) g.history.shift(); }
  function solUndo(g) {
    if (!g.history.length) return false;
    solRestore(g, g.history.pop());
    return true;
  }
  function canStackTableau(moving, target) {
    if (!target) return moving.rank === 13;
    return target.up && isRed(moving) !== isRed(target) && moving.rank === target.rank - 1;
  }
  function canFoundation(g, c) {
    var f = g.foundations[c.suit];
    return c.rank === f.length + 1;
  }
  function solWon(g) {
    return SUITS.every(function (s) { return g.foundations[s].length === 13; });
  }
  function solDraw(g) {
    if (g.won) return false;
    solPushHistory(g);
    if (!g.stock.length) {
      if (!g.waste.length) { g.history.pop(); return false; }
      g.stock = g.waste.reverse().map(function (c) { return { id: c.id, suit: c.suit, rank: c.rank, up: false }; });
      g.waste = []; g.redeals++; g.moves++;
      return true;
    }
    var n = Math.min(g.drawCount, g.stock.length);
    for (var i = 0; i < n; i++) { var c = g.stock.pop(); c.up = true; g.waste.push(c); }
    g.moves++;
    return true;
  }
  /* from: {zone:'waste'} | {zone:'tableau', col, idx} | {zone:'foundation', suit}
     to:   {zone:'tableau', col} | {zone:'foundation'} */
  function solMove(g, from, to) {
    if (g.won) return { ok: false, reason: 'won' };
    var moving = null, source = null;
    if (from.zone === 'waste') {
      if (!g.waste.length) return { ok: false, reason: 'empty' };
      moving = [g.waste[g.waste.length - 1]]; source = g.waste;
    } else if (from.zone === 'foundation') {
      var f = g.foundations[from.suit];
      if (!f.length) return { ok: false, reason: 'empty' };
      moving = [f[f.length - 1]]; source = f;
    } else if (from.zone === 'tableau') {
      var col = g.tableau[from.col];
      if (!col || from.idx < 0 || from.idx >= col.length) return { ok: false, reason: 'empty' };
      moving = col.slice(from.idx);
      if (!moving[0].up) return { ok: false, reason: 'face-down' };
      for (var i = 1; i < moving.length; i++) {
        if (!canStackTableau(moving[i], moving[i - 1])) return { ok: false, reason: 'bad-sequence' };
      }
      source = col;
    } else return { ok: false, reason: 'bad-from' };

    if (to.zone === 'foundation') {
      if (moving.length !== 1 || !canFoundation(g, moving[0])) return { ok: false, reason: 'foundation' };
      solPushHistory(g);
      source.splice(source.length - moving.length, moving.length);
      g.foundations[moving[0].suit].push(moving[0]);
    } else if (to.zone === 'tableau') {
      var dest = g.tableau[to.col];
      if (!dest || (from.zone === 'tableau' && from.col === to.col)) return { ok: false, reason: 'same' };
      var target = dest.length ? dest[dest.length - 1] : null;
      if (!canStackTableau(moving[0], target)) return { ok: false, reason: 'tableau' };
      solPushHistory(g);
      source.splice(source.length - moving.length, moving.length);
      moving.forEach(function (c) { dest.push(c); });
    } else return { ok: false, reason: 'bad-to' };

    if (from.zone === 'tableau') {
      var src = g.tableau[from.col];
      if (src.length && !src[src.length - 1].up) src[src.length - 1].up = true;
    }
    g.moves++;
    g.won = solWon(g);
    return { ok: true, won: g.won };
  }
  function solAutoFoundation(g) {
    /* Move one safe card up (lowest ranks first). Returns card or null. */
    var candidates = [];
    if (g.waste.length) candidates.push({ from: { zone: 'waste' }, card: g.waste[g.waste.length - 1] });
    g.tableau.forEach(function (col, ci) {
      if (col.length && col[col.length - 1].up) candidates.push({ from: { zone: 'tableau', col: ci, idx: col.length - 1 }, card: col[col.length - 1] });
    });
    candidates.sort(function (a, b) { return a.card.rank - b.card.rank; });
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i].card;
      if (!canFoundation(g, c)) continue;
      var minOther = Math.min.apply(null, SUITS.map(function (s) { return g.foundations[s].length; }));
      if (c.rank <= minOther + 2) {
        var r = solMove(g, candidates[i].from, { zone: 'foundation' });
        if (r.ok) return c;
      }
    }
    return null;
  }
  function solHint(g) {
    var i, col;
    if (g.waste.length && canFoundation(g, g.waste[g.waste.length - 1])) return 'Waste ' + label(g.waste[g.waste.length - 1]) + ' can go to its foundation.';
    for (i = 0; i < 7; i++) {
      col = g.tableau[i];
      if (col.length && col[col.length - 1].up && canFoundation(g, col[col.length - 1]))
        return label(col[col.length - 1]) + ' can go to its foundation.';
    }
    for (i = 0; i < 7; i++) {
      col = g.tableau[i];
      for (var j = 0; j < col.length; j++) {
        if (!col[j].up) continue;
        for (var k = 0; k < 7; k++) {
          if (k === i) continue;
          var dest = g.tableau[k];
          var target = dest.length ? dest[dest.length - 1] : null;
          if (canStackTableau(col[j], target) && (j > 0 || target)) return 'Move ' + label(col[j]) + ' onto ' + (target ? label(target) : 'an empty column') + '.';
        }
      }
    }
    if (g.waste.length) {
      for (i = 0; i < 7; i++) {
        var d = g.tableau[i], t = d.length ? d[d.length - 1] : null;
        if (canStackTableau(g.waste[g.waste.length - 1], t)) return 'Play waste ' + label(g.waste[g.waste.length - 1]) + ' onto ' + (t ? label(t) : 'an empty column') + '.';
      }
    }
    return g.stock.length ? 'Draw from the stock.' : 'Recycle the waste pile.';
  }
  function solScore(g, seconds) {
    if (!g.won) return 0;
    return Math.max(100, 2000 - g.moves * 2 - Math.floor(seconds || 0) - g.redeals * 50 + (g.drawCount === 3 ? 500 : 0));
  }

  /* ---------------- Hearts ----------------
     4 players (0 = human). No passing variant for pace; 2♣ leads,
     hearts cannot be led until broken (or only hearts remain),
     Q♠ = 13, each heart = 1, shoot the moon = -26 / others +26.
     Match to 100. AI sees only its own hand + public trick/scores. */
  function newHeartsMatch(seed) {
    return {
      seed: seed >>> 0, handNo: 0, scores: [0, 0, 0, 0], over: false, winner: -1,
      hand: null, history: []
    };
  }
  function dealHeartsHand(match) {
    var rng = mulberry32((match.seed + match.handNo * 7919) >>> 0);
    var deck = shuffle(makeDeck(), rng);
    var hands = [[], [], [], []];
    deck.forEach(function (c, i) { hands[i % 4].push(c); });
    hands.forEach(function (h) { h.sort(function (a, b) { return SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || a.rank - b.rank; }); });
    var leader = hands.findIndex(function (h) { return h.some(function (c) { return c.id === 'c2'; }); });
    match.hand = {
      hands: hands, trick: [], leader: leader, turn: leader,
      heartsBroken: false, taken: [[], [], [], []], trickNo: 0, firstTrick: true, done: false,
      lastTrick: null, points: [0, 0, 0, 0]
    };
    return match.hand;
  }
  function heartsLegal(hand, player) {
    var cards = hand.hands[player];
    if (!cards.length) return [];
    if (hand.firstTrick && hand.trick.length === 0) return cards.filter(function (c) { return c.id === 'c2'; });
    if (hand.trick.length) {
      var led = hand.trick[0].card.suit;
      var follow = cards.filter(function (c) { return c.suit === led; });
      var legal = follow.length ? follow : cards.slice();
      if (hand.firstTrick && follow.length === 0) {
        /* No points on first trick unless nothing else. */
        var safe = legal.filter(function (c) { return c.suit !== 'h' && c.id !== 's12'; });
        if (safe.length) legal = safe;
      }
      return legal;
    }
    if (!hand.heartsBroken) {
      var nonHearts = cards.filter(function (c) { return c.suit !== 'h'; });
      if (nonHearts.length) return nonHearts;
    }
    return cards.slice();
  }
  function heartsPlay(match, player, cardIdToPlay) {
    var hand = match.hand;
    if (!hand || hand.done || match.over) return { ok: false, reason: 'no-hand' };
    if (hand.turn !== player) return { ok: false, reason: 'not-turn' };
    var legal = heartsLegal(hand, player);
    var card = legal.filter(function (c) { return c.id === cardIdToPlay; })[0];
    if (!card) return { ok: false, reason: 'illegal' };
    hand.hands[player] = hand.hands[player].filter(function (c) { return c.id !== cardIdToPlay; });
    if (card.suit === 'h') hand.heartsBroken = true;
    hand.trick.push({ player: player, card: card });
    var result = { ok: true, card: card, trickComplete: false };
    if (hand.trick.length === 4) {
      var led = hand.trick[0].card.suit;
      var win = hand.trick.filter(function (t) { return t.card.suit === led; })
        .sort(function (a, b) { return b.card.rank - a.card.rank; })[0];
      var pts = hand.trick.reduce(function (sum, t) {
        return sum + (t.card.suit === 'h' ? 1 : 0) + (t.card.id === 's12' ? 13 : 0);
      }, 0);
      hand.points[win.player] += pts;
      hand.trick.forEach(function (t) { hand.taken[win.player].push(t.card); });
      hand.lastTrick = { plays: hand.trick.slice(), winner: win.player, points: pts };
      hand.trick = []; hand.trickNo++; hand.firstTrick = false;
      hand.leader = win.player; hand.turn = win.player;
      result.trickComplete = true; result.trickWinner = win.player; result.points = pts;
      if (hand.trickNo === 13) {
        hand.done = true;
        var shooter = hand.points.indexOf(26);
        var delta = hand.points.slice();
        if (shooter >= 0) delta = delta.map(function (_, i) { return i === shooter ? -26 : 26; });
        match.history.push({ handNo: match.handNo, points: hand.points.slice(), delta: delta.slice(), shooter: shooter });
        delta.forEach(function (d, i) { match.scores[i] += d; });
        match.handNo++;
        if (match.scores.some(function (s) { return s >= 100; })) {
          match.over = true;
          match.winner = match.scores.indexOf(Math.min.apply(null, match.scores));
        }
        result.handComplete = true; result.delta = delta; result.shooter = shooter;
      }
    } else {
      hand.turn = (player + 1) % 4;
    }
    return result;
  }
  /* AI: information-set only — own hand, current trick, public points. */
  function heartsAIChoose(view, rng) {
    var legal = view.legal;
    if (!legal.length) return null;
    rng = rng || Math.random;
    function danger(c) { return (c.id === 's12' ? 100 : 0) + (c.id === 's13' || c.id === 's1' ? 60 : 0) + (c.suit === 'h' ? 20 + c.rank : 0); }
    var sorted = legal.slice().sort(function (a, b) { return a.rank - b.rank; });
    if (view.trick.length) {
      var led = view.trick[0].card.suit;
      var following = legal.filter(function (c) { return c.suit === led; });
      if (following.length) {
        var currentBest = Math.max.apply(null, view.trick.filter(function (t) { return t.card.suit === led; }).map(function (t) { return t.card.rank; }));
        var trickPoints = view.trick.some(function (t) { return t.card.suit === 'h' || t.card.id === 's12'; });
        var under = following.filter(function (c) { return c.rank < currentBest; });
        if (under.length && (trickPoints || led === 's')) return under[under.length - 1];
        if (led === 's' && following.some(function (c) { return c.id === 's12'; }) && currentBest > 12)
          return following.filter(function (c) { return c.id === 's12'; })[0];
        return sorted[0].suit === led ? sorted.filter(function (c) { return c.suit === led; })[0] : following[0];
      }
      /* Void: dump queen, then high spades, then highest heart. */
      var dump = legal.slice().sort(function (a, b) { return danger(b) - danger(a); })[0];
      return dump;
    }
    /* Leading: low card from longest non-heart suit; avoid leading spades
       toward the queen unless holding it. */
    var holdsQueen = view.hand.some(function (c) { return c.id === 's12'; });
    var leads = sorted.filter(function (c) { return c.suit !== 'h' && (holdsQueen || c.suit !== 's' || c.rank < 12); });
    if (!leads.length) leads = sorted;
    return leads[Math.floor(rng() * Math.min(2, leads.length))];
  }
  function heartsViewFor(match, player) {
    var hand = match.hand;
    return {
      player: player,
      hand: hand.hands[player].slice(),
      legal: heartsLegal(hand, player),
      trick: hand.trick.slice(),
      points: hand.points.slice(),
      scores: match.scores.slice(),
      heartsBroken: hand.heartsBroken
    };
  }

  /* ---------------- Poker hand evaluator ---------------- */
  var HAND_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  function evalFive(cards) {
    var ranks = cards.map(function (c) { return c.rank === 1 ? 14 : c.rank; }).sort(function (a, b) { return b - a; });
    var flush = cards.every(function (c) { return c.suit === cards[0].suit; });
    var uniq = [];
    ranks.forEach(function (r) { if (uniq.indexOf(r) < 0) uniq.push(r); });
    var straightHigh = 0;
    if (uniq.length === 5) {
      if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
      else if (uniq.join(',') === '14,5,4,3,2') straightHigh = 5;
    }
    var counts = {};
    ranks.forEach(function (r) { counts[r] = (counts[r] || 0) + 1; });
    var groups = Object.keys(counts).map(function (r) { return { rank: +r, n: counts[r] }; })
      .sort(function (a, b) { return b.n - a.n || b.rank - a.rank; });
    var cat, tie;
    if (straightHigh && flush) { cat = 8; tie = [straightHigh]; }
    else if (groups[0].n === 4) { cat = 7; tie = [groups[0].rank, groups[1].rank]; }
    else if (groups[0].n === 3 && groups[1].n === 2) { cat = 6; tie = [groups[0].rank, groups[1].rank]; }
    else if (flush) { cat = 5; tie = ranks; }
    else if (straightHigh) { cat = 4; tie = [straightHigh]; }
    else if (groups[0].n === 3) { cat = 3; tie = groups.map(function (g) { return g.rank; }); }
    else if (groups[0].n === 2 && groups[1].n === 2) { cat = 2; tie = groups.map(function (g) { return g.rank; }); }
    else if (groups[0].n === 2) { cat = 1; tie = groups.map(function (g) { return g.rank; }); }
    else { cat = 0; tie = ranks; }
    var score = cat;
    for (var i = 0; i < 5; i++) score = score * 15 + (tie[i] || 0);
    return { category: cat, name: HAND_NAMES[cat], tie: tie, score: score };
  }
  function evalSeven(cards) {
    var best = null;
    for (var a = 0; a < cards.length; a++) for (var b = a + 1; b < cards.length; b++) {
      var five = cards.filter(function (_, i) { return i !== a && i !== b; });
      if (five.length !== 5) continue;
      var e = evalFive(five);
      if (!best || e.score > best.score) best = e;
    }
    return best || evalFive(cards.slice(0, 5));
  }
  function preflopStrength(hole) {
    var r = hole.map(function (c) { return c.rank === 1 ? 14 : c.rank; }).sort(function (a, b) { return b - a; });
    var pair = r[0] === r[1], suited = hole[0].suit === hole[1].suit;
    var gap = r[0] - r[1];
    var s = r[0] / 14 * 0.45;
    if (pair) s = 0.55 + r[0] / 14 * 0.45;
    else {
      s += r[1] / 14 * 0.2;
      if (suited) s += 0.06;
      if (gap === 1) s += 0.05; else if (gap === 2) s += 0.02;
      if (r[0] === 14) s += 0.08;
    }
    return Math.max(0.05, Math.min(1, s));
  }
  function postflopStrength(hole, board) {
    if (!board.length) return preflopStrength(hole);
    var e = evalSeven(hole.concat(board));
    var base = [0.18, 0.38, 0.58, 0.72, 0.82, 0.86, 0.93, 0.97, 1][e.category];
    /* Flush / straight draws add a little. */
    var all = hole.concat(board);
    var suitCounts = {};
    all.forEach(function (c) { suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1; });
    if (Object.keys(suitCounts).some(function (s) { return suitCounts[s] === 4; }) && board.length < 5) base += 0.08;
    return Math.max(0.03, Math.min(1, base));
  }

  /* ---------------- Texas Hold'em table ----------------
     Players: index 0 human in UI; engine is seat-agnostic.
     Chips conserved exactly: stacks + pot constant within a hand
     (rake = 0 at club tables; tournament entry is outside the table). */
  function newPokerTable(opts) {
    opts = opts || {};
    var seats = opts.seats || 6;
    var stack = opts.stack || 1000;
    var players = [];
    for (var i = 0; i < seats; i++) {
      players.push({
        seat: i, name: i === 0 ? 'You' : RIVALS[(i - 1) % RIVALS.length].name,
        icon: i === 0 ? '😎' : RIVALS[(i - 1) % RIVALS.length].icon,
        rival: i === 0 ? null : RIVALS[(i - 1) % RIVALS.length],
        stack: stack, hole: [], bet: 0, committed: 0, folded: false, allIn: false, out: false
      });
    }
    return {
      players: players, smallBlind: opts.smallBlind || 10, bigBlind: opts.bigBlind || 20,
      button: -1, handNo: 0, board: [], deck: [], pot: 0, street: 'idle',
      currentBet: 0, minRaise: opts.bigBlind || 20, turn: -1, acted: {},
      seed: (opts.seed || 1) >>> 0, lastResult: null, tournament: !!opts.tournament,
      startStack: stack, log: []
    };
  }
  function activePlayers(t) { return t.players.filter(function (p) { return !p.out && p.stack + p.committed > 0; }); }
  function inHand(t) { return t.players.filter(function (p) { return !p.out && !p.folded && p.hole.length; }); }
  function totalChips(t) {
    return t.players.reduce(function (s, p) { return s + p.stack; }, 0) + t.pot;
  }
  function nextSeat(t, from, predicate) {
    for (var i = 1; i <= t.players.length; i++) {
      var seat = (from + i) % t.players.length;
      if (predicate(t.players[seat])) return seat;
    }
    return -1;
  }
  function postBlind(t, seat, amount) {
    var p = t.players[seat];
    var pay = Math.min(amount, p.stack);
    p.stack -= pay; p.bet += pay; p.committed += pay; t.pot += pay;
    if (p.stack === 0) p.allIn = true;
    return pay;
  }
  function startPokerHand(t) {
    t.players.forEach(function (p) {
      if (p.stack <= 0) p.out = true;
      p.hole = []; p.bet = 0; p.committed = 0; p.folded = p.out; p.allIn = false;
    });
    var alive = t.players.filter(function (p) { return !p.out; });
    if (alive.length < 2) { t.street = 'over'; return { ok: false, reason: 'not-enough-players' }; }
    t.handNo++;
    t.button = nextSeat(t, t.button, function (p) { return !p.out; });
    var rng = mulberry32((t.seed + t.handNo * 104729) >>> 0);
    t.deck = shuffle(makeDeck(), rng);
    t.board = []; t.pot = 0; t.street = 'preflop'; t.acted = {}; t.lastResult = null; t.log = [];
    alive.forEach(function (p) { p.hole = [t.deck.pop(), t.deck.pop()]; });
    var headsUp = alive.length === 2;
    var sbSeat = headsUp ? t.button : nextSeat(t, t.button, function (p) { return !p.out; });
    var bbSeat = nextSeat(t, sbSeat, function (p) { return !p.out; });
    postBlind(t, sbSeat, t.smallBlind);
    postBlind(t, bbSeat, t.bigBlind);
    t.currentBet = Math.max.apply(null, t.players.map(function (p) { return p.bet; }));
    t.minRaise = t.bigBlind;
    t.turn = nextSeat(t, bbSeat, function (p) { return !p.out && !p.folded && !p.allIn; });
    if (t.turn < 0) advanceStreet(t);
    return { ok: true, button: t.button, sb: sbSeat, bb: bbSeat };
  }
  function pokerLegal(t, seat) {
    var p = t.players[seat];
    if (!p || t.turn !== seat || p.folded || p.allIn || p.out) return null;
    var toCall = Math.max(0, t.currentBet - p.bet);
    return {
      toCall: toCall,
      canCheck: toCall === 0,
      canCall: toCall > 0 && p.stack > 0,
      callAmount: Math.min(toCall, p.stack),
      minRaiseTo: Math.min(p.bet + p.stack, t.currentBet + t.minRaise),
      maxRaiseTo: p.bet + p.stack,
      canRaise: p.stack > toCall
    };
  }
  function bettingRoundDone(t) {
    var contenders = inHand(t);
    if (contenders.length <= 1) return true;
    return contenders.every(function (p) {
      return p.allIn || (t.acted[p.seat] && p.bet === t.currentBet);
    });
  }
  function settlePots(t) {
    /* Side pots from committed amounts; folded chips stay in. */
    var committed = t.players.map(function (p) { return p.committed; });
    var payouts = t.players.map(function () { return 0; });
    var results = [];
    var levels = [];
    committed.forEach(function (c) { if (c > 0 && levels.indexOf(c) < 0) levels.push(c); });
    levels.sort(function (a, b) { return a - b; });
    var prev = 0;
    levels.forEach(function (level) {
      var potSlice = 0;
      committed.forEach(function (c) { potSlice += Math.max(0, Math.min(c, level) - prev); });
      var eligible = t.players.filter(function (p) { return !p.folded && !p.out && p.committed >= level && p.hole.length; });
      if (!eligible.length) eligible = inHand(t);
      var scored = eligible.map(function (p) {
        return { seat: p.seat, eval: t.board.length >= 3 ? evalSeven(p.hole.concat(t.board)) : null };
      });
      var bestScore = Math.max.apply(null, scored.map(function (s) { return s.eval ? s.eval.score : 0; }));
      var winners = scored.filter(function (s) { return (s.eval ? s.eval.score : 0) === bestScore; });
      var share = Math.floor(potSlice / winners.length);
      var remainder = potSlice - share * winners.length;
      winners.forEach(function (w, i) { payouts[w.seat] += share + (i === 0 ? remainder : 0); });
      results.push({ amount: potSlice, winners: winners.map(function (w) { return w.seat; }),
        handName: winners[0].eval ? winners[0].eval.name : 'Uncontested' });
      prev = level;
    });
    payouts.forEach(function (amt, seat) { t.players[seat].stack += amt; });
    t.pot = 0;
    return { payouts: payouts, pots: results };
  }
  function finishHand(t, reason) {
    var contenders = inHand(t);
    var result;
    if (contenders.length === 1) {
      var winner = contenders[0];
      var amount = t.pot;
      winner.stack += amount; t.pot = 0;
      result = { payouts: t.players.map(function (p) { return p.seat === winner.seat ? amount : 0; }),
        pots: [{ amount: amount, winners: [winner.seat], handName: 'Uncontested' }], reason: reason || 'fold' };
    } else {
      while (t.board.length < 5) t.board.push(t.deck.pop());
      result = settlePots(t);
      result.reason = 'showdown';
      result.showdown = contenders.map(function (p) {
        return { seat: p.seat, hole: p.hole.slice(), eval: evalSeven(p.hole.concat(t.board)) };
      });
    }
    t.street = 'showdown'; t.turn = -1; t.lastResult = result;
    t.players.forEach(function (p) { if (p.stack <= 0) p.out = true; });
    return result;
  }
  function advanceStreet(t) {
    t.players.forEach(function (p) { p.bet = 0; });
    t.currentBet = 0; t.minRaise = t.bigBlind; t.acted = {};
    if (t.street === 'preflop') { t.street = 'flop'; t.board.push(t.deck.pop(), t.deck.pop(), t.deck.pop()); }
    else if (t.street === 'flop') { t.street = 'turn'; t.board.push(t.deck.pop()); }
    else if (t.street === 'turn') { t.street = 'river'; t.board.push(t.deck.pop()); }
    else { finishHand(t); return; }
    var canAct = inHand(t).filter(function (p) { return !p.allIn; });
    if (canAct.length <= 1) { /* run it out */ advanceStreet(t); return; }
    t.turn = nextSeat(t, t.button, function (p) { return !p.out && !p.folded && !p.allIn && p.hole.length; });
  }
  function pokerAct(t, seat, action, raiseTo) {
    var legal = pokerLegal(t, seat);
    if (!legal) return { ok: false, reason: 'illegal-turn' };
    var p = t.players[seat];
    if (action === 'fold') {
      p.folded = true; t.acted[seat] = true;
      t.log.push(p.name + ' folds');
    } else if (action === 'check') {
      if (!legal.canCheck) return { ok: false, reason: 'cannot-check' };
      t.acted[seat] = true; t.log.push(p.name + ' checks');
    } else if (action === 'call') {
      if (!legal.canCall) return { ok: false, reason: 'cannot-call' };
      var pay = legal.callAmount;
      p.stack -= pay; p.bet += pay; p.committed += pay; t.pot += pay;
      if (p.stack === 0) p.allIn = true;
      t.acted[seat] = true; t.log.push(p.name + ' calls ' + pay);
    } else if (action === 'raise' || action === 'allin') {
      var target = action === 'allin' ? legal.maxRaiseTo : Math.floor(raiseTo || 0);
      if (target > legal.maxRaiseTo) target = legal.maxRaiseTo;
      if (target <= t.currentBet) return { ok: false, reason: 'raise-too-small' };
      if (target < legal.minRaiseTo && target < legal.maxRaiseTo) return { ok: false, reason: 'below-min-raise' };
      var raiseSize = target - t.currentBet;
      var cost = target - p.bet;
      p.stack -= cost; p.bet = target; p.committed += cost; t.pot += cost;
      if (p.stack === 0) p.allIn = true;
      if (raiseSize >= t.minRaise) t.minRaise = raiseSize;
      t.currentBet = target;
      t.acted = {}; t.acted[seat] = true;
      t.log.push(p.name + (p.allIn ? ' is all-in for ' : ' raises to ') + target);
    } else return { ok: false, reason: 'bad-action' };

    if (inHand(t).length <= 1) { finishHand(t, 'fold'); return { ok: true, handOver: true }; }
    if (bettingRoundDone(t)) {
      if (t.street === 'river') { finishHand(t); return { ok: true, handOver: true }; }
      advanceStreet(t);
      return { ok: true, street: t.street, handOver: t.street === 'showdown' };
    }
    t.turn = nextSeat(t, seat, function (q) { return !q.out && !q.folded && !q.allIn && q.hole.length; });
    return { ok: true, turn: t.turn };
  }
  /* AI information-set: own hole + board + public betting only. */
  function pokerViewFor(t, seat) {
    var p = t.players[seat];
    return {
      seat: seat, hole: p.hole.slice(), board: t.board.slice(), pot: t.pot,
      currentBet: t.currentBet, myBet: p.bet, myStack: p.stack, bigBlind: t.bigBlind,
      street: t.street, legal: pokerLegal(t, seat),
      opponents: t.players.filter(function (q) { return q.seat !== seat; }).map(function (q) {
        return { seat: q.seat, stack: q.stack, bet: q.bet, folded: q.folded, allIn: q.allIn, out: q.out };
      }),
      rival: p.rival
    };
  }
  function pokerAIChoose(view, rng) {
    rng = rng || Math.random;
    var legal = view.legal;
    if (!legal) return null;
    var rival = view.rival || { aggression: 0.5, bluff: 0.15, skill: 0.6, style: 'loose' };
    var strength = postflopStrength(view.hole, view.board);
    /* Skill = less noise in reading strength. */
    strength += (rng() - 0.5) * 0.3 * (1 - rival.skill);
    var bluffing = rng() < rival.bluff * 0.35;
    if (bluffing) strength = Math.max(strength, 0.78);
    var toCall = legal.toCall;
    var potOdds = toCall > 0 ? toCall / (view.pot + toCall) : 0;
    var callThreshold = 0.22 + potOdds * 0.55 - (rival.style === 'loose' ? 0.08 : 0) + (rival.style === 'tight' ? 0.07 : 0);
    var raiseThreshold = 0.68 - rival.aggression * 0.18;
    if (legal.canRaise && strength > raiseThreshold && rng() < 0.45 + rival.aggression * 0.5) {
      var size = view.currentBet + Math.max(view.bigBlind * 2, Math.round(view.pot * (0.5 + rival.aggression * 0.6)));
      size = Math.max(legal.minRaiseTo, Math.min(legal.maxRaiseTo, size));
      if (size > view.currentBet) return { action: size >= legal.maxRaiseTo ? 'allin' : 'raise', raiseTo: size };
    }
    if (toCall === 0) return { action: 'check' };
    if (strength > callThreshold || toCall <= view.bigBlind && strength > 0.3) return { action: 'call' };
    return { action: 'fold' };
  }
  function tournamentBlinds(handNo) {
    var level = Math.floor((handNo - 1) / 6);
    var bb = 20 * Math.pow(2, Math.min(level, 6));
    return { smallBlind: bb / 2, bigBlind: bb, level: level + 1 };
  }

  var api = {
    SUITS: SUITS, SUIT_GLYPH: SUIT_GLYPH, ROOMS: ROOMS, RIVALS: RIVALS, SHOP: SHOP, RANKS: RANKS,
    mulberry32: mulberry32, hashSeed: hashSeed, makeDeck: makeDeck, shuffle: shuffle,
    isRed: isRed, label: label, rankFor: rankFor,
    blankSave: blankSave, normalizeSave: normalizeSave, buyItem: buyItem,
    recoveryStake: recoveryStake, award: award, dailyChallenge: dailyChallenge,
    newSolitaire: newSolitaire, solDraw: solDraw, solMove: solMove, solUndo: solUndo,
    solWon: solWon, solHint: solHint, solScore: solScore, solAutoFoundation: solAutoFoundation,
    canStackTableau: canStackTableau, canFoundation: canFoundation,
    newHeartsMatch: newHeartsMatch, dealHeartsHand: dealHeartsHand, heartsLegal: heartsLegal,
    heartsPlay: heartsPlay, heartsAIChoose: heartsAIChoose, heartsViewFor: heartsViewFor,
    evalFive: evalFive, evalSeven: evalSeven, HAND_NAMES: HAND_NAMES,
    preflopStrength: preflopStrength, postflopStrength: postflopStrength,
    newPokerTable: newPokerTable, startPokerHand: startPokerHand, pokerLegal: pokerLegal,
    pokerAct: pokerAct, pokerAIChoose: pokerAIChoose, pokerViewFor: pokerViewFor,
    totalChips: totalChips, inHand: inHand, tournamentBlinds: tournamentBlinds
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.MidnightCardsEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
