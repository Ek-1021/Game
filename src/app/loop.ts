/**
 * Fixed-timestep accumulator. Real frame time is clamped so a long stall
 * (hidden tab, locked phone, debugger) never turns into a burst of steps.
 */
export class FixedStepLoop {
  /** Fraction of a step left over, for render interpolation (0..1). */
  alpha = 0;
  private acc = 0;

  constructor(
    readonly stepDt: number,
    readonly maxFrameDt = 0.25,
    readonly maxSteps = 5,
  ) {}

  /** Adds real elapsed seconds; returns how many fixed steps to run now. */
  advance(realDt: number): number {
    if (!(realDt > 0)) return 0;
    this.acc += Math.min(realDt, this.maxFrameDt);
    let steps = 0;
    // A tiny epsilon keeps exactly-one-step frames from rounding down.
    while (this.acc + 1e-9 >= this.stepDt && steps < this.maxSteps) {
      this.acc -= this.stepDt;
      steps++;
    }
    if (steps === this.maxSteps && this.acc >= this.stepDt) this.acc = 0;
    if (this.acc < 0) this.acc = 0;
    this.alpha = this.acc / this.stepDt;
    return steps;
  }

  reset(): void {
    this.acc = 0;
    this.alpha = 0;
  }
}
