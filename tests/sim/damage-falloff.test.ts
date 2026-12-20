/**
 * Damage falloff (beta 1.0, Z7). Eren: every gun's rounds lose a very little
 * damage as they fly, at most about 20% at the end of the range. Chosen: from
 * nothing at the muzzle straight down to −15% at the end of the range.
 */
import { describe, expect, it } from 'vitest';
import { DAMAGE_FALLOFF, PISTOL, RUN, SHOTGUN } from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import { Run } from '../../src/sim/run';
import { damageAt } from '../../src/sim/weapon-sim';
import { chunksWith } from './prop-scene';

describe('damage falloff', () => {
  it('takes off nothing at the muzzle and 15% at the end of the range, in a straight line between', () => {
    expect(DAMAGE_FALLOFF.atMaxRange).toBe(0.15);
    expect(DAMAGE_FALLOFF.atMaxRange).toBeLessThanOrEqual(0.2);
    expect(damageAt({ damage: 10, traveled: 0, range: 9 })).toBe(10);
    expect(damageAt({ damage: 10, traveled: 9, range: 9 })).toBeCloseTo(8.5, 12);
    expect(damageAt({ damage: 10, traveled: 4.5, range: 9 })).toBeCloseTo(9.25, 12);
    // Never more than the whole range's loss.
    expect(damageAt({ damage: 10, traveled: 20, range: 9 })).toBeCloseTo(8.5, 12);
  });

  it('applies to each shotgun pellet as to any round', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
    run.applyUpgrade({ kind: 'weapon', id: 'shotgun', level: 1 });
    const p = run.player;
    const e = run.spawnEnemy('walker', p.x, p.z - 5);
    e.speed = 0;
    e.hp = e.maxHp = 1e6;
    const events: RunEvent[] = [];
    for (let i = 0; i < Math.round(0.4 / RUN.fixedDt); i++) {
      run.step(RUN.fixedDt, { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: true });
      events.push(...run.drainEvents());
    }
    const hits = events.filter((h) => h.type === 'bulletHit' && h.enemyId === e.id);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      if (h.type !== 'bulletHit') continue;
      expect(h.damage).toBeLessThan(SHOTGUN.damage);
      expect(h.damage).toBeGreaterThan(SHOTGUN.damage * (1 - DAMAGE_FALLOFF.atMaxRange));
    }
    expect(PISTOL.range).toBeGreaterThan(SHOTGUN.range);
  });
});
