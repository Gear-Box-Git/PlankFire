import { colorName, liveries, type Livery } from './livery';
import type { World } from '../sim/world';

/** What to call somebody, seen from one player's chair. Names may have been typed by people: escape them for HTML. */
export interface Side { side: 'me' | 'ally' | 'foe'; label: string; whose: string; livery: Livery }

export function sides(w: World, me: number, names: (string | undefined)[] = []): Side[] {
  const { players } = w.state, foes = players.filter(p => w.hostile(p.id, me)).length;
  const dress = liveries(players);
  return players.map(p => {
    const livery = dress[p.id];
    const side = p.id === me ? 'me' : w.hostile(p.id, me) ? 'foe' : 'ally';
    const name = names[p.id];
    if (side === 'me') return { side, livery, label: 'You', whose: 'Your' };
    if (name) return { side, livery, label: name, whose: `${name}'s` };
    if (side === 'ally') return { side, livery, label: 'Ally', whose: "Your ally's" };
    if (foes === 1) return { side, livery, label: 'Rival', whose: 'Rival' };
    const label = colorName(livery);
    return { side, livery, label, whose: label };
  });
}

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
