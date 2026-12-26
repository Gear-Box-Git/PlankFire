import { describe, expect, it } from 'vitest';
import { sides } from '../src/game/sides';
import { World } from '../src/sim/world';

const duel = () => World.create({ seed: 3, players: [{ company: 'ironwrights' }, { company: 'tallow' }] });

describe('who is who', () => {
  it('is told from the chair of the person at the screen', () => {
    const w = duel();
    expect(sides(w, 0).map(s => s.side)).toEqual(['me', 'foe']);
    expect(sides(w, 1).map(s => s.label)).toEqual(['Rival', 'You']);
    expect(sides(w, 0, [undefined, 'Moss'])[1].whose).toBe("Moss's");
  });
});

describe('a hall burning down', () => {
  it('is told before the end of the war', () => {
    const w = duel();
    w.state.players[1].hall = 0;
    w.step();
    expect(w.drain().filter(e => e.e === 'hallfell' || e.e === 'over')).toEqual([{ e: 'hallfell', player: 1 }, { e: 'over', winner: 0 }]);
  });
});
