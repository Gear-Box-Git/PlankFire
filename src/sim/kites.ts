import { hurtBuild, hurtTile } from './guns';
import { BUILDS, KITE, TICKS, TILE, secs } from './rules';
import type { Build, Kite, Shot } from './state';
import type { World } from './world';

const GUN = BUILDS.kite.gun!;

/** How close a point comes to the string from (ax, az) to (bx, bz), and where along it. */
export function nearString(ax: number, az: number, bx: number, bz: number, px: number, pz: number) {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
  const k = len2 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  const x = ax + dx * k, z = az + dz * k;
  return { x, z, d: Math.sqrt((px - x) * (px - x) + (pz - z) * (pz - z)) };
}

/** How many rival Swivels could reach a string from one cell to another. */
export function guards(w: World, owner: number, from: number, to: number, swivels = swivelsAgainst(w, owner)): number {
  const reach = BUILDS.swivel.gun!.range + 0.5;
  let n = 0;
  for (const b of swivels)
    if (nearString(w.x(from), w.z(from), w.x(to), w.z(to), w.x(b.cell), w.z(b.cell)).d <= reach) n++;
  return n;
}

export const swivelsAgainst = (w: World, owner: number): Build[] =>
  w.state.builds.filter((b): b is Build => !!b && b.type === 'swivel' && b.ammo > 0 && w.state.players[b.owner].alive && w.hostile(b.owner, owner));

/** What a bomb on this cell would be worth, leaving out how well it is guarded. Trundlers are added by `pickTarget`. */
export function prize(w: World, owner: number, cell: number): number {
  const s = w.state, b = s.builds[cell], t = s.tiles[cell];
  if (b && w.hostile(b.owner, owner)) return b.type === 'palisade' ? 4 : b.type === 'magazine' ? 60 : BUILDS[b.type].gun ? 24 : 34;
  const h = w.hallAt(cell);
  if (h >= 0 && w.hostile(h, owner)) return 14;
  return t && w.hostile(t.owner, owner) ? 3 : 0;
}

/** Where a kite from this post would go: soft things behind the line first, by the least guarded way. */
export function pickTarget(w: World, owner: number, post: number, current = -1): number {
  const s = w.state, swivels = swivelsAgainst(w, owner);
  const walkers = new Map<number, number>();
  for (const t of s.trundlers)
    if (w.hostile(t.owner, owner)) {
      const c = t.next >= 0 ? t.next : t.cell;
      walkers.set(c, Math.max(walkers.get(c) ?? 0, t.load ? 30 : 26));
    }
  let best = -1, bestScore = 0;
  for (let c = 0; c < s.tiles.length; c++) {
    const d = w.dist(post, c);
    if (d <= GUN.min || d > GUN.range + 0.5) continue;
    const worth = Math.max(prize(w, owner, c), walkers.get(c) ?? 0);
    if (worth <= 0) continue;
    let score = worth + (c === current ? KITE.loyalty : 0) - d * 0.3 - guards(w, owner, post, c, swivels) * KITE.shy;
    // A kite with nothing better to do still goes, however well guarded.
    score = Math.max(score, worth * 0.01 - d * 0.001);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return best;
}

/** The string a Swivel should shoot at, if one passes within its reach: the closest. */
export function aimString(w: World, b: Build, range: number): { to: number; string: number } | null {
  let best: { to: number; string: number } | null = null, bestD = range + 0.5;
  for (const k of w.state.kites) {
    if ((k.phase !== 'out' && k.phase !== 'back') || !w.hostile(k.owner, b.owner)) continue;
    const p = nearString(w.x(k.cell), w.z(k.cell), k.x, k.z, w.x(b.cell), w.z(b.cell));
    if (p.d > bestD) continue;
    bestD = p.d;
    best = { to: Math.round(p.z) * w.size + Math.round(p.x), string: k.id };
  }
  return best;
}

/** A shot meets a string. It may be gone by then: reeled in, or cut by someone else. */
export function hitString(w: World, h: Shot) {
  const k = w.state.kites.find(o => o.id === h.string);
  if (!k || (k.phase !== 'out' && k.phase !== 'back')) return;
  k.string--;
  if (k.string > 0) { w.events.push({ e: 'snag', cell: h.to, owner: k.owner }); return; }
  w.events.push({ e: 'cut', kite: k.id, cell: h.to, owner: k.owner, by: h.owner });
  k.phase = 'sewing';
  k.timer = secs(KITE.sew);
  k.x = w.x(k.cell); k.z = w.z(k.cell);
}

/** A bomb is small. Trundlers close by are knocked down and drop their load, but get up again. */
export function landBomb(w: World, h: Shot) {
  const s = w.state, b = s.builds[h.to], hall = w.hallAt(h.to), t = s.tiles[h.to];
  const caught = s.trundlers.filter(o => w.hostile(o.owner, h.owner) && w.dist(o.cell, h.to) <= KITE.splash);
  let what: 'build' | 'tile' | 'hall' | 'wall' | 'trundler' | 'miss' = caught.length ? 'trundler' : 'miss';
  if (b && w.hostile(b.owner, h.owner)) what = b.type === 'palisade' ? 'wall' : 'build';
  else if (hall >= 0 && w.hostile(hall, h.owner)) what = 'hall';
  else if (t && w.hostile(t.owner, h.owner) && !caught.length) what = 'tile';
  w.events.push({ e: 'hit', cell: h.to, type: h.type, what });
  for (const o of caught) {
    s.scrap[o.cell] += o.load;
    o.load = 0;
    o.job = null;
    o.path = [];
    o.timer = secs(KITE.stun);
    w.events.push({ e: 'splat', cell: o.cell, owner: o.owner });
  }
  if (what === 'build' || what === 'wall') hurtBuild(w, b!, GUN.damage);
  else if (what === 'hall') w.hurtHall(hall, GUN.hall);
  else if (t && w.hostile(t.owner, h.owner)) hurtTile(w, h.to, GUN.damage * TILE.flat);
}

export function stepKites(w: World) {
  const s = w.state;
  for (const b of s.builds)
    if (b && b.type === 'kite' && b.readyAt === s.tick) {
      // A kite still being sewn when its post went is finished at the next one, so rebuilding saves no time.
      const half = s.kites.find(k => k.owner === b.owner && k.post < 0);
      if (half) {
        half.post = b.id; half.cell = b.cell;
        half.x = w.x(b.cell); half.z = w.z(b.cell);
      } else s.kites.push({
        id: s.nextId++, owner: b.owner, post: b.id, cell: b.cell, x: w.x(b.cell), z: w.z(b.cell),
        phase: 'home', to: -1, bombs: 0, string: KITE.string, timer: 0,
      });
    }
  const kept: Kite[] = [];
  for (const k of s.kites) {
    const post = s.builds[k.cell];
    if (k.post < 0 || post?.id !== k.post) {
      if (k.phase !== 'sewing') { w.events.push({ e: 'cut', kite: k.id, cell: k.cell, owner: k.owner, by: -1 }); continue; }
      k.post = k.to = -1;
      if (--k.timer > 0) kept.push(k);
      continue;
    }
    kept.push(k);
    fly(w, k, post);
  }
  s.kites = kept;
}

function fly(w: World, k: Kite, post: Build) {
  const s = w.state;
  if (k.timer > 0) k.timer--;
  const thinks = (s.tick + k.id) % secs(KITE.look) === 0;
  if (k.phase === 'sewing') {
    if (k.timer <= 0) { k.phase = 'home'; k.string = KITE.string; }
    return;
  }
  if (k.phase === 'home') {
    if (k.timer > 0 || !thinks || post.ammo <= 0 || !s.players[k.owner].alive) return;
    const to = pickTarget(w, k.owner, k.cell);
    if (to < 0) return;
    k.phase = 'out';
    k.to = post.aim = to;
    k.bombs = KITE.bombs;
    w.events.push({ e: 'launch', cell: k.cell, owner: k.owner });
    return;
  }
  if (k.phase === 'out') {
    if (thinks) k.to = pickTarget(w, k.owner, k.cell, k.to);
    if (k.to < 0 || post.ammo <= 0 || !s.players[k.owner].alive) k.phase = 'back';
    else {
      post.aim = k.to;
      if (!glide(k, w.x(k.to), w.z(k.to)) || k.timer > 0) return;
      const shot: Shot = { id: s.nextId++, type: 'kite', owner: k.owner, from: k.to, to: k.to, born: s.tick, lands: s.tick + secs(KITE.fall) };
      s.shots.push(shot);
      w.events.push({ e: 'fire', shot });
      if (!post.supplied) post.ammo--;
      k.timer = secs(GUN.reload);
      if (--k.bombs <= 0) k.phase = 'back';
    }
    return;
  }
  if (glide(k, w.x(k.cell), w.z(k.cell))) {
    k.phase = 'home';
    k.string = KITE.string; // knots are retied on the ground
    k.timer = secs(KITE.rearm);
  }
}

/** Move toward a point. True once there. */
function glide(k: Kite, x: number, z: number): boolean {
  const dx = x - k.x, dz = z - k.z, d = Math.sqrt(dx * dx + dz * dz), step = KITE.speed / TICKS;
  if (d <= step) { k.x = x; k.z = z; return true; }
  k.x += (dx / d) * step;
  k.z += (dz / d) * step;
  return false;
}
