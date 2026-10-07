// §6 Step 3: attention. Scores against the KV cache (a1), softmax from a decider staircase (a2).
import { Scene, C, at, PW, PH, F, cells, combinator, arrowTo } from './_kit.mjs';
import { chart } from './_kit.mjs';

export default function (data) {
  const m = data.model, E = data.exp.E;
  const s = new Scene('attention');

  // ---------------------------------------------------------------- a1: scores against the cache
  {
    const [x, y] = at(0);
    s.panel('a1', x, y, PW, PH + 40, { title: '1. Scores against the KV cache', question: 'Which earlier tokens matter?' });
    // the query: one vector, sent to every row on a red wire
    cells(s, x + 560, y + 112, ['', '', '', '', '…'], { fill: F.resid, size: 34 });
    s.text(x + 760, y + 104, `q: current token, one head [${m.dh}]\nsame q into every row`, { size: 18, stroke: F.residInk });
    s.line([[x + 560, y + 129], [x + 538, y + 129], [x + 538, y + 420]], { stroke: C.red, strokeWidth: 2.5 });
    // headers
    s.text(x + 60, y + 128, 'KV cache (memory cells)', { size: 20 });
    s.text(x + 130, y + 162, 'key', { size: 18, stroke: C.muted });
    s.text(x + 760, y + 162, 'score', { size: 18, stroke: C.muted });
    s.text(x + 870, y + 162, 'value', { size: 18, stroke: C.muted });
    const cur = 3;
    for (let j = 0; j < 6; j++) {
      const ry = y + 196 + j * 62, live = j <= cur;
      s.text(x + 118, ry + 12, `pos ${j}`, { size: 17, align: 'right', stroke: C.muted });
      cells(s, x + 130, ry, live ? ['', '', ''] : [null, null, null], { fill: F.key, size: 40, dashEmpty: true });
      cells(s, x + 870, ry, live ? ['', '', ''] : [null, null, null], { fill: F.val, size: 40, dashEmpty: true });
      if (live) {
        s.arrow([[x + 266, ry + 20], [x + 548, ry + 20]], { strokeWidth: 1.8, roughness: 0.6 });
        combinator(s, x + 552, ry - 2, 'q · k_{j}', { w: 150, h: 44, size: 18 });
        arrowTo(s, x + 706, ry + 20, x + 752, ry + 20);
        cells(s, x + 760, ry, [`s_{${j}}`], { fill: F.grey, size: 40, textSize: 18 });
      }
    }
    s.text(x + 300, y + 470, 'not written yet: masked out', { size: 20, stroke: C.red });
    s.text(x + 1020, y + 196, 'each row is\nwritten once,\nwhen its token\nis processed', { size: 18, stroke: C.muted });
    s.mathBox(x + 60, y + 580, 1100, 96);
    s.lines(x + 84, y + 594, ['s_{j} = (q · k_{j} + 2^{28}) >> 8', [`one combinator per (position, head): all ${m.T} scores in one tick; one decider masks the rest`, { size: 19, stroke: C.red }]], { size: 22 });
  }

  // ---------------------------------------------------------------- a2: softmax from a staircase
  {
    const [x, y] = at(1);
    s.panel('a2', x, y, PW, PH + 40, { title: '2. Softmax without exp', question: 'How do you get eˣ from deciders?' });
    const K = 24, pts = [];
    for (let k = 0; k < K; k++) pts.push([k, E[k]], [k + 1, E[k]]);
    const { X, Y } = chart(s, x + 110, y + 190, 520, 290, {
      xr: [0, K], yr: [0, 1024], xticks: [0, 8, 16, 24], yticks: [0, 512, 1024],
      xlabel: '(max − s) in steps of 0.125 (8 steps = 1.0)', ylabel: 'e   (1024 = 1.0)', line: pts, lineColor: F.residInk,
    });
    s.arrow([[X(9.5), Y(560)], [X(4.6), Y(E[4]) - 6]], { stroke: C.red, strokeWidth: 2, roughness: 1 });
    s.text(X(9.8), Y(640), `each step is one decider:\nit adds Δ once its threshold\npasses (levels ${E[0]}, ${E[1]}, ${E[2]} …)`, { size: 18, stroke: C.red });
    s.text(x + 110, y + 560, `${data.exp.levels} levels down to max − 8.0 (then e = 0); only the ${data.exp.deciders} that change e need a decider`, { size: 19, stroke: C.muted });
    // then: weight the values, add, divide once
    const rx = x + 770;
    s.text(rx, y + 160, 'then, per position:', { size: 20 });
    cells(s, rx, y + 210, ['e_{0}', 'e_{1}', 'e_{2}', 'e_{3}'], { fill: F.grey, size: 50, textSize: 18 });
    s.text(rx + 222, y + 222, '× v', { size: 22, stroke: C.muted });
    s.fatArrow(rx + 100, y + 272, rx + 100, y + 340, {});
    s.text(rx + 130, y + 290, 'sum on one wire', { size: 18, stroke: C.muted });
    s.mathBox(rx - 20, y + 360, 410, 170);
    s.lines(rx + 4, y + 378, ['Z = Σ_{j} e_{j}', 'out = (Σ_{j} e_{j} · v_{j}) / Z', ['one division, truncating', { size: 19, stroke: C.red }], ['toward 0', { size: 19, stroke: C.red }]], { size: 22 });
  }
  return s;
}
