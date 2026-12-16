import { describe, expect, it } from 'vitest';
import { QUALITY, initialQuality, stepQuality } from '../../src/render/quality';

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
