import { ENEMIES, PISTOL } from '../config/balance';
import { headingOf } from '../core/vec2';
import { level, segmentSpan } from './colliders';
import type { Bullet } from './entities';
import type { InputState } from './input';
import type { Run } from './run';
import { findTarget } from './targeting';

/** The bullet starts inside the survivor so point-blank zombies still get hit. */
const BULLET_START = 0.2;
/** Largest zombie radius plus the bullet's, for the broad-phase query. */
const HIT_QUERY_PAD = 1.25;

const near: number[] = [];

/**
 * Chooses the aim direction (nearest visible zombie in auto mode, the stick
 * or mouse in manual mode) and fires when the pistol is ready. Each shot uses
 * a round (none with the endless-magazine cheat); an empty magazine reloads by
 * itself, and the weapon keeps aiming but holds its fire until the reload ends.
 */
export function updateWeapon(run: Run, dt: number, input: InputState): void {
  const p = run.player;
  p.fireCooldown -= dt;
  if (p.reloadLeft > 0) {
    p.reloadLeft -= dt;
    if (p.reloadLeft <= 1e-9) {
      p.reloadLeft = 0;
      p.ammo = p.stats.magazine;
      run.emit({ type: 'reloadEnd' });
    }
  }
  let dirX = 0;
  let dirZ = 0;
  let wantsFire = false;

  if (run.aimMode === 'auto') {
    const t = findTarget(p.x, p.z, p.stats.range, run.enemies, run.hash, run.map);
    run.target = t;
    const crate = crateInSight(run, t);
    if (crate) {
      // A crate stands still: no lead.
      run.target = null;
      const l = Math.hypot(crate.x - p.x, crate.z - p.z);
      if (l > 1e-6) {
        dirX = (crate.x - p.x) / l;
        dirZ = (crate.z - p.z) / l;
        wantsFire = true;
      }
    } else if (t) {
      // Lead the target by its current velocity over the bullet's flight time.
      const dx = t.x - p.x;
      const dz = t.z - p.z;
      const flight = Math.hypot(dx, dz) / p.stats.bulletSpeed;
      const vx = (t.x - t.prevX) / dt;
      const vz = (t.z - t.prevZ) / dt;
      const ax = dx + vx * flight;
      const az = dz + vz * flight;
      const l = Math.hypot(ax, az);
      if (l > 1e-6) {
        dirX = ax / l;
        dirZ = az / l;
        wantsFire = true;
      }
    }
    p.aiming = wantsFire;
  } else {
    run.target = null;
    const a = input.aim;
    const l = a ? Math.hypot(a.x, a.z) : 0;
    p.aiming = l > 1e-6;
    if (a && p.aiming) {
      dirX = a.x / l;
      dirZ = a.z / l;
      wantsFire = input.fire;
    }
  }

  if (p.aiming) {
    p.aimX = dirX;
    p.aimZ = dirZ;
    p.facing = headingOf(dirX, dirZ);
  }

  if (!wantsFire) {
    // Holding fire does not bank shots.
    if (p.fireCooldown < 0) p.fireCooldown = 0;
    return;
  }
  if (p.reloadLeft > 0 || p.fireCooldown > 0) return;
  p.fireCooldown += p.stats.fireInterval;
  if (p.fireCooldown < 0) p.fireCooldown = 0;

  run.tally.shotsFired++;
  // The survivor's right, aiming along (dirX, dirZ): a shouldered rifle fires
  // from the right of the centre line. The round starts inside the player's
  // own collision circle, so never inside a wall.
  const sideX = -dirZ * p.stats.muzzleSide;
  const sideZ = dirX * p.stats.muzzleSide;
  run.emit({
    type: 'shot',
    x: p.x + dirX * p.stats.muzzleForward + sideX,
    z: p.z + dirZ * p.stats.muzzleForward + sideZ,
    dirX,
    dirZ,
    weapon: p.stats.weapon,
  });
  const bx = p.x + dirX * BULLET_START + sideX;
  const bz = p.z + dirZ * BULLET_START + sideZ;
  run.bullets.push({
    x: bx,
    z: bz,
    prevX: bx,
    prevZ: bz,
    dirX,
    dirZ,
    traveled: 0,
    damage: p.stats.damage,
    speed: p.stats.bulletSpeed,
    range: p.stats.range,
    alive: true,
    pierce: p.stats.pierce,
    hits: [],
  });
  // The endless-magazine cheat (V3): the round is fired but the count stays.
  if (run.cheats.infiniteAmmo) return;
  p.ammo--;
  if (p.ammo <= 0) {
    p.ammo = 0;
    p.reloadLeft = p.stats.reloadSec;
    run.emit({ type: 'reloadStart', sec: p.stats.reloadSec });
  }
}

/**
 * The supply crate, if auto aim should shoot it: in range, in view and nearer
 * than the zombie it would otherwise aim at.
 */
function crateInSight(run: Run, zombie: { x: number; z: number } | null): { x: number; z: number } | null {
  const c = run.crate;
  if (!c || !c.alive) return null;
  const p = run.player;
  const d2 = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
  if (d2 > p.stats.range * p.stats.range) return null;
  if (zombie && (zombie.x - p.x) ** 2 + (zombie.z - p.z) ** 2 <= d2) return null;
  return run.map.lineOfSight(p.x, p.z, c.x, c.z, PISTOL.shotHeight) ? c : null;
}

const BULLET_FLIGHT = level(PISTOL.shotHeight);

/**
 * Moves bullets with a swept test against zombies and the props and buildings
 * standing in their way. A round with piercing left (X3) goes on through the
 * zombie it hit, within the same step, and never hits that zombie again; a
 * Tank or the Giant stops it (`stopsRounds`), as do walls, the crate and the
 * end of its range.
 */
export function updateBullets(run: Run, dt: number): void {
  for (const b of run.bullets) {
    if (!b.alive) continue;
    b.prevX = b.x;
    b.prevZ = b.z;
    let len = b.speed * dt;
    if (b.traveled + len > b.range) len = b.range - b.traveled;
    if (len <= 0) {
      expire(run, b);
      continue;
    }
    // One segment per zombie passed through; each starts where the last hit was.
    while (b.alive && len > 1e-9) len = flySegment(run, b, len);
    if (b.alive && b.traveled >= b.range - 1e-9) expire(run, b);
  }
  compact(run.bullets);
}

/** Flies `len` metres or up to the first thing struck; returns the length left to fly this step. */
function flySegment(run: Run, b: Bullet, len: number): number {
  const ex = b.x + b.dirX * len;
  const ez = b.z + b.dirZ * len;

  // Bullets fly level at the muzzle's height: they pass over anything lower.
  const wallT = run.map.shotBlockedAt(b.x, b.z, ex, ez, BULLET_FLIGHT);
  const wallDist = wallT === Infinity ? Infinity : wallT * len;

  let hitIndex = -1;
  let hitDist = Infinity;
  near.length = 0;
  run.hash.query(b.x + b.dirX * len * 0.5, b.z + b.dirZ * len * 0.5, len * 0.5 + HIT_QUERY_PAD, near);
  for (const i of near) {
    const e = run.enemies[i];
    if (!e || !e.alive || b.hits.includes(e.id)) continue;
    const d = rayCircle(b, e.x, e.z, e.radius + PISTOL.bulletRadius, len);
    if (d < hitDist) {
      hitDist = d;
      hitIndex = i;
    }
  }

  // The crate is struck whatever the height the round flies at (ruling U2-4).
  const crate = run.crate;
  let crateDist = Infinity;
  if (crate && crate.alive) {
    const span = segmentSpan(crate.collider, b.x, b.z, ex, ez);
    if (span) crateDist = span[0] * len;
  }
  if (crateDist < hitDist && crateDist <= wallDist && crate) {
    advance(b, crateDist);
    b.alive = false;
    run.crates.damage(run, crate, b.damage, b.x, b.z, b.dirX, b.dirZ);
    return 0;
  }

  const e = hitIndex >= 0 && hitDist <= wallDist ? run.enemies[hitIndex] : undefined;
  if (e) {
    advance(b, hitDist);
    // The tally counts rounds that struck a zombie, not zombies struck, so accuracy stays within 100%.
    if (b.hits.length === 0) run.tally.hits++;
    b.hits.push(e.id);
    // Decided before the blow: a zombie that dies of it still stopped the round if it stops rounds.
    const passes = b.pierce > 0 && !ENEMIES[e.kind].stopsRounds;
    const killed = run.damageEnemy(e, b.damage, b.dirX, b.dirZ);
    run.emit({ type: 'bulletHit', x: b.x, z: b.z, dirX: b.dirX, dirZ: b.dirZ, enemyId: e.id, killed, damage: b.damage });
    if (!passes) {
      b.alive = false;
      return 0;
    }
    b.pierce--;
    return len - hitDist;
  }
  if (wallDist !== Infinity) {
    advance(b, wallDist);
    b.alive = false;
    run.emit({ type: 'bulletHit', x: b.x, z: b.z, dirX: b.dirX, dirZ: b.dirZ, enemyId: null, killed: false, damage: b.damage });
    return 0;
  }
  advance(b, len);
  return 0;
}

function advance(b: Bullet, d: number): void {
  b.x += b.dirX * d;
  b.z += b.dirZ * d;
  b.traveled += d;
}

function expire(run: Run, b: Bullet): void {
  b.alive = false;
  run.emit({ type: 'bulletExpired', x: b.x, z: b.z, dirX: b.dirX, dirZ: b.dirZ });
}

/**
 * Distance along the bullet's ray to where it enters a circle, or Infinity if
 * it misses within maxLen. A bullet starting inside the circle hits at 0.
 */
function rayCircle(b: Bullet, cx: number, cz: number, r: number, maxLen: number): number {
  const ox = b.x - cx;
  const oz = b.z - cz;
  const c = ox * ox + oz * oz - r * r;
  if (c <= 0) return 0;
  const bb = ox * b.dirX + oz * b.dirZ;
  if (bb > 0) return Infinity;
  const disc = bb * bb - c;
  if (disc < 0) return Infinity;
  const t = -bb - Math.sqrt(disc);
  return t >= 0 && t <= maxLen ? t : Infinity;
}

/** Removes dead entries in place, keeping order. */
export function compact<T extends { alive: boolean }>(list: T[]): void {
  let w = 0;
  for (let r = 0; r < list.length; r++) {
    const item = list[r] as T;
    if (item.alive) list[w++] = item;
  }
  list.length = w;
}
