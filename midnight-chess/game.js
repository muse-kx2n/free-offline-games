/* Midnight Chess UI — campaign, puzzles, free play, add-ons. Engine in chess.js */
(function(){
'use strict';
var $=function(id){return document.getElementById(id);};
var GLYPH={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
var DIFFS=[
 {name:'Beginner',rating:600,depth:1,blunder:.55},
 {name:'Café',rating:900,depth:2,blunder:.35},
 {name:'Club',rating:1300,depth:2,blunder:.12},
 {name:'Expert',rating:1700,depth:3,blunder:.03},
 {name:'Master',rating:2100,depth:3,blunder:0}];
var OPPONENTS=[
 {face:'🧒',name:'Pip the Page',rating:500,depth:1,blunder:.6,venue:'Café Corner',story:'Pip sweeps the café floor and challenges everyone who sits down. “First one’s free,” he grins. Beat him to earn your seat at the Midnight Circuit.'},
 {face:'👵',name:'Granny Rose',rating:700,depth:1,blunder:.45,venue:'Café Corner',story:'Rose has played the same opening since 1962 — and somehow it still works. She knits between moves.'},
 {face:'🎸',name:'Marco the Busker',rating:900,depth:2,blunder:.35,venue:'Station Steps',story:'Marco plays guitar for coins and chess for pride. His attacks come in rhythms you can almost hear.'},
 {face:'🕵️',name:'Inspector Vale',rating:1050,depth:2,blunder:.25,venue:'Station Steps',story:'Vale investigates every position like a crime scene. “The knight did it,” she says, three moves early.'},
 {face:'🏴‍☠️',name:'Captain Brine',rating:1200,depth:2,blunder:.15,venue:'Harbour Tavern',story:'Brine gambits pawns the way he once gambled cargo. Storms don’t scare him. Endgames might.'},
 {face:'🎭',name:'The Twins, Ana & Ada',rating:1350,depth:3,blunder:.12,venue:'Harbour Tavern',story:'Two minds, one board. Ana attacks, Ada defends — you never know which twin is moving.'},
 {face:'🧙',name:'Old Fenwick',rating:1500,depth:3,blunder:.08,venue:'The Candlelit Hall',story:'Fenwick claims he learned chess from a lighthouse keeper who never lost. His endgames are folklore.'},
 {face:'🦊',name:'Vera Voss',rating:1650,depth:3,blunder:.05,venue:'The Candlelit Hall',story:'Vera smiles, sacrifices an exchange, and the position quietly collapses around you.'},
 {face:'♟️',name:'Brother Anselm',rating:1800,depth:3,blunder:.02,venue:'The Candlelit Hall',story:'A monk of the silent order. He has not spoken in eleven years. His moves say everything.'},
 {face:'👑',name:'Queen Isolde',rating:1950,depth:3,blunder:0,venue:'The Marble Gallery',story:'Isolde defends the Gallery like a throne room. Every piece is a courtier; every check, a scandal.'},
 {face:'🐺',name:'The Wolf of Midnight',rating:2100,depth:4,blunder:0,venue:'The Marble Gallery',story:'No one knows his name. He arrives at midnight, plays like a hunt, and leaves before dawn.'},
 {face:'🌙',name:'Grandmaster Nocturne',rating:2300,depth:4,blunder:0,venue:'The Midnight Final',story:'The final seat. Nocturne has held the Midnight Circuit crown for twenty years. Tonight, the hall is full — and silent.'}];
var ADDON_OPPONENTS=[
 {face:'🤖',name:'TINMAN-9',rating:2000,depth:3,blunder:0,venue:'ADD-ON: Clockwork Pack',story:'A clockwork automaton from the inventor’s attic. It never blinks. It also never blunders.'},
 {face:'🦉',name:'Professor Hoot',rating:1850,depth:3,blunder:.02,venue:'ADD-ON: Clockwork Pack',story:'The Professor grades your moves aloud. “C-minus,” he hoots, before you have even let go of the piece.'},
 {face:'🎩',name:'Baron von Blitz',rating:2200,depth:4,blunder:0,venue:'ADD-ON: Clockwork Pack',story:'The Baron plays at terrifying speed and expects you to keep up. The clock is his second army.'},
 {face:'👻',name:'The Pale Champion',rating:2400,depth:4,blunder:0,venue:'ADD-ON: Clockwork Pack',story:'Legend says the Pale Champion beat Nocturne once — in a dream. Wake up and try.'}];
var PUZZLES=[
 {name:'Back-Rank Lesson',mate:1,fen:'6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',hint:'The king is trapped by his own pawns.'},
 {name:'Scholar’s Strike',mate:1,fen:'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1',hint:'f7 is defended only by the king.'},
 {name:'Smothered Knight',mate:1,fen:'6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',hint:'A knight check cannot be blocked.'},
 {name:'Ladder & Bishop',mate:2,fen:'6k1/1b3ppp/8/8/8/8/R7/R5K1 w - - 0 1',hint:'Sacrifice the first rook on the back rank.'},
 {name:'Mirror Ladder',mate:2,fen:'1k6/ppp3b1/8/8/8/8/7R/1K5R w - - 0 1',hint:'Same idea, other side of the board.'},
 {name:'Queen Leads, Rook Finishes',mate:2,fen:'2b3k1/5ppp/8/8/8/8/R7/3Q2K1 w - - 0 1',hint:'Either heavy piece can start the sacrifice.'},
 {name:'The Triple Sacrifice',mate:3,fen:'1k1r1b2/ppp5/8/8/8/8/8/1K1Q1R1R w - - 0 1',hint:'Three defenders, three attackers. Spend them all.'},
 {name:'Mirror Triple',mate:3,fen:'1k1r1b2/ppp5/8/8/8/8/8/1K1Q2RR w - - 0 1',hint:'Spend every attacker on the back rank.'},
 {name:'Grand Ladder',mate:3,fen:'2b1r1k1/5ppp/8/8/8/8/8/R1R1Q1K1 w - - 0 1',hint:'Keep one attacker in reserve for last.'}];
var ADDON_PUZZLES=[
 {name:'ADD-ON: Smothered Again',mate:1,fen:'6rk/6pp/3N4/8/8/8/8/6K1 w - - 0 1',hint:'Knight to the corner’s neighbour.'},
 {name:'ADD-ON: Double Ladder',mate:2,fen:'6k1/1b3ppp/8/8/8/8/R7/2R3K1 w - - 0 1',hint:'Back rank, twice.'},
 {name:'ADD-ON: Queen’s Ladder',mate:2,fen:'2b3k1/5ppp/8/8/8/8/8/R2Q2K1 w - - 0 1',hint:'Rook or queen first — both work.'},
 {name:'ADD-ON: Final Sacrifice',mate:3,fen:'2b1r1k1/5ppp/8/8/8/8/8/1RR1Q1K1 w - - 0 1',hint:'Three attackers, three defenders.'}];
var THEMES=[
 {id:'walnut',name:'Walnut & Gold',unlock:'Default',light:'#f0d9b5',dark:'#b58863',frame:'linear-gradient(145deg,#5a3a1e,#3a2412 55%,#241608)'},
 {id:'marble',name:'Marble Gallery',price:150,unlock:'Beat Queen Isolde (opponent 10) or buy for 150 coins',light:'#eef0f4',dark:'#8d99b8',frame:'linear-gradient(145deg,#d7dce8,#9aa6c2 55%,#6d7896)'},
 {id:'emerald',name:'Emerald Club',price:100,unlock:'Earn 6 puzzle stars or buy for 100 coins',light:'#e8f3d8',dark:'#5d8a4a',frame:'linear-gradient(145deg,#2e4a22,#1c3014 55%,#0f1f0a)'},
 {id:'midnight',name:'True Midnight',price:300,unlock:'Beat Grandmaster Nocturne (final) or buy for 300 coins',light:'#c9d4f5',dark:'#3d4a8a',frame:'linear-gradient(145deg,#232c5e,#141a3d 55%,#0a0e26)'}];


var LESSONS=[
 {cat:'♟️ Piece Moves',name:'The Pawn’s First Leap',coins:20,fen:null,goal:['e4'],
  text:'Pawns move forward, capture diagonally — and from their start square they may leap two squares. Play the classic king-pawn opening: e2 to e4.'},
 {cat:'♟️ Piece Moves',name:'Knight Out!',coins:20,fen:null,goal:['Nf3'],
  text:'Knights jump in an L: two squares one way, one to the side — over anything. Develop your king’s knight to f3.'},
 {cat:'♟️ Piece Moves',name:'Bishop’s Diagonal',coins:20,fen:'4k3/8/8/8/8/8/8/2B1K3 w - - 0 1',goal:['Bg5'],
  text:'Bishops glide on diagonals, staying on their colour forever. Slide the bishop to g5.'},
 {cat:'♟️ Piece Moves',name:'Castle for Safety',coins:25,fen:'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1',goal:['O-O'],
  text:'Castling tucks your king behind pawns and connects your rooks — the only move where two pieces move at once. Castle kingside.'},
 {cat:'♟️ Piece Moves',name:'En Passant',coins:30,fen:'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2',goal:['exd6'],
  text:'Black just leapt d7–d5 past your pawn. For one move only, you may capture it as if it moved one square: exd6 en passant.'},
 {cat:'⚔️ Tactics',name:'The Knight Fork',coins:35,fen:'4k3/8/4N3/3q4/8/8/8/4K3 w - - 0 1',goal:['Nc7+'],
  text:'A fork attacks two pieces at once. Check the king with your knight — and the queen falls next move.'},
 {cat:'⚔️ Tactics',name:'The Pin',coins:35,fen:'4k3/4q3/8/8/8/8/8/4R1K1 w - - 0 1',goal:['Rxe7+'],
  text:'The black queen is pinned to her king by your rook — she cannot move away. Capture her.'},
 {cat:'⚔️ Tactics',name:'Back-Rank Mate',coins:35,fen:'6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',goal:['Ra8#'],
  text:'A king trapped behind his own pawns is weak on the back rank. Deliver checkmate.'},
 {cat:'📖 Openings',name:'The Italian Game',coins:40,fen:null,steps:['e4','Nf3','Bc4'],replies:['e5','Nc6'],
  text:'The Italian Game: e4, Nf3, Bc4 — rapid development aiming at f7. Play the three white moves; Black replies automatically.'},
 {cat:'📖 Openings',name:'The London System',coins:40,fen:null,steps:['d4','Bf4'],replies:['d5'],
  text:'The London System: d4 then Bf4, a solid setup loved by club players everywhere. Play both white moves.'},
 {cat:'👑 Endgames',name:'Queen Mate',coins:35,fen:'7k/8/5KQ1/8/8/8/8/8 w - - 0 1',goal:['Qg7#'],
  text:'King and queen mate by taking away every escape square. Finish him.'},
 {cat:'👑 Endgames',name:'Promote & Mate',coins:40,fen:'8/P7/8/8/8/8/k1K5/8 w - - 0 1',goal:['a8=Q#'],
  text:'A pawn reaching the last rank promotes — usually to a queen. Here it is checkmate on the spot.'}];

/* ---------- save ---------- */
var SAVE_KEY='midnight-chess-save-v1';
var SAVE_BACKUP_KEY='midnight-chess-save-v1-backup';
/* Academy migration (academy-v1): merge defaults, recover from backup if the
   main save is corrupt, never wipe circuit/coins/themes. */
var save=(function(){
  var raw=null,backup=null;
  try{raw=localStorage.getItem(SAVE_KEY);backup=localStorage.getItem(SAVE_BACKUP_KEY);}catch(e){}
  if(window.ChessAcademy&&window.ChessAcademy.migrateSave)
    return window.ChessAcademy.migrateSave(raw,backup).save;
  var d={unlocked:1,medals:{},addonMedals:{},puzzleStars:{},addonPuzzleStars:{},theme:'walnut',wins:0,draws:0,losses:0,muted:false,coins:0,trainingDone:{},ownedThemes:{},options:{diff:2,hints:true,clock:300},academy:{x:840,y:1075,visited:{},version:1},schema:2};
  try{if(raw){var p=JSON.parse(raw);for(var k in p)d[k]=p[k];}}catch(e){}
  return d;
})();
function persist(){try{var j=JSON.stringify(save);
  localStorage.setItem(SAVE_KEY,j);localStorage.setItem(SAVE_BACKUP_KEY,j);}catch(e){}}
function earnCoins(n){save.coins=(save.coins||0)+n;persist();}
function puzzleStarTotal(){var t=0;for(var k in save.puzzleStars)t+=save.puzzleStars[k];
  for(var k2 in save.addonPuzzleStars)t+=save.addonPuzzleStars[k2];return t;}
function themeUnlocked(th){
  if(th.id==='walnut'||save.ownedThemes[th.id])return true;
  if(th.id==='marble')return !!save.medals[9];
  if(th.id==='emerald')return puzzleStarTotal()>=6;
  if(th.id==='midnight')return !!save.medals[11];
  return false;}
function addonOpponentsUnlocked(){return save.unlocked>6;} // beat opponent 6
function addonPuzzlesUnlocked(){return puzzleStarTotal()>=3;}

/* ---------- audio ---------- */
var AC=null;
function beep(freq,dur,type,gain){
  if(save.muted)return;
  try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();
    var o=AC.createOscillator(),g=AC.createGain();o.type=type||'sine';o.frequency.value=freq;
    g.gain.setValueAtTime(gain||.12,AC.currentTime);g.gain.exponentialRampToValueAtTime(.001,AC.currentTime+dur);
    o.connect(g);g.connect(AC.destination);o.start();o.stop(AC.currentTime+dur);}catch(e){}}
function sfx(kind){
  if(kind==='move'){beep(220,.08,'triangle',.15);beep(140,.06,'sine',.1);}
  else if(kind==='capture'){beep(160,.12,'square',.08);beep(90,.15,'triangle',.14);}
  else if(kind==='check'){beep(880,.18,'sine',.12);setTimeout(function(){beep(1174,.22,'sine',.12);},110);}
  else if(kind==='win'){[523,659,784,1046].forEach(function(f,i){setTimeout(function(){beep(f,.3,'triangle',.13);},i*130);});}
  else if(kind==='lose'){[392,330,262].forEach(function(f,i){setTimeout(function(){beep(f,.32,'triangle',.12);},i*160);});}
  else if(kind==='select')beep(520,.05,'sine',.05);
}

/* ---------- passport ---------- */
function passport(result){
  try{
    if(window.ArcadePassport&&window.ArcadePassport.submitResult){
      window.ArcadePassport.submitResult(Object.assign({game:'midnight-chess',gameId:'midnight-chess'},result));return;}
  }catch(e){}
  try{
    var key='midnight-passport-v1',prof={xp:0,tokens:0,medals:{},best:{},results:[]};
    var r=localStorage.getItem(key);if(r)prof=Object.assign(prof,JSON.parse(r));
    prof.xp=(prof.xp||0)+(result.completed?50:10);
    prof.tokens=(prof.tokens||0)+(result.completed?5:1);
    if(result.medal)prof.medals['midnight-chess']=Math.max(prof.medals['midnight-chess']||0,result.medal);
    prof.results=(prof.results||[]).concat([Object.assign({gameId:'midnight-chess',at:Date.now()},result)]).slice(-50);
    localStorage.setItem(key,JSON.stringify(prof));
  }catch(e){}
}

/* ---------- game state ---------- */
var G=null; // {state,mode,playerColor,ai:{depth,blunder},oppIdx,puzzleIdx,addon,selected,legal,history:[{state,san}],rep:{},clocks,clockTimer,over,movesMade,mistakes,flipped,twoPlayer}
function newGame(opts){
  G={state:opts.fen?Chess.fromFEN(opts.fen):Chess.startState(),
     mode:opts.mode,playerColor:opts.playerColor||'w',ai:opts.ai||null,
     oppIdx:opts.oppIdx,puzzleIdx:opts.puzzleIdx,lessonIdx:opts.lessonIdx,step:0,addon:!!opts.addon,
     selected:-1,legal:[],history:[],rep:{},over:false,movesMade:0,mistakes:0,
     flipped:(opts.playerColor==='b'),twoPlayer:!!opts.twoPlayer,
     clocks:opts.clock?{w:opts.clock,b:opts.clock}:null,clockTimer:null,lastMove:null,hintSq:-1,
     startedAt:Date.now(),oppName:opts.oppName||'Computer',oppFace:opts.oppFace||'♟️'};
  G.rep[Chess.positionKey(G.state)]=1;
  if(window.ChessAcademy)window.ChessAcademy.setActive(false);
  $('tabs').classList.add('hidden');
  document.querySelectorAll('.tab').forEach(function(t){t.classList.remove('active');});
  $('gameView').classList.remove('hidden');
  render();startClock();
  if(!G.twoPlayer&&G.state.turn!==G.playerColor)setTimeout(aiMove,450);
}
function exitGame(){
  stopClock();G=null;
  $('gameView').classList.add('hidden');$('tabs').classList.remove('hidden');
  showTab(currentTab);renderLists();
}
function isHumanTurn(){
  if(!G||G.over)return false;
  return G.twoPlayer||G.state.turn===G.playerColor;
}
function legalFrom(sq){return Chess.legalMoves(G.state).filter(function(m){return m.from===sq;});}

function doMove(m){
  var san=Chess.moveToSAN(G.state,m);
  G.history.push({state:G.state,san:san,move:m,lastMove:G.lastMove,
    clocks:G.clocks?{w:G.clocks.w,b:G.clocks.b}:null});
  G.state=Chess.applyMove(G.state,m);
  G.lastMove=m;G.selected=-1;G.legal=[];G.hintSq=-1;G.movesMade++;
  var key=Chess.positionKey(G.state);G.rep[key]=(G.rep[key]||0)+1;
  var st=Chess.gameStatus(G.state,G.rep[key]);
  if(m.captured)sfx('capture');else sfx('move');
  if(st.check||(st.over&&st.reason==='checkmate'))sfx('check');
  render(m);
  if(st.over){endGame(st);return;}
  if(G.mode==='training'){
    var les=LESSONS[G.lessonIdx];
    var goals=les.steps?[les.steps[G.step]]:les.goal;
    if(goals.indexOf(san)>=0){
      if(les.steps&&G.step<les.steps.length-1){
        G.step++;render();
        $('status').textContent='✅ Correct! '+(G.step+1)+' of '+les.steps.length+' — keep going.';
        var replySan=les.replies[G.step-1];
        setTimeout(function(){if(!G||G.over)return;
          var rm=Chess.legalMoves(G.state).filter(function(x){return Chess.moveToSAN(G.state,x)===replySan;})[0];
          if(rm){G.history.push({state:G.state,san:replySan,move:rm,lastMove:G.lastMove,clocks:null});
            G.state=Chess.applyMove(G.state,rm);G.lastMove=rm;render();
            $('status').textContent='Black plays '+replySan+'. Your move: '+les.steps[G.step];}
        },500);
        return;
      }
      endGame({over:true,result:'1-0',reason:'lesson complete'});return;
    }
    // wrong move: feedback + take back
    G.mistakes++;
    var prev=G.history.pop();G.state=prev.state;G.lastMove=prev.lastMove;G.movesMade--;
    render();sfx('lose');
    $('status').textContent='❌ Not quite — '+les.text;
    return;
  }
  if(G.mode==='puzzle'){
    var pz=(G.addon?ADDON_PUZZLES:PUZZLES)[G.puzzleIdx];
    var playerMoves=Math.ceil(G.movesMade/2);
    if(playerMoves>=pz.mate&&G.state.turn!==G.playerColor){
      // player used all mate moves without mating (AI to move, not mate) -> fail
      endGame({over:true,result:'0-1',reason:'puzzle failed — mate in '+pz.mate+' missed'});return;
    }
  }
  if(!G.twoPlayer&&G.state.turn!==G.playerColor)setTimeout(aiMove,380);
}
function aiMove(){
  if(!G||G.over||isHumanTurn())return;
  var ai=G.ai||{depth:2,blunder:0};
  var pick=Chess.findBestMove(G.state,ai);
  if(pick)doMove(pick.move);
}
function endGame(st){
  G.over=true;stopClock();render();
  var playerWon=false,draw=st.result==='1/2-1/2';
  if(!draw)playerWon=(st.result==='1-0')===(G.playerColor==='w');
  if(G.twoPlayer)playerWon=false;
  var title,body='',medal=0;
  if(G.mode==='training'){
    var les2=LESSONS[G.lessonIdx];
    var first=!save.trainingDone[G.lessonIdx];
    var reward=first?les2.coins:5;
    save.trainingDone[G.lessonIdx]=true;earnCoins(reward);
    title='🎓 Lesson complete!';
    body='“'+les2.name+'” mastered'+(G.mistakes?' with '+G.mistakes+' try-again'+(G.mistakes>1?'s':''):' flawlessly')+
      '.<br>🪙 +'+reward+' coins (balance '+save.coins+')';
    sfx('win');
    passport({completed:true,medal:G.mistakes===0?3:2,score:200,levelId:'lesson-'+G.lessonIdx});
  }else if(G.mode==='campaign'){
    var opp=(G.addon?ADDON_OPPONENTS:OPPONENTS)[G.oppIdx];
    if(playerWon){
      var fast=G.history.length<=60;
      medal=fast?3:2; // gold fast win, silver win; draw bronze below
      title='🏆 Victory over '+opp.name+'!';
      body=(fast?'A swift, golden win. ':'You win the seat. ')+(medal===3?'🥇 Gold medal':'🥈 Silver medal');
      if(!G.addon){
        save.medals[G.oppIdx]=Math.max(save.medals[G.oppIdx]||0,medal);
        save.unlocked=Math.max(save.unlocked,Math.min(12,G.oppIdx+2));
        if(G.oppIdx===11)body+='<br>🌙 You are the new Grandmaster of Midnight! ADD-ON theme “True Midnight” unlocked.';
        if(G.oppIdx===9)body+='<br>🎁 ADD-ON theme “Marble Gallery” unlocked!';
        if(G.oppIdx===5)body+='<br>🎁 ADD-ON pack unlocked: Clockwork opponents!';
      }else save.addonMedals[G.oppIdx]=Math.max(save.addonMedals[G.oppIdx]||0,medal);
      save.wins++;earnCoins(50);body+='<br>🪙 +50 coins';sfx('win');
    }else if(draw){
      medal=1;title='🤝 Draw with '+opp.name;
      body='Honours shared. 🥉 Bronze medal — win to unlock the next rival.';
      if(!G.addon)save.medals[G.oppIdx]=Math.max(save.medals[G.oppIdx]||0,1);
      else save.addonMedals[G.oppIdx]=Math.max(save.addonMedals[G.oppIdx]||0,1);
      save.draws++;earnCoins(20);body+='<br>🪙 +20 coins';
    }else{
      title='♟️ '+opp.name+' wins';
      body='The hall murmurs. Study the game, use hints, and challenge again — fail-forward: you still earn Passport XP.';
      save.losses++;earnCoins(10);body+='<br>🪙 +10 coins (fail-forward)';sfx('lose');
    }
    body+='<br><small>'+st.reason+' · '+Math.ceil(G.history.length/2)+' moves</small>';
    passport({completed:playerWon||draw,medal:medal,score:playerWon?1000:draw?400:100,levelId:'opp-'+(G.addon?'addon-':'')+G.oppIdx});
  }else if(G.mode==='puzzle'){
    var pz=(G.addon?ADDON_PUZZLES:PUZZLES)[G.puzzleIdx];
    if(playerWon&&st.reason==='checkmate'){
      var stars=G.mistakes===0?3:G.mistakes===1?2:1;
      title='🧩 Checkmate! '+'★★★'.slice(0,stars)+'☆☆☆'.slice(0,3-stars);
      body='“'+pz.name+'” solved in '+pz.mate+'.';
      var store=G.addon?save.addonPuzzleStars:save.puzzleStars;
      store[G.puzzleIdx]=Math.max(store[G.puzzleIdx]||0,stars);
      if(puzzleStarTotal()===3)body+='<br>🎁 ADD-ON puzzle pack unlocked!';
      if(puzzleStarTotal()>=6&&themeUnlocked(THEMES[2]))body+='<br>🎁 ADD-ON theme “Emerald Club” unlocked!';
      earnCoins(stars*10);body+='<br>🪙 +'+(stars*10)+' coins';sfx('win');
      passport({completed:true,medal:stars,score:stars*300,levelId:'puzzle-'+(G.addon?'addon-':'')+G.puzzleIdx});
    }else{
      title='🧩 Not quite…';body=st.reason+'. Hint: '+pz.hint;sfx('lose');
      passport({completed:false,score:25,levelId:'puzzle-'+G.puzzleIdx});
    }
  }else{
    title=draw?'🤝 Draw':G.twoPlayer?('🏆 '+(st.result==='1-0'?'White':'Black')+' wins!')
          :playerWon?'🏆 You win!':'♟️ Computer wins';
    body=st.reason+' · '+Math.ceil(G.history.length/2)+' moves';
    if(playerWon)sfx('win');else if(!draw&&!G.twoPlayer)sfx('lose');
    passport({completed:playerWon||draw,medal:playerWon?2:draw?1:0,score:playerWon?800:draw?350:100});
  }
  persist();renderLists();
  showModal('<div class="face">'+(playerWon?'🏆':draw?'🤝':'♟️')+'</div><h2>'+title+'</h2><p>'+body+'</p>'+
    '<button class="bigbtn" id="modalOk">Continue</button>'+
    '<button class="bigbtn alt" id="modalExit">Back to menu</button>');
  $('modalOk').onclick=function(){hideModal();};
  $('modalExit').onclick=function(){hideModal();exitGame();};
}

/* ---------- clocks ---------- */
function startClock(){
  stopClock();if(!G||!G.clocks)return;
  G.clockTimer=setInterval(function(){
    if(!G||G.over)return;
    G.clocks[G.state.turn]-=0.25;
    if(G.clocks[G.state.turn]<=0){
      G.clocks[G.state.turn]=0;
      var winner=G.state.turn==='w'?'0-1':'1-0';
      // flag fall: draw if winner has insufficient mating material (simplified: K only)
      var wp=winner==='1-0'?'w':'b';
      var hasMat=G.state.board.some(function(p){return p&&((wp==='w')===(p===p.toUpperCase()))&&'pqr'.indexOf(p.toLowerCase())>=0;});
      endGame({over:true,result:hasMat?winner:'1/2-1/2',reason:'time out'});
      return;
    }
    renderBars();
  },250);
}
function stopClock(){if(G&&G.clockTimer)clearInterval(G.clockTimer);if(G)G.clockTimer=null;}
function fmtClock(s){s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+('0'+(s%60)).slice(-2);}

/* ---------- rendering ---------- */
function theme(){return THEMES.filter(function(t){return t.id===save.theme;})[0]||THEMES[0];}
function capturedInfo(){
  var start={p:8,n:2,b:2,r:2,q:1},cur={w:{p:0,n:0,b:0,r:0,q:0},b:{p:0,n:0,b:0,r:0,q:0}};
  G.state.board.forEach(function(p){if(!p)return;var t=p.toLowerCase();if(t!=='k')cur[p===p.toUpperCase()?'w':'b'][t]++;});
  function missing(c){var out=[];['q','r','b','n','p'].forEach(function(t){
    for(var i=0;i<start[t]-cur[c][t];i++)out.push(t);});return out;}
  var byWhite=missing('b'),byBlack=missing('w'); // pieces captured BY white are black pieces
  function val(list){return list.reduce(function(a,t){return a+Chess.VALUES[t];},0)/100;}
  return {byWhite:byWhite,byBlack:byBlack,diff:val(byWhite)-val(byBlack)};
}
function trayHTML(list,color){
  return '<span class="tray">'+list.map(function(t){
    return '<span class="'+color+'">'+GLYPH[t]+'</span>';}).join('')+'</span>';
}
function renderBars(){
  if(!G)return;
  var cap=capturedInfo();
  var topColor=G.flipped?'w':'b',botColor=G.flipped?'b':'w';
  function bar(color){
    var isPlayer=G.twoPlayer||color===G.playerColor;
    var name=G.twoPlayer?(color==='w'?'⚪ White':'⚫ Black')
      :isPlayer?'⭐ You':G.oppFace+' '+G.oppName;
    var captured=color==='w'?cap.byWhite:cap.byBlack;
    var adv=color==='w'?cap.diff:-cap.diff;
    return '<span class="who">'+name+'</span>'+trayHTML(captured,color==='w'?'b':'w')+
      (adv>0?'<span class="material">+'+adv+'</span>':'')+
      (G.clocks?'<span class="clock'+(G.clocks[color]<30?' low':'')+'">'+fmtClock(G.clocks[color])+'</span>':'');
  }
  $('oppBar').innerHTML=bar(topColor);
  $('youBar').innerHTML=bar(botColor);
}
function render(animMove){
  if(!G)return;
  var th=theme(),board=$('board');
  $('boardWrap').style.background=th.frame;
  var checkSq=-1;
  if(Chess.inCheck(G.state,G.state.turn))
    checkSq=G.state.board.indexOf(G.state.turn==='w'?'K':'k');
  var legalTargets={};
  G.legal.forEach(function(m){legalTargets[m.to]=m;});
  var html='';
  for(var dr=0;dr<8;dr++)for(var df=0;df<8;df++){
    var r=G.flipped?7-dr:dr,f=G.flipped?7-df:df,i=r*8+f;
    var light=(r+f)%2===0,p=G.state.board[i];
    var cls='sq '+(light?'light':'dark');
    if(i===G.selected)cls+=' sel';
    if(G.lastMove&&(i===G.lastMove.from||i===G.lastMove.to))cls+=' last';
    if(i===checkSq)cls+=' check';
    if(i===G.hintSq)cls+=' hintSq';
    html+='<div class="'+cls+'" data-sq="'+i+'" style="background:linear-gradient(145deg,'+
      (light?th.light:th.dark)+','+(light?shade(th.light,-14):shade(th.dark,-18))+')">';
    if(df===0)html+='<span class="coord rank">'+(8-r)+'</span>';
    if(dr===7)html+='<span class="coord file">'+'abcdefgh'[f]+'</span>';
    if(legalTargets[i])html+=legalTargets[i].captured?'<span class="ring"></span>':'<span class="dot"></span>';
    if(p)html+='<span class="piece '+(p===p.toUpperCase()?'w':'b')+'" data-piece="'+i+'">'+GLYPH[p.toLowerCase()]+'</span>';
    html+='</div>';
  }
  board.innerHTML=html;
  board.querySelectorAll('.sq').forEach(function(el){
    el.addEventListener('click',function(){onSquare(parseInt(el.getAttribute('data-sq'),10));});});
  // animate last move piece sliding in
  if(animMove){
    var el=board.querySelector('[data-piece="'+animMove.to+'"]');
    if(el){
      var sq=board.querySelector('[data-sq="'+animMove.to+'"]');
      var size=sq.getBoundingClientRect().width;
      var dfr=(animMove.from%8)-(animMove.to%8),drr=Math.floor(animMove.from/8)-Math.floor(animMove.to/8);
      if(G.flipped){dfr=-dfr;drr=-drr;}
      el.classList.add('moving');
      el.style.transform='translate('+(dfr*size)+'px,'+(drr*size)+'px) scale(1.12)';
      requestAnimationFrame(function(){requestAnimationFrame(function(){
        el.style.transform='translate(0,0) scale(1)';});});
    }
  }
  renderBars();
  var st=Chess.gameStatus(G.state,G.rep[Chess.positionKey(G.state)]||1);
  $('status').textContent=G.over?'Game over':
    (G.twoPlayer?(G.state.turn==='w'?'White':'Black')+' to move'
      :isHumanTurn()?'Your move'+(st.check?' — check!':'')
      :G.oppName+' is thinking…'+(st.check?' (check!)':''));
  var ml='';
  for(var i2=0;i2<G.history.length;i2+=2){
    ml+='<b>'+(i2/2+1)+'.</b> '+G.history[i2].san+' '+(G.history[i2+1]?G.history[i2+1].san+' ':'');
  }
  $('moveList').innerHTML=ml||'<i>No moves yet — White to play.</i>';
  $('moveList').scrollTop=$('moveList').scrollHeight;
}
function shade(hex,amt){
  var n=parseInt(hex.slice(1),16);
  var r=Math.min(255,Math.max(0,(n>>16)+amt)),g=Math.min(255,Math.max(0,((n>>8)&255)+amt)),
      b=Math.min(255,Math.max(0,(n&255)+amt));
  return '#'+((r<<16)|(g<<8)|b).toString(16).padStart(6,'0');
}
function onSquare(i){
  if(!isHumanTurn())return;
  var p=G.state.board[i];
  if(G.selected>=0){
    var cand=G.legal.filter(function(m){return m.to===i;});
    if(cand.length){
      if(cand[0].promotion){askPromotion(cand);return;}
      doMove(cand[0]);return;
    }
  }
  if(p&&((G.state.turn==='w')===(p===p.toUpperCase()))){
    G.selected=i;G.legal=legalFrom(i);sfx('select');render();
  }else{G.selected=-1;G.legal=[];render();}
}
function askPromotion(cands){
  var color=G.state.turn;
  $('promoBtns').innerHTML=['q','r','b','n'].map(function(t){
    return '<button data-p="'+t+'" style="color:'+(color==='w'?'#faf6ec':'#17130f')+
      ';text-shadow:0 2px 3px rgba(0,0,0,.5)">'+GLYPH[t]+'</button>';}).join('');
  $('promo').classList.remove('hidden');
  $('promoBtns').querySelectorAll('button').forEach(function(b){
    b.onclick=function(){
      $('promo').classList.add('hidden');
      var m=cands.filter(function(c){return c.promotion.toLowerCase()===b.getAttribute('data-p');})[0];
      doMove(m);};});
}

/* ---------- modal / tabs / lists ---------- */
function showModal(html){$('modalCard').innerHTML=html;$('modal').classList.remove('hidden');}
function hideModal(){$('modal').classList.add('hidden');}
var currentTab='academy';
function showTab(name){
  currentTab=name;
  document.querySelectorAll('#tabs button').forEach(function(b){
    b.classList.toggle('active',b.getAttribute('data-tab')===name);});
  document.querySelectorAll('.tab').forEach(function(t){
    t.classList.toggle('active',t.id==='tab-'+name);});
  if(window.ChessAcademy)window.ChessAcademy.setActive(name==='academy');
  if(name==='academy'&&window.ChessAcademy)window.ChessAcademy.refresh();
}
document.querySelectorAll('#tabs button').forEach(function(b){
  b.onclick=function(){showTab(b.getAttribute('data-tab'));};});

function medalIcon(m){return m===3?'🥇':m===2?'🥈':m===1?'🥉':'—';}
function oppCard(opp,idx,addon){
  var locked=addon?!addonOpponentsUnlocked():idx>=save.unlocked;
  var medal=addon?save.addonMedals[idx]:save.medals[idx];
  return '<button class="opp'+(locked?' locked':'')+'" data-opp="'+idx+'" data-addon="'+(addon?1:0)+'">'+
    '<span class="face">'+(locked?'🔒':opp.face)+'</span>'+
    '<span><h3>'+(addon?'🎁 ':'')+opp.name+'</h3><span class="sub">'+opp.venue+
    (locked?(addon?'<br>ADD-ON — unlock: beat opponent 6 (The Twins)':'<br>Beat the previous rival to unlock'):'')+
    '</span></span>'+
    '<span class="right"><span class="rating">'+opp.rating+'</span><br><span class="medal">'+medalIcon(medal)+'</span></span></button>';
}
function renderLists(){
  var beaten=Object.keys(save.medals).filter(function(k){return save.medals[k]>=2;}).length;
  $('campaignStats').innerHTML='Circuit progress: <b>'+beaten+' / 12</b> rivals beaten · '+
    'W <b>'+save.wins+'</b> · D <b>'+save.draws+'</b> · L <b>'+save.losses+'</b>';
  var html=OPPONENTS.map(function(o,i){return oppCard(o,i,false);}).join('');
  html+='<div class="hero"><h1 style="font-size:21px">🎁 ADD-ON: Clockwork Pack</h1><p>'+
    (addonOpponentsUnlocked()?'Four bonus rivals, earned in-game. No purchases, ever.'
      :'Unlock: beat opponent 6, The Twins.')+'</p></div>';
  html+=ADDON_OPPONENTS.map(function(o,i){return oppCard(o,i,true);}).join('');
  html+='<div class="hero"><h1 style="font-size:21px">🎁 ADD-ON: Board Themes</h1><p>Tap an unlocked theme to use it.</p></div>';
  html+=THEMES.map(function(th){
    var un=themeUnlocked(th);
    return '<button class="puz" data-theme="'+th.id+'"><span>'+(un?'🎨':'🔒')+' '+th.name+
      (save.theme===th.id?' ✓':'')+'</span><span class="stars" style="font-size:12.5px">'+
      (un?'ADD-ON · unlocked':'ADD-ON · '+th.unlock)+'</span></button>';}).join('');
  $('opponents').innerHTML=html;
  $('opponents').querySelectorAll('[data-opp]').forEach(function(el){
    el.onclick=function(){
      var idx=parseInt(el.getAttribute('data-opp'),10),addon=el.getAttribute('data-addon')==='1';
      if(addon?!addonOpponentsUnlocked():idx>=save.unlocked)return;
      var opp=(addon?ADDON_OPPONENTS:OPPONENTS)[idx];
      showModal('<div class="face">'+opp.face+'</div><h2>'+opp.name+'</h2>'+
        '<p><b>'+opp.venue+'</b> · Rating '+opp.rating+'</p><p>'+opp.story+'</p>'+
        '<p><small>You play White · no clock · hints & undo allowed (medal still counts)</small></p>'+
        '<button class="bigbtn" id="startOpp">♟️ Play</button>'+
        '<button class="bigbtn alt" id="cancelOpp">Not yet</button>');
      $('cancelOpp').onclick=hideModal;
      $('startOpp').onclick=function(){hideModal();
        newGame({mode:'campaign',oppIdx:idx,addon:addon,playerColor:'w',
          ai:{depth:opp.depth,blunder:opp.blunder},oppName:opp.name,oppFace:opp.face});};
    };});
  $('opponents').querySelectorAll('[data-theme]').forEach(function(el){
    el.onclick=function(){
      var th=THEMES.filter(function(t){return t.id===el.getAttribute('data-theme');})[0];
      if(!themeUnlocked(th))return;
      save.theme=th.id;persist();renderLists();sfx('select');};});
  // puzzles
  $('puzzleStats').innerHTML='Stars: <b>'+puzzleStarTotal()+' / '+
    ((PUZZLES.length+ADDON_PUZZLES.length)*3)+'</b>';
  var ph=PUZZLES.map(function(pz,i){return puzzleRow(pz,i,false);}).join('');
  ph+='<div class="hero"><h1 style="font-size:21px">🎁 ADD-ON: Puzzle Pack II</h1><p>'+
    (addonPuzzlesUnlocked()?'Bonus mates, earned in-game.':'Unlock: earn 3 puzzle stars.')+'</p></div>';
  ph+=ADDON_PUZZLES.map(function(pz,i){return puzzleRow(pz,i,true);}).join('');
  $('puzzleList').innerHTML=ph;
  $('puzzleList').querySelectorAll('[data-puz]').forEach(function(el){
    el.onclick=function(){
      var idx=parseInt(el.getAttribute('data-puz'),10),addon=el.getAttribute('data-addon')==='1';
      if(addon&&!addonPuzzlesUnlocked())return;
      var pz=(addon?ADDON_PUZZLES:PUZZLES)[idx];
      newGame({mode:'puzzle',puzzleIdx:idx,addon:addon,fen:pz.fen,playerColor:'w',
        ai:{depth:3,blunder:0},oppName:'Puzzle',oppFace:'🧩'});
      $('status').textContent='Mate in '+pz.mate+' — '+pz.hint;
    };});
  renderMenuTrainingOptions();
}
function renderMenuTrainingOptions(){
  var beaten=Object.keys(save.medals).filter(function(k){return save.medals[k]>=2;}).length;
  var lessonsDone=Object.keys(save.trainingDone||{}).length;
  $('menuStats').innerHTML='🪙 <b>'+(save.coins||0)+'</b> coins · Circuit <b>'+beaten+'/12</b> · '+
    'Lessons <b>'+lessonsDone+'/'+LESSONS.length+'</b> · Puzzle stars <b>'+puzzleStarTotal()+'</b>';
  var cards=[
    ['academy','🏛️','Walk the Academy','Grand Hall, Training Wing, Puzzle Gallery, Library — meet everyone in person'],
    ['campaign','🏆','The Midnight Circuit','12 named rivals, story, medals, add-on packs'],
    ['training','🎓','Training Academy','Lessons: moves, tactics, openings, endgames'],
    ['puzzles','🧩','Mate Puzzles','Mate in 1, 2 and 3 — earn stars & coins'],
    ['free','♟️','Free Play','Vs computer (5 levels) or 2 players, optional clock'],
    ['options','⚙️','Options & Add-ons','Difficulty, hints, timers, themes for coins']];
  $('menuCards').innerHTML=cards.map(function(c){
    return '<button class="opp" data-goto="'+c[0]+'"><span class="face">'+c[1]+'</span>'+
      '<span><h3>'+c[2]+'</h3><span class="sub">'+c[3]+'</span></span>'+
      '<span class="right medal">›</span></button>';}).join('');
  $('menuCards').querySelectorAll('[data-goto]').forEach(function(el){
    el.onclick=function(){showTab(el.getAttribute('data-goto'));};});
  $('trainingStats').innerHTML='Lessons done: <b>'+lessonsDone+' / '+LESSONS.length+'</b> · 🪙 <b>'+(save.coins||0)+'</b>';
  var lastCat='',lh='';
  LESSONS.forEach(function(les,i){
    if(les.cat!==lastCat){lastCat=les.cat;
      lh+='<div class="hero"><h1 style="font-size:20px">'+les.cat+'</h1></div>';}
    lh+='<button class="puz" data-lesson="'+i+'"><span>'+(save.trainingDone[i]?'✅':'🎓')+' '+les.name+
      '</span><span class="stars">🪙 '+les.coins+'</span></button>';});
  $('lessonList').innerHTML=lh;
  $('lessonList').querySelectorAll('[data-lesson]').forEach(function(el){
    el.onclick=function(){
      var idx=parseInt(el.getAttribute('data-lesson'),10),les=LESSONS[idx];
      showModal('<div class="face">🎓</div><h2>'+les.name+'</h2><p>'+les.text+'</p>'+
        '<p><small>Reward 🪙 '+les.coins+' coins · wrong moves are taken back with feedback</small></p>'+
        '<button class="bigbtn" id="startLesson">▶ Start lesson</button>'+
        '<button class="bigbtn alt" id="cancelLesson">Not yet</button>');
      $('cancelLesson').onclick=hideModal;
      $('startLesson').onclick=function(){hideModal();
        newGame({mode:'training',lessonIdx:idx,fen:les.fen,playerColor:'w',
          ai:{depth:2,blunder:0},oppName:'Coach',oppFace:'🎓'});
        $('status').textContent=les.text;};};});
  // options
  var o=save.options||{diff:2,hints:true,clock:300};
  $('optionsCard').innerHTML=
    '<label>Default difficulty <select id="optDiff">'+
      DIFFS.map(function(d,i){return '<option value="'+i+'"'+(o.diff===i?' selected':'')+'>'+d.name+' (~'+d.rating+')</option>';}).join('')+'</select></label>'+
    '<label>Hints <select id="optHints"><option value="1"'+(o.hints?' selected':'')+'>On</option>'+
      '<option value="0"'+(!o.hints?' selected':'')+'>Off</option></select></label>'+
    '<label>Sound <select id="optSound"><option value="1"'+(!save.muted?' selected':'')+'>On</option>'+
      '<option value="0"'+(save.muted?' selected':'')+'>Off</option></select></label>'+
    '<label>Default clock <select id="optClock">'+
      [[0,'No clock'],[60,'1 min'],[180,'3 min'],[300,'5 min'],[600,'10 min']].map(function(c){
        return '<option value="'+c[0]+'"'+(o.clock===c[0]?' selected':'')+'>'+c[1]+'</option>';}).join('')+'</select></label>'+
    '<div class="stats">🪙 Balance: <b>'+(save.coins||0)+'</b> coins — earn more in Circuit, Puzzles & Training.</div>'+
    '<button class="bigbtn alt" id="resetSave">🗑 Reset all progress</button>';
  $('optDiff').onchange=function(){save.options.diff=parseInt(this.value,10);persist();syncFreeDefaults();};
  $('optHints').onchange=function(){save.options.hints=this.value==='1';persist();};
  $('optSound').onchange=function(){save.muted=this.value!=='1';persist();
    $('muteBtn').textContent=save.muted?'🔇':'🔊';};
  $('optClock').onchange=function(){save.options.clock=parseInt(this.value,10);persist();syncFreeDefaults();};
  $('resetSave').onclick=function(){
    showModal('<div class="face">🗑</div><h2>Reset progress?</h2><p>Medals, coins, lessons and unlocks will be cleared.</p>'+
      '<button class="bigbtn" id="resetYes">Yes, reset</button><button class="bigbtn alt" id="resetNo">Keep my progress</button>');
    $('resetNo').onclick=hideModal;
    $('resetYes').onclick=function(){try{localStorage.removeItem(SAVE_KEY);localStorage.removeItem(SAVE_BACKUP_KEY);}catch(e){}location.reload();};};
  // themes with coin purchase
  $('themeList').innerHTML=THEMES.map(function(th){
    var un=themeUnlocked(th);
    return '<button class="puz" data-themebuy="'+th.id+'"><span>'+(un?'🎨':'🔒')+' '+th.name+
      (save.theme===th.id?' ✓':'')+'</span><span class="stars" style="font-size:12.5px">'+
      (un?'ADD-ON · unlocked':'ADD-ON · 🪙 '+th.price+' or: '+th.unlock)+'</span></button>';}).join('');
  $('themeList').querySelectorAll('[data-themebuy]').forEach(function(el){
    el.onclick=function(){
      var th=THEMES.filter(function(x){return x.id===el.getAttribute('data-themebuy');})[0];
      if(themeUnlocked(th)){save.theme=th.id;persist();renderLists();sfx('select');return;}
      if((save.coins||0)>=th.price){
        save.coins-=th.price;save.ownedThemes[th.id]=true;save.theme=th.id;persist();renderLists();sfx('win');
      }else{
        showModal('<div class="face">🪙</div><h2>Not enough coins</h2><p>'+th.name+' costs '+th.price+
          ' coins — you have '+(save.coins||0)+'.<br>Or unlock free: '+th.unlock+'</p>'+
          '<button class="bigbtn" id="coinOk">Keep earning</button>');
        $('coinOk').onclick=hideModal;
      }};});
}
function syncFreeDefaults(){
  var o=save.options||{};
  if($('freeDiff'))$('freeDiff').value=String(o.diff!=null?o.diff:2);
  if($('freeClock'))$('freeClock').value=String(o.clock!=null?o.clock:300);
}
function puzzleRow(pz,i,addon){
  var locked=addon&&!addonPuzzlesUnlocked();
  var stars=(addon?save.addonPuzzleStars:save.puzzleStars)[i]||0;
  return '<button class="puz" data-puz="'+i+'" data-addon="'+(addon?1:0)+'"><span>'+
    (locked?'🔒 ':'🧩 ')+pz.name+' <small style="color:var(--mut)">mate in '+pz.mate+'</small></span>'+
    '<span class="stars">'+'★'.repeat(stars)+'☆'.repeat(3-stars)+'</span></button>';
}

/* ---------- controls ---------- */
$('hintBtn').onclick=function(){
  if(!isHumanTurn())return;
  if(save.options&&save.options.hints===false){$('status').textContent='💡 Hints are off in Options.';return;}
  var pick=Chess.findBestMove(G.state,{depth:3,blunder:0});
  if(!pick)return;
  G.selected=pick.move.from;G.legal=legalFrom(pick.move.from);G.hintSq=pick.move.to;
  if(G.mode==='puzzle')G.mistakes++;
  render();$('status').textContent='💡 Try '+pick.san;
};
$('undoBtn').onclick=function(){
  if(!G||!G.history.length)return;
  var steps=G.twoPlayer?1:Math.min(2,G.history.length);
  if(!G.twoPlayer&&G.state.turn!==G.playerColor&&!G.over)return; // AI thinking
  var target=null;
  for(var i=0;i<steps;i++)target=G.history.pop();
  G.state=target.state;G.lastMove=target.lastMove;
  if(G.clocks&&target.clocks)G.clocks=target.clocks;
  G.over=false;G.selected=-1;G.legal=[];G.hintSq=-1;
  if(G.mode==='puzzle')G.mistakes++;
  // rebuild repetition counts
  G.rep={};var s=G.history.length?null:null;
  G.rep[Chess.positionKey(G.state)]=1;
  render();startClock();
};
$('flipBtn').onclick=function(){if(G){G.flipped=!G.flipped;render();}};
$('resignBtn').onclick=function(){
  if(!G||G.over)return;
  var loser=G.twoPlayer?G.state.turn:G.playerColor;
  endGame({over:true,result:loser==='w'?'0-1':'1-0',reason:'resignation'});
};
$('quitBtn').onclick=function(){exitGame();};
$('muteBtn').onclick=function(){
  save.muted=!save.muted;persist();
  $('muteBtn').textContent=save.muted?'🔇':'🔊';};
$('muteBtn').textContent=save.muted?'🔇':'🔊';
$('startFree').onclick=function(){
  var d=DIFFS[parseInt($('freeDiff').value,10)];
  newGame({mode:'free',playerColor:$('freeColor').value,
    ai:{depth:d.depth,blunder:d.blunder},clock:parseInt($('freeClock').value,10)||0,
    oppName:d.name+' AI ('+d.rating+')',oppFace:'🤖'});};
$('start2p').onclick=function(){
  newGame({mode:'free',twoPlayer:true,playerColor:'w',
    clock:parseInt($('freeClock').value,10)||0,oppName:'Player 2',oppFace:'👥'});};

/* ---------- academy integration API (academy-v1) ---------- */
function startOpponent(idx,addon,fromAcademy){
  if(addon?!addonOpponentsUnlocked():idx>=save.unlocked)return false;
  var opp=(addon?ADDON_OPPONENTS:OPPONENTS)[idx];
  if(fromAcademy)currentTab='academy';
  showModal('<div class="face">'+opp.face+'</div><h2>'+opp.name+'</h2>'+
    '<p><b>'+opp.venue+'</b> · Rating '+opp.rating+'</p><p>'+opp.story+'</p>'+
    '<p><small>You play White · no clock · hints & undo allowed (medal still counts)</small></p>'+
    '<button class="bigbtn" id="startOpp">♟️ Play</button>'+
    '<button class="bigbtn alt" id="cancelOpp">Not yet</button>');
  $('cancelOpp').onclick=hideModal;
  $('startOpp').onclick=function(){hideModal();
    newGame({mode:'campaign',oppIdx:idx,addon:addon,playerColor:'w',
      ai:{depth:opp.depth,blunder:opp.blunder},oppName:opp.name,oppFace:opp.face});};
  return true;
}
function startLesson(idx,fromAcademy){
  var les=LESSONS[idx];if(!les)return false;
  if(fromAcademy)currentTab='academy';
  showModal('<div class="face">🎓</div><h2>'+les.name+'</h2><p>'+les.text+'</p>'+
    '<p><small>Reward 🪙 '+les.coins+' coins · wrong moves are taken back with feedback</small></p>'+
    '<button class="bigbtn" id="startLesson">▶ Start lesson</button>'+
    '<button class="bigbtn alt" id="cancelLesson">Not yet</button>');
  $('cancelLesson').onclick=hideModal;
  $('startLesson').onclick=function(){hideModal();
    newGame({mode:'training',lessonIdx:idx,fen:les.fen,playerColor:'w',
      ai:{depth:2,blunder:0},oppName:'Coach',oppFace:'🎓'});
    $('status').textContent=les.text;};
  return true;
}
function startPuzzle(idx,addon,fromAcademy){
  if(addon&&!addonPuzzlesUnlocked())return false;
  var pz=(addon?ADDON_PUZZLES:PUZZLES)[idx];if(!pz)return false;
  if(fromAcademy)currentTab='academy';
  newGame({mode:'puzzle',puzzleIdx:idx,addon:addon,fen:pz.fen,playerColor:'w',
    ai:{depth:3,blunder:0},oppName:'Puzzle',oppFace:'🧩'});
  $('status').textContent='Mate in '+pz.mate+' — '+pz.hint;
  return true;
}
window.MidnightChess={save:save,persist:persist,showTab:showTab,showModal:showModal,hideModal:hideModal,
  startOpponent:startOpponent,startLesson:startLesson,startPuzzle:startPuzzle,
  puzzleStarTotal:puzzleStarTotal,
  data:{opponents:OPPONENTS,addonOpponents:ADDON_OPPONENTS,lessons:LESSONS,
        puzzles:PUZZLES,addonPuzzles:ADDON_PUZZLES,themes:THEMES}};

renderLists();syncFreeDefaults();
if(window.ChessAcademy)window.ChessAcademy.init();

window.__saveNow=function(){try{persist()}catch(e){}};/*save-guard*/
})();
