// The measured rules: what one tick costs. The parameters by part (site/data/facts.json, from the trained model) at
// the measured 1.5 ns per signal-multiply (the UPS benchmark's largest blocks, 128 and 512-wide neurons whose inputs
// change every tick: 1.46 and 1.52 ns). The norm gains are folded into the next weights at export, so they cost nothing.
export default function (M, ctx) {
  const p = ctx.facts.v3_params_by_part, L = M.layers.length, ns = 1.5;
  const parts = { emb: p['token embedding'] + p['position embedding'], att: p['attention (q,k,v,o)'] / L, mlp: p.MLP / L, head: p['output head'] };
  if (parts.att !== 4 * M.d * M.d || parts.mlp !== 2 * M.d * M.ff || parts.head !== M.V * M.d) throw new Error('rules: the parameter split moved');
  return { rules: { ns, L, parts } };
}
