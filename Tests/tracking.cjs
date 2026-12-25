'use strict';
const assert=require('node:assert/strict');
const {camera}=require('./moves.cjs');
global.window=global;
require('../Web/rules.js');
require('../Web/vision.js');
require('../Web/tracking.js');
const game=new Chess();
const pieces=()=>Object.fromEntries(game.board().flat().filter(Boolean).map(p=>[p.square,p.color]));
const board=pieces(),legal=game.moves({verbose:true});
game.move('e4');
const after=pieces();
function checkFit(found,pic,max=2){
 assert.ok(found,'Expected a chessboard');
 assert.ok(found.matched>=26,'Not enough intersections');
 found.corners.forEach((p,i)=>{
  const target=pic.corners[(i+(pic.corners[0].y>pic.corners[2].y?2:0))%4];
  const d=Math.hypot(p.x-target.x,p.y-target.y);
  assert.ok(d<max,'Corner '+i+' off by '+d+' pixels')
 });
}
function sample(pic,lock,flip){
 const corners=flip?lock.corners.slice(2).concat(lock.corners.slice(0,2)):lock.corners;
 return Vision.sample(pic.frame,corners)
}
let located=0,tracked=0,maximum=0;
for(const flip of [false,true])for(const tilt of [0,.12,.21,.38,.56]){
 const base=camera(board,{flip,tilt,noise:11,offset:-5});
 const found=GridTracker.locate(base.frame);
 checkFit(found,base);located++;
 let lock=GridTracker.lock(base.frame,found.corners);
 const reference=sample(base,lock,flip);
 for(let i=0;i<12;i++){
  const moved=i>=8;
  const pic=camera(moved?after:board,{dx:Math.round(22*Math.sin(.5*i)),dy:Math.round(10*Math.sin(.6*i)),
   flip,tilt:tilt+.025*Math.sin(i*.3),noise:16,seed:132+i,shade:12,gain:.95});
  const start=performance.now();
  lock=GridTracker.track(pic.frame,lock);
  maximum=Math.max(maximum,performance.now()-start);
  checkFit(lock,pic);tracked++;
  const decision=Vision.detect(reference,sample(pic,lock,flip),legal);
  assert.equal(decision.reason,moved?'ok':'no-change');
  if(moved)assert.equal(decision.move.lan,'e2e4');
 }
}
const blank=camera(board).frame;
blank.data.fill(75);
const first=camera(board);
assert.equal(GridTracker.locate(blank),null);
assert.equal(GridTracker.lock(blank,first.corners),null);
assert.equal(GridTracker.track(blank,GridTracker.lock(first.frame,first.corners)),null);
let seed=132;
for(let n=0;n<blank.data.length;n++)blank.data[n]=(seed=(Math.imul(1664525,seed)+1013904223)>>>0)>>>24;
assert.equal(GridTracker.locate(blank),null);
console.log({located,tracked,maxTrackingMs:+maximum.toFixed(2),emptyAndNoiseRejected:true});
