export interface StickOptions {
  /** Knob travel in CSS pixels. */
  radius: number;
  /** Fraction of the radius that reads as zero. */
  deadzone: number;
  /** Drag the origin along when the finger leaves the rim. */
  follow?: boolean;
}

/**
 * A virtual joystick owned by exactly one pointer. Screen space: x right,
 * y down. `value` is the knob offset as a vector of length 0..1 with the
 * deadzone removed and the rest rescaled.
 */
export class StickTracker {
  radius: number;
  readonly deadzone: number;
  readonly follow: boolean;
  active = false;
  pointerId = -1;
  readonly origin = { x: 0, y: 0 };
  readonly knob = { x: 0, y: 0 };
  readonly value = { x: 0, y: 0 };

  constructor(opts: StickOptions) {
    this.radius = opts.radius;
    this.deadzone = opts.deadzone;
    this.follow = opts.follow ?? false;
  }

  /** True when the stick is pushed past the deadzone. */
  get engaged(): boolean {
    return this.value.x !== 0 || this.value.y !== 0;
  }

  /** Claims the stick for a pointer; false if another pointer holds it. */
  begin(id: number, x: number, y: number): boolean {
    if (this.active) return false;
    this.active = true;
    this.pointerId = id;
    this.origin.x = x;
    this.origin.y = y;
    this.knob.x = x;
    this.knob.y = y;
    this.zero();
    return true;
  }

  move(id: number, x: number, y: number): void {
    if (!this.active || id !== this.pointerId) return;
    let dx = x - this.origin.x;
    let dy = y - this.origin.y;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) {
      const k = this.radius / d;
      if (this.follow) {
        // Pull the base along behind the finger.
        this.origin.x = x - dx * k;
        this.origin.y = y - dy * k;
      }
      dx *= k;
      dy *= k;
    }
    this.knob.x = this.origin.x + dx;
    this.knob.y = this.origin.y + dy;
    const n = Math.min(1, d / this.radius);
    if (n <= this.deadzone || d === 0) {
      this.zero();
      return;
    }
    const scaled = (n - this.deadzone) / (1 - this.deadzone);
    const len = Math.hypot(dx, dy);
    this.value.x = (dx / len) * scaled;
    this.value.y = (dy / len) * scaled;
  }

  end(id: number): void {
    if (!this.active || id !== this.pointerId) return;
    this.reset();
  }

  /** Releases the stick regardless of pointer (blur, cancel). */
  reset(): void {
    this.active = false;
    this.pointerId = -1;
    this.zero();
  }

  private zero(): void {
    this.value.x = 0;
    this.value.y = 0;
  }
}
