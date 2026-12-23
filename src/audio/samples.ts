/**
 * The recorded sounds: which file is which sound, and loading them. Until a
 * file has arrived (or if it never does) the synthesised recipe of the same
 * name plays, so nothing waits for this. Sources and licences:
 * samples/CREDITS.md. The files are cut by scripts/sounds/build_sounds.py.
 */
import type { LoopName, LoopSource, SfxName } from './sfx';

/** Built files by path; the build gives each a hashed name and keeps it for offline play. */
const FILES = import.meta.glob<string>('./samples/*.mp3', { eager: true, query: '?url', import: 'default' });

/** `samples/<prefix>-<n>.mp3` are the takes of one sound. */
export const TAKES: Readonly<Record<string, SfxName>> = {
  moan: 'moan',
  death: 'death',
  runner: 'runnerShriek',
  tank: 'tankGrowl',
  roar: 'bossRoar',
  heartbeat: 'heartbeat',
};

/** `samples/<file>.mp3` of each loop and the length of the part that repeats (s), as cut by the script. */
export const LOOP_FILES: Readonly<Partial<Record<LoopName, { file: string; sec: number }>>> = {
  wind: { file: 'wind-loop', sec: 24 },
  fire: { file: 'fire-loop', sec: 9.2 },
  flame: { file: 'flame-loop', sec: 5 },
};

/** Each loop file holds this much more of the loop on both sides (s), so MP3 padding is never heard. */
export const LOOP_PAD = 0.15;

/** The parts of the AudioEngine that take recordings. */
export interface SampleBank {
  decode(bytes: ArrayBuffer): Promise<AudioBuffer>;
  setSamples(name: SfxName, buffers: readonly AudioBuffer[]): void;
  setLoop(name: LoopName, source: LoopSource): void;
}

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.mp3$/, '');

/** Fetches every recording and hands it to `bank`. A sound whose files fail keeps its recipe. */
export async function loadSamples(
  bank: SampleBank,
  get: (url: string) => Promise<ArrayBuffer>,
  files: Readonly<Record<string, string>> = FILES,
  warn: (...args: unknown[]) => void = console.warn,
): Promise<void> {
  const urls = new Map(Object.entries(files).map(([path, url]) => [nameOf(path), url]));
  const read = async (file: string): Promise<AudioBuffer> => {
    const url = urls.get(file);
    if (!url) throw new Error(`no such recording: ${file}`);
    return bank.decode(await get(url));
  };
  const jobs: Promise<void>[] = [];
  for (const [prefix, name] of Object.entries(TAKES)) {
    const takes = [...urls.keys()].filter((f) => f.replace(/-\d+$/, '') === prefix).sort();
    jobs.push(Promise.all(takes.map(read)).then((buffers) => bank.setSamples(name, buffers)));
  }
  for (const [name, { file, sec }] of Object.entries(LOOP_FILES)) {
    jobs.push(read(file).then((buffer) => bank.setLoop(name as LoopName, { buffer, start: LOOP_PAD, end: LOOP_PAD + sec })));
  }
  for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') warn('A recording did not load:', r.reason);
}

export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url, { priority: 'low' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.arrayBuffer();
}
