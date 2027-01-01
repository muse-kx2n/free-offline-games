/* Money Tycoon: Commercial Empire — pure simulation engine.
   commercial-empire-1 · lantern-lane-1 expansion · Council Build 04. No DOM, deterministic RNG.
   Stock has one authoritative location: supplier truck, warehouse,
   player/stocker crate, shelf, customer basket, or sold. */
(function (global) {
  'use strict';
  var MARKER = 'commercial-empire-1';
  var SAVE_KEY = 'money-tycoon-district-save-v1';
  var BACKUP_KEY = 'money-tycoon-district-save-v1-backup';
  var OLD_SAVE_KEY = 'money-tycoon-save-v1';
  var WORLD = { w: 1680, h: 1600, streetY: 565, streetY2: 1170 };
  var DISTRICT2_COST = 4000;

  var PRODUCTS = {
    bread:  { id:'bread',  biz:'grocery',  name:'Bread',  icon:'🍞', cost:2,  price:6 },
    milk:   { id:'milk',   biz:'grocery',  name:'Milk',   icon:'🥛', cost:3,  price:12 },
    apples: { id:'apples', biz:'grocery',  name:'Apples', icon:'🍎', cost:1.5,price:5 },
    coffee: { id:'coffee', biz:'cafe',     name:'Coffee', icon:'☕', cost:2,  price:10 },
    pastry: { id:'pastry', biz:'cafe',     name:'Pastry', icon:'🥐', cost:3,  price:12 },
    tea:    { id:'tea',    biz:'cafe',     name:'Tea',    icon:'🍵', cost:1.5,price:8 },
    parts:  { id:'parts',  biz:'workshop', name:'Parts',  icon:'⚙️', cost:9,  price:22 },
    gadget: { id:'gadget', biz:'workshop', name:'Gadget', icon:'🔧', cost:0,  price:55, made:true },
    sourdough:{ id:'sourdough',biz:'bakery', name:'Sourdough',icon:'🍞',cost:3,  price:11 },
    muffin: { id:'muffin', biz:'bakery',   name:'Muffin', icon:'🧁', cost:2.5,price:9 },
    cake:   { id:'cake',   biz:'bakery',   name:'Cake',   icon:'🍰', cost:6,  price:20 },
    plush:  { id:'plush',  biz:'toys',     name:'Plush',  icon:'🧸', cost:8,  price:26 },
    boardgame:{id:'boardgame',biz:'toys',  name:'Board Game',icon:'🎲',cost:12,price:38 },
    drone:  { id:'drone',  biz:'toys',     name:'Drone',  icon:'🛸', cost:25, price:75 },
    scarf:  { id:'scarf',  biz:'clothing', name:'Scarf',  icon:'🧣', cost:6,  price:20 },
    hat:    { id:'hat',    biz:'clothing', name:'Hat',    icon:'🎩', cost:5,  price:17 },
    jacket: { id:'jacket', biz:'clothing', name:'Jacket', icon:'🧥', cost:18, price:55 }
  };
  var CUSTOMER_TYPES = {
    local:  { id:'local',  name:'Local',  icon:'🏠', weight:3, patience:1,   basket:[1,3], pref:{grocery:1.4,bakery:1.2,cafe:1,clothing:0.7,toys:0.6,workshop:0.6} },
    foodie: { id:'foodie', name:'Foodie', icon:'🍽️', weight:2, patience:0.85,basket:[2,4], pref:{cafe:1.7,bakery:1.8,grocery:0.9,toys:0.3,clothing:0.4,workshop:0.3} },
    parent: { id:'parent', name:'Parent', icon:'👨‍👧', weight:2, patience:0.75,basket:[2,5], pref:{toys:1.9,grocery:1.3,bakery:1.1,clothing:1,cafe:0.6,workshop:0.4} },
    teen:   { id:'teen',   name:'Teen',   icon:'🎧', weight:2, patience:0.7, basket:[1,2], pref:{toys:1.8,cafe:1.2,clothing:1.3,grocery:0.7,bakery:0.8,workshop:0.8} },
    tourist:{ id:'tourist',name:'Tourist',icon:'📸', weight:1.5,patience:1.25,basket:[2,4], pref:{clothing:1.6,toys:1.3,cafe:1.3,bakery:1.2,grocery:0.6,workshop:0.7} },
    office: { id:'office', name:'Office Worker',icon:'💼',weight:2,patience:0.6,basket:[1,2], pref:{cafe:1.8,bakery:1.3,grocery:1,workshop:0.9,clothing:0.7,toys:0.4} }
  };
  var BIZ = {
    grocery:  { id:'grocery',  name:'Midnight Grocery', icon:'🛒', plot:800,  build:400, rent:14, util:4,
      x:110,y:110,w:420,h:320, door:{x:320,y:445}, counter:{x:320,y:360}, doorSide:'south', street:565, district:1, color:'#2e7d5b', roof:'#17452f',
      products:['bread','milk','apples'], blurb:'Everyday staples, steady footfall, thin margins.' },
    cafe:     { id:'cafe',     name:'Lantern Café', icon:'☕', plot:1500, build:700, rent:20, util:6,
      x:1150,y:110,w:420,h:320, door:{x:1360,y:445}, counter:{x:1360,y:360}, doorSide:'south', street:565, district:1, color:'#8a5a2b', roof:'#4d2f12',
      products:['coffee','pastry','tea'], blurb:'High margins, queue-sensitive, reputation hungry.' },
    workshop: { id:'workshop', name:'Brass Workshop', icon:'🛠️', plot:2500, build:1100, rent:24, util:8,
      x:300,y:680,w:460,h:310, door:{x:530,y:665}, counter:{x:530,y:760}, doorSide:'north', street:565, district:1, color:'#3d5a80', roof:'#1d2f47',
      products:['parts','gadget'], blurb:'Operator turns 2 parts into a $55 gadget.' },
    bakery:   { id:'bakery',   name:'Sunrise Bakery', icon:'🥖', plot:3500, build:1500, rent:26, util:8,
      x:110,y:1240,w:420,h:310, door:{x:320,y:1225}, counter:{x:320,y:1335}, doorSide:'north', street:1170, district:2, color:'#b5651d', roof:'#5f3208',
      products:['sourdough','muffin','cake'], blurb:'Lantern Lane: warm bread, foodies and office rushes.' },
    toys:     { id:'toys',     name:'Starlight Toys & Tech', icon:'🧸', plot:6000, build:2600, rent:36, util:10,
      x:650,y:1240,w:460,h:310, door:{x:880,y:1225}, counter:{x:880,y:1335}, doorSide:'north', street:1170, district:2, color:'#7b4fa6', roof:'#3d2260',
      products:['plush','boardgame','drone'], blurb:'Lantern Lane: parents and teens, big baskets, short patience.' },
    clothing: { id:'clothing', name:'Velvet Clothing', icon:'👗', plot:4500, build:1900, rent:30, util:8,
      x:1150,y:1240,w:420,h:310, door:{x:1360,y:1225}, counter:{x:1360,y:1335}, doorSide:'north', street:1170, district:2, color:'#a63d63', roof:'#571c33',
      products:['scarf','hat','jacket'], blurb:'Lantern Lane: tourists browse slowly and spend big.' }
  };
  var WAREHOUSE = { x:650,y:120,w:380,h:300, door:{x:840,y:435}, dock:{x:840,y:475}, doorSide:'south', street:565, name:'District Warehouse' };
  var ROLES = {
    cashier:  { id:'cashier',  name:'Cashier',  icon:'🧾', wage:12, color:'#ffd166' },
    stocker:  { id:'stocker',  name:'Stocker',  icon:'📦', wage:11, color:'#7bd88f' },
    operator: { id:'operator', name:'Operator', icon:'🛠️', wage:15, color:'#7cc7ff' },
    manager:  { id:'manager',  name:'Manager',  icon:'🎩', wage:20, color:'#e6a8ff' }
  };
  var NAMES = ['Ada','Bruno','Cleo','Dario','Elin','Felix','Greta','Hugo','Ines','Jonas','Kira','Lars','Mina','Nils','Odette','Piotr','Rosa','Sven','Tara','Ulf'];
  var MISSIONS = [
    { id:'m1', name:'First Plot', desc:'Buy the grocery plot', reward:150, check:function(s){return s.biz.grocery.owned;} },
    { id:'m2', name:'Open for Business', desc:'Build & open the grocery', reward:200, check:function(s){return s.biz.grocery.open;} },
    { id:'m3', name:'First Delivery', desc:'Receive a supplier delivery', reward:150, check:function(s){return s.stats.deliveries>=1;} },
    { id:'m4', name:'Stocked Shelves', desc:'Stock 20 items on shelves', reward:200, check:function(s){return s.stats.stocked>=20;} },
    { id:'m5', name:'First Customers', desc:'Serve 10 customers', reward:250, check:function(s){return s.stats.served>=10;} },
    { id:'m6', name:'Hire Help', desc:'Hire any worker', reward:250, check:function(s){return s.workers.length>=1;} },
    { id:'m7', name:'Till Time', desc:'Collect $300 of revenue', reward:300, check:function(s){return s.stats.collected>=300;} },
    { id:'m8', name:'Second Business', desc:'Own 2 businesses', reward:600, check:function(s){return ownedCount(s)>=2;} },
    { id:'m9', name:'Full Team', desc:'Employ 4 workers', reward:700, check:function(s){return s.workers.length>=4;} },
    { id:'m10', name:'Good Name', desc:'Reach 65 reputation', reward:800, check:function(s){return s.reputation>=65;} },
    { id:'m11', name:'Whole District', desc:'Own 3 businesses', reward:1500, check:function(s){return ownedCount(s)>=3;} },
    { id:'m12', name:'Commercial Empire', desc:'Earn $25,000 lifetime revenue', reward:3000, check:function(s){return s.stats.revenue>=25000;} },
    { id:'m13', name:'Lantern Lane', desc:'Unlock the second street', reward:1000, check:function(s){return !!s.district2;} },
    { id:'m14', name:'Six-Shop Empire', desc:'Own all 6 businesses', reward:4000, check:function(s){return ownedCount(s)>=6;} },
    { id:'m15', name:'People Person', desc:'Talk to / serve 15 customers up close', reward:600, check:function(s){return (s.stats.talks||0)>=15;} }
  ];
  function ownedCount(s){ return Object.keys(BIZ).filter(function(k){return s.biz[k].owned;}).length; }
  function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
  function dist(a,b){ var dx=a.x-b.x, dy=a.y-b.y; return Math.sqrt(dx*dx+dy*dy); }
  function rng(s){ s.rngState=(s.rngState*1664525+1013904223)>>>0; return s.rngState/4294967296; }
  function rrange(s,a,b){ return a+rng(s)*(b-a); }
  function pick(s,arr){ return arr[Math.floor(rng(s)*arr.length)%arr.length]; }
  function moneyFmt(v){ var neg=v<0; v=Math.abs(Math.round(v)); var out;
    if(v>=1e6) out=(v/1e6).toFixed(2)+'M'; else if(v>=10000) out=(v/1000).toFixed(1)+'K'; else out=''+v;
    return (neg?'-$':'$')+out; }

  function emptyStock(){ var o={}; Object.keys(PRODUCTS).forEach(function(k){o[k]=0;}); return o; }
  function newBiz(id){ return { id:id, owned:false, built:false, open:false, level:1, priceTier:1,
    stock:emptyStock(), till:0, revenue:0, expenses:0, served:0, lost:0, everOpened:false }; }
  function createState(opts){
    opts=opts||{};
    var s={ v:2, marker:MARKER, mode:opts.mode==='sandbox'?'sandbox':'campaign',
      money: opts.mode==='sandbox'?20000:3200, reputation:50, time:0, dayT:0.35,
      rngState:(opts.seed||1234567)>>>0, nextId:1,
      player:{x:840,y:565,dir:1,carry:null,speed:235},
      warehouse:{stock:emptyStock(),level:1},
      biz:{grocery:newBiz('grocery'),cafe:newBiz('cafe'),workshop:newBiz('workshop'),bakery:newBiz('bakery'),toys:newBiz('toys'),clothing:newBiz('clothing')}, district2:opts.mode==='sandbox', ambient:[], proxT:0, ambientT:1,
      workers:[], customers:[], trucks:[], orders:[], ledger:[], events:[],
      missionsClaimed:{}, marquee:0, offlineClaim:{token:'',lastAt:0}, emergencyAt:-9999, spawnT:2, wageT:60, rentT:60,
      stats:{served:0,lost:0,revenue:0,collected:0,deliveries:0,stocked:0,ordered:0,wages:0,rent:0,produced:0,playSec:0,talks:0,autoCollected:0,autoStocked:0,unloadHelp:0},
      settings:{sfx:0.8,amb:0.5,shake:true,muted:false},
      createdAt:opts.now||0,lastSeen:opts.now||0,migrated:false,offlineNote:'' };
    if(s.mode==='sandbox'){ Object.keys(BIZ).forEach(function(k){s.biz[k].owned=true;s.biz[k].built=true;}); }
    else { /* opening delivery waiting at the warehouse: first stock in <15s, no truck wait */
      s.warehouse.stock.bread=12; s.warehouse.stock.milk=12; s.warehouse.stock.apples=12; }
    return s;
  }
  function ledger(s,amount,reason,bizId){
    amount=Math.round(amount*100)/100; if(!amount) return 0;
    s.money=Math.round((s.money+amount)*100)/100;
    s.ledger.push({t:Math.round(s.time),amount:amount,reason:reason,biz:bizId||''});
    if(s.ledger.length>240) s.ledger.splice(0,s.ledger.length-240);
    if(bizId&&s.biz[bizId]){ if(amount>0&&reason==='sale'){} else if(amount<0) s.biz[bizId].expenses-=amount; }
    return amount;
  }
  function event(s,type,data){ s.events.push(Object.assign({type:type},data||{})); if(s.events.length>80)s.events.shift(); }
  function shelfCap(s,b){ return 60+(b.level-1)*40; }
  function shelfTotal(b){ return Object.keys(b.stock).reduce(function(a,k){return a+b.stock[k];},0); }
  function warehouseCap(s){ return 240+(s.warehouse.level-1)*160; }
  function warehouseTotal(s){ return Object.keys(s.warehouse.stock).reduce(function(a,k){return a+s.warehouse.stock[k];},0); }
  function pendingUnits(s){ return s.orders.reduce(function(a,o){return a+o.qty;},0)+
    s.trucks.reduce(function(a,t){return a+(t.cargo?t.cargo.qty:0);},0); }
  function priceMult(s){ return Math.min(1.95, Math.pow(1.25,s.marquee)); } // prices only, explicit cap
  function workerEfficiency(s,w){ // Grok: new staff ramp, hiring is not instant-full-power
    var age=Math.max(0,s.time-(w.hiredAt||0)); return Math.min(1,0.55+0.45*(age/300)); }
  function effectivePriceMult(s,b){ return Math.min(8,([0.85,1,1.2][b.priceTier]||1)*priceMult(s)); } // hard cap x8
  function unitPrice(s,b,prod){ var tier=[0.85,1,1.2][b.priceTier]||1;
    return Math.round(PRODUCTS[prod].price*tier*priceMult(s)*100)/100; } // tier*marquee max 2.34x, under x8 hard cap

  function unlockDistrict(s){ if(s.district2) return {ok:false,why:'Lantern Lane already unlocked'};
    if(ownedCount(s)<2) return {ok:false,why:'Own 2 businesses first'};
    if(s.money<DISTRICT2_COST) return {ok:false,why:'Need '+moneyFmt(DISTRICT2_COST)+' to unlock Lantern Lane'};
    ledger(s,-DISTRICT2_COST,'unlock-district'); s.district2=true;
    event(s,'district',{x:840,y:WORLD.streetY2}); checkMissions(s); return {ok:true,cost:DISTRICT2_COST}; }
  function buyPlot(s,id){ var b=s.biz[id],d=BIZ[id]; if(!b||b.owned) return {ok:false,why:'Already owned'};
    if(d.district===2&&!s.district2) return {ok:false,why:'Unlock Lantern Lane first (Build panel)'};
    if(s.money<d.plot) return {ok:false,why:'Need '+moneyFmt(d.plot)};
    ledger(s,-d.plot,'buy-plot',id); b.owned=true; event(s,'buy',{biz:id}); checkMissions(s); return {ok:true}; }
  function buildBiz(s,id){ var b=s.biz[id],d=BIZ[id]; if(!b.owned) return {ok:false,why:'Buy the plot first'};
    if(b.built) return {ok:false,why:'Already built'};
    if(s.money<d.build) return {ok:false,why:'Need '+moneyFmt(d.build)};
    ledger(s,-d.build,'build',id); b.built=true; event(s,'build',{biz:id}); checkMissions(s); return {ok:true}; }
  function upgradeBiz(s,id){ var b=s.biz[id]; if(!b.built||b.level>=3) return {ok:false,why:b.level>=3?'Max level':'Build first'};
    var cost=b.level===1?900:2000; if(s.money<cost) return {ok:false,why:'Need '+moneyFmt(cost)};
    ledger(s,-cost,'upgrade',id); b.level++; event(s,'upgrade',{biz:id}); return {ok:true,cost:cost}; }
  function upgradeWarehouse(s){ if(s.warehouse.level>=3) return {ok:false,why:'Max level'};
    var cost=s.warehouse.level===1?800:1800; if(s.money<cost) return {ok:false,why:'Need '+moneyFmt(cost)};
    ledger(s,-cost,'warehouse-upgrade'); s.warehouse.level++; return {ok:true,cost:cost}; }
  function toggleOpen(s,id){ var b=s.biz[id]; if(!b.built) return {ok:false,why:'Build first'};
    b.open=!b.open; if(b.open){ b.everOpened=true; if(!s.customers.length) s.spawnT=Math.min(s.spawnT,0.8); }
    event(s,b.open?'open':'close',{biz:id}); checkMissions(s); return {ok:true,open:b.open}; }
  function setPriceTier(s,id,tier){ s.biz[id].priceTier=clamp(tier|0,0,2); return {ok:true}; }
  function buyMarquee(s){ if(s.marquee>=3) return {ok:false,why:'Max level'};
    var cost=[1200,2500,5000][s.marquee]; if(s.money<cost) return {ok:false,why:'Need '+moneyFmt(cost)};
    ledger(s,-cost,'addon-marquee'); s.marquee++; return {ok:true,cost:cost}; }

  function placeOrder(s,prod,qty){
    var p=PRODUCTS[prod]; if(!p||p.made) return {ok:false,why:'Cannot order that'};
    qty=clamp(Math.floor(qty)||0,1,200);
    if(warehouseTotal(s)+pendingUnits(s)+qty>warehouseCap(s)) return {ok:false,why:'Warehouse full (incl. incoming)'};
    var cost=Math.round(p.cost*qty*100)/100;
    if(s.money<cost) return {ok:false,why:'Need '+moneyFmt(cost)};
    ledger(s,-cost,'supplier-order',p.biz); s.stats.ordered+=qty;
    // Re-Audit 02: every paid order carries a reservation id through
    // order -> truck -> delivery, so resume can complete-or-refund once.
    var oid=s.nextId++;
    var order={id:oid,reservationId:'ord-'+oid,prod:prod,qty:qty,cost:cost,
      status:'reserved',placedAt:s.time,t:rrange(s,6,10)};
    s.orders.push(order); event(s,'order',{prod:prod,qty:qty,reservationId:order.reservationId});
    return {ok:true,order:order,cost:cost};
  }
  function takeCrate(s,prod,qty){
    if(s.player.carry) return {ok:false,why:'Already carrying a crate'};
    qty=clamp(Math.floor(qty)||10,1,12);
    var have=s.warehouse.stock[prod]||0; qty=Math.min(qty,have);
    if(qty<=0) return {ok:false,why:'None in warehouse'};
    s.warehouse.stock[prod]-=qty; s.player.carry={prod:prod,qty:qty};
    event(s,'crate',{prod:prod,qty:qty}); return {ok:true,qty:qty};
  }
  function stockShelf(s,id){
    var b=s.biz[id],c=s.player.carry;
    if(!c) return {ok:false,why:'Carry a crate first'};
    if(PRODUCTS[c.prod].biz!==id) return {ok:false,why:PRODUCTS[c.prod].name+' belongs at '+BIZ[PRODUCTS[c.prod].biz].name};
    var room=shelfCap(s,b)-shelfTotal(b); if(room<=0) return {ok:false,why:'Shelves full'};
    var put=Math.min(room,c.qty); b.stock[c.prod]+=put; c.qty-=put; s.stats.stocked+=put;
    if(c.qty<=0) s.player.carry=null;
    event(s,'stock',{biz:id,prod:c.prod,qty:put}); checkMissions(s); return {ok:true,put:put};
  }
  function returnCrate(s){ var c=s.player.carry; if(!c) return {ok:false,why:'Not carrying'};
    s.warehouse.stock[c.prod]+=c.qty; s.player.carry=null; return {ok:true}; }
  function collectTill(s,id){ var b=s.biz[id]; if(b.till<=0) return {ok:false,why:'Till empty'};
    var amt=b.till; b.till=0; ledger(s,amt,'collect-revenue',id); s.stats.collected+=amt;
    event(s,'collect',{biz:id,amount:amt}); checkMissions(s); return {ok:true,amount:amt}; }

  function hire(s,role,bizId){
    if(!ROLES[role]||!s.biz[bizId]||!s.biz[bizId].built) return {ok:false,why:'Build that business first'};
    if(role==='operator'&&bizId!=='workshop') return {ok:false,why:'Operators work in the workshop'};
    if(s.workers.length>=18) return {ok:false,why:'Crew cap 18'};
    var fee=ROLES[role].wage*4;
    if(s.money<fee) return {ok:false,why:'Signing fee '+moneyFmt(fee)};
    ledger(s,-fee,'hire-fee',bizId);
    var w={id:s.nextId++,role:role,biz:bizId,name:pick(s,NAMES),x:BIZ[bizId].door.x+rrange(s,-30,30),
      y:BIZ[bizId].street+rrange(s,-20,20),state:'idle',tx:0,ty:0,timer:0,stuckT:0,lastX:0,lastY:0,
      carry:null,reserve:'',reserveUntil:0,resting:false,workT:0,hiredAt:s.time,color:ROLES[role].color};
    w.tx=w.x; w.ty=w.y; s.workers.push(w); event(s,'hire',{role:role,biz:bizId});
    checkMissions(s); return {ok:true,worker:w};
  }
  function fire(s,workerId){ var i=s.workers.findIndex(function(w){return w.id===workerId;});
    if(i<0) return {ok:false}; var w=s.workers[i];
    if(w.carry) s.warehouse.stock[w.carry.prod]+=w.carry.qty;
    s.workers.splice(i,1); return {ok:true}; }
  function assign(s,workerId,bizId){ var w=s.workers.find(function(x){return x.id===workerId;});
    if(!w||!s.biz[bizId].built) return {ok:false,why:'Build first'};
    if(w.role==='operator'&&bizId!=='workshop') return {ok:false,why:'Operators: workshop only'};
    if(w.carry){ s.warehouse.stock[w.carry.prod]+=w.carry.qty; w.carry=null; }
    w.biz=bizId; w.state='idle'; w.reserve=''; return {ok:true}; }

  function checkMissions(s){
    if(s.mode==='sandbox') return [];
    var done=[];
    MISSIONS.forEach(function(m){ if(!s.missionsClaimed[m.id]&&m.check(s)){
      s.missionsClaimed[m.id]=true; ledger(s,m.reward,'mission-reward'); done.push(m);
      event(s,'mission',{id:m.id,name:m.name,reward:m.reward}); }});
    return done;
  }
  function nextMission(s){ if(s.mode==='sandbox') return null;
    for(var i=0;i<MISSIONS.length;i++) if(!s.missionsClaimed[MISSIONS[i].id]) return MISSIONS[i]; return null; }
  function tutorialHint(s){
    var g=s.biz.grocery;
    if(!g.owned) return 'Tap Build below — buy the Midnight Grocery plot ($800)';
    if(!g.built) return 'Tap Build — build the grocery ($400)';
    if(s.player.carry) return 'Carry the crate into the grocery — shelves stock themselves';
    if(shelfTotal(g)===0&&warehouseTotal(s)>0) return 'Walk to the warehouse door (centre) — grab a starter crate';
    if(shelfTotal(g)===0&&s.stats.deliveries===0&&!s.orders.length&&!s.trucks.length)
      return 'Order supplies in Supplies — the truck delivers to the warehouse';
    if(shelfTotal(g)===0) return 'Take a crate from the warehouse (centre)';
    if(!g.open) return 'Walk to the grocery door — it opens for customers';
    if(g.open&&s.stats.collected===0) return 'Customers are buying — walk near the till to collect cash';
    if(s.workers.length===0&&s.stats.served>=3) return 'Hire a cashier in Crew so queues move without you';
    if(!s.district2&&ownedCount(s)>=2) return 'Unlock Lantern Lane (second street) in Build — bakery, toys & clothing wait south';
    var m=nextMission(s); return m?('Mission: '+m.desc):'Grow the district — reputation brings customers';
  }

  /* ---- geometry / movement ---- */
  function walls(){
    var out=[];
    function building(b,doorSide){
      var t=14,gap=64,dx=b.x+b.w/2;
      out.push({x:b.x,y:b.y,w:b.w,h:t}); // back wall (workshop door is north: gap below handled by side)
      if(doorSide==='south'){
        out.push({x:b.x,y:b.y+b.h-t,w:(dx-gap/2)-b.x,h:t});
        out.push({x:dx+gap/2,y:b.y+b.h-t,w:(b.x+b.w)-(dx+gap/2),h:t});
      } else {
        out.pop();
        out.push({x:b.x,y:b.y,w:(dx-gap/2)-b.x,h:t});
        out.push({x:dx+gap/2,y:b.y,w:(b.x+b.w)-(dx+gap/2),h:t});
        out.push({x:b.x,y:b.y+b.h-t,w:b.w,h:t});
      }
      out.push({x:b.x,y:b.y,w:t,h:b.h}); out.push({x:b.x+b.w-t,y:b.y,w:t,h:b.h});
    }
    Object.keys(BIZ).forEach(function(id){ building(BIZ[id],BIZ[id].doorSide); });
    building(WAREHOUSE,'south');
    return out;
  }
  var WALLS=walls();
  function collide(p,r){
    WALLS.forEach(function(w){
      var nx=clamp(p.x,w.x,w.x+w.w), ny=clamp(p.y,w.y,w.y+w.h);
      var dx=p.x-nx, dy=p.y-ny, d2=dx*dx+dy*dy;
      if(d2<r*r){ if(d2<0.01){ p.y=w.y-r; } else { var d=Math.sqrt(d2); p.x=nx+dx/d*r; p.y=ny+dy/d*r; } }
    });
    p.x=clamp(p.x,-60,WORLD.w+60); p.y=clamp(p.y,24,WORLD.h-24);
  }
  function moveToward(s,p,tx,ty,speed,dt){
    var dx=tx-p.x, dy=ty-p.y, d=Math.sqrt(dx*dx+dy*dy);
    if(d<6) return true;
    var step=Math.min(d,speed*dt); p.x+=dx/d*step; p.y+=dy/d*step;
    if(Math.abs(dx)>2) p.dir=dx>0?1:-1;
    collide(p,14); return dist(p,{x:tx,y:ty})<10;
  }

  var BUILDINGS=Object.keys(BIZ).map(function(id){ var d=BIZ[id], south=d.doorSide==='south';
      return {id:id,x:d.x,y:d.y,w:d.w,h:d.h,street:d.street,
        out:{x:d.door.x,y:d.door.y+(south?55:-55)},
        doorIn:{x:d.door.x,y:south?d.y+d.h-28:d.y+28}}; })
    .concat([{id:'warehouse',x:WAREHOUSE.x,y:WAREHOUSE.y,w:WAREHOUSE.w,h:WAREHOUSE.h,street:565,
      out:{x:WAREHOUSE.door.x,y:WAREHOUSE.door.y+55},doorIn:{x:WAREHOUSE.door.x,y:WAREHOUSE.y+WAREHOUSE.h-28}}]);
  function zoneOf(pt){ for(var i=0;i<BUILDINGS.length;i++){ var b=BUILDINGS[i];
    if(pt.x>b.x&&pt.x<b.x+b.w&&pt.y>b.y&&pt.y<b.y+b.h) return b; } return null; }
  function navMove(s,p,tx,ty,speed,dt){
    var key=Math.round(tx/24)+':'+Math.round(ty/24);
    if(p._navKey!==key||!p._path||!p._path.length){
      var from=zoneOf(p), to=zoneOf({x:tx,y:ty}), path=[];
      if(from&&(!to||to.id!==from.id)){ path.push(from.doorIn,from.out,{x:from.out.x,y:from.street}); }
      if(to&&(!from||from.id!==to.id)){ path.push({x:to.out.x,y:to.street},to.out,to.doorIn); }
      path.push({x:tx,y:ty}); p._path=path; p._navKey=key;
    }
    while(p._path.length>1&&dist(p,p._path[0])<16) p._path.shift();
    var wp=p._path[0];
    var arrived=moveToward(s,p,wp.x,wp.y,speed,dt);
    if(arrived&&p._path.length>1){ p._path.shift(); return false; }
    return arrived&&p._path.length===1;
  }
  function pathTo(s,from,tx,ty){ var fz=zoneOf(from), tz=zoneOf({x:tx,y:ty}), path=[];
    if(fz&&(!tz||tz.id!==fz.id)) path.push(fz.doorIn,fz.out,{x:fz.out.x,y:fz.street});
    if(tz&&(!fz||fz.id!==tz.id)) path.push({x:tz.out.x,y:tz.street},tz.out,tz.doorIn);
    path.push({x:tx,y:ty}); return path; }
  function shelfPoint(id,prod){ var b=BIZ[id], i=b.products.indexOf(prod);
    return {x:b.x+80+i*((b.w-160)/Math.max(1,b.products.length-1||1)), y:b.y+105}; }
  function queueSpot(id,index){ var b=BIZ[id], south=b.doorSide==='south';
    return {x:b.counter.x+((index%3)-1)*34, y:b.counter.y+(south?52+Math.floor(index/3)*36:-52-Math.floor(index/3)*36)}; }

  /* ---- customers ---- */
  function openStocked(s){ return Object.keys(BIZ).filter(function(k){
    var b=s.biz[k]; return b.built&&b.open&&shelfTotal(b)>0; }); }
  function spawnCustomer(s){
    var options=openStocked(s); if(!options.length) return null;
    var types=Object.keys(CUSTOMER_TYPES);
    var tw=types.reduce(function(a,k){return a+CUSTOMER_TYPES[k].weight;},0), troll=rng(s)*tw, type=types[0];
    for(var ti=0;ti<types.length;ti++){ troll-=CUSTOMER_TYPES[types[ti]].weight; if(troll<=0){type=types[ti];break;} }
    var ct=CUSTOMER_TYPES[type];
    var base={grocery:1.15,cafe:0.85,workshop:0.55,bakery:1,toys:0.8,clothing:0.75};
    var weights=options.map(function(k){ var b=s.biz[k];
      return Math.max(0.08,(0.5+s.reputation/100)*(1.25-b.priceTier*0.25)*(base[k]||1)*((ct.pref[k]||0.4))); });
    var total=weights.reduce(function(a,w){return a+w;},0), roll=rng(s)*total, chosen=options[0];
    for(var i=0;i<options.length;i++){ roll-=weights[i]; if(roll<=0){chosen=options[i];break;} }
    var fromLeft=rng(s)<0.5, street=BIZ[chosen].street;
    var spawnX=clamp(BIZ[chosen].door.x+(fromLeft?-1:1)*rrange(s,280,440),-20,WORLD.w+20);
    var c={id:s.nextId++,biz:chosen,type:type,name:pick(s,NAMES),x:spawnX,y:street+rrange(s,-36,36),
      state:'toDoor',basket:{},basketQty:0,
      patience:rrange(s,38,70)*ct.patience*(s.workers.some(function(w){return w.role==='manager'&&w.biz===chosen&&!w.resting;})?1.35:1),
      timer:0,stuckT:0,color:pick(s,['#f4a261','#90e0a8','#8ecae6','#ffb3c7','#e9c46a','#cdb4db']),dir:fromLeft?1:-1,prod:'',
      bobPhase:rng(s)*6.28,greeted:false,talkAt:-99};
    s.customers.push(c); return c;
  }
  function returnBasket(s,c){ var b=s.biz[c.biz];
    Object.keys(c.basket).forEach(function(p){ b.stock[p]+=c.basket[p]; }); c.basket={}; c.basketQty=0; }
  function customerLeave(s,c,happy){
    if(c.state==='gone') return;
    if(!happy) returnBasket(s,c);
    c.state='leave';
  }
  function updateCustomer(s,c,dt){
    var b=s.biz[c.biz], d=BIZ[c.biz];
    c.timer+=dt;
    if(c.state==='toDoor'){ if(navMove(s,c,d.door.x,d.door.y,150,dt)) c.state='toShelf'; }
    else if(c.state==='toShelf'){
      var avail=d.products.filter(function(p){return b.stock[p]>0;});
      if(!avail.length){ b.lost++; s.stats.lost++; s.reputation=clamp(s.reputation-0.4,0,100);
        event(s,'stockout',{biz:c.biz}); customerLeave(s,c,false); return; }
      if(!c.prod||b.stock[c.prod]<=0) c.prod=pick(s,avail);
      var sp=shelfPoint(c.biz,c.prod);
      if(navMove(s,c,sp.x,sp.y+44,135,dt)){
        var br=(CUSTOMER_TYPES[c.type]||CUSTOMER_TYPES.local).basket; var want=br[0]+Math.floor(rng(s)*(br[1]-br[0]+1)), got=0;
        // basket from shelf stock only — never sell unpossessed items
        var order=avail.slice().sort(function(){return rng(s)-0.5;});
        for(var i=0;i<order.length&&got<want;i++){ var take=Math.min(b.stock[order[i]],want-got);
          if(take>0){ b.stock[order[i]]-=take; c.basket[order[i]]=(c.basket[order[i]]||0)+take; got+=take; } }
        c.basketQty=got;
        if(got<=0){ customerLeave(s,c,false); return; }
        c.state='queue'; c.timer=0;
      }
    }
    else if(c.state==='queue'){
      var q=s.customers.filter(function(x){return x.biz===c.biz&&(x.state==='queue'||x.state==='checkout');});
      var idx=q.indexOf(c), spot=queueSpot(c.biz,Math.max(0,idx));
      navMove(s,c,spot.x,spot.y,130,dt);
      c.patience-=dt;
      if(c.patience<=0){ b.lost++; s.stats.lost++; s.reputation=clamp(s.reputation-1.2,0,100);
        event(s,'walkout',{biz:c.biz}); customerLeave(s,c,false); }
    }
    else if(c.state==='checkout'){ navMove(s,c,d.counter.x,d.counter.y+(d.doorSide==='south'?46:-46),130,dt); }
    else if(c.state==='leave'){
      var exitX=c.x<WORLD.w/2?-30:WORLD.w+30;
      if(navMove(s,c,exitX,d.street,165,dt)) c.state='gone';
    }
    if(c.timer>240&&c.state!=='gone') customerLeave(s,c,false); // watchdog
  }
  function checkoutSpeed(s,bizId){
    var cashierList=s.workers.filter(function(w){return w.role==='cashier'&&w.biz===bizId&&!w.resting;});
    var cashiers=cashierList.length;
    var eff=cashiers?cashierList.reduce(function(a,w){return a+workerEfficiency(s,w);},0)/cashiers:1;
    var manager=s.workers.some(function(w){return w.role==='manager'&&w.biz===bizId&&!w.resting;});
    var playerNear=dist(s.player,BIZ[bizId].counter)<130;
    if(!cashiers&&!playerNear) return 0;
    return (cashiers?eff:0.55)*(manager?1.45:1)*(1+(s.biz[bizId].level-1)*0.2);
  }
  function processCheckouts(s,dt){
    Object.keys(BIZ).forEach(function(id){
      var b=s.biz[id]; if(!b.open) return;
      var front=s.customers.find(function(c){return c.biz===id&&c.state==='queue';});
      var active=s.customers.find(function(c){return c.biz===id&&c.state==='checkout';});
      if(!active&&front&&dist(front,queueSpot(id,0))<70){ front.state='checkout'; front.timer=0; front.claimUntil=s.time+25; active=front; }
      if(!active) return;
      var speed=checkoutSpeed(s,id);
      if(speed<=0){ if(active.claimUntil&&s.time>active.claimUntil){ active.state='queue'; active.claimUntil=0; } return; }
      active.claimUntil=s.time+25; // renewed while actually being served
      active.timer+=dt*speed;
      var need=1.6+active.basketQty*0.5;
      if(active.timer>=need){
        var total=0;
        Object.keys(active.basket).forEach(function(p){ total+=unitPrice(s,b,p)*active.basket[p]; });
        total=Math.round(total*100)/100;
        b.till=Math.round((b.till+total)*100)/100; b.revenue+=total; b.served++;
        s.stats.revenue+=total; s.stats.served++;
        s.reputation=clamp(s.reputation+0.25,0,100);
        event(s,'sale',{biz:id,amount:total,x:BIZ[id].counter.x,y:BIZ[id].counter.y,customer:active.type});
        active.basket={}; active.basketQty=0; active.state='leave'; active.timer=0;
        checkMissions(s);
      }
    });
  }

  /* ---- workers ---- */
  function workerTarget(s,w){
    var d=BIZ[w.biz], b=s.biz[w.biz];
    if(w.resting) return {x:d.door.x,y:d.street+40,state:'rest'};
    if(w.role==='cashier') return {x:d.counter.x+52,y:d.counter.y+(d.doorSide==='south'?-8:8),state:'work'};
    if(w.role==='manager') return {x:d.x+d.w/2+Math.sin(s.time/7+w.id)*90,y:d.y+d.h/2+40,state:'work'};
    if(w.role==='operator') return {x:d.x+120,y:d.y+180,state:'work'};
    // stocker
    if(w.carry) { var sp=shelfPoint(w.biz,w.carry.prod); return {x:sp.x,y:sp.y+44,state:'toShelf'}; }
    return {x:WAREHOUSE.door.x,y:WAREHOUSE.door.y+30,state:'toWarehouse'};
  }
  function stockerLogic(s,w,dt){
    var b=s.biz[w.biz];
    if(w.state==='toWarehouse'||w.state==='idle'){
      var t=workerTarget(s,w);
      if(navMove(s,w,t.x,t.y,165*workerEfficiency(s,w),dt)){
        // choose lowest shelf product available in warehouse, reserved by this worker
        var prods=BIZ[w.biz].products.filter(function(p){return !PRODUCTS[p].made&&s.warehouse.stock[p]>0;});
        prods.sort(function(a,c){return b.stock[a]-b.stock[c];});
        var reserved=s.workers.filter(function(x){return x!==w&&x.reserve;}).map(function(x){return x.reserve;});
        var prod=prods.find(function(p){return reserved.indexOf(w.biz+':'+p)<0;})||prods[0];
        var room=shelfCap(s,b)-shelfTotal(b);
        if(prod&&room>0){ var qty=Math.min(12,s.warehouse.stock[prod],room);
          if(qty>0){ s.warehouse.stock[prod]-=qty; w.carry={prod:prod,qty:qty};
            w.reserve=w.biz+':'+prod; w.reserveUntil=s.time+90; w.state='toShelf'; return; } }
        w.state='idle'; w.timer=1.5;
      } else w.state='toWarehouse';
    } else if(w.state==='toShelf'&&w.carry){
      var sp=shelfPoint(w.biz,w.carry.prod);
      if(navMove(s,w,sp.x,sp.y+44,165*workerEfficiency(s,w),dt)){
        var room2=shelfCap(s,b)-shelfTotal(b), put=Math.min(room2,w.carry.qty);
        if(put>0){ b.stock[w.carry.prod]+=put; w.carry.qty-=put; s.stats.stocked+=put; event(s,'stock',{biz:w.biz,prod:w.carry.prod,qty:put}); }
        if(w.carry.qty<=0){ w.carry=null; w.reserve=''; w.state='idle'; }
        else { // shelves full: take remainder back, never delete
          s.warehouse.stock[w.carry.prod]+=w.carry.qty; w.carry=null; w.reserve=''; w.state='idle'; w.timer=3; }
        checkMissions(s);
      }
    }
  }
  function updateWorker(s,w,dt){
    var before={x:w.x,y:w.y};
    if(w.timer>0){ w.timer-=dt; }
    if(w.role==='stocker'&&!w.resting){ if(w.timer<=0) stockerLogic(s,w,dt); }
    else {
      var t=workerTarget(s,w);
      var arrived=navMove(s,w,t.x,t.y,160,dt);
      w.state=w.resting?'rest':(arrived?'work':'move');
      if(w.role==='operator'&&arrived&&!w.resting){
        w.workT+=dt;
        var b=s.biz.workshop;
        if(w.workT>=6/workerEfficiency(s,w)){ w.workT=0;
          if(b.open&&b.stock.parts>=2&&shelfTotal(b)<shelfCap(s,b)){
            b.stock.parts-=2; b.stock.gadget+=1; s.stats.produced++;
            event(s,'produce',{biz:'workshop'}); }
        }
      }
      if(w.role==='manager'&&arrived&&!w.resting&&s.biz[w.biz].open)
        s.reputation=clamp(s.reputation+dt*0.01,0,100);
    }
    // anti-stuck watchdog: repath via street
    if(dist(before,w)<0.2&&w.state!=='work'&&w.state!=='rest'&&w.timer<=0){
      w.stuckT+=dt;
      if(w.stuckT>4){ w.stuckT=0; w.state='recover'; w.y+= (w.y<BIZ[w.biz].street?26:-26); collide(w,14);
        event(s,'recover',{worker:w.id}); if(w.role==='stocker'&&!w.carry) w.state='idle'; }
    } else w.stuckT=0;
  }

  /* ---- trucks / orders ---- */
  function updateTrucks(s,dt){
    for(var i=s.orders.length-1;i>=0;i--){ var o=s.orders[i]; o.t-=dt;
      if(o.t<=0){ s.orders.splice(i,1);
        s.trucks.push({id:s.nextId++,orderId:o.id,reservationId:o.reservationId||('ord-'+o.id),
          cost:o.cost||0,x:-70,y:WORLD.streetY-58,state:'arrive',
          cargo:{prod:o.prod,qty:o.qty},timer:0,delivered:false}); } }
    for(var j=s.trucks.length-1;j>=0;j--){ var t=s.trucks[j];
      if(t.state==='arrive'){ t.x+=190*dt; if(t.x>=WAREHOUSE.dock.x-90){ t.state='unload'; t.timer=2.5; } }
      else if(t.state==='unload'){ t.timer-=dt;
        if(t.timer<=0){ // atomic delivery, exactly once per reservation
          if(t.cargo&&!t.delivered){ t.delivered=true;
            s.warehouse.stock[t.cargo.prod]+=t.cargo.qty; s.stats.deliveries++;
            event(s,'delivery',{prod:t.cargo.prod,qty:t.cargo.qty,reservationId:t.reservationId}); }
          t.cargo=null; t.state='leave'; checkMissions(s); } }
      else if(t.state==='leave'){ t.x+=220*dt; if(t.x>WORLD.w+90) s.trucks.splice(j,1); }
    }
  }

  /* ---- proximity auto-interact: walk near = it happens ---- */
  function carrySpeedFactor(s){ return s.player.carry?Math.max(0.62,1-s.player.carry.qty*0.02):1; }
  function serveCustomer(s,customerId){
    var c=s.customers.find(function(x){return x.id===customerId;});
    if(!c||(c.state!=='queue'&&c.state!=='checkout')) return {ok:false,why:'No customer waiting there'};
    if(dist(s.player,c)>190) return {ok:false,why:'Walk closer to serve'};
    if(s.time-(c.talkAt||-99)<15) return {ok:false,why:c.name+' is happy already 💬'};
    c.talkAt=s.time; c.greeted=true; c.patience+=22;
    if(c.state==='checkout') c.timer+=0.9; // you ring them up faster, in person
    s.stats.talks++; s.reputation=clamp(s.reputation+0.15,0,100);
    event(s,'talk',{biz:c.biz,x:c.x,y:c.y-30,name:c.name,customer:c.type});
    checkMissions(s); return {ok:true,name:c.name};
  }
  function helpUnload(s){
    var t=s.trucks.find(function(x){return x.state==='unload'&&dist(s.player,x)<210;});
    if(!t) return {ok:false,why:'No truck unloading nearby'};
    t.timer=Math.max(0.05,t.timer-1.2); s.stats.unloadHelp++;
    event(s,'unload-help',{x:t.x,y:t.y-50}); return {ok:true};
  }
  function proximityTick(s,dt){
    s.proxT=(s.proxT||0)-dt; if(s.proxT>0) return; s.proxT=0.25;
    var pl=s.player;
    // auto-collect till
    Object.keys(BIZ).forEach(function(id){ var b=s.biz[id];
      if(b.built&&b.till>=1&&dist(pl,BIZ[id].counter)<115){
        var amt=b.till; b.till=0; ledger(s,amt,'collect-revenue',id);
        s.stats.collected+=amt; s.stats.autoCollected+=amt;
        event(s,'collect',{biz:id,amount:amt,auto:true,x:BIZ[id].counter.x,y:BIZ[id].counter.y-30});
        checkMissions(s); } });
    // auto-stock shelves from carried crate
    if(pl.carry){ var home=PRODUCTS[pl.carry.prod].biz, sp=shelfPoint(home,pl.carry.prod);
      if(s.biz[home].built&&dist(pl,sp)<170){ var r=stockShelf(s,home);
        if(r.ok){ s.stats.autoStocked+=r.put;
          event(s,'autostock',{biz:home,prod:pl.carry?pl.carry.prod:'',qty:r.put,x:sp.x,y:sp.y-40}); } } }
    // auto-take the most-needed crate at the warehouse door
    if(!pl.carry&&dist(pl,WAREHOUSE.door)<95){
      var best=null,bestScore=1e9;
      Object.keys(BIZ).forEach(function(id){ if(!s.biz[id].built) return;
        BIZ[id].products.forEach(function(p){ if(PRODUCTS[p].made||s.warehouse.stock[p]<=0) return;
          var score=s.biz[id].stock[p]; if(score<bestScore){bestScore=score;best=p;} }); });
      if(best&&shelfTotal(s.biz[PRODUCTS[best].biz])<shelfCap(s,s.biz[PRODUCTS[best].biz])){
        var tr=takeCrate(s,best,12);
        if(tr.ok) event(s,'autocrate',{prod:best,qty:tr.qty,x:WAREHOUSE.door.x,y:WAREHOUSE.door.y-30}); } }
    // first opening is proximity too: stocked + never opened + at the door = open
    Object.keys(BIZ).forEach(function(id){ var b=s.biz[id];
      if(b.built&&!b.open&&!b.everOpened&&shelfTotal(b)>0&&dist(pl,BIZ[id].door)<115){
        b.open=true; b.everOpened=true; if(!s.customers.length) s.spawnT=Math.min(s.spawnT,0.8);
        event(s,'open',{biz:id,auto:true}); checkMissions(s); } });
    // greet queued customers you walk past (once each): patience + feedback
    s.customers.forEach(function(c){
      if(!c.greeted&&(c.state==='queue'||c.state==='checkout')&&dist(pl,c)<85){
        c.greeted=true; c.patience+=7;
        event(s,'greet',{biz:c.biz,x:c.x,y:c.y-34,name:c.name,customer:c.type}); } });
    // help unload a supplier truck by standing at the dock
    s.trucks.forEach(function(t){
      if(t.state==='unload'&&dist(pl,t)<170){ t.timer-=0.45; // ~2.8x unload speed
        if(!t.helped){ t.helped=true; s.stats.unloadHelp++;
          event(s,'unload-help',{x:t.x,y:t.y-50}); } } });
  }
  function updateAmbient(s,dt){
    if(!Array.isArray(s.ambient)) s.ambient=[];
    s.ambientT=(s.ambientT||0)-dt;
    if(s.ambientT<=0){ s.ambientT=rrange(s,2,5);
      if(s.ambient.length<7){ var lane2=s.district2&&rng(s)<0.4, fromLeft=rng(s)<0.5;
        s.ambient.push({id:s.nextId++,x:fromLeft?-30:WORLD.w+30,
          y:(lane2?WORLD.streetY2:WORLD.streetY)+rrange(s,-44,44),dir:fromLeft?1:-1,
          speed:rrange(s,55,95),bobPhase:rng(s)*6.28,
          color:pick(s,['#5b6b8c','#7a6a8c','#5c7a6a','#8c7a5b'])}); } }
    s.ambient.forEach(function(a){ a.x+=a.dir*a.speed*dt; });
    s.ambient=s.ambient.filter(function(a){return a.x>-60&&a.x<WORLD.w+60;});
  }

  /* ---- economy ticks ---- */
  function economyTick(s){
    var wageBill=s.workers.reduce(function(a,w){return a+ROLES[w.role].wage;},0);
    if(wageBill>0){
      if(s.money>=wageBill){ ledger(s,-wageBill,'wages'); s.stats.wages+=wageBill;
        s.workers.forEach(function(w){w.resting=false;}); }
      else { // treasury empty: crew rests, no debt spiral; collect till / sell to resume
        s.workers.forEach(function(w){w.resting=true;});
        event(s,'crew-rest',{}); }
    }
    Object.keys(BIZ).forEach(function(id){ var b=s.biz[id];
      if(b.built){ var due=BIZ[id].rent+(b.open?BIZ[id].util:Math.round(BIZ[id].util/2));
        ledger(s,-due,b.open?'rent-utilities':'rent-closed',id); s.stats.rent+=due; } });
  }
  function recoverTreasury(s){ // Grok: wage-empty recovery in ONE action, no soft deadlock
    var collected=0;
    Object.keys(BIZ).forEach(function(id){ if(s.biz[id].till>0){ collected+=s.biz[id].till;
      ledger(s,s.biz[id].till,'collect-revenue',id); s.stats.collected+=s.biz[id].till; s.biz[id].till=0; } });
    var credit=0;
    if(s.money<150&&s.time-s.emergencyAt>600){ credit=250; s.emergencyAt=s.time;
      ledger(s,credit,'emergency-credit'); }
    if(s.money>0) s.workers.forEach(function(w){w.resting=false;});
    event(s,'recover-treasury',{collected:collected,credit:credit});
    checkMissions(s);
    return {ok:true,collected:collected,credit:credit,money:s.money};
  }
  function bizProfitPerMin(s,id){
    var b=s.biz[id]; if(!b.built) return 0;
    var wages=s.workers.filter(function(w){return w.biz===id;})
      .reduce(function(a,w){return a+ROLES[w.role].wage;},0);
    return -(BIZ[id].rent+(b.open?BIZ[id].util:BIZ[id].util/2)+wages);
  }

  function step(s,dt,input){
    dt=clamp(dt,0,0.1); s.time+=dt; s.stats.playSec+=dt;
    s.dayT=(s.dayT+dt/360)%1; // 6-minute day
    if(input&&(input.x||input.y)){
      var len=Math.sqrt(input.x*input.x+input.y*input.y)||1;
      var sp=s.player.speed*carrySpeedFactor(s); // crate weight slows you
      s.player.x+=input.x/len*sp*dt; s.player.y+=input.y/len*sp*dt;
      if(Math.abs(input.x)>0.1) s.player.dir=input.x>0?1:-1;
      collide(s.player,15); s.player.x=clamp(s.player.x,24,WORLD.w-24);
    }
    s.workers.forEach(function(w){ if(w.reserve&&w.reserveUntil&&s.time>w.reserveUntil&&!w.carry){w.reserve='';} });
    updateTrucks(s,dt);
    s.workers.forEach(function(w){updateWorker(s,w,dt);});
    s.customers.forEach(function(c){updateCustomer(s,c,dt);});
    processCheckouts(s,dt);
    s.customers=s.customers.filter(function(c){return c.state!=='gone';});
    proximityTick(s,dt); updateAmbient(s,dt);
    s.spawnT-=dt;
    if(s.spawnT<=0){ spawnCustomer(s);
      var demand=0.6+s.reputation/70+(ownedCount(s)-1)*0.25;
      s.spawnT=rrange(s,2.6,5.8)/Math.max(0.4,demand); }
    s.wageT-=dt; s.rentT-=dt;
    if(s.wageT<=0){ s.wageT+=60; economyTick(s); }
    checkMissions(s);
    return s;
  }
  function simulate(s,seconds,dt){ dt=dt||0.25; var n=Math.floor(seconds/dt);
    for(var i=0;i<n;i++){ // step clamps dt; call in slices
      var left=dt; while(left>0){ var slice=Math.min(0.1,left); step(s,slice); left-=slice; } }
    return s; }

  /* ---- offline: bottleneck, stock-consuming, no duplication ---- */
  function applyOffline(s,seconds){
    var capped=Math.min(Math.max(0,seconds),2*3600);
    if(capped<120) return {seconds:0,gross:0,costs:0,net:0};
    var mins=capped/60, gross=0, costs=0;
    Object.keys(BIZ).forEach(function(id){ var b=s.biz[id]; if(!b.built||!b.open) return;
      var cashiers=s.workers.filter(function(w){return w.role==='cashier'&&w.biz===id;}).length;
      var throughput=cashiers?cashiers*9:2; // customers/min bottleneck
      var demand=(0.6+s.reputation/70)*8;
      var sales=Math.min(throughput,demand)*mins*0.25; // 25% efficiency (<=25% of active net)
      var stockValue=BIZ[id].products.reduce(function(a,p){return a+b.stock[p]*unitPrice(s,b,p);},0);
      var avgPrice=stockValue/Math.max(1,shelfTotal(b));
      var units=Math.min(shelfTotal(b),Math.floor(sales*2));
      var take=Math.min(stockValue,units*avgPrice);
      // consume real stock FIFO so offline cannot invent goods
      var remaining=units;
      BIZ[id].products.forEach(function(p){ var use=Math.min(b.stock[p],remaining);
        b.stock[p]-=use; remaining-=use; });
      gross+=take; b.revenue+=take; s.stats.revenue+=take;
      costs+=(BIZ[id].rent+BIZ[id].util)*mins;
    });
    costs+=s.workers.reduce(function(a,w){return a+ROLES[w.role].wage;},0)*mins;
    gross=Math.round(gross); costs=Math.round(costs);
    // Grok: offline net <=25% of active-play net over same period
    var activeNetPerMin=Math.max(0,gross/Math.max(1,mins)/0.25-costs/Math.max(1,mins));
    var netCap=Math.round(0.25*activeNetPerMin*mins);
    if(gross-costs>netCap) gross=costs+netCap;
    costs=Math.min(costs,gross+400); // offline can sting, never bankrupt
    if(gross>0) ledger(s,gross,'offline-sales');
    if(costs>0){ ledger(s,-costs,'offline-costs'); s.stats.wages+=costs; }
    return {seconds:capped,gross:gross,costs:costs,net:gross-costs};
  }

  function claimOffline(s,seconds,nowMs){ // claim token + cooldown: no double-grant
    var token='off-'+Math.floor((nowMs||0)/60000)+'-'+Math.floor(Math.min(seconds,7200)/60);
    if(s.offlineClaim.token===token) return {seconds:0,gross:0,costs:0,net:0,duplicate:true};
    if(nowMs&&s.offlineClaim.lastAt&&nowMs-s.offlineClaim.lastAt<10*60*1000)
      return {seconds:0,gross:0,costs:0,net:0,cooldown:true};
    var r=applyOffline(s,seconds);
    if(r.seconds>0){ s.offlineClaim.token=token; s.offlineClaim.lastAt=nowMs||0; }
    return r;
  }
  /* ---- save / migration ---- */
  function serialize(s){
    var copy=JSON.parse(JSON.stringify(s)); copy.events=[];
    copy.customers.concat(copy.workers).forEach(function(a){ delete a._path; delete a._navKey; });
    return copy;
  }
  function normalize(raw){
    if(!raw||typeof raw!=='object'||raw.v!==2) return null;
    var s=createState({mode:raw.mode,seed:raw.rngState,now:raw.createdAt});
    try{
      s.money=isFinite(+raw.money)?clamp(+raw.money,-100000,1e9):0;
      s.reputation=clamp(isFinite(+raw.reputation)?+raw.reputation:50,0,100);
      s.time=Math.max(0,isFinite(+raw.time)?+raw.time:0);
      s.dayT=clamp(isFinite(+raw.dayT)?+raw.dayT:0.35,0,1); s.nextId=Math.max(1,Math.floor(+raw.nextId)||1);
      /* economy timers survive reload: no wage/rent reset by save-scumming */
      s.spawnT=clamp(isFinite(+raw.spawnT)?+raw.spawnT:2,0.1,30);
      s.wageT=clamp(isFinite(+raw.wageT)?+raw.wageT:60,0.1,60);
      s.rentT=s.wageT; s.proxT=0;
      s.marquee=clamp(raw.marquee|0,0,3); s.migrated=!!raw.migrated; s.district2=!!raw.district2; s.ambient=[];
      s.player=Object.assign(s.player,raw.player||{});
      s.player.x=clamp(isFinite(+s.player.x)?+s.player.x:840,24,WORLD.w-24);
      s.player.y=clamp(isFinite(+s.player.y)?+s.player.y:565,24,WORLD.h-24);
      s.player.speed=235; s.player.dir=s.player.dir<0?-1:1;
      if(s.player.carry&&(!PRODUCTS[s.player.carry.prod]||!(s.player.carry.qty>0))) s.player.carry=null;
      if(s.player.carry) s.player.carry.qty=clamp(Math.floor(s.player.carry.qty),1,12);
      s.warehouse.level=clamp((raw.warehouse&&raw.warehouse.level)|0||1,1,3);
      Object.keys(PRODUCTS).forEach(function(p){
        s.warehouse.stock[p]=Math.max(0,Math.floor((raw.warehouse&&raw.warehouse.stock&&raw.warehouse.stock[p])||0)); });
      Object.keys(BIZ).forEach(function(id){ var rb=(raw.biz&&raw.biz[id])||{}, b=s.biz[id];
        b.built=!!rb.built; b.owned=!!rb.owned||b.built; b.open=!!rb.open&&b.built;
        b.everOpened=!!rb.everOpened||b.open;
        b.level=clamp(rb.level|0||1,1,3); b.priceTier=clamp(rb.priceTier|0,0,2);
        b.till=Math.max(0,+rb.till||0); b.revenue=+rb.revenue||0; b.expenses=+rb.expenses||0;
        b.served=rb.served|0; b.lost=rb.lost|0;
        Object.keys(PRODUCTS).forEach(function(p){ b.stock[p]=Math.max(0,Math.floor((rb.stock&&rb.stock[p])||0)); }); });
      s.workers=(Array.isArray(raw.workers)?raw.workers:[]).filter(function(w){
        return w&&ROLES[w.role]&&BIZ[w.biz]; }).slice(0,18).map(function(w){
        var out=Object.assign({state:'idle',timer:0,stuckT:0,workT:0,carry:null,reserve:'',resting:false},w);
        out.x=clamp(isFinite(+out.x)?+out.x:BIZ[out.biz].door.x,24,WORLD.w-24);
        out.y=clamp(isFinite(+out.y)?+out.y:BIZ[out.biz].street,24,WORLD.h-24);
        out.timer=clamp(isFinite(+out.timer)?+out.timer:0,0,30);
        if(out.carry&&(!PRODUCTS[out.carry.prod]||!(out.carry.qty>0))) out.carry=null;
        if(out.carry) out.carry.qty=clamp(Math.floor(out.carry.qty),1,12);
        delete out._path; delete out._navKey; return out; });
      /* customers do not persist, but their baskets do: return every unit
         to its shelf so save/load never deletes possessed stock */
      (Array.isArray(raw.customers)?raw.customers:[]).slice(0,80).forEach(function(c){
        if(!c||!c.basket||typeof c.basket!=='object') return;
        Object.keys(c.basket).forEach(function(pr){ var n=Math.max(0,Math.floor(+c.basket[pr])||0);
          if(n&&PRODUCTS[pr]) s.biz[PRODUCTS[pr].biz].stock[pr]+=n; }); });
      s.customers=[];
      s.ledger=Array.isArray(raw.ledger)?raw.ledger.slice(-240):[];
      s.missionsClaimed=(raw.missionsClaimed&&typeof raw.missionsClaimed==='object')?raw.missionsClaimed:{};
      Object.assign(s.stats,raw.stats||{}); Object.assign(s.settings,raw.settings||{});
      Object.keys(s.stats).forEach(function(k){ s.stats[k]=isFinite(+s.stats[k])?Math.max(0,+s.stats[k]):0; });
      s.settings.sfx=clamp(isFinite(+s.settings.sfx)?+s.settings.sfx:0.8,0,1);
      s.settings.amb=clamp(isFinite(+s.settings.amb)?+s.settings.amb:0.5,0,1);
      s.settings.muted=!!s.settings.muted; s.settings.shake=s.settings.shake!==false;
      s.offlineClaim=raw.offlineClaim||{token:'',lastAt:0}; s.emergencyAt=(raw.emergencyAt==null?-9999:raw.emergencyAt); s.createdAt=raw.createdAt||0; s.lastSeen=raw.lastSeen||0; s.offlineNote=raw.offlineNote||'';
      reconcileOrders(s,raw);
      return s;
    }catch(e){ return null; }
  }
  // Re-Audit 02 complete-or-refund: paid supplier orders/trucks survive
  // save/load by reservation id. Valid reservations resume in transit;
  // duplicates, invalid products or over-capacity reservations refund once.
  function reconcileOrders(s,raw){
    var seen={}, refunded=0, resumed=0;
    function refund(cost,rid){ if(cost>0){ ledger(s,cost,'supplier-refund'); refunded++; }
      event(s,'supplier-refund',{reservationId:rid,amount:cost}); }
    function accept(rid,prod,qty,cost){
      if(!PRODUCTS[prod]||PRODUCTS[prod].made||!(qty>0)){ refund(cost,rid); return false; }
      if(seen[rid]){ refund(cost,rid); return false; } // duplicate reservation
      if(warehouseTotal(s)+pendingUnits(s)+qty>warehouseCap(s)){ refund(cost,rid); return false; }
      seen[rid]=true; resumed++; return true;
    }
    s.orders=[]; s.trucks=[];
    (Array.isArray(raw&&raw.orders)?raw.orders:[]).slice(0,40).forEach(function(o){
      if(!o) return;
      var rid=o.reservationId||('ord-'+o.id), qty=Math.floor(+o.qty||0), cost=+o.cost||0;
      if(accept(rid,o.prod,qty,cost))
        s.orders.push({id:+o.id||s.nextId++,reservationId:rid,prod:o.prod,qty:qty,cost:cost,
          status:'reserved',placedAt:+o.placedAt||0,t:clamp(isFinite(+o.t)?+o.t:6,0.1,30)});
    });
    (Array.isArray(raw&&raw.trucks)?raw.trucks:[]).slice(0,20).forEach(function(t){
      if(!t) return;
      var rid=t.reservationId||('ord-'+(t.orderId||t.id)), cost=+t.cost||0;
      var cargo=(t.cargo&&t.cargo.qty>0)?{prod:t.cargo.prod,qty:Math.floor(t.cargo.qty)}:null;
      if(!cargo||t.delivered){ // already delivered / leaving: no stock, no refund
        if(t.state==='leave') s.trucks.push({id:+t.id||s.nextId++,orderId:t.orderId,
          reservationId:rid,cost:cost,x:clamp(+t.x||0,-90,WORLD.w+90),y:WORLD.streetY-58,
          state:'leave',cargo:null,timer:0,delivered:true});
        return;
      }
      if(accept(rid,cargo.prod,cargo.qty,cost))
        s.trucks.push({id:+t.id||s.nextId++,orderId:t.orderId,reservationId:rid,cost:cost,
          x:clamp(+t.x==null?-70:+t.x,-90,WAREHOUSE.dock.x),y:WORLD.streetY-58,
          state:t.state==='unload'?'unload':'arrive',cargo:cargo,
          timer:clamp(+t.timer||0,0,5),delivered:false});
    });
    var maxId=s.nextId;
    s.orders.concat(s.trucks).forEach(function(o){ maxId=Math.max(maxId,(+o.id||0)+1); });
    s.nextId=maxId;
    return {resumed:resumed,refunded:refunded};
  }
  function migrationStake(old){
    if(!old||typeof old!=='object') return 0;
    var cash=Math.max(0,+old.cash||0), earned=Math.max(0,(old.stats&&old.stats.earnedLifetime)||0);
    var stake=1200+Math.min(3500,Math.sqrt(cash+earned)/8)+Math.min(1500,(old.shares||0)*2)+(old.tower?1800:0);
    return Math.min(8000,Math.round(stake));
  }
  function migrateOld(old,now){
    var s=createState({now:now}); var stake=migrationStake(old);
    if(stake>0){ s.money=3200+stake; s.migrated=true;
      ledger(s,0,'migration'); s.ledger.push({t:0,amount:stake,reason:'migration-stake',biz:''});
      s.offlineNote='Old empire converted to a '+moneyFmt(stake)+' starting stake (capped). Old save untouched.'; }
    return s;
  }
  function totalStockUnits(s){
    var n=warehouseTotal(s)+pendingUnits(s);
    Object.keys(BIZ).forEach(function(id){ n+=shelfTotal(s.biz[id]); });
    if(s.player.carry) n+=s.player.carry.qty;
    s.workers.forEach(function(w){ if(w.carry) n+=w.carry.qty; });
    s.customers.forEach(function(c){ n+=c.basketQty; });
    return n;
  }

  var api={MARKER:MARKER,SAVE_KEY:SAVE_KEY,BACKUP_KEY:BACKUP_KEY,OLD_SAVE_KEY:OLD_SAVE_KEY,
    WORLD:WORLD,PRODUCTS:PRODUCTS,BIZ:BIZ,WAREHOUSE:WAREHOUSE,ROLES:ROLES,MISSIONS:MISSIONS,CUSTOMER_TYPES:CUSTOMER_TYPES,DISTRICT2_COST:DISTRICT2_COST,
    createState:createState,buyPlot:buyPlot,buildBiz:buildBiz,upgradeBiz:upgradeBiz,
    upgradeWarehouse:upgradeWarehouse,toggleOpen:toggleOpen,setPriceTier:setPriceTier,buyMarquee:buyMarquee,
    placeOrder:placeOrder,takeCrate:takeCrate,stockShelf:stockShelf,returnCrate:returnCrate,
    collectTill:collectTill,hire:hire,fire:fire,assign:assign,step:step,simulate:simulate,
    spawnCustomer:spawnCustomer,applyOffline:applyOffline,serialize:serialize,normalize:normalize,
    migrateOld:migrateOld,migrationStake:migrationStake,ledger:ledger,checkMissions:checkMissions,
    nextMission:nextMission,tutorialHint:tutorialHint,shelfCap:shelfCap,shelfTotal:shelfTotal,
    warehouseCap:warehouseCap,warehouseTotal:warehouseTotal,pendingUnits:pendingUnits,
    unitPrice:unitPrice,priceMult:priceMult,moneyFmt:moneyFmt,totalStockUnits:totalStockUnits,
    shelfPoint:shelfPoint,queueSpot:queueSpot,ownedCount:ownedCount,bizProfitPerMin:bizProfitPerMin,
    checkoutSpeed:checkoutSpeed,WALLS:WALLS,unlockDistrict:unlockDistrict,serveCustomer:serveCustomer,helpUnload:helpUnload,proximityTick:proximityTick,pathTo:pathTo,carrySpeedFactor:carrySpeedFactor,workerEfficiency:workerEfficiency,effectivePriceMult:effectivePriceMult,recoverTreasury:recoverTreasury,claimOffline:claimOffline,reconcileOrders:reconcileOrders};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  global.MoneyTycoonEngine=api;
})(typeof window!=='undefined'?window:globalThis);
