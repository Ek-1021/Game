import { describe, expect, it } from 'vitest';
import { FlowField } from '../../src/sim/flowfield';

/** Open grid except the given blocked integer cells. */
function gridWith(blocked: (cx: number, cz: number) => boolean) {
  return { isWalkable: (x: number, z: number) => !blocked(Math.floor(x), Math.floor(z)) };
}

describe('FlowField', () => {
  it('points straight at the target in open space', () => {
    const f = new FlowField(20);
    f.update(10.5, 0.5, gridWith(() => false));
    const out = { x: 0, z: 0 };
    expect(f.direction(0.5, 0.5, out)).toBe(true);
    expect(out.x).toBeGreaterThan(0.9);
    expect(Math.abs(out.z)).toBeLessThan(0.1);
  });

  it('routes around a wall toward its open end', () => {
    // Wall at x = 5 from z = -10 up to z = 19; only the north end (z < -10) is open.
    const wall = gridWith((cx, cz) => cx === 5 && cz >= -10 && cz <= 19);
    const f = new FlowField(30);
    f.update(10.5, 0.5, wall);
    const out = { x: 0, z: 0 };
    expect(f.direction(3.5, 0.5, out)).toBe(true);
    expect(out.z).toBeLessThan(-0.5);
  });

  it('from inside a blocked cell, points to the open neighbour nearest the target', () => {
    // A blocked column at x = 5 (z = -3..3); the target is east, so from the column's cell
    // the way on is its east neighbour.
    const wall = gridWith((cx, cz) => cx === 5 && cz >= -3 && cz <= 3);
    const f = new FlowField(20);
    f.update(10.5, 0.5, wall);
    const out = { x: 0, z: 0 };
    expect(f.direction(5.3, 0.5, out)).toBe(false);
    expect(f.directionNear(5.3, 0.5, out)).toBe(true);
    expect(out.x).toBeGreaterThan(0.9);
    // In an open cell it is the plain direction.
    const plain = { x: 0, z: 0 };
    f.direction(3.5, 0.5, plain);
    expect(f.directionNear(3.5, 0.5, out)).toBe(true);
    expect(out).toEqual(plain);
  });

  it('finds the way out to the street for a target wedged where no cell is open', () => {
    // The survivor pressed into a corner: their own cell and all round it count as blocked, the street begins two cells on.
    const corner = gridWith((cx, cz) => Math.abs(cx) <= 1 && Math.abs(cz) <= 1);
    const f = new FlowField(20);
    f.update(0.5, 0.5, corner);
    expect(f.reachable(8.5, 0.5)).toBe(true);
    const out = { x: 0, z: 0 };
    expect(f.direction(8.5, 0.5, out)).toBe(true);
    expect(out.x).toBeLessThan(-0.9);
  });

  it('reports unreachable cells', () => {
    const box = gridWith((cx, cz) => (Math.abs(cx) === 2 && Math.abs(cz) <= 2) || (Math.abs(cz) === 2 && Math.abs(cx) <= 2));
    const f = new FlowField(20);
    f.update(10.5, 0.5, box);
    expect(f.direction(0.5, 0.5, { x: 0, z: 0 })).toBe(false);
  });

  it('answers reachability for spawn checks', () => {
    const box = gridWith((cx, cz) => (Math.abs(cx) === 2 && Math.abs(cz) <= 2) || (Math.abs(cz) === 2 && Math.abs(cx) <= 2));
    const f = new FlowField(20);
    f.update(10.5, 0.5, box);
    expect(f.reachable(0.5, 0.5)).toBe(false);
    expect(f.reachable(6.5, 0.5)).toBe(true);
    // Outside the window the field cannot tell, so it does not veto.
    expect(f.reachable(80.5, 0.5)).toBe(true);
  });

  it('reports cells outside its window', () => {
    const f = new FlowField(10);
    f.update(0.5, 0.5, gridWith(() => false));
    expect(f.direction(50.5, 0.5, { x: 0, z: 0 })).toBe(false);
  });

  it('never cuts a blocked corner diagonally', () => {
    // From (0,0) the target (1,1) is diagonal, but (1,0) and (0,1) are both blocked.
    const g = gridWith((cx, cz) => (cx === 1 && cz === 0) || (cx === 0 && cz === 1));
    const f = new FlowField(10);
    f.update(1.5, 1.5, g);
    const out = { x: 0, z: 0 };
    const ok = f.direction(0.5, 0.5, out);
    if (ok) expect(out.x > 0.5 && out.z > 0.5).toBe(false);
  });
});
