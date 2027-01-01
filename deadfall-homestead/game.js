/* Deadfall Homestead — world renderer + UI. Marker: deadfall-1 */
(function(){
"use strict";
var E=window.DeadfallEngine, $=function(id){return document.getElementById(id);};
var KEY="deadfall-homestead-save-v1", BKEY=KEY+"-backup";
var canvas=$("game"),ctx=canvas.getContext("2d"),mm=$("minimap"),mmx=mm.getContext("2d");
var W=0,H=0,DPR=1;
function resize(){DPR=Math.min(2,window.devicePixelRatio||1);W=window.innerWidth;H=window.innerHeight;
  canvas.width=W*DPR;canvas.height=H*DPR;ctx.setTransform(DPR,0,0,DPR,0,0);}
window.addEventListener("resize",resize);resize();

function load(){try{var raw=localStorage.getItem(KEY);if(raw)return E.deserialize(raw);}catch(e){
  try{var b=localStorage.getItem(BKEY);if(b)return E.deserialize(b);}catch(e2){}}
  return E.newGame(20270101);}
var s=load(), content=E.zoneContent(s.zone,s.day,s.seed), contentDay=s.day, contentZone=s.zone;
var playing=false,paused=false,muted=false,buildSel=null,keys={},joy={x:0,y:0,active:false};
var cam={x:s.player.x,y:s.player.y},face=1,walkT=0,attackCd=0,lastSave=0,raidQueue=[];
function save(){try{var prev=localStorage.getItem(KEY);if(prev)localStorage.setItem(BKEY,prev);
  localStorage.setItem(KEY,E.serialize(s));}catch(e){}}
function refreshContent(){content=E.zoneContent(s.zone,s.day,s.seed);contentDay=s.day;contentZone=s.zone;}

/* --- audio: synthesized --- */
var AC=null;function audio(){if(!AC){try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){}}return AC;}
function tone(f,d,type,g,slide){if(muted)return;var ac=audio();if(!ac)return;var o=ac.createOscillator(),gn=ac.createGain();
  o.type=type||"sine";o.frequency.value=f;if(slide)o.frequency.exponentialRampToValueAtTime(slide,ac.currentTime+d);
  gn.gain.setValueAtTime(g||0.08,ac.currentTime);gn.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+d);
  o.connect(gn);gn.connect(ac.destination);o.start();o.stop(ac.currentTime+d);}
var SFX={chop:function(){tone(120,.09,"square",.06,60);},hit:function(){tone(200,.08,"sawtooth",.07,90);},
  loot:function(){tone(660,.12,"sine",.07);setTimeout(function(){tone(990,.15,"sine",.07);},90);},
  build:function(){tone(90,.15,"square",.09,50);},eat:function(){tone(300,.15,"sine",.06,180);},
  hurt:function(){tone(140,.2,"sawtooth",.1,70);},quest:function(){[523,659,784].forEach(function(f,i){setTimeout(function(){tone(f,.25,"sine",.08);},i*130);});},
  zombie:function(){tone(85,.5,"sawtooth",.05,55);},travel:function(){tone(440,.3,"sine",.06,880);}};

function toast(msg){var t=$("toast");t.textContent=msg;t.style.opacity=1;
  clearTimeout(toast._t);toast._t=setTimeout(function(){t.style.opacity=0;},2400);}
function fmtTime(){var h=Math.floor(s.time/60),m=Math.floor(s.time%60);
  return (h<10?"0":"")+h+":"+(m<10?"0":"")+m;}
function isNight(){var h=s.time/60;return h<6||h>=19;}
function nextQuest(){for(var i=0;i<E.QUESTS.length;i++)if(!s.questsDone[E.QUESTS[i].id])return E.QUESTS[i];return null;}
function checkQuests(){var done=E.claimQuests(s);done.forEach(function(q){
  toast("📜 Quest complete: "+q.name+"  +🪙"+q.reward.coins);SFX.quest();
  if(window.ArcadePassport)ArcadePassport.submitResult({game:"deadfall-homestead",
    score:s.day*100+s.stats.kills*10,medal:q.ch>=4?"gold":q.ch>=3?"silver":"bronze",completed:q.ch>=4});});
  if(done.length)save();}
function updateHUD(){
  $("dayPill").textContent=(isNight()?"🌙":"☀️")+" Day "+s.day+" · "+fmtTime();
  var z=E.ZONES[s.zone];$("zonePill").textContent=z.icon+" "+z.name;
  $("coinPill").textContent="🪙 "+s.coins+" · 🎒 "+E.weight(s)+"/"+s.cap+"kg";
  $("barHp").style.width=Math.max(0,s.player.hp)+"%";
  $("barHunger").style.width=s.player.hunger+"%";
  $("barThirst").style.width=s.player.thirst+"%";
  $("barEnergy").style.width=s.player.energy+"%";
  var q=nextQuest();$("quest").innerHTML=q?"<b>📜 Ch."+q.ch+" "+q.name+"</b><br>"+q.desc:"<b>🏆 Homestead Legend</b><br>Free survive!";
}

/* --- input --- */
window.addEventListener("keydown",function(e){keys[e.key.toLowerCase()]=true;
  if(e.key===" "){e.preventDefault();doAttack();}
  if(e.key.toLowerCase()==="e")doAction();});
window.addEventListener("keyup",function(e){keys[e.key.toLowerCase()]=false;});
var joyEl=$("joy"),knob=$("joyKnob");
function joyMove(e){var r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
  var dx=e.clientX-cx,dy=e.clientY-cy,d=Math.hypot(dx,dy),max=42;
  if(d>max){dx*=max/d;dy*=max/d;}
  joy.x=dx/max;joy.y=dy/max;knob.style.transform="translate(calc(-50% + "+dx+"px),calc(-50% + "+dy+"px))";}
joyEl.addEventListener("pointerdown",function(e){joy.active=true;joyEl.setPointerCapture(e.pointerId);joyMove(e);});
joyEl.addEventListener("pointermove",function(e){if(joy.active)joyMove(e);});
function joyEnd(){joy.active=false;joy.x=joy.y=0;knob.style.transform="translate(-50%,-50%)";}
joyEl.addEventListener("pointerup",joyEnd);joyEl.addEventListener("pointercancel",joyEnd);
canvas.addEventListener("pointerdown",function(e){
  if(!buildSel||s.zone!=="home")return;
  var ZOOM=W<700?1.45:1.1,wx=(e.clientX-W/2)/ZOOM+cam.x,wy=(e.clientY-H/2)/ZOOM+cam.y;
  var gx=Math.floor((wx-E.PLOT.x)/E.PLOT.tile),gy=Math.floor((wy-E.PLOT.y)/E.PLOT.tile);
  if(buildSel==="demolish"){var d=E.demolish(s,gx,gy);toast(d.ok?"Demolished, half refunded to storage":"Nothing there");}
  else{var r=E.build(s,buildSel,gx,gy);
    if(r.ok){SFX.build();toast(E.BUILDINGS[buildSel].icon+" Built "+E.BUILDINGS[buildSel].name);checkQuests();}
    else toast("Can't build: "+r.reason);}
  save();updateHUD();});

/* --- interactions --- */
function nearest(list,maxD){var best=null,bd=maxD;
  list.forEach(function(o){var d=Math.hypot(o.x-s.player.x,o.y-s.player.y);if(d<bd){bd=d;best=o;}});
  return best;}
function currentHint(){
  if(buildSel)return "🏗️ Tap a plot tile to place "+(buildSel==="demolish"?"demolish":E.BUILDINGS[buildSel].name)+" · Build panel to cancel";
  var c=nearest(content.containers.filter(function(x){return !x.looted;}),70);
  if(c)return "✋ Loot "+c.label;
  var n=nearest(content.nodes.filter(function(x){return x.hp>0;}),70);
  if(n)return "✋ "+(n.kind==="tree"?"Chop tree":n.kind==="rock"?"Mine rock":n.kind==="bush"?"Pick berries":"Gather "+E.ITEMS[n.item].name);
  if(s.zone==="home"){
    var gx=Math.floor((s.player.x-E.PLOT.x)/E.PLOT.tile),gy=Math.floor((s.player.y-E.PLOT.y)/E.PLOT.tile);
    var b=s.buildings[gx+","+gy];
    if(b&&b.type==="garden"&&s.garden[gx+","+gy]&&s.garden[gx+","+gy].growth>=100)return "✋ Harvest garden";
    if(b&&b.type==="rain"&&s.rainWater>=1)return "✋ Collect rain water ("+Math.floor(s.rainWater)+")";
    if(b&&b.type==="bed")return "✋ Sleep until morning";
    if(b&&b.type==="storage")return "✋ Open pack to move storage";
  }
  var e=nearest(content.enemies,90);if(e)return "⚔️ "+E.ENEMIES[e.type].name+" — FIGHT!";
  return null;}
function doAction(){
  var c=nearest(content.containers.filter(function(x){return !x.looted;}),80);
  if(c){var r=E.lootContainer(s,c);if(r.ok){SFX.loot();
    toast("🎒 "+Object.keys(r.got).map(function(k){return E.ITEMS[k].icon+"×"+r.got[k];}).join(" ")+(Object.keys(r.left).length?" (pack full, some left)":""));
    checkQuests();save();updateHUD();}return;}
  var n=nearest(content.nodes.filter(function(x){return x.hp>0;}),80);
  if(n){var h=E.harvest(s,n);if(h.ok){SFX.chop();toast(E.ITEMS[h.item].icon+" +"+h.n+" "+E.ITEMS[h.item].name+(h.slow?" (slow — craft a tool!)":""));
    checkQuests();}else toast("🎒 Too heavy! Drop/store something");save();updateHUD();return;}
  if(s.zone==="home"){
    var gx=Math.floor((s.player.x-E.PLOT.x)/E.PLOT.tile),gy=Math.floor((s.player.y-E.PLOT.y)/E.PLOT.tile);
    var b=s.buildings[gx+","+gy];
    if(b&&b.type==="garden"){var g=E.harvestGarden(s,gx,gy);toast(g.ok?"🥕 +3 vegetables +1 seed":"🌱 Growing… "+Math.floor((s.garden[gx+","+gy]||{}).growth||0)+"%");save();updateHUD();return;}
    if(b&&b.type==="rain"){var rw=E.collectRain(s);toast(rw.ok?"💧 +"+rw.n+" water":"Rain collector empty — wait a day");save();updateHUD();return;}
    if(b&&b.type==="bed"){doSleep();return;}
    if(b&&b.type==="storage"){openPanel("inv");return;}
  }
  toast("Nothing here — explore, or open 🗺️ Map");}
function doAttack(){
  if(attackCd>0)return;attackCd=0.45;
  var e=nearest(content.enemies,105);
  if(!e){tone(500,.06,"sine",.03,300);return;}
  face=e.x>=s.player.x?1:-1;
  var r=E.attackEnemy(s,e);SFX.hit();
  if(r.killed){content.enemies.splice(content.enemies.indexOf(e),1);
    toast("☠️ "+E.ENEMIES[e.type].name+" down! "+(r.loot?Object.keys(r.loot).map(function(k){return E.ITEMS[k].icon+"×"+r.loot[k];}).join(" "):""));
    checkQuests();}
  else toast("⚔️ -"+r.dmg+" ("+Math.max(0,Math.ceil(e.hp))+" hp left)");
  save();updateHUD();}
function doSleep(){var r=E.sleep(s);if(!r.ok){toast("🛏️ Build a bed at home first");return;}
  refreshContent();toast("🌅 Day "+s.day+" — you survived the night");
  if(window.ArcadePassport)ArcadePassport.submitResult({game:"deadfall-homestead",score:s.day*100+s.stats.kills*10,completed:s.day>=7});
  if(r.raid){raidQueue=r.raid.types.slice();toast("🧟 RAID! "+r.raid.count+" infected are coming for the homestead!");SFX.zombie();}
  checkQuests();save();updateHUD();}

/* --- panels --- */
function row(html){return '<div class="row">'+html+'</div>';}
function costStr(cost){return Object.keys(cost).map(function(k){
  var have=(s.inv[k]||0)+(s.storage[k]||0);
  return '<span style="color:'+(have>=cost[k]?"#a3e635":"#f87171")+'">'+E.ITEMS[k].icon+cost[k]+"</span>";}).join(" ");}
function openPanel(name){
  var title="",html="";
  if(name==="inv"){title="🎒 Backpack "+E.weight(s)+"/"+s.cap+"kg";
    html+="<p><small>Weapon: "+(s.weapon?E.ITEMS[s.weapon].icon+" "+E.ITEMS[s.weapon].name:"fists")+
      " · Armour: "+(s.armor?E.ITEMS[s.armor].name:"none")+(s.coat?" · 🧣 warm coat":"")+"</small></p>";
    Object.keys(s.inv).sort().forEach(function(k){var d=E.ITEMS[k];
      html+=row('<span style="font-size:22px">'+d.icon+'</span><div class="grow"><b>'+d.name+" ×"+s.inv[k]+"</b><small>"+
        (d.food?"+"+d.food+" food ":d.drink?"+"+d.drink+" drink ":d.heal?"+"+d.heal+" hp ":d.dmg?d.dmg+" dmg ":d.armor?Math.round(d.armor*100)+"% armour ":"")+
        d.w+"kg each</small></div>"+
        ((d.food||d.drink||d.heal||d.dmg||d.armor||k==="backpack_big"||k==="warm_coat")?'<button data-use="'+k+'">Use</button>':"")+
        (s.zone==="home"?'<button data-store="'+k+'">Store</button>':""));});
    if(!Object.keys(s.inv).length)html+="<p>Empty. Go scavenge!</p>";
    html+="<h3>📦 Storage (at home)</h3>";
    Object.keys(s.storage).sort().forEach(function(k){var d=E.ITEMS[k];
      html+=row('<span style="font-size:22px">'+d.icon+'</span><div class="grow"><b>'+d.name+" ×"+s.storage[k]+'</b></div>'+
        (s.zone==="home"?'<button data-take="'+k+'">Take</button>':"<small>go home</small>"));});
    if(!Object.keys(s.storage).length)html+="<p><small>Nothing stored.</small></p>";
  }
  if(name==="craft"){title="🛠️ Crafting";
    var st=E.stationsAvailable(s);
    html+="<p><small>Stations: "+(Object.keys(st).length?Object.keys(st).join(", "):"none — build a campfire/workbench at home")+"</small></p>";
    Object.keys(E.RECIPES).forEach(function(rid){var r=E.RECIPES[rid],d=E.ITEMS[r.out],c=E.canCraft(s,rid);
      html+=row('<span style="font-size:22px">'+d.icon+'</span><div class="grow"><b>'+d.name+(r.n>1?" ×"+r.n:"")+"</b><small>"+
        costStr(r.cost)+(r.station?" · needs "+r.station:"")+"</small></div>"+
        '<button data-craft="'+rid+'" '+(c.ok?"":"disabled")+">Craft</button>");});
  }
  if(name==="build"){title="🏗️ Build (home plot)";
    html+="<p><small>Pick a building, then tap a tile on your plot. Demolish refunds half to storage.</small></p>";
    Object.keys(E.BUILDINGS).forEach(function(t){var b=E.BUILDINGS[t];
      html+=row('<span style="font-size:22px">'+b.icon+'</span><div class="grow"><b>'+b.name+"</b><small>"+costStr(b.cost)+
        (b.needs?" · needs "+b.needs:"")+"</small></div>"+
        '<button data-build="'+t+'" '+(E.hasCost(s,b.cost)&&s.zone==="home"?"":"disabled")+">Place</button>");});
    html+=row('<span style="font-size:22px">🧨</span><div class="grow"><b>Demolish</b><small>half refund</small></div><button data-build="demolish">Select</button>');
    if(buildSel)html+='<p><button class="ghost" id="cancelBuild">Cancel placing</button></p>';
  }
  if(name==="map"){title="🗺️ The Deadfall Valley";
    html+='<div class="zoneGrid">';
    Object.keys(E.ZONES).forEach(function(zk){var z=E.ZONES[zk];
      var cost=zk==="home"?Math.ceil(E.ZONES[s.zone].energy/2):z.energy;
      if(s.inv.bike_part>=4)cost=Math.ceil(cost/2);
      html+='<button class="zoneCard" data-travel="'+zk+'" '+(zk===s.zone||s.player.energy<cost?"disabled":"")+">"+
        "<b>"+z.icon+" "+z.name+"</b><small>"+z.desc+"</small><small>"+
        (zk===s.zone?"📍 You are here":"⚡ "+cost+" energy · danger "+"🧟".repeat(z.danger||0)+(z.danger?"":"safe")+" · "+z.weather)+
        "</small></button>";});
    html+="</div><p><small>🧔 Trader visits the homestead — sell loot, buy supplies. 4 bike parts = half travel energy. Snowfield needs a warm coat!</small></p>";
  }
  if(name==="quests"){title="📜 Story — Rebuild Deadfall";
    E.QUESTS.forEach(function(q){var done=s.questsDone[q.id];
      html+=row('<span style="font-size:20px">'+(done?"✅":"⬜")+'</span><div class="grow"><b>Ch.'+q.ch+" "+q.name+"</b><small>"+
        q.desc+" · reward 🪙"+q.reward.coins+"</small></div>");});
    html+="<p><small>Day "+s.day+" · kills "+s.stats.kills+" · crafted "+s.stats.crafted+" · built "+s.stats.built+" · deaths "+s.stats.deaths+"</small></p>";
  }
  if(name==="trader"){title="🧔 Wandering Trader";
    if(s.zone!=="home")html+="<p>The trader only visits your homestead. Travel home!</p>";
    else{html+="<p><small>Coins 🪙"+s.coins+" · buys at list price, sells at 1.6×</small></p>";
      ["bandage","medkit","water","can_food","nail","seed","cloth","scrap","bike_part"].forEach(function(k){var d=E.ITEMS[k];
        html+=row('<span style="font-size:22px">'+d.icon+'</span><div class="grow"><b>'+d.name+"</b><small>buy 🪙"+Math.ceil(d.price*1.6)+
          " · sell 🪙"+d.price+" · you have "+(s.inv[k]||0)+'</small></div><button data-buy="'+k+'">Buy</button><button data-sell="'+k+'">Sell</button>');});}
  }
  if(name==="how"){title="📖 How to play";
    html="<p>🚶 <b>Move</b> joystick / WASD. ✋ <b>USE</b> (E) chop, mine, loot, harvest. ⚔️ <b>FIGHT</b> (Space) attack nearest infected.</p>"+
    "<p>🏡 At home: build floors, walls, campfire, workbench, storage, garden, rain collector, bed, spikes. Craft tools → weapons → armour.</p>"+
    "<p>🗺️ Travel 7 zones: forest 🌲 town 🏚️ farm 🚜 harbour ⚓ bunker 🪖 snowfield ❄️ (warm coat!). Each has its own loot, enemies and weather.</p>"+
    "<p>🍗💧⚡ Eat, drink, sleep. Nights are dangerous — raids hit the homestead from day 3. Death drops half your carried resources.</p>"+
    "<p>📜 Follow story quests, trade with the wandering trader, collect 4 bike parts to travel cheap. Survive to day 10!</p>";
  }
  $("sheetTitle").textContent=title;$("sheetBody").innerHTML=html;$("sheet").classList.remove("hidden");
  $("sheetBody").querySelectorAll("[data-use]").forEach(function(b){b.onclick=function(){
    var r=E.useItem(s,b.dataset.use);if(r.ok){SFX.eat();toast("Used "+E.ITEMS[b.dataset.use].name);}save();updateHUD();openPanel("inv");};});
  $("sheetBody").querySelectorAll("[data-store]").forEach(function(b){b.onclick=function(){
    var k=b.dataset.store,n=s.inv[k];E.removeItem(s,k,n);E.addItem(s,k,n,s.storage);save();updateHUD();openPanel("inv");};});
  $("sheetBody").querySelectorAll("[data-take]").forEach(function(b){b.onclick=function(){
    var k=b.dataset.take;if(E.addItem(s,k,1).ok)E.removeItem(s,k,1,s.storage);else toast("🎒 Too heavy");
    save();updateHUD();openPanel("inv");};});
  $("sheetBody").querySelectorAll("[data-craft]").forEach(function(b){b.onclick=function(){
    var r=E.craft(s,b.dataset.craft);if(r.ok){SFX.build();toast("🛠️ Crafted "+E.ITEMS[r.out].name);checkQuests();}
    save();updateHUD();openPanel("craft");};});
  $("sheetBody").querySelectorAll("[data-build]").forEach(function(b){b.onclick=function(){
    buildSel=b.dataset.build;$("sheet").classList.add("hidden");
    toast("🏗️ Tap a plot tile to place");};});
  var cb=$("cancelBuild");if(cb)cb.onclick=function(){buildSel=null;$("sheet").classList.add("hidden");};
  $("sheetBody").querySelectorAll("[data-travel]").forEach(function(b){b.onclick=function(){
    var r=E.travel(s,b.dataset.travel);if(r.ok){SFX.travel();refreshContent();buildSel=null;
      toast(E.ZONES[s.zone].icon+" "+E.ZONES[s.zone].name);$("sheet").classList.add("hidden");}
    else toast("⚡ Too tired — eat/sleep");save();updateHUD();};});
  $("sheetBody").querySelectorAll("[data-buy]").forEach(function(b){b.onclick=function(){
    var r=E.trade(s,b.dataset.buy,1,true);toast(r.ok?"Bought "+E.ITEMS[b.dataset.buy].name:"Can't: "+r.reason);save();updateHUD();openPanel("trader");};});
  $("sheetBody").querySelectorAll("[data-sell]").forEach(function(b){b.onclick=function(){
    var r=E.trade(s,b.dataset.sell,1,false);toast(r.ok?"Sold +🪙"+r.gain:"None to sell");save();updateHUD();openPanel("trader");};});
}
document.querySelectorAll("#dock button").forEach(function(b){b.onclick=function(){audio();openPanel(b.dataset.panel);};});
$("btnCloseSheet").onclick=function(){$("sheet").classList.add("hidden");};
$("btnAction").onclick=function(){audio();doAction();};
$("btnAttack").onclick=function(){audio();doAttack();};
$("btnMute").onclick=function(){muted=!muted;$("btnMute").textContent=muted?"🔇":"🔊";};
$("btnPause").onclick=function(){paused=true;$("pauseStats").textContent="Day "+s.day+" · kills "+s.stats.kills+" · coins 🪙"+s.coins;$("pause").classList.remove("hidden");};
$("btnResume").onclick=function(){paused=false;$("pause").classList.add("hidden");};
$("btnSleep").onclick=function(){paused=false;$("pause").classList.add("hidden");
  if(s.zone!=="home")toast("Travel home to sleep");else doSleep();};
$("btnMenu").onclick=function(){save();location.reload();};
$("btnPlay").onclick=function(){audio();$("menu").classList.add("hidden");$("hud").classList.remove("hidden");
  playing=true;refreshContent();updateHUD();toast("🏡 Day "+s.day+" — chop wood, build a workbench!");};
$("btnHow").onclick=function(){openPanel("how");};
$("btnReset").onclick=function(){if(confirm("Start a new survivor? Current homestead will be lost.")){
  s=E.newGame(20270101);save();refreshContent();toast("New survivor wakes at Deadfall…");}};

/* --- simulation --- */
var last=performance.now(),needAcc=0;
function step(now){
  var autoT=0;
requestAnimationFrame(step);
  var dt=Math.min(0.05,(now-last)/1000);last=now;
  if(!playing||paused){draw();return;}
  attackCd=Math.max(0,attackCd-dt);
  var mx=joy.x,my=joy.y;
  if(keys["a"]||keys["arrowleft"])mx-=1;if(keys["d"]||keys["arrowright"])mx+=1;
  if(keys["w"]||keys["arrowup"])my-=1;if(keys["s"]||keys["arrowdown"])my+=1;
  var ml=Math.hypot(mx,my);if(ml>1){mx/=ml;my/=ml;}
  var speed=s.player.energy>5?215:130;
  if(ml>0.08){face=mx<0?-1:mx>0?1:face;walkT+=dt*10;
    var nx=s.player.x+mx*speed*dt,ny=s.player.y+my*speed*dt;
    var z=E.ZONES[s.zone];
    nx=Math.max(40,Math.min(z.w-40,nx));ny=Math.max(40,Math.min(z.h-40,ny));
    if(!E.isSolidAt(s,nx,s.player.y))s.player.x=nx;
    if(!E.isSolidAt(s,s.player.x,ny))s.player.y=ny;
  }
  /* raid spawns */
  if(raidQueue.length&&Math.random()<dt*0.5){var t=raidQueue.shift();
    content.enemies.push({type:t,hp:E.ENEMIES[t].hp,x:s.player.x+(Math.random()<.5?-420:420),y:s.player.y+(Math.random()-.5)*500});
    SFX.zombie();if(!raidQueue.length){s.stats.raidsSurvived++;}}
  /* enemies */
  content.enemies.forEach(function(e){
    var d=Math.hypot(s.player.x-e.x,s.player.y-e.y),def=E.ENEMIES[e.type];
    var aggro=isNight()?520:380;
    if(d<aggro&&d>34){e.x+=(s.player.x-e.x)/d*def.speed*dt;e.y+=(s.player.y-e.y)/d*def.speed*dt;}
    e.cd=(e.cd||0)-dt;
    if(d<=42&&e.cd<=0){e.cd=1.1;var r=E.damagePlayer(s,def.dmg);SFX.hurt();
      toast(r.died?"💀 You died… woke at home, half your loot lost":"🧟 "+def.name+" hits -"+r.dealt);
      if(r.died){refreshContent();}save();updateHUD();}
    /* spike traps */
    if(s.zone==="home"){var gx=Math.floor((e.x-E.PLOT.x)/E.PLOT.tile),gy=Math.floor((e.y-E.PLOT.y)/E.PLOT.tile);
      var b=s.buildings[gx+","+gy];
      if(b&&b.type==="spikes"&&(!e.trapCd||now>e.trapCd)){e.trapCd=now+900;e.hp-=E.BUILDINGS.spikes.trap;
        if(e.hp<=0){e.dead=true;s.stats.kills++;toast("⚔️ Spike trap killed a "+def.name);checkQuests();}}}
  });
  content.enemies=content.enemies.filter(function(e){return !e.dead;});
  needAcc+=dt;
  if(needAcc>1){var r=E.needsTick(s,needAcc*2);needAcc=0; /* 1 real sec = 2 game min */
    if(r.newDay){refreshContent();toast("🌅 Day "+s.day);checkQuests();}
    if(r.cold&&Math.random()<0.3)toast("🥶 Freezing! Craft/buy a warm coat");
    updateHUD();}
  /* polish1 proximity auto: loot/chop/mine/garden/rain; bed/storage/enemy never auto */
  autoT-=dt;
  if(autoT<=0&&!buildSel){
    var ac=nearest(content.containers.filter(function(x){return !x.looted;}),80);
    var an=nearest(content.nodes.filter(function(x){return x.hp>0;}),80);
    var ag=false;
    if(s.zone==="home"){var ggx=Math.floor((s.player.x-E.PLOT.x)/E.PLOT.tile),ggy=Math.floor((s.player.y-E.PLOT.y)/E.PLOT.tile);
      var gb=s.buildings[ggx+","+ggy];
      ag=gb&&((gb.type==="garden"&&s.garden[ggx+","+ggy]&&s.garden[ggx+","+ggy].growth>=100)||(gb.type==="rain"&&s.rainWater>=1));}
    if(ac||an||ag){ doAction(); autoT=0.55; }
  }
  var hint=currentHint(),hintEl=$("hint");
  if(hint){hintEl.textContent=hint;hintEl.classList.remove("hidden");}else hintEl.classList.add("hidden");
  cam.x+=(s.player.x-cam.x)*Math.min(1,dt*6);cam.y+=(s.player.y-cam.y)*Math.min(1,dt*6);
  if(now-lastSave>8000){lastSave=now;save();}
  draw();
}
requestAnimationFrame(step);

/* --- drawing --- */
var GROUND={home:"#3d5a34",forest:"#2c4a2e",town:"#4a4a44",farm:"#6b7a35",harbour:"#3a4a52",bunker:"#3c3c40",snow:"#cfd8dc"};
function draw(){
  var z=E.ZONES[s.zone];
  ctx.fillStyle=GROUND[s.zone];ctx.fillRect(0,0,W,H);
  var ZOOM=W<700?1.45:1.1;ctx.save();ctx.translate(W/2,H/2);ctx.scale(ZOOM,ZOOM);ctx.translate(-cam.x,-cam.y);
  /* ground texture */
  ctx.fillStyle="rgba(255,255,255,0.04)";
  for(var gx=0;gx<z.w;gx+=96)for(var gy=0;gy<z.h;gy+=96)if((gx+gy)%192===0)ctx.fillRect(gx,gy,96,96);
  ctx.strokeStyle="rgba(0,0,0,.5)";ctx.lineWidth=6;ctx.strokeRect(20,20,z.w-40,z.h-40);
  if(s.zone==="harbour"){ctx.fillStyle="#1d4e5f";ctx.fillRect(0,z.h-260,z.w,260);
    ctx.fillStyle="#6b4a2a";ctx.fillRect(0,z.h-280,z.w,26);}
  if(s.zone==="home")drawPlot();
  content.props.forEach(drawProp);
  content.containers.forEach(function(c){if(c.looted)return;
    ctx.font="30px serif";ctx.textAlign="center";ctx.fillText("📦",c.x,c.y);
    ctx.font="11px sans-serif";ctx.fillStyle="#fff";ctx.fillText(c.label,c.x,c.y+18);});
  content.nodes.forEach(function(n){if(n.hp<=0)return;
    ctx.font="34px serif";ctx.textAlign="center";
    ctx.fillText(n.kind==="tree"?"🌲":n.kind==="rock"?"🪨":n.kind==="bush"?"🫐":n.kind==="car"?"🚗":n.kind==="crate"?"📦":n.kind==="dock"?"🎣":n.kind==="cropfield"?"🌾":"🧊",n.x,n.y);
    if(n.hp<100){ctx.fillStyle="#000a";ctx.fillRect(n.x-18,n.y+6,36,5);ctx.fillStyle="#a3e635";ctx.fillRect(n.x-18,n.y+6,36*n.hp/100,5);}});
  content.enemies.forEach(function(e){var def=E.ENEMIES[e.type];
    ctx.font="36px serif";ctx.textAlign="center";ctx.fillText(def.icon,e.x,e.y+Math.sin(performance.now()/200+e.x)*2);
    ctx.fillStyle="#000a";ctx.fillRect(e.x-20,e.y+8,40,5);ctx.fillStyle="#e5484d";
    ctx.fillRect(e.x-20,e.y+8,40*Math.max(0,e.hp)/def.hp,5);});
  drawPlayer();
  ctx.restore();
  /* weather + night */
  var h=s.time/60,dark=h<6?0.55:h<8?0.25:h<18?0:h<20?0.3:0.6;
  if(s.zone==="bunker")dark=Math.max(dark,0.35);
  if(dark>0){ctx.fillStyle="rgba(8,10,30,"+dark+")";ctx.fillRect(0,0,W,H);
    var g=ctx.createRadialGradient(W/2,H/2,40,W/2,H/2,240);
    g.addColorStop(0,"rgba(255,190,90,0.20)");g.addColorStop(1,"rgba(255,190,90,0)");
    ctx.fillStyle=g;ctx.fillRect(0,0,W,H);}
  drawWeather(z.weather);
  drawMinimap(z);
}
function drawPlot(){
  var P=E.PLOT;
  ctx.fillStyle="rgba(120,90,50,.35)";ctx.fillRect(P.x,P.y,P.cols*P.tile,P.rows*P.tile);
  ctx.strokeStyle=buildSel?"rgba(232,200,122,.8)":"rgba(255,255,255,.14)";ctx.lineWidth=1;
  for(var i=0;i<=P.cols;i++){ctx.beginPath();ctx.moveTo(P.x+i*P.tile,P.y);ctx.lineTo(P.x+i*P.tile,P.y+P.rows*P.tile);ctx.stroke();}
  for(var j=0;j<=P.rows;j++){ctx.beginPath();ctx.moveTo(P.x,P.y+j*P.tile);ctx.lineTo(P.x+P.cols*P.tile,P.y+j*P.tile);ctx.stroke();}
  Object.keys(s.buildings).forEach(function(k){var parts=k.split(","),gx=+parts[0],gy=+parts[1];
    var b=s.buildings[k],x=P.x+gx*P.tile,y=P.y+gy*P.tile;
    if(b.type==="floor"){ctx.fillStyle="#8a6238";ctx.fillRect(x+1,y+1,P.tile-2,P.tile-2);}
    else if(b.type==="wall"){ctx.fillStyle="#7a5a34";ctx.fillRect(x+2,y+2,P.tile-4,P.tile-4);
      ctx.fillStyle="#5d4225";ctx.fillRect(x+2,y+2,P.tile-4,8);}
    else{ctx.font="32px serif";ctx.textAlign="center";ctx.fillText(E.BUILDINGS[b.type].icon,x+P.tile/2,y+P.tile/2+11);
      if(b.type==="garden"){var gr=(s.garden[k]||{}).growth||0;
        ctx.fillStyle="#000a";ctx.fillRect(x+6,y+P.tile-9,P.tile-12,5);
        ctx.fillStyle="#a3e635";ctx.fillRect(x+6,y+P.tile-9,(P.tile-12)*gr/100,5);}}});
}
function drawProp(p){
  ctx.font="40px serif";ctx.textAlign="center";
  var icon={pine:"🌲",house:"🏠",shop:"🏪",barn:"🛖",fence:"🚧",hay:"🌾",boat:"⛵",container:"🟦",bunkerwall:"🧱",truck:"🚚",rock:"🪨"}[p.kind]||"🌿";
  if(p.kind==="container"){ctx.fillStyle=["#7a4a2a","#2a5a7a","#5a7a2a"][Math.floor(p.s*3)];
    ctx.fillRect(p.x-46,p.y-20,92,40);ctx.strokeStyle="#0008";ctx.strokeRect(p.x-46,p.y-20,92,40);return;}
  if(p.kind==="house"||p.kind==="shop"||p.kind==="barn"){ctx.font="72px serif";}
  ctx.fillText(icon,p.x,p.y);
}
function drawPlayer(){
  var x=s.player.x,y=s.player.y,bob=Math.sin(walkT)*2;
  ctx.fillStyle="rgba(0,0,0,.35)";ctx.beginPath();ctx.ellipse(x,y+16,16,6,0,0,7);ctx.fill();
  ctx.save();ctx.translate(x,y+bob);ctx.scale(face,1);
  ctx.font="38px serif";ctx.textAlign="center";ctx.fillText(s.coat?"🧣":"🧍",0,12);
  if(s.weapon){ctx.font="24px serif";ctx.fillText(E.ITEMS[s.weapon].icon,20,8);}
  ctx.restore();
  ctx.font="bold 11px sans-serif";ctx.fillStyle="#fff";ctx.textAlign="center";ctx.fillText("You",x,y-26);
}
var drops=[];for(var i=0;i<70;i++)drops.push({x:Math.random(),y:Math.random(),v:0.5+Math.random()});
function drawWeather(kind){
  if(kind!=="rain"&&kind!=="storm"&&kind!=="snow"&&kind!=="fog")return;
  var t=performance.now()/1000;
  if(kind==="fog"){ctx.fillStyle="rgba(200,210,200,0.16)";ctx.fillRect(0,0,W,H);return;}
  ctx.strokeStyle=kind==="snow"?"rgba(255,255,255,.9)":"rgba(160,200,255,.55)";ctx.lineWidth=kind==="snow"?3:1.5;
  ctx.beginPath();
  drops.forEach(function(d){var x=((d.x+t*0.03)%1)*W,y=((d.y+t*d.v*(kind==="snow"?0.12:0.7))%1)*H;
    if(kind==="snow"){ctx.moveTo(x,y);ctx.lineTo(x+2,y+2);}else{ctx.moveTo(x,y);ctx.lineTo(x-4,y+14);}});
  ctx.stroke();
}
function drawMinimap(z){
  if(!playing)return;var mw=mm.width,mh=mm.height;
  mmx.fillStyle="rgba(10,20,12,.9)";mmx.fillRect(0,0,mw,mh);
  function px(x){return x/z.w*mw;}function py(y){return y/z.h*mh;}
  mmx.fillStyle="#f59e0b";content.containers.forEach(function(c){if(!c.looted)mmx.fillRect(px(c.x)-2,py(c.y)-2,4,4);});
  mmx.fillStyle="#e5484d";content.enemies.forEach(function(e){mmx.beginPath();mmx.arc(px(e.x),py(e.y),3,0,7);mmx.fill();});
  mmx.fillStyle="#fff";mmx.beginPath();mmx.arc(px(s.player.x),py(s.player.y),4,0,7);mmx.fill();
}
updateHUD();

window.__saveNow=function(){try{save()}catch(e){}};/*save-guard*/
})();
