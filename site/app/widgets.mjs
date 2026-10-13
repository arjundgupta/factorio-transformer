// Charts (tooltips, data tables), the tokenizer playground and the attention explorer.
// The tokenizer is an exact port of fgpt/tokenizer.py; data comes from assets/app/data.json (site/build_data.py).
// ---------- tooltip for chart marks
export const tip=document.getElementById('tip');
function showTip(e,html){tip.replaceChildren();for(const [cls,t] of html){const el=document.createElement(cls==='b'?'b':'span');el.textContent=t;tip.appendChild(el);if(cls!=='b')tip.appendChild(document.createElement('br'));}
 tip.style.display='block';const x=Math.min(e.clientX+14,innerWidth-tip.offsetWidth-8),y=Math.max(8,e.clientY-tip.offsetHeight-10);tip.style.left=x+'px';tip.style.top=y+'px';}
export function hideTip(){tip.style.display='none'}
addEventListener('scroll',()=>{if(tip.style.display==='block')hideTip()},{passive:true});
document.querySelectorAll('.fgchart [data-tip]').forEach(el=>{
 const tp=el.getAttribute('data-tip').split('|'), val=tp.pop(), x=tp.pop(), name=tp.join('|');
 const rows=[['b',val],['s',name]]; if(x) rows.push(['s',x]);
 el.setAttribute('tabindex','0');
 el.addEventListener('pointermove',e=>showTip(e,rows)); el.addEventListener('pointerdown',e=>showTip(e,rows)); el.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')hideTip()});
 el.addEventListener('focus',()=>{const r=el.getBoundingClientRect();showTip({clientX:r.right,clientY:r.top},rows)}); el.addEventListener('blur',hideTip);
});
document.addEventListener('pointerdown',e=>{if(!e.target.closest?.('.fgchart [data-tip]'))hideTip()},true);   // (a tap elsewhere puts a tapped point's tip away)
// ---------- the numbers of a chart marked data-table, in a table under it
document.querySelectorAll('figure.chart[data-table]').forEach(fig=>{
 const tbl=document.createElement('table');tbl.className='ctable';const h=tbl.insertRow();['Series','At','Value'].forEach(t=>{const th=document.createElement('th');th.textContent=t;h.appendChild(th)});
 const rows=[...(fig.querySelector('.cw')||fig).querySelectorAll('[data-tip]')].map(el=>{const p=el.getAttribute('data-tip').split('|'),v=p.pop(),at=p.pop();return [p.join('|'),at,v]});
 const one=new Set(rows.map(r=>r[0])).size<2;   // (one series: its name is the chart's, not a column)
 if(one) h.deleteCell(0);
 rows.forEach(x=>{const r=tbl.insertRow();(one?x.slice(1):x).forEach(t=>r.insertCell().textContent=t)});
 const wrap=document.createElement('div');wrap.className='ctable-wrap';wrap.appendChild(tbl);fig.appendChild(wrap);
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
 const n=raw.length;tokstat.textContent=n?`${n} letters → ${ids.length} tokens (${(n/Math.max(ids.length,1)).toFixed(2)} letters per token): as a reply, ${ids.length} steps instead of ${n}.`:'';}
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
// attention as colour: white at none, the page's blue at the most (the weights in the figure above are blue too)
const BLUE=[36,86,164];
function lerpRamp(v){if(v<0.02)return null;const t=0.14+0.86*Math.min(1,v/0.6)**0.6;return 'rgb('+BLUE.map(c=>Math.round(255+(c-255)*t)).join(',')+')'}
let hov=null;   // the cell under the pointer: [row, column]
let foc=null;   // the part named by the words being hovered: 'row', 'column' or 'darker'
const FR=Math.max(0,toks.indexOf('>'));   // the row shown for 'row': the token where the reply starts
const PR=toks.slice(1,FR).join(''),span=(w)=>{const i=PR.indexOf(w);return i<0?[]:[...Array(w.length)].map((_,k)=>1+i+k)},KEYW=new Set([...span('TELL'),...span('JOKE'),FR]);
const inFoc=(p,j,v,M)=>foc==='row'?p===FR:foc==='column'?j===0:foc==='darker'?v>=.5:
 foc==='question'?p<FR&&j===0:foc==='start'?p===FR&&KEYW.has(j):foc==='reply'?p>FR&&v===Math.max(...M[p]):true;
let cell=18,labL=70,labT=70;
function mat(){const l=+selL.value;if(selH.value!=='avg')return A.attn[l][+selH.value];const n=A.attn[l][0].length;return A.attn[l][0].map((row,p)=>row.map((_,j)=>A.attn[l].reduce((s,hm)=>s+hm[p][j],0)/Hn))}
// room for the heatmap: the wrapper's width and, inside the panel, the layer's height minus the widget's other parts
function room(){const avail=cv.parentElement.clientWidth||600;const layer=cv.closest('.vlayer');if(!layer)return [avail,Infinity];
 const cs=getComputedStyle(layer);let used=0;for(const el of cv.closest('.widget').children){if(el.contains(cv))continue;const c=getComputedStyle(el);used+=el.offsetHeight+parseFloat(c.marginTop)+parseFloat(c.marginBottom)}
 return [avail,layer.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-used-12]}
function drawAtt(){const M=mat(),n=M.length,dpr=Math.min((devicePixelRatio||1)*(visualViewport?.scale||1),4),cs=getComputedStyle(document.documentElement),serif=cs.getPropertyValue('--serif');
 const [aw,ah]=room(),g0=cv.getContext('2d'),labs=toks.map(t=>t.replace(/ /g,'␣'));
 // the largest cell that fits; labels shrink with it, and column labels go when the cells get too narrow for them
 let f=13,colLab=true;
 for(cell=20;cell>4;cell--){f=Math.max(7,Math.min(13,Math.round(cell*.68)));g0.font=f+'px '+serif;colLab=cell>=f+2;
  const lw=Math.ceil(Math.max(...labs.map(t=>g0.measureText(t).width)))+10;labL=lw;labT=colLab?lw:6;
  if(labL+cell*n+8<=aw&&labT+cell*n+8<=ah)break}
 const W=labL+cell*n+8,H=labT+cell*n+8;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
 const g=cv.getContext('2d');g.scale(dpr,dpr);
 g.fillStyle='#ffffff';g.fillRect(0,0,W,H);g.font=f+'px '+serif;
 // the tokens down the side and along the top; the pair under the pointer is named in blue
 for(let p=0;p<n;p++){g.fillStyle=hov&&hov[0]===p?'#2456a4':'#4a4a4a';g.textAlign='right';g.textBaseline='middle';g.fillText(labs[p],labL-8,labT+cell*p+cell*.52);
  if(colLab){g.fillStyle=hov&&hov[1]===p?'#2456a4':'#4a4a4a';g.save();g.translate(labL+cell*p+cell*.52,labT-8);g.rotate(-Math.PI/2);g.textAlign='left';g.fillText(labs[p],0,0);g.restore();}}
 // one rounded square per pair a token can look back at: pale where there is next to no attention
 const gap=cell>=8?1:.5,r=Math.min(2,cell*.12),sq=(p,j)=>{g.beginPath();g.roundRect?g.roundRect(labL+cell*j+gap,labT+cell*p+gap,cell-2*gap,cell-2*gap,r):g.rect(labL+cell*j+gap,labT+cell*p+gap,cell-2*gap,cell-2*gap)};
 for(let p=0;p<n;p++)for(let j=0;j<=p;j++){g.globalAlpha=inFoc(p,j,M[p][j],M)?1:.18;g.fillStyle=lerpRamp(M[p][j])||'#f4f4f4';sq(p,j);g.fill()}
 g.globalAlpha=1;
 if(foc==='row'||foc==='column'||foc==='start'){g.strokeStyle='#2456a4';g.lineWidth=2;g.beginPath();foc!=='column'?g.rect(labL+1,labT+cell*FR+1,cell*(FR+1)-2,cell-2):g.rect(labL+1,labT+1,cell-2,cell*n-2);g.stroke()}
 if(hov){sq(hov[0],hov[1]);g.strokeStyle='#141414';g.lineWidth=1.5;g.stroke()}}
const setHov=h=>{if(String(h)!==String(hov)){hov=h;drawAtt()}};
const attTip=e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left-labL,y=e.clientY-r.top-labT;const j=Math.floor(x/cell),p=Math.floor(y/cell);const M=mat();
 if(p>=0&&p<M.length&&j>=0&&j<=p){setHov([p,j]);showTip(e,[['b',(M[p][j]*100).toFixed(1)+'%'],['s','"'+toks[p]+'" attends to "'+toks[j]+'"'],['s','layer '+(+selL.value+1)+', head '+(selH.value==='avg'?'average':(+selH.value+1))]])}else{setHov(null);hideTip()}};
cv.addEventListener('pointermove',attTip);cv.addEventListener('pointerdown',attTip);
cv.addEventListener('pointerleave',()=>{setHov(null);hideTip()});drawAtt();
// the words beside the heatmap: **row**, **column** and **darker** are marked and show their part when hovered
const txt=cv.closest('.row')?.querySelector('.txt');
if(txt)for(const b of txt.querySelectorAll('strong,b')){const k=b.textContent.trim().toLowerCase();if(!['row','column','darker'].includes(k))continue;
 const m=document.createElement('span');m.className='pk';m.dataset.f='att';m.style.setProperty('--h','#2456a4');b.replaceWith(m);m.appendChild(b);
 m.addEventListener('pointerenter',()=>{foc=k;drawAtt()});m.addEventListener('pointerleave',()=>{foc=null;drawAtt()});}
// the three observations: each one's lead words show the cells it describes
const mark=(el,k)=>{const m=document.createElement('span');m.className='pk';m.dataset.f='att';m.style.setProperty('--h','#2456a4');el.replaceWith(m);m.appendChild(el);
 m.addEventListener('pointerenter',()=>{foc=k;drawAtt()});m.addEventListener('pointerleave',()=>{foc=null;drawAtt()})};
if(txt)for(const li of txt.querySelectorAll('li')){const t=li.textContent.trim(),b=li.querySelector('strong,b');
 if(b&&/^at\s*[“"]?>/.test(b.textContent.trim()))mark(b,'start');
 else if(b&&/^in the reply/i.test(b.textContent.trim()))mark(b,'reply');
 else if(/weight on\s*[“"]</.test(t)){const w=document.createTreeWalker(li,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())){const i=n.data.search(/almost all its weight on\s*[“"]<[”"]/);if(i<0)continue;
  const r=document.createRange();const e=n.data.slice(i).match(/almost all its weight on\s*[“"]<[”"]/)[0];r.setStart(n,i);r.setEnd(n,i+e.length);const sp=document.createElement('span');r.surroundContents(sp);mark(sp,'question');break}}}
let attZ=0; visualViewport?.addEventListener('resize',()=>{clearTimeout(attZ);attZ=setTimeout(drawAtt,180)});   // pinch-zoom: redraw sharp
let aw=0,ah=0;const ro=()=>{const [w,h]=room();if(w&&(w!==aw||h!==ah)){aw=w;ah=h;drawAtt()}};new ResizeObserver(ro).observe(cv.parentElement);const lay=cv.closest('.vlayer');if(lay)new ResizeObserver(ro).observe(lay);
}
