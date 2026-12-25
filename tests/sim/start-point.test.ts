/** Where runs begin (Eren: "hep aynı yerde doğmasın"). */
import { describe, expect, it } from 'vitest';
import { MAP, START } from '../../src/config/balance';
import { CHUNK_SIZE } from '../../src/sim/city-layout';
import { Run } from '../../src/sim/run';
import { placesOf } from '../../src/sim/special-places';
import { blocksFromCamp, startBlocks } from '../../src/sim/start-point';

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 3);
const begin = (seed: number) => new Run({ seed, aimMode: 'auto', spawning: false });

describe('where a run begins', () => {
  it('is another part of the city from run to run, and the same for the same seed', () => {
    const blocks = new Set<string>();
    for (const seed of SEEDS) {
      const { player } = begin(seed);
      blocks.add(`${Math.floor(player.x / CHUNK_SIZE)},${Math.floor(player.z / CHUNK_SIZE)}`);
    }
    expect(blocks.size).toBeGreaterThan(20);
    expect(begin(5).player).toMatchObject({ x: begin(5).player.x, z: begin(5).player.z });
  });

  it('is on open ground, off the city’s edge and a walk from the camp', () => {
    for (const seed of SEEDS) {
      const run = begin(seed);
      const { x, z } = run.player;
      const [cx, cz] = [Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
      expect(Math.max(Math.abs(cx), Math.abs(cz))).toBeLessThan(MAP.chunkRadius);
      expect(blocksFromCamp(placesOf(seed).camp, cx, cz)).toBeGreaterThanOrEqual(START.fromCamp);
      expect(run.map.blockedAt(x, z, START.room)).toBe(false);
    }
  });

  it('has many blocks to pick from, wherever the camp lies', () => {
    for (const seed of SEEDS) expect(startBlocks(seed).length).toBeGreaterThan(20);
  });

  it('counts the blocks between a block and the camp', () => {
    const camp = { cx: 1, cz: 1, turn: 0 as const };
    expect(blocksFromCamp(camp, 2, 2)).toBe(0);
    expect(blocksFromCamp(camp, 0, 1)).toBe(1);
    expect(blocksFromCamp(camp, 3, 2)).toBe(1);
    expect(blocksFromCamp(camp, 4, -2)).toBe(3);
  });
});
