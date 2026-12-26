import { ignite } from './fire';
import { aimString, hitString, landBomb } from './kites';
import { BLAST, BUILDS, ECONOMY, SUPPLY, TILE, secs } from './rules';
import type { Build, Shot } from './state';
import { DX, DZ } from './state';
import type { World } from './world';

/** Remove a build. If its tile still stands, part of its cost is left there as wreckage. */
export function destroyBuild(w: World, b: Build, wreckage: boolean) {
  const s = w.state;
  if (s.builds[b.cell] !== b) return;
  s.builds[b.cell] = null;
  if (wreckage) s.scrap[b.cell] += Math.ceil(BUILDS[b.type].cost * (s.twist.scrap ?? ECONOMY.scrap));
  w.events.push({ e: 'destroyed', cell: b.cell, type: b.type, owner: b.owner });
  if (b.type === 'magazine') {
    w.markStale();
    // Pulling down your own magazine is safe; anything that breaks it sets it off.
    if (b.hp <= 0) explode(w, b.cell, b.owner);
  }
}

function explode(w: World, cell: number, owner: number) {
  const s = w.state;
  w.events.push({ e: 'blast', cell });
  const halls = new Set<number>();
  for (let c = 0; c < s.tiles.length; c++) {
    const d = w.dist(c, cell);
    if (d > BLAST.ignite) continue;
    if (d > BLAST.radius) { ignite(w, c, owner); continue; }
    const b = s.builds[c];
    if (b) hurtBuild(w, b, BLAST.damage);
    hurtTile(w, c, BLAST.damage);
    const h = w.hallAt(c);
    if (h >= 0) halls.add(h);
  }
  for (const h of halls) w.hurtHall(h, BLAST.hall);
  s.trundlers = s.trundlers.filter(t => w.dist(t.cell, cell) > BLAST.radius);
}

export function hurtBuild(w: World, b: Build, damage: number) {
  b.hp -= damage;
  if (b.hp <= 0) destroyBuild(w, b, true);
}

export function hurtTile(w: World, cell: number, damage: number) {
  const t = w.state.tiles[cell];
  if (!t) return;
  t.hp -= damage;
  if (t.hp <= 0) w.dropTile(cell);
}

export function stepGuns(w: World) {
  const s = w.state;
  for (const b of s.builds) {
    if (!b || s.builds[b.cell] !== b) continue;
    const gun = BUILDS[b.type].gun;
    if (!gun || b.readyAt > s.tick || !s.players[b.owner].alive) continue;
    if (b.supplied) b.ammo = SUPPLY.reserve;
    if (gun.kite) continue; // flown by stepKites
    if (b.reload > 0) { b.reload--; continue; }
    if (b.ammo <= 0) continue;
    // An idle gun looks around five times a second, not every tick.
    if ((s.tick + b.id) % 4 !== 0) continue;
    const string = b.type === 'swivel' ? stringFirst(w, b, gun.range) : null;
    const to = string ? string.to : gun.line ? aimLine(w, b, gun.range) : gun.lob ? aimLob(w, b, gun.min, gun.range) : aimSwivel(w, b, gun.range);
    if (to < 0) continue;
    if (!b.supplied) b.ammo--;
    b.aim = to;
    b.reload = secs(gun.reload);
    const flight = Math.max(2, secs(w.dist(b.cell, to) / gun.flight));
    const shot: Shot = { id: s.nextId++, type: b.type, owner: b.owner, from: b.cell, to, born: s.tick, lands: s.tick + flight };
    if (string) shot.string = string.string;
    s.shots.push(shot);
    w.events.push({ e: 'fire', shot });
  }
  const landing = s.shots.filter(h => h.lands <= s.tick);
  if (landing.length) {
    s.shots = s.shots.filter(h => h.lands > s.tick);
    for (const h of landing) land(w, h);
  }
}

/** The nearest standing wall that covers `to` from a flat shot out of `from`, or -1. */
function wallBetween(w: World, from: number, to: number, owner: number): number {
  const ax = w.x(from), az = w.z(from);
  const dx = w.x(to) - ax, dz = w.z(to) - az;
  const len = Math.sqrt(dx * dx + dz * dz);
  const steps = Math.ceil(len * 4);
  for (let i = 1; i <= steps; i++) {
    const c = Math.round(az + (dz * i) / steps) * w.size + Math.round(ax + (dx * i) / steps);
    const b = w.state.builds[c];
    if (!b || b.type !== 'palisade' || b.readyAt > w.state.tick || !w.hostile(b.owner, owner)) continue;
    // Its front must face the gun, within about 60 degrees.
    if (-(DX[b.dir] * dx + DZ[b.dir] * dz) / len > 0.45) return c;
  }
  return -1;
}

/** A Swivel shoots at kite strings, unless a rival gun is near enough to matter more. */
function stringFirst(w: World, b: Build, range: number) {
  const string = w.state.kites.length ? aimString(w, b, range) : null;
  const busy = string && w.state.builds.some(o => o && BUILDS[o.type].gun && w.hostile(o.owner, b.owner) && w.dist(o.cell, b.cell) <= range + 0.5);
  return busy ? null : string;
}

function aimSwivel(w: World, b: Build, range: number): number {
  const s = w.state;
  let best = -1, bestScore = Infinity;
  const consider = (cell: number, bias: number) => {
    const d = w.dist(b.cell, cell);
    if (d > range + 0.5) return;
    const score = d + bias;
    if (score < bestScore) { best = cell; bestScore = score; }
  };
  const r = Math.ceil(range);
  const bx = w.x(b.cell), bz = w.z(b.cell);
  for (let z = Math.max(0, bz - r); z <= Math.min(w.size - 1, bz + r); z++)
    for (let x = Math.max(0, bx - r); x <= Math.min(w.size - 1, bx + r); x++) {
      const c = z * w.size + x;
      const o = s.builds[c], t = s.tiles[c];
      if (o && w.hostile(o.owner, b.owner)) consider(c, BUILDS[o.type].gun ? 0 : o.type === 'palisade' ? 30 : 10);
      else if (t && w.hostile(t.owner, b.owner)) consider(c, 40);
      const h = w.hallAt(c);
      if (h >= 0 && w.hostile(h, b.owner)) consider(c, 15);
    }
  for (const t of s.trundlers) if (w.hostile(t.owner, b.owner)) consider(t.cell, 20);
  if (best < 0) return -1;
  const wall = wallBetween(w, b.cell, best, b.owner);
  return wall >= 0 ? wall : best;
}

/** Straight down the barrel: the first thing standing on the line, or else the nearest planks. */
function aimLine(w: World, b: Build, range: number): number {
  const s = w.state;
  let plank = -1;
  let c = b.cell;
  for (let i = 0; i < range; i++) {
    c = w.near(c, b.dir);
    if (c < 0) break;
    const o = s.builds[c];
    if (o && w.hostile(o.owner, b.owner)) return c;
    const h = w.hallAt(c);
    if (h >= 0 && w.hostile(h, b.owner)) return c;
    const t = s.tiles[c];
    if (plank < 0 && t && w.hostile(t.owner, b.owner)) plank = c;
  }
  return plank;
}

function aimLob(w: World, b: Build, min: number, range: number): number {
  const s = w.state;
  let best = -1, bestScore = 0;
  for (let c = 0; c < s.tiles.length; c++) {
    const d = w.dist(b.cell, c);
    if (d <= min || d > range + 0.5) continue;
    const o = s.builds[c], t = s.tiles[c];
    let score = 0;
    if (o && w.hostile(o.owner, b.owner)) score += o.type === 'magazine' ? 60 : BUILDS[o.type].gun ? 40 : 25;
    if (t && w.hostile(t.owner, b.owner) && t.fire < 0 && t.wetUntil <= s.tick && !t.iron) score += 14;
    const h = w.hallAt(c);
    if (h >= 0 && w.hostile(h, b.owner)) score += 30;
    if (score > 0) score -= d * 0.5;
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return best;
}

function land(w: World, h: Shot) {
  if (h.string !== undefined) { hitString(w, h); return; }
  if (h.type === 'kite') { landBomb(w, h); return; }
  const s = w.state, gun = BUILDS[h.type].gun!;
  const hit = (what: 'build' | 'tile' | 'hall' | 'wall' | 'trundler' | 'miss') =>
    w.events.push({ e: 'hit', cell: h.to, type: h.type, what });
  const b = s.builds[h.to];
  const hall = w.hallAt(h.to);
  if (b && w.hostile(b.owner, h.owner)) {
    hit(b.type === 'palisade' ? 'wall' : 'build');
    hurtBuild(w, b, gun.damage);
  } else if (hall >= 0 && w.hostile(hall, h.owner)) {
    hit('hall');
    w.hurtHall(hall, gun.hall);
  } else {
    const walker = gun.lob ? undefined : s.trundlers.find(t => t.cell === h.to && w.hostile(t.owner, h.owner));
    const t = s.tiles[h.to];
    if (walker) {
      hit('trundler');
      if (walker.load) s.scrap[walker.cell] += walker.load;
      s.trundlers = s.trundlers.filter(k => k !== walker);
      w.events.push({ e: 'splat', cell: walker.cell, owner: walker.owner });
    } else if (t && w.hostile(t.owner, h.owner)) {
      hit('tile');
      hurtTile(w, h.to, gun.damage * TILE.flat);
    } else hit('miss');
  }
  if (gun.lob) ignite(w, h.to, h.owner, true);
}
