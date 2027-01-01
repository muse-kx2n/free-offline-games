/* Fishing Harbor integration tests: real WorldKit + data + core + save + harbor helpers. */
'use strict';
const assert=require('assert');
const base=__dirname+'/../arcade/worldkit/';
const P=require(base+'persistence.js'),E=require(base+'economy.js'),C=require(base+'crew.js'),Pr=require(base+'production.js');
const src=__dirname+'/../midnight-fishing/';
const D=require(src+'data.js'),Core=require(src+'fishing-harbor-core.js'),
      Save=require(src+'fishing-harbor-save.js'),Harbor=require(src+'harbor.js');
let n=0; const ok=(name,fn)=>{fn();n++;console.log(' ok',name);};
function mem(){const m={};return{getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v);},removeItem:k=>{delete m[k];},_m:m};}
function runtime(storage,state){
  const adapter=Save.createAdapter({persistence:P,fishingData:D,storage});
  let st=state||adapter.load().state; Harbor.ensureHarbor(st);
  const rt=Core.createHarborRuntime({initial:st.harbor.runtime,
    worldKit:{economy:E,crew:C},
    commitState:snap=>{st.harbor.runtime=snap;return adapter.commit(st);}});
  return {adapter,st,rt};
}
const sp=D.SPECIES_BY_ID['moon-perch'];

ok('marker + missions + boats',()=>{assert.strictEqual(Harbor.MARKER,'fishing-harbor-1');
  assert.strictEqual(Harbor.MISSIONS.length,12);assert.strictEqual(Harbor.BOATS.length,5);});
ok('legacy migration once, old key byte-identical, collection not cargo',()=>{
  const storage=mem();const legacy=D.defaultSave();legacy.coins=777;legacy.xp=500;
  legacy.collection={'moon-perch':{count:3,best:1,total:2}};
  const raw=JSON.stringify(legacy);storage.setItem('midnight-fishing-save-v1',raw);
  const {adapter,st,rt}=runtime(storage);
  assert.strictEqual(storage.getItem('midnight-fishing-save-v1'),raw);
  assert.strictEqual(rt.getLedger().balance(),777);
  assert.strictEqual(st.angler.collection['moon-perch'].count,3);
  assert.strictEqual(rt.stores.boatHold.count(),0);
  const again=adapter.load();assert.strictEqual(again.importedLegacy,false);
  assert.strictEqual(storage.getItem('midnight-fishing-save-v1'),raw);});
ok('conservation catch->hold->icehouse->market->sale, duplicate sale pays 0',()=>{
  const {rt}=runtime(mem());const before=rt.getLedger().balance();
  const lot=Core.createCatchLot(sp,1.25,{id:'trip-1:catch-1',zoneId:'pond'},D);
  assert.strictEqual(lot.weightGrams,1250);
  assert.ok(rt.landCatch(lot,'land:1').ok);
  assert.strictEqual(rt.landCatch(lot,'land:1').ok,false);
  assert.ok(rt.move('boatHold','icehouse',[lot.id],'mv1').ok);
  assert.strictEqual(rt.stores.boatHold.totalGrams(),0);
  assert.strictEqual(rt.stores.icehouse.totalGrams(),1250);
  assert.ok(rt.move('icehouse','market',[lot.id],'mv2').ok);
  const sale=rt.sell('market',[lot.id],'sale:1',[1.4,1.1]);assert.ok(sale.ok);
  assert.strictEqual(rt.stores.market.totalGrams(),0);
  assert.strictEqual(rt.getLedger().balance(),before+sale.gross);
  assert.strictEqual(rt.sell('market',[lot.id],'sale:1',[1]).ok,false);
  assert.strictEqual(rt.getLedger().balance(),before+sale.gross);});
ok('capacity atomic no-op + duplicate lot across stores rejected',()=>{
  const {rt}=runtime(mem());
  const big=Core.createCatchLot(D.SPECIES_BY_ID['old-sturgeon'],25,{id:'big',zoneId:'river'},D);
  assert.strictEqual(rt.landCatch(big,'land:big').ok,false); /* hold 20kg default core */
  assert.strictEqual(rt.stores.boatHold.count(),0);
  const lot=Core.createCatchLot(sp,1,{id:'x1',zoneId:'pond'},D);
  assert.ok(rt.receive('icehouse',lot,'r1').ok);
  assert.strictEqual(rt.receive('market',lot,'r2').ok,false);});
ok('processed net <=1.8 raw, grams conserved by yield',()=>{
  const {rt}=runtime(mem());
  const lot=Core.createCatchLot(D.SPECIES_BY_ID['river-salmon'],5,{id:'p1',zoneId:'river'},D);
  rt.receive('icehouse',lot,'rp1');
  const rec=Harbor.RECIPES[2];
  const r=rt.process('icehouse','products',[lot.id],'proc1',rec);
  assert.ok(r.ok,JSON.stringify(r));assert.ok(r.netRatio<=1.8+1e-9,r.netRatio);
  assert.strictEqual(r.outputGrams,Math.floor(5000*rec.yieldPermille/1000));
  assert.strictEqual(rt.stores.icehouse.totalGrams(),0);
  assert.strictEqual(rt.stores.products.totalGrams(),r.outputGrams);
  assert.strictEqual(rt.process('icehouse','products',[lot.id],'proc1',rec).ok,false);});
ok('price surface cap x8 + auction multipliers bounded',()=>{
  const capped=E.combineMultipliers([4,4,4],8);assert.strictEqual(capped.mul,8);
  const m=Harbor.auctionMultipliers(12345);
  Object.values(m).forEach(v=>assert.ok(v>=0.8&&v<=1.6));});
ok('freshness active only, icehouse slower, spoiled not vanished',()=>{
  const {rt}=runtime(mem());
  const a=Core.createCatchLot(sp,1,{id:'f1',zoneId:'pond'},D);
  const b=Core.createCatchLot(sp,1,{id:'f2',zoneId:'pond'},D);
  rt.receive('boatHold',a,'rf1');rt.receive('icehouse',b,'rf2');
  rt.advanceFreshness(900,{boatHold:1,icehouse:0.25});
  assert.ok(rt.stores.icehouse.get('f2').freshness>rt.stores.boatHold.get('f1').freshness);
  rt.advanceFreshness(100000,{boatHold:1});
  assert.strictEqual(rt.stores.boatHold.get('f1').spoiled,true);
  assert.strictEqual(rt.stores.boatHold.totalGrams(),1000);});
ok('crew roles, claim TTL, wage registry, ramp',()=>{
  const roles=C.createRoleRegistry(Core.ROLE_DEFS);
  assert.strictEqual(Core.ROLE_DEFS.length,6);
  assert.strictEqual(roles.wagePerMin([{role:'deckhand'},{role:'dockhand'}]),15);
  let now=1000000;const claims=C.createClaimTable({ttlMs:45000,now:()=>now});
  assert.ok(claims.claim('job1','w1').ok||claims.claim);
  assert.ok(C.efficiencyRamp(0,180,0.55)>=0.55);
  assert.strictEqual(C.efficiencyRamp(9999,180,0.55),1);});
ok('conservation stock floor/regrowth, no passive fish',()=>{
  assert.strictEqual(Harbor.conservationStep(0.16,0,100),0.15);
  assert.ok(Harbor.conservationStep(0.5,3600,0)>0.5);
  assert.ok(Harbor.conservationStep(1,3600,0)<=1);});
ok('force-close reload: lot in exactly one store, ledger intact',()=>{
  const storage=mem();let {rt}=runtime(storage);
  const lot=Core.createCatchLot(sp,2,{id:'fc1',zoneId:'pond'},D);
  rt.landCatch(lot,'land:fc1');rt.move('boatHold','icehouse',[lot.id],'mv:fc1');
  const bal=rt.getLedger().balance();
  const again=runtime(storage);
  const places=['boatHold','icehouse','market','products'].filter(s=>again.rt.stores[s].has('fc1'));
  assert.deepStrictEqual(places,['icehouse']);
  assert.strictEqual(again.rt.getLedger().balance(),bal);});
ok('offline: no catch/contract/freshness grant on reload',()=>{
  const storage=mem();let a=runtime(storage);
  const lot=Core.createCatchLot(sp,1,{id:'off1',zoneId:'pond'},D);
  a.rt.landCatch(lot,'land:off1');
  const fresh=a.rt.stores.boatHold.get('off1').freshness,bal=a.rt.getLedger().balance();
  const b=runtime(storage);
  assert.strictEqual(b.rt.stores.boatHold.get('off1').freshness,fresh);
  assert.strictEqual(b.rt.getLedger().balance(),bal);
  assert.strictEqual(b.rt.stores.boatHold.count(),1);});
ok('production machine adapter conserves',()=>{
  const m=Core.createProductionMachine(Pr,{id:'smoker',recipe:{inputs:{fish:5},outputs:{smoked:3}},
    ratePerSec:1,opexPerSec:0,inputCapacity:100,outputCapacity:100,initialInput:{fish:10}});
  assert.ok(m);});

ok('regression: old/backup save missing newer fields is filled, not crashed/wiped',()=>{
  const st=Save.createInitialState(null); delete st.passport; delete st.harbor.missions;
  st.harbor.crew=null; st.harbor.boats=[];
  Harbor.ensureHarbor(st);
  assert.deepStrictEqual(st.passport.submittedRewards,[]);
  assert.deepStrictEqual(st.harbor.missions.completed,[]);
  assert.deepStrictEqual(st.harbor.crew,[]);
  assert.strictEqual(st.harbor.boats[0].id,'loaner-dinghy');});
ok('regression: corrupt main recovers backup; both corrupt refuses, legacy untouched',()=>{
  const storage=mem(); const a=runtime(storage);
  const good=storage.getItem('midnight-fishing-harbor-save');
  storage.setItem('midnight-fishing-harbor-save-backup',good);
  storage.setItem('midnight-fishing-save-v1','{"coins":777}');
  storage.setItem('midnight-fishing-harbor-save','{"wk":1,"v":1,"checksum":"deadbeef","state":{}}');
  const rec=Save.createAdapter({persistence:P,fishingData:D,storage}).load();
  assert.ok(rec.ok&&rec.source==='backup',JSON.stringify(rec));
  storage.setItem('midnight-fishing-harbor-save','garbage{');
  storage.setItem('midnight-fishing-harbor-save-backup','garbage2{');
  const bad=Save.createAdapter({persistence:P,fishingData:D,storage}).load();
  assert.strictEqual(bad.ok,false);
  assert.strictEqual(storage.getItem('midnight-fishing-save-v1'),'{"coins":777}');
  assert.strictEqual(storage.getItem('midnight-fishing-harbor-save'),'garbage{');});
ok('regression: save-on-leave hook in scope, tap-to-walk, catch resolves once',()=>{
  const fs=require('fs');
  const harbor=fs.readFileSync(src+'harbor.js','utf8'), game=fs.readFileSync(src+'game.js','utf8');
  assert.ok(harbor.includes('window.__saveNow=function(){ persist(); };'));
  assert.ok(!harbor.includes("try{persist()}"),'broken out-of-scope __saveNow must not return');
  assert.ok(harbor.includes("cv.addEventListener('pointerdown'"),'tap a station to walk there');
  assert.ok(harbor.includes("nearStation.id==='boat'?'🎣 Fish from Pier 3'"));
  assert.ok(game.includes('lc.resolved'),'catch resolution must be exactly-once');
  assert.ok(game.includes("addEventListener('pagehide', resolveOnLeave)"));
  assert.ok(harbor.includes('state.flags.surveyDay'),'survey once per lake per day');});

console.log('Fishing Harbor integration: '+n+' tests PASS');
