// Drives four-player battles in a real browser: npm run build && node tools/modeplay.mjs [pairs|four] [seed] [seconds] [zoom] [map]
// Goes in through the menus, checks the panels and partner orders, and saves pictures to playtest-out/.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [kind = 'pairs', seed = '7', times = '2,150,300', zoom = '0.55', map = ''] = process.argv.slice(2);
mkdirSync('playtest-out', { recursive: true });
const server = await preview({ preview: { port: 0 } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const problems = [];
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', e => problems.push(String(e)));
const check = (what, ok) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) problems.push(what); };
await page.goto(`${server.resolvedUrls.local[0]}?seed=${seed}`);
await page.evaluate(() => plankfire.hold(true));
await page.getByRole('button', { name: 'Single battle' }).click();
await page.getByRole('button', { name: kind === 'pairs' ? '2 against 2' : 'Four-way war' }).click();
if (map) await page.getByRole('button', { name: map }).click();
await page.screenshot({ path: `playtest-out/${kind}-setup.png` });
await page.getByRole('button', { name: 'Start the battle' }).click();
const get = (f, a) => page.evaluate(f, a);
check('four halls stand', await get(() => plankfire.battle.world.state.map.halls.length) === 4);
check('and all have a panel', await page.locator('.hall').count() === 4);
if (kind === 'pairs') {
  await page.getByRole('button', { name: /^Give/ }).click();
  check('timber can be given to a partner', (await get(() => plankfire.battle.world.state.players.slice(0, 2).map(p => p.timber))).join() === '7,17');
}
// From here a computer plays the person's seat too.
await get(z => {
  const b = plankfire.battle, C = b.captains[0].constructor;
  b.captains.push(new C(0, 'steady', 5));
  plankfire.view.zoom = z;
  const mid = (b.world.size - 1) / 2;
  plankfire.view.look.set(mid, mid);
}, Number(zoom));
for (const t of times.split(',').map(Number)) {
  console.log(t, JSON.stringify(await get(t => {
    const b = plankfire.battle, v = plankfire.view, draw = v.draw.bind(v);
    v.draw = () => {};
    while (b.world.state.tick < (t - 3) * 20 && !b.over) b.frame(0.1);
    v.draw = draw;
    const began = performance.now();
    let n = 0;
    while (b.world.state.tick < t * 20 && n++ < 40) b.frame(0.1);
    return { over: b.over, halls: b.world.state.players.map(p => Math.round(p.hall)), msPerFrame: Math.round((performance.now() - began) / Math.max(1, n)) };
  }, t)));
  await page.screenshot({ path: `playtest-out/${kind}-${t}.png` });
}
await get(() => { const w = plankfire.battle.world; w.state.players[1].hall = 0.01; w.hurtHall(1, 1); for (let i = 0; i < 12; i++) plankfire.battle.frame(0.1); });
await page.screenshot({ path: `playtest-out/${kind}-fell.png` });
const after = await get(() => { const s = plankfire.battle.world.state; return { owned: s.tiles.filter(t => t?.owner === 1).length + s.builds.filter(b => b?.owner === 1).length, over: plankfire.battle.over }; });
check('a fallen town leaves nothing standing in its own name', after.owned === 0);
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'all good');
await browser.close();
await server.close();
process.exit(problems.length ? 1 : 0);
