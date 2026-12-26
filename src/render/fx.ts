import * as THREE from 'three';
import { glow, lit } from './kit';

type Shape = 'puff' | 'spark' | 'flame' | 'chip' | 'flash' | 'halo';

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
  /** Points along this way instead of tumbling. */
  aim: THREE.Quaternion | null;
}

const MAX: Record<Shape, number> = { puff: 900, spark: 900, flame: 1400, chip: 500, flash: 80, halo: 500 };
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
  // Always in the scene, usually dark: changing how many lights there are would rebuild every material.
  private lamps = Array.from({ length: 3 }, () => ({ lamp: new THREE.PointLight(0xffa040, 0, 9, 1.6), power: 0, left: 0, life: 1 }));

  constructor() {
    for (const l of this.lamps) this.group.add(l.lamp);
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
      // A flash widens away from the muzzle, which sits at its point.
      flash: [white(new THREE.CylinderGeometry(0.5, 0.12, 1, 7).translate(0, 0.5, 0)), glow],
      halo: [white(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })],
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
      shape, x, y, z, vx: 0, vy: 0, vz: 0, gravity: 0, size: 0.2, grow: 0, tall: 1, age: 0, life: 1, turn: rnd(0, 6), spin: 0, aim: null, ...o,
      color: new THREE.Color(o.color), fade: o.fade === undefined ? null : new THREE.Color(o.fade),
    });
  }

  smoke(x: number, y: number, z: number, big = 1, dark = 0.5) {
    const g = rnd(0.75, 1) * (1 - dark * 0.8);
    const base = new THREE.Color(g * 0.17, g * 0.145, g * 0.14).getHex(); // sooty at the foot, pale by the top
    this.emit('puff', x + rnd(-0.1, 0.1), y, z + rnd(-0.1, 0.1), {
      vx: rnd(0, 0.1), vz: rnd(-0.1, 0), vy: rnd(0.95, 1.25), size: 0.13 * big, grow: 0.12 * big, life: rnd(2, 2.9), color: base, fade: 0xc4c4c8,
    });
  }

  muzzle(x: number, y: number, z: number, dx: number, dz: number, big = 1) {
    const aim = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dx || dz ? new THREE.Vector3(dx, 0, dz) : new THREE.Vector3(0, 1, 0));
    for (const [wide, long, color] of [[0.62, 0.72, 0xffb31a], [0.44, 0.8, 0xffe92e], [0.2, 0.84, 0xfffbd0]])
      this.emit('flash', x, y, z, { size: wide * big, tall: long / wide, life: 0.15, color, aim });
    for (let i = 0; i < 7; i++)
      this.emit('puff', x + dx * 0.75 * big + rnd(-0.16, 0.16) * big, y + rnd(-0.05, 0.16), z + dz * 0.75 * big + rnd(-0.16, 0.16) * big, {
        vx: dx * rnd(0.1, 0.8), vz: dz * rnd(0.1, 0.8), vy: rnd(0.15, 0.45), size: rnd(0.08, 0.15) * big, grow: 0.09, life: rnd(0.8, 1.6), color: 0xb9bcc6, fade: 0xdfe1e8,
      });
  }

  burst(x: number, y: number, z: number, big = 1) {
    for (let i = 0; i < 9 * big; i++)
      this.emit('spark', x + rnd(-0.2, 0.2) * big, y + rnd(0, 0.3) * big, z + rnd(-0.2, 0.2) * big, {
        vx: rnd(-1, 1) * big, vy: rnd(0.2, 1.5), vz: rnd(-1, 1) * big, size: rnd(0.12, 0.24) * big, grow: -0.25 * big, life: rnd(0.25, 0.55),
        color: [0xffffff, 0xffee33, 0xffb11e][i % 3], fade: 0xff8a14,
      });
    for (let i = 0; i < 6 * big; i++)
      this.emit('puff', x + rnd(-0.35, 0.35) * big, y + rnd(0.15, 0.55) * big, z + rnd(-0.35, 0.35) * big, {
        vx: rnd(-0.5, 0.5) * big, vy: rnd(0.4, 1.2), vz: rnd(-0.5, 0.5) * big, size: 0.12 * big, grow: 0.13 * big, life: rnd(0.8, 1.7) * Math.sqrt(big), color: 0x3a383b, fade: 0x94959b, age: rnd(-0.12, 0),
      });
    this.flare(x, y + 0.5, z, big * 5, 0.3);
  }

  /** A magazine going up: a fireball three tiles wide, a collar of black smoke, and a column that stands for a while. */
  blast(x: number, y: number, z: number) {
    this.flare(x, y + 1.2, z, 38, 1.1);
    for (let i = 0; i < 46; i++) {
      const t = rnd(0, 6.28), d = Math.sqrt(Math.random()) * 1.25, mid = 1 - d / 1.4;
      this.emit('spark', x + Math.cos(t) * d, y + rnd(0, 0.75) * mid, z + Math.sin(t) * d, {
        vx: Math.cos(t) * rnd(0.3, 1.3), vz: Math.sin(t) * rnd(0.3, 1.3), vy: rnd(0.2, 1.1), size: rnd(0.28, 0.5) * (0.6 + mid * 0.6), grow: rnd(-0.55, -0.3), life: rnd(0.55, 1.05),
        color: mid > 0.45 ? (i % 2 ? 0xffffff : 0xfff27a) : i % 2 ? 0xffdc26 : 0xffa51c, fade: 0xff7a10,
      });
    }
    for (let i = 0; i < 40; i++) {
      const t = rnd(0, 6.28), d = rnd(1, 1.7);
      this.emit('puff', x + Math.cos(t) * d, y + rnd(0, 1), z + Math.sin(t) * d, {
        vx: Math.cos(t) * rnd(0.2, 0.7), vz: Math.sin(t) * rnd(0.2, 0.7), vy: rnd(0.3, 1), size: rnd(0.16, 0.34), grow: rnd(0.08, 0.2), life: rnd(1.4, 2.6), color: 0x39363a, fade: 0x8d8d93, age: rnd(-0.18, 0),
      });
    }
    for (let i = 0; i < 26; i++)
      this.emit('puff', x + rnd(-0.35, 0.35), y + 0.9, z + rnd(-0.35, 0.35), {
        vx: rnd(-0.05, 0.12), vz: rnd(-0.12, 0.05), vy: rnd(1.3, 1.7), size: rnd(0.3, 0.42), grow: 0.17, life: rnd(2.4, 3.4), color: 0x4a474a, fade: 0xb0aead, age: -0.1 - i * 0.055,
      });
  }

  /** Light the surroundings for a moment. The dimmest lamp gives way when all are in use. */
  private flare(x: number, y: number, z: number, power: number, life: number) {
    const l = this.lamps.reduce((a, b) => (b.lamp.intensity < a.lamp.intensity ? b : a));
    if (power < l.lamp.intensity) return;
    l.lamp.position.set(x, y, z);
    l.power = l.lamp.intensity = power;
    l.life = l.left = life;
  }

  /** Firelight on whatever is underneath. Called every frame. */
  glow(x: number, y: number, z: number, strength = 1) {
    const flicker = 0.85 + 0.15 * Math.sin(this.frame * 0.7 + x * 5 + z * 3);
    this.put('halo', x, y, z, 0.84, 1, 0.84, 0, 0, this.c.setRGB(0.75 * strength * flicker, 0.27 * strength * flicker, 0.04 * strength));
  }

  /** A jagged stroke from the clouds down to a plank. */
  bolt(x: number, z: number) {
    let bx = x + rnd(-1.5, 1.5), bz = z + rnd(-1.5, 1.5);
    for (let y = 13; y > 0.2; y -= 0.22) {
      const pull = 0.24 / Math.max(1, y);
      bx += (x - bx) * pull + rnd(-0.16, 0.16); bz += (z - bz) * pull + rnd(-0.16, 0.16);
      this.emit('spark', bx, y, bz, { size: 0.11, life: rnd(0.16, 0.34), color: 0xffffff, fade: 0x9fc4ff });
    }
    this.burst(x, 0.3, z, 0.9);
  }

  /** A few drops round a point, every frame. */
  rain(x: number, z: number, wide: number) {
    for (let i = 0; i < 5; i++)
      this.emit('spark', x + rnd(-wide, wide), rnd(5, 8), z + rnd(-wide, wide), { vy: -15, vx: 1.5, size: 0.03, tall: 9, life: 0.5, color: 0xa9c3e6 });
  }

  splinters(x: number, y: number, z: number, n = 8, iron = false, force = 1) {
    for (let i = 0; i < n; i++)
      this.emit('chip', x + rnd(-0.3, 0.3), y, z + rnd(-0.3, 0.3), {
        vx: rnd(-1.6, 1.6) * force, vy: rnd(1.4, 3.6) * force, vz: rnd(-1.6, 1.6) * force, gravity: 7, size: rnd(0.2, 0.42), life: rnd(1, 1.7), spin: rnd(-9, 9),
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
      const t = rnd(0.8, 0.92), late = i * 0.02;
      this.emit('spark', x0, y0, z0, {
        vx: (x1 - x0) / t, vz: (z1 - z0) / t, vy: (7 * t) / 2 - y0 / t, gravity: 7, size: rnd(0.035, 0.075), grow: 0.05, life: t, age: -late, color: 0xf2fbff, fade: 0xbfe6ff,
      });
    }
    for (let i = 0; i < 5; i++) this.emit('puff', x1, 0.2, z1, { vy: 0.7, vx: rnd(-0.2, 0.2), vz: rnd(-0.2, 0.2), size: 0.1, grow: 0.16, life: 1.2, age: -0.8, color: 0xdfe5ee, fade: 0xffffff });
  }

  trail(x: number, y: number, z: number) {
    this.emit('spark', x, y, z, { size: 0.055, life: 1.1, color: 0xffee44, fade: 0xffd21e });
  }

  /** Called every frame for everything alight; flames are redrawn on twos like old sprites. */
  flames(x: number, y: number, z: number, seed: number, strength = 1) {
    const beat = Math.floor(this.frame / 5);
    const hash = (n: number) => { const v = Math.sin(seed * 12.9 + n * 78.2 + beat * 37.7) * 43758.5; return v - Math.floor(v); };
    const still = (n: number) => { const v = Math.sin(seed * 41.3 + n * 9.7) * 9631.7; return v - Math.floor(v); };
    // Broad orange tongues at the back, yellow within them, and a few tall pale ones through the middle.
    for (let i = 0; i < 8; i++) {
      const inner = [0, 0, 0, 1, 1, 1, 2, 2][i], room = [0.6, 0.46, 0.3][inner];
      const px = x + (still(i) - 0.5) * room, pz = z + (still(i + 9) - 0.5) * room;
      const h = (0.6 + hash(i) * 0.6) * strength * [0.95, 1.1, 1.3][inner], w = [0.36, 0.27, 0.17][inner] * (0.6 + 0.4 * strength);
      this.put('flame', px, y, pz, w, h, w, still(i) * 6, (hash(i + 4) - 0.5) * 0.22, [0xff9417, 0xffe01f, 0xfffac4][inner]);
    }
  }

  private put(shape: Shape, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn: number, tilt: number, color: number | THREE.Color, aim: THREE.Quaternion | null = null) {
    const pool = this.pools[shape];
    if (pool.n >= MAX[shape]) return;
    this.m.compose(this.p.set(x, y, z), aim ? this.q.copy(aim) : this.q.setFromEuler(this.e.set(tilt, turn, tilt)), this.s.set(sx, sy, sz));
    pool.mesh.setMatrixAt(pool.n, this.m);
    pool.mesh.setColorAt(pool.n++, this.c.set(color));
  }

  clear() {
    this.bits = [];
    for (const l of this.lamps) l.left = l.lamp.intensity = 0;
  }

  begin() {
    this.frame++;
    for (const k of Object.values(this.pools)) k.n = 0;
  }

  end(dt: number) {
    const keep: Bit[] = [];
    for (const l of this.lamps) {
      l.left = Math.max(0, l.left - dt);
      l.lamp.intensity = l.power * (l.left / l.life) ** 2;
    }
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
      if (b.fade) tint.lerp(b.fade, b.shape === 'puff' ? Math.min(1, t * t * 1.5) : t);
      const shrink = b.shape === 'puff' ? Math.min(1, (1 - t) * 3) : 1;
      this.put(b.shape, b.x, b.y, b.z, b.size * shrink, b.size * shrink * b.tall, b.size * shrink, b.turn + b.spin * b.age, b.spin * b.age, tint, b.aim);
    }
    this.bits = keep;
    for (const { mesh, n } of Object.values(this.pools)) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
