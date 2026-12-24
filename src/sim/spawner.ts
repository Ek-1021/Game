import {
  BOSS_PHASE_SPAWN,
  RUN,
  SIM,
  SPAWN,
  SURGE,
  TANK_SLAM,
  type EnemyKind,
  type SpawnRow,
  type ViewBox,
} from '../config/balance';
import type { Rng } from '../core/rng';
import { headingOf } from '../core/vec2';
import { difficultyAt } from './difficulty';
import type { Run } from './run';
import type { SpawnerSave } from './run-save';

/** Number of minutes with a surge before the boss (surges at m:30 for m < this). */
const SURGE_MINUTES = Math.floor(RUN.bossTimeSec / 60);

/** Every one of a challenge's horde is of its own kind, so the shares of the others are none. */
const NO_SHARES = { spitterShare: 0, runnerShare: 0, exploderShare: 0, tankShare: 0 } as const;

/** A horde's value at `time`, between its start and its end at 10:00 (HordeDef). */
function hordeAt([from, to]: readonly [number, number], time: number): number {
  return from + (to - from) * Math.min(1, time / RUN.bossTimeSec);
}

/**
 * Decides when, where and what zombies appear: a steady trickle that tracks
 * the difficulty curve (DIFFICULTY, smooth through each minute, Runners,
 * Exploders and Tanks among it in time), a ring-shaped surge of walkers and
 * spitters every minute at :30, the boss at
 * 10:00, and relocation of zombies the player has left far behind. A
 * challenge's rules can ask for one kind only, and for the Giant more than once.
 */
export class SpawnDirector {
  private budget = 1;
  private nextSurgeMinute = 0;
  private relocateTimer: number = SIM.relocateIntervalSec;
  /** Giants that have come so far (RunRules.giants). */
  giantsCome = 0;
  /** True once the run's last Giant has come: beating it wins. */
  bossSpawned = false;

  constructor(private readonly rng: Rng) {}

  save(): SpawnerSave {
    const { budget, nextSurgeMinute, relocateTimer, giantsCome, bossSpawned } = this;
    return { rng: this.rng.position, budget, nextSurgeMinute, relocateTimer, giantsCome, bossSpawned };
  }

  load(s: SpawnerSave): void {
    this.rng.at(s.rng);
    this.budget = s.budget;
    this.nextSurgeMinute = s.nextSurgeMinute;
    this.relocateTimer = s.relocateTimer;
    this.giantsCome = s.giantsCome;
    this.bossSpawned = s.bossSpawned;
  }

  /** Nearest distance from the player at which a zombie may appear. */
  spawnRadius(view: ViewBox): number {
    return Math.min(-view.minX, view.maxX, -view.minZ, view.maxZ) + SPAWN.margin * 0.5;
  }

  /** Zombies farther than this are moved back in front of the player. */
  relocateDistance(view: ViewBox): number {
    return SPAWN.relocateFactor * (Math.max(-view.minX, view.maxX, -view.minZ, view.maxZ) + SPAWN.margin);
  }

  /** Re-aligns the surge schedule after a debug time jump. */
  onTimeSkip(time: number): void {
    this.nextSurgeMinute = Math.max(0, Math.ceil((time - SURGE.atSecond) / 60));
  }

  /**
   * The spawn row in effect now: the curve's, or the boss phase's while the
   * boss lives, with as many zombies kept alive, and coming as fast, as the
   * run's difficulty asks (Y6).
   */
  row(run: Run): SpawnRow {
    const { count } = run.mode;
    const { horde } = run.rules;
    const boss = run.boss?.alive === true;
    if (horde) {
      // A challenge's horde thins as much as the main game's does while the Giant lives.
      const thin = boss ? BOSS_PHASE_SPAWN.targetAlive / difficultyAt(RUN.bossTimeSec / 60).targetAlive : 1;
      return {
        targetAlive: Math.max(1, Math.round(hordeAt(horde.alive, run.time) * count * thin)),
        perSec: hordeAt(horde.perSec, run.time) * count,
        ...NO_SHARES,
      };
    }
    if (boss) {
      return { ...BOSS_PHASE_SPAWN, targetAlive: Math.round(BOSS_PHASE_SPAWN.targetAlive * count), perSec: BOSS_PHASE_SPAWN.perSec * count };
    }
    const d = difficultyAt(run.minutes());
    return {
      targetAlive: Math.round(d.targetAlive * count),
      perSec: d.perSec * count,
      spitterShare: d.spitterShare,
      runnerShare: d.runnerShare,
      exploderShare: d.exploderShare,
      tankShare: d.tankShare,
    };
  }

  /**
   * The kind of the next trickle zombie, by the row's shares (one draw):
   * spitter, Runner, Exploder, Tank, otherwise a walker. A Tank drawn while
   * TANK_SLAM.maxAlive already live comes as a walker instead. A challenge's
   * horde is all of its one kind.
   */
  pickKind(run: Run, row: SpawnRow): EnemyKind {
    if (run.rules.horde) return run.rules.horde.kind;
    let r = this.rng.next();
    if ((r -= row.spitterShare) < 0) return 'spitter';
    if ((r -= row.runnerShare) < 0) return 'runner';
    if ((r -= row.exploderShare) < 0) return 'exploder';
    if ((r -= row.tankShare) < 0) return countAlive(run, 'tank') < TANK_SLAM.maxAlive ? 'tank' : 'walker';
    return 'walker';
  }

  update(run: Run, dt: number): void {
    this.relocateTimer -= dt;
    if (this.relocateTimer <= 0) {
      this.relocateTimer += SIM.relocateIntervalSec;
      this.relocate(run);
    }
    if (!run.spawning) return;

    // One Giant at a time; in the gun race it waits for the last gun.
    const visit = run.rules.giants[this.giantsCome];
    if (visit && run.time >= visit.atSec && !run.boss?.alive && run.raceOver()) {
      const spot = this.pickSpawnPoint(run);
      if (spot) {
        this.giantsCome++;
        this.bossSpawned = this.giantsCome >= run.rules.giants.length;
        const boss = run.spawnEnemy('boss', spot.x, spot.z);
        boss.hp = boss.maxHp = boss.maxHp * visit.hp;
        run.emit({ type: 'bossSpawned', id: boss.id, x: boss.x, z: boss.z });
      }
    }

    while (this.nextSurgeMinute < SURGE_MINUTES && run.time >= this.nextSurgeMinute * 60 + SURGE.atSecond) {
      this.surge(run, this.nextSurgeMinute);
      this.nextSurgeMinute++;
    }

    const row = this.row(run);
    let alive = run.aliveCount();
    if (alive >= row.targetAlive) {
      this.budget = Math.min(this.budget, 1);
      return;
    }
    this.budget += row.perSec * dt;
    while (this.budget >= 1 && alive < row.targetAlive && alive < SPAWN.maxAlive) {
      const spot = this.pickSpawnPoint(run);
      if (!spot) break;
      run.spawnEnemy(this.pickKind(run, row), spot.x, spot.z);
      alive++;
      this.budget -= 1;
    }
  }

  private surge(run: Run, minute: number): void {
    const d = difficultyAt(minute + SURGE.atSecond / 60);
    const { horde } = run.rules;
    const ring = horde ? hordeAt(horde.surge, run.time) : d.surge;
    const wanted = Math.min(Math.round(ring * run.mode.count), SPAWN.maxAlive - run.aliveCount());
    const p = run.player;
    const offset = this.rng.range(0, Math.PI * 2);
    let spawned = 0;
    for (let k = 0; k < wanted; k++) {
      const a = offset + (k / wanted) * Math.PI * 2;
      // On the ring; where that falls inside a block of buildings, slide along the ring to open ground.
      let spot: { x: number; z: number } | null = null;
      for (let j = 0; j <= 2 * SURGE.slideSteps && !spot; j++) {
        const b = a + (j % 2 === 1 ? 1 : -1) * Math.ceil(j / 2) * SURGE.slideStepRad;
        const at = run.map.findWalkableNear(p.x + Math.sin(b) * SURGE.ringRadius, p.z + Math.cos(b) * SURGE.ringRadius, 3);
        if (at && run.flow.reachable(at.x, at.z)) spot = at;
      }
      if (!spot) continue;
      const kind = horde ? horde.kind : this.rng.chance(d.spitterShare) ? 'spitter' : 'walker';
      run.spawnEnemy(kind, spot.x, spot.z, { emerge: SIM.surgeEmergeSec });
      spawned++;
    }
    if (spawned > 0) run.emit({ type: 'surge', count: spawned });
  }

  private relocate(run: Run): void {
    const far = this.relocateDistance(run.view);
    const p = run.player;
    for (const e of run.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - p.x, e.z - p.z) <= far) continue;
      const spot = this.pickSpawnPoint(run);
      if (!spot) continue;
      e.x = e.prevX = spot.x;
      e.z = e.prevZ = spot.z;
      e.knockX = 0;
      e.knockZ = 0;
      if (e.state !== 'dying') {
        e.state = 'chase';
        e.stateTime = 0;
      }
    }
  }

  /**
   * A walkable, reachable cell just outside the visible area, usually in the
   * direction the player is walking. Null if no spot was found this time.
   */
  pickSpawnPoint(run: Run): { x: number; z: number } | null {
    const p = run.player;
    const v = run.view;
    const m = SPAWN.margin;
    const half = m * 0.5;
    const speed = Math.hypot(p.vx, p.vz);
    for (let attempt = 0; attempt < SIM.spawnAttempts; attempt++) {
      const ang =
        speed > 0.5 && this.rng.chance(SPAWN.aheadChance)
          ? headingOf(p.vx, p.vz) + this.rng.range(-SPAWN.aheadSpread, SPAWN.aheadSpread)
          : this.rng.range(0, Math.PI * 2);
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      const t = rayToBoxEdge(dx, dz, v.minX - m, v.maxX + m, v.minZ - m, v.maxZ + m);
      const spot = run.map.findWalkableNear(p.x + dx * t, p.z + dz * t, 3);
      if (!spot) continue;
      const rx = spot.x - p.x;
      const rz = spot.z - p.z;
      const inside = rx > v.minX - half && rx < v.maxX + half && rz > v.minZ - half && rz < v.maxZ + half;
      if (inside) continue;
      if (!run.flow.reachable(spot.x, spot.z)) continue;
      return spot;
    }
    return null;
  }
}

function countAlive(run: Run, kind: EnemyKind): number {
  let n = 0;
  for (const e of run.enemies) if (e.alive && e.kind === kind) n++;
  return n;
}

/** Distance from the origin along (dx, dz) to the edge of a box containing the origin. */
function rayToBoxEdge(dx: number, dz: number, minX: number, maxX: number, minZ: number, maxZ: number): number {
  const tx = dx > 1e-9 ? maxX / dx : dx < -1e-9 ? minX / dx : Infinity;
  const tz = dz > 1e-9 ? maxZ / dz : dz < -1e-9 ? minZ / dz : Infinity;
  return Math.min(tx, tz);
}
