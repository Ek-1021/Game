/**
 * The 0.8v zombies on screen: the Runner, the Tank and the Exploder as
 * models, as poses (checked where their limbs land in the world, not by
 * angle), and in the game view.
 */
import { Box3, Matrix4, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { ENEMIES, RUN, TANK, TANK_SLAM } from '../../src/config/balance';
import { triCount } from '../../src/render/art/geo';
import { buildExploderRig } from '../../src/render/art/models/exploder';
import { buildRunnerRig } from '../../src/render/art/models/runner';
import { buildTankRig } from '../../src/render/art/models/tank';
import { attackStage, exploderFuse } from '../../src/render/enemy-anim';
import { GameView } from '../../src/render/game-view';
import { QUALITY } from '../../src/render/quality';
import { poseExploder, poseRunner, poseTank, TANK_SLAM_POSE } from '../../src/render/rig/poses';
import { composeRig, createPose, type Pose, type RigDef } from '../../src/render/rig/rig';
import { EX, EXPLODER_PARTS, RUNNER_PARTS, TANK_PARTS } from '../../src/render/rig/skeletons';
import { Run } from '../../src/sim/run';

/** World bounds of one part (or the whole body) in a pose. */
function bounds(rig: RigDef, pose: Pose, only?: string): Box3 {
  const mats = rig.parts.map(() => new Matrix4());
  composeRig(rig, new Matrix4(), pose, mats);
  const box = new Box3();
  const v = new Vector3();
  rig.parts.forEach((p, i) => {
    if (only && p.name !== only) return;
    const pos = p.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) box.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(mats[i]!));
  });
  return box;
}

const tris = (rig: RigDef) => rig.parts.reduce((n, p) => n + triCount(p.geometry), 0);
const glowing = (rig: RigDef) =>
  rig.parts.filter((p) => (p.geometry.getAttribute('glow').array as Float32Array).some((g) => g > 0)).map((p) => p.name);

describe('the models', () => {
  const runner = buildRunnerRig();
  const tank = buildTankRig();
  const exploder = buildExploderRig();

  it('hang on their skeletons and stand on the ground in the rest pose', () => {
    expect(runner.parts.map((p) => p.name)).toEqual([...RUNNER_PARTS]);
    expect(tank.parts.map((p) => p.name)).toEqual([...TANK_PARTS]);
    expect(exploder.parts.map((p) => p.name)).toEqual([...EXPLODER_PARTS]);
    for (const rig of [runner, tank, exploder]) {
      const b = bounds(rig, createPose(rig));
      expect(b.min.y).toBeGreaterThan(-0.01);
      expect(b.min.y).toBeLessThan(0.02);
    }
  });

  it('are cheap enough for a crowd (the Tank, two at most, may cost more)', () => {
    expect(tris(runner)).toBeLessThan(1100);
    expect(tris(exploder)).toBeLessThan(1500);
    expect(tris(tank)).toBeLessThan(1600);
  });

  it('give the Tank its bulk: broader than the Runner at the shoulders, and drawn 1.4 times over', () => {
    const tb = bounds(tank, createPose(tank));
    const rb = bounds(runner, createPose(runner));
    expect(tb.max.x - tb.min.x).toBeGreaterThan(1.6 * (rb.max.x - rb.min.x));
    expect(ENEMIES.tank.scale).toBe(1.4);
  });

  it('light the eyes, and on the Exploder its boils', () => {
    expect(glowing(runner)).toEqual(['head']);
    expect(glowing(tank)).toEqual(['head']);
    expect(glowing(exploder)).toEqual(expect.arrayContaining(['head', 'belly']));
    const belly = exploder.parts[EX.belly]!.geometry.getAttribute('glow').array as Float32Array;
    expect(belly.filter((g) => g > 0.5).length / belly.length).toBeGreaterThan(0.25);
  });
});

describe('the Runner runs on all four limbs', () => {
  const rig = buildRunnerRig();
  const pose = createPose(rig);
  const base = { moving: 1, attack: 'none' as const, attackT: 0, dying: 0, seed: 0.3 };

  it('keeps its body low and level, the head up front', () => {
    poseRunner(pose, 0, { ...base, phase: 0.2 });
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
      poseRunner(pose, 0, { ...base, phase: i / 32 });
      const lows = ['forearmR', 'forearmL', 'shinR', 'shinL'].map((n) => bounds(rig, pose, n).min.y);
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
    poseRunner(pose, 3, { ...base, moving: 0, phase: 0 });
    for (const n of ['forearmR', 'forearmL', 'shinR', 'shinL']) expect(bounds(rig, pose, n).min.y).toBeLessThan(0.08);
  });

  it('rears up and rakes with its claws when it springs, then lands back on all fours', () => {
    poseRunner(pose, 0, { ...base, phase: 0, attack: 'strike', attackT: 0.2 });
    const reared = bounds(rig, pose, 'head').max.y;
    poseRunner(pose, 0, { ...base, phase: 0, attack: 'strike', attackT: 1 });
    const landed = bounds(rig, pose, 'head').max.y;
    poseRunner(pose, 0, { ...base, phase: 0 });
    expect(reared).toBeGreaterThan(landed + 0.2);
    expect(landed).toBeCloseTo(bounds(rig, pose, 'head').max.y, 2);
  });
});

describe('the Tank slams the ground where the simulation centres the blast', () => {
  const rig = buildTankRig();
  const pose = createPose(rig);
  const base = { phase: 0, moving: 0, dying: 0, seed: 0.4 };

  it('raises both fists above its head in the wind-up', () => {
    poseTank(pose, 0, { ...base, attack: 'windup', attackT: 1 });
    const head = bounds(rig, pose, 'head');
    for (const n of ['forearmR', 'forearmL']) expect(bounds(rig, pose, n).max.y).toBeGreaterThan(head.max.y + 0.1);
  });

  it('brings the fists down onto the ground in front, at TANK_SLAM.forward once scaled', () => {
    expect(TANK_SLAM_POSE.reach * TANK.scale).toBeCloseTo(TANK_SLAM.forward, 6);
    poseTank(pose, 0, { ...base, attack: 'strike', attackT: 0.3 });
    for (const n of ['forearmR', 'forearmL']) {
      const fist = bounds(rig, pose, n);
      expect(fist.min.y).toBeLessThan(0.03);
      expect(fist.min.y).toBeGreaterThan(-0.06);
      expect((fist.min.z + fist.max.z) / 2).toBeGreaterThan(TANK_SLAM_POSE.reach - 0.15);
      expect((fist.min.z + fist.max.z) / 2).toBeLessThan(TANK_SLAM_POSE.reach + 0.15);
    }
    // the knees give with the feet still on the ground
    for (const n of ['shinR', 'shinL']) expect(bounds(rig, pose, n).min.y).toBeGreaterThan(-0.06);
  });

  it('goes from wind-up to slam without a jump, and stands back up after it', () => {
    const a = createPose(rig);
    const b = createPose(rig);
    poseTank(a, 0, { ...base, attack: 'windup', attackT: 1 });
    poseTank(b, 0, { ...base, attack: 'strike', attackT: 0 });
    for (let i = 0; i < a.length; i++) expect(b[i]).toBeCloseTo(a[i]!, 1);
    poseTank(a, 0, { ...base, attack: 'strike', attackT: 1 });
    poseTank(b, 0, { ...base, attack: 'none', attackT: 0 });
    for (let i = 0; i < a.length; i++) expect(b[i]).toBeCloseTo(a[i]!, 5);
  });
});

describe('the Exploder', () => {
  it('pulses its belly faster and harder as the survivor nears', () => {
    const rig = buildExploderRig();
    const pose = createPose(rig);
    const peak = (fuse: number) => {
      let max = 0;
      for (let t = 0; t < 2; t += 0.01) {
        poseExploder(pose, t, { phase: 0, moving: 0, fuse, dying: 0, seed: 0 });
        max = Math.max(max, pose[EX.belly * 4 + 3]!);
      }
      return max;
    };
    const beats = (fuse: number) => {
      let n = 0;
      let prev = 0;
      for (let t = 0; t < 2; t += 0.005) {
        poseExploder(pose, t, { phase: 0, moving: 0, fuse, dying: 0, seed: 0 });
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
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false });
    const e = run.spawnEnemy('exploder', 20, 20);
    expect(exploderFuse(e, 20 + ENEMIES.exploder.attackRange, 20, 6)).toBeCloseTo(1, 9);
    expect(exploderFuse(e, 20 + ENEMIES.exploder.attackRange + 3, 20, 6)).toBeCloseTo(0.5, 6);
    expect(exploderFuse(e, 40, 20, 6)).toBe(0);
  });
});

describe('the game view', () => {
  const ctx = (run: Run): FrameContext => ({ run, alpha: 1, dt: RUN.fixedDt, time: 0, screen: 'playing', quality: QUALITY.high }) as unknown as FrameContext;

  it('draws each new zombie in its own crowd, and nothing of an Exploder that burst', () => {
    const view = new GameView(new Scene(), QUALITY.high);
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    run.spawnEnemy('runner', 8, 0);
    run.spawnEnemy('runner', -8, 0);
    run.spawnEnemy('tank', 0, 9);
    run.spawnEnemy('exploder', 0, -9);
    const gone = run.spawnEnemy('exploder', 9, 9);
    run.damageEnemy(gone, 1000, 1, 0);
    view.frame(ctx(run));
    expect(view.runners.count).toBe(2);
    expect(view.tanks.count).toBe(1);
    expect(view.exploders.count).toBe(1);
    expect(view.walkers.count).toBe(0);
    // one blob per body drawn, plus the survivor
    expect(view.blobs.mesh.count).toBe(5);
  });

  it('lets the Tank cast a real shadow wherever shadows are on, like the Giant', () => {
    const view = new GameView(new Scene(), QUALITY.high);
    view.onQuality(QUALITY.medium);
    expect(view.tanks.meshes.every((m) => m.castShadow === QUALITY.medium.shadows)).toBe(true);
    expect(view.runners.meshes.every((m) => !m.castShadow)).toBe(true);
  });

  it('times the Tank’s slam on its own recovery', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false });
    const e = run.spawnEnemy('tank', 25, 25);
    e.state = 'recover';
    e.stateTime = 0.35;
    expect(attackStage(e)).toEqual({ attack: 'strike', attackT: 0.5 });
  });
});
