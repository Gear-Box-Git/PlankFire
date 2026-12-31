import * as THREE from 'three';
import { colorOf, liveries, type Livery } from '../game/livery';
import { BUILDS, ECONOMY, FIRE, MAPS, secs, TICKS } from '../sim/rules';
import type { Build, Dir, SimEvent, Shot } from '../sim/state';
import type { World } from '../sim/world';
import { ClaimView } from './claims';
import { Effects } from './fx';
import { islandModel } from './islands';
import { KiteView } from './kites';
import {
  boatModel, buildModel, cottageModel, DECK_Y, flagshipModel, hallModel, logsModel, personModel, scrapModel, tileModel, trundlerModel, wreckModel,
} from './models';
import { Screen } from './screen';

const YAW = Math.PI / 4;
const PITCH = 0.6; // radians above the horizon
/** Shot models, shared by every shot in flight. */
const ball = (r: number, color: number) => ({ shape: new THREE.SphereGeometry(r, 7, 6), skin: new THREE.MeshBasicMaterial({ color }) });
const BALLS = { small: ball(0.07, 0x14161c), big: ball(0.12, 0x14161c), bomb: ball(0.13, 0x14161c), pitch: ball(0.12, 0xffd91e) };
/** Where the sun stands from whatever it lights. */
const SUN = new THREE.Vector3(-24, 33, 7), ORIGIN = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const HIGH = 0.9; // how high islands' grass sits against the bridge deck, for picking

interface Shown { key: string; obj: THREE.Object3D }

export interface Ghost {
  cells: number[];
  ok: boolean;
  build?: { type: keyof typeof BUILDS; dir: Dir; owner: number };
}

/** Draws a World. Reads its state and events and never changes either. */
export class BattleView {
  readonly gl: THREE.WebGLRenderer;
  readonly fx = new Effects();
  private kites = new KiteView();
  private claims = new ClaimView();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  /** The same camera without the shaking, so that a click lands where it was aimed even beside an explosion. */
  private steadyCamera = this.camera.clone();
  /** Where the camera looks, in tiles. */
  readonly look = new THREE.Vector2();
  zoom = 1;
  pixel = 2;
  shake = 0;
  /** Never shake the picture. */
  steady = false;

  private screen: Screen;
  private scene = new THREE.Scene();
  private sun = new THREE.DirectionalLight(0xffe6c6, 3.6);
  private tiles = new Map<number, Shown>();
  private builds = new Map<number, Shown>();
  private walkers = new Map<number, { body: THREE.Object3D; logs: THREE.Object3D; yaw: number }>();
  private shots = new Map<number, { obj: THREE.Object3D; shot: Shot; dots: number }>();
  private scrap = new Map<number, THREE.Object3D>();
  private wrecks: { island: number; logs: THREE.Object3D[] }[] = [];
  private halls: { whole: THREE.Object3D; ruin: THREE.Object3D; cottages: THREE.Object3D[]; boats: THREE.Object3D[]; fell: number }[] = [];
  private recoil = new Map<number, number>();
  private overlay = new THREE.Group();
  private marks: THREE.InstancedMesh;
  private ghostBox: THREE.InstancedMesh;
  private ghostBuild: { key: string; obj: THREE.Object3D } | null = null;
  private clock = 0;
  private people: THREE.Object3D[] = [];

  constructor(canvas: HTMLCanvasElement, private w: World) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.BasicShadowMap;
    this.screen = new Screen(this.gl);
    this.scene.add(new THREE.HemisphereLight(0xb4c4ff, 0x8a6c58, 1.45), this.sun, this.sun.target, this.fx.group, this.kites.group, this.claims.group, this.overlay);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.03;

    const flat = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), flat(0xffffff, 0.3), 700);
    this.ghostBox = new THREE.InstancedMesh(new THREE.BoxGeometry(0.98, 0.16, 0.94), flat(0x66f6ff, 0.88), 8);
    for (const m of [this.marks, this.ghostBox]) { m.count = 0; m.frustumCulled = false; this.overlay.add(m); }
    this.setWorld(w);
  }

  /** Show a different match with the same screen. */
  setWorld(w: World) {
    this.w = w;
    for (const m of [this.tiles, this.builds]) { for (const s of m.values()) this.scene.remove(s.obj); m.clear(); }
    for (const s of this.walkers.values()) this.scene.remove(s.body, s.logs);
    for (const s of this.shots.values()) this.scene.remove(s.obj);
    for (const s of this.scrap.values()) this.scene.remove(s);
    this.walkers.clear(); this.shots.clear(); this.scrap.clear(); this.recoil.clear();
    if (this.land) this.scene.remove(this.land);
    for (const g of this.shores) g.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.shores = [];
    this.fx.clear();
    this.kites.clear();
    this.claims.clear();
    this.shake = 0;
    this.ship = null; this.wrecks = []; this.halls = []; this.people = [];
    this.dress = liveries(w.state.players);
    this.land = new THREE.Group();
    this.scene.add(this.land);
    this.buildLand();
    this.placeSun();
    for (const shot of w.state.shots) this.loose(shot); // a saved battle may have some in the air
  }
  private ship: { obj: THREE.Object3D; wings: number } | null = null;
  private flash = 0; // lightning, fading
  private dress: Livery[] = [];
  private land: THREE.Group | null = null;
  private shores: THREE.Object3D[] = []; // islands are the only models made afresh for each map

  private buildLand() {
    const { map } = this.w.state, land = this.land!;
    for (const i of map.islands) {
      const shore = islandModel(map, i);
      this.shores.push(shore);
      land.add(shore);
      if (i.wreck) {
        const hulk = wreckModel(i.id % 3);
        const cx = this.w.x(i.wreck.cell), cz = this.w.z(i.wreck.cell);
        hulk.position.set(cx, 0, cz);
        hulk.rotation.y = -0.1 + (i.id % 3) * 0.1;
        const big = i.wreck.max >= MAPS.great ? 1.75 : 1;
        hulk.scale.setScalar(big);
        land.add(hulk);
        const logs = [[-0.95, 1.0, 0.4], [-0.35, 1.3, 0.9], [-1.5, 0.75, 0.1], [0.35, 1.35, 1.3]].map(([x, z, t]) => {
          const l = logsModel();
          l.position.set(cx + x * big, 0, cz + z * big);
          l.rotation.y = t;
          land.add(l);
          return l;
        });
        this.wrecks.push({ island: i.id, logs });
      }
    }
    map.halls.forEach((h, p) => {
      const company = this.dress[p];
      const x = h.cells.reduce((s, c) => s + this.w.x(c), 0) / h.cells.length;
      const z = h.cells.reduce((s, c) => s + this.w.z(c), 0) / h.cells.length;
      const put = (o: THREE.Object3D, px: number, pz: number, yaw = 0) => { o.position.set(px, 0, pz); o.rotation.y = yaw; land.add(o); return o; };
      const cottages = h.cottages.map((c, i) => put(cottageModel(company), this.w.x(c) + (i ? 0.1 : -0.1), z + 0.25, Math.PI / 2 + (i ? 0.15 : -0.2)));
      const boats = Array.from({ length: 5 }, () => { const b = put(boatModel(company), x, z); b.visible = false; return b; });
      const ruin = put(hallModel(company, true), x, z, Math.PI / 2);
      ruin.visible = false;
      this.halls.push({ whole: put(hallModel(company), x, z, Math.PI / 2), ruin, cottages, boats, fell: -1 });
      const side = x > map.size / 2 ? -1 : 1, front = z > map.size / 2 ? 1 : -1;
      for (const [dx, dz] of [[2.2, 0.3], [1.9, 1.5]]) {
        const person = put(personModel(company), x + side * dx, z - front * dz, side > 0 ? 0.6 : 3.7);
        this.people.push(person);
      }
    });
  }

  private shadowSpan = 0;
  /** Close up, shadows are only worked out for what is on screen, which keeps them sharp. */
  private aimShadows(tx: number, tz: number) {
    const cam = this.camera, c = this.sun.shadow.camera, n = this.w.size, mid = (n - 1) / 2;
    const wide = (cam.right - cam.left) / 2 / this.zoom, deep = (cam.top - cam.bottom) / 2 / this.zoom / Math.sin(PITCH);
    const most = n * 0.74, r = Math.min(most, Math.ceil(Math.hypot(wide, deep) + 3));
    if (r !== this.shadowSpan) {
      this.shadowSpan = r;
      c.left = -r; c.right = r; c.top = r; c.bottom = -r;
      c.updateProjectionMatrix();
    }
    // Step by whole shadow texels, or the edges would crawl as the view moves.
    const texel = (2 * r) / this.sun.shadow.mapSize.x;
    const p = r === most ? new THREE.Vector3(mid, 0, mid) : new THREE.Vector3(tx, 0, tz);
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(SUN, ORIGIN, UP));
    p.applyQuaternion(turn.clone().invert());
    p.set(Math.round(p.x / texel) * texel, Math.round(p.y / texel) * texel, p.z).applyQuaternion(turn);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).add(SUN);
  }

  private placeSun() {
    const c = this.sun.shadow.camera;
    c.near = 1; c.far = 110;
    this.shadowSpan = 0;
  }

  resize(w: number, h: number) {
    this.gl.setPixelRatio(1);
    this.screen.resize(w, h, this.pixel);
    this.gl.setSize(this.screen.width * this.pixel, this.screen.height * this.pixel, false);
    const tall = 17;
    this.camera.top = tall / 2; this.camera.bottom = -tall / 2;
    this.camera.right = (tall / 2) * (this.screen.width / this.screen.height);
    this.camera.left = -this.camera.right;
  }

  /** The cell under a point of the window (0..1 across and down), or -1. */
  pick(u: number, v: number): number {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(u * 2 - 1, 1 - v * 2), this.steadyCamera);
    const t = -(ray.ray.origin.y - DECK_Y * HIGH) / ray.ray.direction.y;
    const p = ray.ray.at(t, new THREE.Vector3());
    const x = Math.round(p.x), z = Math.round(p.z);
    return x < 0 || z < 0 || x >= this.w.size || z >= this.w.size ? -1 : z * this.w.size + x;
  }

  /** Where a cell appears in the window, as fractions. */
  project(cell: number, y = 0.5): { u: number; v: number } {
    const p = new THREE.Vector3(this.w.x(cell), y, this.w.z(cell)).project(this.steadyCamera);
    return { u: (p.x + 1) / 2, v: (1 - p.y) / 2 };
  }

  /** Move the camera by a distance across the screen, in tiles. */
  pan(right: number, down: number) {
    const d = down / Math.sin(PITCH);
    this.look.x += (right * Math.SQRT1_2) + d * Math.SQRT1_2;
    this.look.y += (-right * Math.SQRT1_2) + d * Math.SQRT1_2;
    const n = this.w.size;
    this.look.x = Math.min(n, Math.max(0, this.look.x));
    this.look.y = Math.min(n, Math.max(0, this.look.y));
  }

  /** Put a shot in the air. */
  private loose(shot: Shot) {
    const kind = BALLS[shot.type === 'firepot' ? 'pitch' : shot.type === 'longtom' ? 'big' : shot.type === 'kite' ? 'bomb' : 'small'];
    const ball = new THREE.Mesh(kind.shape, kind.skin);
    this.scene.add(ball);
    this.shots.set(shot.id, { obj: ball, shot, dots: 0 });
  }

  handle(events: SimEvent[]) {
    const s = this.w.state;
    for (const e of events) {
      const cell = 'cell' in e ? e.cell : 0, x = this.w.x(cell), z = this.w.z(cell);
      if (e.e === 'fire') {
        const b = s.builds[e.shot.from];
        const fx = this.w.x(e.shot.from), fz = this.w.z(e.shot.from), tx = this.w.x(e.shot.to), tz = this.w.z(e.shot.to);
        const len = Math.hypot(tx - fx, tz - fz) || 1, dx = (tx - fx) / len, dz = (tz - fz) / len;
        if (b && e.shot.type !== 'kite') this.recoil.set(b.id, 1); // a bomb starts over its target
        if (e.shot.type === 'firepot') this.fx.muzzle(fx, 1, fz, 0, 0, 1.1);
        else if (e.shot.type !== 'kite') this.fx.muzzle(fx + dx * (e.shot.type === 'longtom' ? 1.05 : 0.75), 0.68, fz + dz * (e.shot.type === 'longtom' ? 1.05 : 0.75), dx, dz, e.shot.type === 'longtom' ? 1.5 : 0.8);
        this.loose(e.shot);
      } else if (e.e === 'snag' || e.e === 'cut') this.kites.handle(e, this.fx, x, z);
      else if (e.e === 'hit') {
        const big = e.type === 'swivel' ? 0.45 : e.type === 'longtom' ? 0.95 : e.type === 'kite' ? 0.7 : 0.8;
        this.fx.burst(x, 0.4, z, big);
        if (e.what === 'tile' || e.what === 'wall' || e.what === 'build') this.fx.splinters(x, 0.3, z, e.type === 'swivel' ? 2 : 7);
      } else if (e.e === 'destroyed') { this.fx.burst(x, 0.4, z, 1.3); this.fx.splinters(x, 0.4, z, 10); }
      else if (e.e === 'blast') {
        this.fx.blast(x, 0.4, z); this.fx.splinters(x, 0.4, z, 45, false, 1.6); this.shake = 1;
      } else if (e.e === 'bolt') { this.fx.bolt(x, z); this.flash = 1; }
      else if (e.e === 'fall') this.fx.fall(x, z, e.iron);
      else if (e.e === 'douse') this.fx.water(this.w.x(e.from) + 0.4, 0.8, this.w.z(e.from), x, z);
      else if (e.e === 'splat') this.fx.splinters(x, 0.2, z, 4);
      else if (e.e === 'lay') this.fx.splinters(this.w.x(e.cells[0]), 0.1, this.w.z(e.cells[0]), 2, e.iron);
      else if (e.e === 'hallhit') {
        const h = s.map.halls[e.player];
        const c = h.cells[Math.floor(Math.random() * h.cells.length)];
        this.fx.splinters(this.w.x(c), 1.4, this.w.z(c), 3);
      }
    }
  }

  setGhost(g: Ghost | null, reach: { cells: number[]; color: number } | null) {
    this.ghostBox.count = 0;
    const m = new THREE.Matrix4();
    if (g && !g.build) {
      (this.ghostBox.material as THREE.MeshBasicMaterial).color.set(g.ok ? 0x66f6ff : 0xff4a36);
      g.cells.forEach((c, i) => this.ghostBox.setMatrixAt(i, m.makeTranslation(this.w.x(c), 0.1, this.w.z(c))));
      this.ghostBox.count = g.cells.length;
      this.ghostBox.instanceMatrix.needsUpdate = true;
    }
    this.marks.count = 0;
    if (reach) {
      (this.marks.material as THREE.MeshBasicMaterial).color.set(reach.color);
      reach.cells.slice(0, 700).forEach((c, i) => this.marks.setMatrixAt(i, m.makeTranslation(this.w.x(c), 0.2, this.w.z(c))));
      this.marks.count = Math.min(700, reach.cells.length);
      this.marks.instanceMatrix.needsUpdate = true;
    }
    const key = g?.build ? `${g.build.type} ${g.build.owner} ${g.ok}` : '';
    if (this.ghostBuild && this.ghostBuild.key !== key) { this.overlay.remove(this.ghostBuild.obj); this.ghostBuild = null; }
    if (g?.build) {
      if (!this.ghostBuild) {
        const obj = buildModel(g.build.type, this.dress[g.build.owner]);
        const mat = new THREE.MeshBasicMaterial({ color: g.ok ? 0x66f6ff : 0xff4a36, transparent: true, opacity: 0.75 });
        obj.traverse(o => { if (o instanceof THREE.Mesh) { o.material = mat; o.castShadow = false; } });
        this.ghostBuild = { key, obj };
        this.overlay.add(obj);
      }
      this.ghostBuild.obj.position.set(this.w.x(g.cells[0]), this.floor(g.cells[0]), this.w.z(g.cells[0]));
      this.ghostBuild.obj.rotation.y = -g.build.dir * Math.PI / 2;
    }
  }

  private floor = (cell: number) => (this.w.state.tiles[cell] ? DECK_Y : 0);

  /** Bring the drawing up to date. `part` is how far we are between the last tick and the next. */
  draw(dt: number, part: number) {
    const s = this.w.state, now = s.tick + part;
    this.clock += dt;
    this.fx.begin();
    this.drawTiles(now, dt);
    this.drawBuilds(now, dt);
    this.drawWalkers(part, dt);
    this.drawShots(now);
    this.kites.draw(this.w, this.dress, dt);
    this.drawPlaces(dt);
    this.claims.draw(this.w, this.dress, this.clock);
    this.fx.end(dt);

    // Keep the camera on whole pixels, so the picture does not shimmer as it moves.
    const cam = this.camera;
    cam.zoom = this.zoom;
    const px = (cam.top - cam.bottom) / this.zoom / this.screen.height;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const stand = (jig: () => number) => {
      const right = (this.look.x - this.look.y) * Math.SQRT1_2 + jig(), down = (this.look.x + this.look.y) * Math.SQRT1_2 * Math.sin(PITCH) + jig();
      const r = Math.round(right / px) * px, d = Math.round(down / px) * px / Math.sin(PITCH);
      const tx = (r + d) * Math.SQRT1_2, tz = (d - r) * Math.SQRT1_2;
      cam.position.set(tx + 60 * Math.cos(PITCH) * Math.sin(YAW), 60 * Math.sin(PITCH), tz + 60 * Math.cos(PITCH) * Math.cos(YAW));
      cam.lookAt(tx, 0, tz);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      return { right, down, tx, tz };
    };
    let at = stand(() => 0);
    this.steadyCamera.copy(cam);
    if (this.shake > 0 && !this.steady) at = stand(() => (Math.random() - 0.5) * this.shake * 0.5);
    const { right, down, tx, tz } = at;
    this.aimShadows(tx, tz);
    const dry = this.w.dry ? Math.min(1, (s.tick - this.w.dryAt) / secs(8)) : 0;
    this.sun.color.set(0xffe6c6).lerp(new THREE.Color(0xffa35c), dry * 0.7);
    this.flash = Math.max(0, this.flash - dt * 3);
    if (this.w.state.twist.storm) {
      this.sun.color.set(0x9db4d8);
      this.sun.intensity = 1.7 + (this.steady ? 1 : 4) * this.flash;
      if (dt > 0) this.fx.rain(this.look.x, this.look.y, 14);
    } else this.sun.intensity = 3.6;
    this.screen.draw(this.scene, cam, this.clock * (1 + dry), new THREE.Vector2(right, -down), dry);
  }

  private show(map: Map<number, Shown>, cell: number, key: string, make: () => THREE.Object3D): THREE.Object3D {
    const had = map.get(cell);
    if (had?.key === key) return had.obj;
    if (had) this.scene.remove(had.obj);
    const obj = make();
    obj.position.set(this.w.x(cell), 0, this.w.z(cell));
    map.set(cell, { key, obj });
    this.scene.add(obj);
    return obj;
  }

  private drawTiles(now: number, dt: number) {
    const s = this.w.state;
    for (const [cell, shown] of this.tiles) if (!s.tiles[cell]) { this.scene.remove(shown.obj); this.tiles.delete(cell); }
    for (let cell = 0; cell < s.tiles.length; cell++) {
      const t = s.tiles[cell];
      if (!t) continue;
      let open = 0, along = 0;
      for (let d = 0; d < 4; d++) {
        const n = this.w.near(cell, d);
        const joined = n >= 0 && (s.map.ground[n] >= 0 || (s.tiles[n] && !this.w.hostile(s.tiles[n]!.owner, t.owner)));
        if (!joined) open |= 1 << d;
        else if (s.tiles[n]?.piece === t.piece || s.map.ground[n] >= 0) along += d % 2 ? 1 : -1;
      }
      const piece = s.pieces[t.piece];
      const deck = piece?.type === 'deck' && piece.cells.indexOf(cell) > 0;
      const first = piece?.cells.length > 1 ? Math.abs(piece.cells[1] - piece.cells[0]) !== 1 : along > 0;
      const alongZ = deck || along === 0 ? first : along > 0;
      const company = this.dress[t.owner];
      const char = t.fire < 0 || t.iron ? 0 : Math.min(3, 1 + Math.floor((t.fire / secs(FIRE.burn)) * 3)); // planks blacken as they burn
      const obj = this.show(this.tiles, cell, `${company} ${t.iron} ${open} ${alongZ} ${t.piece} ${char}`, () =>
        tileModel({ company, iron: t.iron, alongZ, open, variant: deck ? piece.cells.indexOf(cell) + 1 : cell % 4, deck, lifts: t.lifts, char }));
      // Planks swing up into place as they are laid.
      const wait = (t.liveAt - now) / TICKS;
      obj.visible = wait < 1;
      obj.position.y = wait > 0 ? -wait * wait * 1.2 : 0;
      obj.rotation.set(0, 0, 0);
      if (wait > 0 && obj.visible) obj.rotation[alongZ ? 'x' : 'z'] = wait * 0.8;
      if (t.lifts && piece) {
        const up = piece.raised ? 1 : 0;
        const k = obj.userData.up = THREE.MathUtils.lerp(obj.userData.up ?? up, up, 0.15);
        if (k > 0.01) {
          const lifts = piece.cells.filter(c => s.tiles[c]?.lifts);
          const sign = cell === lifts[0] ? 1 : -1;
          obj.position.y = k * 0.75;
          obj.rotation[alongZ ? 'x' : 'z'] = k * 1.1 * sign * (alongZ ? -1 : 1) * Math.sign(piece.cells[1] - piece.cells[0]);
        }
      }
      if (t.fire >= 0) {
        const grown = Math.min(1, 0.45 + t.fire / secs(2.5));
        const x = this.w.x(cell), z = this.w.z(cell);
        this.fx.flames(x, DECK_Y, z, cell, grown * (t.iron ? 0.7 : 1));
        this.fx.glow(x, DECK_Y + 0.03, z, 0.3 * grown * (1 - 0.8 * Math.min(1, t.fire / secs(FIRE.burn))));
        if (Math.random() < 7 * dt) this.fx.smoke(x, 0.9, z, 1.5, 0.75 * (1 - t.fire / secs(FIRE.burn)) + 0.2);
      }
    }
  }

  private drawBuilds(now: number, dt: number) {
    const s = this.w.state;
    for (const [cell, shown] of this.builds) if (!s.builds[cell]) { this.scene.remove(shown.obj); this.builds.delete(cell); }
    for (const b of s.builds) {
      if (!b) continue;
      const company = this.dress[b.owner];
      const obj = this.show(this.builds, b.cell, `${b.id} ${b.owner}`, () => this.crewed(b, company));
      const rule = BUILDS[b.type];
      const left = Math.max(0, (b.readyAt - now) / secs(rule.time));
      const y = this.floor(b.cell);
      obj.position.y = y;
      obj.scale.setScalar(1 - left * 0.55);
      const turret = obj.getObjectByName('turret')!;
      if (b.type === 'swivel' || b.type === 'firepot' || b.type === 'kite') {
        const mid = (this.w.size - 1) / 2;
        const tx = b.aim >= 0 ? this.w.x(b.aim) : mid, tz = b.aim >= 0 ? this.w.z(b.aim) : mid;
        const want = Math.atan2(-(tz - this.w.z(b.cell)), tx - this.w.x(b.cell));
        const cur = turret.rotation.y, diff = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        turret.rotation.y = cur + diff * Math.min(1, dt * 9);
      } else obj.rotation.y = -b.dir * Math.PI / 2;
      const kick = this.recoil.get(b.id) ?? 0;
      if (kick > 0) {
        this.recoil.set(b.id, kick - dt * 2.5);
        const back = Math.max(0, kick) ** 2 * (b.type === 'longtom' ? 0.35 : 0.15);
        const a = turret.rotation.y;
        turret.position.set(-Math.cos(a) * back, b.type === 'firepot' ? -back * 0.5 : 0, Math.sin(a) * back);
      } else turret.position.set(0, 0, 0);
      if (b.type === 'pump') turret.rotation.z = b.reload > 0 ? Math.sin(this.clock * 14) * 0.12 : 0;
      if (b.hp < rule.hp * 0.45 && Math.random() < 3 * dt) this.fx.smoke(this.w.x(b.cell), y + 0.6, this.w.z(b.cell), 0.8, 0.6);
      const crew = obj.getObjectByName('crew');
      if (crew) crew.position.y = Math.abs(Math.sin(this.clock * (b.ammo > 0 ? 3 : 1) + b.id)) * (b.ammo > 0 ? 0.04 : 0.01);
    }
  }

  private crewed(b: Build, company: Parameters<typeof personModel>[0]): THREE.Object3D {
    const obj = buildModel(b.type, company);
    if (BUILDS[b.type].gun || b.type === 'pump') {
      const crew = personModel(company);
      crew.name = 'crew';
      crew.position.set(b.type === 'longtom' ? -0.72 : -0.4, 0, b.type === 'longtom' ? 0.05 : 0.34);
      crew.scale.setScalar(0.85);
      obj.add(crew);
    }
    return obj;
  }

  private drawWalkers(part: number, dt: number) {
    const s = this.w.state, seen = new Set<number>();
    for (const t of s.trundlers) {
      seen.add(t.id);
      let v = this.walkers.get(t.id);
      if (!v) {
        v = { body: trundlerModel(this.dress[t.owner]), logs: logsModel(), yaw: 0 };
        this.walkers.set(t.id, v);
        this.scene.add(v.body, v.logs);
      }
      const pace = (t.load ? ECONOMY.loadedSpeed : ECONOMY.speed) / TICKS;
      const k = t.next >= 0 ? Math.min(1, t.step + part * pace) : 0;
      const x0 = this.w.x(t.cell), z0 = this.w.z(t.cell);
      const x1 = t.next >= 0 ? this.w.x(t.next) : x0, z1 = t.next >= 0 ? this.w.z(t.next) : z0;
      if (t.next >= 0) {
        const want = Math.atan2(-(z1 - z0), x1 - x0);
        v.yaw += Math.atan2(Math.sin(want - v.yaw), Math.cos(want - v.yaw)) * Math.min(1, dt * 8);
      }
      // Keep to one side, so that loaded and empty trundlers pass each other.
      const side = t.load ? 0.17 : -0.2;
      const x = x0 + (x1 - x0) * k + Math.sin(v.yaw) * side, z = z0 + (z1 - z0) * k + Math.cos(v.yaw) * side;
      const y = this.floor(t.cell);
      v.body.position.set(x, y + Math.abs(Math.sin(this.clock * 9 + t.id)) * 0.02, z);
      v.body.rotation.y = v.yaw;
      v.logs.visible = t.load > 0 && t.timer <= 0;
      v.logs.position.set(x + Math.cos(v.yaw) * 0.5, y, z - Math.sin(v.yaw) * 0.5);
      v.logs.rotation.set(0, v.yaw + Math.PI / 2, 0);
      v.logs.scale.setScalar(0.85);
    }
    for (const [id, v] of this.walkers) if (!seen.has(id)) { this.scene.remove(v.body, v.logs); this.walkers.delete(id); }
  }

  private drawShots(now: number) {
    for (const [id, v] of this.shots) {
      const h = v.shot, k = (now - h.born) / (h.lands - h.born);
      if (k >= 1) { this.scene.remove(v.obj); this.shots.delete(id); continue; }
      const x = THREE.MathUtils.lerp(this.w.x(h.from), this.w.x(h.to), k), z = THREE.MathUtils.lerp(this.w.z(h.from), this.w.z(h.to), k);
      const lob = h.type === 'firepot';
      const y = h.type === 'kite' ? 2.9 - k * k * 2.6 : h.string !== undefined ? 0.68 + k * (KiteView.stringHeight - 0.68) : lob ? 1 - k * 0.7 + Math.sin(k * Math.PI) * 2.6 : 0.68 - k * 0.2;
      v.obj.position.set(x, y, z);
      if (lob) {
        if (Math.floor(k * 22) > v.dots) { v.dots = Math.floor(k * 22); this.fx.trail(x, y, z); }
        this.fx.flames(x, y - 0.1, z, id, 0.4);
      }
    }
  }

  /** The flagship gains wings as she is mended, and leaves the ground when her side has won. */
  private drawShip(dt: number) {
    const s = this.w.state, { ship, ground, islands } = s.map;
    if (!ship) return;
    const crew = s.players[Math.max(0, islands[ground[ship.cell]].home)];
    if (this.ship?.wings !== ship.wings) {
      if (this.ship) this.land!.remove(this.ship.obj);
      const obj = flagshipModel(colorOf(this.dress[crew.id]), ship.wings);
      obj.position.set(this.w.x(ship.cell), 0, this.w.z(ship.cell));
      this.land!.add(obj);
      this.ship = { obj, wings: ship.wings };
    }
    if (s.winner === crew.team) {
      const p = this.ship!.obj.position;
      p.y += dt * Math.min(1.6, 0.25 + p.y * 0.7);
      p.x += dt * p.y * 0.25; p.z += dt * p.y * 0.12;
    }
  }

  private drawPlaces(dt: number) {
    const s = this.w.state;
    this.drawShip(dt);
    for (const p of this.people) p.position.y = Math.abs(Math.sin(this.clock * 2 + p.position.x)) * 0.04;
    for (const v of this.wrecks) {
      const wreck = s.map.islands[v.island].wreck!;
      v.logs.forEach((l, i) => { l.visible = wreck.timber > (i / v.logs.length) * wreck.max; });
    }
    for (let c = 0; c < s.scrap.length; c++) {
      const has = this.scrap.get(c);
      if (s.scrap[c] > 0 && !has) {
        const o = scrapModel();
        o.position.set(this.w.x(c), this.floor(c), this.w.z(c));
        this.scrap.set(c, o);
        this.scene.add(o);
      } else if (s.scrap[c] <= 0 && has) { this.scene.remove(has); this.scrap.delete(c); }
    }
    this.halls.forEach((h, p) => {
      const { alive } = s.players[p], hall = (s.players[p].hall / s.players[p].full) * 100;
      const burn = (o: THREE.Object3D, y: number, strength: number, seed: number) => {
        this.fx.flames(o.position.x, y, o.position.z, seed, strength);
        if (Math.random() < 5.5 * dt) this.fx.smoke(o.position.x, y + 1, o.position.z, 1.7, 0.6);
      };
      if (hall < 80) burn(h.cottages[1], 0.7, 0.9, 1 + p);
      if (hall < 50) burn(h.cottages[0], 0.7, 1, 3 + p);
      if (hall < 25 && alive) burn(h.whole, 1.7, 1.2, 5 + p);
      if (alive) return;
      if (h.fell < 0) {
        h.fell = 0;
        h.whole.visible = false;
        h.ruin.visible = true;
        this.fx.blast(h.whole.position.x, 0.8, h.whole.position.z);
        this.fx.splinters(h.whole.position.x, 1, h.whole.position.z, 40);
        this.shake = 1;
      }
      h.fell += dt;
      for (const dx of [-1.1, -0.4, 0.3, 1]) {
        const { x, z } = h.ruin.position;
        this.fx.flames(x + dx, 0.4, z, dx * 10, 1.7);
        if (Math.random() < 5 * dt) this.fx.smoke(x + dx, 1.6, z, 2.6, 0.7);
      }
      // The townsfolk flip their roofs over and sail off, away from the middle of the map.
      const mid = (this.w.size - 1) / 2, ox = Math.sign(h.whole.position.x - mid) || 1, oz = Math.sign(h.whole.position.z - mid) || 1;
      h.boats.forEach((b, i) => {
        const t = h.fell - 0.6 - i * 0.5;
        b.visible = t > 0;
        if (t <= 0) return;
        // Each boat picks its own way out, so they scatter rather than sail in line.
        const way = Math.atan2(oz, ox) + (i - 2) * 0.36 + Math.sin(i * 5.1) * 0.08;
        const gone = 7 + ((i * 7) % 5) * 0.55 + Math.min(t, 40) * 0.5;
        b.position.set(h.ruin.position.x + Math.cos(way) * gone, -0.1 + Math.sin(this.clock * 1.6 + i) * 0.09, h.ruin.position.z + Math.sin(way) * gone);
        b.rotation.set(0, Math.PI / 2 - way + Math.sin(i * 2.7) * 0.4, Math.sin(this.clock + i) * 0.06);
      });
    });
  }
}
