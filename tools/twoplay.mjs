// Two real game windows play each other over real WebRTC lines, meeting at a relay on this machine.
// Usage: npm run build && node tools/twoplay.mjs [--public]   Pictures go to playtest-out/.
// --public meets over the public relays instead, the way players do. It needs the open internet.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { relay } from './relay.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const open = process.argv.includes('--public');
mkdirSync('playtest-out', { recursive: true });
const site = await preview({ preview: { port: 4188, strictPort: true } });
const meet = open ? null : relay(7788);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const url = `http://localhost:4188/${open ? '' : '?relay=ws://localhost:7788'}`;
const faults = [];
const fail = why => { throw new Error(why); };

async function person(name) {
  const page = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
  page.on('pageerror', e => faults.push(`${name}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/relay|WebSocket/i.test(m.text())) faults.push(`${name}: ${m.text()}`); });
  await page.goto(url);
  await page.getByRole('button', { name: 'Play with others' }).click();
  await page.getByLabel('Your name').fill(name);
  return page;
}
const shot = (page, name) => page.screenshot({ path: `playtest-out/${name}.png` });
const tick = page => page.evaluate(() => plankfire.battle.world.state.tick);

try {
  const a = await person('Moss');
  await shot(a, 'net-door');
  await a.getByRole('button', { name: 'Open a room' }).click();
  const code = (await a.locator('.bigcode').textContent({ timeout: 20000 })).replace(' ', '');
  const b = await person('Wren');
  await b.getByLabel('Room code').fill(code);
  const began = Date.now();
  await b.getByRole('button', { name: 'Join' }).click();
  await b.locator('.seats').waitFor({ timeout: 90000 });
  console.log(`joined room ${code} after ${Date.now() - began} ms`);
  await shot(a, 'net-room-host'); await shot(b, 'net-room-guest');
  await a.getByRole('button', { name: 'Start the battle' }).click();
  await b.locator('.tray').waitFor({ timeout: 20000 });
  // Each plays through the same orders the mouse would give.
  for (let i = 0; i < 6; i++) {
    for (const p of [a, b]) await p.evaluate(() => {
      const g = plankfire.battle, w = g.world, s = w.state;
      for (let slot = 0; slot < 9; slot++) for (let c = 0; c < s.tiles.length; c++) for (let v = 0; v < 8; v++)
        if (s.players[g.me].hand[slot] && w.canLay(g.me, s.players[g.me].hand[slot], v, c)?.length) { g.feed.order({ do: 'lay', slot, piece: s.players[g.me].hand[slot], variant: v, cell: c }); return; }
    });
    await a.waitForTimeout(2500);
  }
  await shot(a, 'net-battle-host'); await shot(b, 'net-battle-guest');
  const laid = await Promise.all([a, b].map(p => p.evaluate(() => plankfire.battle.world.state.players.map(q => q.stats.laid))));
  console.log('spans laid, as each sees it', laid, 'ticks', await tick(a), await tick(b));
  if (!laid[0].every(n => n >= 3) || String(laid[0]) !== String(laid[1])) fail('the two windows do not show the same battle');
  // The same tick must look the same to both. A build machine draws slowly, so wait for ticks and not for seconds.
  const prints = await Promise.all([a, b].map(p => p.evaluate(() => new Promise(done => {
    const w = plankfire.battle.world, step = w.step.bind(w), out = {}, until = w.state.tick + 120;
    w.step = () => { step(); if (w.state.tick % 20 === 0) out[w.state.tick] = JSON.stringify(w.state); if (w.state.tick >= until) done(out); };
    setTimeout(() => done(out), 60000);
  }))));
  const both = Object.keys(prints[0]).filter(t => t in prints[1]);
  if (both.length < 4) fail(`the windows are not running together: ${prints.map(p => Object.keys(p))}`);
  for (const t of both) if (prints[0][t] !== prints[1][t]) fail(`they differ at tick ${t}`);
  console.log(`${both.length} moments compared, all the same`);
  // Wren closes the window; Moss is told, waits, and then has won.
  await b.context().close();
  await a.locator('.halt:not([hidden])').waitFor({ timeout: 30000 });
  await shot(a, 'net-waiting');
  await a.getByText('Victory').waitFor({ timeout: 60000 });
  await shot(a, 'net-won');
  await a.getByRole('button', { name: 'Back to the room' }).click();
  await a.locator('.bigcode').waitFor();
  if (faults.length) fail(faults.join('\n'));
  console.log('OK');
} catch (e) { console.error('FAILED', e.message, faults); process.exitCode = 1; }
await browser.close();
meet?.close();
await site.close();
process.exit();
