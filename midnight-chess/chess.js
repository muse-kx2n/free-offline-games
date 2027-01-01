/* Midnight Chess engine — full rules, alpha-beta AI. No dependencies.
   Board: 64-array, index 0=a8 ... 63=h1. Pieces: PNBRQK white, pnbrqk black, null empty. */
(function (global) {
'use strict';
var VALUES = { p:100, n:320, b:330, r:500, q:900, k:20000 };
// Piece-square tables (from White perspective, a8..h1 order rows rank8->rank1)
var PST = {
 p:[0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
 n:[-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
 b:[-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
 r:[0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
 q:[-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
 k:[-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20]
};
function isWhite(p){return p&&p===p.toUpperCase();}
function colorOf(p){return isWhite(p)?'w':'b';}
function opp(c){return c==='w'?'b':'w';}
function sqName(i){return 'abcdefgh'[i%8]+(8-Math.floor(i/8));}
function sqIndex(name){return (8-parseInt(name[1],10))*8+'abcdefgh'.indexOf(name[0]);}

function startState(){
  var back=['r','n','b','q','k','b','n','r'], board=new Array(64).fill(null), i;
  for(i=0;i<8;i++){board[i]=back[i];board[8+i]='p';board[48+i]='P';board[56+i]=back[i].toUpperCase();}
  return {board:board,turn:'w',castling:{K:true,Q:true,k:true,q:true},ep:-1,half:0,full:1};
}
function clone(s){return {board:s.board.slice(),turn:s.turn,castling:{K:s.castling.K,Q:s.castling.Q,k:s.castling.k,q:s.castling.q},ep:s.ep,half:s.half,full:s.full};}
function fromFEN(fen){
  var parts=fen.trim().split(/\s+/), rows=parts[0].split('/'), board=new Array(64).fill(null);
  for(var r=0;r<8;r++){var f=0;for(var j=0;j<rows[r].length;j++){var ch=rows[r][j];
    if(/\d/.test(ch))f+=parseInt(ch,10);else{board[r*8+f]=ch;f++;}}}
  var cast=parts[2]||'-';
  return {board:board,turn:parts[1]||'w',
    castling:{K:cast.indexOf('K')>=0,Q:cast.indexOf('Q')>=0,k:cast.indexOf('k')>=0,q:cast.indexOf('q')>=0},
    ep:(parts[3]&&parts[3]!=='-')?sqIndex(parts[3]):-1,
    half:parseInt(parts[4]||'0',10),full:parseInt(parts[5]||'1',10)};
}
function toFEN(s){
  var out='',r,f,empty;
  for(r=0;r<8;r++){empty=0;for(f=0;f<8;f++){var p=s.board[r*8+f];
    if(!p)empty++;else{if(empty)out+=empty;empty=0;out+=p;}}if(empty)out+=empty;if(r<7)out+='/';}
  var cast=(s.castling.K?'K':'')+(s.castling.Q?'Q':'')+(s.castling.k?'k':'')+(s.castling.q?'q':'');
  return out+' '+s.turn+' '+(cast||'-')+' '+(s.ep>=0?sqName(s.ep):'-')+' '+s.half+' '+s.full;
}
function positionKey(s){return toFEN(s).split(' ').slice(0,4).join(' ');}

function attacked(board,sq,by){
  var r=Math.floor(sq/8),f=sq%8,i,dr,df,nr,nf,p;
  // pawns: white pawns attack upward (decreasing row), so attacker sits one row below target
  var pr = by==='w'? r+1 : r-1;
  if(pr>=0&&pr<8)for(i=-1;i<=1;i+=2){nf=f+i;if(nf>=0&&nf<8&&board[pr*8+nf]===(by==='w'?'P':'p'))return true;}
  var kn=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  for(i=0;i<8;i++){nr=r+kn[i][0];nf=f+kn[i][1];
    if(nr>=0&&nr<8&&nf>=0&&nf<8&&board[nr*8+nf]===(by==='w'?'N':'n'))return true;}
  for(dr=-1;dr<=1;dr++)for(df=-1;df<=1;df++){if(!dr&&!df)continue;nr=r+dr;nf=f+df;
    if(nr>=0&&nr<8&&nf>=0&&nf<8&&board[nr*8+nf]===(by==='w'?'K':'k'))return true;}
  var dirs=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  for(i=0;i<8;i++){nr=r;nf=f;while(true){nr+=dirs[i][0];nf+=dirs[i][1];
    if(nr<0||nr>7||nf<0||nf>7)break;p=board[nr*8+nf];if(!p)continue;
    if(colorOf(p)===by){var t=p.toLowerCase();
      if(i<4&&(t==='r'||t==='q'))return true;
      if(i>=4&&(t==='b'||t==='q'))return true;}
    break;}}
  return false;
}
function kingSq(board,c){return board.indexOf(c==='w'?'K':'k');}
function inCheck(s,c){return attacked(s.board,kingSq(s.board,c),opp(c));}

function pseudoMoves(s){
  var moves=[],board=s.board,turn=s.turn;
  for(var i=0;i<64;i++){var p=board[i];if(!p||colorOf(p)!==turn)continue;
    var t=p.toLowerCase(),r=Math.floor(i/8),f=i%8,dr,df,nr,nf,j,target;
    function add(to,extra){var m={from:i,to:to,piece:p,captured:board[to]||null};if(extra)for(var k in extra)m[k]=extra[k];moves.push(m);}
    if(t==='p'){
      var dir=turn==='w'?-1:1,startRow=turn==='w'?6:1,promoRow=turn==='w'?0:7;
      var one=i+dir*8;
      if(one>=0&&one<64&&!board[one]){
        if(Math.floor(one/8)===promoRow)['q','r','b','n'].forEach(function(pr){add(one,{promotion:turn==='w'?pr.toUpperCase():pr});});
        else add(one);
        var two=i+dir*16;
        if(r===startRow&&!board[two])add(two,{double:true});
      }
      [-1,1].forEach(function(df2){nf=f+df2;nr=r+dir;if(nf<0||nf>7||nr<0||nr>7)return;
        var to=nr*8+nf;
        if(board[to]&&colorOf(board[to])!==turn){
          if(nr===promoRow)['q','r','b','n'].forEach(function(pr){add(to,{promotion:turn==='w'?pr.toUpperCase():pr});});
          else add(to);
        }else if(to===s.ep)add(to,{enPassant:true,captured:turn==='w'?'p':'P'});
      });
    }else if(t==='n'||t==='k'){
      var offs=t==='n'?[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]
                      :[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
      for(j=0;j<offs.length;j++){nr=r+offs[j][0];nf=f+offs[j][1];
        if(nr<0||nr>7||nf<0||nf>7)continue;target=board[nr*8+nf];
        if(!target||colorOf(target)!==turn)add(nr*8+nf);}
      if(t==='k'){ // castling
        var home=turn==='w'?60:4, enemy=opp(turn);
        if(i===home&&!attacked(board,home,enemy)){
          var ks=turn==='w'?'K':'k',qs=turn==='w'?'Q':'q';
          if(s.castling[ks]&&!board[home+1]&&!board[home+2]&&board[home+3]===(turn==='w'?'R':'r')
             &&!attacked(board,home+1,enemy)&&!attacked(board,home+2,enemy))
            add(home+2,{castle:'K'});
          if(s.castling[qs]&&!board[home-1]&&!board[home-2]&&!board[home-3]&&board[home-4]===(turn==='w'?'R':'r')
             &&!attacked(board,home-1,enemy)&&!attacked(board,home-2,enemy))
            add(home-2,{castle:'Q'});
        }
      }
    }else{
      var dirs=[];
      if(t==='b'||t==='q')dirs=dirs.concat([[-1,-1],[-1,1],[1,-1],[1,1]]);
      if(t==='r'||t==='q')dirs=dirs.concat([[-1,0],[1,0],[0,-1],[0,1]]);
      for(j=0;j<dirs.length;j++){nr=r;nf=f;while(true){nr+=dirs[j][0];nf+=dirs[j][1];
        if(nr<0||nr>7||nf<0||nf>7)break;target=board[nr*8+nf];
        if(!target)add(nr*8+nf);
        else{if(colorOf(target)!==turn)add(nr*8+nf);break;}}}
    }
  }
  return moves;
}
function applyMove(s,m){
  var n=clone(s),board=n.board,p=board[m.from];
  n.ep=-1;
  if(m.enPassant)board[m.to+(s.turn==='w'?8:-8)]=null;
  board[m.to]=m.promotion||p;board[m.from]=null;
  if(m.castle==='K'){board[m.to-1]=board[m.to+1];board[m.to+1]=null;}
  if(m.castle==='Q'){board[m.to+1]=board[m.to-2];board[m.to-2]=null;}
  if(m.double)n.ep=(m.from+m.to)/2;
  if(p==='K'){n.castling.K=n.castling.Q=false;}
  if(p==='k'){n.castling.k=n.castling.q=false;}
  if(m.from===63||m.to===63)n.castling.K=false;
  if(m.from===56||m.to===56)n.castling.Q=false;
  if(m.from===7||m.to===7)n.castling.k=false;
  if(m.from===0||m.to===0)n.castling.q=false;
  n.half=(p.toLowerCase()==='p'||m.captured)?0:s.half+1;
  if(s.turn==='b')n.full=s.full+1;
  n.turn=opp(s.turn);
  return n;
}
function legalMoves(s){
  return pseudoMoves(s).filter(function(m){
    var n=applyMove(s,m);return !inCheck(n,s.turn);});
}
function insufficientMaterial(board){
  var pieces=board.filter(Boolean).map(function(p){return p.toLowerCase();});
  if(pieces.some(function(t){return t==='p'||t==='r'||t==='q';}))return false;
  var minors=pieces.filter(function(t){return t==='b'||t==='n';});
  return minors.length<=1;
}
function gameStatus(s,repCount){
  var moves=legalMoves(s),check=inCheck(s,s.turn);
  if(moves.length===0)return check?{over:true,result:s.turn==='w'?'0-1':'1-0',reason:'checkmate'}
                                   :{over:true,result:'1/2-1/2',reason:'stalemate'};
  if(s.half>=100)return {over:true,result:'1/2-1/2',reason:'fifty-move rule'};
  if(insufficientMaterial(s.board))return {over:true,result:'1/2-1/2',reason:'insufficient material'};
  if(repCount>=3)return {over:true,result:'1/2-1/2',reason:'threefold repetition'};
  return {over:false,check:check,moves:moves.length};
}
function moveToSAN(s,m){
  if(m.castle)return (m.castle==='K'?'O-O':'O-O-O')+sanSuffix(s,m);
  var t=m.piece.toLowerCase(),san='';
  if(t==='p'){
    if(m.captured)san+='abcdefgh'[m.from%8]+'x';
    san+=sqName(m.to);
    if(m.promotion)san+='='+m.promotion.toUpperCase();
  }else{
    san+=t.toUpperCase();
    var others=legalMoves(s).filter(function(x){return x.to===m.to&&x.from!==m.from&&x.piece===m.piece;});
    if(others.length){
      var sameFile=others.some(function(x){return x.from%8===m.from%8;});
      var sameRank=others.some(function(x){return Math.floor(x.from/8)===Math.floor(m.from/8);});
      if(!sameFile)san+='abcdefgh'[m.from%8];
      else if(!sameRank)san+=(8-Math.floor(m.from/8));
      else san+=sqName(m.from);
    }
    if(m.captured)san+='x';
    san+=sqName(m.to);
  }
  return san+sanSuffix(s,m);
}
function sanSuffix(s,m){
  var n=applyMove(s,m);
  if(!inCheck(n,n.turn))return '';
  return legalMoves(n).length===0?'#':'+';
}
function evaluate(s){ // centipawns, White perspective
  var score=0;
  for(var i=0;i<64;i++){var p=s.board[i];if(!p)continue;var t=p.toLowerCase();
    if(isWhite(p))score+=VALUES[t]+PST[t][i];
    else score-=VALUES[t]+PST[t][(7-Math.floor(i/8))*8+(i%8)];}
  return score;
}
function orderMoves(moves){
  return moves.sort(function(a,b){
    var sa=a.captured?10*VALUES[a.captured.toLowerCase()]-VALUES[a.piece.toLowerCase()]/10:0;
    var sb=b.captured?10*VALUES[b.captured.toLowerCase()]-VALUES[b.piece.toLowerCase()]/10:0;
    if(a.promotion)sa+=900;if(b.promotion)sb+=900;
    return sb-sa;});
}
function quiesce(s,alpha,beta,ply){
  var stand=(s.turn==='w'?1:-1)*evaluate(s);
  if(stand>=beta)return beta;
  if(stand>alpha)alpha=stand;
  if(ply>8)return alpha;
  var caps=orderMoves(legalMoves(s).filter(function(m){return m.captured||m.promotion;}));
  for(var i=0;i<caps.length;i++){
    var sc=-quiesce(applyMove(s,caps[i]),-beta,-alpha,ply+1);
    if(sc>=beta)return beta;
    if(sc>alpha)alpha=sc;
  }
  return alpha;
}
function search(s,depth,alpha,beta,ply){
  if(depth===0)return quiesce(s,alpha,beta,ply);
  var moves=orderMoves(legalMoves(s));
  if(moves.length===0){
    if(inCheck(s,s.turn))return -100000+ply; // mate, prefer faster
    return 0;
  }
  if(s.half>=100||insufficientMaterial(s.board))return 0;
  var best=-Infinity;
  for(var i=0;i<moves.length;i++){
    var sc=-search(applyMove(s,moves[i]),depth-1,-beta,-alpha,ply+1);
    if(sc>best)best=sc;
    if(sc>alpha)alpha=sc;
    if(alpha>=beta)break;
  }
  return best;
}
/* AI: depth by level, blunderRate 0..1 picks a suboptimal move sometimes (easy levels).
   Returns {move, score, san} or null if no legal moves. */
function findBestMove(s,opts){
  opts=opts||{};var depth=opts.depth||2,blunder=opts.blunder||0;
  var moves=orderMoves(legalMoves(s));
  if(!moves.length)return null;
  var scored=moves.map(function(m){
    return {move:m,score:-search(applyMove(s,m),depth-1,-Infinity,Infinity,1)};});
  scored.sort(function(a,b){return b.score-a.score;});
  var pick=scored[0];
  if(blunder>0&&scored.length>1&&Math.random()<blunder){
    var pool=scored.filter(function(x){return x.score>scored[0].score-350;});
    if(pool.length>1)pick=pool[Math.floor(Math.random()*pool.length)];
  }
  pick.san=moveToSAN(s,pick.move);
  return pick;
}
function perft(s,depth){
  if(depth===0)return 1;
  var moves=legalMoves(s),nodes=0;
  for(var i=0;i<moves.length;i++)nodes+=perft(applyMove(s,moves[i]),depth-1);
  return nodes;
}
var Chess={startState:startState,fromFEN:fromFEN,toFEN:toFEN,positionKey:positionKey,
  legalMoves:legalMoves,applyMove:applyMove,inCheck:inCheck,gameStatus:gameStatus,
  moveToSAN:moveToSAN,evaluate:evaluate,findBestMove:findBestMove,perft:perft,
  sqName:sqName,sqIndex:sqIndex,VALUES:VALUES,clone:clone};
if(typeof module!=='undefined'&&module.exports)module.exports=Chess;
global.Chess=Chess;
})(typeof window!=='undefined'?window:globalThis);
