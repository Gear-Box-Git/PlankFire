// Drives the built game in a real browser and saves pictures to playtest-out/.
// npm run build && npm run playtest -- [seed] [company] [seconds to picture, comma separated] [zoom] [rival]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Playwright is needed: npm i -g playwright'); process.exit(1); }

const [seed = '1003', company = 'ironwrights', times = '60,180,330', zoom = '0.62', rival = company === 'tallow' ? 'ironwrights' : 'tallow'] = process.argv.slice(2);
mkdirSync('playtest-out', { recursive: true });
const server = await preview({ preview: { port: 0 } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const problems = [];
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', e => problems.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => window.plankfire);
await page.evaluate(() => plankfire.hold(true));
await page.screenshot({ path: 'playtest-out/title.png' });
await page.evaluate(([seed, company, zoom, rival]) => {
  // Two computers play, but with the full screen shown as a person would see it.
  plankfire.menus.close();
  plankfire.start({ seed, watch: true, seats: [company, rival].map(company => ({ company, level: 'fierce' })) });
  document.querySelector('#ui').prepend(plankfire.battle.hud.root);
  plankfire.view.zoom = zoom;
}, [Number(seed), company, Number(zoom), rival]);
for (const t of times.split(',').map(Number)) {
  const state = await page.evaluate(t => {
    const b = plankfire.battle, draw = plankfire.view.draw.bind(plankfire.view);
    // Skip the drawing until just before the picture.
    plankfire.view.draw = () => {};
    while (b.world.state.tick < (t - 4) * 20 && !b.over) b.frame(0.1);
    plankfire.view.draw = draw;
    const began = performance.now();
    let n = 0;
    while (b.world.state.tick < t * 20 && n < 60) { b.frame(0.1); n++; }
    return { tick: b.world.state.tick, over: b.over, halls: b.world.state.players.map(p => p.hall), msPerFrame: Math.round((performance.now() - began) / n), calls: plankfire.view.gl.info.render.calls };
  }, t);
  await page.screenshot({ path: `playtest-out/battle-${t}.png` });
  console.log(t, JSON.stringify(state));
}
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'no errors');
await browser.close();
await server.close();
process.exit(problems.length ? 1 : 0);
