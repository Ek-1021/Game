/**
 * The 0.8v zombies on screen: the Runner, the Tank and the Exploder as
 * models, as poses (checked where their limbs land in the world, not by
 * angle), and in the game view.
 */
import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { ENEMIES, RUN, TANK, TANK_SLAM } from '../../src/config/balance';
import { attackStage, exploderFuse } from '../../src/render/enemy-anim';
import { GameView } from '../../src/render/game-view';
import { QUALITY } from '../../src/render/quality';
import { frameOf } from '../../src/render/rig/gait';
import { createPose } from '../../src/render/rig/rig';
import { EX } from '../../src/render/rig/skeletons';
import { poseExploder, poseRunner, poseTank, TANK_SLAM_POSE } from '../../src/render/rig/zombie-poses';
import type { SkinModel } from '../../src/render/skin/skin-model';
import { Run } from '../../src/sim/run';
import { PLAYER_START } from '../../src/sim/city-layout';
import { castFromDisk, posedBounds as bounds, skinModel } from './support/cast';

const cast = castFromDisk();

describe('the models', () => {
  it('give the Tank its bulk: broader than the Runner at the shoulders, and drawn 1.4 times over', () => {
    const width = (m: SkinModel) => {
      const b = bounds(m, createPose(m.rig), 'torso');
      return b.max.x - b.min.x;
    };
    expect(width(skinModel('tank'))).toBeGreaterThan(1.5 * width(skinModel('runner')));
    expect(ENEMIES.tank.scale).toBe(1.4);
  });

  it('give the Exploder a belly of its own, out in front of it', () => {
    const m = skinModel('exploder');
    const belly = bounds(m, createPose(m.rig), 'belly');
    expect(belly.max.z).toBeGreaterThan(bounds(m, createPose(m.rig), 'torso').max.z);
    expect(belly.max.x - belly.min.x).toBeGreaterThan(0.28);
  });
});

describe('the Runner runs on all four limbs', () => {
  const rig = skinModel('runner');
  const pose = createPose(rig.rig);
  const frame = frameOf(rig.rig);
  const base = { moving: 1, attack: 'none' as const, attackT: 0, dying: 0, seed: 0.3 };

  it('keeps its body low and level, the head up front', () => {
    poseRunner(pose, 0, { ...base, phase: 0.2 }, frame);
    const body = bounds(rig, pose);
    expect(body.max.y).toBeLessThan(1.15);
    const head = bounds(rig, pose, 'head');
    const pelvis = bounds(rig, pose, 'pelvis');
    expect(head.min.z).toBeGreaterThan(pelvis.max.z + 0.3);
  });

  it('puts a front paw and a hind foot on the ground through the gallop, never into it', () => {
    let frontDown = 0;
    let hindDown = 0;
    for (let i = 0; i < 32; i++) {
      poseRunner(pose, 0, { ...base, phase: i / 32 }, frame);
      const lows = ['handR', 'handL', 'footR', 'footL'].map((n) => bounds(rig, pose, n).min.y);
      for (const y of lows) expect(y).toBeGreaterThan(-0.09);
      if (Math.min(lows[0]!, lows[1]!) < 0.05) frontDown++;
      if (Math.min(lows[2]!, lows[3]!) < 0.05) hindDown++;
    }
    // each pair is on the ground for part of the cycle and off it for the rest
    expect(frontDown).toBeGreaterThan(4);
    expect(frontDown).toBeLessThan(28);
    expect(hindDown).toBeGreaterThan(4);
    expect(hindDown).toBeLessThan(28);
  });

  it('crouches on all four paws standing still', () => {
    poseRunner(pose, 3, { ...base, moving: 0, phase: 0 }, frame);
    for (const n of ['handR', 'handL', 'footR', 'footL']) expect(bounds(rig, pose, n).min.y).toBeLessThan(0.08);
  });

  it('rears up and rakes with its claws when it springs, then lands back on all fours', () => {
    poseRunner(pose, 0, { ...base, phase: 0, attack: 'strike', attackT: 0.2 }, frame);
    const reared = bounds(rig, pose, 'head').max.y;
    poseRunner(pose, 0, { ...base, phase: 0, attack: 'strike', attackT: 1 }, frame);
    const landed = bounds(rig, pose, 'head').max.y;
    poseRunner(pose, 0, { ...base, phase: 0 }, frame);
    expect(reared).toBeGreaterThan(landed + 0.2);
    expect(landed).toBeCloseTo(bounds(rig, pose, 'head').max.y, 2);
  });
});

describe('the Tank slams the ground where the simulation centres the blast', () => {
  const rig = skinModel('tank');
  const pose = createPose(rig.rig);
  const frame = frameOf(rig.rig);
  const base = { phase: 0, moving: 0, dying: 0, seed: 0.4 };

  it('raises both fists above its head in the wind-up', () => {
    poseTank(pose, 0, { ...base, attack: 'windup', attackT: 1 }, frame);
    const head = bounds(rig, pose, 'head');
    for (const n of ['handR', 'handL']) expect(bounds(rig, pose, n).max.y).toBeGreaterThan(head.max.y + 0.1);
  });

  it('brings the fists down onto the ground in front, at TANK_SLAM.forward once scaled', () => {
    expect(TANK_SLAM_POSE.reach * TANK.scale).toBeCloseTo(TANK_SLAM.forward, 6);
    poseTank(pose, 0, { ...base, attack: 'strike', attackT: 0.3 }, frame);
    for (const n of ['handR', 'handL']) {
      const fist = bounds(rig, pose, n);
      expect(fist.min.y).toBeLessThan(0.03);
      expect(fist.min.y).toBeGreaterThan(-0.06);
      expect((fist.min.z + fist.max.z) / 2).toBeGreaterThan(TANK_SLAM_POSE.reach - 0.15);
      expect((fist.min.z + fist.max.z) / 2).toBeLessThan(TANK_SLAM_POSE.reach + 0.15);
    }
    // the knees give with the feet still on the ground
    for (const n of ['footR', 'footL']) expect(bounds(rig, pose, n).min.y).toBeGreaterThan(-0.06);
  });

  it('goes from wind-up to slam without a jump, and stands back up after it', () => {
    const a = createPose(rig.rig);
    const b = createPose(rig.rig);
    poseTank(a, 0, { ...base, attack: 'windup', attackT: 1 }, frame);
    poseTank(b, 0, { ...base, attack: 'strike', attackT: 0 }, frame);
    for (let i = 0; i < a.length; i++) expect(b[i]).toBeCloseTo(a[i]!, 1);
    poseTank(a, 0, { ...base, attack: 'strike', attackT: 1 }, frame);
    poseTank(b, 0, { ...base, attack: 'none', attackT: 0 }, frame);
    for (let i = 0; i < a.length; i++) expect(b[i]).toBeCloseTo(a[i]!, 5);
  });
});

describe('the Exploder', () => {
  it('pulses its belly faster and harder as the survivor nears', () => {
    const { rig } = skinModel('exploder');
    const pose = createPose(rig);
    const frame = frameOf(rig);
    const peak = (fuse: number) => {
      let max = 0;
      for (let t = 0; t < 2; t += 0.01) {
        poseExploder(pose, t, { phase: 0, moving: 0, fuse, dying: 0, seed: 0 }, frame);
        max = Math.max(max, pose[EX.belly * 4 + 3]!);
      }
      return max;
    };
    const beats = (fuse: number) => {
      let n = 0;
      let prev = 0;
      for (let t = 0; t < 2; t += 0.005) {
        poseExploder(pose, t, { phase: 0, moving: 0, fuse, dying: 0, seed: 0 }, frame);
        const s = pose[EX.belly * 4 + 3]!;
        if (s > prev + 0.02) n++;
        prev = s;
      }
      return n;
    };
    expect(peak(1)).toBeGreaterThan(peak(0) + 0.04);
    expect(beats(1)).toBeGreaterThan(beats(0) * 2);
  });

  it('counts its fuse from the survivor’s distance: 0 far away, 1 at its trigger', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, start: PLAYER_START });
    const e = run.spawnEnemy('exploder', 20, 20);
    expect(exploderFuse(e, 20 + ENEMIES.exploder.attackRange, 20, 6)).toBeCloseTo(1, 9);
    expect(exploderFuse(e, 20 + ENEMIES.exploder.attackRange + 3, 20, 6)).toBeCloseTo(0.5, 6);
    expect(exploderFuse(e, 40, 20, 6)).toBe(0);
  });
});

describe('the game view', () => {
  const equipped = () => {
    const v = new GameView(new Scene(), QUALITY.high);
    v.equip(cast);
    return v;
  };
  const ctx = (run: Run): FrameContext => ({ run, alpha: 1, dt: RUN.fixedDt, time: 0, screen: 'playing', quality: QUALITY.high }) as unknown as FrameContext;

  it('draws each new zombie in its own crowd, and nothing of an Exploder that burst', () => {
    const view = equipped();
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    run.spawnEnemy('runner', 8, 0);
    run.spawnEnemy('runner', -8, 0);
    run.spawnEnemy('tank', 0, 9);
    run.spawnEnemy('exploder', 0, -9);
    const gone = run.spawnEnemy('exploder', 9, 9);
    run.damageEnemy(gone, 1000, 1, 0);
    view.frame(ctx(run));
    expect(view.actors!.runners.crowd.count).toBe(2);
    expect(view.actors!.tanks.crowd.count).toBe(1);
    expect(view.actors!.exploders.crowd.count).toBe(1);
    expect(view.actors!.walkerA.crowd.count + view.actors!.walkerB.crowd.count).toBe(0);
    // one blob per body drawn, plus the survivor
    expect(view.blobs.mesh.count).toBe(5);
  });

  it('lets the Tank cast a real shadow wherever shadows are on, like the Giant', () => {
    const view = equipped();
    view.onQuality(QUALITY.medium);
    expect(view.actors!.tanks.crowd.mesh.castShadow).toBe(QUALITY.medium.shadows);
    expect(view.actors!.runners.crowd.mesh.castShadow).toBe(false);
  });

  it('times the Tank’s slam on its own recovery', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, start: PLAYER_START });
    const e = run.spawnEnemy('tank', 25, 25);
    e.state = 'recover';
    e.stateTime = 0.35;
    expect(attackStage(e)).toEqual({ attack: 'strike', attackT: 0.5 });
  });
});
