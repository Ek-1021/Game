import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import { FX } from '../../../src/render/fx/fx-config';
import { ParticleSystem } from '../../../src/render/fx/particles';
import { spitHeight, SpitView } from '../../../src/render/fx/spit';
import { Spit } from '../../../src/sim/entities';

describe('spit arc', () => {
  it('leaves the mouth, arcs over and lands on the ground', () => {
    expect(spitHeight(0, 0)).toBeCloseTo(FX.spit.mouthHeight, 6);
    expect(spitHeight(1, 0.05)).toBeCloseTo(0.05, 6);
    expect(spitHeight(0.4, 0)).toBeGreaterThan(FX.spit.mouthHeight);
  });
});

describe('SpitView', () => {
  it('draws a glob per spit in flight and leaves a turquoise trail', () => {
    const trail = new ParticleSystem(64, 'additive', new Rng(1));
    const v = new SpitView(8, trail);
    const s = new Spit(0, 0, 1, 0, 10, 10, 12, 0.35);
    s.traveled = 4;
    s.x = 4;
    s.prevX = 3.8;
    v.sync([s], 1, 0.1);
    expect(v.globs.count).toBe(1);
    expect(v.shadows.count).toBe(1);
    trail.update(0);
    expect(trail.alive).toBeGreaterThan(0);
    s.alive = false;
    v.sync([s], 1, 0.1);
    expect(v.globs.count).toBe(0);
    expect(v.shadows.count).toBe(0);
  });
});
