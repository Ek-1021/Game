import { ORBS, PLAYER } from '../config/balance';
import { addXp } from './leveling';
import type { Rng } from '../core/rng';
import type { Orb } from './entities';
import type { Run } from './run';
import { compact } from './weapon-sim';

/**
 * Drops an XP orb with a small random pop. Past the orb cap the value is
 * folded into the oldest orb so no XP is ever lost.
 */
export function dropOrb(run: Run, x: number, z: number, value: number, rng: Rng): Orb | null {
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
    alive: true,
    age: 0,
  };
  run.orbs.push(orb);
  return orb;
}

/** Orbs inside the pickup radius are pulled in; touching the player collects them. */
export function updateOrbs(run: Run, dt: number): void {
  const p = run.player;
  const pickup2 = PLAYER.pickupRadius * PLAYER.pickupRadius;
  const friction = Math.exp(-ORBS.friction * dt);
  for (const o of run.orbs) {
    if (!o.alive) continue;
    o.prevX = o.x;
    o.prevZ = o.z;
    o.age += dt;
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const d2 = dx * dx + dz * dz;
    if (!o.magnet && d2 <= pickup2) o.magnet = true;
    if (o.magnet) {
      const d = Math.sqrt(d2) || 1;
      o.vx += (dx / d) * ORBS.magnetAccel * dt;
      o.vz += (dz / d) * ORBS.magnetAccel * dt;
      const sp = Math.hypot(o.vx, o.vz);
      if (sp > ORBS.magnetMaxSpeed) {
        o.vx = (o.vx / sp) * ORBS.magnetMaxSpeed;
        o.vz = (o.vz / sp) * ORBS.magnetMaxSpeed;
      }
      // Bend the velocity toward the player so orbs never orbit.
      const along = (o.vx * dx + o.vz * dz) / d;
      if (along < 0) {
        o.vx -= (dx / d) * along * 0.5;
        o.vz -= (dz / d) * along * 0.5;
      }
    } else {
      o.vx *= friction;
      o.vz *= friction;
    }
    const nx = o.x + o.vx * dt;
    const nz = o.z + o.vz * dt;
    if (o.magnet || run.map.isWalkable(nx, nz)) {
      o.x = nx;
      o.z = nz;
    } else {
      o.vx = 0;
      o.vz = 0;
    }
    // Collect if this step's path passed through the collect radius.
    if (segmentNear(o.prevX, o.prevZ, o.x, o.z, p.x, p.z, PLAYER.collectRadius)) {
      o.alive = false;
      run.emit({ type: 'xpCollected', value: o.value, x: p.x, z: p.z });
      const gained = addXp(p.xp, o.value);
      for (let i = 0; i < gained; i++) {
        run.pendingLevels++;
        run.emit({ type: 'levelUp', level: p.xp.level - gained + 1 + i });
      }
    }
  }
  compact(run.orbs);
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
