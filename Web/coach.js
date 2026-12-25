'use strict';
const $=id=>document.getElementById(id), bridge=window.webkit?.messageHandlers?.coach;
const files='abcdefgh', names={p:'Pawn',r:'Rook',n:'Knight',b:'Bishop',q:'Queen',k:'King'}, color=c=>c==='w'?'White':'Black';
const svg=n=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+icons[n]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',svg(el.dataset.icon)));
function element(tag,cls,txt){const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el}
function button(label,fn,primary){let b=element('button',primary?'primary':'',label);b.onclick=fn;return b}
let saveData={};
try{saveData=JSON.parse(localStorage.getItem('stark-v1')||'{}')}catch{}
let game=new Chess(), initial=game.fen(), flip=false, selected=null, hintMove=null, hintText='', recent=[], busy=false;
const settings={voice:false,auto:'off',autoMove:false,...saveData?.settings};
try{
 if(saveData?.initial){
  game.load(saveData.initial);initial=game.fen();
  for(const move of saveData.moves)game.move(move);
  flip=!!saveData.flip;
 }
}catch{game.reset();initial=game.fen()}
const longMove=m=>m.from+m.to+(m.promotion||'');
function save(){
 try{localStorage.setItem('stark-v1',JSON.stringify({settings,initial,moves:recent.map(longMove),flip}))}catch{}
}
let timer;
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3000)}
function dialog(title,html,items=[]){
 $('title').textContent=title;$('body').innerHTML=html;$('actions').replaceChildren(...items);
 if(!$('modal').open)$('modal').showModal()
}
const closeModal=()=>$('modal').close();
$('close').onclick=closeModal;
function speak(text){
 if(bridge){bridge.postMessage({speak:text});return}
 if(!('speechSynthesis' in window)){if(text)toast('Speech is unavailable in this browser.');return}
 speechSynthesis.cancel();
 if(!text)return;
 const u=new SpeechSynthesisUtterance(text);u.lang='en-US';u.rate=.95;
 u.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))toast('Tap the speaker beside the hint to play it.')};
 speechSynthesis.speak(u)
}
function volume(){
 let b=$('sound');b.classList.toggle('on',settings.voice);b.innerHTML=svg(settings.voice?'Volume2':'VolumeX')+(settings.voice?'Voice on':'Voice off');
 b.setAttribute('aria-label',settings.voice?'Turn off spoken hints':'Turn on spoken hints');b.setAttribute('aria-pressed',settings.voice)
}
$('sound').onclick=()=>{settings.voice=!settings.voice;volume();save();speak(settings.voice?hintText||'Voice hints on.':'')};
$('repeat').onclick=()=>speak(hintText);
$('prefs').onclick=()=>{
 dialog('Coach settings','<label for="auto">Show hints automatically</label><select id="auto"><option value="off">Only when I ask</option><option value="w">On White’s turn</option><option value="b">On Black’s turn</option><option value="both">For both sides</option></select><label class="setting" for="autoMove">Accept clear camera moves automatically<input type="checkbox" id="autoMove"></label><p>The camera must see the same legal move in three steady frames. Keep the board still. Use Undo if a piece is misread.</p><label class="setting" for="voice">Speak hints<input type="checkbox" id="voice"></label>',[button('Done',()=>{
  const was=settings.voice;
  settings.auto=$('auto').value;settings.autoMove=$('autoMove').checked;settings.voice=$('voice').checked;volume();save();closeModal();
  if(was!==settings.voice)speak(settings.voice?hintText||'Voice hints on.':'');
  autoHint()
 },true)]);
 $('auto').value=settings.auto;$('autoMove').checked=settings.autoMove;$('voice').checked=settings.voice
};
$('guide').onclick=()=>dialog('Practice with Stark',
 '<h3>Play a position</h3><p>Tap a piece, then a highlighted square. Enter both sides on the board or use the pencil to paste a FEN or PGN. Your position stays on this device.</p><h3>Get spoken hints</h3><p>Turn on Voice and tap Show hint. The coach settings let you request hints automatically for either side. To hear them through your glasses, choose them as the audio output in Control Center.</p><h3>Use a physical board</h3><p>Match your pieces to the digital board. Sit facing White or flip the board for Black. Open Camera, take a reference image and mark the four outer corners, starting at the top left and going clockwise. Make one move at a time and take your hand away.</p><p>'+(bridge?'Select Connect glasses to authorize the Meta camera. Keep this app in the foreground. Line up the corners again if you move your head.':'Safari can use the phone camera or photos imported from your glasses. A direct glasses feed requires the native app.')+'</p><p>Images are processed locally. Ask anyone in view before starting. Use hints for solo practice or agreed coaching only.</p>',[button('Got it',closeModal,true)]);
$('about').onclick=()=>dialog('About Stark Chess','<p>Stockfish 18 Lite analyzes moves on this device. Chess.js checks the rules. The chess art by Cburnett and Rfc1394 was adapted by shaack and recolored here under CC BY-SA 3.0.</p><p><a href="credits.txt">Full credits and licenses</a></p><p><a href="https://github.com/nmrugg/stockfish.js/tree/v18.0.0">Stockfish.js source</a></p>');
function point(square){
 let x=files.indexOf(square[0]),y=8-Number(square[1]);if(flip){x=7-x;y=7-y}
 return [x*100+50,y*100+50]
}
function arrow(m){
 if(!m){$('mark').innerHTML='';return}
 const [x,y]=point(m.from),[a,b]=point(m.to),len=Math.hypot(a-x,b-y),rot=Math.atan2(b-y,a-x)*180/Math.PI;
 $('mark').innerHTML='<g transform="translate('+x+' '+y+') rotate('+rot+')" opacity=".9" stroke="#483412" stroke-width="2" stroke-linejoin="round" fill="#ffbd46"><path d="M 10 -11 H '+(len-43)+' V -28 L '+(len-2)+' 0 L '+(len-43)+' 28 V 11 H 10 A 11 11 0 0 1 10 -11 Z"/></g>'
}
function draw(){
 const root=$('board'),targets=selected?game.moves({square:selected,verbose:true}).map(m=>m.to):[],check=game.inCheck(),last=recent.at(-1);
 const block=document.createDocumentFragment();
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){
  let s=files[flip?7-x:x]+(flip?y+1:8-y),p=game.get(s);
  let b=element('button','sq'+((x+y)%2?' dark':'')+([last?.from,last?.to].includes(s)?' last':'')+(s===selected?' selected':'')+(targets.includes(s)?' target'+(p?' hit':''):'')+(check&&p?.type==='k'&&p.color===game.turn()?' check':''));
  b.dataset.sq=s;b.setAttribute('aria-label',s+(p?', '+color(p.color)+' '+names[p.type]:'')+(targets.includes(s)?', legal move':''));
  if(p)b.innerHTML='<svg class="piece" viewBox="0 0 40 40" aria-hidden="true"><use href="#'+p.color+p.type+'"/></svg>';
  if(!x)b.append(element('span','rank',s[1]));if(y===7)b.append(element('span','file',s[0]));
  block.append(b)
 }
 root.replaceChildren(block);arrow(hintMove)
}
function gameEnd(){
 if(game.isCheckmate())return color(game.turn()==='w'?'b':'w')+' wins by checkmate';
 if(game.isStalemate())return 'Stalemate';
 if(game.isThreefoldRepetition())return 'Draw by repetition';
 if(game.isInsufficientMaterial())return 'Draw by material';
 return game.isDraw()?'Draw':''
}
function describe(title,copy){
 $('advice').replaceChildren(element('h2','',title),element('p','',copy))
}
function render(){
 recent=game.history({verbose:true});selected=hintMove=null;hintText='';save();draw();volume();
 const end=gameEnd(),side=color(game.turn()),turn=$('turn');
 turn.replaceChildren(element('span','stone'+(game.turn()==='b'?' black':'')),document.createTextNode(end||side+' to move'+(game.inCheck()?' · Check':'')));
 $('undo').disabled=!recent.length;$('copy').disabled=!recent.length;
 $('hint').disabled=!!end;$('repeat').hidden=true;$('depth').textContent='';
 $('hint').innerHTML=svg('Lightbulb')+'Show hint';
 if(end)describe(end,'Start a new game or undo a move to study another line.');
 else if(game.inCheck())describe(side+' is in check','Look for a king move, a capture or a way to block the attack.');
 else if(!recent.length&&initial===new Chess().fen())describe('Find your first move','Tap a piece to see its legal moves, or ask Stockfish for a hint.');
 else describe('Find the next move',recent.length?color(recent.at(-1).color)+' played '+recent.at(-1).san+'. Look for checks, captures and threats.':'Compare the threats on both sides before you move.');
 const log=$('log');log.replaceChildren();
 if(!recent.length)log.innerHTML='<div class="empty">'+svg('History')+'Your moves will appear here</div>';
 let row;
 for(let m of recent){
  if(!row||m.color==='w'){
   row=element('div','line');row.append(element('small','',m.before.split(' ')[5]+'.'),element('span','','…'),element('span'));log.append(row)
  }
  const target=row.children[m.color==='w'?1:2];if(m===recent.at(-1))target.replaceChildren(element('b','',m.san));else target.textContent=m.san
 }
 log.scrollTop=log.scrollHeight;
 autoHint()
}
function move(m,after){
 cancelHint();
 try{game.move(m)}catch{toast('That move is no longer legal.');return false}
 render();if(after)after();return true
}
function choosePromotion(list,after){
 dialog('Choose a promotion','<p>Which piece should replace the pawn?</p>',list.map(m=>button(names[m.promotion],()=>{closeModal();move(m,after)},m.promotion==='q')))
}
$('board').onclick=e=>{
 const s=e.target.closest('.sq')?.dataset.sq;if(!s||game.isGameOver())return;
 if(selected===s)selected=null;
 else if(game.get(s)?.color===game.turn())selected=s;
 else if(selected){
  const list=game.moves({verbose:true,square:selected}).filter(m=>m.to===s);
  if(list.length>1)return choosePromotion(list);
  if(list.length)return move(list[0]);selected=null
 }else if(game.get(s))toast(color(game.turn())+' to move');
 draw()
};
$('undo').onclick=()=>{if(!recent.length)return;window.closeCamera();cancelHint();game.undo();render()};
$('flip').onclick=()=>{window.closeCamera();flip=!flip;save();draw()};
function replacePosition(g,base){
 window.closeCamera();cancelHint();game=g;initial=base;closeModal();render()
}
$('new').onclick=()=>dialog('Start a new game?','<p>This resets your board and move list. Your voice and camera preferences stay the same.</p>',[button('Cancel',closeModal),button('New game',()=>{const g=new Chess();replacePosition(g,g.fen())},true)]);
$('setup').onclick=()=>{
 dialog('Set position','<p>Paste a FEN position or a PGN game. This replaces the board and move history.</p><textarea id="fen" rows="4" spellcheck="false" autocapitalize="off" aria-label="FEN or PGN"></textarea><p id="invalid" role="status"></p>',[button('Copy FEN',()=>copyText(game.fen())),button('Load',()=>{
  let value=$('fen').value.trim();if(!value){$('invalid').textContent='Enter a FEN position or a PGN game.';return}
  try{
   const g=new Chess();
   if(value.split(/\s/)[0].split('/').length===8)g.load(value);
   else {g.loadPgn(value);if(!g.history().length)throw Error('No moves')}
   const wk=g.findPiece({type:'k',color:'w'})[0],bk=g.findPiece({type:'k',color:'b'})[0];
   if(!wk||!bk||g.isAttacked(g.turn()==='w'?bk:wk,g.turn()))throw Error('Impossible position');
   replacePosition(g,g.history({verbose:true})[0]?.before||g.fen())
  }catch{$('invalid').textContent='Check the pieces, turn and move notation. The position could not be loaded.'}
 },true)]);
 $('fen').value=game.fen();$('fen').onfocus=()=>$('fen').select()
};

async function copyText(t){
 try{await navigator.clipboard.writeText(t);toast('Copied')}
 catch{dialog('Select and copy','<textarea readonly rows="5" id="textCopy"></textarea>');$('textCopy').value=t;$('textCopy').select()}
}
$('copy').onclick=()=>copyText(game.pgn());
let worker,ready=false,job=null,pending=null,lastInfo={},timeoutId;
function engineStatus(t,on){$('engineState').textContent=t;$('lamp').classList.toggle('ready',!!on)}
function recover(){
 clearTimeout(timeoutId);worker?.terminate();worker=null;job=null;ready=false;busy=false;pending=null;
 engineStatus('Stockfish unavailable',false);$('hint').disabled=game.isGameOver();$('hint').innerHTML=svg('RotateCw')+'Retry engine';
 describe('Engine paused','Try again or reload the page. You can keep playing on the board.')
}
function boot(){
 if(worker)return;
 engineStatus('Loading Stockfish 18',false);
 if(!window.StarkEngine)return recover();
 try{
  const url=URL.createObjectURL(new Blob([window.StarkEngine],{type:'text/javascript'}));
  worker=new Worker(url);worker.onerror=()=>{URL.revokeObjectURL(url);recover()};
  timeoutId=setTimeout(recover,20000);
  worker.onmessage=({data})=>{
   if(typeof data!=='string')return;
   if(data==='uciok'){worker.postMessage('setoption name Hash value 16');worker.postMessage('isready')}
   if(data==='readyok'){
    URL.revokeObjectURL(url);clearTimeout(timeoutId);ready=true;engineStatus('Stockfish 18 Lite',true);pump();return
   }
   if(data.startsWith('info depth ')&&job){
    const fields=data.split(' ');if(fields.includes('pv'))lastInfo={depth:fields[2],pv:fields.slice(fields.indexOf('pv')+1,fields.indexOf('pv')+5)};
   }
   if(data.startsWith('bestmove ')&&job){
    clearTimeout(timeoutId);const done=job;job=null;
    if(!done.cancel&&done.fen===game.fen())result(data.split(' ')[1],lastInfo);
    pump()
   }
  };
  worker.postMessage('uci')
 }catch{recover()}
}
function pump(){
 if(!pending||!ready||job)return;
 job=pending;pending=null;lastInfo={};
 worker.postMessage('position fen '+initial+(recent.length?' moves '+recent.map(longMove).join(' '):''));
 worker.postMessage('go movetime 650');timeoutId=setTimeout(recover,12000)
}
function cancelHint(){
 if(job&&!job.cancel){job.cancel=true;worker.postMessage('stop')}
 pending=null;busy=false;
 if(hintText)speak('')
}
function autoHint(){
 if(!game.isGameOver()&&!hintMove&&!busy&&[game.turn(),'both'].includes(settings.auto))requestHint()
}
function requestHint(){
 if(busy||game.isGameOver())return;
 if(hintMove){if(settings.voice)speak('');renderWithoutAuto();return}
 pending={fen:game.fen()};busy=true;
 $('hint').disabled=true;$('hint').innerHTML=svg('AudioLines')+'Analyzing…';
 if(!worker&&document.readyState==='complete')boot();pump()
}
function renderWithoutAuto(){
 const current=settings.auto;settings.auto='off';render();settings.auto=current;save()
}
function result(uci,info){
 busy=false;const m=game.moves({verbose:true}).find(m=>longMove(m)===uci);
 if(!m){recover();return}
 hintMove=m;const castle=m.flags.includes('k')?'kingside':m.flags.includes('q')?'queenside':'';
 let title=castle?'Castle '+castle:names[m.piece]+(m.captured?' takes ':' to ')+m.to;
 if(m.promotion)title+=' = '+m.promotion.toUpperCase();
 const say=s=>s[0].toUpperCase()+' '+s[1];
 hintText=color(m.color)+'. '+(castle?title:names[m.piece]+' from '+say(m.from)+(m.captured?', takes on ':', to ')+say(m.to)+(m.promotion?'. Promote to '+names[m.promotion]:''))+(m.san.endsWith('#')?'. Checkmate.':m.san.endsWith('+')?'. Check.':'.');
 const clone=new Chess(game.fen()),line=[];
 for(const u of info.pv||[uci]){
  try{line.push(clone.move(u).san)}catch{break}
 }
 const explanation=m.san.endsWith('#')?'This move delivers checkmate.':castle?'Bring the king to safety and move the rook into play.':m.san.endsWith('+')?'This puts the opposing king in check.':m.captured?'Capture the '+names[m.captured].toLowerCase()+' from '+m.from+'.':m.promotion?'Promote the pawn to a '+names[m.promotion].toLowerCase()+'.':m.piece==='p'&&['e4','d4','e5','d5'].includes(m.to)?'Take space in the center.':(['n','b'].includes(m.piece)&&[1,8].includes(+m.from[1])&&recent.length<18)?'Develop a piece from the back rank.':'Move the '+names[m.piece].toLowerCase()+' from '+m.from+' to '+m.to+'.';
 describe(title,explanation);
 if(line.length>1)$('advice').append(element('div','variation',line.join('   ')));
 $('hint').disabled=false;$('hint').innerHTML=svg('Eye')+'Hide hint';$('repeat').hidden=false;
 $('depth').textContent=info.depth?'Depth '+info.depth:'';arrow(m);
 if(settings.voice)speak(hintText)
}
$('hint').onclick=requestHint;
window.addEventListener('DOMContentLoaded',boot);
render();
