import * as THREE from 'three';
import { colorOf, companyOf, type Livery } from '../game/livery';
import type { BuildType } from '../sim/rules';
import { at, Kit, scatter, shade } from './kit';

/** Every solid thing in the game, built from simple shapes in code. All facing +x. */

const WOOD = [0x94693c, 0x795230, 0xa67a49, 0x684526, 0x875d34];
const BEAM = 0x5c381d, STONE = 0x8b8f98, BARREL = 0x4a5a72, LIT = 0xffe14a;
export const DECK_Y = 0.12;

const cache = new Map<string, THREE.Group>();
function once(key: string, make: () => THREE.Group): THREE.Group {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g.clone(); // meshes are copied, geometry is shared
}

export interface TileLook { company: Livery; iron: boolean; alongZ: boolean; open: number; variant: number; deck: boolean; lifts: boolean; char: number }

/** One tile of bridge. `open` has a bit for each side with nothing joined to it (+x, +z, -x, -z). */
export function tileModel(l: TileLook): THREE.Group {
  return once(`tile ${Object.values(l)}`, () => {
    const k = new Kit(), r = scatter(l.variant * 77 + 5), team = colorOf(l.company);
    const swap = l.alongZ;
    const put = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, tilt = 0) =>
      swap ? k.box(d, h, w, z, y, x, c, [0, tilt, 0]) : k.box(w, h, d, x, y, z, c, [0, tilt, 0]);
    if (l.iron) {
      put(0.98, 0.1, 0.94, 0, 0.05, 0, 0x5d6878);
      for (const x of [-0.25, 0.25]) put(0.46, 0.05, 0.9, x, 0.11, 0, r() > 0.5 ? 0x7d899b : 0x8a95a5);
      for (const x of [-0.42, -0.06, 0.4]) for (const z of [-0.38, 0.38]) {
        const [a, b] = swap ? [z, x] : [x, z];
        k.ball(0.055, a, 0.15, b, 0xb87436, 0.7, false, 6);
      }
    } else {
      const n = 5, burnt = [1, 0.62, 0.4, 0.24][l.char];
      for (let i = 0; i < n; i++) {
        const x = -0.5 + (i + 0.5) / n;
        put(1 / n - 0.026, 0.07, 0.9 + r(0, 0.18), x, 0.08 + r(-0.016, 0.016), r(-0.045, 0.045), shade(WOOD[Math.floor(r(0, 5))], r(0.88, 1.12) * burnt), r(-0.06, 0.06));
      }
      for (const z of [-0.33, 0.33]) put(1, 0.1, 0.09, 0, 0, z, BEAM);
      if (l.lifts) for (const z of [-0.44, 0.44]) put(1, 0.05, 0.05, 0, 0.15, z, 0x8a95a5);
    }
    // Posts along the open edges, capped in the company's colour.
    const post = (x: number, z: number, big: boolean) => {
      const w = big ? 0.11 : 0.075, h = big ? 0.5 : 0.36;
      k.box(w, h, w, x, 0.02, z, l.iron ? 0x4c5563 : shade(0x5f3b20, l.char ? 0.5 : 1));
      k.ball(w * 1.02, x, h / 2 + 0.05, z, l.iron ? shade(team, 0.75) : shade(team, 1.12), 0.95, false, 6);
    };
    const sides: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    sides.forEach(([sx, sz], d) => {
      if (!(l.open & (1 << d))) return;
      const next = (d + 1) % 4;
      if (l.deck) {
        if (l.open & (1 << next)) post((sx + sides[next][0]) * 0.47, (sz + sides[next][1]) * 0.47, true);
        return;
      }
      const end = swap ? sz !== 0 : sx !== 0;
      if (end) return;
      post(sx * 0.48 + (sz ? -0.25 : 0), sz * 0.48 + (sx ? -0.25 : 0), false);
    });
    if (l.deck && l.variant % 2 === 0) k.tube(0.34, 0.26, 0.4, 0, -0.22, 0, 0x7a4a26, [0, 0, 0], 9);
    return k.build();
  });
}

/** An upturned (or floating) boat: a long clinker hull with a pale keel. `up` is 1 for a roof, -1 for a boat afloat. */
function hull(k: Kit, len: number, wide: number, tall: number, x: number, y: number, z: number, color: number, up = 1) {
  const N = 18, M = 12;
  const point = (i: number, v: number, out = 0): [number, number, number] => {
    const u = (i / N) * 2 - 1;
    const w = wide * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.3)), 0.62) + out;
    const lift = tall * 0.14 * Math.abs(u) ** 2.6; // the ends sweep up
    return [Math.cos(v) * w, up * Math.pow(Math.max(0, Math.sin(v)), 0.72) * (tall * (0.86 + 0.1 * u * u) + out) + lift, u * len];
  };
  const pos: number[] = [], tone: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], t: number) => {
    pos.push(...(up > 0 ? [...a, ...d, ...b, ...b, ...d, ...c] : [...a, ...b, ...d, ...b, ...c, ...d]));
    tone.push(t, t, t, t, t, t);
  };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const v = (j / M) * Math.PI, v2 = ((j + 1) / M) * Math.PI;
      quad(point(i, v), point(i + 1, v), point(i + 1, v2), point(i, v2), shade(color, j % 2 ? 0.94 : 1.08));
      if (j % 2 === 0 && j !== M / 2) // tarred seams between the strakes
        quad(point(i, v - 0.028, 0.012), point(i + 1, v - 0.028, 0.012), point(i + 1, v + 0.028, 0.012), point(i, v + 0.028, 0.012), shade(color, 0.36));
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  let n = 0;
  k.add(g, at(x, y, z), () => tone[n++]);
  if (up > 0)
    for (let i = 0; i < N; i++) {
      const a = point(i, Math.PI / 2), b = point(i + 1, Math.PI / 2);
      const dy = b[1] - a[1], dz = b[2] - a[2];
      k.box(0.07 + wide * 0.045, 0.11, Math.hypot(dy, dz) + 0.03, x, y + (a[1] + b[1]) / 2 + 0.03, z + (a[2] + b[2]) / 2, i % 5 === 2 ? 0xb9ab92 : 0xe2d7c2, [-Math.atan2(dy, dz), 0, 0]);
    }
}

function walls(k: Kit, w: number, h: number, d: number, x: number, z: number) {
  // Two courses of rough stone under boarded walls.
  const r = scatter(Math.round(w * 100));
  for (const [y, out] of [[0.09, 0.05], [0.26, 0.02]] as const) {
    k.box(w + out - 0.04, 0.17, d + out - 0.04, x, y, z, 0x55575e);
    for (const s of [-1, 1]) {
      for (let q = -d / 2; q < d / 2 - 0.08; ) { const l = Math.min(d / 2 - q, r(0.2, 0.42)); k.box(0.07, 0.15, l - 0.025, x + s * (w / 2 + out - 0.03), y, z + q + l / 2, shade(0x8d8f95, r(0.72, 1.12))); q += l; }
      for (let q = -w / 2; q < w / 2 - 0.08; ) { const l = Math.min(w / 2 - q, r(0.2, 0.42)); k.box(l - 0.025, 0.15, 0.07, x + q + l / 2, y, z + s * (d / 2 + out - 0.03), shade(0x8d8f95, r(0.72, 1.12))); q += l; }
    }
  }
  k.box(w * 0.94, h, d * 0.94, x, h / 2, z, 0x9c8a70);
  for (const sx of [-1, 1]) {
    for (let i = 0; i <= 4; i++) k.box(0.07, h, 0.08, x + sx * w * 0.48, h / 2, z + (i / 4 - 0.5) * d * 0.94, BEAM);
    for (let i = 0; i < 4; i += 2) k.box(0.03, h * 0.34, d * 0.1, x + sx * w * 0.485, h * 0.5, z + ((i + 0.5) / 4 - 0.5) * d * 0.94, LIT, [0, 0, 0], true);
  }
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 0, 1]) k.box(0.08, h, 0.07, x + sx * w * 0.44, h / 2, z + sz * d * 0.48, BEAM);
    k.box(w * 0.18, h * 0.34, 0.03, x + w * 0.2, h * 0.5, z + sz * d * 0.485, LIT, [0, 0, 0], true);
  }
}

/** Company paint after years of weather: a little greyer than new. Dark colours are lifted to show their seams; light ones would glare. */
const roofPaint = (team: number) => {
  const c = new THREE.Color(team).lerp(new THREE.Color(0x9a9a8c), 0.05);
  return c.multiplyScalar(1.2 - 0.9 * (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b)).getHex();
};

/** The Great Hall fills 2 x 3 tiles, long side along z, with a cottage at each end of the yard. */
export function hallModel(company: Livery, ruined = false): THREE.Group {
  return once(`hall ${company} ${ruined}`, () => {
    const k = new Kit(), team = colorOf(company);
    if (ruined) {
      k.box(1.7, 0.4, 2.8, 0, 0.2, 0, 0x55504c);
      k.box(1.4, 0.1, 2.5, 0, 0.42, 0, 0x1c1614);
      for (const [x, z, a] of [[-0.6, -0.9, 0.3], [0.5, 0.2, -0.4], [-0.3, 1, 0.8]]) k.box(0.1, 1.1, 0.1, x, 0.7, z, 0x2b1b12, [a, 0, a]);
      return k.build();
    }
    walls(k, 1.7, 1.0, 2.8, 0, 0);
    hull(k, 2.1, 1.22, 1.3, 0, 0.82, 0, roofPaint(team));
    k.tube(0.05, 0.065, 1.5, 0, 2.6, -1.0, 0x4b2f1b, [0, 0, 0], 6);
    k.ball(0.16, 0, 3.42, -1.0, 0xfff2a0, 1.3, true);
    k.box(0.03, 0.05, 0.72, 0, 3.12, -1.34, BEAM, [0.2, 0, 0]);
    k.box(0.03, 0.55, 0.58, 0, 2.82, -1.38, shade(team, 0.85), [0.2, 0, 0]);
    return k.build();
  });
}

export function cottageModel(company: Livery): THREE.Group {
  return once(`cottage ${company}`, () => {
    const k = new Kit();
    walls(k, 0.75, 0.55, 0.95, 0, 0);
    hull(k, 0.85, 0.58, 0.55, 0, 0.46, 0, roofPaint(colorOf(company)));
    return k.build();
  });
}

/** The little boats the losing town sails away in. */
export function boatModel(company: Livery): THREE.Group {
  return once(`boat ${company}`, () => {
    const k = new Kit(), team = colorOf(company);
    hull(k, 0.95, 0.52, 0.5, 0, 0.3, 0, shade(team, 1.15), -1);
    for (const [q, w] of [[-0.55, 0.62], [-0.3, 0.86], [0, 0.94], [0.3, 0.86], [0.55, 0.62]]) k.box(w, 0.04, 0.28, 0, 0.12, q, 0x6b3a22);
    for (const q of [-0.4, 0.35]) k.box(0.9, 0.05, 0.12, 0, 0.27, q, 0xa06c3a);
    k.tube(0.03, 0.04, 1.5, 0, 0.9, 0, 0x5f3b20, [0, 0, 0], 5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.62, 0.03, 0, 0.42, 0.05, 0.28, 0.42, 0.85, 0, 1.62, 0.03, 0.28, 0.42, 0.85, 0, 0.42, 0.05], 3));
    k.add(g, at(0, 0, 0), 0xd8d2c2);
    for (const z of [-0.3, 0.3]) k.ball(0.11, 0, 0.4, z, team, 1.3, false, 6);
    const boat = k.build();
    for (const m of boat.children) (m as THREE.Mesh).geometry.scale(1.4, 1.4, 1.4);
    return boat;
  });
}

/** The great flagship: whole, upright, with a mast and furled sails, and up to two wings. Along x. */
export function flagshipModel(coat: number, wings: number): THREE.Group {
  return once(`flagship ${coat} ${wings}`, () => {
    const k = new Kit(), turn = new Kit();
    hull(turn, 2.9, 1.05, 1.15, 0, 1.35, 0, 0x8a5a30, -1);
    // A painted band and a rail along both sides, and the deck between.
    for (let i = 0; i < 12; i++) {
      const u = (i + 0.5) / 6 - 1, w = 1.05 * Math.pow(1 - Math.pow(Math.abs(u), 2.4), 0.75), y = 1.35 + 0.28 * u * u;
      turn.box(w * 1.96, 0.07, 0.5, 0, y - 0.04, u * 2.9, i % 2 ? 0xa9713a : 0x96612f);
      for (const s of [-1, 1]) { turn.box(0.07, 0.26, 0.5, s * w, y + 0.08, u * 2.9, coat); turn.box(0.1, 0.05, 0.5, s * w, y + 0.24, u * 2.9, 0xe0c27a); }
    }
    turn.box(1.3, 0.75, 0.9, 0, 1.95, 2.05, 0x7a4a26);
    turn.box(1.45, 0.1, 1.05, 0, 2.36, 2.05, coat);
    for (const x of [-0.4, 0, 0.4]) turn.box(0.2, 0.24, 0.04, x, 1.98, 2.52, LIT, [0, 0, 0], true);
    turn.tube(0.05, 0.08, 1.4, 0, 1.95, -3.2, 0x5f3b20, [-1.1, 0, 0], 6);
    for (const [z, h] of [[-1.3, 2.7], [0.5, 3.3]]) {
      turn.tube(0.06, 0.09, h, 0, 1.3 + h / 2, z, 0x5f3b20, [0, 0, 0], 7);
      for (const f of [0.55, 0.88]) {
        turn.tube(0.045, 0.045, 1.9, 0, 1.3 + h * f, z, 0x5f3b20, [0, 0, Math.PI / 2], 6);
        turn.tube(0.12, 0.12, 1.6, 0, 1.2 + h * f, z, 0xe6dcc6, [0, 0, Math.PI / 2], 7);
      }
      turn.box(0.03, 0.26, 0.6, 0, 1.3 + h + 0.12, z + 0.3, coat);
    }
    // Props under the keel, until she can hold herself up.
    if (wings < 2) for (const z of [-1.4, 0, 1.4]) for (const s of [-1, 1]) turn.box(0.1, 1.2, 0.1, s * 0.75, 0.5, z, 0x4b2f1b, [0, 0, s * 0.45]);
    // Wings of new wood and sailcloth.
    for (let n = 0; n < wings; n++) {
      const s = n ? -1 : 1;
      for (let i = 0; i < 5; i++) {
        turn.box(1.9 - i * 0.16, 0.05, 0.34, s * (1.75 - i * 0.05), 1.75 + i * 0.03, -0.95 + i * 0.4, i % 2 ? 0xefe6d0 : 0xe0d3b4, [0, s * 0.12, s * 0.28]);
      }
      turn.tube(0.05, 0.07, 2.1, s * 1.8, 1.82, -1.15, 0xb98045, [0, s * 0.12, s * (0.28 - Math.PI / 2)], 6);
    }
    const g = turn.build();
    g.rotation.y = Math.PI / 2;
    const out = k.build();
    out.add(g);
    return out;
  });
}

/** A stripped ship: the shell of a hull with its ribs standing out of it, whole on the far side and broken down on the near one. */
export function wreckModel(variant: number): THREE.Group {
  return once(`wreck ${variant}`, () => {
    const k = new Kit(), r = scatter(variant * 31 + 9);
    const LEN = 1.62, N = 16;
    // A point on the shell: u runs from stern to bow, h is the height up the side, which leans out as it rises.
    const point = (u: number, h: number, side: number, inside = 0): THREE.Vector3 => {
      const w = 0.6 * Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.2), 0.7);
      const lean = 0.42 * Math.sqrt(Math.max(0, h) / 0.8) * (1 - Math.abs(u) ** 3);
      return new THREE.Vector3(u * LEN * (1 + h * 0.1), h, side * Math.max(0, w + lean - inside));
    };
    const tall = (u: number, side: number) => (side < 0 ? 0.6 + 0.08 * u * u : 0.17 + 0.42 * Math.abs(u) ** 3);
    const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number, d: number, tone: number) => {
      const mid = a.clone().add(b).multiplyScalar(0.5), way = b.clone().sub(a), long = way.length();
      const m = new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()), new THREE.Vector3(1, 1, 1));
      k.add(new THREE.BoxGeometry(w, long, d), m, tone);
    };
    const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, tone: number) => {
      for (const t of [[a, b, c], [a, c, d], [a, c, b], [a, d, c]]) k.add(new THREE.BufferGeometry().setFromPoints(t), at(0, 0, 0), tone); // seen from both sides
    };
    for (const side of [-1, 1]) {
      const rows = side < 0 ? 5 : 2;
      for (let i = 0; i < N; i++) {
        const u = (i / N) * 2 - 1, u2 = ((i + 1) / N) * 2 - 1;
        for (let j = 0; j < rows; j++) {
          if (r() < (j === rows - 1 ? 0.28 : 0.03)) continue; // sprung planks
          const lo = j / rows + 0.02, hi = (j + 1) / rows, a = tall(u, side), b = tall(u2, side);
          quad(point(u, a * lo, side), point(u2, b * lo, side), point(u2, b * hi, side), point(u, a * hi, side), shade(WOODY[(j + Math.floor(i / 4)) % 3], r(0.85, 1.15)));
        }
      }
      for (let i = 1; i < 11; i++) {
        const u = (i / 11) * 2 - 1, top = tall(u, side) + r(0.09, 0.17);
        for (let q = 0; q < 3; q++) beam(point(u, (top * q) / 3, side, 0.03), point(u, (top * (q + 1)) / 3 + 0.02, side, 0.02), 0.06, 0.06, 0x2c1b16);
      }
      // The rail along the top.
      for (let i = 0; i < N; i++) {
        const u = (i / N) * 2 - 1, u2 = ((i + 1) / N) * 2 - 1;
        if (side < 0 || Math.abs(u + u2) > 0.9) beam(point(u, tall(u, side), side), point(u2, tall(u2, side), side), 0.05, 0.05, 0x6b4226);
      }
    }
    // What is left of the bottom boards, running in under the far side.
    for (let i = 1; i < N - 1; i++) {
      const u = (i / N) * 2 - 1, u2 = ((i + 1) / N) * 2 - 1;
      for (let j = 0; j < 2; j++) {
        if (r() < 0.12 + j * 0.3) continue;
        const inside = (h: number, v: number) => point(v, 0, -1).multiply(new THREE.Vector3(1, 1, 1 - h)).setY(0.05 - h * 0.05);
        quad(inside(j * 0.28, u), inside(j * 0.28, u2), inside((j + 0.94) * 0.28, u2), inside((j + 0.94) * 0.28, u), shade(WOODY[(i + j) % 3], r(0.7, 0.95)));
      }
    }
    for (const u of [-1, 1]) beam(point(u * 0.98, 0, 1), point(u * 1.03, 0.78, 1), 0.11, 0.11, 0x3a241a);
    k.tube(0.055, 0.075, 1.7, 0.35, 0.3, 0.5, 0xa87038, [1.25, 0.2, 0.3], 7);
    return k.build();
  });
}
const WOODY = [0x6a4730, 0x573826, 0x7b5438];

/** Logs roped together: what a trundler pushes, and what lies beside a wreck. */
export function logsModel(): THREE.Group {
  return once('logs', () => {
    const k = new Kit();
    for (const [y, z] of [[0.12, -0.13], [0.12, 0.13], [0.33, 0]]) k.tube(0.13, 0.13, 0.62, 0, y, z, (_, yy) => (Math.abs(yy) > 0.3 ? 0xdba968 : 0xa87038), [0, 0, Math.PI / 2], 8);
    k.add(new THREE.TorusGeometry(0.27, 0.022, 4, 12), at(0, 0.2, 0, [0, Math.PI / 2, 0]), 0xe6dcc6);
    return k.build();
  });
}

export function trundlerModel(company: Livery): THREE.Group {
  return once(`trundler ${company}`, () => {
    const k = new Kit(), team = colorOf(company);
    for (let i = 0; i < 5; i++) {
      const r = [0.13, 0.18, 0.2, 0.18, 0.12][i];
      k.tube(r, r, 0.095, -0.2 + i * 0.095, 0.19, 0, i % 2 ? 0x3a2a1e : team, [0, 0, Math.PI / 2], 9);
    }
    k.ball(0.11, 0.3, 0.17, 0, 0x2c2018, 1, false, 7);
    for (const z of [-0.07, 0.07]) k.ball(0.035, 0.38, 0.22, z, 0xfff2c0, 1, true, 5);
    for (const x of [-0.12, 0.05, 0.2]) k.box(0.03, 0.03, 0.52, x, 0.06, 0, 0x2c2018);
    return k.build();
  });
}

export function personModel(company: Livery): THREE.Group {
  return once(`person ${company}`, () => {
    const k = new Kit(), team = colorOf(company);
    k.tube(0.1, 0.17, 0.34, 0, 0.17, 0, team, [0, 0, 0], 9);
    k.ball(0.12, 0, 0.3, 0, team, 1, false, 7);
    k.ball(0.095, 0.01, 0.43, 0, 0xe2b48a, 1, false, 7);
    for (const z of [-0.15, 0.15]) k.tube(0.035, 0.04, 0.2, 0.05, 0.32, z, team, [z > 0 ? 0.7 : -0.7, 0, -0.5], 5);
    if (companyOf(company) === 'ironwrights') {
      k.tube(0.21, 0.23, 0.035, 0, 0.5, 0, 0xe9dfc6, [0, 0, 0], 12);
      k.tube(0.05, 0.11, 0.12, 0, 0.56, 0, 0xe9dfc6, [0, 0, 0], 9);
    } else if (companyOf(company) === 'tallow') {
      k.ball(0.115, 0, 0.49, 0, shade(team, 0.95), 0.8, false, 7);
      k.ball(0.035, 0, 0.6, 0, 0x8a4a2a, 1, false, 5);
    } else {
      k.tube(0.19, 0.2, 0.035, 0, 0.49, 0, 0xe9dfc6, [0, 0, 0], 12);
      k.tube(0.085, 0.1, 0.3, 0, 0.65, 0, team, [0, 0, 0], 9);
      k.ball(0.085, 0, 0.8, 0, team, 0.7, false, 7);
    }
    return k.build();
  });
}

/** A build in two parts: the base stays put; the part named 'turret' swings and recoils. */
export function buildModel(type: BuildType, company: Livery): THREE.Group {
  const out = new THREE.Group();
  const team = colorOf(company);
  const base = once(`${type} base ${company}`, () => {
    const k = new Kit();
    if (type === 'swivel') {
      k.tube(0.42, 0.44, 0.1, 0, 0.05, 0, STONE, [0, 0, 0], 14);
      k.tube(0.33, 0.36, 0.12, 0, 0.14, 0, team, [0, 0, 0], 14);
      k.tube(0.07, 0.09, 0.36, 0, 0.36, 0, 0x8a5a2c, [0, 0, 0], 7);
    } else if (type === 'firepot') {
      k.tube(0.45, 0.47, 0.13, 0, 0.065, 0, team, [0, 0, 0], 14);
      for (const [x, y, z] of [[-0.38, 0.1, 0.38], [-0.24, 0.1, 0.46], [-0.33, 0.24, 0.42]]) {
        k.ball(0.09, x, y, z, 0x2a1d18, 1, false, 7);
        k.ball(0.04, x, y + 0.08, z, LIT, 1, true, 5);
      }
    } else if (type === 'palisade') {
      const r = scatter(3);
      for (let i = 0; i < 6; i++) {
        const h = 0.92 + r(-0.07, 0.07);
        k.box(0.09, h, 0.155, 0.36, h / 2, -0.42 + i * 0.168, WOOD[Math.floor(r(0, 5))]);
      }
      for (const y of [0.28, 0.7]) k.box(0.05, 0.08, 1, 0.29, y, 0, 0x4c5563);
      for (const z of [-0.28, 0.28]) k.box(0.62, 0.07, 0.07, 0.05, 0.3, z, BEAM, [0, 0, 0.85]);
    } else if (type === 'pump') {
      k.box(0.72, 0.3, 0.52, 0, 0.3, 0, team);
      k.box(0.76, 0.05, 0.56, 0, 0.46, 0, shade(team, 0.75));
      for (const x of [-0.25, 0.25]) for (const z of [-0.3, 0.3]) k.tube(0.14, 0.14, 0.06, x, 0.14, z, 0x7a4a26, [Math.PI / 2, 0, 0], 9);
      k.ball(0.18, 0, 0.5, 0, 0x9fb4cc, 0.9);
      k.box(0.05, 0.3, 0.05, -0.05, 0.72, 0, BEAM);
    } else if (type === 'magazine') {
      k.tube(0.36, 0.38, 0.36, 0, 0.18, 0, 0x7d8896, [0, 0, 0], 11);
      k.box(0.05, 0.24, 0.16, 0.36, 0.14, 0, BEAM);
      k.add(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), at(0, 0.34, 0).scale(new THREE.Vector3(1, 0.68, 1)), team);
      k.ball(0.07, 0, 0.7, 0, 0xc9a26a, 1, false, 6);
      for (const [x, z] of [[-0.38, 0.36], [-0.2, 0.46]]) k.tube(0.1, 0.1, 0.22, x, 0.11, z, 0x8a5a2c, [0, 0, 0], 8);
    } else if (type === 'kite') {
      k.tube(0.42, 0.45, 0.1, 0, 0.05, 0, team, [0, 0, 0], 14);
      k.tube(0.07, 0.09, 0.4, 0, 0.3, 0, 0xb98045, [0, 0, 0], 7);
      for (const [x, z] of [[-0.3, -0.24], [-0.16, -0.36], [-0.34, -0.06]]) {
        k.ball(0.085, x, 0.17, z, 0x2a1d18, 1, false, 7);
        k.box(0.025, 0.08, 0.025, x, 0.27, z, 0xe6dcc6);
      }
    } else {
      // Long Tom's carriage never turns, so it all goes in the base except the barrel, which recoils.
      for (const z of [-0.2, 0.2]) k.box(0.86, 0.2, 0.09, -0.08, 0.26, z, team);
      for (const z of [-0.2, 0.2]) k.box(0.9, 0.05, 0.11, -0.08, 0.37, z, 0xb98045);
      for (const x of [-0.38, 0.22]) for (const z of [-0.29, 0.29]) k.tube(0.14, 0.14, 0.08, x, 0.14, z, 0x7a4a26, [Math.PI / 2, 0, 0], 9);
    }
    return k.build();
  });
  const turret = once(`${type} turret ${company}`, () => {
    const k = new Kit(), side: [number, number, number] = [0, 0, -Math.PI / 2];
    if (type === 'swivel') {
      k.tube(0.095, 0.14, 0.84, 0.22, 0.6, 0, 0xc98f4c, side, 10);
      k.tube(0.125, 0.12, 0.09, 0.65, 0.6, 0, 0xa9713a, side, 10);
      k.tube(0.07, 0.07, 0.02, 0.697, 0.6, 0, 0x1c1410, side, 8);
      k.ball(0.14, -0.21, 0.6, 0, 0xa9713a);
    } else if (type === 'longtom') {
      k.tube(0.14, 0.21, 1.5, 0.3, 0.53, 0, BARREL, side, 12);
      k.tube(0.185, 0.175, 0.13, 1.03, 0.53, 0, shade(BARREL, 0.88), side, 12);
      k.tube(0.12, 0.12, 0.02, 1.095, 0.53, 0, 0x14161c, side, 10);
      for (const [x, q] of [[0.55, 0.178], [-0.05, 0.208]]) k.tube(q, q, 0.05, x, 0.53, 0, shade(BARREL, 0.8), side, 12);
      k.ball(0.21, -0.46, 0.53, 0, BARREL);
      k.ball(0.07, -0.68, 0.53, 0, shade(BARREL, 0.8), 1, false, 6);
      k.box(0.11, 0.08, 0.52, -0.16, 0.73, 0, 0xc98f4c);
      for (const z of [-0.23, 0.23]) k.box(0.09, 0.3, 0.06, -0.16, 0.58, z, 0xc98f4c);
    } else if (type === 'firepot') {
      const tip: [number, number, number] = [0, 0, -0.42];
      k.box(0.5, 0.12, 0.5, 0, 0.19, 0, 0x8a5a2c);
      k.tube(0.3, 0.34, 0.55, 0.06, 0.46, 0, BARREL, tip, 12);
      k.tube(0.35, 0.33, 0.13, 0.17, 0.72, 0, shade(BARREL, 0.85), tip, 12);
      k.ball(0.25, 0.2, 0.76, 0, LIT, 0.7, true);
    } else if (type === 'pump') {
      k.box(0.95, 0.05, 0.06, -0.05, 0.86, 0, 0xc98f4c, [0, 0, 0.14]);
      k.tube(0.035, 0.06, 0.4, 0.42, 0.66, 0, 0xc98f4c, [0, 0, -0.9], 6);
    } else if (type === 'kite') {
      // A reel of string between two caps, with a crank.
      k.ball(0.2, 0, 0.62, 0, team);
      k.tube(0.215, 0.215, 0.1, 0, 0.62, 0, CREAM, [Math.PI / 2, 0, 0], 12);
      k.tube(0.02, 0.02, 0.2, 0, 0.62, 0.24, 0x2c2018, [Math.PI / 2, 0, 0], 5);
      k.box(0.04, 0.17, 0.04, 0, 0.68, 0.33, 0x2c2018);
      k.tube(0.03, 0.045, 0.16, 0.06, 0.86, 0, 0x2c2018, [0, 0, -0.4], 6);
    }
    return k.build();
  });
  turret.name = 'turret';
  out.add(base, turret);
  return out;
}

const CREAM = 0xe9dfc6, CLOTH = 0xcfc8b4;

/** A diamond of four cloth panels on crossed sticks, nose toward +x, with a tail of bows. */
export function kiteModel(company: Livery): THREE.Group {
  return once(`kite ${company}`, () => {
    const k = new Kit(), team = colorOf(company);
    const nose = [0.62, 0, 0], tail = [-0.78, 0, 0], left = [0.1, 0.1, -0.62], right = [0.1, 0.1, 0.62], keel = [0.1, -0.12, 0];
    const panel = (a: number[], b: number[], color: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...keel, ...b, ...a, ...keel], 3)); // both faces
      k.add(g, at(0, 0, 0), color);
    };
    panel(nose, right, team); panel(right, tail, CLOTH); panel(tail, left, shade(team, 0.86)); panel(left, nose, CLOTH);
    k.box(1.4, 0.03, 0.035, -0.08, 0.0, 0, BEAM);
    for (const s of [-1, 1]) k.box(0.035, 0.03, 0.64, 0.1, 0.03, s * 0.31, BEAM, [-s * 0.17, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const x = -0.92 - i * 0.17, y = -0.05 - i * 0.05, z = Math.sin(i * 1.4) * 0.07;
      k.box(0.17, 0.02, 0.02, x + 0.05, y + 0.01, z, CREAM);
      k.ball(0.055, x, y, z, i % 2 ? CREAM : team, 1, false, 6);
    }
    const kite = k.build();
    for (const m of kite.children) (m as THREE.Mesh).geometry.scale(1.25, 1.25, 1.25);
    return kite;
  });
}

export function scrapModel(): THREE.Group {
  return once('scrap', () => {
    const k = new Kit(), r = scatter(41);
    for (let i = 0; i < 7; i++) k.box(0.45, 0.06, 0.1, r(-0.2, 0.2), 0.06 + i * 0.03, r(-0.2, 0.2), WOOD[i % 5], [r(-0.3, 0.3), r(0, 3), r(-0.3, 0.3)]);
    k.tube(0.13, 0.13, 0.06, 0.15, 0.2, 0.12, 0x7a4a26, [1.1, 0, 0.3], 9);
    return k.build();
  });
}
