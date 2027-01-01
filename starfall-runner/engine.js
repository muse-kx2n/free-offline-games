/* Starfall Runner — pure engine. No DOM. Marker: starfall-runner-1
   Physics, deterministic level generation, enemies, boss, save logic.
   Works in browser (window.StarfallEngine) and Node (module.exports). */
(function (global) {
  "use strict";

  var TILE = 32;
  var PHYS = {
    gravity: 2100, moveSpeed: 320, accel: 2600, airAccel: 1800, friction: 2400,
    jumpVel: 820, doubleJumpVel: 760, dashSpeed: 780, dashTime: 0.16,
    coyote: 0.10, jumpBuffer: 0.12, maxFall: 1050, glideFall: 190,
    playerW: 26, playerH: 38, stompVel: 980
  };
  // Derived jump envelope (single jump): height = v^2/2g, airtime = 2v/g
  PHYS.jumpHeight = PHYS.jumpVel * PHYS.jumpVel / (2 * PHYS.gravity);       // ~160px
  PHYS.jumpDistance = PHYS.moveSpeed * 2 * PHYS.jumpVel / PHYS.gravity;     // ~250px

  var WORLDS = [
    { id: "meadow", name: "Starlight Meadow", icon: "🌠", sky: ["#0b1030", "#1d2a5e", "#3a4a8a"],
      ground: "#2e6b4f", groundTop: "#57b47e", accent: "#ffd97a",
      story: "The Starfall scattered the sky-lanterns. Nova, keeper's apprentice, runs to gather the fallen stars before the dark does.",
      unlock: null, boss: "Brambleback", bossIcon: "🦔" },
    { id: "harbour", name: "Moonlit Harbour", icon: "⚓", sky: ["#081426", "#12335c", "#2a5a8a"],
      ground: "#5a4632", groundTop: "#a07a4e", accent: "#7ad4ff",
      story: "Crates, cranes and gull-thieves guard the harbour lantern. Double-jump boots recovered — the rooftops are yours.",
      unlock: "doubleJump", boss: "Captain Gullwing", bossIcon: "🦅" },
    { id: "ember", name: "Ember Peaks", icon: "🌋", sky: ["#1a0b14", "#4a1530", "#8a2a2a"],
      ground: "#4a2c2c", groundTop: "#c45a3a", accent: "#ffb35a",
      story: "Ash winds rise over the Peaks. The dash cloak lets Nova burst across lava gaps no leap could cross.",
      unlock: "dash", boss: "Magma Maw", bossIcon: "🐲" },
    { id: "frost", name: "Frostveil City", icon: "❄️", sky: ["#0a1a2e", "#1c3d5e", "#4a7aa8"],
      ground: "#3a4a63", groundTop: "#cfe8ff", accent: "#a8ecff",
      story: "Frozen tramways and ice-slick roofs. The glide scarf catches the winter wind — fall slowly, land surely.",
      unlock: "glide", boss: "The Frost Warden", bossIcon: "🧊" },
    { id: "observatory", name: "Starfall Observatory", icon: "🔭", sky: ["#05060f", "#141038", "#33246b"],
      ground: "#33295e", groundTop: "#8a7aff", accent: "#ffe97a",
      story: "Atop the Observatory the Umbral Keeper hoards the last lantern. Every skill Nova owns, one final climb.",
      unlock: "stomp", boss: "Umbral Keeper", bossIcon: "🌑" }
  ];
  var ABILITIES = {
    doubleJump: { name: "Double-Jump Boots", icon: "🥾", desc: "Press jump again mid-air." },
    dash: { name: "Dash Cloak", icon: "💨", desc: "Dash button / Shift: burst forward, hurt foes." },
    glide: { name: "Glide Scarf", icon: "🧣", desc: "Hold jump while falling to glide." },
    stomp: { name: "Meteor Stomp", icon: "☄️", desc: "Press Down mid-air to slam down." }
  };
  var LEVELS_PER_WORLD = 6; // 5 normal + 1 boss
  var TOTAL_LEVELS = WORLDS.length * LEVELS_PER_WORLD; // 30

  function rng(seed) {
    var s = seed >>> 0 || 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function abilitiesForWorld(worldIdx) {
    var out = {};
    for (var i = 0; i <= worldIdx; i++) if (WORLDS[i].unlock) out[WORLDS[i].unlock] = true;
    // unlock granted at START of its world (story beat), so levels may use it
    return out;
  }

  /* Level generation: a chain of platforms. Gaps/heights are bounded by the
     jump envelope available in that world, guaranteeing completability.
     Returns {platforms, movers, spikes, springs, enemies, stars, shards,
              hearts, checkpoints, start, goal, boss, width, height, ...} */
  function generateLevel(worldIdx, levelIdx) {
    var world = WORLDS[worldIdx];
    var isBoss = levelIdx === LEVELS_PER_WORLD - 1;
    var rand = rng(1000 + worldIdx * 131 + levelIdx * 17);
    var abilities = abilitiesForWorld(worldIdx);
    var diff = worldIdx * 0.18 + levelIdx * 0.07; // 0..~1.07
    var L = {
      worldIdx: worldIdx, levelIdx: levelIdx, isBoss: isBoss,
      name: world.name + " " + (levelIdx + 1) + (isBoss ? " — " + world.boss : ""),
      platforms: [], movers: [], spikes: [], springs: [], enemies: [],
      stars: [], shards: [], hearts: [], checkpoints: [],
      height: 720, abilities: abilities
    };

    if (isBoss) {
      var W = 1280;
      L.width = W;
      L.platforms.push({ x: -64, y: 640, w: W + 128, h: 96 });
      L.platforms.push({ x: 180, y: 500, w: 190, h: 22 });
      L.platforms.push({ x: W - 370, y: 500, w: 190, h: 22 });
      L.platforms.push({ x: W / 2 - 110, y: 380, w: 220, h: 22 });
      L.start = { x: 90, y: 580 };
      L.goal = { x: W - 110, y: 560 };
      L.boss = { x: W / 2, y: 560, w: 72, h: 80, hp: 5 + worldIdx * 2, maxHp: 5 + worldIdx * 2,
                 name: world.boss, icon: world.bossIcon, vx: 0, vy: 0, dir: 1,
                 state: "patrol", t: 0, hurtT: 0, alive: true };
      for (var i = 0; i < 5; i++) L.shards.push({ x: 240 + i * 200, y: 460 - (i % 2) * 110, taken: false });
      L.hearts.push({ x: W / 2, y: 330, taken: false });
      L.checkpoints.push({ x: 120, y: 640, hit: true });
      return L;
    }

    var segments = 16 + levelIdx * 2 + worldIdx * 2;
    var x = -64, y = 600;
    L.platforms.push({ x: x, y: y, w: 320, h: 140 });
    L.start = { x: 70, y: y - 60 };
    x += 320;
    var maxGap = 120 + diff * 90;                    // <=210, single jump dist ~250
    if (abilities.dash) maxGap += 60;                // dash extends reach
    if (abilities.doubleJump) maxGap += 40;
    var maxRise = 105 + (abilities.doubleJump ? 55 : 0); // single jump height ~160
    var checkpointsAt = [Math.floor(segments / 3), Math.floor(2 * segments / 3)];

    for (var s = 0; s < segments; s++) {
      var gap = 60 + rand() * (maxGap - 60);
      var rise = (rand() * 2 - 0.85) * maxRise;      // bias slightly upward
      var ny = clamp(y - rise, 250, 620);
      // if dropping a lot, widen gap allowance is fine; if rising, cap gap
      if (ny < y - 60) gap = Math.min(gap, 150);
      var w = 150 + rand() * 190;
      var nx = x + gap;
      var isMover = worldIdx >= 1 && s > 2 && rand() < 0.16;
      if (isMover) {
        L.movers.push({ x: nx, y: ny, w: 120, h: 20, baseX: nx, baseY: ny,
                        axis: rand() < 0.5 ? "x" : "y", range: 60 + rand() * 70,
                        speed: 0.7 + rand() * 0.7, phase: rand() * 6.28, dx: 0, dy: 0 });
      } else {
        L.platforms.push({ x: nx, y: ny, w: w, h: 26 });
      }
      var topY = ny;
      // collectibles arc over gap / platform
      if (rand() < 0.8) for (var k = 0; k < 3; k++)
        L.shards.push({ x: x + gap * (k + 1) / 4, y: Math.min(y, ny) - 70 - Math.sin(k / 2 * Math.PI) * 36, taken: false });
      if (rand() < 0.55) L.stars.push({ x: nx + w / 2, y: topY - 64, taken: false });
      // hazards & enemies (never on first segments)
      if (s > 1 && !isMover && rand() < 0.22 + diff * 0.18)
        L.spikes.push({ x: nx + 24 + rand() * Math.max(10, w - 90), y: topY - 16, w: 44, h: 16 });
      if (s > 1 && rand() < 0.34 + diff * 0.25) {
        var kind = rand() < 0.55 ? "walker" : (rand() < 0.6 ? "flyer" : "spiker");
        L.enemies.push(makeEnemy(kind, nx + w / 2, kind === "flyer" ? topY - 110 : topY - 34, nx + 14, nx + w - 14, worldIdx));
      }
      if (rand() < 0.14) L.springs.push({ x: nx + w - 40, y: topY - 18, w: 34, h: 18 });
      if (s > 0 && s % 7 === 0) L.hearts.push({ x: nx + w / 2, y: topY - 46, taken: false });
      if (checkpointsAt.indexOf(s) >= 0)
        L.checkpoints.push({ x: nx + 30, y: topY, hit: false });
      x = nx + (isMover ? 120 : w); y = ny;
    }
    // goal platform
    var gx = x + 90;
    L.platforms.push({ x: gx, y: y, w: 300, h: 140 });
    L.goal = { x: gx + 170, y: y - 84 };
    L.width = gx + 300;
    if (!L.stars.length) L.stars.push({ x: gx + 90, y: y - 70, taken: false });
    return L;
  }

  function makeEnemy(kind, x, y, minX, maxX, worldIdx) {
    return { kind: kind, x: x, y: y, w: 34, h: kind === "flyer" ? 28 : 34,
             vx: 0, vy: 0, dir: 1, minX: minX, maxX: maxX, baseY: y,
             speed: 55 + worldIdx * 14 + (kind === "walker" ? 0 : 25),
             hp: kind === "spiker" ? 2 : 1, alive: true, t: Math.random() * 6 };
  }

  /* Reachability proof: consecutive landing surfaces within jump envelope. */
  function checkCompletable(L) {
    if (L.isBoss) return { ok: true, reason: "boss arena" };
    var surfaces = L.platforms.concat(L.movers.map(function (m) {
      return { x: m.baseX, y: m.baseY, w: m.w, mover: true, range: m.range, axis: m.axis };
    })).sort(function (a, b) { return a.x - b.x; });
    var reach = PHYS.jumpDistance + (L.abilities.doubleJump ? 110 : 0) + (L.abilities.dash ? 130 : 0);
    var riseMax = PHYS.jumpHeight - 18 + (L.abilities.doubleJump ? 120 : 0);
    for (var i = 1; i < surfaces.length; i++) {
      var a = surfaces[i - 1], b = surfaces[i];
      var gap = b.x - (a.x + a.w);
      if (b.mover && b.axis === "x") gap -= b.range;
      if (a.mover && a.axis === "x") gap -= a.range;
      var rise = a.y - b.y;
      if (b.mover && b.axis === "y") rise -= b.range;
      if (gap > reach) return { ok: false, reason: "gap " + Math.round(gap) + " > reach " + Math.round(reach) + " at surface " + i };
      if (rise > riseMax) return { ok: false, reason: "rise " + Math.round(rise) + " > " + Math.round(riseMax) + " at surface " + i };
    }
    return { ok: true, surfaces: surfaces.length };
  }

  function newRun(worldIdx, levelIdx) {
    var L = generateLevel(worldIdx, levelIdx);
    return {
      level: L, time: 0, deaths: 0, shards: 0, stars: 0, score: 0,
      player: { x: L.start.x, y: L.start.y, vx: 0, vy: 0, w: PHYS.playerW, h: PHYS.playerH,
                face: 1, grounded: false, coyote: 0, jumpBuf: 0, jumps: 0,
                dashT: 0, dashCd: 0, hurtT: 0, hp: 3, maxHp: 3, dead: false, stomping: false },
      respawn: { x: L.start.x, y: L.start.y },
      finished: false, bossDefeated: !L.isBoss, events: []
    };
  }

  function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

  function solids(L) { return L.platforms.concat(L.movers); }

  function hurt(run, dmg, knockDir) {
    var p = run.player;
    if (p.hurtT > 0 || p.dead || p.dashT > 0) return;
    p.hp -= dmg; p.hurtT = 1.1; p.vy = -380; p.vx = (knockDir || -p.face) * 260;
    run.events.push({ type: "hurt", hp: p.hp });
    if (p.hp <= 0) kill(run);
  }
  function kill(run) {
    var p = run.player;
    run.deaths++; p.dead = true;
    run.events.push({ type: "death", deaths: run.deaths });
  }
  function respawn(run) {
    var p = run.player;
    p.x = run.respawn.x; p.y = run.respawn.y - p.h; p.vx = 0; p.vy = 0;
    p.hp = p.maxHp; p.dead = false; p.hurtT = 1.0; p.stomping = false;
    run.score = Math.max(0, run.score - 100);
  }

  /* input: {left,right,jump (held),jumpPressed,down,dashPressed} */
  function step(run, input, dt) {
    if (run.finished) return run;
    dt = Math.min(dt, 1 / 30);
    var L = run.level, p = run.player, ab = L.abilities;
    run.time += dt; run.events.length = 0;
    if (p.dead) { respawn(run); return run; }

    // movers
    L.movers.forEach(function (m) {
      var off = Math.sin(run.time * m.speed + m.phase) * m.range;
      var nx = m.baseX + (m.axis === "x" ? off : 0);
      var ny = m.baseY + (m.axis === "y" ? off : 0);
      m.dx = nx - m.x; m.dy = ny - m.y; m.x = nx; m.y = ny;
      if (p.grounded && Math.abs(p.y + p.h - (m.y - m.dy)) < 6 &&
          p.x + p.w > m.x - m.dx && p.x < m.x - m.dx + m.w) { p.x += m.dx; p.y += m.dy; }
    });

    p.coyote -= dt; p.jumpBuf -= dt; p.hurtT -= dt; p.dashCd -= dt;
    if (input.jumpPressed) p.jumpBuf = PHYS.jumpBuffer;

    var dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir) p.face = dir;

    // dash
    if (input.dashPressed && ab.dash && p.dashCd <= 0 && p.dashT <= 0) {
      p.dashT = PHYS.dashTime; p.dashCd = 0.85; p.vy = 0;
      run.events.push({ type: "dash" });
    }
    if (p.dashT > 0) {
      p.dashT -= dt; p.vx = p.face * PHYS.dashSpeed; p.vy = 0;
    } else {
      var accel = p.grounded ? PHYS.accel : PHYS.airAccel;
      if (dir) p.vx = clamp(p.vx + dir * accel * dt, -PHYS.moveSpeed, PHYS.moveSpeed);
      else if (p.grounded) {
        var f = PHYS.friction * dt;
        p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
      }
      // gravity / glide / stomp
      if (input.down && ab.stomp && !p.grounded && !p.stomping) {
        p.stomping = true; p.vy = PHYS.stompVel; p.vx = 0;
        run.events.push({ type: "stomp" });
      }
      p.vy += PHYS.gravity * dt;
      var fallCap = PHYS.maxFall;
      if (ab.glide && input.jump && p.vy > 0 && !p.stomping) fallCap = PHYS.glideFall;
      if (p.vy > fallCap) p.vy = fallCap;
      // variable jump height
      if (!input.jump && p.vy < -320) p.vy = -320;
    }

    // jumping
    if (p.jumpBuf > 0) {
      if (p.grounded || p.coyote > 0) {
        p.vy = -PHYS.jumpVel; p.grounded = false; p.coyote = 0; p.jumpBuf = 0; p.jumps = 1;
        run.events.push({ type: "jump" });
      } else if (ab.doubleJump && p.jumps < 2 && p.dashT <= 0) {
        p.vy = -PHYS.doubleJumpVel; p.jumpBuf = 0; p.jumps = 2; p.stomping = false;
        run.events.push({ type: "doubleJump" });
      }
    }

    // integrate + collide (axis separated)
    var wasGrounded = p.grounded;
    p.x += p.vx * dt;
    solids(L).forEach(function (s) {
      if (overlap(p, s)) { p.x = p.vx > 0 ? s.x - p.w : s.x + s.w; p.vx = 0; }
    });
    p.x = clamp(p.x, -40, L.width);
    var prevBottom = p.y + p.h;
    p.y += p.vy * dt;
    p.grounded = false;
    solids(L).forEach(function (s) {
      if (overlap(p, s)) {
        if (p.vy >= 0 && prevBottom <= s.y + 14) {
          if (p.stomping) { run.events.push({ type: "stompLand", x: p.x, y: s.y }); }
          p.y = s.y - p.h; p.vy = 0; p.grounded = true; p.jumps = 0; p.stomping = false;
        } else if (p.vy < 0) { p.y = s.y + s.h; p.vy = 0; }
      }
    });
    if (p.grounded) p.coyote = PHYS.coyote;
    else if (wasGrounded && p.vy >= 0 && p.jumps === 0) p.jumps = 1; // walked off: one air jump left

    // springs
    L.springs.forEach(function (sp) {
      if (overlap(p, sp) && p.vy >= -60) { p.vy = -1150; p.jumps = 1; run.events.push({ type: "spring" }); }
    });
    // spikes
    L.spikes.forEach(function (sp) { if (overlap(p, sp)) hurt(run, 1, p.x < sp.x ? -1 : 1); });
    // fall out
    if (p.y > L.height + 160) { run.deaths++; run.events.push({ type: "fall", deaths: run.deaths }); p.hp = p.maxHp; p.x = run.respawn.x; p.y = run.respawn.y - p.h; p.vx = 0; p.vy = 0; p.hurtT = 1; }

    // collectibles
    L.shards.forEach(function (s) {
      if (!s.taken && Math.abs(p.x + 13 - s.x) < 30 && Math.abs(p.y + 19 - s.y) < 36) {
        s.taken = true; run.shards++; run.score += 25; run.events.push({ type: "shard", x: s.x, y: s.y });
      }
    });
    L.stars.forEach(function (s) {
      if (!s.taken && Math.abs(p.x + 13 - s.x) < 34 && Math.abs(p.y + 19 - s.y) < 40) {
        s.taken = true; run.stars++; run.score += 250; run.events.push({ type: "star", x: s.x, y: s.y });
      }
    });
    L.hearts.forEach(function (s) {
      if (!s.taken && Math.abs(p.x + 13 - s.x) < 32 && Math.abs(p.y + 19 - s.y) < 38 && p.hp < p.maxHp) {
        s.taken = true; p.hp++; run.events.push({ type: "heart" });
      }
    });
    L.checkpoints.forEach(function (c) {
      if (!c.hit && Math.abs(p.x - c.x) < 44 && Math.abs(p.y + p.h - c.y) < 90) {
        c.hit = true; run.respawn = { x: c.x, y: c.y }; run.events.push({ type: "checkpoint" });
      }
    });

    // enemies
    L.enemies.forEach(function (e) {
      if (!e.alive) return;
      e.t += dt;
      if (e.kind === "flyer") {
        e.x += e.dir * e.speed * dt;
        e.y = e.baseY + Math.sin(e.t * 3) * 26;
        if (e.x < e.minX || e.x > e.maxX) e.dir *= -1;
      } else {
        e.x += e.dir * e.speed * dt;
        if (e.x < e.minX || e.x > e.maxX) e.dir *= -1;
      }
      if (overlap(p, e)) {
        var stompHit = p.vy > 120 && prevBottom <= e.y + 18;
        if (stompHit || p.dashT > 0 || p.stomping) {
          e.hp--;
          if (e.hp <= 0) { e.alive = false; run.score += 100; run.events.push({ type: "enemyDown", x: e.x, y: e.y }); }
          else run.events.push({ type: "enemyHit", x: e.x, y: e.y });
          if (stompHit) { p.vy = input.jump ? -PHYS.jumpVel * 0.95 : -560; p.jumps = 1; }
        } else hurt(run, 1, p.x < e.x ? -1 : 1);
      }
    });

    // boss
    if (L.boss && L.boss.alive) stepBoss(run, dt);
    if (L.boss && !L.boss.alive && !run.bossDefeated) {
      run.bossDefeated = true; run.score += 1000;
      run.events.push({ type: "bossDown" });
    }

    // goal
    if (run.bossDefeated && Math.abs(p.x + 13 - L.goal.x) < 46 && Math.abs(p.y + 19 - L.goal.y) < 90) {
      run.finished = true;
      run.score += Math.max(0, 600 - Math.floor(run.time) * 2) + p.hp * 100;
      run.events.push({ type: "finish", score: run.score });
    }
    return run;
  }

  function stepBoss(run, dt) {
    var b = run.level.boss, p = run.player;
    b.t += dt; b.hurtT -= dt;
    var speed = 95 + run.level.worldIdx * 22;
    if (b.state === "patrol") {
      b.x += b.dir * speed * dt;
      if (b.x < 160) b.dir = 1; if (b.x > run.level.width - 230) b.dir = -1;
      if (b.t > 2.6) { b.state = "charge"; b.t = 0; b.dir = p.x > b.x ? 1 : -1; }
    } else if (b.state === "charge") {
      b.x += b.dir * speed * 3.1 * dt;
      if (b.t > 0.85 || b.x < 90 || b.x > run.level.width - 170) { b.state = "tired"; b.t = 0; }
    } else if (b.state === "tired") {
      if (b.t > 1.6) { b.state = "patrol"; b.t = 0; }
    }
    b.x = clamp(b.x, 80, run.level.width - 160);
    if (overlap(p, b) && b.hurtT <= 0) {
      var stompHit = p.vy > 120 && (p.y + p.h) - p.vy * dt <= b.y + 22;
      if (stompHit || p.dashT > 0 || p.stomping) {
        b.hp--; b.hurtT = 0.9; b.state = "tired"; b.t = 0;
        run.events.push({ type: "bossHit", hp: b.hp });
        if (stompHit) { p.vy = -PHYS.jumpVel * 0.9; p.jumps = 1; }
        if (b.hp <= 0) b.alive = false;
      } else if (b.state !== "tired") hurt(run, 1, p.x < b.x ? -1 : 1);
    }
  }

  function medalFor(run) {
    var totalStars = run.level.stars.length || 1;
    if (run.stars >= Math.ceil(totalStars * 0.7) && run.deaths <= 1) return "gold";
    if (run.stars >= Math.ceil(totalStars * 0.4)) return "silver";
    return "bronze";
  }

  /* ---- save ---- */
  var SAVE_KEY = "starfall-runner-save-v1";
  function defaultSave() {
    return { v: 1, unlocked: 1, completed: {}, best: {}, totalShards: 0, sound: true };
  }
  function sanitizeSave(raw) {
    var s = defaultSave();
    if (!raw || typeof raw !== "object") return s;
    if (Number.isFinite(raw.unlocked)) s.unlocked = clamp(Math.floor(raw.unlocked), 1, TOTAL_LEVELS);
    if (raw.completed && typeof raw.completed === "object") s.completed = raw.completed;
    if (raw.best && typeof raw.best === "object") s.best = raw.best;
    if (Number.isFinite(raw.totalShards)) s.totalShards = Math.max(0, Math.floor(raw.totalShards));
    if (typeof raw.sound === "boolean") s.sound = raw.sound;
    return s;
  }
  function levelIndex(worldIdx, levelIdx) { return worldIdx * LEVELS_PER_WORLD + levelIdx; }
  function recordResult(save, worldIdx, levelIdx, run) {
    var idx = levelIndex(worldIdx, levelIdx), key = worldIdx + "-" + levelIdx;
    var medal = medalFor(run);
    var rank = { bronze: 1, silver: 2, gold: 3 };
    if (!save.completed[key] || rank[medal] > rank[save.completed[key]]) save.completed[key] = medal;
    if (!save.best[key] || run.score > save.best[key]) save.best[key] = run.score;
    save.unlocked = Math.max(save.unlocked, Math.min(TOTAL_LEVELS, idx + 2));
    save.totalShards += run.shards;
    var newAbility = null;
    if (levelIdx === LEVELS_PER_WORLD - 1 && worldIdx + 1 < WORLDS.length)
      newAbility = WORLDS[worldIdx + 1].unlock;
    return { medal: medal, newAbility: newAbility };
  }

  var api = { TILE: TILE, PHYS: PHYS, WORLDS: WORLDS, ABILITIES: ABILITIES,
    LEVELS_PER_WORLD: LEVELS_PER_WORLD, TOTAL_LEVELS: TOTAL_LEVELS,
    generateLevel: generateLevel, checkCompletable: checkCompletable,
    abilitiesForWorld: abilitiesForWorld, newRun: newRun, step: step,
    medalFor: medalFor, SAVE_KEY: SAVE_KEY, defaultSave: defaultSave,
    sanitizeSave: sanitizeSave, recordResult: recordResult, levelIndex: levelIndex };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.StarfallEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
