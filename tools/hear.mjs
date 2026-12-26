// Plays the built game in a real browser and measures what comes out of the speakers.
// npm run build && node tools/hear.mjs [seconds of each part] [parts: calm,busy,dry]. Recordings go to playtest-out/sound/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const secs = Number(process.argv[2] ?? 20), parts = (process.argv[3] ?? 'calm,busy,dry').split(',');
mkdirSync('playtest-out/sound', { recursive: true });
const server = await preview({ preview: { port: 0 } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
const problems = [];
page.on('console', m => { if (m.type() === 'error') problems.includes(m.text()) || problems.push(m.text()); });
page.on('pageerror', e => problems.includes(String(e)) || problems.push(String(e)));
const check = (what, ok) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) problems.push(what); };
// Most desktops run at 48000, though a browser with no sound card says 44100.
if (parts.includes('calm')) await page.addInitScript(() => { const A = window.AudioContext; window.AudioContext = class extends A { constructor(o) { super({ ...o, sampleRate: 48000 }); } }; });
await page.goto(`${server.resolvedUrls.local[0]}?seed=1003`);
await page.waitForFunction(() => window.plankfire);

async function record(name, n = secs) {
  const r = await page.evaluate(async n => {
    const s = plankfire.battle.sound, tap = s.tap, c = tap.context, L = [], R = [];
    const p = c.createScriptProcessor(4096, 2, 2);
    p.onaudioprocess = e => { L.push(e.inputBuffer.getChannelData(0).slice()); R.push(e.inputBuffer.getChannelData(1).slice()); };
    tap.connect(p); p.connect(c.destination);
    let most = 0;
    const watch = setInterval(() => { most = Math.max(most, s.state.voices); }, 50);
    await new Promise(f => setTimeout(f, n * 1000));
    clearInterval(watch); tap.disconnect(p); p.disconnect();
    const out = new Int16Array(L.length * 8192);
    let peak = 0, sum = 0, bad = 0;
    L.forEach((l, b) => l.forEach((v, i) => { const w = R[b][i], k = (b * 4096 + i) * 2; if (!Number.isFinite(v + w)) bad++; peak = Math.max(peak, Math.abs(v), Math.abs(w)); sum += v * v + w * w; out[k] = v * 32767; out[k + 1] = w * 32767; }));
    let text = '';
    const bytes = new Uint8Array(out.buffer);
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { peak, rms: Math.sqrt(sum / out.length), bad, rate: c.sampleRate, state: { ...s.state, most }, text: btoa(text) };
  }, n);
  const pcm = Buffer.from(r.text, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(r.rate, 24); h.writeUInt32LE(r.rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  writeFileSync(`playtest-out/sound/live-${name}.wav`, Buffer.concat([h, pcm]));
  const db = v => (20 * Math.log10(v || 1e-9)).toFixed(1);
  console.log(name.padEnd(10), `peak ${db(r.peak)} dB, average ${db(r.rms)} dB`, JSON.stringify(r.state));
  check(`${name}: sound comes out, unbroken and not clipped`, r.rms > 0.003 && r.peak < 0.99 && !r.bad);
  return r;
}

const level = () => page.evaluate(async () => { const s = plankfire.battle.sound, a = s.tap.context.createAnalyser(), d = new Float32Array(2048); s.tap.connect(a); await new Promise(f => setTimeout(f, 300)); a.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); });
await page.evaluate(() => { const s = plankfire.battle.sound, tick = s.tick.bind(s); window.slowest = 0; s.tick = dt => { const t = performance.now(); tick(dt); window.slowest = Math.max(window.slowest, performance.now() - t); }; });
await page.mouse.click(5, 5);
await page.waitForFunction(() => plankfire.battle.sound.state.running && !plankfire.battle.sound.state.left, null, { timeout: 60000 });
if (parts.includes('calm')) {
check('the title has its own air', (await record('title')).state.tune === 'air');
await page.getByRole('button', { name: 'Single battle' }).click();
await page.getByRole('button', { name: 'Start the battle' }).click();
await page.waitForFunction(() => !plankfire.battle.sound.state.left, null, { timeout: 60000 });
const calm = await record('calm');
check('a battle opens quietly with your own tune', calm.state.tune === 'ironwrights' && calm.state.heat < 0.12);
const duck = () => page.evaluate(() => plankfire.battle.sound.duck.gain.value);
await page.evaluate(() => plankfire.battle.sound.alarm('cut'));
await page.keyboard.press('Space');
await page.waitForTimeout(2500);
check('the music stays down while paused, even after an alarm', Math.abs(await duck() - 0.45) < 0.05);
await page.getByRole('button', { name: 'Leave for the main menu' }).click();
await page.waitForTimeout(1500);
check('and comes back on leaving', await duck() > 0.95);
}
// Let two computers fight it out, without drawing, until the guns are busy; then listen as the player would.
const fight = (company, rival, minutes, wind = false) => page.evaluate(([company, rival, minutes, wind]) => {
  plankfire.hold(true);
  plankfire.start({ seed: 1003, watch: true, seats: [company, rival].map(company => ({ company, level: 'fierce' })) });
  const b = plankfire.battle, draw = plankfire.view.draw, play = b.sound.play;
  plankfire.view.draw = () => {}; b.sound.play = () => {};
  while (b.world.state.tick < minutes * 1200 && !b.over) b.frame(0.1);
  const over = b.over;
  if (wind) b.world.state.tick = 12 * 1200 - 40;
  plankfire.view.draw = draw; delete b.sound.play;
  b.sound.open(b.world, c => plankfire.view.project(c), 0);
  plankfire.hold(false);
  return over;
}, [company, rival, minutes, wind]);
if (parts.includes('busy')) {
check('the battle is still going', !(await fight('tallow', 'ironwrights', 4)));
await page.waitForFunction(() => !plankfire.battle.sound.state.left, null, { timeout: 60000 });
await page.waitForTimeout(8000);
const busy = await record('busy', secs * 1.5);
const volumes = (music, effects, ambience) => page.evaluate(v => { const s = plankfire.battle.sound; [s.music, s.effects, s.ambience] = v; s.levels(); }, [music, effects, ambience]);
await volumes(0.5, 0, 0);
const band = await record('busy-band', secs / 2);
await volumes(0, 0.8, 0.7);
const guns = await record('busy-guns', secs / 2);
await volumes(0, 0, 0);
await page.waitForTimeout(2500);
check('all three down is silent', await level() < 0.002);
await volumes(0.5, 0.8, 0.7);
const gap = 20 * Math.log10(guns.rms / band.rms);
console.log(`the guns are ${gap.toFixed(1)} dB over the band`);
check('neither the band nor the guns drown the other', gap > -4 && gap < 10);
check('guns bring the band in', busy.state.heat > 0.35);
}
if (parts.includes('dry')) {
await fight('ironwrights', 'tallow', 2, true);
await page.waitForTimeout(4000);
await page.waitForFunction(() => !plankfire.battle.sound.state.left, null, { timeout: 60000 });
const dry = await record('dry');
check('the dry wind changes the tune', dry.state.tune === 'drywind');
}
await page.evaluate(() => { plankfire.battle.sound.mute = true; plankfire.battle.sound.levels(); });
await page.waitForTimeout(1500);
check('mute is silent', await level() < 0.002);
check('sounds are made away from the frame loop', await page.evaluate(() => plankfire.battle.sound.state.apart));
const slowest = await page.evaluate(() => window.slowest);
check(`sound never holds up a frame (worst ${slowest.toFixed(1)} ms)`, slowest < 25);
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'all good');
await browser.close();
await server.close();
process.exit(problems.length ? 1 : 0);
