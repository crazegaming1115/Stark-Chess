'use strict';
(()=>{
const frame=$('frame'),ctx=frame.getContext('2d',{willReadFrequently:true}),overlay=$('overlay'),pen=overlay.getContext('2d'),video=$('video');
let source='',mode='',corners=[],reference=null,stream=null,tick=0,epoch=0,match='',count=0,drawPending=false,hasFrame=false;
let last=0,legal=[],lastFen='',wakeLock,tracked=null,outline=null;
let rateStart=null,rateFrames=0,lockLost=false,lossCount=0,prior=null,holdTimer;
const fps=$('previewRate'),alignment=$('trackingLabel');
function label(text,state=''){
 if(alignment.textContent!==text)alignment.textContent=text;
 alignment.dataset.state=state
}
function resetRate(text=''){
 clearTimeout(holdTimer);rateFrames=0;rateStart=null;
 fps.hidden=source==='photo'||!text;fps.textContent=text
}
function countFrame(now){
 if(source==='photo')return;
 if(rateStart===null){resetRate('Live');rateStart=now}
 else if(++rateFrames&&now-rateStart>=980){
  fps.textContent=Math.round(1000*rateFrames/(now-rateStart))+' fps';
  rateFrames=0;rateStart=now
 }
 clearTimeout(holdTimer);holdTimer=setTimeout(()=>resetRate('Waiting'),1800)
}
const sides=['top left','top right','bottom right','bottom left'];
const cornerName=i=>(flip?['h1','a1','a8','h8']:['a8','h8','h1','a1'])[i];
const update=t=>$('instruction').textContent=t;
const control=(t,fn,main=false)=>button(t,fn,main);
const tools=(...all)=>$('camTools').replaceChildren(...all,control('Stop',()=>stop()));
const orientation=()=>flip?'Black':'White';
function tab(selected){
 if(window.showWorkspace)window.showWorkspace(selected?'camera':'board');
 $('surface').hidden=selected;$('camera').hidden=!selected;
 $('onBoard').classList.toggle('active',!selected);$('onCam').classList.toggle('active',selected);
 $('onCam').setAttribute('aria-pressed',selected);$('onBoard').setAttribute('aria-pressed',!selected);
}
function stop(reason='',tell=true){
 const notify=bridge&&source==='native'&&tell;
 source='';mode='';epoch++;count=0;match='';corners=[];reference=null;hasFrame=drawPending=false;
 last=0;lossCount=0;lockLost=false;tracked=outline=prior=null;resetRate();label('');
 clearInterval(tick);stream?.getTracks().forEach(t=>t.stop());video.srcObject=null;stream=null;
 wakeLock?.release().catch(()=>{});wakeLock=null;
 ctx.clearRect(0,0,frame.width,frame.height);pen.clearRect(0,0,frame.width,frame.height);
 $('view').hidden=true;$('intro').hidden=false;$('error').textContent=reason;
 if(notify)bridge.postMessage('stop')
}
window.closeCamera=()=>{stop();tab(false)};
window.cameraLive=()=>!!source;
window.openCamera=()=>{
 if(source)return;
 tab(true);
 const setup='Match the Board tab with '+orientation()+' nearest you. Keep all 64 squares visible.';
 $('camdesc').textContent=bridge
  ? 'Choose Connect glasses for the Meta camera. Leave this app open. '+setup
  : 'This browser uses this device’s camera or two photos taken before and after a move. For live Meta video, open Stark Chess BT on your iPhone. '+setup
};
$('onBoard').onclick=()=>steer('board');
$('onCam').onclick=()=>steer('camera');
function panel(){
 $('intro').hidden=true;$('view').hidden=false;
}
function wait(message){
 panel();mode='wait';update(message);label('Connecting');tools()
}
function ready(){
 mode='preview';corners=[];outline=tracked=null;lockLost=false;paint();
 update('Keep all 64 squares in view with '+orientation()+' nearest you.');
 label('Frame your board');
 tools(control('Find board',locate,true),control('Set corners',calibrate))
}
function locate(){
 if(!hasFrame)return;
 try{
  const result=GridTracker.locate(ctx.getImageData(0,0,frame.width,frame.height));
  if(!result){update('No clear outline. Show all four edges or tap Set corners.');return}
  mode='corners';resetRate('Still');corners=result.corners;
  paint();offerReference(result)
 }catch{ready();update('Try Set corners to mark your board.')}
}
function calibrate(){
 if(!hasFrame)return;
 mode='corners';resetRate('Still');label('Set corners');corners=[];count=0;match='';tracked=null;lockLost=false;paint();ask();
 tools(control('Restart',calibrate),control(source==='photo'?'Change photo':'Retake',()=>{if(source==='photo')$('file').click();else ready()}))
}
function ask(){
 const i=corners.length;
 update('Tap the '+sides[i]+' outer corner of the playing squares ('+cornerName(i)+'). '+(i+1)+' of 4.')
}
function paint(){
 pen.clearRect(0,0,overlay.width,overlay.height);if(!corners.length)return;
 const unit=frame.width/420;
 pen.lineWidth=2*unit;pen.strokeStyle=lockLost?'#ffbc7a':'#77f6c8';pen.beginPath();
 corners.forEach(({x,y},i)=>i?pen.lineTo(x,y):pen.moveTo(x,y));
 if(corners.length===4)pen.closePath();pen.stroke();
 for(const {x,y} of corners){pen.beginPath();pen.arc(x,y,(mode==='corners'?5:3)*unit,0,Math.PI*2);pen.fillStyle=lockLost?'#ffbc7a':'#75f5c1';pen.fill();pen.strokeStyle='#113e3a';pen.stroke()}
 if(corners.length!==4||lockLost)return;
 const map=GridTracker.grid(corners);if(!map)return;
 if(mode==='corners'){
  pen.lineWidth=unit;pen.strokeStyle='#89e6c079';pen.beginPath();
  for(let i=1;i<8;i++)for(const [p,q] of [[map(i,0),map(i,8)],[map(0,i),map(8,i)]]){
   pen.moveTo(p.x,p.y);pen.lineTo(q.x,q.y)
  }
  pen.stroke()
 }
 const candidate=mode==='confirm'?outline:mode==='watch'?hintMove:null;
 if(!candidate)return;
 function middle(square){
  const i='abcdefgh'.indexOf(square[0])+.5,j=8.5-Number(square[1]);
  return flip?map(8-i,8-j):map(i,j)
 }
 const p=middle(candidate.from),q=middle(candidate.to),angle=Math.atan2(q.y-p.y,q.x-p.x);
 pen.lineWidth=4*unit;pen.strokeStyle=mode==='confirm'?'#70ffd4':'#ffce72';pen.lineCap='round';
 pen.beginPath();pen.moveTo(p.x,p.y);pen.lineTo(q.x,q.y);
 for(const d of [-.62,.62]){pen.moveTo(q.x,q.y);pen.lineTo(q.x-unit*10*Math.cos(angle+d),q.y-unit*10*Math.sin(angle+d))}
 pen.stroke()
}
window.redrawCamera=()=>{if(mode==='watch')paint()};
function sample(image=ctx.getImageData(0,0,frame.width,frame.height),at=corners){
 return Vision.sample(image,flip?at.slice(2).concat(at.slice(0,2)):at)
}
overlay.onclick=e=>{
 if(mode!=='corners'||corners.length===4)return;
 const box=overlay.getBoundingClientRect(),scale=Math.min(box.width/frame.width,box.height/frame.height);
 const x=(e.clientX-box.left-box.width/2)/scale+frame.width/2,y=(e.clientY-box.top-box.height/2)/scale+frame.height/2;
 if(x<0||x>frame.width||y<0||y>frame.height)return;
 corners.push({x,y});paint();if(corners.length!==4)return ask();
 try{offerReference()}catch(err){calibrate();update(err.message+' Start again at top left.')}
};
function offerReference(auto=null){
  const image=ctx.getImageData(0,0,frame.width,frame.height);
  const fitted=source==='photo'?null:(auto||GridTracker.lock(image,corners));
  if(fitted){corners=fitted.corners;paint()}
  const baseline=sample(image);
  if(reference&&source==='photo')return evaluate(baseline,true);
  label('Check the grid');
  update('Match the outline to the squares and the pieces to the digital board.');
  tools(control('Use reference',()=>{reference=baseline;tracked=fitted;prior=null;watch()},true),
   control('Redo',calibrate),...(source==='photo'?[]:[control('Retake',ready)]))
}
function watch(){
 count=0;match='';outline=null;lossCount=0;lockLost=false;mode=source==='photo'?'photo':'watch';last=0;paint();
 if(game.isGameOver()){mode='ended';resetRate('Still');label('Game over');update('Stop to return to the board.');tools();return}
 const prompt=color(game.turn())+' to move. ';
 if(source==='photo'){
  label('Photo');
  update(prompt+'Choose a photo taken after one move. You’ll mark the corners again.');
  tools(control('Next photo',()=>$('file').click(),true),control('Reset reference',()=>{reference=null;calibrate()}));return
 }
 label(tracked?'Tracking':'Fixed outline',tracked?'live':'');
 update(prompt+'Make one move and lift your hand away.');
 tools(control('Scan now',()=>scan(true),true),control('Reframe',()=>{reference=tracked=prior=null;ready()}))
}
window.cameraUndo=()=>{
 if(mode!=='watch'||!prior||game.fen()!==prior.fen)return false;
 cancelHint();game.undo();reference=prior.baseline;prior=null;mode='restoring';render();
 resetRate('Still');label('Tracking paused');
 update('Put the pieces back on the board, then resume.');
 tools(control('Resume',watch,true),control('Reframe',()=>{reference=tracked=null;ready()}));return true
};
function scan(manual){
 try{
  const image=ctx.getImageData(0,0,frame.width,frame.height);
  if(tracked){
   let next=GridTracker.track(image,tracked);
   if(!next){
    if(++lossCount%5===0){
     const found=GridTracker.locate(image);
     if(found&&found.sign===tracked.sign&&found.matched>=34)next=found
    }
    if(!next){
     lockLost=true;match='';count=0;paint();label('Looking for board','warn');
     update('Bring the full board back into view. Use Reframe to start over.');return
    }
   }
   tracked=next;corners=next.corners;lossCount=0;lockLost=false;paint();
   label('Tracking','live')
  }
  evaluate(sample(image),manual)
 }catch{count=0;match='';update('Check the corners and try again.')}
}
function evaluate(captured,manual){
 if(!reference)return;
 if(lastFen!==game.fen()){lastFen=game.fen();legal=game.moves({verbose:true})}
 const r=Vision.detect(reference,captured,legal),m=r.move||r.candidates?.[0];
 const clear=r.reason==='ok'||r.reason==='promotion';
 if(!clear||!m){
  count=0;match='';
  if(source==='photo'){
   mode='photo';update(r.message+' Choose another photo or check the outline.');
   tools(control('Retry photo',()=>$('file').click(),true),control('Redo corners',calibrate));return
  }
  if(manual||r.reason!=='no-change')update(r.message);else update(color(game.turn())+' to move. Waiting for a change.');
  return
 }
 const key=longMove(m);count=match===key?count+1:1;match=key;
 if(!manual&&count<3){update('Checking '+m.from+' to '+m.to+'…');return}
 mode='confirm';outline=m;
 const apply=()=>{prior={baseline:reference,fen:game.fen()};reference=captured;watch()};
 const commit=()=>{if(r.reason==='promotion')choosePromotion(r.candidates,apply);else move(m,apply)};
 if(!manual&&settings.autoMove&&r.confidence>=.8&&r.reason==='ok'&&!$('modal').open){commit();return}
 resetRate('Still');label('Check move');paint();
 update(color(m.color)+' · '+names[m.piece]+' from '+m.from+' to '+m.to+'. Does that match?');
 tools(control('Confirm',commit,true),control('Try again',watch))
}
function paintFrame(input){
 if(!['wait','preview','watch'].includes(mode))return;
 let w=input.videoWidth||input.naturalWidth||input.width,h=input.videoHeight||input.naturalHeight||input.height;
 if(!(w&&h))return;
 let scale=Math.min(1,1000/Math.max(w,h));w=Math.round(w*scale);h=Math.round(h*scale);
 if(frame.width!==w||frame.height!==h){
  frame.width=overlay.width=w;frame.height=overlay.height=h;
  if(source!=='photo'&&hasFrame){reference=null;corners=[];ready()}
 }
 ctx.drawImage(input,0,0,w,h);hasFrame=true;
 const now=performance.now();countFrame(now);
 if(mode==='wait')ready();
 if(mode==='watch'&&!$('modal').open&&now-last>=235){
  if(now-last>1000){count=0;match=''}
  last=now;scan(false)
 }
}
async function phone(){
 if(bridge)return nativeStart('startPhone');
 stop();source='phone';const id=epoch;wait('Allow camera access, then point the phone at the board.');
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('unavailable');
  const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});
  if(id!==epoch){s.getTracks().forEach(t=>t.stop());return}
  stream=s;video.srcObject=s;await video.play();if(id!==epoch)return;
  tick=setInterval(()=>{if(video.readyState>=2)paintFrame(video)},1000/15);
  if(navigator.wakeLock)navigator.wakeLock.request('screen').then(lock=>{if(id===epoch)wakeLock=lock;else lock.release()}).catch(()=>{});
 }catch(e){if(id===epoch)stop(e.name==='NotAllowedError'?'Camera blocked. Check the camera permission in your browser or use a photo.':'Camera unavailable. Connect a camera or use a photo.')}
}
function nativeStart(kind){
 stop();source='native';wait('Requesting camera access…');bridge.postMessage(kind)
}
$('glasses').hidden=!bridge;
if(bridge)$('start').classList.remove('primary');
$('start').innerHTML=svg('Camera')+(bridge?'iPhone camera':'Use device camera');
$('start').onclick=phone;$('glasses').onclick=()=>nativeStart('start');
window.starkStatus=(text,active)=>{
 if(source!=='native')return;
 if(!active)stop(text,false);
 else if(!hasFrame)update(text)
};
window.starkFrame=async data=>{
 if(source!=='native'||drawPending||!['wait','watch','preview'].includes(mode))return;
 const id=epoch;drawPending=true;
 try{const img=new Image();img.src=data;await img.decode();if(epoch===id)paintFrame(img)}
 catch{if(epoch===id)update('Could not read this frame. Hold steady and try again.')}
 finally{if(epoch===id)drawPending=false}
};
$('photo').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 const url=URL.createObjectURL(file),id=epoch;
 try{
  let img=new Image();img.src=url;await img.decode();if(epoch!==id)return;
  source='photo';panel();mode='preview';paintFrame(img);calibrate()
 }catch{toast('Choose a readable board photo in JPEG or PNG format.')}
 finally{URL.revokeObjectURL(url)}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&source==='phone')stop('Camera paused. Start again to continue.')});
window.addEventListener('pagehide',()=>stop());
})();
