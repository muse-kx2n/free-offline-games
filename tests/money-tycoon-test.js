'use strict';
/* Money Tycoon: Commercial Empire — engine + balance + DOM smoke tests.
   Run: node hidden_files/money-tycoon-test.js */
const fs=require('fs'),path=require('path'),vm=require('vm');
const dir=path.join(__dirname,'..','files','arcade','money-tycoon');
const E=require(path.join(dir,'engine.js'));
let pass=0,fail=0;
function ok(c,name){ if(c){pass++;console.log('PASS',name);}else{fail++;console.log('FAIL',name);} }
function stocked(seed){
  const s=E.createState({seed:seed||42});
  E.buyPlot(s,'grocery');E.buildBiz(s,'grocery');
  E.placeOrder(s,'bread',80);E.placeOrder(s,'milk',60);E.placeOrder(s,'apples',60);
  E.simulate(s,30);
  for(const p of ['bread','milk','apples']){E.takeCrate(s,p,12);E.stockShelf(s,'grocery');}
  E.toggleOpen(s,'grocery');
  return s;
}
/* packaging */
const files=['index.html','style.css','engine.js','game.js'];
const all=files.map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n');
ok(all.includes('commercial-empire-1'),'marker commercial-empire-1');
ok(!/https?:\/\//.test(all),'zero external URLs');
ok(all.length<300000,'total size sane ('+all.length+')');
ok(all.includes('../arcade/passport.js')&&all.includes('ArcadePassport'),'guarded Passport');
for(const f of ['engine.js','game.js']){ try{new vm.Script(fs.readFileSync(path.join(dir,f),'utf8'));ok(true,f+' syntax');}catch(e){ok(false,f+' syntax '+e.message);} }

/* catalogue / Grok ratios */
ok(Object.keys(E.BIZ).length===3,'3 purchasable plots');
ok(E.PRODUCTS.gadget.price/(2*E.PRODUCTS.parts.price)<=1.8,'value-add net <=1.8x raw (gadget)');
{ const s=E.createState({}); s.marquee=3; s.biz.cafe.priceTier=2;
  ok(E.effectivePriceMult(s,s.biz.cafe)<=8,'effective price multiplier hard cap x8');
  ok(Math.abs(E.effectivePriceMult(s,s.biz.cafe)-2.34)<0.01,'actual max multiplier 2.34x explicit');
  ok(E.priceMult(s)<=1.95,'marquee prices-only cap 1.95'); }
ok(E.ROLES.cashier&&E.ROLES.stocker&&E.ROLES.operator&&E.ROLES.manager,'4 worker roles');
ok(E.MISSIONS.length===12,'12 missions');

/* core loop */
{ const s=E.createState({seed:1});
  ok(s.money===3200,'campaign start $3200');
  ok(!E.buildBiz(s,'grocery').ok,'cannot build unowned plot');
  ok(E.buyPlot(s,'grocery').ok&&E.buildBiz(s,'grocery').ok,'buy+build grocery');
  ok(!E.buyPlot(s,'grocery').ok,'cannot rebuy plot');
  const m0=s.money;
  ok(E.placeOrder(s,'bread',40).ok,'order supplies');
  ok(s.money<m0,'order costs wholesale');
  ok(E.pendingUnits(s)===40,'pending units reserved');
  E.simulate(s,30);
  ok(s.warehouse.stock.bread===40&&s.stats.deliveries===1,'truck delivered atomically 40');
  ok(E.takeCrate(s,'bread',12).ok&&s.warehouse.stock.bread===28,'crate leaves warehouse');
  ok(!E.takeCrate(s,'bread',12).ok,'cannot carry two crates');
  ok(E.stockShelf(s,'grocery').put===12&&s.biz.grocery.stock.bread===12,'shelf stocked');
  ok(E.toggleOpen(s,'grocery').open,'open shop'); }
/* warehouse capacity incl incoming */
{ const s=E.createState({mode:'sandbox'});
  ok(E.placeOrder(s,'bread',200).ok,'order 200');
  ok(!E.placeOrder(s,'milk',100).ok,'warehouse capacity incl incoming enforced');
  ok(!E.placeOrder(s,'gadget',10).ok,'gadgets cannot be ordered (made only)'); }
/* never sell unpossessed */
{ const s=stocked(9); E.hire(s,'cashier','grocery'); E.hire(s,'stocker','grocery');
  const before=E.totalStockUnits(s); E.simulate(s,600);
  ok(s.stats.served>50,'customers served ('+s.stats.served+')');
  ok(Object.values(s.biz.grocery.stock).every(v=>v>=0),'shelf stock never negative');
  ok(E.totalStockUnits(s)<=before,'stock conserved (sold units leave, none invented)');
  ok(s.biz.grocery.till>0,'revenue in till');
  const till=s.biz.grocery.till,m=s.money;
  ok(E.collectTill(s,'grocery').amount===till&&s.money-m>=till-0.01,'collect till exact (+possible mission reward)');
  ok(s.ledger.some(l=>l.reason==='collect-revenue'),'ledger collect reason'); }
/* queue / patience / walkout returns basket */
{ const s=stocked(11); // no cashier, player far away
  s.player.x=1600;s.player.y=1000; E.simulate(s,180);
  ok(s.stats.lost>0,'queue walkouts without checkout ('+s.stats.lost+')');
  ok(Object.values(s.biz.grocery.stock).every(v=>v>=0),'walkout basket returned, no negative'); }
/* wages/rent/unprofitable/closed */
{ const s=E.createState({seed:2}); E.buyPlot(s,'grocery');E.buildBiz(s,'grocery');E.toggleOpen(s,'grocery');
  E.hire(s,'cashier','grocery'); const m=s.money; E.simulate(s,61);
  ok(s.money<m,'wages+rent+utilities drain idle open shop');
  ok(s.ledger.some(l=>l.reason==='wages')&&s.ledger.some(l=>l.reason==='rent-utilities'),'ledger wage/rent reasons');
  ok(E.bizProfitPerMin(s,'grocery')<0,'fixed-cost readout negative');
  E.toggleOpen(s,'grocery'); const m2=s.money; E.simulate(s,61);
  ok(s.ledger.some(l=>l.reason==='rent-closed'),'closed shop rent reason'); }
/* wage-empty one-action recovery */
{ const s=stocked(3); E.hire(s,'cashier','grocery'); s.money=0; s.biz.grocery.till=90;
  s.workers[0].resting=true;
  const r=E.recoverTreasury(s);
  ok(r.ok&&r.collected===90&&r.credit===250,'one-action recovery collects + emergency credit');
  ok(!s.workers[0].resting&&s.money>0,'crew back to work, no deadlock');
  const r2=E.recoverTreasury(s); ok(r2.credit===0,'emergency credit cooldown'); }
/* staff ramp */
{ const s=stocked(4); E.hire(s,'cashier','grocery'); const w=s.workers[0];
  ok(Math.abs(E.workerEfficiency(s,w)-0.55)<0.01,'new staff 55% efficiency');
  s.time+=150; ok(Math.abs(E.workerEfficiency(s,w)-0.775)<0.01,'mid ramp 77.5%');
  s.time+=150; ok(E.workerEfficiency(s,w)===1,'full efficiency at 5 min'); }
/* operator production */
{ const s=E.createState({seed:3,mode:'sandbox'}); E.toggleOpen(s,'workshop');
  s.biz.workshop.stock.parts=30; E.hire(s,'operator','workshop'); E.simulate(s,90);
  ok(s.stats.produced>=3,'operator makes gadgets ('+s.stats.produced+')');
  ok(!E.hire(s,'operator','grocery').ok,'operator workshop-only'); }
/* missions idempotent */
{ const s=stocked(5); const claimed=Object.keys(s.missionsClaimed).length;
  const m=s.money; E.checkMissions(s); E.checkMissions(s);
  ok(s.money===m&&Object.keys(s.missionsClaimed).length===claimed,'mission rewards idempotent');
  ok(claimed>=3,'early missions claimed ('+claimed+')'); }
/* save round-trip + corrupt rejection */
{ const s=stocked(6); E.hire(s,'stocker','grocery'); E.simulate(s,120);
  const raw=JSON.parse(JSON.stringify(E.serialize(s)));
  const back=E.normalize(raw);
  ok(back&&back.money===s.money&&back.biz.grocery.stock.bread===s.biz.grocery.stock.bread,
     'save round-trip money+stock');
  ok(back.workers.length===1,'save round-trip workers');
  ok(E.normalize({v:99})===null&&E.normalize(null)===null&&E.normalize('junk')===null,'corrupt save rejected'); }
/* migration cap, old untouched */
{ const old={cash:1e12,shares:99999,tower:true,stats:{earnedLifetime:1e13}};
  const before=JSON.stringify(old);
  ok(E.migrationStake(old)<=8000,'migration stake capped $8000');
  const s=E.migrateOld(old,123);
  ok(s.migrated&&s.money===3200+E.migrationStake(old),'migrated starting stake');
  ok(JSON.stringify(old)===before,'old save object untouched');
  ok(E.migrationStake(null)===0,'no old save no stake'); }
/* offline bounds + claim token */
{ const s=E.createState({seed:5,mode:'sandbox'}); E.toggleOpen(s,'grocery');
  s.biz.grocery.stock.bread=50; E.hire(s,'cashier','grocery');
  const r=E.claimOffline(s,8*3600,100000000);
  ok(r.seconds===7200,'offline capped 2h');
  ok(r.net<=400,'offline net bounded ('+r.net+')');
  ok(s.biz.grocery.stock.bread<50,'offline consumes real stock');
  const dup=E.claimOffline(s,7200,100000000);
  ok(dup.duplicate&&dup.net===0,'offline claim token anti double-grant');
  const cd=E.claimOffline(s,7200,100000000+5*60*1000);
  ok(cd.cooldown||cd.duplicate,'offline cooldown'); }
/* full district 10-min soak */
{ const s=E.createState({seed:7,mode:'sandbox'});
  for(const id of ['grocery','cafe','workshop'])E.toggleOpen(s,id);
  E.placeOrder(s,'bread',60);E.placeOrder(s,'coffee',50);E.placeOrder(s,'parts',50);
  E.placeOrder(s,'milk',40);E.placeOrder(s,'pastry',40); E.simulate(s,30);
  for(const [id,ps] of [['grocery',['bread','milk']],['cafe',['coffee','pastry']],['workshop',['parts']]])
    for(const p of ps){ if(E.takeCrate(s,p,12).ok)E.stockShelf(s,id); }
  ['cashier','stocker'].forEach(r=>{E.hire(s,r,'grocery');E.hire(s,r,'cafe');});
  E.hire(s,'cashier','workshop');E.hire(s,'operator','workshop');
  E.hire(s,'manager','cafe');E.hire(s,'stocker','workshop');
  const units0=E.totalStockUnits(s),m0=s.money;
  E.simulate(s,300);
  E.placeOrder(s,'bread',60);E.placeOrder(s,'coffee',50);E.placeOrder(s,'parts',50);
  E.placeOrder(s,'apples',40);E.placeOrder(s,'tea',40);
  E.simulate(s,300);
  const till=s.biz.grocery.till+s.biz.cafe.till+s.biz.workshop.till;
  ok(s.stats.served>150,'district soak served '+s.stats.served);
  ok(s.customers.length<40,'no customer accumulation ('+s.customers.length+')');
  ok(s.workers.every(w=>isFinite(w.x)&&isFinite(w.y)),'workers finite positions');
  ok(Object.values(s.biz).every(b=>Object.values(b.stock).every(v=>v>=0)),'no negative stock district');
  ok(s.money+till>m0,'stocked district profitable over 10m (+'+Math.round(s.money+till-m0)+')');
  ok(s.stats.produced>5,'workshop produced '+s.stats.produced);
  console.log('  district: served',s.stats.served,'lost',s.stats.lost,'rev',s.stats.revenue,
    'units',units0,'->',E.totalStockUnits(s)); }
/* early economy */
{ const s=stocked(42); E.hire(s,'cashier','grocery');E.hire(s,'stocker','grocery');
  const m0=s.money; E.simulate(s,600); E.collectTill(s,'grocery');
  ok(s.stats.served>60,'early served '+s.stats.served);
  console.log('  early: rev',s.stats.revenue,'moneyDelta',Math.round(s.money-m0)); }

/* DOM smoke */
{ const store={};
  const ctxStub=new Proxy({},{get:(t,k)=>{
      if(k==='measureText')return()=>({width:40});
      if(k==='createRadialGradient')return()=>({addColorStop(){}});
      return typeof t[k]!=='undefined'?t[k]:(()=>{});
    },set:(t,k,v)=>{t[k]=v;return true;}});
  function el(id){ return {id,children:[],style:{},textContent:'',innerHTML:'',width:0,height:0,
    classList:{_s:new Set(id==='hud'||id==='sheet'||id==='pause'?['hidden']:[]),
      add(c){this._s.add(c);},remove(c){this._s.delete(c);},contains(c){return this._s.has(c);}},
    addEventListener(){},querySelectorAll(){return[];},getContext(){return ctxStub;},
    getBoundingClientRect(){return{left:0,top:0,width:118,height:118};},
    setPointerCapture(){},getAttribute(){return 'build';}}; }
  const els={}; const dockBtns=['build','order','crew','missions','ledger','more'].map(p=>{
    const e=el('dock-'+p); e.getAttribute=()=>p; return e; });
  let rafCb=null;
  const sandbox={console,performance:{now:()=>1000},innerWidth:420,innerHeight:800,
    devicePixelRatio:2,location:{href:''},confirm:()=>true,
    localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=String(v);},
      removeItem:k=>{delete store[k];}},
    document:{getElementById:id=>els[id]||(els[id]=el(id)),
      querySelectorAll:()=>dockBtns,addEventListener(){},hidden:false},
    addEventListener(){},requestAnimationFrame:cb=>{rafCb=cb;},
    setTimeout:(fn)=>0,clearTimeout:()=>{}};
  sandbox.window=sandbox; sandbox.globalThis=sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(dir,'engine.js'),'utf8'),sandbox);
  vm.runInContext(fs.readFileSync(path.join(dir,'game.js'),'utf8'),sandbox);
  ok(!!sandbox.__moneyTycoon,'DOM smoke boot');
  sandbox.__moneyTycoon.start('campaign');
  let t=1000; for(let i=0;i<240;i++){ t+=16.7; const cb=rafCb; rafCb=null; cb(t); }
  ok(sandbox.__moneyTycoon.state.time>3,'DOM smoke 240 frames simulated');
  ok(!!store[E.SAVE_KEY],'DOM smoke save written');
  ok(E.normalize(JSON.parse(store[E.SAVE_KEY]))!==null,'DOM smoke save valid');
  dockBtns[0].onclick(); // build panel
  ok(els.sheetBody.innerHTML.includes('Midnight Grocery'),'build panel renders');
  dockBtns[1].onclick();
  ok(els.sheetBody.innerHTML.includes('Warehouse'),'supplies panel renders');
  dockBtns[5].onclick();
  ok(els.sheetBody.innerHTML.includes('hard cap'),'more panel shows multiplier cap');
}
/* --- Grok Re-Audit 02: supplier reservation complete-or-refund --- */
{
  const s=E.createState({seed:9}); E.buyPlot(s,'grocery'); E.buildBiz(s,'grocery');
  const money0=s.money;
  const r=E.placeOrder(s,'bread',40);
  ok(r.ok&&r.order.reservationId==='ord-'+r.order.id,'audit02: order carries reservation id',r.order);
  // save/load mid-order: reservation resumes, delivers exactly once
  const back=E.normalize(JSON.parse(JSON.stringify(E.serialize(s))));
  ok(back.orders.length===1&&back.orders[0].reservationId===r.order.reservationId,
     'audit02: paid order survives save/load',back.orders);
  ok(back.money===s.money,'audit02: money conserved across order save/load');
  E.simulate(back,40);
  ok(back.warehouse.stock.bread===40&&back.stats.deliveries===1,
     'audit02: resumed order delivers exactly 40 once',[back.warehouse.stock.bread,back.stats.deliveries]);
  // save/load mid-truck (arrive/unload): cargo resumes, no loss/dupe
  const s2=E.createState({seed:11}); E.buyPlot(s2,'grocery'); E.buildBiz(s2,'grocery');
  E.placeOrder(s2,'milk',25); E.simulate(s2,9); // order -> truck en route/unloading
  const raw=JSON.parse(JSON.stringify(E.serialize(s2)));
  const back2=E.normalize(raw);
  const pending=E.pendingUnits(back2)+back2.warehouse.stock.milk;
  ok(pending===25,'audit02: mid-truck save/load conserves 25 milk',pending);
  E.simulate(back2,40);
  ok(back2.warehouse.stock.milk===25&&back2.stats.deliveries===1,
     'audit02: mid-truck resume delivers exactly once',[back2.warehouse.stock.milk,back2.stats.deliveries]);
  // duplicate reservation in save: second copy refunded, stock once
  const s3=E.createState({seed:13}); E.buyPlot(s3,'grocery'); E.buildBiz(s3,'grocery');
  const r3=E.placeOrder(s3,'bread',10);
  const raw3=JSON.parse(JSON.stringify(E.serialize(s3)));
  raw3.orders.push(JSON.parse(JSON.stringify(raw3.orders[0]))); // dup reservation
  const moneyPre=s3.money;
  const back3=E.normalize(raw3);
  ok(back3.orders.length===1&&Math.abs(back3.money-(moneyPre+r3.cost))<0.01,
     'audit02: duplicate reservation refunded once',[back3.orders.length,back3.money,moneyPre,r3.cost]);
  ok(back3.ledger.some(l=>l.reason==='supplier-refund'),'audit02: refund ledgered');
  // invalid product reservation refunded
  const raw4=JSON.parse(JSON.stringify(E.serialize(s3)));
  raw4.orders=[{id:999,reservationId:'ord-999',prod:'nope',qty:5,cost:50,t:5}];
  const back4=E.normalize(raw4);
  ok(back4.orders.length===0&&Math.abs(back4.money-(moneyPre+50))<0.01,
     'audit02: invalid reservation refunded',back4.money);
}
console.log('\n'+pass+' PASS, '+fail+' FAIL');
process.exit(fail?1:0);
