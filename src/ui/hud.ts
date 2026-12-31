import { keyText, label, type Action } from '../game/keys';
import { BUILDS, COMPANIES, LAY, TICKS, secs, type BuildType } from '../sim/rules';
import type { World } from '../sim/world';
import { panelColor } from '../game/livery';
import { escapeHtml, type Side } from '../game/sides';
import { AXE, BUILD_ICONS, PIECE_ICONS, TORCH } from './icons';

export type Tool = { kind: 'piece'; slot: number } | { kind: 'build'; type: BuildType } | { kind: 'axe' } | { kind: 'torch' } | null;

/** How much timber one press hands to a partner. */
export const GIFT = 5;

export const BUILD_ORDER: BuildType[] = ['swivel', 'longtom', 'firepot', 'palisade', 'pump', 'magazine', 'kite'];

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export interface HudActions {
  pick(tool: Tool): void;
  pause(): void;
  speed(): void;
  /** Look at a player's hall. */
  visit(player: number): void;
  /** Hand some timber to a partner. */
  give(player: number): void;
}

/** Everything drawn over the battle: timber, clock, halls, the tray, tips and news. */
export class Hud {
  readonly root = el('div');
  readonly coach = el('div', 'panel coach');
  private timber = el('div', 'panel timber', '<b>0</b><span>timber<small></small></span>');
  private clock = el('div', 'panel clock', '<b></b><span></span>');
  private halls: HTMLButtonElement[];
  private ours = el('div', 'halls ours');
  private others = el('div', 'halls others');
  private gives = new Map<number, HTMLButtonElement>();
  private tip = el('div', 'panel tip');
  private news = el('div', 'news');
  private pieces: HTMLButtonElement[] = [];
  private fresh = el('i');
  private builds = new Map<BuildType, HTMLButtonElement>();
  private tools: Record<'axe' | 'torch', HTMLButtonElement>;
  private fast: HTMLButtonElement;
  private shown = new Map<Element, string>();
  /** The tool under the pointer in the tray, so its card can be described. */
  hovered: Tool = null;

  constructor(w: World, private sides: Side[], private named: boolean[], act: HudActions) {
    // Our side stacks up from the bottom left with you at the foot, and everyone else from the bottom right.
    const { ours, others } = this;
    this.halls = w.state.players.map(p => {
      const b = el('button', 'panel hall');
      b.style.background = panelColor(sides[p.id].livery);
      b.title = 'Look at this hall';
      b.onclick = () => { act.visit(p.id); b.blur(); };
      return b;
    });
    this.group();
    sides.forEach((s, i) => {
      if (s.side !== 'ally') return;
      const b = el('button', 'give', `Give ${GIFT} timber`);
      b.onclick = () => { act.give(i); b.blur(); };
      ours.append(b);
      this.gives.set(i, b);
    });

    const tray = el('div', 'tray'), pad = el('div', 'panel pad'), bar = el('div', 'panel works');
    const card = (tool: Exclude<Tool, null>, label: string, html: string, cls = 'card', to = bar) => {
      const b = el('button', cls, html);
      b.setAttribute('aria-label', label);
      b.onclick = () => { act.pick(tool); b.blur(); };
      b.onmouseenter = () => (this.hovered = tool);
      b.onmouseleave = () => (this.hovered = null);
      to.append(b);
      return b;
    };
    // Laid out as on a number pad, with 7 8 9 on top.
    const timer = el('div', 'fresh', '<span>Numpad</span>');
    timer.title = `A fresh ${LAY.handSize} every ${LAY.cycle} seconds, or as soon as these are used up. Without a number pad, hold Shift and press 1 to 9.`;
    timer.append(this.fresh);
    pad.append(timer);
    for (const slot of [6, 7, 8, 3, 4, 5, 0, 1, 2]) this.pieces[slot] = card({ kind: 'piece', slot }, `Span ${slot + 1}`, '', 'card span', pad);
    tray.append(pad, bar);
    BUILD_ORDER.forEach((type, i) =>
      this.builds.set(type, card({ kind: 'build', type }, BUILDS[type].name, `<em data-key="build${i + 1}">${keyText(`build${i + 1}` as Action)}</em><u>${BUILDS[type].cost}</u>${BUILD_ICONS[type]}<span>${BUILDS[type].name}</span>`)));
    bar.append(el('div', 'gap'));
    this.tools = {
      axe: card({ kind: 'axe' }, 'Axe', `<em data-key="axe">${keyText('axe')}</em>${AXE}<span>Axe</span>`, 'card tool'),
      torch: card({ kind: 'torch' }, 'Torch', `<em data-key="torch">${keyText('torch')}</em>${TORCH}<span>Torch</span>`, 'card tool'),
    };
    const corner = el('div', 'corner');
    this.fast = el('button', '', '1x');
    this.fast.title = `Game speed (${label('speed')})`;
    this.fast.onclick = () => { act.speed(); this.fast.blur(); };
    const pause = el('button', '', 'Pause');
    pause.onclick = () => { act.pause(); pause.blur(); };
    corner.append(this.fast, pause);
    this.tip.hidden = this.coach.hidden = true;
    this.root.append(this.timber, this.clock, corner, ours, others, tray, this.tip, this.coach, this.news);
  }

  /** Only touch the page when something changed. */
  private set(e: Element, html: string) {
    if (this.shown.get(e) === html) return;
    this.shown.set(e, html);
    e.innerHTML = html;
  }

  /** Put every hall's panel on the side it is on. Called again if somebody changes sides. */
  group() {
    this.sides.forEach((s, i) => { if (s.side === 'me') this.ours.prepend(this.halls[i]); else (s.side === 'ally' ? this.ours : this.others).append(this.halls[i]); });
  }

  say(text: string, good = false) {
    const d = el('div', good ? 'good' : '');
    d.textContent = text;
    this.news.append(d);
    while (this.news.children.length > 3) this.news.firstChild!.remove();
    setTimeout(() => d.remove(), 3600);
  }

  describe(html: string | null) {
    this.tip.hidden = !html;
    if (html) this.set(this.tip, html);
  }

  hit(player: number) {
    const e = this.halls[player];
    e.classList.remove('hit');
    void e.offsetWidth;
    e.classList.add('hit');
  }

  update(w: World, me: number, tool: Tool, speed: number, paused: boolean) {
    const s = w.state, p = s.players[me];
    const coming = s.trundlers.filter(t => t.owner === me && t.load > 0).length;
    this.set(this.timber.querySelector('b')!, String(p.timber));
    this.set(this.timber.querySelector('small')!, coming ? `<br>${coming} load${coming > 1 ? 's' : ''} coming` : '');
    const time = Math.floor(s.tick / TICKS), min = time / 60;
    const phase = s.tick >= w.emberAt ? 'Embers on the halls' : w.dry ? 'Dry wind' : min < 3 ? 'Reach' : min < 7 ? 'Dig in' : 'Push';
    this.set(this.clock.querySelector('b')!, `${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`);
    this.set(this.clock.querySelector('span')!, paused ? 'Paused' : phase);
    this.clock.classList.toggle('dry', w.dry);
    for (const q of s.players) {
      const { side, label } = this.sides[q.id];
      const mood = q.hall <= 0 ? 'Burnt to the ground' : q.hall < q.full * 0.25 ? 'The hall is burning' : q.hall < q.full * 0.8 ? 'A cottage is burning' : COMPANIES[q.company].name;
      const title = side === 'me' ? 'Your hall' : this.named[q.id] ? escapeHtml(label) : `${label} hall`;
      this.set(this.halls[q.id], `<b>${title}</b>: ${Math.ceil(q.hall)}<small>${mood}</small><div class="bar"><i style="width:${(q.hall / q.full) * 100}%"></i></div>`);
      this.halls[q.id].classList.toggle('gone', !q.alive);
      const give = this.gives.get(q.id);
      if (give) { give.hidden = !q.alive || !p.alive || w.hostile(q.id, p.id); give.classList.toggle('poor', p.timber < GIFT); }
    }
    this.pieces.forEach((b, i) => {
      const piece = p.hand[i];
      this.set(b, piece ? `<em>${keyText(`span${i + 1}` as Action).replace('Numpad ', '')}</em>${PIECE_ICONS[piece]}` : '');
      b.classList.toggle('used', !piece);
      b.classList.toggle('on', tool?.kind === 'piece' && tool.slot === i);
      b.classList.toggle('poor', p.timber < LAY.cost);
    });
    this.fresh.style.width = `${Math.max(0, (p.dealAt - s.tick) / secs(LAY.cycle)) * 100}%`;
    for (const [type, b] of this.builds) {
      b.classList.toggle('on', tool?.kind === 'build' && tool.type === type);
      b.classList.toggle('poor', p.timber < BUILDS[type].cost);
      b.hidden = !w.allowed(me, type);
    }
    this.tools.axe.classList.toggle('on', tool?.kind === 'axe');
    this.tools.torch.classList.toggle('on', tool?.kind === 'torch');
    this.set(this.fast, `${speed}x`);
  }
}
