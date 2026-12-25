// Run: node Tests/moves.cjs Web/vision.js Web/rules.js
// Uses an independent rasterizer with a tilted board, varied lighting, and
// controlled noise. No browser, camera, npm packages or engine needed.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');

const files = 'abcdefgh';
const opening = {};
const legal = [];
for (const f of files) {
  for (const r of '1278') opening[f+r] = r < 5 ? 'w' : 'b';
  for (const r of '34') legal.push({from:f+'2',to:f+r,flags:r==='3'?'n':'b'});
}
for (const [from,to] of [['b1','a3'],['b1','c3'],['g1','f3'],['g1','h3']])
  legal.push({from,to,flags:'n'});

function move(board,from,to) {
  const b={...board,[to]:board[from]};
  delete b[from];
  return b;
}

// Top edge shrinks into the distance. Invert this projection analytically.
function camera(board,options={}) {
  let {dx=0,dy=0,tilt=.21,flip=false,noise=0,gain=1,offset=0,hand=false,
       seed=100,shade=0} = options;
  const width=464, height=416, data=new Uint8ClampedArray(width*height*4);
  const outer=(u,v)=>({
    x:232+dx+(u-.5)*370/(1+tilt*(1-v)),
    y:24+dy+v*350/(1+tilt*(1-v))
  });
  const corners=[outer(0,0),outer(1,0),outer(1,1),outer(0,1)];
  if (flip) corners.push(...corners.splice(0,2));
  for (let y=0; y<height; y++) {
    const vy=(y+.5-24-dy)/350;
    const v=vy*(1+tilt)/(1+vy*tilt);
    if (v<0 || v>=1) continue;
    for (let x=0; x<width; x++) {
      const u=.5+(x+.5-232-dx)*(1+tilt*(1-v))/370;
      if (u<0 || u>=1) continue;
      const sx=(flip ? 1-u:u)*8, sy=(flip ? 1-v:v)*8;
      const i=Math.floor(sx), j=Math.floor(sy), k=(y*width+x)*4;
      const square=files[i]+(8-j), piece=board[square];
      const r=Math.hypot(sx-i-.5,sy-j-.5);
      let color=(i+j)%2===0 ? 198 : 93;
      color+=5*Math.sin(x*.3+y*.1);
      if (piece && r<.29) {
        color=piece==='w' ? 238:27;
        if (r>.235 || r<.09) color+=piece==='w' ? -64 : 35;
      }
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      color=color*gain+offset+(seed/2**32-.5)*noise+shade*(u-.5);
      if (hand && sx>1 && sy>2 && sx<5 && sy<6) color=156;
      data[k]=color; data[k+1]=color*.91; data[k+2]=color*.77; data[k+3]=255;
    }
  }
  return {frame:{width,height,data},corners};
}
// The bridge test feeds these same simulated camera pixels through the app.
if (require.main !== module) {
  module.exports = {camera};
  return;
}
require(process.argv[2] ? resolve(process.argv[2]) : '../Web/vision.js');
const {sample,detect} = globalThis.Vision;
function capture(board, options, corners) {
  const pic=camera(board,options);
  return sample(pic.frame, corners || pic.corners);
}
function check(result, expected) {
  const actual=result.move ? result.move.from+result.move.to : result.reason;
  if (actual!==expected) console.error({actual,expected,...result});
  assert.equal(actual,expected);
  assert(result.confidence>=0 && result.confidence<=1);
  if (result.move) assert(result.confidence>=.67);
  tests++;
}
let tests=0;
const base=capture(opening);
const corners=camera(opening).corners;
const photo={noise:14,offset:8,gain:.86,dx:3,dy:-2,shade:4,tilt:.216};
const snap = board => capture(board,photo,corners);
for (const m of legal) {
  const board=move(opening,m.from,m.to);
  check(detect(base,capture(board),legal),m.from+m.to);
  check(detect(base,snap(board),legal),m.from+m.to);
}
check(detect(base,base,legal),'no-change');
check(detect(base,snap(opening),legal),'no-change');
check(detect(base,base,[]),'no-legal-moves');
const e4=move(opening,'e2','e4');
const flip=capture(e4,{flip:true,tilt:.6,noise:10});
check(detect(base,flip,legal),'e2e4');
check(detect(base,capture(e4,{hand:true}),legal),'motion');
check(detect(base,capture(e4,{dx:24,dy:14},corners),legal),'motion');
const lifted={...opening};
delete lifted.e2;
check(detect(base,capture(lifted),legal),'unclear');
check(detect(base,capture(move(opening,'a2','e4')),legal),'unclear');
check(detect(base,capture(move(e4,'f2','f4')),legal),'ambiguous');
check(detect(base,capture({...e4,e3:'w'}),legal),'ambiguous');

const cap={...opening,e2:undefined,e4:'w',d5:'b',d7:undefined};
check(detect(capture(cap),snap(move(cap,'e4','d5')),
  [{from:'e4',to:'d5',flags:'c'},{from:'e4',to:'e5',flags:'n'}]),'e4d5');
const ep={e5:'w',d5:'b',f5:'b'};
check(detect(capture(ep),snap({d6:'w',f5:'b'}),
  [{from:'e5',to:'d6',flags:'e'},{from:'e5',to:'e6',flags:'n'}]),'e5d6');
const kings={e1:'w',e8:'b',a1:'w',h1:'w',h8:'b',a8:'b'};
for (const rank of '18') {
  const castles=[{from:'e'+rank,to:'g'+rank,flags:'k'},{from:'e'+rank,to:'c'+rank,flags:'q'},
    {from:'h'+rank,to:'f'+rank,flags:'n'},{from:'a'+rank,to:'d'+rank,flags:'n'}];
  for (const i of [0,1]) {
    const m=castles[i],rook=castles[i+2];
    const one=move(kings,rook.from,rook.to),two=move(one,m.from,m.to);
    check(detect(capture(kings),snap(two),castles),m.from+m.to);
    check(detect(capture(kings),snap(one),castles),rook.from+rook.to);
  }
}
const promo=['q','r','b','n'].map(promotion=>({from:'d7',to:'d8',promotion,flags:'np'}));
const result=detect(capture({d7:'w'}),snap({d8:'w'}),promo);
check(result,'promotion');
assert.deepEqual(result.candidates,promo);
const pic=camera(opening);
assert.throws(()=>sample(pic.frame,[corners[0],corners[1],corners[3],corners[2]]));
assert.throws(()=>sample(pic.frame,[]));
assert.throws(()=>sample({},corners));
console.log(tests+' camera comparisons and invalid inputs passed.');

// Optional integration with this app's real chess.js rules bundle:
// node vision-tests/moves.cjs vision.js native/Web/rules.js
if (process.argv[3]) {
  globalThis.window=globalThis;
  require(resolve(process.argv[3]));
  const pieces=chess=>Object.fromEntries(chess.board().flat().filter(Boolean).map(p=>[p.square,p.color]));
  let seed=405;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
  const counts={confirmed:0,misidentified:0,declined:0,stillFalsePositive:0};
  for (let game=0; game<3; game++) {
    const chess=new Chess();
    for (let ply=0; ply<48 && !chess.isGameOver(); ply++) {
      const moves=chess.moves({verbose:true}), target=moves[Math.floor(moves.length*rand())];
      const position=pieces(chess);
      const ref=capture(position,{noise:6});
      const opts={dx:rand()*8-4,dy:rand()*8-4,tilt:.2+.02*rand(),noise:10,
                  seed:ply,gain:.9+rand()*.1,offset:3,shade:5};
      const still=detect(ref,capture(position,opts,corners),moves);
      if (still.move) counts.stillFalsePositive++;
      chess.move(target);
      const after=detect(ref,capture(pieces(chess),opts,corners),moves);
      const inferred=after.move || after.candidates[0];
      if (!inferred) counts.declined++;
      else if (inferred.from!==target.from || inferred.to!==target.to) counts.misidentified++;
      else counts.confirmed++;
    }
  }
  console.log('Synthetic chess.js integration:',counts);
  assert.equal(counts.stillFalsePositive,0);
  assert.equal(counts.misidentified,0);
  assert(counts.confirmed>3*counts.declined);
}
