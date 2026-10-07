import fs from 'node:fs'; import crypto from 'node:crypto';
import { makeModel, run } from './engine.mjs';
const meta = JSON.parse(fs.readFileSync('site/assets/machine/weights.json')); const b = fs.readFileSync('site/assets/machine/weights.bin');
const M = makeModel(meta, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
for (const p of process.argv.slice(2)) { const h = crypto.createHash('sha256'); let n = 0, last;
  for (const s of run(M, p, { trace: false })) { h.update(Buffer.from(s.logits.buffer)); n++; last = s; }
  console.log(p, '|', h.digest('hex').slice(0, 16), '|', n, '|', last.text); }
