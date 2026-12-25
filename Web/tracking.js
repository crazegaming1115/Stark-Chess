/* Local checkerboard alignment. The 49 interior intersections have opposite
 * light and dark quadrants. A fitted grid never identifies or plays a move.
 * The game position and the chess rules constrain what moves can be accepted. */
'use strict';
(function(root){
 function createGrid(){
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
  if(!candidate||!endsHere(image,grid(candidate.corners)))return null;
  const pitch=min(dist(state.corners[0],state.corners[1]),dist(state.corners[1],state.corners[2]))/8;
  if(candidate.corners.some((p,k)=>dist(p,state.corners[k])>pitch*.72))return null;
  return candidate
 }
 // Each feature must have two diagonal pairs of similar colours. Suppress
 // duplicate peaks spatially so chess pieces cannot fill the candidate list.
 function features(image,wide){
  const {w,h,luma}=image,size=min(w,h);
  const r=max(2,min(7,Math.round(size/(wide?94:126)))),a=w*r+r,b=w*r-r;
  const s=max(1,Math.round(r*.57)),a2=w*s+s,b2=w*s-s;
  const step=max(1,Math.round(size/240)),gap=max(5,Math.round(size*.018));
  const gx=Math.ceil(w/gap)+2,gy=Math.ceil(h/gap)+2;
  const peaks=new Array(gx*gy),bins=new Array(gx*gy),pts=[];
  for(let y=r;y<h-r;y+=step)for(let x=r;x<w-r;x+=step){
   const k=y*w+x,v=saddle(luma,k,a,b),mag=abs(v);
   if(mag<19)continue;
   const sign=Math.sign(v);
   const strength=mag+.55*max(0,saddle(luma,k,a2,b2)*sign)
      -.22*(abs(luma[k-a]-luma[k+a])+abs(luma[k-b]-luma[k+b]));
   if(strength<20)continue;
   const key=(1+Math.floor(y/gap))*gx+1+Math.floor(x/gap);
   if(!peaks[key]||peaks[key].strength<strength)peaks[key]={x,y,sign,strength,key}
  }
  for(const p of peaks.filter(Boolean).sort((a,b)=>b.strength-a.strength)){
   const q=spot(image,p.x,p.y,r,1,p.sign);
   if(!q)continue;
   let near=false;
   for(let i=-1;i<=1&&!near;i++)for(let j=-1;j<=1;j++){
    const other=bins[p.key+i*gx+j];
    if(other&&abs(other.x-q.x)<gap&&abs(other.y-q.y)<gap){near=true;break}
   }
   if(near)continue;
   p.x=q.x;p.y=q.y;bins[p.key]=p;pts.push(p);
   if(pts.length>=195)break
  }
  return pts
 }
 // Score collinear, alternating sets. The outer rows are often obscured by
 // pieces, so a row can be anywhere in the grid. Fit its endpoints using all
 // the inliers; the five interior points matter as much as the end points.
 function rowSeeds(pts,w,size){
  const rows=[];
  for(const l of pts)for(const r of pts){
   const dx=r.x-l.x,dy=r.y-l.y;
   if(r.sign!==l.sign||dx<size*.22||dx>w*.85||abs(dy)>dx*.54)continue;
   const tol=dx*.044,slope=dy/dx;
   let n=2,sx=l.x+r.x,sy=l.y+r.y,si=6,sii=36,six=6*r.x,siy=6*r.y,err=0;
   for(let i=1;i<=5;i++){
    const x=l.x+i*dx/6,y=l.y+i*dy/6,sign=i%2?-l.sign:l.sign;
    let best=tol,found;
    for(const p of pts){
     if(p.sign!==sign||abs(p.x-x)>tol||abs(p.y-y)>tol)continue;
     const d=abs(p.y-y-(p.x-x)*slope)*1.85+abs(p.x-x)*.7;
     if(d<best){best=d;found=p}
    }
    if(!found){if(i+2-n>=2)break;continue}
    n++;err+=best/tol;
    sx+=found.x;sy+=found.y;si+=i;sii+=i*i;six+=i*found.x;siy+=i*found.y
   }
   if(n<5)continue;
   const det=n*sii-si*si;
   const y0=(sii*sy-si*siy)/det,vy=(n*siy-si*sy)/det;
   const x0=(sii*sx-si*six)/det,vx=(n*six-si*sx)/det;
   // Preserve horizontal perspective even for mildly slanted files.
   const a={x:.5*(x0+l.x),y:.5*(y0+l.y),sign:l.sign};
   const b={x:.5*(x0+vx*6+r.x),y:.5*(y0+vy*6+r.y),sign:r.sign};
   rows.push({l:a,r:b,dx:b.x-a.x,score:n*2-err})
  }
  return rows.sort((a,b)=>b.score-a.score).slice(0,24)
 }
 // Look for the alternating four-quadrant sign at projected intersections.
 // Sample along the board axes, which stay meaningful when the head rolls.
 function pattern(image,map){
  const {w,h,luma}=image;
  let score=0,n=0;
  for(let j=1;j<=7;j++){
   for(let i=1;i<=7;i++){
    const a=map(i-.16,j-.16),b=map(i+.16,j+.16),c=map(i-.16,j+.16),d=map(i+.16,j-.16);
    const x=luma[(a.y|0)*w+(a.x|0)],y=luma[(b.y|0)*w+(b.x|0)];
    const u=luma[(c.y|0)*w+(c.x|0)],v=luma[(d.y|0)*w+(d.x|0)];
    const contrast=(i+j)%2?min(u,v)-max(x,y):min(x,y)-max(u,v);
    if(contrast>13){score+=1+min(1,contrast/85)*.34;n++}
    else if(contrast < -28)score-=.12
   }
   if(j===3&&n<5)return -1
  }
  return n>=16?score:-1
 }
 // A displaced grid can still explain 35 or 42 interior corners. Its
 // supposed outer edge will run through another row of intersections.
 function endsHere(image,map){
  if(!map)return false;
  const {luma,w,h}=image;
  function test(i,j){
   const a=map(i-.13,j-.13),b=map(i+.13,j+.13),c=map(i-.13,j+.13),d=map(i+.13,j-.13);
   if([a,b,c,d].some(p=>p.x<0||p.y<0||p.x>=w||p.y>=h))return 0;
   const x=luma[(a.y|0)*w+(a.x|0)],y=luma[(b.y|0)*w+(b.x|0)];
   const u=luma[(c.y|0)*w+(c.x|0)],v=luma[(d.y|0)*w+(d.x|0)];
   const m=i===0?x-u:i===8?y-v:j===0?x-v:y-u;
   const n=i===0?y-v:i===8?x-u:j===0?y-u:x-v;
   const sign=(i+j)%2?-1:1;
   return m*sign>max(24,.54*abs(n))&&n*sign>24?1:0
  }
  for(const edge of [0,8]){
   let col=0,row=0;
   for(let i=1;i<=7;i++){col+=test(edge,i);row+=test(i,edge)}
   if(col>=5||row>=5)return false
  }
  return true
 }
 function locate(frame,wide=false){
  const image=grey(frame),{w,h}=image,size=min(w,h);
  if(size<140)return null;
  const pts=features(image,wide);
  if(pts.length<21)return null;
  const rows=rowSeeds(pts,w,size);
  const options=[];
  for(const t of rows)for(const b of rows){
   const height=(b.l.y+b.r.y-t.l.y-t.r.y)*.5;
   if(height<size*.063||t.dx/b.dx<.43||t.dx/b.dx>1.3||
      abs(t.l.x+t.r.x-b.l.x-b.r.x)>height*2.05)continue;
   const ratio=height*12/(t.dx+b.dx);
   // a8 and h1 are light. An arbitrary dark start would allow a grid to
   // slip one file sideways, placing every move on the wrong pair of squares.
   for(let j= t.l.sign>0?1:2;j<=5;j+=2)for(let k=b.l.sign>0?7:6;k>=j+2;k-=2){
    const span=k-j;
    if(ratio<span*.31||ratio>span*1.32)continue;
    const map=fit([{...t.l,i:1,j},{...t.r,i:7,j},{...b.r,i:7,j:k},{...b.l,i:1,j:k}]);
    if(!map||!valid(bounds(map),w,h))continue;
    const score=pattern(image,map);
    if(score>0)options.push({map,score:score+.25*span})
   }
  }
  options.sort((a,b)=>b.score-a.score);
  let best=null,bestScore=-1;
  for(const {map} of options.slice(0,9)){
   const p=refine(image,map,1,.29);
   if(!p||p.matched<34)continue;
   const finalMap=grid(p.corners);
   if(!finalMap||!endsHere(image,finalMap))continue;
   const check=pattern(image,finalMap);
   if(check<24)continue;
   const score=check+p.matched;
   if(score>bestScore){bestScore=score;best=p}
   if(p.matched>=47&&check>=53)break
  }
  return best
 }
  return {grid,lock,locate,track}
 }
 // Full image searches run on a separate thread. No frame queue or scripts
 // fetched from the network. Track on the newest frame before trusting a result.
 function workerSource(){
  return 'const tracker=('+createGrid.toString()+')();onmessage=({data})=>{'+
    'try{postMessage(tracker.locate(data.frame,data.wide))}catch{postMessage(null)}}'
 }
 root.GridTracker=Object.freeze({...createGrid(),workerSource});
})(typeof window!=='undefined'?window:globalThis);
