import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOP_FILES, loadSamples, TAKES } from '../../src/audio/samples';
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

describe('recordings', () => {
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
    await loadSamples(b, async () => new ArrayBuffer(8));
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
    const b = bank();
    const warned: unknown[] = [];
    await loadSamples(
      b,
      async (url) => {
        if (url.includes('moan')) throw new Error('offline');
        return new ArrayBuffer(8);
      },
      Object.fromEntries(files.map((f) => [`./samples/${f}.mp3`, f])),
      (...a) => void warned.push(a),
    );
    expect(b.takes.has('moan')).toBe(false);
    expect(b.takes.has('death')).toBe(true);
    expect(b.loops.size).toBe(Object.keys(LOOP_FILES).length);
    expect(warned.length).toBe(1);
  });
});
