"""Build site/index.html (interactive page) from site/factoriogpt.md + charts + data.

  .venv/bin/python site/build_html.py
The page is static: open index.html directly or host the site/ folder (index.html + assets/).
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parent
F = json.loads((ROOT / "data" / "facts.json").read_text())

md = (ROOT / "factoriogpt.md").read_text()
md = re.sub(r"^---.*?---\s*", "", md, flags=re.S)          # front matter
md = re.sub(r"^# .*\n", "", md, count=1, flags=re.M)        # title goes in the hero
# hero block (intro video + stat table) is rebuilt in the template: cut everything before "## Contents"
intro, rest = md.split("## Contents", 1)
rest = "## Contents" + rest
rest = re.sub(r"## Contents\n.*?\n---\n", "", rest, count=1, flags=re.S)   # the template has its own nav
rest = rest.replace("<details>", '<details markdown="1">')

body = markdown.markdown(rest, extensions=["tables", "fenced_code", "toc", "md_in_html", "sane_lists"])


def inline_chart(m):
    name = m.group(1)
    svg = (ROOT / "assets" / "charts" / f"{name}.svg").read_text()
    svg = re.sub(r"<style>.*?</style>", "", svg, flags=re.S)
    return (f'<figure class="chart" data-chart="{name}">{svg}'
            f'<figcaption><button class="tablebtn" type="button">Show data</button></figcaption></figure>')


body = re.sub(r'<p><img alt="[^"]*" src="assets/charts/([\w_]+)\.svg" ?/?></p>', inline_chart, body)


def shot(m):
    alt, src = m.group(1), m.group(2)
    return (f'<figure class="shot"><a href="{src}" target="_blank" rel="noopener"><img loading="lazy" alt="{alt}" src="{src}"></a>'
            f"<figcaption>{alt}</figcaption></figure>")


body = re.sub(r'<p><img alt="([^"]*)" src="(assets/shots/[^"]+)" ?/?></p>', shot, body)


def drawing(m):
    alt, src, note = m.group(1), m.group(2), m.group(3)
    return (f'<figure class="drawing"><a href="{src}" target="_blank" rel="noopener"><img loading="lazy" alt="{alt}" src="{src}"></a>'
            f'<figcaption><span class="lbl">On the drawing</span>{note}</figcaption></figure>')


# hand-drawn mechanism figures (site/drawings): image + its "On the drawing" note
body = re.sub(r'<p><img alt="([^"]*)" src="(assets/drawings/[^"]+)" ?/?></p>\s*<p><em>On the drawing: (.*?)</em></p>', drawing, body, flags=re.S)
body = re.sub(r'(?:<p>)?<video ([^>]*)></video>(?:</p>)?\s*<p><em>(.*?)</em></p>',
              lambda m: f'<figure class="vid"><video {m.group(1)}></video><figcaption>{m.group(2)}</figcaption></figure>', body, flags=re.S)

TOKW = """
<div class="widget" id="tokw">
  <div class="wh"><b>Try the tokenizer</b><span>the real 768-token vocabulary, running in your browser</span></div>
  <input id="tokin" value="WHY DID THE BELT STOP? IT WAS TIRED!" maxlength="200" aria-label="Text to tokenize" spellcheck="false">
  <div id="tokout" class="chips" aria-live="polite"></div>
  <div id="tokstat" class="wstat"></div>
  <div id="tokinfo" class="winfo">Hover or tap a token to see the Factorio signal it travels on.</div>
</div>"""

ATTW = """
<div class="widget" id="attw">
  <div class="wh"><b>Attention inside v3</b><span>while answering "TELL ME A JOKE" (bit-exact reference)</span></div>
  <div class="ctrls"><div class="pills" id="attL" role="group" aria-label="Layer"><span class="k">Layer</span></div><div class="pills" id="attH" role="group" aria-label="Head"><span class="k">Head</span></div></div>
  <div class="attwrap"><canvas id="attc" role="img" aria-label="Attention heatmap"></canvas></div>
  <div id="attinfo" class="winfo">Each row is a token being processed; each column is an earlier token. Brighter = more attention.</div>
</div>"""

body = body.replace("<!-- widget:tokenizer -->", TOKW).replace("<p><!-- widget:tokenizer --></p>", TOKW)
body = body.replace("<!-- widget:attention -->", ATTW).replace("<p><!-- widget:attention --></p>", ATTW)

toc = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body)


def navlink(i, t):
    t = re.sub("<.*?>", "", t)
    m = re.match(r"(\d+)\. (.*)", t)
    n, t = (m.group(1).zfill(2), m.group(2)) if m else ("", t)
    return f'<a href="#{i}"><span class="n">{n}</span><span>{t}</span></a>'


nav = "\n".join(navlink(i, t) for i, t in toc)
# "1. Title" -> mono section label + serif title (same text)
body = re.sub(r'<h2 id="([^"]+)">(\d+)\. (.*?)</h2>',
              lambda m: f'<h2 id="{m.group(1)}"><span class="secnum">{m.group(2).zfill(2)} /</span>{m.group(3)}</h2>', body)
# italic serif for quoted prompts (style only, text unchanged)
PROMPTS = ["TELL ME A JOKE", "DO YOU LIKE IRON?", "WHAT IS YOUR NAME?", "WHAT DO YOU THINK OF TRAINS?", "I AM SAD", "HI"]
for q in PROMPTS:
    body = re.sub(r'(?<![\w>])"' + re.escape(q) + '"', f'<span class="prompt">"{q}"</span>', body)

data = {
    "tokens": F["tokenizer"]["tokens"], "merges": F["tokenizer"]["merges"],
    "signals": F["tokenizer"]["signals"], "sigtypes": F["tokenizer"]["signal_types"],
    "att": F["attention_example"],
}

CSS = r"""
:root{color-scheme:light;--page:#f7f4ec;--surface:#fbf9f3;--surface2:#efeadd;--ink:#1a1917;--ink2:#4a4741;--muted:#7d786d;
--grid:#e6e1d4;--base:#bdb6a6;--ring:rgba(26,25,23,.16);--accent:#1a1917;--link:#1a1917;
--s1:#1a1917;--s2:#9b9485;--s3:#2f8a57;--s4:#7a4fb0;--s5:#b26f12;--s6:#2f6fb5;--chip0:#ebe4d1;--chip1:#e2e4dc;
--serif:"Iowan Old Style","Charter","Source Serif 4","Source Serif Pro",Georgia,"Times New Roman",serif;
--mono:"JetBrains Mono","IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,monospace}
:root[data-theme="dark"]{color-scheme:dark;--page:#191815;--surface:#1f1e1a;--surface2:#2a2823;--ink:#ece8de;--ink2:#c4bfb2;--muted:#8f8a7f;
--grid:#2e2c27;--base:#4a4740;--ring:rgba(236,232,222,.16);--accent:#ece8de;--link:#ece8de;
--s1:#ece8de;--s2:#8f8a7f;--s3:#4fb07a;--s4:#a682d6;--s5:#d99a3a;--s6:#5c98d8;--chip0:#35322b;--chip1:#2c302c}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--page);color:var(--ink);font:19px/1.62 var(--serif);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
a{color:var(--link);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;text-decoration-color:var(--base)}
a:hover{text-decoration-color:var(--ink)}
.mono,.kicker{font-family:var(--mono)}
.top{position:sticky;top:0;z-index:20;background:var(--page);border-bottom:1px solid var(--grid)}
.top .in{max-width:1180px;margin:0 auto;display:flex;align-items:center;gap:16px;padding:10px 24px}
.top b{font:500 11.5px var(--mono);letter-spacing:.14em;text-transform:uppercase}.top .sp{flex:1}
.top button,.pill{background:none;color:var(--ink2);border:1px solid var(--ring);border-radius:999px;padding:3px 11px;font:11px var(--mono);letter-spacing:.08em;text-transform:uppercase;cursor:pointer}
.top button:hover,.pill:hover{color:var(--ink);border-color:var(--ink2)}
.hero{max-width:1180px;margin:0 auto;padding:72px 24px 8px}
.kicker{color:var(--muted);font-size:11.5px;letter-spacing:.16em;text-transform:uppercase}
h1{font-family:var(--serif);font-weight:500;font-size:clamp(34px,5vw,58px);line-height:1.06;margin:.3em 0 .4em;letter-spacing:-.015em;max-width:980px}
.lede{font-size:clamp(19px,2.1vw,22px);color:var(--ink2);max-width:760px;line-height:1.55}
.herovid{margin:36px 0 10px;border:1px solid var(--ring);background:#000}
.herovid video{display:block;width:100%}
.cap{color:var(--muted);font-size:15px;line-height:1.5;margin:10px 0 0;max-width:900px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:0;margin:40px 0 8px;border-top:1px solid var(--ink)}
.tile{padding:16px 18px 14px 0;border-bottom:1px solid var(--grid)}
.tile .v{font:500 30px/1.15 var(--serif);letter-spacing:-.01em;font-variant-numeric:tabular-nums lining-nums}
.tile .l{color:var(--muted);font:11.5px/1.5 var(--mono);letter-spacing:.02em;margin-top:6px;padding-right:10px}
.layout{max-width:1180px;margin:0 auto;display:grid;grid-template-columns:230px minmax(0,1fr);gap:64px;padding:32px 24px 96px}
nav.toc{position:sticky;top:64px;align-self:start;max-height:calc(100vh - 80px);overflow:auto;font:12px/1.4 var(--mono);letter-spacing:.01em}
nav.toc a{display:flex;gap:10px;color:var(--muted);text-decoration:none;padding:5px 0 5px 12px;border-left:1px solid var(--grid)}
nav.toc a .n{min-width:1.6em;color:var(--base)}
nav.toc a:hover{color:var(--ink2)}
nav.toc a.on{color:var(--ink);border-left-color:var(--ink)} nav.toc a.on .n{color:var(--ink)}
article{min-width:0;max-width:700px}
article>p:first-child{color:var(--ink2)}
article h2{font:500 32px/1.15 var(--serif);margin:2.4em 0 .7em;padding-top:12px;letter-spacing:-.01em}
article h2 .secnum{display:block;font:11.5px var(--mono);letter-spacing:.16em;color:var(--muted);margin-bottom:12px}
article h2:first-child{margin-top:.4em}
article p,article li{color:var(--ink)}
article strong,article b{font-weight:600}
article li{margin:.25em 0}
article hr{border:0;border-top:1px solid var(--grid);margin:56px 0}
.prompt{font-style:italic;font-family:var(--serif)}
code{font:.78em/1.5 var(--mono);background:var(--surface2);padding:1px 5px;border-radius:2px;overflow-wrap:anywhere}
pre{background:var(--surface);border:1px solid var(--grid);padding:14px 16px;overflow:auto;font-size:15px}
pre code{background:none;padding:0}
blockquote{margin:1.2em 0;padding:2px 0 2px 20px;border-left:1px solid var(--ink);color:var(--ink2);font-style:italic}
table{border-collapse:collapse;width:100%;font-size:16px;margin:1.2em 0;font-variant-numeric:tabular-nums lining-nums;border-top:1px solid var(--ink)}
th,td{text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid var(--grid);vertical-align:top}
th{color:var(--muted);font:500 11px var(--mono);letter-spacing:.1em;text-transform:uppercase}
details{border-top:1px solid var(--ink);border-bottom:1px solid var(--grid);padding:2px 0;margin:1.8em 0;font-size:17px}
details[open]{padding-bottom:14px}
summary{cursor:pointer;padding:12px 0;color:var(--ink);list-style:none;display:flex;gap:10px;align-items:baseline}
summary::-webkit-details-marker{display:none}
summary::before{content:"+";font:13px var(--mono);color:var(--muted);width:1em}
details[open]>summary::before{content:"−"}
summary b{font:500 11.5px var(--mono);letter-spacing:.12em;text-transform:uppercase}
figure{margin:2em 0}
figure.shot img{width:100%;display:block;border:1px solid var(--ring)}
figure figcaption{color:var(--muted);font-size:15px;line-height:1.5;margin-top:10px}
figure.drawing{margin:2.2em 0}
figure.drawing img{width:100%;display:block;border-radius:22px}
figure.drawing figcaption{font-size:15px}
figure.drawing .lbl{display:block;font:500 10.5px var(--mono);letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-bottom:3px}
@media (min-width:1100px){figure.drawing{margin-right:-120px}}
figure.vid video{width:100%;display:block;border:1px solid var(--ring);background:#000}
figure.chart{margin:2.6em 0}
figure.chart svg{width:100%;height:auto;display:block;overflow:visible}
.tablebtn{background:none;border:0;color:var(--muted);font:11px var(--mono);letter-spacing:.1em;text-transform:uppercase;cursor:pointer;padding:0;text-decoration:underline;text-underline-offset:3px}
.tablebtn:hover{color:var(--ink)}
.ctable{font-size:13px} .ctable td{font-family:var(--mono);font-size:12px}
.fgchart .bg{fill:var(--page)} .fgchart .t1{fill:var(--ink)} .fgchart .t2{fill:var(--ink2)} .fgchart .mu{fill:var(--muted)}
.fgchart .grid{stroke:var(--grid);stroke-width:1} .fgchart .base{stroke:var(--base);stroke-width:1}
.fgchart .s1{fill:var(--s1);stroke:var(--s1)} .fgchart .s2{fill:var(--s2);stroke:var(--s2)} .fgchart .s3{fill:var(--s3);stroke:var(--s3)}
.fgchart .s4{fill:var(--s4);stroke:var(--s4)} .fgchart .s5{fill:var(--s5);stroke:var(--s5)} .fgchart .s6{fill:var(--s6);stroke:var(--s6)}
.fgchart .ln{fill:none;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round} .fgchart .ring{stroke:var(--page);stroke-width:1.5}
.fgchart .note{stroke:var(--muted);stroke-width:1;fill:none} .fgchart .notebox{fill:var(--page);stroke:var(--muted);stroke-width:1}
.fgchart text{font-family:var(--mono);font-variant-numeric:tabular-nums;letter-spacing:.02em} .fgchart text.ttl{font-family:var(--serif);letter-spacing:0}
.fgchart [data-tip]{cursor:default} .fgchart rect[data-tip]:hover{opacity:.8}
.fgchart circle[fill="transparent"]:hover{fill:var(--ink)}
#tip{position:fixed;pointer-events:none;z-index:50;background:var(--page);color:var(--ink);border:1px solid var(--ink2);
padding:6px 10px;font:12px/1.45 var(--mono);display:none;max-width:300px}
#tip b{font:500 15px var(--serif);display:block} #tip span{color:var(--ink2)}
.widget{border-top:1px solid var(--ink);border-bottom:1px solid var(--grid);padding:14px 0 16px;margin:2.2em 0}
.wh{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;margin-bottom:12px}
.wh b{font:500 11.5px var(--mono);letter-spacing:.14em;text-transform:uppercase}.wh span{color:var(--muted);font-size:15px;font-style:italic}
#tokin{width:100%;font:15px var(--mono);letter-spacing:.04em;padding:10px 0;border:0;border-bottom:1px solid var(--ink2);background:transparent;color:var(--ink);text-transform:uppercase;outline:none}
#tokin:focus{border-bottom-color:var(--ink)}
.chips{display:flex;flex-wrap:wrap;gap:3px;margin:14px 0 8px;font:14px var(--mono)}
.chip{padding:2px 5px;white-space:pre;cursor:default;border:1px solid transparent;border-radius:2px}
.chip.c0{background:var(--chip0)} .chip.c1{background:var(--chip1)}
.chip.ch{background:transparent;color:var(--ink2);border:1px dashed var(--base)} .chip:hover,.chip.sel{border:1px solid var(--ink)}
.wstat{font:12px/1.5 var(--mono);color:var(--ink2)} .winfo{font-size:15px;color:var(--muted);margin-top:8px;min-height:1.4em}
.ctrls{display:flex;flex-direction:column;gap:8px;margin-bottom:14px}
.pills{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
.pills .k{font:11px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--muted);width:56px}
.pill{padding:2px 10px;letter-spacing:.04em}
.pill.on{background:var(--ink);color:var(--page);border-color:var(--ink)}
.attwrap{overflow:auto} #attc{display:block;max-width:100%}
footer{max-width:1180px;margin:0 auto;padding:28px 24px 64px;color:var(--muted);font:11.5px/1.6 var(--mono);letter-spacing:.02em;border-top:1px solid var(--grid)}
@media (max-width:900px){.layout{grid-template-columns:1fr;gap:0}nav.toc{display:none}body{font-size:18px}}
"""

JS = r"""
const D = JSON.parse(document.getElementById('fgdata').textContent);
// ---------- theme
const tbtn=document.getElementById('theme');
tbtn.onclick=()=>{const r=document.documentElement;const dark=r.dataset.theme==='dark';
 r.dataset.theme=dark?'light':'dark';tbtn.textContent=dark?'Dark':'Paper';drawAtt();};
// ---------- tooltip for chart marks
const tip=document.getElementById('tip');
function showTip(e,html){tip.replaceChildren();for(const [cls,t] of html){const el=document.createElement(cls==='b'?'b':'span');el.textContent=t;tip.appendChild(el);if(cls!=='b')tip.appendChild(document.createElement('br'));}
 tip.style.display='block';const x=Math.min(e.clientX+14,innerWidth-tip.offsetWidth-8),y=Math.max(8,e.clientY-tip.offsetHeight-10);tip.style.left=x+'px';tip.style.top=y+'px';}
function hideTip(){tip.style.display='none'}
document.querySelectorAll('.fgchart [data-tip]').forEach(el=>{
 const [name,x,val]=el.getAttribute('data-tip').split('|');
 const rows=[['b',val],['s',name]]; if(x) rows.push(['s',x]);
 el.setAttribute('tabindex','0');
 el.addEventListener('pointermove',e=>showTip(e,rows)); el.addEventListener('pointerleave',hideTip);
 el.addEventListener('focus',()=>{const r=el.getBoundingClientRect();showTip({clientX:r.right,clientY:r.top},rows)}); el.addEventListener('blur',hideTip);
});
// ---------- table view per chart
document.querySelectorAll('figure.chart').forEach(fig=>{
 const btn=fig.querySelector('.tablebtn'); let tbl=null;
 btn.onclick=()=>{ if(tbl){tbl.remove();tbl=null;btn.textContent='Show data';return;}
  tbl=document.createElement('table');tbl.className='ctable';const h=tbl.insertRow();['Series','At','Value'].forEach(t=>{const th=document.createElement('th');th.textContent=t;h.appendChild(th)});
  fig.querySelectorAll('[data-tip]').forEach(el=>{const p=el.getAttribute('data-tip').split('|');const r=tbl.insertRow();[p[0],p[1],p[2]].forEach(t=>r.insertCell().textContent=t)});
  fig.appendChild(tbl);btn.textContent='Hide data';};
});
// ---------- TOC highlight
const links=[...document.querySelectorAll('nav.toc a')];const heads=links.map(a=>document.getElementById(a.getAttribute('href').slice(1)));
addEventListener('scroll',()=>{let k=0;heads.forEach((h,i)=>{if(h&&h.getBoundingClientRect().top<140)k=i});links.forEach((a,i)=>a.classList.toggle('on',i===k))},{passive:true});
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
tokin.addEventListener('input',runTok);runTok();
// ---------- attention heatmap
const A=D.att, L=A.attn.length, Hn=A.attn[0].length, toks=A.tokens;
const cv=document.getElementById('attc'),ainfo=document.getElementById('attinfo');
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
function drawAtt(){const M=mat(),n=M.length,dpr=devicePixelRatio||1;const W=lab+cell*n+8,H=lab+cell*n+8;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
 const g=cv.getContext('2d');g.scale(dpr,dpr);const cs=getComputedStyle(document.documentElement);
 g.fillStyle=cs.getPropertyValue('--page');g.fillRect(0,0,W,H);g.font='11px '+cs.getPropertyValue('--mono');g.fillStyle=cs.getPropertyValue('--ink2');
 for(let p=0;p<n;p++){const t=toks[p].replace(/ /g,'␣');g.textAlign='right';g.fillText(t,lab-6,lab+cell*p+cell*0.7);
  g.save();g.translate(lab+cell*p+cell*0.65,lab-6);g.rotate(-Math.PI/2);g.textAlign='left';g.fillText(t,0,0);g.restore();}
 const faint=cs.getPropertyValue('--surface2');for(let p=0;p<n;p++)for(let j=0;j<=p;j++){g.fillStyle=lerpRamp(M[p][j])||faint;g.fillRect(lab+cell*j+1,lab+cell*p+1,cell-2,cell-2)}}
cv.addEventListener('pointermove',e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left-lab,y=e.clientY-r.top-lab;const j=Math.floor(x/cell),p=Math.floor(y/cell);const M=mat();
 if(p>=0&&p<M.length&&j>=0&&j<=p){showTip(e,[['b',(M[p][j]*100).toFixed(1)+'%'],['s','"'+toks[p]+'" attends to "'+toks[j]+'"'],['s','layer '+(+selL.value+1)+', head '+(selH.value==='avg'?'average':(+selH.value+1))]])}else hideTip()});
cv.addEventListener('pointerleave',hideTip);drawAtt();
"""

b = F["builds"]
v3 = next(x for x in b if x["name"] == "v3")
tiles = [("8,483,616", "parameters (the previous Factorio record was 6.4M)"),
         ("100,093", "vanilla entities and 205,349 wires"),
         ("768", "BPE tokens: replies ~3× faster than letter by letter"),
         ("287", "game ticks per token (4.8 s at normal speed)"),
         ("0", "mods. Base game only"),
         ("100%", "of tested replies match a bit-exact reference")]
tiles_html = "".join(f'<div class="tile"><div class="v">{v}</div><div class="l">{l}</div></div>' for v, l in tiles)

html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>I built an 8.5M-parameter GPT out of Factorio combinators</title>
<meta name="description" content="A real transformer with attention, a BPE tokenizer and a KV cache, built from 100,093 vanilla Factorio entities and checked bit-for-bit. A smaller sibling trains itself inside the game.">
<meta property="og:title" content="I built an 8.5M-parameter GPT out of Factorio combinators">
<meta property="og:description" content="No mods. 100,093 entities. A real BPE tokenizer. Every reply verified bit for bit.">
<meta property="og:image" content="assets/shots/v3_og.jpg">
<style>{CSS}</style>
</head>
<body>
<div class="top"><div class="in"><b>FactorioGPT</b><span class="sp"></span><button id="theme" type="button">Dark</button></div></div>
<header class="hero">
  <div class="kicker">A GPT made of Factorio combinators</div>
  <h1>I built an 8.5-million-parameter GPT out of Factorio combinators</h1>
  <p class="lede">No mods. No Space Age. No scripts doing the math. 100,093 vanilla entities that form a real transformer, with a tokenizer, attention, a KV cache and a screen, and that chat back. A smaller sibling even trains itself inside the game.</p>
  <div class="herovid"><video src="assets/video/chat_v3_joke.mp4" poster="assets/video/chat_v3_joke.jpg" autoplay muted loop playsinline></video></div>
  <p class="cap">v3's screen, answering <span class="prompt">"TELL ME A JOKE"</span>. Time-lapse: 137 seconds of game time in 13 seconds. The prompt is fed in one letter per step; the reply comes out one token (about 3 letters) per step.</p>
  <div class="tiles">{tiles_html}</div>
</header>
<div class="layout">
<nav class="toc" aria-label="Sections">{nav}</nav>
<article>
<p>This is the whole build, end to end. Each section explains one part of a GPT twice: first how it works in a normal GPT, then how I built it out of combinators. If you train models for a living, open the <b>Deep dive</b> boxes; they have the exact integer math.</p>
{body}
</article>
</div>
<footer>FactorioGPT · Factorio 2.1, base game · All numbers on this page come from the build's logs, measurements and verification runs. Screenshots and videos are captured in-game.</footer>
<div id="tip" role="tooltip"></div>
<script type="application/json" id="fgdata">{json.dumps(data)}</script>
<script>{JS}</script>
</body>
</html>"""
(ROOT / "index.html").write_text(html)
print("wrote", ROOT / "index.html", round(len(html) / 1e6, 2), "MB")
