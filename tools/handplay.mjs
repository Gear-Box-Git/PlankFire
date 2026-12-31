// Plays the opening with a real mouse and keyboard, and checks that each action took effect.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
mkdirSync('playtest-out', { recursive: true });
const server = await preview({ preview: { port: 0 } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const problems = [];
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', e => problems.push(String(e)));
const check = (what, ok) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) problems.push(what); };

await page.goto(`${server.resolvedUrls.local[0]}?seed=1003`);
await page.screenshot({ path: 'playtest-out/hand-title.png' });
await page.getByRole('button', { name: 'Single battle' }).click();
await page.screenshot({ path: 'playtest-out/hand-setup.png' });
await page.getByRole('button', { name: 'Start the battle' }).click();
await page.evaluate(() => plankfire.hold(true));
const run = secs => page.evaluate(n => { for (let i = 0; i < n * 10; i++) plankfire.battle.frame(0.1); }, secs);
const get = f => page.evaluate(f);
/** Window position of a cell. */
const spot = cell => page.evaluate(c => { const p = plankfire.view.project(c, 0.1); return [p.u * innerWidth, p.v * innerHeight]; }, cell);
await run(0.2);
await page.screenshot({ path: 'playtest-out/hand-start.png' });

// The first cell of open sky along the island's right-hand shore.
const shore = await get(() => {
  const w = plankfire.battle.world;
  for (let x = 0; x < w.size; x++) {
    const c = w.z(w.state.map.halls[0].cells[2]) * w.size + x;
    if (w.supply[0][c - 1] && w.state.map.ground[c] < 0) return c;
  }
});
await page.keyboard.press('Numpad1');
await page.mouse.move(...await spot(shore));
await run(0.1);
await page.screenshot({ path: 'playtest-out/hand-ghost.png' });
await page.mouse.down(); await page.mouse.up();
check('a click lays a span', await get(() => plankfire.battle.world.state.players[0].stats.laid) === 1);
await run(6);
await page.keyboard.press('1');
await page.mouse.move(...await spot(shore + 2));
await run(0.1);
await page.screenshot({ path: 'playtest-out/hand-gun.png' });
await page.mouse.down(); await page.mouse.up();
check('a click plants a swivel', await get(c => plankfire.battle.world.state.builds[c]?.type, shore + 2) === 'swivel' || await page.evaluate(c => plankfire.battle.world.state.builds[c]?.type === 'swivel', shore + 2));
await run(1);
await page.mouse.click(...await spot(shore + 1), { button: 'right' });
check('right-click puts the tool away', await get(() => plankfire.battle.tool) === null);
await page.keyboard.press('t');
await page.mouse.move(...await spot(shore + 3));
await run(0.1);
await page.mouse.down(); await page.mouse.up();
await run(5);
await page.screenshot({ path: 'playtest-out/hand-fire.png' });
check('the torch lights a plank and it spreads', await get(() => plankfire.battle.world.state.tiles.filter(t => t?.fire >= 0).length) >= 2);
await page.keyboard.press('x');
await page.mouse.move(...await spot(shore));
await run(0.1);
await page.mouse.down(); await page.mouse.up();
check('the axe cuts a plank', await page.evaluate(c => plankfire.battle.world.state.tiles[c] === null, shore));
const before = await get(() => [plankfire.view.look.x, plankfire.view.look.y].join());
await page.keyboard.press('Escape');
await page.mouse.move(700, 200); await page.mouse.down(); await page.mouse.move(500, 260, { steps: 4 }); await page.mouse.up();
check('dragging moves the view', before !== await get(() => [plankfire.view.look.x, plankfire.view.look.y].join()));
await page.keyboard.press('Space');
check('space pauses', await get(() => plankfire.battle.paused));
await page.screenshot({ path: 'playtest-out/hand-pause.png' });
await page.getByRole('button', { name: 'How to play' }).click();
await page.screenshot({ path: 'playtest-out/hand-help.png' });
await page.getByRole('button', { name: 'Back' }).click();
await page.getByRole('button', { name: 'Back to the battle' }).click();
await page.keyboard.press('Space'); await page.keyboard.press('Space');
check('and goes on', !(await get(() => plankfire.battle.paused)));
// Burn the rival hall, to see the ending.
await page.evaluate(() => { plankfire.battle.world.state.players[1].hall = 0.1; plankfire.battle.world.hurtHall(1, 1); });
await run(8);
await page.screenshot({ path: 'playtest-out/hand-fall.png' });
await page.getByRole('heading', { name: 'You win' }).waitFor({ timeout: 8000 });
await page.screenshot({ path: 'playtest-out/hand-end.png' });
check('the end screen appears', true);
await page.keyboard.press('Escape');
check('Esc leaves it for the main menu', await page.getByRole('heading', { name: 'Plankfire' }).isVisible());
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'all good');
await browser.close();
await server.close();
process.exit(problems.length ? 1 : 0);
