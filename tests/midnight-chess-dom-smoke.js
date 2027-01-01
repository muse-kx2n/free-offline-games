// DOM smoke: load chess.js + academy.js + game.js under a fake DOM,
// init academy, render frames, walk to Pip, interact -> opponent modal -> start game.
const fs=require('fs'), vm=require('vm'), path=require('path');
const dir=path.join(process.env.HOME,'workspace/goals/muse-chatgpt-game-launch/files/arcade/midnight-chess');
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:fail++;console.log(c?'PASS':'FAIL',n);};
function makeCtx(){ return new Proxy({canvas:null,measureText:()=>({width:60}),
  createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},
  {get:(t,k)=>k in t?t[k]:(()=>{}), set:(t,k,v)=>{t[k]=v;return true;}}); }
const els={};
function makeEl(id){ if(els[id])return els[id];
  const classes=new Set(id==='tab-academy'?['tab','active']:[]);
  const el={id,children:[],style:{},dataset:{},textContent:'',innerHTML:'',value:'2',
    clientWidth:400,clientHeight:600,width:0,height:0,parentElement:null,
    classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),
      toggle:(c,f)=>{f?classes.add(c):classes.delete(c);},contains:c=>classes.has(c)},
    addEventListener(){},setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:104,height:104}),
    querySelectorAll:()=>[],querySelector:()=>makeEl(id+'-q'),getContext:()=>makeCtx(),
    setAttribute(){},getAttribute:()=>null,appendChild(){}};
  el.parentElement=el; els[id]=el; return el; }
const store={};
let rafCb=null;
const sandbox={console,Math,JSON,Date,performance:{now:()=>1000},
  setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},
  requestAnimationFrame:cb=>{rafCb=cb;return 1;},cancelAnimationFrame(){rafCb=null;},
  localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v;},removeItem:k=>{delete store[k];}},
  document:{readyState:'complete',hidden:false,getElementById:makeEl,
    querySelectorAll:()=>[],addEventListener(){},createElement:()=>makeEl('created-'+Math.random())},
  navigator:{},location:{reload(){}}};
sandbox.window=sandbox; sandbox.self=sandbox; sandbox.globalThis=sandbox;
sandbox.innerHeight=800; sandbox.devicePixelRatio=2;
sandbox.addEventListener=()=>{};
vm.createContext(sandbox);
for(const f of ['chess.js','academy.js','game.js'])
  vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),sandbox,{filename:f});
ok('MidnightChess API exposed',!!sandbox.MidnightChess&&!!sandbox.MidnightChess.startOpponent);
ok('academy exposed',!!sandbox.ChessAcademy&&!!sandbox.ChessAcademy._state);
const st=sandbox.ChessAcademy._state();
ok('interactables built in world',st.items.length>=45);
ok('objective targets Pip',st.objective.targetId==='opp-0');
// run frames (academy active by default tab)
let frames=0; for(let i=0;i<30&&rafCb;i++){const cb=rafCb;rafCb=null;cb(1000+i*16);frames++;}
ok('academy frames render ('+frames+')',frames>=10);
// walk avatar onto Pip's board, frame updates near, interact opens modal
const pip=st.items.find(i=>i.id==='opp-0');
st.avatar.x=pip.x; st.avatar.y=pip.y+40;
const cb=rafCb; rafCb=null; cb(2000);
ok('near Pip after walking there',sandbox.ChessAcademy._state().near.id==='opp-0');
sandbox.ChessAcademy.interact(sandbox.ChessAcademy._state().near);
ok('opponent modal shown',els['modalCard'].innerHTML.includes('Pip the Page'));
ok('start button wired',typeof els['startOpp'].onclick==='function');
els['startOpp'].onclick();
ok('game view opened from academy',!els['gameView'].classList.contains('hidden'));
ok('board rendered',els['board'].innerHTML.length>500);
// save persisted with academy position + backup
ok('save + backup written',!!store['midnight-chess-save-v1']&&!!store['midnight-chess-save-v1-backup']);
const saved=JSON.parse(store['midnight-chess-save-v1']);
ok('academy pos in save',saved.academy&&saved.schema===2);
// locked interact explains instead of starting
sandbox.ChessAcademy.interact(st.items.find(i=>i.id==='opp-5'));
ok('locked rival modal explains',els['modalCard'].innerHTML.includes('Beat the previous rival'));
console.log('\n'+pass+' PASS, '+fail+' FAIL'); process.exit(fail?1:0);
