/**
 * Bursts and fire (beta 1.2): the rocket launcher's burst (B3) and the fire
 * the Napalm Rocket leaves, the burst a zombie killed by a sniper round with
 * Explosive Bullets sets off (B1), and the flamethrower's scorch and the burn
 * it sets (B4). None of them ever harms the soldier. The dead of the powder keg
 * challenge do: their blasts are the last thing here.
 */
import { CRATE, CRIT, type BlastDef } from '../config/balance';
import type { Bullet, Enemy, FireZone, ShotRecord } from './entities';
import type { BlastSource } from './events';
import { hurtPlayer } from './player-sim';
import type { Run } from './run';

const near: number[] = [];

/** Largest zombie radius, for the broad-phase queries. */
const ZOMBIE_PAD = 1.25;

/**
 * Rolls a critical hit for one blow (A3) on the run's own crit stream: every
 * blow a burst or a scorch strikes rolls on its own, as each pellet and each
 * zombie a round passes through does. Fire's bites over time never crit.
 */
export function rollBlowCrit(run: Run, critChance: number): boolean {
  const crit = critChance > 0 && run.critRng.next() < critChance;
  if (crit) run.tally.crits++;
  return crit;
}

/**
 * A burst of `def.radius` metres at (x, z) dealing `damage` at its middle,
 * `def.edgeShare` of it at its edge and straight down in between, to every
 * zombie it reaches (by its edge, not its middle) but `exclude`, and to the
 * crate. Each blow rolls its own crit. Zombies are pushed out from the middle.
 * `dirX`/`dirZ`: the way the burst counts as facing for a zombie standing
 * right at its middle. Returns how many zombies it caught.
 */
export function blastAt(
  run: Run,
  x: number,
  z: number,
  def: BlastDef,
  damage: number,
  critChance: number,
  source: BlastSource,
  exclude: number | null,
  dirX: number,
  dirZ: number,
  shot: ShotRecord | null,
): number {
  const r = def.radius;
  near.length = 0;
  run.hash.query(x, z, r + ZOMBIE_PAD, near);
  // Struck in id order, so a run stays the same from its seed whatever order the hash keeps.
  const caught: Enemy[] = [];
  for (const i of near) {
    const e = run.enemies[i];
    if (!e || !e.alive || e.emerge > 0 || e.id === exclude) continue;
    const d = Math.hypot(e.x - x, e.z - z);
    if (d - e.radius > r) continue;
    caught.push(e);
  }
  caught.sort((a, b) => a.id - b.id);
  for (const e of caught) {
    const dx = e.x - x;
    const dz = e.z - z;
    const d = Math.hypot(dx, dz);
    const share = burstShare(def, d);
    const ux = d > 1e-6 ? dx / d : dirX;
    const uz = d > 1e-6 ? dz / d : dirZ;
    const crit = rollBlowCrit(run, critChance);
    const dealt = damage * share * (crit ? CRIT.multiplier : 1);
    const killed = run.damageEnemy(e, dealt, ux, uz, def.knockback * share, crit);
    run.emit({ type: 'bulletHit', x: e.x, z: e.z, dirX: ux, dirZ: uz, enemyId: e.id, killed, damage: dealt, crit });
  }
  if (shot && caught.length > 0 && !shot.struck) {
    shot.struck = true;
    run.tally.hits++;
  }
  // A crate is in the burst when any part of it is (its box, as a circle round it).
  for (const c of run.standingCrates()) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d - CRATE.halfWidth <= r) {
      const ux = d > 1e-6 ? (c.x - x) / d : dirX;
      const uz = d > 1e-6 ? (c.z - z) / d : dirZ;
      const crit = rollBlowCrit(run, critChance);
      run.crates.damage(run, c, damage * burstShare(def, d) * (crit ? CRIT.multiplier : 1), c.x, c.z, ux, uz, crit);
    }
  }
  run.emit({ type: 'blast', x, z, radius: r, source, hits: caught.length });
  return caught.length;
}

/** The share of a burst's damage at `d` metres from its middle: 1 there, `edgeShare` at its edge. */
export function burstShare(def: BlastDef, d: number): number {
  const t = def.radius > 0 ? Math.min(1, Math.max(0, d / def.radius)) : 0;
  return 1 - (1 - def.edgeShare) * t;
}

/** Leaves napalm fire at (x, z) (B3). */
export function startFire(run: Run, x: number, z: number, radius: number, n: NonNullable<Bullet['napalm']>): FireZone {
  const f: FireZone = {
    id: run.nextFireId++,
    x,
    z,
    radius,
    left: n.sec,
    sec: n.sec,
    wait: n.tickSec,
    tickSec: n.tickSec,
    tickDamage: n.tickDamage,
    alive: true,
  };
  run.fires.push(f);
  run.emit({ type: 'fireStarted', id: f.id, x, z, radius, sec: n.sec });
  return f;
}

/**
 * Burns the napalm fires down: every `tickSec` each one bites every zombie
 * standing in it (its middle inside the fire), and goes out when its time is
 * up (the last bite comes as it goes out). Fires that overlap each bite.
 */
export function updateFires(run: Run, dt: number): void {
  for (const f of run.fires) {
    if (!f.alive) continue;
    f.left -= dt;
    f.wait -= dt;
    if (f.wait <= 1e-9) {
      f.wait += f.tickSec;
      near.length = 0;
      run.hash.query(f.x, f.z, f.radius + ZOMBIE_PAD, near);
      const inside: Enemy[] = [];
      for (const i of near) {
        const e = run.enemies[i];
        if (!e || !e.alive || e.emerge > 0) continue;
        if (Math.hypot(e.x - f.x, e.z - f.z) <= f.radius) inside.push(e);
      }
      inside.sort((a, b) => a.id - b.id);
      for (const e of inside) {
        const killed = run.damageEnemy(e, f.tickDamage, 0, 0, 0);
        run.emit({ type: 'burnTick', enemyId: e.id, x: e.x, z: e.z, damage: f.tickDamage, killed });
      }
    }
    if (f.left <= 1e-9) f.alive = false;
  }
  let w = 0;
  for (const f of run.fires) if (f.alive) run.fires[w++] = f;
  run.fires.length = w;
}

/**
 * A burst of flame reaches a zombie (B4): it takes the puff's damage, once a
 * burst however many puffs reach it, and burns. Burning does not stack: a
 * burning zombie burns again from the full length, at the larger bite of the
 * two, and its next bite stays when it was.
 */
export function scorch(run: Run, e: Enemy, b: Bullet, damage: number): void {
  const shot = b.shot;
  if (shot.scorched.includes(e.id)) return;
  shot.scorched.push(e.id);
  if (!shot.struck) {
    shot.struck = true;
    run.tally.hits++;
  }
  const crit = rollBlowCrit(run, b.critChance);
  const dealt = damage * (crit ? CRIT.multiplier : 1);
  const killed = run.damageEnemy(e, dealt, b.dirX, b.dirZ, b.knockback, crit);
  run.emit({ type: 'scorched', enemyId: e.id, x: e.x, z: e.z, damage: dealt, killed, crit });
  const f = b.flame;
  if (killed || !f) return;
  if (e.burnLeft <= 0) {
    e.burnWait = f.burnTickSec;
    e.burnTick = f.burnTick;
  } else {
    e.burnTick = Math.max(e.burnTick, f.burnTick);
  }
  e.burnLeft = f.burnSec;
  e.burnEvery = f.burnTickSec;
}

/** Burning zombies lose their bite every `burnEvery` until the burn runs out; the last bite comes as it does. */
export function updateBurns(run: Run, dt: number): void {
  for (const e of run.enemies) {
    if (!e.alive || e.burnLeft <= 0) continue;
    e.burnLeft -= dt;
    e.burnWait -= dt;
    if (e.burnWait <= 1e-9) {
      e.burnWait += e.burnEvery;
      const killed = run.damageEnemy(e, e.burnTick, 0, 0, 0);
      run.emit({ type: 'burnTick', enemyId: e.id, x: e.x, z: e.z, damage: e.burnTick, killed });
      if (killed) continue;
    }
    if (e.burnLeft <= 1e-9) {
      e.burnLeft = 0;
      e.burnWait = 0;
      e.burnTick = 0;
    }
  }
}

/**
 * The powder keg challenge: a zombie that died goes off after a short fuse, its
 * blast hurting the zombies and the survivor near it. A zombie that blast kills
 * gets a fuse of its own, so a crowd goes up in a chain.
 */
export function updateCharges(run: Run, dt: number): void {
  const powder = run.rules.powder;
  if (!powder || run.charges.length === 0) return;
  const due: number[] = [];
  run.charges.forEach((c, i) => {
    c.wait -= dt;
    if (c.wait <= 1e-9) due.push(i);
  });
  if (due.length === 0) return;
  const going = due.map((i) => run.charges[i]!);
  let w = 0;
  for (const c of run.charges) if (c.wait > 1e-9) run.charges[w++] = c;
  run.charges.length = w;
  const p = run.player;
  for (const c of going) {
    blastAt(run, c.x, c.z, powder.blast, c.damage, 0, 'powder', null, 0, 1, null);
    if (Math.hypot(p.x - c.x, p.z - c.z) <= powder.blast.radius && run.map.lineOfSight(c.x, c.z, p.x, p.z)) {
      hurtPlayer(run, powder.playerDamage * run.mode.damage, c.x, c.z, 'blast');
    }
  }
}
