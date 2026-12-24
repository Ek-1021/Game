import type { SaveSource, SlotInfo } from '../../src/app/save-system';
import type { RunInfo } from '../../src/save/run-store';
import { SLOTS, type SlotId } from '../../src/save/slots';
import { noTotals } from '../../src/save/stats';

export const RUN_INFO: RunInfo = {
  time: 452,
  kills: 80,
  level: 9,
  character: 'soldier',
  weapon: 'shotgun',
  difficulty: 'hard',
  timeOfDay: 'night',
  challenge: null,
};

/** Three saves in memory that write down what they are told. */
export function fakeSaves() {
  const told: string[] = [];
  const infos = SLOTS.map((slot): SlotInfo => ({ slot, empty: true, totals: noTotals(), achievements: 0, run: null }));
  const s = {
    slot: 1 as SlotId,
    told,
    infos,
    get now(): SlotInfo {
      return infos[s.slot - 1]!;
    },
    slots: () => infos,
    select(slot: SlotId) {
      told.push(`select ${slot}`);
      s.slot = slot;
    },
    erase(slot: SlotId) {
      told.push(`erase ${slot}`);
      Object.assign(infos[slot - 1]!, { empty: true, totals: noTotals(), achievements: 0, run: null });
    },
    unfinished: () => s.now.run,
    resume: () => (told.push('resume'), s.now.run !== null),
    totals: () => s.now.totals,
    resetTotals() {
      told.push('reset');
      s.now.totals = noTotals();
    },
  };
  return s satisfies SaveSource;
}
