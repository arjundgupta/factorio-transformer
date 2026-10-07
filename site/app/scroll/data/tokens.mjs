// Tokens scene: the real BPE merges that turn " BELT" into token 190, the real tokenization of a reply, and the
// Factorio signals five tokens travel on (site/assets/app/data.json, the same vocabulary the circuit uses).
const name = (s) => s.replace(/-/g, ' ');

export default function (M, ctx) {
  const W = ctx.widgets, T = W.tokens, rank = new Map(W.merges.map((m, i) => [m[0] + ',' + m[1], i]));
  const V = new Map(T.slice(0, 42).map((c, i) => [c, i]));
  const bpe = (chunk, log) => {
    let ids = [...chunk].map((c) => V.get(c));
    for (;;) {
      let best = null;
      for (let i = 0; i < ids.length - 1; i++) { const r = rank.get(ids[i] + ',' + ids[i + 1]); if (r !== undefined && (!best || r < best[0])) best = [r, i]; }
      if (!best) return ids;
      const [r, i] = best; ids = [...ids.slice(0, i), 42 + r, ...ids.slice(i + 2)];
      if (log) log.push({ rank: r + 1, id: 42 + r, at: i, seq: ids.map((x) => [T[x], x]) });
    }
  };
  const sig = (id) => ({ sig: name(W.signals[id]), type: W.sigtypes[id] });
  const log = [], word = ' BELT', bid = bpe(word, log)[0];
  const text = 'WHY DID THE BELT STOP? IT WAS TIRED!', toks = [];
  for (const c of text.match(/ ?[A-Z0-9]+| ?[.?!]+| +/g)) for (const id of bpe(c)) toks.push([T[id], id]);
  const five = [' THE', ' BELT', ' LAMP', ' IRON', 'WHY'].map((t) => { const id = T.indexOf(t); return { t, id, ...sig(id) }; });
  return {
    tokens: {
      chars: [...word].map((c) => [c, V.get(c)]), merges: log, id: bid, ...sig(bid),
      sentence: text, toks, five,
    },
  };
}
