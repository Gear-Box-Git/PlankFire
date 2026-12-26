/**
 * Computer against computer, for tuning. Runs on every core.
 *   npm run arena -- [--n 40] [--a fierce] [--b fierce] [--ca ironwrights] [--cb tallow] [--seed 1000] [--v]
 *   npm run arena -- --table        every pairing of companies
 *   npm run arena -- --set HALL.hp=120,BUILDS.swivel.cost=3    try numbers without editing rules.ts
 * Beyond who won, it asks whether the match was a good one: did the lead change hands, how long was
 * the result in doubt, and does being ahead early settle it (snowballing)?
 */
import { execFile } from 'node:child_process';
import { cpus } from 'node:os';
import { Captain, LEVELS, type Level } from '../src/ai/captain';
import * as rules from '../src/sim/rules';
import { World } from '../src/sim/world';

const { BUILDS, TICKS } = rules;
type CompanyId = rules.CompanyId;

interface Result {
  seed: number; mins: number; side: number; // 0 = a, 1 = b, -1 = nobody
  corner: number; // which corner won
  leads: number; // times the lead changed hands
  third: number; half: number; // 1 if whoever led a third or half of the way through went on to win
  doubt: number; // share of the match gone when the winner took the lead for good
  ember: boolean; halls: number[]; built: Record<string, number>[]; laid: number[]; hauled: number[];
  hallBy: Record<string, number>; count: Record<string, number>; firstShot: number; slowest: number;
}

const flags: Record<string, string> = {};
const argv = process.argv.slice(2);
argv.forEach((a, i) => { if (a.startsWith('--')) flags[a.slice(2)] = argv[i + 1]?.startsWith('--') ?? true ? '1' : argv[i + 1]; });
const opt = { n: 40, a: 'fierce', b: 'fierce', ca: 'ironwrights', cb: 'tallow', seed: 1000, ...flags } as unknown as
  { n: string; a: Level; b: Level; ca: CompanyId; cb: CompanyId; seed: string; part?: string; of?: string; v?: string; table?: string; set?: string };

for (const change of opt.set?.split(',') ?? []) {
  const [path, value] = change.split('='), keys = path.split('.'), last = keys.pop()!;
  const at = keys.reduce<any>((o, k) => o[k], { ...rules, LEVELS });
  if (typeof at?.[last] !== 'number') throw new Error(`No number called ${path} in rules.ts or LEVELS`);
  at[last] = Number(value);
}

/** What a side has on the table: money, guns, planks. Halls are left out, being the result rather than the means. */
function worth(w: World, player: number): number {
  const s = w.state;
  let sum = s.players[player].timber;
  for (const b of s.builds) if (b?.owner === player) sum += BUILDS[b.type].cost * (0.5 + 0.5 * b.hp / BUILDS[b.type].hp);
  for (const t of s.tiles) if (t?.owner === player) sum += 0.25;
  return sum;
}

function play(k: number): Result {
  const seed = Number(opt.seed) + k;
  // The sides swap corners every other match, so a lopsided corner shows up as one.
  const flip = k % 2 === 1;
  const companies = [opt.ca, opt.cb], levels = [opt.a, opt.b];
  if (flip) { companies.reverse(); levels.reverse(); }
  const w = World.create({ seed, players: companies.map(company => ({ company })) });
  const captains = levels.map((l, i) => new Captain(i, l, seed));
  const s = w.state, count: Record<string, number> = {}, hallBy: Record<string, number> = {};
  const built: Record<string, number>[] = [{}, {}];
  const add = (o: Record<string, number>, key: string, by = 1) => { o[key] = (o[key] ?? 0) + by; };
  const curve: number[] = [];
  let firstShot = -1, slowest = 0, hp = [100, 100];
  while (s.winner < 0 && s.tick < 30 * 60 * TICKS) {
    for (const c of captains) {
      const t0 = performance.now();
      const orders = c.think(w);
      slowest = Math.max(slowest, performance.now() - t0);
      for (const cmd of orders) {
        if (!w.issue(c.player, cmd)) add(count, `refused ${cmd.do}`);
        else if (cmd.do === 'build') add(built[c.player], cmd.type);
        else if (cmd.do !== 'lay') add(count, cmd.do);
      }
    }
    w.step();
    let blow = 'ember';
    for (const e of w.drain()) {
      if (e.e === 'fire' && firstShot < 0) firstShot = s.tick / TICKS / 60;
      if (e.e === 'blast' || e.e === 'cutoff' || e.e === 'splat') add(count, e.e);
      if (e.e === 'hit' && e.what === 'hall') blow = e.type;
      if (e.e === 'blast') blow = 'blast';
      if (e.e === 'hallhit') { add(hallBy, blow, hp[e.player] - e.hp); hp[e.player] = e.hp; blow = 'ember'; }
    }
    if (s.tick % (10 * TICKS) === 0) {
      const a = worth(w, 0), b = worth(w, 1);
      curve.push((a - b) / (a + b));
    }
  }
  // A lead counts once it is clear: a tenth of everything on the table.
  let holder = 0, leads = 0, settled = 0;
  const sign = s.winner === 0 ? 1 : -1;
  curve.forEach((v, i) => {
    const now = Math.abs(v) < 0.1 ? holder : Math.sign(v);
    if (now !== holder) { if (holder) leads++; holder = now; if (now === sign) settled = i; }
  });
  const ahead = (f: number) => (curve[Math.floor(curve.length * f)] ?? 0) * sign > 0 ? 1 : 0;
  const order = <T>(p: T[]) => (flip ? [p[1], p[0]] : p);
  return {
    seed, mins: s.tick / TICKS / 60, corner: s.winner, side: s.winner < 0 ? -1 : flip ? 1 - s.winner : s.winner,
    leads, third: ahead(1 / 3), half: ahead(1 / 2), doubt: settled / Math.max(1, curve.length),
    ember: s.tick > 17 * 60 * TICKS, halls: order(s.players.map(p => Math.round(p.hall))),
    built: order(built), laid: order(s.players.map(p => p.stats.laid)), hauled: order(s.players.map(p => p.stats.hauled)),
    hallBy, count, firstShot, slowest,
  };
}

function run(extra: string[]): Promise<Result[]> {
  const cores = Math.min(cpus().length, 8);
  return Promise.all(Array.from({ length: cores }, (_, i) => new Promise<Result[]>((done, fail) =>
    execFile(process.execPath, [process.argv[1], ...argv, ...extra, '--part', String(i), '--of', String(cores)],
      { maxBuffer: 1e9 }, (err, out) => (err ? fail(err) : done(JSON.parse(out)))))))
    .then(parts => parts.flat().sort((x, y) => x.seed - y.seed));
}

const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const tally = (all: Record<string, number>[]) => {
  const sum: Record<string, number> = {};
  for (const o of all) for (const [k, v] of Object.entries(o)) sum[k] = (sum[k] ?? 0) + v / all.length;
  return Object.entries(sum).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ');
};

function report(r: Result[], a: string, b: string) {
  const len = r.map(x => x.mins).sort((x, y) => x - y), at = (f: number) => len[Math.floor((len.length - 1) * f)].toFixed(1);
  const wins = [0, 1].map(k => r.filter(x => x.side === k).length);
  console.log(`${a} ${wins[0]} : ${wins[1]} ${b}   corner A won ${pct(mean(r.map(x => +(x.corner === 0))))}`);
  console.log(`  length   median ${at(0.5)}m, middle half ${at(0.25)} to ${at(0.75)}, all ${at(0)} to ${at(1)}; ended by embers ${pct(mean(r.map(x => +x.ember)))}`);
  console.log(`  drama    lead changes ${mean(r.map(x => x.leads)).toFixed(1)}; ahead at a third wins ${pct(mean(r.map(x => x.third)))}, at half ${pct(mean(r.map(x => x.half)))}; settled ${pct(mean(r.map(x => x.doubt)))} of the way in; winner's hall ${mean(r.map(x => Math.max(...x.halls))).toFixed(0)}`);
  console.log(`  hall     ${tally(r.map(x => x.hallBy))}`);
  for (const k of [0, 1]) console.log(`  ${k ? b : a}: laid ${mean(r.map(x => x.laid[k])).toFixed(0)}, hauled ${mean(r.map(x => x.hauled[k])).toFixed(0)}, ${tally(r.map(x => x.built[k]))}`);
  console.log(`  events   ${tally(r.map(x => x.count))}; first shot ${mean(r.map(x => x.firstShot)).toFixed(1)}m; slowest thought ${Math.max(...r.map(x => x.slowest)).toFixed(0)}ms`);
}

if (opt.part !== undefined) {
  const out: Result[] = [];
  for (let k = Number(opt.part); k < Number(opt.n); k += Number(opt.of)) out.push(play(k));
  console.log(JSON.stringify(out));
} else if (opt.table) {
  const all: CompanyId[] = ['ironwrights', 'tallow', 'kitehands'];
  for (const [i, ca] of all.entries()) for (const cb of all.slice(i + 1)) report(await run(['--ca', ca, '--cb', cb]), ca, cb);
} else {
  const r = await run([]);
  if (opt.v) for (const x of r) console.log(`${x.seed} ${x.mins.toFixed(1)}m side ${x.side} halls ${x.halls} leads ${x.leads} settled ${pct(x.doubt)} ${JSON.stringify(x.built)}`);
  report(r, `${opt.ca}/${opt.a}`, `${opt.cb}/${opt.b}`);
}
