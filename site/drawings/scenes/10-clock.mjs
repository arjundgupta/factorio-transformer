// §10 The heartbeat: one step of the clock, with the real KV-write ticks of each layer.
import { Scene, C, at, PW, PH, F } from './_kit.mjs';

export default function (data) {
  const P = data.clock.period, kv = data.clock.t_kv;
  const s = new Scene('clock');
  {
    const [x, y] = at(0);
    s.panel('c1', x, y, PW, PH, { title: `1. One token = ${P} ticks`, question: 'When is each layer’s answer ready?' });
    const x0 = x + 80, x1 = x + 1150, ay = y + 330;
    const X = (t) => x0 + (t / P) * (x1 - x0);
    s.arrow([[x0 - 10, ay], [x1 + 40, ay]], { strokeWidth: 2.4, roughness: 0.6 });
    for (const t of [0, 50, 100, 150, 200, 250]) {
      s.line([[X(t), ay - 6], [X(t), ay + 6]], { strokeWidth: 1.6 });
      s.text(X(t), ay + 16, String(t), { size: 16, align: 'center', stroke: C.muted });
    }
    s.text(x1 + 40, ay + 46, 'PHASE (ticks)', { size: 17, align: 'right', stroke: C.muted });
    // layers settle one after another: KV write ticks
    kv.forEach((t, l) => {
      const up = l % 2 === 0;
      s.line([[X(t), ay], [X(t), ay - (up ? 70 : 120)]], { stroke: F.residInk, strokeWidth: 2 });
      s.ellipse(X(t) - 6, ay - 6, 12, 12, { fill: F.residInk, stroke: F.residInk });
      s.text(X(t), ay - (up ? 100 : 150), `L${l + 1}`, { size: 20, align: 'center', stroke: F.residInk });
    });
    s.text(X(kv[0]) - 30, y + 140, 'each layer writes its K and V the tick they settle:', { size: 19, stroke: F.residInk });
    s.bracket(X(kv[0]), X(kv[1]), ay + 60, '', { h: -10 });
    s.text((X(kv[0]) + X(kv[1])) / 2, ay + 72, `${kv[1] - kv[0]} ticks\nper layer`, { size: 18, align: 'center', stroke: C.red });
    // head + argmax, then the commit pulse
    // after L8's K and V: the rest of L8, the head and argmax (the prediction settles at PRED), then the letters
    const pr = data.clock.pred;
    s.rect(X(kv[7]) + 5, ay - 60, X(pr) - X(kv[7]) - 7, 48, { fill: F.grey, strokeWidth: 1.4, roughness: 0.6 });
    s.text((X(kv[7]) + X(pr)) / 2, ay - 36, 'rest of L8,\nhead, argmax', { size: 13, align: 'center', valign: 'middle' });
    s.rect(X(pr) + 3, ay - 60, X(P - 1) - X(pr) - 10, 48, { fill: F.key, strokeWidth: 1.4, roughness: 0.6 });
    s.text(X(P - 1) - 8, ay - 84, 'letters', { size: 15, align: 'right', stroke: C.muted });
    s.line([[X(P - 1), ay + 4], [X(P - 1), ay - 190]], { stroke: C.red, strokeWidth: 4 });
    s.text(X(P - 1) - 8, ay - 232, `commit at ${P - 1}`, { size: 21, align: 'right', stroke: C.red });
    s.text(x + 700, ay + 90, `commit pulse: latch the next token,\nposition + 1, write the screen`, { size: 20, stroke: C.red });
    s.mathBox(x + 80, y + 480, 600, 120);
    s.lines(x + 104, y + 498, [`PHASE = (tick − start) mod ${P}`, 'everything else runs every tick'], { size: 23 });
  }
  return s;
}
