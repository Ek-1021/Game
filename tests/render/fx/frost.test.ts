/** The cold of a freeze: its clock, the ice on the screen and on the street, the soft air, the rings of light. */
import { Texture, Vector2 } from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import { Cold } from '../../../src/render/fx/cold';
import { FX } from '../../../src/render/fx/fx-config';
import { GroundFrost } from '../../../src/render/fx/ground-frost';
import { Mist } from '../../../src/render/fx/mist';
import { Pulses } from '../../../src/render/fx/pulse';
import { frostDepth, ScreenFrost } from '../../../src/render/fx/screen-frost';
import { Run } from '../../../src/sim/run';

const newRun = () => new Run({ seed: 1, aimMode: 'auto', spawning: false });

describe('Cold', () => {
  it('comes quickly, holds, and goes over the last seconds of the freeze', () => {
    const run = newRun();
    const cold = new Cold();
    run.boosts.freeze = 8;
    for (let i = 0; i < 30; i++) cold.update(run, 1 / 60, FX.freeze.growSec);
    expect(cold.value).toBe(1);
    run.boosts.freeze = FX.freeze.thawSec / 2;
    for (let i = 0; i < 60; i++) cold.update(run, 1 / 60, FX.freeze.growSec);
    expect(cold.value).toBeCloseTo(0.5, 5);
    run.boosts.freeze = 0;
    for (let i = 0; i < 60; i++) cold.update(run, 1 / 60, FX.freeze.growSec);
    expect(cold.value).toBe(0);
  });

  it('stands still with the game', () => {
    const run = newRun();
    const cold = new Cold();
    run.boosts.freeze = 8;
    cold.update(run, 0.1, 1);
    for (let i = 0; i < 100; i++) cold.update(run, 0, 1);
    expect(cold.value).toBeCloseTo(0.1, 9);
  });
});

describe('ScreenFrost', () => {
  const iced = () => {
    const f = new ScreenFrost();
    f.equip(new Texture());
    return f;
  };

  it('is not drawn without cold, nor before its picture has loaded', () => {
    const f = new ScreenFrost();
    f.sync(1, 0.1);
    expect(f.mesh.visible).toBe(false);
    f.equip(new Texture());
    f.sync(1, 0.1);
    expect(f.mesh.visible).toBe(true);
    f.reset();
    expect(f.mesh.visible).toBe(false);
    f.sync(0, 0.1);
    expect(f.mesh.visible).toBe(false);
  });

  it('grows in, creeps on while it is cold, then melts where it stands', () => {
    const f = iced();
    f.sync(0.5, 0.1);
    const half = f.state.grown;
    f.sync(1, 0.1);
    const full = f.state.grown;
    expect(half).toBeGreaterThan(0.2);
    expect(full).toBeGreaterThan(half);
    for (let i = 0; i < 60; i++) f.sync(1, 0.1);
    expect(f.state.grown).toBe(1);
    expect(f.state.melt).toBe(0);
    f.sync(0.4, 0.1);
    // It melts; it does not go back the way it came.
    expect(f.state.grown).toBe(1);
    expect(f.state.melt).toBeCloseTo(0.6, 5);
    f.sync(0, 0.1);
    expect(f.mesh.visible).toBe(false);
  });

  it('fades in and out without moving for a player who asked for less motion', () => {
    const f = new ScreenFrost(true);
    f.equip(new Texture());
    const solid = () => f.mesh.material.uniforms.uSolid!.value;
    f.sync(0.3, 0.1);
    expect([f.state.grown, solid()]).toEqual([1, 0.3]);
    f.sync(1, 0.1);
    f.sync(0.2, 0.1);
    expect([f.state.grown, f.state.melt, solid()]).toEqual([1, 0, 0.2]);
  });

  it('is one draw call along the edges, under everything the page shows, and leaves the middle free on every screen', () => {
    const f = iced();
    expect(f.mesh.geometry.getIndex()!.count).toBe(8 * 3);
    expect([f.mesh.material.depthTest, f.mesh.material.depthWrite]).toEqual([false, false]);
    for (const [w, h] of [[390, 844], [844, 390], [820, 1180], [1920, 1080], [3440, 1440]] as const) {
      expect(frostDepth(w, h) * 2, `${w}×${h}`).toBeLessThan(Math.min(w, h) * 0.45);
      // An upright phone keeps most of its width clear: that is all the player sees to the sides.
      if (h > w) expect(frostDepth(w, h) * 2, `${w}×${h}`).toBeLessThan(w * 0.31);
      // It measures the screen itself, in the page's pixels: turning the phone is enough.
      f.mesh.onBeforeRender({ getSize: (v: Vector2) => v.set(w, h) } as never, null as never, null as never, null as never, null as never, null as never);
      expect(f.mesh.material.uniforms.uDepth!.value).toBe(frostDepth(w, h));
    }
  });
});

describe('GroundFrost', () => {
  it('spreads from where the cold broke out, melts with it and is gone after it', () => {
    const g = new GroundFrost();
    g.equip(new Texture());
    g.sync(0, 0.1);
    expect(g.mesh.visible).toBe(false);
    g.start(5, -3);
    const p = g.mesh.geometry.getAttribute('position');
    let far = 0;
    for (let i = 0; i < p.count; i++) far = Math.max(far, Math.hypot(p.getX(i) - 5, p.getZ(i) + 3));
    expect(far).toBeCloseTo(FX.freeze.ground.radius + 0.12, 3);
    for (let i = 0; i < 20; i++) g.sync(1, 0.1);
    expect(g.mesh.visible).toBe(true);
    g.sync(0, 0.1);
    g.sync(0, 0.1);
    expect(g.mesh.visible).toBe(false);
  });
});

describe('Mist', () => {
  const puff = { x: 0, y: 1, z: 0, count: 4, out: [0, 1], up: [0, 1], life: [0.5, 0.5], size: [0.2, 1], color: 0xffffff, opacity: 1 } as const;

  it('keeps to its pool: when it is full the oldest puffs make room', () => {
    const m = new Mist(16, new Rng(1));
    for (let i = 0; i < 10; i++) m.puff(puff);
    m.update(0.01);
    expect(m.alive).toBe(16);
    expect(m.mesh.geometry.instanceCount).toBe(16);
    m.update(1);
    expect(m.alive).toBe(0);
    expect(m.mesh.visible).toBe(false);
  });

  it('thins out with the quality, but never to nothing', () => {
    const m = new Mist(64, new Rng(1));
    m.scale = 0.5;
    m.puff({ ...puff, count: 10 });
    expect(m.alive).toBe(5);
    m.puff({ ...puff, count: 1 });
    expect(m.alive).toBe(6);
    m.puff({ ...puff, count: 0 });
    expect(m.alive).toBe(6);
    m.clear();
    expect(m.alive).toBe(0);
  });
});

describe('Pulses', () => {
  it('runs the magnet\u2019s ring inward and the cold\u2019s outward, and puts them away', () => {
    const p = new Pulses(2);
    const size = () => (p.group.children[0] as { scale: { x: number } } & object).scale.x;
    p.start(1, 2, { ...FX.magnet.ring, color: 0xffffff });
    p.update(0.05);
    const wide = size();
    p.update(FX.magnet.ring.sec * 0.8);
    expect(size()).toBeLessThan(wide);
    p.update(1);
    expect(p.running).toBe(0);
    expect(p.group.children.every((c) => !c.visible)).toBe(true);
    // More rings than there are: the oldest makes room.
    for (let i = 0; i < 5; i++) p.start(0, 0, { ...FX.freeze.ring, color: 0xffffff });
    expect(p.running).toBe(2);
    p.clear();
    expect(p.running).toBe(0);
  });
});
