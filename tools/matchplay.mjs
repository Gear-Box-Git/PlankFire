// Plays whole matches to the end screen through the page itself. A computer decides what the person at the
// screen wants, but every order is given with real key presses and clicks, so it proves that a person can do
// everything the game asks for. Halfway through, it saves, starts the game again and goes on.
// npm run build && node tools/matchplay.mjs [duel|pairs|four] [company] [seed] [rival's level] [level of the stand-in]
// npm run build && node tools/matchplay.mjs mission <mission id> [seed] [level] [level of the stand-in]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const [kind = 'duel', company = 'ironwrights', seed = '21', level = 'steady', skill = 'fierce'] = process.argv.slice(2);
mkdirSync('playtest-out', { recursive: true });
const server = await preview({ preview: { port: 0 } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const mission = kind === 'mission' ? company : null;
const problems = [], count = {};
page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', e => problems.push(String(e)));
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: `playtest-out/match-${kind}-${company}-${name}.png` });

const open = async () => {
  await page.goto(`${server.resolvedUrls.local[0]}?seed=${seed}`);
  await page.waitForFunction(() => window.plankfire);
  await page.evaluate(() => plankfire.hold(true));
};
/** The stand-in thinks with a computer's head, but its orders come back to us. */
const wake = memory => page.evaluate(([skill, seed, memory]) => {
  const b = plankfire.battle, C = plankfire.Captain;
  window.mind = new C(b.me, skill, seed, memory ?? undefined);
}, [skill, Number(seed), memory]);

await open();
if (mission) await page.evaluate(([id, level, seed]) => {
  plankfire.menus.close();
  plankfire.start(plankfire.planFor(plankfire.missions.find(m => m.id === id), level, Number(seed)));
}, [mission, level, seed]);
else {
  await button('Single battle').click();
  await button({ duel: '1 against 1', pairs: '2 against 2', four: 'Four-way war' }[kind]).click();
  await button({ ironwrights: 'Ironwrights', tallow: 'Tallow', kitehands: 'Kitehands' }[company]).click();
  await button(level[0].toUpperCase() + level.slice(1)).click();
  await button('Start the battle').click();
}
await wake();

const KEYS = { swivel: '4', longtom: '5', firepot: '6', palisade: '7', pump: '8', magazine: '9', kite: '0' };
let why = {}; // what lay under the pointer, for the report
/** Give one order as a person would. Returns whether it came to what was wanted. */
async function give(cmd) {
  if (cmd.do === 'discard') { await button(`Swap span ${cmd.slot + 1} for 1 timber`).click(); return true; }
  if (cmd.do === 'give') { await page.getByRole('button', { name: /^Give/ }).click(); return true; }
  if (cmd.do === 'lay') await page.keyboard.press(String(cmd.slot + 1));
  else if (cmd.do === 'build') await page.keyboard.press(KEYS[cmd.type]);
  else if (cmd.do !== 'lift') await page.keyboard.press(cmd.do === 'axe' ? 'x' : 't');
  const at = await page.evaluate(cmd => {
    const { view, battle: b } = plankfire;
    view.look.set(b.world.x(cmd.cell), b.world.z(cmd.cell));
    b.frame(0);
    const p = view.project(cmd.cell, 0.1);
    return [p.u * innerWidth, p.v * innerHeight];
  }, cmd);
  await page.mouse.move(...at);
  // Turn it until the picture under the pointer is what was wanted.
  const right = () => page.evaluate(cmd => {
    const b = plankfire.battle;
    b.frame(0);
    if (b.hover !== cmd.cell) return false;
    if (cmd.do === 'lay') return !!b.fit && b.fit.variant === cmd.variant && b.fit.cell === cmd.cell;
    return cmd.do !== 'build' || !['longtom', 'palisade'].includes(cmd.type) || b.facing(cmd.type, cmd.cell) === cmd.dir;
  }, cmd);
  let ok = await right();
  for (let i = 0; !ok && i < 12; i++) { await page.keyboard.press('r'); ok = await right(); }
  // Whether the order itself came through, not merely some change that the match made by itself.
  await page.evaluate(() => { const w = plankfire.battle.world, was = w.issue.bind(w); window.came = []; w.issue = (p, c) => { const ok = was(p, c); window.came.push([c.do, ok]); return ok; }; });
  why = await page.evaluate(([c, [x, y]]) => { const b = plankfire.battle; return { hover: b.hover, under: document.elementFromPoint(x, y)?.className || 'sky', x: Math.round(x), y: Math.round(y), timber: b.world.state.players[b.me].timber, tool: JSON.stringify(b.tool), no: c.do === 'build' ? b.world.whyNotBuild(b.me, c.type, c.cell) : '' }; }, [cmd, at]);
  await page.mouse.down(); await page.mouse.up();
  const came = await page.evaluate(() => { delete plankfire.battle.world.issue; return window.came; });
  await page.keyboard.press('Escape');
  if (await page.evaluate(() => plankfire.menus.isOpen)) { await button('Back to the battle').click(); }
  return ok && came.length === 1 && came[0][0] === cmd.do && came[0][1];
}

// Puzzles want a plan, not a captain. Each step waits until it can be done; then the stand-in takes over.
const at = (x, z) => ({ x, z });
const PLANS = {
  'powder-row': [['go', at(17, 23)], ['build', 'longtom', at(17, 23), 3], ['until', 'row']],
  'cut-the-line': [['go', at(5, 18)], ['go', at(11, 7)], ['build', 'firepot', at(12, 7), 0], ['until', 'cut'], ['go', at(18, 5)], ['keep', 'longtom', at(18, 5), 0]],
  'burning-behind': [['follow']], // build to wherever the arrow points
  strings: [['go', at(9, 20)], ['build', 'kite', at(10, 20), 0], ['until', 'store'], ['go', at(15, 6)], ['keep', 'longtom', at(15, 6), 0]],
};
const plan = [...(PLANS[mission] ?? [])];
/** What the plan asks for now: an order, or null while there is only waiting to do. */
const planned = step => page.evaluate(([what, a, b, dir]) => {
  const { battle, fits } = plankfire, w = battle.world, me = battle.me, s = w.state, cell = p => p.z * w.size + p.x;
  if (what === 'follow') {
    const to = battle.story.current?.point?.(battle.story.stage)?.cell;
    if (to === undefined) return {};
    a = { x: w.x(to), z: w.z(to) };
    if (w.supply[w.team(me)][to]) return {};
  } else if (what === 'until') return { done: battle.story.memory.goals[a] !== undefined };
  // `keep` builds it again whenever it is lost, and the bridge to it, until the battle is over.
  if (what === 'build' || what === 'keep') {
    const mine = s.builds[cell(b)]?.owner === me;
    if (mine && (what === 'build' || w.supply[w.team(me)][cell(b)])) return { done: what === 'build' };
    if (!mine && !w.whyNotBuild(me, a, cell(b))) return { cmd: { do: 'build', type: a, cell: cell(b), dir } };
    if (w.supply[w.team(me)][cell(b)]) return {};
    a = b;
  } else if (what === 'go' && w.supply[w.team(me)][cell(a)]) return { done: true };
  // The span that comes nearest, once the last one is down.
  if (s.players[me].timber < 1 || Object.values(s.pieces).some(p => p.owner === me && p.cells.some(c => (s.tiles[c]?.liveAt ?? 0) > s.tick))) return {};
  const far = c => Math.abs(w.x(c) - a.x) + Math.abs(w.z(c) - a.z);
  let best = null, near = Infinity;
  for (let c = 0; c < w.size * w.size; c++) if (w.supply[w.team(me)][c]) near = Math.min(near, far(c));
  s.players[me].hand.forEach((h, slot) => {
    if (!h.piece) return;
    for (let c = 0; c < w.size * w.size; c++) for (const f of fits(w, me, h.piece, c)) {
      if (f.cell !== c) continue;
      const d = Math.min(...f.cells.map(far));
      if (d < near) { near = d; best = { do: 'lay', slot, variant: f.variant, cell: f.cell }; }
    }
  });
  const held = s.players[me].hand.findIndex(h => h.piece);
  return { cmd: best ?? (held >= 0 ? { do: 'discard', slot: held } : null) };
}, step);
let resumed = false, n = 0;
const missed = [], budget = Number(process.env.SECONDS ?? 270) * 1000;
const began = Date.now();
while (Date.now() - began < budget) {
  // Run on, without drawing, until the stand-in wants something.
  let step = null;
  while (plan.length && (step = await planned(plan[0])).done) { console.log('done:', JSON.stringify(plan.shift())); step = null; }
  const next = await page.evaluate(([planning, ready]) => {
    const b = plankfire.battle, v = plankfire.view;
    v.draw = () => {};
    let orders = [];
    for (let i = 0; i < (ready ? 0 : planning ? 20 : 600) && !b.over && !orders.length; i++) { b.frame(0.05); if (!planning) orders = window.mind.think(b.world); }
    delete v.draw;
    return { orders, over: b.over, tick: b.world.state.tick, halls: b.world.state.players.map(p => Math.round(p.hall)) };
  }, [plan.length > 0, !!step?.cmd]);
  if (step?.cmd) next.orders = [step.cmd];
  if (next.over || next.tick > 30 * 1200) break;
  for (const cmd of next.orders) {
    // An earlier order this moment may have made this one impossible.
    if (cmd.do === 'build' && await page.evaluate(c => !!plankfire.battle.world.whyNotBuild(plankfire.battle.me, c.type, c.cell), cmd)) continue;
    const ok = await give(cmd), c = (count[cmd.do] ??= { given: 0, missed: 0 });
    c.given++;
    if (!ok) { c.missed++; missed.push({ at: next.tick, ...cmd, ...why }); }
  }
  if (++n % 40 === 0) console.log(`${(next.tick / 1200).toFixed(1)}m halls ${next.halls}`);
  if (!resumed && next.tick > 5 * 1200) {
    resumed = true;
    await shot('middle');
    const before = await page.evaluate(() => ({ state: JSON.stringify(plankfire.battle.world.state), memory: window.mind.memory }));
    await page.keyboard.press('Escape');
    await button('Leave for the main menu').click();
    await open();
    await page.getByRole('button', { name: /^Continue/ }).click();
    if (await page.evaluate(() => JSON.stringify(plankfire.battle.world.state)) !== before.state) problems.push('the battle is not the same after starting the game again');
    await wake(before.memory);
  }
}
const end = await page.evaluate(() => { const b = plankfire.battle; return { goals: b.story?.memory.goals, lost: b.story?.memory.lost, over: b.over, won: b.world.state.winner === b.world.team(b.me), minutes: +(b.world.state.tick / 1200).toFixed(1), halls: b.world.state.players.map(p => Math.round(p.hall)) }; });
console.log(JSON.stringify(end), JSON.stringify(count));
if (!end.over) problems.push('the match did not end');
else {
  await page.evaluate(() => plankfire.hold(false));
  await page.getByRole('heading', { name: mission ? (end.won ? /: won$/ : /: lost$/) : end.won ? 'You win' : 'Your hall has burnt' }).waitFor({ timeout: 15000 });
  await shot('end');
  if (mission) { await button('Missions').click(); await page.keyboard.press('Escape'); } else await button('Main menu').click();
  if (await page.getByRole('button', { name: /^Continue/ }).count()) problems.push('a finished battle is still offered');
}
const given = Object.values(count).reduce((s, c) => s + c.given, 0);
if (process.env.V) for (const m of missed) console.log(JSON.stringify(m));
if (missed.length) console.log(`${missed.length} of ${given} orders did not come out as wanted, such as`, JSON.stringify(missed.slice(0, 8)));
if (missed.length > given * 0.05) problems.push('too many orders could not be given by hand');
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'all good');
await browser.close();
await server.close();
process.exit(problems.length ? 1 : 0);
