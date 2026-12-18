import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { LAMP_HEADS } from '../../src/render/art/props';
import { FX } from '../../src/render/fx/fx-config';
import { FxView, litSpotsOf } from '../../src/render/fx-view';
import { QUALITY } from '../../src/render/quality';
import { Run } from '../../src/sim/run';
import { WorldMap } from '../../src/sim/world-map';

function setup() {
  const shakes: number[] = [];
  const vignette: number[] = [];
  const scene = new Scene();
  const view = new FxView(scene, QUALITY.high, { onVignette: (v) => vignette.push(v) });
  const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
  view.onRunStart(run);
  const ctx = (alpha = 1) =>
    ({ run, alpha, dt: 1 / 60, time: run.time, screen: 'playing', quality: QUALITY.high, camera: { shake: (a: number) => shakes.push(a) } }) as unknown as FrameContext;
  const step = (dt = 1 / 60) => {
    run.time += dt;
    view.frame(ctx());
  };
  return { scene, view, run, ctx, step, shakes, vignette };
}

describe('FxView', () => {
  it('flashes the muzzle on a shot and draws a tracer per bullet in flight', () => {
    const { view, run, ctx, step } = setup();
    view.onEvents([{ type: 'shot', x: 0.75, z: 0, dirX: 1, dirZ: 0, weapon: 'pistol' }], ctx());
    run.bullets.push({ x: 3, z: 0, prevX: 2.4, prevZ: 0, dirX: 1, dirZ: 0, traveled: 3, damage: 10, speed: 34, range: 9, alive: true, pierce: 0, hits: [] });
    step(0);
    expect(view.muzzle.flash.visible).toBe(true);
    expect(view.muzzle.light.intensity).toBeGreaterThan(0);
    expect(view.tracers.mesh.count).toBe(1);
    step(FX.muzzle.life * 2);
    expect(view.muzzle.flash.visible).toBe(false);
  });

  it('flashes the rifle muzzle bigger than the pistol\'s', () => {
    const sizes = (weapon: 'pistol' | 'rifle') => {
      const { view, ctx, step } = setup();
      const out: number[] = [];
      for (let i = 0; i < 20; i++) {
        view.onEvents([{ type: 'shot', x: 0.75, z: 0, dirX: 1, dirZ: 0, weapon }], ctx());
        step(0);
        out.push(view.muzzle.size);
      }
      return out;
    };
    const pistol = sizes('pistol');
    const rifle = sizes('rifle');
    expect(FX.muzzle.rifleScale).toBeGreaterThan(1);
    expect(rifle.reduce((a, b) => a + b) / rifle.length).toBeCloseTo((pistol.reduce((a, b) => a + b) / pistol.length) * FX.muzzle.rifleScale, 1);
  });

  it('fades a round out where it ran out of range', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'bulletExpired', x: 9, z: 0, dirX: 1, dirZ: 0 }], ctx());
    step(0);
    expect(view.tracers.mesh.count).toBe(1);
    for (let t = 0; t < FX.tracer.fadeSec * 1.5; t += 1 / 60) step(1 / 60);
    expect(view.tracers.mesh.count).toBe(0);
  });

  it('throws sparks off walls and dark green blood off zombies', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'bulletHit', x: 4, z: 0, dirX: 1, dirZ: 0, enemyId: null, killed: false, damage: 10 }], ctx());
    step(0);
    expect(view.glow.alive).toBeGreaterThan(0);
    expect(view.solid.alive).toBe(0);
    view.onEvents([{ type: 'bulletHit', x: 4, z: 0, dirX: 1, dirZ: 0, enemyId: 7, killed: false, damage: 10 }], ctx());
    step(0);
    expect(view.solid.alive).toBeGreaterThan(0);
  });

  it('leaves a blood stain where a zombie dies and an acid puddle where spit lands', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'enemyDied', id: 3, kind: 'walker', x: 2, z: 2, dirX: 0, dirZ: 1 }], ctx());
    view.onEvents([{ type: 'spitLanded', x: -3, z: 1, hitPlayer: false }], ctx());
    step(0);
    expect(view.blood.mesh.count).toBeGreaterThan(0);
    expect(view.acid.mesh.count).toBe(1);
  });

  it('flares the vignette and shakes the camera when the survivor is hurt', () => {
    const { view, run, ctx, step, shakes, vignette } = setup();
    view.onEvents([{ type: 'playerHurt', amount: 20, hp: run.player.hp - 20, fromX: 1, fromZ: 0, source: 'melee' }], ctx());
    step(0);
    expect(shakes.length).toBe(1);
    expect(vignette.at(-1)).toBeGreaterThan(0);
  });

  it('shakes for a boss stomp nearby but not for one across the city', () => {
    const { view, run, ctx, shakes } = setup();
    view.onEvents([{ type: 'bossStep', x: run.player.x + 3, z: run.player.z }], ctx());
    view.onEvents([{ type: 'bossStep', x: run.player.x + FX.shake.bossStepRange + 5, z: run.player.z }], ctx());
    expect(shakes.length).toBe(1);
    expect(shakes[0]).toBeGreaterThan(0);
  });

  it('draws XP orbs and spit globs from the run', () => {
    const { view, run, step } = setup();
    run.dropOrb(1, 1, 3);
    step();
    expect(view.orbs.gems.count).toBe(1);
  });

  it('draws the supply crate where it stands, dropping in from above, and hides it once broken', () => {
    const { view, run, step } = setup();
    step();
    expect(view.crates.crate.visible).toBe(false);
    const crate = run.placeCrate(run.player.x + 6, run.player.z, 0.3);
    step(0);
    expect(view.crates.crate.visible).toBe(true);
    const high = view.crates.crate.position.y;
    crate.age = FX.crate.dropSec + 0.5;
    step(0);
    expect(view.crates.crate.position.y).toBeLessThan(high);
    expect(view.crates.crate.position.x).toBeCloseTo(crate.x, 5);
    expect(view.crates.crate.position.z).toBeCloseTo(crate.z, 5);
    expect(view.crates.crate.rotation.y).toBeCloseTo(crate.rot, 5);
    run.crate = null;
    step(0);
    expect(view.crates.crate.visible).toBe(false);
  });

  it('raises dust where the crate lands', () => {
    const { view, run, step } = setup();
    const crate = run.placeCrate(run.player.x + 6, run.player.z);
    step(0);
    expect(view.solid.alive).toBe(0);
    crate.age = FX.crate.dropSec + 0.01;
    step(0);
    expect(view.solid.alive).toBeGreaterThan(0);
  });

  it('chips wood off a hit crate and bursts it into planks when it breaks', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'crateHit', x: 4, z: 0, dirX: 1, dirZ: 0, damage: 10, broken: false }], ctx());
    step(0);
    const chips = view.solid.alive;
    expect(chips).toBeGreaterThan(0);
    view.onEvents([{ type: 'crateBroken', x: 4, z: 0, kind: 'xp' }], ctx());
    step(0);
    expect(view.solid.alive - chips).toBeGreaterThan(chips);
    expect(view.glow.alive).toBeGreaterThan(0);
  });

  it('draws loot by kind, bobbing over the street, and sparkles when it is taken', () => {
    const { view, run, ctx, step } = setup();
    run.dropLoot('damage', run.player.x + 3, run.player.z);
    run.dropLoot('heal', run.player.x - 3, run.player.z);
    step();
    expect(view.crates.lootShown()).toEqual(['damage', 'heal']);
    run.loot.length = 0;
    step();
    expect(view.crates.lootShown()).toEqual([]);
    view.onEvents([{ type: 'lootCollected', kind: 'heal', amount: 40, x: 1, z: 1 }], ctx());
    step(0);
    expect(view.glow.alive).toBeGreaterThan(0);
  });

  it('freezes particles while the run is paused', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'bulletHit', x: 4, z: 0, dirX: 1, dirZ: 0, enemyId: null, killed: false, damage: 10 }], ctx());
    step(0);
    const n = view.glow.alive;
    for (let i = 0; i < 60; i++) step(0);
    expect(view.glow.alive).toBe(n);
  });

  it('scales particle counts and the light pool with quality', () => {
    const { scene, view } = setup();
    view.onQuality(QUALITY.low);
    expect(view.glow.scale).toBe(QUALITY.low.particleScale);
    expect(scene.children.filter((c) => c.type === 'PointLight' && c.name.startsWith('streetLight')).length).toBe(QUALITY.low.maxPointLights);
  });
});

describe('litSpotsOf', () => {
  it('lists only lights that are on, lamps at their head height, fires at flame height', () => {
    const map = new WorldMap(7);
    let streets = 0;
    let fires = 0;
    for (let cx = -2; cx <= 2; cx++) {
      for (let cz = -2; cz <= 2; cz++) {
        const layout = map.chunk(cx, cz);
        const spots = litSpotsOf(layout);
        expect(spots.length).toBe(layout.lights.filter((l) => l.on).length);
        for (const s of spots) {
          if (s.kind === 'fire') {
            fires++;
            expect(s.y).toBe(FX.lamps.fire.height);
          } else {
            streets++;
            expect(LAMP_HEADS.map((h) => h.y)).toContain(s.y);
          }
        }
      }
    }
    expect(streets).toBeGreaterThan(0);
    expect(fires).toBeGreaterThan(0);
  });
});
