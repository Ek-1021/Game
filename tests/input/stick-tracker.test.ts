import { describe, expect, it } from 'vitest';
import { StickTracker } from '../../src/input/stick-tracker';

describe('StickTracker', () => {
  it('belongs to the first pointer and ignores a second one', () => {
    const s = new StickTracker({ radius: 50, deadzone: 0.15 });
    expect(s.begin(1, 100, 100)).toBe(true);
    expect(s.begin(2, 300, 300)).toBe(false);
    s.move(2, 400, 100);
    expect(s.value).toEqual({ x: 0, y: 0 });
    expect(s.pointerId).toBe(1);
  });

  it('reports the drag as -1..1 (deadzone rescaled) and clamps outside the radius', () => {
    const s = new StickTracker({ radius: 50, deadzone: 0.15 });
    s.begin(1, 100, 100);
    s.move(1, 125, 100);
    expect(s.value.x).toBeCloseTo((0.5 - 0.15) / (1 - 0.15), 6);
    expect(s.value.y).toBeCloseTo(0, 6);
    s.move(1, 100, 300);
    expect(Math.hypot(s.value.x, s.value.y)).toBeCloseTo(1, 6);
    expect(s.value.y).toBeCloseTo(1, 6);
  });

  it('reads zero inside the deadzone', () => {
    const s = new StickTracker({ radius: 50, deadzone: 0.15 });
    s.begin(1, 100, 100);
    s.move(1, 105, 102);
    expect(s.value).toEqual({ x: 0, y: 0 });
    expect(s.engaged).toBe(false);
  });

  it('releases on end', () => {
    const s = new StickTracker({ radius: 50, deadzone: 0.15 });
    s.begin(1, 100, 100);
    s.move(1, 140, 100);
    s.end(1);
    expect(s.active).toBe(false);
    expect(s.value).toEqual({ x: 0, y: 0 });
    expect(s.begin(2, 10, 10)).toBe(true);
  });

  it('a follow stick drags its origin so the knob stays on the rim', () => {
    const s = new StickTracker({ radius: 50, deadzone: 0.15, follow: true });
    s.begin(1, 100, 100);
    s.move(1, 300, 100);
    expect(s.origin.x).toBeCloseTo(250, 6);
    expect(s.knob.x).toBeCloseTo(300, 6);
    s.move(1, 200, 100);
    expect(s.value.x).toBeCloseTo(-1, 6);
  });
});
