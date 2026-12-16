import { describe, expect, it } from 'vitest';
import { FixedStepLoop } from '../../src/app/loop';

describe('FixedStepLoop', () => {
  it('runs one step for one step of real time', () => {
    const loop = new FixedStepLoop(1 / 60);
    expect(loop.advance(1 / 60)).toBe(1);
  });

  it('never runs away after a long pause (tab hidden, phone locked)', () => {
    const loop = new FixedStepLoop(1 / 60);
    expect(loop.advance(5.0)).toBeLessThanOrEqual(5);
    // The backlog is dropped, not carried into the next frame.
    expect(loop.advance(1 / 60)).toBe(1);
  });

  it('accumulates short frames and reports the blend factor', () => {
    const loop = new FixedStepLoop(1 / 60);
    expect(loop.advance(1 / 120)).toBe(0);
    expect(loop.alpha).toBeCloseTo(0.5, 6);
    expect(loop.advance(1 / 120)).toBe(1);
    expect(loop.alpha).toBeCloseTo(0, 6);
  });

  it('ignores negative or invalid frame times', () => {
    const loop = new FixedStepLoop(1 / 60);
    expect(loop.advance(-1)).toBe(0);
    expect(loop.advance(Number.NaN)).toBe(0);
  });
});
