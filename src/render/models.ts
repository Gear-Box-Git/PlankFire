import * as THREE from 'three';
import type { BuildType, CompanyId } from '../sim/rules';
import { COMPANIES } from '../sim/rules';
import { at, Kit, scatter, shade } from './kit';

/** Every solid thing in the game, built from simple shapes in code. All facing +x. */

const WOOD = [0xa9713a, 0x96612f, 0xb98045, 0x885528, 0xa0692f];
const BEAM = 0x5c381d, STONE = 0x8b8f98, BARREL = 0x4a5a72, LIT = 0xffe14a;
export const DECK_Y = 0.12;

const cache = new Map<string, THREE.Group>();
function once(key: string, make: () => THREE.Group): THREE.Group {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g.clone(); // meshes are copied, geometry is shared
}

export interface TileLook { company: CompanyId; iron: boolean; alongZ: boolean; open: number; variant: number; deck: boolean; lifts: boolean }

/** One tile of bridge. `open` has a bit for each side with nothing joined to it (+x, +z, -x, -z). */
export function tileModel(l: TileLook): THREE.Group {
  return once(`tile ${Object.values(l)}`, () => {
    const k = new Kit(), r = scatter(l.variant * 77 + 5), team = COMPANIES[l.company].color;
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
      const n = 4;
      for (let i = 0; i < n; i++) {
        const x = -0.5 + (i + 0.5) / n;
        put(1 / n - 0.025, 0.07, 0.92 + r(0, 0.12), x, 0.08 + r(-0.012, 0.012), r(-0.03, 0.03), WOOD[Math.floor(r(0, 5))], r(-0.05, 0.05));
      }
      for (const z of [-0.33, 0.33]) put(1, 0.1, 0.09, 0, 0, z, BEAM);
      if (l.lifts) for (const z of [-0.44, 0.44]) put(1, 0.05, 0.05, 0, 0.15, z, 0x8a95a5);
    }
    // Posts along the open edges, capped in the company's colour.
    const post = (x: number, z: number, big: boolean) => {
      const w = big ? 0.11 : 0.075, h = big ? 0.5 : 0.36;
      k.box(w, h, w, x, 0.02, z, l.iron ? 0x4c5563 : 0x5f3b20);
      k.ball(w * 1.02, x, h / 2 + 0.05, z, l.iron ? shade(team, 0.75) : team, 0.95, false, 6);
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

/** An upturned (or floating) boat: a long hull with a pale keel. `up` is 1 for a roof, -1 for a boat afloat. */
function hull(k: Kit, len: number, wide: number, tall: number, x: number, y: number, z: number, color: number, up = 1) {
  const N = 14, M = 10;
  const pos: number[] = [], tone: number[] = [];
  const point = (i: number, j: number): [number, number, number] => {
    const u = (i / N) * 2 - 1, v = (j / M) * Math.PI;
    const w = wide * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.75);
    const sag = tall * (0.12 * u * u); // the ends sweep up
    const h = tall * (0.82 + 0.3 * u * u);
    return [Math.cos(v) * w, up * (Math.pow(Math.sin(v), 0.8) * h) + sag * (up > 0 ? 1 : 2), u * len];
  };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const a = point(i, j), b = point(i + 1, j), c = point(i + 1, j + 1), d = point(i, j + 1);
      pos.push(...(up > 0 ? [...a, ...d, ...b, ...b, ...d, ...c] : [...a, ...b, ...d, ...b, ...c, ...d]));
      const t = shade(color, j % 2 ? 0.86 : 1.08);
      tone.push(t, t, t, t, t, t);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  let n = 0;
  k.add(g, at(x, y, z), () => tone[n++]);
  if (up > 0)
    for (let i = 0; i < N; i++) {
      const a = point(i, M / 2), b = point(i + 1, M / 2);
      const dy = b[1] - a[1], dz = b[2] - a[2];
      k.box(0.09, 0.09, Math.hypot(dy, dz) + 0.02, x, y + (a[1] + b[1]) / 2 + 0.03, z + (a[2] + b[2]) / 2, 0xd9cdb8, [-Math.atan2(dy, dz), 0, 0]);
    }
}

function walls(k: Kit, w: number, h: number, d: number, x: number, z: number) {
  k.box(w, 0.22, d, x, 0.11, z, 0x777a80);
  k.box(w * 0.94, h, d * 0.94, x, h / 2, z, 0xb7a68a);
  for (const sx of [-1, 1]) {
    for (let i = 0; i <= 4; i++) k.box(0.07, h, 0.08, x + sx * w * 0.48, h / 2, z + (i / 4 - 0.5) * d * 0.94, BEAM);
    for (let i = 0; i < 4; i += 2) k.box(0.03, h * 0.34, d * 0.1, x + sx * w * 0.485, h * 0.5, z + ((i + 0.5) / 4 - 0.5) * d * 0.94, LIT, [0, 0, 0], true);
  }
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 0, 1]) k.box(0.08, h, 0.07, x + sx * w * 0.44, h / 2, z + sz * d * 0.48, BEAM);
    k.box(w * 0.18, h * 0.34, 0.03, x + w * 0.2, h * 0.5, z + sz * d * 0.485, LIT, [0, 0, 0], true);
  }
}

/** The Great Hall fills 2 x 3 tiles, long side along z, with a cottage at each end of the yard. */
export function hallModel(company: CompanyId, ruined = false): THREE.Group {
  return once(`hall ${company} ${ruined}`, () => {
    const k = new Kit(), team = COMPANIES[company].color;
    if (ruined) {
      k.box(1.7, 0.4, 2.8, 0, 0.2, 0, 0x55504c);
      k.box(1.4, 0.1, 2.5, 0, 0.42, 0, 0x1c1614);
      for (const [x, z, a] of [[-0.6, -0.9, 0.3], [0.5, 0.2, -0.4], [-0.3, 1, 0.8]]) k.box(0.1, 1.1, 0.1, x, 0.7, z, 0x2b1b12, [a, 0, a]);
      return k.build();
    }
    walls(k, 1.7, 1.0, 2.8, 0, 0);
    hull(k, 2.05, 1.2, 1.25, 0, 0.9, 0, team);
    k.tube(0.05, 0.06, 1.3, 0, 2.6, -1.1, 0x4b2f1b, [0, 0, 0], 6);
    k.ball(0.15, 0, 3.32, -1.1, 0xfff2a0, 1.25, true);
    k.box(0.03, 0.45, 0.6, 0, 2.8, -1.45, shade(team, 0.8), [0.25, 0, 0]);
    return k.build();
  });
}

export function cottageModel(company: CompanyId): THREE.Group {
  return once(`cottage ${company}`, () => {
    const k = new Kit();
    walls(k, 0.75, 0.55, 0.95, 0, 0);
    hull(k, 0.78, 0.55, 0.5, 0, 0.5, 0, COMPANIES[company].color);
    return k.build();
  });
}

/** The little boats the losing town sails away in. */
export function boatModel(company: CompanyId): THREE.Group {
  return once(`boat ${company}`, () => {
    const k = new Kit(), team = COMPANIES[company].color;
    hull(k, 0.8, 0.4, 0.42, 0, 0.3, 0, team, -1);
    k.box(0.5, 0.04, 1.0, 0, 0.18, 0, 0x7a4a26);
    k.tube(0.03, 0.04, 1.5, 0, 0.9, 0, 0x5f3b20, [0, 0, 0], 5);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.55, 0.03, 0, 0.45, 0.05, 0.22, 0.45, 0.75, 0, 1.55, 0.03, 0.22, 0.45, 0.75, 0, 0.45, 0.05], 3));
    k.add(g, at(0, 0, 0), 0xd8d2c2);
    for (const z of [-0.3, 0.3]) k.ball(0.11, 0, 0.4, z, team, 1.3, false, 6);
    return k.build();
  });
}

/** A stripped ship: ribs, a few strakes and a fallen mast. */
export function wreckModel(variant: number): THREE.Group {
  return once(`wreck ${variant}`, () => {
    const k = new Kit(), r = scatter(variant + 9);
    const len = 1.55, n = 11;
    for (const side of [-1, 1])
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1)) * 2 - 1;
        const w = 0.62 * Math.pow(1 - Math.abs(u) ** 2 * 0.97, 0.8);
        const h = (side < 0 ? 0.75 : 0.4) + r(-0.08, 0.1);
        k.box(0.07, h, 0.07, u * len, h / 2, side * w, 0x33201a, [side * 0.32, 0, 0]);
        if (i === n - 1) continue;
        const u2 = ((i + 1) / (n - 1)) * 2 - 1, w2 = 0.62 * Math.pow(1 - Math.abs(u2) ** 2 * 0.97, 0.8);
        const yaw = -Math.atan2(side * (w2 - w), (u2 - u) * len);
        const rows = side < 0 ? 4 : 2;
        for (let j = 0; j < rows; j++)
          if (r() > 0.12)
            k.box((2 / (n - 1)) * len * 1.06, 0.11, 0.04, ((u + u2) / 2) * len, 0.09 + j * 0.14, side * ((w + w2) / 2 + j * 0.045), WOODY[Math.floor(r(0, 3))], [side * 0.32, yaw, 0]);
      }
    k.tube(0.05, 0.065, 1.5, 0.25, 0.3, 0.55, 0xb07a3d, [1.25, 0.2, 0.3], 7);
    return k.build();
  });
}
const WOODY = [0x74492c, 0x5f3a24, 0x855634];

/** Logs roped together: what a trundler pushes, and what lies beside a wreck. */
export function logsModel(): THREE.Group {
  return once('logs', () => {
    const k = new Kit();
    for (const [y, z] of [[0.12, -0.13], [0.12, 0.13], [0.33, 0]]) k.tube(0.13, 0.13, 0.62, 0, y, z, (_, yy) => (Math.abs(yy) > 0.3 ? 0xdba968 : 0xa87038), [0, 0, Math.PI / 2], 8);
    k.add(new THREE.TorusGeometry(0.27, 0.022, 4, 12), at(0, 0.2, 0, [0, Math.PI / 2, 0]), 0xe6dcc6);
    return k.build();
  });
}

export function trundlerModel(company: CompanyId): THREE.Group {
  return once(`trundler ${company}`, () => {
    const k = new Kit(), team = COMPANIES[company].color;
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

export function personModel(company: CompanyId): THREE.Group {
  return once(`person ${company}`, () => {
    const k = new Kit(), team = COMPANIES[company].color;
    k.tube(0.1, 0.17, 0.34, 0, 0.17, 0, team, [0, 0, 0], 9);
    k.ball(0.12, 0, 0.3, 0, team, 1, false, 7);
    k.ball(0.095, 0.01, 0.43, 0, 0xe2b48a, 1, false, 7);
    for (const z of [-0.15, 0.15]) k.tube(0.035, 0.04, 0.2, 0.05, 0.32, z, team, [z > 0 ? 0.7 : -0.7, 0, -0.5], 5);
    if (company === 'ironwrights') {
      k.tube(0.21, 0.23, 0.035, 0, 0.5, 0, 0xe9dfc6, [0, 0, 0], 12);
      k.tube(0.05, 0.11, 0.12, 0, 0.56, 0, 0xe9dfc6, [0, 0, 0], 9);
    } else if (company === 'tallow') {
      k.ball(0.115, 0, 0.49, 0, shade(team, 0.95), 0.8, false, 7);
      k.ball(0.035, 0, 0.6, 0, 0x8a4a2a, 1, false, 5);
    } else {
      k.tube(0.16, 0.17, 0.03, 0, 0.49, 0, 0xe9dfc6, [0, 0, 0], 11);
      k.tube(0.09, 0.08, 0.24, 0, 0.62, 0, team, [0, 0, 0], 9);
    }
    return k.build();
  });
}

/** A build in two parts: the base stays put; the part named 'turret' swings and recoils. */
export function buildModel(type: BuildType, company: CompanyId): THREE.Group {
  const out = new THREE.Group();
  const team = COMPANIES[company].color;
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
      k.tube(0.09, 0.13, 0.78, 0.2, 0.56, 0, 0xc98f4c, side, 9);
      k.tube(0.115, 0.115, 0.08, 0.6, 0.56, 0, 0xa9713a, side, 9);
      k.ball(0.12, -0.2, 0.56, 0, 0xa9713a);
    } else if (type === 'longtom') {
      k.tube(0.12, 0.19, 1.35, 0.25, 0.5, 0, BARREL, side, 11);
      k.tube(0.155, 0.155, 0.1, 0.92, 0.5, 0, shade(BARREL, 0.85), side, 11);
      k.tube(0.1, 0.1, 0.02, 0.975, 0.5, 0, 0x14161c, side, 9);
      k.ball(0.19, -0.44, 0.5, 0, BARREL);
      k.box(0.1, 0.06, 0.5, -0.12, 0.62, 0, 0xc98f4c);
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

const CREAM = 0xe9dfc6;

/** A diamond of four cloth panels on crossed sticks, nose toward +x, with a tail of bows. */
export function kiteModel(company: CompanyId): THREE.Group {
  return once(`kite ${company}`, () => {
    const k = new Kit(), team = COMPANIES[company].color;
    const nose = [0.62, 0, 0], tail = [-0.78, 0, 0], left = [0.1, 0.1, -0.62], right = [0.1, 0.1, 0.62], keel = [0.1, -0.12, 0];
    const panel = (a: number[], b: number[], color: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...keel, ...b, ...a, ...keel], 3)); // both faces
      k.add(g, at(0, 0, 0), color);
    };
    panel(nose, right, team); panel(right, tail, CREAM); panel(tail, left, team); panel(left, nose, CREAM);
    k.box(1.4, 0.03, 0.035, -0.08, 0.0, 0, BEAM);
    for (const s of [-1, 1]) k.box(0.035, 0.03, 0.64, 0.1, 0.03, s * 0.31, BEAM, [-s * 0.17, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const x = -0.92 - i * 0.17, y = -0.05 - i * 0.05, z = Math.sin(i * 1.4) * 0.07;
      k.box(0.17, 0.02, 0.02, x + 0.05, y + 0.01, z, CREAM);
      k.ball(0.055, x, y, z, i % 2 ? CREAM : team, 1, false, 6);
    }
    return k.build();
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
