/* Midnight Ludo — pure rules engine. No DOM. UMD: browser global + Node tests. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.LudoLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---- Board geometry (15x15) ---- */
  function buildTrack() {
    var t = [], r, c;
    for (c = 0; c <= 5; c++) t.push([6, c]);
    for (r = 5; r >= 0; r--) t.push([r, 6]);
    t.push([0, 7]); t.push([0, 8]);
    for (r = 1; r <= 5; r++) t.push([r, 8]);
    for (c = 9; c <= 14; c++) t.push([6, c]);
    t.push([7, 14]); t.push([8, 14]);
    for (c = 13; c >= 9; c--) t.push([8, c]);
    for (r = 9; r <= 14; r++) t.push([r, 8]);
    t.push([14, 7]); t.push([14, 6]);
    for (r = 13; r >= 9; r--) t.push([r, 6]);
    for (c = 5; c >= 0; c--) t.push([8, c]);
    t.push([7, 0]);
    return t; // 52 squares, clockwise
  }
  var TRACK = buildTrack();

  var COLORS = [
    { id: 'ruby',    name: 'Ruby',    start: 1,  home: [[7,1],[7,2],[7,3],[7,4],[7,5]],   base: [0,0],  finish: [7,6] },
    { id: 'emerald', name: 'Emerald', start: 14, home: [[1,7],[2,7],[3,7],[4,7],[5,7]],   base: [0,9],  finish: [6,7] },
    { id: 'amber',   name: 'Amber',   start: 27, home: [[7,13],[7,12],[7,11],[7,10],[7,9]], base: [9,9], finish: [7,8] },
    { id: 'sapphire',name: 'Sapphire',start: 40, home: [[13,7],[12,7],[11,7],[10,7],[9,7]], base: [9,0], finish: [8,7] }
  ];
  var SAFE = { 1:1, 14:1, 27:1, 40:1, 9:1, 22:1, 35:1, 48:1 }; // starts + stars
  var STAR = { 9:1, 22:1, 35:1, 48:1 };
  var FINISH = 56; // progress: -1 base, 0..50 track, 51..55 home column, 56 finished

  function globalIndex(colorIdx, progress) {
    if (progress < 0 || progress > 50) return -1;
    return (COLORS[colorIdx].start + progress) % 52;
  }
  function coordFor(colorIdx, pieceIdx, progress) {
    var col = COLORS[colorIdx];
    if (progress === -1) { // base slot (fractional cell coords)
      var slots = [[1.7,1.7],[1.7,3.3],[3.3,1.7],[3.3,3.3]];
      var s = slots[pieceIdx % 4];
      return [col.base[0] + s[0], col.base[1] + s[1]];
    }
    if (progress <= 50) return TRACK[globalIndex(colorIdx, progress)].slice();
    if (progress <= 55) return col.home[progress - 51].slice();
    // finished: nestle in the centre triangle
    var off = [[-0.28,-0.28],[-0.28,0.28],[0.28,-0.28],[0.28,0.28]][pieceIdx % 4];
    return [col.finish[0] + off[0], col.finish[1] + off[1]];
  }

  /* ---- Game state ---- */
  function createGame(opts) {
    opts = opts || {};
    var colorIdxs = opts.colors || [0, 1, 2, 3];
    var pieces = opts.piecesPerPlayer || 4;
    return {
      players: colorIdxs.map(function (ci, i) {
        return {
          color: ci,
          name: (opts.names && opts.names[i]) || COLORS[ci].name,
          kind: (opts.kinds && opts.kinds[i]) || (i === 0 ? 'human' : 'ai'),
          difficulty: (opts.difficulties && opts.difficulties[i]) || 'normal',
          personality: (opts.personalities && opts.personalities[i]) || 'balanced',
          pieces: Array(pieces).fill(-1)
        };
      }),
      turn: 0,
      consecutiveSixes: 0,
      winner: -1,
      moveCount: 0,
      settings: {
        threeSixForfeit: opts.threeSixForfeit !== false,
        blockades: !!opts.blockades,
        piecesPerPlayer: pieces
      },
      stats: colorIdxs.map(function () { return { captures: 0, sixes: 0, finished: 0 }; })
    };
  }
  function clone(state) { return JSON.parse(JSON.stringify(state)); }

  /* Occupancy of a global track square: [{player, piece, progress}] */
  function occupants(state, g) {
    var out = [];
    state.players.forEach(function (p, pi) {
      p.pieces.forEach(function (prog, qi) {
        if (globalIndex(p.color, prog) === g) out.push({ player: pi, piece: qi, progress: prog });
      });
    });
    return out;
  }
  function isBlockade(state, g, forPlayer) {
    if (!state.settings.blockades) return false;
    var occ = occupants(state, g).filter(function (o) { return o.player !== forPlayer; });
    if (occ.length < 2) return false;
    return occ.every(function (o) { return o.player === occ[0].player; });
  }

  /* Legal piece indices for `player` rolling `roll`. */
  function legalMoves(state, player, roll) {
    if (state.winner >= 0) return [];
    var p = state.players[player], moves = [];
    p.pieces.forEach(function (prog, qi) {
      if (prog === FINISH) return;
      if (prog === -1) {
        if (roll !== 6) return;                       // need a six to leave base
        if (isBlockade(state, COLORS[p.color].start, player)) return;
        moves.push(qi); return;
      }
      var dest = prog + roll;
      if (dest > FINISH) return;                      // exact roll to finish
      if (state.settings.blockades && prog <= 50) {
        for (var step = prog + 1; step <= Math.min(dest, 50); step++) {
          if (isBlockade(state, globalIndex(p.color, step), player)) return; // cannot pass/land
        }
      }
      moves.push(qi);
    });
    return moves;
  }

  /* Evaluate a roll before moving: three-six forfeit + legal moves. */
  function evaluateRoll(state, player, roll) {
    var sixes = roll === 6 ? state.consecutiveSixes + 1 : 0;
    if (state.settings.threeSixForfeit && sixes >= 3) {
      return { forfeit: true, moves: [], consecutiveSixes: 0 };
    }
    return { forfeit: false, moves: legalMoves(state, player, roll), consecutiveSixes: sixes };
  }

  /* Apply a chosen move. Returns {state:newState, events}. Input not mutated. */
  function applyMove(state, player, pieceIdx, roll) {
    var s = clone(state);
    var p = s.players[player];
    var from = p.pieces[pieceIdx];
    var ev = { from: from, to: from, captured: [], entered: false, finishedPiece: false,
               enteredHomeColumn: false, extraTurn: false, won: false, safe: false };
    if (roll === 6) s.stats[player].sixes++;

    var to = from === -1 ? 0 : from + roll;
    ev.to = to; ev.entered = from === -1;
    ev.enteredHomeColumn = from <= 50 && to >= 51 && to <= 55;
    ev.finishedPiece = to === FINISH;
    if (ev.finishedPiece) s.stats[player].finished++;
    p.pieces[pieceIdx] = to;

    if (to >= 0 && to <= 50) {
      var g = globalIndex(p.color, to);
      ev.safe = !!SAFE[g];
      if (!SAFE[g]) { // captures only off safe squares
        occupants(s, g).forEach(function (o) {
          if (o.player !== player) {
            s.players[o.player].pieces[o.piece] = -1;
            ev.captured.push({ player: o.player, piece: o.piece });
            s.stats[player].captures++;
          }
        });
      }
    }
    ev.won = p.pieces.every(function (x) { return x === FINISH; });
    if (ev.won) s.winner = player;
    ev.extraTurn = !ev.won && (roll === 6 || ev.captured.length > 0 || ev.finishedPiece);
    s.moveCount++;
    if (!ev.extraTurn && !ev.won) {
      s.turn = (player + 1) % s.players.length;
      s.consecutiveSixes = 0;
    } else {
      s.turn = player;
      s.consecutiveSixes = roll === 6 ? s.consecutiveSixes + 1 : 0;
      if (s.settings.threeSixForfeit && s.consecutiveSixes >= 3) s.consecutiveSixes = 0;
    }
    return { state: s, events: ev };
  }

  /* End a turn with no move (no legal moves, or three-six forfeit). */
  function passTurn(state) {
    var s = clone(state);
    s.turn = (s.turn + 1) % s.players.length;
    s.consecutiveSixes = 0;
    return s;
  }

  /* ---- AI ---- */
  function dangerAt(state, player, g) {
    // opponent pawns 1..6 squares behind g on the track could capture next roll
    var danger = 0;
    state.players.forEach(function (p, pi) {
      if (pi === player) return;
      p.pieces.forEach(function (prog) {
        var og = globalIndex(p.color, prog);
        if (og < 0) return;
        var d = (g - og + 52) % 52;
        if (d >= 1 && d <= 6) danger++;
      });
    });
    return danger;
  }
  function scoreMove(state, player, pieceIdx, roll, personality) {
    var p = state.players[player], from = p.pieces[pieceIdx];
    var to = from === -1 ? 0 : from + roll;
    var w = { capture: 60, safe: 18, escape: 22, progress: 1, enter: 26, finish: 55, home: 20, danger: 16 };
    if (personality === 'aggressive') { w.capture = 110; w.danger = 6; w.safe = 8; }
    if (personality === 'defensive')  { w.capture = 40;  w.danger = 30; w.safe = 34; w.escape = 36; }
    if (personality === 'rusher')     { w.progress = 2.6; w.finish = 85; w.home = 34; w.capture = 45; w.danger = 8; }
    var score = to * w.progress;
    if (from === -1) score += w.enter;
    if (to === FINISH) score += w.finish;
    if (to >= 51 && to <= 55) score += w.home;
    if (to >= 0 && to <= 50) {
      var g = globalIndex(p.color, to);
      if (SAFE[g]) score += w.safe;
      else {
        var victims = occupants(state, g).filter(function (o) { return o.player !== player; });
        score += victims.length * w.capture;
        score -= dangerAt(state, player, g) * w.danger;
      }
    }
    if (from >= 0 && from <= 50) {
      var fg = globalIndex(p.color, from);
      if (!SAFE[fg] && dangerAt(state, player, fg) > 0) score += w.escape; // fleeing danger
    }
    // prefer bringing the rearmost pawn out / not stranding everything in base
    if (from === -1) score += p.pieces.filter(function (x) { return x === -1; }).length * 2;
    return score;
  }
  function chooseMove(state, player, roll, difficulty, personality, rng) {
    rng = rng || Math.random;
    var moves = legalMoves(state, player, roll);
    if (!moves.length) return -1;
    if (difficulty === 'easy' && rng() < 0.55) return moves[Math.floor(rng() * moves.length)];
    var scored = moves.map(function (qi) {
      var noise = difficulty === 'easy' ? rng() * 40 : difficulty === 'normal' ? rng() * 14 : rng() * 2;
      return { qi: qi, s: scoreMove(state, player, qi, roll, personality || 'balanced') + noise };
    }).sort(function (a, b) { return b.s - a.s; });
    return scored[0].qi;
  }

  function rankings(state) {
    return state.players.map(function (p, i) {
      var finished = p.pieces.filter(function (x) { return x === FINISH; }).length;
      var prog = p.pieces.reduce(function (a, x) { return a + Math.max(0, x); }, 0);
      return { player: i, finished: finished, progress: prog };
    }).sort(function (a, b) { return b.finished - a.finished || b.progress - a.progress; });
  }

  return {
    TRACK: TRACK, COLORS: COLORS, SAFE: SAFE, STAR: STAR, FINISH: FINISH,
    globalIndex: globalIndex, coordFor: coordFor, createGame: createGame,
    legalMoves: legalMoves, evaluateRoll: evaluateRoll, applyMove: applyMove,
    passTurn: passTurn, occupants: occupants, isBlockade: isBlockade,
    dangerAt: dangerAt, scoreMove: scoreMove, chooseMove: chooseMove, rankings: rankings
  };
});
