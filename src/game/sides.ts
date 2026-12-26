import { COMPANIES } from '../sim/rules';
import type { World } from '../sim/world';

/** What to call somebody, seen from one player's chair. Names may have been typed by people: escape them for HTML. */
export interface Side { side: 'me' | 'ally' | 'foe'; label: string; whose: string }

export function sides(w: World, me: number, names: (string | undefined)[] = []): Side[] {
  const { players } = w.state, foes = players.filter(p => w.hostile(p.id, me)).length;
  return players.map(p => {
    const side = p.id === me ? 'me' : w.hostile(p.id, me) ? 'foe' : 'ally';
    const name = names[p.id];
    if (side === 'me') return { side, label: 'You', whose: 'Your' };
    if (name) return { side, label: name, whose: `${name}'s` };
    if (side === 'ally') return { side, label: 'Ally', whose: "Your ally's" };
    if (foes === 1) return { side, label: 'Rival', whose: 'Rival' };
    const label = COMPANIES[p.company].name.replace(/^The /, '');
    return { side, label, whose: label.endsWith('s') ? `${label}'` : `${label}'s` };
  });
}

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
