// node site/scenes_export.mjs -> site/assets/app/scenes.json: the real numbers every scroll scene draws.
// Each file in app/scroll/data/ exports default (M, ctx) => { key: data } and is run here for the default prompt;
// scenes that follow the reader's own prompt recompute in the browser with the same functions.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeModel } from './machine/engine.mjs';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const mdir = path.join(ROOT, 'assets', 'machine');
const b = fs.readFileSync(path.join(mdir, 'weights.bin'));
const M = makeModel(JSON.parse(fs.readFileSync(path.join(mdir, 'weights.json'))), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const ctx = {
  fs, path, ROOT, prompt: 'TELL ME A JOKE',
  facts: JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'facts.json'))),
  widgets: JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'app', 'data.json'))),
  meta: JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'app', 'meta.json'))),   // shots, world rects (build_site.py)
};
const out = {};
const dir = path.join(ROOT, 'app', 'scroll', 'data');
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort()) {
  const mod = await import(pathToFileURL(path.join(dir, f)));
  if (typeof mod.default !== 'function') continue;
  const t = Date.now(); Object.assign(out, await mod.default(M, ctx));
  console.log(`${f}: ${Date.now() - t} ms`);
}
fs.writeFileSync(path.join(ROOT, 'assets', 'app', 'scenes.json'), JSON.stringify(out));
console.log('scenes.json', fs.statSync(path.join(ROOT, 'assets', 'app', 'scenes.json')).size, 'bytes');
