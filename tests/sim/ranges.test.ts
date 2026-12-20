/**
 * Range balance (T4): the pistol is the short-range starter weapon, the
 * spitter attacks from a little inside its reach, and a pistol round ends
 * where it stops, in plain sight (tests/render/camera-rig.test.ts checks the
 * screen side).
 */
import { describe, expect, it } from 'vitest';
import { DAMAGE_FALLOFF, PISTOL, SIM, SPITTER } from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import { Run } from '../../src/sim/run';
import { damageAt, updateBullets } from '../../src/sim/weapon-sim';
import { AT, chunksWith } from './prop-scene';

describe('pistol and spitter ranges', () => {
  it('the survivor outranges a spitter, so it can be shot before it spits', () => {
    expect(SPITTER.fireRange).toBeLessThan(PISTOL.range);
    expect(PISTOL.range - SPITTER.fireRange).toBeGreaterThanOrEqual(1);
  });

  it('a spitter stops to spit inside its own reach', () => {
    expect(SPITTER.preferredMin).toBeLessThan(SPITTER.preferredMax);
    expect(SPITTER.preferredMax).toBeLessThanOrEqual(SPITTER.fireRange);
  });

  it('spit spat from the farthest reach still flies past the survivor', () => {
    expect(SPITTER.projectileRange).toBeGreaterThanOrEqual(SPITTER.fireRange - SIM.spitMouthForward + SIM.spitOvershoot);
  });

  it('leaves room for weapons that reach farther than the pistol', () => {
    // Longer-range weapons are planned; the pistol stays well short of the 18 m it had.
    expect(PISTOL.range).toBeLessThanOrEqual(10);
  });
});

describe('a pistol round at the end of its range', () => {
  function flyOpen(): { run: Run; events: RunEvent[] } {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
    const x = AT.x;
    run.bullets.push({ x, z: AT.z, prevX: x, prevZ: AT.z, dirX: 0.6, dirZ: 0.8, traveled: 0, damage: 10, speed: PISTOL.bulletSpeed, range: PISTOL.range, alive: true, pierce: 0, hits: [], knockback: 0.25, critChance: 0, shot: { struck: false } });
    const events: RunEvent[] = [];
    for (let i = 0; i < 120 && run.bullets.length > 0; i++) {
      updateBullets(run, 1 / 60);
      events.push(...run.drainEvents());
    }
    return { run, events };
  }

  it('disappears exactly at the pistol range', () => {
    const { run, events } = flyOpen();
    expect(run.bullets).toHaveLength(0);
    const end = events.find((e) => e.type === 'bulletExpired');
    expect(end).toBeDefined();
    if (end && end.type === 'bulletExpired') {
      expect(Math.hypot(end.x - AT.x, end.z - AT.z)).toBeCloseTo(PISTOL.range, 6);
      expect(end.dirX).toBeCloseTo(0.6, 9);
      expect(end.dirZ).toBeCloseTo(0.8, 9);
    }
  });

  it('reports its end once, and not as a hit', () => {
    const { events } = flyOpen();
    expect(events.filter((e) => e.type === 'bulletExpired')).toHaveLength(1);
    expect(events.some((e) => e.type === 'bulletHit')).toBe(false);
  });
});

describe('a pistol round hitting a zombie', () => {
  it('reports the damage it dealt', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([]) });
    const z = run.spawnEnemy('walker', AT.x + 3, AT.z);
    // Bullets find zombies through the spatial hash, which a step would rebuild.
    run.hash.insert(run.enemies.indexOf(z), z.x, z.z);
    run.bullets.push({ x: AT.x, z: AT.z, prevX: AT.x, prevZ: AT.z, dirX: 1, dirZ: 0, traveled: 0, damage: 13.5, speed: PISTOL.bulletSpeed, range: PISTOL.range, alive: true, pierce: 0, hits: [], knockback: 0.25, critChance: 0, shot: { struck: false } });
    const events: RunEvent[] = [];
    for (let i = 0; i < 30 && run.bullets.length > 0; i++) {
      updateBullets(run, 1 / 60);
      events.push(...run.drainEvents());
    }
    const hit = events.find((e) => e.type === 'bulletHit');
    // The damage where the round struck: 13.5 less the little it lost flying there (Z7).
    expect(hit && hit.type === 'bulletHit' ? hit.enemyId : null).toBe(z.id);
    if (hit?.type !== 'bulletHit') return;
    expect(hit.damage).toBeCloseTo(damageAt({ damage: 13.5, traveled: hit.x - AT.x, range: PISTOL.range }), 9);
    expect(hit.damage).toBeLessThan(13.5);
    expect(hit.damage).toBeGreaterThan(13.5 * (1 - DAMAGE_FALLOFF.atMaxRange));
  });
});
