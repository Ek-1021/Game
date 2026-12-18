// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { DAMAGE_NUMBERS, DamageNumbers } from '../../src/ui/damage-numbers';

/** A stand-in camera: one metre is 10 px, up is up the page. */
const project = (x: number, y: number, z: number) => ({ x: 100 + x * 10, y: 300 - y * 10 + z * 10 });

const shown = (d: DamageNumbers) => [...d.el.querySelectorAll<HTMLElement>('.dmg')].filter((e) => !e.hidden);
const pos = (e: HTMLElement) => {
  const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(e.style.transform);
  return { x: Number(m?.[1]), y: Number(m?.[2]) };
};

describe('DamageNumbers', () => {
  let parent: HTMLElement;
  let d: DamageNumbers;

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    d = new DamageNumbers(parent);
  });

  it('shows a hit as its damage rounded to a whole number, above the zombie', () => {
    d.spawn(2, 3, 11.6, false, 10);
    d.update(10, project);
    const [el] = shown(d);
    expect(el?.textContent).toBe('12');
    expect(el?.classList.contains('kill')).toBe(false);
    const p = pos(el!);
    // Starts at head height over the hit point.
    expect(p.y).toBeCloseTo(300 - DAMAGE_NUMBERS.height * 10 + 30, 0);
    expect(Math.abs(p.x - 120)).toBeLessThanOrEqual(DAMAGE_NUMBERS.spreadPx);
  });

  it('marks the killing hit', () => {
    d.spawn(0, 0, 10, true, 0);
    d.update(0, project);
    expect(shown(d)[0]?.classList.contains('kill')).toBe(true);
  });

  it('rises, fades and goes back to the pool when its time is up', () => {
    d.spawn(0, 0, 10, false, 0);
    d.update(0, project);
    const el = shown(d)[0]!;
    const y0 = pos(el).y;
    d.update(DAMAGE_NUMBERS.lifeSec * 0.9, project);
    expect(pos(el).y).toBeLessThan(y0);
    expect(Number(el.style.opacity)).toBeLessThan(1);
    d.update(DAMAGE_NUMBERS.lifeSec + 0.01, project);
    expect(shown(d)).toHaveLength(0);
    expect(d.active).toBe(0);
  });

  it('never holds more numbers than its pool: the oldest makes way', () => {
    for (let i = 0; i < DAMAGE_NUMBERS.pool + 5; i++) d.spawn(i, 0, i + 1, false, i * 0.001);
    d.update(0.1, project);
    expect(d.el.querySelectorAll('.dmg')).toHaveLength(DAMAGE_NUMBERS.pool);
    expect(d.active).toBe(DAMAGE_NUMBERS.pool);
    const texts = shown(d).map((e) => Number(e.textContent));
    expect(Math.min(...texts)).toBe(6);
  });

  it('spreads hits on the same spot sideways so they do not cover each other', () => {
    d.spawn(0, 0, 10, false, 0);
    d.spawn(0, 0, 10, false, 0);
    d.spawn(0, 0, 10, false, 0);
    d.update(0, project);
    const xs = new Set(shown(d).map((e) => pos(e).x));
    expect(xs.size).toBe(3);
  });

  it('clears every number at once', () => {
    d.spawn(0, 0, 10, false, 0);
    d.spawn(1, 0, 10, false, 0);
    d.clear();
    d.update(0, project);
    expect(shown(d)).toHaveLength(0);
  });
});
