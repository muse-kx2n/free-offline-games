/* MidnightArt — shared realistic-look rendering layer (art1)
   Procedural textures, dynamic light, cinematic grade, weather/ambient
   particles, parallax foreground and detailed vector sprites.
   Zero assets, mobile-capped: overlay <=30fps, DPR<=1.25, particles<=70,
   pauses when hidden, honours prefers-reduced-motion. */
(function () {
  'use strict';
  var VERSION = 'art1';
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function el(tag) { return document.createElement(tag); }

  /* ---------- procedural texture tiles (transparent detail layers) ---------- */
  var tileCache = {};
  function tile(kind) {
    if (tileCache[kind]) return tileCache[kind];
    var c = el('canvas'); c.width = c.height = 256;
    var x = c.getContext('2d'), r = rng(kind.length * 7919 + kind.charCodeAt(0) * 131);
    var i, px, py;
    if (kind === 'grass') {
      for (i = 0; i < 2600; i++) { px = r() * 256; py = r() * 256;
        x.strokeStyle = 'rgba(' + (30 + r() * 60 | 0) + ',' + (90 + r() * 90 | 0) + ',' + (30 + r() * 40 | 0) + ',' + (0.25 + r() * 0.5) + ')';
        x.lineWidth = 1.4; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + (r() * 6 - 3), py - 5 - r() * 7, px + (r() * 10 - 5), py - 9 - r() * 9); x.stroke(); }
      for (i = 0; i < 90; i++) { x.fillStyle = 'rgba(255,240,180,' + (0.12 + r() * 0.3) + ')';
        x.beginPath(); x.arc(r() * 256, r() * 256, 1 + r() * 2, 0, 7); x.fill(); }
      for (i = 0; i < 26; i++) { x.fillStyle = 'rgba(20,40,18,' + (0.10 + r() * 0.16) + ')';
        x.beginPath(); x.ellipse(r() * 256, r() * 256, 14 + r() * 34, 7 + r() * 15, r() * 3, 0, 7); x.fill(); }
    } else if (kind === 'stone') {
      for (i = 0; i < 46; i++) { px = r() * 256; py = r() * 256; var w = 26 + r() * 58, h = 18 + r() * 40, g = 52 + r() * 46 | 0;
        x.fillStyle = 'rgba(' + g + ',' + (g + 4) + ',' + (g + 14) + ',' + (0.20 + r() * 0.26) + ')';
        x.beginPath(); x.moveTo(px, py);
        for (var k = 0; k < 6; k++) x.lineTo(px + Math.cos(k / 6 * 6.28) * w / 2 * (0.7 + r() * 0.5), py + Math.sin(k / 6 * 6.28) * h / 2 * (0.7 + r() * 0.5));
        x.closePath(); x.fill();
        x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 1.6; x.stroke();
        x.strokeStyle = 'rgba(255,255,255,.10)'; x.beginPath(); x.moveTo(px - w / 3, py - h / 4); x.lineTo(px + w / 4, py - h / 3); x.stroke(); }
      for (i = 0; i < 1500; i++) { x.fillStyle = 'rgba(' + (r() > .5 ? '255,255,255' : '0,0,0') + ',' + (0.05 + r() * 0.14) + ')';
        x.fillRect(r() * 256, r() * 256, 1.6, 1.6); }
    } else if (kind === 'wood') {
      for (var p = 0; p < 4; p++) { var y0 = p * 64;
        x.fillStyle = 'rgba(' + (96 + r() * 34 | 0) + ',' + (62 + r() * 22 | 0) + ',' + (34 + r() * 14 | 0) + ',.34)'; x.fillRect(0, y0, 256, 64);
        for (i = 0; i < 26; i++) { x.strokeStyle = 'rgba(46,28,14,' + (0.14 + r() * 0.3) + ')'; x.lineWidth = 1 + r() * 1.6;
          x.beginPath(); var gy = y0 + 4 + r() * 56; x.moveTo(0, gy);
          x.bezierCurveTo(70, gy + r() * 6 - 3, 180, gy + r() * 6 - 3, 256, gy + r() * 4 - 2); x.stroke(); }
        for (i = 0; i < 3; i++) { px = r() * 256; py = y0 + 10 + r() * 44;
          x.strokeStyle = 'rgba(40,24,10,.5)'; x.beginPath(); x.ellipse(px, py, 5 + r() * 5, 3 + r() * 3, 0, 0, 7); x.stroke(); }
        x.fillStyle = 'rgba(0,0,0,.42)'; x.fillRect(0, y0, 256, 2.4);
        x.fillStyle = 'rgba(255,230,190,.13)'; x.fillRect(0, y0 + 2.4, 256, 2); }
    } else if (kind === 'water') {
      for (i = 0; i < 130; i++) { px = r() * 256; py = r() * 256; var len = 14 + r() * 52;
        x.strokeStyle = 'rgba(190,230,255,' + (0.10 + r() * 0.30) + ')'; x.lineWidth = 1.4 + r() * 1.8;
        x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + len / 2, py - 3 - r() * 4, px + len, py); x.stroke(); }
      for (i = 0; i < 40; i++) { x.fillStyle = 'rgba(8,40,70,' + (0.10 + r() * 0.18) + ')';
        x.beginPath(); x.ellipse(r() * 256, r() * 256, 18 + r() * 40, 5 + r() * 9, 0, 0, 7); x.fill(); }
    } else if (kind === 'concrete') {
      for (i = 0; i < 3200; i++) { var v = 90 + r() * 110 | 0;
        x.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 8) + ',' + (0.06 + r() * 0.16) + ')';
        x.fillRect(r() * 256, r() * 256, 1.8, 1.8); }
      for (i = 0; i < 18; i++) { x.fillStyle = 'rgba(10,12,20,' + (0.08 + r() * 0.15) + ')';
        x.beginPath(); x.ellipse(r() * 256, r() * 256, 16 + r() * 46, 8 + r() * 20, r() * 3, 0, 7); x.fill(); }
      x.strokeStyle = 'rgba(0,0,0,.30)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(0, 128); x.lineTo(256, 128); x.moveTo(128, 0); x.lineTo(128, 256); x.stroke();
      x.strokeStyle = 'rgba(255,255,255,.07)'; x.beginPath(); x.moveTo(0, 130); x.lineTo(256, 130); x.stroke();
    } else if (kind === 'felt') {
      for (i = 0; i < 5200; i++) { x.fillStyle = 'rgba(' + (r() > .5 ? '220,255,225' : '0,30,12') + ',' + (0.04 + r() * 0.10) + ')';
        x.fillRect(r() * 256, r() * 256, 1.5, 1.5); }
      for (i = 0; i < 22; i++) { x.fillStyle = 'rgba(0,0,0,' + (0.05 + r() * 0.09) + ')';
        x.beginPath(); x.ellipse(r() * 256, r() * 256, 20 + r() * 50, 10 + r() * 24, r() * 3, 0, 7); x.fill(); }
    } else if (kind === 'soil') {
      for (i = 0; i < 900; i++) { px = r() * 256; py = r() * 256;
        x.fillStyle = 'rgba(' + (60 + r() * 60 | 0) + ',' + (38 + r() * 36 | 0) + ',20,' + (0.2 + r() * 0.4) + ')';
        x.beginPath(); x.ellipse(px, py, 2 + r() * 6, 1.4 + r() * 3.4, r() * 3, 0, 7); x.fill(); }
    } else if (kind === 'metal') {
      for (i = 0; i < 170; i++) { py = r() * 256; x.strokeStyle = 'rgba(' + (r() > .5 ? '235,245,255' : '20,26,36') + ',' + (0.05 + r() * 0.16) + ')';
        x.lineWidth = 1; x.beginPath(); x.moveTo(0, py); x.lineTo(256, py + r() * 4 - 2); x.stroke(); }
      for (i = 0; i < 14; i++) { x.fillStyle = 'rgba(150,84,40,' + (0.08 + r() * 0.16) + ')';
        x.beginPath(); x.ellipse(r() * 256, r() * 256, 6 + r() * 20, 3 + r() * 8, 0, 0, 7); x.fill(); }
    }
    tileCache[kind] = c; return c;
  }
  var patterns = {};
  function pattern(ctx, kind) {
    var key = kind; if (!patterns[key]) patterns[key] = ctx.createPattern(tile(kind), 'repeat');
    return patterns[key];
  }
  function texture(ctx, kind, x, y, w, h, alpha) {
    ctx.save(); ctx.globalAlpha = alpha == null ? 0.5 : alpha;
    ctx.translate(x, y); ctx.fillStyle = pattern(ctx, kind); ctx.fillRect(0, 0, w, h); ctx.restore();
  }

  /* ---------- light / grade helpers ---------- */
  function shadow(ctx, x, y, rx, ry, a) {
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,' + (a || 0.3) + ')';
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); ctx.restore();
  }
  function lightPool(ctx, x, y, rad, colour, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, colour.replace('A', String(a))); g.addColorStop(1, colour.replace('A', '0'));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); ctx.restore();
  }
  function grade(ctx, w, h, warm) {
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,' + (warm ? '196,120' : '210,225') + ',.10)');
    g.addColorStop(0.45, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(4,8,24,.20)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    var v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,10,.34)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
  }

  /* ---------- detailed sprites (replace emoji/flat shapes) ---------- */
  function rr(ctx, x, y, w, h, rad) { ctx.beginPath(); ctx.roundRect(x, y, w, h, rad); }
  function tree(ctx, x, y, s, tone, t) {
    s = s || 1; var sway = Math.sin((t || 0) / 1400 + x * 0.01) * 2 * s;
    shadow(ctx, x + 8 * s, y + 4 * s, 26 * s, 8 * s, 0.32);
    ctx.save(); ctx.translate(x, y);
    var tg = ctx.createLinearGradient(-6 * s, 0, 6 * s, 0);
    tg.addColorStop(0, '#3d2817'); tg.addColorStop(0.5, '#6d4a2a'); tg.addColorStop(1, '#2e1d10');
    ctx.fillStyle = tg; ctx.beginPath();
    ctx.moveTo(-6 * s, 0); ctx.quadraticCurveTo(-3 * s, -30 * s, -2 * s, -46 * s);
    ctx.lineTo(3 * s, -46 * s); ctx.quadraticCurveTo(5 * s, -24 * s, 7 * s, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,18,8,.55)'; ctx.lineWidth = 1.4 * s;
    for (var i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo((-4 + i * 3) * s, -4 * s); ctx.quadraticCurveTo((-3 + i * 3) * s, -24 * s, (-1 + i * 2) * s, -42 * s); ctx.stroke(); }
    var cols = tone === 'autumn' ? ['#7a3d16', '#a85a20', '#d98a34'] : tone === 'frost' ? ['#2c5a6b', '#3d7d94', '#bfe8f5'] : ['#173d22', '#256b38', '#3f9a52'];
    var r = rng((x * 31 + y * 17) | 0);
    for (var L = 0; L < 3; L++) {
      var cy = (-58 - L * 24) * s, rad = (36 - L * 8) * s;
      for (var b = 0; b < 7; b++) {
        var bx = sway + (r() * 2 - 1) * rad * 0.72, by = cy + (r() * 2 - 1) * rad * 0.42, br = rad * (0.42 + r() * 0.3);
        var cg = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
        cg.addColorStop(0, cols[2]); cg.addColorStop(0.55, cols[1]); cg.addColorStop(1, cols[0]);
        ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(bx, by, br, 0, 7); ctx.fill();
      }
    }
    ctx.fillStyle = 'rgba(255,246,200,.20)';
    ctx.beginPath(); ctx.ellipse(sway - 12 * s, -92 * s, 16 * s, 9 * s, -0.5, 0, 7); ctx.fill();
    ctx.restore();
  }
  function rock(ctx, x, y, s, seed) {
    s = s || 1; shadow(ctx, x + 5 * s, y + 3 * s, 20 * s, 6 * s, 0.3);
    var r = rng(seed || ((x * 13 + y * 7) | 0));
    ctx.save(); ctx.translate(x, y);
    var pts = []; for (var i = 0; i < 7; i++) pts.push([Math.cos(i / 7 * 6.28) * (16 + r() * 9) * s, Math.sin(i / 7 * 6.28) * (11 + r() * 6) * s - 8 * s]);
    var g = ctx.createLinearGradient(0, -24 * s, 0, 6 * s);
    g.addColorStop(0, '#9aa4ae'); g.addColorStop(0.5, '#626c76'); g.addColorStop(1, '#343b44');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); }); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.moveTo(-12 * s, -16 * s); ctx.lineTo(2 * s, -22 * s); ctx.lineTo(13 * s, -13 * s); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.moveTo(-4 * s, -20 * s); ctx.lineTo(1 * s, -8 * s); ctx.lineTo(-6 * s, 0); ctx.stroke();
    ctx.restore();
  }
  function person(ctx, x, y, s, opts) {
    opts = opts || {}; s = s || 1;
    var t = opts.t || 0, moving = opts.moving, bob = moving ? Math.abs(Math.sin(t / 95)) * 3.4 * s : Math.sin(t / 620 + x) * 1.1 * s;
    shadow(ctx, x + 4 * s, y + 3 * s, 15 * s, 5.5 * s, 0.34);
    ctx.save(); ctx.translate(x, y - bob); ctx.scale((opts.face || 1) * s, s);
    var lp = moving ? Math.sin(t / 95) * 8 : 0;
    ctx.lineCap = 'round';
    ctx.strokeStyle = opts.legs || '#33415e'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(lp, 0); ctx.moveTo(0, -17); ctx.lineTo(-lp, 0); ctx.stroke();
    ctx.fillStyle = '#241a12';
    ctx.beginPath(); ctx.ellipse(lp + 2, 1, 5.5, 2.6, 0, 0, 7); ctx.ellipse(-lp + 2, 1, 5.5, 2.6, 0, 0, 7); ctx.fill();
    var bg = ctx.createLinearGradient(-11, -44, 11, -14);
    bg.addColorStop(0, opts.body || '#b8432f'); bg.addColorStop(1, opts.bodyDark || '#6e2418');
    ctx.fillStyle = bg; rr(ctx, -11, -44, 22, 29, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.20)'; ctx.fillRect(-11, -44, 7, 29);
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(-11, -21, 22, 4);
    var arm = moving ? Math.sin(t / 95) * 0.55 : 0.22;
    ctx.strokeStyle = opts.body || '#b8432f'; ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(8, -38); ctx.lineTo(8 + Math.sin(arm) * 11, -38 + Math.cos(arm) * 13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-8, -38); ctx.lineTo(-8 - Math.sin(arm) * 10, -38 + Math.cos(arm) * 12); ctx.stroke();
    ctx.fillStyle = opts.skin || '#eebd8f';
    ctx.beginPath(); ctx.arc(8 + Math.sin(arm) * 11, -38 + Math.cos(arm) * 14, 3.6, 0, 7); ctx.fill();
    var hg = ctx.createRadialGradient(-3, -58, 2, 0, -53, 12);
    hg.addColorStop(0, '#f7d3a6'); hg.addColorStop(1, opts.skin || '#dfa96f');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(1, -53, 10.5, 0, 7); ctx.fill();
    ctx.fillStyle = opts.hair || '#4a3220';
    ctx.beginPath(); ctx.arc(0, -57, 10.5, Math.PI * 1.02, Math.PI * 1.98); ctx.quadraticCurveTo(0, -66, -10, -57); ctx.fill();
    if (opts.hat) { ctx.fillStyle = opts.hat;
      ctx.beginPath(); ctx.ellipse(1, -60, 15, 4.6, 0, 0, 7); ctx.fill();
      rr(ctx, -8, -73, 18, 14, 6); ctx.fill();
      ctx.fillStyle = 'rgba(255,215,94,.85)'; ctx.fillRect(-8, -63, 18, 3); }
    ctx.fillStyle = '#26201c'; ctx.beginPath(); ctx.arc(5.5, -52, 1.5, 0, 7); ctx.fill();
    ctx.restore();
  }
  function animal(ctx, x, y, s, kind, t) {
    s = s || 1; t = t || 0;
    shadow(ctx, x + 5 * s, y + 3 * s, (kind === 'chicken' ? 10 : 24) * s, 6 * s, 0.3);
    ctx.save(); ctx.translate(x, y + Math.sin(t / 700 + x) * 1.2 * s); ctx.scale(s, s);
    if (kind === 'chicken') {
      ctx.strokeStyle = '#d99a3a'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-3, -6); ctx.lineTo(-3, 0); ctx.moveTo(4, -6); ctx.lineTo(4, 0); ctx.stroke();
      var cg = ctx.createRadialGradient(-4, -20, 2, 0, -14, 15);
      cg.addColorStop(0, '#ffffff'); cg.addColorStop(1, '#cbbfa8');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(0, -14, 13, 10.5, -0.15, 0, 7); ctx.fill();
      ctx.fillStyle = '#e8dcc4'; ctx.beginPath(); ctx.ellipse(-3, -14, 8, 6, -0.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#f4ead2'; ctx.beginPath(); ctx.arc(11, -24, 6.4, 0, 7); ctx.fill();
      ctx.fillStyle = '#d92b2b'; ctx.beginPath(); ctx.arc(10, -30.5, 3.4, 0, 7); ctx.arc(14, -29.5, 2.8, 0, 7); ctx.fill();
      ctx.fillStyle = '#e8a13a'; ctx.beginPath(); ctx.moveTo(16.5, -24); ctx.lineTo(22, -22); ctx.lineTo(16.5, -20.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(12.5, -25, 1.4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-11, -19); ctx.quadraticCurveTo(-19, -26, -17, -32); ctx.stroke();
    } else {
      var cow = kind === 'cow', pig = kind === 'pig';
      var base = cow ? '#e9e2d4' : pig ? '#e8a7b8' : '#efe9dc';
      var dark = cow ? '#4a3a30' : pig ? '#c97e96' : '#cfc4ae';
      ctx.strokeStyle = dark; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
      var step = Math.sin(t / 480 + x) * 3;
      [[-16, step], [-9, -step], [13, -step], [19, step]].forEach(function (L) {
        ctx.beginPath(); ctx.moveTo(L[0], -17); ctx.lineTo(L[0] + L[1] * 0.4, 0); ctx.stroke(); });
      var bg2 = ctx.createLinearGradient(0, -42, 0, -12);
      bg2.addColorStop(0, base); bg2.addColorStop(1, dark);
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.ellipse(0, -27, 27, 16.5, 0, 0, 7); ctx.fill();
      if (cow) { ctx.fillStyle = 'rgba(74,58,48,.85)';
        [[-13, -33, 9, 6], [7, -22, 11, 7], [16, -36, 7, 5]].forEach(function (p) {
          ctx.beginPath(); ctx.ellipse(p[0], p[1], p[2], p[3], 0.4, 0, 7); ctx.fill(); });
        ctx.fillStyle = '#e8b7c4'; ctx.beginPath(); ctx.ellipse(-4, -12.5, 8, 4.6, 0, 0, 7); ctx.fill(); }
      if (!cow && !pig) { ctx.fillStyle = 'rgba(255,255,255,.75)';
        var r2 = rng((x * 7) | 0);
        for (var i = 0; i < 16; i++) { ctx.beginPath(); ctx.arc(-22 + r2() * 44, -38 + r2() * 20, 5 + r2() * 4, 0, 7); ctx.fill(); } }
      ctx.strokeStyle = dark; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(-26, -34); ctx.quadraticCurveTo(-33, -24 + Math.sin(t / 300 + x) * 3, -31, -14); ctx.stroke();
      ctx.fillStyle = base; ctx.beginPath(); ctx.ellipse(29, -36, 11, 9.5, 0.25, 0, 7); ctx.fill();
      ctx.fillStyle = pig ? '#d98ba4' : '#e8b7c4';
      ctx.beginPath(); ctx.ellipse(38, -32, 6, 5, 0.2, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(90,40,50,.7)';
      ctx.beginPath(); ctx.arc(36.5, -32.5, 1.3, 0, 7); ctx.arc(40, -31.5, 1.3, 0, 7); ctx.fill();
      ctx.fillStyle = '#26201c'; ctx.beginPath(); ctx.arc(29, -39, 1.7, 0, 7); ctx.fill();
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.ellipse(23, -44, 6, 3.4, -0.6, 0, 7); ctx.fill();
      if (cow) { ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(24, -44); ctx.quadraticCurveTo(20, -52, 15, -52); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(33, -45); ctx.quadraticCurveTo(34, -53, 39, -54); ctx.stroke(); }
    }
    ctx.restore();
  }
  function crate(ctx, x, y, s) {
    s = s || 1; shadow(ctx, x + 3 * s, y + 16 * s, 18 * s, 5 * s, 0.3);
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    var g = ctx.createLinearGradient(-17, -17, 17, 17);
    g.addColorStop(0, '#b0824e'); g.addColorStop(1, '#6d4a26');
    ctx.fillStyle = g; ctx.fillRect(-17, -17, 34, 34);
    ctx.save(); ctx.beginPath(); ctx.rect(-17, -17, 34, 34); ctx.clip();
    ctx.globalAlpha = 0.55; ctx.fillStyle = pattern(ctx, 'wood'); ctx.fillRect(-17, -17, 34, 34); ctx.restore();
    ctx.strokeStyle = '#4a3016'; ctx.lineWidth = 3; ctx.strokeRect(-17, -17, 34, 34);
    ctx.lineWidth = 4; ctx.beginPath();
    ctx.moveTo(-17, -17); ctx.lineTo(17, 17); ctx.moveTo(17, -17); ctx.lineTo(-17, 17); ctx.stroke();
    ctx.fillStyle = 'rgba(255,240,200,.20)'; ctx.fillRect(-17, -17, 34, 5);
    ctx.restore();
  }
  function lamp(ctx, x, y, s, t) {
    s = s || 1; var flick = 0.86 + Math.sin((t || 0) / 130 + x) * 0.08 + Math.sin((t || 0) / 47 + y) * 0.05;
    lightPool(ctx, x, y - 34 * s, 74 * s, 'rgba(255,190,90,A)', 0.20 * flick);
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = '#22262e'; ctx.fillRect(-2.4, -38, 4.8, 38);
    ctx.fillRect(-9, -2, 18, 4);
    ctx.beginPath(); ctx.moveTo(-2, -38); ctx.quadraticCurveTo(0, -48, 10, -47); ctx.lineWidth = 3.4; ctx.strokeStyle = '#22262e'; ctx.stroke();
    var lg = ctx.createRadialGradient(11, -40, 1, 11, -40, 10);
    lg.addColorStop(0, '#fff6d8'); lg.addColorStop(0.45, '#ffd75e'); lg.addColorStop(1, 'rgba(255,160,40,.15)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(11, -40, 8.5 * flick, 0, 7); ctx.fill();
    ctx.strokeStyle = '#171a20'; ctx.lineWidth = 2; ctx.strokeRect(4, -49, 14, 17);
    ctx.restore();
  }
  function boat(ctx, x, y, s, t) {
    s = s || 1; var bob = Math.sin((t || 0) / 900 + x * 0.01) * 3 * s;
    ctx.save(); ctx.translate(x, y + bob); ctx.rotate(Math.sin((t || 0) / 1100 + x) * 0.025); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(190,230,255,.35)';
    ctx.beginPath(); ctx.ellipse(0, 16, 52, 7, 0, 0, 7); ctx.fill();
    var hg = ctx.createLinearGradient(0, -6, 0, 18);
    hg.addColorStop(0, '#8a4a30'); hg.addColorStop(1, '#4a2617');
    ctx.fillStyle = hg; ctx.beginPath();
    ctx.moveTo(-48, -4); ctx.lineTo(48, -4); ctx.quadraticCurveTo(38, 15, 18, 17);
    ctx.lineTo(-24, 17); ctx.quadraticCurveTo(-42, 12, -48, -4); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.clip(); ctx.globalAlpha = 0.5; ctx.fillStyle = pattern(ctx, 'wood'); ctx.fillRect(-48, -4, 96, 22); ctx.restore();
    ctx.fillStyle = '#d8b078'; ctx.fillRect(-50, -8, 100, 5);
    ctx.strokeStyle = '#5a4028'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -74); ctx.stroke();
    var sg = ctx.createLinearGradient(0, -74, 38, -10);
    sg.addColorStop(0, '#fff8ea'); sg.addColorStop(1, '#d9c9a8');
    ctx.fillStyle = sg; ctx.beginPath();
    ctx.moveTo(2, -72); ctx.quadraticCurveTo(34, -44, 36, -10); ctx.lineTo(2, -10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c94f38'; ctx.beginPath();
    ctx.moveTo(-2, -66); ctx.quadraticCurveTo(-26, -42, -28, -10); ctx.lineTo(-2, -10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,20,.5)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, -74); ctx.lineTo(46, -6); ctx.moveTo(0, -74); ctx.lineTo(-46, -6); ctx.stroke();
    ctx.restore();
  }
  function facade(ctx, x, y, w, h, wall, roof) {
    shadow(ctx, x + w / 2 + 8, y + h + 4, w * 0.55, 12, 0.32);
    var g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, wall); g.addColorStop(1, 'rgba(0,0,0,.28)');
    ctx.fillStyle = wall; ctx.fillRect(x, y + h * 0.3, w, h * 0.7);
    ctx.fillStyle = g; ctx.fillRect(x, y + h * 0.3, w, h * 0.7);
    texture(ctx, 'concrete', x, y + h * 0.3, w, h * 0.7, 0.30);
    var rg = ctx.createLinearGradient(x, y - 8, x + w, y + h * 0.36);
    rg.addColorStop(0, roof); rg.addColorStop(0.5, 'rgba(255,255,255,.20)'); rg.addColorStop(1, 'rgba(0,0,0,.30)');
    ctx.fillStyle = roof; ctx.beginPath();
    ctx.moveTo(x - 8, y + h * 0.34); ctx.lineTo(x + w / 2, y - 10); ctx.lineTo(x + w + 8, y + h * 0.34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = rg; ctx.beginPath();
    ctx.moveTo(x - 8, y + h * 0.34); ctx.lineTo(x + w / 2, y - 10); ctx.lineTo(x + w + 8, y + h * 0.34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = 1.4;
    for (var i = 1; i < 6; i++) { ctx.beginPath();
      ctx.moveTo(x - 8 + (w + 16) * i / 6, y + h * 0.34 - Math.abs(i - 3) * -1);
      ctx.lineTo(x + w / 2 + (i - 3) * 4, y - 8); ctx.stroke(); }
  }

  /* ---------- ambient overlay (texture + light + weather + parallax) ---------- */
  var THEMES = {
    'timber-empire':    { tex: 'grass',    texA: 0.30, warm: 1, parts: 'leaves',  fg: 'pines',  light: [0.78, 0.10, 'rgba(255,214,130,A)', 0.20] },
    'motherlode-mine':  { tex: 'stone',    texA: 0.17, texY: 0.50, warm: 1, parts: 'dust',    fg: 'rocks',  light: [0.5, 0.34, 'rgba(255,190,90,A)', 0.16] },
    'midnight-pool':    { tex: 'felt',     texA: 0.26, warm: 1, parts: 'smoke',   fg: 'none',   light: [0.5, 0.16, 'rgba(255,206,120,A)', 0.18] },
    'money-tycoon':     { tex: 'concrete', texA: 0.32, warm: 0, parts: 'rain',    fg: 'city',   light: [0.82, 0.12, 'rgba(140,200,255,A)', 0.14] },
    'midnight-fishing': { tex: 'water',    texA: 0.30, warm: 0, parts: 'mist',    fg: 'reeds',  light: [0.84, 0.10, 'rgba(200,228,255,A)', 0.20] },
    'moonlight-acres':  { tex: 'grass',    texA: 0.32, warm: 1, parts: 'pollen',  fg: 'meadow', light: [0.80, 0.10, 'rgba(255,224,150,A)', 0.20] }
  };
  function slug() { var m = location.pathname.match(/\/([a-z0-9-]+)\/?(?:index\.html)?$/); return m ? m[1] : ''; }
  function install(themeName) {
    if (document.getElementById('midnight-art')) return;
    var theme = THEMES[themeName || slug()] || THEMES['timber-empire'];
    var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var low = (navigator.hardwareConcurrency || 4) <= 2 || (navigator.deviceMemory || 4) <= 2;
    var cv = el('canvas'); cv.id = 'midnight-art'; cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;pointer-events:none;z-index:3;left:0;top:0;';
    document.body.appendChild(cv);
    var ctx = cv.getContext('2d');
    var style = el('style');
    style.textContent = 'canvas#game,canvas#clubCv,canvas#cv{filter:saturate(1.14) contrast(1.06) brightness(1.02)}' +
      '#menu .card,#pause .card{box-shadow:0 24px 70px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,240,200,.18)}';
    document.head.appendChild(style);
    var N = low ? 30 : 64, parts = [], r = rng(4242);
    for (var i = 0; i < N; i++) parts.push({ x: r(), y: r(), s: 0.5 + r(), p: r() * 6.28, v: 0.4 + r() });
    var W = 0, H = 0, last = 0, raf = 0;
    function target() {
      var best = null, area = 0;
      ['game', 'clubCv', 'cv'].forEach(function (id) {
        var c = document.getElementById(id); if (!c) return;
        var b = c.getBoundingClientRect();
        if (b.width > 40 && b.height > 40 && b.width * b.height > area &&
            getComputedStyle(c).visibility !== 'hidden') { best = b; area = b.width * b.height; }
      });
      /* fishing harbour world canvas is created dynamically */
      if (!best) document.querySelectorAll('canvas').forEach(function (c) {
        if (c === cv || c.id === 'minimap') return;
        var b = c.getBoundingClientRect();
        if (b.width * b.height > area) { best = b; area = b.width * b.height; }
      });
      return best;
    }
    function foreground(t) {
      ctx.save();
      if (theme.fg === 'pines' || theme.fg === 'meadow') {
        ctx.fillStyle = 'rgba(6,22,12,.55)';
        for (var i = 0; i < 46; i++) {
          var gx = (i / 45) * W + Math.sin(i * 7.3) * 9, gh = 16 + (i * 37 % 30);
          var sway = Math.sin(t / 900 + i) * 3;
          ctx.beginPath(); ctx.moveTo(gx - 3, H); ctx.quadraticCurveTo(gx + sway, H - gh * 0.6, gx + sway * 1.6, H - gh);
          ctx.quadraticCurveTo(gx + 3, H - gh * 0.5, gx + 3, H); ctx.closePath(); ctx.fill();
        }
        if (theme.fg === 'pines') { tree(ctx, 16, H + 26, 1.5, null, t); tree(ctx, W - 10, H + 34, 1.8, null, t + 700); }
        else for (var f = 0; f < 14; f++) {
          var fx = (f * 83 % W), fy = H - 6 - (f * 29 % 20);
          ctx.fillStyle = ['rgba(255,190,210,.8)', 'rgba(255,233,168,.85)', 'rgba(200,180,255,.8)'][f % 3];
          ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 7); ctx.fill(); }
      } else if (theme.fg === 'rocks') {
        rock(ctx, 8, H + 8, 1.7, 11); rock(ctx, W - 4, H + 12, 2.0, 23); rock(ctx, W * 0.16, H + 16, 1.1, 37);
      } else if (theme.fg === 'reeds') {
        ctx.strokeStyle = 'rgba(10,34,30,.65)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
        for (var i2 = 0; i2 < 26; i2++) {
          var rx = (i2 / 25) * W + Math.sin(i2 * 5.1) * 12, rh = 34 + (i2 * 41 % 54);
          var sw = Math.sin(t / 1100 + i2 * 1.3) * 5;
          ctx.beginPath(); ctx.moveTo(rx, H); ctx.quadraticCurveTo(rx + sw, H - rh * 0.6, rx + sw * 1.7, H - rh); ctx.stroke();
          if (i2 % 4 === 0) { ctx.fillStyle = 'rgba(70,44,24,.8)';
            ctx.beginPath(); ctx.ellipse(rx + sw * 1.7, H - rh - 6, 3.4, 9, sw * 0.03, 0, 7); ctx.fill(); }
        }
      } else if (theme.fg === 'city') {
        ctx.fillStyle = 'rgba(6,10,24,.42)';
        var bx = 0, seed = rng(99);
        while (bx < W) { var bw = 34 + seed() * 60, bh = 20 + seed() * 52;
          ctx.fillRect(bx, H - bh, bw, bh);
          ctx.fillStyle = 'rgba(255,214,130,.55)';
          for (var wy = 0; wy < 3; wy++) for (var wx = 0; wx < 3; wx++)
            if (seed() > 0.45) ctx.fillRect(bx + 6 + wx * (bw / 3), H - bh + 7 + wy * 15, 5, 7);
          ctx.fillStyle = 'rgba(6,10,24,.42)'; bx += bw + 4; }
      }
      ctx.restore();
    }
    function drawParts(t, dt) {
      var kind = theme.parts;
      parts.forEach(function (p) {
        if (kind === 'rain') { p.y += dt * 0.85 * p.v; p.x -= dt * 0.10; }
        else if (kind === 'leaves') { p.y += dt * 0.045 * p.v; p.x += Math.sin(t / 700 + p.p) * dt * 0.03; }
        else if (kind === 'mist' || kind === 'smoke') { p.x += dt * 0.016 * p.v; p.y += Math.sin(t / 1600 + p.p) * dt * 0.006; }
        else { p.y -= dt * 0.018 * p.v; p.x += Math.sin(t / 900 + p.p) * dt * 0.022; }
        if (p.y > 1.05) { p.y = -0.05; p.x = Math.random(); }
        if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
        if (p.x > 1.05) p.x = -0.05; if (p.x < -0.05) p.x = 1.05;
        var x = p.x * W, y = p.y * H, tw = 0.55 + 0.45 * Math.sin(t / 480 + p.p * 3);
        if (kind === 'rain') {
          ctx.strokeStyle = 'rgba(180,214,255,.42)'; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 15 * p.s); ctx.stroke();
        } else if (kind === 'leaves') {
          ctx.save(); ctx.translate(x, y); ctx.rotate(t / 600 + p.p);
          ctx.fillStyle = 'rgba(' + (120 + p.s * 70 | 0) + ',' + (170 + p.s * 40 | 0) + ',70,.55)';
          ctx.beginPath(); ctx.ellipse(0, 0, 5.4 * p.s, 2.8 * p.s, 0, 0, 7); ctx.fill(); ctx.restore();
        } else if (kind === 'mist' || kind === 'smoke') {
          var g = ctx.createRadialGradient(x, y, 0, x, y, 46 * p.s);
          g.addColorStop(0, 'rgba(220,235,255,.075)'); g.addColorStop(1, 'rgba(220,235,255,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 46 * p.s, 0, 7); ctx.fill();
        } else {
          ctx.fillStyle = kind === 'dust' ? 'rgba(255,226,170,' + (0.20 * tw) + ')' : 'rgba(255,240,170,' + (0.5 * tw) + ')';
          ctx.beginPath(); ctx.arc(x, y, (kind === 'dust' ? 1.7 : 2.3) * p.s, 0, 7); ctx.fill();
          if (kind === 'pollen') { ctx.fillStyle = 'rgba(255,230,140,' + (0.13 * tw) + ')';
            ctx.beginPath(); ctx.arc(x, y, 6.5 * p.s, 0, 7); ctx.fill(); }
        }
      });
    }
    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      if (t - last < 33 && !reduced) return;           /* 30fps cap */
      var dt = Math.min(0.08, (t - last) / 1000 || 0.033); last = t;
      var b = target();
      if (!b || b.bottom < 0 || b.top > innerHeight) { cv.style.display = 'none'; return; }
      cv.style.display = 'block';
      var dpr = Math.min(1.25, window.devicePixelRatio || 1);
      var w = Math.round(b.width), h = Math.round(b.height);
      if (w !== W || h !== H) { W = w; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      cv.style.left = b.left + 'px'; cv.style.top = b.top + 'px';
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      texture(ctx, theme.tex, 0, H * (theme.texY || 0), W, H * (1 - (theme.texY || 0)), theme.texA);
      if (theme.tex === 'water') texture(ctx, 'wood', 0, H * 0.62, W, H * 0.38, 0.20);
      if (theme.tex === 'felt') texture(ctx, 'wood', 0, 0, W, H, 0.13);
      lightPool(ctx, W * theme.light[0], H * theme.light[1], Math.max(W, H) * 0.62, theme.light[2], theme.light[3]);
      lightPool(ctx, W * 0.14, H * 0.86, Math.max(W, H) * 0.4, 'rgba(255,180,90,A)', 0.07);
      if (!reduced) drawParts(t, dt); else drawParts(1200, 0);
      foreground(reduced ? 1200 : t);
      grade(ctx, W, H, theme.warm);
      if (reduced) cancelAnimationFrame(raf);
    }
    raf = requestAnimationFrame(frame);
    window.addEventListener('pagehide', function () { cancelAnimationFrame(raf); });
  }

  window.MidnightArt = {
    version: VERSION, pattern: pattern, texture: texture, shadow: shadow,
    lightPool: lightPool, grade: grade, tree: tree, rock: rock, person: person,
    animal: animal, crate: crate, lamp: lamp, boat: boat, facade: facade, install: install
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { install(); });
  else install();
})();
