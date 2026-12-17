/**
 * Red screen-edge vignette for damage: flares in proportion to the share of
 * health lost and fades; below FX.vignette.lowHp a faint pulse stays on as a
 * warning. Pure state (no DOM); the view writes `value` to an overlay.
 */
import { FX } from './fx-config';

export class DamageVignette {
  private flare = 0;
  private pulse = 0;

  get value(): number {
    return Math.min(FX.vignette.max, this.flare + this.pulse);
  }

  hit(amount: number, maxHp: number): void {
    const V = FX.vignette;
    this.flare = Math.min(V.max, this.flare + (V.perDamage * Math.max(0, amount)) / Math.max(1, maxHp));
  }

  update(dt: number, hpFraction: number, time: number): void {
    const V = FX.vignette;
    this.flare = Math.max(0, this.flare - V.decay * dt);
    if (hpFraction < V.lowHp && hpFraction > 0) {
      const depth = 1 - hpFraction / V.lowHp;
      this.pulse = V.lowPulse * (0.35 + 0.65 * depth) * (0.5 + 0.5 * Math.sin(time * V.pulseRate));
    } else {
      this.pulse = 0;
    }
  }

  reset(): void {
    this.flare = 0;
    this.pulse = 0;
  }
}
