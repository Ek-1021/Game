import { describe, expect, it } from 'vitest';
import { SIM, SPAWN } from '../../src/config/balance';
import { emptyInput } from '../../src/sim/input';
import { Run } from '../../src/sim/run';

describe('a view wider than usual', () => {
  it('grows the path field to where zombies come from, and shrinks it back', () => {
    const run = new Run({ seed: 4, aimMode: 'auto', spawning: false });
    run.step(1 / 60, emptyInput());
    run.setView({ minX: -19, maxX: 19, minZ: -47, maxZ: 30 });
    expect(run.flow.radiusCells).toBe(47 + 2 * SPAWN.margin);
    expect(run.flow.target).toEqual({ x: run.player.x, z: run.player.z });
    // It knows its way at once, out to its new edge.
    const spot = run.map.findWalkableNear(run.player.x, run.player.z - 48, 3)!;
    expect(run.flow.direction(spot.x, spot.z, { x: 0, z: 0 })).toBe(run.flow.reachable(spot.x, spot.z));
    run.setView({ ...SPAWN.defaultView });
    expect(run.flow.radiusCells).toBe(SIM.flowRadiusCells);
  });
});
