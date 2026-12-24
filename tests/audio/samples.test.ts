import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOOP_FILES, loadSamples, TAKES } from '../../src/audio/samples';
import { RETRY_SEC } from '../../src/core/persist';
import type { LoopName, LoopSource, SfxName } from '../../src/audio/sfx';

const DIR = resolve(import.meta.dirname, '../../src/audio/samples');
const files = readdirSync(DIR).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4));

function bank() {
  const takes = new Map<SfxName, number>();
  const loops = new Map<LoopName, LoopSource>();
  return {
    takes,
    loops,
    decode: async (b: ArrayBuffer) => ({ duration: b.byteLength }) as AudioBuffer,
    setSamples: (n: SfxName, b: readonly AudioBuffer[]) => void takes.set(n, b.length),
    setLoop: (n: LoopName, s: LoopSource) => void loops.set(n, s),
  };
}

/** Loads every file by its bare name; `fails` says which requests fail. */
function flaky(fails: (url: string) => boolean) {
  const b = bank();
  const net = new EventTarget();
  const warned: unknown[] = [];
  const asked = new Map<string, number>();
  /** When the failing requests were made (ms). */
  const times: number[] = [];
  const get = async (url: string): Promise<ArrayBuffer> => {
    asked.set(url, (asked.get(url) ?? 0) + 1);
    if (fails(url)) {
      times.push(Date.now());
      throw new Error('offline');
    }
    return new ArrayBuffer(url === 'wind-loop' ? 7 : 8);
  };
  const load = () =>
    loadSamples(b, get, { files: Object.fromEntries(files.map((f) => [`./samples/${f}.mp3`, f])), net, warn: (...a) => void warned.push(a) });
  return { b, net, warned, asked, times, load };
}

describe('recordings', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('uses every file in the folder, and credits each', () => {
    const credits = readFileSync(resolve(DIR, 'CREDITS.md'), 'utf8');
    const loops = Object.values(LOOP_FILES).map((l) => l.file);
    for (const f of files) {
      expect(f.replace(/-\d+$/, '') in TAKES || loops.includes(f), f).toBe(true);
      expect(credits, f).toContain(f.replace(/-\d+$/, ''));
    }
    for (const f of loops) expect(files).toContain(f);
  });

  it('stays small enough for a phone (the sounds under 600 KB in all, the music under 2 MB)', () => {
    const bytes = (music: boolean) =>
      files.filter((f) => f.startsWith('music-') === music).reduce((n, f) => n + statSync(resolve(DIR, `${f}.mp3`)).size, 0);
    expect(bytes(false)).toBeLessThan(600 * 1024);
    expect(bytes(true)).toBeLessThan(2 * 1024 * 1024);
  });

  it('hands every sound its takes and every loop its repeating part', async () => {
    const b = bank();
    await loadSamples(b, async () => new ArrayBuffer(8), { net: new EventTarget() });
    for (const [prefix, name] of Object.entries(TAKES)) {
      expect(b.takes.get(name), name).toBe(files.filter((f) => f.replace(/-\d+$/, '') === prefix).length);
      expect(b.takes.get(name), name).toBeGreaterThan(0);
    }
    for (const [name, { sec }] of Object.entries(LOOP_FILES)) {
      const l = b.loops.get(name as LoopName)!;
      expect(l.end - l.start).toBeCloseTo(sec, 6);
    }
    const boss = b.loops.get('musicBoss')!;
    expect(boss.start - boss.from!).toBeCloseTo(LOOP_FILES.musicBoss!.intro!, 6);
  });

  it('keeps the synthesised sound of a file that does not load, and loads the rest', async () => {
    const { b, load, warned } = flaky((url) => url.includes('moan'));
    load();
    await vi.advanceTimersByTimeAsync(0);
    expect(b.takes.has('moan')).toBe(false);
    expect(b.takes.has('death')).toBe(true);
    expect(b.loops.size).toBe(Object.keys(LOOP_FILES).length);
    // Nothing is given up yet, so there is nothing to warn of.
    expect(warned.length).toBe(0);
  });

  it('uses the takes that came though one of them did not, and adds that one when it comes', async () => {
    let down = true;
    const { b, load, asked } = flaky((url) => down && url === 'moan-2');
    load();
    await vi.advanceTimersByTimeAsync(0);
    const all = files.filter((f) => f.startsWith('moan-')).length;
    expect(b.takes.get('moan')).toBe(all - 1);
    down = false;
    await vi.advanceTimersByTimeAsync(RETRY_SEC[0]! * 1000);
    expect(b.takes.get('moan')).toBe(all);
    // Only the missing file was asked for again.
    for (const f of files) expect(asked.get(f), f).toBe(f === 'moan-2' ? 2 : 1);
  });

  it('asks again a limited number of times, waiting longer each time, then warns once', async () => {
    const { load, asked, times, warned } = flaky((url) => url === 'wind-loop');
    load();
    await vi.advanceTimersByTimeAsync(3600_000);
    expect(asked.get('wind-loop')).toBe(RETRY_SEC.length + 1);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]!);
    expect(warned.length).toBe(1);
  });

  it('asks at once when the connection is back, even for what was given up', async () => {
    let down = true;
    const { b, load, asked, net } = flaky(() => down);
    const done = load();
    await vi.advanceTimersByTimeAsync(0);
    net.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(asked.get('moan-1')).toBe(2);
    await vi.advanceTimersByTimeAsync(3600_000);
    down = false;
    const before = asked.get('moan-1')!;
    net.dispatchEvent(new Event('online'));
    await done;
    expect(asked.get('moan-1')).toBe(before + 1);
    expect(b.takes.size).toBe(Object.keys(TAKES).length);
    expect(b.loops.size).toBe(Object.keys(LOOP_FILES).length);
    // All is here: a later reconnection fetches nothing.
    net.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(3600_000);
    expect(asked.get('moan-1')).toBe(before + 1);
  });

  it('counts a reconnection that came while the last try was still under way', async () => {
    let tries = 0;
    const net = new EventTarget();
    const b = bank();
    const get = async (): Promise<ArrayBuffer> => {
      tries++;
      if (tries === RETRY_SEC.length + 1) net.dispatchEvent(new Event('online'));
      if (tries <= RETRY_SEC.length + 1) throw new Error('offline');
      return new ArrayBuffer(8);
    };
    void loadSamples(b, get, { files: { './samples/heartbeat-1.mp3': 'x' }, net, warn: () => undefined });
    await vi.advanceTimersByTimeAsync(3600_000);
    expect(b.takes.get('heartbeat')).toBe(1);
  });

  it('decodes again without downloading again when only the decoding failed', async () => {
    const { b, load, asked } = flaky(() => false);
    let fails = 1;
    const decode = b.decode;
    b.decode = async (bytes) => {
      const out = await decode(bytes);
      // A real decoder empties what it is given.
      structuredClone(bytes, { transfer: [bytes] });
      if (out.duration === 7 && fails-- > 0) throw new Error('busy');
      return out;
    };
    load();
    await vi.advanceTimersByTimeAsync(RETRY_SEC[0]! * 1000);
    expect(b.loops.get('wind')!.buffer.duration).toBe(7);
    expect(asked.get('wind-loop')).toBe(1);
  });
});
