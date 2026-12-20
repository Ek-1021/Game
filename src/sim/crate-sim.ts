/**
 * Military supply crates (U2). A crate drops at a random time on open ground
 * near the survivor, one at a time. Rounds break it, and only then is its
 * loot rolled: a heal, a level's worth of XP, or a short damage or fire rate
 * boost. The survivor takes the loot by walking over it. The crate is a box
 * that bodies, spit and orbs cannot pass; rounds strike it whatever their
 * height (ruling U2-4: it stands lower than a gun is held, yet it has to be
 * shot open).
 */
import { CRATE, LOOT_KINDS, SUPPLY_BOOSTS, type LootKind } from '../config/balance';
import type { Rng } from '../core/rng';
import { specialFactor } from './cheats';
import { box, pushOut } from './colliders';
import type { Crate, Loot } from './entities';
import { addXp, xpToNext } from './leveling';
import type { Run } from './run';
import { compact } from './weapon-sim';

/** Radius of the circle around the crate's box. */
export const CRATE_RADIUS = Math.hypot(CRATE.halfLength, CRATE.halfWidth);

/** Tries per drop at finding open ground before waiting `CRATE.retrySec`. */
const SPOT_TRIES = 24;
/** Cells findWalkableNear may move a spot. */
const SPOT_SEARCH = 3;

/** Decides when and where crates drop; owns their random numbers. */
export class CrateDirector {
  /** Seconds until the next drop (counts only while no crate stands). */
  timer: number;
  private nextId = 1;
  private nextLootId = 1;

  constructor(private readonly rng: Rng) {
    this.timer = rng.range(CRATE.firstMinSec, CRATE.firstMaxSec);
  }

  update(run: Run, dt: number, dropping: boolean): void {
    if (dropping && !run.crate) {
      // The crate frequency cheat (Y4) runs the wait faster or slower.
      this.timer -= dt * specialFactor(run.cheats, 'crateRate');
      if (this.timer <= 0) {
        const spot = this.pickSpot(run);
        if (spot) this.place(run, spot.x, spot.z, spot.rot);
        else this.timer = CRATE.retrySec;
      }
    }
    const c = run.crate;
    if (c) {
      c.age += dt;
      if (c.flash > 0) c.flash = Math.max(0, c.flash - 6 * dt);
    }
    collectLoot(run, dt);
    tickBoosts(run, dt);
  }

  /** Puts a crate at (x, z), replacing any standing one (also for tests and debug). */
  place(run: Run, x: number, z: number, rot = 0): Crate {
    if (run.crate) run.crate.alive = false;
    const crate: Crate = {
      id: this.nextId++,
      x,
      z,
      rot,
      hp: CRATE.hp,
      maxHp: CRATE.hp,
      flash: 0,
      age: 0,
      alive: true,
      collider: box(x, z, CRATE.halfLength, CRATE.halfWidth, rot, CRATE.height),
    };
    run.crate = crate;
    run.emit({ type: 'crateDropped', x, z });
    return crate;
  }

  /**
   * Deals a round's damage to the crate (already doubled when `crit`, A3); at
   * zero it breaks and its loot is rolled now.
   */
  damage(run: Run, crate: Crate, amount: number, hitX: number, hitZ: number, dirX: number, dirZ: number, crit = false): boolean {
    if (!crate.alive) return false;
    crate.hp = Math.max(0, crate.hp - amount);
    crate.flash = 1;
    const broken = crate.hp <= 0;
    run.emit({ type: 'crateHit', x: hitX, z: hitZ, dirX, dirZ, damage: amount, broken, crit });
    if (!broken) return false;
    crate.alive = false;
    if (run.crate === crate) run.crate = null;
    run.tally.cratesOpened++;
    const kind = this.rng.pick(LOOT_KINDS);
    this.drop(run, kind, crate.x, crate.z);
    run.emit({ type: 'crateBroken', x: crate.x, z: crate.z, kind });
    this.timer = this.rng.range(CRATE.nextMinSec, CRATE.nextMaxSec);
    return true;
  }

  /** Leaves loot of `kind` on the ground (a broken crate, tests and debug). */
  drop(run: Run, kind: LootKind, x: number, z: number): Loot {
    const loot: Loot = { id: this.nextLootId++, kind, x, z, age: 0, alive: true };
    run.loot.push(loot);
    return loot;
  }

  /**
   * Open, reachable ground minDist..maxDist from the survivor, with room for
   * the crate and a margin around it. Null if none was found this time.
   */
  private pickSpot(run: Run): { x: number; z: number; rot: number } | null {
    const p = run.player;
    for (let i = 0; i < SPOT_TRIES; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(CRATE.minDist, CRATE.maxDist);
      const at = run.map.findWalkableNear(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, SPOT_SEARCH);
      if (!at) continue;
      const dist = Math.hypot(at.x - p.x, at.z - p.z);
      if (dist < CRATE.minDist || dist > CRATE.maxDist) continue;
      if (run.map.blockedAt(at.x, at.z, CRATE_RADIUS + CRATE.clearance)) continue;
      if (!run.flow.reachable(at.x, at.z)) continue;
      // Square to the streets, give or take a little.
      const rot = this.rng.pick([0, Math.PI / 2]) + this.rng.range(-0.2, 0.2);
      return { x: at.x, z: at.z, rot };
    }
    return null;
  }
}

/** Pushes a circle of radius r out of the standing crate. Mutates p; true if it moved. */
export function pushOutOfCrate(run: Run, p: { x: number; z: number }, r: number): boolean {
  const c = run.crate;
  return c !== null && c.alive && pushOut(c.collider, p, r);
}

/** The survivor takes the loot they stand on. */
function collectLoot(run: Run, dt: number): void {
  if (run.loot.length === 0) return;
  const p = run.player;
  const r2 = CRATE.pickupRadius * CRATE.pickupRadius;
  for (const l of run.loot) {
    if (!l.alive) continue;
    l.age += dt;
    if ((l.x - p.x) ** 2 + (l.z - p.z) ** 2 > r2) continue;
    // A medkit is left on the ground while health is full, for when it is needed.
    if (l.kind === 'heal' && p.hp >= p.maxHp) continue;
    l.alive = false;
    run.emit({ type: 'lootCollected', kind: l.kind, amount: applyLoot(run, l.kind), x: l.x, z: l.z });
  }
  compact(run.loot);
}

/** Applies loot to the survivor; returns what it gave (health, XP or the boost's share). */
function applyLoot(run: Run, kind: LootKind): number {
  const p = run.player;
  switch (kind) {
    case 'heal': {
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * CRATE.healFraction);
      return p.hp - before;
    }
    case 'xp': {
      const amount = xpToNext(p.xp.level);
      run.tally.xpCollected += amount;
      const gained = addXp(p.xp, amount);
      for (let i = 0; i < gained; i++) {
        run.pendingLevels++;
        run.emit({ type: 'levelUp', level: p.xp.level - gained + 1 + i });
      }
      return amount;
    }
    case 'damage':
    case 'attackSpeed':
      run.boosts[kind] = CRATE.boostSec;
      run.refreshStats();
      return CRATE.boostPct;
  }
}

/** Counts the boosts down; one that runs out takes its share away again. */
function tickBoosts(run: Run, dt: number): void {
  for (const k of SUPPLY_BOOSTS) {
    if (run.boosts[k] <= 0) continue;
    run.boosts[k] -= dt;
    if (run.boosts[k] <= 1e-9) {
      run.boosts[k] = 0;
      run.refreshStats();
      run.emit({ type: 'boostEnded', kind: k });
    }
  }
}
