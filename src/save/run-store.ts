/**
 * The run each save left unfinished: the run itself, what its watchers have to
 * remember, and a few lines about it for the menus.
 */
import type { TrackerSave } from '../achievements/tracker';
import type { ChallengeId, CharacterId, DifficultyId, TimeOfDay, WeaponId } from '../config/balance';
import type { Run } from '../sim/run';
import { readRunSave, type RunSave } from '../sim/run-save';
import type { RunLogSave } from './run-log';
import type { SlotFile, SlotId } from './slots';

export const RUN_KEY = 'son-nobet.run.v1';

/** An unfinished run as the menus tell of it. */
export interface RunInfo {
  time: number;
  kills: number;
  level: number;
  character: CharacterId;
  weapon: WeaponId;
  difficulty: DifficultyId;
  timeOfDay: TimeOfDay;
  challenge: ChallengeId | null;
}

export interface SavedRun {
  run: RunSave;
  log: RunLogSave;
  tracker: TrackerSave;
}

export function infoOf(s: RunSave): RunInfo {
  const { character, difficulty, timeOfDay, challenge } = s;
  const { weapon, xp } = s.player;
  return { time: s.now.time, kills: s.now.kills, level: xp.level, character, weapon, difficulty, timeOfDay, challenge };
}

export class RunStore {
  constructor(private readonly file: SlotFile) {}

  /** The unfinished run, ready to be played on; null for none, or one this version cannot read. */
  read(slot: SlotId): SavedRun | null {
    const raw = this.file.read(slot) as Partial<SavedRun> | null;
    const run = readRunSave(raw?.run);
    return run && raw?.log && raw.tracker ? { run, log: raw.log, tracker: raw.tracker } : null;
  }

  /** Writes the run down as it stands; a run that is over leaves nothing behind. */
  write(slot: SlotId, run: Run, log: RunLogSave, tracker: TrackerSave): void {
    const save = run.save();
    if (save) this.file.write(slot, { run: save, log, tracker } satisfies SavedRun);
    else this.erase(slot);
  }

  erase(slot: SlotId): void {
    this.file.erase(slot);
  }
}
