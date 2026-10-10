// Embedding scene: token ">" at position 15 (the step where v3 reads ">" after the default prompt, as in the
// attention scene). The real token and position tables, one neuron's column of both, and the 288-vector it makes.
// The neuron is the one with the largest output, passing over any whose output is 288 (it would read as the width).
export default function (M, ctx) {
  const d = M.d, tok = M.BOT, pos = ctx.prompt.length + 1;
  const x0 = []; for (let i = 0; i < d; i++) x0.push((M.E[tok * d + i] + M.P[pos * d + i]) | 0);
  let ni = -1; for (let i = 0; i < d; i++) if (Math.abs(x0[i]) !== d && (ni < 0 || Math.abs(x0[i]) > Math.abs(x0[ni]))) ni = i;
  const colE = [], colP = [];
  for (let t = 0; t < M.V; t++) colE.push(M.E[t * d + ni]);
  for (let p = 0; p < M.T; p++) colP.push(M.P[p * d + ni]);
  return { embed: { tok, tokText: M.tokens[tok], pos, V: M.V, T: M.T, d, i: ni, colE, colP, e: colE[tok], p: colP[pos], x0 } };
}
