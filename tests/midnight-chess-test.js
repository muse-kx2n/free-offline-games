const C=require('../files/arcade/midnight-chess/chess.js');
let pass=0,fail=0;
function ok(name,cond){if(cond){pass++;console.log('PASS',name);}else{fail++;console.log('FAIL',name);}}
function play(s,sans){ // find move by SAN
  for(const san of sans){const m=C.legalMoves(s).find(m=>C.moveToSAN(s,m)===san);
    if(!m)throw new Error('no move '+san+' in '+C.toFEN(s));s=C.applyMove(s,m);}return s;}
const start=C.startState();
ok('perft1=20',C.perft(start,1)===20);
ok('perft2=400',C.perft(start,2)===400);
ok('perft3=8902',C.perft(start,3)===8902);
ok('kiwipete perft2=2039',C.perft(C.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'),2)===2039);
ok('kiwipete perft3=97862',C.perft(C.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'),3)===97862);
// fool's mate
let s=play(start,['f3','e5','g4','Qh4#']);
ok('fools mate checkmate',C.gameStatus(s).reason==='checkmate'&&C.gameStatus(s).result==='0-1');
// castling both sides
s=play(start,['e4','e5','Nf3','Nc6','Bc4','Bc5','O-O','Nf6']);
ok('kingside castle',s.board[C.sqIndex('g1')]==='K'&&s.board[C.sqIndex('f1')]==='R');
s=play(start,['d4','d5','Nc3','Nc6','Bf4','Bf5','Qd2','Qd7','O-O-O','O-O-O']);
ok('queenside castle both',s.board[C.sqIndex('c1')]==='K'&&s.board[C.sqIndex('c8')]==='k');
// castling through check illegal
s=C.fromFEN('4k3/8/8/8/8/8/5r2/4K2R w K - 0 1');
ok('no castle through check',!C.legalMoves(s).some(m=>m.castle));
// en passant
s=play(start,['e4','a6','e5','d5','exd6']);
ok('en passant capture',s.board[C.sqIndex('d6')]==='P'&&!s.board[C.sqIndex('d5')]);
// en passant pin illegal (classic)
s=C.fromFEN('8/8/8/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
s=play(s,['e4']);
ok('ep pin: fxe3 illegal',!C.legalMoves(s).some(m=>C.moveToSAN(s,m)==='fxe3'));
// promotion
s=C.fromFEN('8/P7/8/8/8/8/k1K5/8 w - - 0 1');
ok('4 promotions',C.legalMoves(s).filter(m=>m.promotion).length===4);
s=play(s,['a8=Q#']);
ok('promotion to queen mate',s.board[C.sqIndex('a8')]==='Q'&&C.gameStatus(s).reason==='checkmate');
// stalemate
s=C.fromFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
ok('stalemate',C.gameStatus(s).reason==='stalemate');
// insufficient material
ok('K vs K draw',C.gameStatus(C.fromFEN('8/8/4k3/8/8/4K3/8/8 w - - 0 1')).reason==='insufficient material');
ok('K+B vs K draw',C.gameStatus(C.fromFEN('8/8/4k3/8/8/4K3/8/2B5 w - - 0 1')).reason==='insufficient material');
// fifty move
ok('fifty-move',C.gameStatus(C.fromFEN('8/8/4k3/8/8/4K3/8/7R w - - 100 60')).reason==='fifty-move rule');
// SAN disambiguation
s=C.fromFEN('8/8/8/8/8/2N3N1/8/4K2k w - - 0 1');
ok('SAN disambiguation',C.legalMoves(s).some(m=>C.moveToSAN(s,m)==='Nce2+'));
// AI mate in 1
s=C.fromFEN('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
let pick=C.findBestMove(s,{depth:2,blunder:0});
ok('AI finds mate in 1 ('+pick.san+')',pick.san.endsWith('#'));
// AI wins queen
s=C.fromFEN('4k3/8/8/4q3/8/8/8/4R1K1 w - - 0 1');
pick=C.findBestMove(s,{depth:2,blunder:0});
ok('AI captures hanging queen ('+pick.san+')',pick.san==='Rxe5+');
// puzzles: forced mate in N (player white, any defense)
function mateIn(s,n){ // white to move, mate within n white moves
  return C.legalMoves(s).some(m=>{
    const n1=C.applyMove(s,m),st=C.gameStatus(n1);
    if(st.over)return st.reason==='checkmate';
    if(n===1)return false;
    const replies=C.legalMoves(n1);
    return replies.length>0&&replies.every(r=>{
      const n2=C.applyMove(n1,r);
      return !C.gameStatus(n2).over&&mateIn(n2,n-1);});
  });}
const puzzles=[
 ['Back-Rank',1,'6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'],
 ['Scholar',1,'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1'],
 ['Smothered',1,'6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1'],
 ['Ladder&Bishop',2,'6k1/1b3ppp/8/8/8/8/R7/R5K1 w - - 0 1'],
 ['Mirror Ladder',2,'1k6/ppp3b1/8/8/8/8/7R/1K5R w - - 0 1'],
 ['Queen+Rook',2,'2b3k1/5ppp/8/8/8/8/R7/3Q2K1 w - - 0 1'],
 ['Triple',3,'1k1r1b2/ppp5/8/8/8/8/8/1K1Q1R1R w - - 0 1'],
 ['Mirror Triple',3,'1k1r1b2/ppp5/8/8/8/8/8/1K1Q2RR w - - 0 1'],
 ['Grand Ladder',3,'2b1r1k1/5ppp/8/8/8/8/8/R1R1Q1K1 w - - 0 1'],
 ['Addon Smothered',1,'6rk/6pp/3N4/8/8/8/8/6K1 w - - 0 1'],
 ['Addon Double Ladder',2,'6k1/1b3ppp/8/8/8/8/R7/2R3K1 w - - 0 1'],
 ['Addon Queens Ladder',2,'2b3k1/5ppp/8/8/8/8/8/R2Q2K1 w - - 0 1'],
 ['Addon Final',3,'2b1r1k1/5ppp/8/8/8/8/8/1RR1Q1K1 w - - 0 1']];
for(const [name,n,fen] of puzzles)ok('puzzle '+name+' mate in '+n,mateIn(C.fromFEN(fen),n));
// FEN round trip
ok('FEN roundtrip',C.toFEN(C.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'))==='r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
// AI vs AI smoke: depth2 game terminates legally
s=start;let plies=0;
while(!C.gameStatus(s).over&&plies<200){const p=C.findBestMove(s,{depth:2,blunder:.1});if(!p)break;s=C.applyMove(s,p.move);plies++;}
ok('AI vs AI smoke ('+plies+' plies, '+C.gameStatus(s).reason+')',plies>10);

// ---- Academy world tests (academy-v1) ----
const A=require('../files/arcade/midnight-chess/academy.js');
const DATA={opponents:Array.from({length:12},(_,i)=>({name:'Opp'+(i+1),face:'♟️',rating:500+i*100})),
 addonOpponents:Array.from({length:4},(_,i)=>({name:'CW'+i,face:'🤖',rating:2000})),
 lessons:Array.from({length:12},(_,i)=>({name:'Lesson'+i})),
 puzzles:Array.from({length:9},(_,i)=>({name:'Puz'+i,mate:1})),
 addonPuzzles:Array.from({length:4},(_,i)=>({name:'APuz'+i,mate:2}))};
// migration preserves earned progress
let mig=A.migrateSave(JSON.stringify({unlocked:7,coins:432,theme:'emerald',medals:{0:3,5:2},ownedThemes:{emerald:true},wins:9}),null);
ok('migration preserves circuit/coins/theme',mig.save.unlocked===7&&mig.save.coins===432&&mig.save.theme==='emerald'&&mig.save.medals[5]===2&&mig.save.wins===9);
ok('migration adds academy+schema',mig.save.schema===2&&mig.save.academy.x===840&&mig.save.academy.version===1);
let mig2=A.migrateSave(JSON.stringify(mig.save),null);
ok('migration round-trip idempotent',JSON.stringify(mig2.save)===JSON.stringify(mig.save));
// corrupt main save recovers from backup
let rec=A.migrateSave('{corrupt!!',JSON.stringify({unlocked:4,coins:99,medals:{2:2}}));
ok('corrupt save recovers from backup',rec.recovered&&rec.save.unlocked===4&&rec.save.coins===99);
let fresh=A.migrateSave(null,null);
ok('fresh save defaults',fresh.save.unlocked===1&&fresh.save.coins===0&&fresh.save.theme==='walnut');
// room unlocks by circuit progress
ok('tournament locked before Twins',!A.roomUnlocked(A.roomById('tournament'),{unlocked:6}));
ok('tournament opens after Twins',A.roomUnlocked(A.roomById('tournament'),{unlocked:7}));
ok('grand/training/puzzle/library/club open', ['grand','training','puzzle','library','club'].every(id=>A.roomUnlocked(A.roomById(id),{unlocked:1})));
ok('roomAt entrance is grand hall',A.roomAt(840,1075).id==='grand');
// locked tournament door blocks movement, unlocked lets avatar through
let pos={x:840,y:600}; A.moveAvatar(pos,0,-90,A.buildWalls({unlocked:1}),16);
ok('barred tournament door blocks avatar',pos.y>549);
pos={x:840,y:600}; A.moveAvatar(pos,0,-90,A.buildWalls({unlocked:7}),16);
ok('open tournament door lets avatar through',pos.y<540);
pos={x:840,y:1075}; A.moveAvatar(pos,0,500,A.buildWalls({unlocked:1}),16);
ok('outer wall contains avatar',pos.y<=1180-40);
// interactables: counts, locks, NPCs
let items=A.buildInteractables(DATA,{unlocked:1,medals:{},puzzleStars:{},trainingDone:{}});
ok('interactables cover all modes',items.filter(i=>i.kind==='opponent'&&!i.addon).length===12
 &&items.filter(i=>i.kind==='lesson').length===12&&items.filter(i=>i.kind==='puzzle'&&!i.addon).length===9
 &&items.some(i=>i.kind==='coach')&&items.some(i=>i.kind==='shop')&&items.some(i=>i.kind==='trophy')
 &&items.some(i=>i.kind==='free')&&items.some(i=>i.kind==='twoplayer'));
ok('first rival open, second locked',!items.find(i=>i.id==='opp-0').locked&&items.find(i=>i.id==='opp-1').locked);
ok('clockwork locked before Twins',items.filter(i=>i.addon&&i.kind==='opponent').every(i=>i.locked&&i.reason));
ok('puzzle pack II locked under 3 stars',items.filter(i=>i.addon&&i.kind==='puzzle').every(i=>i.locked));
let items2=A.buildInteractables(DATA,{unlocked:7,medals:{0:3,1:2,2:2,3:2,4:2,5:2},puzzleStars:{0:3},trainingDone:{0:true}});
ok('clockwork+puzzle pack unlock earned',items2.filter(i=>i.addon).every(i=>!i.locked));
ok('lesson done flag from save',items2.find(i=>i.id==='lesson-0').done===true);
// nearest interactable flow
let pip=items.find(i=>i.id==='opp-0');
ok('nearest finds Pip at his board',A.nearestInteractable(items,pip.x,pip.y+40,105).id==='opp-0');
ok('nearest null when far from everything',A.nearestInteractable(items,840,1075,40)===null);
// next-objective tutorial hint progression
ok('objective starts at first rival',A.nextObjective(DATA,{unlocked:1,medals:{}}).targetId==='opp-0');
ok('objective advances after win',A.nextObjective(DATA,{unlocked:2,medals:{0:2}}).targetId==='opp-1');
let allBeaten={unlocked:12,medals:{},trainingDone:{},puzzleStars:{}};
for(let i=0;i<12;i++)allBeaten.medals[i]=2;
ok('objective falls to lessons after circuit',A.nextObjective(DATA,allBeaten).kind==='lesson');
for(let i=0;i<12;i++)allBeaten.trainingDone[i]=true;
ok('objective falls to puzzles after lessons',A.nextObjective(DATA,allBeaten).kind==='puzzle');

console.log('\n'+pass+' PASS, '+fail+' FAIL');
process.exit(fail?1:0);
