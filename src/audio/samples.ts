/**
 * The recorded sounds: which file is which sound, and loading them. Until a
 * file has arrived (or if it never does) the synthesised recipe of the same
 * name plays, so nothing waits for this. Sources and licences:
 * samples/CREDITS.md. The files are cut by scripts/sounds/build_sounds.py and
 * build_music.py.
 */
import { persist, Reconnections } from '../core/persist';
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

interface LoopFile {
  file: string;
  /** Length of the part that repeats (s), as cut by the script. */
  sec: number;
  /** Length of an opening heard once, before that part (s). */
  intro?: number;
}

/** `samples/<file>.mp3` of each loop, in the order they are fetched after the short sounds. */
export const LOOP_FILES: Readonly<Partial<Record<LoopName, LoopFile>>> = {
  wind: { file: 'wind-loop', sec: 24 },
  fire: { file: 'fire-loop', sec: 9.2 },
  flame: { file: 'flame-loop', sec: 5 },
  // Ten bars of eight beats at 76 a minute; an opening, then 72 beats at 104.
  musicMenu: { file: 'music-menu', sec: 63.158 },
  musicBoss: { file: 'music-boss', sec: 41.538, intro: 9.306 },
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

export interface LoadOptions {
  files?: Readonly<Record<string, string>>;
  /** Tells of a reconnection with an `online` event (the window). */
  net?: EventTarget;
  warn?: (...args: unknown[]) => void;
}

/**
 * Fetches every recording and hands each to `bank` as it comes. Until then its
 * sound keeps its recipe, or the takes that did come. A file that fails is
 * asked for again (RETRY_SEC); one that came is never downloaded twice.
 * Resolves once every file is in.
 */
export async function loadSamples(
  bank: SampleBank,
  get: (url: string) => Promise<ArrayBuffer>,
  { files = FILES, net = window, warn = console.warn }: LoadOptions = {},
): Promise<void> {
  const link = new Reconnections(net);
  const read = (file: string, url: string): Promise<AudioBuffer> => {
    let bytes: ArrayBuffer | null = null;
    return persist(
      async () => {
        bytes ??= await get(url);
        // Decoding empties what it is given, so it gets a copy: a second try needs no second download.
        return bank.decode(bytes.slice(0));
      },
      link,
      (reason) => warn(`A recording did not load (${file}):`, reason),
    );
  };
  const urls = new Map(Object.entries(files).map(([path, url]) => [nameOf(path), url]));
  const jobs: Promise<void>[] = [];
  for (const [prefix, name] of Object.entries(TAKES)) {
    const takes: AudioBuffer[] = [];
    for (const [file, url] of urls) {
      if (file.replace(/-\d+$/, '') !== prefix) continue;
      jobs.push(
        read(file, url).then((buffer) => {
          // At the end, whichever it is: the engine remembers the last one played by its place.
          takes.push(buffer);
          bank.setSamples(name, [...takes]);
        }),
      );
    }
  }
  for (const [name, { file, sec, intro = 0 }] of Object.entries(LOOP_FILES)) {
    const url = urls.get(file);
    if (!url) continue;
    const start = LOOP_PAD + intro;
    jobs.push(read(file, url).then((buffer) => bank.setLoop(name as LoopName, { buffer, start, end: start + sec, from: LOOP_PAD })));
  }
  await Promise.all(jobs);
  link.close();
}

export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url, { priority: 'low' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  // The sign-in page of a public Wi-Fi answers in place of the file.
  if (r.headers.get('content-type')?.startsWith('text/')) throw new Error(`${url}: not a recording`);
  return r.arrayBuffer();
}
