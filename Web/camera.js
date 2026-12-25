'use strict';
(()=>{
const frame=$('frame'),ctx=frame.getContext('2d',{willReadFrequently:true}),overlay=$('overlay'),pen=overlay.getContext('2d'),video=$('video');
let source='',mode='',corners=[],reference=null,stream=null,tick=0,epoch=0,match='',count=0,drawPending=false,hasFrame=false;
let last=0,legal=[],lastFen='',wakeLock;
const sides=['top left','top right','bottom right','bottom left'];
const cornerName=i=>(flip?['h1','a1','a8','h8']:['a8','h8','h1','a1'])[i];
const update=t=>$('instruction').textContent=t;
const control=(t,fn,main=false)=>button(t,fn,main);
const tools=(...all)=>$('camTools').replaceChildren(...all,control('Stop',()=>stop()));
const orientation=()=>flip?'Black':'White';
function tab(selected){
 $('surface').hidden=selected;$('camera').hidden=!selected;
 $('onBoard').classList.toggle('active',!selected);$('onCam').classList.toggle('active',selected);
 $('onCam').setAttribute('aria-pressed',selected);$('onBoard').setAttribute('aria-pressed',!selected);
}
function stop(reason='',tell=true){
 const notify=bridge&&source==='native'&&tell;
 source='';mode='';epoch++;count=0;match='';corners=[];reference=null;hasFrame=false;
 clearInterval(tick);stream?.getTracks().forEach(t=>t.stop());video.srcObject=null;stream=null;
 wakeLock?.release().catch(()=>{});wakeLock=null;
 ctx.clearRect(0,0,frame.width,frame.height);pen.clearRect(0,0,frame.width,frame.height);
 $('view').hidden=true;$('intro').hidden=false;$('error').textContent=reason;
 if(notify)bridge.postMessage('stop')
}
window.closeCamera=()=>{stop();tab(false)};
$('onBoard').onclick=window.closeCamera;
$('onCam').onclick=()=>{
 tab(true);
 $('camdesc').textContent='Match the pieces to the Board tab with '+orientation()+' nearest you. Keep all 64 squares visible and hold still. '+(bridge?'For glasses, keep the app open.':'Use your phone camera or two photos, one before and one after a move.')
};
function panel(){
 $('intro').hidden=true;$('view').hidden=false;
}
function wait(message){
 panel();mode='wait';update(message);tools()
}
function ready(){
 mode='preview';update('Show the whole board with '+orientation()+' nearest you. Hold still for a reference photo.');
 tools(control('Set corners',calibrate,true))
}
function calibrate(){
 if(!hasFrame)return;
 mode='corners';corners=[];count=0;match='';paint();ask();
 tools(control('Restart',calibrate),control(source==='photo'?'Change photo':'Retake',()=>{if(source==='photo')$('file').click();else ready()}))
}
function ask(){
 const i=corners.length;
 update('Tap the '+sides[i]+' outer corner of the playing squares ('+cornerName(i)+'). '+(i+1)+' of 4.')
}
function paint(){
 pen.clearRect(0,0,overlay.width,overlay.height);if(!corners.length)return;
 const unit=frame.width/420;
 pen.lineWidth=2*unit;pen.strokeStyle='#77f6c8';pen.beginPath();
 corners.forEach(({x,y},i)=>i?pen.lineTo(x,y):pen.moveTo(x,y));
 if(corners.length===4)pen.closePath();pen.stroke();
 for(const {x,y} of corners){pen.beginPath();pen.arc(x,y,6*unit,0,Math.PI*2);pen.fillStyle='#75f5c1';pen.fill();pen.strokeStyle='#113e3a';pen.stroke()}
}
function sample(){
 return Vision.sample(ctx.getImageData(0,0,frame.width,frame.height),flip?corners.slice(2).concat(corners.slice(0,2)):corners)
}
overlay.onclick=e=>{
 if(mode!=='corners'||corners.length===4)return;
 const box=overlay.getBoundingClientRect(),scale=Math.min(box.width/frame.width,box.height/frame.height);
 const x=(e.clientX-box.left-box.width/2)/scale+frame.width/2,y=(e.clientY-box.top-box.height/2)/scale+frame.height/2;
 if(x<0||x>frame.width||y<0||y>frame.height)return;
 corners.push({x,y});paint();if(corners.length!==4)return ask();
 try{
  const baseline=sample();
  if(reference&&source==='photo')return evaluate(baseline,true);
  update('Check that the outline follows the playing area. The setup must match the digital board.');
  tools(control('Use reference',()=>{reference=baseline;watch()},true),control('Redo',calibrate))
 }catch(err){calibrate();update(err.message+' Start again at top left.')}
};
function watch(){
 count=0;match='';mode=source==='photo'?'photo':'watch';
 if(game.isGameOver()){update('Game over. Stop to return to the board.');tools();return}
 const prompt=color(game.turn())+' to move. ';
 if(source==='photo'){
  update(prompt+'Choose a photo taken after one move. You’ll mark the corners again.');
  tools(control('Next photo',()=>$('file').click(),true),control('Reset reference',()=>{reference=null;calibrate()}));return
 }
 update(prompt+'Make one move and lift your hand away.');
 tools(control('Scan now',()=>{try{evaluate(sample(),true)}catch{update('Check the corners and try again.')}},true),control('Recalibrate',()=>{reference=null;calibrate()}))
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
 mode='confirm';
 const apply=()=>{reference=captured;watch()};
 const commit=()=>{if(r.reason==='promotion')choosePromotion(r.candidates,apply);else move(m,apply)};
 if(!manual&&settings.autoMove&&r.confidence>=.8&&r.reason==='ok'&&!$('modal').open){commit();return}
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
 if(mode==='wait')ready();
 if(mode==='watch'&&!$('modal').open&&performance.now()-last>305){
  last=performance.now();
  try{evaluate(sample(),false)}catch{update('Board moved. Align it with the outline or recalibrate.')}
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
  tick=setInterval(()=>{if(video.readyState>=2)paintFrame(video)},100);
  if(navigator.wakeLock)navigator.wakeLock.request('screen').then(lock=>{if(id===epoch)wakeLock=lock;else lock.release()}).catch(()=>{});
 }catch(e){if(id===epoch)stop(e.name==='NotAllowedError'?'Camera blocked. Open in Safari and allow camera access in Website Settings, or use a photo.':'Camera unavailable. Open in Safari or use a photo.')}
}
function nativeStart(kind){
 stop();source='native';wait('Requesting camera access…');bridge.postMessage(kind)
}
$('glasses').hidden=!bridge;
if(bridge){$('start').classList.remove('primary');$('start').innerHTML=svg('Camera')+'iPhone camera'}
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
 finally{drawPending=false}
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
