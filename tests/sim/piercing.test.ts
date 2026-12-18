/**
 * Piercing (X3): an epic passive. Each level lets a round of a high-calibre
 * gun pass through one more zombie, hitting each in turn for full damage,
 * up to the gun's range. It does nothing for the pistol, and its card is
 * dealt only once a high-calibre gun is owned. The Giant stops the round
 * (the Tank too: tests/sim/tank.test.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  CARD_RARITY,
  ENEMIES,
  MAX_UPGRADE_LEVEL,
  PASSIVES,
  RIFLE,
  RUN,
  UPGRADE_IDS,
  WEAPONS,
  type EnemyKind,
} from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import { Run } from '../../src/sim/run';
import { computeStats, initialLevels, type UpgradeLevels } from '../../src/sim/stats';
import { availableUpgrades } from '../../src/sim/upgrades';
import { updateBullets } from '../../src/sim/weapon-sim';
import { AT, chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const levelsWith = (o: Partial<UpgradeLevels>): UpgradeLevels => ({ ...initialLevels(), ...o });

function openRun(): Run {
  return new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
}

/** Fires one rifle round east from AT through zombies standing in a row 2 m apart. */
function shootRow(kinds: EnemyKind[], pierce: number, range: number = RIFLE.range): { run: Run; hp: number[]; events: RunEvent[] } {
  const run = openRun();
  const enemies = kinds.map((k, i) => run.spawnEnemy(k, AT.x + 2 + i * 2, AT.z));
  // A step rebuilds the spatial hash before rounds fly; this test flies rounds alone.
  run.enemies.forEach((e, i) => run.hash.insert(i, e.x, e.z));
  run.bullets.push({
    x: AT.x,
    z: AT.z,
    prevX: AT.x,
    prevZ: AT.z,
    dirX: 1,
    dirZ: 0,
    traveled: 0,
    damage: 5,
    speed: RIFLE.bulletSpeed,
    range,
    alive: true,
    pierce,
    hits: [],
  });
  const events: RunEvent[] = [];
  for (let i = 0; i < 120 && run.bullets.length > 0; i++) {
    updateBullets(run, DT);
    events.push(...run.drainEvents());
  }
  return { run, hp: enemies.map((e) => e.maxHp - e.hp), events };
}

describe('Piercing: the card', () => {
  it('is an epic passive that goes up to level 10, one zombie a level', () => {
    expect(UPGRADE_IDS).toContain('piercing');
    expect(CARD_RARITY.piercing).toBe('epic');
    expect(PASSIVES.piercePerLevel).toBe(1);
    expect(MAX_UPGRADE_LEVEL).toBe(10);
  });

  it('is dealt only once a high-calibre gun is owned, even with the pistol in hand', () => {
    expect(WEAPONS.pistol.highCaliber).toBe(false);
    expect(WEAPONS.rifle.highCaliber).toBe(true);
    expect(availableUpgrades(levelsWith({}))).not.toContain('piercing');
    expect(availableUpgrades(levelsWith({ rifle: 1 }), 'rifle')).toContain('piercing');
    expect(availableUpgrades(levelsWith({ rifle: 1 }), 'pistol')).toContain('piercing');
    expect(availableUpgrades(levelsWith({ rifle: 1, piercing: MAX_UPGRADE_LEVEL }), 'rifle')).not.toContain('piercing');
  });

  it('pierces with a high-calibre gun in hand only', () => {
    expect(computeStats(levelsWith({ rifle: 1, piercing: 3 }), undefined, 'rifle').pierce).toBe(3);
    expect(computeStats(levelsWith({ rifle: 1, piercing: 3 }), undefined, 'pistol').pierce).toBe(0);
    expect(computeStats(levelsWith({ rifle: 1 }), undefined, 'rifle').pierce).toBe(0);
  });
});

describe('Piercing: the round', () => {
  it('without piercing a round stops in the first zombie', () => {
    const { hp } = shootRow(['walker', 'walker', 'walker'], 0);
    expect(hp).toEqual([5, 0, 0]);
  });

  it('each level lets it through one more zombie, each hit for full damage', () => {
    expect(shootRow(['walker', 'walker', 'walker'], 1).hp).toEqual([5, 5, 0]);
    expect(shootRow(['walker', 'walker', 'walker'], 2).hp).toEqual([5, 5, 5]);
    expect(shootRow(['walker', 'walker', 'walker'], 5).hp).toEqual([5, 5, 5]);
  });

  it('hits each zombie once, and says so for each', () => {
    const { events } = shootRow(['walker', 'walker'], 3);
    const hits = events.filter((e) => e.type === 'bulletHit' && e.enemyId !== null);
    expect(hits).toHaveLength(2);
    expect(new Set(hits.map((e) => (e.type === 'bulletHit' ? e.enemyId : -1))).size).toBe(2);
  });

  it('ends at the gun’s range however much piercing is left', () => {
    // Zombies at 2, 4 and 6 m; a 5 m round reaches only the first two.
    const { hp, events } = shootRow(['walker', 'walker', 'walker'], 10, 5);
    expect(hp).toEqual([5, 5, 0]);
    expect(events.some((e) => e.type === 'bulletExpired')).toBe(true);
  });

  it('the Giant stops the round; walkers and spitters let it through', () => {
    expect(ENEMIES.boss.stopsRounds).toBe(true);
    expect(ENEMIES.walker.stopsRounds).toBe(false);
    expect(ENEMIES.spitter.stopsRounds).toBe(false);
    expect(shootRow(['boss', 'walker'], 5).hp).toEqual([5, 0]);
    expect(shootRow(['walker', 'boss', 'walker'], 5).hp).toEqual([5, 5, 0]);
    expect(shootRow(['spitter', 'walker'], 1).hp).toEqual([5, 5]);
  });

  it('counts a round that struck several zombies as one hit, so accuracy stays within 100%', () => {
    const { run } = shootRow(['walker', 'walker', 'walker'], 5);
    expect(run.tally.hits).toBe(1);
  });

  it('a fired rifle round carries the survivor’s piercing; a pistol round none', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    run.applyUpgrade({ kind: 'upgrade', id: 'piercing', from: 0, to: 1 });
    run.applyUpgrade({ kind: 'upgrade', id: 'piercing', from: 1, to: 2 });
    const fire = { move: { x: 0, z: 0 }, aim: { x: 1, z: 0 }, fire: true };
    run.step(DT, fire);
    expect(run.bullets[0]?.pierce).toBe(2);
    run.switchWeapon('pistol');
    run.bullets.length = 0;
    for (let i = 0; i < 60 && run.bullets.length === 0; i++) run.step(DT, fire);
    expect(run.bullets[0]?.pierce).toBe(0);
  });
});
