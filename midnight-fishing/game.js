/* Midnight Fishing — deep night-fishing simulator. Canvas art + DOM UI. */
(function () {
  'use strict';
  var D = window.MidnightFishingData;
  var SAVE_KEY = 'midnight-fishing-save-v1', PASSPORT_KEY = 'midnight-passport-v1';
  function loadSave() { if (window.HarborBridge) return D.normalizeSave(window.HarborBridge.initialSave()); try { return D.normalizeSave(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null')); } catch (e) { return D.defaultSave(); } }
  var save = loadSave();
  function store() { if (window.HarborBridge) { window.HarborBridge.syncAngler(save); return; } try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  function level() { return D.levelForXp(save.xp); }
  function stats() { return D.gearStats(save); }
  function lake() { return D.LAKES_BY_ID[save.lakeId]; }

  function submitPassport(score, medal, xp, coins, finished) {
    var payload = { game: 'midnight-fishing', gameId: 'midnight-fishing', score: Math.round(score || 0),
      medal: medal ? ['none','bronze','silver','gold'][medal] : undefined,
      xp: xp || 0, tokens: coins || 0, completed: !!finished, finished: !!finished, at: Date.now() };
    try {
      if (window.ArcadePassport && typeof window.ArcadePassport.submitResult === 'function') {
        var r = window.ArcadePassport.submitResult(payload);
        if (r) return;
      }
    } catch (e) {}
    try { /* fallback: record into the shared passport store ourselves */
      var p = JSON.parse(localStorage.getItem(PASSPORT_KEY) || '{}');
      p.xp = (p.xp || 0) + payload.xp; p.tokens = (p.tokens || 0) + Math.min(20, payload.tokens);
      p.medals = p.medals || {}; p.best = p.best || {}; p.plays = p.plays || {}; p.completed = p.completed || {};
      p.plays['midnight-fishing'] = (p.plays['midnight-fishing'] || 0) + 1;
      if (finished) p.completed['midnight-fishing'] = true;
      if (medal) { var rank = { bronze:1, silver:2, gold:3 };
        if ((rank[p.medals['midnight-fishing']] || 0) < medal) p.medals['midnight-fishing'] = payload.medal; }
      p.best['midnight-fishing'] = Math.max(p.best['midnight-fishing'] || 0, payload.score);
      p.results = (p.results || []).concat([payload]).slice(-50);
      localStorage.setItem(PASSPORT_KEY, JSON.stringify(p));
    } catch (e) {}
  }

  /* ---------------- audio (synth) ---------------- */
  var AC = null;
  function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (AC && AC.state === 'suspended') AC.resume(); return AC; }
  function tone(f, t, dur, type, vol, slide) {
    if (save.muted) return; var ac = audio(); if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain(), now = ac.currentTime + (t || 0);
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, now);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, slide), now + dur);
    g.gain.setValueAtTime(vol || 0.12, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(ac.destination); o.start(now); o.stop(now + dur + 0.02);
  }
  function noiseBurst(t, dur, vol, freq) {
    if (save.muted) return; var ac = audio(); if (!ac) return;
    var len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ac.createBufferSource(); src.buffer = buf;
    var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 900;
    var g = ac.createGain(); g.gain.value = vol || 0.15;
    src.connect(f); f.connect(g); g.connect(ac.destination); src.start(ac.currentTime + (t || 0));
  }
  var sfx = {
    click: function(){ tone(660,0,.07,'triangle',.07); },
    cast: function(){ noiseBurst(0,.45,.10,1400); tone(320,0,.4,'sine',.04,900); },
    plop: function(){ tone(420,0,.16,'sine',.14,120); noiseBurst(0,.12,.08,700); },
    nibble: function(){ tone(880,0,.08,'sine',.06); },
    bite: function(){ tone(1180,0,.12,'square',.07); tone(1560,.09,.16,'square',.07); noiseBurst(0,.2,.12,1100); },
    hook: function(){ tone(520,0,.14,'triangle',.13,980); },
    reel: function(){ noiseBurst(0,.05,.045,2400); },
    splash: function(big){ noiseBurst(0,big?.5:.28,big?.22:.13,800); tone(300,0,.25,'sine',.06,90); },
    snap: function(){ noiseBurst(0,.09,.2,3200); tone(1400,0,.2,'sawtooth',.06,200); },
    coin: function(){ tone(1320,0,.09,'square',.06); tone(1760,.07,.14,'square',.06); },
    buy: function(){ [880,1174,1568].forEach(function(f,i){tone(f,i*.07,.14,'triangle',.09);}); },
    level: function(){ [523,659,784,1046].forEach(function(f,i){tone(f,i*.1,.24,'triangle',.11);}); },
    fanfare: function(){ [523,659,784,1046,1318,1568].forEach(function(f,i){tone(f,i*.11,.3,'triangle',.12);}); },
    sad: function(){ tone(392,0,.22,'triangle',.09,330); tone(311,.18,.3,'triangle',.09,262); }
  };

  /* ---------------- canvas / stage ---------------- */
  var stage = document.getElementById('stage'), canvas = document.getElementById('game'), ctx = canvas.getContext('2d');
  var screenEl = document.getElementById('screen'), hud = document.getElementById('hud');
  var W = 420, H = 760, DPR = 1;
  function resize() {
    var vw = window.innerWidth, vh = window.innerHeight, scale = Math.min(vw / 420, vh / 760);
    W = Math.round(420 * scale); H = Math.round(760 * scale);
    if (vw < 420 && vh / vw > 760 / 420) { W = vw; H = vh; }
    DPR = Math.min(2, window.devicePixelRatio || 1);
    stage.style.width = W + 'px'; stage.style.height = H + 'px';
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  }
  window.addEventListener('resize', resize); resize();
  var U = function () { return W / 420; }; // design units

  /* deterministic scenery */
  function seeded(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  var stars = [], fireflies = [];
  (function(){ var r = seeded(12345);
    for (var i=0;i<150;i++) stars.push({x:r(),y:r()*0.5,r:r()*1.5+0.4,p:r()*6.28});
    for (var j=0;j<26;j++) fireflies.push({x:r(),y:0.42+r()*0.3,p:r()*6.28,s:0.4+r()*0.8});
  })();

  /* ---------------- game state ---------------- */
  var mode = 'menu';           // menu | fishing | result
  var phase = 'idle';          // idle|charging|flight|waiting|bite|reeling|caught|gone
  var tGlobal = 0, particles = [], ripples = [], floaters = [];
  var cast = { power: 0, dir: 1, perfect: false, dist01: 0, x: 0, y: 0, t: 0, fromX:0, fromY:0, toX:0, toY:0 };
  var wait = { t: 0, biteAt: 3, nibbles: [], species: null, weight: 0, biteT: 0 };
  var fight = { tension: 45, distance: 18, startDist: 18, over: 0, slack: 0, t: 0, seed: 0, mode: 'calm', fishX: 0, fishY: 0, jumpT: 0, holding: false, reelClick: 0 };
  var holding = false, lastCatch = null;
  var tourney = null; // {endsAt,total,fish,ai,aiFinal}

  function horizonY() { return H * 0.52; }
  function dockX() { return W * 0.16; }
  function bobberPos() {
    var hx = dockX() + W * 0.14, hy = horizonY() + H * 0.06;
    return { x: hx + cast.dist01 * W * 0.58, y: hy + cast.dist01 * H * 0.20 };
  }
  function splash(x, y, n, power) {
    for (var i = 0; i < n; i++) particles.push({ x:x, y:y, vx:(Math.random()-0.5)*160*(power||1),
      vy:-(40+Math.random()*150*(power||1)), life:0.55+Math.random()*0.5, t:0, r:1+Math.random()*2.6 });
    ripples.push({ x:x, y:y, r:4, max:34+Math.random()*26, t:0 });
  }
  function floater(x, y, text, color) { floaters.push({ x:x, y:y, text:text, color:color||'#ffe45e', t:0 }); }

  /* ---------------- fish sprite (procedural, per family) ---------------- */
  function drawFish(c, sp, x, y, len, opts) {
    opts = opts || {}; var flip = opts.flip ? -1 : 1, sil = opts.silhouette;
    var body = sil ? '#1a2c44' : sp.colors[0], belly = sil ? '#16263c' : sp.colors[1], acc = sil ? '#1a2c44' : sp.colors[2];
    var hgt = len * ({eel:0.16, pike:0.24, marlin:0.26, shark:0.3, tuna:0.34, catfish:0.34, sturgeon:0.3}[sp.family] || 0.42);
    c.save(); c.translate(x, y); c.scale(flip, 1); c.rotate(opts.rot || 0);
    if (!sil) { c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = len * 0.06; c.shadowOffsetY = len * 0.04; }
    var wag = Math.sin((opts.t || 0) * 9) * len * 0.05;
    /* tail */
    c.fillStyle = acc; c.beginPath();
    c.moveTo(-len*0.42, 0); c.quadraticCurveTo(-len*0.66, -hgt*0.75 + wag, -len*0.62, -hgt*0.1 + wag);
    c.quadraticCurveTo(-len*0.58, wag*0.6, -len*0.62, hgt*0.55 + wag);
    c.quadraticCurveTo(-len*0.6, hgt*0.15, -len*0.42, hgt*0.12); c.closePath(); c.fill();
    /* body */
    var grad = c.createLinearGradient(0, -hgt/2, 0, hgt/2);
    grad.addColorStop(0, body); grad.addColorStop(0.55, body); grad.addColorStop(1, belly);
    c.fillStyle = grad; c.beginPath();
    c.moveTo(-len*0.46, 0);
    c.quadraticCurveTo(-len*0.18, -hgt*0.62, len*0.22, -hgt*0.44);
    c.quadraticCurveTo(len*0.5, -hgt*0.16, len*0.5, 0);
    c.quadraticCurveTo(len*0.5, hgt*0.2, len*0.2, hgt*0.46);
    c.quadraticCurveTo(-len*0.2, hgt*0.6, -len*0.46, 0); c.closePath(); c.fill();
    c.shadowBlur = 0; c.shadowOffsetY = 0;
    /* dorsal + pectoral fins */
    c.fillStyle = acc; c.globalAlpha = 0.9; c.beginPath();
    if (sp.family === 'shark' || sp.family === 'marlin') {
      c.moveTo(-len*0.05,-hgt*0.42); c.quadraticCurveTo(len*0.02,-hgt*1.05,len*0.14,-hgt*0.4); c.closePath();
    } else {
      c.moveTo(-len*0.28,-hgt*0.4); c.quadraticCurveTo(-len*0.02,-hgt*0.85,len*0.2,-hgt*0.42);
      c.quadraticCurveTo(-len*0.02,-hgt*0.55,-len*0.28,-hgt*0.4); c.closePath();
    }
    c.fill();
    c.beginPath(); c.ellipse(len*0.08, hgt*0.28, len*0.13, hgt*0.2, 0.7 + wag*0.01, 0, 6.29); c.fill();
    c.globalAlpha = 1;
    if (!sil) {
      c.save(); c.beginPath();
      c.moveTo(-len*0.46,0); c.quadraticCurveTo(-len*0.18,-hgt*0.62,len*0.22,-hgt*0.44);
      c.quadraticCurveTo(len*0.5,-hgt*0.16,len*0.5,0); c.quadraticCurveTo(len*0.5,hgt*0.2,len*0.2,hgt*0.46);
      c.quadraticCurveTo(-len*0.2,hgt*0.6,-len*0.46,0); c.closePath(); c.clip();
      if (sp.pattern === 'stripes') { c.fillStyle = acc; c.globalAlpha = 0.55;
        for (var i=0;i<5;i++){ c.save(); c.translate(-len*0.3+i*len*0.17,0); c.rotate(0.25);
          c.fillRect(-len*0.035,-hgt*0.7,len*0.07,hgt*1.4); c.restore(); } c.globalAlpha = 1; }
      if (sp.pattern === 'spots') { c.fillStyle = acc; c.globalAlpha = 0.6;
        var r = seeded(sp.id.length * 977 + 13);
        for (var j=0;j<26;j++){ c.beginPath(); c.arc(-len*0.42+r()*len*0.85,(r()-0.5)*hgt*0.8,len*(0.012+r()*0.02),0,6.29); c.fill(); }
        c.globalAlpha = 1; }
      if (sp.pattern === 'scales') { c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = Math.max(1,len*0.008);
        for (var a=0;a<6;a++) for (var b=0;b<4;b++){ c.beginPath();
          c.arc(-len*0.36+a*len*0.15, -hgt*0.3+b*hgt*0.2, len*0.075, 0.2, 2.6); c.stroke(); } }
      if (sp.pattern === 'patches') { c.fillStyle = acc; c.globalAlpha = 0.85;
        [[-0.2,-0.15,0.16],[0.12,0.1,0.13],[0.3,-0.2,0.1]].forEach(function(p){
          c.beginPath(); c.ellipse(len*p[0],hgt*p[1],len*p[2],hgt*0.3,0.4,0,6.29); c.fill(); }); c.globalAlpha = 1; }
      if (sp.pattern === 'plates') { c.fillStyle = acc; c.globalAlpha = 0.7;
        for (var k=0;k<6;k++){ c.beginPath(); c.ellipse(-len*0.36+k*len*0.15,-hgt*0.3,len*0.05,hgt*0.16,0,0,6.29); c.fill(); }
        c.globalAlpha = 1; }
      if (sp.pattern === 'stars') { c.fillStyle = '#ffe45e';
        var r2 = seeded(4242);
        for (var m=0;m<22;m++){ var sx=-len*0.42+r2()*len*0.85, sy=(r2()-0.5)*hgt*0.75, sr=len*0.02*(0.5+r2());
          c.beginPath(); for (var q=0;q<8;q++){ var ang=q*Math.PI/4, rad=q%2?sr*0.4:sr;
            c[q?'lineTo':'moveTo'](sx+Math.cos(ang)*rad, sy+Math.sin(ang)*rad); } c.closePath(); c.fill(); } }
      /* sheen */
      var sheen = c.createLinearGradient(0,-hgt/2,0,hgt/2);
      sheen.addColorStop(0,'rgba(255,255,255,.38)'); sheen.addColorStop(0.4,'rgba(255,255,255,0)');
      c.fillStyle = sheen; c.fillRect(-len*0.5,-hgt*0.65,len,hgt*1.3);
      c.restore();
      /* gill + mouth + eye */
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = Math.max(1.2, len*0.012);
      c.beginPath(); c.arc(len*0.24,0,hgt*0.34,-1.1,1.1); c.stroke();
      c.beginPath(); c.arc(len*0.44,hgt*0.08,len*0.055,0.3,2.4); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(len*0.36,-hgt*0.16,len*0.045,0,6.29); c.fill();
      c.fillStyle = '#101820'; c.beginPath(); c.arc(len*0.375,-hgt*0.16,len*0.026,0,6.29); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(len*0.385,-hgt*0.2,len*0.01,0,6.29); c.fill();
      if (sp.family === 'catfish') { c.strokeStyle = acc; c.lineWidth = Math.max(1.2,len*0.01);
        [-1,1].forEach(function(sgn){ c.beginPath(); c.moveTo(len*0.46,hgt*0.1*sgn);
          c.quadraticCurveTo(len*0.62,hgt*0.34*sgn,len*0.7,hgt*0.2*sgn); c.stroke(); }); }
      if (sp.family === 'angler') { c.strokeStyle = acc; c.lineWidth = Math.max(1.5,len*0.014);
        c.beginPath(); c.moveTo(len*0.3,-hgt*0.4); c.quadraticCurveTo(len*0.52,-hgt*0.95,len*0.66,-hgt*0.62); c.stroke();
        var glow = c.createRadialGradient(len*0.66,-hgt*0.6,0,len*0.66,-hgt*0.6,len*0.22);
        glow.addColorStop(0,'rgba(255,240,160,.95)'); glow.addColorStop(1,'rgba(255,240,160,0)');
        c.fillStyle = glow; c.beginPath(); c.arc(len*0.66,-hgt*0.6,len*0.22,0,6.29); c.fill(); }
      if (sp.family === 'marlin') { c.fillStyle = acc; c.beginPath();
        c.moveTo(len*0.46,-hgt*0.06); c.lineTo(len*0.86,0); c.lineTo(len*0.46,hgt*0.1); c.closePath(); c.fill(); }
      if (sp.family === 'shark') { c.fillStyle = '#fff';
        for (var ti=0;ti<5;ti++){ c.beginPath(); var tx=len*(0.36+ti*0.03);
          c.moveTo(tx,hgt*0.14); c.lineTo(tx+len*0.014,hgt*0.24); c.lineTo(tx+len*0.028,hgt*0.14); c.closePath(); c.fill(); } }
    }
    c.restore();
  }

  /* ---------------- scene art ---------------- */
  function ridge(c, baseY, amp, seed, color, snow) {
    var r = seeded(seed), pts = [], n = 9;
    for (var i = 0; i <= n; i++) pts.push({ x: i / n, y: baseY - amp * (0.25 + r() * 0.95) });
    c.fillStyle = color; c.beginPath(); c.moveTo(-4, horizonY() + 2);
    pts.forEach(function (p) { c.lineTo(p.x * W, p.y); });
    c.lineTo(W + 4, horizonY() + 2); c.closePath(); c.fill();
    if (snow) { c.fillStyle = 'rgba(240,248,255,.92)';
      pts.forEach(function (p) { if (p.y < baseY - amp * 0.72) { c.beginPath();
        c.moveTo(p.x * W - W * 0.045, p.y + amp * 0.2); c.lineTo(p.x * W, p.y);
        c.lineTo(p.x * W + W * 0.045, p.y + amp * 0.2);
        c.lineTo(p.x * W + W * 0.015, p.y + amp * 0.13); c.lineTo(p.x * W - W * 0.012, p.y + amp * 0.17);
        c.closePath(); c.fill(); } }); }
  }
  function pine(c, x, y, s, color) {
    c.fillStyle = color;
    c.fillRect(x - s * 0.03, y - s * 0.18, s * 0.06, s * 0.18);
    for (var i = 0; i < 3; i++) { var wdt = s * (0.42 - i * 0.1), yy = y - s * (0.14 + i * 0.26);
      c.beginPath(); c.moveTo(x - wdt / 2, yy); c.lineTo(x, yy - s * 0.42); c.lineTo(x + wdt / 2, yy); c.closePath(); c.fill(); }
  }
  function drawScene() {
    var c = ctx, L = lake(), u = U(), hy = horizonY(), ph = D.PHASES[save.phase];
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    /* sky */
    var sky = c.createLinearGradient(0, 0, 0, hy);
    sky.addColorStop(0, L.sky[0]); sky.addColorStop(0.6, L.sky[1]); sky.addColorStop(1, L.sky[2]);
    c.fillStyle = sky; c.fillRect(0, 0, W, hy + 2);
    stars.forEach(function (s) { var a = 0.35 + 0.65 * Math.abs(Math.sin(tGlobal * 0.7 + s.p));
      c.fillStyle = 'rgba(255,255,255,' + (a * 0.85) + ')';
      c.beginPath(); c.arc(s.x * W, s.y * H, s.r * u, 0, 6.29); c.fill(); });
    if (save.eventActive === 'meteor-night') { /* shooting stars */
      for (var ms = 0; ms < 3; ms++) { var mt = ((tGlobal * 0.14 + ms * 0.37) % 1);
        if (mt < 0.12) { var mx = W * (0.15 + ms * 0.3) + mt * W * 1.6, my = H * 0.06 + mt * H * 0.7;
          var mg = c.createLinearGradient(mx, my, mx - 70 * u, my - 34 * u);
          mg.addColorStop(0, 'rgba(255,255,255,.95)'); mg.addColorStop(1, 'rgba(255,255,255,0)');
          c.strokeStyle = mg; c.lineWidth = 2.4 * u; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx - 70 * u, my - 34 * u); c.stroke(); } }
    }
    if (L.feature === 'aurora') { /* aurora ribbons */
      for (var ab = 0; ab < 3; ab++) { c.beginPath();
        for (var ax = 0; ax <= W; ax += 14) { var ay = H * (0.1 + ab * 0.045) + Math.sin(ax * 0.012 + tGlobal * 0.5 + ab * 1.7) * H * 0.028;
          ax === 0 ? c.moveTo(ax, ay) : c.lineTo(ax, ay); }
        c.strokeStyle = ['rgba(94,232,168,.34)','rgba(110,198,255,.26)','rgba(200,120,255,.18)'][ab];
        c.lineWidth = H * 0.035; c.lineCap = 'round'; c.stroke(); }
    }
    /* moon + halo */
    var moonX = W * 0.76, moonY = H * 0.15, moonR = W * 0.085;
    var halo = c.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 4.2);
    halo.addColorStop(0, 'rgba(255,244,200,.5)'); halo.addColorStop(1, 'rgba(255,244,200,0)');
    c.fillStyle = halo; c.fillRect(moonX - moonR * 4.2, moonY - moonR * 4.2, moonR * 8.4, moonR * 8.4);
    var mgd = c.createRadialGradient(moonX - moonR * 0.35, moonY - moonR * 0.35, moonR * 0.1, moonX, moonY, moonR);
    mgd.addColorStop(0, '#fffdf2'); mgd.addColorStop(0.75, '#f4ead0'); mgd.addColorStop(1, '#d8c9a4');
    c.fillStyle = mgd; c.beginPath(); c.arc(moonX, moonY, moonR, 0, 6.29); c.fill();
    c.fillStyle = 'rgba(190,175,140,.5)';
    [[-0.3,0.15,0.16],[0.28,-0.3,0.12],[0.1,0.42,0.1],[-0.45,-0.35,0.09]].forEach(function (cr) {
      c.beginPath(); c.arc(moonX + cr[0] * moonR, moonY + cr[1] * moonR, cr[2] * moonR, 0, 6.29); c.fill(); });
    /* far + near land */
    ridge(c, hy, H * (L.feature === 'snow' || L.feature === 'aurora' ? 0.3 : 0.17), L.id.length * 331 + 7, L.far,
      L.feature === 'snow' || L.feature === 'aurora');
    ridge(c, hy, H * 0.1, L.id.length * 719 + 31, L.near, false);
    /* treeline */
    var tr = seeded(L.id.length * 101 + 5);
    for (var ti = 0; ti < 26; ti++) { var tx = tr() * W, ts = H * (0.05 + tr() * 0.075);
      if (tx < W * 0.3 && L.feature !== 'waves') continue;
      pine(c, tx, hy + 3, ts, 'rgba(6,18,30,.92)'); }
    /* water */
    var wg = c.createLinearGradient(0, hy, 0, H);
    wg.addColorStop(0, L.water[0]); wg.addColorStop(0.45, L.water[1]); wg.addColorStop(1, L.water[2]);
    c.fillStyle = wg; c.fillRect(0, hy, W, H - hy);
    /* moon glitter path */
    for (var gi = 0; gi < 46; gi++) { var gy = hy + (gi / 46) * (H - hy) * 0.92;
      var gw = (8 + gi * 1.7) * u * (0.55 + 0.45 * Math.sin(tGlobal * 2.2 + gi * 1.93));
      var gx = moonX + Math.sin(gi * 2.7 + tGlobal * 0.8) * (4 + gi * 0.55) * u;
      c.fillStyle = 'rgba(255,240,190,' + (0.3 - gi * 0.005) + ')';
      c.beginPath(); c.ellipse(gx, gy, Math.max(2, gw), 1.6 * u, 0, 0, 6.29); c.fill(); }
    /* ambient wave lines */
    c.strokeStyle = 'rgba(170,220,255,.13)'; c.lineWidth = 1.4 * u;
    for (var wi = 0; wi < 13; wi++) { var wy = hy + H * 0.035 + wi * (H - hy) * 0.07;
      c.beginPath();
      for (var wx = 0; wx <= W; wx += 16) { var yy = wy + Math.sin(wx * 0.03 + tGlobal * (1 + wi * 0.07) + wi * 2) * 2.2 * u;
        wx === 0 ? c.moveTo(wx, yy) : c.lineTo(wx, yy); }
      c.stroke(); }
    if (L.feature === 'lilies') { var lr = seeded(99);
      for (var li = 0; li < 9; li++) { var lx = (0.34 + lr() * 0.62) * W, ly = hy + H * (0.05 + lr() * 0.3), ls = (13 + lr() * 20) * u;
        c.fillStyle = 'rgba(34,84,58,.9)'; c.beginPath();
        c.ellipse(lx, ly, ls, ls * 0.34, 0, 0.5, 5.9); c.lineTo(lx, ly); c.closePath(); c.fill();
        c.fillStyle = 'rgba(120,200,150,.35)'; c.beginPath(); c.ellipse(lx - ls*0.2, ly - ls*0.08, ls*0.55, ls*0.16, -0.2, 0, 6.29); c.fill();
        if (li % 3 === 0) { c.fillStyle = '#ffb7d9'; for (var pi = 0; pi < 5; pi++) { c.beginPath();
          c.ellipse(lx + Math.cos(pi * 1.26) * ls * 0.22, ly - ls * 0.16 + Math.sin(pi * 1.26) * ls * 0.1, ls * 0.2, ls * 0.11, pi, 0, 6.29); c.fill(); }
          c.fillStyle = '#ffe45e'; c.beginPath(); c.arc(lx, ly - ls * 0.16, ls * 0.1, 0, 6.29); c.fill(); } }
      fireflies.forEach(function (f) { var fx = (f.x + Math.sin(tGlobal * f.s + f.p) * 0.03) * W;
        var fy = (f.y + Math.cos(tGlobal * f.s * 0.8 + f.p) * 0.02) * H;
        var fa = 0.3 + 0.7 * Math.abs(Math.sin(tGlobal * 1.6 + f.p));
        var fg = c.createRadialGradient(fx, fy, 0, fx, fy, 9 * u);
        fg.addColorStop(0, 'rgba(255,240,150,' + fa + ')'); fg.addColorStop(1, 'rgba(255,240,150,0)');
        c.fillStyle = fg; c.beginPath(); c.arc(fx, fy, 9 * u, 0, 6.29); c.fill(); });
    }
    if (L.feature === 'coral') { var cr2 = seeded(77);
      for (var ci = 0; ci < 12; ci++) { var cx = cr2() * W, cy2 = H - cr2() * H * 0.13;
        c.strokeStyle = ['rgba(255,120,180,.75)','rgba(255,160,90,.75)','rgba(140,120,255,.75)'][ci % 3];
        c.lineWidth = 4.5 * u; c.lineCap = 'round';
        for (var br = 0; br < 4; br++) { c.beginPath(); c.moveTo(cx, cy2);
          c.quadraticCurveTo(cx + (br - 1.5) * 12 * u, cy2 - 22 * u, cx + (br - 1.5) * 20 * u, cy2 - (34 + cr2() * 26) * u); c.stroke(); } }
    }
    if (save.eventActive === 'lantern-festival') { var ltr = seeded(55);
      for (var lti = 0; lti < 8; lti++) { var lxp = ((ltr() + tGlobal * 0.008 * (1 + lti * 0.2)) % 1) * W;
        var lyp = hy + H * (0.06 + ltr() * 0.32) + Math.sin(tGlobal + lti * 2) * 3 * u;
        var lg = c.createRadialGradient(lxp, lyp, 0, lxp, lyp, 30 * u);
        lg.addColorStop(0, 'rgba(255,190,110,.75)'); lg.addColorStop(1, 'rgba(255,190,110,0)');
        c.fillStyle = lg; c.beginPath(); c.arc(lxp, lyp, 30 * u, 0, 6.29); c.fill();
        c.fillStyle = '#ffd9a0'; c.beginPath(); c.ellipse(lxp, lyp, 7 * u, 9 * u, 0, 0, 6.29); c.fill();
        c.fillStyle = 'rgba(255,120,60,.8)'; c.fillRect(lxp - 7 * u, lyp - 2 * u, 14 * u, 2.4 * u); } }
    if (L.feature === 'snow' || save.eventActive === 'frost-fair') {
      c.fillStyle = 'rgba(255,255,255,.85)';
      for (var si = 0; si < 55; si++) { var sxp = ((si * 73.7 + tGlobal * (14 + si % 9)) % (W + 20)) - 10;
        var syp = ((si * 47.3 + tGlobal * (26 + si % 13)) % H);
        c.beginPath(); c.arc(sxp, syp, (1 + (si % 3) * 0.7) * u, 0, 6.29); c.fill(); } }
    /* phase tint + vignette */
    c.fillStyle = ph.tint; c.fillRect(0, 0, W, H);
    var vg = c.createRadialGradient(W/2, H*0.46, H*0.32, W/2, H*0.52, H*0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.42)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
    drawDockAndAngler(c, u, hy);
    drawLineAndFish(c, u, hy);
    /* particles + ripples + floaters */
    ripples.forEach(function (r) { c.strokeStyle = 'rgba(200,235,255,' + Math.max(0, 0.55 * (1 - r.r / r.max)) + ')';
      c.lineWidth = 2 * u; c.beginPath(); c.ellipse(r.x, r.y, r.r, r.r * 0.32, 0, 0, 6.29); c.stroke(); });
    particles.forEach(function (p) { c.fillStyle = 'rgba(215,242,255,' + Math.max(0, 1 - p.t / p.life) + ')';
      c.beginPath(); c.arc(p.x, p.y, p.r * u, 0, 6.29); c.fill(); });
    floaters.forEach(function (f) { c.font = '900 ' + Math.round(17 * u) + 'px system-ui'; c.textAlign = 'center';
      c.globalAlpha = Math.max(0, 1 - f.t / 1.6); c.fillStyle = f.color;
      c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 6; c.fillText(f.text, f.x, f.y - f.t * 44 * u);
      c.globalAlpha = 1; c.shadowBlur = 0; });
  }
  function drawDockAndAngler(c, u, hy) {
    var dx = dockX(), dy = hy + H * 0.115, bob = Math.sin(tGlobal * 1.4) * 1.6 * u;
    /* reflection shadow */
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(dx + W*0.05, dy + H*0.045, W*0.17, H*0.016, 0, 0, 6.29); c.fill();
    /* dock planks */
    for (var i = 0; i < 6; i++) { var px = dx - W * 0.13 + i * W * 0.048;
      var pg = c.createLinearGradient(px, dy, px, dy + H * 0.028);
      pg.addColorStop(0, '#6a4a30'); pg.addColorStop(1, '#3d2a1a'); c.fillStyle = pg;
      c.fillRect(px, dy + bob * 0.3, W * 0.044, H * 0.026); }
    c.fillStyle = '#2c1e12';
    c.fillRect(dx - W * 0.1, dy + H * 0.02, W * 0.022, H * 0.07);
    c.fillRect(dx + W * 0.11, dy + H * 0.02, W * 0.022, H * 0.075);
    /* lantern on dock */
    var lx = dx - W * 0.115, ly = dy - H * 0.055 + bob * 0.3;
    c.strokeStyle = '#241a10'; c.lineWidth = 3.4 * u;
    c.beginPath(); c.moveTo(lx, dy); c.lineTo(lx, ly); c.stroke();
    var lg = c.createRadialGradient(lx, ly, 0, lx, ly, 52 * u);
    lg.addColorStop(0, 'rgba(255,205,120,.85)'); lg.addColorStop(1, 'rgba(255,205,120,0)');
    c.fillStyle = lg; c.beginPath(); c.arc(lx, ly, 52 * u, 0, 6.29); c.fill();
    c.fillStyle = '#ffdf9e'; c.beginPath(); c.ellipse(lx, ly, 7.5 * u, 10 * u, 0, 0, 6.29); c.fill();
    c.fillStyle = '#3a2a16'; c.fillRect(lx - 8 * u, ly - 13 * u, 16 * u, 4 * u); c.fillRect(lx - 8 * u, ly + 9 * u, 16 * u, 4 * u);
    /* angler silhouette with rim light */
    var ax = dx + W * 0.02, ay = dy + bob * 0.3, s = H * 0.001;
    c.save(); c.translate(ax, ay); c.scale(u, u);
    c.fillStyle = '#0c1626'; c.strokeStyle = '#0c1626'; c.lineCap = 'round';
    c.lineWidth = 13; /* legs */
    c.beginPath(); c.moveTo(0, -52); c.lineTo(-7, -4); c.moveTo(2, -52); c.lineTo(13, -3); c.stroke();
    c.lineWidth = 17; /* torso leaning into the cast/fight */
    var lean = phase === 'reeling' ? -7 - fight.tension * 0.06 : phase === 'charging' ? 6 : 2;
    c.beginPath(); c.moveTo(0, -50); c.lineTo(lean, -96); c.stroke();
    c.lineWidth = 10; /* arms to rod grip */
    var gripX = lean + 24, gripY = -84;
    c.beginPath(); c.moveTo(lean, -92); c.lineTo(gripX, gripY); c.stroke();
    c.beginPath(); c.arc(lean + 3, -112, 12.5, 0, 6.29); c.fill(); /* head */
    c.fillRect(lean - 13, -122, 34, 6); /* hat brim */
    c.beginPath(); c.ellipse(lean + 3, -122, 13, 8, 0, Math.PI, 0); c.fill();
    /* rim light */
    c.strokeStyle = 'rgba(255,214,140,.75)'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(lean - 8, -96); c.lineTo(-8, -52); c.stroke();
    c.beginPath(); c.arc(lean + 3, -112, 12.5, 2.4, 4.4); c.stroke();
    /* rod: bends with tension / charge */
    var bend = phase === 'reeling' ? fight.tension * 0.55 : phase === 'charging' ? cast.power * 34 : 7;
    var tipX = gripX + 118, tipY = gripY - 74 + bend * 0.55;
    c.strokeStyle = '#1c1208'; c.lineWidth = 4.4;
    c.beginPath(); c.moveTo(gripX - 12, gripY + 8);
    c.quadraticCurveTo(gripX + 62, gripY - 58 + bend * 0.25, tipX, tipY); c.stroke();
    c.strokeStyle = 'rgba(255,220,160,.5)'; c.lineWidth = 1.3;
    c.beginPath(); c.moveTo(gripX - 12, gripY + 6);
    c.quadraticCurveTo(gripX + 62, gripY - 60 + bend * 0.25, tipX, tipY - 2); c.stroke();
    c.fillStyle = '#c9a44d'; c.beginPath(); c.arc(gripX + 4, gripY + 9, 6.5, 0, 6.29); c.fill(); /* reel */
    c.restore();
    window.__rodTip = { x: ax + (lean + 24 + 118) * u, y: ay + (gripY - 74 + bend * 0.55) * u };
  }
  function drawLineAndFish(c, u, hy) {
    var tip = window.__rodTip || { x: dockX() + W * 0.35, y: hy - H * 0.12 };
    var bp = bobberPos();
    if (phase === 'flight') {
      var t = cast.t, x = cast.fromX + (cast.toX - cast.fromX) * t;
      var y = cast.fromY + (cast.toY - cast.fromY) * t - Math.sin(t * Math.PI) * H * 0.17;
      c.strokeStyle = 'rgba(230,245,255,.75)'; c.lineWidth = 1.4 * u;
      c.beginPath(); c.moveTo(tip.x, tip.y); c.quadraticCurveTo((tip.x + x) / 2, Math.min(tip.y, y) - H * 0.05, x, y); c.stroke();
      drawBobber(c, x, y, u, 0);
    } else if (phase === 'waiting' || phase === 'bite') {
      var dip = phase === 'bite' ? Math.sin(tGlobal * 26) * 5 * u + 6 * u : Math.sin(tGlobal * 2.1) * 2.4 * u + (wait.nibbleDip || 0);
      c.strokeStyle = 'rgba(230,245,255,.7)'; c.lineWidth = 1.4 * u;
      c.beginPath(); c.moveTo(tip.x, tip.y);
      c.quadraticCurveTo((tip.x + bp.x) / 2, Math.max(tip.y, bp.y) + H * 0.02, bp.x, bp.y + dip); c.stroke();
      /* fish shadow circling the bobber */
      if (wait.species) { var ang = tGlobal * 0.9, shx = bp.x + Math.cos(ang) * W * 0.055, shy = bp.y + H * 0.045 + Math.sin(ang) * H * 0.012;
        c.save(); c.globalAlpha = phase === 'bite' ? 0.5 : 0.3;
        drawFish(c, wait.species, shx, shy, W * (0.1 + Math.min(0.16, wait.weight * 0.008)),
          { silhouette: true, flip: Math.cos(ang) > 0, t: tGlobal });
        c.restore(); }
      drawBobber(c, bp.x, bp.y + dip, u, phase === 'bite' ? 1 : 0);
      if (phase === 'bite') { c.font = '1000 ' + Math.round(30 * u) + 'px system-ui'; c.textAlign = 'center';
        c.fillStyle = '#ffe45e'; c.shadowColor = 'rgba(255,90,60,.9)'; c.shadowBlur = 16;
        c.fillText('!', bp.x, bp.y - 34 * u + Math.sin(tGlobal * 18) * 3 * u); c.shadowBlur = 0; }
    } else if (phase === 'reeling' || phase === 'caught') {
      var fx = fight.fishX, fy = fight.fishY;
      c.strokeStyle = fight.tension > 86 ? 'rgba(255,110,90,.95)' : 'rgba(230,245,255,.85)';
      c.lineWidth = (fight.tension > 86 ? 2.2 : 1.5) * u;
      c.beginPath(); c.moveTo(tip.x, tip.y);
      var sag = (100 - fight.tension) * 0.35 * u;
      c.quadraticCurveTo((tip.x + fx) / 2, (tip.y + fy) / 2 + sag, fx, fy); c.stroke();
      if (wait.species) {
        var flen = W * (0.16 + Math.min(0.3, wait.weight * 0.012));
        var jumping = fight.mode === 'jump' && phase === 'reeling';
        c.save(); if (!jumping) c.globalAlpha = 0.92;
        drawFish(c, wait.species, fx, fy, flen,
          { flip: true, t: tGlobal * (fight.mode === 'calm' ? 0.7 : 1.5), rot: jumping ? Math.sin(fight.jumpT * Math.PI) * -0.55 : Math.sin(tGlobal * 3) * 0.06 });
        c.restore();
      }
    } else if (phase === 'idle' || phase === 'charging') {
      c.strokeStyle = 'rgba(230,245,255,.55)'; c.lineWidth = 1.3 * u;
      c.beginPath(); c.moveTo(tip.x, tip.y); c.lineTo(tip.x + 6 * u, tip.y + H * 0.07 + Math.sin(tGlobal * 2) * 3 * u); c.stroke();
      drawBobber(c, tip.x + 6 * u, tip.y + H * 0.07 + Math.sin(tGlobal * 2) * 3 * u, u, 0);
    }
  }
  function drawBobber(c, x, y, u, alert) {
    var r = 8 * u;
    if (save.moduleEquipped === 'glow-bobber' || alert) {
      var g = c.createRadialGradient(x, y, 0, x, y, r * 3.4);
      g.addColorStop(0, alert ? 'rgba(255,120,80,.85)' : 'rgba(120,255,220,.7)'); g.addColorStop(1, 'rgba(120,255,220,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 3.4, 0, 6.29); c.fill(); }
    c.fillStyle = '#f4f6f8'; c.beginPath(); c.arc(x, y, r, 0, 6.29); c.fill();
    c.fillStyle = '#e83a2c'; c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.fill();
    c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.arc(x - r * 0.35, y - r * 0.4, r * 0.24, 0, 6.29); c.fill();
    c.strokeStyle = '#24303c'; c.lineWidth = 1.6 * u;
    c.beginPath(); c.moveTo(x, y - r); c.lineTo(x, y - r * 1.9); c.stroke();
    c.fillStyle = '#ffe45e'; c.beginPath(); c.arc(x, y - r * 2, r * 0.32, 0, 6.29); c.fill();
  }

  /* ---------------- DOM helpers ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var bigBtn = $('bigBtn'), promptEl = $('prompt'), actionZone = $('actionZone');
  var toastTimer = 0;
  function toast(msg, ms) { var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function(){ t.classList.remove('show'); }, ms || 2400); }
  function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;'); }
  function updateHud() {
    $('hudCoins').textContent = save.coins.toLocaleString();
    $('hudLake').textContent = (lake().addon ? 'ADD-ON · ' : '') + lake().name.toUpperCase();
    $('hudPhase').textContent = ['🌇 ','🌙 ','🌌 ','🌅 '][save.phase] + D.PHASES[save.phase].name;
    var lv = level(); $('hudLevel').textContent = lv;
    var cur = D.xpForLevel(lv), next = D.xpForLevel(lv + 1);
    $('xpFill').style.width = Math.round(100 * D.clamp((save.xp - cur) / Math.max(1, next - cur), 0, 1)) + '%';
    var q = D.QUESTS[save.questStage];
    $('hudQuest').textContent = tourney ? '🏆 ' + tourneyTimeLeft() + 's · ' + tourney.total.toFixed(1) + ' kg'
      : (q && q.kind !== 'done' ? '⭐ ' + q.title + ' ' + Math.min(save.questProgress, q.goal) + '/' + q.goal : '⭐ Legend of the dock');
    $('muteBtn').textContent = save.muted ? '🔇' : '🔊';
  }
  function showChrome(fishing) {
    hud.classList.toggle('hidden', !fishing);
    actionZone.classList.toggle('hidden', !fishing);
    $('homeBtn').classList.toggle('hidden', !fishing);
    updateHud();
  }
  function setPrompt(html) { if (promptEl.__h !== html) { promptEl.__h = html; promptEl.innerHTML = html; } }
  function setBtn(text, cls, disabled) {
    if (bigBtn.textContent !== text) bigBtn.textContent = text;
    bigBtn.className = cls || ''; bigBtn.disabled = !!disabled;
  }
  function meter(show, name, val01, zone, valText) {
    $('meterWrap').classList.toggle('hidden', !show);
    if (!show) return;
    $('meterName').textContent = name; $('meterVal').textContent = valText || '';
    var z = $('meterZone');
    if (zone) { z.style.display = ''; z.style.left = (zone[0] * 100) + '%'; z.style.width = ((zone[1] - zone[0]) * 100) + '%'; }
    else z.style.display = 'none';
    $('meterNeedle').style.left = (D.clamp(val01, 0, 1) * 100) + '%';
  }
  function distMeter(show) {
    $('distWrap').classList.toggle('hidden', !show);
    if (!show) return;
    $('distFill').style.width = Math.round(100 * (1 - fight.distance / fight.startDist)) + '%';
    $('distVal').textContent = fight.distance.toFixed(1) + ' m';
  }

  /* ---------------- screens ---------------- */
  function collectedCount() { return Object.keys(save.collection).length; }
  function menuScreen() {
    mode = 'menu'; phase = 'idle'; tourney = null; showChrome(false);
    var q = D.QUESTS[save.questStage];
    var html = '<div class="title">MIDNIGHT<br><span class="gold">FISHING</span></div>' +
      '<div class="tagline">🌙 Cast under the moon · land the legend · ' + collectedCount() + '/' + D.SPECIES.length + ' species</div>';
    if (!save.seenIntro) html += '<div class="card"><div class="bram"><div class="face">🧔‍♂️</div><div class="speech">' +
      esc(D.QUESTS[0].bram) + '<br><b>Hold CAST, release in the gold zone. Tap HOOK when it bites. Hold REEL — but ease off when tension hits red!</b></div></div></div>';
    html += '<button class="menuBtn primary" id="mFish"><span class="ic">🎣</span><span>Go Fishing<span class="sub">' +
      esc(lake().name) + ' · ' + esc(lake().season) + '</span></span><span class="right">Lv ' + level() + '<br>🪙 ' + save.coins + '</span></button>' +
      '<button class="menuBtn" id="mLakes"><span class="ic">🗺️</span><span>Lakes<span class="sub">4 moonlit waters + ADD-ON expansions</span></span><span class="right">›</span></button>' +
      '<button class="menuBtn" id="mBook"><span class="ic">📖</span><span>Species Book<span class="sub">Rarity, records & silhouettes to discover</span></span><span class="right">' + collectedCount() + '/' + D.SPECIES.length + '</span></button>' +
      '<button class="menuBtn" id="mShop"><span class="ic">🛠️</span><span>Tackle Shop<span class="sub">Rod · reel · line · lure upgrades</span></span><span class="right">🪙 ' + save.coins + '</span></button>' +
      '<button class="menuBtn" id="mAddons"><span class="ic">🧩</span><span>Add-Ons <span class="pill addon">ADD-ON</span><span class="sub">Expansions, modules & seasonal events — earned, never bought</span></span><span class="right">›</span></button>' +
      '<button class="menuBtn" id="mTourney"><span class="ic">🏆</span><span>Tournament<span class="sub">75 seconds · biggest total weight vs 5 rivals</span></span><span class="right">' + (save.medals.tournament ? D.medalName(save.medals.tournament) : '›') + '</span></button>' +
      '<button class="menuBtn" id="mStory"><span class="ic">⭐</span><span>Old Midnight<span class="sub">' + esc(q.title) + (q.kind !== 'done' ? ' · ' + Math.min(save.questProgress, q.goal) + '/' + q.goal : ' · complete 👑') + '</span></span><span class="right">›</span></button>' +
      '<div class="btnRow"><button class="smallBtn" id="mHow">❓ How to play</button>' +
      '<button class="smallBtn" id="mStats">📊 My records</button></div>';
    screenEl.innerHTML = html; screenEl.scrollTop = 0;
    $('mFish').onclick = function(){ sfx.click(); startFishing(false); };
    $('mLakes').onclick = lakesScreen; $('mBook').onclick = bookScreen;
    $('mShop').onclick = function(){ shopScreen('rod'); };
    $('mAddons').onclick = addonsScreen; $('mTourney').onclick = tourneyScreen;
    $('mStory').onclick = storyScreen; $('mHow').onclick = howScreen; $('mStats').onclick = statsScreen;
    updateHud();
  }
  function backBtn() { return '<button class="smallBtn backBtn" id="backBtn">‹ Back</button>'; }
  function wireBack(fn) { $('backBtn').onclick = fn || menuScreen; }

  function lakesScreen() {
    mode = 'menu'; showChrome(false);
    var html = backBtn() + '<div class="h2">🗺️ Lakes</div><p class="hSub">New waters unlock as you level up. Farther lakes, bigger fish, richer buyers.</p>';
    D.LAKES.forEach(function (L) {
      var unlocked = level() >= L.unlockLevel, here = save.lakeId === L.id;
      var pool = D.SPECIES.filter(function(s){ return s.lakes.indexOf(L.id) >= 0; });
      var got = pool.filter(function(s){ return save.collection[s.id]; }).length;
      html += '<button class="menuBtn' + (unlocked ? '' : ' locked') + '" data-lake="' + L.id + '">' +
        '<span class="ic">' + ({pond:'🌙',river:'🏞️',alpine:'🏔️',ocean:'🌊',reef:'🪸',fjord:'🌌'}[L.id]) + '</span>' +
        '<span>' + esc(L.name) + (L.addon ? ' <span class="pill addon">ADD-ON</span>' : '') +
        '<span class="sub">' + esc(L.season) + ' · ' + esc(L.desc) + '<br>Species ' + got + '/' + pool.length + '</span></span>' +
        '<span class="right">' + (here ? '📍 Here' : unlocked ? 'Fish ›' : '🔒 Lv ' + L.unlockLevel) + '</span></button>';
    });
    screenEl.innerHTML = html; wireBack();
    screenEl.querySelectorAll('[data-lake]').forEach(function (b) {
      b.onclick = function () { var L = D.LAKES_BY_ID[b.dataset.lake];
        if (level() < L.unlockLevel) { toast('🔒 Reach level ' + L.unlockLevel + ' to unlock ' + L.name); sfx.sad(); return; }
        save.lakeId = L.id; store(); sfx.click(); startFishing(false); };
    });
  }
  function bookScreen() {
    mode = 'menu'; showChrome(false);
    var html = backBtn() + '<div class="h2">📖 Species Book</div><p class="hSub">' + collectedCount() + '/' + D.SPECIES.length +
      ' discovered. Silhouettes are waiting somewhere in the dark water…</p><div class="grid">';
    D.SPECIES.forEach(function (sp) {
      var c = save.collection[sp.id];
      html += '<div class="fishCard' + (c ? '' : ' unknown') + '"><canvas data-fish="' + sp.id + '" width="220" height="104"></canvas>' +
        '<div class="fn">' + (c ? esc(sp.name) : '???') + '</div>' +
        '<div class="fr" style="color:' + D.RARITY[sp.rarity].color + '">' + D.RARITY[sp.rarity].label.toUpperCase() + '</div>' +
        '<div class="fw">' + (c ? '🏆 ' + c.best.toFixed(2) + ' kg · ×' + c.count : sp.lakes.map(function(l){return D.LAKES_BY_ID[l].name;}).join(' · ')) + '</div></div>';
    });
    html += '</div>';
    screenEl.innerHTML = html; wireBack();
    screenEl.querySelectorAll('canvas[data-fish]').forEach(function (cv) {
      var sp = D.SPECIES_BY_ID[cv.dataset.fish];
      drawFish(cv.getContext('2d'), sp, 110, 52, 168, { silhouette: !save.collection[sp.id], t: 1.2 });
    });
  }
  var GEAR_DESC = {
    rod: function(t){ return 'Cast distance ×' + t.cast.toFixed(2); },
    reel: function(t){ return 'Reel speed ×' + t.reel.toFixed(2) + ' · tension control +' + t.control; },
    line: function(t){ return 'Line strength ×' + t.strength.toFixed(2) + ' (tension rises slower)'; },
    lure: function(t){ return 'Rare chance ×' + t.rare.toFixed(2) + ' · bites ' + Math.round((1-t.bite)*100) + '% sooner'; }
  };
  function shopScreen(tab) {
    mode = 'menu'; showChrome(false);
    var html = backBtn() + '<div class="h2">🛠️ Tackle Shop</div><p class="hSub">🪙 ' + save.coins +
      ' coins · sell fish, win tournaments, upgrade everything. The collect → sell → upgrade loop.</p><div class="tabs">';
    Object.keys(D.GEAR).forEach(function (k) {
      html += '<button class="tab' + (k === tab ? ' on' : '') + '" data-tab="' + k + '">' + D.GEAR[k].icon + ' ' + D.GEAR[k].label + '</button>';
    });
    html += '</div><div class="card">';
    var cur = save.gear[tab];
    D.GEAR[tab].tiers.forEach(function (t, i) {
      var owned = i <= cur, isCur = i === cur, next = i === cur + 1;
      html += '<div class="tierRow' + (owned && !isCur ? ' owned' : '') + (isCur ? ' equipped' : '') + '">' +
        '<div style="font-size:24px">' + D.GEAR[tab].icon + '</div><div class="grow"><div class="nm">' + esc(t.name) +
        (isCur ? ' ✓ equipped' : '') + '</div><div class="ds">' + GEAR_DESC[tab](t) + '</div></div>' +
        (owned ? '<span class="pill free">' + (isCur ? 'EQUIPPED' : 'OWNED') + '</span>'
          : '<button class="buyBtn" data-buy="' + i + '"' + (next && save.coins >= t.cost ? '' : ' disabled') + '>🪙 ' + t.cost + '</button>') +
        '</div>';
    });
    html += '</div><p class="hSub">Tip: line + reel make big fish landable; lure + rod make them show up.</p>';
    screenEl.innerHTML = html; wireBack();
    screenEl.querySelectorAll('[data-tab]').forEach(function(b){ b.onclick = function(){ sfx.click(); shopScreen(b.dataset.tab); }; });
    screenEl.querySelectorAll('[data-buy]').forEach(function(b){ b.onclick = function(){
      var i = Number(b.dataset.buy), t = D.GEAR[tab].tiers[i];
      if (i !== save.gear[tab] + 1 || save.coins < t.cost) return;
      save.coins -= t.cost; save.gear[tab] = i; store(); sfx.buy();
      toast('✨ ' + t.name + ' equipped!'); shopScreen(tab); }; });
  }
  function addonsScreen() {
    mode = 'menu'; showChrome(false);
    var html = backBtn() + '<div class="h2">🧩 Add-Ons</div><p class="hSub">Every add-on is <b>earned in-game</b> with coins & levels. No real-money purchases, ever.</p>' +
      '<div class="card"><h3>🗺️ Expansion Lakes <span class="pill addon">ADD-ON</span></h3>';
    D.LAKES.filter(function(l){ return l.addon; }).forEach(function (L) {
      var unlocked = level() >= L.unlockLevel;
      html += '<div class="tierRow"><div style="font-size:24px">' + (L.id === 'reef' ? '🪸' : '🌌') + '</div>' +
        '<div class="grow"><div class="nm">' + esc(L.name) + ' <span class="pill addon">ADD-ON</span></div>' +
        '<div class="ds">' + esc(L.desc) + '</div></div>' +
        (unlocked ? '<button class="buyBtn" data-go="' + L.id + '">Fish ›</button>' : '<span class="pill lock">🔒 Lv ' + L.unlockLevel + '</span>') + '</div>';
    });
    html += '</div><div class="card"><h3>⚙️ Equipment Modules <span class="pill addon">ADD-ON</span></h3><p>Equip one module at a time.</p>';
    D.MODULES.forEach(function (m) {
      var owned = save.modulesOwned.indexOf(m.id) >= 0, eq = save.moduleEquipped === m.id, lvOk = level() >= m.unlockLevel;
      html += '<div class="tierRow' + (eq ? ' equipped' : '') + '"><div style="font-size:24px">' + m.icon + '</div>' +
        '<div class="grow"><div class="nm">' + esc(m.name) + ' <span class="pill addon">ADD-ON</span>' + (eq ? ' ✓' : '') + '</div>' +
        '<div class="ds">' + esc(m.desc) + (lvOk ? '' : ' Unlock: level ' + m.unlockLevel + '.') + '</div></div>' +
        (owned ? '<button class="buyBtn" data-mod="' + m.id + '">' + (eq ? 'Unequip' : 'Equip') + '</button>'
          : '<button class="buyBtn" data-buymod="' + m.id + '"' + (lvOk && save.coins >= m.cost ? '' : ' disabled') + '>🪙 ' + m.cost + '</button>') + '</div>';
    });
    html += '</div><div class="card"><h3>🎆 Seasonal Events <span class="pill addon">ADD-ON</span></h3><p>Activate one event at a time — it changes the water and the market.</p>';
    D.EVENTS.forEach(function (e) {
      var owned = save.eventsOwned.indexOf(e.id) >= 0, on = save.eventActive === e.id, lvOk = level() >= e.unlockLevel;
      html += '<div class="tierRow' + (on ? ' equipped' : '') + '"><div style="font-size:24px">' + e.icon + '</div>' +
        '<div class="grow"><div class="nm">' + esc(e.name) + ' <span class="pill addon">ADD-ON</span>' + (on ? ' ✓ active' : '') + '</div>' +
        '<div class="ds">' + esc(e.desc) + (lvOk ? '' : ' Unlock: level ' + e.unlockLevel + '.') + '</div></div>' +
        (owned ? '<button class="buyBtn" data-ev="' + e.id + '">' + (on ? 'End' : 'Start') + '</button>'
          : '<button class="buyBtn" data-buyev="' + e.id + '"' + (lvOk && save.coins >= e.cost ? '' : ' disabled') + '>🪙 ' + e.cost + '</button>') + '</div>';
    });
    html += '</div>';
    screenEl.innerHTML = html; wireBack();
    screenEl.querySelectorAll('[data-go]').forEach(function(b){ b.onclick = function(){ save.lakeId = b.dataset.go; store(); startFishing(false); }; });
    screenEl.querySelectorAll('[data-buymod]').forEach(function(b){ b.onclick = function(){
      var m = D.MODULES.filter(function(x){return x.id===b.dataset.buymod;})[0];
      if (save.coins < m.cost || level() < m.unlockLevel) return;
      save.coins -= m.cost; save.modulesOwned.push(m.id); save.moduleEquipped = m.id; store(); sfx.buy();
      toast('🧩 ADD-ON equipped: ' + m.name); addonsScreen(); }; });
    screenEl.querySelectorAll('[data-mod]').forEach(function(b){ b.onclick = function(){
      save.moduleEquipped = save.moduleEquipped === b.dataset.mod ? '' : b.dataset.mod; store(); sfx.click(); addonsScreen(); }; });
    screenEl.querySelectorAll('[data-buyev]').forEach(function(b){ b.onclick = function(){
      var e = D.EVENTS.filter(function(x){return x.id===b.dataset.buyev;})[0];
      if (save.coins < e.cost || level() < e.unlockLevel) return;
      save.coins -= e.cost; save.eventsOwned.push(e.id); save.eventActive = e.id; store(); sfx.fanfare();
      toast('🎆 ADD-ON event started: ' + e.name); addonsScreen(); }; });
    screenEl.querySelectorAll('[data-ev]').forEach(function(b){ b.onclick = function(){
      save.eventActive = save.eventActive === b.dataset.ev ? '' : b.dataset.ev; store(); sfx.click(); addonsScreen(); }; });
  }
  function storyScreen() {
    mode = 'menu'; showChrome(false);
    var q = D.QUESTS[save.questStage];
    var html = backBtn() + '<div class="h2">⭐ The Legend of Old Midnight</div><p class="hSub">Old Bram\'s quest chain — six steps to the fish of fifty years.</p>' +
      '<div class="card"><div class="bram"><div class="face">🧔‍♂️</div><div class="speech">' + esc(q.bram) + '</div></div>';
    if (q.kind !== 'done') html += '<h3 style="margin-top:12px">' + esc(q.title) + ' — ' +
      Math.min(save.questProgress, q.goal) + ' / ' + q.goal + ' · reward 🪙 ' + q.reward + '</h3>' +
      '<div class="questBar"><div style="width:' + Math.round(100 * D.clamp(save.questProgress / q.goal, 0, 1)) + '%"></div></div>';
    else html += '<h3 style="margin-top:12px">👑 Old Midnight landed. The story is yours.</h3>';
    html += '<button class="menuBtn primary" id="storyFish" style="margin-top:10px"><span class="ic">🎣</span><span>Fish for the quest<span class="sub">' + esc(lake().name) + '</span></span></button></div>';
    D.QUESTS.slice(0, 6).forEach(function (qq, i) {
      html += '<div class="boardRow' + (i === save.questStage ? ' you' : '') + '"><span class="rk">' +
        (i < save.questStage ? '✅' : i === save.questStage ? '⭐' : '🔒') + '</span>' + esc(qq.title) +
        '<span class="tot">🪙 ' + qq.reward + '</span></div>';
    });
    screenEl.innerHTML = html; wireBack();
    $('storyFish').onclick = function(){ startFishing(false); };
  }
  function howScreen() {
    mode = 'menu'; showChrome(false);
    screenEl.innerHTML = backBtn() + '<div class="h2">❓ How to play</div>' +
      '<div class="card"><h3>1 · Cast 🎣</h3><p>Hold CAST — the power meter sweeps. Release in the <b>gold zone (68–88)</b> for a PERFECT cast: farther, bigger, rarer fish. Short casts find shallow fish, long casts find deep ones.</p></div>' +
      '<div class="card"><h3>2 · Wait & hook 🪝</h3><p>Watch the bobber. Nibbles tease you — wait for the <b>!</b> and the red HOOK button, then tap fast. Early taps scare the fish.</p></div>' +
      '<div class="card"><h3>3 · Reel with tension 🌀</h3><p><b>Hold REEL</b> to pull the fish in — tension climbs. <b>Release</b> to let tension fall while the fish runs. Keep tension in the dashed green zone for fastest progress. Red = line about to snap. Slack line = fish escapes. When it <b>jumps, don\'t reel!</b></p></div>' +
      '<div class="card"><h3>4 · Sell, upgrade, go bigger 🪙</h3><p>Every fish pays — even tiny ones. Sell for coins, release for bonus XP. Upgrade rod/reel/line/lure, unlock lakes, equip ADD-ON modules, enter tournaments, and chase Old Midnight with Bram.</p></div>' +
      '<button class="menuBtn primary" id="howFish"><span class="ic">🎣</span><span>Start fishing</span></button>';
    wireBack(); $('howFish').onclick = function(){ startFishing(false); };
  }
  function statsScreen() {
    mode = 'menu'; showChrome(false);
    var s = save.stats;
    var boxes = [['Level', level()], ['Species', collectedCount() + '/' + D.SPECIES.length],
      ['Fish caught', s.catches], ['Total weight', s.totalWeight.toFixed(1) + ' kg'],
      ['Coins earned', '🪙 ' + Math.round(s.coinsEarned)], ['Perfect casts', s.perfectCasts],
      ['Escapes', s.escapes], ['Lines snapped', s.breaks],
      ['Tournaments', s.tournaments], ['Best tourney', s.bestTournament.toFixed(1) + ' kg']];
    screenEl.innerHTML = backBtn() + '<div class="h2">📊 My records</div><p class="hSub">' +
      (save.oldMidnight ? '👑 Old Midnight: LANDED' : '⭐ Old Midnight: still out there…') + '</p><div class="statGrid">' +
      boxes.map(function(b){ return '<div class="statBox"><div class="v">' + b[1] + '</div><div class="k">' + b[0].toUpperCase() + '</div></div>'; }).join('') + '</div>';
    wireBack();
  }

  /* ---------------- fishing flow ---------------- */
  function startFishing(isTourney) {
    mode = 'fishing'; screenEl.innerHTML = ''; showChrome(true);
    save.seenIntro = true; store();
    phase = 'idle'; holding = false;
    if (!isTourney) tourney = null;
    updateHud();
  }
  function beginCharge() {
    if (phase !== 'idle') return;
    phase = 'charging'; cast.power = 0; cast.dir = 1; audio();
  }
  function releaseCast() {
    if (phase !== 'charging') return;
    var p = cast.power;
    cast.perfect = p >= 68 && p <= 88;
    cast.dist01 = D.clamp((p / 100) * stats().castPower, 0.06, 1);
    save.stats.casts++; if (cast.perfect) save.stats.perfectCasts++;
    if (save.stats.casts % 4 === 0) save.phase = (save.phase + 1) % D.PHASES.length;
    store(); sfx.cast();
    var tip = window.__rodTip || { x: W * 0.4, y: H * 0.35 }, bp = bobberPos();
    cast.fromX = tip.x; cast.fromY = tip.y; cast.toX = bp.x; cast.toY = bp.y; cast.t = 0;
    phase = 'flight';
    if (cast.perfect) { floater(W * 0.55, H * 0.34, 'PERFECT CAST! ✨', '#ffe45e'); }
    else if (p > 94) floater(W * 0.55, H * 0.34, 'Too much power!', '#ffb37d');
    updateHud();
  }
  function landCast() {
    phase = 'waiting';
    var bp = bobberPos(); splash(bp.x, bp.y, 14, 0.8); sfx.plop();
    wait.species = D.pickSpecies(save, save.lakeId, cast.dist01, cast.perfect);
    wait.weight = D.rollWeight(wait.species, null, cast.perfect);
    wait.t = 0;
    wait.biteAt = (2.2 + Math.random() * 3.6) * stats().biteSpeed * (cast.perfect ? 0.8 : 1);
    wait.nibbles = [wait.biteAt * (0.35 + Math.random() * 0.2), wait.biteAt * (0.68 + Math.random() * 0.18)];
    wait.nibbleDip = 0; wait.scared = 0;
    if (stats().sonar) {
      var size = wait.weight > wait.species.maxW * 0.62 ? 'HUGE' : wait.weight > wait.species.maxW * 0.32 ? 'good size' : 'small';
      toast('📡 Sonar: something ' + size + ' is circling…');
    }
  }
  function tryHook() {
    if (phase === 'waiting') {
      wait.scared++;
      if (wait.scared >= 2) { fishGone('💨 Scared it off! Wait for the ! next time.'); }
      else { wait.biteAt += 1.6; toast('😬 Too soon! Wait for the bobber to plunge…'); sfx.nibble(); }
      return;
    }
    if (phase !== 'bite') return;
    var quality = wait.biteT < stats().biteWindow * 0.38 ? 'perfect' : 'good';
    phase = 'reeling'; sfx.hook(); sfx.splash(true);
    var bp = bobberPos(); splash(bp.x, bp.y, 30, 1.3);
    fight.tension = quality === 'perfect' ? 42 : 58;
    fight.startDist = fight.distance = 8 + cast.dist01 * 15 + wait.weight * 0.45;
    fight.over = 0; fight.slack = 0; fight.t = 0; fight.seed = Math.random() * 3; fight.mode = 'calm';
    fight.hookQuality = quality;
    floater(bp.x, bp.y - H * 0.07, quality === 'perfect' ? 'PERFECT HOOK! 🪝' : 'HOOKED! 🪝', '#5ee8a8');
  }
  function fishGone(msg) {
    phase = 'idle'; save.stats.escapes++; save.xp += 2; store(); sfx.sad(); toast(msg); updateHud();
    checkTourneyEnd();
  }
  function lineBroken() {
    phase = 'idle'; save.stats.breaks++; save.xp += 2; store(); sfx.snap(); sfx.splash(true);
    var bp = bobberPos(); splash(fight.fishX || bp.x, fight.fishY || bp.y, 26, 1.2);
    toast('💥 Line snapped! Ease off in the red — a stronger line helps.'); updateHud();
    checkTourneyEnd();
  }
  function landedFish() {
    phase = 'caught'; sfx.splash(true);
    splash(dockX() + W * 0.18, horizonY() + H * 0.16, 42, 1.5);
    var sp = wait.species, w = wait.weight;
    var prevLevel = level();
    var entry = save.collection[sp.id];
    var isNew = !entry, isRecord = entry ? w > entry.best : false;
    save.collection[sp.id] = { count: (entry ? entry.count : 0) + 1,
      best: Math.max(entry ? entry.best : 0, w), total: (entry ? entry.total : 0) + w };
    if (isNew) save.stats.newSpecies++;
    save.stats.catches++; save.stats.totalWeight += w;
    var xpGain = D.fishXp(sp, w, isNew) + (fight.hookQuality === 'perfect' ? 6 : 0) + (cast.perfect ? 6 : 0);
    save.xp += xpGain;
    if (sp.id === 'old-midnight') save.oldMidnight = true;
    /* quest */
    var questDone = null, q = D.QUESTS[save.questStage];
    var qr = D.questOnCatch(save, sp, w, save.lakeId);
    save.questProgress = qr.progress;
    if (qr.complete && q.kind !== 'done') {
      questDone = q; save.coins += q.reward; save.stats.coinsEarned += q.reward;
      save.questStage++; save.questProgress = 0;
      submitPassport(w * 100, save.questStage >= 6 ? 3 : 1, 40, 10, save.questStage >= 6);
    }
    if (tourney) { tourney.total += w; tourney.fish++; tourney.pauseStart = performance.now(); }
    lastCatch = { sp: sp, weight: w, isNew: isNew, isRecord: isRecord, xp: xpGain,
      value: D.fishValue(sp, w, save), questDone: questDone, leveled: level() > prevLevel, level: level() };
    store(); updateHud();
    setTimeout(showCatch, 850);
  }
  function showCatch() {
    if (phase !== 'caught') return;
    mode = 'result'; showChrome(false); sfx.fanfare();
    var lc = lastCatch, sp = lc.sp;
    var html = '<div class="catchPop">' +
      (lc.isNew ? '<div class="newBadge">✨ NEW SPECIES!</div>' : lc.isRecord ? '<div class="newBadge">🏆 NEW RECORD!</div>' : '') +
      '<br><canvas id="catchCanvas" width="440" height="220"></canvas>' +
      '<div class="catchName">' + esc(sp.name) + '</div>' +
      '<div style="font-weight:900;color:' + D.RARITY[sp.rarity].color + ';letter-spacing:.1em">' +
        D.RARITY[sp.rarity].label.toUpperCase() + ' · ' + lc.weight.toFixed(2) + ' kg</div>' +
      '<p class="hSub" style="margin:8px 6px">' + esc(sp.desc) + '</p>' +
      '<div class="card" style="text-align:left"><p>⭐ +' + lc.xp + ' XP' +
      (lc.leveled ? ' · <b style="color:#5ee8a8">LEVEL ' + lc.level + '!</b>' : '') +
      (tourney ? '<br>🏆 Tournament total: <b>' + tourney.total.toFixed(1) + ' kg</b> (' + tourney.fish + ' fish)' : '') +
      (lc.questDone ? '<br>⭐ Quest complete: <b>' + esc(lc.questDone.title) + '</b> +' + '🪙 ' + lc.questDone.reward +
        '<br><span style="color:#ffe9a8">🧔‍♂️ Bram: ' + esc(D.QUESTS[save.questStage].bram) + '</span>' : '') +
      '</p></div>' +
      '<div class="btnRow"><button class="smallBtn gold" id="sellBtn" style="font-size:16px;padding:16px 8px">📦 Keep in livewell</button>' +
      '<button class="smallBtn" id="releaseBtn" style="font-size:16px;padding:16px 8px">💙 Release · +XP</button></div>' +
      '<p class="hSub" style="margin-top:10px">Collection ' + collectedCount() + '/' + D.SPECIES.length + ' · 🪙 ' + save.coins + '</p></div>';
    screenEl.innerHTML = html; screenEl.scrollTop = 0;
    var cv = $('catchCanvas'), c2 = cv.getContext('2d'), t0 = performance.now();
    (function animFish() {
      if (!$('catchCanvas')) return;
      var tt = (performance.now() - t0) / 1000;
      c2.clearRect(0, 0, 440, 220);
      var glow = c2.createRadialGradient(220, 110, 10, 220, 110, 190);
      glow.addColorStop(0, 'rgba(140,210,255,.35)'); glow.addColorStop(1, 'rgba(140,210,255,0)');
      c2.fillStyle = glow; c2.fillRect(0, 0, 440, 220);
      drawFish(c2, sp, 220, 110 + Math.sin(tt * 2.2) * 7, 320, { t: tt, rot: Math.sin(tt * 2.2) * 0.05 });
      requestAnimationFrame(animFish);
    })();
    $('sellBtn').onclick = function () { resolveCatch('keep'); };
    $('releaseBtn').onclick = function () { resolveCatch('release'); };
    if (lc.leveled) { sfx.level();
      var unlocked = D.LAKES.filter(function(l){ return l.unlockLevel === lc.level; });
      if (unlocked.length) setTimeout(function(){ toast('🗺️ New lake unlocked: ' + unlocked[0].name + (unlocked[0].addon ? ' (ADD-ON)' : '') + '!', 3400); }, 500);
    }
  }
  function resolveCatch(choice) {
    var lc = lastCatch;
    if (!lc || lc.resolved) return true; /* exactly once: no dup lot/coins/XP */
    if (choice === 'keep' && window.HarborBridge) {
      var r = window.HarborBridge.landCatch(lc.sp, lc.weight);
      if (!r.ok) { toast(r.reason === 'capacity' ? '📦 Livewell full! Return to harbor (⌂) to unload, or release.' : '⚠️ ' + r.reason); return false; }
      lc.resolved = true; sfx.coin(); toast('📦 In livewell — sell at the harbor auction');
    } else if (choice === 'keep') {
      lc.resolved = true; save.coins += lc.value; save.stats.coinsEarned += lc.value; store(); sfx.coin();
      toast('🪙 +' + lc.value + ' coins');
    } else {
      lc.resolved = true;
      var bonus = Math.max(4, Math.round(lc.xp * 0.5)); save.xp += bonus; store(); sfx.click();
      toast('💙 Released · +' + bonus + ' XP');
    }
    if (mode === 'result' || phase === 'caught') afterCatch();
    return true;
  }
  /* Leaving with an unresolved landed fish: keep it (release if hold full)
     so progress neither vanishes nor can be claimed twice on return. */
  function resolveOnLeave() {
    if (lastCatch && !lastCatch.resolved && (phase === 'caught' || mode === 'result'))
      if (!resolveCatch('keep')) resolveCatch('release');
    store();
  }
  window.addEventListener('pagehide', resolveOnLeave);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') resolveOnLeave(); });
  function afterCatch() {
    if (tourney && tourney.pauseStart) { tourney.endsAt += performance.now() - tourney.pauseStart; tourney.pauseStart = 0; }
    phase = 'idle'; mode = 'fishing'; screenEl.innerHTML = ''; showChrome(true); updateHud();
    checkTourneyEnd();
  }

  /* ---------------- tournament ---------------- */
  function tourneyScreen() {
    mode = 'menu'; showChrome(false);
    screenEl.innerHTML = backBtn() + '<div class="h2">🏆 Midnight Tournament</div>' +
      '<p class="hSub">75 seconds at ' + esc(lake().name) + '. Biggest <b>total weight</b> wins. Five rivals fish against you live.</p>' +
      '<div class="card"><h3>🎣 How it works</h3><p>Every fish you land adds its weight. Small fish still count — keep casting! ' +
      'Medals: 🥇 1st · 🥈 2nd · 🥉 3rd, plus coins for your total weight. Best: ' + save.stats.bestTournament.toFixed(1) + ' kg' +
      (save.medals.tournament ? ' · ' + D.medalName(save.medals.tournament) : '') + '</p></div>' +
      '<button class="menuBtn primary" id="tStart"><span class="ic">🏆</span><span>Start tournament<span class="sub">' + esc(lake().name) + ' · 75 seconds</span></span></button>' +
      '<button class="menuBtn" id="tLake"><span class="ic">🗺️</span><span>Change lake first<span class="sub">Bigger lakes = bigger totals (rivals scale too)</span></span></button>';
    wireBack();
    $('tStart').onclick = function () {
      tourney = { total: 0, fish: 0, endsAt: performance.now() + 75000, pausedAt: 0,
        aiFinal: D.aiTournamentScores(save.lakeId, 75) };
      sfx.fanfare(); toast('🏆 Tournament started — 75 seconds!'); startFishing(true);
    };
    $('tLake').onclick = lakesScreen;
  }
  function tourneyTimeLeft() { return tourney ? Math.max(0, Math.ceil((tourney.endsAt - performance.now()) / 1000)) : 0; }
  function checkTourneyEnd() {
    if (!tourney || tourneyTimeLeft() > 0 || phase === 'reeling' || phase === 'caught') return;
    var t = tourney; tourney = null;
    var res = D.tournamentResult(t.total, t.aiFinal);
    save.stats.tournaments++;
    save.stats.bestTournament = Math.max(save.stats.bestTournament, t.total);
    save.coins += res.coins; save.stats.coinsEarned += res.coins;
    save.xp += [10, 30, 55, 90][res.medal];
    if (res.medal > (save.medals.tournament || 0)) save.medals.tournament = res.medal;
    store();
    submitPassport(t.total * 100, res.medal, [10,30,55,90][res.medal], res.medal * 5, true);
    mode = 'result'; showChrome(false);
    if (res.medal === 3) sfx.fanfare(); else sfx.buy();
    screenEl.innerHTML = '<div class="h2" style="text-align:center">🏆 Tournament over!</div>' +
      '<p class="hSub" style="text-align:center">You placed <b>#' + res.rank + '</b> with ' + t.total.toFixed(1) + ' kg (' + t.fish + ' fish)' +
      (res.medal ? ' · ' + D.medalName(res.medal) : '') + '<br>🪙 +' + res.coins + ' coins</p>' +
      res.board.map(function (e, i) {
        return '<div class="boardRow' + (e.you ? ' you' : '') + '"><span class="rk">' + ['🥇','🥈','🥉','4','5','6'][i] + '</span>' +
          esc(e.name) + '<span class="tot">' + e.total.toFixed(1) + ' kg</span></div>';
      }).join('') +
      '<button class="menuBtn primary" id="tAgain" style="margin-top:12px"><span class="ic">🏆</span><span>Fish another tournament</span></button>' +
      '<button class="menuBtn" id="tHome"><span class="ic">⌂</span><span>Back to dock</span></button>';
    $('tAgain').onclick = tourneyScreen; $('tHome').onclick = menuScreen;
  }

  /* ---------------- input ---------------- */
  function pressDown(e) {
    if (mode !== 'fishing') return;
    if (e && e.preventDefault) e.preventDefault();
    audio(); holding = true; bigBtn.classList.add('held');
    if (phase === 'idle') beginCharge();
    else if (phase === 'waiting' || phase === 'bite') tryHook();
  }
  function pressUp() {
    holding = false; bigBtn.classList.remove('held');
    if (mode === 'fishing' && phase === 'charging') releaseCast();
  }
  bigBtn.addEventListener('pointerdown', pressDown);
  window.addEventListener('pointerup', pressUp);
  window.addEventListener('pointercancel', pressUp);
  canvas.addEventListener('pointerdown', pressDown);
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space' && !e.repeat) { e.preventDefault(); pressDown(e); }
  });
  window.addEventListener('keyup', function (e) { if (e.code === 'Space') pressUp(); });
  $('muteBtn').onclick = function () { save.muted = !save.muted; store(); updateHud(); if (!save.muted) sfx.click(); };
  $('homeBtn').onclick = function () { sfx.click(); if (window.HarborBridge) { mode='menu'; showChrome(false); window.HarborBridge.showHarbor(); } else menuScreen(); };

  /* ---------------- main loop ---------------- */
  var lastTs = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016); lastTs = ts;
    tGlobal += dt;
    /* particles */
    particles = particles.filter(function (p) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; return p.t < p.life; });
    ripples = ripples.filter(function (r) { r.t += dt; r.r += dt * 46; return r.r < r.max; });
    floaters = floaters.filter(function (f) { f.t += dt; return f.t < 1.6; });

    if (mode === 'fishing') {
      var bp = bobberPos();
      if (phase === 'idle') {
        setPrompt(tourney ? '🏆 ' + tourneyTimeLeft() + 's · ' + tourney.total.toFixed(1) + ' kg<span class="sub">Hold CAST, release in the gold zone</span>'
          : 'Hold CAST, release in the gold zone<span class="sub">' + esc(lake().name) + ' · ' + D.PHASES[save.phase].name + ' · rare chance ' + (save.phase >= 2 ? 'high 🌌' : 'normal') + '</span>');
        setBtn('🎣 HOLD TO CAST'); meter(false); distMeter(false);
      } else if (phase === 'charging') {
        cast.power += cast.dir * dt * 118;
        if (cast.power >= 100) { cast.power = 100; cast.dir = -1; }
        if (cast.power <= 0) { cast.power = 0; cast.dir = 1; }
        setPrompt(cast.power >= 68 && cast.power <= 88 ? '✨ RELEASE NOW — PERFECT ZONE!' : 'Release in the gold zone…');
        setBtn('🎣 RELEASE!');
        meter(true, 'CAST POWER', cast.power / 100, [0.68, 0.88], Math.round(cast.power) + '%');
        distMeter(false);
      } else if (phase === 'flight') {
        cast.t += dt * 1.9;
        setPrompt(cast.perfect ? '✨ Perfect cast…' : 'Casting…'); setBtn('…', '', true); meter(false);
        if (cast.t >= 1) landCast();
      } else if (phase === 'waiting') {
        wait.t += dt; wait.nibbleDip = Math.max(0, (wait.nibbleDip || 0) - dt * 26);
        wait.nibbles = wait.nibbles.filter(function (n) {
          if (wait.t >= n) { wait.nibbleDip = 7; sfx.nibble();
            ripples.push({ x: bp.x, y: bp.y, r: 3, max: 30, t: 0 }); return false; } return true; });
        if (Math.random() < dt * 0.5) ripples.push({ x: bp.x + (Math.random()-0.5) * W * 0.2, y: bp.y + (Math.random()-0.5) * H * 0.03, r: 2, max: 24, t: 0 });
        setPrompt('Watch the bobber…<span class="sub">Nibbles are teasing you. Wait for the plunge!</span>');
        setBtn('🪝 HOOK'); meter(false); distMeter(false);
        if (wait.t >= wait.biteAt) { phase = 'bite'; wait.biteT = 0; sfx.bite(); splash(bp.x, bp.y, 18, 1); }
      } else if (phase === 'bite') {
        wait.biteT += dt;
        setPrompt('💥 IT\'S BITING — TAP HOOK!');
        setBtn('🪝 HOOK NOW!', 'bite');
        meter(true, 'HOOK WINDOW', 1 - wait.biteT / stats().biteWindow, null, '');
        if (wait.biteT > stats().biteWindow) fishGone('🐟 It slipped away… tap faster on the !');
      } else if (phase === 'reeling') {
        fight.t += dt;
        var prevMode = fight.mode;
        fight.mode = D.fishModeAt(fight.t, wait.species.fight, fight.seed);
        if (fight.mode !== prevMode) {
          if (fight.mode === 'jump') { fight.jumpT = 0; sfx.splash(true); splash(fight.fishX, horizonY() + H * 0.14, 24, 1.2); }
          if (fight.mode === 'run') { sfx.splash(false); splash(fight.fishX, fight.fishY, 14, 0.9); }
        }
        if (fight.mode === 'jump') fight.jumpT += dt * 2.4;
        var res = D.tensionStep(fight, { holding: holding, fishPower: wait.species.fight * (0.55 + Math.min(0.7, wait.weight / wait.species.maxW)), mode: fight.mode }, dt, stats());
        fight.tension = res.state.tension; fight.distance = res.state.distance;
        fight.over = res.state.over; fight.slack = res.state.slack;
        if (holding) { fight.reelClick += dt; if (fight.reelClick > 0.09) { fight.reelClick = 0; sfx.reel(); } }
        /* fish screen position from distance */
        var frac = D.clamp(fight.distance / fight.startDist, 0, 1);
        fight.fishX = dockX() + W * 0.2 + frac * W * 0.56 + Math.sin(fight.t * 2.4) * W * 0.012;
        var surfaceY = horizonY() + H * (0.1 + frac * 0.13);
        fight.fishY = fight.mode === 'jump'
          ? surfaceY - Math.sin(Math.min(1, fight.jumpT) * Math.PI) * H * 0.13
          : surfaceY + Math.sin(fight.t * 3.1) * H * 0.008;
        if (Math.random() < dt * (fight.mode === 'calm' ? 2 : 7))
          splash(fight.fishX, surfaceY, 3, 0.55);
        var warn = fight.tension > 86 ? '🔴 EASE OFF — LINE SNAPPING!'
          : fight.mode === 'jump' ? '🐟 IT JUMPS — DON\'T REEL!'
          : fight.mode === 'run' ? '💨 It runs! Let it tire, then reel'
          : fight.tension < 14 ? '⚠️ Slack line — reel or it escapes!'
          : res.inZone ? '✅ Perfect tension — keep reeling!' : 'Hold REEL · release in the red';
        setPrompt(warn + '<span class="sub">' + esc(wait.species.name) + ' · ' + wait.weight.toFixed(2) + ' kg</span>');
        setBtn(holding ? '🌀 REELING…' : '🌀 HOLD TO REEL');
        meter(true, 'LINE TENSION', fight.tension / 100, [0.32, 0.78], Math.round(fight.tension) + '%');
        distMeter(true);
        if (res.broken) lineBroken();
        else if (res.escaped) fishGone('🐟 Slack line — it shook the hook free.');
        else if (res.caught) landedFish();
      } else if (phase === 'caught') {
        setPrompt('🎉 Landed it!'); setBtn('🎉', '', true); meter(false); distMeter(false);
        fight.fishX = dockX() + W * 0.2; fight.fishY = horizonY() + H * 0.1 - Math.abs(Math.sin(tGlobal * 5)) * H * 0.03;
      }
      if (tourney) { updateHud(); checkTourneyEnd(); }
    }
    drawScene();
  }
  var prevSaveNow = window.__saveNow;
  window.__saveNow = function () { store(); if (!window.HarborBridge && prevSaveNow) prevSaveNow(); }; /* syncAngler already persists via harbor */
  window.__startFishing = function (lakeId) { if (lakeId) { save.lakeId = lakeId; store(); } startFishing(false); };
  window.__openShop = function () { shopScreen('rod'); };
  window.__openStory = function () { storyScreen(); };
  menuScreen();
  requestAnimationFrame(frame);
})();
