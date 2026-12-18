import type { AimMode } from '../sim/input';
import { isUiTarget } from './keyboard-mouse';
import { StickTracker } from './stick-tracker';

const DEADZONE = 0.14;

/**
 * Touch and pen joysticks. Auto aim: one floating stick wherever the thumb
 * lands. Manual aim: left half of the screen moves, right half aims and
 * fires while held. Touches that start on interface elements are ignored.
 */
export class TouchControls {
  readonly move = new StickTracker({ radius: 56, deadzone: DEADZONE, follow: true });
  readonly aim = new StickTracker({ radius: 56, deadzone: DEADZONE });
  onActivity: (() => void) | null = null;

  private readonly off: (() => void)[] = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly mode: () => AimMode,
  ) {
    const listen = <K extends keyof HTMLElementEventMap>(
      t: HTMLElement | Document,
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.off.push(() => t.removeEventListener(type, fn as EventListener, opts));
    };

    listen(root, 'pointerdown', (e) => this.down(e));
    listen(root, 'pointermove', (e) => this.moveTo(e));
    listen(root, 'pointerup', (e) => this.up(e));
    listen(root, 'pointercancel', (e) => this.up(e));
    listen(root, 'lostpointercapture', (e) => this.up(e));
    // No browser gestures on the play field: no menu, no zoom, no scroll.
    // Menus keep their drag so a screen taller than the phone scrolls.
    listen(root, 'contextmenu', (e) => e.preventDefault());
    listen(root, 'dblclick', (e) => e.preventDefault());
    listen(
      root,
      'touchmove',
      (e) => {
        if (!isUiTarget(e.target)) e.preventDefault();
      },
      { passive: false },
    );
    listen(document, 'gesturestart' as keyof HTMLElementEventMap, (e) => e.preventDefault());
    listen(document, 'gesturechange' as keyof HTMLElementEventMap, (e) => e.preventDefault());
    this.resize();
  }

  /** Scales the sticks to the screen (call on resize and rotation). */
  resize(): void {
    const s = Math.min(window.innerWidth, window.innerHeight);
    const r = Math.max(44, Math.min(72, s * 0.11));
    this.move.radius = r;
    this.aim.radius = r;
  }

  reset(): void {
    this.move.reset();
    this.aim.reset();
  }

  dispose(): void {
    for (const f of this.off) f();
    this.off.length = 0;
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === 'mouse' || isUiTarget(e.target)) return;
    e.preventDefault();
    let took = false;
    if (this.mode() === 'auto') {
      took = this.move.begin(e.pointerId, e.clientX, e.clientY);
    } else {
      const left = e.clientX < this.root.clientWidth / 2;
      took = (left ? this.move : this.aim).begin(e.pointerId, e.clientX, e.clientY);
    }
    if (took) {
      try {
        this.root.setPointerCapture(e.pointerId);
      } catch {
        // Capture can fail for synthetic events; moves still arrive on root.
      }
      this.onActivity?.();
    }
  }

  private moveTo(e: PointerEvent): void {
    if (e.pointerType === 'mouse') return;
    this.move.move(e.pointerId, e.clientX, e.clientY);
    this.aim.move(e.pointerId, e.clientX, e.clientY);
  }

  private up(e: PointerEvent): void {
    if (e.pointerType === 'mouse') return;
    this.move.end(e.pointerId);
    this.aim.end(e.pointerId);
  }
}
