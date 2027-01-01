/* Moondeep Delve engine — marker: moondeep-delve-1
   Procedural dungeon crawler core. Browser global + Node export. No deps. */
(function (global) {
  "use strict";
  var MARKER = "moondeep-delve-1";
  function hashSeed(s){s=String(s);var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
  function RNG(seed){this.s=hashSeed(seed)||1;}
  RNG.prototype.next=function(){var t=this.s+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
  RNG.prototype.int=function(a,b){return a+Math.floor(this.next()*(b-a+1));};
  RNG.prototype.pick=function(arr){return arr[Math.floor(this.next()*arr.length)];};
  RNG.prototype.chance=function(p){return this.next()<p;};
  function clamp(v,a,b){return v<a?a:v>b?b:v;}

  var BIOMES=[
    {id:"crypt",name:"Moonlit Crypt",floor:"#2a2f45",floor2:"#232840",wall:"#141830",accent:"#c9b458",glow:"#8fb7ff",
     enemies:[["Skeleton","💀"],["Crypt Bat","🦇"],["Grave Wraith","👻"],["Bone Archer","🏹"]],boss:["The Pale Warden","👑💀"]},
    {id:"fungal",name:"Fungal Hollow",floor:"#23382c",floor2:"#1d2f24",wall:"#101f16",accent:"#7fe0a8",glow:"#a8ffc9",
     enemies:[["Sporecap","🍄"],["Mire Slime","🟢"],["Thornback","🦔"],["Glow Moth","🦋"]],boss:["Mother Mycelia","🍄👑"]},
    {id:"ember",name:"Ember Vault",floor:"#3d2620",floor2:"#33201b",wall:"#1e100c",accent:"#ff9a3c",glow:"#ffc46b",
     enemies:[["Ember Imp","🔥"],["Magma Hound","🐺"],["Cinder Golem","🗿"],["Ash Witch","🧙"]],boss:["Vulkar, Vault Tyrant","🌋"]},
    {id:"drowned",name:"Drowned Reliquary",floor:"#1e3442",floor2:"#192b38",wall:"#0c1a24",accent:"#5fd4e0",glow:"#9be8ff",
     enemies:[["Drowned Acolyte","🧟"],["Reef Serpent","🐍"],["Lantern Eel","🐠"],["Tide Revenant","🌊"]],boss:["Abbess of the Deep","🐙"]},
    {id:"abyss",name:"Starfall Abyss",floor:"#2e2140",floor2:"#261b36",wall:"#150e24",accent:"#c99aff",glow:"#e3c2ff",
     enemies:[["Void Stalker","🦂"],["Star Wraith","✨"],["Abyss Knight","♞"],["Meteor Horror","☄️"]],boss:["The Moondeep Heart","🌙🫀"]}
  ];
  function biomeForFloor(f){return BIOMES[Math.floor((f-1)/3)%BIOMES.length];}
  function isBossFloor(f){return f%3===0;}

  var W=52,H=36;
  function generateFloor(seed,floor){
    var rng=new RNG(seed+":floor:"+floor), biome=biomeForFloor(floor);
    var grid=[],x,y,i;
    for(y=0;y<H;y++){grid.push([]);for(x=0;x<W;x++)grid[y].push(0);}
    var rooms=[],tries=0;
    while(rooms.length<11&&tries<300){tries++;
      var rw=rng.int(5,10),rh=rng.int(4,8),rx=rng.int(1,W-rw-2),ry=rng.int(1,H-rh-2);
      var ok=true;
      for(i=0;i<rooms.length;i++){var r=rooms[i];
        if(rx<r.x+r.w+1&&rx+rw+1>r.x&&ry<r.y+r.h+1&&ry+rh+1>r.y){ok=false;break;}}
      if(!ok)continue;
      rooms.push({x:rx,y:ry,w:rw,h:rh,cx:rx+Math.floor(rw/2),cy:ry+Math.floor(rh/2)});
    }
    rooms.forEach(function(r){for(var yy=r.y;yy<r.y+r.h;yy++)for(var xx=r.x;xx<r.x+r.w;xx++)grid[yy][xx]=1;});
    function corridor(a,b){
      var cx=a.cx,cy=a.cy;
      while(cx!==b.cx){grid[cy][cx]=1;cx+=Math.sign(b.cx-cx);}
      while(cy!==b.cy){grid[cy][cx]=1;cy+=Math.sign(b.cy-cy);}
      grid[cy][cx]=1;
    }
    // chain rooms in x order + extra loops: guarantees connectivity
    var sorted=rooms.slice().sort(function(a,b){return a.cx-b.cx;});
    for(i=1;i<sorted.length;i++)corridor(sorted[i-1],sorted[i]);
    for(i=0;i<3;i++)corridor(rng.pick(rooms),rng.pick(rooms));
    var start=sorted[0];
    var far=rooms[0],best=-1;
    rooms.forEach(function(r){var d=Math.abs(r.cx-start.cx)+Math.abs(r.cy-start.cy);if(d>best){best=d;far=r;}});
    function freeTile(room){
      for(var t=0;t<60;t++){var tx=rng.int(room.x,room.x+room.w-1),ty=rng.int(room.y,room.y+room.h-1);
        if(grid[ty][tx]===1&&!(tx===start.cx&&ty===start.cy))return{x:tx,y:ty};}
      return{x:room.cx,y:room.cy};
    }
    var stairs={x:far.cx,y:far.cy};
    var enemies=[],n=6+floor*2;
    for(i=0;i<n;i++){var room=rng.pick(rooms.slice(1).length?rooms.slice(1):rooms);
      var p=freeTile(room),kind=rng.pick(biome.enemies);
      var hp=Math.round((14+floor*7)*rng.int(80,130)/100);
      enemies.push({id:"e"+floor+"-"+i,name:kind[0],icon:kind[1],x:p.x,y:p.y,hp:hp,maxHp:hp,
        dmg:3+floor*2,def:Math.floor(floor/2),xp:8+floor*6,speed:rng.int(70,110)/100,boss:false,aggro:false});}
    var boss=null;
    if(isBossFloor(floor)){
      var bhp=90+floor*45;
      boss={id:"boss"+floor,name:biome.boss[0],icon:biome.boss[1],x:far.cx,y:Math.max(far.y,far.cy-1),
        hp:bhp,maxHp:bhp,dmg:8+floor*3,def:2+Math.floor(floor/2),xp:120+floor*40,speed:0.85,boss:true,aggro:false};
      enemies.push(boss);
    }
    var chests=[],traps=[];
    for(i=0;i<rng.int(2,4);i++){var cp=freeTile(rng.pick(rooms));chests.push({x:cp.x,y:cp.y,opened:false,loot:generateLoot(rng,floor,"chest")});}
    for(i=0;i<rng.int(2,5);i++){var tp=freeTile(rng.pick(rooms));traps.push({x:tp.x,y:tp.y,sprung:false,dmg:4+floor*2});}
    var merchant=(floor%2===1)?(function(){var mp=freeTile(rooms[1]||rooms[0]);
      return{x:mp.x,y:mp.y,stock:[generateLoot(rng,floor,"merchant"),generateLoot(rng,floor,"merchant"),
        {kind:"potion",name:"Greater Healing Draught",icon:"🧪",rarity:"rare",heal:60+floor*10,value:40+floor*8,id:"mp"+floor}]};})():null;
    var shrineP=freeTile(rng.pick(rooms));
    return{seed:seed,floor:floor,biome:biome.id,w:W,h:H,grid:grid,rooms:rooms,
      start:{x:start.cx,y:start.cy},stairs:stairs,enemies:enemies,chests:chests,traps:traps,
      merchant:merchant,shrine:{x:shrineP.x,y:shrineP.y,used:false},bossFloor:isBossFloor(floor)};
  }
  function reachable(map,from,to){
    if(map.grid[to.y][to.x]!==1)return false;
    var seen={},q=[from];seen[from.x+","+from.y]=1;
    while(q.length){var c=q.shift();if(c.x===to.x&&c.y===to.y)return true;
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(d){var nx=c.x+d[0],ny=c.y+d[1];
        if(nx>=0&&ny>=0&&nx<map.w&&ny<map.h&&map.grid[ny][nx]===1&&!seen[nx+","+ny]){seen[nx+","+ny]=1;q.push({x:nx,y:ny});}});}
    return false;
  }

  var RARITIES=[["common",1,"#cfd6e4",55],["rare",1.7,"#5fb2ff",28],["epic",2.8,"#c99aff",12],["legendary",4.5,"#ffb84d",5]];
  function rollRarity(rng){var r=rng.int(1,100),acc=0;
    for(var i=0;i<RARITIES.length;i++){acc+=RARITIES[i][3];if(r<=acc)return RARITIES[i];}return RARITIES[0];}
  var WEAPONS=[["Moonblade","🗡️"],["Delver's Axe","🪓"],["Starfall Bow","🏹"],["Runed Mace","🔨"],["Void Dagger","🔪"],["Lantern Staff","🪄"]];
  var ARMORS=[["Cryptmail","🛡️"],["Fungal Leathers","🧥"],["Ember Plate","🥋"],["Tideweave Robe","👘"],["Abyss Shroud","🧣"]];
  var RINGS=[["Ring of Embers","💍"],["Moonstone Band","🌙"],["Serpent Coil","🐍"],["Star Signet","⭐"]];
  var uid=0;
  function generateLoot(rng,floor,source){
    rng=rng||new RNG("loot"+(++uid));
    var roll=rng.next();
    if(source==="chest"&&roll<0.3)return{kind:"gold",name:"Gold Hoard",icon:"🪙",rarity:"common",
      amount:rng.int(15,40)+floor*12,value:0,id:"g"+hashSeed(rng.s+":"+uid++)};
    var rar=rollRarity(rng),base=4+floor*3;
    if(roll<0.45){var w=rng.pick(WEAPONS);
      return{kind:"weapon",name:w[0],icon:w[1],rarity:rar[0],atk:Math.round(base*rar[1]*rng.int(85,120)/100),
        value:Math.round(base*rar[1]*6),id:"i"+hashSeed(rng.s+":"+uid++)};}
    if(roll<0.7){var a=rng.pick(ARMORS);
      return{kind:"armor",name:a[0],icon:a[1],rarity:rar[0],def:Math.max(1,Math.round(base*0.55*rar[1])),
        value:Math.round(base*rar[1]*5),id:"i"+hashSeed(rng.s+":"+uid++)};}
    if(roll<0.85){var r2=rng.pick(RINGS);
      return{kind:"ring",name:r2[0],icon:r2[1],rarity:rar[0],atk:Math.round(base*0.35*rar[1]),
        def:Math.round(base*0.25*rar[1]),value:Math.round(base*rar[1]*7),id:"i"+hashSeed(rng.s+":"+uid++)};}
    return{kind:"potion",name:rar[0]==="common"?"Healing Draught":"Greater Healing Draught",icon:"🧪",
      rarity:rar[0],heal:Math.round((30+floor*8)*rar[1]),value:Math.round(18*rar[1])+floor*3,
      id:"i"+hashSeed(rng.s+":"+uid++)};
  }

  var SKILLS=[
    {id:"whirlwind",name:"Whirlwind",icon:"🌀",desc:"Hit all adjacent enemies for 150% weapon damage.",cd:6},
    {id:"frostnova",name:"Frost Nova",icon:"❄️",desc:"Freeze and damage enemies within 3 tiles.",cd:10},
    {id:"dash",name:"Shadow Dash",icon:"💨",desc:"Dash forward, brief invulnerability.",cd:5},
    {id:"mend",name:"Moon Mend",icon:"🌙",desc:"Heal 35% of max health.",cd:14}
  ];
  var QUESTS=[
    {id:"q-kills",name:"Thin the Dark",desc:"Defeat 15 creatures",goal:15,metric:"kills",reward:80},
    {id:"q-floor",name:"Deeper Still",desc:"Reach floor 4",goal:4,metric:"floor",reward:120},
    {id:"q-boss",name:"Warden's End",desc:"Defeat a biome boss",goal:1,metric:"bosses",reward:200},
    {id:"q-relic",name:"Relic Hunter",desc:"Open 5 chests",goal:5,metric:"chests",reward:100},
    {id:"q-deep",name:"Heart of the Moondeep",desc:"Reach floor 10",goal:10,metric:"floor",reward:400}
  ];

  function createGame(seed,opts){
    opts=opts||{};
    var s={v:1,marker:MARKER,seed:seed||("delve-"+Date.now()),floor:1,
      permadeath:!!opts.permadeath,heroName:opts.heroName||"Delver",
      player:{x:0,y:0,hp:60,maxHp:60,level:1,xp:0,atk:6,def:1,gold:30,potions:3,
        equip:{weapon:null,armor:null,ring:null},skills:["whirlwind"],skillCd:{}},
      inventory:[],stats:{kills:0,bosses:0,chests:0,deaths:0,goldIn:30,goldOut:0,itemsIn:0,itemsOut:0},
      quests:{},questClaimed:{},story:0,map:null,log:[],over:false,won:false,created:Date.now()};
    s.map=generateFloor(s.seed,1);
    s.player.x=s.map.start.x;s.player.y=s.map.start.y;
    return s;
  }
  function playerStats(s){
    var p=s.player,atk=p.atk+ (p.level-1)*2,def=p.def+(p.level-1);
    ["weapon","armor","ring"].forEach(function(k){var it=p.equip[k];
      if(it){atk+=it.atk||0;def+=it.def||0;}});
    return{atk:atk,def:def,maxHp:p.maxHp+(p.level-1)*10};
  }
  function gainGold(s,n,why){s.player.gold+=n;if(n>0)s.stats.goldIn+=n;else s.stats.goldOut+=-n;
    s.log.push((n>=0?"+":"")+n+" gold"+(why?" ("+why+")":""));return s.player.gold;}
  function addItem(s,item){
    if(item.kind==="gold"){gainGold(s,item.amount,"hoard");return{ok:true,gold:item.amount};}
    if(item.kind==="potion"){s.player.potions++;s.stats.itemsIn++;return{ok:true,potion:true};}
    s.inventory.push(item);s.stats.itemsIn++;return{ok:true};}
  function equipItem(s,id){
    var i=s.inventory.findIndex(function(it){return it.id===id;});
    if(i<0)return{ok:false,reason:"not-owned"};
    var item=s.inventory.splice(i,1)[0],slot=item.kind;
    if(!s.player.equip.hasOwnProperty(slot)){s.inventory.push(item);return{ok:false,reason:"not-equippable"};}
    var old=s.player.equip[slot];s.player.equip[slot]=item;
    if(old)s.inventory.push(old);
    return{ok:true,equipped:item,replaced:old};}
  function sellItem(s,id){
    var i=s.inventory.findIndex(function(it){return it.id===id;});
    if(i<0)return{ok:false,reason:"not-owned"};
    var item=s.inventory.splice(i,1)[0],price=Math.max(1,Math.floor(item.value*0.5));
    s.stats.itemsOut++;gainGold(s,price,"sold "+item.name);
    return{ok:true,price:price};}
  function buyItem(s,item){
    var price=item.value;
    if(s.player.gold<price)return{ok:false,reason:"insufficient-gold"};
    gainGold(s,-price,"bought "+item.name);addItem(s,item);
    return{ok:true,price:price};}
  function gainXp(s,n){
    var p=s.player;p.xp+=n;var ups=[];
    while(p.xp>=p.level*60){p.xp-=p.level*60;p.level++;
      var st=playerStats(s);p.hp=Math.min(st.maxHp,p.hp+Math.round(st.maxHp*0.4));
      var next=SKILLS.find(function(sk){return p.skills.indexOf(sk.id)<0;});
      if(next&&p.level%2===0){p.skills.push(next.id);ups.push("Learned "+next.name);}
      ups.push("Level "+p.level+"!");}
    return ups;}
  function attackDamage(atk,def,rng){
    var crit=rng.chance(0.15);
    var dmg=Math.max(1,Math.round(atk*rng.int(85,120)/100)-Math.floor(def/2));
    if(crit)dmg=Math.round(dmg*1.8);
    return{dmg:dmg,crit:crit};}
  function strikeEnemy(s,enemy,rng,multiplier){
    var st=playerStats(s),r=attackDamage(Math.round(st.atk*(multiplier||1)),enemy.def,rng);
    enemy.hp-=r.dmg;var res={dmg:r.dmg,crit:r.crit,killed:false,loot:null,levels:[]};
    if(enemy.hp<=0&&!enemy.dead){enemy.dead=true;res.killed=true;
      s.stats.kills++;if(enemy.boss)s.stats.bosses++;
      res.levels=gainXp(s,enemy.xp);
      var gold=rng.int(3,10)+s.floor*3+(enemy.boss?80+s.floor*20:0);
      gainGold(s,gold,enemy.name);res.gold=gold;
      if(enemy.boss||rng.chance(0.22)){res.loot=generateLoot(rng,s.floor,enemy.boss?"boss":"drop");
        addItem(s,res.loot);}
      checkQuests(s);}
    return res;}
  function enemyStrike(s,enemy,rng){
    var st=playerStats(s),r=attackDamage(enemy.dmg,st.def,rng);
    s.player.hp-=r.dmg;return{dmg:r.dmg,crit:r.crit,dead:s.player.hp<=0};}
  function usePotion(s){
    if(s.player.potions<=0)return{ok:false,reason:"no-potions"};
    var st=playerStats(s);
    if(s.player.hp>=st.maxHp)return{ok:false,reason:"full-health"};
    s.player.potions--;var heal=Math.min(st.maxHp-s.player.hp,Math.round(st.maxHp*0.45));
    s.player.hp+=heal;return{ok:true,heal:heal};}
  function checkQuests(s){
    var done=[];
    QUESTS.forEach(function(q){
      if(s.questClaimed[q.id])return;
      var val=q.metric==="floor"?s.floor:s.stats[q.metric]||0;
      if(val>=q.goal){s.questClaimed[q.id]=true;gainGold(s,q.reward,"quest: "+q.name);done.push(q);}});
    return done;}
  function descend(s){
    s.floor++;s.map=generateFloor(s.seed,s.floor);
    s.player.x=s.map.start.x;s.player.y=s.map.start.y;
    s.story=Math.max(s.story,Math.floor((s.floor-1)/3));
    checkQuests(s);
    return s.map;}
  function die(s){
    s.stats.deaths++;
    if(s.permadeath){s.over=true;return{permadeath:true};}
    // permadeath-lite: lose 30% gold + one random inventory item, wake on floor 1
    var lost=Math.floor(s.player.gold*0.3);gainGold(s,-lost,"death toll");
    var lostItem=null;
    if(s.inventory.length){lostItem=s.inventory.splice(Math.floor(Math.random()*s.inventory.length),1)[0];
      s.stats.itemsOut++;}
    s.floor=1;s.map=generateFloor(s.seed,1);
    s.player.x=s.map.start.x;s.player.y=s.map.start.y;
    s.player.hp=playerStats(s).maxHp;
    return{permadeath:false,goldLost:lost,itemLost:lostItem};}
  function serialize(s){
    return JSON.stringify(s);}
  function deserialize(raw){
    try{var s=typeof raw==="string"?JSON.parse(raw):raw;
      if(!s||s.v!==1||!s.player||!s.map||!s.map.grid)return null;
      return s;}catch(e){return null;}}
  function conservation(s){
    // gold: current == in - out ; items: held+equipped+potions tracked loosely
    return{goldOk:s.player.gold===s.stats.goldIn-s.stats.goldOut,
      gold:s.player.gold,goldIn:s.stats.goldIn,goldOut:s.stats.goldOut};}

  var api={MARKER:MARKER,RNG:RNG,BIOMES:BIOMES,SKILLS:SKILLS,QUESTS:QUESTS,RARITIES:RARITIES,
    biomeForFloor:biomeForFloor,isBossFloor:isBossFloor,generateFloor:generateFloor,reachable:reachable,
    generateLoot:generateLoot,createGame:createGame,playerStats:playerStats,gainGold:gainGold,
    addItem:addItem,equipItem:equipItem,sellItem:sellItem,buyItem:buyItem,gainXp:gainXp,
    attackDamage:attackDamage,strikeEnemy:strikeEnemy,enemyStrike:enemyStrike,usePotion:usePotion,
    checkQuests:checkQuests,descend:descend,die:die,serialize:serialize,deserialize:deserialize,
    conservation:conservation,clamp:clamp};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  global.MoondeepEngine=api;
})(typeof window!=="undefined"?window:globalThis);
