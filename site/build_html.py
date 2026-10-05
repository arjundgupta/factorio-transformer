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
  <div class="ctrls"><label>Layer <select id="attL"></select></label><label>Head <select id="attH"></select></label></div>
  <div class="attwrap"><canvas id="attc" role="img" aria-label="Attention heatmap"></canvas></div>
  <div id="attinfo" class="winfo">Each row is a token being processed; each column is an earlier token. Brighter = more attention.</div>
</div>"""

body = body.replace("<!-- widget:tokenizer -->", TOKW).replace("<p><!-- widget:tokenizer --></p>", TOKW)
body = body.replace("<!-- widget:attention -->", ATTW).replace("<p><!-- widget:attention --></p>", ATTW)

toc = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body)
nav = "\n".join(f'<a href="#{i}">{re.sub("<.*?>", "", t)}</a>' for i, t in toc)

data = {
    "tokens": F["tokenizer"]["tokens"], "merges": F["tokenizer"]["merges"],
    "signals": F["tokenizer"]["signals"], "sigtypes": F["tokenizer"]["signal_types"],
    "att": F["attention_example"],
}

CSS = r"""
:root{color-scheme:dark;--page:#0d0d0d;--surface:#1a1a19;--surface2:#232321;--ink:#f0efec;--ink2:#c3c2b7;--muted:#898781;
--grid:#2c2c2a;--base:#383835;--ring:rgba(255,255,255,.10);--accent:#e8a33d;--s1:#3987e5;--s2:#d95926;--s3:#199e70;--s4:#c98500;}
:root[data-theme="light"]{color-scheme:light;--page:#f9f9f7;--surface:#fcfcfb;--surface2:#f0efec;--ink:#0b0b0b;--ink2:#52514e;--muted:#898781;
--grid:#e1e0d9;--base:#c3c2b7;--ring:rgba(11,11,11,.10);--accent:#b86e00;--s1:#2a78d6;--s2:#eb6834;--s3:#1baf7a;--s4:#eda100;}
@media (prefers-color-scheme: light){:root:where(:not([data-theme="dark"])){color-scheme:light;--page:#f9f9f7;--surface:#fcfcfb;--surface2:#f0efec;--ink:#0b0b0b;--ink2:#52514e;
--grid:#e1e0d9;--base:#c3c2b7;--ring:rgba(11,11,11,.10);--accent:#b86e00;--s1:#2a78d6;--s2:#eb6834;--s3:#1baf7a;--s4:#eda100;}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--page);color:var(--ink);font:17px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:var(--accent)}
.top{position:sticky;top:0;z-index:20;background:color-mix(in srgb,var(--page) 88%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--ring)}
.top .in{max-width:1180px;margin:0 auto;display:flex;align-items:center;gap:16px;padding:10px 20px}
.top b{font-size:15px;letter-spacing:.02em}.top .sp{flex:1}
.top button{background:var(--surface2);color:var(--ink2);border:1px solid var(--ring);border-radius:8px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}
.hero{max-width:1180px;margin:0 auto;padding:56px 20px 8px}
.kicker{color:var(--accent);font-weight:600;font-size:14px;letter-spacing:.08em;text-transform:uppercase}
h1{font-size:clamp(32px,5vw,56px);line-height:1.08;margin:.25em 0 .35em;letter-spacing:-.02em}
.lede{font-size:clamp(18px,2.2vw,21px);color:var(--ink2);max-width:820px}
.herovid{margin:28px 0 8px;border-radius:12px;overflow:hidden;border:1px solid var(--ring);background:#000}
.herovid video{display:block;width:100%}
.cap{color:var(--muted);font-size:14px;margin:6px 0 0}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:28px 0 8px}
.tile{background:var(--surface);border:1px solid var(--ring);border-radius:12px;padding:16px}
.tile .v{font-size:28px;font-weight:700;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.tile .l{color:var(--ink2);font-size:13.5px;line-height:1.4;margin-top:2px}
.layout{max-width:1180px;margin:0 auto;display:grid;grid-template-columns:220px minmax(0,1fr);gap:48px;padding:24px 20px 80px}
nav.toc{position:sticky;top:64px;align-self:start;font-size:13.5px;max-height:calc(100vh - 80px);overflow:auto}
nav.toc a{display:block;color:var(--ink2);text-decoration:none;padding:4px 0 4px 10px;border-left:2px solid var(--grid)}
nav.toc a.on{color:var(--ink);border-left-color:var(--accent)}
article{min-width:0;max-width:780px}
article h2{font-size:28px;line-height:1.2;margin:2.2em 0 .6em;padding-top:12px;letter-spacing:-.01em}
article h2:first-child{margin-top:.4em}
article p,article li{color:var(--ink)}
article hr{border:0;border-top:1px solid var(--grid);margin:48px 0}
code{font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--surface2);padding:1px 5px;border-radius:5px}
pre{background:var(--surface);border:1px solid var(--ring);border-radius:10px;padding:14px 16px;overflow:auto}
pre code{background:none;padding:0}
blockquote{margin:1em 0;padding:10px 16px;border-left:3px solid var(--accent);background:var(--surface);border-radius:0 8px 8px 0}
table{border-collapse:collapse;width:100%;font-size:15px;margin:1em 0;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--grid);vertical-align:top}
th{color:var(--ink2);font-weight:600}
details{background:var(--surface);border:1px solid var(--ring);border-radius:10px;padding:2px 16px;margin:1.4em 0}
details[open]{padding-bottom:12px}
summary{cursor:pointer;padding:10px 0;color:var(--ink)}
figure{margin:1.6em 0}
figure.shot img{width:100%;display:block;border-radius:10px;border:1px solid var(--ring)}
figure figcaption{color:var(--muted);font-size:14px;margin-top:6px}
figure.vid video{width:100%;display:block;border-radius:10px;border:1px solid var(--ring);background:#000}
figure.chart svg{width:100%;height:auto;display:block}
.tablebtn{background:none;border:0;color:var(--muted);font:inherit;font-size:13px;cursor:pointer;padding:0;text-decoration:underline}
.ctable{font-size:13.5px}
.fgchart .bg{fill:var(--surface)} .fgchart .t1{fill:var(--ink)} .fgchart .t2{fill:var(--ink2)} .fgchart .mu{fill:var(--muted)}
.fgchart .grid{stroke:var(--grid);stroke-width:1} .fgchart .base{stroke:var(--base);stroke-width:1}
.fgchart .s1{fill:var(--s1);stroke:var(--s1)} .fgchart .s2{fill:var(--s2);stroke:var(--s2)} .fgchart .s3{fill:var(--s3);stroke:var(--s3)} .fgchart .s4{fill:var(--s4);stroke:var(--s4)}
.fgchart .ln{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round} .fgchart .ring{stroke:var(--surface);stroke-width:2}
.fgchart .note{stroke:var(--muted);stroke-width:1;stroke-dasharray:3 3}
.fgchart text{font-family:ui-sans-serif,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.fgchart [data-tip]{cursor:default} .fgchart rect[data-tip]:hover,.fgchart circle[data-tip]:hover{filter:brightness(1.25)}
.fgchart circle[fill="transparent"]:hover{fill:var(--s1)}
#tip{position:fixed;pointer-events:none;z-index:50;background:var(--surface2);color:var(--ink);border:1px solid var(--ring);border-radius:8px;
padding:7px 10px;font-size:13px;line-height:1.35;box-shadow:0 6px 24px rgba(0,0,0,.35);display:none;max-width:280px}
#tip b{font-size:15px;display:block} #tip span{color:var(--ink2)}
.widget{background:var(--surface);border:1px solid var(--ring);border-radius:12px;padding:16px;margin:1.6em 0}
.wh{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;margin-bottom:10px}.wh span{color:var(--muted);font-size:13.5px}
#tokin{width:100%;font:16px ui-monospace,Menlo,monospace;padding:10px 12px;border-radius:8px;border:1px solid var(--ring);background:var(--page);color:var(--ink);text-transform:uppercase}
.chips{display:flex;flex-wrap:wrap;gap:4px;margin:12px 0 6px;font:15px ui-monospace,Menlo,monospace}
.chip{padding:3px 6px;border-radius:6px;white-space:pre;cursor:default;border:1px solid transparent}
.chip.c0{background:color-mix(in srgb,var(--s1) 30%,transparent)} .chip.c1{background:color-mix(in srgb,var(--s3) 30%,transparent)}
.chip.ch{background:var(--surface2);color:var(--ink2)} .chip:hover,.chip.sel{border-color:var(--ink)}
.wstat{font-size:14px;color:var(--ink2)} .winfo{font-size:13.5px;color:var(--muted);margin-top:6px;min-height:1.4em}
.ctrls{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px;font-size:14px;color:var(--ink2)}
.ctrls select{background:var(--page);color:var(--ink);border:1px solid var(--ring);border-radius:6px;padding:3px 6px;font:inherit}
.attwrap{overflow:auto} #attc{display:block;max-width:100%}
footer{max-width:1180px;margin:0 auto;padding:30px 20px 60px;color:var(--muted);font-size:14px;border-top:1px solid var(--grid)}
@media (max-width:900px){.layout{grid-template-columns:1fr}nav.toc{display:none}}
"""

JS = r"""
const D = JSON.parse(document.getElementById('fgdata').textContent);
// ---------- theme
const tbtn=document.getElementById('theme');
tbtn.onclick=()=>{const r=document.documentElement;const cur=r.dataset.theme||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');
 r.dataset.theme=cur==='light'?'dark':'light'; drawAtt();};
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
const selL=document.getElementById('attL'),selH=document.getElementById('attH'),cv=document.getElementById('attc'),ainfo=document.getElementById('attinfo');
for(let l=0;l<L;l++)selL.add(new Option(String(l+1),l));for(let h=0;h<Hn;h++)selH.add(new Option(String(h+1),h));selH.add(new Option('average','avg'));
// open on the sharpest head: highest mean row-max attention over the reply
let best=[0,0,-1];for(let l=0;l<L;l++)for(let h=0;h<Hn;h++){const M=A.attn[l][h];let s=0;for(let p=4;p<M.length;p++)s+=Math.max(...M[p]);if(s>best[2])best=[l,h,s]}
selL.value=best[0];selH.value=best[1];
const RAMP=['#cde2fb','#b7d3f6','#9ec5f4','#86b6ef','#6da7ec','#5598e7','#3987e5','#2a78d6','#256abf','#1c5cab','#184f95','#104281','#0d366b'];
function lerpRamp(v,dark){const r=dark?RAMP.slice().reverse():RAMP;if(v<0.02)return null;const t=Math.min(1,v/0.6)**0.6;return r[Math.min(r.length-1,Math.floor(t*r.length))]}
let cell=18,lab=70;
function mat(){const l=+selL.value;if(selH.value!=='avg')return A.attn[l][+selH.value];const n=A.attn[l][0].length;return A.attn[l][0].map((row,p)=>row.map((_,j)=>A.attn[l].reduce((s,hm)=>s+hm[p][j],0)/Hn))}
function drawAtt(){const M=mat(),n=M.length,dpr=devicePixelRatio||1;const W=lab+cell*n+8,H=lab+cell*n+8;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
 const g=cv.getContext('2d');g.scale(dpr,dpr);const cs=getComputedStyle(document.documentElement);const dark=cs.colorScheme!=='light';
 g.fillStyle=cs.getPropertyValue('--surface');g.fillRect(0,0,W,H);g.font='11px ui-monospace,Menlo,monospace';g.fillStyle=cs.getPropertyValue('--ink2');
 for(let p=0;p<n;p++){const t=toks[p].replace(/ /g,'␣');g.textAlign='right';g.fillText(t,lab-6,lab+cell*p+cell*0.7);
  g.save();g.translate(lab+cell*p+cell*0.65,lab-6);g.rotate(-Math.PI/2);g.textAlign='left';g.fillText(t,0,0);g.restore();}
 const faint=cs.getPropertyValue('--surface2');for(let p=0;p<n;p++)for(let j=0;j<=p;j++){g.fillStyle=lerpRamp(M[p][j],dark)||faint;g.fillRect(lab+cell*j+1,lab+cell*p+1,cell-2,cell-2)}}
cv.addEventListener('pointermove',e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left-lab,y=e.clientY-r.top-lab;const j=Math.floor(x/cell),p=Math.floor(y/cell);const M=mat();
 if(p>=0&&p<M.length&&j>=0&&j<=p){showTip(e,[['b',(M[p][j]*100).toFixed(1)+'%'],['s','"'+toks[p]+'" attends to "'+toks[j]+'"'],['s','layer '+(+selL.value+1)+', head '+(selH.value==='avg'?'average':(+selH.value+1))]])}else hideTip()});
cv.addEventListener('pointerleave',hideTip);selL.onchange=drawAtt;selH.onchange=drawAtt;drawAtt();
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
<div class="top"><div class="in"><b>FactorioGPT</b><span class="sp"></span><button id="theme" type="button">Light / dark</button></div></div>
<header class="hero">
  <div class="kicker">A GPT made of Factorio combinators</div>
  <h1>I built an 8.5-million-parameter GPT out of Factorio combinators</h1>
  <p class="lede">No mods. No Space Age. No scripts doing the math. 100,093 vanilla entities that form a real transformer, with a tokenizer, attention, a KV cache and a screen, and that chat back. A smaller sibling even trains itself inside the game.</p>
  <div class="herovid"><video src="assets/video/chat_v3_joke.mp4" poster="assets/video/chat_v3_joke.jpg" autoplay muted loop playsinline></video></div>
  <p class="cap">v3's screen, answering "TELL ME A JOKE". Time-lapse: 137 seconds of game time in 13 seconds. The prompt is fed in one letter per step; the reply comes out one token (about 3 letters) per step.</p>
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
