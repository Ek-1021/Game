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

  /**
   * Adds real elapsed seconds; returns how many fixed steps to run now.
   * `speed` runs the game that many times as fast (the game speed cheat, Y4):
   * more steps of the same length per real second, never longer steps, so
   * the simulation stays exactly as it is at normal speed. The step cap grows
   * with it, so a slow frame at 3× still keeps up.
   */
  advance(realDt: number, speed = 1): number {
    if (!(realDt > 0) || !(speed > 0)) return 0;
    this.acc += Math.min(realDt, this.maxFrameDt) * speed;
    const cap = this.maxSteps * Math.ceil(speed);
    let steps = 0;
    // A tiny epsilon keeps exactly-one-step frames from rounding down.
    while (this.acc + 1e-9 >= this.stepDt && steps < cap) {
      this.acc -= this.stepDt;
      steps++;
    }
    if (steps === cap && this.acc >= this.stepDt) this.acc = 0;
    if (this.acc < 0) this.acc = 0;
    this.alpha = this.acc / this.stepDt;
    return steps;
  }

  reset(): void {
    this.acc = 0;
    this.alpha = 0;
  }
}
