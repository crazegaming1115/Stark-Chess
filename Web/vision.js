/*
 * Camera move recognition for a known chess.js position. No model, network or
 * image storage. Coordinates refer to the unmirrored image, in image pixels.
 *
 * const base = Vision.sample(imageData, [a8, h8, h1, a1]); // outer corners
 * const next = Vision.sample(newImageData, sameOrUpdatedCorners);
 * const result = Vision.detect(base, next, chess.moves({verbose:true}));
 *
 * Only advance the reference after the player confirms ONE move. Never learn
 * an unclear frame as the baseline. A promotion needs a human piece choice.
 * For moving cameras, update the corners or reframe before scanning. Small
 * translations and tilts are corrected, but the board is not located for you.
 * Confidence measures image evidence, not probability or chess strength.
 */
(function (root) {
  'use strict';
  const CELL = 16, SIZE = 8 * CELL, COUNT = SIZE * SIZE;
  const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
  const name = i => 'abcdefgh'[i % 8] + (8 - (i >> 3));
  const index = s => (8 - Number(s[1])) * 8 + s.charCodeAt(0) - 97;

  // Project the unit square onto an arbitrary convex quadrilateral.
  function homography(points, width, height) {
    if (!Array.isArray(points) || points.length !== 4 ||
        points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y) ||
          p.x < 0 || p.y < 0 || p.x > width || p.y > height)) {
      throw new Error('Mark all four board corners inside the image.');
    }
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = points[i], b = points[(i+1)%4], c = points[(i+2)%4];
      const cross = (b.x-a.x)*(c.y-b.y) - (b.y-a.y)*(c.x-b.x);
      if (Math.hypot(b.x-a.x, b.y-a.y) < 32 || Math.abs(cross) < 512 ||
          (sign && sign !== Math.sign(cross))) {
        throw new Error('Show the full board and mark its outer corners in order.');
      }
      sign = Math.sign(cross);
    }
    const [p,q,r,s] = points;
    const dx = p.x-q.x+r.x-s.x, dy = p.y-q.y+r.y-s.y;
    const ax = q.x-r.x, ay = q.y-r.y, bx = s.x-r.x, by = s.y-r.y;
    const den = ax*by-bx*ay;
    const g = (dx*by-dy*bx)/den, h = (ax*dy-ay*dx)/den;
    return [q.x*(1+g)-p.x, s.x*(1+h)-p.x, p.x,
            q.y*(1+g)-p.y, s.y*(1+h)-p.y, p.y, g, h];
  }

  // Each reference holds a 128 x 128 RGB board and luminance plane only.
  function sample(imageData, corners) {
    const {width:w, height:h, data} = imageData || {};
    if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0 ||
        !data || data.length !== w*h*4) throw new Error('Expected an RGBA camera frame.');
    const [A,B,C,D,E,F,G,H] = homography(corners, w, h);
    const rgb = new Float32Array(COUNT*3), gray = new Float32Array(COUNT);
    // Four bilinear sub-samples per chip suppress camera noise and aliasing.
    for (let j = 0; j < 2*SIZE; j++) {
      const v = (j+.5)/(2*SIZE);
      for (let i = 0; i < 2*SIZE; i++) {
        const u = (i+.5)/(2*SIZE), inv = 1/(G*u+H*v+1);
        const x = clamp((A*u+B*v+C)*inv-.5,0,w-1.0001);
        const y = clamp((D*u+E*v+F)*inv-.5,0,h-1.0001);
        const ix = x|0, iy = y|0, fx = x-ix, fy = y-iy;
        const k = 4*(ix+iy*w), out = 3*((i>>1)+(j>>1)*SIZE);
        for (let c=0; c<3; c++) {
          const a = k+c, b = a+4*w;
          rgb[out+c] += .25*((1-fy)*((1-fx)*data[a]+fx*data[a+4]) +
                                   fy*((1-fx)*data[b]+fx*data[b+4]));
        }
      }
    }
    let sum = 0, sum2 = 0;
    for (let i=0; i<COUNT; i++) {
      const v = gray[i] = (rgb[3*i] + 2*rgb[3*i+1] + rgb[3*i+2])*.25;
      sum += v;
      sum2 += v*v;
    }
    const mean = sum/COUNT;
    return {rgb, gray, mean, contrast:Math.sqrt(Math.max(0,sum2/COUNT-mean*mean))};
  }

  // Match luminance in each quadrant. Clipped loss lets a few changed
  // pieces move without dragging the background registration along.
  function register(ref, now) {
    const radius = 3, span = 2*radius+1;
    const gain = clamp(ref.contrast/Math.max(now.contrast,1),.65,1.55);
    const bias = ref.mean-now.mean*gain;
    const shifts = [];
    for (let q=0; q<4; q++) {
      const cost = new Float32Array(span*span);
      let best = Infinity, pos = 0;
      const x0 = (q%2)*SIZE/2 + radius, y0 = (q>>1)*SIZE/2 + radius;
      for (let dy=-radius; dy<=radius; dy++) {
        for (let dx=-radius; dx<=radius; dx++) {
          let total = 0;
          const shift = dy*SIZE+dx;
          for (let y=y0; y<y0+SIZE/2-radius*2; y+=3) {
            for (let x=x0; x<x0+SIZE/2-radius*2; x+=3) {
              const i = y*SIZE+x;
              total += Math.min(45, Math.abs(ref.gray[i] - (gain*now.gray[i+shift]+bias)));
            }
          }
          const k = (dy+radius)*span+dx+radius;
          cost[k] = total/400 + .18*(Math.abs(dx)+Math.abs(dy));
          if (cost[k] < best) { best=cost[k]; pos=k; }
        }
      }
      const sub = (n, stride) => {
        if (Math.abs(n)===radius) return n;
        const a = cost[pos-stride]-best, b = cost[pos+stride]-best;
        return n + clamp(.5*(a-b)/Math.max(.01,a+b),-.5,.5);
      };
      shifts.push({x:sub(pos%span-radius,1), y:sub(Math.floor(pos/span)-radius,span)});
    }
    return shifts;
  }

  function align(now, shifts) {
    const rgb = new Float32Array(COUNT*3);
    const [a,b,c,d] = shifts;
    for (let y=0; y<SIZE; y++) {
      const v = clamp((y+.5)*2/SIZE-.5,-.35,1.35);
      const lx = a.x+(c.x-a.x)*v, ly = a.y+(c.y-a.y)*v;
      const rx = b.x+(d.x-b.x)*v, ry = b.y+(d.y-b.y)*v;
      for (let x=0; x<SIZE; x++) {
        const u = clamp((x+.5)*2/SIZE-.5,-.35,1.35);
        const sx = clamp(x+lx+(rx-lx)*u,0,SIZE-1.0001);
        const sy = clamp(y+ly+(ry-ly)*u,0,SIZE-1.0001);
        const ix = sx|0, iy = sy|0, fx = sx-ix, fy = sy-iy;
        const k = 3*(iy*SIZE+ix), out=3*(y*SIZE+x);
        for (let ch=0; ch<3; ch++) {
          const top=k+ch, bot=top+3*SIZE;
          rgb[out+ch] = (1-fy)*((1-fx)*now.rgb[top]+fx*now.rgb[top+3]) +
                            fy*((1-fx)*now.rgb[bot]+fx*now.rgb[bot+3]);
        }
      }
    }
    return rgb;
  }

  // Robust channel-wise fit for exposure and white-balance changes.
  function normalize(reference, rgb) {
    for (let ch=0; ch<3; ch++) {
      let gain=1, offset=0;
      for (let pass=0; pass<2; pass++) {
        let n=0, sx=0, sy=0, xx=0, xy=0;
        for (let i=ch; i<rgb.length; i+=3) {
          const x=rgb[i], y=reference[i], residual=(gain*x+offset-y)/15;
          const w = pass ? 1/(1+residual*residual) : 1;
          n+=w; sx+=w*x; sy+=w*y; xx+=w*x*x; xy+=w*x*y;
        }
        const variance = xx-sx*sx/n;
        gain = variance > 100*n ? clamp((xy-sx*sy/n)/variance,.65,1.55) : 1;
        offset=clamp((sy-gain*sx)/n,-60,60);
      }
      for (let i=ch; i<rgb.length; i+=3) rgb[i]=rgb[i]*gain+offset;
      // Remove gentle lighting gradients after a head turn. Fit only to
      // small residuals inside squares so a moved piece or a passing hand
      // cannot define the correction across the board.
      let xx=0,xy=0,yy=0,xr=0,yr=0;
      for(let y=2;y<SIZE;y+=4)for(let x=2;x<SIZE;x+=4){
        const i=(y*SIZE+x)*3+ch,d=reference[i]-rgb[i];
        const a=(x+.5)/SIZE-.5,b=(y+.5)/SIZE-.5;
        const weight=1/(1+(d/14)**2)**2;
        xx+=weight*a*a;xy+=weight*a*b;yy+=weight*b*b;
        xr+=weight*a*d;yr+=weight*b*d;
      }
      const den=xx*yy-xy*xy;
      if(den>100){
        const gx=clamp((xr*yy-yr*xy)/den,-24,24),gy=clamp((yr*xx-xr*xy)/den,-24,24);
        if(Math.abs(gx)+Math.abs(gy)>2){
          for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)
            rgb[(y*SIZE+x)*3+ch]+=gx*((x+.5)/SIZE-.5)+gy*((y+.5)/SIZE-.5);
        }
      }
    }
  }

  function differences(reference, rgb) {
    const scores = [];
    for (let i=0; i<64; i++) {
      const origin=(i>>3)*SIZE*CELL+(i%8)*CELL;
      let energy=0;
      // Ignore square borders and cap bright specular reflections.
      for (let y=2; y<CELL-2; y++) {
        for (let x=2; x<CELL-2; x++) {
          const k=3*(origin+y*SIZE+x);
          const d=(Math.abs(rgb[k]-reference[k])+Math.abs(rgb[k+1]-reference[k+1])+
                   Math.abs(rgb[k+2]-reference[k+2]))/3;
          // A fraction of a pixel of uncorrected jitter can create a large
          // residual on a contrasting edge. Discount it in proportion to
          // the local gradient while preserving changes on flat regions.
          const gradient=Math.max(
            Math.abs(rgb[k+3]-rgb[k-3])+Math.abs(rgb[k+SIZE*3]-rgb[k-SIZE*3]),
            Math.abs(reference[k+3]-reference[k-3])+Math.abs(reference[k+SIZE*3]-reference[k-SIZE*3]));
          energy+=Math.min(110,Math.max(0,d-.19*gradient))**2;
        }
      }
      scores.push(Math.sqrt(energy)/(CELL-4));
    }
    return scores;
  }

  function affected(move) {
    const {from,to,flags=''}=move;
    const result=[from,to];
    if (flags.includes('e')) result.push(to[0]+from[1]);
    if (flags.includes('k')) result.push('h'+from[1],'f'+from[1]);
    if (flags.includes('q')) result.push('a'+from[1],'d'+from[1]);
    return result.map(index);
  }

  function detect(ref, now, moves) {
    if (!ref || !now || ref.gray?.length !== COUNT || now.gray?.length !== COUNT ||
        ref.rgb?.length !== COUNT*3 || now.rgb?.length !== COUNT*3 ||
        !Array.isArray(moves)) throw new Error('Expected two board samples and legal moves.');
    const shifts=register(ref,now);
    const rgb=align(now,shifts);
    normalize(ref.rgb,rgb);
    const scores=differences(ref.rgb,rgb);
    const order=Array.from(scores.keys()).sort((a,b)=>scores[b]-scores[a]);
    const median=scores[order[32]], upper=scores[order[16]];
    // Calibrate the change threshold from the quieter 75% of squares.
    // The absolute floor prevents false matches on near-identical frames.
    const noise=Math.max(1,median+1.35*(upper-median));
    const gate=Math.max(6,noise*.8+3);
    const signal=scores.map(s=>Math.max(0,s-noise));
    const changed=order.filter(i=>signal[i]>=gate);
    const details={
      shifts, noise, threshold:noise+gate, changed:changed.map(name),
      scores:Object.fromEntries(scores.map((s,i)=>[name(i),s]))
    };
    const reject=(reason,message,confidence=0)=>({
      move:null,reason,message,confidence,candidates:[],...details
    });
    if (!moves.length) return reject('no-legal-moves','There are no legal moves here.');
    if (median>10 || upper>16 || changed.length>7) {
      return reject('motion','Reframe the board, clear your hands and hold still.');
    }
    if (!changed.length) return reject('no-change','No clear change on the board.');
    if (changed.length<2) return reject('unclear','Show both squares after completing the move.');

    // Group promotions because a change map cannot identify the new piece.
    const groups=new Map();
    for (const move of moves) {
      const id=move.from+move.to;
      if (!groups.has(id)) {
        const cells=affected(move);
        // Reward the explained changes and penalize missing required squares.
        const score=cells.reduce((s,i)=>s+Math.min(65,signal[i])-gate,0);
        groups.set(id,{cells,score,moves:[]});
      }
      groups.get(id).moves.push(move);
    }
    const [best,second]=[...groups.values()].sort((a,b)=>b.score-a.score);
    const weakest=Math.min(...best.cells.map(i=>signal[i]));
    const gap=best.score-(second?.score ?? -gate);
    const extra=order.filter(i=>!best.cells.includes(i));
    const outside=signal[extra[0]];
    details.expected=best.cells.map(name);
    details.margin=gap;
    if (weakest<gate) return reject('unclear','The changed squares do not match a single legal move.');
    // Require every expected square, a lead over the runner-up and little
    // unexplained activity. These heuristic thresholds favor manual review.
    const strength=clamp(weakest/(gate*1.8));
    const separation=clamp(gap/(gate*1.5));
    const focus=clamp(1-outside/weakest);
    const confidence=clamp(.45*strength+.3*separation+.25*focus);
    if (gap<gate*.65 || outside>Math.max(gate,.82*weakest) ||
        signal[extra[1]]>gate || confidence<.67) {
      return reject('ambiguous','Several squares changed. Hold still or enter the move manually.',
                    Math.min(.64,confidence));
    }
    if (best.moves.some(m=>m.promotion)) {
      return {...reject('promotion','Select the promotion piece.',confidence),candidates:best.moves};
    }
    return {move:best.moves[0], reason:'ok',message:'Confirm the detected move.',
            confidence,candidates:best.moves,...details};
  }

  root.Vision = Object.freeze({sample, detect});
})(typeof window !== 'undefined' ? window : globalThis);
