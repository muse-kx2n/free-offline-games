'use strict';
/* Midnight Cards club UI. Marker: midnight-cards-1 */
(function () {
  var E = window.MidnightCardsEngine;
  var SAVE_KEY = 'midnight-cards-save-v1';
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- save ---------- */
  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) return E.normalizeSave(JSON.parse(raw));
      var bak = localStorage.getItem(SAVE_KEY + '-backup');
      if (bak) return E.normalizeSave(JSON.parse(bak));
    } catch (e) { /* corrupted -> fresh, never crash */ }
    return E.blankSave();
  }
  var save = loadSave();
  function persist() {
    try {
      var prev = localStorage.getItem(SAVE_KEY);
      if (prev) localStorage.setItem(SAVE_KEY + '-backup', prev);
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch (e) { /* private mode */ }
    renderWallet();
  }
  function renderWallet() {
    $('chips').textContent = '🪙 ' + save.chips.toLocaleString('en-GB');
    $('rank').textContent = E.rankFor(save.chipsEarned);
  }

  /* ---------- sound ---------- */
  var audioCtx = null;
  function tone(freq, dur, type, gain) {
    if (!save.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.08, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + dur);
    } catch (e) { /* no audio */ }
  }
  var sfx = {
    flip: function () { tone(660, 0.07, 'triangle', 0.05); },
    chip: function () { tone(1320, 0.06, 'square', 0.03); setTimeout(function () { tone(1760, 0.08, 'square', 0.03); }, 55); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.22, 'triangle', 0.09); }, i * 110); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { setTimeout(function () { tone(f, 0.2, 'triangle', 0.07); }, i * 130); }); },
    deal: function () { tone(440, 0.05, 'triangle', 0.04); }
  };

  /* ---------- helpers ---------- */
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast._h); toast._h = setTimeout(function () { t.classList.add('hidden'); }, 2600);
  }
  function modal(html) {
    $('modal').innerHTML = html;
    $('modal-back').classList.remove('hidden');
    var btn = $('modal').querySelector('[data-close]');
    if (btn) btn.onclick = closeModal;
  }
  function closeModal() { $('modal-back').classList.add('hidden'); }
  $('modal-back').addEventListener('click', function (e) { if (e.target === $('modal-back')) closeModal(); });
  function show(screen) {
    ['club', 'solitaire', 'hearts', 'poker', 'shop'].forEach(function (s) {
      $('screen-' + s).classList.toggle('hidden', s !== screen);
    });
    window.scrollTo(0, 0);
  }
  function backCss() {
    var item = E.SHOP.filter(function (i) { return i.id === save.back; })[0];
    return item ? item.css : 'back-classic';
  }
  function feltCss() {
    var item = E.SHOP.filter(function (i) { return i.id === save.felt; })[0];
    return item ? item.css : 'felt-green';
  }
  function applyFelt() {
    ['sol-table', 'hearts-table', 'poker-table'].forEach(function (id) {
      $(id).className = 'felt ' + feltCss();
    });
  }
  function cardEl(card, opts) {
    opts = opts || {};
    var d = document.createElement('div');
    if (!card || opts.faceDown) {
      d.className = 'card face-down ' + backCss() + (opts.deal ? ' deal' : '');
      return d;
    }
    d.className = 'card' + (E.isRed(card) ? ' red' : '') + (opts.selected ? ' selected' : '') + (opts.legal ? ' legal' : '') + (opts.deal ? ' deal' : '');
    var lab = E.label(card);
    d.innerHTML = '<span class="corner tl">' + lab + '</span><span class="pip">' + E.SUIT_GLYPH[card.suit] + '</span><span class="corner br">' + lab + '</span>';
    d.title = lab;
    return d;
  }
  function slotEl(text) {
    var d = document.createElement('div');
    d.className = 'card-slot'; d.textContent = text || '';
    return d;
  }
  function passport(score, medal, daily) {
    try {
      if (window.ArcadePassport) window.ArcadePassport.submitResult({ game: 'midnight-cards', score: score || 0, medal: medal || undefined, completed: true, daily: !!daily });
    } catch (e) { /* guarded */ }
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  var daily = E.dailyChallenge(todayStr());
  function dailyPending() { return !(save.daily.date === daily.date && save.daily.done); }
  function completeDaily(kind) {
    if (kind === daily.kind && dailyPending()) {
      save.daily = { date: daily.date, done: true };
      save.stats.dailyDone = daily.date;
      E.award(save, daily.bonus);
      toast('🎯 Daily challenge complete! +' + daily.bonus + ' chips');
      sfx.chip();
      return true;
    }
    return false;
  }

  /* ---------- club ---------- */
  var TABLES = [
    { room: 'saloon', id: 'solitaire', icon: '♠️', name: 'Klondike Nook', desc: 'Classic solitaire by the window. Win chips for a clean clear.', stakes: 'Free · win up to ~200 🪙' },
    { room: 'saloon', id: 'poker-low', icon: '♣️', name: 'Saloon Hold\'em', desc: 'Friendly 5/10 blinds against five regulars.', stakes: 'Buy-in 500 🪙 · blinds 5/10' },
    { room: 'velvet', id: 'hearts', icon: '♥️', name: 'Hearts Parlour', desc: 'Four-handed Hearts vs Vera, Sam and the Accountant. Match to 100.', stakes: 'Entry 50 🪙 · win 300 🪙' },
    { room: 'velvet', id: 'poker-mid', icon: '♦️', name: 'Velvet Hold\'em', desc: '25/50 blinds. Madame Noir is already shuffling.', stakes: 'Buy-in 2,000 🪙 · blinds 25/50' },
    { room: 'highroller', id: 'poker-high', icon: '💎', name: 'High Roller Hold\'em', desc: '100/200 blinds, deep stacks, cool heads only.', stakes: 'Buy-in 8,000 🪙 · blinds 100/200' },
    { room: 'tournament', id: 'tournament', icon: '🏆', name: 'Midnight Sit & Go', desc: 'Six seats, blinds rise every 6 hands, top three paid.', stakes: 'Entry 200 🪙 · prizes 700/300/200' },
    { room: 'tournament', id: 'daily', icon: '🎯', name: 'Daily Challenge Board', desc: 'One seeded challenge a day across the club games.', stakes: 'Bonus 300 🪙' }
  ];
  function roomUnlocked(room) {
    return save.chips + save.chipsEarned >= room.unlockChips || save.chipsEarned >= room.unlockChips;
  }
  function renderClub() {
    renderWallet(); applyFelt();
    $('btn-sound').textContent = save.sound ? '🔊' : '🔇';
    var kindName = { solitaire: 'win a Klondike deal', hearts: 'finish a Hearts match', poker: 'win a Hold\'em pot' }[daily.kind];
    $('daily-line').textContent = dailyPending()
      ? '🎯 Today: ' + kindName + ' for +' + daily.bonus + ' chips.'
      : '✅ Daily challenge done — see you tomorrow.';
    var wrap = $('rooms'); wrap.innerHTML = '';
    E.ROOMS.forEach(function (room) {
      var unlocked = roomUnlocked(room);
      var div = document.createElement('div');
      div.className = 'room' + (unlocked ? '' : ' locked');
      div.innerHTML = '<h2>' + room.icon + ' ' + room.name + (unlocked ? '' : ' 🔒') + '</h2>' +
        '<p class="room-desc">' + room.desc + (unlocked ? '' : ' Unlocks at ' + room.unlockChips.toLocaleString('en-GB') + ' chips earned.') + '</p>';
      var grid = document.createElement('div'); grid.className = 'tables';
      TABLES.filter(function (t) { return t.room === room.id; }).forEach(function (t) {
        var b = document.createElement('button');
        b.className = 'table-card';
        b.innerHTML = '<div class="t-icon">' + t.icon + '</div><div class="t-name">' + t.name + '</div>' +
          '<div class="t-desc">' + t.desc + '</div><div class="t-stakes">' + t.stakes + '</div>';
        b.onclick = function () { walkTo(t, unlocked); };
        grid.appendChild(b);
      });
      div.appendChild(grid);
      wrap.appendChild(div);
    });
    if (save.chips < 100) {
      var rec = document.createElement('button');
      rec.className = 'btn gold';
      rec.textContent = '🆘 Club stake — free 500 chips (bankruptcy recovery)';
      rec.onclick = function () {
        var r = E.recoveryStake(save);
        if (r.ok) { persist(); renderClub(); toast('The club stakes you 500 chips. No debt, ever.'); sfx.chip(); }
      };
      wrap.appendChild(rec);
    }
  }
  function walkTo(table, unlocked) {
    if (!unlocked) { toast('🔒 Earn more chips to unlock this room.'); return; }
    var avatar = $('avatar');
    var spots = { solitaire: '12%', 'poker-low': '30%', hearts: '45%', 'poker-mid': '58%', 'poker-high': '72%', tournament: '84%', daily: '50%' };
    avatar.style.left = spots[table.id] || '50%';
    $('floor-label').textContent = 'Strolling to ' + table.name + '…';
    sfx.deal();
    setTimeout(function () { openTable(table.id); }, 650);
  }
  function openTable(id) {
    if (id === 'solitaire') startSolitaire();
    else if (id === 'hearts') startHearts();
    else if (id === 'poker-low') startPoker({ buyIn: 500, sb: 5, bb: 10, title: '♣️ Saloon Hold\'em' });
    else if (id === 'poker-mid') startPoker({ buyIn: 2000, sb: 25, bb: 50, title: '♦️ Velvet Hold\'em' });
    else if (id === 'poker-high') startPoker({ buyIn: 8000, sb: 100, bb: 200, title: '💎 High Roller Hold\'em' });
    else if (id === 'tournament') startTournament();
    else if (id === 'daily') {
      if (!dailyPending()) { toast('✅ Daily already done today.'); return; }
      if (daily.kind === 'solitaire') startSolitaire(daily.seed);
      else if (daily.kind === 'hearts') startHearts(daily.seed);
      else startPoker({ buyIn: 500, sb: 5, bb: 10, title: '🎯 Daily Hold\'em', seed: daily.seed });
    }
  }
  document.querySelectorAll('.back-club').forEach(function (b) {
    b.onclick = function () { show('club'); renderClub(); };
  });
  $('btn-daily').onclick = function () { openTable('daily'); };
  $('btn-shop').onclick = function () { renderShop(); show('shop'); };
  $('btn-sound').onclick = function () { save.sound = !save.sound; persist(); renderClub(); };
  $('btn-stats').onclick = function () {
    var s = save.stats;
    modal('<h2>📊 Club Record</h2><table>' +
      '<tr><td>Rank</td><td><b>' + E.rankFor(save.chipsEarned) + '</b></td></tr>' +
      '<tr><td>Chips earned (lifetime)</td><td>' + save.chipsEarned.toLocaleString('en-GB') + '</td></tr>' +
      '<tr><td>Solitaire</td><td>' + s.solWon + ' won / ' + s.solPlayed + ' played</td></tr>' +
      '<tr><td>Hearts matches</td><td>' + s.heartsWon + ' won / ' + s.heartsPlayed + ' played</td></tr>' +
      '<tr><td>Poker hands</td><td>' + s.pokerWon + ' won / ' + s.pokerHands + ' played</td></tr>' +
      '<tr><td>Biggest pot</td><td>' + s.biggestPot.toLocaleString('en-GB') + ' 🪙</td></tr>' +
      '<tr><td>Tournaments</td><td>' + s.tourneyWon + ' won / ' + s.tourneyPlayed + ' played</td></tr></table>' +
      '<button class="btn gold" data-close>Back to the floor</button>');
  };

  /* ---------- shop ---------- */
  function renderShop() {
    renderWallet();
    var grid = $('shop-grid'); grid.innerHTML = '';
    E.SHOP.forEach(function (item) {
      var owned = save.owned.indexOf(item.id) >= 0;
      var equipped = save.back === item.id || save.felt === item.id;
      var div = document.createElement('div');
      div.className = 'shop-item';
      var preview = item.kind === 'back'
        ? '<div class="preview ' + item.css + '"></div>'
        : '<div class="preview felt-preview ' + item.css + '"></div>';
      div.innerHTML = '<div style="font-size:26px">' + item.icon + '</div><b>' + item.name + '</b>' + preview +
        '<div>' + (equipped ? '✅ Equipped' : owned ? 'Owned' : '🪙 ' + item.cost.toLocaleString('en-GB')) + '</div>';
      var b = document.createElement('button');
      b.className = 'btn' + (equipped ? ' alt' : ' gold');
      b.textContent = equipped ? 'Equipped' : owned ? 'Equip' : 'Buy';
      b.disabled = equipped || (!owned && save.chips < item.cost);
      b.onclick = function () {
        var r = E.buyItem(save, item.id);
        if (r.ok) { persist(); renderShop(); applyFelt(); sfx.chip(); toast(item.name + (r.bought ? ' bought & equipped!' : ' equipped.')); }
        else toast('Not enough chips yet — win some at the tables.');
      };
      div.appendChild(b);
      grid.appendChild(div);
    });
  }

  /* ---------- solitaire ---------- */
  var sol = null, solSel = null, solStart = 0, solTimer = null;
  function startSolitaire(seed) {
    sol = E.newSolitaire(seed || Math.floor(Math.random() * 1e9), save.drawCount);
    solSel = null; solStart = Date.now();
    save.stats.solPlayed++; persist();
    $('sol-drawmode').textContent = 'Draw ' + save.drawCount;
    show('solitaire'); applyFelt(); renderSol();
    clearInterval(solTimer);
    solTimer = setInterval(function () { if (sol && !sol.won) renderSolHud(); }, 1000);
  }
  function renderSolHud() {
    if (!sol) return;
    var secs = Math.floor((Date.now() - solStart) / 1000);
    $('sol-hud').textContent = 'Moves ' + sol.moves + ' · ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') +
      ' · Foundations ' + E.SUITS.reduce(function (n, s) { return n + sol.foundations[s].length; }, 0) + '/52';
  }
  function renderSol() {
    renderSolHud();
    var top = $('sol-top'); top.innerHTML = '';
    var left = document.createElement('div'); left.className = 'sol-group';
    var stockEl = sol.stock.length ? cardEl(null, { faceDown: true }) : slotEl('↻');
    stockEl.style.cursor = 'pointer';
    stockEl.onclick = function () { if (E.solDraw(sol)) { solSel = null; sfx.flip(); renderSol(); } };
    left.appendChild(stockEl);
    var wasteEl = sol.waste.length
      ? cardEl(sol.waste[sol.waste.length - 1], { selected: solSel && solSel.zone === 'waste' })
      : slotEl('');
    wasteEl.style.cursor = 'pointer';
    wasteEl.onclick = function () { solTap({ zone: 'waste' }); };
    wasteEl.ondblclick = function () { solTryFoundation({ zone: 'waste' }); };
    left.appendChild(wasteEl);
    top.appendChild(left);
    var right = document.createElement('div'); right.className = 'sol-group';
    E.SUITS.forEach(function (suit) {
      var f = sol.foundations[suit];
      var el = f.length ? cardEl(f[f.length - 1]) : slotEl(E.SUIT_GLYPH[suit]);
      el.style.cursor = 'pointer';
      el.onclick = function () {
        if (solSel) solTryMove({ zone: 'foundation' });
        else if (f.length) { solSel = { zone: 'foundation', suit: suit }; renderSol(); }
      };
      right.appendChild(el);
    });
    top.appendChild(right);
    var tab = $('sol-tableau'); tab.innerHTML = '';
    sol.tableau.forEach(function (col, ci) {
      var colEl = document.createElement('div');
      colEl.className = 'sol-col';
      if (!col.length) {
        var slot = slotEl('K');
        slot.onclick = function () { solTryMove({ zone: 'tableau', col: ci }); };
        colEl.appendChild(slot);
      }
      col.forEach(function (card, idx) {
        var el = cardEl(card, {
          faceDown: !card.up,
          selected: solSel && solSel.zone === 'tableau' && solSel.col === ci && idx >= solSel.idx
        });
        el.style.top = (idx * 26) + 'px';
        el.style.zIndex = idx + 1;
        el.style.cursor = card.up ? 'pointer' : 'default';
        el.onclick = function () { solTap({ zone: 'tableau', col: ci, idx: idx }); };
        el.ondblclick = function () { solTryFoundation({ zone: 'tableau', col: ci, idx: idx }); };
        colEl.appendChild(el);
      });
      colEl.style.minHeight = (120 + col.length * 26) + 'px';
      tab.appendChild(colEl);
    });
  }
  function solTap(from) {
    if (solSel && from.zone === 'tableau') {
      var col = sol.tableau[from.col];
      if (from.idx === col.length - 1 && !(solSel.zone === 'tableau' && solSel.col === from.col)) {
        solTryMove({ zone: 'tableau', col: from.col });
        return;
      }
    }
    if (from.zone === 'waste' && !sol.waste.length) return;
    if (from.zone === 'tableau' && !sol.tableau[from.col][from.idx].up) return;
    solSel = (solSel && JSON.stringify(solSel) === JSON.stringify(from)) ? null : from;
    sfx.flip(); renderSol();
  }
  function solTryMove(to) {
    if (!solSel) return;
    var r = E.solMove(sol, solSel, to);
    if (r.ok) { solSel = null; sfx.deal(); renderSol(); if (r.won) solWin(); }
    else toast('That move isn\'t legal here.');
  }
  function solTryFoundation(from) {
    var r = E.solMove(sol, from, { zone: 'foundation' });
    if (r.ok) { solSel = null; sfx.chip(); renderSol(); if (r.won) solWin(); }
  }
  function solWin() {
    clearInterval(solTimer);
    var secs = Math.floor((Date.now() - solStart) / 1000);
    var score = E.solScore(sol, secs);
    var chips = Math.round(score / 10);
    save.stats.solWon++;
    E.award(save, chips);
    var wasDaily = completeDaily('solitaire');
    persist(); sfx.win();
    passport(score, secs < 300 ? 'gold' : secs < 600 ? 'silver' : 'bronze', wasDaily);
    modal('<h2>🎉 Table cleared!</h2><p>Score <b>' + score.toLocaleString('en-GB') + '</b> in ' + sol.moves + ' moves.<br>You win <b>🪙 ' + chips + '</b> chips.</p>' +
      '<button class="btn gold" id="sol-again">Deal again</button> <button class="btn alt" data-close>Club floor</button>');
    $('sol-again').onclick = function () { closeModal(); startSolitaire(); };
    $('modal').querySelector('[data-close]').onclick = function () { closeModal(); show('club'); renderClub(); };
  }
  $('sol-new').onclick = function () { startSolitaire(); };
  $('sol-undo').onclick = function () { if (E.solUndo(sol)) { solSel = null; renderSol(); } else toast('Nothing to undo.'); };
  $('sol-hint').onclick = function () { toast('💡 ' + E.solHint(sol)); };
  $('sol-auto').onclick = function () {
    var moved = 0;
    var step = function () {
      if (E.solAutoFoundation(sol)) { moved++; sfx.flip(); renderSol(); setTimeout(step, 90); }
      else if (sol.won) solWin();
      else if (!moved) toast('No safe foundation moves right now.');
    };
    step();
  };
  $('sol-drawmode').onclick = function () {
    save.drawCount = save.drawCount === 1 ? 3 : 1;
    persist(); startSolitaire(sol ? sol.seed : undefined);
    toast('Draw ' + save.drawCount + ' mode — fresh deal, same seed.');
  };

  /* ---------- hearts ---------- */
  var hearts = null, heartsBusy = false, heartsEntryPaid = false;
  var HEARTS_NAMES = ['You', 'Vera Velvet', 'Saloon Sam', 'The Accountant'];
  var HEARTS_FACES = ['😎', '🦊', '🤠', '🧮'];
  function startHearts(seed) {
    if (!heartsEntryPaid) {
      if (save.chips < 50) { toast('Need 50 chips entry — win some at solitaire or take the club stake.'); return; }
      save.chips -= 50; heartsEntryPaid = true;
    }
    hearts = E.newHeartsMatch(seed || Math.floor(Math.random() * 1e9));
    save.stats.heartsPlayed++; persist();
    show('hearts'); applyFelt();
    nextHeartsHand();
  }
  function nextHeartsHand() {
    E.dealHeartsHand(hearts);
    $('hearts-next').classList.add('hidden');
    renderHearts('Hand ' + (hearts.handNo + 1) + ' — 2♣ leads. Avoid hearts and that queen!');
    heartsAdvance();
  }
  function renderHearts(msg) {
    var hand = hearts.hand;
    $('hearts-hud').textContent = 'Scores ' + hearts.scores.join(' · ') + ' (to 100)';
    var seats = $('hearts-seats'); seats.innerHTML = '';
    var pos = [{ left: '50%', top: '76%' }, { left: '12%', top: '38%' }, { left: '50%', top: '2%' }, { left: '88%', top: '38%' }];
    HEARTS_NAMES.forEach(function (name, i) {
      var d = document.createElement('div');
      d.className = 'seat' + (hand && !hand.done && hand.turn === i ? ' turn' : '');
      d.style.left = pos[i].left; d.style.top = pos[i].top;
      var minis = '';
      if (i !== 0 && hand) for (var k = 0; k < hand.hands[i].length; k++) minis += '<span class="mini ' + backCss() + '"></span>';
      d.innerHTML = '<div class="face">' + HEARTS_FACES[i] + '</div><div class="sname">' + name + '</div>' +
        '<div class="sinfo">' + hearts.scores[i] + ' pts' + (hand ? ' · +' + hand.points[i] + ' this hand' : '') + '</div>' +
        '<div class="mini-cards">' + minis + '</div>';
      seats.appendChild(d);
    });
    var trick = $('hearts-trick'); trick.innerHTML = '';
    if (hand) {
      var shown = hand.trick.length ? hand.trick : (hand.lastTrick ? hand.lastTrick.plays : []);
      shown.forEach(function (t) {
        var wrap = document.createElement('div');
        wrap.style.textAlign = 'center';
        wrap.appendChild(cardEl(t.card, { deal: true }));
        var who = document.createElement('div');
        who.style.cssText = 'font-family:system-ui,sans-serif;font-size:11px;text-shadow:0 1px 3px #000';
        who.textContent = HEARTS_NAMES[t.player].split(' ')[0];
        wrap.appendChild(who);
        trick.appendChild(wrap);
      });
    }
    if (msg) $('hearts-msg').textContent = msg;
    var handEl = $('hearts-hand'); handEl.innerHTML = '';
    if (hand && !hand.done) {
      var legal = hand.turn === 0 && !heartsBusy ? E.heartsLegal(hand, 0).map(function (c) { return c.id; }) : [];
      hand.hands[0].forEach(function (card) {
        var el = cardEl(card, { legal: legal.indexOf(card.id) >= 0 });
        if (legal.indexOf(card.id) >= 0) el.onclick = function () { heartsHuman(card.id); };
        handEl.appendChild(el);
      });
    }
  }
  function heartsHuman(cardId) {
    if (heartsBusy) return;
    var r = E.heartsPlay(hearts, 0, cardId);
    if (!r.ok) { toast('You must follow suit if you can.'); return; }
    sfx.flip();
    heartsAfterPlay(r);
  }
  function heartsAfterPlay(r) {
    if (r.handComplete) { heartsHandDone(r); return; }
    renderHearts(r.trickComplete ? HEARTS_NAMES[r.trickWinner] + ' takes the trick' + (r.points ? ' (+' + r.points + ' pts)' : '') + '.' : '');
    heartsAdvance(r.trickComplete ? 1100 : 450);
  }
  function heartsAdvance(delay) {
    if (!hearts || hearts.hand.done || hearts.over) return;
    if (hearts.hand.turn === 0) { heartsBusy = false; renderHearts('Your turn — highlighted cards are legal.'); return; }
    heartsBusy = true;
    setTimeout(function () {
      if (!hearts || hearts.hand.done) { heartsBusy = false; return; }
      var p = hearts.hand.turn;
      var view = E.heartsViewFor(hearts, p);
      var card = E.heartsAIChoose(view, Math.random);
      var r = E.heartsPlay(hearts, p, card.id);
      sfx.deal();
      heartsBusy = false;
      if (r.ok) heartsAfterPlay(r);
    }, delay || 650);
  }
  function heartsHandDone(r) {
    renderHearts('');
    var lines = HEARTS_NAMES.map(function (n, i) {
      return '<tr><td>' + HEARTS_FACES[i] + ' ' + n + '</td><td>+' + r.delta[i] + '</td><td><b>' + hearts.scores[i] + '</b></td></tr>';
    }).join('');
    if (hearts.over) {
      var won = hearts.winner === 0;
      heartsEntryPaid = false;
      var prize = won ? 300 : 0;
      if (won) { save.stats.heartsWon++; E.award(save, prize); }
      var wasDaily = completeDaily('hearts');
      persist();
      if (won) sfx.win(); else sfx.lose();
      passport(1000 - hearts.scores[0] * 5, won ? 'gold' : undefined, wasDaily);
      modal('<h2>' + (won ? '🏆 You win the Hearts match!' : HEARTS_NAMES[hearts.winner] + ' wins the match') + '</h2>' +
        (r.shooter >= 0 ? '<p>🌙 ' + HEARTS_NAMES[r.shooter] + ' shot the moon!</p>' : '') +
        '<table>' + lines + '</table>' + (won ? '<p>Prize <b>🪙 ' + prize + '</b></p>' : '<p>Entry chips stay with the parlour this time.</p>') +
        '<button class="btn gold" id="hearts-again">Rematch (50 🪙)</button> <button class="btn alt" data-close>Club floor</button>');
      $('hearts-again').onclick = function () { closeModal(); startHearts(); };
      $('modal').querySelector('[data-close]').onclick = function () { closeModal(); show('club'); renderClub(); };
    } else {
      modal('<h2>Hand complete</h2>' +
        (r.shooter >= 0 ? '<p>🌙 ' + HEARTS_NAMES[r.shooter] + ' shot the moon! Scores flip.</p>' : '') +
        '<table>' + lines + '</table><p>First to 100 ends the match — lowest score wins.</p>' +
        '<button class="btn gold" id="hearts-continue">Next hand ▶</button>');
      $('hearts-continue').onclick = function () { closeModal(); nextHeartsHand(); };
    }
  }
  $('hearts-new').onclick = function () {
    if (hearts && !hearts.over && heartsEntryPaid) { toast('Finish this match first — entry already paid.'); return; }
    startHearts();
  };
  $('hearts-next').onclick = nextHeartsHand;

  /* ---------- poker ---------- */
  var poker = null, pokerCfg = null, pokerBusy = false, pokerCashIn = 0;
  function startPoker(cfg) {
    if (save.chips < cfg.buyIn) { toast('Need ' + cfg.buyIn.toLocaleString('en-GB') + ' chips to sit here.'); return; }
    save.chips -= cfg.buyIn; pokerCashIn = cfg.buyIn; pokerCfg = cfg;
    poker = E.newPokerTable({ seats: 6, stack: cfg.buyIn, smallBlind: cfg.sb, bigBlind: cfg.bb, seed: cfg.seed || Math.floor(Math.random() * 1e9) });
    /* AI stacks mirror the buy-in; only the human stack is real chips. */
    $('poker-title').textContent = cfg.title;
    persist(); show('poker'); applyFelt();
    nextPokerHand();
  }
  function startTournament() {
    var entry = 200;
    if (save.chips < entry) { toast('Need 200 chips entry for the Sit & Go.'); return; }
    save.chips -= entry; pokerCashIn = 0;
    pokerCfg = { tournament: true, entry: entry, title: '🏆 Midnight Sit & Go' };
    poker = E.newPokerTable({ seats: 6, stack: 1500, smallBlind: 10, bigBlind: 20, seed: Math.floor(Math.random() * 1e9), tournament: true });
    save.stats.tourneyPlayed++; persist();
    $('poker-title').textContent = pokerCfg.title;
    show('poker'); applyFelt();
    toast('🏆 Sit & Go started — top three paid 700/300/200.');
    nextPokerHand();
  }
  function nextPokerHand() {
    if (pokerCfg.tournament) {
      var b = E.tournamentBlinds(poker.handNo + 1);
      poker.smallBlind = b.smallBlind; poker.bigBlind = b.bigBlind;
    }
    var r = E.startPokerHand(poker);
    if (!r.ok) { pokerTableOver(); return; }
    save.stats.pokerHands++; persist();
    sfx.deal();
    renderPoker();
    pokerAdvance();
  }
  function seatPos(i, n) {
    var angle = Math.PI / 2 + (i / n) * Math.PI * 2;
    return { left: (50 + Math.cos(angle) * 42) + '%', top: (38 + Math.sin(angle) * 34) + '%' };
  }
  function renderPoker() {
    var t = poker;
    $('poker-hud').textContent = (pokerCfg.tournament
      ? 'Blinds ' + t.smallBlind + '/' + t.bigBlind + ' · ' + t.players.filter(function (p) { return !p.out; }).length + ' left'
      : 'Blinds ' + t.smallBlind + '/' + t.bigBlind) + ' · Hand ' + t.handNo;
    var seats = $('poker-seats'); seats.innerHTML = '';
    t.players.forEach(function (p, i) {
      var pos = seatPos(i, t.players.length);
      var d = document.createElement('div');
      d.className = 'seat' + (t.turn === i ? ' turn' : '') + (p.folded && !p.out ? ' folded' : '');
      d.style.left = pos.left; d.style.top = pos.top;
      var holeHtml = '';
      if (p.hole.length && !p.out) {
        var reveal = i === 0 || (t.street === 'showdown' && !p.folded && t.lastResult && t.lastResult.showdown);
        holeHtml = '<div class="hole"></div>';
      }
      d.innerHTML = '<div class="face">' + p.icon + '</div><div class="sname">' + p.name + (t.button === i ? ' Ⓓ' : '') + '</div>' +
        '<div class="sinfo">' + (p.out ? 'Out' : '🪙 ' + p.stack.toLocaleString('en-GB')) +
        (p.allIn && !p.out ? ' · ALL-IN' : '') + (p.folded && !p.out && t.street !== 'showdown' ? ' · folded' : '') + '</div>' +
        (p.bet > 0 ? '<span class="bet-chip">' + p.bet + '</span>' : '') + holeHtml;
      seats.appendChild(d);
      if (p.hole.length && !p.out) {
        var holeEl = d.querySelector('.hole');
        var showCards = i === 0 || (t.street === 'showdown' && !p.folded && t.lastResult && t.lastResult.showdown);
        p.hole.forEach(function (c) { holeEl.appendChild(cardEl(c, { faceDown: !showCards, deal: true })); });
      }
    });
    var center = $('poker-center'); center.innerHTML = '';
    var board = document.createElement('div'); board.id = 'poker-board';
    for (var i = 0; i < 5; i++) {
      board.appendChild(t.board[i] ? cardEl(t.board[i], { deal: true }) : slotEl(''));
    }
    center.appendChild(board);
    var pot = document.createElement('div'); pot.id = 'poker-pot';
    pot.textContent = t.street === 'showdown' ? pokerResultText() : 'Pot 🪙 ' + t.pot.toLocaleString('en-GB') + ' · ' + t.street;
    center.appendChild(pot);
    $('poker-log').textContent = t.log.slice(-3).join(' · ');
    renderPokerActions();
  }
  function pokerResultText() {
    var r = poker.lastResult;
    if (!r) return '';
    return r.pots.map(function (pot) {
      return pot.winners.map(function (s) { return poker.players[s].name; }).join(' & ') +
        ' wins ' + pot.amount.toLocaleString('en-GB') + ' (' + pot.handName + ')';
    }).join(' · ');
  }
  function renderPokerActions() {
    var bar = $('poker-actions'); bar.innerHTML = '';
    var t = poker;
    if (t.street === 'showdown') {
      var next = document.createElement('button');
      next.className = 'btn gold'; next.textContent = 'Next hand ▶';
      next.onclick = function () {
        if (t.players[0].stack <= 0 && !pokerCfg.tournament) { pokerBust(); return; }
        nextPokerHand();
      };
      bar.appendChild(next);
      return;
    }
    if (t.turn !== 0 || pokerBusy) {
      var wait = document.createElement('span');
      wait.className = 'tip';
      wait.textContent = t.turn >= 0 ? t.players[t.turn].name + ' is thinking…' : '';
      bar.appendChild(wait);
      return;
    }
    var legal = E.pokerLegal(t, 0);
    if (!legal) return;
    function addBtn(label, cls, fn) {
      var b = document.createElement('button');
      b.className = 'btn ' + (cls || 'alt'); b.textContent = label; b.onclick = fn;
      bar.appendChild(b); return b;
    }
    addBtn('Fold', '', function () { humanPoker('fold'); });
    if (legal.canCheck) addBtn('Check', 'gold', function () { humanPoker('check'); });
    if (legal.canCall) addBtn('Call ' + legal.callAmount, 'gold', function () { humanPoker('call'); });
    if (legal.canRaise) {
      var slider = document.createElement('input');
      slider.type = 'range'; slider.min = legal.minRaiseTo; slider.max = legal.maxRaiseTo;
      slider.step = Math.max(1, t.bigBlind); slider.value = legal.minRaiseTo;
      var raiseBtn = addBtn('Raise to ' + legal.minRaiseTo, '', function () { humanPoker('raise', +slider.value); });
      slider.oninput = function () { raiseBtn.textContent = 'Raise to ' + (+slider.value).toLocaleString('en-GB'); };
      bar.appendChild(slider);
      addBtn('All-in ' + legal.maxRaiseTo.toLocaleString('en-GB'), '', function () { humanPoker('allin'); });
    }
  }
  function humanPoker(action, raiseTo) {
    var r = E.pokerAct(poker, 0, action, raiseTo);
    if (!r.ok) { toast('That action isn\'t available.'); return; }
    sfx.chip();
    pokerAfterAct(r);
  }
  function pokerAfterAct(r) {
    renderPoker();
    if (poker.street === 'showdown') { pokerHandDone(); return; }
    pokerAdvance();
  }
  function pokerAdvance() {
    if (!poker || poker.street === 'showdown' || poker.turn < 0) return;
    if (poker.turn === 0) { pokerBusy = false; renderPoker(); return; }
    pokerBusy = true; renderPokerActions();
    setTimeout(function () {
      if (!poker || poker.street === 'showdown') { pokerBusy = false; return; }
      var seat = poker.turn;
      var view = E.pokerViewFor(poker, seat);
      var choice = E.pokerAIChoose(view, Math.random);
      var r = E.pokerAct(poker, seat, choice.action, choice.raiseTo);
      pokerBusy = false;
      if (r.ok) { sfx.deal(); pokerAfterAct(r); }
      else renderPoker();
    }, 750);
  }
  function pokerHandDone() {
    var r = poker.lastResult;
    var myWin = r.payouts[0] || 0;
    if (myWin > 0) {
      save.stats.pokerWon++;
      if (r.pots.some(function (p) { return p.winners.indexOf(0) >= 0; })) completeDaily('poker');
      sfx.win();
    }
    var potTotal = r.pots.reduce(function (s, p) { return s + p.amount; }, 0);
    if (potTotal > save.stats.biggestPot) save.stats.biggestPot = potTotal;
    persist(); renderPoker();
    var alive = poker.players.filter(function (p) { return !p.out; }).length;
    if (pokerCfg.tournament && (poker.players[0].out || alive <= 1)) {
      setTimeout(pokerTableOver, 1400);
    }
  }
  function pokerBust() {
    modal('<h2>💸 Stack gone</h2><p>The table takes your buy-in this time. Solitaire and the club stake can rebuild your roll.</p>' +
      '<button class="btn gold" data-close>Club floor</button>');
    $('modal').querySelector('[data-close]').onclick = function () { closeModal(); show('club'); renderClub(); };
    poker = null;
  }
  function pokerTableOver() {
    if (!poker) return;
    if (pokerCfg.tournament) {
      var alive = poker.players.filter(function (p) { return !p.out; });
      var place;
      if (alive.length === 1 && alive[0].seat === 0) place = 1;
      else place = alive.length + 1;
      var prizes = { 1: 700, 2: 300, 3: 200 };
      var prize = prizes[place] || 0;
      if (place === 1) save.stats.tourneyWon++;
      if (prize) E.award(save, prize);
      persist();
      if (prize) sfx.win(); else sfx.lose();
      passport(prize, place === 1 ? 'gold' : place <= 3 ? 'silver' : undefined, false);
      modal('<h2>' + (place === 1 ? '🏆 Tournament champion!' : 'Finished ' + place + ['th', 'st', 'nd', 'rd'][place] || place + 'th') + '</h2>' +
        '<p>' + (prize ? 'Prize <b>🪙 ' + prize + '</b> added to your wallet.' : 'Outside the money this time — top three paid.') + '</p>' +
        '<button class="btn gold" data-close>Club floor</button>');
    } else {
      modal('<h2>Table closed</h2><p>Cash out from the top-left button any time.</p><button class="btn gold" data-close>Club floor</button>');
    }
    $('modal').querySelector('[data-close]').onclick = function () { closeModal(); poker = null; show('club'); renderClub(); };
  }
  $('poker-leave').onclick = function () {
    if (!poker) { show('club'); renderClub(); return; }
    if (pokerCfg.tournament) {
      if (!confirm('Leave the tournament? Your entry chips are forfeited.')) return;
      poker = null; show('club'); renderClub(); return;
    }
    var stack = poker.players[0].stack;
    /* Unfinished hand: committed chips stay in the pot. */
    save.chips += stack;
    var net = stack - pokerCashIn;
    if (net > 0) save.chipsEarned += net;
    persist();
    toast('Cashed out 🪙 ' + stack.toLocaleString('en-GB') + ' (' + (net >= 0 ? '+' : '') + net.toLocaleString('en-GB') + ' this session)');
    sfx.chip();
    poker = null; show('club'); renderClub();
  };

  /* ---------- boot ---------- */
  renderClub();
  show('club');

window.__saveNow=function(){try{persist()}catch(e){}};/*save-guard*/
})();
