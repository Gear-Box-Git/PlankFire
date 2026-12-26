import type { Sound } from '../audio/sound';
import { newId, type Battle, type BattlePlan } from '../game/battle';
import type { Feed } from '../game/feed';
import type { Save, SavedBattle } from '../game/saves';
import { el } from '../ui/hud';

/** A screen fills an empty sheet. It is run again whenever the person comes back to it, so it always shows the latest. */
export type Screen = (sheet: HTMLElement, m: Menus) => void;

/**
 * A way to play, with a button on the main menu. Add yours to `MODES` in modes.ts.
 * A battle belongs to the mode named by `plan.mode`, also after it is saved and loaded, so keep
 * what `ended` needs inside the plan as plain data.
 */
export interface Mode {
  id: string;
  name: string;
  blurb: string;
  /** Opened from the main menu. Call `m.start(plan)` when the person is ready. */
  open: Screen;
  /** The moment one of this mode's battles is decided, before the end screen: record the result here. */
  finished?: (battle: Battle, won: boolean) => void;
  /** Shown when one of this mode's battles is over. Without it, the usual end screen is. */
  ended?: (battle: Battle, won: boolean) => Screen;
  /** Other people are in this battle: it cannot be paused, saved or restarted. */
  live?: boolean;
  /** What a saved battle is called in the list. */
  saveName?: (battle: Battle) => string;
  /** The person walked out of a battle before it was over. */
  left?: (battle: Battle) => void;
}

export interface Host {
  sound: Sound;
  battle(): Battle;
  mode(battle: Battle): Mode;
  start(plan: BattlePlan, saved?: SavedBattle, feed?: Feed): void;
  /** Show two computers fighting behind the main menu. */
  demo(): void;
}

/** The pile of open screens over the battle, and the only thing that opens or closes one. */
export class Menus {
  private pile: Screen[] = [];
  private cover: HTMLElement | null = null;
  private leave: (() => void)[] = [];
  private grabbed: ((e: KeyboardEvent | null) => void) | null = null;

  constructor(private root: HTMLElement, readonly host: Host, private title: Screen) {
    addEventListener('keydown', e => { if (this.cover) this.key(e); }, true);
  }

  get isOpen() { return !!this.cover; }
  /** Is the main menu's show fight behind us, rather than somebody's battle? */
  get atHome() { return !!this.host.battle().plan.watch; }

  /** Put a screen on top. */
  open(screen: Screen) { this.pile.push(screen); this.draw(); }
  /** Swap the top screen for another, so that Back skips it. */
  replace(screen: Screen) { this.pile.pop(); this.open(screen); }
  /** Build the top screen again. */
  refresh() { this.draw(); }

  /** Close the top screen. Under the last one is the battle. */
  back() {
    if (this.pile.length === 1 && this.atHome) return;
    if (this.pile.length === 1 && this.host.battle().shown) return this.home(); // the end screen: there is no battle to go back to
    this.pile.pop();
    this.draw();
    if (!this.cover) this.host.battle().paused = false;
  }

  /** Close everything and go to the main menu, leaving any battle. */
  home() {
    this.pile = [];
    this.draw();
    this.host.demo();
    this.open(this.title);
  }

  close() { this.pile = []; this.draw(); }

  /** Begin a battle. One with other people in it gets its orders from a `feed`. */
  start(plan: BattlePlan, feed?: Feed) { this.close(); this.host.start(plan, undefined, feed); }

  /** Go on with a saved battle. One kept on purpose becomes a battle of its own, so that it never replaces a later autosave. */
  resume(save: Save) {
    this.close();
    this.host.start(save.battle.plan, save.auto ? save.battle : { ...save.battle, id: newId() });
  }

  /** Hand the next key press to `f` instead of the menu; null if the screen goes away first. */
  grab(f: (e: KeyboardEvent | null) => void) { const was = this.grabbed; this.grabbed = f; was?.(null); }

  /** Stop waiting for that key. */
  ungrab() { const was = this.grabbed; this.grabbed = null; was?.(null); }

  /** Call `f` when the screen being built goes away or is rebuilt: to hang up a call, stop a timer. */
  onLeave(f: () => void) { this.leave.push(f); }

  private draw() {
    this.grabbed = null;
    for (const f of this.leave.splice(0)) f();
    this.cover?.remove();
    this.cover = null;
    const screen = this.pile.at(-1);
    if (!screen) return;
    const cover = el('div', this.atHome ? 'cover title' : 'cover'), sheet = el('div', 'sheet');
    this.cover = cover;
    sheet.setAttribute('role', 'dialog');
    cover.append(sheet);
    this.root.append(cover);
    screen(sheet, this);
    if (this.cover !== cover) return; // the screen moved on while it was being built
    (sheet.querySelector<HTMLElement>('[data-first]') ?? this.stops()[0])?.focus({ preventScroll: true });
  }

  private stops = () => [...this.cover!.querySelectorAll<HTMLElement>('button:not(:disabled), input, select')];

  private key(e: KeyboardEvent) {
    if (this.grabbed) {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'AltGraph'].includes(e.key)) return;
      const f = this.grabbed;
      this.grabbed = null;
      f(e);
      return;
    }
    const typing = e.target instanceof HTMLInputElement;
    // A key held down must not run on through whatever opens next.
    if (e.repeat && !typing && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.back(); return; }
    if (e.key === 'Tab') {
      // Keep the keyboard inside the menu.
      const all = this.stops(), at = all.indexOf(document.activeElement as HTMLElement);
      if (at < 0 || at === (e.shiftKey ? 0 : all.length - 1)) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0)?.focus(); }
    } else if (!(e.target instanceof HTMLSelectElement) && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || (!typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')))) {
      e.preventDefault();
      const all = this.stops(), at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : all.length - (at < 0 ? 0 : 1))) % all.length]?.focus();
    }
  }

  // ---- parts for building screens ----

  button(text: string, act: () => void, cls = '') {
    const b = el('button', cls);
    b.textContent = text;
    b.onclick = () => { this.host.sound.wake(); this.host.sound.click(); act(); };
    return b;
  }

  /** A line of buttons. */
  row(...items: HTMLElement[]) {
    const r = el('div', 'row');
    r.append(...items);
    return r;
  }

  /** The usual way out of a screen. */
  backButton(text = 'Back') { return this.button(text, () => this.back()); }

  /** A heading over a line of choices, one of which is on. `note` explains the choice below it. Send it a `repaint` event if the choice changes elsewhere. */
  pick<T extends string | number | boolean>(label: string, options: readonly (readonly [T, string])[], now: () => T, set: (v: T) => void, note?: (v: T) => string) {
    const box = el('div', 'pick'), blurb = el('p');
    const paint = () => {
      buttons.forEach((b, i) => { const on = options[i][0] === now(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      if (note) blurb.textContent = note(now());
    };
    box.addEventListener('repaint', paint);
    const buttons = options.map(([v, text]) => this.button(text, () => { set(v); paint(); }));
    const head = el('h3');
    head.textContent = label;
    box.append(head, this.row(...buttons));
    if (note) box.append(blurb);
    paint();
    return box;
  }

  slider(label: string, now: number, set: (v: number) => void, min = 0, max = 1, step = 0.05) {
    const l = el('label'), i = el('input');
    l.textContent = label;
    Object.assign(i, { type: 'range', min: String(min), max: String(max), step: String(step), value: String(now) });
    i.oninput = () => set(Number(i.value));
    l.append(i);
    return l;
  }
}

/** A heading made of plain text, safe for names people typed. */
export function heading(text: string) {
  const h = el('h2');
  h.textContent = text;
  return h;
}
