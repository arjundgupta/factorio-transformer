// The proof scene's numbers, read from the verification records:
//   train/out/v3t/train.log       "intsim vs QAT argmax agreement 1962/1962" (train.py: every position of val[:40])
//   commit 6004586                 "Bench: 10/10 prompts bit-exact. Blueprints verified by paste."
//   blueprints/factoriogpt_v3t.txt the exported blueprint (its size)
//   fgpt/intsim.py                 the integer reference (real lines, with line numbers)
// and one prompt that was run in the game: the reference's reply (bit-exact engine) and what the game's screen showed,
// read off the last frame of the in-game recording assets/video/chat_v3_realtime.mp4.
//   data/bench.json                the bench run's ten prompts and what the game's screen showed (harness/test_gpt.py)
//   data/qat_check.json            the 40 validation chats: the QAT model's and the reference's pick at every position
//   assets/machine/layout.*        the build: how many combinators of each kind each mirrored line stands for
import { execFileSync } from 'node:child_process';
import { generate } from '../../../machine/engine.mjs';

// the training check, recomputed: train.py's own agreement loop (QAT model in float64, intsim on the exported integers)
const CHECK = String.raw`
import ast, json, pickle, random, re, sys
from pathlib import Path
sys.path.insert(0, '.'); sys.path.insert(0, 'train')
import torch
from fgpt import intsim, spec
from model import GPT
import train as TR
out = Path('train/out/v3t'); cfg = spec.Config.load(out / 'config.json'); P = pickle.load(open(out / 'int_params.pkl', 'rb'))
seqs = TR.load_sequences(cfg.T, spec.tokenizer(cfg)); random.Random(0).shuffle(seqs); val = seqs[:max(200, len(seqs) // 50)]
m = GPT(cfg).double(); m.load_state_dict({k: v.double() for k, v in torch.load(out / 'model.pt', map_location='cpu').items()})
m.shifts = ast.literal_eval(re.search(r'^shifts (\{.*\})$', (out / 'train.log').read_text(), re.M).group(1)); m.eval()
chats = []
for s in val[:40]:
    with torch.no_grad(): ql = m(torch.tensor([s[:-1]]), qat=True)[0].argmax(-1).tolist()
    st = intsim.new_state(cfg); il = [int(intsim.argmax(intsim.step(P, cfg, st, t, p), tok=bool(cfg.tok))) for p, t in enumerate(s[:-1])]
    chats.append({'x': [int(t) for t in s[:-1]], 'qat': ql, 'ref': il})
agree = sum(a == b for c in chats for a, b in zip(c['qat'], c['ref'])); total = sum(len(c['x']) for c in chats)
print(json.dumps({'source': 'train/out/v3t: model.pt run as train.py does (float64 QAT forward) and fgpt/intsim.py on int_params.pkl, at every position of the first 40 validation chats (data/proof.mjs makes this file when it is missing)', 'agree': [agree, total], 'chats': chats}, separators=(',', ':')))
`;

// intsim line -> the combinator it mirrors (setting, kind)
const PAIRS = [
  ['raw = fx.wrap((W * x[None, :]).sum(axis=1))', 'each[x] × each[W] → N', 'arithmetic, one per output'],
  ['return fx.shr(raw.astype(np.int64), s)', 'each >> s → each', 'arithmetic'],
  ['mx = int(s.max())', 'select max', 'selector'],
  ['e = EXP(shifted)', 'each > threshold → Δ', '47 deciders'],
  ['oh = fx.div(o, np.int64(Z))', 'each / Z → each', 'arithmetic, truncates'],
  ['hdn = np.where(hdn > 0, hdn, 0)', 'each > 0 → each', 'decider'],
];

export default function (M, ctx) {
  const { fs, path, ROOT } = ctx, repo = path.join(ROOT, '..');
  const log = fs.readFileSync(path.join(repo, 'train', 'out', 'v3t', 'train.log'), 'utf8');
  const ag = log.match(/agreement (\d+)\/(\d+)/);
  if (!ag) throw new Error('proof: no agreement line in train/out/v3t/train.log');
  let bench = null;
  try {
    const msg = execFileSync('git', ['-C', repo, 'show', '-s', '--format=%B', '6004586'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const b = msg.match(/Bench: (\d+)\/(\d+) prompts/); if (b) bench = [+b[1], +b[2]];
  } catch { /* history not available */ }
  if (!bench) throw new Error('proof: bench result not found in commit 6004586');
  // The blueprint is gitignored (too big); in a clone without it, keep the size from the last published build.
  const bpFile = path.join(repo, 'blueprints', 'factoriogpt_v3t.txt');
  let bpMB;
  if (fs.existsSync(bpFile)) bpMB = Math.round(fs.statSync(bpFile).size / 1e5) / 10;
  else {
    const prev = path.join(ROOT, 'assets', 'app', 'scenes.json');
    bpMB = fs.existsSync(prev) ? JSON.parse(fs.readFileSync(prev, 'utf8')).proof?.bpMB : undefined;
    if (bpMB == null) throw new Error('proof: blueprints/factoriogpt_v3t.txt missing and no previous scenes.json');
  }
  const prompt = 'DO YOU LIKE IRON?', text = generate(M, prompt);   // "<PROMPT>REPLY<"
  const game = 'YES! IRON PLATES ARE MY FAVORITE THING.';           // the in-game screen (recording above)
  const reply = text.slice(prompt.length + 2).replace(/<$/, '');
  const src = fs.readFileSync(path.join(repo, 'fgpt', 'intsim.py'), 'utf8').split('\n');
  const pairs = PAIRS.map(([needle, setting, kind]) => {
    const i = src.findIndex((l) => l.includes(needle));
    if (i < 0) throw new Error('proof: line not found in intsim.py: ' + needle);
    const code = src[i].trim();   // shown up to the end of what the combinator does
    return { line: i + 1, code, show: needle + (code.length > needle.length ? ' …' : ''), setting, kind };
  });
  // the training check, chat by chat (slow to recompute: about a minute and a half, so it is kept in data/)
  const ckFile = path.join(ROOT, 'data', 'qat_check.json');
  if (!fs.existsSync(ckFile)) fs.writeFileSync(ckFile, execFileSync(path.join(repo, '.venv', 'bin', 'python'), ['-c', CHECK], { cwd: repo, maxBuffer: 64 << 20 }));
  const ck = JSON.parse(fs.readFileSync(ckFile, 'utf8'));
  if (ck.agree[0] !== +ag[1] || ck.agree[1] !== +ag[2] || ck.chats.length !== 40) throw new Error(`proof: the 40-chat check (${ck.agree}) disagrees with train.log (${ag[1]}/${ag[2]})`);
  // the bench run: ten prompts; the 8.5M ones are checked again here against the engine
  const bj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'bench.json'), 'utf8')).runs;
  if (bj.length !== bench[1]) throw new Error('proof: data/bench.json does not hold the bench run\'s prompts');
  for (const r of bj) if (r.model === 'v3t' && generate(M, r.prompt) !== r.screen) throw new Error('proof: bench reply differs from the engine: ' + r.prompt);
  // how many combinators each mirrored line stands for, counted in the build's layout
  const lay = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'machine', 'layout.json'), 'utf8')), lb = fs.readFileSync(path.join(ROOT, 'assets', 'machine', 'layout.bin'));
  const dv = new DataView(lb.buffer, lb.byteOffset, lb.byteLength), byRK = {};
  for (let i = 0, o = 0; i < lay.n; i++, o += 18) { const k = lay.groups[dv.getUint16(o + 10, true)].split('|')[1] + ':' + lay.kinds[dv.getUint8(o + 15)]; byRK[k] = (byRK[k] || 0) + 1; }
  const n = (...ks) => ks.reduce((t, k) => t + (byRK[k] || 0), 0);
  const notes = [
    `arithmetic, one per neuron: ${n('emb:arith', 'q:arith', 'k:arith', 'v:arith', 'wo:arith', 'w1:arith', 'w2:arith', 'head:arith').toLocaleString('en-US')}`,
    'arithmetic, one per output vector',
    `selector, one per head in each layer: ${n('softmax:selector')}`,
    `deciders, 47 per head in each layer: ${n('exp:decider').toLocaleString('en-US')}`,
    'arithmetic, one per head in each layer, truncating',
    `decider, one per layer: ${n('w1.post:decider')}`,
  ];
  pairs.forEach((p, i) => { p.note = notes[i]; });
  const main = ctx.facts?.reports || {};
  return {
    proof: {
      agree: [+ag[1], +ag[2]], chats: 40, bench, bpMB, entities: 100093,
      prompt, reply, game, intsimLines: src.length - (src[src.length - 1] === '' ? 1 : 0), pairs,
      check: ck.chats, show: 12,   // (the chat drawn token by token: "DO YOU DRINK WATER?")
      runs: bj.map((r) => ({ model: r.model === 'v3t' ? '8.5M' : '1M', prompt: r.prompt, reply: r.screen.slice(r.prompt.length + 2).replace(/<$/, '') })),
      params: { v0: main.v0?.params, v1t: main.v1t?.params, v3t: main.v3t?.params },
    },
  };
}
