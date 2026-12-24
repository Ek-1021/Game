/**
 * The three saves. Each one is a player of its own on this device: their
 * achievements, their statistics and the run they left unfinished. The settings
 * (language, sound, camera…) belong to the device and are shared.
 *
 * The first save uses the very keys the game had before there were three, so
 * whoever played before finds everything they had in it.
 */
import type { KeyValueStorage } from '../settings/settings';

export const SLOTS = [1, 2, 3] as const;
export type SlotId = (typeof SLOTS)[number];

/** Real seconds of play between two saves of the run. */
export const AUTOSAVE_SEC = 30;

export const SLOT_KEY = 'son-nobet.slot.v1';

/** Where a save keeps what `key` names. */
export const slotKey = (key: string, slot: SlotId): string => (slot === 1 ? key : `${key}.${slot}`);

/** The save last played on this device. */
export function readSlot(storage: KeyValueStorage | null): SlotId {
  try {
    const saved = storage?.getItem(SLOT_KEY);
    return SLOTS.find((s) => String(s) === saved) ?? 1;
  } catch {
    return 1;
  }
}

export function writeSlot(storage: KeyValueStorage | null, slot: SlotId): void {
  try {
    storage?.setItem(SLOT_KEY, String(slot));
  } catch {
    // Storage full or denied: the choice holds until the page closes.
  }
}

/**
 * One JSON file in local storage for each save. Where the storage fails
 * (private browsing, a full disk) the copies in memory serve for as long as the
 * page is open.
 */
export class SlotFile {
  private readonly memory = new Map<SlotId, unknown>();
  /** False once a write failed: from then on the copy in memory is the only good one. */
  private writable: boolean;

  constructor(
    private readonly storage: KeyValueStorage | null,
    private readonly key: string,
  ) {
    this.writable = storage !== null;
  }

  /** What was written last, as JSON gave it; null for nothing or for something that is not JSON. */
  read(slot: SlotId): unknown {
    if (!this.writable) return this.memory.get(slot) ?? null;
    try {
      const text = this.storage?.getItem(slotKey(this.key, slot));
      return text ? (JSON.parse(text) as unknown) : null;
    } catch {
      return null;
    }
  }

  write(slot: SlotId, value: unknown): void {
    const text = JSON.stringify(value);
    if (this.writable) {
      try {
        this.storage?.setItem(slotKey(this.key, slot), text);
        return;
      } catch {
        // Every save's file from now on is the one in memory; what the storage still holds comes along.
        for (const s of SLOTS) this.memory.set(s, this.read(s));
        this.writable = false;
      }
    }
    // Parsed again, so later changes to `value` do not reach the copy.
    this.memory.set(slot, JSON.parse(text) as unknown);
  }

  erase(slot: SlotId): void {
    this.memory.delete(slot);
    try {
      this.storage?.removeItem(slotKey(this.key, slot));
    } catch {
      // Nothing could be written there either.
    }
  }
}
