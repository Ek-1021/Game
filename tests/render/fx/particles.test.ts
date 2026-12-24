import { CustomBlending, Color, Matrix4, NormalBlending, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import { type EmitOptions, ParticleSystem } from '../../../src/render/fx/particles';

const burst = (o: Partial<EmitOptions> = {}): EmitOptions => ({
  x: 0,
  y: 1,
  z: 0,
  count: 10,
  speed: [2, 3],
  life: [0.5, 0.5],
  size: [0.1, 0.1],
  color: 0xff0000,
  ...o,
});

const posOf = (ps: ParticleSystem, i: number) => {
  const m = new Matrix4();
  ps.mesh.getMatrixAt(i, m);
  return new Vector3().setFromMatrixPosition(m);
};

describe('ParticleSystem', () => {
  it('adds light for glows (and covers by day, day-glow.ts) and normally for solid bits', () => {
    expect(new ParticleSystem(8, 'additive').mesh.material).toMatchObject({ blending: CustomBlending, depthWrite: false });
    expect(new ParticleSystem(8, 'normal').mesh.material).toMatchObject({ blending: NormalBlending });
  });

  it('emits the asked count scaled by quality, at least one', () => {
    const ps = new ParticleSystem(100, 'normal', new Rng(1));
    expect(ps.emit(burst({ count: 10 }))).toBe(10);
    ps.scale = 0.5;
    expect(ps.emit(burst({ count: 10 }))).toBe(5);
    expect(ps.emit(burst({ count: 1 }))).toBe(1);
    ps.update(0);
    expect(ps.alive).toBe(16);
    expect(ps.mesh.count).toBe(16);
  });

  it('moves particles along their velocity, pulls them down by gravity and lets them die', () => {
    const ps = new ParticleSystem(10, 'normal', new Rng(2));
    ps.emit(burst({ count: 1, speed: [4, 4], dir: [1, 0, 0], spread: 0, gravity: 10, life: [1, 1] }));
    ps.update(0.1);
    const p = posOf(ps, 0);
    expect(p.x).toBeCloseTo(0.4, 1);
    expect(p.y).toBeLessThan(1);
    ps.update(1);
    expect(ps.alive).toBe(0);
    expect(ps.mesh.count).toBe(0);
  });

  it('never rises through the ground: particles settle on their floor', () => {
    const ps = new ParticleSystem(10, 'normal', new Rng(3));
    ps.emit(burst({ count: 1, speed: [0, 0], gravity: 20, life: [2, 2], floor: 0.05 }));
    ps.update(0.5);
    ps.update(0.5);
    expect(posOf(ps, 0).y).toBeCloseTo(0.05, 3);
  });

  it('overwrites the oldest particles when full', () => {
    const ps = new ParticleSystem(4, 'normal', new Rng(4));
    ps.emit(burst({ count: 3, life: [1, 1] }));
    ps.update(0.5);
    ps.emit(burst({ count: 3, life: [1, 1] }));
    ps.update(0.6);
    // The first three were 1.1 s old (dead anyway); only the newest three remain.
    expect(ps.alive).toBe(3);
  });

  it('fades colour from start to end over its life', () => {
    const ps = new ParticleSystem(4, 'additive', new Rng(5));
    ps.emit(burst({ count: 1, speed: [0, 0], life: [1, 1], color: new Color(1, 1, 1), colorEnd: new Color(0, 0, 0) }));
    ps.update(0.5);
    const c = new Color();
    ps.mesh.getColorAt(0, c);
    expect(c.r).toBeGreaterThan(0.3);
    expect(c.r).toBeLessThan(0.7);
  });

  it('clears everything for a new run', () => {
    const ps = new ParticleSystem(10, 'normal', new Rng(6));
    ps.emit(burst());
    ps.clear();
    ps.update(0);
    expect(ps.alive).toBe(0);
  });
});
