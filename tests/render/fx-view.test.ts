import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { LAMP_HEADS } from '../../src/render/art/props';
import { TANK, TANK_SLAM, WEAPONS } from '../../src/config/balance';
import { FX } from '../../src/render/fx/fx-config';
import { FxView, litSpotsOf } from '../../src/render/fx-view';
import { QUALITY } from '../../src/render/quality';
import { Run } from '../../src/sim/run';
import { WorldMap } from '../../src/sim/world-map';
import { round } from '../sim/round';
import { startFire } from '../../src/sim/fire-sim';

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
    view.onEvents([{ type: 'shot', x: 0.75, z: 0, dirX: 1, dirZ: 0, weapon: 'pistol', hand: 'right' }], ctx());
    run.bullets.push(round({ x: 3, z: 0, prevX: 2.4, prevZ: 0, dirX: 1, dirZ: 0, traveled: 3, damage: 10, speed: 34, range: 9, alive: true, pierce: 0, hits: [], knockback: 0.25, critChance: 0 }));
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
        view.onEvents([{ type: 'shot', x: 0.75, z: 0, dirX: 1, dirZ: 0, weapon, hand: 'right' }], ctx());
        step(0);
        out.push(view.muzzle.size);
      }
      return out;
    };
    const pistol = sizes('pistol');
    const rifle = sizes('rifle');
    expect(FX.muzzle.scale.rifle).toBeGreaterThan(1);
    expect(FX.muzzle.scale.shotgun).toBeGreaterThan(FX.muzzle.scale.rifle);
    expect(rifle.reduce((a, b) => a + b) / rifle.length).toBeCloseTo((pistol.reduce((a, b) => a + b) / pistol.length) * FX.muzzle.scale.rifle, 1);
  });

  it('fades a round out where it ran out of range', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'bulletExpired', x: 9, z: 0, dirX: 1, dirZ: 0, kind: 'round' }], ctx());
    step(0);
    expect(view.tracers.mesh.count).toBe(1);
    for (let t = 0; t < FX.tracer.fadeSec * 1.5; t += 1 / 60) step(1 / 60);
    expect(view.tracers.mesh.count).toBe(0);
  });

  it('throws sparks off walls and dark green blood off zombies', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'bulletHit', x: 4, z: 0, dirX: 1, dirZ: 0, enemyId: null, killed: false, damage: 10, crit: false }], ctx());
    step(0);
    expect(view.glow.alive).toBeGreaterThan(0);
    expect(view.solid.alive).toBe(0);
    view.onEvents([{ type: 'bulletHit', x: 4, z: 0, dirX: 1, dirZ: 0, enemyId: 7, killed: false, damage: 10, crit: false }], ctx());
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

  it('rings the ground where a Tank\'s fists will land, cracks it where they do, and shakes the camera nearby', () => {
    const { view, run, ctx, step, shakes } = setup();
    const x = run.player.x + 2;
    const z = run.player.z;
    view.onEvents([{ type: 'tankWindup', id: 7, x, z, radius: TANK_SLAM.radius, sec: TANK.windup }], ctx());
    step();
    expect(view.warnings.mesh.count).toBe(1);
    view.onEvents([{ type: 'tankSlam', id: 7, x, z, radius: TANK_SLAM.radius, hit: true }], ctx());
    step();
    expect(view.cracks.mesh.count).toBe(1);
    expect(shakes.at(-1)!).toBeGreaterThan(FX.slam.shake * 0.8);
    // the warning was for the wind-up alone: it goes when the fists come down
    expect(view.warnings.mesh.count).toBe(0);
    // the crack lasts its seconds, then is gone
    for (let t = 0; t < FX.slam.crackSec; t += 1 / 60) step();
    expect(view.cracks.mesh.count).toBe(0);
  });

  it('takes the warning ring away when the Tank is shot down with its fists up', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'tankWindup', id: 9, x: 3, z: 3, radius: TANK_SLAM.radius, sec: TANK.windup }], ctx());
    step();
    view.onEvents([{ type: 'enemyDied', id: 9, kind: 'tank', x: 3, z: 3, dirX: 1, dirZ: 0 }], ctx());
    step();
    expect(view.warnings.mesh.count).toBe(0);
  });

  it('lights an Exploder\'s blast, leaves soot instead of a body, and shakes less far away', () => {
    const { view, run, ctx, step, shakes } = setup();
    const before = view.blood.mesh.count;
    view.onEvents(
      [
        { type: 'enemyDied', id: 4, kind: 'exploder', x: run.player.x + 1, z: run.player.z, dirX: 1, dirZ: 0 },
        { type: 'explosion', id: 4, x: run.player.x + 1, z: run.player.z, shot: true, hitPlayer: true },
      ],
      ctx(),
    );
    step();
    expect(view.blastLight.intensity).toBeGreaterThan(FX.blast.light.intensity * 0.5);
    expect(view.blood.mesh.count).toBe(before + 1); // the soot, and no body stain
    const near = shakes.at(-1)!;
    for (let t = 0; t < FX.blast.light.sec + 0.05; t += 1 / 60) step();
    expect(view.blastLight.intensity).toBe(0);
    view.onEvents([{ type: 'explosion', id: 5, x: run.player.x + FX.blast.shakeRange * 0.8, z: run.player.z, shot: false, hitPlayer: false }], ctx());
    expect(shakes.at(-1)!).toBeLessThan(near * 0.4);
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
    view.onEvents([{ type: 'crateHit', x: 4, z: 0, dirX: 1, dirZ: 0, damage: 10, broken: false, crit: false }], ctx());
    step(0);
    const chips = view.solid.alive;
    expect(chips).toBeGreaterThan(0);
    view.onEvents([{ type: 'crateBroken', x: 4, z: 0, kind: 'xpGain' }], ctx());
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
    view.onEvents([{ type: 'lootCollected', kind: 'heal', gun: null, amount: 40, x: 1, z: 1 }], ctx());
    step(0);
    expect(view.glow.alive).toBeGreaterThan(0);
  });

  it('freezes particles while the run is paused', () => {
    const { view, ctx, step } = setup();
    view.onEvents([{ type: 'bulletHit', x: 4, z: 0, dirX: 1, dirZ: 0, enemyId: null, killed: false, damage: 10, crit: false }], ctx());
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

describe('FxView: beta 1.1', () => {
  it('a critical hit adds a hot glint over the blood (A3)', () => {
    const plain = setup();
    plain.view.onEvents([{ type: 'bulletHit', x: 2, z: 0, dirX: 1, dirZ: 0, enemyId: 1, killed: false, damage: 10, crit: false }], plain.ctx());
    const crit = setup();
    crit.view.onEvents([{ type: 'bulletHit', x: 2, z: 0, dirX: 1, dirZ: 0, enemyId: 1, killed: false, damage: 20, crit: true }], crit.ctx());
    expect(crit.view.glow.alive - plain.view.glow.alive).toBe(FX.crit.count);
  });

  it('a dodge whips a few pale streaks off the survivor (A2)', () => {
    const { view, ctx } = setup();
    view.onEvents([{ type: 'playerDodged', fromX: 1, fromZ: 0, source: 'melee' }], ctx());
    expect(view.glow.alive).toBe(FX.dodge.count);
  });

  it('the Revive bursts green at once (A5)', () => {
    const { view, ctx } = setup();
    view.onEvents([{ type: 'revived', hp: 50, sec: 3 }], ctx());
    expect(view.glow.alive).toBe(FX.revive.burst);
  });

  it('while the Revive shield lasts the survivor gives off motes at the aura rate, and none after (A5)', () => {
    const { view, run, step } = setup();
    run.player.reviveShield = 3;
    // The motes live at least auraLife[0] seconds, so none fades inside that span:
    // what is alive then is exactly what the aura emitted at its rate.
    const sec = FX.revive.auraLife[0] * 0.9;
    let t = 0;
    while (t < sec) { step(); t += 1 / 60; }
    const expected = FX.revive.auraPerSec * t;
    expect(view.glow.alive).toBeGreaterThanOrEqual(Math.floor(expected) - 1);
    expect(view.glow.alive).toBeLessThanOrEqual(Math.ceil(expected));
    run.player.reviveShield = 0;
    for (let i = 0; i < 120; i++) step();
    expect(view.glow.alive).toBe(0);
  });
});

describe('FxView and the guns of beta 1.2', () => {
  it('draws a rocket in flight as a rocket, not a tracer, at its flight height, trailing smoke and its motor\u2019s glow', () => {
    const { view, run, step } = setup();
    run.bullets.push(round({ kind: 'rocket', weapon: 'rocket', x: 3, z: 0, prevX: 2.5, prevZ: 0, traveled: 3, speed: WEAPONS.rocket.bulletSpeed, range: 20 }));
    step(1 / 60);
    expect(view.rockets.mesh.count).toBe(1);
    expect(view.tracers.mesh.count).toBe(0);
    expect(view.rockets.spots[0]!.y).toBeCloseTo(view.rockets.baseY + WEAPONS.rocket.flightHeight, 6);
    for (let i = 0; i < 10; i++) step(1 / 60);
    expect(view.solid.alive).toBeGreaterThan(0); // smoke
    expect(view.glow.alive).toBeGreaterThan(0); // the motor
    run.bullets[0]!.alive = false;
    step(1 / 60);
    expect(view.rockets.mesh.count).toBe(0);
  });

  it('draws a puff of flame as flames, with no tracer and no muzzle glints, and no fading trace where it dies', () => {
    const { view, run, ctx, step } = setup();
    view.onEvents([{ type: 'shot', x: 0.75, z: 0, dirX: 1, dirZ: 0, weapon: 'flamethrower', hand: 'right' }], ctx());
    step(0);
    expect(view.glow.alive).toBe(0);
    run.bullets.push(round({ kind: 'flame', weapon: 'flamethrower', x: 2, z: 0, prevX: 1.8, prevZ: 0, traveled: 1.2, range: WEAPONS.flamethrower.range }));
    for (let i = 0; i < 10; i++) step(1 / 60);
    expect(view.glow.alive).toBeGreaterThan(0);
    expect(view.tracers.mesh.count).toBe(0);
    view.onEvents([{ type: 'bulletExpired', x: 4, z: 0, dirX: 1, dirZ: 0, kind: 'flame' }], ctx());
    step(0);
    expect(view.tracers.mesh.count).toBe(0);
  });

  it('flashes a rocket\u2019s burst and shakes the camera harder than an explosive round\u2019s', () => {
    const shake = (source: 'rocket' | 'explosive') => {
      const { view, run, ctx, step, shakes } = setup();
      view.onEvents([{ type: 'blast', x: run.player.x + 3, z: run.player.z, radius: 3, source, hits: 2 }], ctx());
      step(0);
      expect(view.blastLight.intensity).toBeGreaterThan(0);
      return shakes.at(-1) ?? 0;
    };
    expect(FX.burstShake.rocket).toBeGreaterThan(FX.burstShake.explosive);
    expect(shake('rocket')).toBeGreaterThan(shake('explosive'));
  });

  it('scorches the street under a napalm fire and keeps flames and a fire\u2019s light on it while it burns', () => {
    const { view, run, step } = setup();
    const before = view.blood.mesh.count;
    startFire(run, run.player.x + 4, run.player.z, 2, { sec: 4, tickSec: 0.5, tickDamage: 5 });
    view.onEvents(run.drainEvents(), { run, alpha: 1, dt: 1 / 60, time: run.time, screen: 'playing', quality: QUALITY.high, camera: { shake: () => {} } } as never);
    step(0);
    expect(view.blood.mesh.count).toBe(before + 1);
    for (let i = 0; i < 20; i++) step(1 / 60);
    expect(view.glow.alive).toBeGreaterThan(0);
  });

  it('licks flames up a burning zombie, and none once it stops burning', () => {
    const { view, run, step } = setup();
    const e = run.spawnEnemy('walker', run.player.x + 6, run.player.z);
    e.burnLeft = 2;
    for (let i = 0; i < 20; i++) step(1 / 60);
    expect(view.glow.alive).toBeGreaterThan(0);
    e.burnLeft = 0;
    for (let i = 0; i < 120; i++) step(1 / 60);
    expect(view.glow.alive).toBe(0);
  });
});
