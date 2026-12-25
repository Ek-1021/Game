import { MAGNET, ORBS, PLAYER } from '../config/balance';
import { addXp } from './leveling';
import type { Rng } from '../core/rng';
import { pushOutOfCrate } from './crate-sim';
import type { Orb } from './entities';
import type { Run } from './run';
import { compact } from './weapon-sim';

/**
 * Drops an XP orb with a small random pop. Past the orb cap the value is
 * folded into the oldest orb so no XP is ever lost. `value` is what it holds,
 * a crit orb's (CRIT) too.
 */
export function dropOrb(run: Run, x: number, z: number, value: number, rng: Rng, crit = false): Orb | null {
  if (value <= 0) return null;
  if (run.orbs.length >= ORBS.maxCount) {
    const oldest = run.orbs[0];
    if (oldest) {
      oldest.value += value;
      return oldest;
    }
  }
  const a = rng.range(0, Math.PI * 2);
  const s = rng.range(0.4, 1) * ORBS.popSpeed;
  const orb: Orb = {
    id: run.nextOrbId++,
    x,
    z,
    prevX: x,
    prevZ: z,
    value,
    vx: Math.sin(a) * s,
    vz: Math.cos(a) * s,
    magnet: false,
    vacuum: false,
    crit,
    alive: true,
    age: 0,
  };
  run.orbs.push(orb);
  return orb;
}

/**
 * The XP an orb of `value` gives when collected (Y2: XP Gain). Fractions are
 * kept: the XP bar holds them, so nothing is rounded away over a run.
 */
export function orbXp(run: Run, value: number): number {
  return value * run.player.stats.xpGain;
}

/** Below this travel per step (m) an orb is at rest and skips the collision test. */
const REST_TRAVEL = 1e-5;
const _at = { x: 0, z: 0 };
const _steer = { x: 0, z: 0 };

/**
 * Orbs inside the pickup radius are pulled in; touching the player collects
 * them. Orbs are small circles against the city: a loose orb bounces off what
 * it hits, a pulled one slides along it and, when the survivor is out of
 * sight behind something, follows the zombies' flow field around it. One a
 * crate's magnet took flies straight through everything (MAGNET).
 */
export function updateOrbs(run: Run, dt: number): void {
  const p = run.player;
  const pickup2 = p.stats.pickupRadius * p.stats.pickupRadius;
  const friction = Math.exp(-ORBS.friction * dt);
  const turn = Math.exp(-ORBS.magnetTurn * dt);
  for (const o of run.orbs) {
    if (!o.alive) continue;
    o.prevX = o.x;
    o.prevZ = o.z;
    o.age += dt;
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const d2 = dx * dx + dz * dz;
    if (!o.magnet && d2 <= pickup2) o.magnet = true;
    if (o.vacuum) {
      // Straight at the survivor, faster and faster, through walls, cars and crates alike.
      const d = Math.sqrt(d2) || 1;
      const speed = Math.min(MAGNET.maxSpeed, Math.hypot(o.vx, o.vz) + MAGNET.accel * dt);
      const step = Math.min(d, speed * dt);
      o.vx = (dx / d) * speed;
      o.vz = (dz / d) * speed;
      o.x += (dx / d) * step;
      o.z += (dz / d) * step;
    } else if (o.magnet) {
      const d = Math.sqrt(d2) || 1;
      let sx = dx / d;
      let sz = dz / d;
      if (!run.map.lineOfSight(o.x, o.z, p.x, p.z) && run.flow.directionNear(o.x, o.z, _steer)) {
        sx = _steer.x;
        sz = _steer.z;
      }
      o.vx += sx * ORBS.magnetAccel * dt;
      o.vz += sz * ORBS.magnetAccel * dt;
      const sp = Math.hypot(o.vx, o.vz);
      if (sp > ORBS.magnetMaxSpeed) {
        o.vx = (o.vx / sp) * ORBS.magnetMaxSpeed;
        o.vz = (o.vz / sp) * ORBS.magnetMaxSpeed;
      }
      // Bend the velocity toward the way on so orbs never orbit: what points backward
      // is halved, what points sideways dies out.
      const along = o.vx * sx + o.vz * sz;
      const ax = o.vx - sx * along;
      const az = o.vz - sz * along;
      const keep = along < 0 ? along * 0.5 : along;
      o.vx = sx * keep + ax * turn;
      o.vz = sz * keep + az * turn;
    } else {
      o.vx *= friction;
      o.vz *= friction;
    }
    if (!o.vacuum) moveOrb(run, o, dt);
    // Collect if this step's path passed through the collect radius.
    if (segmentNear(o.prevX, o.prevZ, o.x, o.z, p.x, p.z, PLAYER.collectRadius)) {
      o.alive = false;
      const xp = orbXp(run, o.value);
      run.tally.xpCollected += xp;
      run.emit({ type: 'xpCollected', value: xp, x: p.x, z: p.z, crit: o.crit === true });
      const gained = addXp(p.xp, xp);
      for (let i = 0; i < gained; i++) {
        run.pendingLevels++;
        run.emit({ type: 'levelUp', level: p.xp.level - gained + 1 + i });
      }
    }
  }
  compact(run.orbs);
}

/**
 * Moves the orb by its velocity in steps no longer than its radius, so it
 * cannot pass through even the thinnest pole. Where it is pushed out of a
 * shape, the part of the velocity into the shape is reflected (loose orb,
 * damped by ORBS.bounce) or dropped (pulled orb, which then slides along).
 */
function moveOrb(run: Run, o: Orb, dt: number): void {
  const travel = Math.hypot(o.vx, o.vz) * dt;
  if (travel < REST_TRAVEL) {
    o.vx = 0;
    o.vz = 0;
    return;
  }
  const steps = Math.ceil(travel / ORBS.radius);
  const h = dt / steps;
  for (let k = 0; k < steps; k++) {
    const bx = o.x + o.vx * h;
    const bz = o.z + o.vz * h;
    _at.x = bx;
    _at.z = bz;
    // The crate, then the city (which has the last word), like the bodies.
    const onCrate = pushOutOfCrate(run, _at, ORBS.radius);
    if (run.map.resolveCircle(_at, ORBS.radius) || onCrate) {
      const nx = _at.x - bx;
      const nz = _at.z - bz;
      const l = Math.hypot(nx, nz);
      if (l > 0) {
        const vn = (o.vx * nx + o.vz * nz) / l;
        if (vn < 0) {
          const k2 = o.magnet ? 1 : 1 + ORBS.bounce;
          o.vx -= (k2 * vn * nx) / l;
          o.vz -= (k2 * vn * nz) / l;
        }
      }
    }
    o.x = _at.x;
    o.z = _at.z;
  }
}

function segmentNear(ax: number, az: number, bx: number, bz: number, px: number, pz: number, r: number): boolean {
  const sx = bx - ax;
  const sz = bz - az;
  const l2 = sx * sx + sz * sz;
  let t = l2 > 0 ? ((px - ax) * sx + (pz - az) * sz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + sx * t - px;
  const cz = az + sz * t - pz;
  return cx * cx + cz * cz <= r * r;
}
