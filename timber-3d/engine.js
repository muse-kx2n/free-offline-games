/* Timber 3D Lab — pure logic (node-testable). Marker timber-3d-1 */
(function (root) {
  'use strict';
  function mulberry(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
  var WORLD=120, CHOP_R=3.2, SELL_R=6, COW_R=3.4, PACK_CAP=20, LOG_PRICE=6, MILK_PRICE=14;
  function createWorld(seed){
    var rnd=mulberry(seed||20270101), trees=[], cows=[], i, x, z;
    for(i=0;i<430;i++){ x=(rnd()*2-1)*(WORLD/2-4); z=(rnd()*2-1)*(WORLD/2-4);
      if(Math.hypot(x,z)<10.5) continue; // base clearing
      if(Math.hypot(x-26,z-22)<9) continue; // pond
      trees.push({id:i,x:x,z:z,scale:0.8+rnd()*0.7,hp:3,state:'up',fall:0,regrow:0,rot:rnd()*6.28}); }
    for(i=0;i<6;i++) cows.push({id:i,x:-16+rnd()*14,z:12+rnd()*12,dir:rnd()*6.28,milk:1,graze:rnd()*4});
    var workers=[]; for(i=0;i<3;i++) workers.push({id:i,x:3+i*2,z:4,dir:0,state:'toTree',target:-1,carry:0,t:0});
    return {seed:seed||20270101,trees:trees,cows:cows,workers:workers,
      truck:{x:9,z:9,dir:0,state:'parked',load:0,t:0},sawmill:{planks:0},
      player:{x:0,z:6,dir:0,pack:0,coins:50,milk:0,chopped:0,sold:0},
      time:0, quest:0};
  }
  var QUESTS=[{text:'Auto-chop 5 trees (walk near)',goal:function(s){return s.player.chopped>=5}},
    {text:'Sell logs at the base cabin',goal:function(s){return s.player.sold>=10}},
    {text:'Collect milk from a cow',goal:function(s){return s.player.milk>=1}},
    {text:'Reach 300 coins',goal:function(s){return s.player.coins>=300}}];
  function nearest(list,x,z,r,filter){var best=null,bd=r;for(var i=0;i<list.length;i++){var o=list[i];if(filter&&!filter(o))continue;var d=Math.hypot(o.x-x,o.z-z);if(d<bd){bd=d;best=o}}return best}
  /* step(state, input{dx,dz}, dt) -> events[] ; proximity auto-interact, no buttons */
  function step(s,input,dt){
    var ev=[],p=s.player; s.time+=dt;
    var mag=Math.hypot(input.dx||0,input.dz||0);
    if(mag>0.01){ var sp=7.5*(1-p.pack/(PACK_CAP*4)); // backpack weight slows you: real feeling
      p.x=Math.max(-WORLD/2+2,Math.min(WORLD/2-2,p.x+input.dx/mag*sp*dt));
      p.z=Math.max(-WORLD/2+2,Math.min(WORLD/2-2,p.z+input.dz/mag*sp*dt));
      p.dir=Math.atan2(input.dx,input.dz); }
    // auto-chop nearest tree in reach
    var t=nearest(s.trees,p.x,p.z,CHOP_R,function(o){return o.state==='up'});
    if(t && p.pack<PACK_CAP){ t.chopT=(t.chopT||0)+dt;
      if(t.chopT>0.45){ t.chopT=0; t.hp--; ev.push({type:'chop',tree:t.id,x:t.x,z:t.z});
        if(t.hp<=0){ t.state='falling'; t.fall=0; var logs=Math.min(PACK_CAP-p.pack,3); p.pack+=logs; p.chopped++;
          ev.push({type:'felled',tree:t.id,logs:logs,x:t.x,z:t.z}); } } }
    s.trees.forEach(function(o){ if(o.state==='falling'){o.fall+=dt*1.4; if(o.fall>=1){o.state='stump';o.regrow=45}}
      else if(o.state==='stump'){o.regrow-=dt; if(o.regrow<=0){o.state='up';o.hp=3;o.fall=0;ev.push({type:'regrow',tree:o.id})}} });
    // cows wander/graze, auto milk when near
    s.cows.forEach(function(c){ c.graze-=dt; if(c.graze<0){c.graze=2+Math.random()*4;c.dir=Math.random()*6.28}
      if(c.graze>1.2){c.x+=Math.sin(c.dir)*0.7*dt;c.z+=Math.cos(c.dir)*0.7*dt;
        c.x=Math.max(-30,Math.min(-2,c.x)); c.z=Math.max(6,Math.min(30,c.z));}
      if(c.milk<1)c.milk=Math.min(1,c.milk+dt/25); });
    var cow=nearest(s.cows,p.x,p.z,COW_R,function(c){return c.milk>=1});
    if(cow){cow.milk=0;p.milk++;ev.push({type:'milk',cow:cow.id,x:cow.x,z:cow.z})}
    // auto-sell at base
    if(Math.hypot(p.x,p.z)<SELL_R && (p.pack>0||p.milk>0)){
      var gain=p.pack*LOG_PRICE+p.milk*MILK_PRICE; p.sold+=p.pack; p.coins+=gain;
      ev.push({type:'sell',gain:gain,logs:p.pack,milk:p.milk}); p.pack=0; p.milk=0; }
    // workers: real state loop tree -> chop -> haul -> base (auto-interact)
    (s.workers||[]).forEach(function(w){ w.t+=dt;
      if(w.state==='toTree'){ var wt=nearest(s.trees,w.x,w.z,999,function(o){return o.state==='up'});
        if(wt){w.target=wt.id; var d=Math.hypot(wt.x-w.x,wt.z-w.z);
          if(d<2.6){w.state='chop';w.t=0}else{w.dir=Math.atan2(wt.x-w.x,wt.z-w.z);
            w.x+=Math.sin(w.dir)*4.6*dt; w.z+=Math.cos(w.dir)*4.6*dt;}} }
      else if(w.state==='chop'){ var ct=s.trees[w.target];
        if(!ct||ct.state!=='up'){w.state='haul'}
        else if(w.t>1.6){w.t=0;ct.hp--;ev.push({type:'chop',tree:ct.id,x:ct.x,z:ct.z,worker:true});
          if(ct.hp<=0){ct.state='falling';ct.fall=0;w.carry=3;w.state='haul';
            ev.push({type:'felled',tree:ct.id,logs:0,x:ct.x,z:ct.z,worker:true});}} }
      else { var bd=Math.hypot(w.x,w.z);
        if(bd<5){ if(w.carry){s.sawmill.planks+=w.carry; s.player.coins+=w.carry*4;
            ev.push({type:'workerSell',logs:w.carry}); w.carry=0;} w.state='toTree'; }
        else { w.dir=Math.atan2(-w.x,-w.z); w.x+=Math.sin(w.dir)*4.2*dt; w.z+=Math.cos(w.dir)*4.2*dt; } } });
    // truck: parked -> haul loop when sawmill has planks
    if(s.truck){ var tr=s.truck; tr.t+=dt;
      if(tr.state==='parked'&&s.sawmill.planks>=9){tr.state='drive';tr.load=s.sawmill.planks;s.sawmill.planks=0;tr.t=0}
      else if(tr.state==='drive'){ tr.z+=9*dt; tr.dir=0;
        if(tr.t>6){s.player.coins+=tr.load*9;ev.push({type:'truckSell',gain:tr.load*9});tr.load=0;tr.state='return'} }
      else if(tr.state==='return'){ tr.z-=9*dt; tr.dir=Math.PI; if(tr.z<=9){tr.z=9;tr.state='parked'} } }
    if(s.quest<QUESTS.length && QUESTS[s.quest].goal(s)){ s.quest++; p.coins+=40; ev.push({type:'quest',n:s.quest}); }
    return ev;
  }
  function serialize(s){return JSON.stringify({v:1,player:s.player,quest:s.quest,
    down:s.trees.filter(function(t){return t.state!=='up'}).map(function(t){return t.id})})}
  function restore(json,seed){ var s=createWorld(seed); try{var d=JSON.parse(json);
    if(d&&d.player){Object.assign(s.player,d.player); s.quest=d.quest||0;
      (d.down||[]).forEach(function(id){var t=s.trees.find(function(o){return o.id===id}); if(t){t.state='stump';t.regrow=30}});}}catch(e){}
    return s; }
  var api={createWorld:createWorld,step:step,serialize:serialize,restore:restore,QUESTS:QUESTS,
    WORLD:WORLD,PACK_CAP:PACK_CAP,LOG_PRICE:LOG_PRICE,MILK_PRICE:MILK_PRICE};
  root.Timber3DEngine=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
