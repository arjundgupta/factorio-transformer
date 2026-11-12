// Build the hand-drawn figures: scenes/*.mjs -> one SVG per panel in site/assets/drawings/
// (fonts embedded, so the same file works in the Markdown post and on the page) and one
// .excalidraw file per scene in site/drawings/excalidraw/ (open at excalidraw.com).
//
//   cd site/drawings && npm install && npm run build
import fs from 'node:fs';
import path from 'node:path';
import { renderSVG, embeddedFontCSS } from './excali.mjs';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.resolve(ROOT, '../assets/drawings');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data.json'), 'utf8'));
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.join(ROOT, 'excalidraw'), { recursive: true });

const only = process.argv[2];
const box = (el) => {
  if (el.points) {
    const xs = el.points.map((p) => el.x + p[0]), ys = el.points.map((p) => el.y + p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  return [el.x, el.y, el.x + el.width, el.y + el.height];
};
const made = [];
for (const file of fs.readdirSync(path.join(ROOT, 'scenes')).filter((f) => f.endsWith('.mjs') && !f.startsWith('_')).sort()) {
  if (only && !file.includes(only)) continue;
  const scene = (await import(path.join(ROOT, 'scenes', file))).default(data).compact();
  fs.writeFileSync(path.join(ROOT, 'excalidraw', `${scene.name}.excalidraw`), JSON.stringify(scene.toExcalidraw(), null, 1));
  for (const [id, [x, y, w, h]] of Object.entries(scene.panels)) {
    const mine = scene.elements.filter((el) => { const [a, b, c, d] = box(el); const cx = (a + c) / 2, cy = (b + d) / 2; return cx >= x && cx <= x + w && cy >= y && cy <= y + h; });
    const { svg } = renderSVG({ elements: mine, panels: {}, panelInfo: {} }, 8);
    const css = embeddedFontCSS(mine.filter((e) => e.type === 'text').map((e) => ({ str: e.text, fam: e.fontFamily })));
    const info = scene.panelInfo[id];
    const title = `${info.title.replace(/^\d+\.\s*/, '')}${info.question ? `: ${info.question}` : ''}`.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const out = svg.replace(/^<svg ([^>]*)>/, `<svg $1 role="img" aria-label="${title.replace(/"/g, '&quot;')}"><title>${title}</title><style>${css}</style>`);
    const name = `${scene.name}-${id}.svg`;
    fs.writeFileSync(path.join(OUT, name), out);
    made.push(`${name} ${(out.length / 1024).toFixed(0)} KB`);
  }
}
console.log(made.join('\n'));
