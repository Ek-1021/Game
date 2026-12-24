/**
 * Look and timing of every effect (spec §9 leaves them to the implementer):
 * sizes in metres, times in seconds, light intensities in candela. Tuned
 * from screenshots; colours come from PAL.
 */
import { EXPLODER_BLAST, PISTOL, SPITTER, TANK_SLAM, type WeaponId } from '../../config/balance';

export const FX = {
  /** Muzzle height while aiming (the simulation's bullets fly at it). */
  gunHeight: PISTOL.shotHeight,
  /** fadeSec: a round that runs out of range shrinks into its end point and dims out over this long. */
  tracer: { length: 1.4, width: 0.045, max: 64, fadeSec: 0.14 },
  muzzle: {
    life: 0.06,
    size: 0.42,
    /**
     * Each gun's flash against the pistol's: the rifle's bigger (a longer
     * barrel, a heavier round), the shotgun's big (a 12-gauge shell), the
     * sniper's biggest of the rounds (its brake throws it wide), the minigun's
     * small (one barrel of six fires at a time), the rocket launcher's a big
     * burst at the tube's mouth, the flamethrower's only its pilot light (its
     * flames are the effect, beta 1.2).
     */
    scale: { pistol: 1, rifle: 1.3, shotgun: 1.6, sniper: 1.9, minigun: 1.1, rocket: 2.2, flamethrower: 0.35 } satisfies Record<
      WeaponId,
      number
    >,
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
  /** A critical hit (beta 1.1, A3): a bright hot glint over the blood, outward along the round. */
  crit: { count: 7, speed: [4, 9], life: [0.08, 0.18], size: [0.05, 0.08], stretch: 0.05 },
  /** A dodge (A2): a few pale streaks whipping off the survivor's side, at chest height. */
  dodge: { count: 8, height: 1.1, speed: [3, 6], life: [0.1, 0.2], size: [0.03, 0.05], stretch: 0.06 },
  /**
   * The Revive (A5): a green burst rising from the survivor, then green motes
   * drifting up off them (`auraPerSec`) for as long as the shield lasts.
   */
  revive: {
    burst: 46,
    speed: [2, 5.5],
    life: [0.5, 1.1],
    size: [0.05, 0.1],
    auraPerSec: 22,
    auraRadius: 0.45,
    auraSpeed: [0.6, 1.4],
    auraLife: [0.35, 0.7],
    auraSize: [0.035, 0.06],
  },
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
  shake: { hurt: 0.32, bossSwing: 0.55, bossStep: 0.28, bossStepRange: 22, blastHurt: 0.7 },
  /**
   * The Tank's slam (X5): a faint ring shows where the fists will land while
   * they rise, the street cracks where they hit (gone after crackSec), grit
   * and dust burst out over the blast, and the camera shakes, less farther off.
   */
  slam: {
    /** Ring and crack sizes are multiples of the slam's radius, which the event carries (a cheat can change it). */
    warnPerRadius: 2,
    warnStrength: 0.55,
    crackPerRadius: 1.7,
    crackSec: TANK_SLAM.crackSec,
    crackFade: 0.9,
    dust: { count: 34, speed: [2, 5.5], life: [0.5, 1.1], size: [0.09, 0.2] },
    chips: { count: 14, speed: [2.5, 6], life: [0.4, 0.8], size: [0.04, 0.08] },
    shake: 0.6,
    shakeRange: 22,
    stepShake: 0.14,
    stepRange: 14,
  },
  /**
   * An Exploder's blast (X6): a flash of light, a ball of fire and embers,
   * smoke that hangs a moment, gore, soot on the ground the size of the
   * blast, and a camera shake that fades with distance.
   */
  blast: {
    light: { intensity: 70, distance: 16, decay: 1.6, sec: 0.4, height: 1.2 },
    fire: { count: 40, speed: [2.5, 7], life: [0.25, 0.6], size: [0.12, 0.26] },
    embers: { count: 18, speed: [4, 9], life: [0.5, 1.1], size: [0.03, 0.05] },
    smoke: { count: 22, speed: [0.6, 2], life: [1, 1.8], size: [0.25, 0.5] },
    gore: { count: 26, speed: [2, 6], life: [0.5, 1], size: [0.06, 0.13] },
    scorchSize: 2 * EXPLODER_BLAST.radius * 0.8,
    scorchSec: 18,
    scorchFade: 6,
    shake: 0.75,
    shakeRange: 20,
  },
  /**
   * The rocket (B3): its body flies with a smoke trail left every `trailSpacing`
   * metres and a glow at its motor; leaving the tube, a back-blast of smoke and
   * fire out of the venturi behind the soldier.
   */
  rocket: {
    max: 8,
    trailSpacing: 0.25,
    trail: { speed: [0.2, 0.7], life: [0.6, 1.1], size: [0.1, 0.2] },
    motor: { perSec: 60, speed: [0.5, 1.5], life: [0.05, 0.12], size: [0.07, 0.12] },
    backblast: {
      /** How far behind the muzzle the venturi is: the tube's length (render/art/models/rocket.ts). */
      behind: 0.95,
      smoke: { count: 18, speed: [1.5, 4], life: [0.5, 1], size: [0.18, 0.36] },
      fire: { count: 10, speed: [3, 6], life: [0.08, 0.16], size: [0.1, 0.18] },
    },
  },
  /**
   * The flamethrower's flames (B4): each puff in flight sheds flame `perSec`
   * times a second, its size the puff's own radius, so the stream widens as
   * it goes; a puff that ends fades in a last lick.
   */
  flame: {
    perSec: 55,
    speed: [0.4, 1.4],
    life: [0.12, 0.26],
    /** Of the puff's radius. */
    size: [0.55, 0.95],
    rise: 2.5,
    smokeChance: 0.15,
    smoke: { speed: [0.4, 1], life: [0.4, 0.8], size: [0.12, 0.24] },
  },
  /** A zombie burning (B4): flames lick up its body `perSec` times a second while it burns. */
  burning: { perSec: 14, height: [0.5, 1.6], spread: 0.22, speed: [0.6, 1.6], life: [0.2, 0.45], size: [0.07, 0.15] },
  /**
   * The Napalm Rocket's fire (B3): flames over the burning ground, more on a
   * wider fire (`perSecPerM2`), a soot mark the size of the fire, and a fire
   * light so it lights the street at night.
   */
  napalm: {
    perSecPerM2: 5,
    speed: [0.6, 1.8],
    life: [0.3, 0.7],
    size: [0.12, 0.26],
    smokeChance: 0.2,
    smoke: { speed: [0.5, 1.2], life: [0.8, 1.5], size: [0.2, 0.4] },
    scorchSec: 6,
    scorchFade: 4,
  },
  /**
   * A burst (B1, B3) is drawn as an Exploder's blast (above), its fire, smoke
   * and soot grown or shrunk by its radius against the Exploder's.
   */
  burstShake: { rocket: 0.45, explosive: 0.15, powder: 0.18 },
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
  decals: { max: 160, cracks: 6, warnings: 4 },
  particles: { solid: 700, glow: 900 },
} as const;
