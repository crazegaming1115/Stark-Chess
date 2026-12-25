'use strict';
// Offline study material and UCI output processing. No device or UI dependencies.
(function(root){
 const openings=[
  ['Italian Game','w','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4'],
  ['Queen’s Gambit','w','d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3'],
  ['Ruy Lopez','w','e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'],
  ['London System','w','d4 d5 Nf3 Nf6 Bf4 e6 e3 Bd6 Bg3'],
  ['Sicilian Defense','b','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
  ['Caro-Kann Defense','b','e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5'],
  ['French Defense','b','e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6'],
  ['King’s Indian Defense','b','d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O']
 ].map(([name,side,line],i)=>({id:'open'+i,name,side,line:line.split(' '),type:'line'}));
 const mates=[
  ['Back rank','6k1/5ppp/8/8/8/8/6PP/4R1K1 w - - 0 1'],
  ['Open diagonal','rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2'],
  ['No escape','6rk/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1'],
  ['A quiet corner','7k/6pp/8/8/8/2B5/6PP/4Q1K1 w - - 0 1'],
  ['The long file','r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1'],
  ['A step away','7k/5Ppp/8/8/8/8/6PP/6K1 w - - 0 1'],
  ['Double pressure','r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'],
  ['The open file','5rk1/5ppp/8/8/3q4/2b5/5PPP/6K1 b - - 0 1'],
  ['Last defender','6k1/8/6K1/8/8/8/8/2R5 w - - 0 1'],
  ['Queen sacrifice','rn1q1bnr/ppp1kB1p/3p2p1/4N3/4P3/2N5/PPPP1PPP/R1BbK2R w KQ - 1 7']
 ].map(([name,fen],i)=>({id:'mate'+i,name,fen,side:fen.split(' ')[1],type:'mate'}));
 const names={k:'King',q:'Queen',r:'Rook',b:'Bishop',n:'Knight',p:'Pawn'};
 const notation=m=>m.from+m.to+(m.promotion||'');
 function opening(moves){
  const san=moves.map(m=>m.san);
  let score=0,label='';
  for(const row of openings){
   let n=0;
   while(n<row.line.length&&san[n]===row.line[n])n++;
   const limit={'Italian Game':5,'Queen’s Gambit':3,'Ruy Lopez':5,'London System':5,'King’s Indian Defense':6}[row.name]||2;
   if(n>score&&n>=limit){score=n;label=row.name}
  }
  return label
 }
 function spoken(move){
  if(move.flags.includes('k'))return 'Castle kingside.';
  if(move.flags.includes('q'))return 'Castle queenside.';
  const square=s=>s[0].toUpperCase()+' '+s[1];
  return names[move.piece]+' '+square(move.from)+' to '+square(move.to)+
   (move.promotion?', promote to '+names[move.promotion].toLowerCase():'')+'.'
 }
 function title(m){
  if(m.flags.includes('k'))return 'Castle kingside';
  if(m.flags.includes('q'))return 'Castle queenside';
  return names[m.piece]+(m.captured?' takes ':' to ')+m.to+(m.promotion?' = '+m.promotion.toUpperCase():'')
 }
 function parseInfo(data){
  const m=/^info depth (\d+)\b.*?\bmultipv (\d+) score (cp|mate) (-?\d+)\b.*?\bpv (.+)$/.exec(data);
  if(!m||/\b(?:lowerbound|upperbound)\b/.test(data))return null;
  const pv=m[5].trim().split(/\s+/).slice(0,8);
  if(!/^[a-h][1-8][a-h][1-8][nbrq]?$/.test(pv[0]))return null;
  return {depth:+m[1],rank:+m[2],unit:m[3],score:+m[4],pv}
 }
 function evaluation(info,turn){
  if(!info||info.score===undefined)return {value:'—',description:'No score',fraction:.5};
  const val=info.score*(turn==='w'?1:-1);
  if(info.unit==='mate'){
   const label=(val>0?'White':'Black')+' mates in '+Math.abs(val);
   return {value:(val>0?'+':'−')+'M'+Math.abs(val),description:label,fraction:val>0?.99:.01}
  }
  return {value:(val>0?'+':val<0?'−':'')+(Math.abs(val)/100).toFixed(2),
   description:Math.abs(val)<20?'Even':(val>0?'White':'Black')+' ahead',fraction:.5+Math.tanh(val/430)*.47}
 }
 function lines(fen,uci,records){
  const all=[...records.values()].filter(row=>row.pv.length);
  // A timed search often reports the first line of the next depth before
  // stopping. Keep the two latest distinct alternatives, with their depths.
  const newest=all.sort((a,b)=>b.depth-a.depth||a.rank-b.rank);
  const best=newest.find(row=>row.pv[0]===uci);
  const deepest=newest[0]?.depth||0;
  const ordered=[best||{pv:[uci]},...newest.filter(r=>r.depth>=deepest-2&&r.pv[0]!==uci)];
  const entries=[],seen=new Set();
  for(const row of ordered){
   if(seen.has(row.pv[0]))continue;
   const g=new Chess(fen),moves=[];
   for(const u of row.pv){
    try{moves.push(g.move(u))}catch{break}
   }
   if(!moves.length)continue;
   const move=moves[0];
   entries.push({move,moves,info:row,score:evaluation(row,move.color)});
   seen.add(row.pv[0]);
   if(entries.length===3)break
  }
  return entries
 }
 // Position facts appear only in the optional analysis panel. Speech uses
 // spoken(move) exclusively and never reads the panel.
 function facts(row){
  const move=row.move,game=new Chess(move.after),list=[];
  if(game.isCheckmate())return ['Checkmate'];
  if(move.flags.includes('e'))list.push('En passant');
  else if(move.captured)list.push('Captures the '+names[move.captured].toLowerCase()+' on '+move.to);
  if(game.inCheck())list.push('Check');
  if(move.promotion)list.push('Promotes to '+names[move.promotion].toLowerCase());
  const attacked=game.board().flat().filter(p=>p&&p.color!==move.color&&!['k','p'].includes(p.type)
    &&game.attackers(p.square,move.color).includes(move.to));
  if(attacked.length)list.push('Attacks '+attacked.map(p=>names[p.type].toLowerCase()+' on '+p.square).join(' and '));
  if(row.moves[1])list.push('Expected reply '+row.moves[1].san);
  return list
 }
 function replay(start,moves){
  const g=new Chess(start);
  for(const code of moves)g.move(code);
  return g
 }
 function archive(items,game){
  if(!game.moves.length&&!game.custom)return items;
  const same=x=>x.initial===game.initial&&x.moves.join(' ')===game.moves.join(' ');
  const id=items.find(same)?.id||game.id;
  return [{...game,id},...items.filter(x=>!same(x)&&x.id!==id)].slice(0,40)
 }
 root.Studio=Object.freeze({openings,mates,opening,spoken,title,parseInfo,evaluation,lines,facts,replay,archive,notation});
})(typeof window!=='undefined'?window:globalThis);
