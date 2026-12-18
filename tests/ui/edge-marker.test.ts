/**
 * Where the supply crate's marker goes on the page: over the crate when it
 * is in view, otherwise on the edge of the safe area, on the line from the
 * survivor toward the crate, with its arrow pointing that way.
 */
import { describe, expect, it } from 'vitest';
import { placeMarker, type Inset } from '../../src/ui/edge-marker';

const W = 800;
const H = 600;
const INSET: Inset = { top: 60, right: 30, bottom: 40, left: 30 };
const SURVIVOR = { x: 400, y: 300 };

describe('placeMarker', () => {
  it('sits on the crate while the crate is inside the safe area', () => {
    const m = placeMarker(SURVIVOR, { x: 410, y: 300 }, { x: 600, y: 200 }, W, H, INSET);
    expect(m).toEqual({ x: 600, y: 200, angle: 0, onScreen: true });
  });

  it('goes to the right edge, level with the survivor, for a crate straight off to the right', () => {
    const m = placeMarker(SURVIVOR, { x: 410, y: 300 }, { x: 1500, y: 300 }, W, H, INSET);
    expect(m.onScreen).toBe(false);
    expect(m.x).toBeCloseTo(W - INSET.right, 9);
    expect(m.y).toBeCloseTo(300, 9);
    expect(m.angle).toBeCloseTo(0, 9);
  });

  it('meets the top edge first on a diagonal up and to the left', () => {
    const m = placeMarker(SURVIVOR, { x: 390, y: 290 }, { x: -400, y: -500 }, W, H, INSET);
    // 240 px up to the top inset; the same 240 px to the left.
    expect(m.x).toBeCloseTo(160, 9);
    expect(m.y).toBeCloseTo(INSET.top, 9);
    expect(m.angle).toBeCloseTo(-0.75 * Math.PI, 9);
  });

  it('counts a crate under the top bar as out of view', () => {
    const m = placeMarker(SURVIVOR, { x: 400, y: 290 }, { x: 400, y: 30 }, W, H, INSET);
    expect(m.onScreen).toBe(false);
    expect(m.y).toBeCloseTo(INSET.top, 9);
    expect(m.angle).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('follows the direction toward the crate when the crate itself cannot be projected (behind the camera)', () => {
    const m = placeMarker(SURVIVOR, { x: 400, y: 310 }, null, W, H, INSET);
    expect(m.onScreen).toBe(false);
    expect(m.x).toBeCloseTo(400, 9);
    expect(m.y).toBeCloseTo(H - INSET.bottom, 9);
    expect(m.angle).toBeCloseTo(Math.PI / 2, 9);
  });

  it('starts from the nearest point of the safe area when the survivor is outside it', () => {
    const m = placeMarker({ x: 400, y: 10 }, { x: 410, y: 10 }, { x: 2000, y: 10 }, W, H, INSET);
    expect(m.x).toBeCloseTo(W - INSET.right, 9);
    expect(m.y).toBeCloseTo(INSET.top, 9);
  });

  it('uses the line to the crate when the survivor and the step toward it are the same point', () => {
    const m = placeMarker(SURVIVOR, SURVIVOR, { x: 400, y: 2000 }, W, H, INSET);
    expect(m.x).toBeCloseTo(400, 9);
    expect(m.y).toBeCloseTo(H - INSET.bottom, 9);
  });
});
