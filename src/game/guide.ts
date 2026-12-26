import type { Point } from '../campaign/mission';
import type { Story } from '../campaign/story';
import type { BattleView } from '../render/view';
import { el } from '../ui/hud';
import { keyed } from './keys';
import { FACES } from '../ui/faces';

/** Shows a mission as it goes: what is to be done, who is speaking, and where to look. */
export class Guide {
  readonly root = el('div', 'panel guide live');
  /** Bobs over the place a lesson is about. */
  private arrow = el('div', 'arrow');
  private goals = el('div', 'goals');
  private talk = el('div', 'talk');
  private shown = '';
  private said = '';
  private card: HTMLElement | null = null;

  constructor(private story: Story, private hud: HTMLElement) {
    this.root.append(this.goals, this.talk);
    this.arrow.hidden = this.talk.hidden = true;
    hud.append(this.root, this.arrow);
  }

  /** `holding` is whether the player has something from the tray in hand. */
  frame(view: BattleView, holding: boolean) {
    const { story } = this, now = story.current;
    const list = story.goals.map(g => `<li class="${story.met(g) ? 'met' : g === now ? 'now' : ''}">${g.text}${g.count && !story.met(g) ? ` <b>${g.count(story.stage)}</b>` : ''}</li>`).join('');
    if (list !== this.shown) { this.shown = list; this.goals.innerHTML = `<ul>${list}</ul>`; }

    const line = story.line, lesson = now?.lesson;
    const said = line ? `${line.who}|${line.text}` : lesson ? `|${lesson}` : '';
    if (said !== this.said) {
      this.said = said;
      this.talk.hidden = !said;
      this.talk.className = line ? 'talk speech' : 'talk';
      if (line) {
        const more = el('button', '', 'Next');
        more.onclick = () => { story.hush(); more.blur(); };
        this.talk.innerHTML = `${FACES[line.who].svg}<div><strong>${FACES[line.who].name}</strong><span></span></div>`;
        this.talk.querySelector('span')!.textContent = line.text;
        this.talk.append(more);
      } else this.talk.innerHTML = keyed(lesson ?? '');
    }
    this.point(now?.point?.(story.stage) ?? null, view, holding);
  }

  private point(p: Point | null, view: BattleView, holding: boolean) {
    const card = p?.card && !holding ? this.hud.querySelector<HTMLElement>(`[aria-label="${p.card}"]`) : null;
    if (card !== this.card) { this.card?.classList.remove('look'); card?.classList.add('look'); this.card = card; }
    const at = p?.cell !== undefined && (!p.card || holding) ? view.project(p.cell, 0.4) : null;
    this.arrow.hidden = !at;
    if (at) {
      this.arrow.style.left = `${Math.min(0.97, Math.max(0.03, at.u)) * 100}%`;
      this.arrow.style.top = `${Math.min(0.8, Math.max(0.1, at.v)) * 100}%`;
    }
  }
}
