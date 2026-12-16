import { describe, expect, it } from 'vitest';
import { keysToVector } from '../../src/input/keyboard-mouse';
import { screenToWorld } from '../../src/input/screen-to-world';

describe('screenToWorld', () => {
  it('maps screen up to world -Z and screen right to +X with the camera facing north', () => {
    const up = screenToWorld(0, -1, 0);
    expect(up.x).toBeCloseTo(0, 9);
    expect(up.z).toBeCloseTo(-1, 9);
    const right = screenToWorld(1, 0, 0);
    expect(right.x).toBeCloseTo(1, 9);
    expect(right.z).toBeCloseTo(0, 9);
  });

  it('rotates with the camera yaw', () => {
    const v = screenToWorld(1, 0, Math.PI / 2);
    expect(v.x).toBeCloseTo(0, 9);
    expect(v.z).toBeCloseTo(1, 9);
  });
});

describe('keysToVector', () => {
  it('reads WASD and arrows, normalising diagonals', () => {
    expect(keysToVector(new Set(['KeyW']))).toEqual({ x: 0, y: -1 });
    expect(keysToVector(new Set(['ArrowRight']))).toEqual({ x: 1, y: 0 });
    const d = keysToVector(new Set(['KeyS', 'KeyD']));
    expect(d.x).toBeCloseTo(Math.SQRT1_2, 9);
    expect(d.y).toBeCloseTo(Math.SQRT1_2, 9);
    expect(keysToVector(new Set(['KeyA', 'KeyD']))).toEqual({ x: 0, y: 0 });
  });
});
