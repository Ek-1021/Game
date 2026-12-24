/**
 * Press-and-hold for a step button (Y3): a tap is one step, and a button held
 * down steps again and again, faster the longer it is held (HOLD_REPEAT).
 *
 * A tap acts on the browser's own `click`, so it is one step however busy the
 * page is, and a finger that only starts a scroll on the button changes
 * nothing. (A step at the press and a guess at which click belongs to it made
 * two steps of most light taps: the click comes in a task of its own after the
 * release, often behind a timer set there.) The click that ends a hold which
 * has already stepped is not one more step; the next press's click is.
 *
 * A hold is counted in frames the page has drawn, each worth no more than
 * HOLD_REPEAT.frameCapSec, and not with a timer: a page that stands still
 * cannot take a short tap for a hold, because the release waiting behind the
 * long frame is delivered before enough new frames have gone by.
 *
 * Works with a mouse, a finger, a pen and the keyboard (Enter or Space held
 * down: a step at the key press, then the same repeat). It stops when the
 * button is let go, when the finger or pointer slides off it, when the page
 * takes the touch for a scroll, and as soon as a step changes nothing (the
 * value reached its limit and the button is about to be disabled).
 */
import { HOLD_REPEAT } from '../config/balance';

/** Runs one step; returns false when it changed nothing, which ends the hold. */
export type StepFn = () => boolean;

export interface HoldRepeat {
  /** Ends a hold under way (the menu closing, the button removed). */
  stop(): void;
}

/** Milliseconds until the step after the one that came `elapsedMs` after the press. */
export function nextDelayMs(elapsedMs: number): number {
  if (elapsedMs <= 0) return HOLD_REPEAT.delaySec * 1000;
  return elapsedMs >= HOLD_REPEAT.fastAfterSec * 1000 ? 1000 / HOLD_REPEAT.fastRate : 1000 / HOLD_REPEAT.rate;
}

/** A press under way: whose it is, how long it has been counted and when it steps next (ms). */
interface Press {
  readonly by: number | 'key';
  /** When it began, on the clock of the events' own time stamps. */
  readonly downAt: number;
  /** When the last frame was counted. */
  seenAt: number;
  counted: number;
  due: number;
  stepped: boolean;
}

export function holdRepeat(button: HTMLButtonElement, step: StepFn): HoldRepeat {
  let press: Press | null = null;
  let frame = 0;
  /** The last press has stepped already, so the click it ends with is not a step. */
  let clickSpent = false;

  const stop = () => {
    cancelAnimationFrame(frame);
    press = null;
  };
  const count = () => {
    const p = press;
    if (!p) return;
    const now = performance.now();
    p.counted += Math.min(now - p.seenAt, HOLD_REPEAT.frameCapSec * 1000);
    p.seenAt = now;
    while (p.counted >= p.due) {
      if (button.disabled || !button.isConnected) return stop();
      p.stepped = true;
      if (p.by !== 'key') clickSpent = true;
      if (!step()) return stop();
      p.due += nextDelayMs(p.due);
    }
    frame = requestAnimationFrame(count);
  };
  const start = (by: Press['by'], downAt: number) => {
    stop();
    clickSpent = false;
    press = { by, downAt, seenAt: performance.now(), counted: 0, due: nextDelayMs(0), stepped: false };
    frame = requestAnimationFrame(count);
  };

  button.addEventListener('pointerdown', (e) => {
    // The main button of a mouse or pen, or any touch.
    if (e.button !== 0 || button.disabled) return;
    // A touch belongs to the button it began on until it is let go; released, it leaves when the finger does.
    if (button.hasPointerCapture?.(e.pointerId)) button.releasePointerCapture(e.pointerId);
    start(e.pointerId, e.timeStamp);
  });
  button.addEventListener('pointerup', (e) => {
    const p = press;
    if (p?.by !== e.pointerId) return;
    stop();
    // Held long enough, but the page drew too few frames to count it. After a press that long the browser may
    // send no click (a long press on a touch screen), so the step is made here and the click, if any, is spent.
    if (p.stepped || e.timeStamp - p.downAt < HOLD_REPEAT.delaySec * 1000 || button.disabled) return;
    clickSpent = true;
    step();
  });
  for (const type of ['pointerleave', 'pointercancel'] as const) {
    button.addEventListener(type, (e) => {
      if (press?.by === e.pointerId) stop();
    });
  }
  button.addEventListener('blur', stop);

  button.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    // The button's own click on Enter (and on Space's release) would be one more step.
    e.preventDefault();
    if (e.repeat || button.disabled) return;
    start('key', e.timeStamp);
    if (!step()) stop();
  });
  button.addEventListener('keyup', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (press?.by === 'key') stop();
  });
  button.addEventListener('click', (e) => {
    // A click with no pointer behind it (a screen reader, a test) has detail 0 and always counts.
    if (clickSpent && e.detail > 0) clickSpent = false;
    else if (!button.disabled) step();
  });
  // A long press on a touch screen would otherwise open the text menu.
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  return { stop };
}
