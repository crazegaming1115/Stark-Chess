'use strict';
let games=read('stark-library-v1',[]),solved=read('stark-practice-v1',{});
if(!Array.isArray(games))games=[];
if(!solved||typeof solved!=='object')solved={};
const sections={board:'onBoard',camera:'onCam',practice:'practice',library:'library'};
function showWorkspace(page){
 activePage=page;
 const board=page==='board'||page==='camera';
 $('workspace').hidden=!board;$('collection').hidden=board;
 for(const [key,id] of Object.entries(sections)){
  const active=key===(exercise?'practice':page);
  $(id).classList.toggle('active',active);$(id).setAttribute('aria-pressed',active)
 }
 $('timeline').classList.toggle('cameraMode',page==='camera');
 if(!board)renderCollection()
}
window.showWorkspace=showWorkspace;
function steer(page){
 if(exercise)restoreOriginal();
 if(page==='camera'){window.openCamera();return}
 window.closeCamera();
 if(page!=='board'){
  cancelHint();clearResult();showWorkspace(page)
 }else autoHint()
}
$('practice').onclick=()=>steer('practice');$('library').onclick=()=>steer('library');
$('resume').onclick=()=>steer('board');
function syncBookmark(){
 const saved=games.some(g=>g.initial===initial&&g.moves.join(' ')===fullLine().join(' '));
 $('save').innerHTML=svg(saved?'Save':'Bookmark');$('save').classList.toggle('saved',saved);
 $('save').setAttribute('aria-label',saved?'Game saved in library':'Save game')
}
function archiveCurrent(show=true){
 if(exercise)return;
 const moves=fullLine();
 if(!moves.length&&initial===standard)return;
 const g=Studio.replay(initial,moves),details=g.history({verbose:true});
 const name=initial===standard?(Studio.opening(details)||'Board session'):'Custom position';
 const item={name,id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),saved:Date.now(),initial,
  custom:initial!==standard,moves,flip,fen:g.fen(),result:gameEnd(g)};
 const updated=Studio.archive(games,item);
 if(write('stark-library-v1',updated)){games=updated;syncBookmark();if(show)toast('Saved in Library')}
 else toast('Storage is full. Copy your PGN to keep this game.')
}
$('save').onclick=()=>archiveCurrent();
function mini(g,reverse=false){
 const root=element('span','mini');root.setAttribute('aria-hidden','true');
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){
  const cell=element('span',(x+y)%2?'dark':''),p=g.get(files[reverse?7-x:x]+(reverse?y+1:8-y));
  if(p)cell.innerHTML=pieceIcon(p);root.append(cell)
 }
 return root
}
function todaysDrill(){
 const now=new Date();
 const day=Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000);
 return Studio.mates[day%Studio.mates.length]
}
function refreshDaily(){
 const daily=todaysDrill();
 $('dailyDiagram').replaceChildren(mini(new Chess(daily.fen),daily.side==='b'));
 $('dailyTitle').textContent=daily.name;
 $('dailySide').textContent=(solved[daily.id]?'Solved · ':'Mate in one · ')+color(daily.side)+' to move';
 $('daily').onclick=()=>startExercise(daily)
}
function removeGame(item){
 dialog('Remove this save?','<p>Only this entry will be removed from the Library. Your active board stays as it is.</p>',[
  button('Cancel',closeModal),button('Remove save',()=>{
   const kept=games.filter(g=>g.id!==item.id);
   if(write('stark-library-v1',kept)){games=kept;renderCollection();syncBookmark()}
   else toast('Could not update the library.');
   closeModal()
  },true)])
}
function openSave(item){
 try{
  const g=Studio.replay(item.initial,item.moves);
  archiveCurrent(false);replacePosition(g,item.initial,[],item.flip)
 }catch{toast('This saved game could not be opened.')}
}
function renderCollection(){
 const content=$('items'),controls=$('sectionControls');
 controls.replaceChildren();content.replaceChildren();
 const practice=activePage==='practice';
 $('sectionTitle').textContent=practice?'Practice':'Game library';
 $('sectionLabel').textContent=practice?'Training room':'On this device';
 content.className=practice?'training':'savedGames';
 if(practice){
  const tabs=element('div','switch');
  for(const [key,label] of [['mate','Mate in one'],['line','Openings']]){
   const b=button(label,()=>{practiceTab=key;renderCollection()});b.classList.toggle('selected',practiceTab===key);
   b.setAttribute('aria-pressed',practiceTab===key);tabs.append(b)
  }
  const set=practiceTab==='mate'?Studio.mates:Studio.openings;
  const progress=set.filter(d=>solved[d.id]).length;
  controls.append(tabs,element('span','progress',progress+' of '+set.length+' complete'));
  for(const d of set){
   const b=button(null,()=>startExercise(d));b.className='studyItem';
   const g=d.fen?new Chess(d.fen):Studio.replay(standard,d.line.slice(0,Math.min(6,d.line.length)));
   const label=element('span','itemText'),badge=element('span','itemIcon'+(solved[d.id]?' solved':''));
   badge.innerHTML=svg(solved[d.id]?'CircleCheck':'ChevronRight');
   label.append(element('strong','',d.name),element('small','',color(d.side)+(d.fen?' to move':' · '+Math.ceil(d.line.length/2)+' turns')));
   b.append(mini(g,d.side==='b'),label,badge);content.append(b)
  }
  return
 }
 controls.append(element('span','progress',games.length+' of 40 saves · newest first'));
 if(!games.length){
  const empty=element('div','emptyLibrary');
  empty.innerHTML=svg('Bookmark')+'<h2>No saved games yet</h2><p>Play a move, then tap the bookmark below the board to keep the game here.</p>';
  empty.append(button('Open board',()=>steer('board'),true));content.append(empty)
 }
 for(const item of games){
  let g;try{g=new Chess(item.fen)}catch{continue}
  const card=element('div','saveCard'),b=button(null,()=>openSave(item)),text=element('span','itemText');
  b.className='openSave';
  text.append(element('small','',new Date(item.saved).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})),
   element('strong','',item.name),element('small','',item.result||Math.ceil(item.moves.length/2)+(item.moves.length<=2?' move':' moves')+' · '+color(g.turn())+' to play'));
  b.append(mini(g,item.flip),text);
  const actions=element('div','saveActions');
  const copy=button(null,()=>copyText(Studio.replay(item.initial,item.moves).pgn()));copy.innerHTML=svg('Clipboard');
  copy.setAttribute('aria-label','Copy saved PGN');copy.title='Copy PGN';
  const remove=button(null,()=>removeGame(item));remove.innerHTML=svg('Trash2');
  remove.setAttribute('aria-label','Remove saved game');remove.title='Remove save';
  actions.append(copy,remove);card.append(b,actions);content.append(card)
 }
}
function startExercise(data){
 if(!exercise)practiceOriginal=snapshot();
 cancelHint();window.closeCamera();
 exercise={...data,solved:false,wrong:false,step:0,shown:false};
 practiceTab=data.type;game=new Chess(data.fen||standard);initial=game.fen();future=[];flip=data.side==='b';
 if(data.line&&game.turn()!==data.side)game.move(data.line[exercise.step++]);
 showWorkspace('board');render()
}
function restoreOriginal(){
 if(!exercise||!practiceOriginal)return;
 const saved=practiceOriginal;exercise=null;practiceOriginal=null;
 game=Studio.replay(saved.initial,saved.moves);initial=saved.initial;future=saved.future;flip=saved.flip;
 cancelHint();showWorkspace('board');render()
}
function exitExercise(){restoreOriginal();steer('practice')}
function renderExercise(){
 const d=exercise;
 $('speed').hidden=true;$('hint').disabled=false;$('analysis').hidden=true;$('repeat').hidden=true;
 $('coach').classList.remove('hasMove');$('coachTitle').textContent=d.type==='mate'?'Mate in one':'Opening drill';
 $('depth').textContent=d.line?Math.ceil(d.step/2)+' / '+Math.ceil(d.line.length/2):color(d.side)+' to play';
 $('hint').innerHTML=svg(d.solved?'ChevronRight':'Eye')+(d.solved?'Next drill':'Show move');
 if(d.solved){
  describe(d.type==='mate'?'Checkmate':'Line complete',recent.map(m=>m.san).join('  '));
  $('advice').append(button('Try again',()=>startExercise(d)));return
 }
 if(d.wrong)describe('Try again',d.type==='mate'?'Find a check that leaves no legal reply.':'That move is outside this practice line.');
 else describe(d.name,d.type==='mate'?'Find checkmate for '+color(d.side)+' in one move.':'Play '+color(d.side)+'. The other side replies automatically.');
 if(d.line){
  const seq=element('div','drillMoves');
  d.line.forEach((move,i)=>seq.append(element('span',i<d.step?'done':i===d.step?'now':'',i<=d.step?move:'·')));
  $('advice').append(seq)
 }
}
function attemptDrill(m){
 const d=exercise;if(!d||d.solved)return false;
 const next=new Chess(game.fen());let actual;
 try{actual=next.move(m)}catch{return false}
 if(d.type==='mate'?!next.isCheckmate():actual.san!==d.line[d.step]){
  d.wrong=true;selected=null;hintMove=null;draw();renderExercise();return false
 }
 game.move(m);d.wrong=false;d.step++;
 if(d.line&&d.step<d.line.length)game.move(d.line[d.step++]);
 d.solved=d.type==='mate'||d.step===d.line.length;
 if(d.solved){solved[d.id]=true;write('stark-practice-v1',solved);refreshDaily()}
 render();return true
}
function exerciseButton(){
 const d=exercise;if(!d)return;
 if(d.solved){
  const set=d.line?Studio.openings:Studio.mates;
  startExercise(set[(set.findIndex(i=>i.id===d.id)+1)%set.length]);return
 }
 const m=game.moves({verbose:true}).find(m=>d.type==='mate'?m.san.endsWith('#'):m.san===d.line[d.step]);
 if(!m)return;
 hintMove=m;d.shown=true;arrow(m);
 describe(Studio.title(m),m.from+' → '+m.to+' · '+m.san)
}
render();refreshDaily();
