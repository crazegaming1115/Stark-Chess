'use strict';
const $=id=>document.getElementById(id),bridge=window.webkit?.messageHandlers?.coach;
const files='abcdefgh',names={p:'Pawn',r:'Rook',n:'Knight',b:'Bishop',q:'Queen',k:'King'};
const color=c=>c==='w'?'White':'Black',longMove=Studio.notation;
Object.assign(icons,{
 Back:'<path d="m15 6-6 6 6 6"/>',First:'<path d="M5 5v14m13-13-7 6 7 6"/>',
 Last:'<path d="M19 5v14M6 6l7 6-7 6"/>',
 Bookmark:'<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4Z"/>',
 Save:'<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4Z" fill="currentColor"/>'
});
const svg=n=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(icons[n]||'')+'</svg>';
function pieceIcon(p){return '<svg class="piece" viewBox="0 0 40 40" aria-hidden="true"><use href="#'+p.color+p.type+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',svg(el.dataset.icon)));
function element(tag,cls,txt){const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el}
function button(label,fn,primary=false){const b=element('button',primary?'primary':'',label);b.onclick=fn;return b}
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function write(key,data){try{localStorage.setItem(key,JSON.stringify(data));return true}catch{return false}}
const standard=new Chess().fen(),priorGame=read('stark-v1',{});
const speeds={fast:['Quick',350],balanced:['Balanced',850],deep:['Deep',2500]};
const settings={auto:'off',autoMove:true,liveSide:'near',volume:.12,speed:bridge?'fast':'balanced',theme:'jade',...priorGame.settings,voice:false};
// A separate camera preference keeps the tabletop workflow independent
// of analysis and replay on the manual board.
if(!priorGame.settings?.liveSide){
 settings.liveSide=['w','b','both'].includes(settings.auto)?settings.auto:'near';
 settings.autoMove=true
}
if(!['near','w','b','both','off'].includes(settings.liveSide))settings.liveSide='near';
if(!Object.hasOwn(speeds,settings.speed))settings.speed='balanced';
if(!['jade','slate','oak'].includes(settings.theme))settings.theme='jade';
if(!['off','w','b','both'].includes(settings.auto))settings.auto='off';
settings.volume=Math.min(.5,Math.max(.01,Number(settings.volume)||.12));
let game=new Chess(),initial=standard,flip=false,selected=null,hintMove=null,hintText='',recent=[],future=[],busy=false;
let exercise=null,practiceOriginal=null,screen='board',activeLines=[],speechDevice='',confirmingVoice=false;
let deferredSpeech=false;
let timer,activePage='board',practiceTab='mate';
try{
 if(priorGame.initial){
  const moves=Array.isArray(priorGame.moves)?priorGame.moves:[];
  const rest=Array.isArray(priorGame.future)?priorGame.future:[];
  game=Studio.replay(priorGame.initial,moves);initial=priorGame.initial;flip=!!priorGame.flip;
  if(rest.length){Studio.replay(initial,[...moves,...rest]);future=rest}
 }
}catch{game=new Chess();initial=standard;future=[]}
const fullLine=()=>recent.map(longMove).concat(future);
const snapshot=()=>({initial,moves:recent.map(longMove),future:future.slice(),flip});
function save(){
 const position=exercise&&practiceOriginal?practiceOriginal:snapshot();
 return write('stark-v1',{...position,settings:{...settings,voice:false}})
}
function toast(msg){
 $('toast').textContent=msg;$('toast').hidden=false;
 clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3400)
}
function dialog(title,html,items=[]){
 $('title').textContent=title;$('body').innerHTML=html;$('actions').replaceChildren(...items);
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0
}
function closeModal(){
 if(confirmingVoice){confirmingVoice=false;bridge?.postMessage('disableVoice')}
 if($('modal').open)$('modal').close()
}
$('close').onclick=closeModal;
$('modal').oncancel=e=>{e.preventDefault();closeModal()};
function volume(){
 const b=$('sound');b.classList.toggle('on',settings.voice);
 b.innerHTML=svg(settings.voice?'Volume2':'VolumeX')+(settings.voice?'Voice on':'Voice off');
 b.setAttribute('aria-label',settings.voice?'Mute spoken moves':'Enable spoken moves');
 b.setAttribute('aria-pressed',settings.voice);
 $('repeat').hidden=!settings.voice||!hintText||!!exercise;
 $('handsfree').checked=!!settings.autoMove;$('liveSide').value=settings.liveSide;
 $('speedLabel').textContent=speeds[settings.speed][0];
 document.body.dataset.theme=settings.theme
}
// Only the top engine move goes to speech. Other lines and position facts are visual.
function stopVoice(){deferredSpeech=false;if(bridge)bridge.postMessage({speak:'',volume:0});else window.speechSynthesis?.cancel()}
function speakBest(){
 if(!settings.voice||!hintText||exercise||document.hidden)return;
 if(window.cameraSpeechReady&&!window.cameraSpeechReady()){deferredSpeech=true;return}
 deferredSpeech=false;
 if(bridge){bridge.postMessage({speak:hintText,volume:settings.volume});return}
 if(!window.speechSynthesis)return;
 speechSynthesis.cancel();
 const u=new SpeechSynthesisUtterance(hintText);u.lang='en-US';u.rate=.93;u.volume=settings.volume;
 u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))toast('Speech unavailable. The best move is on screen.')};
 speechSynthesis.speak(u)
}
const slider=()=>'<label class="sliderLabel" for="quiet">Move volume <output id="quietVal"></output></label><input type="range" min="1" max="50" step="1" id="quiet"><p class="fine">Starts at 12%. Your device volume also affects loudness. Open speakers can be heard nearby.</p>';
function wireVolume(){
 $('quiet').value=Math.round(settings.volume*100);
 $('quiet').oninput=()=>$('quietVal').textContent=$('quiet').value+'%';$('quiet').oninput()
}
function voiceChoice(name){
 confirmingVoice=true;
 dialog('Hear the best move','<p id="deviceName"></p><p>'+(bridge?'Confirm the selected output. Speech stops if the audio route changes.':'The browser cannot lock audio to one device. Check that headphones are selected. Browser speech can play on speakers if headphones disconnect.')+'</p>'+slider(),[
  button('Cancel',closeModal),button(bridge?'Use this device':'Enable PC voice',()=>{
   settings.volume=Number($('quiet').value)/100;confirmingVoice=false;closeModal();
   if(bridge)bridge.postMessage('enableVoice');else window.starkOutput('ready',name)
  },true)
 ]);
 $('deviceName').textContent=name;wireVolume()
}
window.starkOutput=(state,message)=>{
 if(state==='choose'){voiceChoice(message);return}
 settings.voice=state==='ready';speechDevice=settings.voice?message:'';
 volume();save();
 if(settings.voice){toast('Move audio on · '+Math.round(settings.volume*100)+'%');if(hintText)speakBest()}
 else if(message)toast(message)
};
$('sound').onclick=()=>{
 if(settings.voice){
  settings.voice=false;speechDevice='';stopVoice();bridge?.postMessage('disableVoice');volume();save();return
 }
 if(bridge)bridge.postMessage('prepareVoice');
 else if(window.speechSynthesis)voiceChoice('Current browser output');
 else toast('Speech is unavailable here. Use the iPhone app.')
};
$('repeat').onclick=speakBest;
$('liveSide').onchange=()=>{settings.liveSide=$('liveSide').value;save()};
$('handsfree').onchange=()=>{settings.autoMove=$('handsfree').checked;save()};
function preferences(){
 dialog('Settings','<label for="auto">Automatic moves on the digital board</label><select id="auto"><option value="off">Only when I ask</option><option value="w">When White is to move</option><option value="b">When Black is to move</option><option value="both">For both sides</option></select>'+
 '<label for="sideSetting">Best move for the live camera</label><select id="sideSetting"><option value="near">My side · Auto</option><option value="w">White</option><option value="b">Black</option><option value="both">Both sides</option><option value="off">Only when I ask</option></select>'+
 '<label class="setting" for="autoMove">Auto-confirm clear camera moves<input type="checkbox" id="autoMove"></label><p class="fine">Requires three matching scans. Promotions and uncertain moves always need your confirmation.</p>'+
 '<label for="searchDepth">Search time</label><select id="searchDepth"><option value="fast">Quick · 0.35 seconds</option><option value="balanced">Balanced · 0.85 seconds</option><option value="deep">Deep · 2.5 seconds</option></select>'+
 '<label for="boardTheme">Board color</label><select id="boardTheme"><option value="jade">Jade</option><option value="slate">Slate</option><option value="oak">Walnut</option></select>'+
 slider()+'<p id="voiceDevice"></p><button id="settingsHelp" class="subtle">How to use Stark Chess</button>',[
 button('Cancel',closeModal),button('Save settings',()=>{
  const changed=settings.speed!==$('searchDepth').value;
  const changedSide=settings.liveSide!==$('sideSetting').value;
  settings.liveSide=$('sideSetting').value;
  settings.auto=$('auto').value;settings.autoMove=$('autoMove').checked;
  settings.volume=Number($('quiet').value)/100;settings.speed=$('searchDepth').value;settings.theme=$('boardTheme').value;
  closeModal();volume();save();
  if(changedSide&&activePage==='camera'){cancelHint();clearResult();autoHint()}
  else if(changed&&hintMove&&!exercise){stopVoice();clearResult();requestHint()}else autoHint()
 },true)]);
 $('auto').value=settings.auto;$('sideSetting').value=settings.liveSide;$('autoMove').checked=settings.autoMove;wireVolume();
 $('searchDepth').value=settings.speed;$('boardTheme').value=settings.theme;
 $('voiceDevice').textContent=settings.voice?'Speaking moves on '+speechDevice:'Voice is off. Use the speaker button to choose your output.';
 $('settingsHelp').onclick=guide
}
$('prefs').onclick=preferences;
$('speed').onclick=()=>{
 dialog('Search time','<p>Live tracking searches for one best move. The board can compare up to three moves. Longer searches take more time.</p>',
  Object.entries(speeds).map(([key,[label,ms]])=>button(label+' · '+ms/1000+'s',()=>{
   closeModal();settings.speed=key;save();volume();if(hintMove&&!exercise){clearResult();requestHint()}
  },key===settings.speed)))
};
function guide(){
 dialog('Practice with Stark','<h3>Board</h3><p>Tap a piece and its destination, or drag the piece. Use the arrows to replay a game. Playing from an earlier position starts a new line and saves the old one in Library.</p>'+
 '<h3>Voice</h3><p>Choose your glasses in iPhone Control Center, tap Voice, then confirm the output. Only the top move is spoken. My side uses the color nearest you. Choose White or Black in Camera to override it.</p>'+
 '<h3>Camera</h3><p>Set up a new game and show the whole playing grid. The app looks for the board, checks the starting setup and tracks moves. Keep it in view and clear your hand after each move. If you look away, show the whole board again. Use Set corners if it needs help. For a game in progress, match your digital position first.</p>'+
 '<p>Images stay in memory. Ask everyone in view for permission. Use Stockfish only for solo practice or agreed coaching.</p>'+
 '<h3>Practice &amp; Library</h3><p>Try a mate in one or learn an opening line without changing your game. The bookmark saves a game on this device. Use Copy PGN for a portable copy.</p>',[button('Done',closeModal,true)])
}
$('guide').onclick=guide;
$('about').onclick=()=>dialog('Stark Chess 1.2','<p>Local analysis by Stockfish 18 Lite. Chess.js checks moves. Chess artwork by Cburnett and Rfc1394, adapted by shaack and recolored under CC BY-SA 3.0.</p><p><a href="credits.txt">Credits and licenses</a></p><p><a href="https://github.com/nmrugg/stockfish.js/tree/v18.0.0">Stockfish.js source</a></p>');
function point(square){
 let x=files.indexOf(square[0]),y=8-Number(square[1]);if(flip){x=7-x;y=7-y}
 return [x*100+50,y*100+50]
}
function arrow(m){
 if(!m){$('mark').innerHTML='';return}
 const [x,y]=point(m.from),[a,b]=point(m.to),len=Math.hypot(a-x,b-y),rot=Math.atan2(b-y,a-x)*180/Math.PI;
 $('mark').innerHTML='<g transform="translate('+x+' '+y+') rotate('+rot+')" opacity=".92" stroke="#52330f" stroke-width="2" stroke-linejoin="round" fill="#ffbf57"><path d="M 16 -9 H '+(len-44)+' V -24 L '+(len-4)+' 0 L '+(len-44)+' 24 V 9 H 16 A 9 9 0 0 1 16 -9 Z"/></g>'
}
function draw(){
 const root=$('board'),targets=selected?game.moves({square:selected,verbose:true}).map(m=>m.to):[],check=game.inCheck(),last=recent.at(-1);
 const block=document.createDocumentFragment();
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){
  const s=files[flip?7-x:x]+(flip?y+1:8-y),p=game.get(s);
  const b=element('button','sq'+((x+y)%2?' dark':'')+([last?.from,last?.to].includes(s)?' last':'')+(s===selected?' selected':'')+(targets.includes(s)?' target'+(p?' hit':''):'')+(check&&p?.type==='k'&&p.color===game.turn()?' check':''));
  b.dataset.sq=s;b.setAttribute('aria-label',s+(p?', '+color(p.color)+' '+names[p.type]:'')+(targets.includes(s)?', legal move':''));
  if(p)b.innerHTML=pieceIcon(p);
  if(!x)b.append(element('span','rank',s[1]));if(y===7)b.append(element('span','file',s[0]));
  block.append(b)
 }
 root.replaceChildren(block);arrow(hintMove)
}
function gameEnd(g=game){
 if(g.isCheckmate())return color(g.turn()==='w'?'b':'w')+' wins by checkmate';
 if(g.isStalemate())return 'Stalemate';
 if(g.isThreefoldRepetition())return 'Draw by repetition';
 if(g.isInsufficientMaterial())return 'Draw by material';
 return g.isDraw()?'Draw':''
}
function describe(title,copy){
 $('advice').replaceChildren(element('h2','',title),element('p','',copy))
}
function clearResult(){
 hintMove=null;hintText='';activeLines=[];deferredSpeech=false;
 $('analysis').hidden=true;$('variations').hidden=true;$('compare').setAttribute('aria-expanded','false');
 $('repeat').hidden=true;$('depth').textContent='';$('coach').classList.remove('hasMove');
 $('hint').innerHTML=svg('Sparkles')+'Show best move';$('hint').disabled=!!gameEnd();
 $('coachTitle').textContent='Best move';$('speed').hidden=false;
 const end=gameEnd();
 if(end)describe(end,'Save the game or replay any position.');
 else if(game.inCheck())describe(color(game.turn())+' is in check','Choose a legal response or run Stockfish.');
 else if(future.length)describe('Move '+game.moveNumber(),'Review this position or play a different line.');
 else if(!recent.length&&initial===standard)describe('Opening position','Play a move on the board or ask Stockfish.');
 else describe(color(game.turn())+' to play',recent.length?color(recent.at(-1).color)+' played '+recent.at(-1).san+'.':'Custom position');
 arrow(null);window.redrawCamera?.()
}
function render(){
 recent=game.history({verbose:true});selected=null;clearResult();draw();volume();save();
 const end=gameEnd(),side=color(game.turn()),turn=$('turn');
 turn.replaceChildren(element('span','stone'+(game.turn()==='b'?' black':'')),document.createTextNode(end||side+' to move'+(game.inCheck()?' · Check':'')));
 $('undo').disabled=$('first').disabled=!recent.length;
 $('redo').disabled=$('last').disabled=!future.length;
 $('copy').disabled=!recent.length&&!future.length;
 $('save').disabled=!recent.length&&!future.length&&initial===standard;
 $('hint').disabled=!!end;
 $('timeline').hidden=!!exercise;
 $('new').innerHTML=svg(exercise?'X':'Plus')+(exercise?'Exit drill':'New game');
 $('daily').hidden=!!exercise;$('historyCard').hidden=!!exercise;
 $('workspace').classList.toggle('drilling',!!exercise);
 if(exercise){renderExercise();return}
 const all=fullLine(),log=$('log');log.replaceChildren();
 $('plyCount').textContent=recent.length+' / '+all.length;
 $('opening').textContent=initial===standard?Studio.opening(recent):'Custom';
 if(!all.length)log.innerHTML='<div class="empty">'+svg('History')+'<span>Your moves will appear here</span></div>';
 const futureMoves=[];
 if(future.length){
  const copy=new Chess(game.fen());for(const code of future)futureMoves.push(copy.move(code))
 }
 let row,selectedRow=0;
 recent.concat(futureMoves).forEach((m,i)=>{
  if(!row||m.color==='w'){
   row=element('div','line');row.append(element('small','',m.before.split(' ')[5]+'.'),element('span','','…'),element('span'));log.append(row)
  }
  const target=row.children[m.color==='w'?1:2],jump=button(m.san,()=>seek(i+1));
  jump.className=(i===recent.length-1?'current':i>=recent.length?'later':'');
  jump.setAttribute('aria-label','Review '+color(m.color)+' '+m.san);
  if(i===recent.length-1){jump.setAttribute('aria-current','step');selectedRow=row.offsetTop||0}
  target.replaceChildren(jump)
 });
 log.scrollTop=future.length?Math.max(0,selectedRow-log.clientHeight/2):log.scrollHeight;
 syncBookmark();autoHint()
}
function seek(n){
 const all=fullLine();
 if(exercise||n<0||n>all.length||n===recent.length)return;
 window.closeCamera();cancelHint();game=Studio.replay(initial,all.slice(0,n));future=all.slice(n);render()
}
function move(m,after){
 if(exercise)return attemptDrill(m);
 if(future.length&&future[0]!==longMove(m))archiveCurrent(false);
 cancelHint();
 try{game.move(m)}catch{toast('That move is no longer legal.');return false}
 if(future.length)future=future[0]===longMove(m)?future.slice(1):[];
 render();if(after)after();if(game.isGameOver())archiveCurrent(false);
 return true
}
function choosePromotion(list,after){
 dialog('Promote the pawn','<p>Choose the piece to place on '+list[0].to+'.</p>',list.map(m=>button(names[m.promotion],()=>{closeModal();move(m,after)},m.promotion==='q')))
}
function playSquare(s){
 if(!s||game.isGameOver()||exercise?.solved)return;
 if(selected===s)selected=null;
 else if(game.get(s)?.color===game.turn())selected=s;
 else if(selected){
  const list=game.moves({verbose:true,square:selected}).filter(m=>m.to===s);
  if(list.length>1)return choosePromotion(list);
  if(list.length)return move(list[0]);selected=null
 }else if(game.get(s))toast(color(game.turn())+' to move');
 draw()
}
let drag=null,blockClickUntil=0;
$('board').onclick=e=>{if(performance.now()>=blockClickUntil||e.detail===0)playSquare(e.target.closest('.sq')?.dataset.sq)};
$('board').onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||game.isGameOver()||exercise?.solved)return;
 const b=e.target.closest('.sq'),s=b?.dataset.sq;
 if(!s||game.get(s)?.color!==game.turn())return;
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,s,size:b.getBoundingClientRect().width}
};
$('board').onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return;
 if(!drag.ghost){
  if(Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<7)return;
  $('board').setPointerCapture(e.pointerId);selected=drag.s;draw();
  drag.ghost=element('div','ghost');drag.ghost.innerHTML=pieceIcon(game.get(drag.s));
  drag.ghost.style.width=drag.size+'px';document.body.append(drag.ghost);
  $('board').querySelector('[data-sq="'+drag.s+'"]').classList.add('dragFrom')
 }
 drag.ghost.style.transform='translate('+(e.clientX-drag.size/2)+'px,'+(e.clientY-drag.size/2)+'px)'
};
function releaseDrag(e){
 if(!drag||drag.id!==e.pointerId)return;
 const prev=drag;drag=null;if(!prev.ghost)return;
 prev.ghost.remove();blockClickUntil=performance.now()+350;
 const target=e.type==='pointerup'?document.elementFromPoint(e.clientX,e.clientY)?.closest('.sq')?.dataset.sq:null;
 if(target&&target!==prev.s)playSquare(target);
 else{selected=null;draw()}
}
$('board').onpointerup=$('board').onpointercancel=$('board').onlostpointercapture=releaseDrag;
$('undo').onclick=()=>{if(!window.cameraUndo?.())seek(recent.length-1)};
$('first').onclick=()=>seek(0);$('redo').onclick=()=>seek(recent.length+1);$('last').onclick=()=>seek(fullLine().length);
$('flip').onclick=()=>{if(window.cameraLive?.())window.closeCamera();flip=!flip;save();draw();if(activePage==='camera')window.openCamera()};
function replacePosition(g,base,rest=[],reverse=flip){
 window.closeCamera();cancelHint();game=g;initial=base;future=rest;flip=reverse;closeModal();render()
}
$('new').onclick=()=>{
 if(exercise){exitExercise();return}
 const play=()=>{
  archiveCurrent(false);const g=new Chess();
  if(activePage==='camera'&&(window.liveTracking?.()||!window.cameraLive?.())){
   cancelHint();game=g;initial=g.fen();future=[];flip=false;closeModal();
   window.restartLive();render();return
  }
  replacePosition(g,g.fen(),[],false)
 };
 dialog('New game','<p>Your current moves will be saved to Library on this device.</p>',[
  button('Cancel',closeModal),button('Start game',play,true)])
};
$('setup').onclick=()=>{
 dialog('Open a position','<p>Load a FEN position or paste a PGN game. Your existing moves stay in Library.</p><textarea id="fen" rows="4" spellcheck="false" autocapitalize="off" aria-label="FEN or PGN"></textarea><p id="invalid" role="status"></p>',[button('Copy FEN',()=>copyText(game.fen())),button('Load',()=>{
  const value=$('fen').value.trim();
  if(!value||value.length>200000){$('invalid').textContent='Paste a single FEN or PGN game.';return}
  try{
   const g=new Chess();
   if(value.split(/\s/)[0].split('/').length===8)g.load(value);
   else{g.loadPgn(value);if(!g.history().length)throw Error('No moves')}
   const wk=g.findPiece({type:'k',color:'w'})[0],bk=g.findPiece({type:'k',color:'b'})[0];
   if(!wk||!bk||g.isAttacked(g.turn()==='w'?bk:wk,g.turn()))throw Error('Impossible position');
   archiveCurrent(false);replacePosition(g,g.history({verbose:true})[0]?.before||g.fen())
  }catch{$('invalid').textContent='Check the pieces, turn and move notation. The position could not be loaded.'}
 },true)]);
 $('fen').value=game.fen();$('fen').onfocus=()=>$('fen').select()
};
async function copyText(t){
 try{await navigator.clipboard.writeText(t);toast('Copied')}
 catch{dialog('Select and copy','<textarea readonly rows="5" id="textCopy"></textarea>');$('textCopy').value=t;$('textCopy').select()}
}
$('copy').onclick=()=>copyText(Studio.replay(initial,fullLine()).pgn());
window.addEventListener('keydown',e=>{
 if($('modal').open||exercise||activePage!=='board'||e.altKey||e.ctrlKey||e.metaKey||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();seek(recent.length+(e.key==='ArrowLeft'?-1:1))}
 if(e.key==='Escape'){selected=null;draw()}
});
let worker,ready=false,job=null,pending=null,timeoutId,workerURL='';
function engineStatus(text,on){$('engineState').textContent=text;$('lamp').classList.toggle('ready',!!on)}
function releaseURL(){if(workerURL){URL.revokeObjectURL(workerURL);workerURL=''}}
function recover(){
 clearTimeout(timeoutId);worker?.terminate();worker=null;releaseURL();job=null;ready=false;busy=false;pending=null;
 engineStatus('Stockfish unavailable',false);
 if(exercise)return;
 $('hint').disabled=game.isGameOver();$('hint').innerHTML=svg('RotateCw')+'Retry engine';
 describe('Engine paused','Try again or reload the page. You can keep playing on the board.')
}
function boot(){
 if(worker)return;
 engineStatus('Loading Stockfish 18',false);
 if(!window.StarkEngine)return recover();
 try{
  workerURL=URL.createObjectURL(new Blob([window.StarkEngine],{type:'text/javascript'}));
  const instance=worker=new Worker(workerURL);
  instance.onerror=()=>{if(worker===instance)recover()};
  timeoutId=setTimeout(recover,20000);
  worker.onmessage=({data})=>{
   if(typeof data!=='string'||worker!==instance)return;
   if(data==='uciok'){
    worker.postMessage('setoption name Hash value 16');
    worker.postMessage('setoption name MultiPV value 3');
    worker.postMessage('isready')
   }
   if(data==='readyok'){
    releaseURL();clearTimeout(timeoutId);ready=true;engineStatus('Stockfish 18 Lite',true);pump();return
   }
   if(data.startsWith('info depth ')&&job&&!job.cancel){
    const info=Studio.parseInfo(data);
    if(info&&info.rank<=3){
     job.records.set(info.depth+':'+info.rank,info);
     if(info.rank===1)$('depth').textContent='Depth '+info.depth
    }
   }
   if(data.startsWith('bestmove ')&&job){
    clearTimeout(timeoutId);const done=job;job=null;
    if(!done.cancel&&done.fen===game.fen()&&!exercise&&['board','camera'].includes(activePage))
     result(data.split(' ')[1],done.records);
    pump()
   }
  };
  worker.postMessage('uci')
 }catch{recover()}
}
function pump(){
 if(!pending||!ready||job)return;
 job=pending;pending=null;
 worker.postMessage('setoption name MultiPV value '+(job.single?1:3));
 worker.postMessage('position fen '+job.start+(job.moves?' moves '+job.moves:''));
 worker.postMessage('go movetime '+job.ms);timeoutId=setTimeout(recover,15000)
}
function cancelHint(){
 if(job&&!job.cancel){job.cancel=true;worker?.postMessage('stop')}
 pending=null;busy=false;
 deferredSpeech=false;if(hintText&&settings.voice)stopVoice()
}
function autoHint(){
 const side=activePage==='camera'?window.cameraRecommendation?.():settings.auto;
 if(!exercise&&!future.length&&['board','camera'].includes(activePage)&&!game.isGameOver()&&!hintMove&&!busy&&[game.turn(),'both'].includes(side))requestHint()
}
function requestHint(){
 if(exercise){exerciseButton();return}
 if(busy||game.isGameOver())return;
 if(hintMove){window.suppressLiveMove?.();if(settings.voice)stopVoice();clearResult();return}
 pending={single:!!window.liveTracking?.(),fen:game.fen(),start:initial,moves:recent.map(longMove).join(' '),ms:speeds[settings.speed][1],records:new Map()};
 busy=true;$('hint').disabled=true;$('hint').innerHTML=svg('AudioLines')+'Analyzing…';
 if(!worker&&document.readyState==='complete')boot();pump()
}
function result(uci,records){
 busy=false;activeLines=Studio.lines(game.fen(),uci,records);
 if(!activeLines.length){recover();return}
 const row=activeLines[0],m=row.move;hintMove=m;hintText=Studio.spoken(m);
 const top=element('div','moveTitle'),piece=element('span','bestPiece');piece.innerHTML=pieceIcon({color:m.color,type:m.piece});
 const label=element('div','bestLabel');
 label.append(element('h2','',Studio.title(m)),element('p','notation',m.from+'  →  '+m.to+'   ·   '+m.san));
 top.append(piece,label);
 const score=element('span','score',row.score.value);score.title=row.score.description;
 top.append(score);$('advice').replaceChildren(top);
 const rail=element('div','rail'),part=element('span');
 part.style.width=(row.score.fraction*100)+'%';rail.setAttribute('aria-label',row.score.description);rail.append(part);
 $('advice').append(rail);$('coach').classList.add('hasMove');
 $('hint').disabled=false;$('hint').innerHTML=svg('Eye')+'Hide move';$('repeat').hidden=!settings.voice;
 $('depth').textContent=row.info.depth?'Depth '+row.info.depth:'';
 $('analysis').hidden=activeLines.length<2;if(activeLines.length>1)showLines();arrow(m);window.redrawCamera?.();
 if(settings.voice)speakBest()
}
function showLines(){
 const root=$('variations');root.replaceChildren();
 for(const [i,row] of activeLines.entries()){
  const entry=element('div','optionLine'),line=element('div','optionTop');
  const kind=i===0?'Best move':'Alternative '+i;
  line.append(element('b','',row.move.san),element('span','',kind+(row.info.depth?' · Depth '+row.info.depth:'')),
   element('strong','',row.score.value));
  entry.append(line,element('p','pv',row.moves.map(m=>m.san).join('   ')));
  const facts=Studio.facts(row);if(facts.length)entry.append(element('p','fact',facts.join(' · ')));
  root.append(entry)
 }
 root.append(element('small','', 'Scores favor White when positive. M indicates mate.'))
}
$('compare').onclick=()=>{
 const show=$('variations').hidden;$('variations').hidden=!show;$('compare').setAttribute('aria-expanded',show)
};
$('hint').onclick=requestHint;
window.addEventListener('DOMContentLoaded',boot);
