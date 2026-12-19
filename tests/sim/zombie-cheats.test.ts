/**
 * The cheat panel's Game and Zombies groups (Y4): the game's speed, how often
 * crates drop, and each kind of zombie's health, damage, move speed and
 * attack speed, up or down, on the zombies already out too, plus each
 * special zombie's own cheat. Eren: "Hem arttırabildiğimiz gibi hem
 * azaltabilelim ... Tek zorlaştırmak olarak düşünmeyelim."
 */
import { describe, expect, it } from 'vitest';
import { CHEATS, CRATE, EXPLODER_BLAST, PLAYER, RUN, SPITTER, TANK, TANK_SLAM, WALKER } from '../../src/config/balance';
import { FixedStepLoop } from '../../src/app/loop';
import { anyCheat, enemyCheatStats, enemyFactor, noCheats, specialFactor, stepEnemyCheat, stepSpecial } from '../../src/sim/cheats';
import { burst, enemyAttackRate, enemyDamage, enemySpeed, tankSlamRadius } from '../../src/sim/enemy-sim';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { AT, chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

function openRun(): Run {
  const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
  run.player.x = run.player.prevX = AT.x;
  run.player.z = run.player.prevZ = AT.z;
  return run;
}

function stepFor(run: Run, seconds: number): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    run.step(DT, IDLE);
    events.push(...run.drainEvents());
  }
  return events;
}

/** Seconds from a walker beside the survivor raising its arms to its blow landing. */
function windupToBlow(run: Run): number {
  run.spawnEnemy('walker', AT.x + 0.8, AT.z);
  let start = -1;
  for (let i = 1; i < 1200; i++) {
    run.step(DT, IDLE);
    for (const e of run.drainEvents()) {
      if (e.type === 'walkerWindup' && start < 0) start = i;
      if (e.type === 'playerHurt' && start >= 0) return (i - start) * DT;
    }
  }
  return Infinity;
}

/** Metres a walker 20 m off walks toward the survivor in `sec`. */
function walked(run: Run, sec: number): number {
  const w = run.spawnEnemy('walker', AT.x + 20, AT.z);
  const x0 = w.x;
  stepFor(run, sec);
  return x0 - w.x;
}

describe('the steps', () => {
  it('move a zombie value by a quarter, up to +1000% and down only to its floor', () => {
    const c = noCheats();
    expect(stepEnemyCheat(c, 'walker', 'damage', 1)).toBeCloseTo(CHEATS.enemyStepPct, 10);
    expect(stepEnemyCheat(c, 'walker', 'damage', -100)).toBeCloseTo(-1 - CHEATS.enemyStepPct, 10);
    expect(enemyFactor(c, 'walker', 'damage')).toBe(0);
    stepEnemyCheat(c, 'walker', 'hp', -100);
    expect(enemyFactor(c, 'walker', 'hp')).toBeCloseTo(0.25, 10);
    stepEnemyCheat(c, 'walker', 'attackSpeed', -100);
    expect(enemyFactor(c, 'walker', 'attackSpeed')).toBeCloseTo(0.25, 10);
    stepEnemyCheat(c, 'walker', 'speed', 1000);
    expect(enemyFactor(c, 'walker', 'speed')).toBeCloseTo(1 + CHEATS.enemyMaxPct, 10);
    // Another kind is untouched.
    expect(enemyFactor(c, 'runner', 'speed')).toBe(1);
  });

  it('keep crate frequency, slam area and spit speed between ×0.25 and ×4', () => {
    const c = noCheats();
    stepSpecial(c, 'crateRate', 100);
    expect(specialFactor(c, 'crateRate')).toBeCloseTo(4, 10);
    stepSpecial(c, 'tankSlam', -100);
    expect(specialFactor(c, 'tankSlam')).toBeCloseTo(0.25, 10);
    expect(specialFactor(c, 'spitSpeed')).toBe(1);
  });

  it('give every kind health, damage and move speed, and attack speed to all but the Exploder', () => {
    expect(enemyCheatStats('walker')).toEqual(['hp', 'damage', 'speed', 'attackSpeed']);
    expect(enemyCheatStats('exploder')).toEqual(['hp', 'damage', 'speed']);
  });
});

describe('a zombie under its kind’s cheat', () => {
  it('moves, hits and attacks faster or slower, the ones already out too', () => {
    const run = openRun();
    const w = run.spawnEnemy('walker', AT.x + 20, AT.z);
    const speed = enemySpeed(run, w);
    run.cheatEnemyStep('walker', 'speed', 1);
    run.cheatEnemyStep('walker', 'damage', 1);
    run.cheatEnemyStep('walker', 'damage', 1);
    run.cheatEnemyStep('walker', 'attackSpeed', 1);
    expect(enemySpeed(run, w)).toBeCloseTo(speed * 1.25, 10);
    expect(enemyDamage(run, w)).toBeCloseTo(w.damage * 1.5, 10);
    expect(enemyAttackRate(run, w)).toBeCloseTo(1.25, 10);
    // It covers ground at the faster speed.
    const control = walked(openRun(), 1);
    const fast = openRun();
    fast.cheatEnemyStep('walker', 'speed', 1);
    expect(walked(fast, 1) / control).toBeCloseTo(1.25, 2);
  });

  it('lands its blow sooner with faster attacks and later with slower ones', () => {
    const normal = windupToBlow(openRun());
    expect(normal).toBeCloseTo(WALKER.windup, 1);
    const fast = openRun();
    for (let i = 0; i < 4; i++) fast.cheatEnemyStep('walker', 'attackSpeed', 1); // ×2
    const slow = openRun();
    for (let i = 0; i < 2; i++) slow.cheatEnemyStep('walker', 'attackSpeed', -1); // ×0.5
    expect(windupToBlow(fast)).toBeCloseTo(normal / 2, 1);
    expect(windupToBlow(slow)).toBeCloseTo(normal * 2, 1);
  });

  it('deals the cheat’s damage, and none at all at −100%', () => {
    const run = openRun();
    run.cheatEnemyStep('walker', 'damage', 1);
    windupToBlow(run);
    expect(run.player.hp).toBeCloseTo(PLAYER.maxHp - WALKER.damage * 1.25, 6);
    const harmless = openRun();
    for (let i = 0; i < 4; i++) harmless.cheatEnemyStep('walker', 'damage', -1);
    harmless.spawnEnemy('walker', AT.x + 0.8, AT.z);
    stepFor(harmless, 3);
    expect(harmless.player.hp).toBe(PLAYER.maxHp);
  });

  it('a health step scales the zombies out by the same share, a wounded one stays as wounded', () => {
    const run = openRun();
    const w = run.spawnEnemy('walker', AT.x + 20, AT.z);
    const r = run.spawnEnemy('runner', AT.x - 20, AT.z);
    w.hp = w.maxHp / 2;
    const max = w.maxHp;
    run.cheatEnemyStep('walker', 'hp', 1);
    expect(w.maxHp).toBeCloseTo(max * 1.25, 10);
    expect(w.hp / w.maxHp).toBeCloseTo(0.5, 10);
    expect(r.maxHp).toBe(r.hp);
    // A new one is born with it.
    const born = run.spawnEnemy('walker', AT.x + 25, AT.z);
    expect(born.maxHp).toBeCloseTo(WALKER.hp * 1.25, 10);
  });

  it('goes back to as it was when the Cheats setting is turned off', () => {
    const run = openRun();
    const w = run.spawnEnemy('walker', AT.x + 20, AT.z);
    run.cheatEnemyStep('walker', 'hp', 1);
    run.cheatEnemyStep('walker', 'speed', 1);
    run.setGameSpeed(3);
    run.setRunnerStealth(true);
    run.setExploderOneShot(true);
    run.cheatSpecialStep('crateRate', 1);
    expect(anyCheat(run.cheats)).toBe(true);
    run.resetCheats();
    expect(w.maxHp).toBeCloseTo(WALKER.hp, 10);
    expect(enemySpeed(run, w)).toBe(w.speed);
    expect(run.cheats.gameSpeed).toBe(1);
    expect(anyCheat(run.cheats)).toBe(false);
  });
});

describe('the special zombies’ own cheats', () => {
  it('Exploder one-shot: the blast takes all the health left, from full too, but not through god mode', () => {
    const run = openRun();
    run.setExploderOneShot(true);
    const e = run.spawnEnemy('exploder', AT.x + 1, AT.z);
    burst(run, e, false);
    expect(run.player.hp).toBe(0);
    expect(EXPLODER_BLAST.maxShareOfMaxHp).toBeLessThan(1);
    const god = openRun();
    god.setExploderOneShot(true);
    god.setGodMode(true);
    burst(god, god.spawnEnemy('exploder', AT.x + 1, AT.z), false);
    expect(god.player.hp).toBe(PLAYER.maxHp);
  });

  it('Tank slam area: the blast reaches as far as the cheat says, and the events carry it', () => {
    const run = openRun();
    for (let i = 0; i < 2; i++) run.cheatSpecialStep('tankSlam', 1);
    expect(tankSlamRadius(run)).toBeCloseTo(TANK_SLAM.radius * 1.5, 10);
    const t = run.spawnEnemy('tank', AT.x + 2.2, AT.z);
    const events = stepFor(run, 0.05);
    const windup = events.find((e) => e.type === 'tankWindup');
    expect(windup).toMatchObject({ radius: TANK_SLAM.radius * 1.5, sec: TANK.windup });
    // Step out of the normal blast but not of the larger one, and stay there.
    const aimX = t.x - TANK_SLAM.forward;
    run.player.x = run.player.prevX = aimX;
    run.player.z = run.player.prevZ = AT.z + TANK_SLAM.radius * 1.3;
    const slam = stepFor(run, TANK.windup + 0.1).find((e) => e.type === 'tankSlam');
    expect(slam).toMatchObject({ hit: true, radius: TANK_SLAM.radius * 1.5 });
  });

  it('Spitter spit speed: its spit flies at the cheat’s speed', () => {
    const run = openRun();
    run.cheatSpecialStep('spitSpeed', 1);
    run.spawnEnemy('spitter', AT.x + 8, AT.z);
    for (let i = 0; i < 600 && run.spits.length === 0; i++) run.step(DT, IDLE);
    expect(run.spits[0]?.speed).toBeCloseTo(SPITTER.projectileSpeed * 1.25, 10);
  });
});

describe('the Game group', () => {
  it('crate frequency: the wait for a crate runs faster', () => {
    const run = new Run({ seed: 4, aimMode: 'manual', spawning: false, crates: true, chunks: chunksWith([]) });
    const wait = run.crates.timer;
    for (let i = 0; i < 12; i++) run.cheatSpecialStep('crateRate', 1); // ×4
    run.step(1, IDLE);
    expect(wait - run.crates.timer).toBeCloseTo(4, 6);
    expect(CRATE.firstMinSec).toBeGreaterThan(4);
  });

  it('game speed: one of the four choices, and more fixed steps a frame, never longer ones', () => {
    const run = openRun();
    expect(run.setGameSpeed(2.5)).toBe(false);
    expect(run.setGameSpeed(2)).toBe(true);
    expect(run.cheats.gameSpeed).toBe(2);
    const loop = new FixedStepLoop(RUN.fixedDt);
    let steps = 0;
    for (let f = 0; f < 60; f++) steps += loop.advance(1 / 60, 3);
    expect(steps).toBe(180);
    // A slow frame at 3× still keeps up: 1/20 s brings 9 steps, past the plain cap of 5.
    expect(new FixedStepLoop(RUN.fixedDt).advance(0.05, 3)).toBe(9);
    expect(new FixedStepLoop(RUN.fixedDt).advance(0.05, 1)).toBe(3);
  });
});
