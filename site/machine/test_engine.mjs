// node site/machine/test_engine.mjs "PROMPT" ...  -> prints the reply from the JS engine
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { makeModel, generate } from './engine.mjs';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'machine');
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'weights.json')));
const b = fs.readFileSync(path.join(dir, 'weights.bin'));
const M = makeModel(meta, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
for (const p of process.argv.slice(2)) { const t = Date.now(); console.log(JSON.stringify(generate(M, p)), `${Date.now() - t}ms`); }
