// Tokenizer deep dive: the joke's chunks, " COMBINATORS" stopping at an 8-letter token, the TELL ME A JOKE
// conversation as the model's sequence, and where positions and tokens sit in the free signal list (fgpt/spec.py).
import { run } from '../../../machine/engine.mjs';

const RE = / ?[A-Z0-9]+| ?[.?!]+| +/g, MAXLEN = 8;

export default function (M, ctx) {
  const W = ctx.widgets, T = W.tokens, rank = new Map(W.merges.map((m, i) => [m[0] + ',' + m[1], i]));
  const V = new Map(T.slice(0, 42).map((c, i) => [c, i]));
  const bpe = (chunk, log) => {
    let ids = [...chunk].map((c) => V.get(c));
    for (;;) {
      let best = null;
      for (let i = 0; i < ids.length - 1; i++) { const r = rank.get(ids[i] + ',' + ids[i + 1]); if (r !== undefined && (!best || r < best[0])) best = [r, i]; }
      if (!best) return ids;
      const [r, i] = best; const l = T[ids[i]], rr = T[ids[i + 1]];
      ids = [...ids.slice(0, i), 42 + r, ...ids.slice(i + 2)];
      log?.push({ rank: r + 1, id: 42 + r, l, r: rr, seq: ids.map((x) => [T[x], x]) });
    }
  };

  // the reply to TELL ME A JOKE, as the model runs it
  const seq = [];
  let text = '';
  for (const s of run(M, ctx.prompt, { trace: false })) { seq.push([T[s.next], s.next, s.phase]); text = s.text; }
  const reply = seq.filter((s) => s[2] === 'reply').map(([t, id]) => [t, id]);
  const sentence = reply.slice(0, -1).map((r) => r[0]).join('');

  // " COMBINATORS": every merge it takes, then the pair that would pass 8 letters
  const word = ' COMBINATORS', log = [], fin = bpe(word, log).map((id) => [T[id], id]);
  const a = fin[fin.length - 2][0], b = fin[fin.length - 1][0];
  if (fin.length !== 2 || (a + b).length <= MAXLEN || T.includes(a + b)) throw new Error('tokdd: the 8-letter example changed');

  // the free signal list: positions FREE[0..255], merged tokens FREE[256..]
  const all = JSON.parse(ctx.fs.readFileSync(ctx.path.join(ctx.ROOT, '..', 'fgpt', 'signals.json')));
  const spec = ctx.fs.readFileSync(ctx.path.join(ctx.ROOT, '..', 'fgpt', 'spec.py'), 'utf8');
  const control = new Set([...spec.slice(spec.indexOf('CONTROL = {'), spec.indexOf('}.items()')).matchAll(/"[A-Z0-9]+": "([a-z0-9-]+)"/g)].map((m) => m[1]));
  const vocab = new Set(W.signals.slice(0, 42));
  const FREE = all.filter(([t, n]) => !(t === 'virtual' && (vocab.has(n) || control.has(n)))).map((s) => s[1]);
  for (let id = 42; id < T.length; id++) if (FREE[256 + id - 42] !== W.signals[id]) throw new Error('tokdd: token signals moved');
  const belt = reply.findIndex((r) => r[0] === ' BELT'), beltPos = seq.findIndex((s) => s[0] === ' BELT');   // input at position beltPos + 1
  // the names the game gives the signals (site/data/signal_names.json, from site/signal_icons.py, which also has their icons)
  const names = JSON.parse(ctx.fs.readFileSync(ctx.path.join(ctx.ROOT, 'data', 'signal_names.json'))), nm = (s) => names[s] || s.replace(/-/g, ' ');
  for (const s of [FREE[beltPos + 1], W.signals[reply[belt][1]]]) if (!ctx.fs.existsSync(ctx.path.join(ctx.ROOT, 'assets', 'app', 'icons', s + '.png'))) throw new Error(`tokdd: no icon for ${s} (add it to site/signal_icons.py)`);
  return {
    tokdd: {
      sentence, chunks: sentence.match(RE),
      word, merges: log.map(({ rank, l, r, id, seq }) => ({ rank, l, r, id, seq })), fin, total: W.merges.length,
      conv: { prompt: ctx.prompt, reply, chars: text.length, median: [90, 51] },
      sig: {
        free: FREE.length, last: 256 + T.length - 42 - 1,
        pos: [[0, FREE[0]], [255, FREE[255]]], tok: [[256, T[42], 42, FREE[256]], [256 + T.length - 43, T[T.length - 1], T.length - 1, FREE[256 + T.length - 43]]],
        ex: { pos: beltPos + 1, posSig: FREE[beltPos + 1], posName: nm(FREE[beltPos + 1]), tok: reply[belt][0], id: reply[belt][1], idx: 256 + reply[belt][1] - 42,
          tokSig: W.signals[reply[belt][1]], tokName: nm(W.signals[reply[belt][1]]) },
      },
    },
  };
}
