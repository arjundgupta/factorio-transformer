// The proof scene's numbers, read from the verification records:
//   train/out/v3t/train.log       "intsim vs QAT argmax agreement 1962/1962" (train.py: every position of val[:40])
//   commit 6004586                 "Bench: 10/10 prompts bit-exact. Blueprints verified by paste."
//   blueprints/factoriogpt_v3t.txt the exported blueprint (its size)
//   fgpt/intsim.py                 the integer reference (real lines, with line numbers)
// and one prompt that was run in the game: the reference's reply (bit-exact engine) and what the game's screen showed,
// read off the last frame of the in-game recording assets/video/chat_v3_realtime.mp4.
import { execFileSync } from 'node:child_process';
import { generate } from '../../../machine/engine.mjs';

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
  return {
    proof: {
      agree: [+ag[1], +ag[2]], chats: 40, bench, bpMB, entities: 100093,
      prompt, reply, game, intsimLines: src.length - (src[src.length - 1] === '' ? 1 : 0), pairs,
    },
  };
}
