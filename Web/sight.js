/* Position checks for a known game. Contrast at the base of a piece is much
 * less sensitive to a change of viewpoint than the shape of its head. All
 * values are relative to the two colours of the board in the current frame.
 * No camera data, model or calibration is stored on disk. */
'use strict';
(function(root){
 const {min,max,abs,sqrt}=Math;
 const clamp=v=>max(0,min(1,v));
 const quantile=(a,t=.5)=>a.slice().sort((x,y)=>x-y)[Math.floor((a.length-1)*t)];
 const index=s=>(8-Number(s[1]))*8+s.charCodeAt(0)-97;
 const side=c=>c==='w'?1:c==='b'?-1:0;
 const layout=board=>board.flat().map(p=>side(p?.color));
 const parity=i=>(i+(i>>3))&1;
 function cells(sample,reverse=false){
  const a=sample.gray,out=[],surfaces=[[],[]];
  for(let k=0;k<64;k++){
   const start=(k>>3)*2048+(k&7)*16;
   const rim=[],center=[];
   let sum=0,sq=0,edge=0;
   for(const y of [2,3,12,13])for(const x of [2,3,12,13])rim.push(a[start+128*y+x]);
   const tile=parity(k);
   const surface=quantile(rim,tile ? .33:.67);
   surfaces[tile].push(surface);
   for(let y=5;y<=11;y++)for(let x=4;x<=11;x++){
    const i=start+(reverse?15-y:y)*128+x,v=a[i];
    center.push(v);sum+=v;sq+=v*v;
    edge+=abs(v-a[i+1])+abs(v-a[i+128])
   }
   const mean=sum/center.length;
   out.push({mean,surface,tile,dev:sqrt(max(0,sq/center.length-mean*mean)),edge:edge/(2*center.length),
             lo:quantile(center,.2),hi:quantile(center,.8)})
  }
  const light=quantile(surfaces[0],.55),dark=quantile(surfaces[1],.45);
  const span=light-dark;
  if(span<23)return null;
  const contrast=max(65,span);
  const quiet=quantile(out.map(c=>c.edge),.24);
  for(const c of out){
   const base=c.tile?dark:light;
   const rim=base+max(-.15*contrast,min(.15*contrast,c.surface-base));
   const noise=max(2,min(8,quiet));
   c.value=(c.mean-dark)/contrast;
   c.offset=(c.mean-rim)/contrast;
   c.texture=max(0,c.dev-noise)/contrast;
   c.detail=max(0,c.edge-noise)/contrast;
   c.occupied=clamp(max((abs(c.mean-rim)-noise*1.7-3)/(contrast*.13),
                        (c.dev-1.2*noise-1.5)/(contrast*.065),
                        (c.edge-1.35*noise-1.6)/(contrast*.05)));
  }
  return out
 }
 function rotate(a){return a.slice().reverse()}
 function compare(view,pieces){
  let busy=0,flat=0,n=0,white=[],black=[],hits=0,wrong=0,empty=0,extras=0,dim=0;
  for(let i=0;i<64;i++){
   const c=view[i],p=pieces[i];
   if(!p){
    empty++;flat+=c.occupied;
    if(c.occupied>.85)extras++;
    continue
   }
   n++;busy+=c.occupied;
   if(c.occupied<.18)dim++;
   (p===1?white:black).push(c.value);
   if(p*(c.value-.42)>.09)hits++;
   if(p*(c.value-.42)<-.22)wrong++
  }
  const separation=white.length&&black.length?quantile(white)-quantile(black):0;
  const score=(busy/max(1,n)-flat/max(1,empty))+(hits-wrong)/max(n,1)+separation;
  return {score,n,busy:busy/max(1,n),flat:flat/max(1,empty),hits,wrong,extras,dim,separation}
 }
 function orientation(sample,pieces){
  const view=cells(sample);
  if(!view)return null;
  const normal=compare(view,pieces),reverse=compare(rotate(view),pieces);
  const flip=reverse.score>normal.score;
  const best=flip?reverse:normal;
  const margin=abs(normal.score-reverse.score);
  return {...best,margin,flip}
 }
 // A position provides up to 64 examples of this particular set and light.
 // Learn the typical appearance of each side on light and dark squares from
 // medians. Ignore outliers so a couple of changed squares cannot drive the fit.
 function models(view,pieces){
  const models=[];
  for(const tile of [0,1]){
   const table={};
   for(const player of [-1,0,1]){
    const group=view.filter((c,i)=>c.tile===tile&&pieces[i]===player);
    const defaults=player===0?[tile?0:1,0,0,0]:
       player===1?[tile ? .54:.75,tile ? .54:-.25,.15,.09]:
                  [tile?-.08:.1,tile?-.08:-.9,.11,.08];
    const med=['value','offset','texture','detail'].map((key,j)=>{
     if(!group.length)return defaults[j];
     const q=quantile(group.map(c=>c[key]));
     return group.length>=3?q:.65*q+.35*defaults[j]
    });
    table[player]=med
   }
   models.push(table)
  }
  return models
 }
 function distance(c,model){
  const d=abs(c.value-model[0]),o=abs(c.offset-model[1]);
  return d+.55*o+.46*abs(c.texture-model[2])+.85*abs(c.detail-model[3])
 }
 function evidence(before,after,pieces){
  const ref=models(before,pieces),next=models(after,pieces);
  const out=[];
  for(let i=0;i<64;i++){
   const a=before[i],b=after[i],tile=a.tile,old=pieces[i],vote=[0,0,0];
   for(const player of [-1,0,1]){
    if(player===old)continue;
    const oldFit=distance(a,ref[tile][player])-distance(a,ref[tile][old]);
    const newFit=distance(b,next[tile][old])-distance(b,next[tile][player]);
    const change=distance(a,[b.value,b.offset,b.texture,b.detail]);
    const support=min(oldFit,newFit,change);
    vote[player+1]=max(-1,min(1,support/.36))+.28*min(1,change/.28)
   }
   out.push(vote)
  }
  return out
 }
 function changes(m){
  const side=m.color==='w'?1:-1;
  const out=[[index(m.from),0],[index(m.to),side]];
  if(m.flags.includes('e'))out.push([index(m.to[0]+m.from[1]),0]);
  if(m.flags.includes('k'))out.push([index('h'+m.from[1]),0],[index('f'+m.from[1]),side]);
  if(m.flags.includes('q'))out.push([index('a'+m.from[1]),0],[index('d'+m.from[1]),side]);
  return out
 }
 function rank(before,after,pieces,legal){
  if(!before||!after||!legal.length)return null;
  const votes=evidence(before,after,pieces);
  const list=[];
  for(const move of legal){
   if(move.promotion&&move.promotion!=='q')continue;
   const delta=changes(move);
   const scores=delta.map(([i,player])=>votes[i][player+1]);
   const weak=min(...scores);
   const total=scores.reduce((n,v)=>n+v-.42,0)+weak*.4;
   list.push({move,delta,weak,total,scores})
  }
  list.sort((a,b)=>b.total-a.total);
  const best=list[0];
  if(!best)return null;
  const others=votes.map((v,k)=>best.delta.some(([i])=>k===i)?0:max(...v)).sort((a,b)=>b-a);
  // Empty cells can pick up the top of a tall piece after a head turn.
  // A second occupied square appearing to empty is much stronger evidence
  // that more than one move was played, or that a hand is still in view.
  const conflict=votes.some((v,k)=>pieces[k]&&v[1]>.82&&!best.delta.some(([i])=>k===i));
  const margin=best.total-(list[1]?.total??0);
  return {move:best.move,weak:best.weak,total:best.total,margin,others,conflict,scores:best.scores}
 }
 // A start is a very specific position. A bare checkerboard, a hand, a
 // displaced grid or an already advanced pawn must never become its reference.
 function match(sample,pieces,initial){
  const m=orientation(sample,pieces);
  if(!m||m.margin<.65||m.n<4||m.separation<.17||
    m.busy<.68||m.busy-m.flat<.32||m.hits<m.n*.57||m.wrong>max(1,m.n*.1))return null;
  if(initial&&(m.n!==32||m.dim>2||m.extras||m.flat>.09||m.wrong>1))return null;
  if(!initial&&(m.dim>max(1,m.n*.14)||m.flat>.4))return null;
  return m
 }
 // A large head movement can change the outlines of many stationary pieces.
 // Recover only when BOTH changed endpoints support the same legal move, the
 // runner-up is well behind and very little else changed. Never guess promotion.
 function resolve(reference,captured,pieces,legal,flip,raw){
  if(raw.reason==='promotion'||!legal.length)return raw;
  if(raw.reason==='no-change'&&max(...Object.values(raw.scores))<4)return raw;
  const before=cells(reference,flip),after=cells(captured,flip);
  if(!before||!after)return raw;
  const best=rank(before,after,pieces,legal);
  if(!best)return raw;
  if(raw.move){
   const same=raw.move.from===best.move.from&&raw.move.to===best.move.to;
   // A disagreement leaves the manual review path intact.
   if(!same||best.conflict||best.weak<.19||best.margin<.28||best.others[1]>.85)
    return {...raw,review:true};
   // An unobstructed match from both methods can resolve a same-colour
   // arrival (e.g. a white pawn moving onto a light square).
   if(best.weak>=.78&&best.margin>.95&&best.others[0]<.45)
    return {...raw,confidence:max(.86,raw.confidence)};
   return raw
  }
  const distinct=best.weak>.95&&best.margin>1&&best.others[3]<.87;
  // When a piece nearly matches its square, the pixel detector may see
  // just one end of the move. Require an especially decisive second reading.
  const faint=['unclear','no-change'].includes(raw.reason)&&best.weak>1.08&&
    best.margin>1.35&&best.others[0]<.25&&best.move.flags.indexOf('e')<0&&
    raw.changed.every(sq=>sq===best.move.from||sq===best.move.to)&&
    min(raw.scores[best.move.from],raw.scores[best.move.to])>3.5;
  if((raw.reason!=='motion'&&!faint)||best.move.promotion||best.weak<.46||best.total<1.08||
     best.margin<.65||best.conflict||(!distinct&&(best.others[1]>.95||best.others[3]>.52)))return raw;
  const position=pieces.slice();
  for(const [i,player] of changes(best.move))position[i]=player;
  const quality=compare(after,position);
  if(quality.busy<.71||quality.flat>.42||quality.wrong>max(1,quality.n*.1)||
     quality.separation<.17||quality.dim>max(1,quality.n*.13))return raw;
  return {move:best.move,reason:'ok',message:'Check the move.',confidence:.84,
    candidates:[best.move],recovered:true}
 }
 root.Sight=Object.freeze({layout,cells,compare,orientation,rank,resolve,match});
})(typeof window!=='undefined'?window:globalThis);
