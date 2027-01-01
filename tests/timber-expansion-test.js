const E=require("../timber-empire/engine.js");
let pass=0,fail=0; const ok=(c,n)=>{c?pass++:(fail++,console.log("FAIL",n))};
function sim(s,sec,input){let ev=[];for(let t=0;t<sec;t+=1/30)ev=ev.concat(E.tick(s,1/30,input||{mx:0,my:0}));return ev;}
// proximity auto-chop: walk near tree, no chop() call
let s=E.newState(7); const tree=E.nearestTree(s,s.player.x,s.player.y,1e9,false);
s.player.x=tree.x-60;s.player.y=tree.y+30;
sim(s,3,{mx:1,my:0});
ok(s.stats.autoChops>0,"auto-chop on proximity walk: "+s.stats.autoChops);
ok(s.prompt&&/Auto-chopping|Feeding|Auto-collecting|Base|plot|Lv/.test(s.prompt.text),"proximity prompt: "+(s.prompt&&s.prompt.text));
// magnet logs
s=E.newState(7); s.pickups.push({x:s.player.x+110,y:s.player.y,logs:3,value:8,claimedBy:-1});
sim(s,1.5,{mx:0,my:0}); ok(s.logs===3||s.stats.soldLogs===3,"magnet logs fly+collect (auto-sold at base)");
// weight slow + tractor
s=E.newState(1); const sp0=E.derived(s).speed; s.logs=E.derived(s).capacity;
ok(E.derived(s).speed<sp0*0.75,"full backpack slows: "+E.derived(s).speed+"/"+sp0);
s.upgrades.tractor=3; ok(E.derived(s).speed>sp0*0.85,"tractor mitigates weight");
// ranch animals auto collect + sell
s=E.newState(2); s.coins=10000; ok(E.build(s,"ranch"),"build ranch");
ok(s.animals.some(a=>a.kind==="cow")&&s.animals.some(a=>a.kind==="chicken"),"cows+chickens spawn");
s.animals.forEach(a=>a.ready=0);
const cow=s.animals.find(a=>a.kind==="cow"); s.player.x=cow.x;s.player.y=cow.y;
sim(s,0.5,{mx:1,my:0});
ok(s.goods.milk>0&&s.goods.meat>0,"walk near cow auto milk+meat "+JSON.stringify(s.goods));
const coins0=s.coins; s.player.x=E.WORLD.baseX;s.player.y=E.WORLD.baseY; s.contracts=[{id:"cx",product:"beams",qty:99,unit:52,reward:1,expires:1e9}];
sim(s,0.3); ok(s.coins>coins0&&s.goods.milk===0,"goods auto-sell at base");
// deer
s=E.newState(2); const deer=s.animals.find(a=>a.kind==="deer"); deer.ready=0;
s.player.x=deer.x;s.player.y=deer.y; sim(s,0.4,{mx:1,my:0});
ok(s.goods.meat>=1,"deer proximity venison");
// workshop beams
s=E.newState(3); s.coins=50000; E.build(s,"sawmill"); ok(E.build(s,"workshop"),"build workshop");
s.planks=50;s.plankValueTotal=1300; s.player.x=400;s.player.y=400; sim(s,5);
ok(s.goods.beams>0,"planks -> beams "+s.goods.beams);
// contracts auto-fulfill once, cap 1.45
s=E.newState(4); E.ensureContracts(s); ok(s.contracts.length===3,"3 contracts");
ok(s.contracts.every(c=>c.reward<=Math.ceil(c.qty*c.unit*1.45)+1),"contract reward cap x1.45");
s.contracts=[{id:"ct1",product:"milk",qty:2,unit:18,reward:52,expires:1e9,done:false}];
s.goods.milk=5; s.player.x=E.WORLD.baseX;s.player.y=E.WORLD.baseY;
const c0=s.coins; sim(s,0.3);
ok(s.stats.contractsDone===1&&s.goods.milk===0,"contract consumes qty, remainder auto-sells at base");
const c1=s.coins; sim(s,0.3); ok(s.stats.contractsDone===1,"contract not double-paid");
// seasons + price cap
s=E.newState(1); ok(E.seasonOf(s).id==="spring","spring start");
s.clock=960*3; ok(E.seasonOf(s).id==="winter","winter season");
s.upgrades.double=4;s.buildings.warehouse=3;s.addons.festival=true;
ok(E.derived(s).priceMul<=8,"price cap x8 in winter too");
// save roundtrip goods/contracts/animals, old save migrate
s=E.newState(5); s.coins=9999;E.build(s,"ranch");s.goods.milk=4;s.goods.beams=7;E.ensureContracts(s);
const back=E.deserialize(E.serialize(s)).state;
ok(back.goods.milk===4&&back.goods.beams===7&&back.buildings.ranch===1&&back.contracts.length>=1,"save roundtrip expansion");
ok(back.animals.some(a=>a.kind==="cow"),"animals persist");
const old=JSON.stringify({v:2,coins:500,buildings:{sawmill:1},upgrades:{},stats:{},lastSeen:Date.now()});
const mig=E.deserialize(old).state;
ok(mig.coins===500&&mig.goods&&mig.animals.length>=10,"old save migrates, no wipe");
// quests extended
ok(E.QUESTS.length===13,"13 quests");
console.log(pass+" PASS, "+fail+" FAIL"); process.exit(fail?1:0);
