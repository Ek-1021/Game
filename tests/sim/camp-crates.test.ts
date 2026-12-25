/** The army camp's own crates (Eren): three stand there from the start, two hold a level-up and one a heal. */
import { describe, expect, it } from 'vitest';
import { CRATE, DEFAULT_CRATE_SETTINGS, RUN } from '../../src/config/balance';
import { CHUNK_SIZE } from '../../src/sim/city-layout';
import type { InputState } from '../../src/sim/input';
import { Run, type RunOptions } from '../../src/sim/run';
import { readRunSave } from '../../src/sim/run-save';
import { placesOf } from '../../src/sim/special-places';

const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };
const make = (opts: Partial<RunOptions> = {}) => new Run({ seed: 3, aimMode: 'manual', spawning: false, crates: true, ...opts });
const kinds = (run: Run) => run.campCrates.map((c) => c.loot).sort();

describe('the camp’s crates', () => {
  it('are two level-ups and a heal, whichever way the camp is turned, and can be walked up to', () => {
    const turns = new Set<number>();
    for (let seed = 1; turns.size < 4; seed++) {
      const { camp } = placesOf(seed);
      if (turns.has(camp.turn)) continue;
      turns.add(camp.turn);
      const run = make({ seed });
      expect(kinds(run)).toEqual(['heal', 'levelUp', 'levelUp']);
      for (const c of run.campCrates) {
        expect(run.map.chunk(Math.floor(c.x / CHUNK_SIZE), Math.floor(c.z / CHUNK_SIZE)).kind).toBe('camp');
        // Nothing of the camp's stands in it.
        expect(run.map.blockedAt(c.x, c.z, Math.hypot(CRATE.halfLength, CRATE.halfWidth)), `turn ${camp.turn}, ${c.loot}`).toBe(false);
        run.flow.update(c.x, c.z, run.map);
        expect(run.flow.reachable(run.player.x, run.player.z) || run.flow.reachable((camp.cx + 1) * CHUNK_SIZE, (camp.cz - 1) * CHUNK_SIZE + 1)).toBe(true);
      }
    }
  });

  it('give what they are said to, one each, and are gone', () => {
    const run = make();
    for (const crate of [...run.campCrates]) {
      run.damageCrate(crate, CRATE.campHp - 1, 0, 1);
      expect(crate.alive).toBe(true);
      run.damageCrate(crate, 1, 0, 1);
      expect(run.campCrates).not.toContain(crate);
      expect(run.loot.at(-1)!.kind).toBe(crate.loot);
    }
    expect(run.loot).toHaveLength(3);
    expect(run.campCrates).toHaveLength(0);
  });

  it('leave the dropped crates to their own clock', () => {
    const [left, broken] = [make(), make()];
    for (const c of [...broken.campCrates]) broken.damageCrate(c, c.hp, 0, 1);
    const dropsAt = (run: Run) => {
      while (!run.crate && run.time < CRATE.firstMaxSec + 1) {
        if (run.state === 'levelup') run.choose(0);
        run.step(RUN.fixedDt, IDLE);
      }
      return run.time;
    };
    expect(dropsAt(broken)).toBeCloseTo(dropsAt(left), 5);
    expect(left.campCrates).toHaveLength(3);
  });

  it('are not there without crates, nor of a kind the run leaves out', () => {
    expect(make({ crates: false }).campCrates).toHaveLength(0);
    expect(kinds(make({ challenge: 'bloodDebt' }))).toEqual(['levelUp', 'levelUp']);
    const rarity = { ...DEFAULT_CRATE_SETTINGS.rarity, levelUp: 'never' as const };
    expect(kinds(make({ crateSettings: { ...DEFAULT_CRATE_SETTINGS, rarity } }))).toEqual(['heal']);
    expect(make({ crateSettings: { ...DEFAULT_CRATE_SETTINGS, rate: 0 } }).campCrates).toHaveLength(0);
  });

  it('are kept with a saved run, broken ones too; a run saved before there were any has none', () => {
    const run = make();
    run.damageCrate(run.campCrates[0]!, CRATE.campHp, 0, 1);
    run.damageCrate(run.campCrates[0]!, 50, 0, 1);
    const saved = JSON.parse(JSON.stringify(run.save()));
    const again = Run.load(readRunSave(saved)!, { aimMode: 'manual' });
    expect(again.campCrates.map(({ x, z, hp, loot }) => ({ x, z, hp, loot }))).toEqual(run.campCrates.map(({ x, z, hp, loot }) => ({ x, z, hp, loot })));
    delete saved.campCrates;
    expect(Run.load(readRunSave(saved)!, { aimMode: 'manual' }).campCrates).toHaveLength(0);
  });
});
