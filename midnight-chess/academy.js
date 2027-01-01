/* Midnight Chess Academy — walkable world around the proven chess engine.
   academy-v1 · WK-04 Specialized World Integration (Muse+ChatGPT+Grok)
   Chess is a living academy, NOT a tycoon: coaches, students, rivals,
   tournament hall, library. Engine/rules/AI in chess.js are untouched. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChessAcademy = api;
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* ================= pure world logic (node-testable) ================= */
var WORLD = { w: 1680, h: 1180 };
var ROOMS = [
  { id:'training',   name:'Training Wing',        icon:'🎓', x:40,   y:40,  w:500, h:500, floor:'#3a2a1c', rug:'#5e2f35' },
  { id:'tournament', name:'Tournament Hall',      icon:'🏆', x:580,  y:40,  w:520, h:500, floor:'#4a4238', rug:'#2f3a5e', lock:'Beat The Twins (opponent 6) to open the Tournament Hall' },
  { id:'library',    name:'Library & Clockwork Room', icon:'📚', x:1140, y:40, w:500, h:500, floor:'#33261a', rug:'#274036' },
  { id:'puzzle',     name:'Puzzle Gallery',       icon:'🧩', x:40,   y:580, w:500, h:560, floor:'#3d2c1e', rug:'#4a3560' },
  { id:'grand',      name:'Grand Hall',           icon:'♞',  x:580,  y:580, w:520, h:560, floor:'#44301e', rug:'#6e2430' },
  { id:'club',       name:'Club Room & Shop',     icon:'🛎️', x:1140, y:580, w:500, h:560, floor:'#382a1e', rug:'#5e4a1f' }
];
function roomById(id){ for (var i=0;i<ROOMS.length;i++) if (ROOMS[i].id===id) return ROOMS[i]; return null; }
function roomAt(x,y){
  for (var i=0;i<ROOMS.length;i++){ var r=ROOMS[i];
    if (x>=r.x && x<=r.x+r.w && y>=r.y && y<=r.y+r.h) return r; }
  return null;
}
function roomUnlocked(room, save){
  if (!room) return false;
  if (room.id==='tournament') return (save.unlocked||1) > 6; // beat opponent 6 (The Twins)
  return true;
}
/* wall segments (AABB). Partitions have door gaps; locked tournament doors
   get extra blockers while the hall is shut. */
function buildWalls(save){
  var T=18, W=[];
  function wall(x,y,w,h){ W.push({x:x,y:y,w:w,h:h}); }
  // outer shell
  wall(22,22,WORLD.w-44,T); wall(22,WORLD.h-40,WORLD.w-44,T);
  wall(22,22,T,WORLD.h-44); wall(WORLD.w-40,22,T,WORLD.h-44);
  // vertical partitions x=540 (training|tournament, puzzle|grand), gaps y 250-330 & 820-900
  wall(531,40,T,210); wall(531,330,T,210); wall(531,580,T,240); wall(531,900,T,240);
  // vertical partition x=1100 (tournament|library, grand|club), gaps y 250-330 & 820-900
  wall(1091,40,T,210); wall(1091,330,T,210); wall(1091,580,T,240); wall(1091,900,T,240);
  // horizontal partition y=540 (north rooms | south rooms), gaps x 250-330, 800-880, 1350-1430
  wall(40,531,210,T); wall(330,531,470,T); wall(880,531,470,T); wall(1430,531,210,T);
  if (!roomUnlocked(roomById('tournament'), save||{})){
    wall(531,250,T,80); wall(1091,250,T,80); wall(800,531,80,T); // tournament doors barred
  }
  return W;
}
function collides(x,y,r,walls){
  for (var i=0;i<walls.length;i++){ var w=walls[i];
    if (x+r>w.x && x-r<w.x+w.w && y+r>w.y && y-r<w.y+w.h) return true; }
  return false;
}
function moveAvatar(pos, dx, dy, walls, r){
  r = r||16;
  var steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/8));
  for (var i=0;i<steps;i++){
    var nx = pos.x+dx/steps, ny = pos.y+dy/steps;
    if (!collides(nx,pos.y,r,walls)) pos.x = nx;
    if (!collides(pos.x,ny,r,walls)) pos.y = ny;
  }
  pos.x = Math.max(56, Math.min(WORLD.w-56, pos.x));
  pos.y = Math.max(56, Math.min(WORLD.h-56, pos.y));
  return pos;
}
/* ---- save migration: never wipe circuit/coins/themes ---- */
var SAVE_DEFAULTS = { unlocked:1, medals:{}, addonMedals:{}, puzzleStars:{}, addonPuzzleStars:{},
  theme:'walnut', wins:0, draws:0, losses:0, muted:false, coins:0, trainingDone:{},
  ownedThemes:{}, options:{diff:2,hints:true,clock:300} };
function migrateSave(raw, backupRaw){
  var parsed=null, recovered=false;
  try { if (raw) parsed = JSON.parse(raw); } catch(e){ parsed=null; }
  if (!parsed || typeof parsed!=='object'){
    try { if (backupRaw) { parsed = JSON.parse(backupRaw); recovered = !!parsed; } } catch(e){ parsed=null; }
  }
  var save = {};
  var k;
  for (k in SAVE_DEFAULTS) save[k] = JSON.parse(JSON.stringify(SAVE_DEFAULTS[k]));
  if (parsed) for (k in parsed) save[k] = parsed[k];
  // repair types defensively, preserving every earned value that is sane
  ['medals','addonMedals','puzzleStars','addonPuzzleStars','trainingDone','ownedThemes'].forEach(function(f){
    if (!save[f] || typeof save[f]!=='object') save[f]={}; });
  if (!save.options || typeof save.options!=='object') save.options={diff:2,hints:true,clock:300};
  if (!(save.unlocked>=1)) save.unlocked=1;
  if (!(save.coins>=0)) save.coins=0;
  var ac = (save.academy && typeof save.academy==='object') ? save.academy : {};
  save.academy = { x: (ac.x>=56&&ac.x<=WORLD.w-56)?ac.x:840,
                   y: (ac.y>=56&&ac.y<=WORLD.h-56)?ac.y:1075,
                   visited: (ac.visited&&typeof ac.visited==='object')?ac.visited:{},
                   version: 1 };
  save.schema = 2;
  return { save:save, recovered:recovered };
}
/* ---- interactables ---- */
function grid(cx, cy, cols, dx, dy, n){
  var out=[];
  for (var i=0;i<n;i++) out.push({ x: cx + (i%cols)*dx, y: cy + Math.floor(i/cols)*dy });
  return out;
}
function buildInteractables(data, save){
  var items=[];
  function add(it){ items.push(it); return it; }
  var oppPos = grid(720,720,2,240,150,6).concat(grid(720,150,2,240,150,6));
  data.opponents.forEach(function(opp,i){
    var locked = i >= (save.unlocked||1);
    add({ id:'opp-'+i, kind:'opponent', index:i, addon:false, x:oppPos[i].x, y:oppPos[i].y,
      room: i<6?'grand':'tournament', face:opp.face, name:opp.name, rating:opp.rating,
      medal:(save.medals||{})[i]||0, locked:locked,
      label:(locked?'🔒 ':'♟️ ')+opp.name+' · '+opp.rating,
      reason: locked?'Beat the previous rival to challenge '+opp.name+'.':null });
  });
  var cwPos = grid(1280,150,2,220,160,4);
  var cwOpen = (save.unlocked||1) > 6;
  (data.addonOpponents||[]).forEach(function(opp,i){
    add({ id:'addon-opp-'+i, kind:'opponent', index:i, addon:true, x:cwPos[i].x, y:cwPos[i].y,
      room:'library', face:opp.face, name:opp.name, rating:opp.rating,
      medal:(save.addonMedals||{})[i]||0, locked:!cwOpen,
      label:(cwOpen?'🎁 ':'🔒 ')+opp.name+' · '+opp.rating,
      reason: cwOpen?null:'Clockwork Pack — beat opponent 6 (The Twins) to open the velvet rope.' });
  });
  var lesPos = grid(140,150,3,150,118,12);
  data.lessons.forEach(function(les,i){
    add({ id:'lesson-'+i, kind:'lesson', index:i, x:lesPos[i].x, y:lesPos[i].y, room:'training',
      face:'🎓', name:les.name, done:!!(save.trainingDone||{})[i], locked:false,
      label:(save.trainingDone&&save.trainingDone[i]?'✅ ':'🎓 ')+les.name });
  });
  var pzPos = grid(140,710,3,150,140,9);
  data.puzzles.forEach(function(pz,i){
    add({ id:'puzzle-'+i, kind:'puzzle', index:i, addon:false, x:pzPos[i].x, y:pzPos[i].y,
      room:'puzzle', face:'🧩', name:pz.name, stars:(save.puzzleStars||{})[i]||0, locked:false,
      label:'🧩 '+pz.name+' · mate in '+pz.mate });
  });
  var stars=0, k;
  for (k in (save.puzzleStars||{})) stars+=save.puzzleStars[k];
  for (k in (save.addonPuzzleStars||{})) stars+=save.addonPuzzleStars[k];
  var pz2Open = stars>=3;
  (data.addonPuzzles||[]).forEach(function(pz,i){
    add({ id:'addon-puzzle-'+i, kind:'puzzle', index:i, addon:true, x:110+i*120, y:1095,
      room:'puzzle', face:'🧩', name:pz.name, stars:(save.addonPuzzleStars||{})[i]||0, locked:!pz2Open,
      label:(pz2Open?'🎁 ':'🔒 ')+pz.name+' · mate in '+pz.mate,
      reason: pz2Open?null:'Puzzle Pack II — earn 3 puzzle stars to unlock.' });
  });
  add({ id:'coach', kind:'coach', x:290, y:92, room:'training', face:'🧑‍🏫', name:'Coach Miriam',
        label:'🧑‍🏫 Coach Miriam — next lesson', locked:false });
  add({ id:'director', kind:'director', x:840, y:648, room:'grand', face:'🎩', name:'Director Ansel',
        label:'🎩 Director Ansel — next rival', locked:false });
  add({ id:'archivist', kind:'archivist', x:1390, y:452, room:'library', face:'🦉', name:'Archivist Wren',
        label:'🦉 Archivist Wren — study collection', locked:false });
  add({ id:'shop', kind:'shop', x:1390, y:700, room:'club', face:'🛎️', name:'Theme Shop',
        label:'🛎️ Board-theme shop (earned coins)', locked:false });
  add({ id:'trophy', kind:'trophy', x:1390, y:622, room:'club', face:'🏆', name:'Trophy Wall',
        label:'🏆 Trophy & stats wall', locked:false });
  add({ id:'free', kind:'free', x:1260, y:905, room:'club', face:'♟️', name:'Free Play Table',
        label:'♟️ Free play vs computer', locked:false });
  add({ id:'twoplayer', kind:'twoplayer', x:1520, y:905, room:'club', face:'👥', name:'Two-Player Table',
        label:'👥 2 players, same device', locked:false });
  add({ id:'options', kind:'options', x:1390, y:1055, room:'club', face:'⚙️', name:'Options Desk',
        label:'⚙️ Options & add-ons', locked:false });
  return items;
}
function nearestInteractable(items, x, y, radius){
  radius = radius||105;
  var best=null, bd=1e18;
  items.forEach(function(it){
    var d=(it.x-x)*(it.x-x)+(it.y-y)*(it.y-y);
    if (d<bd){ bd=d; best=it; }
  });
  return (best && bd<=radius*radius) ? best : null;
}
function nextObjective(data, save){
  var i;
  for (i=0;i<data.opponents.length;i++){
    if (!((save.medals||{})[i]>=2)){
      if (i < (save.unlocked||1))
        return { kind:'opponent', index:i, targetId:'opp-'+i,
                 text:'Next: challenge '+data.opponents[i].name+' ('+data.opponents[i].rating+') in the '+(i<6?'Grand Hall':'Tournament Hall') };
      break;
    }
  }
  for (i=0;i<data.lessons.length;i++)
    if (!(save.trainingDone||{})[i])
      return { kind:'lesson', index:i, targetId:'lesson-'+i,
               text:'Next: lesson “'+data.lessons[i].name+'” in the Training Wing' };
  for (i=0;i<data.puzzles.length;i++)
    if (!((save.puzzleStars||{})[i]>=3))
      return { kind:'puzzle', index:i, targetId:'puzzle-'+i,
               text:'Next: puzzle “'+data.puzzles[i].name+'” in the Puzzle Gallery' };
  return { kind:'trophy', targetId:'trophy',
           text:'Circuit complete, Grandmaster. Visit the Trophy Wall in the Club Room 🏆' };
}

var core = { WORLD:WORLD, ROOMS:ROOMS, roomById:roomById, roomAt:roomAt, roomUnlocked:roomUnlocked,
  buildWalls:buildWalls, collides:collides, moveAvatar:moveAvatar, migrateSave:migrateSave,
  buildInteractables:buildInteractables, nearestInteractable:nearestInteractable,
  nextObjective:nextObjective, SAVE_DEFAULTS:SAVE_DEFAULTS };
if (typeof document==='undefined') return core;

/* ================= browser world ================= */
var canvas, ctx, hintEl, promptEl, roomEl, joyEl, knobEl, actBtn;
var active=false, raf=0, lastT=0, items=[], walls=[], students=[], cam={x:840,y:900};
var avatar={x:840,y:1075,vx:0,vy:0,dir:1,walk:0};
var keys={}, joy={on:false,dx:0,dy:0,id:null}, near=null, objective=null;
var audioCtx=null, roomTone=null, tickTimer=0, lastRoom='', saveTimer=0;

function MC(){ return window.MidnightChess; }
function refresh(){
  var mc=MC(); if(!mc) return;
  items = buildInteractables(mc.data, mc.save);
  walls = buildWalls(mc.save);
  objective = nextObjective(mc.data, mc.save);
  if (hintEl) hintEl.textContent = '🧭 ' + objective.text;
}
function setActive(on){
  active = !!on;
  if (active){ refresh(); lastT=performance.now(); cancelAnimationFrame(raf); raf=requestAnimationFrame(frame); }
  else { cancelAnimationFrame(raf); stopAmbience(); persistPos(); }
}
function persistPos(){
  var mc=MC(); if(!mc) return;
  mc.save.academy = mc.save.academy||{};
  mc.save.academy.x = Math.round(avatar.x); mc.save.academy.y = Math.round(avatar.y);
  var r=roomAt(avatar.x,avatar.y);
  if (r){ mc.save.academy.visited=mc.save.academy.visited||{}; mc.save.academy.visited[r.id]=true; }
  mc.persist();
}
/* ---- ambience: quiet hall tone + tournament clock tick ---- */
function startAmbience(){
  var mc=MC(); if(!mc || mc.save.muted || roomTone) return;
  try{
    audioCtx = audioCtx || new (window.AudioContext||window.webkitAudioContext)();
    var len=audioCtx.sampleRate*2, buf=audioCtx.createBuffer(1,len,audioCtx.sampleRate);
    var d=buf.getChannelData(0), last=0;
    for (var i=0;i<len;i++){ var w=Math.random()*2-1; last=(last+0.02*w)/1.02; d[i]=last*3.2; }
    var src=audioCtx.createBufferSource(); src.buffer=buf; src.loop=true;
    var f=audioCtx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=320;
    var g=audioCtx.createGain(); g.gain.value=0.016;
    src.connect(f); f.connect(g); g.connect(audioCtx.destination); src.start();
    roomTone={src:src,g:g};
  }catch(e){}
}
function stopAmbience(){
  if (roomTone){ try{roomTone.src.stop();}catch(e){} roomTone=null; }
  if (tickTimer){ clearInterval(tickTimer); tickTimer=0; }
}
function clockTick(){
  var mc=MC(); if(!mc||mc.save.muted||!audioCtx) return;
  var r=roomAt(avatar.x,avatar.y);
  if (!r || (r.id!=='tournament' && r.id!=='library')) return;
  try{
    var o=audioCtx.createOscillator(), g=audioCtx.createGain();
    o.type='square'; o.frequency.value=1900;
    g.gain.setValueAtTime(0.012,audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001,audioCtx.currentTime+0.045);
    o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+0.05);
  }catch(e){}
}
/* ---- interaction ---- */
function interact(it){
  var mc=MC(); if(!mc||!it) return;
  startAmbience(); persistPos();
  if (it.locked){ mc.showModal('<div class="face">🔒</div><h2>'+it.name+'</h2><p>'+(it.reason||'Locked for now.')+
    '</p><button class="bigbtn" id="acOk">Keep exploring</button>');
    document.getElementById('acOk').onclick=mc.hideModal; return; }
  if (it.kind==='opponent') mc.startOpponent(it.index, it.addon, true);
  else if (it.kind==='lesson') mc.startLesson(it.index, true);
  else if (it.kind==='puzzle') mc.startPuzzle(it.index, it.addon, true);
  else if (it.kind==='coach'){
    var n=objective&&objective.kind==='lesson'?objective.index:0; mc.startLesson(n,true); }
  else if (it.kind==='director'){
    var o=objective&&objective.kind==='opponent'?objective.index:Math.min(11,(mc.save.unlocked||1)-1);
    mc.startOpponent(o,false,true); }
  else if (it.kind==='archivist'){
    mc.showModal('<div class="face">🦉</div><h2>Archivist Wren</h2><p>“Study collections open as you climb, dear. '+
      'Puzzle stars: <b>'+mc.puzzleStarTotal()+'</b> · Lessons done: <b>'+
      Object.keys(mc.save.trainingDone||{}).length+'/'+mc.data.lessons.length+'</b>. '+
      'The Clockwork Pack waits behind the velvet rope — beat The Twins to meet them.”</p>'+
      '<button class="bigbtn" id="acOk">Thank you, Wren</button>');
    document.getElementById('acOk').onclick=mc.hideModal; }
  else if (it.kind==='shop' || it.kind==='options') mc.showTab('options');
  else if (it.kind==='free' || it.kind==='twoplayer') mc.showTab('free');
  else if (it.kind==='trophy'){
    var beaten=Object.keys(mc.save.medals||{}).filter(function(k){return mc.save.medals[k]>=2;}).length;
    mc.showModal('<div class="face">🏆</div><h2>Trophy Wall</h2><p>Circuit <b>'+beaten+'/12</b> rivals beaten<br>'+
      'W <b>'+mc.save.wins+'</b> · D <b>'+mc.save.draws+'</b> · L <b>'+mc.save.losses+'</b><br>'+
      '🪙 <b>'+(mc.save.coins||0)+'</b> coins · Puzzle stars <b>'+mc.puzzleStarTotal()+'</b><br>'+
      'Lessons <b>'+Object.keys(mc.save.trainingDone||{}).length+'/'+mc.data.lessons.length+'</b></p>'+
      '<button class="bigbtn" id="acOk">Back to the hall</button>');
    document.getElementById('acOk').onclick=mc.hideModal; }
}
/* ---- drawing ---- */
function resize(){
  var wrap=canvas.parentElement, dpr=Math.min(2,window.devicePixelRatio||1);
  var w=wrap.clientWidth, h=Math.min(Math.round(window.innerHeight*0.68),620);
  canvas.style.height=h+'px';
  canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  canvas._w=w; canvas._h=h;
}
function drawBoardTable(x,y,s,glow){
  ctx.save(); ctx.translate(x,y);
  ctx.fillStyle='rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0,s*0.62,s*0.72,s*0.2,0,0,7); ctx.fill();
  ctx.fillStyle='#4a2f18'; roundRect(-s/2,-s/2,s,s,7); ctx.fill();
  ctx.strokeStyle=glow?'#f5c451':'#8a6238'; ctx.lineWidth=glow?3:2; ctx.stroke();
  var c=s/8;
  for (var i=0;i<8;i++)for(var j=0;j<8;j++){
    ctx.fillStyle=(i+j)%2?'#96693f':'#f0d9b5';
    ctx.fillRect(-s/2+4+i*(s-8)/8,-s/2+4+j*(s-8)/8,(s-8)/8,(s-8)/8); }
  ctx.fillStyle='#17130f'; ctx.font=(c*0.95)+'px Georgia'; ctx.textAlign='center';
  ctx.fillText('♞',0,c*0.35);
  ctx.restore();
}
function roundRect(x,y,w,h,r){
  ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath();
}
function drawPerson(x,y,face,label,opts){
  opts=opts||{};
  ctx.save(); ctx.translate(x,y);
  ctx.fillStyle='rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(0,20,17,6,0,0,7); ctx.fill();
  var bob=opts.walk?Math.sin(opts.walk)*2:Math.sin(performance.now()/700+x)*1.2;
  ctx.fillStyle=opts.coat||'#2c3560'; roundRect(-13,-6+bob,26,28,9); ctx.fill();
  ctx.strokeStyle=opts.ring||'#c9932b'; ctx.lineWidth=2; ctx.stroke();
  ctx.font='24px serif'; ctx.textAlign='center'; ctx.fillText(face,0,-12+bob);
  if (label){
    ctx.font='bold 12px Georgia';
    var w=ctx.measureText(label).width+14;
    ctx.fillStyle='rgba(10,12,26,.82)'; roundRect(-w/2,-52+bob,w,19,9); ctx.fill();
    ctx.fillStyle='#f3ead2'; ctx.fillText(label,0,-38+bob);
  }
  ctx.restore();
}
function draw(){
  var mc=MC(); if(!mc) return;
  var vw=canvas._w, vh=canvas._h;
  cam.x += (avatar.x-cam.x)*0.12; cam.y += (avatar.y-cam.y)*0.12;
  var ox=Math.max(0,Math.min(WORLD.w-vw,cam.x-vw/2));
  var oy=Math.max(0,Math.min(WORLD.h-vh,cam.y-vh/2));
  if (WORLD.w<vw) ox=(WORLD.w-vw)/2;
  if (WORLD.h<vh) oy=(WORLD.h-vh)/2;
  ctx.fillStyle='#14100c'; ctx.fillRect(0,0,vw,vh);
  ctx.save(); ctx.translate(-ox,-oy);
  // rooms: walnut planks, rugs, marble tournament hall
  ROOMS.forEach(function(r){
    var locked=!roomUnlocked(r,mc.save);
    ctx.fillStyle=r.floor; ctx.fillRect(r.x,r.y,r.w,r.h);
    ctx.strokeStyle='rgba(0,0,0,.25)'; ctx.lineWidth=1;
    for (var px=r.x+34;px<r.x+r.w;px+=34){ ctx.beginPath(); ctx.moveTo(px,r.y); ctx.lineTo(px,r.y+r.h); ctx.stroke(); }
    if (r.id==='tournament'){ ctx.strokeStyle='rgba(220,228,245,.14)';
      for (var mx=r.x+62;mx<r.x+r.w;mx+=62){ ctx.beginPath(); ctx.moveTo(mx,r.y); ctx.lineTo(mx,r.y+r.h); ctx.stroke(); } }
    ctx.fillStyle=r.rug; roundRect(r.x+70,r.y+64,r.w-140,r.h-128,18); ctx.fill();
    ctx.strokeStyle='rgba(245,196,81,.35)'; ctx.lineWidth=2; ctx.stroke();
    // lamp pools
    [[r.x+90,r.y+80],[r.x+r.w-90,r.y+80],[r.x+r.w/2,r.y+r.h-80]].forEach(function(p){
      var g=ctx.createRadialGradient(p[0],p[1],8,p[0],p[1],150);
      g.addColorStop(0,'rgba(255,205,110,.30)'); g.addColorStop(1,'rgba(255,205,110,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(p[0],p[1],150,0,7); ctx.fill();
      ctx.fillStyle='#ffd98a'; ctx.beginPath(); ctx.arc(p[0],p[1],5,0,7); ctx.fill(); });
    ctx.font='bold 21px Georgia'; ctx.textAlign='center';
    ctx.fillStyle=locked?'rgba(200,205,225,.55)':'rgba(245,196,81,.92)';
    ctx.fillText(r.icon+' '+r.name+(locked?' 🔒':''), r.x+r.w/2, r.y+36);
    if (locked){ ctx.fillStyle='rgba(8,10,22,.45)'; ctx.fillRect(r.x,r.y,r.w,r.h);
      ctx.font='15px Georgia'; ctx.fillStyle='#e8dfc8';
      ctx.fillText(r.lock, r.x+r.w/2, r.y+r.h/2); }
  });
  // library shelves + clockwork rope + club counter
  ctx.fillStyle='#241608';
  for (var s=0;s<5;s++){ ctx.fillRect(1162+s*96,52,84,26);
    for (var b=0;b<7;b++){ ctx.fillStyle=['#7a2e35','#2e4a6e','#3c5e3a','#8a6238','#5e3560'][b%5];
      ctx.fillRect(1168+s*96+b*11,57,8,16); } ctx.fillStyle='#241608'; }
  if (!((mc.save.unlocked||1)>6)){
    ctx.strokeStyle='#a32333'; ctx.lineWidth=5; ctx.beginPath();
    ctx.moveTo(1180,392); ctx.quadraticCurveTo(1390,420,1600,392); ctx.stroke();
    ctx.fillStyle='#c9932b'; [1180,1390,1600].forEach(function(x){ctx.beginPath();ctx.arc(x,392,7,0,7);ctx.fill();});
  }
  // wall clocks (tournament + library), hands move, tick in ambience
  [[840,86],[1390,86]].forEach(function(p){
    ctx.fillStyle='#f3ead2'; ctx.beginPath(); ctx.arc(p[0],p[1],24,0,7); ctx.fill();
    ctx.strokeStyle='#8a6238'; ctx.lineWidth=4; ctx.stroke();
    var t=new Date(), ma=t.getMinutes()/60*Math.PI*2, ha=((t.getHours()%12)+t.getMinutes()/60)/12*Math.PI*2;
    ctx.strokeStyle='#241608'; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(p[0],p[1]);
    ctx.lineTo(p[0]+Math.sin(ha)*12,p[1]-Math.cos(ha)*12); ctx.stroke();
    ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(p[0],p[1]);
    ctx.lineTo(p[0]+Math.sin(ma)*18,p[1]-Math.cos(ma)*18); ctx.stroke(); });
  // walls
  ctx.fillStyle='#2a1c10';
  walls.forEach(function(w){ ctx.fillRect(w.x,w.y,w.w,w.h);
    ctx.fillStyle='rgba(245,196,81,.16)'; ctx.fillRect(w.x,w.y,w.w,3); ctx.fillStyle='#2a1c10'; });
  // interactables
  items.forEach(function(it){
    var isNear = near && near.id===it.id;
    var isGoal = objective && objective.targetId===it.id;
    if (isGoal){ var pu=1+Math.sin(performance.now()/280)*0.12;
      ctx.strokeStyle='rgba(245,196,81,.95)'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(it.x,it.y+6,52*pu,0,7); ctx.stroke(); }
    if (it.kind==='opponent'){
      drawBoardTable(it.x,it.y+16,74,isNear);
      drawPerson(it.x,it.y-34,it.locked?'🔒':it.face,
        it.name+' · '+it.rating+(it.medal?' '+'🥉🥈🥇'[it.medal-1]:''),
        {coat:it.locked?'#3a3f52':'#4a2432'});
    } else if (it.kind==='lesson'){
      drawBoardTable(it.x,it.y,58,isNear);
      ctx.font='17px Georgia'; ctx.textAlign='center'; ctx.fillStyle='#f3ead2';
      ctx.fillText(it.done?'✅':'🎓',it.x,it.y-40);
    } else if (it.kind==='puzzle'){
      ctx.fillStyle='#241608'; ctx.fillRect(it.x-16,it.y+8,32,34);
      ctx.fillStyle='#c9932b'; ctx.fillRect(it.x-20,it.y+4,40,7);
      drawBoardTable(it.x,it.y-14,52,isNear);
      ctx.font='bold 13px Georgia'; ctx.textAlign='center'; ctx.fillStyle='#f5c451';
      ctx.fillText(it.locked?'🔒':'★'.repeat(it.stars)+'☆'.repeat(3-it.stars),it.x,it.y+58);
    } else if (it.kind==='shop'){
      ctx.fillStyle='#4a2f18'; roundRect(it.x-95,it.y-16,190,44,8); ctx.fill();
      ctx.strokeStyle='#c9932b'; ctx.stroke();
      drawPerson(it.x,it.y-52,'🧑‍💼','Theme Shop · 🪙 '+(mc.save.coins||0),{coat:'#274036'});
    } else if (it.kind==='trophy'){
      ctx.fillStyle='#241608'; roundRect(it.x-110,it.y-30,220,52,8); ctx.fill();
      ctx.strokeStyle='#c9932b'; ctx.stroke();
      ctx.font='26px serif'; ctx.textAlign='center';
      ctx.fillText('🏆 🥇 🥈 🥉 ♞',it.x,it.y+4);
    } else if (it.kind==='free'||it.kind==='twoplayer'){
      drawBoardTable(it.x,it.y,84,isNear);
      ctx.font='bold 13px Georgia'; ctx.textAlign='center'; ctx.fillStyle='#f3ead2';
      ctx.fillText(it.name,it.x,it.y-58);
    } else {
      drawPerson(it.x,it.y,it.face,it.name,{coat:'#233a4a'});
    }
  });
  // wandering students
  students.forEach(function(st){ drawPerson(st.x,st.y,st.face,null,{coat:st.coat,walk:st.walk}); });
  // avatar (G)
  drawPerson(avatar.x,avatar.y,'🧑','G',{coat:'#6e2430',ring:'#f5c451',walk:avatar.walk});
  ctx.restore();
  // objective arrow at screen edge / above avatar
  if (objective){
    var tgt=null; items.forEach(function(it){ if(it.id===objective.targetId) tgt=it; });
    if (tgt){
      var sx=tgt.x-ox, sy=tgt.y-oy;
      if (sx<-20||sx>vw+20||sy<-20||sy>vh+20){
        var ax=avatar.x-ox, ay=avatar.y-oy-56;
        var ang=Math.atan2(sy-ay,sx-ax);
        ctx.save(); ctx.translate(ax+Math.cos(ang)*34,ay+Math.sin(ang)*34); ctx.rotate(ang);
        ctx.fillStyle='#f5c451'; ctx.beginPath(); ctx.moveTo(11,0); ctx.lineTo(-7,-7); ctx.lineTo(-7,7);
        ctx.closePath(); ctx.fill(); ctx.restore();
      }
    }
  }
}
function frame(t){
  if (!active) return;
  var dt=Math.min(0.05,(t-lastT)/1000||0.016); lastT=t;
  var dx=0,dy=0;
  if (keys.left)dx-=1; if(keys.right)dx+=1; if(keys.up)dy-=1; if(keys.down)dy+=1;
  dx+=joy.dx; dy+=joy.dy;
  var m=Math.hypot(dx,dy);
  if (m>0.12){
    var sp=235*Math.min(1,m);
    moveAvatar(avatar,dx/m*sp*dt,dy/m*sp*dt,walls,16);
    avatar.walk+=dt*11; avatar.dir=dx<0?-1:1;
    saveTimer+=dt; if (saveTimer>2){ saveTimer=0; persistPos(); }
  }
  // students patrol between waypoints
  students.forEach(function(st){
    var wp=st.path[st.i], ddx=wp[0]-st.x, ddy=wp[1]-st.y, dd=Math.hypot(ddx,ddy);
    if (dd<8){ st.i=(st.i+1)%st.path.length; }
    else { st.x+=ddx/dd*42*dt; st.y+=ddy/dd*42*dt; st.walk+=dt*8; }
  });
  if(!items.length) refresh();
  near = nearestInteractable(items,avatar.x,avatar.y,105);
  if (promptEl){
    if (near){ promptEl.textContent=(near.locked?'🔒 ':'✋ ')+near.label+' — tap ✋ / press E';
      promptEl.classList.remove('hidden'); }
    else promptEl.classList.add('hidden');
  }
  if (actBtn) actBtn.classList.toggle('ready',!!near);
  var r=roomAt(avatar.x,avatar.y);
  if (r && r.id!==lastRoom){ lastRoom=r.id;
    if (roomEl) roomEl.textContent=r.icon+' '+r.name;
    var mc=MC(); if(mc){ mc.save.academy.visited=mc.save.academy.visited||{};
      if(!mc.save.academy.visited[r.id]){ mc.save.academy.visited[r.id]=true; persistPos(); } }
  }
  draw();
  raf=requestAnimationFrame(frame);
}
function init(){
  if(init._done){ refresh();
    var sec=document.getElementById('tab-academy');
    if(sec&&sec.classList.contains('active')) setActive(true);
    return; }
  canvas=document.getElementById('academyCanvas'); if(!canvas) return;
  if(MC()) init._done=true;
  ctx=canvas.getContext('2d');
  hintEl=document.getElementById('academyHint');
  promptEl=document.getElementById('academyPrompt');
  roomEl=document.getElementById('academyRoom');
  joyEl=document.getElementById('academyJoy'); knobEl=document.getElementById('academyKnob');
  actBtn=document.getElementById('academyAct');
  var mc=MC();
  if (mc && mc.save.academy){ avatar.x=mc.save.academy.x||840; avatar.y=mc.save.academy.y||1075; }
  cam.x=avatar.x; cam.y=avatar.y;
  students=[
    {x:700,y:980,face:'🧒',coat:'#2e4a6e',walk:0,i:0,path:[[700,980],[980,980],[980,760],[700,760]]},
    {x:290,y:860,face:'👧',coat:'#5e3560',walk:0,i:0,path:[[290,860],[430,980],[150,980]]},
    {x:1280,y:380,face:'🧑',coat:'#3c5e3a',walk:0,i:0,path:[[1280,380],[1500,380],[1500,470],[1280,470]]},
    {x:290,y:300,face:'👦',coat:'#8a6238',walk:0,i:0,path:[[180,300],[400,300],[400,430],[180,430]]}
  ];
  resize(); window.addEventListener('resize',resize);
  refresh();
  tickTimer=setInterval(clockTick,1000);
  // joystick (touch + mouse)
  function joyMove(e){
    var r=joyEl.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
    var dx=(e.clientX-cx)/(r.width/2), dy=(e.clientY-cy)/(r.height/2);
    var m=Math.hypot(dx,dy); if(m>1){dx/=m;dy/=m;}
    joy.dx=dx; joy.dy=dy;
    knobEl.style.transform='translate('+(dx*30)+'px,'+(dy*30)+'px)';
  }
  joyEl.addEventListener('pointerdown',function(e){ joy.on=true; joy.id=e.pointerId;
    joyEl.setPointerCapture(e.pointerId); startAmbience(); joyMove(e); e.preventDefault(); });
  joyEl.addEventListener('pointermove',function(e){ if(joy.on&&e.pointerId===joy.id) joyMove(e); });
  function joyEnd(e){ if(e.pointerId===joy.id){ joy.on=false; joy.dx=joy.dy=0;
    knobEl.style.transform='translate(0,0)'; persistPos(); } }
  joyEl.addEventListener('pointerup',joyEnd); joyEl.addEventListener('pointercancel',joyEnd);
  actBtn.addEventListener('click',function(){ if(near) interact(near); });
  canvas.addEventListener('pointerdown',function(){ startAmbience(); });
  window.addEventListener('keydown',function(e){
    if (!active) return;
    var k=e.key.toLowerCase();
    if (k==='a'||k==='arrowleft')keys.left=true;
    else if (k==='d'||k==='arrowright')keys.right=true;
    else if (k==='w'||k==='arrowup')keys.up=true;
    else if (k==='s'||k==='arrowdown')keys.down=true;
    else if (k==='e'||k==='enter'||k===' '){ if(near){ interact(near); e.preventDefault(); } return; }
    else return;
    startAmbience(); e.preventDefault();
  });
  window.addEventListener('keyup',function(e){
    var k=e.key.toLowerCase();
    if (k==='a'||k==='arrowleft')keys.left=false;
    else if (k==='d'||k==='arrowright')keys.right=false;
    else if (k==='w'||k==='arrowup')keys.up=false;
    else if (k==='s'||k==='arrowdown')keys.down=false;
  });
  document.addEventListener('visibilitychange',function(){ if(document.hidden) persistPos(); });
  if (document.getElementById('tab-academy').classList.contains('active')) setActive(true);
}
core.init=init; core.setActive=setActive; core.refresh=refresh; core.interact=interact;
core._state=function(){ return {avatar:avatar,near:near,items:items,objective:objective}; };
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init);
else init();
return core;
});
