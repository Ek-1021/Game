/**
 * The only place colours are defined (art + UI). The look is a desaturated
 * night city; saturated colour is reserved for things that matter in play:
 * XP (light green), acid (turquoise), damage (red), fire/light (warm orange).
 */

export const PAL = {
  // ── ground ──────────────────────────────────────────────
  asphalt: 0x2b2f36,
  asphaltDark: 0x23272d,
  crosswalk: 0x8f8d86,
  sidewalk: 0x57534d,
  manhole: 0x2f3236,
  puddle: 0x1a2128,

  // ── buildings ───────────────────────────────────────────
  concrete: 0x787369,
  concreteDark: 0x5c5850,
  concreteLight: 0x918b80,
  brick: 0x6d4235,
  brickDark: 0x56342a,
  plaster: 0x8a7f70,
  plasterDark: 0x6c6457,
  windowDark: 0x12161b,
  windowGlass: 0x293640,
  shutter: 0x666a6e,
  awningTeal: 0x3b5655,
  signBoard: 0x3a3d40,
  rebar: 0x4a3a30,

  // ── props ───────────────────────────────────────────────
  metal: 0x5b6067,
  metalDark: 0x3a3e44,
  metalLight: 0x80868d,
  rust: 0x7a4a2c,
  rustDark: 0x5a3522,
  tire: 0x1b1c1f,
  glassCar: 0x1e2830,
  carPaints: [0x7a3b34, 0x3e5465, 0xb2a88f, 0x5c6a51, 0x878a8d, 0x30353a] as readonly number[],
  burnt: 0x1e1b19,
  burntRust: 0x5b3423,
  barrier: 0x8b877e,
  barrierStripe: 0xa4552f,
  cone: 0xc2632a,
  coneStripe: 0xd8d2c4,
  bench: 0x5a4332,
  trashBag: 0x1d2023,
  trashBagHi: 0x2b3035,
  dumpster: 0x34503f,
  hydrant: 0x8e3a2e,
  barrel: 0x4a4f45,
  rubble: 0x6b665d,
  rubbleDark: 0x4e4a43,
  paper: 0x9d978a,
  bumper: 0x26282b,
  headlight: 0xb4ae9e,
  taillight: 0x5a2421,
  glassBroken: 0x4a5761,
  lampLens: 0x5f5d55,
  signalRed: 0x3d1f1c,
  signalAmber: 0x403520,
  signalGreen: 0x1f3529,
  crack: 0x17191d,
  ember: 0xff6a2a,
  plank: 0x6a5642,

  // ── nature ──────────────────────────────────────────────
  grass: 0x37452c,
  dirt: 0x4a4034,
  foliage: 0x3d4f30,
  foliageDark: 0x2d3b25,
  foliageDry: 0x5c5634,
  bark: 0x45372a,
  deadWood: 0x59504a,
  water: 0x1c2a2c,
  stone: 0x7d786e,

  // ── survivor ────────────────────────────────────────────
  skin: 0xb88a6b,
  skinShadow: 0x8d664f,
  hair: 0x2a221d,
  beard: 0x3b2e26,
  jacket: 0x555b38,
  jacketDark: 0x42472b,
  jacketLight: 0x676d46,
  tee: 0x8a8985,
  pants: 0x35373b,
  pantsDark: 0x2a2c30,
  glove: 0x1f2022,
  boot: 0x5b3e2b,
  bootSole: 0x231b16,
  backpack: 0x6b5a3e,
  backpackDark: 0x4f4230,
  bedroll: 0x6a6450,
  strap: 0x2e2a24,
  holster: 0x222120,
  eye: 0x1a1512,

  // ── zombies (dark toxic green) ──────────────────────────
  zombieSkin: 0x41602a,
  zombieSkinDark: 0x2d4520,
  zombieSkinLight: 0x5b7d36,
  zombieEye: 0xd5e09a,
  zombieMouth: 0x16130f,
  zombieTeeth: 0xb7ad8c,
  zombieShirt: 0x8b887d,
  zombieShirtDark: 0x6c695f,
  zombiePants: 0x393a38,
  zombiePantsDark: 0x2c2d2b,
  zombieShoe: 0x2a241f,
  zombieBlood: 0x24331a,
  spitterHood: 0x4a4234,
  spitterHoodDark: 0x383226,
  spitterSac: 0x2fe6d6,
  spitterVein: 0x1aa89d,
  /** Runner (X4): paler, sinewy skin over bone, bleached spine ridges, torn jeans. */
  runnerSkin: 0x587a3a,
  runnerSkinDark: 0x3c5627,
  runnerBone: 0xc9bf9a,
  runnerJeans: 0x37475c,
  runnerJeansDark: 0x283546,
  /** Tank (X5): dark swollen hide, torn canvas overalls, an iron buckle. */
  tankSkin: 0x364d24,
  tankSkinDark: 0x263819,
  tankOveralls: 0x4c4434,
  tankOverallsDark: 0x372f23,
  tankIron: 0x55534e,
  /** Exploder (X6): sickly yellowed skin stretched over glowing boils. */
  exploderSkin: 0x6f7c3c,
  exploderSkinDark: 0x4c5628,
  exploderBoil: 0xff6a24,
  exploderBoilCore: 0xffc46a,

  // ── gun (Glock 17) ──────────────────────────────────────
  gunFrame: 0x25272a,
  gunSlide: 0x3b3e43,
  gunSlideEdge: 0x5a5e64,
  gunSight: 0xd8d2c4,

  // ── rifle (M4A1 Carbine) ────────────────────────────────
  // Black receiver, barrel and handguard; flat dark earth (sand-brown)
  // stock, grip and magazine, as in Eren's reference photo.
  rifleBlack: 0x232427,
  rifleFde: 0x8c7654,
  rifleFdeDark: 0x6c5b41,
  // ── shotgun (Combat Shotgun, beta 1.0) ──────────────────
  // All black, as in Eren's reference picture: a blued steel receiver and
  // barrel, black polymer stock and pump, the pump's grooves darker.
  shotgunSteel: 0x1f2023,
  shotgunPolymer: 0x2a2b2e,
  shotgunPolymerDark: 0x18191b,
  shotgunBead: 0xb9b4a6,
  // ── sniper rifle (beta 1.2) ─────────────────────────────
  // Sand chassis, stock, grip and scope, a black barrel, brake and magazine
  // floor, as in Eren's reference picture; the scope's lens a cold blue.
  sniperSand: 0xc6ad86,
  sniperSandDark: 0x9a8463,
  sniperBlack: 0x1e1f22,
  sniperLens: 0x8fc7d6,
  // ── minigun (beta 1.2) ──────────────────────────────────
  // A black housing and grips, dark gunmetal barrels, an olive-green ammunition
  // box under it, as in Eren's reference picture.
  minigunBlack: 0x1d1e20,
  minigunBarrel: 0x2f2b2a,
  minigunEdge: 0x3b3d41,
  minigunAmmo: 0x6e8761,
  minigunAmmoDark: 0x4c5f44,
  /** The red dot in the sight frame. */
  minigunDot: 0xe2402f,
  // ── rocket launcher (beta 1.2) ──────────────────────────
  // A tan tube and fittings, black grips and muzzle ring, a yellow band near
  // the muzzle, as in Eren's reference picture.
  rocketTan: 0xc79a68,
  rocketTanDark: 0x986f49,
  rocketBlack: 0x232325,
  rocketBand: 0xeec21a,
  /** The rocket in flight: an olive body, its motor's glow behind it. */
  rocketShell: 0x5a6142,
  // ── flamethrower (beta 1.2) ─────────────────────────────
  // Olive tanks, frame and wand, a black hose, yellow stencilled numbers, as
  // in Eren's reference picture.
  flameOlive: 0x7b7d52,
  flameOliveDark: 0x585a3a,
  flameHose: 0x262626,
  flameStencil: 0xd6a524,
  flameSteel: 0x55585c,
  // ── military drum (M4A1 attachment, beta 1.0) ───────────
  // Black polymer drum with a smoked window, as in Eren's reference picture.
  drumBlack: 0x1c1d20,
  drumEdge: 0x34363a,

  // ── supply crate and loot (U2) ──────────────────────────
  // Olive-drab wood with darker frame boards and a stencil-yellow star, as in
  // Eren's reference photo; a colour per kind of loot tells them apart at a
  // glance: its glow on the street and its sparkle.
  crateOlive: 0x4b5632,
  crateOliveDark: 0x394226,
  crateStar: 0xd9b23a,
  /** Medic's bag. */
  lootMedkit: 0x3f7d4a,
  /** Ammo can (damage boost): its red band. */
  lootRed: 0xb83a2e,
  /** Taped magazines (fire rate boost): yellow tape. */
  lootTape: 0xe8c23a,
  /** Magnet: a soft violet, used by nothing else. */
  lootMagnet: 0x8f7fd6,
  /** Level up: brass insignia. */
  lootRank: 0xffa04a,
  /** A gun: plain warm white. */
  lootGun: 0xe9e3d2,
  /**
   * The freeze: rime on the zombies, the ice on the screen's edges, the cold
   * air. Pale and nearly grey, so that it is never taken for spit (turquoise).
   */
  frost: 0xd3e1ee,
  frostDeep: 0x7f9ab4,
  /** What the world's light is tinted with while everything is frozen. */
  frostLight: 0x9fc0ea,

  // ── gameplay accents ────────────────────────────────────
  xp: 0xa6f05a,
  xpCore: 0xeaffcf,
  acid: 0x2fe6d6,
  acidCore: 0xd8fffb,
  /** Acid glint colour at the end of its life (fades into the night). */
  acidDeep: 0x0b4f4a,
  /** Acid puddle glow on the street. */
  acidPool: 0x19a89c,
  /** Fresh zombie blood spray (wet, catches light) and the stain it leaves. */
  zombieBloodWet: 0x56772a,
  zombieBloodStain: 0x2a3b19,
  /** Grit kicked up by the boss's stomp. */
  dust: 0x6b6358,
  /** The crack a Tank's slam leaves in the street (X5). */
  slamCrack: 0x0c0d0f,
  /** Soot an Exploder's blast leaves on the ground, and its smoke (X6). */
  scorch: 0x15120f,
  smoke: 0x3a3631,
  /** The blast's fire: bright core to deep ember. */
  blastCore: 0xfff0c2,
  blastFire: 0xff7a2a,
  /** The faint ring where a Tank's fists will land. */
  slamWarn: 0xff5030,
  muzzle: 0xffd27a,
  tracer: 0xffe3ab,
  spark: 0xffc070,
  hurt: 0xe5484d,
  lampWarm: 0xffb25e,
  fire: 0xff8a3d,
  /** Warm light carried around the survivor (night readability). */
  playerLight: 0xffc58a,
  /** Emissive colour a zombie blinks when hit. */
  hitFlash: 0xfff2e6,
  /** The faint outline of a Runner gone stealthy (the cheat, Y4): cold, like the night air. */
  ghostRim: 0x9fb4c8,
  /** The night's cone of sight (Y7): the warm cast of a torch on what the soldier sees. */
  nightCone: 0xffd9a8,
  /** Contact shadow under characters. */
  blobShadow: 0x05070c,

  // ── sky & light ─────────────────────────────────────────
  sky: 0x0f141e,
  fog: 0x131923,
  hemiSky: 0x8090b8,
  hemiGround: 0x2a241d,
  moon: 0xc6d2ea,
  dawnSky: 0x6b5b6c,
  dawnFog: 0x7e6a62,
  dawnHemiSky: 0xd9ab86,
  dawnSun: 0xffc48a,

  // ── model lab (developer tool) studio light ─────────────
  labSky: 0x2a2e35,
  labGround: 0x3a3e45,
  labLight: 0xffffff,
  labLightGround: 0x444444,

  // ── debug drawing (developer tool, ?debug) ──────────────
  /** Collision outlines (C key): a colour nothing in the night city uses. */
  debugCollider: 0xff3df0,
} as const;

/** UI tokens, exported to CSS custom properties at startup. */
export const UI = {
  bg: '#0f1218',
  ink: '#0b0d11',
  panel: 'rgba(16, 19, 25, 0.88)',
  panelSolid: '#161a21',
  panelRaised: '#1d222b',
  line: 'rgba(236, 230, 216, 0.12)',
  lineStrong: 'rgba(236, 230, 216, 0.28)',
  text: '#ece6d8',
  textDim: '#a29d91',
  textFaint: '#6f6b63',
  xp: '#a6f05a',
  xpDim: '#4c6b2a',
  hp: '#e5484d',
  hpDim: '#5a1f22',
  acid: '#2fe6d6',
  warm: '#ffb25e',
  /** Sodium light at low strength: selected-option wash, focus halo. */
  warmDim: 'rgba(255, 178, 94, 0.16)',
  brass: '#c9a66b',
  /** Supply crates: the stencil-yellow star on the olive lid, and the olive under it. */
  supply: '#f2c84b',
  supplyOlive: '#3d4a2c',
  /** Card rarities (U7, ruling U7-3), most common first: grey, green, blue, cyan, purple, orange-gold. */
  rarityCommon: '#b4afa3',
  rarityUncommon: '#6fcf6a',
  rarityRare: '#4f9dff',
  rarityVeryRare: '#35d4e6',
  rarityEpic: '#b57bff',
  rarityLegendary: '#ffa531',
  /** Darkening behind menus and cards so text reads over the city. */
  scrim: 'rgba(11, 13, 17, 0.9)',
  scrimSoft: 'rgba(11, 13, 17, 0.62)',
  /** Laid over a map's picture (multiplied) while the night is picked for it. */
  mapNight: '#6579ad',
  /** Text shadow for HUD numbers over the 3D view. */
  shadow: 'rgba(5, 6, 8, 0.9)',
  /** Touch joystick ring and knob. */
  stickBase: 'rgba(236, 230, 216, 0.1)',
  stickKnob: 'rgba(236, 230, 216, 0.5)',
} as const;

export function hexToCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/**
 * Multipliers over the city's painted surfaces (1 = as painted, linear), so one picture of plaster
 * serves houses of every colour.
 */
export const CITY_TINTS = {
  /** Faded house paints: straw, cream, salmon, pale blue, sea grey, grey. */
  paints: [
    [1.08, 0.96, 0.74],
    [1.1, 1.04, 0.93],
    [1.02, 0.82, 0.75],
    [0.78, 0.87, 0.95],
    [0.74, 0.83, 0.83],
    [0.88, 0.87, 0.86],
  ],
  /** Brick and concrete: as they are, warmer, cooler. */
  masonry: [
    [1, 1, 1],
    [1.04, 0.99, 0.93],
    [0.94, 0.97, 1.02],
  ],
  /** The tops of the walls of a building opened to look inside. */
  section: [1.12, 1.07, 0.98],
  /** Wallpapers and wall paints of the rooms. */
  rooms: [
    [1.15, 0.92, 0.88],
    [0.84, 0.98, 1.12],
    [1.2, 1.08, 0.78],
    [1.12, 1.1, 1.04],
    [0.95, 0.88, 1.02],
    [1.05, 0.98, 0.86],
  ],
  /** Awnings: oxblood, sea green, mustard, grey. */
  cloths: [
    [0.62, 0.36, 0.32],
    [0.42, 0.55, 0.57],
    [0.74, 0.62, 0.38],
    [0.62, 0.62, 0.6],
  ],
  stone: [1, 0.98, 0.95],
  roadPaint: [0.95, 0.88, 0.68],
} as const;
