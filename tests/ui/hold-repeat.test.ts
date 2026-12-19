// @vitest-environment happy-dom
/**
 * Press and hold on a cheat's + or − (Y3): one step at the press, then after
 * a short wait steps that come faster the longer the button is held. Eren:
 * "basılı tuttuğumda hızlıca yükselsin ve beni o zahmetten alsın. Bunun
 * ayarını tatlı tut. Ne çok hızlı olsun ne de çok yavaş olsun."
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_REPEAT } from '../../src/config/balance';
import { holdRepeat, nextDelayMs } from '../../src/ui/hold-repeat';

function setup(step: () => boolean = () => true) {
  const button = document.createElement('button');
  document.body.append(button);
  const fn = vi.fn(step);
  const hold = holdRepeat(button, fn);
  return { button, fn, hold };
}

const pointer = (button: HTMLElement, type: string, pointerType = 'touch') =>
  button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType, button: 0 }));
const key = (button: HTMLElement, type: string, k: string, repeat = false) =>
  button.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: k, repeat }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('the timing', () => {
  it('waits before repeating, then repeats, then repeats faster', () => {
    expect(nextDelayMs(0)).toBe(HOLD_REPEAT.delaySec * 1000);
    expect(nextDelayMs(HOLD_REPEAT.delaySec * 1000)).toBe(1000 / HOLD_REPEAT.rate);
    expect(nextDelayMs(HOLD_REPEAT.fastAfterSec * 1000)).toBe(1000 / HOLD_REPEAT.fastRate);
    expect(HOLD_REPEAT.fastRate).toBeGreaterThan(HOLD_REPEAT.rate);
  });
});

describe('holdRepeat', () => {
  it('steps once on a plain click (a screen reader, a test)', () => {
    const { button, fn } = setup();
    button.click();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('steps at the press, waits, then steps again and again while held', () => {
    const { button, fn } = setup();
    pointer(button, 'pointerdown');
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(HOLD_REPEAT.delaySec * 1000 - 1);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(2);
    // Held one second: the press, the step at 0.4 s and one every 1/8 s after it.
    vi.advanceTimersByTime(1000 - HOLD_REPEAT.delaySec * 1000);
    expect(fn).toHaveBeenCalledTimes(2 + Math.floor((1000 - HOLD_REPEAT.delaySec * 1000) / (1000 / HOLD_REPEAT.rate)));
  });

  it('steps faster after a longer hold', () => {
    const { button, fn } = setup();
    pointer(button, 'pointerdown');
    vi.advanceTimersByTime(2000);
    const at2 = fn.mock.calls.length;
    vi.advanceTimersByTime(1000);
    expect(fn.mock.calls.length - at2).toBe(HOLD_REPEAT.fastRate);
  });

  it('stops when let go, and the click that follows the release is not one more step', () => {
    const { button, fn } = setup();
    pointer(button, 'pointerdown', 'mouse');
    vi.advanceTimersByTime(600);
    const held = fn.mock.calls.length;
    pointer(button, 'pointerup', 'mouse');
    button.click();
    vi.advanceTimersByTime(2000);
    expect(fn).toHaveBeenCalledTimes(held);
    // Later, a click with no press before it is a step again.
    button.click();
    expect(fn).toHaveBeenCalledTimes(held + 1);
  });

  it('stops when the finger slides off the button or the page takes the touch for a scroll', () => {
    for (const end of ['pointerleave', 'pointercancel']) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      vi.advanceTimersByTime(500);
      const held = fn.mock.calls.length;
      pointer(button, end);
      vi.advanceTimersByTime(2000);
      expect(fn, end).toHaveBeenCalledTimes(held);
    }
  });

  it('stops once a step changes nothing (the value reached its limit)', () => {
    let left = 3;
    const { button, fn } = setup(() => left-- > 0);
    pointer(button, 'pointerdown');
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(4); // three that moved and the one that found the limit
  });

  it('stops when the button is disabled under the finger', () => {
    const { button, fn } = setup();
    pointer(button, 'pointerdown');
    vi.advanceTimersByTime(450);
    button.disabled = true;
    const held = fn.mock.calls.length;
    vi.advanceTimersByTime(2000);
    expect(fn).toHaveBeenCalledTimes(held);
  });

  it('ignores a right click', () => {
    const { button, fn } = setup();
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 2 }));
    vi.advanceTimersByTime(1000);
    expect(fn).not.toHaveBeenCalled();
  });

  it('repeats with Enter or Space held down, counting the key’s own repeats as nothing', () => {
    for (const k of ['Enter', ' ']) {
      const { button, fn } = setup();
      key(button, 'keydown', k);
      expect(fn, k).toHaveBeenCalledTimes(1);
      key(button, 'keydown', k, true);
      key(button, 'keydown', k, true);
      expect(fn, k).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      const held = fn.mock.calls.length;
      expect(held, k).toBeGreaterThan(3);
      key(button, 'keyup', k);
      button.click(); // in case the browser still sends the key's click
      vi.advanceTimersByTime(2000);
      expect(fn, k).toHaveBeenCalledTimes(held);
    }
  });

  it('can be stopped from outside (the menu closing)', () => {
    const { button, fn, hold } = setup();
    pointer(button, 'pointerdown');
    hold.stop();
    vi.advanceTimersByTime(2000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
