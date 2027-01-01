/* Old Moon Harbor — walkable harbour world for Midnight Fishing (fishing-harbor-1).
   Adapts existing cast/hook/reel engine: catches become physical lots in the
   livewell/hold, carried in crates to icehouse/auction/smokehouse, sold once
   through World Kit ledger. Pure helpers exported for Node tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FishingHarbor = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';
  var MARKER = 'fishing-harbor-1';
  var BOATS = [
    { id:'loaner-dinghy', name:'Loaner Dinghy', cost:0, holdGrams:12000, crew:1, waters:['pond'], speed:1 },
    { id:'harbor-skiff', name:'Harbor Skiff', cost:1600, holdGrams:30000, crew:2, waters:['pond','river'], speed:1.25 },
    { id:'river-trawler', name:'River Trawler', cost:6500, holdGrams:90000, crew:4, waters:['pond','river','alpine'], speed:1.1 },
    { id:'research-cutter', name:'Research Cutter', cost:14000, holdGrams:65000, crew:4, waters:['pond','river','alpine','reef','fjord'], speed:1.35 },
    { id:'longliner', name:'Longliner', cost:22000, holdGrams:180000, crew:6, waters:['pond','river','alpine','ocean','reef','fjord'], speed:1.2 }
  ];
  var RECIPES = [
    { id:'chilled', name:'Clean & Ice', productId:'chilled-crate', yieldPermille:960, valueFactor:1.18, processCostCoins:3, cycleSec:20 },
    { id:'fillet', name:'Fillet Pack', productId:'fillet-pack', yieldPermille:620, valueFactor:1.45, processCostCoins:8, cycleSec:35 },
    { id:'smoked', name:'Smoked Pack', productId:'smoked-pack', yieldPermille:560, valueFactor:1.6, processCostCoins:12, cycleSec:55 }
  ];
  var MISSIONS = [
    { id:'pier3-again', title:'Pier 3 Again', npc:'Old Bram', goal:'Meet Bram at his shack', reward:40, check:function(s){return s.flags.metBram;} },
    { id:'three-market', title:'Three for the Market', npc:'Rosa', goal:'Land 3 fish into the livewell', reward:60, check:function(s){return s.counters.landed>=3;} },
    { id:'cold-dawn', title:'Cold Before Dawn', npc:'Marina', goal:'Build the icehouse (🪙300)', reward:80, check:function(s){return s.harbor.buildings.icehouse.built;} },
    { id:'first-weigh', title:'First Weigh-In', npc:'Rosa', goal:'Sell fish at the auction', reward:80, check:function(s){return s.counters.sales>=1;} },
    { id:'hands-deck', title:'Hands on Deck', npc:'Bram', goal:'Hire any crew member', reward:120, check:function(s){return s.harbor.crew.length>=1;} },
    { id:'river-permit', title:'River Permit', npc:'Harbor Office', goal:'Own the Harbor Skiff', reward:200, check:function(s){return s.harbor.boats.some(function(b){return b.id==='harbor-skiff';});} },
    { id:'fair-order', title:'A Fair Order', npc:'Rosa', goal:'Fulfil a supply contract', reward:220, check:function(s){return s.counters.contracts>=1;} },
    { id:'cold-chain', title:'The Cold Chain', npc:'Icehouse', goal:'Store 10kg in the icehouse at once', reward:260, check:function(s){return s.counters.maxIceGrams>=10000;} },
    { id:'better-cut', title:'A Better Cut', npc:'Smokehouse', goal:'Process a batch (fillet/smoke)', reward:320, check:function(s){return s.counters.processed>=1;} },
    { id:'lantern-storm', title:'Lantern in the Storm', npc:'Harbor Office', goal:'Complete a rescue/survey charter', reward:420, check:function(s){return s.counters.charters>=1;} },
    { id:'reef-breathes', title:'The Reef That Breathes', npc:'Research Pier', goal:'Survey a water (conservation)', reward:520, check:function(s){return s.counters.surveys>=1;} },
    { id:'old-midnight', title:'Old Midnight', npc:'Old Bram', goal:'Land Old Midnight', reward:1000, check:function(s){return !!s.angler.oldMidnight;} }
  ];
  function seedRand(seed){ var s=seed>>>0||1; return function(){ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; }
  function dayKey(d){ d=d||new Date(); return d.getFullYear()*372+(d.getMonth()+1)*31+d.getDate(); }
  /* Daily auction demand per rarity: 0.8x..1.6x, seeded by calendar day. */
  function auctionMultipliers(day){
    var r=seedRand((day||dayKey())*7919), out={};
    ['common','uncommon','rare','epic','legendary'].forEach(function(k){ out[k]=Math.round((0.8+r()*0.8)*100)/100; });
    return out;
  }
  /* Conservation: stock 0..1 per water; catch pressure down, active regrowth up,
     never permanently exhausted (floor 0.15), never passive fish creation. */
  function conservationStep(stock, activeSec, catches){
    var s=Math.max(0.15, Math.min(1, stock - (catches||0)*0.02 + (activeSec||0)*0.0004));
    return Math.round(s*1000)/1000;
  }
  function ensureHarbor(state){
    var h=state.harbor;
    h.counters=state.counters=state.counters||{landed:0,sales:0,contracts:0,processed:0,charters:0,surveys:0,maxIceGrams:0,trips:0};
    state.flags=state.flags||{};
    h.stock=h.stock||{pond:0.9,river:0.9,alpine:0.95,ocean:0.9,reef:0.95,fjord:0.95};
    h.tripSeq=h.tripSeq||0; h.catchSeq=h.catchSeq||0; h.txSeq=h.txSeq||0;
    h.wageAcc=h.wageAcc||0; h.crewResting=!!h.crewResting;
    if(!h.buildings.processingShed) h.buildings.processingShed={tier:0,built:false};
    /* Older/backup saves may lack newer fields; fill, never crash or wipe. */
    state.passport=state.passport||{}; if(!Array.isArray(state.passport.submittedRewards)) state.passport.submittedRewards=[];
    h.missions=h.missions||{completed:[],active:'pier3-again'};
    if(!Array.isArray(h.missions.completed)) h.missions.completed=[];
    if(!Array.isArray(h.crew)) h.crew=[]; if(!Array.isArray(h.boats)||!h.boats.length)
      h.boats=[{id:'loaner-dinghy',condition:1,fuel:1,holdCapacityGrams:12000,owned:true}];
    return state;
  }
  var api={ MARKER:MARKER, BOATS:BOATS, RECIPES:RECIPES, MISSIONS:MISSIONS,
    auctionMultipliers:auctionMultipliers, conservationStep:conservationStep, ensureHarbor:ensureHarbor, dayKey:dayKey };
  if (typeof window==='undefined' || typeof document==='undefined') return api;

  /* ---------------- browser world ---------------- */
  var D=window.MidnightFishingData, Core=window.FishingHarborCore, Save=window.FishingHarborSave;
  var adapter, state, runtime, loadError=null;
  try {
    adapter=Save.createAdapter({});
    var loaded=adapter.load();
    if(!loaded.ok) loadError=loaded.reason; else state=ensureHarbor(loaded.state);
  } catch(e){ loadError=String(e&&e.message||e); }
  if(!state){ /* never wipe: fall back to fresh in-memory, legacy untouched */
    state=ensureHarbor(Save.createInitialState(null));
    adapter={ commit:function(){return {ok:false,reason:'load-failed:'+loadError};} };
  }
  function commitRuntime(snap){
    state.harbor.runtime=snap;
    var r=adapter.commit(state);
    return r&&r.ok?{ok:true}:{ok:false,reason:(r&&r.reason)||'save-failed'};
  }
  runtime=Core.createHarborRuntime({ initial:state.harbor.runtime, commitState:commitRuntime,
    capacities:{ boatHold:currentBoat().holdGrams, icehouse:40000, market:80000, products:40000 } });
  function currentBoat(){
    var id=state.harbor.currentBoatId;
    return BOATS.filter(function(b){return b.id===id;})[0]||BOATS[0];
  }
  function balance(){ return runtime.getLedger().balance(); }
  function tx(p){ return p+':'+(++state.harbor.txSeq)+':'+Date.now().toString(36); }
  function persist(){ state.harbor.runtime=runtime.snapshot(); return adapter.commit(state); }
  /* Ledger adjustment for legacy coin flows (shop/quest/tourney) so one balance. */
  function adjustLedger(target){
    var diff=Math.round(target)-balance(); if(!diff) return;
    var led=runtime.getLedger();
    if(diff>0) led.earn(diff,'angler-flow',tx('adj')); else led.spend(-diff,'angler-flow',tx('adj'));
    persist();
  }
  function spendCoins(amount,reason){
    if(balance()<amount) return false;
    var r=runtime.getLedger().spend(amount,reason,tx(reason));
    if(r.ok) persist();
    return r.ok;
  }
  function earnCoins(amount,reason,txId){
    var r=runtime.getLedger().earn(amount,reason,txId||tx(reason));
    if(r.ok) persist();
    return r;
  }

  /* Bridge used by patched game.js */
  window.HarborBridge={
    marker:MARKER,
    initialSave:function(){
      var a=state.angler;
      return { v:1, coins:balance(), xp:a.xp, lakeId:a.lakeId, gear:a.gear,
        modulesOwned:a.modulesOwned, moduleEquipped:a.moduleEquipped,
        eventsOwned:a.eventsOwned, eventActive:a.eventActive, collection:a.collection,
        questStage:a.questStage, questProgress:a.questProgress, medals:a.medals,
        muted:state.settings.muted, phase:1, stats:a.stats, seenIntro:a.seenIntro, oldMidnight:a.oldMidnight };
    },
    syncAngler:function(save){
      state.angler={ xp:save.xp, lakeId:save.lakeId, gear:save.gear, modulesOwned:save.modulesOwned,
        moduleEquipped:save.moduleEquipped, eventsOwned:save.eventsOwned, eventActive:save.eventActive,
        collection:save.collection, questStage:save.questStage, questProgress:save.questProgress,
        medals:save.medals, stats:save.stats, seenIntro:save.seenIntro, oldMidnight:save.oldMidnight };
      state.settings.muted=!!save.muted;
      adjustLedger(save.coins); persist();
      checkMissions();
    },
    balance:balance,
    holdFreeGrams:function(){ return runtime.stores.boatHold.freeGrams(); },
    landCatch:function(sp,weightKg){
      state.harbor.catchSeq++;
      var lot=Core.createCatchLot(sp,weightKg,{
        id:'trip-'+state.harbor.tripSeq+':catch-'+state.harbor.catchSeq,
        zoneId:state.angler.lakeId, simTimeSec:state.harbor.simSeconds },D);
      var r=runtime.landCatch(lot,'land:'+lot.id);
      if(r.ok){ state.counters.landed++;
        state.harbor.stock[state.angler.lakeId]=conservationStep(state.harbor.stock[state.angler.lakeId]||0.9,0,1);
        persist(); checkMissions(); }
      return r;
    },
    showHarbor:function(){ showHarbor(); },
    startTrip:function(){ state.harbor.tripSeq++; state.counters.trips++; persist(); }
  };

  function checkMissions(){
    var done=state.harbor.missions.completed, changed=false;
    MISSIONS.forEach(function(m){
      if(done.indexOf(m.id)>=0) return;
      var ok=false; try{ ok=m.check(state); }catch(e){}
      if(ok){ done.push(m.id); changed=true;
        earnCoins(m.reward,'mission','mission:'+m.id);
        state.harbor.reputation=(state.harbor.reputation||0)+1;
        toastHarbor('⭐ Mission complete: '+m.title+' +🪙'+m.reward);
        submitPassportOnce('mission:'+m.id, done.length*100, done.length>=12?3:done.length>=6?2:1);
      }
    });
    var next=MISSIONS.filter(function(m){return done.indexOf(m.id)<0;})[0];
    state.harbor.missions.active=next?next.id:null;
    if(changed) persist();
    return next;
  }
  function submitPassportOnce(id,score,medal){
    if(state.passport.submittedRewards.indexOf(id)>=0) return;
    state.passport.submittedRewards.push(id); persist();
    try{ if(window.ArcadePassport&&window.ArcadePassport.submitResult)
      window.ArcadePassport.submitResult({game:'midnight-fishing',score:score,medal:medal,completed:medal>=3,daily:false}); }catch(e){}
  }

  /* ---------------- harbour scene ---------------- */
  var W2=1600,H2=1000;
  var stations=[
    {id:'boat',name:'Pier 3 · '+ 'Boat',icon:'⛵',x:180,y:760,w:230,h:130,color:'#2c4a6e'},
    {id:'market',name:'Fish Market & Auction',icon:'⚖️',x:520,y:300,w:260,h:170,color:'#6e4a2c'},
    {id:'icehouse',name:'Icehouse',icon:'🧊',x:860,y:300,w:220,h:170,color:'#2c5e6e'},
    {id:'smokehouse',name:'Processing & Smokehouse',icon:'🔥',x:1140,y:300,w:260,h:170,color:'#6e342c'},
    {id:'tackle',name:'Bait & Tackle',icon:'🛠️',x:520,y:560,w:240,h:160,color:'#4a5e2c'},
    {id:'boatyard',name:'Boat Yard',icon:'🚤',x:830,y:560,w:250,h:160,color:'#3d3d6e'},
    {id:'office',name:'Harbor Office',icon:'📋',x:1140,y:560,w:240,h:160,color:'#5e4a6e'},
    {id:'bram',name:"Old Bram's Shack",icon:'🧔‍♂️',x:180,y:300,w:240,h:170,color:'#54432c'},
    {id:'research',name:'Research Pier',icon:'🔬',x:180,y:560,w:240,h:140,color:'#2c6e5a'}
  ];
  var avatar={x:320,y:740,vx:0,vy:0,face:1,carry:null}, walkTarget=null, view={camX:0,camY:0,zoom:1};
  var npcs=[{name:'Rosa',x:650,y:500,c:'#e8a0b4'},{name:'Marina',x:640,y:750,c:'#a0d8e8'},
            {name:'Bram',x:300,y:500,c:'#d8c8a0'}];
  var workers=[]; /* visual crew */
  function syncWorkers(){
    workers=state.harbor.crew.map(function(c,i){
      return workers[i]&&workers[i].role===c.role?workers[i]:
        {role:c.role,name:c.name,x:420+i*40,y:820,tx:420,ty:820,carry:false,t:Math.random()*3,state:'idle'};
    });
  }
  syncWorkers();
  var el=document.createElement('div'); el.id='harborWorld';
  el.innerHTML='<canvas id="harborCanvas"></canvas>'+
    '<div id="harborHud"></div><div id="harborToast"></div>'+
    '<div id="harborPanel" class="hidden"></div>'+
    '<button id="harborInteract" class="hidden"></button>'+
    '<div id="harborJoy"><div id="harborStick"></div></div>';
  document.body.appendChild(el);
  var cv=el.querySelector('#harborCanvas'), ctx=cv.getContext('2d');
  var hud=el.querySelector('#harborHud'), panel=el.querySelector('#harborPanel'),
      interactBtn=el.querySelector('#harborInteract'), toastEl=el.querySelector('#harborToast');
  var keys={}, joy={x:0,y:0,active:false}, nearStation=null, autoStation=null, autoArm=false, harborVisible=true, lastT=0, wageTimer=0, freshTimer=0;
  function toastHarbor(msg){ toastEl.textContent=msg; toastEl.classList.add('show');
    clearTimeout(toastHarbor._t); toastHarbor._t=setTimeout(function(){toastEl.classList.remove('show');},3200); }
  window.addEventListener('keydown',function(e){ keys[e.code]=true;
    if(harborVisible&&(e.code==='KeyE'||e.code==='Enter')&&nearStation) openStation(nearStation.id); });
  window.addEventListener('keyup',function(e){ keys[e.code]=false; });
  var joyEl=el.querySelector('#harborJoy'), stick=el.querySelector('#harborStick');
  function joyMove(e){ var r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
    var dx=(e.clientX-cx)/(r.width/2),dy=(e.clientY-cy)/(r.height/2);
    var m=Math.hypot(dx,dy); if(m>1){dx/=m;dy/=m;} joy.x=dx;joy.y=dy;
    stick.style.transform='translate('+(dx*34)+'px,'+(dy*34)+'px)'; }
  joyEl.addEventListener('pointerdown',function(e){joy.active=true;joyEl.setPointerCapture(e.pointerId);joyMove(e);});
  joyEl.addEventListener('pointermove',function(e){if(joy.active)joyMove(e);});
  ['pointerup','pointercancel'].forEach(function(ev){joyEl.addEventListener(ev,function(){joy.active=false;joy.x=joy.y=0;stick.style.transform='';});});
  interactBtn.onclick=function(){ if(nearStation) openStation(nearStation.id); };
  cv.addEventListener('pointerdown',function(e){
    if(!harborVisible||!panel.classList.contains('hidden')) return;
    var r=cv.getBoundingClientRect();
    var wx=view.camX+(e.clientX-r.left)/view.zoom, wy=view.camY+(e.clientY-r.top)/view.zoom;
    var st=stations.filter(function(x){return wx>=x.x&&wx<=x.x+x.w&&wy>=x.y&&wy<=x.y+x.h;})[0];
    /* Walk to the station front; proximity auto-open fires when we stop. */
    walkTarget=st?{x:st.x+st.w/2,y:Math.min(940,st.y+st.h+34)}:{x:wx,y:wy};
    autoArm=true; autoStation=null;
  });

  function showHarbor(){ harborVisible=true; el.classList.remove('hidden'); syncWorkers(); updateHud(); }
  function hideHarbor(){ harborVisible=false; el.classList.add('hidden'); panel.classList.add('hidden'); }
  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');}
  function kg(g){return (g/1000).toFixed(2)+' kg';}
  function lotLabel(l){ var sp=D.SPECIES_BY_ID[l.speciesId];
    return (sp?sp.name:(l.productId||'Product'))+' · '+kg(l.weightGrams)+' · fresh '+Math.round(l.freshness*100)+'%'+(l.spoiled?' · SPOILED':''); }
  function updateHud(){
    var m=MISSIONS.filter(function(x){return state.harbor.missions.completed.indexOf(x.id)<0;})[0];
    hud.innerHTML='<b>🌙 Old Moon Harbor</b> · 🪙 '+balance()+
      ' · ⛵ '+esc(currentBoat().name)+' hold '+kg(runtime.stores.boatHold.totalGrams())+'/'+kg(runtime.stores.boatHold.capacityGrams())+
      ' · 🧊 '+kg(runtime.stores.icehouse.totalGrams())+
      (state.harbor.crewResting?' · 😴 crew resting (treasury empty)':'')+
      (m?'<br>⭐ '+esc(m.title)+': '+esc(m.goal):'<br>👑 Harbor restored!');
  }
  function openPanel(html){ panel.innerHTML=html+'<button class="hBtn" id="hClose">✕ Close</button>';
    panel.classList.remove('hidden');
    panel.querySelector('#hClose').onclick=function(){panel.classList.add('hidden');}; }
  function lotButtons(storeName,actions){
    var lots=runtime.stores[storeName].list();
    if(!lots.length) return '<p>Empty.</p>';
    return lots.map(function(l){ return '<div class="hRow"><span>'+esc(lotLabel(l))+'</span>'+
      actions.map(function(a){return '<button class="hBtn" data-act="'+a[0]+'" data-store="'+storeName+'" data-id="'+esc(l.id)+'">'+a[1]+'</button>';}).join('')+'</div>'; }).join('');
  }
  function wireLotActions(){
    panel.querySelectorAll('[data-act]').forEach(function(b){ b.onclick=function(){
      var act=b.dataset.act,store=b.dataset.store,id=b.dataset.id,r;
      if(act==='toIce') r=runtime.move(store,'icehouse',[id],tx('move'));
      else if(act==='toMarket') r=runtime.move(store,'market',[id],tx('move'));
      else if(act==='toHold') r=runtime.move(store,'boatHold',[id],tx('move'));
      else if(act==='sell') r=sellLots(store,[id]);
      else if(act.indexOf('proc:')===0) r=processLots(store,[id],act.slice(5));
      toastHarbor(r&&r.ok?'✅ Done'+(r.gross?' +🪙'+r.gross:''):'⚠️ '+((r&&r.reason)||'failed'));
      afterAction();
    };});
  }
  function afterAction(){
    state.counters.maxIceGrams=Math.max(state.counters.maxIceGrams,runtime.stores.icehouse.totalGrams());
    persist(); checkMissions(); updateHud();
    if(nearStation) openStation(nearStation.id,true);
  }
  function sellLots(store,ids){
    var mults=auctionMultipliers(), lots=runtime.stores[store].getMany?null:null;
    var list=runtime.stores[store].list().filter(function(l){return ids.indexOf(l.id)>=0;});
    var rarity=list.length&&list[0].metadata?list[0].metadata.rarity:'common';
    var rep=1+Math.min(0.5,(state.harbor.reputation||0)*0.02);
    var r=runtime.sell(store,ids,tx('sale'),[mults[rarity]||1,rep]);
    if(r.ok){ state.counters.sales++; persist(); }
    return r;
  }
  function processLots(store,ids,recipeId){
    var rec=RECIPES.filter(function(x){return x.id===recipeId;})[0];
    var r=runtime.process(store,'products',ids,tx('process'),rec);
    if(r.ok){ state.counters.processed++; persist(); }
    return r;
  }
  function contracts(){
    var day=dayKey(), r=seedRand(day*31);
    return [
      {id:'contract:'+day+':pond',buyer:'Rosa (Market)',desc:'4 kg common pond fish',grams:4000,rarity:'common',zone:'pond',reward:110},
      {id:'contract:'+day+':river',buyer:'Harbor Inn',desc:'6 kg river trout/salmon mix',grams:6000,zone:'river',reward:280},
      {id:'contract:'+day+':rare',buyer:'Lantern Restaurant',desc:'2 kg fresh rare+ fish',grams:2000,minFresh:0.7,reward:360},
      {id:'charter:'+day+':survey',buyer:'Research Pier',desc:'Survey charter: record a water',grams:0,reward:150,charter:true}
    ];
  }
  function fulfilContract(c){
    if(runtime.hasAction(c.id)) return {ok:false,reason:'already-fulfilled'};
    if(c.charter){ state.counters.charters++; state.counters.surveys++;
      var r=earnCoins(c.reward,'charter',c.id); persist(); checkMissions(); return r; }
    var pool=[].concat(runtime.stores.market.list(),runtime.stores.icehouse.list(),runtime.stores.boatHold.list());
    var picked=[],grams=0;
    for(var i=0;i<pool.length&&grams<c.grams;i++){ var l=pool[i];
      if(l.processed||l.spoiled) continue;
      if(c.zone&&l.zoneId!==c.zone) continue;
      if(c.rarity&&(!l.metadata||l.metadata.rarity!==c.rarity)) continue;
      if(c.minFresh&&l.freshness<c.minFresh) continue;
      picked.push(l); grams+=l.weightGrams; }
    if(grams<c.grams) return {ok:false,reason:'need '+kg(c.grams-grams)+' more matching fish'};
    /* consume exact lots: move all to market then sell at contract reward via ledger,
       removing lots through a zero-multiplier sale would double-pay, so remove via
       process-free path: sell with multiplier chosen so gross=reward is fragile.
       Instead: transfer to market, then runtime.sell at auction and top-up capped. */
    var byStore={};
    picked.forEach(function(l){
      ['boatHold','icehouse','market'].forEach(function(s){ if(runtime.stores[s].has(l.id)) (byStore[s]=byStore[s]||[]).push(l.id); });
    });
    for(var s in byStore){ if(s!=='market'){ var mv=runtime.move(s,'market',byStore[s],tx('contract-move'));
      if(!mv.ok) return mv; } }
    var ids=picked.map(function(l){return l.id;});
    var raw=Core.batchBaseValue(picked);
    var mult=Math.min(8,Math.max(0.1,c.reward/Math.max(1,Math.floor(raw))));
    var r=runtime.sell('market',ids,c.id,[mult]);
    if(r.ok){ state.counters.contracts++; state.harbor.reputation=(state.harbor.reputation||0)+2; persist(); checkMissions(); }
    return r;
  }
  function openStation(id,keep){
    nearStation=stations.filter(function(s){return s.id===id;})[0]||nearStation;
    var html='';
    if(id==='boat'){
      html='<h2>⛵ Pier 3 — '+esc(currentBoat().name)+'</h2><p>Livewell/hold: '+kg(runtime.stores.boatHold.totalGrams())+' / '+kg(runtime.stores.boatHold.capacityGrams())+'</p>'+
      lotButtons('boatHold',[['toIce','🧊 Icehouse'],['toMarket','⚖️ Market'],['sell','🪙 Auction sell']])+
      '<h3>Launch to fishing grounds</h3>'+D.LAKES.map(function(L){
        var lv=D.levelForXp(state.angler.xp), boatOk=currentBoat().waters.indexOf(L.id)>=0;
        var ok=lv>=L.unlockLevel&&boatOk;
        return '<button class="hBtn big" data-launch="'+L.id+'" '+(ok?'':'disabled')+'>🎣 '+esc(L.name)+
          (lv<L.unlockLevel?' (Lv '+L.unlockLevel+')':!boatOk?' (need better boat)':'')+' · stock '+Math.round((state.harbor.stock[L.id]||0.9)*100)+'%</button>';
      }).join('');
      openPanel(html);
      panel.querySelectorAll('[data-launch]').forEach(function(b){ b.onclick=function(){
        state.angler.lakeId=b.dataset.launch; window.HarborBridge.startTrip(); persist();
        hideHarbor(); if(window.__startFishing) window.__startFishing(b.dataset.launch);
      };});
    } else if(id==='market'){
      var mults=auctionMultipliers();
      html='<h2>⚖️ Fish Market & Daily Auction</h2><p>Rosa: “Today demand — '+
        Object.keys(mults).map(function(k){return k+' ×'+mults[k];}).join(' · ')+' (combined cap ×8)”</p>'+
        '<h3>Market crates</h3>'+lotButtons('market',[['sell','🪙 Sell'],['toIce','🧊 Icehouse']])+
        '<h3>Products</h3>'+lotButtons('products',[['sell','🪙 Sell']])+
        '<h3>Hold (sell direct)</h3>'+lotButtons('boatHold',[['sell','🪙 Sell'],['toMarket','⚖️ Market']])+
        '<h3>Contracts</h3>'+contracts().map(function(c,i){
          return '<div class="hRow"><span>'+esc(c.buyer)+': '+esc(c.desc)+' → 🪙'+c.reward+
          (runtime.hasAction(c.id)?' ✅':'')+'</span><button class="hBtn" data-contract="'+i+'" '+(runtime.hasAction(c.id)?'disabled':'')+'>Fulfil</button></div>';
        }).join('');
      openPanel(html);
      panel.querySelectorAll('[data-contract]').forEach(function(b){ b.onclick=function(){
        var r=fulfilContract(contracts()[+b.dataset.contract]);
        toastHarbor(r.ok?'✅ Contract fulfilled +🪙'+(r.gross||''):'⚠️ '+r.reason); afterAction(); };});
    } else if(id==='icehouse'){
      var built=state.harbor.buildings.icehouse.built;
      html='<h2>🧊 Icehouse</h2>'+(built?
        '<p>Cold storage slows freshness decay ×0.25. Stored: '+kg(runtime.stores.icehouse.totalGrams())+'/'+kg(runtime.stores.icehouse.capacityGrams())+'</p>'+
        lotButtons('icehouse',[['toMarket','⚖️ Market'],['sell','🪙 Sell'],['proc:chilled','❄️ Clean & Ice']])+
        '<h3>From hold</h3>'+lotButtons('boatHold',[['toIce','🧊 Store']])
        :'<p>Ruined icehouse. Rebuild for 🪙300 — cold chain keeps fish fresh.</p><button class="hBtn big" id="buildIce">🔨 Rebuild icehouse · 🪙300</button>');
      openPanel(html);
      var bi=panel.querySelector('#buildIce'); if(bi) bi.onclick=function(){
        if(spendCoins(300,'build-icehouse')){ state.harbor.buildings.icehouse={tier:1,built:true}; persist(); toastHarbor('🧊 Icehouse rebuilt!'); }
        else toastHarbor('⚠️ Need 🪙300 — sell fish first'); afterAction(); };
    } else if(id==='smokehouse'){
      var built2=state.harbor.buildings.processingShed.built;
      html='<h2>🔥 Processing & Smokehouse</h2>'+(built2?
        '<p>Processed net ≤1.8× raw net (council law). Raw sale stays viable.</p>'+
        RECIPES.map(function(r){return '<p><b>'+r.name+'</b> yield '+Math.round(r.yieldPermille/10)+'% · cost 🪙'+r.processCostCoins+'</p>';}).join('')+
        '<h3>Icehouse fish</h3>'+lotButtons('icehouse',[['proc:fillet','🐟 Fillet'],['proc:smoked','🔥 Smoke']])+
        '<h3>Products</h3>'+lotButtons('products',[['sell','🪙 Sell']])
        :'<p>Build processing shed + smokehouse for 🪙800.</p><button class="hBtn big" id="buildProc">🔨 Build · 🪙800</button>');
      openPanel(html);
      var bp=panel.querySelector('#buildProc'); if(bp) bp.onclick=function(){
        if(spendCoins(800,'build-processing')){ state.harbor.buildings.processingShed={tier:1,built:true}; persist(); toastHarbor('🔥 Smokehouse built!'); }
        else toastHarbor('⚠️ Need 🪙800'); afterAction(); };
    } else if(id==='tackle'){
      html='<h2>🛠️ Bait & Tackle</h2><p>Marina: “Rods, reels, line, lures, add-ons — earned coins only.”</p>'+
        '<button class="hBtn big" id="openShop">Open tackle shop</button>';
      openPanel(html);
      panel.querySelector('#openShop').onclick=function(){ hideHarbor(); if(window.__openShop) window.__openShop(); };
    } else if(id==='boatyard'){
      html='<h2>🚤 Boat Yard</h2>'+BOATS.map(function(b){
        var owned=state.harbor.boats.some(function(x){return x.id===b.id;});
        var cur=state.harbor.currentBoatId===b.id;
        return '<div class="hRow"><span><b>'+b.name+'</b> hold '+kg(b.holdGrams)+' crew '+b.crew+' waters '+b.waters.join(', ')+'</span>'+
        (cur?'<span>⛵ current</span>':owned?'<button class="hBtn" data-boat="'+b.id+'">Use</button>'
          :'<button class="hBtn" data-buyboat="'+b.id+'">Buy 🪙'+b.cost+'</button>')+'</div>';
      }).join('')+'<h3>Crew board</h3><p>Wages/min total: 🪙'+
        Core.ROLE_DEFS.reduce(function(s,r){return s+state.harbor.crew.filter(function(c){return c.role===r.id;}).length*r.wagePerMin;},0)+
        (state.harbor.crewResting?' · 😴 RESTING — sell fish / emergency sale to resume':'')+'</p>'+
        Core.ROLE_DEFS.map(function(r){
          var n=state.harbor.crew.filter(function(c){return c.role===r.id;}).length;
          return '<div class="hRow"><span>'+r.name+' ×'+n+' · wage 🪙'+r.wagePerMin+'/min · '+r.capabilities.join(', ')+'</span>'+
          '<button class="hBtn" data-hire="'+r.id+'">Hire 🪙'+r.hireCost+'</button></div>';
        }).join('')+
        '<button class="hBtn big" id="emergency">🆘 Emergency sell all hold fish</button>';
      openPanel(html);
      panel.querySelectorAll('[data-buyboat]').forEach(function(b){ b.onclick=function(){
        var boat=BOATS.filter(function(x){return x.id===b.dataset.buyboat;})[0];
        if(spendCoins(boat.cost,'buy-boat')){ state.harbor.boats.push({id:boat.id,condition:1,fuel:1,holdCapacityGrams:boat.holdGrams,owned:true});
          state.harbor.currentBoatId=boat.id; persist(); toastHarbor('🚤 '+boat.name+' yours! Reload harbour for hold size.'); }
        else toastHarbor('⚠️ Need 🪙'+boat.cost); afterAction(); };});
      panel.querySelectorAll('[data-boat]').forEach(function(b){ b.onclick=function(){
        state.harbor.currentBoatId=b.dataset.boat; persist(); toastHarbor('⛵ Now using '+currentBoat().name+' (hold applies next launch)'); afterAction(); };});
      panel.querySelectorAll('[data-hire]').forEach(function(b){ b.onclick=function(){
        var role=Core.ROLE_DEFS.filter(function(x){return x.id===b.dataset.hire;})[0];
        if(state.harbor.crew.length>=currentBoat().crew+3){ toastHarbor('⚠️ Crew full for this harbour tier'); return; }
        if(spendCoins(role.hireCost,'hire-'+role.id)){
          var names=['Piotr','Sanna','Elias','Freya','Milo','Aila','Joren','Liv'];
          state.harbor.crew.push({role:role.id,name:names[state.harbor.crew.length%names.length],hiredAtSim:state.harbor.simSeconds});
          persist(); syncWorkers(); toastHarbor('👷 Hired '+role.name+' (trains 55%→100%)'); }
        else toastHarbor('⚠️ Need 🪙'+role.hireCost); afterAction(); };});
      panel.querySelector('#emergency').onclick=function(){
        var ids=runtime.stores.boatHold.list().map(function(l){return l.id;});
        if(!ids.length){ toastHarbor('Hold empty — catch fish first'); return; }
        var r=sellLots('boatHold',ids);
        toastHarbor(r.ok?'🆘 Emergency sale +🪙'+r.gross:'⚠️ '+r.reason); afterAction(); };
    } else if(id==='office'){
      html='<h2>📋 Harbor Office</h2><p>Reputation ⭐'+(state.harbor.reputation||0)+' · Fleet: '+esc(currentBoat().name)+
        ' · Weather: moonlit, light swell</p><h3>Restoration missions</h3>'+
        MISSIONS.map(function(m){ var done=state.harbor.missions.completed.indexOf(m.id)>=0;
          return '<div class="hRow"><span>'+(done?'✅':'⭐')+' <b>'+m.title+'</b> — '+m.goal+' ('+m.npc+')</span><span>🪙'+m.reward+'</span></div>'; }).join('')+
        '<h3>Contracts</h3><p>See Fish Market board for today\'s orders.</p>';
      openPanel(html);
    } else if(id==='bram'){
      if(!state.flags.metBram){ state.flags.metBram=true; persist(); checkMissions(); }
      html='<h2>🧔‍♂️ Old Bram</h2><p>“Old Moon Harbor fed a fleet once, before the storm took them. '+
        'Restore her pier by pier, mind the cold chain, pay your crew fair — and one night, Old Midnight will rise.”</p>'+
        '<p>Angler level '+D.levelForXp(state.angler.xp)+' · Species '+Object.keys(state.angler.collection).length+'/'+D.SPECIES.length+
        ' · Quest stage '+state.angler.questStage+'</p>'+
        '<button class="hBtn big" id="bramStory">⭐ Old Midnight story</button>';
      openPanel(html);
      panel.querySelector('#bramStory').onclick=function(){ hideHarbor(); if(window.__openStory) window.__openStory(); };
    } else if(id==='research'){
      html='<h2>🔬 Research Pier</h2><p>Conservation: stocks regrow while you play, never permanently exhausted. Survey charters pay for data, not duplicate fish.</p>'+
        D.LAKES.map(function(L){ return '<div class="hRow"><span>'+esc(L.name)+' stock '+Math.round((state.harbor.stock[L.id]||0.9)*100)+'%</span>'+
          '<button class="hBtn" data-survey="'+L.id+'">Survey</button></div>'; }).join('');
      openPanel(html);
      panel.querySelectorAll('[data-survey]').forEach(function(b){
        var doneToday=state.flags.surveyDay&&state.flags.surveyDay[b.dataset.survey]===dayKey();
        if(doneToday){ b.disabled=true; b.textContent='Surveyed today ✓'; }
        b.onclick=function(){
        state.flags.surveyDay=state.flags.surveyDay||{};
        if(state.flags.surveyDay[b.dataset.survey]===dayKey()){ toastHarbor('🔬 Already surveyed today'); return; }
        state.flags.surveyDay[b.dataset.survey]=dayKey();
        state.counters.surveys++; state.harbor.stock[b.dataset.survey]=
          conservationStep(state.harbor.stock[b.dataset.survey]||0.9,3600,0);
        persist(); toastHarbor('🔬 Survey recorded — stock protected'); afterAction(); };});
    }
    wireLotActions(); updateHud();
  }

  function tick(dt){
    state.harbor.simSeconds+=dt;
    /* freshness: active time only; icehouse cooling */
    freshTimer+=dt;
    if(freshTimer>=5){ runtime.advanceFreshness(freshTimer,{boatHold:1,icehouse:0.25,market:0.7,products:0.4});
      freshTimer=0; persist(); }
    Object.keys(state.harbor.stock).forEach(function(k){
      state.harbor.stock[k]=conservationStep(state.harbor.stock[k],dt,0); });
    /* wages */
    var wagePerMin=Core.ROLE_DEFS.reduce(function(s,r){
      return s+state.harbor.crew.filter(function(c){return c.role===r.id;}).length*r.wagePerMin; },0);
    if(wagePerMin>0){
      state.harbor.wageAcc+=wagePerMin*dt/60;
      if(state.harbor.wageAcc>=1){
        var due=Math.floor(state.harbor.wageAcc);
        if(balance()>=due){ runtime.getLedger().spend(due,'crew-wages',tx('wages'));
          state.harbor.wageAcc-=due; state.harbor.crewResting=false; persist(); }
        else state.harbor.crewResting=true;
      }
    }
    /* workers: dockhands/deckhands carry crates hold -> icehouse/market */
    workers.forEach(function(w,i){
      w.t-=dt;
      var dx=w.tx-w.x,dy=w.ty-w.y,dist=Math.hypot(dx,dy);
      if(dist>8){ var sp=(state.harbor.crewResting?0:130)*dt; w.x+=dx/dist*sp; w.y+=dy/dist*sp; }
      else if(w.t<=0){
        w.t=2+Math.random()*2;
        if(!state.harbor.crewResting&&(w.role==='dockhand'||w.role==='deckhand')){
          var lots=runtime.stores.boatHold.list();
          if(lots.length&&!w.carry){ w.carry=true; w.tx=970; w.ty=520; w.lotId=lots[0].id; }
          else if(w.carry){ w.carry=false;
            var dest=state.harbor.buildings.icehouse.built?'icehouse':'market';
            if(w.lotId&&runtime.stores.boatHold.has(w.lotId)){
              var r=runtime.move('boatHold',dest,[w.lotId],tx('crew-move'));
              if(r.ok){ persist(); toastHarbor('📦 '+w.name+' carried a crate to the '+dest); } }
            w.tx=300; w.ty=820; }
          else { w.tx=300+Math.random()*200; w.ty=800+Math.random()*60; }
        } else { w.tx=400+Math.random()*800; w.ty=520+Math.random()*300; }
      }
    });
  }
  function draw(){
    var dpr=Math.min(1.5,window.devicePixelRatio||1);
    var vw=el.clientWidth,vh=el.clientHeight;
    if(cv.width!==vw*dpr){ cv.width=vw*dpr; cv.height=vh*dpr; }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    var ZOOM=vw<700?1.05:1.1, vw2=vw/ZOOM, vh2=vh/ZOOM;
    var camX=Math.max(0,Math.min(W2-vw2,avatar.x-vw2/2)), camY=Math.max(0,Math.min(H2-vh2,avatar.y-vh2/2));
    if(W2<vw2)camX=(W2-vw2)/2; if(H2<vh2)camY=(H2-vh2)/2; view={camX:camX,camY:camY,zoom:ZOOM};
    var g=ctx.createLinearGradient(0,0,0,vh); g.addColorStop(0,'#0a1626'); g.addColorStop(0.7,'#10263e'); g.addColorStop(1,'#0d2b3a');
    ctx.fillStyle=g; ctx.fillRect(0,0,vw,vh);
    ctx.save(); ctx.scale(ZOOM,ZOOM); ctx.translate(-camX,-camY);
    /* water + quay */
    ctx.fillStyle='#123a52'; ctx.fillRect(0,840,W2,160);
    ctx.strokeStyle='rgba(160,220,255,.25)';
    for(var i=0;i<40;i++){ var y=860+((i*37)%120),x=(i*173+performance.now()/40)%W2;
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+40,y); ctx.stroke(); }
    ctx.fillStyle='#3a2f22'; ctx.fillRect(0,240,W2,620);
    ctx.fillStyle='#4a3b28'; for(var p=0;p<W2;p+=64) ctx.fillRect(p,240,3,620);
    /* moon + lamps */
    ctx.fillStyle='#f4ead0'; ctx.beginPath(); ctx.arc(1450,110,42,0,7); ctx.fill();
    stations.forEach(function(s){
      var built=s.id==='icehouse'?state.harbor.buildings.icehouse.built:
                s.id==='smokehouse'?state.harbor.buildings.processingShed.built:true;
      ctx.fillStyle=s.color; ctx.fillRect(s.x,s.y,s.w,s.h);
      if(window.MidnightArt) MidnightArt.texture(ctx,'wood',s.x,s.y,s.w,s.h,0.34);
      ctx.fillStyle='rgba(0,0,0,.35)'; ctx.fillRect(s.x,s.y,s.w,26);
      ctx.fillStyle=built?'#ffd98a':'#8a8a8a';
      for(var wx=s.x+18;wx<s.x+s.w-20;wx+=44) ctx.fillRect(wx,s.y+48,24,30);
      ctx.font='28px system-ui'; ctx.fillText(s.icon,s.x+12,s.y+24);
      ctx.fillStyle='#fff'; ctx.font='bold 15px system-ui';
      ctx.fillText(s.name+(built?'':' (ruined)'),s.x+48,s.y+22);
      if(nearStation&&nearStation.id===s.id){ ctx.strokeStyle='#ffe45e'; ctx.lineWidth=3;
        ctx.strokeRect(s.x-4,s.y-4,s.w+8,s.h+8); }
    });
    /* boat */
    if(window.MidnightArt) MidnightArt.boat(ctx,250,922,1.05,performance.now());
    else { ctx.font='54px system-ui'; ctx.fillText('⛵',250,930); }
    ctx.fillStyle='#fff'; ctx.font='bold 14px system-ui';
    ctx.fillText(currentBoat().name+' · '+kg(runtime.stores.boatHold.totalGrams()),210,955);
    /* crates by stores */
    if(window.MidnightArt){ for(var ci2=0;ci2<Math.min(6,runtime.stores.market.count());ci2++)
        MidnightArt.crate(ctx,540+ci2*40,492,0.85);
      for(var ci3=0;ci3<Math.min(6,runtime.stores.icehouse.count());ci3++)
        MidnightArt.rock(ctx,880+ci3*40,500,0.9,ci3*7+3); }
    else { ctx.font='22px system-ui';
      ctx.fillText('📦'.repeat(Math.min(6,runtime.stores.market.count())),540,500);
      ctx.fillText('🧊'.repeat(Math.min(6,runtime.stores.icehouse.count())),880,500); }
    npcs.concat(workers).forEach(function(n){
      if(window.MidnightArt) MidnightArt.person(ctx,n.x,n.y+16,0.78,
        {t:performance.now()+n.x,body:n.c||'#5e6e8a',hat:'#3a4a5e'});
      else { ctx.fillStyle=n.c||'#c8b8e8'; ctx.beginPath(); ctx.arc(n.x,n.y,15,0,7); ctx.fill(); }
      ctx.fillStyle='#fff'; ctx.font='12px system-ui'; ctx.textAlign='center';
      ctx.fillText((n.carry?'📦 ':'')+n.name,n.x,n.y-22); ctx.textAlign='left';
    });
    /* avatar */
    ctx.fillStyle='rgba(255,228,94,.35)'; ctx.beginPath(); ctx.arc(avatar.x,avatar.y,21,0,7); ctx.fill();
    if(window.MidnightArt) MidnightArt.person(ctx,avatar.x,avatar.y+18,0.88,
      {t:performance.now(),body:'#c9862f',bodyDark:'#7a4a16',hat:'#2c5a6b'});
    else { ctx.font='24px system-ui'; ctx.fillText('🧑‍🎣',avatar.x-13,avatar.y+8); }
    ctx.restore();
  }
  function frame(ts){
    requestAnimationFrame(frame);
    if(!harborVisible) return;
    var dt=Math.min(0.05,lastT?(ts-lastT)/1000:0.016); lastT=ts;
    var mx=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+joy.x;
    var my=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0)+joy.y;
    if(Math.abs(mx)+Math.abs(my)>0.1) walkTarget=null; /* manual input wins */
    else if(walkTarget){ var dx=walkTarget.x-avatar.x, dy=walkTarget.y-avatar.y, dd=Math.hypot(dx,dy);
      if(dd<10) walkTarget=null; else { mx=dx/dd; my=dy/dd; } }
    var m=Math.hypot(mx,my); if(m>1){mx/=m;my/=m;}
    avatar.x=Math.max(30,Math.min(W2-30,avatar.x+mx*260*dt));
    avatar.y=Math.max(260,Math.min(940,avatar.y+my*260*dt));
    nearStation=null; var nearDist=1e9;
    stations.forEach(function(s){
      if(avatar.x>s.x-50&&avatar.x<s.x+s.w+50&&avatar.y>s.y-50&&avatar.y<s.y+s.h+70){
        var d=Math.hypot(avatar.x-(s.x+s.w/2),avatar.y-(s.y+s.h/2));
        if(d<nearDist){ nearDist=d; nearStation=s; } } });
    if(Math.abs(mx)+Math.abs(my)>0.1) autoArm=true;
    if(!nearStation) autoStation=null;
    else if(autoArm&&Math.abs(mx)+Math.abs(my)<=0.1&&autoStation!==nearStation.id&&panel.classList.contains('hidden')){
      autoStation=nearStation.id; openStation(nearStation.id); }
    if(nearStation){ interactBtn.textContent=nearStation.id==='boat'?'🎣 Fish from Pier 3':'⚡ '+nearStation.icon+' '+nearStation.name;
      interactBtn.classList.remove('hidden'); }
    else interactBtn.classList.add('hidden');
    tick(dt); draw();
    if(!frame._hud||ts-frame._hud>1000){ frame._hud=ts; updateHud(); }
  }
  checkMissions(); updateHud();
  if(loadError) toastHarbor('⚠️ Harbor save issue ('+loadError+') — legacy save untouched');
  else toastHarbor('🎣 Tap 🎣 Fish from Pier 3 to cast — or tap a building / walk with the joystick');
  /* Save-on-leave: save-guard flushes this on pagehide/hidden/20s autosave.
     Must live inside this scope where persist() exists. */
  window.__saveNow=function(){ persist(); };
  requestAnimationFrame(frame);
  return api;
});
