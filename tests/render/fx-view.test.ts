import { type BufferGeometry, type Mesh, type MeshBasicMaterial, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { FLOOD_HEAD, LAMP_HEADS } from '../../src/render/art/props';
import { TANK, TANK_SLAM, WEAPONS } from '../../src/config/balance';
import { FX } from '../../src/render/fx/fx-config';
import { FxView, litSpotsOf } from '../../src/render/fx-view';
import { QUALITY } from '../../src/render/quality';
import { Run } from '../../src/sim/run';
import { PLAYER_START } from '../../src/sim/city-layout';
import { WorldMap } from '../../src/sim/world-map';
import { round } from '../sim/round';
import { startFire } from '../../src/sim/fire-sim';
import { CAMERA } from '../../src/render/camera-rig';
import { castFromDisk } from './support/cast';

const cast = castFromDisk();

function setup() {
  const shakes: number[] = [];
  const vignette: number[] = [];
  const colds: number[] = [];
  const scene = new Scene();
  const view = new FxView(scene, QUALITY.high, { onVignette: (v) => vignette.push(v), onCold: (c) => colds.push(c) });
  const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
  // No barrel burns nearby: its sparks would be counted with the effects under test.
  for (let cx = -2; cx <= 2; cx++) for (let cz = -2; cz <= 2; cz++) for (const l of run.map.chunk(cx, cz).lights) if (l.kind === 'fire') l.on = false;
  view.onRunStart(run);
  const ctx = (alpha = 1) =>
    ({ run, alpha, dt: 1 / 60, time: run.time, screen: 'playing', quality: QUALITY.high, camera: { shake: (a: number) => shakes.push(a) } }) as unknown as FrameContext;
  const step = (dt = 1 / 60) => {
    run.time += dt;
    view.frame(ctx());
  };
  return { scene, view, run, ctx, step, shakes, vignette, colds };
}

/** How bright the light of an explosion is now. */
const flashOf = (view: FxView): number => view.blastLight.intensity;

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

  it('draws the camp\u2019s crates beside the dropped one, each lit in the colour of what is in it', () => {
    const { view, run, step } = setup();
    const stand = (dx: number, loot: 'heal' | 'levelUp') => {
      const crate = run.placeCrate(run.player.x + dx, run.player.z, 0);
      run.campCrates.push({ ...crate, id: 900 + dx, loot, age: 60 });
    };
    stand(6, 'heal');
    stand(-6, 'levelUp');
    run.crate = null;
    step(0);
    const shown = (name: string) => view.crates.group.children.filter((o) => o.name === name && o.visible) as Mesh<BufferGeometry, MeshBasicMaterial>[];
    expect(view.crates.crate.visible).toBe(false);
    expect(shown('supplyCrate').map((m) => m.position.x - run.player.x).sort()).toEqual([-6, 6].map((d) => expect.closeTo(d, 5)));
    const [a, b] = shown('supplyCrateGlow');
    expect(a!.material.color.getHex()).not.toBe(b!.material.color.getHex());
    run.campCrates.pop();
    step(0);
    expect(shown('supplyCrate')).toHaveLength(1);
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
            if (s.kind === 'flood') expect(s.y).toBe(FLOOD_HEAD.y);
            else expect(LAMP_HEADS.map((h) => h.y)).toContain(s.y);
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

  it('burns in a barrel that is lit, with sparks over it; a napalm fire has flames of its own', () => {
    const { view, run, step } = setup();
    startFire(run, run.player.x + 4, run.player.z, 2, { sec: 4, tickSec: 0.5, tickDamage: 5 });
    step();
    expect(view.flames.count).toBe(0);
    const lit = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    const layout = lit.map.chunk(0, 0);
    layout.lights.push({ x: lit.player.x + 3, z: lit.player.z, on: true, kind: 'fire' });
    const other = new FxView(new Scene(), QUALITY.high, {});
    for (let i = 0; i < 90; i++) {
      lit.time += 1 / 60;
      other.frame({ run: lit, alpha: 1, dt: 1 / 60, time: lit.time, screen: 'playing', quality: QUALITY.high, camera: { shake: () => {} } } as unknown as FrameContext);
    }
    expect(other.flames.count).toBeGreaterThan(0);
    expect(other.glow.alive).toBeGreaterThan(0);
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

  it('breaks the cold out where the freeze was taken: a ring, vapour, an icy street and an icy screen', () => {
    const { view, run, ctx, step, colds } = setup();
    view.equip(cast);
    // The first frame readies the shaders (below).
    step();
    step();
    expect([view.screenFrost.mesh.visible, view.groundFrost.mesh.visible, view.mist.alive]).toEqual([false, false, 0]);
    run.boosts.freeze = 8;
    view.onEvents([{ type: 'lootCollected', kind: 'freeze', gun: null, amount: 8, x: 1, z: 1 }], ctx());
    for (let i = 0; i < 10; i++) step();
    expect([view.screenFrost.mesh.visible, view.groundFrost.mesh.visible]).toEqual([true, true]);
    expect(view.pulses.running).toBe(1);
    expect(view.mist.alive).toBeGreaterThan(0);
    // The world's light is told, and told only when there is news.
    for (let i = 0; i < 120; i++) step();
    expect(colds.at(-1)).toBe(1);
    const told = colds.length;
    step();
    expect(colds.length).toBe(told);
  });

  it('does not go on icing over while the game is paused, and thaws once the freeze is over', () => {
    const { view, run, step, colds } = setup();
    view.equip(cast);
    run.boosts.freeze = 8;
    for (let i = 0; i < 10; i++) step();
    const { grown } = view.screenFrost.state;
    for (let i = 0; i < 200; i++) step(0);
    expect(view.screenFrost.state.grown).toBe(grown);
    run.boosts.freeze = 0;
    for (let i = 0; i < 120; i++) step();
    expect(view.screenFrost.mesh.visible).toBe(false);
    expect(colds.at(-1)).toBe(0);
  });

  it('starts the next run warm', () => {
    const { view, run, ctx, step, colds } = setup();
    view.equip(cast);
    run.boosts.freeze = 8;
    view.onEvents([{ type: 'lootCollected', kind: 'freeze', gun: null, amount: 8, x: 1, z: 1 }], ctx());
    for (let i = 0; i < 30; i++) step();
    view.onRunStart(new Run({ seed: 2, aimMode: 'auto', spawning: false, start: PLAYER_START }));
    expect([view.screenFrost.mesh.visible, view.groundFrost.mesh.visible, view.mist.alive, view.pulses.running]).toEqual([false, false, 0, 0]);
    expect(colds.at(-1)).toBe(0);
  });

  it('cracks the ice off the nearest zombies when the freeze ends, however large the crowd', () => {
    const chips = (zombies: number) => {
      const { view, run, ctx, step } = setup();
      for (let i = 0; i < zombies; i++) run.spawnEnemy('walker', 3 + (i % 15), Math.floor(i / 15));
      view.onEvents([{ type: 'boostEnded', kind: 'freeze' }], ctx());
      step(0);
      return view.solid.alive;
    };
    expect(chips(0)).toBe(0);
    const few = chips(4);
    expect(few).toBeGreaterThan(0);
    expect(chips(180)).toBeLessThanOrEqual((few / 4) * FX.freeze.breakBodies);
  });

  it('draws the magnet\u2019s ring in toward the survivor', () => {
    const { view, ctx } = setup();
    view.onEvents([{ type: 'lootCollected', kind: 'magnet', gun: null, amount: 9, x: 1, z: 1 }], ctx());
    expect(view.pulses.running).toBe(1);
  });

  it('keeps a powder keg chain within its pools, its shake within one burst\u2019s and its flash from strobing', () => {
    const { view, run, ctx, step, shakes } = setup();
    let flashes = 0;
    let peak = 0;
    let lit = 0;
    let [most, soot] = [0, 0];
    let trauma = 0;
    // Three seconds with a burst in every frame.
    for (let i = 0; i < 180; i++) {
      shakes.length = 0;
      view.onEvents([{ type: 'blast', x: run.player.x + (i % 7) - 3, z: run.player.z + (i % 5) - 2, radius: 2.2, source: 'powder', hits: 1 }], ctx());
      step();
      trauma = Math.max(0, trauma + shakes.reduce((a, b) => a + b, 0) - CAMERA.shakeDecay / 60);
      peak = Math.max(peak, trauma);
      const now = flashOf(view);
      if (now > lit) flashes++;
      lit = now;
      most = Math.max(most, view.glow.alive);
      soot = Math.max(soot, view.blood.mesh.count);
    }
    expect(peak).toBeLessThanOrEqual(FX.burstShake.powder + 1e-9);
    expect(peak).toBeGreaterThan(FX.burstShake.powder * 0.3);
    // The pool of glow holds a chain three times as dense.
    expect(most).toBeGreaterThan(20);
    expect(most).toBeLessThan(300);
    expect(view.mist.alive).toBeLessThanOrEqual(FX.mist);
    // No soot once it is a chain: the street keeps its other stains.
    expect(soot).toBeLessThan(8);
    expect(flashes).toBeLessThanOrEqual(Math.ceil(3 / FX.powder.flash.sec));
  });

  it('shows a lone powder burst: fire, a flash and soot, but less of each than an Exploder\u2019s', () => {
    const one = (source: 'powder' | 'rocket') => {
      const { view, ctx, step } = setup();
      view.onEvents([{ type: 'blast', x: 1, z: 1, radius: 2.2, source, hits: 1 }], ctx());
      step(0);
      return { glow: view.glow.alive, light: flashOf(view), soot: view.blood.mesh.count };
    };
    const [small, big] = [one('powder'), one('rocket')];
    expect(small.glow).toBeGreaterThan(8);
    expect(small.glow).toBeLessThan(big.glow / 2);
    expect(small.light).toBeGreaterThan(0);
    expect(small.light).toBeLessThan(big.light);
    expect(small.soot).toBe(1);
  });

  it('draws what a freeze brings once, unseen, when the models come and when the quality changes: no shader is left to compile at the pickup', () => {
    const { view, step } = setup();
    const drawn = () => [view.screenFrost.mesh, view.groundFrost.mesh, view.mist.mesh].map((m) => m.visible);
    step();
    expect(drawn()).toEqual([false, false, false]);
    view.equip(cast);
    for (let i = 0; i < 2; i++) {
      step(0);
      expect(drawn()).toEqual([true, true, true]);
      expect(view.screenFrost.state).toEqual({ grown: 0, melt: 1 });
      step();
      expect(drawn()).toEqual([false, false, false]);
      view.onQuality(QUALITY.medium);
    }
  });
});
