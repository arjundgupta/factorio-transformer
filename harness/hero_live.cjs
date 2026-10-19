// The opening's picture (site/assets/video/hero_live.jpg): the live view's own first frame, drawn by the page itself
// (app/stage.mjs: the same map tiles, on the same floor), so pressing Enter hands over to the live view with no change
// (app/inline/inline.mjs, flyInto). The view is HERO there: centred on x -510.25, y 965, 110 tiles across.
//   NODE_PATH=<dir with playwright-core> node harness/hero_live.cjs http://127.0.0.1:8790/index.html site/assets/video/hero_live.png
// (served over http; then: sips -s format jpeg -s formatOptions 86 hero_live.png --out hero_live.jpg)
const { chromium } = require('playwright-core');
const [url, out] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  // 960 x 540 at 2 device px per px: the opening's card on a laptop (960 px wide), so the tiles are the level it shows
  const p = await b.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  await p.goto(url); await p.waitForFunction(() => window.__fg?.api);
  const info = await p.evaluate(async () => {
    const a = window.__fg.api, g = a.game, v = [-510.25, 965, 110];
    g.classList.add('full'); Object.assign(g.style, { transition: 'none', clipPath: 'none', opacity: '1', background: '#fff', backdropFilter: 'none', webkitBackdropFilter: 'none' });
    a.setGround(true); a.resize(); a.setView(v);
    await a.prefetch(v, innerWidth, innerHeight, 2); a.redraw();
    return { V3: a.V3, size: a.size() };
  });
  await p.waitForTimeout(2500);
  await p.evaluate(() => window.__fg.api.redraw());
  await p.waitForTimeout(300);
  await p.locator('#game').screenshot({ path: out });
  console.log(JSON.stringify(info));
  await b.close();
})();
