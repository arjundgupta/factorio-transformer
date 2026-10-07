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
 const n=raw.length;tokstat.textContent=n?`${n} letters → ${ids.length} tokens (${(n/Math.max(ids.length,1)).toFixed(2)} letters per token): v3 needs ${ids.length} steps instead of ${n}.`:'';}
if(tokin){tokin.addEventListener('input',runTok);runTok();}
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
let cell=18,lab=70;
function mat(){const l=+selL.value;if(selH.value!=='avg')return A.attn[l][+selH.value];const n=A.attn[l][0].length;return A.attn[l][0].map((row,p)=>row.map((_,j)=>A.attn[l].reduce((s,hm)=>s+hm[p][j],0)/Hn))}
function drawAtt(){const M=mat(),n=M.length,dpr=devicePixelRatio||1;const avail=cv.parentElement.clientWidth||600;cell=Math.max(9,Math.min(18,Math.floor((avail-lab-8)/n)));const W=lab+cell*n+8,H=lab+cell*n+8;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
 const g=cv.getContext('2d');g.scale(dpr,dpr);const cs=getComputedStyle(document.documentElement);
 g.fillStyle=cs.getPropertyValue('--page');g.fillRect(0,0,W,H);g.font='11px '+cs.getPropertyValue('--mono');g.fillStyle=cs.getPropertyValue('--ink2');
 for(let p=0;p<n;p++){const t=toks[p].replace(/ /g,'␣');g.textAlign='right';g.fillText(t,lab-6,lab+cell*p+cell*0.7);
  g.save();g.translate(lab+cell*p+cell*0.65,lab-6);g.rotate(-Math.PI/2);g.textAlign='left';g.fillText(t,0,0);g.restore();}
 const faint=cs.getPropertyValue('--surface2');for(let p=0;p<n;p++)for(let j=0;j<=p;j++){g.fillStyle=lerpRamp(M[p][j])||faint;g.fillRect(lab+cell*j+1,lab+cell*p+1,cell-2,cell-2)}}
const attTip=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left-lab,y=e.clientY-r.top-lab;const j=Math.floor(x/cell),p=Math.floor(y/cell);const M=mat();
 if(p>=0&&p<M.length&&j>=0&&j<=p){showTip(e,[['b',(M[p][j]*100).toFixed(1)+'%'],['s','"'+toks[p]+'" attends to "'+toks[j]+'"'],['s','layer '+(+selL.value+1)+', head '+(selH.value==='avg'?'average':(+selH.value+1))]])}else hideTip()};
cv.addEventListener('pointermove',attTip);cv.addEventListener('pointerdown',attTip);
cv.addEventListener('pointerleave',hideTip);drawAtt();
let aw=0;new ResizeObserver(()=>{const w=cv.parentElement.clientWidth;if(w&&w!==aw){aw=w;drawAtt()}}).observe(cv.parentElement);
}
