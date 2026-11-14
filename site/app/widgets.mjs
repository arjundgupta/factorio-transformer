// Charts (tooltips, data tables), the tokenizer playground and the attention explorer.
// The tokenizer is an exact port of fgpt/tokenizer.py; data comes from assets/app/data.json (site/build_data.py).
// ---------- tooltip for chart marks
export const tip=document.getElementById('tip');
function showTip(e,html){tip.replaceChildren();for(const [cls,t] of html){const el=document.createElement(cls==='b'?'b':'span');el.textContent=t;tip.appendChild(el);if(cls!=='b')tip.appendChild(document.createElement('br'));}
 tip.style.display='block';const x=Math.min(e.clientX+14,innerWidth-tip.offsetWidth-8),y=Math.max(8,e.clientY-tip.offsetHeight-10);tip.style.left=x+'px';tip.style.top=y+'px';}
export function hideTip(){tip.style.display='none'}
addEventListener('scroll',()=>{if(tip.style.display==='block')hideTip()},{passive:true});
document.querySelectorAll('.fgchart [data-tip]').forEach(el=>{
 const [name,x,val]=el.getAttribute('data-tip').split('|');
 const rows=[['b',val],['s',name]]; if(x) rows.push(['s',x]);
 el.setAttribute('tabindex','0');
 el.addEventListener('pointermove',e=>showTip(e,rows)); el.addEventListener('pointerdown',e=>showTip(e,rows)); el.addEventListener('pointerleave',hideTip);
 el.addEventListener('focus',()=>{const r=el.getBoundingClientRect();showTip({clientX:r.right,clientY:r.top},rows)}); el.addEventListener('blur',hideTip);
});
// ---------- table view per chart
document.querySelectorAll('figure.chart').forEach(fig=>{
 const btn=fig.querySelector('.tablebtn'); let tbl=null;
 btn.onclick=()=>{ if(tbl){tbl.remove();tbl=null;btn.textContent='Show data';return;}
  tbl=document.createElement('table');tbl.className='ctable';const h=tbl.insertRow();['Series','At','Value'].forEach(t=>{const th=document.createElement('th');th.textContent=t;h.appendChild(th)});
  (fig.querySelector('.cw')||fig).querySelectorAll('[data-tip]').forEach(el=>{const p=el.getAttribute('data-tip').split('|');const r=tbl.insertRow();[p[0],p[1],p[2]].forEach(t=>r.insertCell().textContent=t)});
  fig.appendChild(tbl);btn.textContent='Hide data';};
});

export async function initWidgets(dataUrl){
const D = await (await fetch(dataUrl)).json();
// ---------- tokenizer (exact port of fgpt/tokenizer.py)
const V0=42, CH=D.tokens.slice(0,V0), VOC=Object.fromEntries(CH.map((c,i)=>[c,i]));
const RANK=new Map(D.merges.map((m,i)=>[m[0]+','+m[1],i]));
const CHUNK=/ ?[A-Z0-9]+| ?[.?!]+| +/g;
function encChunk(s){let ids=[...s].map(c=>VOC[c]);while(ids.length>1){let best=null,bi=-1;for(let i=0;i<ids.length-1;i++){const r=RANK.get(ids[i]+','+ids[i+1]);if(r!==undefined&&(best===null||r<best)){best=r;bi=i}}if(best===null)break;ids.splice(bi,2,V0+best)}return ids}
function encode(t){return (t.match(CHUNK)||[]).flatMap(encChunk)}
const tokin=document.getElementById('tokin'),tokout=document.getElementById('tokout'),tokstat=document.getElementById('tokstat'),tokinfo=document.getElementById('tokinfo');
function sigLabel(i){const n=D.signals[i].replace(/-/g,' ');return D.sigtypes[i]+': '+n}
function runTok(){const raw=tokin.value.toUpperCase().replace(/[^A-Z0-9 .?!]/g,'');const ids=encode(raw);tokout.replaceChildren();
 ids.forEach((id,k)=>{const s=document.createElement('span');s.className='chip '+(id<V0?'ch':'c'+(k%2));s.textContent=D.tokens[id].replace(/ /g,'␣');s.tabIndex=0;
  const info=()=>{tokout.querySelectorAll('.sel').forEach(x=>x.classList.remove('sel'));s.classList.add('sel');tokinfo.textContent='Token #'+id+' "'+D.tokens[id]+'" travels on the wire as '+sigLabel(id)+'.'};
  s.onpointerenter=info;s.onfocus=info;s.onclick=info;tokout.appendChild(s)});
 const n=raw.length;tokstat.textContent=n?`${n} letters → ${ids.length} tokens (${(n/Math.max(ids.length,1)).toFixed(2)} letters per token): the model needs ${ids.length} steps instead of ${n}.`:'';}
// the box takes only what v3 can type: A–Z, 0–9, space and . ? ! (like the Ask v3 prompt)
if(tokin){tokin.addEventListener('input',()=>{const v=tokin.value.toUpperCase().replace(/[^A-Z0-9 .?!]/g,'');if(v!==tokin.value){const c=tokin.selectionStart-(tokin.value.length-v.length);tokin.value=v;tokin.setSelectionRange(c,c)}runTok()});runTok();}
// ---------- attention heatmap
const A=D.att, L=A.attn.length, Hn=A.attn[0].length, toks=A.tokens;
const cv=document.getElementById('attc'),ainfo=document.getElementById('attinfo');
if(!cv) return;
function pillGroup(id,opts,onpick){const box=document.getElementById(id);const g={value:null,btns:[]};
 opts.forEach(([lab,val])=>{const b=document.createElement('button');b.type='button';b.className='pill';b.textContent=lab;b.setAttribute('aria-pressed','false');
  b.onclick=()=>{g.set(val);onpick()};box.appendChild(b);g.btns.push([b,val])});
 g.set=v=>{g.value=String(v);g.btns.forEach(([b,val])=>{const on=String(val)===g.value;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)})};return g}
const selL=pillGroup('attL',[...Array(L)].map((_,l)=>[String(l+1),l]),()=>drawAtt());
const selH=pillGroup('attH',[...[...Array(Hn)].map((_,h)=>[String(h+1),h]),['avg','avg']],()=>drawAtt());
// open on the sharpest head: highest mean row-max attention over the reply
let best=[0,0,-1];for(let l=0;l<L;l++)for(let h=0;h<Hn;h++){const M=A.attn[l][h];let s=0;for(let p=4;p<M.length;p++)s+=Math.max(...M[p]);if(s>best[2])best=[l,h,s]}
selL.set(best[0]);selH.set(best[1]);
function hex(c){c=c.trim().replace('#','');return [0,2,4].map(i=>parseInt(c.slice(i,i+2),16))}
function lerpRamp(v){if(v<0.02)return null;const cs=getComputedStyle(document.documentElement);const a=hex(cs.getPropertyValue('--surface2')),b=hex(cs.getPropertyValue('--s6'));
 const t=0.12+0.88*Math.min(1,v/0.6)**0.6;return 'rgb('+a.map((x,i)=>Math.round(x+(b[i]-x)*t)).join(',')+')'}
let cell=18,labL=70,labT=70;
function mat(){const l=+selL.value;if(selH.value!=='avg')return A.attn[l][+selH.value];const n=A.attn[l][0].length;return A.attn[l][0].map((row,p)=>row.map((_,j)=>A.attn[l].reduce((s,hm)=>s+hm[p][j],0)/Hn))}
// room for the heatmap: the wrapper's width and, inside the panel, the layer's height minus the widget's other parts
function room(){const avail=cv.parentElement.clientWidth||600;const layer=cv.closest('.vlayer');if(!layer)return [avail,Infinity];
 const cs=getComputedStyle(layer);let used=0;for(const el of cv.closest('.widget').children){if(el.contains(cv))continue;const c=getComputedStyle(el);used+=el.offsetHeight+parseFloat(c.marginTop)+parseFloat(c.marginBottom)}
 return [avail,layer.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-used-12]}
function drawAtt(){const M=mat(),n=M.length,dpr=devicePixelRatio||1,cs=getComputedStyle(document.documentElement),mono=cs.getPropertyValue('--mono');
 const [aw,ah]=room(),g0=cv.getContext('2d'),labs=toks.map(t=>t.replace(/ /g,'␣'));
 // the largest cell that fits; labels shrink with it, and column labels go when the cells get too narrow for them
 let f=11,colLab=true;
 for(cell=18;cell>4;cell--){f=Math.max(7,Math.min(11,Math.round(cell*.9)));g0.font=f+'px '+mono;colLab=cell>=f+2;
  const lw=Math.ceil(Math.max(...labs.map(t=>g0.measureText(t).width)))+8;labL=lw;labT=colLab?lw:6;
  if(labL+cell*n+8<=aw&&labT+cell*n+8<=ah)break}
 const W=labL+cell*n+8,H=labT+cell*n+8;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
 const g=cv.getContext('2d');g.scale(dpr,dpr);
 g.fillStyle=cs.getPropertyValue('--page');g.fillRect(0,0,W,H);g.font=f+'px '+mono;g.fillStyle=cs.getPropertyValue('--ink2');
 for(let p=0;p<n;p++){g.textAlign='right';g.textBaseline='middle';g.fillText(labs[p],labL-6,labT+cell*p+cell*.55);
  if(colLab){g.save();g.translate(labL+cell*p+cell*.5,labT-6);g.rotate(-Math.PI/2);g.textAlign='left';g.fillText(labs[p],0,0);g.restore();}}
 const faint=cs.getPropertyValue('--surface2'),gap=cell>=8?1:.5;for(let p=0;p<n;p++)for(let j=0;j<=p;j++){g.fillStyle=lerpRamp(M[p][j])||faint;g.fillRect(labL+cell*j+gap,labT+cell*p+gap,cell-2*gap,cell-2*gap)}}
const attTip=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left-labL,y=e.clientY-r.top-labT;const j=Math.floor(x/cell),p=Math.floor(y/cell);const M=mat();
 if(p>=0&&p<M.length&&j>=0&&j<=p){showTip(e,[['b',(M[p][j]*100).toFixed(1)+'%'],['s','"'+toks[p]+'" attends to "'+toks[j]+'"'],['s','layer '+(+selL.value+1)+', head '+(selH.value==='avg'?'average':(+selH.value+1))]])}else hideTip()};
cv.addEventListener('pointermove',attTip);cv.addEventListener('pointerdown',attTip);
cv.addEventListener('pointerleave',hideTip);drawAtt();
let aw=0,ah=0;const ro=()=>{const [w,h]=room();if(w&&(w!==aw||h!==ah)){aw=w;ah=h;drawAtt()}};new ResizeObserver(ro).observe(cv.parentElement);const lay=cv.closest('.vlayer');if(lay)new ResizeObserver(ro).observe(lay);
}
