/* Moondeep Delve game — moondeep-delve-1 */
(function(){
"use strict";
var E=window.MoondeepEngine,$=function(id){return document.getElementById(id);};
var SAVE="moondeep-save-v1",BACKUP="moondeep-save-backup-v1";
var S=null,keys={},joy={x:0,y:0},px=0,py=0,face=1,atkCd=0,invuln=0,frozen={},floaters=[],particles=[],soundOn=true,lastT=0,running=false;
var rng=new E.RNG("live"+Date.now());
var AC=null;
function beep(f,d,type,g){if(!soundOn)return;try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();
 var o=AC.createOscillator(),gn=AC.createGain();o.type=type||"sine";o.frequency.value=f;
 gn.gain.setValueAtTime(g||0.08,AC.currentTime);gn.gain.exponentialRampToValueAtTime(0.001,AC.currentTime+(d||0.12));
 o.connect(gn);gn.connect(AC.destination);o.start();o.stop(AC.currentTime+(d||0.12));}catch(e){}}
var sfx={hit:function(){beep(180,0.08,"square",0.06);},crit:function(){beep(720,0.15,"sawtooth",0.07);},
 kill:function(){beep(90,0.3,"triangle",0.1);},gold:function(){beep(1180,0.09,"sine",0.05);setTimeout(function(){beep(1560,0.1,"sine",0.05);},60);},
 hurt:function(){beep(120,0.18,"sawtooth",0.08);},level:function(){[523,659,784,1046].forEach(function(f,i){setTimeout(function(){beep(f,0.18,"triangle",0.08);},i*90);});},
 chest:function(){[392,523,659].forEach(function(f,i){setTimeout(function(){beep(f,0.15,"triangle",0.07);},i*80);});},
 boss:function(){beep(65,0.7,"sawtooth",0.12);},potion:function(){beep(880,0.2,"sine",0.06);}};
function toast(msg){var t=$("toast");t.textContent=msg;t.style.opacity=1;
 clearTimeout(t._h);t._h=setTimeout(function(){t.style.opacity=0;},2600);}
function save(){try{var old=localStorage.getItem(SAVE);if(old)localStorage.setItem(BACKUP,old);
 localStorage.setItem(SAVE,E.serialize(S));}catch(e){}}
function load(){try{var s=E.deserialize(localStorage.getItem(SAVE));
 if(!s)s=E.deserialize(localStorage.getItem(BACKUP));return s;}catch(e){return null;}}
function passport(score,medal,completed){try{if(window.ArcadePassport)
 window.ArcadePassport.submitResult({game:"moondeep-delve",score:score,medal:medal,completed:completed});}catch(e){}}
function biome(){return E.BIOMES.find(function(b){return b.id===S.map.biome;})||E.BIOMES[0];}
function syncPos(){px=S.player.x;py=S.player.y;}
function startGame(state){S=state;syncPos();frozen={};floaters=[];particles=[];
 $("menu").classList.add("hidden");$("game").classList.remove("hidden");
 buildSkills();updateHud();running=true;lastT=performance.now();
 toast("Floor "+S.floor+" — "+biome().name+(S.map.bossFloor?" · ☠️ BOSS FLOOR":""));
 if(S.map.bossFloor)sfx.boss();save();requestAnimationFrame(loop);}
function menuStats(){var s=load();
 $("menu-stats").innerHTML=s?("<span>⬇️ Floor "+s.floor+"</span><span>⭐ Lv "+s.player.level+"</span><span>🪙 "+s.player.gold+"</span><span>⚔️ "+s.stats.kills+" kills</span>"):"<span>✨ Fresh delve awaits</span>";
 $("btn-continue").style.display=s?"flex":"none";
 $("btn-new").classList.toggle("p2-play",!s);$("btn-new").classList.toggle("alt",!!s);
 $("btn-new").textContent=s?"⚔️ New delve":"▶ PLAY — New delve";}
$("btn-continue").onclick=function(){var s=load();if(s)startGame(s);};
$("btn-new").onclick=function(){startGame(E.createGame("delve-"+Date.now(),{permadeath:$("chk-perma").checked}));};
$("btn-help").onclick=function(){if(window.p2Tut)p2Tut();};
$("btn-sound").onclick=function(){soundOn=!soundOn;this.textContent=soundOn?"🔊":"🔇";};
$("btn-menu2").onclick=function(){running=false;save();$("game").classList.add("hidden");
 $("menu").classList.remove("hidden");menuStats();};
function buildSkills(){var box=$("skills");box.innerHTML="";
 S.player.skills.forEach(function(id,i){var sk=E.SKILLS.find(function(k){return k.id===id;});
  var b=document.createElement("button");b.className="skillbtn";b.id="skill-"+id;
  b.innerHTML=sk.icon+"<small></small>";b.title=sk.name+" — "+sk.desc;
  b.onclick=function(){useSkill(id);};box.appendChild(b);});}
function updateHud(){if(!S)return;var st=E.playerStats(S),p=S.player;
 $("hpfill").style.width=Math.max(0,p.hp/st.maxHp*100)+"%";
 $("hptext").textContent="❤️ "+Math.ceil(p.hp)+" / "+st.maxHp+" · Lv "+p.level;
 $("xpfill").style.width=(p.xp/(p.level*60)*100)+"%";
 $("hud-mid").textContent="Floor "+S.floor+" · "+biome().name;
 $("hud-right").textContent="🪙 "+p.gold+" · ⚔️ "+st.atk+" 🛡️ "+st.def;
 $("potcount").textContent=p.potions;
 var boss=S.map.enemies.find(function(e){return e.boss&&!e.dead;});
 $("bossbar").classList.toggle("hidden",!boss);
 if(boss){$("bossname").textContent=boss.icon+" "+boss.name;
  $("bossfill").style.width=Math.max(0,boss.hp/boss.maxHp*100)+"%";}
 S.player.skills.forEach(function(id){var b=$("skill-"+id);if(!b)return;
  var cd=S.player.skillCd[id]||0;b.disabled=cd>0;
  b.querySelector("small").textContent=cd>0?Math.ceil(cd):"";});}
function floater(x,y,text,color){floaters.push({x:x,y:y,text:text,color:color||"#fff",t:0});}
function burst(x,y,color,n){for(var i=0;i<(n||10);i++)particles.push({x:x,y:y,
 vx:(Math.random()-0.5)*3,vy:(Math.random()-0.5)*3,t:0,color:color});}
function nearestEnemy(range){var best=null,bd=1e9;
 S.map.enemies.forEach(function(e){if(e.dead)return;
  var d=Math.hypot(e.x-px,e.y-py);if(d<bd){bd=d;best=e;}});
 return bd<=(range||2.2)?best:null;}
function onKill(e,res){sfx.kill();burst(e.x,e.y,e.boss?"#ffb84d":"#e0455a",e.boss?40:14);
 floater(e.x,e.y-0.6,"+"+res.gold+" 🪙","#ffd76b");
 if(res.loot)toast("Loot: "+res.loot.icon+" "+res.loot.name+" ("+res.loot.rarity+")");
 if(res.levels.length){sfx.level();toast(res.levels.join(" "));buildSkills();}
 if(e.boss){toast("🏆 "+e.name+" defeated! Stairs are open ⬇️");
  passport(S.floor*1000+S.stats.kills*10,S.floor>=9?"gold":S.floor>=6?"silver":"bronze",true);}
 save();updateHud();}
function attack(){if(!running||atkCd>0)return;atkCd=0.38;
 var e=nearestEnemy(2.3);
 if(!e){beep(300,0.05,"sine",0.03);return;}
 face=e.x>=px?1:-1;
 var res=E.strikeEnemy(S,e,rng,1);
 floater(e.x,e.y-0.5,(res.crit?"CRIT ":"")+res.dmg,res.crit?"#ffb84d":"#fff");
 if(res.crit)sfx.crit();else sfx.hit();burst(e.x,e.y,"#ffd76b",5);
 if(res.killed)onKill(e,res);updateHud();}
function useSkill(id){var p=S.player;
 if((p.skillCd[id]||0)>0)return;
 var sk=E.SKILLS.find(function(k){return k.id===id;});p.skillCd[id]=sk.cd;
 if(id==="whirlwind"){beep(220,0.25,"sawtooth",0.07);burst(px,py,"#8fb7ff",24);
  S.map.enemies.filter(function(e){return !e.dead&&Math.hypot(e.x-px,e.y-py)<=1.8;})
   .forEach(function(e){var r=E.strikeEnemy(S,e,rng,1.5);
    floater(e.x,e.y-0.5,r.dmg,"#9be8ff");if(r.killed)onKill(e,r);});}
 else if(id==="frostnova"){beep(1200,0.35,"sine",0.07);burst(px,py,"#bfefff",30);
  S.map.enemies.filter(function(e){return !e.dead&&Math.hypot(e.x-px,e.y-py)<=3.2;})
   .forEach(function(e){frozen[e.id]=3;var r=E.strikeEnemy(S,e,rng,0.9);
    floater(e.x,e.y-0.5,"❄️"+r.dmg,"#bfefff");if(r.killed)onKill(e,r);});}
 else if(id==="dash"){beep(500,0.15,"sine",0.05);invuln=0.7;
  var dx=joy.x||face,dy=joy.y,m=Math.hypot(dx,dy)||1;
  tryMove(px+dx/m*2.6,py+dy/m*2.6);}
 else if(id==="mend"){var st=E.playerStats(S),heal=Math.round(st.maxHp*0.35);
  p.hp=Math.min(st.maxHp,p.hp+heal);floater(px,py-0.7,"+"+heal+" ❤️","#7fe0a8");sfx.potion();}
 save();updateHud();}
function tryMove(nx,ny){var m=S.map;
 function solid(x,y){var tx=Math.floor(x+0.5),ty=Math.floor(y+0.5);
  return tx<0||ty<0||tx>=m.w||ty>=m.h||m.grid[ty][tx]!==1;}
 if(!solid(nx,py))px=nx; if(!solid(px,ny))py=ny;
 S.player.x=Math.round(px);S.player.y=Math.round(py);}
function interact(){var m=S.map;
 var near=function(o){return Math.hypot(o.x-px,o.y-py)<=1.6;};
 if(near(m.stairs)){
  var boss=m.enemies.find(function(e){return e.boss&&!e.dead;});
  if(boss){toast("☠️ Defeat "+boss.name+" to descend!");sfx.boss();return;}
  E.descend(S);syncPos();frozen={};sfx.chest();
  toast("⬇️ Floor "+S.floor+" — "+biome().name+(S.map.bossFloor?" · ☠️ BOSS":""));
  if(S.map.bossFloor)sfx.boss();
  passport(S.floor*500+S.stats.kills*10,null,S.floor>=4);
  save();updateHud();return;}
 var chest=m.chests.find(function(c){return !c.opened&&near(c);});
 if(chest){chest.opened=true;S.stats.chests++;E.addItem(S,chest.loot);E.checkQuests(S);
  sfx.chest();burst(chest.x,chest.y,"#ffd76b",18);
  toast("🎁 "+chest.loot.icon+" "+chest.loot.name+(chest.loot.amount?" ("+chest.loot.amount+" gold)":""));
  save();updateHud();return;}
 if(m.merchant&&near(m.merchant)){openMerchant();return;}
 if(!m.shrine.used&&near(m.shrine)){m.shrine.used=true;
  var st=E.playerStats(S);S.player.hp=st.maxHp;S.player.potions++;
  toast("⛲ Shrine blessing: full health + potion");sfx.potion();save();updateHud();return;}
 toast("Nothing here — stairs ⬇️ chest 🎁 merchant 🧙 shrine ⛲");}
function death(){sfx.kill();burst(px,py,"#e0455a",40);
 var res=E.die(S);syncPos();
 if(res.permadeath){running=false;try{localStorage.removeItem(SAVE);}catch(e){}
  showOverlay("☠️ Permadeath","<p>Your delve ends on floor "+S.floor+". Kills "+S.stats.kills+", level "+S.player.level+".</p><p>The Moondeep keeps what it takes.</p>");
  passport(S.stats.kills*10+S.floor*100,"bronze",true);menuStats();return;}
 toast("💀 You wake at the entrance… lost "+res.goldLost+" gold"+(res.itemLost?" and "+res.itemLost.name:""));
 invuln=2;save();updateHud();}
function itemHtml(it,btn){return '<div class="item"><div class="ic">'+it.icon+'</div><div class="grow">'+
 '<b class="r-'+it.rarity+'">'+it.name+'</b> <small>('+it.rarity+" "+it.kind+")</small><br><small>"+
 (it.atk?"⚔️+"+it.atk+" ":"")+(it.def?"🛡️+"+it.def+" ":"")+(it.heal?"❤️"+it.heal+" ":"")+
 "value 🪙"+it.value+"</small></div>"+(btn||"")+"</div>";}
function showOverlay(title,html){$("ov-title").textContent=title;$("ov-body").innerHTML=html;
 $("overlay").classList.remove("hidden");}
$("ov-close").onclick=function(){$("overlay").classList.add("hidden");updateHud();};
function openInv(){var p=S.player,eq=p.equip;
 var html="<p>Equipped:</p>"+["weapon","armor","ring"].map(function(k){
   return eq[k]?itemHtml(eq[k]):'<div class="item"><div class="grow">— no '+k+" —</div></div>";}).join("");
 html+="<p>Bag ("+S.inventory.length+") · 🪙 "+p.gold+" · 🧪 "+p.potions+"</p>";
 html+=S.inventory.length?S.inventory.map(function(it){
   return itemHtml(it,'<button data-equip="'+it.id+'">Equip</button> <button data-sell="'+it.id+'">Sell 🪙'+Math.max(1,Math.floor(it.value/2))+"</button>");}).join("")
  :"<p>Empty. Open chests, slay bosses.</p>";
 showOverlay("🎒 Bag & Equipment",html);
 $("ov-body").querySelectorAll("[data-equip]").forEach(function(b){b.onclick=function(){
   E.equipItem(S,b.dataset.equip);sfx.gold();save();openInv();updateHud();};});
 $("ov-body").querySelectorAll("[data-sell]").forEach(function(b){b.onclick=function(){
   E.sellItem(S,b.dataset.sell);sfx.gold();save();openInv();updateHud();};});}
function openMerchant(){var m=S.map.merchant;
 var html="<p>🧙 \"Fine wares, delver. Gold only, no refunds.\" · Your 🪙 "+S.player.gold+"</p>";
 html+=m.stock.map(function(it,i){return itemHtml(it,
   '<button data-buy="'+i+'" '+(S.player.gold<it.value?"disabled":"")+">Buy 🪙"+it.value+"</button>");}).join("");
 html+="<p>Sell from your 🎒 Bag (half value).</p>";
 showOverlay("🧙 Wandering Merchant",html);
 $("ov-body").querySelectorAll("[data-buy]").forEach(function(b){b.onclick=function(){
   var it=m.stock[+b.dataset.buy],r=E.buyItem(S,it);
   if(r.ok){m.stock.splice(+b.dataset.buy,1);sfx.gold();save();openMerchant();updateHud();}
   else toast("Not enough gold");};});}
function openQuests(){var html=E.QUESTS.map(function(q){
  var val=q.metric==="floor"?S.floor:S.stats[q.metric]||0,done=S.questClaimed[q.id];
  return '<div class="quest">'+(done?"✅":"⬜")+" <b>"+q.name+"</b> — "+q.desc+
   " ("+Math.min(val,q.goal)+"/"+q.goal+") · reward 🪙"+q.reward+"</div>";}).join("");
 html+="<p>Story: biome "+(Math.floor((S.floor-1)/3)+1)+" of the Moondeep. Bosses felled: "+S.stats.bosses+
  " · Deaths: "+S.stats.deaths+(S.permadeath?" · ☠️ PERMADEATH":"")+"</p>";
 showOverlay("📜 Quests",html);}
function openMap(){showOverlay("🗺️ Floor "+S.floor+" — "+biome().name,
 '<canvas id="minimap" width="520" height="360"></canvas><p>🟡 you · 🔴 foes · ⬇️ stairs · 🧙 merchant</p>');
 var c=$("minimap"),x=c.getContext("2d"),m=S.map,tw=520/m.w,th=360/m.h;
 for(var yy=0;yy<m.h;yy++)for(var xx=0;xx<m.w;xx++){if(m.grid[yy][xx]===1){
   x.fillStyle=biome().floor;x.fillRect(xx*tw,yy*th,tw,th);}}
 x.fillStyle="#fff";x.fillText("⬇️",m.stairs.x*tw,m.stairs.y*th+10);
 m.enemies.forEach(function(e){if(!e.dead){x.fillStyle=e.boss?"#ffb84d":"#ff3c6e";
   x.fillRect(e.x*tw,e.y*th,tw,th);}});
 if(m.merchant){x.fillStyle="#7fe0a8";x.fillRect(m.merchant.x*tw,m.merchant.y*th,tw,th);}
 x.fillStyle="#ffd76b";x.beginPath();x.arc(px*tw+tw/2,py*th+th/2,6,0,7);x.fill();}
document.querySelectorAll("[data-panel]").forEach(function(b){b.onclick=function(){
 if(b.dataset.panel==="inv")openInv();else if(b.dataset.panel==="quests")openQuests();else openMap();};});
$("btn-attack").onclick=attack;$("btn-interact").onclick=interact;
$("btn-potion").onclick=function(){var r=E.usePotion(S);
 if(r.ok){floater(px,py-0.7,"+"+r.heal+" ❤️","#7fe0a8");sfx.potion();save();}
 else toast(r.reason==="no-potions"?"No potions!":"Already full health");updateHud();};
window.addEventListener("keydown",function(e){keys[e.key.toLowerCase()]=true;
 if(e.key===" "){e.preventDefault();attack();}
 if(e.key.toLowerCase()==="e")interact();
 if(e.key.toLowerCase()==="q")$("btn-potion").click();
 var n=parseInt(e.key);if(n>=1&&n<=4&&S&&S.player.skills[n-1])useSkill(S.player.skills[n-1]);});
window.addEventListener("keyup",function(e){keys[e.key.toLowerCase()]=false;});
var joyEl=$("joy"),knob=$("joyknob"),joyId=null;
function joyMove(t){var r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
 var dx=t.clientX-cx,dy=t.clientY-cy,d=Math.hypot(dx,dy),max=42;
 if(d>max){dx*=max/d;dy*=max/d;}
 knob.style.left=(34+dx)+"px";knob.style.top=(34+dy)+"px";
 joy.x=dx/max;joy.y=dy/max;}
joyEl.addEventListener("pointerdown",function(e){joyId=e.pointerId;joyEl.setPointerCapture(joyId);joyMove(e);});
joyEl.addEventListener("pointermove",function(e){if(e.pointerId===joyId)joyMove(e);});
function joyEnd(){joyId=null;joy.x=0;joy.y=0;knob.style.left="34px";knob.style.top="34px";}
joyEl.addEventListener("pointerup",joyEnd);joyEl.addEventListener("pointercancel",joyEnd);
function update(dt){if(!S)return;
 atkCd=Math.max(0,atkCd-dt);invuln=Math.max(0,invuln-dt);
 Object.keys(S.player.skillCd).forEach(function(k){S.player.skillCd[k]=Math.max(0,S.player.skillCd[k]-dt);});
 var dx=joy.x,dy=joy.y;
 if(keys["a"]||keys["arrowleft"])dx-=1;if(keys["d"]||keys["arrowright"])dx+=1;
 if(keys["w"]||keys["arrowup"])dy-=1;if(keys["s"]||keys["arrowdown"])dy+=1;
 var m=Math.hypot(dx,dy);
 if(m>0.15){dx/=Math.max(1,m);dy/=Math.max(1,m);face=dx!==0?Math.sign(dx):face;
  tryMove(px+dx*4.4*dt,py+dy*4.4*dt);}
 // traps
 S.map.traps.forEach(function(t){if(!t.sprung&&Math.round(px)===t.x&&Math.round(py)===t.y){
   t.sprung=true;S.player.hp-=t.dmg;floater(px,py-0.6,"🪤 -"+t.dmg,"#ff7a5c");sfx.hurt();
   if(S.player.hp<=0)death();updateHud();}});
 // enemies AI
 S.map.enemies.forEach(function(e){if(e.dead)return;
  if(frozen[e.id]>0){frozen[e.id]-=dt;return;}
  var d=Math.hypot(px-e.x,py-e.y);
  if(d<7)e.aggro=true;
  if(e.aggro&&d>0.85){var vx=(px-e.x)/d,vy=(py-e.y)/d;
    var nx=e.x+vx*e.speed*dt,ny=e.y+vy*e.speed*dt;
    if(S.map.grid[Math.floor(ny+0.5)][Math.floor(nx+0.5)]===1){e.x=nx;e.y=ny;}}
  e.atkCd=(e.atkCd||0)-dt;
  if(d<=0.95&&e.atkCd<=0){e.atkCd=e.boss?0.9:1.2;
    if(invuln<=0){var r=E.enemyStrike(S,e,rng);
      floater(px,py-0.7,"-"+r.dmg,"#ff7a5c");sfx.hurt();burst(px,py,"#e0455a",6);
      if(r.dead)death();updateHud();}}});
 floaters=floaters.filter(function(f){f.t+=dt;f.y-=dt*0.8;return f.t<1.1;});
 particles=particles.filter(function(p){p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;return p.t<0.6;});
 if(Math.random()<dt*0.5)updateHud();}
function draw(){var cv=$("cv"),ctx=cv.getContext("2d");
 var W=cv.clientWidth,H=cv.clientHeight;
 if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
 var T=44,b=biome(),camX=px*T-W/2,camY=py*T-H/2;
 ctx.fillStyle="#05070f";ctx.fillRect(0,0,W,H);
 var x0=Math.max(0,Math.floor(camX/T)),x1=Math.min(S.map.w-1,Math.ceil((camX+W)/T));
 var y0=Math.max(0,Math.floor(camY/T)),y1=Math.min(S.map.h-1,Math.ceil((camY+H)/T));
 for(var y=y0;y<=y1;y++)for(var x=x0;x<=x1;x++){
   var sx=x*T-camX,sy=y*T-camY;
   if(S.map.grid[y][x]===1){ctx.fillStyle=(x+y)%2?b.floor:b.floor2;ctx.fillRect(sx,sy,T,T);
     ctx.strokeStyle="#ffffff10";ctx.strokeRect(sx,sy,T,T);}
   else{ctx.fillStyle=b.wall;ctx.fillRect(sx,sy,T,T);
     if(y+1<S.map.h&&S.map.grid[y+1][x]===1){ctx.fillStyle=b.accent+"55";ctx.fillRect(sx,sy+T-5,T,5);}}}
 function ent(x,y,icon,size){ctx.font=(size||30)+"px serif";ctx.textAlign="center";ctx.textBaseline="middle";
   ctx.fillText(icon,x*T-camX+T/2,y*T-camY+T/2);}
 var m=S.map;
 ent(m.stairs.x,m.stairs.y,"⬇️",32);
 m.chests.forEach(function(c){ent(c.x,c.y,c.opened?"📭":"🎁",28);});
 m.traps.forEach(function(t){if(t.sprung)ent(t.x,t.y,"🪤",22);});
 ent(m.shrine.x,m.shrine.y,m.shrine.used?"⛲":"✨",28);
 if(m.merchant)ent(m.merchant.x,m.merchant.y,"🧙",34);
 m.enemies.forEach(function(e){if(e.dead)return;
   var bob=Math.sin(performance.now()/300+e.x)*2;
   ctx.font=(e.boss?44:30)+"px serif";ctx.textAlign="center";
   ctx.fillText(e.icon,e.x*T-camX+T/2,e.y*T-camY+T/2+bob);
   if(frozen[e.id]>0)ent(e.x,e.y,"❄️",20);
   var w=e.boss?52:34;ctx.fillStyle="#000a";ctx.fillRect(e.x*T-camX+T/2-w/2,e.y*T-camY+2,w,5);
   ctx.fillStyle=e.boss?"#ffb84d":"#ff3c6e";
   ctx.fillRect(e.x*T-camX+T/2-w/2,e.y*T-camY+2,w*Math.max(0,e.hp/e.maxHp),5);});
 // player
 if(invuln<=0||Math.floor(performance.now()/90)%2===0){
   ctx.save();ctx.translate(px*T-camX+T/2,py*T-camY+T/2);ctx.scale(face,1);
   ctx.font="36px serif";ctx.textAlign="center";ctx.textBaseline="middle";
   ctx.shadowColor=b.glow;ctx.shadowBlur=16;ctx.fillText("🧝",0,0);ctx.restore();}
 particles.forEach(function(p){ctx.fillStyle=p.color;
   ctx.fillRect(p.x*T-camX+T/2,p.y*T-camY+T/2,4,4);});
 floaters.forEach(function(f){ctx.font="bold 17px Georgia";ctx.textAlign="center";
   ctx.fillStyle=f.color;ctx.strokeStyle="#000";ctx.lineWidth=3;
   var fx=f.x*T-camX+T/2,fy=f.y*T-camY;ctx.strokeText(f.text,fx,fy);ctx.fillText(f.text,fx,fy);});
 // darkness vignette + lantern
 var g=ctx.createRadialGradient(W/2,H/2,120,W/2,H/2,Math.max(W,H)*0.72);
 g.addColorStop(0,"rgba(0,0,0,0)");g.addColorStop(1,"rgba(2,3,10,0.82)");
 ctx.fillStyle=g;ctx.fillRect(0,0,W,H);}
function loop(t){if(!running)return;var dt=Math.min(0.05,(t-lastT)/1000);lastT=t;
 update(dt);draw();requestAnimationFrame(loop);}
setInterval(function(){if(running)save();},15000);
menuStats();

window.__saveNow=function(){try{save()}catch(e){}};/*save-guard*/
})();
