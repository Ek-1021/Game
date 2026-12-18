import { describe, expect, it } from 'vitest';
import { REROLL, RUN } from '../../src/config/balance';
import { Run } from '../../src/sim/run';

function quietRun(seed = 1): Run {
  return new Run({ seed, aimMode: 'manual', spawning: false });
}

const key = (run: Run) => JSON.stringify(run.choices);

describe('Run: card rerolls (X2)', () => {
  it('starts every run with three rerolls', () => {
    expect(REROLL.perRun).toBe(3);
    expect(quietRun().rerollsLeft).toBe(REROLL.perRun);
  });

  it('deals three new cards on a level-up and spends one reroll', () => {
    const run = quietRun();
    run.debugGrantXp(5);
    expect(run.state).toBe('levelup');
    const seen = new Set([key(run)]);
    for (let i = 0; i < REROLL.perRun; i++) {
      expect(run.reroll()).toBe(true);
      expect(run.choices).toHaveLength(3);
      expect(run.state).toBe('levelup');
      seen.add(key(run));
    }
    expect(run.rerollsLeft).toBe(0);
    // Each deal is a fresh draw by the same rules; across four deals at least two differ.
    expect(seen.size).toBeGreaterThan(1);
  });

  it('does nothing once the rerolls are spent, or outside the cards', () => {
    const run = quietRun();
    expect(run.reroll()).toBe(false);
    expect(run.rerollsLeft).toBe(REROLL.perRun);
    run.debugGrantXp(5);
    for (let i = 0; i < REROLL.perRun; i++) run.reroll();
    const before = key(run);
    expect(run.reroll()).toBe(false);
    expect(key(run)).toBe(before);
  });

  it('keeps the spent rerolls through later level-ups of the run', () => {
    const run = quietRun();
    run.debugGrantXp(5);
    run.reroll();
    run.choose(0);
    run.debugGrantXp(8);
    expect(run.state).toBe('levelup');
    expect(run.rerollsLeft).toBe(REROLL.perRun - 1);
  });

  it('says so with an event', () => {
    const run = quietRun();
    run.debugGrantXp(5);
    run.drainEvents();
    run.reroll();
    expect(run.drainEvents()).toContainEqual({ type: 'reroll', left: REROLL.perRun - 1 });
  });

  it('a new run has its three rerolls again', () => {
    const a = quietRun();
    a.debugGrantXp(5);
    a.reroll();
    a.step(RUN.fixedDt, { move: { x: 0, z: 0 }, aim: null, fire: false });
    expect(quietRun().rerollsLeft).toBe(REROLL.perRun);
  });
});
