/* Money Tycoon: Commercial Empire — canvas UI. commercial-empire-1 · lantern-lane-1 */
(function(){
'use strict';
var E=window.MoneyTycoonEngine;
var $=function(id){return document.getElementById(id);};
var canvas=$('game'),ctx=canvas.getContext('2d'),mini=$('minimap'),mctx=mini.getContext('2d');
var S=null,running=false,paused=false,lastT=0,saveT=0,cam={x:840,y:565},shake=0;
var keys={},joy={x:0,y:0,active:false},floaters=[],particles=[],panel=null,audio=null,ambGain=null;
var tapPath=null,tapMark=null,dirtySave=false,hudCache={},miniT=0;
function buzz(ms){ try{ if(navigator.vibrate) navigator.vibrate(ms); }catch(e){} }
function coinPop(x,y,n,big){ for(var i=0;i<(n||8);i++){ var a=Math.random()*6.28,sp=60+Math.random()*170;
  particles.push({x:x,y:y,vx:Math.cos(a)*sp,vy:-Math.abs(Math.sin(a)*sp)-120,g:520,r:big?5:3.5,t:0,life:0.9+Math.random()*0.5,
    icon:Math.random()<0.75?'🪙':'✨'}); } if(particles.length>220)particles.splice(0,particles.length-220); }
function floater(x,y,text,color){ floaters.push({x:x,y:y,text:text,t:0,color:color||'#ffe9a8'}); }

function loadState(){
  var raw=null;
  try{ raw=JSON.parse(localStorage.getItem(E.SAVE_KEY)||'null'); }catch(e){}
  var s=E.normalize(raw);
  if(!s){ try{ s=E.normalize(JSON.parse(localStorage.getItem(E.BACKUP_KEY)||'null')); }catch(e){} }
  if(!s){
    var old=null; try{ old=JSON.parse(localStorage.getItem(E.OLD_SAVE_KEY)||'null'); }catch(e){}
    s=old?E.migrateOld(old,Date.now()):E.createState({now:Date.now()});
  }
  // offline earnings via claim token (anti double-grant, cooldown in engine)
  if(s.lastSeen&&Date.now()-s.lastSeen>10*60*1000){
    var r=E.claimOffline(s,(Date.now()-s.lastSeen)/1000,Date.now());
    if(r.seconds>0) s.offlineNote='While you were away: sales '+E.moneyFmt(r.gross)+
      ', costs '+E.moneyFmt(r.costs)+', net '+E.moneyFmt(r.net)+' (25% efficiency, 2h cap).';
  }
  s.lastSeen=Date.now();
  return s;
}
function save(){
  if(!S) return;
  try{
    var prev=localStorage.getItem(E.SAVE_KEY);
    if(prev&&E.normalize(JSON.parse(prev))) localStorage.setItem(E.BACKUP_KEY,prev); // atomic: backup first
    S.lastSeen=Date.now();
    localStorage.setItem(E.SAVE_KEY,JSON.stringify(E.serialize(S)));
  }catch(e){}
}
function toast(msg){ var t=$('toast'); t.textContent=msg; t.style.opacity=1;
  clearTimeout(toast._h); toast._h=setTimeout(function(){t.style.opacity=0;},2600); }
function beep(freq,dur,type,vol){
  if(!audio||S.settings.muted) return;
  var o=audio.createOscillator(),g=audio.createGain();
  o.type=type||'sine'; o.frequency.value=freq;
  g.gain.setValueAtTime((vol||0.12)*S.settings.sfx,audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001,audio.currentTime+(dur||0.15));
  o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime+(dur||0.15));
}
function initAudio(){
  if(audio) { if(audio.resume)audio.resume(); return; }
  try{
    audio=new (window.AudioContext||window.webkitAudioContext)();
    var len=audio.sampleRate*2,buf=audio.createBuffer(1,len,audio.sampleRate),d=buf.getChannelData(0);
    for(var i=0;i<len;i++) d[i]=(Math.random()*2-1)*0.25;
    var src=audio.createBufferSource(); src.buffer=buf; src.loop=true;
    var f=audio.createBiquadFilter(); f.type='lowpass'; f.frequency.value=420;
    ambGain=audio.createGain(); ambGain.gain.value=S.settings.muted?0:S.settings.amb*0.05;
    src.connect(f); f.connect(ambGain); ambGain.connect(audio.destination); src.start();
  }catch(e){ audio=null; }
}
function handleEvents(){
  S.events.splice(0).forEach(function(ev){
    if(/^(sale|collect|autostock|autocrate|delivery|mission|open|buy|build|hire|district)$/.test(ev.type)) dirtySave=true;
    if(ev.type==='sale'){ beep(1180,0.09,'square',0.06); setTimeout(function(){beep(1560,0.12,'square',0.05);},60);
      coinPop(ev.x,ev.y-24,7); floater(ev.x,ev.y-44,'+'+E.moneyFmt(ev.amount),'#7bd88f'); }
    else if(ev.type==='greet'){ beep(920,0.07,'sine',0.05);
      floater(ev.x,ev.y,'💬 hi '+ev.name+'!','#bfe3ff'); }
    else if(ev.type==='talk'){ beep(1040,0.1,'triangle',0.09); buzz(18);
      coinPop(ev.x,ev.y,5); floater(ev.x,ev.y-8,'💬 served '+ev.name+' +patience','#7bd88f'); }
    else if(ev.type==='autostock'){ beep(180,0.16,'sine',0.16); buzz(24);
      floater(ev.x,ev.y,'📦 stocked ×'+ev.qty,'#ffe9a8'); }
    else if(ev.type==='autocrate'){ beep(320,0.12,'triangle',0.1); buzz(14);
      floater(ev.x,ev.y,'📦 '+ev.qty+'×'+E.PRODUCTS[ev.prod].icon+' → '+E.BIZ[E.PRODUCTS[ev.prod].biz].name,'#ffe9a8'); }
    else if(ev.type==='unload-help'){ beep(440,0.12,'square',0.06); buzz(20);
      floater(ev.x,ev.y,'💪 unloading faster!','#bfe3ff'); }
    else if(ev.type==='district'){ beep(660,0.3,'triangle',0.16); buzz(60);
      coinPop(ev.x,ev.y,26,true); toast('🏮 Lantern Lane unlocked — bakery, toys & clothing plots to the south!'); }
    else if(ev.type==='mission'){ beep(880,0.18,'triangle',0.14);
      toast('🏆 '+ev.name+'  +'+E.moneyFmt(ev.reward));
      try{ if(window.ArcadePassport) window.ArcadePassport.submitResult(
        {game:'money-tycoon',score:Math.round(S.stats.revenue),completed:ev.id==='m12'}); }catch(e){} }
    else if(ev.type==='delivery'){ beep(220,0.25,'sawtooth',0.07); toast('🚚 Delivered '+ev.qty+' × '+E.PRODUCTS[ev.prod].name); }
    else if(ev.type==='collect'){ beep(990,0.14,'triangle',0.12);
      setTimeout(function(){beep(1320,0.14,'triangle',0.1);},70); buzz(28);
      coinPop(ev.x||S.player.x,(ev.y||S.player.y)-16,14,true);
      floater(ev.x||S.player.x,(ev.y||S.player.y)-46,'💰 +'+E.moneyFmt(ev.amount),'#ffd166');
      if(!ev.auto) toast('💰 Collected '+E.moneyFmt(ev.amount)); }
    else if(ev.type==='crew-rest'){ toast('😴 Treasury empty — crew resting. Collect a till!'); }
    else if(ev.type==='stockout'){ floaters.push({x:E.BIZ[ev.biz].door.x,y:E.BIZ[ev.biz].door.y-30,text:'out of stock!',t:0,color:'#ff9d9d'}); }
    else if(ev.type==='produce'){ beep(640,0.08,'square',0.04); }
    else if(ev.type==='open'&&ev.auto){ beep(880,0.2,'triangle',0.14); buzz(30);
      toast('🟢 Open! First customers are on their way'); }
    else if(ev.type==='buy'||ev.type==='build'||ev.type==='hire'){ beep(740,0.16,'triangle',0.12); }
  });
}
function act(result,okMsg){
  if(result&&result.ok){ if(okMsg)toast(okMsg); save(); refreshPanel(); }
  else toast('⚠️ '+((result&&result.why)||'Cannot do that'));
  updateHUD();
}

/* ---------- panels ---------- */
function row(html,btn){ return '<div class="row"><div class="grow">'+html+'</div>'+(btn||'')+'</div>'; }
function btn(label,fn,disabled,alt){ return '<button class="act'+(alt?' alt':'')+'" data-act="'+fn+'"'+
  (disabled?' disabled':'')+'>'+label+'</button>'; }
var ACTIONS={};
function panelHTML(name){
  var h='';
  if(name==='build'){
    h+='<p class="small">Buy → build → stock → open. Rent, utilities &amp; wages run every minute; a closed shop halves utilities. Walk near tills/shelves/warehouse: it just happens.</p>';
    ['grocery','cafe','workshop','bakery','toys','clothing'].forEach(function(id){ var d=E.BIZ[id],b=S.biz[id];
      var status=(d.district===2&&!S.district2)?'🔒 Lantern Lane locked':!b.owned?'Plot for sale':!b.built?'Owned — not built':(b.open?'🟢 Open':'🔴 Closed')+' · Lv'+b.level;
      var stock=d.products.map(function(p){return E.PRODUCTS[p].icon+b.stock[p];}).join(' ');
      var profit=E.bizProfitPerMin(S,id);
      h+=row('<b>'+d.icon+' '+d.name+'</b> <span class="small">'+status+'</span><br><span class="small">'+d.blurb+
        '<br>Shelves '+stock+' / '+E.shelfCap(S,b)+' · Till <b>'+E.moneyFmt(b.till)+'</b> · Revenue '+E.moneyFmt(b.revenue)+
        '<br>Fixed costs <span class="neg">'+E.moneyFmt(-profit)+'/min</span> · Prices ×'+E.effectivePriceMult(S,b).toFixed(2)+' (hard cap ×8)</span>',
        !b.owned?btn('Buy '+E.moneyFmt(d.plot),'buy:'+id,S.money<d.plot||(d.district===2&&!S.district2)):
        !b.built?btn('Build '+E.moneyFmt(d.build),'build:'+id,S.money<d.build):
        btn(b.open?'Close':'Open','toggle:'+id,false,true)+
        (b.till>0?btn('Collect','collect:'+id):'')+
        (b.level<3?btn('Upgrade','upgrade:'+id,false,true):''));
      if(b.built) h+=row('<span class="small">Price level</span>',
        [0,1,2].map(function(t){return btn(['Value ×0.85','Normal ×1','Premium ×1.2'][t],
          'price:'+id+':'+t,b.priceTier===t,b.priceTier!==t);}).join(' '));
    });
    if(!S.district2) h+=row('<b>🏮 Lantern Lane (second street)</b><br><span class="small">Bakery, toys &amp; tech and clothing plots south of the park. Needs 2 owned businesses.</span>',
      btn('Unlock '+E.moneyFmt(E.DISTRICT2_COST),'district',E.ownedCount(S)<2||S.money<E.DISTRICT2_COST));
    else h+=row('<b>🏮 Lantern Lane unlocked</b> <span class="small">— second street open to the south</span>');
    h+=row('<b>🏭 Warehouse</b> <span class="small">Lv'+S.warehouse.level+' · '+
      E.warehouseTotal(S)+'/'+E.warehouseCap(S)+' units stored'+
      (E.pendingUnits(S)?' · '+E.pendingUnits(S)+' incoming':'')+'</span>',
      S.warehouse.level<3?btn('Expand','whup',false,true):'');
    if(S.workers.some(function(w){return w.resting;}))
      h+=row('<b>😴 Crew resting — treasury empty</b><br><span class="small">One tap: collect every till (+ emergency credit if needed).</span>',
        btn('Recover treasury','recover'));
  }
  else if(name==='order'){
    h+='<p class="small">A supplier truck physically delivers to the warehouse. Carry crates to shelves (or hire stockers). You cannot sell stock you do not possess.</p>';
    h+=row('<b>🏭 Warehouse</b> <span class="small">'+E.warehouseTotal(S)+'/'+E.warehouseCap(S)+
      (E.pendingUnits(S)?' · '+E.pendingUnits(S)+' incoming':'')+'</span>');
    Object.keys(E.PRODUCTS).sort(function(a,b){
      return (S.biz[E.PRODUCTS[b].biz].built?1:0)-(S.biz[E.PRODUCTS[a].biz].built?1:0); })
    .forEach(function(pid){ var p=E.PRODUCTS[pid]; if(p.made) return;
      var b=S.biz[p.biz];
      h+=row('<b>'+p.icon+' '+p.name+'</b> <span class="small">for '+E.BIZ[p.biz].name+(E.BIZ[p.biz].district===2&&!S.district2?' 🔒':'')+
        ' · cost '+E.moneyFmt(p.cost)+' → sells '+E.moneyFmt(E.unitPrice(S,b,pid))+
        '<br>Warehouse '+S.warehouse.stock[pid]+' · Shelf '+b.stock[pid]+'</span>',
        btn('Order ×20','order:'+pid+':20')+' '+btn('×50','order:'+pid+':50',false,true)+
        (S.warehouse.stock[pid]>0&&!S.player.carry?btn('Take crate','crate:'+pid,false,true):''));
    });
    if(S.player.carry) h+=row('<b>🎒 Carrying '+S.player.carry.qty+' × '+E.PRODUCTS[S.player.carry.prod].name+
      '</b><br><span class="small">Walk to the '+E.BIZ[E.PRODUCTS[S.player.carry.prod].biz].name+' shelves, tap ACT.</span>',
      btn('Return crate','returncrate',false,true));
    h+='<p class="small">🔧 Gadgets are made in the workshop: an operator turns 2 parts (raw value '+E.moneyFmt(2*E.PRODUCTS.parts.price)+
      ') into one gadget ('+E.moneyFmt(E.PRODUCTS.gadget.price)+', ×1.25 value-add, cap ×1.8).</p>';
  }
  else if(name==='crew'){
    h+='<p class="small">Wages run every minute. New staff start at 55% efficiency and ramp to 100% over 5 minutes — hiring is an investment, not an instant win. Cashiers clear queues, stockers restock, operators make gadgets, managers speed checkout + patience.</p>';
    Object.keys(E.ROLES).forEach(function(role){ var r=E.ROLES[role];
      h+=row('<b>'+r.icon+' '+r.name+'</b> <span class="small">'+E.moneyFmt(r.wage)+'/min · signing '+E.moneyFmt(r.wage*4)+'</span>',
        Object.keys(E.BIZ).filter(function(id){return S.biz[id].built&&(role!=='operator'||id==='workshop');})
          .map(function(id){return btn(E.BIZ[id].icon,'hire:'+role+':'+id,false,true);}).join(' ')||'<span class="small">build first</span>');
    });
    S.workers.forEach(function(w){
      h+=row('<b>'+E.ROLES[w.role].icon+' '+w.name+'</b> <span class="small">'+E.ROLES[w.role].name+' @ '+E.BIZ[w.biz].name+
        ' · '+Math.round(E.workerEfficiency(S,w)*100)+'% efficiency · '+(w.resting?'😴 resting':w.state)+
        (w.carry?' · carrying '+w.carry.qty+' '+E.PRODUCTS[w.carry.prod].name:'')+'</span>',
        btn('Fire','fire:'+w.id,false,true));
    });
    if(!S.workers.length) h+='<p class="small">No staff yet — you are cashier, stocker and manager. Stand near a counter to run checkout yourself.</p>';
  }
  else if(name==='missions'){
    if(S.mode==='sandbox') h+='<p>Sandbox district — no missions, just build.</p>';
    E.MISSIONS.forEach(function(m){ var done=S.missionsClaimed[m.id];
      h+=row((done?'✅':'⬜')+' <b>'+m.name+'</b><br><span class="small">'+m.desc+' · reward '+E.moneyFmt(m.reward)+'</span>'); });
    h+=row('<b>⭐ Reputation '+Math.round(S.reputation)+'/100</b><br><span class="small">Served '+S.stats.served+
      ' · lost '+S.stats.lost+' · lifetime revenue '+E.moneyFmt(S.stats.revenue)+'</span>');
  }
  else if(name==='ledger'){
    h+='<p class="small">Every transaction, reason-coded. Balance <b>'+E.moneyFmt(S.money)+'</b></p>';
    var items=S.ledger.slice(-40).reverse();
    if(!items.length) h+='<p class="small">No transactions yet.</p>';
    items.forEach(function(l){ h+=row('<span class="small">'+l.reason+(l.biz?' · '+E.BIZ[l.biz].name:'')+'</span>',
      '<b class="'+(l.amount>=0?'pos':'neg')+'">'+(l.amount>=0?'+':'')+E.moneyFmt(l.amount)+'</b>'); });
  }
  else if(name==='more'){
    h+=row('<b>🎪 Midnight Marquee</b> <span class="small">ADD-ON Lv'+S.marquee+'/3 · sale prices ×'+
      E.priceMult(S).toFixed(2)+' (prices only, hard cap ×8 with price tiers — never stock, wages or speed)</span>',
      S.marquee<3?btn('Buy '+E.moneyFmt([1200,2500,5000][S.marquee]),'marquee',false,true):'');
    h+=row('<b>🔊 Sound</b>','<label class="small">SFX <input type="range" id="volSfx" min="0" max="100" value="'+Math.round(S.settings.sfx*100)+'"></label>');
    h+=row('<b>🌆 Ambience</b>','<label class="small">Street <input type="range" id="volAmb" min="0" max="100" value="'+Math.round(S.settings.amb*100)+'"></label>');
    h+=row('<b>📳 Screen shake</b>',btn(S.settings.shake?'On':'Off','shake',false,true));
    h+=row('<b>📖 How to play</b><br><span class="small">Buy plot → build → order supplies → truck delivers to warehouse → carry crates to shelves (or hire stockers) → open → customers queue → collect till → pay wages/rent → reinvest. <b>Proximity:</b> walk near a till to auto-collect cash, near shelves to auto-stock your crate, near the warehouse door to grab the most-needed crate, near a queued customer and tap ACT to serve them, stand by an unloading truck to help. Heavy crates slow you down. Own 2 businesses to unlock Lantern Lane (bakery, toys, clothing). A closed or empty shop still costs rent.</span>');
    h+=row('<b>🏠 Back to arcade</b>',btn('Arcade hub','hub',false,true));
    h+=row('<b>🗑️ Reset district</b>',btn('Reset','reset',false,true));
  }
  return h;
}
function openPanel(name){
  panel=name; $('sheetTitle').textContent={build:'🏗️ Build & Businesses',order:'🚚 Supplies & Warehouse',
    crew:'👥 Crew',missions:'🏆 Missions',ledger:'🧾 Ledger',more:'⚙️ More'}[name];
  $('sheetBody').innerHTML=panelHTML(name); $('sheet').classList.remove('hidden');
  bindPanel();
}
function refreshPanel(){ if(panel&&!$('sheet').classList.contains('hidden')) openPanel(panel); }
function bindPanel(){
  Array.prototype.forEach.call($('sheetBody').querySelectorAll('[data-act]'),function(el){
    el.onclick=function(){ doAction(el.getAttribute('data-act')); }; });
  var vs=$('volSfx'),va=$('volAmb');
  if(vs) vs.oninput=function(){ S.settings.sfx=vs.value/100; save(); };
  if(va) va.oninput=function(){ S.settings.amb=va.value/100;
    if(ambGain) ambGain.gain.value=S.settings.muted?0:S.settings.amb*0.05; save(); };
}
function doAction(a){
  var p=a.split(':');
  if(p[0]==='district') act(E.unlockDistrict(S),'🏮 Lantern Lane unlocked!');
  else if(p[0]==='buy') act(E.buyPlot(S,p[1]),'Plot bought!');
  else if(p[0]==='build') act(E.buildBiz(S,p[1]),
    E.warehouseTotal(S)>0?'Built! Grab a starter crate at the warehouse 🏭':'Built! Order supplies next.');
  else if(p[0]==='toggle') act(E.toggleOpen(S,p[1]));
  else if(p[0]==='collect') act(E.collectTill(S,p[1]));
  else if(p[0]==='upgrade') act(E.upgradeBiz(S,p[1]),'Upgraded!');
  else if(p[0]==='whup') act(E.upgradeWarehouse(S),'Warehouse expanded!');
  else if(p[0]==='price') act(E.setPriceTier(S,p[1],+p[2]));
  else if(p[0]==='order') act(E.placeOrder(S,p[1],+p[2]),'🚚 Truck on its way…');
  else if(p[0]==='crate'){ act(E.takeCrate(S,p[1],12),'Crate picked up — walk it to the shelves');
    $('sheet').classList.add('hidden'); panel=null; }
  else if(p[0]==='returncrate') act(E.returnCrate(S));
  else if(p[0]==='hire') act(E.hire(S,p[1],p[2]),'Hired! (55% efficiency, ramps up)');
  else if(p[0]==='fire') act(E.fire(S,+p[1]));
  else if(p[0]==='recover') act(E.recoverTreasury(S),'Treasury recovered — crew back to work');
  else if(p[0]==='marquee') act(E.buyMarquee(S),'Marquee up! Prices only.');
  else if(p[0]==='shake'){ S.settings.shake=!S.settings.shake; save(); refreshPanel(); }
  else if(p[0]==='hub'){ save(); location.href='../arcade/'; }
  else if(p[0]==='reset'){ if(confirm('Reset the whole district?')){ localStorage.removeItem(E.SAVE_KEY);
    localStorage.removeItem(E.BACKUP_KEY); S=E.createState({now:Date.now()}); save(); refreshPanel(); updateHUD(); toast('Fresh district'); } }
  updateHUD();
}

/* ---------- interact ---------- */
function nearestContext(){
  var pl=S.player,best=null,bd=1e9;
  S.customers.forEach(function(c){ if(c.state!=='queue'&&c.state!=='checkout')return;
    var d=Math.hypot(pl.x-c.x,pl.y-c.y);
    if(d<170&&d<bd){ bd=d; best={label:'SERVE '+E.CUSTOMER_TYPES[c.type].icon+' '+c.name,
      fn:function(){act(E.serveCustomer(S,c.id));}}; } });
  S.trucks.forEach(function(t){ if(t.state!=='unload')return;
    var d=Math.hypot(pl.x-t.x,pl.y-t.y);
    if(d<200&&d<bd){ bd=d; best={label:'💪 HELP UNLOAD',fn:function(){act(E.helpUnload(S));}}; } });
  function consider(x,y,label,fn,auto){ var d=Math.hypot(pl.x-x,pl.y-y);
    if(d<150&&d<bd){ bd=d; best={label:label,fn:fn,auto:auto||null}; } }
  Object.keys(E.BIZ).forEach(function(id){ var d=E.BIZ[id],b=S.biz[id];
    if(!b.owned) consider(d.door.x,d.door.y,'BUY '+E.moneyFmt(d.plot),function(){act(E.buyPlot(S,id),'Plot bought!');});
    else if(!b.built) consider(d.door.x,d.door.y,'BUILD '+E.moneyFmt(d.build),function(){act(E.buildBiz(S,id),'Built!');});
    else {
      if(S.player.carry&&E.PRODUCTS[S.player.carry.prod].biz===id)
        consider(d.x+d.w/2,d.y+150,'⚡ STOCK SHELF',function(){act(E.stockShelf(S,id),'Shelves stocked 📦');},'stock:'+id);
      if(b.till>0) consider(d.counter.x,d.counter.y,'⚡ COLLECT '+E.moneyFmt(b.till),function(){act(E.collectTill(S,id));},'collect:'+id);
      consider(d.door.x,d.door.y,b.open?'CLOSE SHOP':'OPEN SHOP',function(){act(E.toggleOpen(S,id));});
    }
  });
  consider(E.WAREHOUSE.door.x,E.WAREHOUSE.door.y+20,'⚡ WAREHOUSE',
    function(){ openPanel('order'); },'warehouse');
  if(S.workers.some(function(w){return w.resting;}))
    consider(S.player.x,S.player.y,'RECOVER 💰',function(){act(E.recoverTreasury(S),'Crew back to work');});
  return best;
}

/* ---------- rendering ---------- */
function resize(){ var dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=innerWidth*dpr; canvas.height=innerHeight*dpr; ctx.setTransform(dpr,0,0,dpr,0,0); }
addEventListener('resize',resize); resize();
function rr(x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function person(x,y,color,icon,label,dir,carry,bob){ y+=(bob||0);
  ctx.fillStyle='rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(x,y+16,13,5,0,0,7); ctx.fill();
  ctx.fillStyle='#23283d'; rr(x-10,y+12,8,12,3); ctx.fill(); rr(x+2,y+12,8,12,3); ctx.fill();
  ctx.fillStyle='#14161f'; rr(x-11,y+22,10,5,2); ctx.fill(); rr(x+1,y+22,10,5,2); ctx.fill();
  ctx.fillStyle=color; rr(x-11,y-8,22,24,9); ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.18)'; rr(x-11,y-8,22,7,4); ctx.fill();
  ctx.fillStyle='#f2c99a'; ctx.beginPath(); ctx.arc(x,y-16,9,0,7); ctx.fill();
  ctx.fillStyle='#2b2118'; ctx.beginPath(); ctx.arc(x,y-20,9,Math.PI,0); ctx.fill();
  if(carry){ ctx.fillStyle='#b07a3f'; rr(x-13,y-2,26,18,3); ctx.fill();
    ctx.strokeStyle='#7a4d1f'; ctx.strokeRect(x-13,y-2,26,18); }
  if(icon){ ctx.font='13px system-ui'; ctx.textAlign='center'; ctx.fillText(icon,x+14,y-18); }
  if(label){ ctx.font='700 11px system-ui'; ctx.textAlign='center';
    ctx.fillStyle='rgba(0,0,0,.55)'; var w=ctx.measureText(label).width+8;
    rr(x-w/2,y-42,w,15,7); ctx.fill(); ctx.fillStyle='#ffe9a8'; ctx.fillText(label,x,y-31); }
}
function drawBuilding(id,cx,cy){
  var d=E.BIZ[id],b=S.biz[id],x=d.x-cx,y=d.y-cy;
  if(!b.owned){
    ctx.fillStyle='#3a3f33'; rr(x,y,d.w,d.h,14); ctx.fill();
    ctx.strokeStyle='#d4af37'; ctx.setLineDash([10,8]); ctx.lineWidth=3; rr(x+6,y+6,d.w-12,d.h-12,12); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle='#ffe9a8'; ctx.font='900 30px system-ui'; ctx.textAlign='center';
    ctx.fillText(d.icon+' FOR SALE',x+d.w/2,y+d.h/2-14);
    ctx.font='800 20px system-ui'; ctx.fillText(d.name+' · '+E.moneyFmt(d.plot),x+d.w/2,y+d.h/2+20);
    ctx.font='600 14px system-ui'; ctx.fillStyle='#cfc6ab'; ctx.fillText(d.blurb,x+d.w/2,y+d.h/2+46);
    return;
  }
  if(!b.built){
    ctx.fillStyle='#4a4238'; rr(x,y,d.w,d.h,14); ctx.fill();
    ctx.fillStyle='#ffe9a8'; ctx.font='900 26px system-ui'; ctx.textAlign='center';
    ctx.fillText('🏗️ '+d.name,x+d.w/2,y+d.h/2-8);
    ctx.font='800 18px system-ui'; ctx.fillText('Build for '+E.moneyFmt(d.build),x+d.w/2,y+d.h/2+24);
    return;
  }
  // interior floor + walls
  ctx.fillStyle='#262b42'; rr(x,y,d.w,d.h,14); ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.05)';
  for(var fx=x+18;fx<x+d.w-18;fx+=44) ctx.fillRect(fx,y+16,2,d.h-32);
  for(var fy=y+18;fy<y+d.h-18;fy+=44) ctx.fillRect(x+16,fy,d.w-32,2);
  ctx.strokeStyle=d.roof; ctx.lineWidth=16; rr(x+8,y+8,d.w-16,d.h-16,12); ctx.stroke();
  ctx.fillStyle='rgba(0,0,0,.35)'; rr(x+10,y+d.h-4,d.w,18,8); ctx.fill();
  ctx.fillStyle='#3a405c'; ctx.fillRect(x-14,d.doorSide==='south'?y+d.h:y-22,d.w+28,22);
  ctx.fillStyle='rgba(255,255,255,.14)';
  for(var pv=x-14;pv<x+d.w+14;pv+=46) ctx.fillRect(pv,d.doorSide==='south'?y+d.h:y-22,2,22);
  for(var aw=0;aw<8;aw++){ ctx.fillStyle=aw%2?d.color:'#f5ecd7';
    ctx.fillRect(x+d.w/2-128+aw*32,(d.doorSide==='south'?y+d.h-2:y-16),32,14); }
  ctx.fillStyle='rgba(255,214,130,.5)';
  [[x+22,y+178],[x+d.w-62,y+178]].forEach(function(wd){ rr(wd[0],wd[1],34,46,5); ctx.fill();
    ctx.strokeStyle='#20263e'; ctx.lineWidth=3; ctx.strokeRect(wd[0]+16,wd[1],2,46); ctx.strokeRect(wd[0],wd[1]+22,34,2); });
  ctx.fillStyle='#20263e'; rr(d.door.x-cx-24,(d.doorSide==='south'?y+d.h-44:y),48,44,6); ctx.fill();
  ctx.fillStyle='#ffd166'; ctx.beginPath();
  ctx.arc(d.door.x-cx+15,(d.doorSide==='south'?y+d.h-22:y+22),3.4,0,7); ctx.fill();
  // sign
  ctx.fillStyle=d.color; rr(x+d.w/2-150,y-24,300,42,10); ctx.fill();
  ctx.strokeStyle='#d4af37'; ctx.lineWidth=2; rr(x+d.w/2-150,y-24,300,42,10); ctx.stroke();
  ctx.fillStyle='#fff7dd'; ctx.font='900 19px system-ui'; ctx.textAlign='center';
  ctx.fillText(d.icon+' '+d.name+(b.level>1?' ★'.repeat(b.level-1):''),x+d.w/2,y+4);
  ctx.font='800 13px system-ui'; ctx.fillStyle=b.open?'#7bd88f':'#ff9d9d';
  ctx.fillText(b.open?'● OPEN':'● CLOSED',x+d.w-58,y+34);
  // shelves
  d.products.forEach(function(pid,i){ var p=E.PRODUCTS[pid],sp=E.shelfPoint(id,pid);
    var sx=sp.x-cx,sy=sp.y-cy;
    ctx.fillStyle='#5a4028'; rr(sx-52,sy-30,104,58,8); ctx.fill();
    ctx.fillStyle='#7a5735'; ctx.fillRect(sx-52,sy-6,104,5); ctx.fillRect(sx-52,sy+16,104,5);
    var n=Math.min(10,b.stock[pid]);
    ctx.font='17px system-ui';
    for(var k=0;k<n;k++) ctx.fillText(p.icon,sx-40+(k%5)*20,sy-12+Math.floor(k/5)*24);
    ctx.font='900 14px system-ui'; ctx.fillStyle=b.stock[pid]>0?'#ffe9a8':'#ff9d9d';
    ctx.fillText(p.name+' ×'+b.stock[pid],sx,sy+48);
  });
  // counter + till
  var kx=d.counter.x-cx,ky=d.counter.y-cy;
  ctx.fillStyle='#6b4a2a'; rr(kx-86,ky-20,172,40,9); ctx.fill();
  ctx.fillStyle='#8a6238'; rr(kx-86,ky-20,172,12,6); ctx.fill();
  ctx.font='20px system-ui'; ctx.fillText('🧾',kx-58,ky+7);
  ctx.font='900 15px system-ui'; ctx.fillStyle=b.till>0?'#7bd88f':'#cfc6ab';
  ctx.fillText('Till '+E.moneyFmt(b.till),kx+18,ky+6);
  if(id==='workshop'){ ctx.font='30px system-ui'; ctx.fillText('🔨',x+120,y+190);
    ctx.font='700 12px system-ui'; ctx.fillStyle='#cfc6ab';
    ctx.fillText('2⚙️ → 1🔧',x+120,y+214); }
  if(id==='bakery'){ ctx.font='30px system-ui'; ctx.fillText('🔥',x+70,y+215);
    ctx.font='700 12px system-ui'; ctx.fillStyle='#cfc6ab'; ctx.fillText('oven',x+70,y+238); }
  if(id==='toys'){ ctx.font='26px system-ui'; ctx.fillText('🎠',x+d.w-66,y+215); ctx.fillText('🚀',x+66,y+215); }
  if(id==='clothing'){ ctx.font='26px system-ui'; ctx.fillText('👗',x+66,y+215); ctx.fillText('🪞',x+d.w-66,y+215); }
  if(id==='cafe'){ ctx.font='22px system-ui';
    [[70,240],[d.w-70,240],[70,150]].forEach(function(t){ctx.fillText('🪑',x+t[0],y+t[1]);}); }
}
function draw(){
  var ZOOM=innerWidth<700?0.98:1.12, dpr=Math.min(2,window.devicePixelRatio||1);
  ctx.setTransform(dpr*ZOOM,0,0,dpr*ZOOM,0,0);
  var W=innerWidth/ZOOM,H=innerHeight/ZOOM;
  cam.x+=(S.player.x-cam.x)*0.08; cam.y+=(S.player.y-cam.y)*0.08;
  var cx=cam.x-W/2,cy=cam.y-H/2;
  if(shake>0){ cx+=(Math.random()-0.5)*shake; cy+=(Math.random()-0.5)*shake; shake*=0.85; }
  // ground
  ctx.fillStyle='#23273d'; ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#2b3049';
  for(var gx=-((cx%72)+72)%72;gx<W;gx+=72) for(var gy=-((cy%72)+72)%72;gy<H;gy+=72)
    ctx.fillRect(gx,gy,68,68);
  // street
  ctx.fillStyle='#171a29'; ctx.fillRect(0,E.WORLD.streetY-62-cy,W,124);
  ctx.fillStyle='#e9c46a';
  for(var sx=-((cx%90)+90)%90;sx<W;sx+=90) ctx.fillRect(sx,E.WORLD.streetY-3-cy,48,6);
  ctx.fillStyle='rgba(255,255,255,.16)'; ctx.fillRect(0,E.WORLD.streetY-62-cy,W,5);
  ctx.fillRect(0,E.WORLD.streetY+57-cy,W,5);
  // Lantern Lane (second street)
  ctx.fillStyle='#171a29'; ctx.fillRect(0,E.WORLD.streetY2-62-cy,W,124);
  ctx.fillStyle='#e9c46a';
  for(var sx2=-((cx%90)+90)%90;sx2<W;sx2+=90) ctx.fillRect(sx2,E.WORLD.streetY2-3-cy,48,6);
  ctx.fillStyle='rgba(255,255,255,.16)'; ctx.fillRect(0,E.WORLD.streetY2-62-cy,W,5);
  ctx.fillRect(0,E.WORLD.streetY2+57-cy,W,5);
  ctx.font='900 17px system-ui'; ctx.textAlign='center'; ctx.fillStyle='#ffe9a8';
  ctx.fillText('🏮 LANTERN LANE 🏮',840-cx,E.WORLD.streetY2-76-cy);
  if(!S.district2){ ctx.fillStyle='rgba(20,16,8,.55)';
    ctx.fillRect(0,E.WORLD.streetY2-62-cy,W,E.WORLD.h-(E.WORLD.streetY2-62));
    ctx.font='44px system-ui';
    for(var gx2=60;gx2<E.WORLD.w;gx2+=120) ctx.fillText('🚧',gx2-cx,E.WORLD.streetY2+8-cy);
    ctx.font='900 22px system-ui'; ctx.fillStyle='#ffe9a8';
    ctx.fillText('🔒 Unlock Lantern Lane in the Build panel ('+E.moneyFmt(E.DISTRICT2_COST)+', own 2 businesses)',840-cx,E.WORLD.streetY2+52-cy); }
  ctx.fillStyle='rgba(245,236,215,.5)';
  [320,840,1360].forEach(function(zx){ for(var zi=0;zi<5;zi++)
    ctx.fillRect(zx-cx-34,E.WORLD.streetY-50+zi*22-cy,68,11); });
  // park corner
  ctx.fillStyle='#1e3a2a'; rr(1080-cx,680-cy,470,300,24); ctx.fill();
  ctx.font='34px system-ui'; ctx.textAlign='center';
  [[1160,760],[1300,720],[1450,790],[1210,900],[1400,920]].forEach(function(t){
    if(window.MidnightArt) MidnightArt.tree(ctx,t[0]-cx,t[1]-cy,0.92,null,performance.now());
    else ctx.fillText('🌳',t[0]-cx,t[1]-cy); });
  ctx.fillStyle='#ffe9a8'; ctx.font='800 15px system-ui';
  ctx.fillText('🌙 Midnight Park — reputation grows here',1315-cx,975-cy);
  // warehouse
  var wh=E.WAREHOUSE,wx=wh.x-cx,wy=wh.y-cy;
  ctx.fillStyle='#2e3448'; rr(wx,wy,wh.w,wh.h,14); ctx.fill();
  if(window.MidnightArt) MidnightArt.texture(ctx,'metal',wx,wy,wh.w,wh.h,0.34);
  ctx.strokeStyle='#11162a'; ctx.lineWidth=16; rr(wx+8,wy+8,wh.w-16,wh.h-16,12); ctx.stroke();
  ctx.fillStyle='#3d5a80'; rr(wx+wh.w/2-160,wy-24,320,42,10); ctx.fill();
  ctx.strokeStyle='#d4af37'; ctx.lineWidth=2; rr(wx+wh.w/2-160,wy-24,320,42,10); ctx.stroke();
  ctx.fillStyle='#fff7dd'; ctx.font='900 18px system-ui';
  ctx.fillText('🏭 District Warehouse '+E.warehouseTotal(S)+'/'+E.warehouseCap(S),wx+wh.w/2,wy+4);
  ctx.fillStyle='#232a42';
  for(var rk=0;rk<3;rk++){ rr(wx+44,wy+64+rk*62,wh.w-88,44,6); ctx.fill();
    ctx.fillStyle='rgba(212,175,55,.35)'; ctx.fillRect(wx+44,wy+64+rk*62,wh.w-88,4);
    ctx.fillStyle='#232a42'; }
  ctx.fillStyle='#20263e'; rr(wx+wh.w/2-52,wy+wh.h-52,104,52,6); ctx.fill();
  ctx.strokeStyle='rgba(245,236,215,.35)'; ctx.lineWidth=3;
  for(var rl=0;rl<4;rl++){ ctx.beginPath(); ctx.moveTo(wx+wh.w/2-52,wy+wh.h-40+rl*11);
    ctx.lineTo(wx+wh.w/2+52,wy+wh.h-40+rl*11); ctx.stroke(); }
  var crates=Math.min(18,Math.ceil(E.warehouseTotal(S)/8));
  ctx.font='26px system-ui';
  for(var ci=0;ci<crates;ci++){ if(window.MidnightArt) MidnightArt.crate(ctx,wx+60+(ci%6)*52,wy+82+Math.floor(ci/6)*54,0.92);
    else ctx.fillText('📦',wx+60+(ci%6)*52,wy+90+Math.floor(ci/6)*54); }
  ctx.font='700 13px system-ui'; ctx.fillStyle='#cfc6ab';
  var whLines=Object.keys(E.PRODUCTS).filter(function(p){return S.warehouse.stock[p]>0;})
    .map(function(p){return E.PRODUCTS[p].icon+S.warehouse.stock[p];}).join('  ');
  ctx.fillText(whLines||'empty — order supplies',wx+wh.w/2,wy+wh.h-24);
  // businesses
  Object.keys(E.BIZ).forEach(function(id){ var d=E.BIZ[id];
    if(d.x+d.w>cx-60&&d.x<cx+W+60&&d.y+d.h>cy-60&&d.y<cy+H+60) drawBuilding(id,cx,cy); });
  // lamps
  ctx.font='24px system-ui';
  for(var lx=120;lx<E.WORLD.w;lx+=240){
    if(window.MidnightArt){ MidnightArt.lamp(ctx,lx-cx,E.WORLD.streetY-34-cy,0.95,performance.now());
      MidnightArt.lamp(ctx,lx-cx,E.WORLD.streetY2-48-cy,0.95,performance.now()+400); }
    else { ctx.fillText('🏮',lx-cx,E.WORLD.streetY-78-cy);
      ctx.fillText('🏮',lx-cx,E.WORLD.streetY2-92-cy); } }
  // trucks
  S.trucks.forEach(function(t){ var tx=t.x-cx,ty=t.y-cy;
    ctx.fillStyle='rgba(0,0,0,.4)'; ctx.beginPath(); ctx.ellipse(tx,ty+34,64,10,0,0,7); ctx.fill();
    ctx.fillStyle='#d4af37'; rr(tx-72,ty-30,104,58,8); ctx.fill();
    ctx.fillStyle='#2a3358'; rr(tx+32,ty-22,42,50,8); ctx.fill();
    ctx.fillStyle='#bfe3ff'; rr(tx+44,ty-16,24,20,4); ctx.fill();
    ctx.fillStyle='#111'; [-44,44].forEach(function(o){ctx.beginPath();ctx.arc(tx+o,ty+30,13,0,7);ctx.fill();});
    ctx.font='900 14px system-ui'; ctx.fillStyle='#241a02';
    ctx.fillText(t.cargo?('🚚 '+t.cargo.qty+'×'+E.PRODUCTS[t.cargo.prod].icon):'🚚',tx-20,ty+5);
  });
  // customers then workers then player (y-sorted-ish)
  var actors=[],nowMs=performance.now()/1000;
  (S.ambient||[]).forEach(function(a){actors.push({y:a.y,f:function(){
    person(a.x-cx,a.y-cy,a.color,'','',a.dir,false,Math.abs(Math.sin(nowMs*7+a.bobPhase))*-3); }});});
  S.customers.forEach(function(c){actors.push({y:c.y,f:function(){
    var bob=c.state==='queue'?Math.sin(nowMs*3.2+(c.bobPhase||0))*2.4:Math.abs(Math.sin(nowMs*8+(c.bobPhase||0)))*-3.2;
    var shuffle=c.state==='queue'?Math.sin(nowMs*1.4+(c.bobPhase||0))*3:0;
    person(c.x-cx+shuffle,c.y-cy,c.color,c.basketQty?'🛍️':E.CUSTOMER_TYPES[c.type].icon,
      c.state==='queue'?'💭 '+c.name:'',c.dir,false,bob); }});});
  S.workers.forEach(function(w){actors.push({y:w.y,f:function(){
    person(w.x-cx,w.y-cy,w.color,E.ROLES[w.role].icon,
      w.name+' '+(w.resting?'😴':Math.round(E.workerEfficiency(S,w)*100)+'%'),w.dir,!!w.carry); }});});
  actors.sort(function(a,b){return a.y-b.y;}).forEach(function(a){a.f();});
  person(S.player.x-cx,S.player.y-cy,'#d4af37','👑','YOU',S.player.dir,!!S.player.carry,
    (keys.ArrowLeft||keys.ArrowRight||keys.ArrowUp||keys.ArrowDown||joy.active)?Math.abs(Math.sin(nowMs*9))*-3.4:0);
  if(S.player.carry){ ctx.font='800 13px system-ui'; ctx.fillStyle='#ffe9a8'; ctx.textAlign='center';
    ctx.fillText(S.player.carry.qty+'×'+E.PRODUCTS[S.player.carry.prod].icon,
      S.player.x-cx,S.player.y-cy+38); }
  // tutorial ring
  drawGuide(cx,cy,W,H);
  // coin-pop particles (gravity + bounce)
  particles=particles.filter(function(pt){ pt.t+=0.016; pt.vy+=pt.g*0.016;
    pt.x+=pt.vx*0.016; pt.y+=pt.vy*0.016;
    if(pt.vy>0&&pt.t>0.45){ pt.vy*=-0.42; pt.vx*=0.7; pt.t=0.3; }
    ctx.globalAlpha=Math.max(0,1-pt.t/pt.life); ctx.font=(pt.r*3.4)+'px system-ui';
    ctx.textAlign='center'; ctx.fillText(pt.icon,pt.x-cx,pt.y-cy); ctx.globalAlpha=1;
    return pt.t<pt.life; });
  // floaters
  floaters=floaters.filter(function(f){ f.t+=0.016; f.y-=28*0.016;
    ctx.globalAlpha=Math.max(0,1-f.t/1.6); ctx.font='900 16px system-ui';
    ctx.fillStyle=f.color; ctx.textAlign='center'; ctx.fillText(f.text,f.x-cx,f.y-cy);
    ctx.globalAlpha=1; return f.t<1.6; });
  // day/night tint
  var night=Math.max(0,Math.sin((S.dayT-0.25)*Math.PI*2))*-0.5+0.25;
  var dark=clampNight(S.dayT);
  if(dark>0.02){ ctx.fillStyle='rgba(8,10,28,'+dark+')'; ctx.fillRect(0,0,W,H);
    ctx.globalCompositeOperation='lighter';
    for(var lx2=120;lx2<E.WORLD.w;lx2+=240){
      var grd=ctx.createRadialGradient(lx2-cx,E.WORLD.streetY-78-cy,4,lx2-cx,E.WORLD.streetY-78-cy,120);
      grd.addColorStop(0,'rgba(255,190,80,'+(dark*0.5)+')'); grd.addColorStop(1,'rgba(255,190,80,0)');
      ctx.fillStyle=grd; ctx.beginPath(); ctx.arc(lx2-cx,E.WORLD.streetY-78-cy,120,0,7); ctx.fill(); }
    ctx.globalCompositeOperation='source-over'; }
  miniT-=0.016; if(miniT<=0){ miniT=0.12; drawMinimap(); }
}

function guideTarget(){
  var g=S.biz.grocery;
  if(S.mode==='sandbox') return null;
  if(!g.owned||!g.built) return {x:E.BIZ.grocery.door.x,y:E.BIZ.grocery.door.y,label:'🛒'};
  if(S.player.carry){ var home=E.PRODUCTS[S.player.carry.prod].biz;
    var sp=E.shelfPoint(home,S.player.carry.prod); return {x:sp.x,y:sp.y,label:'📦'}; }
  if(E.shelfTotal(g)===0&&E.warehouseTotal(S)>0)
    return {x:E.WAREHOUSE.door.x,y:E.WAREHOUSE.door.y+34,label:'🏭'};
  if(!g.open&&E.shelfTotal(g)>0) return {x:E.BIZ.grocery.door.x,y:E.BIZ.grocery.door.y,label:'🟢'};
  return null;
}
function drawGuide(cx,cy,W,H){
  if(tapMark){ var age=(performance.now()-tapMark.t)/1000;
    if(age<1.4){ ctx.strokeStyle='rgba(255,209,102,'+(1-age/1.4)+')'; ctx.lineWidth=3;
      ctx.beginPath(); ctx.arc(tapMark.x-cx,tapMark.y-cy,10+age*22,0,7); ctx.stroke(); }
    else tapMark=null; }
  var t=guideTarget(); if(!t) return;
  var x=t.x-cx,y=t.y-cy,pulse=1+Math.sin(performance.now()/280)*0.14;
  if(x>-40&&x<W+40&&y>-40&&y<H+40){
    ctx.strokeStyle='rgba(255,209,102,.9)'; ctx.lineWidth=3.5;
    ctx.beginPath(); ctx.ellipse(x,y+16,30*pulse,11*pulse,0,0,7); ctx.stroke();
    ctx.font='24px system-ui'; ctx.textAlign='center';
    ctx.fillText(t.label,x,y-34+Math.sin(performance.now()/280)*4);
    ctx.fillStyle='#ffd166'; ctx.beginPath();
    ctx.moveTo(x-8,y-26+Math.sin(performance.now()/280)*4);
    ctx.lineTo(x+8,y-26+Math.sin(performance.now()/280)*4);
    ctx.lineTo(x,y-14+Math.sin(performance.now()/280)*4); ctx.closePath(); ctx.fill();
  } else {
    var ex=Math.max(30,Math.min(W-30,x)),ey=Math.max(96,Math.min(H-150,y));
    var ang=Math.atan2(y-H/2,x-W/2);
    ctx.save(); ctx.translate(ex,ey); ctx.rotate(ang);
    ctx.fillStyle='#ffd166'; ctx.beginPath();
    ctx.moveTo(20,0); ctx.lineTo(-8,-11); ctx.lineTo(-8,11); ctx.closePath(); ctx.fill();
    ctx.restore(); ctx.font='20px system-ui'; ctx.textAlign='center';
    ctx.fillText(t.label,ex,ey-20);
  }
}
function clampNight(t){ // dayT 0.35 = morning; darkest ~0.9
  var d=Math.cos((t-0.35)*Math.PI*2); return Math.max(0,(0.25-d))*0.42; }
function drawMinimap(){
  var sx=126/E.WORLD.w,sy=79/E.WORLD.h;
  mctx.clearRect(0,0,126,79); mctx.fillStyle='#1a1e30'; mctx.fillRect(0,0,126,79);
  mctx.fillStyle='#333a58'; mctx.fillRect(0,(E.WORLD.streetY-62)*sy,126,124*sy);
  mctx.fillRect(0,(E.WORLD.streetY2-62)*sy,126,124*sy);
  Object.keys(E.BIZ).forEach(function(id){ var d=E.BIZ[id],b=S.biz[id];
    mctx.fillStyle=b.built?d.color:'#555'; mctx.fillRect(d.x*sx,d.y*sy,d.w*sx,d.h*sy); });
  mctx.fillStyle='#3d5a80'; mctx.fillRect(E.WAREHOUSE.x*sx,E.WAREHOUSE.y*sy,E.WAREHOUSE.w*sx,E.WAREHOUSE.h*sy);
  mctx.fillStyle='#ffd166'; mctx.beginPath();
  mctx.arc(S.player.x*sx,S.player.y*sy,3.4,0,7); mctx.fill();
  mctx.fillStyle='#fff'; S.customers.slice(0,40).forEach(function(c){
    mctx.fillRect(c.x*sx-1,c.y*sy-1,2,2); });
}
function setText(id,txt){ if(hudCache[id]!==txt){ hudCache[id]=txt; $(id).textContent=txt; } }
function updateHUD(){
  if(!S) return;
  setText('coins','💰 '+E.moneyFmt(S.money));
  setText('rep','⭐ '+Math.round(S.reputation));
  setText('carry',S.player.carry?('📦 '+S.player.carry.qty+'×'+E.PRODUCTS[S.player.carry.prod].name):'🎒 empty');
  var m=E.nextMission(S);
  setText('mission',S.mode==='sandbox'?'🧪 Sandbox district':
    (m?('🏆 '+m.name+': '+m.desc+' ('+E.moneyFmt(m.reward)+')'):'🏆 Empire complete!'));
  var h=$('hint'); setText('hint','🧭 '+E.tutorialHint(S));
  if(h.classList.contains('hidden')) h.classList.remove('hidden');
  var ctxAct=nearestContext(),btn=$('btnAct'),label=ctxAct?ctxAct.label:'ACT';
  if(hudCache.act!==label){ hudCache.act=label; btn.innerHTML='✋<span>'+label+'</span>'; }
  btn.style.opacity=ctxAct?1:0.55;
}
function loop(t){
  requestAnimationFrame(loop);
  if(!running||paused) return;
  var dt=Math.min(0.05,(t-lastT)/1000||0.016); lastT=t;
  var input={x:joy.x,y:joy.y};
  if(keys.ArrowLeft||keys.a)input.x-=1; if(keys.ArrowRight||keys.d)input.x+=1;
  if(keys.ArrowUp||keys.w)input.y-=1; if(keys.ArrowDown||keys.s)input.y+=1;
  if(Math.abs(input.x)+Math.abs(input.y)>0.1) tapPath=null;
  else if(tapPath&&tapPath.length){
    var wp=tapPath[0],dx=wp.x-S.player.x,dy=wp.y-S.player.y,d=Math.hypot(dx,dy);
    if(d<18){ tapPath.shift(); }
    else { input.x=dx/d; input.y=dy/d; }
    if(!tapPath.length) tapPath=null;
  }
  E.step(S,dt,input);
  handleEvents(); draw(); updateHUD();
  saveT+=dt;
  if(saveT>5||(dirtySave&&saveT>1)){ saveT=0; dirtySave=false; save(); }
}
/* input */
addEventListener('keydown',function(e){ keys[e.key]=true;
  if(e.key===' '||e.key==='e'||e.key==='E'||e.key==='Enter'){ var c=nearestContext(); if(c)c.fn(); }
  if(e.key==='Escape'){ $('sheet').classList.add('hidden'); panel=null; } });
addEventListener('keyup',function(e){ keys[e.key]=false; });
var joyEl=$('joy'),knob=$('joyKnob');
function joyMove(e){ var r=joyEl.getBoundingClientRect();
  var dx=(e.clientX-(r.left+r.width/2))/(r.width/2),dy=(e.clientY-(r.top+r.height/2))/(r.height/2);
  var len=Math.hypot(dx,dy); if(len>1){dx/=len;dy/=len;}
  joy.x=dx; joy.y=dy;
  knob.style.transform='translate(calc(-50% + '+(dx*34)+'px),calc(-50% + '+(dy*34)+'px))'; }
joyEl.addEventListener('pointerdown',function(e){ joy.active=true; joyEl.setPointerCapture(e.pointerId); joyMove(e); });
joyEl.addEventListener('pointermove',function(e){ if(joy.active)joyMove(e); });
function joyEnd(){ joy.active=false; joy.x=0; joy.y=0; knob.style.transform='translate(-50%,-50%)'; }
joyEl.addEventListener('pointerup',joyEnd); joyEl.addEventListener('pointercancel',joyEnd);
canvas.addEventListener('pointerdown',function(e){
  if(!running||paused||panel) return; initAudio();
  var ZOOM=innerWidth<700?0.98:1.12;
  var wx=cam.x+(e.clientX-innerWidth/2)/ZOOM, wy=cam.y+(e.clientY-innerHeight/2)/ZOOM;
  wx=Math.max(24,Math.min(E.WORLD.w-24,wx)); wy=Math.max(24,Math.min(E.WORLD.h-24,wy));
  tapPath=E.pathTo(S,S.player,wx,wy); tapMark={x:wx,y:wy,t:performance.now()}; buzz(8); });
$('btnAct').onclick=function(){ initAudio(); var c=nearestContext(); if(c)c.fn(); else toast(E.tutorialHint(S)); };
Array.prototype.forEach.call(document.querySelectorAll('#dock button'),function(b){
  b.onclick=function(){ initAudio(); openPanel(b.getAttribute('data-panel')); }; });
$('sheetClose').onclick=function(){ $('sheet').classList.add('hidden'); panel=null; };
$('sheet').addEventListener('click',function(e){ if(e.target===$('sheet')){ $('sheet').classList.add('hidden'); panel=null; } });
$('btnPause').onclick=function(){ paused=true; save(); $('pause').classList.remove('hidden'); };
$('btnResume').onclick=function(){ paused=false; lastT=performance.now(); $('pause').classList.add('hidden'); };
$('btnSaveQuit').onclick=function(){ save(); location.reload(); };
$('btnMute').onclick=function(){ S.settings.muted=!S.settings.muted;
  $('btnMute').textContent=S.settings.muted?'🔇':'🔊';
  if(ambGain)ambGain.gain.value=S.settings.muted?0:S.settings.amb*0.05; save(); };
document.addEventListener('visibilitychange',function(){ if(document.hidden)save(); });
addEventListener('beforeunload',save);
addEventListener('pagehide',save);

function start(mode){
  initAudio();
  if(mode==='sandbox'&&S.mode!=='sandbox'&&S.stats.playSec<5){ S=E.createState({mode:'sandbox',now:Date.now()}); }
  $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('btnMute').textContent=S.settings.muted?'🔇':'🔊';
  running=true; paused=false; lastT=performance.now();
  cam.x=S.player.x; cam.y=S.player.y;
  if(S.offlineNote){ toast(S.offlineNote); S.offlineNote=''; }
  updateHUD(); save();
}
S=loadState();
$('btnPlay').onclick=function(){ start('campaign'); };
$('btnSandbox').onclick=function(){ start('sandbox'); };
$('btnHow').onclick=function(){ $('menu').classList.add('hidden'); $('hud').classList.remove('hidden');
  running=true; lastT=performance.now(); openPanel('more'); };
$('btnReset').onclick=function(){ if(confirm('Reset the whole district?')){
  localStorage.removeItem(E.SAVE_KEY); localStorage.removeItem(E.BACKUP_KEY);
  S=E.createState({now:Date.now()}); save(); toast('Fresh district'); } };
requestAnimationFrame(loop);
window.__moneyTycoon={get state(){return S;},get cam(){return cam;},engine:E,start:start};

window.__saveNow=function(){try{save()}catch(e){}};/*save-guard*/
})();
