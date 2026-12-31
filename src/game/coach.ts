import { CLAIM } from '../sim/rules';
import type { SimEvent } from '../sim/state';
import type { World } from '../sim/world';
import { keyed } from './keys';
import { saveSettings, settings } from './settings';

/** `{axe}` in a text becomes the key for that action: see keys.ts. */
interface Lesson { title: string; text: string; done: (w: World, me: number) => boolean }

const reached = (w: World, me: number) => w.state.map.islands.some(i => i.wreck && w.supply[w.team(me)][i.wreck.cell]);

const LESSONS: Lesson[] = [
  { title: 'Lay a span', text: 'Pick one of the three pieces below, then click in the sky beside your island. {turn} turns it.', done: (w, me) => w.state.players[me].stats.laid > 0 },
  { title: 'Reach a shipwreck', text: 'Timber is your only money. Build to the nearest wreck. Drag, or use {up} {left} {down} {right}, to look around. The wheel zooms.', done: reached },
  { title: 'Claim the island', text: `Keep your bridge joined to it for ${CLAIM.free} seconds and your flag goes up. Only your side can then build there and take its timber.`, done: (w, me) => w.state.claims.some(c => c.owner >= 0 && !w.hostile(c.owner, me)) },
  { title: 'Plant a gun', text: 'Your trundlers will bring timber home. Spend 2 on a Swivel, on a bridge or island, facing where your rival will come from. An island with no gun on it can be taken from you.', done: (w, me) => w.state.builds.some(b => b?.owner === me && b.type === 'swivel') },
  { title: 'Push toward their hall', text: 'Bridges burn, so keep a Pump near your guns. Long Toms hit hard but only straight ahead: come at them from the side. Burn the rival hall to win.', done: w => w.state.tick > 20 * 60 * 7 },
];

const WARNINGS: Partial<Record<SimEvent['e'], [string, string]>> = {
  ignite: ['Fire!', 'It takes the next plank every 3 seconds. Take the Axe ({axe}) and cut a plank ahead of it, or build a Pump close by.'],
  cutoff: ['Cut off', 'Guns with no bridge back to your hall have 10 shots left. Join them up again, or keep a Magazine beside them.'],
};

/** Short lessons for a first battle. Each goes away by itself once done. */
export class Coach {
  private at = 0;
  private told = new Set<string>();
  private until = 0;
  private quiet = false;

  constructor(private box: HTMLElement) { this.show(LESSONS[0].title, LESSONS[0].text); }

  private show(title: string, text: string) {
    this.box.hidden = false;
    this.box.classList.add('live');
    this.box.innerHTML = `<b>${title}</b>${keyed(text)}<br>`;
    const skip = document.createElement('button');
    skip.textContent = 'Hide tips';
    skip.onclick = () => { this.quiet = true; this.box.hidden = true; settings.taught = true; saveSettings(); };
    this.box.append(skip);
  }

  step(w: World, me: number, events: SimEvent[]) {
    if (this.quiet) return;
    for (const e of events) {
      const warn = WARNINGS[e.e];
      if (!warn || this.told.has(e.e) || !('owner' in e) || e.owner !== me) continue;
      this.told.add(e.e);
      this.until = w.state.tick + 20 * 14;
      this.show(...warn);
    }
    if (this.until > w.state.tick) return;
    const back = this.until > 0;
    this.until = 0;
    let moved = false;
    while (this.at < LESSONS.length && LESSONS[this.at].done(w, me)) { this.at++; moved = true; }
    if (this.at >= LESSONS.length) {
      if (!this.box.hidden && (moved || back)) { this.box.hidden = true; settings.taught = true; saveSettings(); }
    } else if (moved || back) this.show(LESSONS[this.at].title, LESSONS[this.at].text);
  }
}
