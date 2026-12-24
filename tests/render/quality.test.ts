import { describe, expect, it } from 'vitest';
import { AUTO_QUALITY, FpsMeter, QUALITY, QualityGovernor, initialQuality, stepQuality } from '../../src/render/quality';

describe('quality', () => {
  it('honours an explicit setting', () => {
    expect(initialQuality('high', { coarsePointer: true, cores: 2 })).toBe('high');
    expect(initialQuality('low', { coarsePointer: false, cores: 16 })).toBe('low');
  });

  it('auto starts phones and tablets at medium and desktops at high', () => {
    expect(initialQuality('auto', { coarsePointer: true, cores: 8 })).toBe('medium');
    expect(initialQuality('auto', { coarsePointer: false, cores: 8 })).toBe('high');
  });

  it('auto starts weak devices at low', () => {
    expect(initialQuality('auto', { coarsePointer: true, cores: 4, memoryGb: 2 })).toBe('low');
    expect(initialQuality('auto', { coarsePointer: false, cores: 2 })).toBe('low');
  });

  it('steps down and up one level at a time, within bounds', () => {
    expect(stepQuality('high', -1)).toBe('medium');
    expect(stepQuality('low', -1)).toBe('low');
    expect(stepQuality('medium', 1)).toBe('high');
    expect(stepQuality('high', 1)).toBe('high');
  });

  it('only high quality renders full shadows at device resolution', () => {
    expect(QUALITY.high.shadows).toBe(true);
    expect(QUALITY.low.shadows).toBe(false);
    expect(QUALITY.high.pixelRatioCap).toBeGreaterThan(QUALITY.low.pixelRatioCap);
  });
});

/** Feeds `sec` seconds of frames at `fps` and returns every action taken. */
function run(g: QualityGovernor, fps: number, sec: number) {
  const out = [];
  for (let t = 0; t < sec; t += 1 / fps) {
    const a = g.sample(1 / fps);
    if (a) out.push(a);
  }
  return out;
}

describe('FpsMeter', () => {
  it('reports the average rate of each half second', () => {
    const m = new FpsMeter();
    const reports: number[] = [];
    for (let i = 0; i < 60; i++) {
      const r = m.sample(1 / 40);
      if (r !== null) reports.push(r);
    }
    expect(reports).toHaveLength(3);
    for (const r of reports) expect(r).toBeCloseTo(40, 0);
    expect(m.fps).toBeCloseTo(40, 0);
  });

  it('does not count a long gap (tab return, hitch) as a slow frame', () => {
    const m = new FpsMeter();
    m.sample(1 / 60);
    expect(m.sample(1.5)).toBeNull();
    const reports: number[] = [];
    for (let i = 0; i < 40; i++) {
      const r = m.sample(1 / 60);
      if (r !== null) reports.push(r);
    }
    expect(reports[0]).toBeCloseTo(60, 0);
  });

  it('measures a device stuck at 3 FPS instead of throwing its frames away as hitches', () => {
    const m = new FpsMeter();
    const reports: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = m.sample(1 / 3);
      if (r !== null) reports.push(r);
    }
    expect(reports.length).toBeGreaterThan(0);
    expect(reports[0]).toBeCloseTo(3, 0);
  });

  it('takes long frames for the frame rate once they keep coming', () => {
    const m = new FpsMeter();
    const reports = Array.from({ length: 6 }, () => m.sample(2));
    expect(reports.slice(0, AUTO_QUALITY.maxPauses).every((r) => r === null)).toBe(true);
    expect(reports[AUTO_QUALITY.maxPauses]).toBeCloseTo(0.5, 5);
    // A smooth stretch between them makes them pauses again.
    for (let i = 0; i < 60 * AUTO_QUALITY.pauseGapSec + 5; i++) m.sample(1 / 60);
    expect(m.sample(2)).toBeNull();
  });
});

describe('QualityGovernor', () => {
  it('rescues a device stuck under 1 FPS, all the way down', () => {
    const g = new QualityGovernor('high');
    const acts = Array.from({ length: 40 }, () => g.sample(1.6)).filter((a) => a !== null);
    expect(acts[0]).toEqual({ kind: 'scale', scale: AUTO_QUALITY.scaleStep });
    expect(g.level).toBe('low');
  });

  it('sees through bursts: a few quick frames, then seconds of waiting for the graphics card', () => {
    const g = new QualityGovernor('high');
    for (let i = 0; i < 40; i++) for (const dt of [2.2, 0.015, 0.02, 0.016]) g.sample(dt);
    expect(g.level).toBe('low');
  });

  it('coming back to the tab now and then does not lower anything', () => {
    const g = new QualityGovernor('high');
    const acts = [];
    for (let i = 0; i < 10; i++) {
      acts.push(g.sample(30));
      acts.push(...run(g, 60, 4));
    }
    expect(acts.filter((a) => a !== null)).toEqual([]);
  });

  it('leaves a smooth game alone', () => {
    expect(run(new QualityGovernor('high'), 58, 30)).toEqual([]);
  });

  it('lowers the resolution after 3 s below 50 FPS, not before', () => {
    const g = new QualityGovernor('high');
    expect(run(g, 40, AUTO_QUALITY.slowSec - 0.6)).toEqual([]);
    const acts = run(g, 40, 1);
    expect(acts).toEqual([{ kind: 'scale', scale: AUTO_QUALITY.scaleStep }]);
  });

  it('rescues a device stuck at 3 FPS: the resolution drops within about 3 s', () => {
    const g = new QualityGovernor('medium');
    const acts = run(g, 3, AUTO_QUALITY.slowSec + 1);
    expect(acts[0]).toEqual({ kind: 'scale', scale: AUTO_QUALITY.scaleStep });
  });

  it('a brief dip does not count: the slow time must be unbroken', () => {
    const g = new QualityGovernor('high');
    run(g, 40, 2);
    run(g, 60, 1);
    expect(run(g, 40, 2)).toEqual([]);
  });

  it('a lone long frame (just under a second) between smooth stretches does not lower quality', () => {
    const g = new QualityGovernor('high');
    const acts = [...run(g, 60, 2)];
    const a = g.sample(0.9);
    if (a) acts.push(a);
    acts.push(...run(g, 60, 5));
    expect(acts).toEqual([]);
  });

  it('keeps stepping down to the floor, then drops a quality level, and stops at low', () => {
    const g = new QualityGovernor('high');
    const acts = run(g, 20, 120);
    const scales = acts.filter((a) => a.kind === 'scale').map((a) => (a.kind === 'scale' ? a.scale : 0));
    for (let i = 1; i < scales.length; i++) expect(scales[i]).toBeLessThan(scales[i - 1] as number);
    expect(Math.min(...scales)).toBeCloseTo(AUTO_QUALITY.minScale, 5);
    const levels = acts.filter((a) => a.kind === 'level').map((a) => (a.kind === 'level' ? a.level : ''));
    expect(levels).toEqual(['medium', 'low']);
    expect(g.scale).toBeCloseTo(AUTO_QUALITY.minScale, 5);
    expect(g.level).toBe('low');
  });
});
