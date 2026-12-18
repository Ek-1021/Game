import { BOSS, ENEMIES, PLAYER, SIM, SPITTER } from '../config/balance';
import { headingOf } from '../core/vec2';
import { blockAlong } from './colliders';
import { pushOutOfCrate } from './crate-sim';
import type { Enemy } from './entities';
import { Spit } from './entities';
import { hurtPlayer } from './player-sim';
import type { Run } from './run';
import { spitFlight } from './spit-arc';
import { compact } from './weapon-sim';

const dir = { x: 0, z: 0 };
const near: number[] = [];
/** Shared zero velocity for zombies standing still (never mutated). */
const still: { readonly x: number; readonly z: number } = { x: 0, z: 0 };

/** AI, movement and collisions for every zombie, then their spit projectiles. */
export function updateEnemies(run: Run, dt: number): void {
  const p = run.player;
  for (const e of run.enemies) {
    e.prevX = e.x;
    e.prevZ = e.z;
    if (e.flash > 0) e.flash = Math.max(0, e.flash - SIM.hitFlashDecay * dt);
    if (!e.alive) {
      e.deathTime += dt;
      continue;
    }
    e.age += dt;
    if (e.cooldown > 0) e.cooldown -= dt;
    if (e.emerge > 0) {
      e.emerge = Math.max(0, e.emerge - dt);
      faceToward(e, p.x, p.z);
      continue;
    }

    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const dist = Math.hypot(dx, dz);
    let vx = 0;
    let vz = 0;

    if (e.kind === 'spitter') {
      const v = spitterBrain(run, e, dt, dist, dx, dz);
      vx = v.x;
      vz = v.z;
    } else {
      const v = meleeBrain(run, e, dt, dist, dx, dz);
      vx = v.x;
      vz = v.z;
    }

    // Knockback rides on top of the steering velocity and decays away.
    vx += e.knockX;
    vz += e.knockZ;
    const k = Math.exp(-SIM.knockbackRate * dt);
    e.knockX *= k;
    e.knockZ *= k;
    if (Math.abs(e.knockX) < 1e-3) e.knockX = 0;
    if (Math.abs(e.knockZ) < 1e-3) e.knockZ = 0;

    e.x += vx * dt;
    e.z += vz * dt;
  }

  separate(run);

  for (const e of run.enemies) {
    if (!e.alive) continue;
    // Player and zombies shove each other; the boss does not budge.
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const min = PLAYER.radius + e.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min && d2 > 1e-10) {
      const d = Math.sqrt(d2);
      const overlap = min - d;
      const nx = dx / d;
      const nz = dz / d;
      const playerShare = e.kind === 'boss' ? 1 : 0.5;
      p.x += nx * overlap * playerShare;
      p.z += nz * overlap * playerShare;
      e.x -= nx * overlap * (1 - playerShare);
      e.z -= nz * overlap * (1 - playerShare);
    }
    const mapRadius = e.kind === 'boss' ? SIM.bossMapRadius : e.radius;
    pushOutOfCrate(run, e, mapRadius);
    run.map.resolveCircle(e, mapRadius);
    const moved = Math.hypot(e.x - e.prevX, e.z - e.prevZ);
    const stride = e.kind === 'boss' ? SIM.bossStride : SIM.walkerStride;
    e.animPhase += moved / stride;
    if (e.kind === 'boss') {
      e.strideAcc += moved;
      if (e.strideAcc >= SIM.bossStride * 0.5) {
        e.strideAcc -= SIM.bossStride * 0.5;
        run.emit({ type: 'bossStep', x: e.x, z: e.z });
      }
    }
  }
  pushOutOfCrate(run, p, PLAYER.radius);
  run.map.resolveCircle(p, PLAYER.radius);
}

function meleeBrain(run: Run, e: Enemy, dt: number, dist: number, dx: number, dz: number): { x: number; z: number } {
  const def = ENEMIES[e.kind];
  switch (e.state) {
    case 'chase': {
      if (dist <= def.attackRange && e.cooldown <= 0) {
        setState(e, 'windup');
        faceToward(e, run.player.x, run.player.z);
        run.emit(e.kind === 'boss' ? { type: 'bossWindup', id: e.id } : { type: 'walkerWindup', id: e.id });
        return still;
      }
      return chaseVelocity(run, e, dist, dx, dz, e.speed);
    }
    case 'windup': {
      e.stateTime += dt;
      faceToward(e, run.player.x, run.player.z);
      if (e.stateTime >= def.windup) {
        const hit = dist <= def.hitReach && hurtPlayer(run, e.damage, e.x, e.z, e.kind === 'boss' ? 'boss' : 'melee');
        run.emit({ type: 'enemySwing', id: e.id, kind: e.kind, x: e.x, z: e.z, hit });
        setState(e, 'recover');
        e.cooldown = def.cooldown;
      }
      return still;
    }
    case 'recover': {
      e.stateTime += dt;
      if (e.stateTime >= SIM.meleeRecoverSec) setState(e, 'chase');
      return still;
    }
    default:
      return still;
  }
}

function spitterBrain(run: Run, e: Enemy, dt: number, dist: number, dx: number, dz: number): { x: number; z: number } {
  const p = run.player;
  switch (e.state) {
    case 'chase': {
      const inFireRange = dist <= SPITTER.fireRange;
      // Seen from the mouth: a car or a low wall between them does not hide the player.
      const sees = inFireRange && run.map.lineOfSight(e.x, e.z, p.x, p.z, SPITTER.mouthHeight);
      if (sees && e.cooldown <= 0) {
        setState(e, 'windup');
        faceToward(e, p.x, p.z);
        run.emit({ type: 'spitCharge', id: e.id });
        return still;
      }
      if (!sees || dist > SPITTER.preferredMax) return chaseVelocity(run, e, dist, dx, dz, e.speed);
      faceToward(e, p.x, p.z);
      if (dist < SPITTER.preferredMin && dist > 1e-6) {
        // Back away, but keep facing the player.
        const s = e.speed * SPITTER.retreatFactor;
        return { x: (-dx / dist) * s, z: (-dz / dist) * s };
      }
      return still;
    }
    case 'windup': {
      e.stateTime += dt;
      faceToward(e, p.x, p.z);
      if (e.stateTime >= SPITTER.windup) {
        fireSpit(run, e);
        setState(e, 'recover');
        e.cooldown = SPITTER.cooldown;
      }
      return still;
    }
    case 'recover': {
      e.stateTime += dt;
      if (e.stateTime >= SIM.spitRecoverSec) setState(e, 'chase');
      return still;
    }
    default:
      return still;
  }
}

function fireSpit(run: Run, e: Enemy): void {
  const p = run.player;
  const dx = p.x - e.x;
  const dz = p.z - e.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return;
  const nx = dx / d;
  const nz = dz / d;
  const sx = e.x + nx * SIM.spitMouthForward;
  const sz = e.z + nz * SIM.spitMouthForward;
  const maxDist = Math.min(SPITTER.projectileRange, d - SIM.spitMouthForward + SIM.spitOvershoot);
  run.spits.push(new Spit(sx, sz, nx, nz, maxDist, SPITTER.projectileSpeed, e.damage, SPITTER.projectileRadius));
  run.emit({ type: 'spitFired', id: e.id, x: sx, z: sz });
}

/** Moves spits; they hurt the player on contact and splash on walls or at the end. */
export function updateSpits(run: Run, dt: number): void {
  const p = run.player;
  for (const s of run.spits) {
    if (!s.alive) continue;
    s.prevX = s.x;
    s.prevZ = s.z;
    let len = s.speed * dt;
    if (s.traveled + len > s.maxDist) len = s.maxDist - s.traveled;
    const ex = s.x + s.dirX * len;
    const ez = s.z + s.dirZ * len;

    // Closest approach of this step's segment to the player.
    const ox = p.x - s.x;
    const oz = p.z - s.z;
    const along = Math.max(0, Math.min(len, ox * s.dirX + oz * s.dirZ));
    const cx = s.x + s.dirX * along;
    const cz = s.z + s.dirZ * along;
    const hitR = PLAYER.radius + s.radius;
    // Spit follows its arc: it clears what stays under it and splashes on what does not.
    const flight = spitFlight(s.traveled / s.maxDist, len / s.maxDist);
    let wallT = run.map.shotBlockedAt(s.x, s.z, ex, ez, flight);
    // A supply crate stops spit coming down onto it, like any low prop.
    const crate = run.crate;
    if (crate && crate.alive) wallT = Math.min(wallT, blockAlong(crate.collider, s.x, s.z, ex, ez, flight));
    const wallDist = wallT === Infinity ? Infinity : wallT * len;

    if ((cx - p.x) ** 2 + (cz - p.z) ** 2 <= hitR * hitR && along <= wallDist) {
      s.x = cx;
      s.z = cz;
      s.traveled += along;
      s.alive = false;
      hurtPlayer(run, s.damage, s.x - s.dirX, s.z - s.dirZ, 'spit');
      run.emit({ type: 'spitLanded', x: s.x, z: s.z, hitPlayer: true });
      continue;
    }
    if (wallDist !== Infinity) {
      s.x += s.dirX * wallDist;
      s.z += s.dirZ * wallDist;
      s.traveled += wallDist;
      s.alive = false;
      run.emit({ type: 'spitLanded', x: s.x, z: s.z, hitPlayer: false });
      continue;
    }
    s.x = ex;
    s.z = ez;
    s.traveled += len;
    if (s.traveled >= s.maxDist - 1e-9) {
      s.alive = false;
      run.emit({ type: 'spitLanded', x: s.x, z: s.z, hitPlayer: false });
    }
  }
  compact(run.spits);
}

function setState(e: Enemy, state: Enemy['state']): void {
  e.state = state;
  e.stateTime = 0;
}

function faceToward(e: Enemy, x: number, z: number): void {
  const dx = x - e.x;
  const dz = z - e.z;
  if (dx * dx + dz * dz > 1e-8) e.facing = headingOf(dx, dz);
}

/**
 * Walks around buildings with the flow field; close by with a clear view it
 * steers straight at the player instead.
 */
function chaseVelocity(run: Run, e: Enemy, dist: number, dx: number, dz: number, speed: number): { x: number; z: number } {
  if (dist < 1e-6) return still;
  let ok = false;
  if (dist <= SIM.directChaseRange && run.map.lineOfSight(e.x, e.z, run.player.x, run.player.z)) {
    dir.x = dx / dist;
    dir.z = dz / dist;
    ok = true;
  } else {
    ok = run.flow.direction(e.x, e.z, dir);
  }
  if (!ok) {
    dir.x = dx / dist;
    dir.z = dz / dist;
  }
  e.facing = headingOf(dir.x, dir.z);
  return { x: dir.x * speed, z: dir.z * speed };
}

/** Pushes overlapping zombies apart; bigger zombies move less. */
function separate(run: Run): void {
  const list = run.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i] as Enemy;
    if (!a.alive) continue;
    near.length = 0;
    run.hash.query(a.x, a.z, a.radius + BOSS.radius + 0.5, near);
    for (const j of near) {
      if (j <= i) continue;
      const b = list[j];
      if (!b || !b.alive) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const min = a.radius + b.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      let nx: number;
      let nz: number;
      let d: number;
      if (d2 < 1e-10) {
        // Exactly stacked: split them along a stable, id-based direction.
        const ang = ((a.id * 7919 + b.id * 104729) % 628) / 100;
        nx = Math.sin(ang);
        nz = Math.cos(ang);
        d = 0;
      } else {
        d = Math.sqrt(d2);
        nx = dx / d;
        nz = dz / d;
      }
      const overlap = (min - d) * SIM.overlapResolve;
      const ma = a.radius * a.radius;
      const mb = b.radius * b.radius;
      const shareA = mb / (ma + mb);
      const shareB = 1 - shareA;
      a.x -= nx * overlap * shareA;
      a.z -= nz * overlap * shareA;
      b.x += nx * overlap * shareB;
      b.z += nz * overlap * shareB;
    }
  }
}

/** Removes corpses whose fall animation has finished. */
export function removeCorpses(run: Run): void {
  let w = 0;
  const list = run.enemies;
  for (let r = 0; r < list.length; r++) {
    const e = list[r] as Enemy;
    if (e.alive || e.deathTime < SIM.corpseSec) list[w++] = e;
  }
  list.length = w;
}
