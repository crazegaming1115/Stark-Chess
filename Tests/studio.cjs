'use strict';
const assert=require('node:assert/strict');
global.window=global;require('../Web/rules.js');require('../Web/studio.js');
const fresh=new Chess().fen();
for(const item of Studio.mates){
 const g=new Chess(item.fen);
 const king=g.findPiece({type:'k',color:g.turn()==='w'?'b':'w'})[0];
 assert.ok(!g.isAttacked(king,g.turn()),'Opponent is in check at start of '+item.name);
 const answers=g.moves({verbose:true}).filter(m=>m.san.endsWith('#'));
 assert.ok(answers.length>0,item.name+' must have a mate');
 for(const m of answers){
  assert.ok(new Chess(m.after).isCheckmate());
  assert.ok(!/check|mate|advice|white|black/i.test(Studio.spoken(m)))
 }
}
for(const item of Studio.openings){
 const completed=Studio.replay(fresh,item.line);
 const history=completed.history({verbose:true});
 assert.equal(Studio.opening(history),item.name);
 assert.equal(history.at(-1).color,item.side);
 assert.equal(Studio.replay(fresh,history.map(Studio.notation)).fen(),completed.fen())
}
const history=Studio.replay(fresh,['f3','e5','g4','Qh4#']).history({verbose:true});
assert.equal(Studio.spoken(history[3]),'Queen D 8 to H 4.');
assert.equal(Studio.spoken(new Chess().move('Nf3')),'Knight G 1 to F 3.');
const results=new Map();
for(const log of [
 'info depth 12 seldepth 18 multipv 1 score cp 28 nodes 243 time 80 pv e2e4 e7e5',
 'info depth 12 seldepth 18 multipv 2 score cp 24 nodes 243 time 80 pv d2d4 d7d5',
 'info depth 12 seldepth 18 multipv 3 score cp 22 nodes 243 time 80 pv g1f3 d7d5',
 'info depth 13 seldepth 19 multipv 1 score cp 30 nodes 315 time 100 pv e2e4 c7c5',
 'info depth 13 seldepth 23 multipv 2 score cp 28 upperbound nodes 321 time 100 pv c2c4'
]){
 const row=Studio.parseInfo(log);if(row)results.set(row.depth+':'+row.rank,row)
}
const rows=Studio.lines(fresh,'e2e4',results);
assert.deepEqual(rows.map(r=>r.move.san),['e4','d4','Nf3']);
assert.equal(rows[0].score.value,'+0.30');
assert.equal(Studio.evaluation(rows[0].info,'b').value,'−0.30');
assert.equal(Studio.evaluation({unit:'mate',score:1},'b').value,'−M1');
const current={id:'session1',moves:['e2e4'],initial:fresh};
let shelf=Studio.archive([],current);
shelf=Studio.archive(shelf,{...current,id:'session2'});
assert.equal(shelf.length,1);
assert.equal(shelf[0].id,'session1');
assert.equal(Studio.archive(shelf,{initial:fresh,moves:[]}).length,1);
console.log('10 mate exercises, 8 opening lines, replay, scoring, alternatives and move-only speech passed.');
