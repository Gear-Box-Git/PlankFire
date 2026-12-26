import type { PieceType } from './rules';

export type Offset = readonly [x: number, z: number];
/** One way of laying a piece. cells[0] is the end that must touch your network. */
export interface Variant { cells: Offset[] }

/** Base shapes, each led in along +x. A piece with two different ends lists both. */
const SHAPES: Record<PieceType, Offset[][]> = {
  straight: [[[0, 0], [1, 0], [2, 0], [3, 0]]],
  elbow: [[[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]],
  fork: [
    [[0, 0], [1, 0], [2, 0], [2, 1], [2, -1]],
    [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],
  ],
  deck: [[[0, 0], [1, 0], [2, 0], [1, 1], [2, 1]]],
  draw: [[[0, 0], [1, 0], [2, 0], [3, 0]]],
  iron: [[[0, 0], [1, 0], [2, 0], [3, 0]]],
};

/** Which cells of a drawbridge lift. */
export const LIFTS = [1, 2];

const turn = ([x, z]: Offset, times: number): Offset => {
  for (let i = 0; i < times; i++) [x, z] = [-z, x];
  return [x + 0, z + 0];
};

function variantsOf(type: PieceType): Variant[] {
  const out: Variant[] = [];
  const seen = new Set<string>();
  for (const shape of SHAPES[type])
    for (const flip of [1, -1])
      for (let r = 0; r < 4; r++) {
        const cells = shape.map(([x, z]) => turn([x, z * flip], r));
        const key = `${cells[0]}|${cells.map(String).sort().join(';')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ cells });
      }
  return out;
}

export const VARIANTS: Record<PieceType, Variant[]> = {
  straight: variantsOf('straight'),
  elbow: variantsOf('elbow'),
  fork: variantsOf('fork'),
  deck: variantsOf('deck'),
  draw: variantsOf('draw'),
  iron: variantsOf('iron'),
};
