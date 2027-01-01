/* Midnight Pool Masters — walkable club world (WK-04 specialized integration).
   Pure logic, no DOM: rooms, NPC placement, unlocks, movement/collision,
   next-job guidance, tournament registration, club save migration.
   The proven pool engine (engine.js) is untouched by this layer. */
(function (root) {
  'use strict';
  var MARKER = 'pool-club-1';
  var WORLD_W = 1680, WORLD_H = 1080, AVATAR_R = 15, INTERACT_R = 86;

  /* Rooms map 1:1 onto the existing venues (earned add-ons) plus an always-open
     Tournament & Practice annex. Pool stays a pool club — no tycoon loop. */
  var ROOMS = [
    { id: 'main',   name: "Smoky Joe's — Main Hall", venue: 'bar',    tier: 0, x: 30,   y: 300, w: 510, h: 520, door: 'east',  doorAt: 0.55,
      floor: '#3a2617', carpet: '#5e2a22', wall: '#241407', trim: '#c9973f', felt: '#1d6b4a', lamp: 'rgba(255,190,90,', sign: "SMOKY JOE'S" },
    { id: 'velvet', name: 'The Velvet Room',         venue: 'club',   tier: 1, x: 620,  y: 60,  w: 470, h: 410, door: 'west',  doorAt: 0.5,
      floor: '#2c2118', carpet: '#17384d', wall: '#0d1a26', trim: '#9fc6e8', felt: '#14506e', lamp: 'rgba(150,200,255,', sign: 'VELVET ROOM' },
    { id: 'casino', name: 'Casino Royale Room',      venue: 'casino', tier: 2, x: 1170, y: 60,  w: 470, h: 410, door: 'west',  doorAt: 0.5,
      floor: '#2e1c20', carpet: '#4d0d21', wall: '#1c0a12', trim: '#e8c15a', felt: '#6e1430', lamp: 'rgba(255,170,200,', sign: 'CASINO ROYALE' },
    { id: 'annex',  name: 'Tournament & Practice',   venue: null,     tier: -1, x: 620,  y: 550, w: 470, h: 460, door: 'west',  doorAt: 0.42,
      floor: '#33261a', carpet: '#274435', wall: '#191008', trim: '#7ee2a0', felt: '#1d6b4a', lamp: 'rgba(190,255,210,', sign: 'TOURNAMENT · PRACTICE' },
    { id: 'hall',   name: 'The Midnight Hall',       venue: 'hall',   tier: 3, x: 1170, y: 550, w: 470, h: 460, door: 'west',  doorAt: 0.42,
      floor: '#1c1e33', carpet: '#232a5e', wall: '#0a0c22', trim: '#cdd6ff', felt: '#232a5e', lamp: 'rgba(190,200,255,', sign: 'MIDNIGHT HALL' }
  ];
  function roomById(id) { return ROOMS.filter(function (r) { return r.id === id; })[0] || ROOMS[0]; }
  function roomForTier(tier) { return ROOMS.filter(function (r) { return r.tier === tier; })[0] || ROOMS[0]; }

  /* Rival tables: 3 per venue room, NPC stands at the long side of their table. */
  function rivalTablePos(room, slot) {
    var cx = room.x + room.w / 2 - 30, top = room.y + 112, gap = (room.h - 196) / 2;
    return { x: cx, y: top + slot * gap, w: 200, h: 88 };
  }
  function rivalNpcPos(room, slot) {
    var t = rivalTablePos(room, slot);
    return { x: t.x + t.w / 2 + 42, y: t.y + 6 };
  }

  var STAFF = [
    { id: 'joe',       name: 'Smoky Joe',        emoji: '🚬', role: 'host',      room: 'main',  x: 140,  y: 716, color: '#7a4a2a',
      line: 'Welcome to my hall, kid. Dusty Dan is chalking up at the first table — beat him and the ladder opens.' },
    { id: 'shopkeep',  name: 'Marta the Cue-Maker', emoji: '🛒', role: 'shop',   room: 'main',  x: 430,  y: 392, color: '#6e3a5e',
      line: 'Cues, chalk, cloth, and the keys to the back rooms. Earned coins only — house rules.' },
    { id: 'registrar', name: 'Referee Rosa',     emoji: '🎖️', role: 'tourney', room: 'annex', x: 730,  y: 652, color: '#2a5e6e',
      line: 'Eight players, single elimination. Entry 150, champion takes 1,200.' },
    { id: 'coach',     name: 'Coach Banks',      emoji: '🎯', role: 'practice', room: 'annex', x: 1016, y: 942, color: '#3a6e2a',
      line: 'Free table and trick shots, any time. Spin is a language — learn it here.' }
  ];

  /* Fixed interactables (counters / furniture). Rival NPCs are added per-save. */
  var FIXTURES = [
    { id: 'shop',    kind: 'shop',    room: 'main',  x: 430, y: 340, w: 190, h: 36, label: 'Cue Shop counter' },
    { id: 'trophy',  kind: 'trophy',  room: 'main',  x: 64,  y: 430, w: 30,  h: 190, label: 'Trophy wall' },
    { id: 'jukebox', kind: 'jukebox', room: 'main',  x: 108, y: 348, w: 62,  h: 64, label: 'Jukebox' },
    { id: 'bar',     kind: 'bar',     room: 'main',  x: 270, y: 340, w: 110, h: 36, label: 'The bar' },
    { id: 'desk',    kind: 'tourney', room: 'annex', x: 730, y: 618, w: 180, h: 42, label: 'Tournament registration desk' },
    { id: 'practiceTable', kind: 'practice', room: 'annex', x: 980, y: 846, w: 216, h: 118, label: 'Practice table' },
    { id: 'houseTable', kind: 'quick', room: 'annex', x: 730, y: 846, w: 216, h: 118, label: 'House table — quick match / 2P' }
  ];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }

  /* ---------- club save (migrates inside the existing save object) ---------- */
  function defaultClub() {
    return { v: 2, x: 110, y: 760, room: 'main', talkedJoe: false, jukebox: true,
             visited: ['main'], tourneysEntered: 0, challenges: 0 };
  }
  function normalizeClub(raw) {
    var c = defaultClub();
    if (!raw || typeof raw !== 'object') return c;
    if (isFinite(+raw.x)) c.x = clamp(+raw.x, 30, WORLD_W - 30);
    if (isFinite(+raw.y)) c.y = clamp(+raw.y, 30, WORLD_H - 30);
    if (typeof raw.room === 'string' && ROOMS.some(function (r) { return r.id === raw.room; })) c.room = raw.room;
    c.talkedJoe = !!raw.talkedJoe;
    c.jukebox = raw.jukebox !== false;
    if (Array.isArray(raw.visited)) c.visited = raw.visited.filter(function (x) {
      return ROOMS.some(function (r) { return r.id === x; });
    });
    if (c.visited.indexOf('main') < 0) c.visited.push('main');
    c.tourneysEntered = Math.max(0, Math.floor(+raw.tourneysEntered) || 0);
    c.challenges = Math.max(0, Math.floor(+raw.challenges) || 0);
    return c;
  }
  /* Attach/normalize club state on an existing (v1) save without touching
     coins, cues, league progress or stats. Returns the same save object. */
  function migrateSave(save) {
    if (!save || typeof save !== 'object') save = {};
    save.club = normalizeClub(save.club);
    if (!save.v || save.v < 2) save.v = 2;
    return save;
  }

  /* ---------- unlocks / challenge state (mirrors league rules) ---------- */
  function roomUnlocked(save, room) {
    if (!room.venue) return true;
    return !!(save.owned && save.owned.venue && save.owned.venue.indexOf(room.venue) >= 0);
  }
  function rivalState(save, idx, rivals, canChallengeFn) {
    var r = rivals[idx], room = roomForTier(r.venue);
    var beaten = save.beaten && save.beaten.indexOf(r.id) >= 0;
    var venueOwned = roomUnlocked(save, room);
    var ladderOpen = canChallengeFn ? canChallengeFn(save, idx, rivals)
      : (idx === 0 || beaten || (save.beaten && save.beaten.indexOf(rivals[idx - 1].id) >= 0));
    return {
      idx: idx, rival: r, room: room, beaten: beaten, venueOwned: venueOwned,
      ladderOpen: ladderOpen, canPlay: venueOwned && ladderOpen,
      affordStake: save.coins >= r.stake,
      status: beaten ? 'beaten' : !venueOwned ? 'venue-locked' : !ladderOpen ? 'ladder-locked' : 'ready'
    };
  }
  function nextRivalIdx(save, rivals) {
    for (var i = 0; i < rivals.length; i++)
      if (!save.beaten || save.beaten.indexOf(rivals[i].id) < 0) return i;
    return -1;
  }

  /* Tutorial / next-job guidance, derived from progress (works for returning saves). */
  function nextJob(save, data) {
    var club = normalizeClub(save.club);
    if (!club.talkedJoe) return { kind: 'talk-joe', room: 'main', x: STAFF[0].x, y: STAFF[0].y,
      text: 'Talk to Smoky Joe by the entrance' };
    var idx = nextRivalIdx(save, data.RIVALS);
    if (idx < 0) return { kind: 'tournament', room: 'annex', x: 730, y: 652,
      text: 'League conquered — enter the Midnight Tournament' };
    var st = rivalState(save, idx, data.RIVALS);
    var npc = rivalNpcPos(st.room, idx % 3);
    if (!st.venueOwned) {
      var v = data.VENUES[st.rival.venue];
      return { kind: 'unlock-venue', room: 'main', x: 430, y: 392, venue: v, rivalIdx: idx,
        text: 'Unlock ' + v.name + ' (🪙' + v.price.toLocaleString() + ') at the Cue Shop to face ' + st.rival.name };
    }
    if (!st.affordStake) return { kind: 'earn', room: 'annex', x: 730, y: 846, rivalIdx: idx,
      text: 'Win coins at the House table — ' + st.rival.name + ' wants a 🪙' + st.rival.stake + ' stake' };
    return { kind: 'challenge', room: st.room.id, x: npc.x, y: npc.y, rivalIdx: idx,
      text: 'Challenge ' + st.rival.emoji + ' ' + st.rival.name + ' in ' + st.room.name };
  }

  /* ---------- interactables ---------- */
  function interactables(save, data, canChallengeFn) {
    var list = [];
    STAFF.forEach(function (s) {
      list.push({ id: 'staff-' + s.id, kind: s.role, staff: s, room: s.room, x: s.x, y: s.y,
        label: s.emoji + ' ' + s.name });
    });
    FIXTURES.forEach(function (f) {
      list.push({ id: 'fix-' + f.id, kind: f.kind, fixture: f, room: f.room,
        x: f.x, y: f.y, label: f.label });
    });
    data.RIVALS.forEach(function (r, idx) {
      var room = roomForTier(r.venue), npc = rivalNpcPos(room, idx % 3);
      var st = rivalState(save, idx, data.RIVALS, canChallengeFn);
      list.push({ id: 'rival-' + r.id, kind: 'rival', rivalIdx: idx, state: st, room: room.id,
        x: npc.x, y: npc.y, label: r.emoji + ' ' + r.name + ' · Skill ' + Math.round(r.skill * 100) });
    });
    /* Locked-room door signs double as venue purchase points. */
    ROOMS.forEach(function (room) {
      if (room.venue && !roomUnlocked(save, room)) {
        var d = doorPos(room);
        list.push({ id: 'door-' + room.id, kind: 'door', roomObj: room, room: room.id,
          x: d.x - 34, y: d.y, label: '🔒 ' + room.name });
      }
    });
    return list;
  }
  function nearestInteractable(save, data, x, y, canChallengeFn) {
    var best = null, bestD = INTERACT_R;
    interactables(save, data, canChallengeFn).forEach(function (it) {
      /* fixtures with a body: measure to their edge, not just centre */
      var d = dist(x, y, it.x, it.y);
      if (it.fixture) {
        var dx = Math.max(Math.abs(x - it.x) - it.fixture.w / 2, 0);
        var dy = Math.max(Math.abs(y - it.y) - it.fixture.h / 2, 0);
        d = Math.sqrt(dx * dx + dy * dy);
      }
      if (d < bestD) { bestD = d; best = it; }
    });
    return best;
  }

  /* ---------- geometry / collision ---------- */
  function doorPos(room) {
    if (room.door === 'east') return { x: room.x + room.w, y: room.y + room.h * room.doorAt };
    if (room.door === 'west') return { x: room.x, y: room.y + room.h * room.doorAt };
    if (room.door === 'south') return { x: room.x + room.w * room.doorAt, y: room.y + room.h };
    return { x: room.x + room.w * room.doorAt, y: room.y };
  }
  var WALL_T = 16, DOOR_W = 92;
  function roomWalls(room, unlocked) {
    var t = WALL_T, walls = [], d = doorPos(room);
    function seg(x, y, w, h) { if (w > 2 && h > 2) walls.push({ x: x, y: y, w: w, h: h }); }
    /* north & south */
    if (unlocked && room.door === 'north') {
      seg(room.x - t, room.y - t, d.x - DOOR_W / 2 - (room.x - t), t);
      seg(d.x + DOOR_W / 2, room.y - t, room.x + room.w + t - (d.x + DOOR_W / 2), t);
    } else seg(room.x - t, room.y - t, room.w + 2 * t, t);
    if (unlocked && room.door === 'south') {
      seg(room.x - t, room.y + room.h, d.x - DOOR_W / 2 - (room.x - t), t);
      seg(d.x + DOOR_W / 2, room.y + room.h, room.x + room.w + t - (d.x + DOOR_W / 2), t);
    } else seg(room.x - t, room.y + room.h, room.w + 2 * t, t);
    /* west & east */
    if (unlocked && room.door === 'west') {
      seg(room.x - t, room.y, t, d.y - DOOR_W / 2 - room.y);
      seg(room.x - t, d.y + DOOR_W / 2, t, room.y + room.h - (d.y + DOOR_W / 2));
    } else seg(room.x - t, room.y, t, room.h);
    if (unlocked && room.door === 'east') {
      seg(room.x + room.w, room.y, t, d.y - DOOR_W / 2 - room.y);
      seg(room.x + room.w, d.y + DOOR_W / 2, t, room.y + room.h - (d.y + DOOR_W / 2));
    } else seg(room.x + room.w, room.y, t, room.h);
    return walls;
  }
  function solids(save, data) {
    var list = [];
    ROOMS.forEach(function (room) {
      roomWalls(room, roomUnlocked(save, room)).forEach(function (w) { list.push(w); });
      if (room.tier >= 0) for (var s = 0; s < 3; s++) {
        var t = rivalTablePos(room, s);
        list.push({ x: t.x - t.w / 2, y: t.y - t.h / 2, w: t.w, h: t.h, table: true, room: room.id, slot: s });
      }
    });
    FIXTURES.forEach(function (f) {
      list.push({ x: f.x - f.w / 2, y: f.y - f.h / 2, w: f.w, h: f.h, fixture: f.id });
    });
    STAFF.forEach(function (s) { list.push({ x: s.x - 15, y: s.y - 15, w: 30, h: 30, npc: s.id }); });
    if (data) data.RIVALS.forEach(function (r, idx) {
      var npc = rivalNpcPos(roomForTier(r.venue), idx % 3);
      list.push({ x: npc.x - 15, y: npc.y - 15, w: 30, h: 30, npc: r.id });
    });
    return list;
  }
  function circleHitsRect(x, y, r, rect) {
    var cx = clamp(x, rect.x, rect.x + rect.w), cy = clamp(y, rect.y, rect.y + rect.h);
    return dist(x, y, cx, cy) < r;
  }
  /* Axis-separated movement so the avatar slides along walls/tables. */
  function moveAvatar(pos, vx, vy, dt, solidList) {
    var nx = clamp(pos.x + vx * dt, AVATAR_R + 6, WORLD_W - AVATAR_R - 6);
    var ny = clamp(pos.y + vy * dt, AVATAR_R + 6, WORLD_H - AVATAR_R - 6);
    var blockedX = solidList.some(function (s) { return circleHitsRect(nx, pos.y, AVATAR_R, s); });
    var blockedY = solidList.some(function (s) { return circleHitsRect(pos.x, ny, AVATAR_R, s); });
    return { x: blockedX ? pos.x : nx, y: blockedY ? pos.y : ny,
             moved: (!blockedX && nx !== pos.x) || (!blockedY && ny !== pos.y) };
  }
  function roomAt(x, y) {
    for (var i = 0; i < ROOMS.length; i++) {
      var r = ROOMS[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
    }
    return null; /* corridor */
  }

  /* ---------- tournament registration (physical desk) ---------- */
  var TOURNEY_ENTRY = 150, TOURNEY_PRIZE = 1200;
  function tournamentDeskState(save, tourney) {
    if (tourney && !tourney.done) return { state: 'active', canRegister: false, entry: TOURNEY_ENTRY,
      text: 'Your bracket is live — play your next tie at the tournament table.' };
    if (save.coins < TOURNEY_ENTRY) return { state: 'broke', canRegister: false, entry: TOURNEY_ENTRY,
      need: TOURNEY_ENTRY - save.coins,
      text: 'Entry is 🪙' + TOURNEY_ENTRY + ' — you need 🪙' + (TOURNEY_ENTRY - save.coins) + ' more.' };
    return { state: 'open', canRegister: true, entry: TOURNEY_ENTRY, prize: TOURNEY_PRIZE,
      text: 'Registration open: 8 players, entry 🪙' + TOURNEY_ENTRY + ', champion takes 🪙' + TOURNEY_PRIZE.toLocaleString() + '.' };
  }

  var api = {
    MARKER: MARKER, WORLD_W: WORLD_W, WORLD_H: WORLD_H, AVATAR_R: AVATAR_R, INTERACT_R: INTERACT_R,
    ROOMS: ROOMS, STAFF: STAFF, FIXTURES: FIXTURES,
    roomById: roomById, roomForTier: roomForTier, rivalTablePos: rivalTablePos, rivalNpcPos: rivalNpcPos,
    defaultClub: defaultClub, normalizeClub: normalizeClub, migrateSave: migrateSave,
    roomUnlocked: roomUnlocked, rivalState: rivalState, nextRivalIdx: nextRivalIdx, nextJob: nextJob,
    interactables: interactables, nearestInteractable: nearestInteractable,
    doorPos: doorPos, roomWalls: roomWalls, solids: solids, moveAvatar: moveAvatar, roomAt: roomAt,
    TOURNEY_ENTRY: TOURNEY_ENTRY, TOURNEY_PRIZE: TOURNEY_PRIZE, tournamentDeskState: tournamentDeskState
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PoolWorld = api;
})(typeof window !== 'undefined' ? window : globalThis);
