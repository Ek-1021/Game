// @vitest-environment happy-dom
/**
 * Press and hold on a cheat's + or − (Y3): a tap is one step; held, after a
 * short wait steps come faster the longer the button is held. Eren: "basılı
 * tuttuğumda hızlıca yükselsin ve beni o zahmetten alsın. Bunun ayarını tatlı
 * tut. Ne çok hızlı olsun ne de çok yavaş olsun." And after beta 1.4: "çok
 * hafif başlangıç dokunuşunu yaptığında bile 2, 3 veya dört adımlık ilerleme
 * veya gerileme yapıyor".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_REPEAT } from '../../src/config/balance';
import { holdRepeat, nextDelayMs } from '../../src/ui/hold-repeat';

const DELAY = HOLD_REPEAT.delaySec * 1000;
const FRAME = 1000 / 60;

/** The frames asked for, drawn only when `play` or `stall` says so. */
let wanted = new Map<number, FrameRequestCallback>();
let nextFrame = 1;
const drawFrame = () => {
  const due = [...wanted.values()];
  wanted = new Map();
  for (const f of due) f(performance.now());
};
/** `ms` of a page that keeps up: timers on time and a frame drawn every `every` ms. */
function play(ms: number, every = FRAME) {
  const end = performance.now() + ms;
  while (performance.now() + every <= end + 1e-6) {
    vi.advanceTimersByTime(every);
    drawFrame();
  }
}
/** `ms` in which the page stands still (one long frame): its timers come due, but nothing is drawn until the end. */
function stall(ms: number) {
  vi.advanceTimersByTime(ms);
  drawFrame();
}

function setup(step: () => boolean = () => true) {
  const button = document.createElement('button');
  document.body.append(button);
  const fn = vi.fn(step);
  const hold = holdRepeat(button, fn);
  return { button, fn, hold };
}

const pointer = (button: HTMLElement, type: string, init: PointerEventInit = {}) =>
  button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', button: 0, ...init }));
/** The click a browser makes of a press and its release (detail 1), unlike a screen reader's (detail 0). */
const browserClick = (button: HTMLElement) => button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
const key = (button: HTMLElement, type: string, k: string, repeat = false) =>
  button.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: k, repeat }));
/** What a finger lifted off the button sends, in the browsers' order; the click comes in a later task. */
function release(button: HTMLElement, pointerType = 'touch') {
  for (const type of ['pointerup', 'pointerout', 'pointerleave']) pointer(button, type, { pointerType });
}

beforeEach(() => {
  vi.useFakeTimers();
  wanted = new Map();
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    wanted.set(nextFrame, f);
    return nextFrame++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void wanted.delete(id));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('the timing', () => {
  it('waits before repeating, then repeats, then repeats faster', () => {
    expect(nextDelayMs(0)).toBe(DELAY);
    expect(nextDelayMs(DELAY)).toBe(1000 / HOLD_REPEAT.rate);
    expect(nextDelayMs(HOLD_REPEAT.fastAfterSec * 1000)).toBe(1000 / HOLD_REPEAT.fastRate);
    expect(HOLD_REPEAT.fastRate).toBeGreaterThan(HOLD_REPEAT.rate);
  });
});

describe('a tap', () => {
  it('is one step on a plain click (a screen reader, a test)', () => {
    const { button, fn } = setup();
    button.click();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  // The cause Eren met: on a page that keeps up, the click comes in a later task than a timer set at the release.
  it('is one step, however long after the release its click comes', () => {
    for (const later of [0, 1, 30, 200]) {
      for (const length of [30, 60, 100, 200, 350]) {
        const { button, fn } = setup();
        pointer(button, 'pointerdown');
        play(length);
        release(button);
        play(later, 1);
        browserClick(button);
        play(1000);
        expect(fn, `${length} ms, click after ${later} ms`).toHaveBeenCalledTimes(1);
      }
    }
  });

  it('is one step each when they come quickly one after another', () => {
    const { button, fn } = setup();
    for (let i = 1; i <= 5; i++) {
      pointer(button, 'pointerdown');
      play(50);
      release(button);
      play(4, 2);
      browserClick(button);
      expect(fn).toHaveBeenCalledTimes(i);
      play(60);
    }
  });

  it('is one step when the page stands still under it (a long frame is not a hold)', () => {
    for (const ms of [500, 1000, 3000]) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      stall(ms); // the finger is long gone, but its release waits behind the long frame
      release(button);
      play(20);
      browserClick(button);
      play(1000);
      expect(fn, `${ms} ms`).toHaveBeenCalledTimes(1);
    }
  });

  it('changes nothing when it turns into a scroll or slides off the button', () => {
    for (const end of ['pointerleave', 'pointercancel']) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      play(100);
      pointer(button, end);
      play(1000);
      expect(fn, end).not.toHaveBeenCalled();
    }
  });
});

describe('a hold', () => {
  it('waits, then steps again and again while the button is held', () => {
    const { button, fn } = setup();
    pointer(button, 'pointerdown');
    play(DELAY - 2 * FRAME);
    expect(fn).not.toHaveBeenCalled();
    play(4 * FRAME);
    expect(fn).toHaveBeenCalledTimes(1);
    // Held one second: the step at 0.4 s and one every 1/8 s after it.
    play(1000 - DELAY - 2 * FRAME);
    expect(fn).toHaveBeenCalledTimes(1 + Math.floor((1000 - DELAY) / (1000 / HOLD_REPEAT.rate)));
  });

  it('steps faster after a longer hold, and as fast on a page that draws only 15 frames a second', () => {
    for (const every of [FRAME, 1000 / 15]) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      play(2000, every);
      const at2 = fn.mock.calls.length;
      play(1000, every);
      expect(Math.abs(fn.mock.calls.length - at2 - HOLD_REPEAT.fastRate), `a frame every ${every} ms`).toBeLessThanOrEqual(1);
    }
  });

  it('stops when let go; the click that ends it is not one more step, the next tap is', () => {
    for (const pointerType of ['touch', 'mouse', 'pen']) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown', { pointerType });
      play(600);
      const held = fn.mock.calls.length;
      expect(held).toBeGreaterThan(1);
      release(button, pointerType);
      play(30);
      browserClick(button);
      play(2000);
      expect(fn, pointerType).toHaveBeenCalledTimes(held);
      pointer(button, 'pointerdown', { pointerType });
      play(50);
      release(button, pointerType);
      browserClick(button);
      expect(fn, pointerType).toHaveBeenCalledTimes(held + 1);
    }
  });

  it('that ended with no click (a long press on a touch screen) does not swallow the next tap or a screen reader’s click', () => {
    for (const next of ['tap', 'screen reader'] as const) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      play(700);
      release(button);
      const held = fn.mock.calls.length;
      play(500);
      if (next === 'tap') {
        pointer(button, 'pointerdown');
        play(50);
        release(button);
        browserClick(button);
      } else button.click();
      expect(fn, next).toHaveBeenCalledTimes(held + 1);
    }
  });

  it('on a page too slow to count it is still one step, with a click after it or without', () => {
    for (const clicks of [true, false]) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      stall(700);
      const up = new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch' });
      button.dispatchEvent(up);
      if (clicks) browserClick(button);
      play(1000);
      expect(fn, clicks ? 'with a click' : 'without').toHaveBeenCalledTimes(1);
    }
  });

  it('stops when the finger slides off the button or the page takes the touch for a scroll', () => {
    for (const end of ['pointerleave', 'pointercancel']) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      play(500);
      const held = fn.mock.calls.length;
      expect(held).toBe(1);
      pointer(button, end);
      play(2000);
      expect(fn, end).toHaveBeenCalledTimes(held);
    }
  });

  it('lets a touch leave the button (a touch is kept on the button it began on unless released)', () => {
    const { button } = setup();
    const released = vi.fn();
    button.hasPointerCapture = () => true;
    button.releasePointerCapture = released;
    pointer(button, 'pointerdown');
    expect(released).toHaveBeenCalledWith(7);
  });

  it('goes on when another finger is lifted', () => {
    const { button, fn } = setup();
    pointer(button, 'pointerdown');
    play(500);
    const held = fn.mock.calls.length;
    pointer(button, 'pointerup', { pointerId: 8 });
    play(500);
    expect(fn.mock.calls.length).toBeGreaterThan(held);
  });

  it('stops once a step changes nothing (the value reached its limit)', () => {
    let left = 3;
    const { button, fn } = setup(() => left-- > 0);
    pointer(button, 'pointerdown');
    play(5000);
    expect(fn).toHaveBeenCalledTimes(4); // three that moved and the one that found the limit
  });

  it('stops when the button is disabled under the finger, or taken off the page', () => {
    for (const end of ['disabled', 'removed'] as const) {
      const { button, fn } = setup();
      pointer(button, 'pointerdown');
      play(450);
      if (end === 'disabled') button.disabled = true;
      else button.remove();
      const held = fn.mock.calls.length;
      play(2000);
      expect(fn, end).toHaveBeenCalledTimes(held);
    }
  });

  it('ignores a right click', () => {
    const { button, fn } = setup();
    pointer(button, 'pointerdown', { pointerType: 'mouse', button: 2 });
    play(1000);
    expect(fn).not.toHaveBeenCalled();
  });

  it('can be stopped from outside (the menu closing)', () => {
    const { button, fn, hold } = setup();
    pointer(button, 'pointerdown');
    hold.stop();
    play(2000);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('the keyboard', () => {
  it('steps at the press of Enter or Space, then repeats, counting the key’s own repeats as nothing', () => {
    for (const k of ['Enter', ' ']) {
      const { button, fn } = setup();
      expect(key(button, 'keydown', k), 'the browser makes no click of it').toBe(false);
      expect(fn, k).toHaveBeenCalledTimes(1);
      key(button, 'keydown', k, true);
      key(button, 'keydown', k, true);
      expect(fn, k).toHaveBeenCalledTimes(1);
      play(1000);
      const held = fn.mock.calls.length;
      expect(held, k).toBe(2 + Math.floor((1000 - DELAY) / (1000 / HOLD_REPEAT.rate)));
      expect(key(button, 'keyup', k), 'nor of its release').toBe(false);
      play(2000);
      expect(fn, k).toHaveBeenCalledTimes(held);
    }
  });

  it('is one step for a short press, also when the page stands still under it', () => {
    const { button, fn } = setup();
    key(button, 'keydown', 'Enter');
    play(80);
    key(button, 'keyup', 'Enter');
    play(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    key(button, 'keydown', 'Enter');
    stall(900);
    key(button, 'keyup', 'Enter');
    play(1000);
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
