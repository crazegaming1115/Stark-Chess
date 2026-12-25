/* Deterministic end-to-end perception checks. Synthetic images only. */
'use strict';
const assert=require('node:assert/strict');
const {camera}=require('./moves.cjs');
global.window=global;
for(const name of ['rules','vision','tracking','sight'])require('../Web/'+name+'.js');
const pieces=g=>Object.fromEntries(g.board().flat().filter(Boolean).map(p=>[p.square,p.color]));
function scene(g,flip,options={}){
 const pic=camera(g instanceof Chess?pieces(g):g,{noise:9,flip,...options});
 return {pic,sample:Vision.sample(pic.frame,pic.corners)}
}
const first=new Chess(),start=Sight.layout(first.board()),moves=first.moves({verbose:true});
const choose=(a,b,layout,legal,flip)=>Sight.resolve(a,b,layout,legal,flip,Vision.detect(a,b,legal));
let openings=0,steady=0,aligned=0,correct=0,auto=0,declined=0;
for(const flip of [false,true]){
 for(const tilt of [0,.18,.39,.56]){
  const {pic}=scene(first,flip,{tilt,noise:15});
  const found=GridTracker.locate(pic.frame);
  assert.ok(found);
  const match=Sight.match(Vision.sample(pic.frame,found.corners),start,true);
  assert.ok(match);
  assert.equal(match.flip,flip);aligned++;
 }
 const a=scene(first,flip,{dx:-19}).sample;
 for(const m of moves){
  const g=new Chess();g.move(m);
  const {pic,sample:b}=scene(g,flip,{dx:20,dy:9,gain:.91,shade:10,noise:11,tilt:.37});
  assert.equal(Sight.match(b,start,true),null,'Do not take an advanced piece as a fresh starting setup');
  const result=choose(a,b,start,moves,flip);
  assert.equal(result.move?.lan,m.lan);
  assert.ok(!result.review&&result.confidence>=.8,'Both detectors should agree on '+m.lan);
  openings++;
 }
 const empty=scene({},flip).sample;
 assert.equal(Sight.match(empty,start,true),null);
 const base=pieces(first),lift={...base};delete lift.e2;
 const blocked=[
  scene(first,flip,{hand:true}),scene(lift,flip),scene({...lift,e4:'w',d4:'w'},flip),
  scene({...lift,f4:'w'},flip),scene({},flip),
  scene(first,flip,{tilt:.4,dx:32,shade:19,offset:-9,noise:17})
 ];
 for(const {sample:b} of blocked){
  const r=choose(a,b,start,moves,flip);
  assert.ok(!r.move||r.review||r.confidence<.8,'Unsettled frame accepted');steady++
 }
}
// New piece types, captures and perspective shifts in several actual legal games.
let random=544;
const next=()=>((random=(Math.imul(1664525,random)+1013904223)>>>0)/4294967296);
for(let n=0;n<4;n++){
 const g=new Chess(),flip=!!(n&1);
 for(let k=0;k<32&&!g.isGameOver();k++){
  const legal=g.moves({verbose:true}),move=legal[Math.floor(next()*legal.length)];
  const layout=Sight.layout(g.board());
  const {sample:a}=scene(g,flip,{dx:-10,tilt:.1+next()*.25});
  const opts={noise:13,seed:k,gain:.9+next()*.12,shade:8,dx:next()*48-24,tilt:.11+next()*.32};
  const still=choose(a,scene(g,flip,opts).sample,layout,legal,flip);
  assert.equal(still.move,null);steady++;
  g.move(move);
  const result=choose(a,scene(g,flip,opts).sample,layout,legal,flip);
  if(!result.move){declined++;continue}
  assert.equal(result.move.lan,move.lan);correct++;
  if(!result.review&&result.confidence>=.8)auto++
 }
}
assert.ok(auto>=.9*(correct+declined),'Unexpected drop in clear-move coverage');
console.log({aligned,openings,steady,correct,auto,declined});
