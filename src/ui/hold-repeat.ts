/**
 * Press-and-hold for a step button (Y3): one step at the press, then steps
 * that come faster the longer the button is held (HOLD_REPEAT). Works with a
 * mouse, a finger and the keyboard (Enter or Space held down); it stops when
 * the button is let go, when the finger or pointer slides off it, when the
 * page takes the touch for a scroll, and as soon as a step changes nothing
 * (the value reached its limit and the button is about to be disabled).
 * A click that comes with no press before it (a screen reader, a test) is
 * one step, so the button never loses its plain click.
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

export function holdRepeat(button: HTMLButtonElement, step: StepFn): HoldRepeat {
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Milliseconds since the press, counted from the delays scheduled (no clock needed). */
  let elapsed = 0;
  /** True from a press until its click has gone by: that click is not another step. */
  let pressed = false;

  const stop = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const schedule = () => {
    const delay = nextDelayMs(elapsed);
    timer = setTimeout(() => {
      timer = null;
      elapsed += delay;
      if (button.disabled || !button.isConnected || !step()) return;
      schedule();
    }, delay);
  };
  const start = () => {
    stop();
    pressed = true;
    elapsed = 0;
    if (button.disabled || !step()) return;
    schedule();
  };

  button.addEventListener('pointerdown', (e) => {
    // The main button of a mouse or pen, or any touch.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    start();
  });
  // The click a press makes comes right after its release, in the same task;
  // once that has gone by, the next click with no press before it is a step again.
  const release = () => {
    stop();
    setTimeout(() => {
      pressed = false;
    }, 0);
  };
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'lostpointercapture', 'blur'] as const) {
    button.addEventListener(type, release);
  }
  button.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    // The button's own click on Enter (and on Space's release) would be one more step.
    e.preventDefault();
    if (e.repeat) return;
    start();
  });
  button.addEventListener('keyup', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    release();
  });
  button.addEventListener('click', () => {
    if (pressed) {
      pressed = false;
      return;
    }
    if (!button.disabled) step();
  });
  // A long press on a touch screen would otherwise open the text menu.
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  return { stop };
}
