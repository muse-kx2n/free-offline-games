/* Timber Empire 2.5D Realistic Lab (timber-3d-2 sprite pivot).
   Grok verdict + G gate: Three.js low-poly read toyish. This renderer uses
   generated photorealistic sprites/textures, y-sorted 2.5D, soft shadows,
   parallax backdrop. Engine/save/auto-interact unchanged. No CDN. */
(function () {
  'use strict';
  var E = window.Timber3DEngine;
  var $ = function (id) { return document.getElementById(id); };
  var SAVE_KEY = 'timber-3d-save-v1';
  var state = E.restore(localStorage.getItem(SAVE_KEY) || '');
  window.__saveNow = function () { try { localStorage.setItem(SAVE_KEY, E.serialize(state)); } catch (e) {} };
  setInterval(window.__saveNow, 5000);
  var canvas = document.createElement('canvas');
  canvas.id = 'game-canvas';
  $('gl').appendChild(canvas);
  var ctx = canvas.getContext('2d');
  var W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  }
  addEventListener('resize', resize); resize();

  var IMGS = {};
  var names = ['pine', 'oak', 'cabin', 'sawmill', 'cow', 'lumberjack', 'truck', 'backdrop'];
  var loaded = 0;
  names.forEach(function (n) {
    var im = new Image();
    im.onload = im.onerror = function () { loaded++; };
    im.src = 'sprites/' + n + '.webp';
    IMGS[n] = im;
  });
  var grassImg = new Image(); grassImg.src = 'assets/grass.webp';
  var floorImg = new Image(); floorImg.src = 'assets/ground.webp';
  var grassPat = null, floorPat = null;

  // deterministic scatter
  function mulberry(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
  var rng = mulberry(20270101);
  var tufts = [], flowers = [], rocks = [];
  for (var i = 0; i < 900; i++) tufts.push({ x: (rng() * 2 - 1) * 62, z: (rng() * 2 - 1) * 62, s: .5 + rng(), a: rng() * 6.28 });
  for (var i = 0; i < 260; i++) flowers.push({ x: (rng() * 2 - 1) * 58, z: (rng() * 2 - 1) * 58, c: ['#f2c14e', '#ffffff', '#e87ab0'][i % 3], s: .6 + rng() });
  for (var i = 0; i < 70; i++) { var rx = (rng() * 2 - 1) * 62, rz = (rng() * 2 - 1) * 62;
    if (Math.hypot(rx, rz - 4) < 15) { rx += 28; rz -= 20; }
    rocks.push({ x: rx, z: rz, s: .4 + rng() * 1.1, a: rng() * 6.28 }); }

  // soft shadow sprite
  var shadowC = document.createElement('canvas'); shadowC.width = shadowC.height = 128;
  var sg = shadowC.getContext('2d');
  var grad = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(18,28,16,.52)'); grad.addColorStop(.65, 'rgba(18,28,16,.28)');
  grad.addColorStop(1, 'rgba(18,28,16,0)');
  sg.fillStyle = grad; sg.fillRect(0, 0, 128, 128);

  var camX = state.player.x, camZ = state.player.z;
  var SCALE = 30; // px per metre (CSS px, adjusted by width)
  function sx(x) { return W / 2 + (x - camX) * SCALE; }
  function sy(z) { return H * .56 + (z - camZ) * SCALE * .80; }
  function onScreen(x, z, m) { var px = sx(x), py = sy(z); return px > -m && px < W + m && py > -m && py < H + m; }

  function drawSprite(img, x, z, heightM, flip, alpha, rot) {
    if (!img.complete || !img.naturalWidth) return;
    var h = heightM * SCALE, w = h * img.naturalWidth / img.naturalHeight;
    var px = sx(x), py = sy(z);
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.translate(px, py);
    if (rot) ctx.rotate(rot);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h, w, h);
    ctx.restore();
  }
  function drawShadow(x, z, wM, alpha) {
    var w = wM * SCALE;
    ctx.save(); ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.drawImage(shadowC, sx(x) - w / 2 + w * .14, sy(z) - w * .16, w, w * .34);
    ctx.restore();
  }

  // ---------- input ----------
  var input = { dx: 0, dz: 0 }, keys = {};
  addEventListener('keydown', function (e) { keys[e.key.toLowerCase()] = true; });
  addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  var joy = $('joy'), knob = $('knob'), joyId = null;
  function joyMove(e) { var r = joy.getBoundingClientRect();
    var dx = (e.clientX - r.left - r.width / 2) / (r.width / 2);
    var dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    var m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    input.dx = dx; input.dz = dy;
    knob.style.transform = 'translate(' + dx * 34 + 'px,' + dy * 34 + 'px)'; }
  joy.addEventListener('pointerdown', function (e) { joyId = e.pointerId; joy.setPointerCapture(joyId); audio(); joyMove(e); });
  joy.addEventListener('pointermove', function (e) { if (e.pointerId === joyId) joyMove(e); });
  function joyEnd(e) { if (e.pointerId === joyId) { joyId = null; input.dx = input.dz = 0; knob.style.transform = ''; } }
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);

  // ---------- sound / haptics / HUD ----------
  var AC = null;
  function audio() { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume(); } catch (e) {} return AC; }
  function thock(freq, dur, gain) { try { var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(freq, ac.currentTime);
    o.frequency.exponentialRampToValueAtTime(freq * .45, ac.currentTime + dur);
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + dur);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur); } catch (e) {} }
  function buzz(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 2300); }
  function hud() { var p = state.player;
    $('coins').textContent = '🪙 ' + p.coins;
    $('pack').textContent = '🎒 ' + p.pack + '/' + E.PACK_CAP + (p.milk ? ' · 🥛' + p.milk : '');
    $('quest').textContent = state.quest < E.QUESTS.length ? '⭐ ' + E.QUESTS[state.quest].text : '🏆 Forest tycoon!';
  }
  hud();
  var particles = [], submitted = false, shake = 0;
  function burst(x, z, n, col) {
    for (var i = 0; i < n; i++) particles.push({
      x: x, z: z, h: 1 + Math.random() * 2, vx: (Math.random() - .5) * 3.4,
      vz: (Math.random() - .5) * 2, vh: 1.5 + Math.random() * 2.6,
      life: .55 + Math.random() * .6, col: col || '#d8b078', s: 2 + Math.random() * 3.4 });
  }
  function onEvents(evs) {
    evs.forEach(function (ev) {
      if (ev.type === 'chop') { burst(ev.x, ev.z, 13); thock(145, .12, .18); buzz(12); shake = Math.max(shake, 2.2); }
      if (ev.type === 'felled') { burst(ev.x, ev.z, 42, '#9db86a'); thock(78, .42, .3); buzz([25, 40, 25]);
        if (ev.logs) toast('🌲 +' + ev.logs + ' logs auto-collected'); }
      if (ev.type === 'milk') { thock(620, .18, .12); buzz(18); toast('🥛 Fresh milk collected'); }
      if (ev.type === 'sell') { thock(880, .25, .16); setTimeout(function () { thock(1320, .3, .14); }, 110); buzz(30);
        toast('💰 Sold ' + ev.logs + ' logs' + (ev.milk ? ' + milk' : '') + ' for ' + ev.gain + ' coins');
        window.__saveNow();
        if (!submitted && window.ArcadePassport) { submitted = true;
          ArcadePassport.submitResult({ game: 'timber-3d', score: state.player.coins,
            medal: state.player.coins >= 300 ? 'gold' : 'bronze', completed: true }); } }
      if (ev.type === 'truckSell') toast('🚚 Truck sold planks +' + ev.gain + ' coins');
      if (ev.type === 'quest') { toast('⭐ Quest complete +40 coins'); thock(1046, .35, .16); }
    });
    if (evs.length) hud();
  }

  // ---------- scene drawing ----------
  function drawGround(now) {
    if (!grassPat && grassImg.complete && grassImg.naturalWidth) {
      grassPat = ctx.createPattern(grassImg, 'repeat');
      floorPat = ctx.createPattern(floorImg, 'repeat');
    }
    ctx.fillStyle = '#5d7a3e'; ctx.fillRect(0, 0, W, H);
    if (grassPat) {
      ctx.save();
      var tile = 7 * SCALE; // 7m per texture tile
      var m = new DOMMatrix().scale(tile / 512).translate(
        (-camX * SCALE) % tile, (-camZ * SCALE * .8) % tile);
      grassPat.setTransform(m);
      ctx.fillStyle = grassPat; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // forest-floor patches under tree belt + yard
    if (floorPat) {
      ctx.save();
      var tile2 = 6 * SCALE;
      floorPat.setTransform(new DOMMatrix().scale(tile2 / 512).translate(
        (-camX * SCALE) % tile2, (-camZ * SCALE * .8) % tile2));
      ctx.fillStyle = floorPat;
      ctx.globalAlpha = .78;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(sx(0), sy(1), 11.5 * SCALE, 8.6 * SCALE * .8, 0, 0, 7); ctx.clip();
      ctx.fillRect(sx(0) - 12 * SCALE, sy(1) - 8 * SCALE, 24 * SCALE, 16 * SCALE);
      ctx.restore();
      var yg = ctx.createRadialGradient(sx(0), sy(1), 6 * SCALE, sx(0), sy(1), 12 * SCALE);
      yg.addColorStop(0, 'rgba(93,122,62,0)'); yg.addColorStop(1, 'rgba(93,122,62,.55)');
      ctx.fillStyle = yg;
      ctx.beginPath(); ctx.ellipse(sx(0), sy(1), 12 * SCALE, 9 * SCALE * .8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = floorPat;
      ctx.globalAlpha = .55;
      state.trees.forEach(function (t) {
        if (!onScreen(t.x, t.z, 90)) return;
        ctx.beginPath(); ctx.ellipse(sx(t.x), sy(t.z), 2.5 * SCALE * t.scale, 1.7 * SCALE * t.scale, 0, 0, 7); ctx.fill();
      });
      ctx.restore();
    }
    // dirt path cabin -> south + truck road
    ctx.save();
    ctx.strokeStyle = floorPat || 'rgba(138,107,72,.78)'; ctx.globalAlpha = .88; ctx.lineCap = 'round';
    ctx.lineWidth = 2.5 * SCALE;
    ctx.beginPath();
    for (var z = 3; z <= 56; z += 4) {
      var px = sx(Math.sin(z * .06) * 2.2), py = sy(z);
      if (z === 3) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
    ctx.strokeStyle = floorPat || 'rgba(122,94,62,.85)'; ctx.globalAlpha = .92; ctx.lineWidth = 3.8 * SCALE;
    ctx.beginPath(); ctx.moveTo(sx(9), sy(-4)); ctx.lineTo(sx(9), sy(58)); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(90,68,44,.5)'; ctx.lineWidth = .5 * SCALE;
    [-1.1, 1.1].forEach(function (off) {
      ctx.beginPath(); ctx.moveTo(sx(9 + off), sy(-4)); ctx.lineTo(sx(9 + off), sy(58)); ctx.stroke();
    });
    ctx.restore();
    // pond
    (function () {
      var px = sx(26), py = sy(22), rx = 7.6 * SCALE, ry = rx * .8;
      var g = ctx.createRadialGradient(px - rx * .3, py - ry * .4, rx * .1, px, py, rx);
      g.addColorStop(0, '#9fd0e4'); g.addColorStop(.55, '#4d8aa8'); g.addColorStop(1, '#2c5a72');
      ctx.fillStyle = '#a8895e';
      ctx.beginPath(); ctx.ellipse(px, py, rx * 1.09, ry * 1.09, 0, 0, 7); ctx.fill();
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1.6;
      for (var i = 0; i < 4; i++) {
        var rr = ((now / 2400 + i / 4) % 1);
        ctx.globalAlpha = (1 - rr) * .55;
        ctx.beginPath(); ctx.ellipse(px, py, rx * rr, ry * rr, 0, 0, 7); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    })();
    // tufts / flowers / rocks (ground layer)
    ctx.lineCap = 'round';
    tufts.forEach(function (t) {
      if (!onScreen(t.x, t.z, 30)) return;
      var px = sx(t.x), py = sy(t.z), s = t.s * SCALE * .028;
      ctx.strokeStyle = 'rgba(46,92,36,.85)'; ctx.lineWidth = 1.7;
      for (var k = -2; k <= 2; k++) {
        ctx.beginPath(); ctx.moveTo(px + k * 2.4 * s, py);
        ctx.quadraticCurveTo(px + k * 3.4 * s, py - 7 * s, px + k * 4.6 * s + Math.sin(now / 700 + t.a) * 1.6, py - 11 * s);
        ctx.stroke();
      }
    });
    flowers.forEach(function (f) {
      if (!onScreen(f.x, f.z, 20)) return;
      ctx.fillStyle = f.c;
      ctx.beginPath(); ctx.arc(sx(f.x), sy(f.z) - 4, 2.3 * f.s, 0, 7); ctx.fill();
    });
    rocks.forEach(function (r) {
      if (!onScreen(r.x, r.z, 60)) return;
      var px = sx(r.x), py = sy(r.z), w = r.s * SCALE * .8;
      drawShadow(r.x, r.z, r.s * 1.5, .7);
      var g = ctx.createLinearGradient(px, py - w * .7, px, py);
      g.addColorStop(0, '#a9a49a'); g.addColorStop(1, '#6e6a62');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(px, py - w * .3, w * .62, w * .42, r.a * .1, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath(); ctx.ellipse(px - w * .18, py - w * .52, w * .3, w * .15, -.4, 0, 7); ctx.fill();
    });
  }
  function drawFence() {
    var x0 = -25, x1 = -6, z0 = 9, z1 = 29;
    var segs = [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]];
    ctx.lineCap = 'round';
    segs.forEach(function (s) {
      [.55, 1.02].forEach(function (hgt) {
        ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = Math.max(2.4, SCALE * .11);
        ctx.beginPath();
        ctx.moveTo(sx(s[0]), sy(s[1]) - hgt * SCALE);
        ctx.lineTo(sx(s[2]), sy(s[3]) - hgt * SCALE);
        ctx.stroke();
      });
      var len = Math.hypot(s[2] - s[0], s[3] - s[1]), n = Math.round(len / 2.6);
      for (var i = 0; i <= n; i++) {
        var x = s[0] + (s[2] - s[0]) * i / n, z = s[1] + (s[3] - s[1]) * i / n;
        if (!onScreen(x, z, 40)) continue;
        ctx.strokeStyle = '#5d4226'; ctx.lineWidth = Math.max(3.4, SCALE * .17);
        ctx.beginPath(); ctx.moveTo(sx(x), sy(z)); ctx.lineTo(sx(x), sy(z) - 1.32 * SCALE); ctx.stroke();
      }
    });
  }
  var backdropCache = null, backdropW = 0;
  function drawBackdrop() {
    var img = IMGS.backdrop;
    if (!img.complete || !img.naturalWidth) return;
    var bh = Math.round(H * .47);
    if (!backdropCache || backdropW !== W) {
      backdropW = W;
      backdropCache = document.createElement('canvas');
      backdropCache.width = W; backdropCache.height = bh;
      var g = backdropCache.getContext('2d');
      var bw = bh * img.naturalWidth / img.naturalHeight;
      for (var x = -bw; x < W + bw; x += bw) g.drawImage(img, x, -bh * .22, bw, bh);
      g.globalCompositeOperation = 'destination-in';
      var mask = g.createLinearGradient(0, 0, 0, bh);
      mask.addColorStop(0, 'rgba(0,0,0,.92)');
      mask.addColorStop(.52, 'rgba(0,0,0,.88)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = mask; g.fillRect(0, 0, W, bh);
    }
    var off = (-camX * SCALE * .12) % W;
    ctx.drawImage(backdropCache, off - W, 0);
    ctx.drawImage(backdropCache, off, 0);
    ctx.drawImage(backdropCache, off + W, 0);
  }
  var walkPhase = 0, last = performance.now();
  var fpsAcc = 0, fpsN = 0, fpsT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(.05, (now - last) / 1000); last = now;
    fpsAcc += dt; fpsN++; fpsT += dt;
    if (fpsT > 2.5) { $('fps').textContent = Math.round(fpsN / fpsAcc) + ' fps'; fpsAcc = fpsN = fpsT = 0; }
    SCALE = clampScale();
    var inp = { dx: input.dx, dz: input.dz };
    if (keys.w || keys.arrowup) inp.dz -= 1; if (keys.s || keys.arrowdown) inp.dz += 1;
    if (keys.a || keys.arrowleft) inp.dx -= 1; if (keys.d || keys.arrowright) inp.dx += 1;
    onEvents(E.step(state, inp, dt));
    var p = state.player, moving = Math.hypot(inp.dx, inp.dz) > .05;
    if (moving) walkPhase += dt * 10;
    camX += (p.x - camX) * (1 - Math.pow(.0015, dt));
    camZ += (p.z - camZ) * (1 - Math.pow(.0015, dt));
    shake = Math.max(0, shake - dt * 14);

    ctx.setTransform(DPR, 0, 0, DPR, (Math.random() - .5) * shake, (Math.random() - .5) * shake);
    drawGround(now);
    drawBackdrop();

    // y-sorted entities
    var ents = [];
    state.trees.forEach(function (t, i) { ents.push({ z: t.z, kind: 'tree', t: t, i: i }); });
    ents.push({ z: 2.8, kind: 'cabin' });
    ents.push({ z: -1.2, kind: 'sawmill' });
    state.cows.forEach(function (c, i) { ents.push({ z: c.z, kind: 'cow', c: c, i: i }); });
    state.workers.forEach(function (w, i) { ents.push({ z: w.z, kind: 'worker', w: w, i: i }); });
    ents.push({ z: state.truck.z, kind: 'truck' });
    ents.push({ z: p.z, kind: 'player' });
    ents.sort(function (a, b) { return a.z - b.z; });

    var nearTree = state.trees.some(function (t) {
      return t.state === 'up' && Math.hypot(t.x - p.x, t.z - p.z) < 3.2; });
    ents.forEach(function (e) {
      if (e.kind === 'tree') {
        var t = e.t;
        if (!onScreen(t.x, t.z, 340)) return;
        var oak = e.i % 5 === 3;
        var img = oak ? IMGS.oak : IMGS.pine;
        var hgt = (oak ? 9.2 : 11.5) * t.scale;
        drawShadow(t.x, t.z, hgt * .52, t.state === 'stump' ? .5 : 1);
        if (t.state === 'stump') {
          // stump: bottom crop of trunk
          if (img.complete && img.naturalWidth) {
            var sh = img.naturalHeight * .13, dh = .95 * SCALE, dw = dh * 1.5;
            ctx.drawImage(img, img.naturalWidth * .36, img.naturalHeight - sh,
              img.naturalWidth * .28, sh, sx(t.x) - dw / 2, sy(t.z) - dh, dw, dh);
          }
        } else {
          var sway = Math.sin(now / 1600 + e.i * 1.7) * .006;
          var fallRot = t.state === 'falling' ? Math.min(1, t.fall) ** 2 * 1.45 : 0;
          var alpha = t.state === 'falling' && t.fall > .8 ? 1 - (t.fall - .8) * 3 : 1;
          if (Math.abs(t.x - p.x) < 3.1 && t.z - p.z > -3 && t.z - p.z < 14.5) alpha = Math.min(alpha, .34);
          if (sy(t.z) < H * .20) alpha = Math.min(alpha, Math.max(.12, sy(t.z) / (H * .20)));
          drawSprite(img, t.x, t.z, hgt, e.i % 2 === 0, Math.max(0, alpha), sway + fallRot);
        }
      } else if (e.kind === 'cabin') {
        drawShadow(0, 2.8, 14.5, .95);
        drawSprite(IMGS.cabin, 0, 3.4, 8.6, false);
        // chimney smoke
        for (var i = 0; i < 7; i++) {
          var tt = (now / 7000 + i / 7) % 1;
          ctx.save();
          ctx.globalAlpha = .20 * (1 - tt);
          ctx.fillStyle = '#f4f1ea';
          ctx.beginPath();
          ctx.arc(sx(3.1) + tt * 46, sy(3.4) - 8.1 * SCALE - tt * 74, 7 + tt * 20, 0, 7);
          ctx.fill(); ctx.restore();
        }
      } else if (e.kind === 'sawmill') {
        drawShadow(-9.5, -1.2, 13, .9);
        drawSprite(IMGS.sawmill, -9.5, -.6, 7.4, false);
      } else if (e.kind === 'cow') {
        var c = e.c;
        if (!onScreen(c.x, c.z, 220)) return;
        drawShadow(c.x, c.z, 3.1, .9);
        var flip = Math.sin(c.dir) < 0;
        var grazeBob = c.graze <= 1.2 ? Math.sin(now / 480 + e.i) * .05 : 0;
        drawSprite(IMGS.cow, c.x, c.z + grazeBob, 1.92, flip);
        if (c.milk >= 1) {
          ctx.font = '700 ' + Math.round(SCALE * .62) + 'px system-ui';
          ctx.textAlign = 'center';
          ctx.fillText('🥛', sx(c.x), sy(c.z) - 2.45 * SCALE + Math.sin(now / 300 + e.i) * 3);
        }
      } else if (e.kind === 'worker') {
        var w = e.w;
        if (!onScreen(w.x, w.z, 160)) return;
        drawShadow(w.x, w.z, 1.15, .9);
        var wob = w.state !== 'chop' ? Math.abs(Math.sin(now / 115 + e.i * 2)) * .07 : 0;
        var chopRot = w.state === 'chop' ? Math.sin(now / 92 + e.i) * .13 : Math.sin(now / 115 + e.i * 2) * .03;
        ctx.save();
        try { ctx.filter = ['saturate(.82) brightness(.94)', 'sepia(.28) brightness(.97)', 'saturate(1.08)'][e.i % 3]; } catch (err) {}
        drawSprite(IMGS.lumberjack, w.x, w.z - wob, 2.38, Math.sin(w.dir) < 0, 1, chopRot);
        ctx.restore();
      } else if (e.kind === 'truck') {
        var tr = state.truck;
        drawShadow(tr.x, tr.z, 7.6, .92);
        drawSprite(IMGS.truck, tr.x, tr.z, 3.1, tr.dir > 1.5);
      } else if (e.kind === 'player') {
        drawShadow(p.x, p.z, 1.25, .95);
        var bob = moving ? Math.abs(Math.sin(walkPhase)) * .09 : Math.sin(now / 900) * .015;
        var rot = nearTree && p.pack < E.PACK_CAP
          ? Math.sin(now / 92) * .14
          : (moving ? Math.sin(walkPhase) * .035 : 0);
        drawSprite(IMGS.lumberjack, p.x, p.z - bob, 2.45, Math.sin(p.dir) < 0, 1, rot);
      }
    });
    drawFence();
    // particles
    particles = particles.filter(function (pt) { return pt.life > 0; });
    particles.forEach(function (pt) {
      pt.life -= dt; pt.x += pt.vx * dt; pt.z += pt.vz * dt;
      pt.h += pt.vh * dt; pt.vh -= 7 * dt; if (pt.h < 0) pt.h = 0;
      ctx.globalAlpha = Math.min(1, pt.life * 2);
      ctx.fillStyle = pt.col;
      ctx.beginPath(); ctx.arc(sx(pt.x), sy(pt.z) - pt.h * SCALE, pt.s, 0, 7); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // golden-hour grade
    var grade = ctx.createLinearGradient(0, 0, 0, H);
    grade.addColorStop(0, 'rgba(255,190,110,.10)');
    grade.addColorStop(.55, 'rgba(255,170,90,0)');
    grade.addColorStop(1, 'rgba(38,52,34,.16)');
    ctx.fillStyle = grade; ctx.fillRect(0, 0, W, H);
    if (!window.__gameBootOk && loaded >= names.length) {
      window.__gameBootOk = true;
      window.__timber3d = { state: state, info: function () { return { sprites: names.length, renderer: 'canvas2.5d' }; },
        teleport: function (x, z) { state.player.x = x; state.player.z = z; camX = x; camZ = z; } };
    }
  }
  function clampScale() { return Math.max(16.5, Math.min(25, W / 21)); }
  addEventListener('pagehide', window.__saveNow);
  document.addEventListener('visibilitychange', function () { if (document.hidden) window.__saveNow(); });
  requestAnimationFrame(frame);
})();
