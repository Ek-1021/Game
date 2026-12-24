/**
 * XP orbs against the city (T3): they bounce off what they hit, never fly
 * into anything, and a pulled orb finds its way around to the survivor.
 */
import { describe, expect, it } from 'vitest';
import { ORBS } from '../../src/config/balance';
import { distanceTo, type Collider } from '../../src/sim/colliders';
import type { Orb } from '../../src/sim/entities';
import { updateOrbs } from '../../src/sim/pickup-sim';
import { Run } from '../../src/sim/run';
import { AT, BUILDING, chunksWith, place } from './prop-scene';
import type { BuildingSpec, PropPlacement } from '../../src/sim/city-layout';

const DT = 1 / 60;

function scene(props: PropPlacement[], buildings: BuildingSpec[] = []): Run {
  const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith(props, buildings) });
  run.player.x = AT.x + 30;
  run.player.z = AT.z + 30;
  return run;
}

function orbAt(run: Run, x: number, z: number, vx: number, vz: number, magnet: boolean): Orb {
  const orb: Orb = { id: run.nextOrbId++, x, z, prevX: x, prevZ: z, value: 1, vx, vz, magnet, vacuum: false, alive: true, age: 0 };
  run.orbs.push(orb);
  return orb;
}

function collidersOf(run: Run): readonly Collider[] {
  return run.map.chunk(0, 0).colliders;
}

/** Deepest the orb's circle reached into any collider (0 = never touched past its edge). */
function deepest(run: Run, orb: Orb): number {
  let worst = 0;
  for (const c of collidersOf(run)) worst = Math.max(worst, ORBS.radius - distanceTo(c, orb.x, orb.z));
  return worst;
}

describe('XP orbs and the city', () => {
  it('a popped orb that hits a wall bounces back, losing speed into the wall', () => {
    const run = scene([], [BUILDING]);
    const face = AT.x - BUILDING.w / 2 - 0.1;
    const orb = orbAt(run, face - ORBS.radius - 0.05, AT.z, 1.6, 0.3, false);
    let before = orb.vx;
    let bounced = false;
    for (let i = 0; i < 30 && !bounced; i++) {
      before = orb.vx;
      updateOrbs(run, DT);
      expect(deepest(run, orb)).toBeLessThan(1e-6);
      bounced = orb.vx < 0;
    }
    expect(bounced).toBe(true);
    // The normal part flips and keeps ORBS.bounce of the speed it had on this step; the part along the wall stays.
    expect(-orb.vx / (before * Math.exp(-ORBS.friction * DT))).toBeCloseTo(ORBS.bounce, 6);
    expect(orb.vz).toBeGreaterThan(0);
  });

  it('a fast orb does not slip through the thinnest pole', () => {
    // Traffic light, first kind: the thinnest round shape in the city.
    const run = scene([place('trafficLight', 0, 0)]);
    const pole = collidersOf(run)[0] as Collider;
    const orb = orbAt(run, pole.x - 1.2, pole.z + 0.01, ORBS.magnetMaxSpeed, 0, false);
    for (let i = 0; i < 40; i++) {
      updateOrbs(run, DT);
      expect(deepest(run, orb)).toBeLessThan(1e-6);
    }
    expect(orb.x).toBeLessThan(pole.x);
  });

  for (const [what, props, buildings, within] of [
    ['a car', [place('car', 90)], [], 3],
    ['a building', [], [BUILDING], 6],
  ] as const) {
    it(`an orb pulled toward the survivor behind ${what} never enters it and goes around`, () => {
      const run = scene([...props], [...buildings]);
      const half = buildings.length ? BUILDING.d / 2 + 0.1 : 1.1;
      run.player.x = AT.x + 0.2;
      run.player.z = AT.z + half + 1;
      const orb = orbAt(run, AT.x - 0.1, AT.z - half - 0.4, 0, 0, true);
      let t = 0;
      while (orb.alive && t < within) {
        run.flow.update(run.player.x, run.player.z, run.map);
        updateOrbs(run, DT);
        expect(deepest(run, orb)).toBeLessThan(1e-6);
        t += DT;
      }
      expect(orb.alive).toBe(false);
    });
  }
});
