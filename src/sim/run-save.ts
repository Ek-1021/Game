/**
 * A run written down and read back: everything that decides how it goes on, as
 * plain data that survives JSON. A run read back plays on exactly as the one
 * that was saved would have (tests/sim/run-save.test.ts steps both side by
 * side). What can be worked out again is not kept: the city comes from its
 * seed, the player's values from their upgrades.
 *
 * `Run.save` and `Run.load` do the writing and the reading; here are the shape
 * and the parts that hold references to each other.
 */
import {
  CHALLENGE_IDS,
  CHARACTER_IDS,
  CRATE,
  DIFFICULTY_IDS,
  ENEMY_KINDS,
  LOOT_KINDS,
  TIMES_OF_DAY,
  UPGRADE_IDS,
  WEAPON_IDS,
  type AttachmentId,
  type ChallengeId,
  type CharacterId,
  type CrateSettings,
  type DifficultyId,
  type SupplyBoost,
  type TimeOfDay,
} from '../config/balance';
import type { CheatState } from './cheats';
import { box } from './colliders';
import { Spit, type Bullet, type Charge, type Crate, type Enemy, type FireZone, type Loot, type Orb, type Player, type ShotRecord } from './entities';
import type { RunTally } from './run';
import type { UpgradeLevels } from './stats';
import type { UpgradeChoice } from './upgrades';

/**
 * Goes up whenever the shape of a saved run changes: a save of another shape is
 * not read, so the player starts afresh rather than in a broken run
 * (tests/sim/run-save.test.ts knows the shape and asks for this).
 */
export const RUN_SAVE_VERSION = 1;

export type BulletSave = Omit<Bullet, 'shot'> & { shot: number };
export type SpitSave = Pick<
  Spit,
  'x' | 'z' | 'prevX' | 'prevZ' | 'dirX' | 'dirZ' | 'maxDist' | 'speed' | 'damage' | 'radius' | 'traveled' | 'alive' | 'dodged'
>;

/** A card picked: the upgrade levels before and after it and the attachment it gave. */
export interface CardPick {
  before: UpgradeLevels;
  after: UpgradeLevels;
  attachment: AttachmentId | null;
}

export interface SpawnerSave {
  rng: number;
  budget: number;
  nextSurgeMinute: number;
  relocateTimer: number;
  giantsCome: number;
  bossSpawned: boolean;
}

/** A crate; one saved before there were any with known loot (beta 1.7) lacks `loot`. */
export type CrateSave = Omit<Crate, 'collider' | 'loot'> & Partial<Pick<Crate, 'loot'>>;

export interface CratesSave {
  rng: number;
  timer: number;
  nextId: number;
  nextLootId: number;
}

export interface RunSave {
  v: number;
  seed: number;
  /** Its city has special places (special-places.ts). Runs saved before there were any (beta 1.7) lack it, and keep the city they know. */
  places?: boolean;
  character: CharacterId;
  difficulty: DifficultyId;
  timeOfDay: TimeOfDay;
  challenge: ChallengeId | null;
  crateSettings: CrateSettings;
  spawning: boolean;
  dropping: boolean;
  state: 'playing' | 'levelup' | 'offer';
  /** The run's plain numbers and switches, by their names in Run. */
  now: {
    time: number;
    kills: number;
    invulnerable: boolean;
    assisted: boolean;
    raceStep: number;
    raceKills: number;
    bestRound: number;
    lastStepAt: number;
    pendingLevels: number;
    rerollsLeft: number;
    nextEnemyId: number;
    nextOrbId: number;
    nextFireId: number;
  };
  tally: RunTally;
  boosts: Record<SupplyBoost, number>;
  cheats: CheatState;
  player: Omit<Player, 'stats'>;
  enemies: Enemy[];
  /** Places in `enemies`; −1 for none. */
  boss: number;
  target: number;
  /** Each shot once; a bullet names its own by its place here. */
  shots: ShotRecord[];
  bullets: BulletSave[];
  spits: SpitSave[];
  charges: Charge[];
  fires: FireZone[];
  orbs: Orb[];
  crate: CrateSave | null;
  /** The army camp's crates that still stand. Runs saved before it had any lack it. */
  campCrates?: CrateSave[];
  loot: Loot[];
  offer: { loot: number; take: (typeof WEAPON_IDS)[number]; drop: (typeof WEAPON_IDS)[number] } | null;
  choices: UpgradeChoice[];
  picks: CardPick[];
  rng: { card: number; loot: number; pellet: number; dodge: number; crit: number };
  spawner: SpawnerSave;
  crates: CratesSave;
  /** The path field: where it leads to, and when it was worked out. */
  flow: { x: number; z: number; timer: number };
  pruneTimer: number;
}

export function saveBullets(bullets: readonly Bullet[]): { shots: ShotRecord[]; bullets: BulletSave[] } {
  const shots: ShotRecord[] = [];
  const places = new Map<ShotRecord, number>();
  const list = bullets.map((b) => {
    let place = places.get(b.shot);
    if (place === undefined) {
      place = shots.push(b.shot) - 1;
      places.set(b.shot, place);
    }
    return { ...b, shot: place };
  });
  return { shots, bullets: list };
}

export const loadBullets = (s: Pick<RunSave, 'shots' | 'bullets'>): Bullet[] => s.bullets.map((b) => ({ ...b, shot: s.shots[b.shot]! }));

export const saveSpit = (s: Spit): SpitSave => ({
  x: s.x,
  z: s.z,
  prevX: s.prevX,
  prevZ: s.prevZ,
  dirX: s.dirX,
  dirZ: s.dirZ,
  maxDist: s.maxDist,
  speed: s.speed,
  damage: s.damage,
  radius: s.radius,
  traveled: s.traveled,
  alive: s.alive,
  dodged: s.dodged,
});

export function loadSpit(s: SpitSave): Spit {
  const { prevX, prevZ, traveled, alive, dodged } = s;
  return Object.assign(new Spit(s.x, s.z, s.dirX, s.dirZ, s.maxDist, s.speed, s.damage, s.radius), { prevX, prevZ, traveled, alive, dodged });
}

export function saveCrate(c: Crate): CrateSave {
  const { collider: _, ...rest } = c;
  return rest;
}

/** The box a standing crate is to bodies and rounds. */
export const crateBox = (x: number, z: number, rot: number): Crate['collider'] => box(x, z, CRATE.halfLength, CRATE.halfWidth, rot, CRATE.height);

export const loadCrate = (c: CrateSave): Crate => ({ ...c, loot: c.loot ?? null, collider: crateBox(c.x, c.z, c.rot) });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const oneOf = (list: readonly string[], v: unknown): boolean => typeof v === 'string' && list.includes(v);

/** Every number in it is one (JSON writes a broken one as null), wherever it stands. */
const placed = (v: unknown): boolean => isObject(v) && isNumber(v.x) && isNumber(v.z);

/**
 * The saved run when it can be played on, else null: another version's shape,
 * half a file, or names this game does not know.
 */
export function readRunSave(raw: unknown): RunSave | null {
  if (!isObject(raw) || raw.v !== RUN_SAVE_VERSION) return null;
  const s = raw as unknown as RunSave;
  const lists = [s.enemies, s.shots, s.bullets, s.spits, s.charges, s.fires, s.orbs, s.loot, s.choices, s.picks];
  const sound =
    isNumber(s.seed) &&
    oneOf(CHARACTER_IDS, s.character) &&
    oneOf(DIFFICULTY_IDS, s.difficulty) &&
    oneOf(TIMES_OF_DAY, s.timeOfDay) &&
    (s.challenge === null || oneOf(CHALLENGE_IDS, s.challenge)) &&
    oneOf(['playing', 'levelup', 'offer'], s.state) &&
    [s.now, s.tally, s.boosts, s.cheats, s.player, s.rng, s.spawner, s.crates, s.flow, s.crateSettings].every(isObject) &&
    Object.values(s.now).every((v) => isNumber(v) || typeof v === 'boolean') &&
    lists.every(Array.isArray) &&
    placed(s.player) &&
    isNumber(s.player.hp) &&
    oneOf(WEAPON_IDS, s.player.weapon) &&
    isObject(s.player.levels) &&
    UPGRADE_IDS.every((id) => isNumber(s.player.levels[id])) &&
    s.enemies.every((e) => placed(e) && isNumber(e.hp) && oneOf(ENEMY_KINDS, e.kind)) &&
    s.bullets.every((b) => placed(b) && isObject(s.shots[b.shot])) &&
    [s.spits, s.charges, s.fires, s.orbs].every((list) => list.every(placed)) &&
    s.loot.every((l) => placed(l) && oneOf(LOOT_KINDS, l.kind)) &&
    (s.crate === null || placed(s.crate)) &&
    (s.campCrates === undefined || (Array.isArray(s.campCrates) && s.campCrates.every((c) => placed(c) && oneOf(LOOT_KINDS, c.loot)))) &&
    (s.offer === null || (isObject(s.offer) && isObject(s.loot[s.offer.loot]))) &&
    (s.state !== 'levelup' || s.choices.length > 0) &&
    (s.state !== 'offer' || s.offer !== null);
  return sound ? s : null;
}
