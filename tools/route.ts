import { VARIANTS } from '../src/sim/pieces';
import type { Command } from '../src/sim/state';
import type { World } from '../src/sim/world';

/** The span that brings a player's bridge nearest to a place, or null. For checking that a mission can be done. */
export function toward(w: World, player: number, goal: number): Command | null {
  const team = w.team(player), me = w.state.players[player];
  const far = (c: number) => Math.abs(w.x(c) - w.x(goal)) + Math.abs(w.z(c) - w.z(goal));
  let now = Infinity, best: Command | null = null;
  w.supply[team].forEach((on, c) => { if (on) now = Math.min(now, far(c)); });
  let score = now - 0.5;
  me.hand.forEach((h, slot) => {
    if (!h.piece) return;
    VARIANTS[h.piece].forEach((_, variant) => {
      for (let cell = 0; cell < w.state.tiles.length; cell++) {
        if (far(cell) > now + 1) continue;
        const cells = w.canLay(player, h.piece!, variant, cell);
        if (!cells?.length) continue;
        const next = Math.min(...cells.map(far));
        if (next < score) { score = next; best = { do: 'lay', slot, variant, cell }; }
      }
    });
  });
  return best ?? { do: 'discard', slot: Math.max(0, me.hand.findIndex(h => h.piece)) };
}
