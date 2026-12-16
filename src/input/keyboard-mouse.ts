/** Physical key codes (layout independent, so WASD sits in the same place on a Turkish keyboard). */
const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const MOVE_CODES = new Set([...UP, ...DOWN, ...LEFT, ...RIGHT]);

function anyHeld(keys: ReadonlySet<string>, codes: readonly string[]): number {
  for (const c of codes) if (keys.has(c)) return 1;
  return 0;
}

/** Held movement keys as a screen-space vector (x right, y down), length 0 or 1. */
export function keysToVector(keys: ReadonlySet<string>): { x: number; y: number } {
  const x = anyHeld(keys, RIGHT) - anyHeld(keys, LEFT);
  const y = anyHeld(keys, DOWN) - anyHeld(keys, UP);
  const l = Math.hypot(x, y);
  return l > 1 ? { x: x / l, y: y / l } : { x, y };
}

/** True for elements that belong to the interface rather than the play field. */
export function isUiTarget(target: EventTarget | null): boolean {
  const el = target as Element | null;
  return !!el?.closest?.('[data-ui], button, input, select, textarea, a, label');
}

/** Keyboard movement plus mouse position and left button for manual aim. */
export class KeyboardMouse {
  readonly keys = new Set<string>();
  mouseX = 0;
  mouseY = 0;
  hasMouse = false;
  firing = false;
  /** Called on any keyboard or mouse use (device switching). */
  onActivity: (() => void) | null = null;

  private readonly off: (() => void)[] = [];

  constructor(private readonly root: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(
      t: Window | HTMLElement,
      type: K,
      fn: (e: WindowEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.off.push(() => t.removeEventListener(type, fn as EventListener, opts));
    };

    on(window, 'keydown', (e) => {
      if (isEditable(e.target)) return;
      if (MOVE_CODES.has(e.code)) {
        e.preventDefault();
        this.keys.add(e.code);
        this.onActivity?.();
      }
    });
    on(window, 'keyup', (e) => {
      this.keys.delete(e.code);
    });
    on(window, 'blur', () => this.reset());
    on(this.root, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.hasMouse = true;
      this.onActivity?.();
    });
    on(this.root, 'pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || isUiTarget(e.target)) return;
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.hasMouse = true;
      this.firing = true;
      this.onActivity?.();
    });
    on(window, 'pointerup', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) this.firing = false;
    });
  }

  reset(): void {
    this.keys.clear();
    this.firing = false;
  }

  dispose(): void {
    for (const f of this.off) f();
    this.off.length = 0;
  }
}

function isEditable(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}
