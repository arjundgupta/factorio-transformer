// The trainer scene's numbers: one real training step of the in-game trainer's integer reference
// (fgpt/trainsim.py, which the game matches weight for weight), taken at step 4,000 of a run from the same
// initial weights, on the word that step trains (SEQS[4000 % 40]).
import { execFileSync } from 'node:child_process';

const PY = String.raw`
import json, sys
import numpy as np
sys.path.insert(0, '.')
from fgpt import trainsim as t
STEP = 4000
P = t.init(0)
for i in range(STEP):
    _, _, g = t.step(P, t.SEQS[i % len(t.SEQS)]); t.update(P, g)
acc, _ = t.evaluate(P)
seq = t.SEQS[STEP % len(t.SEQS)]
# the forward pass again, keeping what the scene shows (same ops as trainsim.step)
onehot = np.zeros((t.T, t.VT + t.T), np.int64)
for p in range(t.T):
    onehot[p, seq[p]] = 1; onehot[p, t.VT + p] = 1
F = {k: t.fx.shr(v, t.FS) for k, v in P.items() if k != 'E'}
x = t.mv(t.fx.shr(P.E, t.ES), onehot, 0)
q, k, v = t.mv(F['Wq'], x, 10), t.mv(F['Wk'], x, 10), t.mv(F['Wv'], x, 10)
valid = np.tril(np.ones((t.T, t.T), bool))
A = t.softmax_rows(t.W32(t.fx.shr(t.W32(q @ k.T), 10)), valid)
o = t.W32(t.fx.shr(t.W32(A @ v), 10))
x1 = t.W32(x + t.mv(F['Wo'], o, 10))
h = np.maximum(t.mv(F['W1'], x1, 10), 0)
x2 = t.W32(x1 + t.mv(F['W2'], h, 10))
probs = t.softmax_rows(t.mv(F['Wh'], x2, 10), np.ones((t.T, t.VT), bool))
tgt = np.array(seq[1:t.T + 1])
Y = np.zeros((t.T, t.VT), np.int64); Y[np.arange(t.T), tgt] = 1024
dl = t.W32(probs - Y)
pred, _, g = t.step(P, seq)                       # the real step: predictions and every gradient
assert (g['Wh'] == t.outer(dl, x2)).all()
before = {k: v.copy() for k, v in P.items()}
t.update(P, g)
out = {
  'step': STEP, 'acc': acc, 'word': t.WORDS[STEP % len(t.SEQS)], 'chars': t.CHARS, 'T': t.T,
  'seq': [int(c) for c in seq], 'pred': [int(c) for c in pred], 'probs': probs.tolist(), 'dl': dl.tolist(),
  'x2': x2.tolist(), 'gWh': g['Wh'].tolist(),
  'shapes': {k: list(v.shape) for k, v in before.items()},
  'W': {k: v.ravel().tolist() for k, v in before.items()},
  'Wh_after': P.Wh.tolist(),
  'LR': t.LR, 'div': 2 ** (4 + t.LR), 'div_emb': 2 ** (t.LR - 4), 'ticks': 63, 'MS': t.MS,
}
print(json.dumps(out))
`;

export default function (M, ctx) {
  const { path, ROOT } = ctx, repo = path.join(ROOT, '..');
  const out = JSON.parse(execFileSync(path.join(repo, '.venv', 'bin', 'python'), ['-c', PY], { cwd: repo, maxBuffer: 64 << 20 }).toString());
  const n = Object.values(out.shapes).reduce((s, [a, b]) => s + a * b, 0);
  if (n !== 3040) throw new Error(`trainer: ${n} weights, expected 3,040`);
  return { trainer: out };
}
