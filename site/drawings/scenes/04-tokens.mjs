// §4 Step 1: turning text into tokens. BPE merges on one real word, and the signal the token travels on.
import { Scene, C, at, PW, PH, F, cells, width } from './_kit.mjs';

export default function (data) {
  const b = data.belt, m = data.model;
  const s = new Scene('tokens');
  const show = (t) => t.replace(/ /g, '␣');
  {
    const [x, y] = at(0);
    s.panel('t1', x, y, PW, PH, { title: '1. BPE, one merge at a time', question: 'How does “ BELT” become one token?' });
    // each state of the merge loop, as chips
    let cy = y + 130;
    b.trace.forEach((st, i) => {
      let cx = x + 70;
      st.pieces.forEach((p, j) => {
        const merged = st.rank !== null && j === st.at;
        const w = Math.max(50, width(show(p), 24) + 30);
        s.rect(cx, cy, w, 50, { fill: merged ? F.yellow : '#ffffff', strokeWidth: 1.6, roughness: 0.6 });
        s.text(cx + w / 2, cy + 25, show(p), { size: 24, align: 'center', valign: 'middle', font: 8 });
        cx += w + 8;
      });
      if (st.rank !== null) s.text(x + 420, cy + 10, `merge #${st.rank + 1} → token ${m.chars + st.rank}`, { size: 19, stroke: C.muted });
      else s.text(x + 420, cy + 10, '5 characters to start', { size: 19, stroke: C.muted });
      if (i < b.trace.length - 1) s.arrow([[x + 95, cy + 54], [x + 95, cy + 84]], { strokeWidth: 1.8, roughness: 0.6 });
      cy += 90;
    });
    s.text(x + 70, cy + 4, 'repeat: always apply the earliest-learned merge first', { size: 19, stroke: C.red });
    // the token is a signal
    s.fatArrow(x + 760, y + 515, x + 860, y + 515, { label: 'travels as' });
    s.tag(x + 880, y + 488, `${b.signal} ${b.type}`, { size: 20, fill: F.yellow, round: false });
    s.text(x + 840, y + 556, `token ${b.id} = one Factorio signal`, { size: 19 });
    s.mathBox(x + 760, y + 140, 420, 200);
    s.lines(x + 784, y + 160, [`${m.chars} characters`, `+ ${m.merges} learned merges`, `= ${m.V} tokens (signals)`, [`no token longer than ${m.lmax} letters`, { stroke: C.red, size: 20 }]], { size: 23 });
  }
  return s;
}
