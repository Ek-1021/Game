/**
 * The arc spit flies along, shared by the simulation (what it hits) and the
 * renderer (where it is drawn). Progress p runs 0 at the mouth to 1 on landing.
 */
import { SPITTER } from '../config/balance';
import type { Flight } from './colliders';

/** Height of a spit at flight progress `p` over ground at `groundY` (m). */
export function spitHeight(p: number, groundY: number): number {
  const mouth = SPITTER.mouthHeight;
  return mouth + (groundY - mouth) * p + 4 * SPITTER.arc * p * (1 - p);
}

/**
 * Height along one step of a spit's flight, from progress p0 to p0 + dp, as
 * h(t) = h0 + h1 t + h2 t² for t in 0..1. The simulation flies spit over level
 * ground: the 5 cm of a sidewalk is ignored.
 */
export function spitFlight(p0: number, dp: number): Flight {
  const m = SPITTER.mouthHeight;
  const a = SPITTER.arc;
  // spitHeight(p, 0) = m + (4a - m) p - 4a p², with p = p0 + dp t.
  return {
    h0: spitHeight(p0, 0),
    h1: (4 * a - m) * dp - 8 * a * p0 * dp,
    h2: -4 * a * dp * dp,
  };
}
