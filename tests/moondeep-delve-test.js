const fs=require("fs");const E=require(fs.existsSync(__dirname+"/../moondeep-delve/engine.js")?"../moondeep-delve/engine.js":"../files/arcade/moondeep-delve/engine.js");
let pass=0,fail=0;function ok(c,m){if(c){pass++;}else{fail++;console.log("FAIL",m);}}
// generation connectivity all biomes/boss floors
for(let f=1;f<=15;f++){const m=E.generateFloor("test-seed",f);
  ok(E.reachable(m,m.start,m.stairs),"stairs reachable floor "+f);
  ok(m.rooms.length>=6,"rooms floor "+f);
  ok(m.enemies.length>=6,"enemies floor "+f);
  ok(m.enemies.every(e=>m.grid[e.y][e.x]===1),"enemies on floor tiles "+f);
  if(f%3===0)ok(m.enemies.some(e=>e.boss),"boss floor "+f);
  ok(E.biomeForFloor(f).id===m.biome,"biome floor "+f);}
// determinism
const a=E.generateFloor("abc",4),b=E.generateFloor("abc",4);
ok(JSON.stringify(a.grid)===JSON.stringify(b.grid),"deterministic grid");
ok(JSON.stringify(a.enemies)===JSON.stringify(b.enemies),"deterministic enemies");
// loot rarity/value
const rng=new E.RNG("loot");let rarities=new Set();
for(let i=0;i<500;i++){const it=E.generateLoot(rng,5,"drop");rarities.add(it.rarity);
  ok(it.value>0||it.kind==="gold","loot value");}
ok(rarities.size>=3,"rarity spread "+[...rarities]);
// combat + conservation
let s=E.createGame("run1",{});
ok(E.conservation(s).goldOk,"gold conservation start");
const chest=s.map.chests[0];E.addItem(s,chest.loot);
ok(E.conservation(s).goldOk,"gold conservation chest");
const e=s.map.enemies[0];e.hp=1;const r=E.strikeEnemy(s,e,new E.RNG("hit"));
ok(r.killed&&s.stats.kills===1,"kill registered");
ok(E.conservation(s).goldOk,"gold conservation kill");
// equip/sell/buy
const w=E.generateLoot(new E.RNG("w"),3,"drop");w.kind="weapon";w.atk=20;w.value=100;w.id="test-w";
E.addItem(s,w);const before=E.playerStats(s).atk;
ok(E.equipItem(s,"test-w").ok&&E.playerStats(s).atk>before,"equip raises atk");
ok(!E.equipItem(s,"nope").ok,"equip missing rejected");
const inv=E.generateLoot(new E.RNG("s"),3,"drop");inv.kind="armor";inv.value=80;inv.id="test-a";
E.addItem(s,inv);const g0=s.player.gold;const sold=E.sellItem(s,"test-a");
ok(sold.ok&&s.player.gold===g0+40,"sell half value");
ok(E.conservation(s).goldOk,"gold conservation sell");
const pricey={kind:"weapon",name:"X",icon:"🗡️",rarity:"epic",atk:9,value:99999,id:"px"};
ok(!E.buyItem(s,pricey).ok,"cannot buy unaffordable");
const cheap={kind:"potion",name:"P",icon:"🧪",rarity:"common",heal:30,value:5,id:"pc"};
const pots=s.player.potions;ok(E.buyItem(s,cheap).ok&&s.player.potions===pots+1,"buy potion");
ok(E.conservation(s).goldOk,"gold conservation buy");
// xp/levels/skills
const ups=E.gainXp(s,500);ok(s.player.level>1,"level up");ok(ups.length>0,"level messages");
// potion
s.player.hp=10;const pot=E.usePotion(s);ok(pot.ok&&s.player.hp>10,"potion heals");
s.player.hp=E.playerStats(s).maxHp;ok(!E.usePotion(s).ok,"no potion at full hp");
// descend + quests
E.descend(s);ok(s.floor===2&&E.reachable(s.map,s.map.start,s.map.stairs),"descend floor2");
s.stats.kills=15;const done=E.checkQuests(s);
ok(done.some(q=>q.id==="q-kills"),"kill quest completes");
ok(E.checkQuests(s).length===0,"quest not double-claimed");
ok(E.conservation(s).goldOk,"gold conservation quests");
// death lite vs permadeath
const lvl=s.player.level,goldBefore=s.player.gold;
const d=E.die(s);ok(!d.permadeath&&s.floor===1&&s.player.level===lvl,"lite death keeps level, floor1");
ok(s.player.gold<=goldBefore,"lite death toll");
ok(E.conservation(s).goldOk,"gold conservation death");
let hc=E.createGame("hc",{permadeath:true});const hd=E.die(hc);
ok(hd.permadeath&&hc.over,"permadeath ends run");
// save round-trip + corrupt rejection
const raw=E.serialize(s),back=E.deserialize(raw);
ok(back&&back.floor===s.floor&&back.player.gold===s.player.gold,"save round-trip");
ok(E.deserialize("{broken")===null,"corrupt save rejected");
ok(E.deserialize(JSON.stringify({v:99}))===null,"bad version rejected");
// enemy strike
let s2=E.createGame("run2",{});const hp0=s2.player.hp;
E.enemyStrike(s2,s2.map.enemies[0],new E.RNG("es"));ok(s2.player.hp<hp0,"enemy damages player");
console.log(`Moondeep Delve tests: ${pass} PASS, ${fail} FAIL`);
process.exit(fail?1:0);
