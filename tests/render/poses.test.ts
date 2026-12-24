import { describe, expect, it } from 'vitest';
import { frameOf } from '../../src/render/rig/gait';
import { poseSpitter, poseWalker } from '../../src/render/rig/zombie-poses';
import { SP, SPITTER_PARTS, WALKER_PARTS, WK } from '../../src/render/rig/skeletons';
import { skinModel } from './support/cast';

const walkerFrame = frameOf(skinModel('walkerA').rig);
const spitterFrame = frameOf(skinModel('spitter').rig);
const walkerPose = () => new Float32Array(WALKER_PARTS.length * 4 + 3);
const spitterPose = () => new Float32Array(SPITTER_PARTS.length * 4 + 3);
const rx = (pose: Float32Array, i: number) => pose[i * 4]!;

describe('poseWalker attack', () => {
  const base = { phase: 0, moving: 0, dying: 0, seed: 0.3 };

  it('goes from the end of the wind-up into the strike without a jump', () => {
    const end = walkerPose();
    const start = walkerPose();
    poseWalker(end, 0, { ...base, attack: 'windup', attackT: 1 }, walkerFrame);
    poseWalker(start, 0, { ...base, attack: 'strike', attackT: 0 }, walkerFrame);
    for (const i of [WK.upperArmR, WK.upperArmL, WK.forearmR, WK.torso]) expect(rx(start, i)).toBeCloseTo(rx(end, i), 5);
  });

  it('raises the arms overhead during the wind-up and settles back after the strike', () => {
    const idle = walkerPose();
    const up = walkerPose();
    const done = walkerPose();
    poseWalker(idle, 0, { ...base, attack: 'none', attackT: 0 }, walkerFrame);
    poseWalker(up, 0, { ...base, attack: 'windup', attackT: 1 }, walkerFrame);
    poseWalker(done, 0, { ...base, attack: 'strike', attackT: 1 }, walkerFrame);
    expect(rx(up, WK.upperArmR)).toBeLessThan(-2.3); // overhead
    expect(rx(done, WK.upperArmR)).toBeCloseTo(rx(idle, WK.upperArmR), 5);
  });
});

describe('poseSpitter attack', () => {
  const base = { phase: 0, moving: 0, dying: 0, seed: 0.7 };

  it('goes from the end of the charge into the spit without a jump', () => {
    const end = spitterPose();
    const start = spitterPose();
    poseSpitter(end, 0, { ...base, attack: 'charge', attackT: 1 }, spitterFrame);
    poseSpitter(start, 0, { ...base, attack: 'spit', attackT: 0 }, spitterFrame);
    for (const i of [SP.head, SP.jaw, SP.torso, SP.upperArmR, SP.upperArmL]) expect(rx(start, i)).toBeCloseTo(rx(end, i), 5);
    expect(start[SP.sac * 4 + 3]!).toBeCloseTo(end[SP.sac * 4 + 3]!, 5);
    expect(start[SP.upperArmR * 4 + 2]!).toBeCloseTo(end[SP.upperArmR * 4 + 2]!, 5);
  });

  it('swells the sac while charging', () => {
    const idle = spitterPose();
    const full = spitterPose();
    poseSpitter(idle, 0, { ...base, attack: 'none', attackT: 0 }, spitterFrame);
    poseSpitter(full, 0, { ...base, attack: 'charge', attackT: 1 }, spitterFrame);
    expect(full[SP.sac * 4 + 3]!).toBeGreaterThan(idle[SP.sac * 4 + 3]! * 1.12);
  });
});
