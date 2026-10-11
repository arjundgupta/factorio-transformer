// The stage: one canvas camera over the real world map (deep-zoom tiles from harness/hq_capture.py), with the
// in-game screenshots placed at their exact world positions and their parts labelled as on the page's stops (numbered
// squares in ink, the part under the pointer in blue, serif names on a white halo).
// Wide screens: text on the left drives the stage on the right as you scroll (beats).
// Phones: figures stay in the text; screenshots get numbered labels and open full screen in the same camera.
import { openMap } from './mapsrc.mjs';
import { drawVectors } from './vecdraw.mjs';
export function initStage(META, { mobile = false, host = false } = {}){   // host: only the full-screen map for Ask v3
 const game=document.getElementById('game'), diag=document.getElementById('diag'), cv=document.getElementById('cam'), ctx=cv.getContext('2d');
 const annEl=document.getElementById('ann'), gopen=document.getElementById('gopen');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const beats=[], sections=[...document.querySelectorAll('#text .sec')], tocLinks=[...document.querySelectorAll('#toc a')];
 const kindOf=el=>el.matches('figure.shot,figure.vid,figure.mapview')?'game':el.matches('figure.drawing,figure.chart,.widget')?'diag':'text';
 const V3=META._v3, WORLD=META._world; let PYR=null;
 const imgs={};
 // full-size masters (up to 8192 px) if they're hosted; otherwise the page copies, which are already 4096+ px
 const fullDir='assets/white/shots/';
 // screenshots: a small copy first (fast), then the full-detail one
 // (upcoming shots only get the small copy; the full one loads when the camera actually goes there)
 const wantFull=new Set();
 function loadShot(name, full=true){
  if(full) wantFull.add(name);
  if(!imgs[name]){ const im=new Image(); im.decoding='async'; im.src=`assets/white/shots/sm/${name}.webp`; imgs[name]=im; im.decode().then(()=>{ im._ok=1; im._at=im._at||performance.now(); kick(); fullShot(name); }).catch(()=>{}); }
  else fullShot(name);
  return imgs[name]; }
 function fullShot(name){ const im=imgs[name]; if(!wantFull.has(name)||!im._ok||im._full) return; im._full=1;
  const f=new Image(); f.src=`assets/white/shots/${name}.avif`; f.decode().then(()=>{ f._ok=1; f._at=im._at; f._full=1; f._sm=im; imgs[name]=f; kick(); }).catch(()=>{}); }
 // zoomed past the page copy: the full-sharpness master (128 px per tile) for the photos that have one
 const HD=new Set(META._hd||[]), VEC=new Set(META._vec||[]);
 // (a photo with vectors gets its copy without rendered wires instead, also 128 px per tile, from 72 px per tile up)
 function hdShot(name,im,rw,need){ const v=VEC.has(name); if(!im._full||im._hd||(v?need<72:(!HD.has(name)||need<im.naturalWidth/rw*1.1))) return; im._hd=1;
  const h=new Image(); h.src=`assets/white/shots/${v?'vec':'hd'}/${name}.avif`; h.decode().then(()=>{ h._ok=1; h._at=im._at; h._full=1; h._hd=1; h._vec=v; h._sm=im._sm; imgs[name]=h; kick(); }).catch(()=>{}); }
 // drawings and video posters load as their passage comes up, not all at once
 const reveal=el=>{ if(!el) return; for(const m of el.querySelectorAll('img[data-src],video[data-poster]')){ if(m.dataset.src){ m.src=m.dataset.src; delete m.dataset.src; } if(m.dataset.poster){ m.poster=m.dataset.poster; delete m.dataset.poster; } } };

 // ---- map imagery: deep-zoom tiles when they exist, else the single v3 picture
 const tiles=new Map(); let tileUse=0;
 const sparse={}; let fallback=null, MAPB='';   // MAPB: where the map's tiles come from (app/mapsrc.mjs)
 openMap().then(({base,meta:p})=>{ MAPB=base; PYR=p; for(const [z,list] of Object.entries(p.sparse||{})) sparse[z]=new Set(list); for(const [z,rows] of Object.entries(p.runs||{})){ const S=sparse[z]=new Set(); for(const [j,rs] of Object.entries(rows)) for(const [i0,i1] of rs) for(let i=i0;i<=i1;i++) S.add(i+'_'+j); } kick(); })   /* runs: per level, per row, [first, last] spans of the tiles that exist */
  .catch(()=>{ fallback=[['world_context',META.world_context.rect],['v3_full',V3]].map(([n,r])=>{ const im=new Image(); im.src=`assets/white/shots/sm/${n}.webp`; im.onload=kick; return [im,r]; }); });
 let topKey='';   // the top level: the original render, or past PYR.vecFrom device px per tile the copy without its rendered wires
 const zn=z=>(z===PYR.top&&topKey?topKey:z);
 function tileImg(z,x,y,load){
  z=zn(z); const key=z+'/'+x+'_'+y; let t=tiles.get(key);
  if(!t){ if(!load) return null; if(sparse[z]&&!sparse[z].has(x+'_'+y)) return null;
   t=new Image(); t.src=`${MAPB}/${key}.webp`; t.decode().then(()=>{t._ok=1; kick()}).catch(()=>{t._bad=1}); tiles.set(key,t); }
  t._u=++tileUse; return t._ok?t:null;
 }
 function tileRange(lv,cx,cy,k){
  const g=PYR.tile/(PYR.pxPerTileTop/2**(PYR.top-lv)), vx0=cx-W/2/k, vy0=cy-H/2/k, vx1=cx+W/2/k, vy1=cy+H/2/k;   // g: game tiles per pyramid tile
  return [g, Math.max(0,Math.floor((vx0-PYR.x0)/g)), Math.min(Math.ceil(PYR.w/g)-1,Math.floor((vx1-PYR.x0)/g)), Math.max(0,Math.floor((vy0-PYR.y0)/g)), Math.min(Math.ceil(PYR.h/g)-1,Math.floor((vy1-PYR.y0)/g))];
 }
 const levelFor=k=>Math.max(0,Math.min(PYR.top,Math.round(PYR.top-Math.log2(PYR.pxPerTileTop/(k*dpr))+.35)));
 // ask for the tiles a view needs (before a flight starts); returns them
 function want(v){ if(!PYR||!W) return []; const k=W/v[2], z=levelFor(k), [,i0,i1,j0,j1]=tileRange(z,v[0],v[1],k), out=[];
  if((i1-i0+1)*(j1-j0+1)<=400) for(let j=j0;j<=j1;j++) for(let i=i0;i<=i1;i++){ const t=tileImg(z,i,j,true); out.push(tiles.get(zn(z)+'/'+i+'_'+j)); }
  return out.filter(Boolean); }
 const ready=t=>t._ok||t._bad;
 function drawMap(cx,cy,k){
  if(!PYR){ for(const [im,r] of fallback||[]) if(im.naturalWidth) ctx.drawImage(im,r[0],r[1],r[2],r[3]); return; }
  const T=PYR.tile, z=levelFor(k), o=.6/k; topKey=PYR.vecFrom&&k*dpr<PYR.vecFrom&&sparse[PYR.top+'o']?PYR.top+'o':'';
  const base=tileImg(0,0,0,true); if(base&&(z<=3||!PYR.alpha)) ctx.drawImage(base,PYR.x0,PYR.y0,base.naturalWidth*(PYR.tile/(PYR.pxPerTileTop/2**PYR.top))/T,base.naturalHeight*(PYR.tile/(PYR.pxPerTileTop/2**PYR.top))/T);
  const [,zi0,zi1,zj0,zj1]=tileRange(z,cx,cy,k);   // a coarser tile is skipped once the finest tiles over it have loaded
  for(let lv=Math.max(1,z-3); lv<=z; lv++){
   const [g,i0,i1,j0,j1]=tileRange(lv,cx,cy,k); if((i1-i0+1)*(j1-j0+1)>400) continue; const s=g/T;
   for(let j=j0;j<=j1;j++) for(let i=i0;i<=i1;i++){
    const im=tileImg(lv,i,j,lv===z||lv===Math.max(1,z-2)); if(!im) continue;
    if(lv<z){ const f=2**(z-lv); let full=true; for(let y=Math.max(j*f,zj0);full&&y<=Math.min((j+1)*f-1,zj1);y++) for(let x=Math.max(i*f,zi0);x<=Math.min((i+1)*f-1,zi1);x++) if(!(sparse[zn(z)]&&!sparse[zn(z)].has(x+'_'+y))&&!tiles.get(zn(z)+'/'+x+'_'+y)?._ok){ full=false; break; } if(full) continue; }
    ctx.drawImage(im, PYR.x0+i*g, PYR.y0+j*g, im.naturalWidth*s+o, im.naturalHeight*s+o); }
  }
  if(tiles.size>700){ [...tiles.entries()].sort((a,b)=>a[1]._u-b[1]._u).slice(0,tiles.size-500).forEach(([k2])=>tiles.delete(k2)); }
 }


 // 1. wide screens: cut each section into beats, a run of text plus the figures that follow it
 if(!mobile){
 sections.forEach((sec,si)=>{
  let beat=null; const mine=[];
  const nb=el=>{ beat={sec:si,game:[],diag:[],hasMedia:false,el:document.createElement('div')}; beat.el.className='beat'; el.before(beat.el); mine.push(beat); };
  for(const el of [...sec.children]){
   if(el.matches('h2.sr')) continue;
   const k=kindOf(el);
   if(k==='text'){ if(!beat||beat.hasMedia) nb(el); beat.el.append(el); }
   else { if(!beat) nb(el); beat.hasMedia=true; beat[k].push(k==='game'?gameItem(el):diagLayer(el)); }
  }
  // a section with no screenshot of its own: its drawings and charts take the whole stage; only a section with no
  // figure at all shows v3 as a whole
  if(!mine.some(b=>b.game.length||b.diag.length)&&mine.length&&!sec.classList.contains('hero')) mine[0].game.push({name:'v3view', src:'', onMap:true, free:true, meta:{place:'v3', rect:V3, ann:[]}});
  for(const kind of ['game','diag']){
   let last=null; const first=mine.find(b=>b[kind].length)?.[kind][0]||null;
   mine.forEach(b=>{ b.show=b.show||{}; if(b[kind].length){b.show[kind]=b[kind];last=b[kind][b[kind].length-1]} else b.show[kind]=[last||first].filter(Boolean); });
  }
  mine.forEach(b=>beats.push(b));
 });

 function gameItem(fig){
  if(fig.matches('.mapview')){ fig.remove(); return {name:'world', src:'', onMap:true, free:true, meta:{place:'the world', rect:WORLD, ann:[]}}; }
  const media=fig.querySelector('img,video'); const src=media.getAttribute('src')||''; const name=(src.split('/').pop()||'').replace(/\.\w+$/,'');
  const m=META[name]; fig.remove();
  if(m && media.tagName==='IMG') return {name, src, meta:m, onMap:true};
  const L=document.createElement('div'); L.className='flat'; media.removeAttribute('loading'); if(media.tagName==='IMG'){ media.dataset.src=media.getAttribute('src'); media.removeAttribute('src'); media.removeAttribute('srcset'); } L.append(media); game.insertBefore(L, annEl);
  return {name, src, meta:m||null, onMap:false, el:L, media};
 }
 function diagLayer(fig){
  const L=document.createElement('div'); L.className='layer';
  const b=document.createElement('div'); b.className='dbody'; let note=null;
  if(fig.matches('.chart,.widget')){ b.append(fig); } else { const img=fig.querySelector('img'); img.removeAttribute('loading'); if(img.getAttribute('src')){ img.dataset.src=img.getAttribute('src'); img.removeAttribute('src'); } b.append(img); const fc=fig.querySelector('figcaption'); if(fc){ note=document.createElement('div'); note.className='dnote'; note.innerHTML=fc.innerHTML; } fig.remove(); }
  L.append(b); if(note) L.append(note); diag.append(L); return L;
 }

 // text terms that point at a labelled part
 beats.forEach(b=>{
  const its=new Set(b.show.game.filter(i=>i.onMap)); its.forEach(it=>(it.meta.ann||[]).forEach((a,ai)=>(a.terms||[]).forEach(term=>{
   const w=document.createTreeWalker(b.el,NodeFilter.SHOW_TEXT); let n;
   while((n=w.nextNode())){ const i=n.data.indexOf(term); if(i<0||n.parentElement.closest('.term,summary,pre')) continue;
    const r=document.createRange(); r.setStart(n,i); r.setEnd(n,i+term.length); const sp=document.createElement('span'); sp.className='term'; sp.style.setProperty('--tc',a.tc||a.c); r.surroundContents(sp);
    sp.addEventListener('pointerenter',()=>{ if(target===it&&!game.classList.contains('moved')) focusPart(ai); }); sp.addEventListener('pointerleave',()=>focusPart(null)); break; }
  })));
 });
 }

 // ---- camera: view = [cx, cy, w] in tiles (w = visible width). Smooth zoom-and-pan after van Wijk & Nuij.
 let W=0,H=0,dpr=1, view=null, anim=null, target=null, from=null;
 function size(){ const r=game.getBoundingClientRect(); W=r.width; H=r.height; dpr=Math.max(1,Math.min((devicePixelRatio||1)*(visualViewport?.scale||1),6,Math.sqrt(32e6/Math.max(1,W*H)))); cv.width=Math.round(W*dpr);   /* the real zoom, pinch included */ cv.height=Math.round(H*dpr); }
 const fit=(R,pad=1.08)=>[R[0]+R[2]/2, R[1]+R[3]/2, Math.max(R[2]*pad, R[3]*pad*W/H)];
 const overview=()=>fit(V3,1.1);
 function shotView(it){ const v=shotView0(it); v[2]=Math.max(v[2],W*dpr/128); return v; }   // (never past the zoom limit, setView)
 function shotView0(it){
  if(it.free){ const v=fit(it.meta.rect||WORLD,1.02); v[2]=Math.min(v[2], WORLD[3]*W/H*.98, WORLD[2]); return inWorld(v); }
  const [x0,y0,rw,rh]=it.meta.rect, kc=Math.max(W/rw,H/rh), kf=Math.min(W/rw,H/rh);
  // a small circuit off the map: shown whole, with a margin (there is no map around it to fill the screen with)
  if(offMap(it.meta.rect)) return [x0+rw/2, y0+rh/2, W/(kf*.86)];
  // fill the card with the shot, unless that would hide most of it (a panorama on a tall card): then show it whole,
  // with the real map around it
  if(kf/kc<.6){ const k=kf*.96; return inWorld([x0+rw/2, y0+rh/2, Math.min(W/k, WORLD[3]*W/H*.98, WORLD[2])]); }
  const k=kc; const vw=W/k, vh=H/k;
  let fx=x0+rw/2, fy=y0+rh/2; const A=it.meta.ann||[];
  if(A.length){ let a=1e9,b=1e9,c=-1e9,d=-1e9; for(const n of A){const[x,y,w,h]=n.box; a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x+w);d=Math.max(d,y+h)} fx=(a+c)/2; fy=(b+d)/2; }
  fx=Math.min(x0+rw-vw/2,Math.max(x0+vw/2,fx)); fy=Math.min(y0+rh-vh/2,Math.max(y0+vh/2,fy));
  return [fx,fy,vw];
 }
 // What a view may show: the picture's own surroundings (its build, or a small circuit's own rectangle, which lies off
 // the mapped world) and the picture itself, with a margin; the world, for a view of the world. Panning stops there,
 // so the view never drifts onto empty white, and zooming out stops once all of it is in view.
 const offMap=(r)=>r[0]>WORLD[0]+WORLD[2]||r[0]+r[2]<WORLD[0]||r[1]>WORLD[1]+WORLD[3]||r[1]+r[3]<WORLD[1];
 function area(){
  const it=target, R=it?.meta?.ctx||(it?.free?it.meta.rect||WORLD:WORLD), r=it&&!it.free?it.meta.rect:null;
  let x0=R[0],y0=R[1],x1=R[0]+R[2],y1=R[1]+R[3];
  if(r){ x0=Math.min(x0,r[0]); y0=Math.min(y0,r[1]); x1=Math.max(x1,r[0]+r[2]); y1=Math.max(y1,r[1]+r[3]); }
  const p=Math.max(x1-x0,y1-y0)*.06; return [x0-p,y0-p,x1-x0+2*p,y1-y0+2*p];
 }
 function bound(v){ const A=area(); v[2]=Math.min(v[2], Math.max(A[2], A[3]*W/H)); return inWorld(v,A); }
 function inWorld(v,A=area()){   // keep a view inside its area (centred on an axis where the area is the smaller)
  const vh=v[2]*H/W, vw=v[2];
  v[1]=vh>=A[3]?A[1]+A[3]/2:Math.min(A[1]+A[3]-vh/2, Math.max(A[1]+vh/2, v[1]));
  v[0]=vw>=A[2]?A[0]+A[2]/2:Math.min(A[0]+A[2]-vw/2, Math.max(A[0]+vw/2, v[0]));
  return v; }
 function zoomPath(p0,p1,rho=1.3){
  const [ux0,uy0,w0]=p0,[ux1,uy1,w1]=p1, dx=ux1-ux0, dy=uy1-uy0, d2=dx*dx+dy*dy, r2=rho*rho, r4=r2*r2; let S,f;
  if(d2<1e-9||Math.sqrt(d2)<1e-3*Math.max(w0,w1)){ S=Math.log(w1/w0)/rho; f=t=>[ux0+t*dx,uy0+t*dy,w0*Math.exp(rho*t*S)]; }
  else { const d1=Math.sqrt(d2), b0=(w1*w1-w0*w0+r4*d2)/(2*w0*r2*d1), b1=(w1*w1-w0*w0-r4*d2)/(2*w1*r2*d1), q0=Math.log(Math.sqrt(b0*b0+1)-b0), q1=Math.log(Math.sqrt(b1*b1+1)-b1); S=(q1-q0)/rho;
   f=t=>{const s=t*S, c0=Math.cosh(q0), u=w0/(r2*d1)*(c0*Math.tanh(rho*s+q0)-Math.sinh(q0)); return [ux0+u*dx,uy0+u*dy,w0*c0/Math.cosh(rho*s+q0)]}; }
  f.ms=Math.min(1250,Math.max(750,Math.abs(S)*800)); return f;
 }
 const ease=t=>(1-Math.cos(Math.PI*t))/2;
 // Scrolling to a new picture: one continuous zoom-and-pan, timed by how far it goes. It starts once the destination's
 // picture and map tiles are decoded (at most 250 ms), so nothing blurs or pops in at the end.
 function flyTo(it){
  const gr=game.getBoundingClientRect(); if(gr.width!==W||gr.height!==H) size();
  target=it; const end=shotView(it); annEl.classList.remove('on'); game.classList.remove('moved'); game.classList.toggle('free',!!it.free); if(!it.free) loadShot(it.name);
  if(!view||reduced){ view=end; finish(); return; }
  const path=zoomPath(view,end);
  anim={legs:[path],leg:0,t0:Infinity,hold:0,wait:performance.now(),need:[...want(end),...want(path(.5))]}; game.classList.add('flying'); kick();
 }
 function finish(){ anim=null; game.classList.remove('flying'); if(target&&!game.classList.contains('moved')) view=shotView(target); layoutAnn(); annEl.classList.add('on'); draw(); }
 let rafId=0; function kick(){ if(!rafId) rafId=requestAnimationFrame(tick); }
 function tick(now){
  rafId=0;
  if(anim&&anim.t0===Infinity){ const im=target&&!target.free?imgs[target.name]:null; if((!im||im._ok)&&anim.need.every(ready)||now-anim.wait>250) anim.t0=now; }
  if(anim){ const L=anim.legs[anim.leg]; const t=Math.min(1,Math.max(0,(now-anim.t0)/L.ms)); view=bound(L(ease(t)));
   if(t>=1){ if(anim.leg+1<anim.legs.length){ anim.leg++; anim.t0=now+anim.hold; } else { view=bound(L(1)); if(anim.stay){ anim=null; game.classList.remove('flying'); draw(); return; } finish(); return; } } }
  draw(); if(anim||fading()) kick();
 }
 const fading=()=>Object.values(imgs).some(im=>im._at&&performance.now()-im._at<250);
 let overlay=null, paused=false;
 // the game's floor under the live machine: refined concrete (the game's own texture, 64 px per tile, in 8 x 8-tile
 // blocks), so the cut-out build sits on the ground it stands on in the game and looks as it does there
 let ground=false, gimg=null, gpat=null;
 // and the build itself as the game draws it on that floor (harness/game_map.py: 32 px per tile, v3 only), for the
 // live machine; the cut-out map stays for exploring
 let GPYR=null, gload=null; const gtiles=new Map();
 function gameMap(){ if(!gload) gload=fetch('assets/game_map/meta.json').then(r=>r.ok?r.json():null).then(p=>{ GPYR=p; kick(); }).catch(()=>{}); return GPYR; }
 function gTile(z,x,y){ const key=z+'/'+x+'_'+y; let t=gtiles.get(key);
  if(!t){ t=new Image(); t.src=`assets/game_map/${key}.webp`; t.decode().then(()=>{t._ok=1; kick()}).catch(()=>{t._bad=1}); gtiles.set(key,t); }
  t._u=++tileUse; return t._ok?t:null; }
 function drawGame(cx,cy,k){
  const P=GPYR, T=P.tile, z=Math.max(0,Math.min(P.top,Math.round(P.top-Math.log2(P.pxPerTileTop/(k*dpr))+.35))), o=.6/k;
  for(let lv=Math.max(0,z-3); lv<=z; lv++){   // coarse levels first, so nothing is ever blank while the fine ones load
   const g=T/(P.pxPerTileTop/2**(P.top-lv)), i0=Math.max(0,Math.floor((cx-W/2/k-P.x0)/g)), i1=Math.min(Math.ceil(P.w/g)-1,Math.floor((cx+W/2/k-P.x0)/g)),
    j0=Math.max(0,Math.floor((cy-H/2/k-P.y0)/g)), j1=Math.min(Math.ceil(P.h/g)-1,Math.floor((cy+H/2/k-P.y0)/g));
   if((i1-i0+1)*(j1-j0+1)>400) continue; const s=g/T;
   for(let j=j0;j<=j1;j++) for(let i=i0;i<=i1;i++){ const im=gTile(lv,i,j); if(im) ctx.drawImage(im,P.x0+i*g,P.y0+j*g,im.naturalWidth*s+o,im.naturalHeight*s+o); }
  }
  if(gtiles.size>900){ [...gtiles.entries()].sort((a,b)=>a[1]._u-b[1]._u).slice(0,gtiles.size-700).forEach(([k2])=>gtiles.delete(k2)); }
 }
 function groundPat(){ if(!gimg){ gimg=new Image(); gimg.src='assets/machine/ground.webp'; gimg.decode().then(()=>{ gpat=ctx.createPattern(gimg,'repeat'); gpat.setTransform(new DOMMatrix().scale(1/64)); kick(); }).catch(()=>{}); } return gpat; }
 function draw(){
  if(!W||!view) return; const [cx,cy,vw]=view, k=W/vw;
  // the map is cut out (transparent): white for exploring, dark under the live machine's lights (it fades across)
  const night=overlay?Math.max(0,Math.min(1,overlay.night?overlay.night():1)):0, bgv=Math.round(255+(28-255)*night);
  ctx.setTransform(dpr,0,0,dpr,0,0); if(ground) ctx.clearRect(0,0,W,H); else { ctx.fillStyle=`rgb(${bgv},${bgv},${Math.round(255+(25-255)*night)})`; ctx.fillRect(0,0,W,H); }   // (the live view: clear, over the blurred page)
  if(ground&&!GPYR&&groundPat()){ ctx.setTransform(dpr*k,0,0,dpr*k,dpr*(W/2-cx*k),dpr*(H/2-cy*k)); ctx.save(); ctx.beginPath(); ctx.rect(V3[0]-4,V3[1]-4,V3[2]+8,V3[3]+8); ctx.clip(); ctx.fillStyle=gpat; ctx.fillRect(cx-W/2/k-1,cy-H/2/k-1,W/k+2,H/k+2); ctx.restore(); }
  ctx.setTransform(dpr*k,0,0,dpr*k,dpr*(W/2-cx*k),dpr*(H/2-cy*k)); ctx.imageSmoothingQuality=anim?'medium':'high';
  // the live machine: only the GPT (the cut-out world would show the other builds floating around it)
  if(ground&&gameMap()){ ctx.save(); ctx.beginPath(); ctx.rect(V3[0],V3[1],V3[2],V3[3]); ctx.clip(); drawGame(cx,cy,k); ctx.restore(); }   // (the build and its own floor, cut out on the dark)
  else if(overlay||ground){ ctx.save(); ctx.beginPath(); ctx.rect(V3[0]-6,V3[1]-6,V3[2]+12,V3[3]+12); ctx.clip(); drawMap(cx,cy,k); ctx.restore(); } else drawMap(cx,cy,k);
  // close-ups (sharper than the map) fade in as the camera nears their own scale
  const vclip=[];
  for(const it of new Set([from,target])){
   if(ground&&GPYR) break;   // (the game's own render: its wires and close-ups are in it)
   if(!it?.onMap||it.free) continue; const im=imgs[it.name]; if(!im?._ok) continue;
   const [x0,y0,rw,rh]=it.meta.rect, native=W/shotView(it)[2];
   hdShot(it.name,im,rw,k*dpr);
   let a=Math.max(0,Math.min(1,(Math.log(k/native)+(PYR?1.2:3.0))/1.2)); if(im._at) a*=Math.min(1,(performance.now()-im._at)/250);
   // past its own pixels, a photo coarser than the map hands over to the map's tiles (64 px per game tile)
   const ppt=im.naturalWidth/rw; if(PYR&&ppt<PYR.pxPerTileTop) a*=Math.max(0,Math.min(1,(1.5-k*dpr/ppt)/.5));
   if(a>0){ const src=im._sm&&rw*k*dpr<im._sm.naturalWidth*1.25?im._sm:im;   // the small copy while it's drawn small (cheap, same look)
    ctx.globalAlpha=a; ctx.drawImage(src,x0,y0,rw,rh); ctx.globalAlpha=1; if(im._vec&&src===im) vclip.push(it.meta.rect); }
  }
  // wires, displays and arrows as vectors (app/vecdraw.mjs): over the map's sharpest two levels (no rendered wires there) and the photos in vclip
  { const z=PYR?levelFor(k):0, ppd=k*dpr, onMap=!!PYR?.dewired&&z>=(PYR.dewiredFrom??PYR.top-1)&&!(PYR.vecFrom&&ppd<PYR.vecFrom);
   // (the map's vectors only over the map: the small circuits off it have pictures of their own, reframed)
   if(!(ground&&GPYR)&&(onMap||vclip.length)) drawVectors(ctx,[cx-W/2/k,cy-H/2/k,cx+W/2/k,cy+H/2/k],ppd,kick,{wires:1,detail:Math.max(0,Math.min(1,(ppd-72)/24)),clip:onMap?[[PYR.x0,PYR.y0,PYR.w,PYR.h]]:vclip}); }
  if(overlay){ ctx.save(); overlay(ctx,{cx,cy,k,W,H,dpr,vw}); ctx.restore(); }
  ctx.setTransform(dpr,0,0,dpr,0,0); const X=x=>(x-cx)*k+W/2, Y=y=>(y-cy)*k+H/2;
  ctx.font='400 10.5px "FG Palatino","Palatino","Palatino Linotype","Book Antiqua",Georgia,serif'; ctx.textAlign='center'; ctx.textBaseline='bottom';
  // zoomed right out over the world: name the four builds
  const wOut=Math.max(0,Math.min(1,(vw*H/W/V3[3]-2.6)/.6));
  const dark=night>.5, ink=dark?'242,236,222':'26,25,23';
  if(wOut>0) for(const [n,x,y] of META._builds){ ctx.fillStyle=`rgba(${ink},${.9*wOut})`; ctx.fillText(n.toUpperCase(),X(x),Y(y)); }
  // over v3 (between sections): its regions, layer boundaries, and where we're heading
  const tgt=target&&!target.free?target:null;
  if(tgt){ const [x0,y0,rw,rh]=tgt.meta.rect, native=W/shotView(tgt)[2]; const out=Math.max(0,Math.min(1,(Math.log(native/k)-1.2)/1.2))*(1-wOut);
   if(out>0){
    ctx.strokeStyle=`rgba(${ink},${.18*out})`; ctx.lineWidth=1; for(const b of META._bounds){ ctx.beginPath(); ctx.moveTo(X(b),Y(V3[1])); ctx.lineTo(X(b),Y(V3[1]+V3[3])); ctx.stroke(); }
    for(const [n,x] of META._regions){ const on=x>=x0-40&&x<=x0+rw+40; ctx.fillStyle=on?`rgba(${dark?'242,201,76':'36,86,164'},${out})`:`rgba(${ink},${.75*out})`; ctx.fillText(n.toUpperCase(),X(x),Y(V3[1])-7); }
    ctx.strokeStyle=`rgba(${dark?'242,201,76':'36,86,164'},${out})`; ctx.lineWidth=1.5; ctx.strokeRect(X(x0)-3,Y(y0)-3,Math.max(8,rw*k)+6,Math.max(8,rh*k)+6); } }
 }

 // ---- free movement: drag to pan, pinch or ctrl/⌘-scroll to zoom (anywhere; the next scroll step flies back)
 // (zoomed in at most to twice the game's own art: 128 device px per tile; past that the sprites only go soft)
 function setView(v){ v[2]=Math.max(W*dpr/128,v[2]); view=bound(v); anim=null; game.classList.remove('flying'); if(!target?.free) game.classList.add('moved'); annEl.classList.remove('on'); kick(); }
 function zoomAt(f,px,py){ const [cx,cy,vw]=view, k=W/vw, wx=cx+(px-W/2)/k, wy=cy+(py-H/2)/k, nw=vw*f, nk=W/nw; setView([wx-(px-W/2)/nk, wy-(py-H/2)/nk, nw]); }
 let drag=null; const pts=new Map();
 game.addEventListener('pointerdown',e=>{ if(e.target.closest('.ctl,.sl,.hit,.gclose,.xkey,button,a')||!view) return; hint(false); pts.set(e.pointerId,[e.clientX,e.clientY]); game.setPointerCapture(e.pointerId); drag={x:e.clientX,y:e.clientY,v:[...view]}; game.classList.add('drag'); });
 game.addEventListener('pointermove',e=>{ if(!pts.has(e.pointerId)) return; const prev=pts.get(e.pointerId); pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(pts.size===2){ const [a,b]=[...pts.values()]; const r=game.getBoundingClientRect(); const d1=Math.hypot(a[0]-b[0],a[1]-b[1]); const o=[...pts.entries()].find(([id])=>id!==e.pointerId)[1]; const d0=Math.hypot(prev[0]-o[0],prev[1]-o[1]); if(d0>0) zoomAt(d0/d1,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top); return; }
  const k=W/view[2]; if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>3) setView([drag.v[0]-(e.clientX-drag.x)/k, drag.v[1]-(e.clientY-drag.y)/k, view[2]]); });
 const up=e=>{ pts.delete(e.pointerId); if(!pts.size){ drag=null; game.classList.remove('drag'); } else { const [p]=pts.values(); drag={x:p[0],y:p[1],v:[...view]}; } };
 game.addEventListener('pointerup',up); game.addEventListener('pointercancel',up);
 // the wheel zooms the explorer (a plain wheel, a trackpad's scroll or pinch); elsewhere only with ctrl or ⌘
 game.addEventListener('wheel',e=>{ if(!view||!(e.ctrlKey||e.metaKey||game.classList.contains('explore'))) return; e.preventDefault(); hint(false); const r=game.getBoundingClientRect(), dy=e.deltaY*(e.deltaMode===1?40:e.deltaMode===2?800:1); zoomAt(Math.exp(Math.max(-60,Math.min(60,dy))*(e.ctrlKey?.01:.0025)),e.clientX-r.left,e.clientY-r.top); },{passive:false});
 game.addEventListener('dblclick',e=>{ if(!view||e.target.closest('.ctl')) return; const r=game.getBoundingClientRect(); zoomAt(.5,e.clientX-r.left,e.clientY-r.top); });
 game.querySelector('.zin').onclick=()=>zoomAt(.6,W/2,H/2); game.querySelector('.zout').onclick=()=>zoomAt(1/.6,W/2,H/2);
 game.querySelector('.back').onclick=()=>{ if(target){ const t=target; target=null; showFly(t); } };
 function showFly(it){ from=null; flyTo(it,false); }

 // ---- spotlight labels: outlines + labels always; hover dims everything else
 let focus=null;
 function focusPart(f){ focus=f; renderFocus(); }
 function renderFocus(){
  annEl.classList.toggle('focus', focus!==null);
  annEl.querySelectorAll('.hole').forEach((h,i)=>h.setAttribute('fill', focus==='all'||focus===null||focus===i?'#000':'#fff'));
  annEl.querySelectorAll('.part,.sl').forEach(el=>{ el.classList.toggle('off', typeof focus==='number' && +el.dataset.i!==focus); el.classList.toggle('hot', typeof focus==='number' && +el.dataset.i===focus); });
 }
 game.addEventListener('pointerenter',()=>{ if(focus===null&&!game.classList.contains('moved')) focusPart('all') });
 game.addEventListener('pointerleave',()=>focusPart(null));
 function layoutAnn(){
  annEl.replaceChildren(); focus=null; const it=target; if(!it?.onMap||!view) return; const narrow=W<600;
  const [cx,cy,vw]=view, k=W/vw, NS='http://www.w3.org/2000/svg', X=x=>(x-cx)*k+W/2, Y=y=>(y-cy)*k+H/2;
  const svg=document.createElementNS(NS,'svg'); const defs=document.createElementNS(NS,'defs'); const mask=document.createElementNS(NS,'mask'); mask.id='spot';
  const set=(el,o)=>{ for(const [a,v] of Object.entries(o)) el.setAttribute(a,v); return el; };
  mask.append(set(document.createElementNS(NS,'rect'),{x:-10,y:-10,width:W+20,height:H+20,fill:'#fff'})); defs.append(mask); svg.append(defs);
  svg.append(set(document.createElementNS(NS,'rect'),{x:-10,y:-10,width:W+20,height:H+20,fill:'#0b0b0b',mask:'url(#spot)',class:'dim'}));
  annEl.append(svg);
  const placed=[];
  (it.meta.ann||[]).forEach((a,i)=>{
   const [x,y,w,h]=a.box, bx=X(x), by=Y(y), bw=w*k, bh=h*k;
   mask.append(set(document.createElementNS(NS,'rect'),{x:bx-2,y:by-2,width:bw+4,height:bh+4,rx:4,fill:'#000',class:'hole'}));
   const g=set(document.createElementNS(NS,'g'),{class:'part','data-i':i});
   const col=a.tc==='#999999'?'#6b6b6b':'#141414';   // (by meaning, as on the stops: ink, the rest grey; the part in focus blue)
   const box=set(document.createElementNS(NS,'rect'),{x:bx,y:by,width:bw,height:bh,rx:3,fill:'none',stroke:col,'stroke-width':1.5,'stroke-dasharray':a.faint?'4 3':'none',class:'pbox'});
   const hit=set(document.createElementNS(NS,'rect'),{x:bx,y:by,width:bw,height:bh,fill:'transparent',class:'hit'});
   hit.addEventListener('pointerenter',()=>focusPart(i)); hit.addEventListener('pointerleave',()=>focusPart('all'));
   // its numbered square and its name (on a phone the square alone, by the part, and the names in a key along the bottom)
   const lab=document.createElement('div'); lab.className='sl'; lab.dataset.i=i; lab.style.setProperty('--c',col); lab.title=a.t.replace('_i','ᵢ');
   const no=document.createElement('i'); no.textContent=i+1; lab.append(no);
   if(!narrow){ const kk=document.createElement('span'); kk.textContent=a.k; lab.append(kk); }
   lab.addEventListener('pointerenter',()=>focusPart(i)); lab.addEventListener('pointerleave',()=>focusPart('all'));
   annEl.append(lab);
   const lw=lab.offsetWidth, lh=lab.offsetHeight, G=26; const vy0=Math.max(4,by), vy1=Math.min(H-4,by+bh), my=(vy0+vy1)/2, mx=bx+bw/2;
   let ax,ay,ex,ey,lx,ly;
   if(a.side==='left'){ ax=bx; ay=my; ex=bx-G; ey=my; lx=ex-6-lw; ly=my-lh/2; lab.classList.add('r'); }
   else if(a.side==='right'){ ax=bx+bw; ay=my; ex=ax+G; ey=my; lx=ex+6; ly=my-lh/2; }
   else if(a.side==='above'){ ax=mx; ay=by; ex=mx; ey=by-G; lx=mx-lw/2; ly=ey-4-lh; }
   else { ax=mx; ay=by+bh; ex=mx; ey=ay+G; lx=mx-lw/2; ly=ey+4; }
   if(narrow){ ax=ex=bx; ay=ey=by; lx=bx-lw/2; ly=by-lh/2; }   // (a phone: the square on the part's corner, as on the stops)
   lx=Math.max(10,Math.min(W-lw-10,lx)); ly=Math.max(narrow?60:40,Math.min(H-lh-(narrow?64:10),ly));
   // never on top of an earlier label: slide down past it (or up, if that runs off the card)
   for(let tries=0; tries<6; tries++){ const hit2=placed.find(p=>lx<p.x+p.w+6&&lx+lw+6>p.x&&ly<p.y+p.h+4&&ly+lh+4>p.y); if(!hit2) break;
    const down=hit2.y+hit2.h+6; ly=down+lh<=H-10?down:Math.max(40,hit2.y-lh-6); }
   placed.push({x:lx,y:ly,w:lw,h:lh});
   if(a.side==='left'||a.side==='right') ey=Math.max(ly+4,Math.min(ly+lh-4,ey)); else if(a.side==='above') ey=Math.min(ey,ly+lh+4); else ey=Math.max(ey,ly-4);
   lab.style.left=lx+'px'; lab.style.top=ly+'px';
   g.append(box, set(document.createElementNS(NS,'path'),{d:`M${ax} ${ay}L${ex} ${ey}`,stroke:col,'stroke-width':1,fill:'none','stroke-opacity':.55}), hit); svg.append(g);
  });
  if(narrow&&(it.meta.ann||[]).length){   // the key: numbered names, tap one to light its part
   const key=document.createElement('div'); key.className='xkey';
   it.meta.ann.forEach((a,i)=>{ const b=document.createElement('button'); b.type='button'; b.className='sl'; b.dataset.i=i; const no=document.createElement('i'); no.textContent=i+1; const t=document.createElement('span'); t.textContent=a.k; b.append(no,t); b.onclick=()=>focusPart(focus===i?'all':i); key.append(b); });
   annEl.append(key);
  }
  renderFocus();
 }

 // ---- phones: figures stay in the text. Screenshots get numbered labels and a legend; tapping one (or the world
 // map in the opening) opens it full screen in this camera, where you can pan and pinch down to single combinators.
 // It is a modal dialog: the page behind it is inert, Tab stays inside it, Esc or ✕ (top right, as on the live view)
 // closes it and the focus goes back to what opened it. A hint says how to move about, until the first move.
 let fullItem=null, lastFocus=null, inerted=[], keepY=0;   // keepY: the page's place, put back on close (the page behind gets shorter while the view is full screen)
 const hintEl=document.createElement('div'); hintEl.className='xhint'; hintEl.textContent='';hintEl.hidden=true; game.append(hintEl);
 let hintT=0; function hint(on){ clearTimeout(hintT); hintEl.classList.toggle('on',on); if(on) hintT=setTimeout(()=>hint(false),5000); }
 game.addEventListener('keydown',e=>{ if(e.key!=='Tab'||!fullItem) return;
  const f=[...game.querySelectorAll('button,a[href],[tabindex]:not([tabindex="-1"])')].filter(x=>x.offsetParent&&getComputedStyle(x).visibility!=='hidden'); if(!f.length) return;
  const i=f.indexOf(document.activeElement); if(e.shiftKey&&i<=0){ e.preventDefault(); f[f.length-1].focus(); } else if(!e.shiftKey&&i===f.length-1){ e.preventDefault(); f[0].focus(); } });
 function openFull(it){
  keepY=scrollY; fullItem=it; lastFocus=document.activeElement; game.classList.add('full','explore'); document.documentElement.classList.add('machine-open');
  game.setAttribute('role','dialog'); game.setAttribute('aria-modal','true'); game.setAttribute('aria-label',`Explore ${it.meta?.place||'the build'}: drag to move, scroll or pinch to zoom`);
  inerted=[...document.body.children].filter(x=>x!==game&&!x.contains(game)&&!x.inert&&x.tagName!=='SCRIPT'); inerted.forEach(x=>{ x.inert=true; });
  game.querySelector('.gclose').focus({preventScroll:true}); hint(true);
  gopen.href=it.src?it.src.replace('assets/white/shots/',fullDir):'#'; gopen.style.display=it.src?'':'none';
  from=null; view=null; flyTo(it,false);
  if(history.state?.fg!=='full') history.pushState({fg:'full'},'');
 }
 function closeFull(fromPop){
  if(!fullItem) return; fullItem=null; target=null; annEl.classList.remove('on');
  game.classList.remove('full','explore','free','moved'); document.documentElement.classList.remove('machine-open');
  game.removeAttribute('role'); game.removeAttribute('aria-modal'); game.removeAttribute('aria-label'); inerted.forEach(x=>{ x.inert=false; }); inerted=[]; hint(false);
  scrollTo({top:keepY,behavior:'instant'}); lastFocus?.focus?.({preventScroll:true});
  if(!fromPop&&history.state?.fg==='full') history.back();
 }
 addEventListener('popstate',()=>closeFull(true));
 game.querySelector('.gclose').onclick=()=>closeFull();
 addEventListener('keydown',e=>{ if(e.key==='Escape'&&fullItem) closeFull(); });
 function inlineCards(){
  document.querySelectorAll('#text video[data-sm]').forEach(v=>{ v.src=v.dataset.sm; });
  // videos play only while on screen
  const io=new IntersectionObserver(es=>es.forEach(e=>{ const v=e.target; if(e.isIntersecting){ v.muted=true; v.play().catch(()=>{}); } else v.pause(); }),{threshold:.35});
  document.querySelectorAll('#text figure.vid video').forEach(v=>io.observe(v));
  const NS='http://www.w3.org/2000/svg', el=(t,o={})=>{ const e=document.createElementNS(NS,t); for(const [a,v] of Object.entries(o)) e.setAttribute(a,v); return e; };
  const pct=(v,a,w)=>Math.max(2,Math.min(98,(v-a)/w*100));
  // the world map in the opening: a picture of the whole world, the four builds named, tap to explore
  const mv=document.querySelector('#text figure.mapview');
  if(mv){ const r=META.world_context.rect, card=document.createElement('button'); card.type='button'; card.className='gimg mapcard'; card.setAttribute('aria-label','Explore the world map');
   const im=new Image(); im.alt='The whole world: the prototype, the 1M-parameter version, the trainer and the GPT'; im.src='assets/white/shots/sm/world_context.webp'; card.append(im);
   for(const [n,x,y] of META._builds){ const t=document.createElement('span'); t.className='bname'; t.textContent=n.toUpperCase(); t.style.left=pct(x,r[0],r[2])+'%'; t.style.top=pct(y+30,r[1],r[3])+'%'; card.append(t); }
   const go=document.createElement('span'); go.className='gx'; go.textContent='Explore ⤢'; card.append(go);
   card.onclick=()=>openFull({name:'world', src:'', onMap:true, free:true, meta:{place:'the world', rect:WORLD, ann:[]}});
   mv.append(card); }
  document.querySelectorAll('#text figure.shot').forEach((fig,fi)=>{
   const img=fig.querySelector('img'), link=fig.querySelector('a'), src=img.getAttribute('src'), name=src.split('/').pop().replace(/\.\w+$/,''), m=META[name]; if(!m) return;
   const it={name, src, meta:m, onMap:true}, box=link||img; box.classList.add('gimg');
   box.addEventListener('click',e=>{ e.preventDefault(); openFull(it); });
   const go=document.createElement('span'); go.className='gx'; go.textContent='Explore ⤢'; box.append(go);
   const A=m.ann||[]; if(!A.length) return;
   const [x0,y0,rw,rh]=m.rect, svg=el('svg',{viewBox:`${x0} ${y0} ${rw} ${rh}`,preserveAspectRatio:'none',class:'gsvg','aria-hidden':'true'});
   const mask=el('mask',{id:`gm${fi}`,maskUnits:'userSpaceOnUse',x:x0,y:y0,width:rw,height:rh}); mask.append(el('rect',{x:x0,y:y0,width:rw,height:rh,fill:'#fff'}));
   const defs=el('defs'); defs.append(mask); svg.append(defs, el('rect',{x:x0,y:y0,width:rw,height:rh,fill:'#0b0b0b',mask:`url(#gm${fi})`,class:'gdim'}));
   const legend=document.createElement('ol'); legend.className='glegend'; const parts=[];
   A.forEach((a,i)=>{ const [x,y,w,h]=a.box, pad=Math.max(.3,rw/300);
    mask.append(el('rect',{x:x-pad,y:y-pad,width:w+2*pad,height:h+2*pad,fill:'#000'}));
    const r=el('rect',{x,y,width:w,height:h,fill:'none',stroke:a.tc||a.c,'stroke-width':1.5,'vector-effect':'non-scaling-stroke','stroke-dasharray':a.faint?'4 3':'none',class:'gpart'});
    svg.append(r);
    const tag=document.createElement('span'); tag.className='gtag'; tag.textContent=i+1; tag.style.setProperty('--c',a.tc||a.c);
    // the tag sits on the side the wide-screen label uses, so neighbouring parts don't share a spot
    const tx=a.side==='left'?x:a.side==='right'?x+w:x+w/2, ty=a.side==='above'?y:a.side==='below'?y+h:y+h/2;
    tag.style.left=`clamp(11px, ${pct(tx,x0,rw)}%, calc(100% - 11px))`; tag.style.top=`clamp(11px, ${pct(ty,y0,rh)}%, calc(100% - 11px))`; box.append(tag);
    const li=document.createElement('li'); li.style.setProperty('--c',a.tc||a.c);
    const b=document.createElement('button'); b.type='button'; const n=document.createElement('i'); n.textContent=i+1; const k=document.createElement('b'); k.textContent=a.k;
    const t=document.createElement('span'); t.textContent=a.t.replace('_i','ᵢ'); b.append(n,k,t); li.append(b); legend.append(li); parts.push([r,tag,li]);
    b.onclick=()=>{ const on=!li.classList.contains('on'); parts.forEach(([pr,pt,pl],j)=>{ const me=on&&j===i; pl.classList.toggle('on',me); pt.classList.toggle('off',on&&!me); pr.classList.toggle('off',on&&!me); });
     svg.classList.toggle('focus',on); mask.querySelectorAll('rect').forEach((h,j)=>{ if(j) h.setAttribute('fill',!on||j-1===i?'#000':'#fff'); }); };
   });
   box.insertBefore(svg, go); fig.append(legend);
  });
 }
 visualViewport?.addEventListener('resize',()=>{ clearTimeout(size._t); size._t=setTimeout(()=>{ size(); kick(); },180); });
 new ResizeObserver(()=>{ size(); if(!W||!H) return; if(target?.onMap&&!anim&&!game.classList.contains('moved')){ view=shotView(target); finish(); } else draw(); }).observe(game);

 // 2. scroll drives the stage
 let cur={game:null,diag:null,beat:null,sec:-1};
 function pick(list,beat,line){ if(list.length<2) return list[0]||null; const r=beat.el.getBoundingClientRect(); const f=Math.max(0,Math.min(.999,(line-r.top)/Math.max(1,r.height))); return list[Math.floor(f*list.length)]; }
 function showGame(it, newSection){
  if(cur.game===it) return; const prev=cur.game; cur.game=it; game.parentElement.classList.toggle('solo',!it);
  game.querySelectorAll('.flat.on').forEach(x=>{x.classList.remove('on'); x.querySelector('video')?.pause()});
  gopen.href=it?.src?it.src.replace('assets/white/shots/',fullDir):'#'; gopen.style.display=it?.src&&it.onMap?'':'none';
  if(!it) return;
  if(it.onMap){ from=prev?.onMap&&!prev.free?prev:null; if(!prev||!prev.onMap) view=null; flyTo(it); }
  else { target=null; game.classList.remove('free','moved'); reveal(it.el); it.el.classList.add('on'); const v=it.el.querySelector('video'); if(v){v.muted=true; v.play().catch(()=>{})} annEl.classList.remove('on'); }
  fitFlat();
 }
 function showDiag(L){ if(cur.diag===L) return; cur.diag?.classList.remove('on'); if(L){ reveal(L); L.classList.add('on'); } diag.classList.toggle('empty',!L); cur.diag=L; fitFlat(); }
 function fitFlat(){ const it=cur.game; const m=it&&!it.onMap&&it.media; game.classList.toggle('fit',!!m);
  if(m){ const set=()=>{ const vw=m.videoWidth||m.naturalWidth||+m.dataset.w, vh=m.videoHeight||m.naturalHeight||+m.dataset.h; if(vw) game.style.height=Math.min(cur.diag?innerHeight*.55:innerHeight-56, game.clientWidth*vh/vw)+'px'; }; set(); m.addEventListener('loadedmetadata',set,{once:true}); } else game.style.height=''; }
 function sync(){
  if(paused||mobile) return;
  const line=innerHeight*.45; let b=beats[0];
  for(const x of beats){ if(x.el.getBoundingClientRect().top<=line) b=x; else break; }
  if(!b) return; const newSec=b.sec!==cur.sec;
  if(cur.beat!==b){ cur.beat?.el.classList.remove('on'); b.el.classList.add('on'); cur.beat=b; }
  if(newSec){ sections.forEach((s,i)=>s.classList.toggle('on',i===b.sec)); const id=sections[b.sec].querySelector('h2')?.id; tocLinks.forEach(a=>a.classList.toggle('on',a.dataset.id===id)); }
  showGame(pick(b.show.game,b,line), newSec && cur.sec!==-1); showDiag(pick(b.show.diag,b,line)); cur.sec=b.sec;
  const nxt=beats[beats.indexOf(b)+1]; nxt?.show.game.forEach(it=>{ if(it.onMap&&!it.free){ loadShot(it.name,false); want(shotView(it)); } else reveal(it.el); }); nxt?.show.diag.forEach(reveal);
 }
 size();
  if(host){ /* the scroll page drives its own panel; this camera only opens full screen */ }
 else if(!mobile){
  tocLinks.forEach(a=>a.addEventListener('click',e=>{ e.preventDefault(); const sec=document.getElementById(a.dataset.id).closest('.sec'); scrollTo({top:sec.getBoundingClientRect().top+scrollY-innerHeight*.3, behavior:reduced?'auto':'smooth'}); }));
  let raf=0; addEventListener('scroll',()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(sync)},{passive:true});
  sync();
 } else inlineCards();
 // figures still in the text column (all of them on phones; deep-dive drawings everywhere) load as they come near
 const near=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting){ reveal(e.target); near.unobserve(e.target); } }),{rootMargin:'800px 0px'});
 document.querySelectorAll('#text figure.vid,#text figure.drawing').forEach(f=>near.observe(f));
 const api={ mobile, game, V3, regions:META._regions, setOverlay:f=>{overlay=f; draw();}, setGround:on=>{ground=!!on; if(on){ groundPat(); gameMap(); } draw();}, redraw:()=>draw(), view:()=>view, setView:v=>{view=v; draw();}, size:()=>({W,H,dpr}),
  // (ctx: what the view may pan over, the picture's build or, off the map, the picture itself)
  explore:(st)=>openFull(st.shot?{name:st.shot, src:`assets/white/shots/${st.shot}.avif`, onMap:true, meta:{place:st.title, rect:st.rect, ann:st.ann||[], ctx:st.ctx}}:{name:'rect', src:'', onMap:true, free:true, meta:{place:st.title, rect:st.rect, ann:st.ann||[], ctx:st.ctx}}),
  flyToRect:(R)=>{ from=null; flyTo({name:'rect', src:'', onMap:true, free:true, meta:{place:'v3', rect:R, ann:[]}}, false); },
  pause:b=>{ paused=b; if(!b){ if(mobile){ target=null; annEl.classList.remove('on'); game.classList.remove('free','moved'); return; } cur.game=null; cur.sec=-1; sync(); } }, isMoved:()=>game.classList.contains('moved') };

 window.__fg={state:()=>({view, target:target?.name, anim:!!anim, W, H, tiles:tiles.size}), focusPart, zoomAt:(f)=>zoomAt(f,W/2,H/2), pan:(dx,dy)=>{ const k=W/view[2]; setView([view[0]+dx/k,view[1]+dy/k,view[2]]); }, flyOverview:()=>{ anim={legs:[zoomPath(view,overview())],leg:0,t0:performance.now(),hold:0,stay:true}; game.classList.add('flying'); annEl.classList.remove('on'); kick(); }};
 const qb=new URLSearchParams(location.search).get('beat'); if(qb!==null){ const b=beats[+qb]; if(b){ scrollTo(0, b.el.getBoundingClientRect().top+scrollY-innerHeight*.45+10); sync(); } }
 return api;
}
