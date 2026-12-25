import { AIM_TURN, CRATE, CRIT, DAMAGE_FALLOFF, DUAL_PISTOLS, ENEMIES, PISTOL, WEAPON_IDS, WEAPONS, type WeaponId } from '../config/balance';
import { angleDelta, headingOf } from '../core/vec2';
import { dualPistolsInHands } from './attachments';
import { level, segmentSpan, type Flight } from './colliders';
import type { Bullet, Crate, Enemy, ShotRecord } from './entities';
import type { InputState } from './input';
import { canSee, isNight } from './night';
import type { Run } from './run';
import { findTargets } from './targeting';
import { blastAt, scorch, startFire } from './fire-sim';

/** The bullet starts inside the survivor so point-blank zombies still get hit. */
const BULLET_START = 0.2;
/** Largest zombie radius plus the bullet's, for the broad-phase query. */
const HIT_QUERY_PAD = 1.25;

const near: number[] = [];

/** The magazine, reload, fire timing and aim of one gun: the survivor's own, or the second pistol (X7). */
interface GunState {
  ammo: number;
  reloadLeft: number;
  fireCooldown: number;
  /** Where the gun points now (unit): it turns towards its target at the gun's turn rate (Z2). */
  aimX: number;
  aimZ: number;
}

/** Where a gun wants to point, whether it should fire, and how close the aim must be to fire. */
interface Want {
  x: number;
  z: number;
  fire: boolean;
  /** Radians the gun's aim may be off the wanted line and still fire. */
  tol: number;
}

const right: Want = { x: 0, z: 0, fire: false, tol: 0 };
const left: Want = { x: 0, z: 0, fire: false, tol: 0 };
const targets: Enemy[] = [];

/**
 * Chooses where each gun wants to point (the nearest visible zombie in auto
 * mode, the stick or mouse in manual mode), turns the gun towards it at the
 * gun's turn rate (Z2) and fires once the aim is on it and the gun is ready.
 * Each shot uses a round (none with the endless-magazine cheat); an empty
 * magazine reloads by itself, and the weapon keeps aiming but holds its fire
 * until the reload ends. A gun loaded shell by shell (the shotgun, Z1) loads
 * until full, but aiming by hand the trigger cuts the loading short and the
 * gun fires the shells already in.
 *
 * With the dual pistols (X7) and the pistol in the hands, the second pistol
 * does the same on its own: in auto mode the right gun takes the nearest
 * target and the left the next nearest (both the one if there is one), in
 * manual mode both fire along the aim; the body turns between the two.
 */
export function updateWeapon(run: Run, dt: number, input: InputState): void {
  const p = run.player;
  const dual = dualPistolsInHands(p);
  p.fireCooldown -= dt;
  tickGunReload(run, p, dt, 'right');
  const o = p.offhand;
  if (dual) {
    o.fireCooldown -= dt;
    tickGunReload(run, o, dt, 'left');
  }
  right.fire = false;
  left.fire = false;
  const spreadHalf = p.stats.spread / 2;

  if (run.aimMode === 'auto') {
    // At night only what the soldier can see (Y7).
    const seen = isNight(run) ? (x: number, z: number) => canSee(run, x, z) : undefined;
    findTargets(p.x, p.z, p.stats.range, run.enemies, run.hash, run.map, dual ? 2 : 1, targets, seen);
    const near = targets[0] ?? null;
    run.target = near;
    const crate = crateInSight(run, near);
    // A crate stands still: no lead. Otherwise lead the target by its velocity over the round's flight.
    if (crate) {
      run.target = null;
      wantAt(p, crate, null, CRATE.halfWidth, spreadHalf, dt, right);
    } else if (near) {
      wantAt(p, near, near, near.radius, spreadHalf, dt, right);
    }
    if (dual) {
      // The left gun: the next zombie in view, or with the right on the crate the nearest zombie; else the same target.
      const other = crate ? near : (targets[1] ?? null);
      if (other) wantAt(p, other, other, other.radius, spreadHalf, dt, left);
      else if (crate) wantAt(p, crate, null, CRATE.halfWidth, spreadHalf, dt, left);
      else if (near) wantAt(p, near, near, near.radius, spreadHalf, dt, left);
    }
    p.aiming = right.fire;
  } else {
    run.target = null;
    const a = input.aim;
    const l = a ? Math.hypot(a.x, a.z) : 0;
    if (a && l > 1e-6) {
      right.x = left.x = a.x / l;
      right.z = left.z = a.z / l;
      right.tol = left.tol = AIM_TURN.manualTolerance + spreadHalf;
      // Aiming without the trigger still turns the survivor; aiming is "has a direction".
      right.fire = left.fire = input.fire;
      p.aiming = true;
    } else {
      p.aiming = false;
    }
  }

  // The guns turn towards what they want at the gun's rate; one that wants nothing follows the body.
  const step = p.stats.turnRate * dt;
  const rightOn = p.aiming ? turnGun(p, right, step) : (followHeading(p, p.facing), false);
  o.aiming = dual && left.fire;
  const leftOn = o.aiming ? turnGun(o, left, step) : (followHeading(o, headingOf(p.aimX, p.aimZ)), false);

  if (p.aiming) {
    // Two guns on two targets: the body turns between them (the arms do the rest).
    let fx = p.aimX;
    let fz = p.aimZ;
    if (o.aiming) {
      const sx = p.aimX + o.aimX;
      const sz = p.aimZ + o.aimZ;
      if (Math.hypot(sx, sz) > 0.2) {
        fx = sx;
        fz = sz;
      }
    }
    p.facing = headingOf(fx, fz);
  }

  const side = dual ? DUAL_PISTOLS.muzzleSide : p.stats.muzzleSide;
  fireGun(run, p, right.fire && rightOn, side, 'right');
  if (dual) fireGun(run, o, left.fire && leftOn, -side, 'left');
}

/**
 * Counts a reload down. A magazine fills at once at the end; a gun loaded
 * shell by shell (Z1) takes one shell each time and goes on until full.
 */
function tickGunReload(run: Run, g: GunState, dt: number, hand: 'right' | 'left'): void {
  if (g.reloadLeft <= 0) return;
  g.reloadLeft -= dt;
  if (g.reloadLeft > 1e-9) return;
  const s = run.player.stats;
  if (s.reload === 'shells') {
    g.ammo = Math.min(s.magazine, g.ammo + 1);
    run.emit({ type: 'shellLoaded', ammo: g.ammo, hand });
    if (g.ammo < s.magazine) {
      // The next shell: what was left over of this step counts towards it.
      g.reloadLeft += s.reloadSec;
      if (g.reloadLeft > 1e-9) return;
    }
    g.ammo = s.magazine;
  } else {
    g.ammo = s.magazine;
  }
  g.reloadLeft = 0;
  run.emit(hand === 'right' ? { type: 'reloadEnd', weapon: s.weapon } : { type: 'offhandReloadEnd' });
}

/**
 * Sets `out` to the line at `to`, leading `moving` (a zombie) by its velocity
 * over the round's flight time, with the aim tolerance for a target of radius
 * `r` there: the angle its edge stands off the line, plus half the pellets'
 * cone (a shotgun may fire once its cone reaches the target).
 */
function wantAt(
  p: Run['player'],
  to: { x: number; z: number },
  moving: Enemy | null,
  r: number,
  spreadHalf: number,
  dt: number,
  out: Want,
): void {
  let ax = to.x - p.x;
  let az = to.z - p.z;
  if (moving) {
    const flight = Math.hypot(ax, az) / p.stats.bulletSpeed;
    ax += ((moving.x - moving.prevX) / dt) * flight;
    az += ((moving.z - moving.prevZ) / dt) * flight;
  }
  const l = Math.hypot(ax, az);
  if (l <= 1e-6) return;
  out.x = ax / l;
  out.z = az / l;
  out.fire = true;
  out.tol = Math.max(AIM_TURN.minTolerance, Math.asin(Math.min(1, (r + PISTOL.bulletRadius) / l))) + spreadHalf;
}

/**
 * Turns a gun's aim towards what it wants by at most `step` radians; true when
 * it then points within the wanted tolerance.
 */
function turnGun(g: GunState, want: Want, step: number): boolean {
  const cur = headingOf(g.aimX, g.aimZ);
  const goal = headingOf(want.x, want.z);
  const d = angleDelta(cur, goal);
  const turned = Math.abs(d) <= step ? goal : cur + Math.sign(d) * step;
  g.aimX = Math.sin(turned);
  g.aimZ = Math.cos(turned);
  return Math.abs(angleDelta(turned, goal)) <= want.tol + 1e-9;
}

/** Points an idle gun along a heading (the body's, or the other gun's). */
function followHeading(g: GunState, heading: number): void {
  g.aimX = Math.sin(heading);
  g.aimZ = Math.cos(heading);
}

/**
 * Fires one gun along its aim if it is ready: the round starts `side` metres
 * to the survivor's right of the aim line (negative: left), inside the
 * survivor's own collision circle, so never inside a wall. A shotgun fires its
 * pellets across its cone (Z1).
 */
function fireGun(run: Run, g: GunState, fire: boolean, side: number, hand: 'right' | 'left'): void {
  const p = run.player;
  const s = p.stats;
  if (!fire) {
    // Holding fire does not bank shots.
    if (g.fireCooldown < 0) g.fireCooldown = 0;
    return;
  }
  if (g.reloadLeft > 0) {
    // Aiming by hand, the trigger cuts a shell-by-shell loading short once a shell is in (Eren, Z1).
    if (s.reload !== 'shells' || run.aimMode !== 'manual' || g.ammo <= 0) return;
    g.reloadLeft = 0;
    run.emit(hand === 'right' ? { type: 'reloadEnd', weapon: s.weapon } : { type: 'offhandReloadEnd' });
  }
  if (g.fireCooldown > 0) return;
  g.fireCooldown += s.fireInterval;
  if (g.fireCooldown < 0) g.fireCooldown = 0;

  run.tally.shotsFired++;
  const dirX = g.aimX;
  const dirZ = g.aimZ;
  const sideX = -dirZ * side;
  const sideZ = dirX * side;
  run.emit({
    type: 'shot',
    x: p.x + dirX * s.muzzleForward + sideX,
    z: p.z + dirZ * s.muzzleForward + sideZ,
    dirX,
    dirZ,
    weapon: s.weapon,
    hand,
  });
  const bx = p.x + dirX * BULLET_START + sideX;
  const bz = p.z + dirZ * BULLET_START + sideZ;
  const shot: ShotRecord = { struck: false, scorched: [], scorchedCrate: false };
  const heading = headingOf(dirX, dirZ);
  const n = Math.max(1, s.pellets);
  for (let i = 0; i < n; i++) {
    // Pellets spread evenly over the cone, each at a random place within its own share of it,
    // so every shot covers the whole cone but no two look the same.
    const a = n > 1 ? heading - s.spread / 2 + ((i + run.pelletRng.next()) / n) * s.spread : heading;
    run.bullets.push({
      kind: s.projectile,
      weapon: s.weapon,
      x: bx,
      z: bz,
      prevX: bx,
      prevZ: bz,
      dirX: n > 1 ? Math.sin(a) : dirX,
      dirZ: n > 1 ? Math.cos(a) : dirZ,
      traveled: 0,
      damage: s.damage,
      speed: s.bulletSpeed,
      range: s.range,
      alive: true,
      pierce: s.pierce,
      hits: [],
      knockback: s.knockback / n,
      critChance: s.critChance,
      shot,
      blast: s.blast,
      napalm: s.projectile === 'rocket' ? s.napalm : null,
      flame: s.flame,
      explosive: s.explosive,
    });
  }
  // The endless-magazine cheat (V3): the round is fired but the count stays.
  if (run.cheats.infiniteAmmo) return;
  g.ammo--;
  if (g.ammo <= 0) {
    g.ammo = 0;
    g.reloadLeft = s.reloadSec;
    // The whole reload: the magazine's, or every shell's.
    const sec = s.reload === 'shells' ? s.reloadSec * s.magazine : s.reloadSec;
    run.emit(hand === 'right' ? { type: 'reloadStart', sec, weapon: s.weapon } : { type: 'offhandReloadStart', sec });
  }
}

/**
 * Rolls a critical hit for one blow of a round (A3), on the run's own crit
 * stream so a run stays the same from its seed. Every blow rolls once: a
 * pellet, and each zombie a piercing round passes through.
 */
function rollCrit(run: Run, b: Bullet): boolean {
  const crit = b.critChance > 0 && run.critRng.next() < b.critChance;
  if (crit) run.tally.crits++;
  return crit;
}

/** A round's or a flame's damage where it is now (not a rocket's: that loses nothing): it falls off as it flies (Z7), to −DAMAGE_FALLOFF.atMaxRange at the end of its range. */
export function damageAt(b: Pick<Bullet, 'damage' | 'traveled' | 'range'>): number {
  const share = b.range > 0 ? Math.min(1, Math.max(0, b.traveled / b.range)) : 0;
  return b.damage * (1 - DAMAGE_FALLOFF.atMaxRange * share);
}

/**
 * The supply crate auto aim should shoot, if any: the nearest one in range, in
 * view and nearer than the zombie it would otherwise aim at.
 */
function crateInSight(run: Run, zombie: { x: number; z: number } | null): { x: number; z: number } | null {
  const p = run.player;
  let best: { x: number; z: number } | null = null;
  let best2 = p.stats.range * p.stats.range;
  if (zombie) best2 = Math.min(best2, (zombie.x - p.x) ** 2 + (zombie.z - p.z) ** 2);
  for (const c of run.standingCrates()) {
    const d2 = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
    if (d2 >= best2 || !canSee(run, c.x, c.z)) continue;
    if (!run.map.lineOfSight(p.x, p.z, c.x, c.z, PISTOL.shotHeight)) continue;
    best = c;
    best2 = d2;
  }
  return best;
}

/** Each gun's flight: level at its muzzle's height (beta 1.2: the rocket's is higher). */
const FLIGHTS = Object.fromEntries(WEAPON_IDS.map((id) => [id, level(WEAPONS[id].flightHeight)])) as Record<WeaponId, Flight>;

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
  if (b.kind === 'flame') return flyFlame(run, b, len);
  const ex = b.x + b.dirX * len;
  const ez = b.z + b.dirZ * len;

  // Bullets fly level at the muzzle's height: they pass over anything lower.
  const wallT = run.map.shotBlockedAt(b.x, b.z, ex, ez, FLIGHTS[b.weapon]);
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
  let crate: Crate | null = null;
  let crateDist = Infinity;
  for (const c of run.standingCrates()) {
    const span = segmentSpan(c.collider, b.x, b.z, ex, ez);
    if (!span || span[0] * len >= crateDist) continue;
    crate = c;
    crateDist = span[0] * len;
  }
  if (crateDist < hitDist && crateDist <= wallDist && crate) {
    advance(b, crateDist);
    b.alive = false;
    // A rocket bursts on the crate: its burst strikes the crate and what stands round it (B3).
    if (b.kind === 'rocket') {
      explode(run, b);
      return 0;
    }
    // Eren (A3): "Verilen her hasar, kurşunlarla verilen her bir ayrı hasar için zar atılsın": the crate's too.
    const crit = rollCrit(run, b);
    run.crates.damage(run, crate, damageAt(b) * (crit ? CRIT.multiplier : 1), b.x, b.z, b.dirX, b.dirZ, crit);
    return 0;
  }

  const e = hitIndex >= 0 && hitDist <= wallDist ? run.enemies[hitIndex] : undefined;
  if (e && b.kind === 'rocket') {
    // A rocket bursts on the first zombie it strikes (Eren: "Roket ilk çarptığı zombide patlıyor").
    advance(b, hitDist);
    b.alive = false;
    explode(run, b);
    return 0;
  }
  if (e) {
    advance(b, hitDist);
    // The tally counts shots that struck a zombie, not zombies or pellets that did, so accuracy stays within 100%.
    if (!b.shot.struck) {
      b.shot.struck = true;
      run.tally.hits++;
    }
    b.hits.push(e.id);
    // Decided before the blow: a zombie that dies of it still stopped the round if it stops rounds.
    const passes = b.pierce > 0 && !ENEMIES[e.kind].stopsRounds;
    // A crit doubles the damage the round deals here, after every boost and the falloff (A3).
    const crit = rollCrit(run, b);
    const damage = damageAt(b) * (crit ? CRIT.multiplier : 1);
    const killed = run.damageEnemy(e, damage, b.dirX, b.dirZ, b.knockback, crit);
    if (killed) run.bestRound = Math.max(run.bestRound, (b.kills = (b.kills ?? 0) + 1));
    run.emit({ type: 'bulletHit', x: b.x, z: b.z, dirX: b.dirX, dirZ: b.dirZ, enemyId: e.id, killed, damage, crit });
    // Explosive Bullets (B1): a zombie this round kills bursts. Only the round's kills: no chains.
    if (killed && b.explosive) {
      blastAt(run, e.x, e.z, b.explosive.blast, damage * b.explosive.damageShare, b.critChance, 'explosive', e.id, b.dirX, b.dirZ, null);
    }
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
    if (b.kind === 'rocket') {
      explode(run, b);
      return 0;
    }
    run.emit({ type: 'bulletHit', x: b.x, z: b.z, dirX: b.dirX, dirZ: b.dirZ, enemyId: null, killed: false, damage: damageAt(b), crit: false });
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
  // A rocket that reaches the end of its range bursts there (B3).
  if (b.kind === 'rocket') {
    explode(run, b);
    return;
  }
  run.emit({ type: 'bulletExpired', x: b.x, z: b.z, dirX: b.dirX, dirZ: b.dirZ, kind: b.kind === 'flame' ? 'flame' : 'round' });
}

/**
 * A rocket bursts where it is now (B3): the burst deals the rocket's damage
 * whole, however far it flew (no falloff for the rocket), and with the Napalm Rocket
 * leaves fire over the burst's whole area.
 */
function explode(run: Run, b: Bullet): void {
  const blast = b.blast;
  if (!blast) return;
  blastAt(run, b.x, b.z, blast, b.damage, b.critChance, 'rocket', null, b.dirX, b.dirZ, b.shot);
  if (b.napalm) startFire(run, b.x, b.z, blast.radius, b.napalm);
}

/** A flame puff's radius where it is now (B4): it grows from the muzzle to the end of its range. */
export function puffRadius(b: Pick<Bullet, 'flame' | 'traveled' | 'range'>): number {
  const f = b.flame;
  if (!f) return 0;
  const t = b.range > 0 ? Math.min(1, Math.max(0, b.traveled / b.range)) : 1;
  return f.radiusStart + (f.radiusEnd - f.radiusStart) * t;
}

/**
 * A puff of flame flies `len` metres (B4): it scorches every zombie its
 * growing ball touches on the way (each once a burst) and the crate (once a
 * burst), passes through them all, and stops at a wall.
 */
function flyFlame(run: Run, b: Bullet, len: number): number {
  const ex = b.x + b.dirX * len;
  const ez = b.z + b.dirZ * len;
  const wallT = run.map.shotBlockedAt(b.x, b.z, ex, ez, FLIGHTS[b.weapon]);
  const reach = wallT === Infinity ? len : wallT * len;
  // The ball as big as it gets on this piece of the way, so nothing it passes slips by.
  const r = puffRadius({ flame: b.flame, traveled: b.traveled + reach, range: b.range });
  near.length = 0;
  run.hash.query(b.x + b.dirX * reach * 0.5, b.z + b.dirZ * reach * 0.5, reach * 0.5 + r + HIT_QUERY_PAD, near);
  const touched: Enemy[] = [];
  for (const i of near) {
    const e = run.enemies[i];
    if (!e || !e.alive || e.emerge > 0 || b.shot.scorched.includes(e.id)) continue;
    if (segmentPointDist(b.x, b.z, b.dirX, b.dirZ, reach, e.x, e.z) <= r + e.radius) touched.push(e);
  }
  // Scorched in the order the puff reaches them.
  touched.sort((p, q) => alongDist(b, p) - alongDist(b, q));
  for (const e of touched) {
    const along = Math.max(0, Math.min(reach, alongDist(b, e)));
    scorch(run, e, b, damageAt({ damage: b.damage, traveled: b.traveled + along, range: b.range }));
  }
  // Crates stand farther apart than a flame reaches (CRATE.apart): a shot scorches one at most.
  for (const crate of b.shot.scorchedCrate ? [] : run.standingCrates()) {
    const d = segmentPointDist(b.x, b.z, b.dirX, b.dirZ, reach, crate.x, crate.z);
    if (d <= r + CRATE.halfWidth) {
      b.shot.scorchedCrate = true;
      const crit = rollCrit(run, b);
      run.crates.damage(run, crate, damageAt(b) * (crit ? CRIT.multiplier : 1), crate.x, crate.z, b.dirX, b.dirZ, crit);
    }
  }
  advance(b, reach);
  if (wallT !== Infinity) {
    b.alive = false;
    run.emit({ type: 'bulletExpired', x: b.x, z: b.z, dirX: b.dirX, dirZ: b.dirZ, kind: b.kind === 'flame' ? 'flame' : 'round' });
  }
  return 0;
}

/** Distance along a bullet's way to the point nearest (x, z). */
function alongDist(b: Bullet, e: { x: number; z: number }): number {
  return (e.x - b.x) * b.dirX + (e.z - b.z) * b.dirZ;
}

/** Distance from (px, pz) to the segment from (x, z) along the unit (dx, dz) for `len` metres. */
function segmentPointDist(x: number, z: number, dx: number, dz: number, len: number, px: number, pz: number): number {
  const t = Math.max(0, Math.min(len, (px - x) * dx + (pz - z) * dz));
  return Math.hypot(px - (x + dx * t), pz - (z + dz * t));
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
