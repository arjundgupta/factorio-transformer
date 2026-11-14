// The detokenizer scene: the step of v3's reply where it commits " BELT" (token 190), with the real letter codes,
// length, CUR before and after, and what the screen holds before it. From the bit-exact engine.
import { run } from '../../../machine/engine.mjs';

export function detokScene(M, prompt, want = 190) {
  let before = null;
  for (const s of run(M, prompt, { trace: false })) {
    if (s.phase === 'reply' && s.next === want) {
      const tok = M.tokens[want], len = tok.length, cur = s.cur - len;
      const screen = s.text.slice(1, 1 + cur);              // the screen: everything after the opening "<"
      return {
        prompt, id: want, tok, len, cur, next: cur + len, lmax: M.lmax, screen: M.screen,
        letters: [...tok], codes: [...tok].map((ch) => M.chars.indexOf(ch) + 1), text: screen,
      };
    }
    before = s;
  }
  throw new Error(`token ${want} not in the reply to ${prompt}`);
}

export default function (M, ctx) {
  const d = detokScene(M, ctx.prompt, 190);
  if (d.text.length !== d.cur) throw new Error('screen text and CUR disagree');
  d.signal = ctx.widgets.signals[d.id].replace(/-/g, ' ');   // the signal the token travels on
  return { detok: d };
}
