import * as THREE from 'three';
import { glow, lit } from './kit';

type Shape = 'puff' | 'spark' | 'flame' | 'chip';

interface Bit {
  shape: Shape;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  gravity: number;
  size: number; grow: number;
  tall: number;
  color: THREE.Color; fade: THREE.Color | null;
  age: number; life: number;
  spin: number; turn: number;
}

const MAX: Record<Shape, number> = { puff: 900, spark: 900, flame: 1400, chip: 500 };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Smoke, flame, flashes, splinters and water. All cosmetic: uses its own randomness. */
export class Effects {
  readonly group = new THREE.Group();
  private bits: Bit[] = [];
  private pools = {} as Record<Shape, { mesh: THREE.InstancedMesh; n: number }>;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private frame = 0;

  constructor() {
    const white = (g: THREE.BufferGeometry) => {
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count * 3).fill(1), 3));
      return g;
    };
    const cone = white(new THREE.ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0));
    const shapes: Record<Shape, [THREE.BufferGeometry, THREE.Material]> = {
      puff: [white(new THREE.IcosahedronGeometry(1, 2)), lit],
      spark: [white(new THREE.IcosahedronGeometry(1, 1)), glow],
      flame: [cone, glow],
      chip: [white(new THREE.BoxGeometry(1, 0.22, 0.28)), lit],
    };
    for (const k of Object.keys(shapes) as Shape[]) {
      const mesh = new THREE.InstancedMesh(shapes[k][0], shapes[k][1], MAX[k]);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.frustumCulled = false;
      mesh.castShadow = k === 'chip';
      mesh.count = 0;
      this.pools[k] = { mesh, n: 0 };
      this.group.add(mesh);
    }
  }

  private emit(shape: Shape, x: number, y: number, z: number, o: Partial<Omit<Bit, 'color' | 'fade'>> & { color: number; fade?: number }) {
    if (this.bits.length > 2200) return;
    this.bits.push({
      shape, x, y, z, vx: 0, vy: 0, vz: 0, gravity: 0, size: 0.2, grow: 0, tall: 1, age: 0, life: 1, turn: rnd(0, 6), spin: 0, ...o,
      color: new THREE.Color(o.color), fade: o.fade === undefined ? null : new THREE.Color(o.fade),
    });
  }

  smoke(x: number, y: number, z: number, big = 1, dark = 0.5) {
    const g = rnd(0.7, 1) * (1 - dark * 0.75);
    const base = new THREE.Color(g * 0.62, g * 0.62, g * 0.66).getHex();
    this.emit('puff', x + rnd(-0.12, 0.12), y, z + rnd(-0.12, 0.12), {
      vx: rnd(0.05, 0.16), vz: rnd(-0.16, -0.05), vy: rnd(0.75, 1.1), size: 0.12 * big, grow: 0.17 * big, life: rnd(1.8, 2.7), color: base, fade: 0xa7abb5,
    });
  }

  muzzle(x: number, y: number, z: number, dx: number, dz: number, big = 1) {
    for (let i = 0; i < 4; i++)
      this.emit('spark', x + dx * i * 0.11 * big, y, z + dz * i * 0.11 * big, { size: (0.1 + i * 0.03) * big, life: 0.13, color: i < 2 ? 0xfffbd0 : 0xffdf2e });
    for (let i = 0; i < 5; i++)
      this.emit('puff', x + dx * 0.4 * big + rnd(-0.1, 0.1), y + rnd(-0.05, 0.1), z + dz * 0.4 * big + rnd(-0.1, 0.1), {
        vx: dx * rnd(0.2, 1), vz: dz * rnd(0.2, 1), vy: rnd(0.2, 0.5), size: 0.09 * big, grow: 0.12, life: rnd(0.6, 1.3), color: 0xc3c7d2, fade: 0xe6e8ef,
      });
  }

  burst(x: number, y: number, z: number, big = 1) {
    for (let i = 0; i < 9 * big; i++)
      this.emit('spark', x + rnd(-0.2, 0.2) * big, y + rnd(0, 0.3) * big, z + rnd(-0.2, 0.2) * big, {
        vx: rnd(-1, 1) * big, vy: rnd(0.2, 1.5), vz: rnd(-1, 1) * big, size: rnd(0.1, 0.22) * big, grow: -0.25 * big, life: rnd(0.2, 0.5),
        color: [0xffffff, 0xffee33, 0xffb11e][i % 3], fade: 0xff8a14,
      });
    for (let i = 0; i < 6 * big; i++)
      this.emit('puff', x + rnd(-0.3, 0.3) * big, y + rnd(0.1, 0.5) * big, z + rnd(-0.3, 0.3) * big, {
        vx: rnd(-0.5, 0.5) * big, vy: rnd(0.4, 1.2), vz: rnd(-0.5, 0.5) * big, size: 0.14 * big, grow: 0.15 * big, life: rnd(0.8, 1.7) * Math.sqrt(big), color: 0x2b2a2e, fade: 0x8a8b93,
      });
  }

  splinters(x: number, y: number, z: number, n = 8, iron = false) {
    for (let i = 0; i < n; i++)
      this.emit('chip', x + rnd(-0.3, 0.3), y, z + rnd(-0.3, 0.3), {
        vx: rnd(-1.6, 1.6), vy: rnd(1.4, 3.6), vz: rnd(-1.6, 1.6), gravity: 7, size: rnd(0.2, 0.42), life: rnd(1, 1.7), spin: rnd(-9, 9),
        color: iron ? 0x7d899b : [0xa9713a, 0x7a4a26, 0x4f321d][i % 3],
      });
  }

  /** Tumbling remains of a tile that has lost its hold. */
  fall(x: number, z: number, iron: boolean) {
    for (let i = 0; i < 6; i++)
      this.emit('chip', x + rnd(-0.4, 0.4), 0, z + rnd(-0.4, 0.4), {
        vx: rnd(-0.4, 0.4), vy: rnd(-0.6, 0.5), vz: rnd(-0.4, 0.4), gravity: 5, size: rnd(0.45, 0.85), grow: -0.25, life: 1.6, spin: rnd(-4, 4), color: iron ? 0x6d7889 : [0x9b6a38, 0x7a4a26][i % 2],
      });
  }

  water(x0: number, y0: number, z0: number, x1: number, z1: number) {
    for (let i = 0; i < 26; i++) {
      const t = rnd(0.55, 0.7), late = i * 0.02;
      this.emit('spark', x0, y0, z0, {
        vx: (x1 - x0) / t, vz: (z1 - z0) / t, vy: (6 * t) / 2 - y0 / t, gravity: 6, size: rnd(0.035, 0.075), grow: 0.05, life: t, age: -late, color: 0xf2fbff, fade: 0xbfe6ff,
      });
    }
    for (let i = 0; i < 5; i++) this.emit('puff', x1, 0.2, z1, { vy: 0.7, vx: rnd(-0.2, 0.2), vz: rnd(-0.2, 0.2), size: 0.1, grow: 0.16, life: 1.2, age: -0.55, color: 0xdfe5ee, fade: 0xffffff });
  }

  trail(x: number, y: number, z: number) {
    this.emit('spark', x, y, z, { size: 0.055, life: 1.1, color: 0xffee44, fade: 0xffd21e });
  }

  /** Called every frame for everything alight; flames are redrawn on twos like old sprites. */
  flames(x: number, y: number, z: number, seed: number, strength = 1) {
    const beat = Math.floor(this.frame / 5);
    const hash = (n: number) => { const v = Math.sin(seed * 12.9 + n * 78.2 + beat * 37.7) * 43758.5; return v - Math.floor(v); };
    const still = (n: number) => { const v = Math.sin(seed * 41.3 + n * 9.7) * 9631.7; return v - Math.floor(v); };
    for (let i = 0; i < 6; i++) {
      const inner = i % 3;
      const px = x + (still(i) - 0.5) * 0.62, pz = z + (still(i + 9) - 0.5) * 0.62;
      const h = (0.5 + hash(i) * 0.75) * strength * (inner === 2 ? 1.2 : 1), w = (0.34 - inner * 0.07) * (0.6 + 0.4 * strength);
      this.put('flame', px, y, pz, w, h, w, still(i) * 6, (hash(i + 4) - 0.5) * 0.25, [0xff8f12, 0xffd91e, 0xfff7b8][inner]);
    }
  }

  private put(shape: Shape, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn: number, tilt: number, color: number | THREE.Color) {
    const pool = this.pools[shape];
    if (pool.n >= MAX[shape]) return;
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(tilt, turn, tilt)), this.s.set(sx, sy, sz));
    pool.mesh.setMatrixAt(pool.n, this.m);
    pool.mesh.setColorAt(pool.n++, this.c.set(color));
  }

  clear() { this.bits = []; }

  begin() {
    this.frame++;
    for (const k of Object.values(this.pools)) k.n = 0;
  }

  end(dt: number) {
    const keep: Bit[] = [];
    const tint = new THREE.Color();
    for (const b of this.bits) {
      b.age += dt;
      if (b.age > b.life) continue;
      keep.push(b);
      if (b.age < 0) continue;
      b.vy -= b.gravity * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.size = Math.max(0.005, b.size + b.grow * dt);
      const t = b.age / b.life;
      tint.copy(b.color);
      if (b.fade) tint.lerp(b.fade, t);
      const shrink = b.shape === 'puff' ? Math.min(1, (1 - t) * 3) : 1;
      this.put(b.shape, b.x, b.y, b.z, b.size * shrink, b.size * shrink * b.tall, b.size * shrink, b.turn + b.spin * b.age, b.spin * b.age, tint);
    }
    this.bits = keep;
    for (const { mesh, n } of Object.values(this.pools)) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
