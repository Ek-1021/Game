/**
 * Every sound effect, synthesised with Web Audio nodes. A recipe builds one
 * voice from oscillators, noise and filters, starts it at `v.t` and returns
 * how long it rings. Zombie voices, the heartbeat and the loops are real
 * recordings (samples.ts); their recipes here play until those have loaded.
 *
 * Frequencies are in Hz, times in seconds from the voice's start; `v.rate`
 * scales every pitch (1 = as written).
 */

export const SFX_NAMES = [
  'pistol',
  'rifle',
  'shotgun',
  'sniper',
  'minigun',
  'rocket',
  'flamethrower',
  'refuel',
  'ignite',
  'pump',
  'shellIn',
  'equip',
  'reloadOut',
  'reloadIn',
  'moan',
  'hit',
  'ricochet',
  'death',
  'spitCharge',
  'spitFire',
  'acidSizzle',
  'hurt',
  'xp',
  'levelUp',
  'cardPick',
  'reroll',
  'menu',
  'bossRoar',
  'bossStep',
  'runnerShriek',
  'tankGrowl',
  'tankSlam',
  'explosion',
  'victory',
  'defeat',
  'radio',
  'woodHit',
  'woodBreak',
  'loot',
  'raceGun',
  'badge',
  'lootGun',
  'lootRank',
  'magnet',
  'freeze',
  'thaw',
  'powder',
  'dodge',
  'crit',
  'revive',
  'heartbeat',
] as const;

export type SfxName = (typeof SFX_NAMES)[number];

export interface PlayOptions {
  /** Multiplies the sound's own mix level (0..1+). */
  volume?: number;
  /** Pitch / playback-rate multiplier (1 = as written). */
  pitch?: number;
  /** Stereo position −1 (left) … 1 (right). */
  pan?: number;
  /** Seconds to wait before it starts. */
  delay?: number;
}

/** Mix level of each sound before the player's volume. */
export const MIX: Readonly<Record<SfxName, number>> = {
  pistol: 0.5,
  rifle: 0.52,
  shotgun: 0.6,
  sniper: 0.62,
  minigun: 0.27,
  rocket: 0.66,
  flamethrower: 0.42,
  refuel: 0.36,
  ignite: 0.5,
  pump: 0.4,
  shellIn: 0.3,
  equip: 0.42,
  reloadOut: 0.34,
  reloadIn: 0.4,
  moan: 0.15,
  hit: 0.38,
  ricochet: 0.22,
  death: 0.2,
  spitCharge: 0.3,
  spitFire: 0.75,
  acidSizzle: 0.26,
  hurt: 0.95,
  xp: 0.24,
  levelUp: 0.42,
  cardPick: 0.38,
  reroll: 0.36,
  menu: 0.22,
  bossRoar: 0.44,
  bossStep: 0.6,
  runnerShriek: 0.2,
  tankGrowl: 0.38,
  tankSlam: 0.7,
  explosion: 0.75,
  victory: 0.5,
  defeat: 0.5,
  radio: 0.3,
  woodHit: 0.34,
  woodBreak: 0.5,
  loot: 0.38,
  raceGun: 0.4,
  badge: 0.42,
  lootGun: 0.46,
  lootRank: 0.62,
  magnet: 0.5,
  freeze: 0.55,
  thaw: 0.68,
  powder: 0.58,
  dodge: 0.34,
  crit: 0.3,
  revive: 0.55,
  heartbeat: 0.24,
};

/** Copies of one sound that may ring at once; extra requests are dropped. */
export const MAX_VOICES: Readonly<Record<SfxName, number>> = {
  pistol: 5,
  rifle: 6,
  shotgun: 3,
  sniper: 2,
  minigun: 8,
  rocket: 2,
  flamethrower: 3,
  refuel: 1,
  ignite: 2,
  pump: 2,
  shellIn: 2,
  equip: 1,
  reloadOut: 1,
  reloadIn: 1,
  // A horde's three voices beside the two that may still ring from before it (one a second at most).
  moan: 5,
  hit: 6,
  ricochet: 3,
  death: 5,
  spitCharge: 3,
  spitFire: 3,
  acidSizzle: 3,
  hurt: 2,
  xp: 5,
  levelUp: 1,
  cardPick: 2,
  reroll: 1,
  menu: 3,
  bossRoar: 2,
  bossStep: 3,
  runnerShriek: 2,
  tankGrowl: 2,
  tankSlam: 2,
  explosion: 3,
  victory: 1,
  defeat: 1,
  radio: 1,
  woodHit: 3,
  woodBreak: 1,
  loot: 2,
  raceGun: 1,
  badge: 1,
  lootGun: 1,
  lootRank: 1,
  magnet: 1,
  freeze: 1,
  thaw: 1,
  powder: 5,
  dodge: 2,
  crit: 4,
  revive: 1,
  heartbeat: 2,
};

/**
 * How much a sound matters to the player. When every voice is taken, a new
 * sound takes the place of the oldest one that matters less. FRONT sounds
 * always play and are not lowered when the survivor is hurt.
 */
export const FRONT = 3;
const CROWD = 0;
const GUNS = 1;
const THREAT = 2;
export const PRIORITY: Readonly<Record<SfxName, number>> = {
  pistol: GUNS,
  rifle: GUNS,
  shotgun: GUNS,
  sniper: GUNS,
  minigun: GUNS,
  rocket: GUNS,
  flamethrower: GUNS,
  refuel: GUNS,
  ignite: GUNS,
  pump: GUNS,
  shellIn: GUNS,
  equip: GUNS,
  reloadOut: GUNS,
  reloadIn: GUNS,
  moan: CROWD,
  hit: CROWD,
  ricochet: CROWD,
  death: CROWD,
  spitCharge: THREAT,
  spitFire: THREAT,
  acidSizzle: CROWD,
  hurt: FRONT,
  xp: CROWD,
  levelUp: FRONT,
  cardPick: FRONT,
  reroll: FRONT,
  menu: FRONT,
  bossRoar: THREAT,
  bossStep: THREAT,
  runnerShriek: THREAT,
  tankGrowl: THREAT,
  tankSlam: THREAT,
  explosion: THREAT,
  victory: FRONT,
  defeat: FRONT,
  radio: THREAT,
  woodHit: CROWD,
  woodBreak: GUNS,
  loot: THREAT,
  raceGun: THREAT,
  badge: FRONT,
  lootGun: THREAT,
  lootRank: THREAT,
  magnet: THREAT,
  freeze: THREAT,
  thaw: THREAT,
  powder: GUNS,
  dodge: THREAT,
  crit: CROWD,
  revive: FRONT,
  heartbeat: FRONT,
};

/** Shared noise for one AudioContext. */
export interface NoiseBank {
  white: AudioBuffer;
  /** Brown (integrated) noise: rumble and breath. */
  brown: AudioBuffer;
}

/** What a recipe builds with. */
export interface Voice {
  readonly ctx: AudioContext;
  /** Voice input: volume and pan are already applied after it. */
  readonly out: AudioNode;
  readonly t: number;
  readonly rate: number;
  readonly noise: NoiseBank;
  /** Uniform random 0..1 (variety between copies). */
  readonly rnd: () => number;
  /** Called once per source the recipe starts (cleanup bookkeeping). */
  readonly track: (src: AudioScheduledSourceNode) => void;
}

export type Recipe = (v: Voice) => number;

/** Smallest level an exponential ramp may reach (it cannot reach 0). */
const QUIET = 0.0001;

/** Two seconds of white and brown noise from a fixed seed. */
export function makeNoise(ctx: AudioContext, rnd: () => number): NoiseBank {
  const len = Math.floor(ctx.sampleRate * 2);
  const white = ctx.createBuffer(1, len, ctx.sampleRate);
  const brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const w = white.getChannelData(0);
  const b = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const r = rnd() * 2 - 1;
    w[i] = r;
    last = (last + 0.02 * r) / 1.02;
    b[i] = last * 3.5;
  }
  return { white, brown };
}

// ── building blocks ─────────────────────────────────────────────────────────

function gainNode(v: Voice, level = 1): GainNode {
  const g = v.ctx.createGain();
  g.gain.setValueAtTime(level, v.t);
  return g;
}

/** Attack to `peak` in `attack` s, then an exponential fall over `decay` s. */
function envelope(g: GainNode, t: number, attack: number, peak: number, decay: number): void {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(QUIET, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(QUIET, t + attack + decay);
}

function filter(v: Voice, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = v.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, v.t);
  f.Q.setValueAtTime(q, v.t);
  return f;
}

function osc(v: Voice, type: OscillatorType, freq: number, start: number, dur: number): OscillatorNode {
  const o = v.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  o.start(start);
  o.stop(start + dur);
  v.track(o);
  return o;
}

function noise(v: Voice, kind: keyof NoiseBank, start: number, dur: number): AudioBufferSourceNode {
  const s = v.ctx.createBufferSource();
  s.buffer = v.noise[kind];
  s.loop = true;
  // A random offset so two copies never sound identical.
  s.start(start, v.rnd() * 1.5);
  s.stop(start + dur);
  v.track(s);
  return s;
}

/** Connects nodes in a row and returns the last. */
function chain(...nodes: AudioNode[]): AudioNode {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i]!.connect(nodes[i + 1]!);
  return nodes[nodes.length - 1]!;
}

/** A low-frequency oscillator wobbling `param` by ±depth. */
function lfo(v: Voice, param: AudioParam, rate: number, depth: number, dur: number, type: OscillatorType = 'sine'): void {
  const o = osc(v, type, rate, v.t, dur);
  const g = gainNode(v, depth);
  o.connect(g);
  g.connect(param);
}

/** Soft clipper for grit. */
function drive(v: Voice, amount: number): WaveShaperNode {
  const n = 256;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  const s = v.ctx.createWaveShaper();
  s.curve = curve;
  s.oversample = '2x';
  return s;
}

/** One enveloped tone into the voice. */
function tone(v: Voice, type: OscillatorType, freq: number, start: number, attack: number, peak: number, decay: number): OscillatorNode {
  const o = osc(v, type, freq, start, attack + decay + 0.05);
  const g = gainNode(v, 0);
  envelope(g, start, attack, peak, decay);
  chain(o, g, v.out);
  return o;
}

/** One enveloped noise burst through a filter into the voice. */
function burst(v: Voice, kind: keyof NoiseBank, type: BiquadFilterType, freq: number, q: number, start: number, attack: number, peak: number, decay: number): BiquadFilterNode {
  const n = noise(v, kind, start, attack + decay + 0.05);
  const f = filter(v, type, freq, q);
  f.frequency.setValueAtTime(freq, start);
  const g = gainNode(v, 0);
  envelope(g, start, attack, peak, decay);
  chain(n, f, g, v.out);
  return f;
}

// ── recipes ─────────────────────────────────────────────────────────────────

const pistol: Recipe = (v) => {
  const { t, rate: r } = v;
  // Crack: bright noise, gone in a tenth of a second.
  const crack = burst(v, 'white', 'bandpass', 2400 * r, 0.9, t, 0.001, 1, 0.09);
  crack.frequency.exponentialRampToValueAtTime(900 * r, t + 0.09);
  // Snap: the sharp edge that makes it a gun and not a knock.
  burst(v, 'white', 'highpass', 4200 * r, 0.7, t, 0.0005, 0.6, 0.03);
  // Body: a falling thump.
  const body = tone(v, 'sine', 170 * r, t, 0.002, 0.9, 0.12);
  body.frequency.exponentialRampToValueAtTime(48 * r, t + 0.1);
  // Mechanical click of the slide.
  tone(v, 'square', 3100 * r, t + 0.004, 0.001, 0.08, 0.02);
  // Short street echo.
  burst(v, 'brown', 'lowpass', 900 * r, 0.5, t + 0.02, 0.01, 0.3, 0.35);
  return 0.45;
};

/**
 * Carbine shot: a sharper, brighter crack than the pistol's, a deeper thump,
 * the short metallic ring of the buffer spring, and a longer street echo.
 */
const rifle: Recipe = (v) => {
  const { t, rate: r } = v;
  // No two rounds alike: in automatic fire an exact repeat sounds like a drum machine.
  const bright = 0.8 + v.rnd() * 0.45;
  const weight = 0.85 + v.rnd() * 0.3;
  const crack = burst(v, 'white', 'bandpass', 3200 * r * bright, 0.8, t, 0.0008, 1, 0.075);
  crack.frequency.exponentialRampToValueAtTime(1100 * r, t + 0.075);
  const body = tone(v, 'sine', 140 * r * weight, t, 0.002, 1, 0.16);
  body.frequency.exponentialRampToValueAtTime(42 * r, t + 0.13);
  burst(v, 'brown', 'lowpass', 420 * r * weight, 0.6, t, 0.002, 0.7, 0.12);
  // Bolt carrier and buffer spring: a quick ring a moment after the crack.
  tone(v, 'triangle', 2650 * r, t + 0.012, 0.001, 0.07, 0.06);
  tone(v, 'square', 3600 * r, t + 0.006, 0.001, 0.06, 0.015);
  burst(v, 'brown', 'lowpass', 800 * r, 0.5, t + 0.025, 0.012, 0.36, 0.5);
  return 0.6;
};

/**
 * Pump-action 12 gauge (beta 1.0): a deep boom with a long low body and a
 * wide street echo, heavier than the rifle's crack, then the pump racked back
 * and forward for the next shell.
 */
const shotgun: Recipe = (v) => {
  const { t, rate: r } = v;
  const crack = burst(v, 'white', 'bandpass', 1800 * r, 0.7, t, 0.001, 1, 0.12);
  crack.frequency.exponentialRampToValueAtTime(600 * r, t + 0.12);
  const body = tone(v, 'sine', 110 * r, t, 0.002, 1, 0.26);
  body.frequency.exponentialRampToValueAtTime(34 * r, t + 0.22);
  burst(v, 'brown', 'lowpass', 520 * r, 0.6, t, 0.004, 0.9, 0.3);
  burst(v, 'brown', 'lowpass', 700 * r, 0.5, t + 0.04, 0.02, 0.45, 0.8);
  rack(v, t + 0.34);
  return 1.0;
};

/**
 * Sniper shot (beta 1.2): the hardest crack of the guns, a deep thump with a
 * long body, the brake's blast and a long rolling echo, then the bolt worked:
 * lifted back and run home.
 */
const sniper: Recipe = (v) => {
  const { t, rate: r } = v;
  const crack = burst(v, 'white', 'bandpass', 3600 * r, 0.7, t, 0.0006, 1, 0.1);
  crack.frequency.exponentialRampToValueAtTime(900 * r, t + 0.1);
  const body = tone(v, 'sine', 120 * r, t, 0.002, 1, 0.3);
  body.frequency.exponentialRampToValueAtTime(30 * r, t + 0.28);
  burst(v, 'brown', 'lowpass', 600 * r, 0.6, t, 0.003, 0.9, 0.35);
  burst(v, 'brown', 'lowpass', 650 * r, 0.5, t + 0.05, 0.03, 0.5, 1.1);
  // The bolt: up and back, then forward and down.
  const back = burst(v, 'white', 'bandpass', 2100 * r, 3, t + 0.55, 0.001, 0.5, 0.06);
  back.frequency.exponentialRampToValueAtTime(1400 * r, t + 0.61);
  const home = burst(v, 'white', 'bandpass', 2600 * r, 3.5, t + 0.72, 0.001, 0.6, 0.05);
  home.frequency.exponentialRampToValueAtTime(1700 * r, t + 0.77);
  tone(v, 'square', 1500 * r, t + 0.72, 0.001, 0.1, 0.02);
  return 1.3;
};

/**
 * One round of the minigun (beta 1.2): a short, heavy, low crack; at its rate
 * they run together into a roar. The turning barrels are the 'spin' loop.
 */
const minigun: Recipe = (v) => {
  const { t, rate: r } = v;
  const heavy = 0.85 + v.rnd() * 0.3;
  const crack = burst(v, 'white', 'bandpass', 1700 * r * heavy, 0.8, t, 0.0008, 0.9, 0.05);
  crack.frequency.exponentialRampToValueAtTime(600 * r, t + 0.05);
  const body = tone(v, 'sine', 170 * r * heavy, t, 0.001, 0.9, 0.09);
  body.frequency.exponentialRampToValueAtTime(58 * r, t + 0.08);
  burst(v, 'brown', 'lowpass', 520 * r, 0.6, t, 0.002, 0.8, 0.14);
  return 0.22;
};

/**
 * The rocket leaves the tube (beta 1.2): a heavy blast out of the open back,
 * a roar of the motor going away, and a hiss as it flies.
 */
const rocket: Recipe = (v) => {
  const { t, rate: r } = v;
  const blast = tone(v, 'sine', 80 * r, t, 0.002, 1, 0.5);
  blast.frequency.exponentialRampToValueAtTime(30 * r, t + 0.45);
  burst(v, 'brown', 'lowpass', 900 * r, 0.6, t, 0.002, 1, 0.6);
  burst(v, 'white', 'lowpass', 3000 * r, 0.6, t, 0.001, 0.8, 0.25);
  const roar = burst(v, 'white', 'bandpass', 1400 * r, 0.8, t + 0.05, 0.03, 0.45, 0.9);
  roar.frequency.exponentialRampToValueAtTime(500 * r, t + 0.95);
  return 1.1;
};

/**
 * A burst of flame (beta 1.2): fuel catching, a soft low whoosh with a crackle
 * in it. The roar that joins the bursts together is the 'flame' loop.
 */
const flamethrower: Recipe = (v) => {
  const { t, rate: r } = v;
  const whoosh = burst(v, 'white', 'lowpass', 420 * r, 0.6, t, 0.09, 0.6, 0.45);
  whoosh.frequency.linearRampToValueAtTime(900 * r, t + 0.12);
  whoosh.frequency.exponentialRampToValueAtTime(320 * r, t + 0.5);
  burst(v, 'brown', 'lowpass', 300 * r, 0.6, t, 0.06, 0.9, 0.5);
  for (let i = 0; i < 3; i++) {
    burst(v, 'white', 'bandpass', 1500 * r * (0.7 + v.rnd() * 0.6), 4, t + 0.08 + v.rnd() * 0.35, 0.001, 0.1, 0.02);
  }
  return 0.6;
};

/** The flamethrower's tank filled again (beta 1.2): a valve's click, a hiss of pressure, a second click. */
const refuel: Recipe = (v) => {
  const { t, rate: r } = v;
  tone(v, 'square', 1200 * r, t, 0.001, 0.12, 0.02);
  burst(v, 'white', 'highpass', 4000 * r, 0.7, t + 0.02, 0.04, 0.45, 0.5);
  tone(v, 'square', 900 * r, t + 0.6, 0.001, 0.14, 0.02);
  return 0.7;
};

/** A napalm fire catches (beta 1.2): a deep whump of burning fuel and a crackle that lingers. */
const ignite: Recipe = (v) => {
  const { t, rate: r } = v;
  const whump = tone(v, 'sine', 70 * r, t, 0.02, 0.9, 0.5);
  whump.frequency.exponentialRampToValueAtTime(40 * r, t + 0.5);
  burst(v, 'brown', 'lowpass', 500 * r, 0.6, t, 0.03, 0.9, 0.7);
  for (let i = 0; i < 8; i++) {
    burst(v, 'white', 'bandpass', 2200 * r * (0.7 + v.rnd() * 0.6), 4, t + 0.1 + v.rnd() * 0.9, 0.001, 0.1, 0.02);
  }
  return 1.1;
};

/** The pump pulled back and pushed forward: two dry clacks a little apart. */
function rack(v: Voice, start: number): void {
  const r = v.rate;
  const back = burst(v, 'white', 'bandpass', 2300 * r, 3, start, 0.001, 0.7, 0.05);
  back.frequency.exponentialRampToValueAtTime(1500 * r, start + 0.05);
  tone(v, 'square', 1300 * r, start + 0.002, 0.001, 0.12, 0.02);
  const fwd = burst(v, 'white', 'bandpass', 2800 * r, 3.5, start + 0.13, 0.001, 0.85, 0.045);
  fwd.frequency.exponentialRampToValueAtTime(1800 * r, start + 0.175);
  const lock = tone(v, 'sine', 260 * r, start + 0.13, 0.001, 0.5, 0.05);
  lock.frequency.exponentialRampToValueAtTime(130 * r, start + 0.18);
}

/** The pump racked on its own, once the tube is loaded and a shell goes into the chamber. */
const pump: Recipe = (v) => {
  rack(v, v.t);
  return 0.32;
};

/** One shell pushed into the tube: a soft brass click and a low knock. */
const shellIn: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'bandpass', 3600 * r, 5, t, 0.001, 0.55, 0.02);
  const knock = tone(v, 'sine', 300 * r, t + 0.01, 0.001, 0.45, 0.04);
  knock.frequency.exponentialRampToValueAtTime(170 * r, t + 0.05);
  return 0.12;
};

/** Charging handle: pulled back with a scrape, released with the bolt slamming home. */
const equip: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'bandpass', 3800 * r, 6, t, 0.001, 0.5, 0.015);
  const pull = burst(v, 'white', 'bandpass', 1900 * r, 2.2, t + 0.01, 0.02, 0.34, 0.11);
  pull.frequency.exponentialRampToValueAtTime(1200 * r, t + 0.13);
  // Release: the bolt drives forward and locks.
  const slam = tone(v, 'sine', 240 * r, t + 0.2, 0.001, 0.7, 0.06);
  slam.frequency.exponentialRampToValueAtTime(120 * r, t + 0.26);
  burst(v, 'white', 'bandpass', 4600 * r, 6, t + 0.2, 0.001, 0.95, 0.03);
  return 0.34;
};

/** Magazine release: a dry latch click, then the empty magazine sliding out. */
const reloadOut: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'bandpass', 4200 * r, 6, t, 0.001, 0.8, 0.018);
  tone(v, 'square', 1900 * r, t + 0.003, 0.001, 0.12, 0.012);
  // The magazine scraping out of the well.
  const slide = burst(v, 'white', 'bandpass', 1500 * r, 2.5, t + 0.03, 0.02, 0.32, 0.12);
  slide.frequency.exponentialRampToValueAtTime(900 * r, t + 0.15);
  return 0.2;
};

/** A fresh magazine seated with a thud, then the slide snapping forward. */
const reloadIn: Recipe = (v) => {
  const { t, rate: r } = v;
  // Seat: low knock plus a short click.
  const knock = tone(v, 'sine', 210 * r, t, 0.001, 0.6, 0.05);
  knock.frequency.exponentialRampToValueAtTime(110 * r, t + 0.05);
  burst(v, 'white', 'bandpass', 3000 * r, 5, t, 0.001, 0.6, 0.02);
  // Slide release: a brighter metallic snap a moment later.
  burst(v, 'white', 'bandpass', 5200 * r, 7, t + 0.11, 0.001, 0.9, 0.025);
  tone(v, 'square', 2600 * r, t + 0.112, 0.001, 0.14, 0.015);
  return 0.2;
};

const moan: Recipe = (v) => {
  const { t, rate: r } = v;
  const f = 92 * r * (0.94 + v.rnd() * 0.12);
  const len = 1.1 + v.rnd() * 0.5;
  const src = gainNode(v, 0.5);
  for (const k of [1, 1.013]) {
    const o = osc(v, 'sawtooth', f * k * 1.08, t, len + 0.1);
    o.frequency.linearRampToValueAtTime(f * k * 0.84, t + len);
    lfo(v, o.frequency, 4.6 + v.rnd(), f * 0.025, len + 0.1);
    o.connect(src);
  }
  // Vowel "oh": two formants in parallel.
  const amp = gainNode(v, 0);
  amp.gain.setValueAtTime(QUIET, t);
  amp.gain.linearRampToValueAtTime(0.9, t + 0.28);
  amp.gain.setValueAtTime(0.9, t + len * 0.6);
  amp.gain.exponentialRampToValueAtTime(QUIET, t + len);
  chain(src, filter(v, 'bandpass', 480 * r, 5), amp);
  chain(src, filter(v, 'bandpass', 820 * r, 6), amp);
  chain(amp, filter(v, 'lowpass', 1500, 0.7), v.out);
  // Breath.
  burst(v, 'brown', 'bandpass', 600 * r, 1.2, t, 0.2, 0.25, len);
  return len + 0.1;
};

const hit: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'lowpass', 1000 * r, 0.8, t, 0.001, 0.9, 0.07);
  const thud = tone(v, 'sine', 115 * r, t, 0.002, 0.8, 0.08);
  thud.frequency.exponentialRampToValueAtTime(55 * r, t + 0.07);
  // Wet squelch.
  burst(v, 'white', 'bandpass', 380 * r, 3, t + 0.01, 0.005, 0.5, 0.1);
  return 0.2;
};

const ricochet: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'bandpass', 3600 * r, 4, t, 0.001, 0.7, 0.05);
  const ping = tone(v, 'sine', 2500 * r, t + 0.005, 0.002, 0.25, 0.14);
  ping.frequency.exponentialRampToValueAtTime(1700 * r, t + 0.15);
  return 0.22;
};

/** The wet end of a zombie, under its voice whether recorded or not. */
const splat: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'bandpass', 520 * r, 1.4, t, 0.002, 0.7, 0.16);
  const thud = tone(v, 'sine', 130 * r, t, 0.002, 0.6, 0.1);
  thud.frequency.exponentialRampToValueAtTime(60 * r, t + 0.09);
  return 0.2;
};

const death: Recipe = (v) => {
  const { t, rate: r } = v;
  const len = 0.55;
  const o = osc(v, 'sawtooth', 150 * r, t, len + 0.05);
  o.frequency.exponentialRampToValueAtTime(52 * r, t + len);
  // Gurgle: fast tremolo.
  const trem = gainNode(v, 0.5);
  lfo(v, trem.gain, 17 + v.rnd() * 5, 0.45, len + 0.05);
  const amp = gainNode(v, 0);
  envelope(amp, t, 0.02, 0.7, len);
  chain(o, filter(v, 'lowpass', 750 * r, 2), trem, amp, v.out);
  splat(v);
  return len + 0.1;
};

const spitCharge: Recipe = (v) => {
  const { t, rate: r } = v;
  const len = 0.72;
  const n = noise(v, 'white', t, len + 0.05);
  const bp = filter(v, 'bandpass', 260 * r, 9);
  bp.frequency.exponentialRampToValueAtTime(1300 * r, t + len);
  const trem = gainNode(v, 0.55);
  lfo(v, trem.gain, 23, 0.45, len + 0.05);
  const amp = gainNode(v, 0);
  amp.gain.setValueAtTime(QUIET, t);
  amp.gain.linearRampToValueAtTime(0.9, t + len * 0.9);
  amp.gain.exponentialRampToValueAtTime(QUIET, t + len);
  chain(n, bp, trem, amp, v.out);
  // Throat gurgle under it.
  const g = osc(v, 'triangle', 110 * r, t, len + 0.05);
  g.frequency.linearRampToValueAtTime(170 * r, t + len);
  const ga = gainNode(v, 0);
  ga.gain.setValueAtTime(QUIET, t);
  ga.gain.linearRampToValueAtTime(0.35, t + len * 0.8);
  ga.gain.exponentialRampToValueAtTime(QUIET, t + len);
  chain(g, ga, v.out);
  return len + 0.08;
};

/** A mouthful spat out: a wet cough of air and a few bubbles, no falling tone (that is a laser). */
const spitFire: Recipe = (v) => {
  const { t, rate: r } = v;
  const cough = burst(v, 'white', 'bandpass', 620 * r, 1.1, t, 0.006, 1, 0.13);
  cough.frequency.linearRampToValueAtTime(900 * r, t + 0.05);
  burst(v, 'brown', 'lowpass', 500 * r, 0.7, t, 0.004, 0.9, 0.12);
  for (let i = 0; i < 4; i++) {
    burst(v, 'white', 'bandpass', (450 + v.rnd() * 900) * r, 5, t + 0.03 + i * 0.03 + v.rnd() * 0.02, 0.003, 0.5, 0.025);
  }
  return 0.25;
};

const acidSizzle: Recipe = (v) => {
  const { t, rate: r } = v;
  const len = 0.75;
  const n = noise(v, 'white', t, len + 0.05);
  const hp = filter(v, 'highpass', 2600 * r, 0.7);
  const crackle = gainNode(v, 0.6);
  lfo(v, crackle.gain, 41 + v.rnd() * 9, 0.4, len + 0.05, 'sawtooth');
  const amp = gainNode(v, 0);
  envelope(amp, t, 0.01, 0.7, len);
  chain(n, hp, filter(v, 'peaking', 5200 * r, 0.8), crackle, amp, v.out);
  burst(v, 'white', 'bandpass', 700 * r, 2, t, 0.002, 0.4, 0.08);
  return len + 0.1;
};

/**
 * The soldier is hit. A phone's speaker plays next to nothing below 200 Hz, so the
 * blow is carried by its middle: a hard smack, a thump whose start is high
 * enough to hear, and a short grunt.
 */
const hurt: Recipe = (v) => {
  const { t, rate: r } = v;
  const smack = burst(v, 'white', 'bandpass', 1500 * r, 0.8, t, 0.001, 1, 0.07);
  smack.frequency.exponentialRampToValueAtTime(500 * r, t + 0.07);
  const thump = tone(v, 'triangle', 330 * r, t, 0.002, 1, 0.2);
  thump.frequency.exponentialRampToValueAtTime(85 * r, t + 0.14);
  burst(v, 'brown', 'lowpass', 700 * r, 0.7, t, 0.002, 0.9, 0.16);
  const len = 0.24;
  const o = osc(v, 'sawtooth', 165 * r, t + 0.02, len);
  o.frequency.linearRampToValueAtTime(118 * r, t + 0.02 + len);
  const throat = gainNode(v, 0);
  envelope(throat, t + 0.02, 0.015, 0.75, len - 0.03);
  o.connect(throat);
  chain(throat, filter(v, 'bandpass', 620 * r, 3), v.out);
  chain(throat, filter(v, 'bandpass', 1080 * r, 4), v.out);
  return 0.32;
};

/** Two soft beats, high enough for a phone to play. */
const heartbeat: Recipe = (v) => {
  const { t, rate: r } = v;
  for (const [at, f, peak] of [[0, 150, 1], [0.24, 125, 0.75]] as const) {
    const beat = tone(v, 'triangle', f * r, t + at, 0.008, peak, 0.14);
    beat.frequency.exponentialRampToValueAtTime(f * 0.55 * r, t + at + 0.12);
  }
  return 0.45;
};

const xp: Recipe = (v) => {
  const { t, rate: r } = v;
  const f = 1046.5 * r;
  const a = tone(v, 'sine', f, t, 0.004, 0.8, 0.17);
  a.frequency.linearRampToValueAtTime(f * 1.03, t + 0.05);
  tone(v, 'triangle', f * 2, t, 0.003, 0.18, 0.09);
  return 0.26;
};

/**
 * The end melody (`defeat`: G E♭ C G, falling, minor) turned around: the same
 * voice climbs the same notes, and the E♭ opens to E. One theme for the game:
 * it falls when the watch is lost and rises when the survivor grows stronger.
 */
const levelUp: Recipe = (v) => {
  const { t, rate: r } = v;
  const notes = [196.0, 261.63, 329.63, 392.0];
  notes.forEach((n, i) => pad(v, 'triangle', n * r, t + i * 0.1, i === 3 ? 0.3 : 0.12, i === 3 ? 0.7 : 0.4, 0.34));
  pad(v, 'sine', 784 * r, t + 0.3, 0.2, 0.7, 0.1);
  pad(v, 'triangle', 130.81 * r, t, 0.4, 0.8, 0.16);
  return 1.35;
};

const cardPick: Recipe = (v) => {
  const { t, rate: r } = v;
  tone(v, 'triangle', 783.99 * r, t, 0.003, 0.55, 0.16);
  tone(v, 'triangle', 1174.66 * r, t + 0.06, 0.003, 0.55, 0.22);
  return 0.35;
};

/** The cards dealt again (X2): a quick riffle of card edges, then a bright rising pair. */
const reroll: Recipe = (v) => {
  const { t, rate: r } = v;
  for (let i = 0; i < 7; i++) {
    burst(v, 'white', 'bandpass', (2600 + i * 180) * r, 3, t + i * 0.028, 0.001, 0.45, 0.025);
  }
  tone(v, 'triangle', 659.25 * r, t + 0.2, 0.003, 0.4, 0.12);
  tone(v, 'triangle', 987.77 * r, t + 0.26, 0.003, 0.45, 0.18);
  return 0.45;
};

const menu: Recipe = (v) => {
  const { t, rate: r } = v;
  tone(v, 'sine', 660 * r, t, 0.002, 0.5, 0.06);
  tone(v, 'triangle', 1320 * r, t, 0.002, 0.15, 0.04);
  return 0.12;
};

const bossRoar: Recipe = (v) => {
  const { t, rate: r } = v;
  const len = 1.7;
  const src = gainNode(v, 0.4);
  for (const k of [1, 1.5, 0.66]) {
    const o = osc(v, 'sawtooth', 74 * k * r, t, len + 0.1);
    o.frequency.linearRampToValueAtTime(50 * k * r, t + len);
    o.connect(src);
  }
  const growl = gainNode(v, 0.55);
  lfo(v, growl.gain, 27, 0.45, len + 0.1);
  const amp = gainNode(v, 0);
  amp.gain.setValueAtTime(QUIET, t);
  amp.gain.linearRampToValueAtTime(1, t + 0.22);
  amp.gain.setValueAtTime(1, t + 1.1);
  amp.gain.exponentialRampToValueAtTime(QUIET, t + len);
  chain(src, drive(v, 2.5), growl, filter(v, 'bandpass', 420 * r, 1.6), filter(v, 'lowpass', 1200, 0.7), amp, v.out);
  burst(v, 'brown', 'bandpass', 700 * r, 1, t, 0.15, 0.5, len);
  return len + 0.15;
};

const bossStep: Recipe = (v) => {
  const { t, rate: r } = v;
  const sub = tone(v, 'sine', 56 * r, t, 0.003, 1, 0.42);
  sub.frequency.exponentialRampToValueAtTime(30 * r, t + 0.3);
  burst(v, 'brown', 'lowpass', 240 * r, 0.7, t, 0.005, 0.9, 0.38);
  burst(v, 'white', 'bandpass', 1500 * r, 1, t + 0.01, 0.003, 0.15, 0.12);
  return 0.5;
};

/** A Runner springs: a short rasping shriek that rises and breaks. */
const runnerShriek: Recipe = (v) => {
  const { t, rate: r } = v;
  const len = 0.32;
  const src = gainNode(v, 0.35);
  for (const k of [1, 1.34]) {
    const o = osc(v, 'sawtooth', 620 * k * r, t, len + 0.05);
    o.frequency.linearRampToValueAtTime(980 * k * r, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(520 * k * r, t + len);
    o.connect(src);
  }
  const rasp = gainNode(v, 0.6);
  lfo(v, rasp.gain, 61, 0.4, len + 0.05);
  const amp = gainNode(v, 0);
  envelope(amp, t, 0.02, 1, len);
  chain(src, drive(v, 3), rasp, filter(v, 'bandpass', 1500 * r, 1.2), amp, v.out);
  burst(v, 'white', 'highpass', 3000 * r, 0.7, t, 0.01, 0.12, 0.2);
  return len + 0.1;
};

/** A Tank raises its fists: a deep, strained growl. */
const tankGrowl: Recipe = (v) => {
  const { t, rate: r } = v;
  const len = 0.95;
  const src = gainNode(v, 0.4);
  for (const k of [1, 1.5]) {
    const o = osc(v, 'sawtooth', 82 * k * r, t, len + 0.1);
    o.frequency.linearRampToValueAtTime(104 * k * r, t + len);
    o.connect(src);
  }
  const growl = gainNode(v, 0.55);
  lfo(v, growl.gain, 19, 0.45, len + 0.1);
  const amp = gainNode(v, 0);
  amp.gain.setValueAtTime(QUIET, t);
  amp.gain.linearRampToValueAtTime(1, t + 0.25);
  amp.gain.setValueAtTime(1, t + len - 0.2);
  amp.gain.exponentialRampToValueAtTime(QUIET, t + len);
  chain(src, drive(v, 2.2), growl, filter(v, 'bandpass', 360 * r, 1.4), filter(v, 'lowpass', 900, 0.7), amp, v.out);
  return len + 0.1;
};

/** A Tank's fists hit the ground: a heavy thump, the street cracking, grit falling back. */
const tankSlam: Recipe = (v) => {
  const { t, rate: r } = v;
  const sub = tone(v, 'sine', 70 * r, t, 0.002, 1, 0.55);
  sub.frequency.exponentialRampToValueAtTime(32 * r, t + 0.45);
  burst(v, 'brown', 'lowpass', 300 * r, 0.7, t, 0.003, 1, 0.5);
  const crack = burst(v, 'white', 'bandpass', 2400 * r, 1.4, t + 0.005, 0.002, 0.55, 0.18);
  crack.frequency.exponentialRampToValueAtTime(900 * r, t + 0.2);
  for (const [i, d] of [0.12, 0.2, 0.31].entries()) {
    burst(v, 'white', 'bandpass', (1800 - i * 300) * r * (0.9 + v.rnd() * 0.2), 2.2, t + d, 0.002, 0.18 - i * 0.04, 0.06);
  }
  return 0.7;
};

/** An Exploder bursts: a wet crack, a deep boom and a rolling rumble. */
const explosion: Recipe = (v) => {
  const { t, rate: r } = v;
  const boom = tone(v, 'sine', 95 * r, t, 0.002, 1, 0.9);
  boom.frequency.exponentialRampToValueAtTime(28 * r, t + 0.8);
  burst(v, 'brown', 'lowpass', 520 * r, 0.6, t, 0.002, 1, 1.1);
  burst(v, 'white', 'lowpass', 2600 * r, 0.6, t, 0.001, 0.8, 0.35);
  const splat = burst(v, 'white', 'bandpass', 1200 * r, 1.6, t, 0.001, 0.5, 0.12);
  splat.frequency.exponentialRampToValueAtTime(400 * r, t + 0.12);
  for (let i = 0; i < 5; i++) {
    burst(v, 'white', 'bandpass', 1500 * r * (0.7 + v.rnd() * 0.6), 3, t + 0.15 + v.rnd() * 0.5, 0.001, 0.12, 0.04);
  }
  return 1.25;
};

/** A held chord note: soft attack, slow release. */
function pad(v: Voice, type: OscillatorType, freq: number, start: number, hold: number, release: number, peak: number): void {
  const o = osc(v, type, freq, start, hold + release + 0.05);
  const g = gainNode(v, 0);
  g.gain.setValueAtTime(QUIET, start);
  g.gain.linearRampToValueAtTime(peak, start + 0.06);
  g.gain.setValueAtTime(peak, start + hold);
  g.gain.exponentialRampToValueAtTime(QUIET, start + hold + release);
  chain(o, g, v.out);
}

const victory: Recipe = (v) => {
  const { t, rate: r } = v;
  const notes = [261.63, 329.63, 392.0, 523.25, 659.25];
  notes.forEach((n, i) => pad(v, 'triangle', n * r, t + i * 0.12, 1.4 - i * 0.08, 1.0, 0.3));
  pad(v, 'sine', 1046.5 * r, t + 0.6, 0.8, 1.0, 0.1);
  return 2.7;
};

const defeat: Recipe = (v) => {
  const { t, rate: r } = v;
  const notes = [392.0, 311.13, 261.63, 196.0];
  notes.forEach((n, i) => pad(v, 'triangle', n * r, t + i * 0.32, 0.3, 0.6, 0.32));
  // Low drone underneath.
  const o = osc(v, 'sawtooth', 65.41 * r, t, 2.6);
  const g = gainNode(v, 0);
  g.gain.setValueAtTime(QUIET, t);
  g.gain.linearRampToValueAtTime(0.35, t + 0.5);
  g.gain.setValueAtTime(0.35, t + 1.6);
  g.gain.exponentialRampToValueAtTime(QUIET, t + 2.5);
  chain(o, filter(v, 'lowpass', 520, 0.8), g, v.out);
  return 2.65;
};

/** Supply drop: a burst of radio static and two beeps, as through a handset. */
const radio: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'bandpass', 2600 * r, 1.2, t, 0.01, 0.35, 0.12);
  for (const [i, f] of [1400, 1870].entries()) {
    const start = t + 0.12 + i * 0.16;
    const o = osc(v, 'square', f * r, start, 0.13);
    const band = filter(v, 'bandpass', 1800 * r, 1.4);
    const g = gainNode(v, 0);
    envelope(g, start, 0.004, 0.32, 0.11);
    chain(o, band, g, v.out);
  }
  burst(v, 'white', 'bandpass', 3000 * r, 1.5, t + 0.44, 0.005, 0.2, 0.08);
  return 0.6;
};

/** A round into the crate: a dry knock on wood. */
const woodHit: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'bandpass', 950 * r, 2.4, t, 0.001, 0.9, 0.06);
  const knock = tone(v, 'triangle', 420 * r, t, 0.001, 0.55, 0.07);
  knock.frequency.exponentialRampToValueAtTime(300 * r, t + 0.07);
  tone(v, 'sine', 190 * r, t, 0.002, 0.5, 0.09);
  return 0.14;
};

/** The crate breaks: a splintering crack, planks clattering down and a low thud. */
const woodBreak: Recipe = (v) => {
  const { t, rate: r } = v;
  const crack = burst(v, 'white', 'bandpass', 1800 * r, 1.1, t, 0.002, 1, 0.3);
  crack.frequency.exponentialRampToValueAtTime(600 * r, t + 0.3);
  const thud = tone(v, 'sine', 120 * r, t, 0.003, 0.8, 0.22);
  thud.frequency.exponentialRampToValueAtTime(70 * r, t + 0.22);
  for (const [i, d] of [0.09, 0.16, 0.24, 0.31].entries()) {
    burst(v, 'white', 'bandpass', (1100 - i * 120) * r * (0.9 + v.rnd() * 0.2), 2.6, t + d, 0.001, 0.5 - i * 0.08, 0.05);
  }
  return 0.5;
};

/** Loot taken: a bright rising two-note chime (lower and rounder than the XP tick). */
const loot: Recipe = (v) => {
  const { t, rate: r } = v;
  tone(v, 'triangle', 659.25 * r, t, 0.004, 0.6, 0.18);
  tone(v, 'triangle', 987.77 * r, t + 0.08, 0.004, 0.6, 0.3);
  tone(v, 'sine', 1975.5 * r, t + 0.08, 0.004, 0.12, 0.22);
  return 0.45;
};

/** The gun race's next gun: two quick strokes of a lap bell. The director plays it higher with every gun. */
const raceGun: Recipe = (v) => {
  const { t, rate: r } = v;
  for (const [i, f] of [587.33, 880].entries()) {
    const at = t + i * 0.1;
    burst(v, 'white', 'bandpass', 4200 * r, 3, at, 0.0008, 0.35, 0.02);
    tone(v, 'triangle', f * r, at, 0.002, 0.6, 0.16 + i * 0.16);
    // A bell's overtones do not fall on its note.
    tone(v, 'sine', f * 2.76 * r, at, 0.001, 0.2, 0.12);
  }
  return 0.5;
};

/** An achievement: the badge is struck, one dull blow of the die, and rings as it is held up. */
const badge: Recipe = (v) => {
  const { t, rate: r } = v;
  const blow = tone(v, 'sine', 170 * r, t, 0.001, 0.7, 0.14);
  blow.frequency.exponentialRampToValueAtTime(70 * r, t + 0.12);
  burst(v, 'white', 'bandpass', 1900 * r, 1.4, t, 0.0008, 0.5, 0.03);
  for (const [i, f] of [440, 659.25, 880].entries()) tone(v, 'triangle', f * r, t + 0.1 + i * 0.085, 0.006, 0.42, 0.3 + i * 0.2);
  tone(v, 'sine', 2637 * r, t + 0.27, 0.004, 0.1, 0.5);
  return 1;
};

/** A gun out of the crate: its weight taken off the wood, then the action worked, hard and close. */
const lootGun: Recipe = (v) => {
  const { t, rate: r } = v;
  const lift = tone(v, 'sine', 180 * r, t, 0.002, 0.55, 0.1);
  lift.frequency.exponentialRampToValueAtTime(95 * r, t + 0.1);
  burst(v, 'white', 'bandpass', 760 * r, 1.6, t, 0.002, 0.4, 0.06);
  // The sling's swivel.
  tone(v, 'triangle', 3520 * r, t + 0.07, 0.001, 0.14, 0.06);
  rack(v, t + 0.2);
  // Steel on steel rings on after the bolt has gone home.
  tone(v, 'triangle', 1480 * r, t + 0.33, 0.001, 0.16, 0.16);
  tone(v, 'triangle', 2230 * r, t + 0.33, 0.001, 0.08, 0.12);
  return 0.62;
};

/** A field manual with dog tags on it: the cover slaps open, two tags clink. The level-up's own melody follows it. */
const lootRank: Recipe = (v) => {
  const { t, rate: r } = v;
  const slap = burst(v, 'white', 'bandpass', 1300 * r, 1.3, t, 0.001, 0.9, 0.06);
  slap.frequency.exponentialRampToValueAtTime(700 * r, t + 0.06);
  for (const [i, d] of [0.05, 0.11, 0.2].entries()) {
    const f = [3730, 4430, 3950][i]! * r * (0.97 + v.rnd() * 0.06);
    tone(v, 'triangle', f, t + d, 0.001, 0.32 - i * 0.07, 0.14);
    tone(v, 'sine', f * 1.51, t + d, 0.001, 0.14 - i * 0.03, 0.08);
  }
  return 0.4;
};

/**
 * The magnet: a low hum that winds up, air drawn in from everywhere, rising
 * and swelling, and the clack of steel on its poles where the pull ends.
 */
const magnet: Recipe = (v) => {
  const { t, rate: r } = v;
  const hum = osc(v, 'sawtooth', 82 * r, t, 0.75);
  hum.frequency.exponentialRampToValueAtTime(220 * r, t + 0.62);
  const body = filter(v, 'lowpass', 420 * r, 2);
  body.frequency.exponentialRampToValueAtTime(1500 * r, t + 0.6);
  const swell = gainNode(v, 0);
  // It is there at once and grows: a swell from nothing would be heard as a delay.
  swell.gain.setValueAtTime(0.1, t);
  swell.gain.linearRampToValueAtTime(0.34, t + 0.55);
  swell.gain.exponentialRampToValueAtTime(QUIET, t + 0.7);
  chain(hum, body, swell, v.out);
  const air = noise(v, 'white', t, 0.75);
  const draw = filter(v, 'bandpass', 420 * r, 1.1);
  draw.frequency.exponentialRampToValueAtTime(3400 * r, t + 0.58);
  const pull = gainNode(v, 0);
  pull.gain.setValueAtTime(0.1, t);
  pull.gain.linearRampToValueAtTime(0.3, t + 0.3);
  pull.gain.exponentialRampToValueAtTime(0.9, t + 0.56);
  pull.gain.exponentialRampToValueAtTime(QUIET, t + 0.72);
  chain(air, draw, pull, v.out);
  burst(v, 'white', 'bandpass', 3100 * r, 4, t + 0.58, 0.001, 0.7, 0.04);
  tone(v, 'triangle', 1870 * r, t + 0.58, 0.001, 0.3, 0.2);
  tone(v, 'triangle', 2790 * r, t + 0.58, 0.001, 0.16, 0.14);
  return 0.85;
};

/** A bright, short tick of ice: a click with a tiny ring in it. */
function iceTick(v: Voice, start: number, peak: number): void {
  const f = (2600 + v.rnd() * 4200) * v.rate;
  burst(v, 'white', 'bandpass', f, 7, start, 0.0006, peak, 0.012 + v.rnd() * 0.02);
  if (v.rnd() < 0.4) tone(v, 'sine', f * 0.92, start, 0.0008, peak * 0.28, 0.05);
}

/**
 * A sheet of ice under strain: high tones run ahead of the low ones, so that
 * a crack far away in it is heard as one falling chirp.
 */
function iceChirp(v: Voice, start: number, peak: number): void {
  const o = tone(v, 'sine', 3400 * v.rate, start, 0.001, peak, 0.22);
  o.frequency.exponentialRampToValueAtTime(420 * v.rate, start + 0.09);
  o.frequency.exponentialRampToValueAtTime(260 * v.rate, start + 0.22);
}

/**
 * The cold breaks out: gas bursting from the bottle, a whoosh that sinks as it
 * spreads, and everything around freezing over in a crackle, dense at first
 * and then only here and there.
 */
const freeze: Recipe = (v) => {
  const { t, rate: r } = v;
  burst(v, 'white', 'highpass', 3800 * r, 0.7, t, 0.004, 0.55, 0.5);
  const thump = tone(v, 'sine', 120 * r, t, 0.003, 0.7, 0.3);
  thump.frequency.exponentialRampToValueAtTime(46 * r, t + 0.26);
  const whoosh = burst(v, 'white', 'bandpass', 2400 * r, 0.8, t + 0.01, 0.07, 0.85, 1.05);
  whoosh.frequency.exponentialRampToValueAtTime(380 * r, t + 1);
  // The cold rolls on over the street after the gas is out.
  const roll = noise(v, 'white', t, 1.7);
  const low = filter(v, 'bandpass', 1500 * r, 0.7);
  low.frequency.exponentialRampToValueAtTime(420 * r, t + 1.5);
  const spread = gainNode(v, 0);
  spread.gain.setValueAtTime(QUIET, t);
  spread.gain.linearRampToValueAtTime(0.42, t + 0.22);
  spread.gain.linearRampToValueAtTime(0.16, t + 0.9);
  spread.gain.linearRampToValueAtTime(QUIET, t + 1.65);
  chain(roll, low, spread, v.out);
  burst(v, 'brown', 'lowpass', 600 * r, 0.6, t, 0.05, 0.5, 0.9);
  for (let i = 0; i < 26; i++) {
    // Squared, the ticks crowd toward the start.
    const u = v.rnd() ** 2;
    iceTick(v, t + 0.12 + u * 1.45, 1.5 * (1 - 0.55 * u));
  }
  iceChirp(v, t + 0.3, 0.42);
  iceChirp(v, t + 0.62 + v.rnd() * 0.12, 0.32);
  return 1.75;
};

/** The ice gives way: one hard crack, then bits of it falling and ringing on the street. */
const thaw: Recipe = (v) => {
  const { t, rate: r } = v;
  const crack = burst(v, 'white', 'bandpass', 3000 * r, 0.9, t, 0.0006, 1, 0.07);
  crack.frequency.exponentialRampToValueAtTime(1300 * r, t + 0.07);
  const give = tone(v, 'sine', 210 * r, t, 0.001, 0.6, 0.12);
  give.frequency.exponentialRampToValueAtTime(80 * r, t + 0.11);
  iceChirp(v, t + 0.015, 0.4);
  for (let i = 0; i < 11; i++) {
    const u = (i + v.rnd()) / 11;
    const f = (3100 + v.rnd() * 3300) * r;
    const at = t + 0.06 + u * 0.55;
    tone(v, 'triangle', f, at, 0.0008, 0.26 * (1 - 0.7 * u), 0.07);
    iceTick(v, at, 0.5 * (1 - 0.6 * u));
  }
  return 0.8;
};

/**
 * One zombie of a powder keg chain: a flat, dry pop, short enough for the next
 * one to be heard. Its weight lies above 300 Hz, where a phone can play it.
 */
const powder: Recipe = (v) => {
  const { t, rate: r } = v;
  const heavy = 0.85 + v.rnd() * 0.3;
  const thump = tone(v, 'sine', 210 * r * heavy, t, 0.001, 0.75, 0.15);
  thump.frequency.exponentialRampToValueAtTime(62 * r, t + 0.13);
  const knock = burst(v, 'white', 'bandpass', 720 * r * heavy, 0.9, t, 0.001, 1.5, 0.13);
  knock.frequency.exponentialRampToValueAtTime(330 * r, t + 0.13);
  const pop = burst(v, 'white', 'lowpass', 3400 * r * heavy, 0.7, t, 0.0008, 1, 0.09);
  pop.frequency.exponentialRampToValueAtTime(700 * r, t + 0.09);
  burst(v, 'brown', 'lowpass', 800 * r, 0.6, t, 0.002, 0.4, 0.2);
  return 0.26;
};

/** A blow dodged (beta 1.1, A2): a quick airy swish rising past, no thud. */
const dodge: Recipe = (v) => {
  const { t, rate: r } = v;
  const swish = burst(v, 'white', 'bandpass', 700 * r, 1.8, t, 0.02, 0.8, 0.16);
  swish.frequency.exponentialRampToValueAtTime(3200 * r, t + 0.16);
  const air = burst(v, 'white', 'highpass', 4200 * r, 0.7, t + 0.03, 0.01, 0.25, 0.1);
  air.frequency.exponentialRampToValueAtTime(6000 * r, t + 0.13);
  return 0.22;
};

/** A critical hit (A3): a bright metallic tick over the plain hit, so it is heard among many. */
const crit: Recipe = (v) => {
  const { t, rate: r } = v;
  tone(v, 'triangle', 1760 * r, t, 0.001, 0.55, 0.09);
  tone(v, 'sine', 2637 * r, t, 0.001, 0.3, 0.12);
  burst(v, 'white', 'bandpass', 3800 * r, 3, t, 0.001, 0.4, 0.03);
  return 0.16;
};

/** The Revive (A5): a rising major arpeggio over a soft shimmer, life coming back. */
const revive: Recipe = (v) => {
  const { t, rate: r } = v;
  const notes = [392.0, 493.88, 587.33, 783.99];
  notes.forEach((n, i) => pad(v, 'triangle', n * r, t + i * 0.09, 0.5 - i * 0.05, 0.7, 0.28));
  pad(v, 'sine', 1567.98 * r, t + 0.3, 0.5, 0.9, 0.08);
  const rise = burst(v, 'white', 'bandpass', 1200 * r, 2, t, 0.05, 0.18, 0.6);
  rise.frequency.exponentialRampToValueAtTime(5200 * r, t + 0.6);
  return 1.6;
};

export const RECIPES: Readonly<Record<SfxName, Recipe>> = {
  pistol,
  rifle,
  shotgun,
  sniper,
  minigun,
  rocket,
  flamethrower,
  refuel,
  ignite,
  pump,
  shellIn,
  equip,
  reloadOut,
  reloadIn,
  moan,
  hit,
  ricochet,
  death,
  spitCharge,
  spitFire,
  acidSizzle,
  hurt,
  xp,
  levelUp,
  cardPick,
  reroll,
  menu,
  bossRoar,
  bossStep,
  runnerShriek,
  tankGrowl,
  tankSlam,
  explosion,
  victory,
  defeat,
  radio,
  woodHit,
  woodBreak,
  loot,
  raceGun,
  badge,
  lootGun,
  lootRank,
  magnet,
  freeze,
  thaw,
  powder,
  dodge,
  crit,
  revive,
  heartbeat,
};

/** Recipes that play along with a recording of the same sound. */
export const LAYERS: Readonly<Partial<Record<SfxName, Recipe>>> = { death: splat };

// ── loops ───────────────────────────────────────────────────────────────────

/** Sounds that go on until told to stop: the night, fires, held triggers and music. */
export const LOOP_NAMES = ['wind', 'fire', 'flame', 'spin', 'musicMenu', 'musicBoss'] as const;
export type LoopName = (typeof LOOP_NAMES)[number];

/** Mix level of each loop at full strength. */
export const LOOP_MIX: Readonly<Record<LoopName, number>> = {
  wind: 0.22,
  fire: 0.5,
  flame: 0.4,
  spin: 0.2,
  musicMenu: 0.4,
  musicBoss: 0.35,
};

/** A loop's recording and the part of it that repeats (s). */
export interface LoopSource {
  buffer: AudioBuffer;
  start: number;
  end: number;
  /** Where music begins, when it has an opening before the part that repeats (s). */
  from?: number;
}

const SPIN_RATE = 22050;

/**
 * The minigun's turning barrels, one second that repeats without a seam:
 * every partial is a whole number of hertz.
 */
export function makeSpin(ctx: AudioContext, rnd: () => number): LoopSource {
  const buffer = ctx.createBuffer(1, SPIN_RATE, SPIN_RATE);
  const out = buffer.getChannelData(0);
  const partials: [freq: number, level: number][] = [[96, 0.5], [192, 0.4], [288, 0.24], [384, 0.2], [576, 0.16], [768, 0.08]];
  // Bearings: a rough hiss made of partials too, so that it repeats as cleanly.
  for (let i = 0; i < 16; i++) partials.push([Math.round(500 + rnd() * 1300), 0.035]);
  for (const [f, level] of partials) {
    const phase = rnd() * Math.PI * 2;
    for (let i = 0; i < SPIN_RATE; i++) out[i]! += level * Math.sin((2 * Math.PI * f * i) / SPIN_RATE + phase);
  }
  return { buffer, start: 0, end: 1 };
}
