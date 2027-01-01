const E=require('../timber-3d/engine.js');let pass=0,fail=0;
const t=(n,c)=>{c?pass++:(fail++,console.log('FAIL',n))};
let s=E.createWorld(42);t('trees>100',s.trees.length>100);t('cows 6',s.cows.length===6);
t('deterministic',JSON.stringify(E.createWorld(42).trees)===JSON.stringify(s.trees));
// auto-chop: stand at a tree, no button input
let tree=s.trees[0];s.player.x=tree.x;s.player.z=tree.z;let ev=[];
for(let i=0;i<80;i++)ev.push(...E.step(s,{dx:0,dz:0},0.05));
t('auto-chop fells',ev.some(e=>e.type==='felled'));t('logs in pack',s.player.pack>0);t('chopped count',s.player.chopped>=1);
// auto-sell at base
let coins=s.player.coins;s.player.x=0;s.player.z=0;ev=E.step(s,{dx:0,dz:0},0.05);
t('auto-sell',ev.some(e=>e.type==='sell')&&s.player.coins>coins&&s.player.pack===0);
// milk auto-collect
s.cows[0].milk=1;s.player.x=s.cows[0].x;s.player.z=s.cows[0].z;ev=E.step(s,{dx:0,dz:0},0.01);
t('auto-milk',ev.some(e=>e.type==='milk')&&s.player.milk>=1);
// backpack weight slows
let a=E.createWorld(1);a.player.x=0;a.player.z=20;E.step(a,{dx:1,dz:0},1);let light=a.player.x;
let b=E.createWorld(1);b.player.x=0;b.player.z=20;b.player.pack=E.PACK_CAP;E.step(b,{dx:1,dz:0},1);
t('weight slows',b.player.x<light);
// save roundtrip + corrupt safe
let r=E.restore(E.serialize(s));t('save coins',r.player.coins===s.player.coins);
t('corrupt safe',E.restore('{bad').player.coins===50);
// bounds
s.player.x=999;E.step(s,{dx:1,dz:0},1);t('bounds',s.player.x<=E.WORLD/2);
let w=E.createWorld(7);for(let i=0;i<3000;i++)E.step(w,{dx:0,dz:0},0.05);
t('workers produce planks/coins',w.sawmill.planks>0||w.player.coins>50);
t('truck state valid',['parked','drive','return'].includes(w.truck.state));
console.log(`timber-3d: ${pass} PASS ${fail} FAIL`);process.exit(fail?1:0);
// workers/truck real state (appended checks run before exit? no—separate below)
