/**
 * How cold it is while a crate's freeze lasts: 0 before it, quickly up to 1,
 * and back down over the freeze's last seconds, so that the thaw is seen
 * coming. Everything the freeze looks like follows this one value: the rime on
 * the zombies, the ice on the screen, the light, the frozen street.
 *
 * It runs on the simulation's clock, so it stands still with the game.
 */
import type { Run } from '../../sim/run';
import { FX } from './fx-config';

export class Cold {
  /** 0..1. */
  value = 0;

  reset(): void {
    this.value = 0;
  }

  /** Follows the freeze over `dt` seconds of the run; `growSec` is how long it takes to get cold. */
  update(run: Run, dt: number, growSec: number): number {
    const F = FX.freeze;
    const goal = Math.min(1, run.boosts.freeze / F.thawSec);
    if (goal > this.value) this.value = Math.min(goal, this.value + dt / growSec);
    else this.value = Math.max(goal, this.value - (2 * dt) / F.thawSec);
    return this.value;
  }
}
