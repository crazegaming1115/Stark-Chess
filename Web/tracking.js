/* Local checkerboard alignment. The 49 interior intersections have opposite
 * light and dark quadrants. A fitted grid never identifies or plays a move.
 * The player approves its outline and the chess rules decide what is legal. */
'use strict';
(function(root){
 const min=Math.min,max=Math.max,abs=Math.abs,hypot=Math.hypot;
 const dist=(a,b)=>hypot(a.x-b.x,a.y-b.y);
 const indices=[];
 for(let j=1;j<=7;j++)for(let i=1;i<=7;i++)indices.push({i,j});
 const outer=[[0,0],[8,0],[8,8],[0,8]];
 // Fit a projective grid using an overdetermined system in centered coordinates.
 function fit(points){
  const a=Array.from({length:8},()=>new Float64Array(9));
  function add(r){
   for(let i=0;i<8;i++)if(r[i])for(let j=0;j<9;j++)a[i][j]+=r[i]*r[j]
  }
  for(const p of points){
   const u=(p.i-4)*.25,v=(p.j-4)*.25;
   add([u,v,1,0,0,0,-p.x*u,-p.x*v,p.x]);
   add([0,0,0,u,v,1,-p.y*u,-p.y*v,p.y])
  }
  for(let i=0;i<8;i++){
   let k=i;
   for(let n=i+1;n<8;n++)if(abs(a[n][i])>abs(a[k][i]))k=n;
   if(abs(a[k][i])<1e-7)return null;
   if(k!==i)[a[k],a[i]]=[a[i],a[k]];
   const pivot=a[i][i];for(let j=i;j<=8;j++)a[i][j]/=pivot;
   for(let n=0;n<8;n++)if(n!==i){
    const b=a[n][i];for(let j=i;j<=8;j++)a[n][j]-=a[i][j]*b
   }
  }
  const [A,B,C,D,E,F,G,H]=a.map(row=>row[8]);
  if(abs(G)+abs(H)>.62)return null;
  return (i,j)=>{
   const u=i*.25-1,v=j*.25-1,s=1/(G*u+H*v+1);
   return {x:(A*u+B*v+C)*s,y:(D*u+E*v+F)*s}
  }
 }
 function grid(corners){
  if(!corners||corners.length!==4)return null;
  return fit(corners.map(({x,y},k)=>({x,y,i:outer[k][0],j:outer[k][1]})))
 }
 function valid(corners,w,h){
  return corners.every((p,k)=>{
   const b=corners[(k+1)%4],c=corners[(k+2)%4];
   return Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<w&&p.y>=0&&p.y<h&&
     dist(p,b)>=76&&(b.x-p.x)*(c.y-b.y)-(b.y-p.y)*(c.x-b.x)>2500
  })
 }
 const bounds=map=>outer.map(([i,j])=>map(i,j));
 function grey({width:w,height:h,data}){
  const luma=new Uint8Array(w*h);
  for(let n=0,p=0;n<luma.length;n++,p+=4)luma[n]=(data[p]+2*data[p+1]+data[p+2])>>2;
  return {w,h,luma}
 }
 // Positive means the northwest and southeast quadrants are lighter.
 function saddle(luma,k,a,b){
  const x=luma[k-a],y=luma[k+a],u=luma[k-b],v=luma[k+b];
  return x+y>u+v?max(0,min(x,y)-max(u,v)):min(0,max(x,y)-min(u,v))
 }
 function spot(image,x,y,r,reach,polarity){
  const {w,h,luma}=image;
  const lx=max(Math.round(x-reach),r+1),hx=min(Math.round(x+reach),w-r-2);
  const ly=max(Math.round(y-reach),r+1),hy=min(Math.round(y+reach),h-r-2);
  const a=r*w+r,b=r*w-r;
  let best=13,bx,by;
  for(let v=ly;v<=hy;v++)for(let u=lx;u<=hx;u++){
   const k=v*w+u;
   const d=polarity*saddle(luma,k,a,b);
   if(d<13)continue;
   const score=d-.045*(Math.abs(x-u)+Math.abs(y-v));
   if(score>best){best=score;bx=u;by=v}
  }
  if(best<14)return null;
  // Center the plateau instead of following the brightest noisy pixel.
  let sw=0,sx=0,sy=0;
  const q=max(1,Math.round(r*.5)),aa=q*w+q,bb=q*w-q;
  for(let v=max(r,by-2*r);v<=min(h-r-1,by+2*r);v++)for(let u=max(r,bx-2*r);u<=min(w-r-1,bx+2*r);u++){
   const k=v*w+u,d=saddle(luma,k,a,b)*polarity;
   if(d<best*.5)continue;
   const weight=max(0,min(best,saddle(luma,k,aa,bb)*polarity));
   sw+=weight;sx+=weight*u;sy+=weight*v
  }
  return sw?{x:sx/sw+.5,y:sy/sw+.5}:null
 }
 function polarityOf(image,map){
  const {w,h,luma}=image;
  let votes=0;
  for(const {i,j} of indices){
   const p=map(i,j),r=max(2,Math.round(dist(p,map(i+1,j))*.14));
   const x=Math.round(p.x),y=Math.round(p.y);
   if(x<r||y<r||x>=w-r||y>=h-r)continue;
   const score=saddle(luma,y*w+x,w*r+r,w*r-r);
   if(abs(score)>12)votes+=Math.sign(score)*((i+j)%2?-1:1)
  }
  return abs(votes)>=12?Math.sign(votes):0
 }
 function refine(image,map,sign,range){
  const matched=[];
  for(const {i,j} of indices){
   const p=map(i,j),pitch=min(dist(p,map(i+1,j)),dist(p,map(i,j+1)));
   const got=spot(image,p.x,p.y,max(2,min(8,Math.round(pitch*.12))),
     min(34,max(3,Math.ceil(pitch*range))),sign*((i+j)%2?-1:1));
   if(got&&dist(got,p)<pitch*(range+.06))matched.push({...got,i,j,pitch})
  }
  if(matched.length<21)return null;
  // Drop outliers from hands, glare or piece outlines before the final fit.
  let pts=matched;
  for(const limit of [.19,.095,.065]){
   const projection=fit(pts);if(!projection)return null;
   pts=pts.filter(p=>dist(projection(p.i,p.j),p)<max(1.8,p.pitch*limit));
   if(pts.length<21)return null
  }
  if([p=>p.i<=3&&p.j<=3,p=>p.i>=5&&p.j<=3,p=>p.i<=3&&p.j>=5,p=>p.i>=5&&p.j>=5]
     .some(f=>pts.filter(f).length<2))return null;
  const project=fit(pts);if(!project)return null;
  const corners=bounds(project);
  if(!valid(corners,image.w,image.h))return null;
  return {corners,matched:pts.length,sign}
 }
 function lock(frame,corners){
  const map=grid(corners);if(!map)return null;
  const image=grey(frame),sign=polarityOf(image,map);
  if(!sign)return null;
  return refine(image,map,sign,.18)
 }
 function track(frame,state){
  if(!state)return null;
  const map=grid(state.corners);if(!map)return null;
  const image=grey(frame);
  const candidate=refine(image,map,state.sign,.43);
  if(!candidate)return null;
  const pitch=min(dist(state.corners[0],state.corners[1]),dist(state.corners[1],state.corners[2]))/8;
  if(candidate.corners.some((p,k)=>dist(p,state.corners[k])>pitch*.72))return null;
  return candidate
 }
 // Search only on an explicit tap. Find two nearly complete rows of
 // alternating corners and verify the entire 7 x 7 interior before offering it.
 function locate(frame){
  const image=grey(frame),{w,h,luma}=image,size=min(w,h);
  if(size<140)return null;
  const r=max(2,min(8,Math.round(size/104))),a=w*r+r,b=w*r-r;
  const candidates=[];
  for(let y=r;y<h-r;y+=2)for(let x=r;x<w-r;x+=2){
   const value=saddle(luma,y*w+x,a,b);
   if(abs(value)>=23)candidates.push({x,y,sign:Math.sign(value),strength:abs(value)})
  }
  candidates.sort((p,q)=>q.strength-p.strength);
  const pts=[],gap=max(8,size*.031),gx=Math.ceil(w/gap)+1;
  const bins=new Set();
  for(const p of candidates.slice(0,24000)){
   const key=Math.floor(p.y/gap)*gx+Math.floor(p.x/gap);
   if(bins.has(key)||pts.some(q=>abs(q.x-p.x)<gap&&abs(q.y-p.y)<gap))continue;
   bins.add(key);pts.push(p);
   if(pts.length===160)break
  }
  if(pts.length<22)return null;
  const rows=[];
  for(const l of pts)for(const r of pts){
   const dx=r.x-l.x,dy=r.y-l.y;
   if(r.sign!==l.sign||dx<size*.23||dx>w*.89||abs(dy)>dx*.36)continue;
   const tolerance=dx*.041;
   let count=0,total=0;
   for(let n=1;n<=5;n++){
    const x=l.x+n*dx/6,y=l.y+n*dy/6,sign=n%2?-l.sign:l.sign;
    let best=tolerance;
    for(const p of pts)if(p.sign===sign&&abs(p.x-x)<best&&abs(p.y-y)<best)
     best=min(best,hypot(p.x-x,p.y-y));
    if(best<tolerance){count++;total+=best/tolerance}
   }
   if(count>=4)rows.push({l,r,dx,score:count*2-total})
  }
  rows.sort((a,b)=>b.score-a.score);
  const options=[];
  for(const t of rows.slice(0,35))for(const b of rows.slice(0,35)){
   if(t.l.sign!==b.l.sign||b.l.y-t.l.y<size*.2||b.r.y-t.r.y<size*.2)continue;
   if(t.dx/b.dx<.42||t.dx/b.dx>1.65||abs(t.l.x-b.l.x)+abs(t.r.x-b.r.x)>max(t.dx,b.dx)*.7)continue;
   const map=fit([{...t.l,i:1,j:1},{...t.r,i:7,j:1},{...b.r,i:7,j:7},{...b.l,i:1,j:7}]);
   if(!map||!valid(bounds(map),w,h))continue;
   let votes=0;
   const tol=min(t.dx,b.dx)*.04;
   for(const {i,j} of indices){
    const q=map(i,j),sign=t.l.sign*((i+j)%2?-1:1);
    if(pts.some(p=>p.sign===sign&&abs(p.x-q.x)<tol&&abs(p.y-q.y)<tol))votes++
   }
   if(votes>=27)options.push({map,sign:t.l.sign,votes})
  }
  options.sort((a,b)=>b.votes-a.votes);
  for(const {map,sign} of options.slice(0,5)){
   const result=refine(image,map,sign,.27);
   if(result&&result.matched>=29)return result
  }
  return null
 }
 root.GridTracker=Object.freeze({grid,lock,locate,track});
})(typeof window!=='undefined'?window:globalThis);
