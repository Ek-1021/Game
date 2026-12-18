/**
 * Look and timing of every effect (spec §9 leaves them to the implementer):
 * sizes in metres, times in seconds, light intensities in candela. Tuned
 * from screenshots; colours come from PAL.
 */
import { PISTOL, SPITTER } from '../../config/balance';

export const FX = {
  /** Muzzle height while aiming (the simulation's bullets fly at it). */
  gunHeight: PISTOL.shotHeight,
  /** fadeSec: a round that runs out of range shrinks into its end point and dims out over this long. */
  tracer: { length: 1.4, width: 0.045, max: 64, fadeSec: 0.14 },
  muzzle: {
    life: 0.06,
    size: 0.42,
    /** The rifle's flash is this much bigger: a longer barrel, a heavier round. */
    rifleScale: 1.3,
    light: { intensity: 16, distance: 9, decay: 1.6 },
  },
  /** Sparks where a bullet hits a wall, car or the ground. */
  sparks: { count: 9, speed: [3, 8], life: [0.1, 0.28], size: [0.03, 0.05], stretch: 0.035, gravity: 9 },
  blood: {
    hitCount: 8,
    deathCount: 22,
    speed: [1.2, 3.8],
    life: [0.35, 0.75],
    size: [0.05, 0.12],
    gravity: 13,
    hitStainChance: 0.35,
    hitStainSize: 0.45,
    deathStainSize: 1.15,
    stainLife: 16,
    stainFade: 5,
  },
  orb: { height: 0.5, bob: 0.08, bobRate: 3.4, spin: 2.2, size: 0.17, maxGrow: 1.8, glowRadius: 0.42, glowStrength: 0.42 },
  /** Light-green glints when XP is picked up. */
  pickup: { count: 6, speed: [1, 2.4], life: [0.25, 0.45], size: [0.04, 0.07] },
  /**
   * Supply crate: drops in from `dropHeight` over `dropSec` (falling, then a
   * small settle), blinks `flash` bright when hit and leans away from the
   * round; a soft yellow pool under it keeps it findable at night.
   */
  crate: {
    dropSec: 0.55,
    dropHeight: 7,
    settleSec: 0.18,
    settleDip: 0.06,
    flash: 0.55,
    hitLean: 0.07,
    glowRadius: 1.15,
    glowStrength: 0.14,
    glowPulse: 0.25,
    chips: { count: 7, speed: [1.5, 4], life: [0.35, 0.7], size: [0.03, 0.06] },
    planks: { count: 26, speed: [2, 6], life: [0.7, 1.3], size: [0.06, 0.14] },
    dust: { count: 14, speed: [0.8, 2.2], life: [0.5, 1], size: [0.08, 0.16] },
  },
  /**
   * Loot: hovers, spins and bobs over a glow pool in its kind's colour, drawn
   * `scale` × its real size so the kind reads from the game camera.
   */
  loot: { scale: 1.7, height: 0.4, bob: 0.07, bobRate: 2.6, spin: 1.6, pop: 0.3, glowRadius: 0.75, glowStrength: 0.4, burst: 16 },
  spit: {
    /** Height the spit leaves the spitter's mouth (shared with the simulation). */
    mouthHeight: SPITTER.mouthHeight,
    /** Extra height at the top of the arc (shared with the simulation). */
    arc: SPITTER.arc,
    size: 0.23,
    /** Ground distance between two trail glints (m). */
    trailSpacing: 0.16,
    /** Shadow under the glob in flight: radius on the ground and darkness. */
    shadow: 0.32,
    shadowOpacity: 0.55,
    splashCount: 16,
    stainSize: 1.1,
    stainLife: 3.2,
    stainFade: 1.4,
  },
  lamps: {
    street: { intensity: 22, distance: 13, decay: 1.4, pool: 6.5, poolStrength: 0.22 },
    fire: { intensity: 14, distance: 9, decay: 1.5, pool: 4, poolStrength: 0.3, height: 1.3, flicker: 0.28 },
    /** Most ground glow pools drawn at once. */
    maxPools: 64,
  },
  shake: { hurt: 0.32, bossSwing: 0.55, bossStep: 0.28, bossStepRange: 22 },
  vignette: {
    /** Flare per fraction of max HP lost. */
    perDamage: 4,
    max: 0.85,
    /** Flare lost per second. */
    decay: 1.1,
    /** Below this HP fraction a faint pulse stays on. */
    lowHp: 0.3,
    lowPulse: 0.35,
    pulseRate: 5.5,
  },
  decals: { max: 160 },
  particles: { solid: 700, glow: 900 },
} as const;
