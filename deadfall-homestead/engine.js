/* Deadfall Homestead — survival engine (pure logic, Node-testable).
   Original IP: 2D top-down survival base-builder. Marker: deadfall-1 */
(function (global) {
"use strict";
var MARKER = "deadfall-1";
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}}
function clamp(v,a,b){return v<a?a:v>b?b:v;}

var ITEMS = {
  wood:{name:"Wood",icon:"🪵",w:0.5,price:2}, stone:{name:"Stone",icon:"🪨",w:1,price:2},
  scrap:{name:"Scrap metal",icon:"🔩",w:0.8,price:6}, cloth:{name:"Cloth",icon:"🧵",w:0.2,price:4},
  berries:{name:"Berries",icon:"🫐",w:0.2,price:3,food:18}, water:{name:"Water bottle",icon:"💧",w:0.7,price:5,drink:45},
  meat_raw:{name:"Raw meat",icon:"🥩",w:0.6,price:6}, meat_cooked:{name:"Cooked meat",icon:"🍖",w:0.6,price:14,food:55},
  can_food:{name:"Canned food",icon:"🥫",w:0.5,price:12,food:40}, crop:{name:"Vegetables",icon:"🥕",w:0.4,price:8,food:30},
  fish:{name:"Fish",icon:"🐟",w:0.5,price:10,food:35}, bandage:{name:"Bandage",icon:"🩹",w:0.2,price:15,heal:30},
  medkit:{name:"Medkit",icon:"🧰",w:1,price:60,heal:85}, plank:{name:"Plank",icon:"🟫",w:0.6,price:5},
  rope:{name:"Rope",icon:"🪢",w:0.3,price:8}, nail:{name:"Nails",icon:"📌",w:0.1,price:3},
  seed:{name:"Seeds",icon:"🌱",w:0.1,price:4}, fuel:{name:"Fuel can",icon:"⛽",w:2,price:35},
  bike_part:{name:"Bike part",icon:"⚙️",w:1.5,price:80}, battery:{name:"Battery",icon:"🔋",w:0.5,price:25},
  hatchet:{name:"Hatchet",icon:"🪓",w:1.2,price:40,dmg:14,tool:"chop"}, pickaxe:{name:"Pickaxe",icon:"⛏️",w:1.5,price:45,dmg:12,tool:"mine"},
  spear:{name:"Spear",icon:"🔱",w:1,price:55,dmg:20}, bat:{name:"Nail bat",icon:"🏏",w:1.2,price:70,dmg:26},
  machete:{name:"Machete",icon:"🗡️",w:0.9,price:120,dmg:38}, armor_cloth:{name:"Padded armour",icon:"🧥",w:2,price:70,armor:0.25},
  armor_scrap:{name:"Scrap armour",icon:"🛡️",w:4,price:160,armor:0.45}, backpack_big:{name:"Big backpack",icon:"🎒",w:1,price:90},
  warm_coat:{name:"Warm coat",icon:"🧣",w:1.5,price:80,warm:1}
};
var RECIPES = {
  plank:{out:"plank",n:2,cost:{wood:1},station:null},
  rope:{out:"rope",n:1,cost:{cloth:2},station:null},
  bandage:{out:"bandage",n:1,cost:{cloth:2},station:null},
  hatchet:{out:"hatchet",n:1,cost:{wood:3,stone:2,rope:1},station:"workbench"},
  pickaxe:{out:"pickaxe",n:1,cost:{wood:3,stone:3,rope:1},station:"workbench"},
  spear:{out:"spear",n:1,cost:{wood:4,scrap:1,rope:1},station:"workbench"},
  bat:{out:"bat",n:1,cost:{wood:3,nail:4},station:"workbench"},
  machete:{out:"machete",n:1,cost:{scrap:5,wood:2,cloth:1},station:"workbench2"},
  armor_cloth:{out:"armor_cloth",n:1,cost:{cloth:6,rope:2},station:"workbench"},
  armor_scrap:{out:"armor_scrap",n:1,cost:{scrap:8,cloth:4,rope:2},station:"workbench2"},
  backpack_big:{out:"backpack_big",n:1,cost:{cloth:8,rope:3},station:"workbench"},
  warm_coat:{out:"warm_coat",n:1,cost:{cloth:8,rope:2},station:"workbench"},
  meat_cooked:{out:"meat_cooked",n:1,cost:{meat_raw:1,wood:1},station:"campfire"},
  medkit:{out:"medkit",n:1,cost:{bandage:2,cloth:2},station:"workbench2"}
};
var BUILDINGS = {
  floor:{name:"Wood floor",icon:"🟫",cost:{plank:2},solid:false,hp:100},
  wall:{name:"Wood wall",icon:"🧱",cost:{plank:3,nail:2},solid:true,hp:220},
  door:{name:"Door",icon:"🚪",cost:{plank:4,nail:2},solid:false,hp:180},
  campfire:{name:"Campfire",icon:"🔥",cost:{stone:5,wood:3},solid:true,hp:80,station:"campfire"},
  workbench:{name:"Workbench",icon:"🛠️",cost:{plank:6,nail:4},solid:true,hp:150,station:"workbench"},
  workbench2:{name:"Forge bench",icon:"⚒️",cost:{plank:6,scrap:6,stone:6},solid:true,hp:220,station:"workbench2",needs:"workbench"},
  storage:{name:"Storage crate",icon:"📦",cost:{plank:5,nail:2},solid:true,hp:150,cap:120},
  garden:{name:"Garden plot",icon:"🌻",cost:{wood:4,seed:1},solid:false,hp:60},
  rain:{name:"Rain collector",icon:"🌧️",cost:{plank:4,scrap:2,rope:1},solid:true,hp:100},
  bed:{name:"Bed",icon:"🛏️",cost:{plank:4,cloth:4},solid:false,hp:80},
  spikes:{name:"Spike trap",icon:"⚔️",cost:{wood:5,nail:4},solid:false,hp:90,trap:18}
};
var ZONES = {
  home:{name:"Deadfall Homestead",icon:"🏡",energy:0,weather:"mild",danger:0,w:1600,h:1200,desc:"Your base plot. Build, craft, store, sleep."},
  forest:{name:"Pine Forest",icon:"🌲",energy:8,weather:"rain",danger:1,w:1800,h:1300,desc:"Wood, berries, deer, shamblers between the pines."},
  town:{name:"Hollow Creek Town",icon:"🏚️",energy:14,weather:"fog",danger:2,w:1900,h:1400,desc:"Houses, a shop, a clinic. Cans, cloth, nails — and runners."},
  farm:{name:"Marigold Farm",icon:"🚜",energy:12,weather:"sun",danger:1,w:1700,h:1250,desc:"Barn, fields, seeds, crops, fuel."},
  harbour:{name:"Greywater Harbour",icon:"⚓",energy:16,weather:"storm",danger:2,w:1850,h:1300,desc:"Docks, boats, fish, scrap, batteries."},
  bunker:{name:"Kestrel Bunker",icon:"🪖",energy:22,weather:"dark",danger:3,w:1700,h:1250,desc:"Military stores: medkits, bike parts, brutes."},
  snow:{name:"Whitepine Snowfield",icon:"❄️",energy:20,weather:"snow",danger:3,w:1800,h:1300,desc:"Freezing. Warm coat needed. Rich scrap under the ice."}
};
var ENEMIES = {
  shambler:{name:"Shambler",icon:"🧟",hp:45,dmg:8,speed:42,loot:{cloth:1}},
  runner:{name:"Runner",icon:"🏃",hp:35,dmg:10,speed:95,loot:{scrap:1}},
  spitter:{name:"Spitter",icon:"🤢",hp:55,dmg:13,speed:55,loot:{bandage:1}},
  brute:{name:"Brute",icon:"👹",hp:170,dmg:24,speed:48,loot:{scrap:3,medkit:1}},
  wolf:{name:"Feral wolf",icon:"🐺",hp:40,dmg:12,speed:110,loot:{meat_raw:2}}
};
var QUESTS = [
  {id:"q1",ch:1,name:"First Timber",desc:"Gather 10 wood",check:function(s){return s.stats.gathered.wood>=10;},reward:{coins:20,items:{bandage:1}}},
  {id:"q2",ch:1,name:"A Place to Work",desc:"Build a workbench",check:function(s){return hasBuilding(s,"workbench");},reward:{coins:30,items:{nail:6}}},
  {id:"q3",ch:1,name:"Walls Up",desc:"Build 6 walls",check:function(s){return countBuilding(s,"wall")>=6;},reward:{coins:40,items:{can_food:2}}},
  {id:"q4",ch:2,name:"Town Run",desc:"Loot 5 containers in town",check:function(s){return (s.stats.looted.town||0)>=5;},reward:{coins:60,items:{water:2}}},
  {id:"q5",ch:2,name:"First Blood",desc:"Kill 8 infected",check:function(s){return s.stats.kills>=8;},reward:{coins:70,items:{bandage:2}}},
  {id:"q6",ch:2,name:"Self Sufficient",desc:"Build garden + rain collector",check:function(s){return hasBuilding(s,"garden")&&hasBuilding(s,"rain");},reward:{coins:80,items:{seed:4}}},
  {id:"q7",ch:3,name:"Harbour Lights",desc:"Loot 4 containers at harbour",check:function(s){return (s.stats.looted.harbour||0)>=4;},reward:{coins:100,items:{battery:2}}},
  {id:"q8",ch:3,name:"Forge Ahead",desc:"Build forge bench",check:function(s){return hasBuilding(s,"workbench2");},reward:{coins:120,items:{scrap:6}}},
  {id:"q9",ch:3,name:"Bunker Dive",desc:"Loot 4 containers in bunker",check:function(s){return (s.stats.looted.bunker||0)>=4;},reward:{coins:180,items:{medkit:1}}},
  {id:"q10",ch:4,name:"Two Wheels",desc:"Collect 4 bike parts",check:function(s){return (s.inv.bike_part||0)+(s.storage.bike_part||0)>=4;},reward:{coins:250,items:{fuel:2}}},
  {id:"q11",ch:4,name:"Winter Proof",desc:"Survive to day 7",check:function(s){return s.day>=7;},reward:{coins:300,items:{medkit:2}}},
  {id:"q12",ch:4,name:"Homestead Legend",desc:"Kill 60 infected, day 10",check:function(s){return s.stats.kills>=60&&s.day>=10;},reward:{coins:600,items:{bike_part:1}}}
];
function hasBuilding(s,t){for(var k in s.buildings)if(s.buildings[k].type===t)return true;return false;}
function countBuilding(s,t){var n=0;for(var k in s.buildings)if(s.buildings[k].type===t)n++;return n;}

function newGame(seed){
  var s={v:2,seed:seed||12345,day:1,time:8*60,zone:"home",coins:40,
    player:{x:800,y:700,hp:100,hunger:85,thirst:85,energy:100},
    inv:{wood:4,berries:2,water:1,bandage:1},storage:{},cap:30,weapon:null,armor:null,coat:false,
    buildings:{},questsDone:{},stats:{kills:0,gathered:{},looted:{},crafted:0,built:0,deaths:0,raidsSurvived:0},
    garden:{},rainWater:0,lastRaidDay:0,traderDay:0,log:[]};
  s.buildings["10,8"]={type:"campfire",hp:80};
  return s;
}
function weight(s,inv){var w=0;for(var k in (inv||s.inv))w+=(ITEMS[k]?ITEMS[k].w:0.5)*(inv||s.inv)[k];return Math.round(w*10)/10;}
function addItem(s,item,n,inv){
  inv=inv||s.inv; n=n||1; if(!ITEMS[item])return {ok:false,reason:"unknown"};
  if(inv===s.inv && weight(s)+ITEMS[item].w*n>s.cap) return {ok:false,reason:"too-heavy",weight:weight(s),cap:s.cap};
  inv[item]=(inv[item]||0)+n; return {ok:true};
}
function removeItem(s,item,n,inv){inv=inv||s.inv;n=n||1;if((inv[item]||0)<n)return false;inv[item]-=n;if(inv[item]<=0)delete inv[item];return true;}
function hasCost(s,cost){for(var k in cost)if((s.inv[k]||0)+(s.storage[k]||0)<cost[k])return false;return true;}
function payCost(s,cost){if(!hasCost(s,cost))return false;for(var k in cost){var need=cost[k];var fromInv=Math.min(need,s.inv[k]||0);if(fromInv)removeItem(s,k,fromInv);need-=fromInv;if(need)removeItem(s,k,need,s.storage);}return true;}
function stationsAvailable(s){var st={};for(var k in s.buildings){var b=BUILDINGS[s.buildings[k].type];if(b&&b.station)st[b.station]=true;}return st;}
function canCraft(s,rid){var r=RECIPES[rid];if(!r)return {ok:false,reason:"unknown"};
  if(r.station&&!stationsAvailable(s)[r.station])return {ok:false,reason:"needs-"+r.station};
  if(!hasCost(s,r.cost))return {ok:false,reason:"missing-materials"};
  if(weight(s)+ITEMS[r.out].w*r.n>s.cap+2)return {ok:false,reason:"too-heavy"};
  return {ok:true};}
function craft(s,rid){var c=canCraft(s,rid);if(!c.ok)return c;var r=RECIPES[rid];payCost(s,r.cost);
  var a=addItem(s,r.out,r.n);if(!a.ok){addItem(s,r.out,r.n,s.storage);}
  s.stats.crafted++;return {ok:true,out:r.out,n:r.n};}
var PLOT={x:520,y:330,tile:48,cols:14,rows:11};
function tileKey(gx,gy){return gx+","+gy;}
function build(s,type,gx,gy){
  var b=BUILDINGS[type];if(!b)return {ok:false,reason:"unknown"};
  if(gx<0||gy<0||gx>=PLOT.cols||gy>=PLOT.rows)return {ok:false,reason:"outside-plot"};
  if(s.buildings[tileKey(gx,gy)])return {ok:false,reason:"occupied"};
  if(b.needs&&!hasBuilding(s,b.needs))return {ok:false,reason:"needs-"+b.needs};
  if(!hasCost(s,b.cost))return {ok:false,reason:"missing-materials"};
  payCost(s,b.cost);s.buildings[tileKey(gx,gy)]={type:type,hp:b.hp};s.stats.built++;
  if(type==="garden")s.garden[tileKey(gx,gy)]={growth:0};
  return {ok:true};
}
function demolish(s,gx,gy){var k=tileKey(gx,gy),b=s.buildings[k];if(!b)return {ok:false};
  var def=BUILDINGS[b.type],refund={};for(var item in def.cost){var back=Math.floor(def.cost[item]/2);if(back){addItem(s,item,back,s.storage);refund[item]=back;}}
  delete s.buildings[k];delete s.garden[k];return {ok:true,refund:refund};}
function isSolidAt(s,wx,wy){
  if(s.zone!=="home")return false;
  var gx=Math.floor((wx-PLOT.x)/PLOT.tile),gy=Math.floor((wy-PLOT.y)/PLOT.tile);
  var b=s.buildings[tileKey(gx,gy)];return !!(b&&BUILDINGS[b.type].solid);
}
function useItem(s,item){
  var def=ITEMS[item];if(!def||!(s.inv[item]>0))return {ok:false,reason:"none"};
  if(def.food){removeItem(s,item);s.player.hunger=clamp(s.player.hunger+def.food,0,100);return {ok:true,kind:"food"};}
  if(def.drink){removeItem(s,item);s.player.thirst=clamp(s.player.thirst+def.drink,0,100);return {ok:true,kind:"drink"};}
  if(def.heal){removeItem(s,item);s.player.hp=clamp(s.player.hp+def.heal,0,100);return {ok:true,kind:"heal"};}
  if(def.dmg){s.weapon=item;return {ok:true,kind:"weapon"};}
  if(def.armor){s.armor=item;return {ok:true,kind:"armor"};}
  if(item==="backpack_big"){removeItem(s,item);s.cap=55;return {ok:true,kind:"backpack",cap:s.cap};}
  if(item==="warm_coat"){s.coat=true;return {ok:true,kind:"coat"};}
  return {ok:false,reason:"not-usable"};
}
function weaponDmg(s){return s.weapon&&ITEMS[s.weapon]?ITEMS[s.weapon].dmg:6;}
function damagePlayer(s,raw){
  var red=s.armor&&ITEMS[s.armor]?ITEMS[s.armor].armor:0;
  var dealt=Math.max(1,Math.round(raw*(1-red)));s.player.hp-=dealt;
  var died=s.player.hp<=0;
  if(died){s.stats.deaths++;s.player.hp=55;s.player.hunger=Math.max(30,s.player.hunger-25);s.player.thirst=Math.max(30,s.player.thirst-25);s.zone="home";s.player.x=800;s.player.y=700;
    /* drop half carried resources, keep tools */
    for(var k in s.inv){if(!ITEMS[k].dmg&&!ITEMS[k].armor){var drop=Math.floor(s.inv[k]/2);if(drop)removeItem(s,k,drop);}}}
  return {dealt:dealt,died:died};
}
function attackEnemy(s,enemy,rng){
  rng=rng||Math.random;var dmg=Math.round(weaponDmg(s)*(0.85+rng()*0.4));
  enemy.hp-=dmg;var killed=enemy.hp<=0,loot=null;
  if(killed){s.stats.kills++;loot={};var table=ENEMIES[enemy.type].loot;
    for(var k in table){if(addItem(s,k,table[k]).ok)loot[k]=table[k];else{addItem(s,k,table[k],s.storage);loot[k]=table[k];}}}
  return {dmg:dmg,killed:killed,loot:loot};
}
function harvest(s,node){
  if(node.hp<=0)return {ok:false,reason:"depleted"};
  var toolOk=true;
  if(node.kind==="tree"&&!(s.inv.hatchet>0))toolOk=false;
  if(node.kind==="rock"&&!(s.inv.pickaxe>0))toolOk=false;
  node.hp-=toolOk?34:12;
  var item=node.item,n=node.hp<=0?node.yield:1;
  var a=addItem(s,item,n);if(!a.ok)return {ok:false,reason:a.reason,depleted:node.hp<=0};
  s.stats.gathered[item]=(s.stats.gathered[item]||0)+n;
  s.player.energy=clamp(s.player.energy-1.2,0,100);
  return {ok:true,item:item,n:n,depleted:node.hp<=0,slow:!toolOk};
}
function lootContainer(s,container){
  if(container.looted)return {ok:false,reason:"empty"};
  container.looted=true;var got={},left={};
  for(var k in container.items){var n=container.items[k];
    if(addItem(s,k,n).ok)got[k]=n;else left[k]=n;}
  container.items=left;if(Object.keys(left).length)container.looted=false;
  s.stats.looted[s.zone]=(s.stats.looted[s.zone]||0)+1;
  return {ok:true,got:got,left:left};
}
function travel(s,zone){
  var z=ZONES[zone];if(!z)return {ok:false,reason:"unknown"};
  if(zone===s.zone)return {ok:false,reason:"already-there"};
  var cost=zone==="home"?Math.ceil(ZONES[s.zone].energy/2):z.energy;
  if(s.inv.bike_part>=4)cost=Math.ceil(cost/2);
  if(s.player.energy<cost)return {ok:false,reason:"too-tired",cost:cost};
  s.player.energy-=cost;s.time+=45;s.zone=zone;s.player.x=z.w/2;s.player.y=z.h-140;
  if(s.time>=1440){s.time-=1440;s.day++;}
  return {ok:true,cost:cost,zone:zone};
}
function needsTick(s,minutes){
  var m=minutes/60;s.time+=minutes;
  s.player.hunger=clamp(s.player.hunger-2.6*m,0,100);
  s.player.thirst=clamp(s.player.thirst-3.8*m,0,100);
  s.player.energy=clamp(s.player.energy-1.5*m,0,100);
  var cold=s.zone==="snow"&&!s.coat;
  if(cold)s.player.hp-=4*m;
  if(s.player.hunger<=0)s.player.hp-=3*m;
  if(s.player.thirst<=0)s.player.hp-=5*m;
  if(s.player.hunger>60&&s.player.thirst>60&&s.player.hp<100)s.player.hp=clamp(s.player.hp+1.2*m,0,100);
  var newDay=false;
  while(s.time>=1440){s.time-=1440;s.day++;newDay=true;onNewDay(s);}
  if(s.player.hp<=0)damagePlayer(s,9999);
  return {newDay:newDay,cold:cold};
}
function onNewDay(s){
  for(var k in s.garden){s.garden[k].growth=Math.min(100,s.garden[k].growth+34);}
  if(hasBuilding(s,"rain"))s.rainWater=Math.min(6,s.rainWater+2);
}
function harvestGarden(s,gx,gy){var g=s.garden[tileKey(gx,gy)];if(!g||g.growth<100)return {ok:false,reason:"not-ready"};
  g.growth=0;addItem(s,"crop",3);addItem(s,"seed",1);s.stats.gathered.crop=(s.stats.gathered.crop||0)+3;return {ok:true};}
function collectRain(s){if(s.rainWater<=0)return {ok:false};var n=Math.floor(s.rainWater);
  if(!addItem(s,"water",n).ok)return {ok:false,reason:"too-heavy"};s.rainWater-=n;return {ok:true,n:n};}
function sleep(s){
  if(!hasBuilding(s,"bed"))return {ok:false,reason:"needs-bed"};
  s.day++;s.time=7*60;s.player.energy=100;s.player.hunger=clamp(s.player.hunger-18,0,100);
  s.player.thirst=clamp(s.player.thirst-22,0,100);s.player.hp=clamp(s.player.hp+25,0,100);onNewDay(s);
  var raid=null;
  if(s.day>=3&&s.day-s.lastRaidDay>=2){raid=makeRaid(s);s.lastRaidDay=s.day;}
  return {ok:true,day:s.day,raid:raid};
}
function makeRaid(s){var n=Math.min(3+s.day,10);var types=[];
  for(var i=0;i<n;i++)types.push(i%5===4?"runner":(s.day>=6&&i===n-1?"brute":"shambler"));
  return {count:n,types:types,day:s.day};}
function trade(s,item,n,buy){
  var def=ITEMS[item];if(!def)return {ok:false};
  if(buy){var cost=Math.ceil(def.price*1.6)*n;if(s.coins<cost)return {ok:false,reason:"no-coins"};
    if(!addItem(s,item,n).ok)return {ok:false,reason:"too-heavy"};s.coins-=cost;return {ok:true,cost:cost};}
  if((s.inv[item]||0)<n)return {ok:false,reason:"none"};
  removeItem(s,item,n);var gain=def.price*n;s.coins+=gain;return {ok:true,gain:gain};
}
function claimQuests(s){var done=[];
  QUESTS.forEach(function(q){if(!s.questsDone[q.id]&&q.check(s)){s.questsDone[q.id]=true;s.coins+=q.reward.coins;
    for(var k in q.reward.items)addItem(s,k,q.reward.items[k],s.storage);
    done.push(q);}});
  return done;}
function serialize(s){return JSON.stringify(s);}
function deserialize(raw){
  var s=typeof raw==="string"?JSON.parse(raw):raw;
  if(!s||typeof s!=="object")throw new Error("bad-save");
  if(s.v===1){ /* migrate v1: {coins,inv,day} */
    var n=newGame(s.seed);n.coins=s.coins||40;n.inv=s.inv||n.inv;n.day=s.day||1;return n;}
  var base=newGame(s.seed);
  for(var k in base)if(s[k]===undefined)s[k]=base[k];
  if(!ZONES[s.zone])s.zone="home";
  return s;
}
/* Zone content generation (deterministic per day+zone) */
function zoneContent(zone,day,seed){
  var rng=mulberry32((seed||12345)+day*7919+zone.length*131+zone.charCodeAt(0)*17);
  var z=ZONES[zone],nodes=[],enemies=[],containers=[],props=[];
  function pos(m){return {x:120+rng()*(z.w-240),y:120+rng()*(z.h-240)};}
  function node(kind,item,yieldN,count){for(var i=0;i<count;i++){var p=pos();nodes.push({kind:kind,item:item,yield:yieldN,hp:100,x:p.x,y:p.y});}}
  function enemy(type,count){for(var i=0;i<count;i++){var p=pos();enemies.push({type:type,hp:ENEMIES[type].hp,x:p.x,y:p.y});}}
  function box(label,items,count){for(var i=0;i<count;i++){var p=pos();var it={};for(var k in items)it[k]=items[k];
    containers.push({label:label,items:it,looted:false,x:p.x,y:p.y});}}
  function prop(kind,count){for(var i=0;i<count;i++){var p=pos();props.push({kind:kind,x:p.x,y:p.y,s:rng()});}}
  if(zone==="forest"){node("tree","wood",5,26);node("rock","stone",4,8);node("bush","berries",3,10);enemy("shambler",5);enemy("wolf",3);box("Hunter cache",{bandage:1,can_food:1},3);prop("pine",40);}
  if(zone==="town"){node("car","scrap",4,10);node("tree","wood",4,6);enemy("shambler",7);enemy("runner",4);enemy("spitter",2);
    box("House kitchen",{can_food:2,water:1,cloth:2},5);box("Clinic",{bandage:2,medkit:1},2);box("Hardware shop",{nail:8,scrap:2,rope:1},3);prop("house",14);prop("shop",3);}
  if(zone==="farm"){node("tree","wood",4,8);node("cropfield","crop",3,8);enemy("shambler",5);enemy("wolf",2);
    box("Barn",{seed:4,fuel:1,rope:2},3);box("Farmhouse",{can_food:2,cloth:3},3);prop("barn",2);prop("fence",16);prop("hay",10);}
  if(zone==="harbour"){node("crate","scrap",4,10);node("dock","fish",3,8);enemy("shambler",6);enemy("runner",3);enemy("spitter",2);
    box("Boat cabin",{battery:1,can_food:2},4);box("Warehouse",{scrap:4,fuel:1,bike_part:1},3);prop("boat",8);prop("container",10);}
  if(zone==="bunker"){node("crate","scrap",5,8);enemy("shambler",6);enemy("runner",4);enemy("brute",2);
    box("Armoury",{machete:1,armor_scrap:1},1);box("Med bay",{medkit:2,bandage:3},2);box("Motor pool",{bike_part:2,fuel:2,battery:2},2);prop("bunkerwall",12);prop("truck",4);}
  if(zone==="snow"){node("tree","wood",5,18);node("ice","scrap",5,8);enemy("wolf",5);enemy("shambler",4);enemy("brute",1);
    box("Frozen camp",{warm_coat:1,can_food:3,medkit:1},2);box("Wreck",{scrap:5,bike_part:1},2);prop("pine",30);prop("rock",10);}
  if(zone==="home"){node("tree","wood",4,8);node("rock","stone",3,5);node("bush","berries",2,5);prop("pine",16);}
  return {nodes:nodes,enemies:enemies,containers:containers,props:props};
}
var api={MARKER:MARKER,ITEMS:ITEMS,RECIPES:RECIPES,BUILDINGS:BUILDINGS,ZONES:ZONES,ENEMIES:ENEMIES,QUESTS:QUESTS,PLOT:PLOT,
  newGame:newGame,weight:weight,addItem:addItem,removeItem:removeItem,hasCost:hasCost,payCost:payCost,
  canCraft:canCraft,craft:craft,build:build,demolish:demolish,isSolidAt:isSolidAt,useItem:useItem,
  weaponDmg:weaponDmg,damagePlayer:damagePlayer,attackEnemy:attackEnemy,harvest:harvest,lootContainer:lootContainer,
  travel:travel,needsTick:needsTick,sleep:sleep,makeRaid:makeRaid,trade:trade,claimQuests:claimQuests,
  harvestGarden:harvestGarden,collectRain:collectRain,serialize:serialize,deserialize:deserialize,
  zoneContent:zoneContent,hasBuilding:hasBuilding,countBuilding:countBuilding,stationsAvailable:stationsAvailable,mulberry32:mulberry32};
if(typeof module!=="undefined"&&module.exports)module.exports=api;
global.DeadfallEngine=api;
})(typeof window!=="undefined"?window:globalThis);
