import { edge } from '../sim/map';
import { range } from '../sim/rng';
import type { GameMap, Island } from '../sim/state';

/** One island of a mission. `home` is the player whose hall stands on it. */
export interface Isle { x: number; z: number; r: number; home?: number; timber?: number }

/** A map laid out by hand. Unlike the scattered ones it need not be the same from both sides. */
export function isles(name: string, size: number, list: Isle[], seed = 1): GameMap {
  const rng = { s: seed };
  const islands = list.map((l, id): Island => ({
    id, x: l.x, z: l.z, r: l.r, home: l.home ?? -1, wreck: null,
    wobble: [range(rng, 0, 6.28), range(rng, 0, 6.28), range(rng, 0, 6.28)],
  }));
  const ground = new Array<number>(size * size).fill(-1), solid: number[] = [];
  const halls: GameMap['halls'] = [];
  for (const i of islands) {
    for (let z = 0; z < size; z++)
      for (let x = 0; x < size; x++)
        if (Math.hypot(x - i.x, z - i.z) <= edge(i, Math.atan2(z - i.z, x - i.x))) ground[z * size + x] = i.id;
    const at = i.z * size + i.x, timber = list[i.id].timber ?? 0;
    if (i.home >= 0) {
      // As on scattered maps: three tiles by two with a cottage at each end, turned about on the far side.
      const far = i.x > size / 2;
      const first = at - 1 - (far ? 0 : size);
      const cells = [0, 1, 2, size, size + 1, size + 2].map(c => first + c);
      const row = far ? first + size : first;
      const cottages = [row - 1, row + 3];
      halls[i.home] = { island: i.id, cells, cottages, door: cells[far ? 3 : 2] };
      solid.push(...cells, ...cottages);
    } else if (timber) {
      i.wreck = { cell: at, timber, max: timber };
      solid.push(at - 1, at, at + 1);
    }
  }
  return { name, size, islands, ground, solid, halls };
}
