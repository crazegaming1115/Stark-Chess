/* Run after generating Web/engine.js: node Tests/bridge.cjs [Web directory].
 * A simulated WKWebView supplies synthetic decoded frames and captures speech
 * requests. The controller, chess rules, detector and worker are real. This
 * does not connect hardware, collect photos or play audio.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {camera} = require('./moves.cjs');
const web = path.resolve(process.argv[2] || path.join(__dirname, '../Web'));

const controls = new Map(), handlers = {}, outgoing = [];
let previousFrame, clock = 0, saved, rendered=0;
const storage=new Map([['stark-v1',JSON.stringify({settings:{auto:'b',liveSide:'b',voice:true,autoMove:false,speed:'balanced'}})]]);
const ctx = {
  drawImage(image){ previousFrame = image.src; rendered++; },
  getImageData(){ return previousFrame; },
  beginPath(){}, lineTo(){}, moveTo(){}, closePath(){}, clearRect(){}, stroke(){}, arc(){}, fill(){}
};
function element(){
  return {
    children:[], dataset:{},style:{}, classList:{remove(){},add(){},toggle(){}},
    close(){this.open=false;}, showModal(){this.open=true;},
    setAttribute(key,value){this[key]=value;},
    append(...nodes){this.children.push(...nodes);},
    replaceChildren(...nodes){this.children=nodes;},
    getContext(){return ctx;},
    getBoundingClientRect(){return {top:0,left:0,width:this.width,height:this.height};}
  };
}
function get(id){
  if (!controls.has(id)) controls.set(id, element());
  return controls.get(id);
}
function button(value){
  const btn = get('camTools').children.find(b=>b.textContent===value);
  assert.ok(btn, 'Missing '+value+' at '+get('instruction').textContent);
  return btn.onclick();
}

class EngineWorker {
  constructor(){
    const sandbox = this.sandbox = vm.createContext({
      atob, TextDecoder, TextEncoder, console, performance, setTimeout, clearTimeout,
      location:{href:'blob:file:///stockfish.js',hash:'',origin:'file://',pathname:'/stockfish.js'},
      onmessage:null,
      importScripts(){ throw Error('Unexpected external dependency'); },
      postMessage:data=>setImmediate(()=>this.onmessage({data}))
    });
    sandbox.self=sandbox;
    vm.runInContext(page.StarkEngine, sandbox, {filename:'stockfish-worker.js'});
  }
  postMessage(data){setImmediate(()=>this.sandbox.onmessage({data}));}
  terminate(){}
}
const page = vm.createContext({
  webkit:{messageHandlers:{coach:{postMessage:msg=>outgoing.push(msg)}}},
  document:{
    body:element(),readyState:'complete', querySelectorAll:()=>[], getElementById:get,
    createElement:element, createDocumentFragment:element, createTextNode:textContent=>({textContent}),
    addEventListener(){}
  },
  icons:{}, console, setTimeout, clearTimeout, clearInterval, Blob, URL,
  performance:{now:()=>clock}, Worker:EngineWorker,
  Image:class{async decode(){this.width=this.src.width;this.height=this.src.height;}},
  addEventListener:(event,cb)=>{handlers[event]=cb;},
  localStorage:{
    getItem:key=>storage.get(key)||null,
    setItem:(key,text)=>{storage.set(key,text);if(key==='stark-v1')saved=JSON.parse(text);}
  }
});
page.window=page;
for(const file of ['rules.js','vision.js','tracking.js','sight.js','studio.js','coach.js','sessions.js','camera.js','engine.js']){
  vm.runInContext(fs.readFileSync(path.join(web,file),'utf8'),page,{filename:file});
}
async function test(){
  handlers.DOMContentLoaded();
  assert.equal(get('glasses').hidden,false);
  assert.equal(saved.settings.voice,false);
  assert.equal(outgoing.length,0);
  get('sound').onclick();
  assert.equal(outgoing.pop(),'prepareVoice');
  page.starkOutput('choose','Practice glasses');
  get('actions').children.at(-1).onclick();
  assert.equal(outgoing.pop(),'enableVoice');
  page.starkOutput('ready','Practice glasses');
  assert.equal(outgoing.length,0);
  get('onCam').onclick();
  get('glasses').onclick();
  assert.deepEqual(outgoing,['start']);
  page.starkStatus('Glasses connected. Start the camera again.',false);
  assert.equal(get('intro').hidden,false);
  get('glasses').onclick();
  assert.deepEqual(outgoing,['start','start']);
  const board = new page.Chess();
  const scene = opts=>camera(Object.fromEntries(board.board().flat().filter(Boolean).map(p=>[p.square,p.color])),opts);
  const send = async pic=>{clock+=500;await page.starkFrame(pic.frame);};
  const view=scene();
  // An occluded board should stay live, without silently becoming the reference.
  const covered=scene({hand:true});
  for(let n=0;n<15;n++){clock+=1000/15;await page.starkFrame(covered.frame);}
  clock+=1000/15;await page.starkFrame(view.frame);
  assert.equal(rendered,16);
  assert.equal(get('previewRate').textContent,'15 fps');
  button('Set corners');
  assert.equal(get('previewRate').textContent,'Still');
  for(const {x,y} of view.corners)get('overlay').onclick({clientX:x,clientY:y});
  button('Use reference');
  await send(view);
  await send(scene({hand:true}));
  assert.deepEqual(saved.moves,[]);
  for(const [san,uci] of [['f3','f2f3'],['e5','e7e5'],['g4','g2g4']]){
    board.move(san);
    const moved = scene({noise:8,dx:2,dy:-1});
    await send(moved);
    await send(moved);
    assert.ok(!get('camTools').children.some(b=>b.textContent==='Confirm'));
    await send(moved);
    assert.ok(get('instruction').textContent.includes(uci.slice(0,2)+' to '+uci.slice(2)));
    button('Confirm');
    assert.equal(saved.moves.at(-1),uci);
  }
  const end = Date.now()+12000;
  while(!outgoing.some(m=>m.speak)&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,25));
  const spoken = outgoing.filter(m=>m.speak).map(m=>m.speak);
  assert.deepEqual(spoken,['Queen D 8 to H 4.']);
  assert.equal(outgoing.find(m=>m.speak).volume,.12);
  assert.equal(get('advice').children[0].children[1].children[0].textContent,'Queen to h4');
  assert.equal(get('analysis').hidden,true);
  page.starkOutput('off','Audio changed.');
  assert.equal(get('repeat').hidden,true);
  assert.ok(get('mark').innerHTML.includes('path'));
  get('onBoard').onclick();
  assert.equal(outgoing.at(-1),'stop');
  const last = previousFrame;
  await send(scene());
  assert.equal(previousFrame,last);
  get('onCam').onclick();
  await get('start').onclick();
  assert.equal(outgoing.at(-1),'startPhone');
  get('onBoard').onclick();
  console.log('Simulated camera handoff, 3 confirmed moves, stale hint cancellation, speech request and capture stop passed.');
  console.log('Speech request:',spoken[0]);

  // Exercise the no-login photo fallback from the same practice line.
  // Switch the app back to its initial board using the actual undo control.
  for (let n=0; n<3; n++) get('undo').onclick();
  assert.deepEqual(saved.moves,[]);
  board.reset();
  const nativeMessages = outgoing.filter(m=>typeof m==='string').length;
  const released = new Set();
  page.URL = {
    createObjectURL:source=>source,
    revokeObjectURL:source=>released.add(source)
  };
  const choosePhoto = async ({frame,corners}) => {
    const input = get('file');
    input.files = [frame];
    await input.onchange({target:input});
    assert.ok(released.has(frame));
    for(const {x,y} of corners) get('overlay').onclick({clientX:x,clientY:y});
  };
  get('onCam').onclick();
  await choosePhoto(scene());
  button('Use reference');
  await choosePhoto(scene({noise:9}));
  assert.deepEqual(saved.moves,[]);
  assert.ok(get('camTools').children.some(b=>b.textContent==='Retry photo'));
  for (const [san,uci] of [['f3','f2f3'],['e5','e7e5'],['g4','g2g4']]) {
    board.move(san);
    await choosePhoto(scene({noise:12,dx:4,dy:-1,tilt:.24}));
    button('Confirm');
    assert.equal(saved.moves.at(-1),uci);
  }
  button('Stop');
  assert.equal(get('intro').hidden,false);
  assert.equal(outgoing.filter(m=>typeof m==='string').length,nativeMessages);
  assert.deepEqual(saved.moves,['f2f3','e7e5','g2g4']);
  console.log('Simulated still photos passed including no-change retry, three confirmations and no native camera access.');
  // Run a complete hands-free session from Black's chair. Exercise the
  // actual grid worker source. Its result MUST be checked on newer frames.
  get('new').onclick();get('actions').children.at(-1).onclick();board.reset();
  get('onCam').onclick();get('liveSide').value='near';get('liveSide').onchange();
  get('handsfree').checked=true;get('handsfree').onchange();
  get('sound').onclick();page.starkOutput('choose','Practice glasses');
  get('actions').children.at(-1).onclick();page.starkOutput('ready','Practice glasses');
  page.URL=URL;page.MessageChannel=MessageChannel;
  let lookups=0,stops=0;
  page.Worker=class Finder {
    constructor(){
      this.sandbox=vm.createContext({postMessage:data=>this.onmessage({data})});
      vm.runInContext(page.GridTracker.workerSource(),this.sandbox);
    }
    postMessage(input){
      lookups++;
      this.sandbox.onmessage({data:structuredClone(input)});
    }
    terminate(){stops++}
  };
  outgoing.length=0;
  get('glasses').onclick();
  const show=async (pic,n=1,ms=135)=>{
    for(let i=0;i<n;i++){clock+=ms;await page.starkFrame(pic.frame)}
  };
  const obscured=scene({flip:true,hand:true});
  const blackView=(dx=0)=>scene({flip:true,tilt:.31,noise:6,dx});
  const noBoard=blackView();noBoard.frame.data.fill(96);
  await show(noBoard,3);await show(obscured,2);
  assert.deepEqual(saved.moves,[]);
  assert.equal(outgoing.some(m=>m.speak),false);
  assert.equal(page.cameraRecommendation(),'off');
  board.move('e4');await show(blackView(),5);
  assert.equal(page.cameraRecommendation(),'off','An advanced pawn is not a fresh game');
  board.reset();
  await show(blackView(-27),6);
  assert.ok(lookups>0&&stops>0,'Worker active and released on successful calibration');
  assert.equal(saved.flip,true,get('instruction').textContent);
  assert.equal(page.cameraRecommendation(),'b');
  assert.deepEqual(saved.moves,[]);
  assert.equal(outgoing.some(m=>m.speak),false);
  board.move('f3');await show(blackView(-26),2);
  assert.deepEqual(saved.moves,[],'No early confirmation');
  await show(noBoard,4);assert.equal(page.cameraRecommendation(),'off');
  await show(blackView(27),6);
  assert.deepEqual(saved.moves,['f2f3'],get('instruction').textContent);
  board.move('e5');await show(blackView(26),3);
  assert.deepEqual(saved.moves,['f2f3','e7e5'],get('instruction').textContent);
  board.move('g4');await show(blackView(24),3);
  assert.deepEqual(saved.moves,['f2f3','e7e5','g2g4'],get('instruction').textContent);
  // While the engine is busy, lose the board. A stale call must wait until
  // the position is in view again, without replaying an old camera frame.
  await show(noBoard,4);
  const waitUntil=async condition=>{
    const end=Date.now()+12000;
    while(!condition()&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,25));
    assert.ok(condition(),'Expected Stockfish result');
  };
  await waitUntil(()=>vm.runInContext('!!hintMove',page));
  assert.equal(outgoing.some(m=>m.speak),false);
  await show(blackView(-24),6);
  assert.deepEqual(outgoing.filter(m=>m.speak).map(m=>m.speak),['Queen D 8 to H 4.']);
  assert.equal(outgoing.find(m=>m.speak).volume,.12);
  await show(blackView(-25),4);
  assert.equal(outgoing.filter(m=>m.speak).length,1);
  get('undo').onclick();board.undo();
  assert.deepEqual(saved.moves,['f2f3','e7e5']);
  assert.equal(get('trackingLabel').textContent,'Tracking paused');
  button('Resume');await show(blackView(-24),4);
  assert.deepEqual(saved.moves,['f2f3','e7e5']);
  page.starkOutput('off','Output disconnected');
  board.move('g4');await show(blackView(-22),3);
  assert.deepEqual(saved.moves,['f2f3','e7e5','g2g4']);
  await waitUntil(()=>vm.runInContext('!!hintMove',page));
  assert.equal(outgoing.filter(m=>m.speak).length,1,'Stay silent after disconnect');
  board.move('Qh4#');await show(blackView(-20),4);
  assert.equal(get('trackingLabel').textContent,'Game over');
  assert.deepEqual(saved.moves,['f2f3','e7e5','g2g4','d8h4']);
  const connections=outgoing.filter(m=>m==='start').length;
  get('new').onclick();get('actions').children.at(-1).onclick();board.reset();
  await show(scene({tilt:.28,noise:7}),6);
  assert.equal(saved.flip,false);
  assert.equal(page.cameraRecommendation(),'w');
  assert.equal(outgoing.filter(m=>m==='start').length,connections,'Keep camera running for a new game');
  await waitUntil(()=>vm.runInContext('!!hintMove',page));
  assert.equal(outgoing.filter(m=>m.speak).length,1,'New game must not turn voice back on');
  get('hint').onclick();
  await show(scene({tilt:.28,noise:7}),5);
  assert.equal(vm.runInContext('!!hintMove||busy',page),false,'Hide stays hidden for that position');
  get('onBoard').onclick();
  console.log('Hands-free Black session passed. Automatic orientation, look-away recovery, stale audio hold, undo, resume, disconnect and mate.');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
