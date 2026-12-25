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
  orb: { height: 0.5, bob: 0.08, bobRate: 3.4, spin: 2.2, size: 0.17, maxGrow: 1.8, /** A crit orb's size over a plain one's of the same XP. */ critSize: 1.2, glowRadius: 0.42, glowStrength: 0.42 },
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
   * Loot: hovers, turns (or sways by `sway` rad, where it has a right way up)
   * and bobs over a glow pool in its kind's colour, drawn `scale` × its real
   * size so the kind reads from the game camera.
   */
  loot: { scale: 1.9, height: 0.4, bob: 0.07, bobRate: 2.6, spin: 1.1, sway: 0.42, swayRate: 1.5, pop: 0.3, glowRadius: 0.75, glowStrength: 0.4, burst: 16 },
  /**
   * A crate's freeze. Everything grows cold in `growSec` and thaws over the
   * freeze's last `thawSec`, so that its end is seen coming; for the last
   * `shiverSec` the zombies strain against the ice.
   */
  freeze: {
    growSec: 0.35,
    thawSec: 1.5,
    shiverSec: 0.7,
    /** How far a straining body is shaken from its place (m). */
    shiver: 0.022,
    /** How fast a zombie shot dead in the ice loses its rime (per second). */
    corpseThaw: 0.35,
    /** How far the world's light turns to PAL.frostLight, and how much brighter it gets with it. */
    light: { mix: 0.5, lift: 0.12 },
    screen: {
      /** The ice reaches this share of the screen's shorter side from each edge, within these bounds (CSS pixels). */
      share: 0.21,
      /** On an upright screen, whose sides are where the zombies are lost from sight first. */
      uprightShare: 0.14,
      depth: [48, 190],
      growSec: 0.75,
      /** Share of the ice that comes at once; the rest creeps on over `creepSec`. */
      quick: 0.72,
      creepSec: 4,
      opacity: 0.74,
      mist: 0.3,
      /** Share of it left along the top, where the clock and the counters are read. */
      top: 0.62,
      nightDim: 0.42,
    },
    ground: { radius: 6.5, growSec: 0.9, opacity: 0.8 },
    /** The cold bursting out of the bottle: a ring of light, vapour rolling over the street, glints of ice. */
    ring: { from: 0.4, to: 9, sec: 0.75, strength: 0.28 },
    vapour: { count: 22, out: [2.5, 7], up: [0.05, 0.4], life: [1, 1.9], size: [0.5, 1.7], opacity: 0.34, drag: 2.4 },
    glints: { count: 30, speed: [3, 9], life: [0.25, 0.6], size: [0.03, 0.06], stretch: 0.04 },
    /** Vapour off the frozen, `perSec` for all of them together, however many there are. */
    smoke: { perSec: 9, reach: 11, out: [0.05, 0.2], up: [-0.12, 0.05], life: [1, 1.8], size: [0.18, 0.5], opacity: 0.2 },
    /** The survivor's breath, one puff every so many seconds. */
    breath: { every: 1.5, height: 1.62, ahead: 0.3, count: 2, out: [0.05, 0.25], up: [0.15, 0.35], life: [0.7, 1.1], size: [0.07, 0.3], opacity: 0.3 },
    /** A zombie shot dead in the ice, and the ice falling off those that live when it breaks. */
    chips: { count: 9, speed: [1.5, 4.5], life: [0.4, 0.8], size: [0.03, 0.075], gravity: 11 },
    /** Most zombies that shed ice when the freeze ends: the nearest ones. */
    breakBodies: 24,
  },
  /** The magnet: a ring drawn in over the street, and a streak behind every orb that races in. */
  magnet: {
    ring: { from: 10, to: 0.5, sec: 0.6, strength: 0.5 },
    streak: { width: 0.17, perSpeed: 0.075, length: [0.35, 2.4], strength: 0.75 },
  },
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
    flood: { intensity: 30, distance: 17, decay: 1.35, pool: 8.5, poolStrength: 0.26 },
    fire: { intensity: 14, distance: 9, decay: 1.5, pool: 4, poolStrength: 0.3, height: 1.3, flicker: 0.28 },
  },
  /**
   * The fires in the city's barrels: a flame's card (m) with its foot `mouth`
   * above the ground, sparks and a little smoke over it, for the barrels
   * within `reach` of the survivor.
   */
  barrel: {
    max: 6,
    reach: 32,
    mouth: 0.7,
    width: 0.78,
    height: 1.25,
    sparks: { perSec: 5, speed: [0.9, 2.1], life: [0.5, 1.1], size: [0.012, 0.026] },
    smoke: { perSec: 1.6, out: [0, 0.12], up: [0.7, 1.1], life: [1.2, 2], size: [0.12, 0.5], opacity: 0.16 },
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
   * The powder keg challenge: every zombie that dies goes off, dozens in a
   * chain. Each burst is small and soft; the denser they come (a load that
   * dies away with `loadSec`), the less each one throws, down to `least` of it. The flash comes at
   * most every `flashSec` (no strobing) and a chain never shakes the camera
   * harder than its strongest burst.
   */
  powder: {
    loadSec: 0.4,
    /** How much each burst still in the air takes from the next one. */
    thin: 0.12,
    least: 0.4,
    /** Its fireball: a hot core inside a wider orange one (an opacity over 1 closes the puff's ragged holes). */
    ball: { count: 1, out: [0, 0.2], up: [0.6, 1.2], life: [0.26, 0.36], size: [0.4, 1.35], opacity: 2.2 },
    core: { count: 1, out: [0, 0.1], up: [0.6, 1], life: [0.12, 0.18], size: [0.3, 0.8], opacity: 2.4 },
    fire: { count: 12, speed: [2, 6], life: [0.14, 0.34], size: [0.08, 0.17] },
    embers: { count: 6, speed: [3, 7], life: [0.25, 0.6], size: [0.025, 0.04] },
    smoke: { count: 2, out: [0.2, 0.7], up: [0.4, 0.9], life: [0.6, 1.1], size: [0.35, 1], opacity: 0.4 },
    /** Its soot, laid only while the load is light: a chain must not wipe every stain off the street. */
    scorch: { size: 1.3, sec: 7, fade: 3, maxLoad: 2 },
    flash: { share: 0.4, sec: 0.28 },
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
  /** Billboards of soft air (cold vapour, breath, powder smoke). */
  mist: 128,
  decals: { max: 160, cracks: 6, warnings: 4 },
  particles: { solid: 700, glow: 900 },
} as const;
