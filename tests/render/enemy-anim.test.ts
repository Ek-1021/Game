import { describe, expect, it } from 'vitest';
import { BOSS, SIM, SPITTER, WALKER } from '../../src/config/balance';
import { approachAngle, attackStage, DEATH_FALL_SEC, enemyDying, enemyRootY } from '../../src/render/enemy-anim';
import { Run } from '../../src/sim/run';

function enemy(kind: 'walker' | 'spitter' | 'boss') {
  const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
  return run.spawnEnemy(kind, 4, 0);
}

describe('attackStage', () => {
  it('maps the windup to arms rising (walker) or the sac charging (spitter)', () => {
    const w = enemy('walker');
    w.state = 'windup';
    w.stateTime = WALKER.windup / 2;
    expect(attackStage(w)).toEqual({ attack: 'windup', attackT: 0.5 });
    const s = enemy('spitter');
    s.state = 'windup';
    s.stateTime = SPITTER.windup / 4;
    expect(attackStage(s)).toEqual({ attack: 'charge', attackT: 0.25 });
    const b = enemy('boss');
    b.state = 'windup';
    b.stateTime = BOSS.windup / 2;
    expect(attackStage(b).attackT).toBeCloseTo(0.5);
  });

  it('maps the recovery to the strike or the spit and clamps progress to 0..1', () => {
    const w = enemy('walker');
    w.state = 'recover';
    w.stateTime = SIM.meleeRecoverSec / 2;
    expect(attackStage(w)).toEqual({ attack: 'strike', attackT: 0.5 });
    const s = enemy('spitter');
    s.state = 'recover';
    s.stateTime = SIM.spitRecoverSec * 3;
    expect(attackStage(s)).toEqual({ attack: 'spit', attackT: 1 });
  });

  it('has no attack while chasing or dying', () => {
    const w = enemy('walker');
    expect(attackStage(w)).toEqual({ attack: 'none', attackT: 0 });
    w.state = 'dying';
    expect(attackStage(w).attack).toBe('none');
  });
});

describe('enemyDying', () => {
  it('runs the fall over DEATH_FALL_SEC after death, 0 while alive', () => {
    const w = enemy('walker');
    expect(enemyDying(w)).toBe(0);
    w.alive = false;
    w.state = 'dying';
    w.deathTime = DEATH_FALL_SEC / 2;
    expect(enemyDying(w)).toBeCloseTo(0.5);
    w.deathTime = SIM.corpseSec;
    expect(enemyDying(w)).toBe(1);
  });
});

describe('enemyRootY', () => {
  it('starts a surge zombie underground and rises to the surface', () => {
    const w = enemy('walker');
    w.emerge = SIM.surgeEmergeSec;
    expect(enemyRootY(w)).toBeLessThan(-1.5);
    w.emerge = 0;
    expect(enemyRootY(w)).toBe(0);
  });

  it('sinks a corpse into the ground just before it is removed', () => {
    const w = enemy('walker');
    w.alive = false;
    w.state = 'dying';
    w.deathTime = 0.5;
    expect(enemyRootY(w)).toBe(0);
    w.deathTime = SIM.corpseSec;
    expect(enemyRootY(w)).toBeLessThan(-0.3);
  });
});

describe('approachAngle', () => {
  it('turns the short way round across ±π', () => {
    const a = approachAngle(3.0, -3.0, 0.5);
    // Halfway along the short arc (0.28 rad) lands near π, not near 0.
    expect(Math.abs(Math.abs(a) - Math.PI)).toBeLessThan(0.01);
  });

  it('reaches the target at k = 1 and stays put at k = 0', () => {
    expect(approachAngle(0.2, 1.4, 1)).toBeCloseTo(1.4);
    expect(approachAngle(0.2, 1.4, 0)).toBeCloseTo(0.2);
  });
});
