// Plays the campaign's first mission with a real mouse, by doing only what the lessons on screen say,
// and then takes a picture of every mission. npm run build && node tools/campaignplay.mjs [first|all]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const what = process.argv[2] ?? 'both';
mkdirSync('playtest-out', { recursive: true });
const server = await preview({ preview: { port: 0 } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const problems = [];
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', e => problems.push(String(e)));
const check = (text, ok) => { console.log(ok ? 'ok  ' : 'FAIL', text); if (!ok) problems.push(text); };
const shot = name => page.screenshot({ path: `playtest-out/campaign-${name}.png` });
/** Let time pass, drawing only the last moment of it. */
const run = secs => page.evaluate(n => {
  const { battle: b, view } = plankfire;
  view.draw = () => {};
  for (let i = 0; i < n * 10 - 2; i++) b.frame(0.1);
  delete view.draw;
  b.frame(0.1); b.frame(0.1);
}, secs);
const goal = () => page.evaluate(() => plankfire.battle.story.current?.id ?? null);

await page.goto(server.resolvedUrls.local[0]);
await page.waitForFunction(() => window.plankfire);
await page.evaluate(() => plankfire.hold(true));

/** Put the tool away. With nothing in hand, Esc would pause the battle instead. */
const putAway = async () => { if (await page.evaluate(() => plankfire.battle.tool)) await page.keyboard.press('Escape'); };
if (what !== 'all') {
  await page.getByRole('button', { name: 'Campaign' }).click();
  await shot('list');
  check('later missions are closed at first', await page.getByRole('button', { name: /^2\./ }).isDisabled());
  await page.getByRole('button', { name: /^1\./ }).click();
  await shot('brief');
  await page.getByRole('button', { name: 'Begin' }).click();
  await run(0.3);
  await shot('1-start');

  const click = async (cell, y = 0.1) => {
    // Bring it into view first, as a person would by dragging.
    const at = await page.evaluate(([c, y]) => {
      const { view, battle: b } = plankfire;
      let p = view.project(c, y);
      if (p.u < 0.3 || p.u > 0.85 || p.v < 0.15 || p.v > 0.7) { view.look.set(b.world.x(c), b.world.z(c)); b.frame(0); p = view.project(c, y); }
      return [p.u * innerWidth, p.v * innerHeight];
    }, [cell, y]);
    await page.mouse.move(...at);
    await run(0.1);
    await page.mouse.down(); await page.mouse.up();
  };
  const arrow = () => page.evaluate(() => plankfire.battle.story.current?.point?.(plankfire.battle.story.stage)?.cell);
  const seen = new Set();
  for (let step = 0; step < 150; step++) {
    const now = await goal();
    if (!now || await page.evaluate(() => plankfire.battle.over)) break;
    if (!seen.has(now)) { seen.add(now); await run(0.2); await shot(`1-${seen.size}-${now}`); }
    const money = await page.evaluate(() => plankfire.battle.world.state.players[0].timber);
    if (now === 'haul' || (now !== 'span' && money < 3)) { await run(3); continue; }
    if (now === 'gun' || ((now === 'guard' || now === 'burn') && step % 2)) {
      // The free place on our bridge that is nearest to them.
      const spot = await page.evaluate(() => {
        const w = plankfire.battle.world, to = w.state.map.halls[1].cells[1];
        return w.state.tiles.flatMap((t, c) => (t?.owner === 0 && !w.whyNotBuild(0, 'swivel', c) ? [c] : [])).sort((a, b) => w.dist(a, to) - w.dist(b, to))[0];
      });
      if (spot !== undefined) { await page.keyboard.press('1'); await click(spot); await putAway(); await run(3); continue; }
    }
    // Lay a span at the arrow, trying each piece in turn.
    const to = await arrow() ?? await page.evaluate(() => plankfire.battle.world.state.map.halls[1].cells[1]);
    const before = await page.evaluate(() => plankfire.battle.world.state.players[0].stats.laid);
    const at = await page.evaluate(to => {
      const w = plankfire.battle.world;
      if (w.state.map.ground[to] < 0 && !w.state.tiles[to]) return to;
      let best = -1, near = Infinity;
      w.state.tiles.forEach((t, c) => { if (t || w.state.map.ground[c] >= 0 || ![0, 1, 2, 3].some(d => { const n = w.near(c, d); return n >= 0 && w.supply[0][n]; })) return; const d = w.dist(c, to); if (d < near) { near = d; best = c; } });
      return best;
    }, to);
    for (const key of [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `Numpad${n}`)) {
      await page.keyboard.press(key);
      await click(at);
      await putAway();
      if (await page.evaluate(() => plankfire.battle.world.state.players[0].stats.laid) > before) break;
    }
    await run(5);
  }
  const end = await page.evaluate(() => ({ winner: plankfire.battle.world.state.winner, minutes: plankfire.battle.world.state.tick / 1200, goals: plankfire.battle.story.memory.goals }));
  console.log(JSON.stringify(end));
  check('the first mission is won by following the lessons', end.winner === 0);
  if (end.winner === 0) {
    await run(3);
    await shot('1-end');
    await page.getByRole('heading', { name: 'First Planks: won' }).waitFor({ timeout: 8000 });
    await shot('debrief');
    await page.getByRole('button', { name: /^Next/ }).click();
    await shot('2-brief');
    await page.keyboard.press('Escape');
    check('winning opens the next mission', await page.getByRole('button', { name: /^2\./ }).isEnabled());
    await shot('list-after');
    await page.reload();
    await page.waitForFunction(() => window.plankfire);
    await page.getByRole('button', { name: 'Campaign' }).click();
    const two = page.getByRole('button', { name: /^2\./ }), three = page.getByRole('button', { name: /^3\./ }), pass = page.getByRole('button', { name: 'Skip this mission' });
    await two.click();
    check('a mission cannot be skipped untried', await pass.count() === 0);
    await page.getByRole('button', { name: 'Begin' }).click();
    await run(1);
    await page.evaluate(() => plankfire.menus.home());
    await page.getByRole('button', { name: 'Campaign' }).click();
    await two.click();
    await shot('skip');
    await pass.click();
    check('but it can be once it has been tried', await three.isEnabled());
    check('and it is still open after starting the game again', await page.getByRole('button', { name: /^2\./ }).isEnabled());
  }
}
if (what !== 'first') {
  // The fire lesson: bridge to the wreck, cut ahead of the first fire, build a Pump, and haul.
  await page.evaluate(() => { plankfire.menus.close(); plankfire.start(plankfire.planFor(plankfire.missions[1], 'steady')); plankfire.hold(true); });
  await run(0.2);
  const press = async (key, cell) => {
    const at = await page.evaluate(c => { const { view, battle: b } = plankfire; view.look.set(b.world.x(c), b.world.z(c)); b.frame(0); const p = view.project(c, 0.1); return [p.u * innerWidth, p.v * innerHeight]; }, cell);
    await page.keyboard.press(key);
    await page.mouse.move(...at);
    await run(0.1);
    await page.mouse.down(); await page.mouse.up();
    await putAway();
  };
  const find = f => page.evaluate(f);
  const gap = () => find(() => { const w = plankfire.battle.world; for (let x = 0; x < w.size; x++) { const c = 21 * w.size + x; if (w.state.map.ground[c] < 0 && !w.state.tiles[c] && w.supply[0][c - 1]) return x < 15 ? c : -1; } return -1; });
  await press('Numpad1', await gap());
  let cut = false, pump = false;
  for (let i = 0; i < 150; i++) {
    if (await find(() => plankfire.battle.over || !plankfire.battle.story.current)) break;
    const burning = await find(() => plankfire.battle.story.stage.burning().length);
    if (burning && !cut) {
      await run(0.5);
      await shot('2-fire');
      // A sound plank with a burning one next to it.
      const ahead = await find(() => { const w = plankfire.battle.world; return w.state.tiles.findIndex((t, c) => t && t.fire < 0 && [0, 1, 2, 3].some(d => w.state.tiles[w.near(c, d)]?.fire >= 0)); });
      if (ahead >= 0) await press('x', ahead);
      cut = true;
      check('the axe cuts a plank ahead of the fire', await page.evaluate(c => !plankfire.battle.world.state.tiles[c], ahead));
    } else if (!burning) {
      const at = await gap();
      if (at >= 0) for (const k of [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `Numpad${n}`)) { await press(k, at); if (await gap() !== at) break; }
      else if (cut && !pump) {
        const spot = await find(() => { const w = plankfire.battle.world; return w.state.tiles.findIndex((t, c) => t?.owner === 0 && !w.whyNotBuild(0, 'pump', c)); });
        if (spot >= 0) { await press('5', spot); pump = true; await run(1); await shot('2-pump'); }
      }
    }
    await run(2);
  }
  const two = await find(() => ({ winner: plankfire.battle.world.state.winner, minutes: plankfire.battle.world.state.tick / 1200, goals: plankfire.battle.story.memory.goals }));
  console.log(JSON.stringify(two));
  check('the fire lesson is won by doing what it says', two.winner === 0);
  // The kite lesson: bridge to the bare island, stand a post on it, and wait for the bang.
  await page.evaluate(() => { plankfire.menus.close(); plankfire.start(plankfire.planFor(plankfire.missions.find(m => m.id === 'strings'), 'steady')); plankfire.hold(true); });
  await run(0.2);
  await shot('12-start');
  for (let i = 0, last = ''; i < 90; i++) {
    const now = await goal();
    if (now !== last) await shot(`12-${last = now}`);
    if (!now || now === 'burn') break;
    if (now === 'perch') {
      const at = await find(() => plankfire.battle.story.current.point(plankfire.battle.story.stage).cell), laid = () => find(() => plankfire.battle.world.state.players[0].stats.laid), before = await laid();
      for (const k of [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `Numpad${n}`)) { await press(k, at); if (await laid() > before) break; }
    } else if (now === 'post' && await find(() => plankfire.battle.world.state.players[0].timber >= 4 && !plankfire.battle.world.state.builds.some(b => b?.type === 'kite'))) {
      await press('7', await find(() => plankfire.battle.story.current.point(plankfire.battle.story.stage).cell));
    }
    await run(2);
  }
  check('the kite lesson works by doing what it says', await goal() === 'burn');
  // An ally who turns must look like a rival from then on.
  await page.evaluate(() => { plankfire.menus.close(); plankfire.start(plankfire.planFor(plankfire.missions.find(m => m.id === 'turncoat'), 'steady')); plankfire.hold(true); plankfire.battle.story.memory.n.doubt = 1; });
  await run(30);
  await shot('14-turned');
  check('a turncoat moves over to the rivals', await page.locator('.halls.others .hall').count() === 2);
  const ids = await page.evaluate(() => plankfire.missions.map(m => m.id));
  for (const [i, id] of ids.entries()) {
    await page.evaluate(id => { plankfire.menus.close(); plankfire.start(plankfire.planFor(plankfire.missions.find(m => m.id === id), 'steady')); plankfire.hold(true); const n = plankfire.battle.world.size / 2; plankfire.view.zoom = 17 / plankfire.battle.world.size; plankfire.view.look.set(n, n); }, id);
    await run(1);
    await shot(`all-${String(i + 1).padStart(2, '0')}-${id}`);
  }
}
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'all good');
await browser.close();
await server.close();
process.exit(problems.length ? 1 : 0);
