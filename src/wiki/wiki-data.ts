/**
 * The game wiki's numbers (W5). Every value here is read from the game's own
 * configuration (src/config/balance.ts) or worked out by the game's own code
 * (the card deal, the stat sums, the XP curve), so the wiki is rebuilt, never
 * edited by hand, when the game changes. wiki-doc.ts turns these numbers into
 * the wiki's text in each language; build_wiki.py lays that out as a PDF.
 */
import {
  AIM_TURN,
  ATTACHMENTS,
  ATTACHMENT_IDS,
  BOSS,
  BOSS_PHASE_SPAWN,
  CARD_RARITY,
  CHEATS,
  CRATE,
  CRIT,
  DAMAGE_FALLOFF,
  DIFFICULTY,
  DIFFICULTY_IDS,
  DIFFICULTY_MODES,
  DODGE,
  DUAL_PISTOLS,
  ENEMIES,
  EXPLODER_BLAST,
  EXPLOSIVE_BULLETS,
  HEAL_FRACTION,
  INVENTORY,
  LOOT_KINDS,
  LOOT_RARITY,
  MAP,
  MAP_IDS,
  MAX_UPGRADE_LEVEL,
  MILITARY_DRUM,
  NAPALM,
  NEW_GUN_LEVEL,
  NIGHT,
  NORMAL_RULES,
  NEW_WEAPON_RARITY,
  PASSIVES,
  PIERCE,
  PLAYER,
  RARITIES,
  RARITY_WEIGHT,
  REROLL,
  REVIVE,
  NEW_GUN_UNLOCK,
  RUN,
  SPEEDLOADER,
  SPITTER,
  SURGE,
  TANK_SLAM,
  UPGRADE_IDS,
  WEAPONS,
  WEAPON_IDS,
  XP_VALUE,
  type AttachmentDef,
  type AttachmentId,
  type BlastDef,
  type DifficultyId,
  type DifficultyMode,
  type DifficultyRow,
  type EnemyKind,
  type FlameDef,
  type GunSlot,
  type LootKind,
  type LootRarity,
  type MapId,
  type Rarity,
  type UpgradeId,
  type WeaponId,
} from '../config/balance';
import { lootChances } from '../sim/crate-sim';
import { GAME_VERSION } from '../config/version';
import { Rng } from '../core/rng';
import { BLOCK_KINDS, BLOCK_KIND_WEIGHTS, CHUNK_SIZE, type BlockKind } from '../sim/city-layout';
import { xpToNext } from '../sim/leveling';
import { computeStats, gunMaxLevel, initialLevels, NO_ATTACHMENTS, NO_SUPPLY, pierceOf, type UpgradeLevels } from '../sim/stats';
import { availableUpgrades, cardRarity, rollChoices, type RollOptions, type UpgradeChoice } from '../sim/upgrades';
import { WORLD_MAX, WORLD_MIN } from '../sim/world-bounds';

/** Levels the XP table lists (the player's level, not an upgrade's). */
export const XP_TABLE_LEVELS = 20;

/** A card as the deal knows it: an upgrade, the card that brings a new gun, an attachment (X7), or first aid. */
export type CardKey = `upgrade:${UpgradeId}` | `weapon:${WeaponId}` | `attachment:${AttachmentId}` | 'heal';

export function cardKey(choice: UpgradeChoice): CardKey {
  if (choice.kind === 'heal') return 'heal';
  if (choice.kind === 'weapon') return `weapon:${choice.id}`;
  if (choice.kind === 'attachment') return `attachment:${choice.id}`;
  return `upgrade:${choice.id}`;
}

/**
 * Plays back a chosen sequence of picks to the deal: the n-th weighted pick
 * returns script[n], and the chance of that sequence is multiplied up. A
 * pick past the script returns 0 and is noted, so the caller can branch on
 * it. The deal draws only weighted picks; any other draw is a mistake here.
 */
class ScriptedRng extends Rng {
  /** Chance of the scripted picks so far. */
  probability = 1;
  /** Options at the first pick past the script, or null when every pick was scripted. */
  unscripted: number | null = null;
  private picks = 0;

  constructor(private readonly script: readonly number[]) {
    super(0);
  }

  override weightedIndex(weights: readonly number[]): number {
    const n = this.picks++;
    const index = this.script[n];
    if (index === undefined) {
      if (this.unscripted === null) this.unscripted = weights.length;
      return 0;
    }
    let total = 0;
    for (const w of weights) total += Math.max(0, w);
    this.probability *= Math.max(0, weights[index] as number) / total;
    return index;
  }

  override next(): number {
    throw new Error('ScriptedRng: the card deal drew something other than a weighted pick');
  }
}

/** Every way a deal can come out, each with its chance (the chances add up to 1). */
export function dealOutcomes(levels: UpgradeLevels, opts: RollOptions): { cards: CardKey[]; p: number }[] {
  const out: { cards: CardKey[]; p: number }[] = [];
  const explore = (script: number[]): void => {
    const rng = new ScriptedRng(script);
    const cards = rollChoices(levels, rng, opts);
    if (rng.unscripted !== null) {
      for (let i = 0; i < rng.unscripted; i++) explore([...script, i]);
      return;
    }
    out.push({ cards: cards.map(cardKey), p: rng.probability });
  };
  explore([]);
  return out;
}

/** The guns of the heavy slot (every gun but the pistol). */
export const HEAVY_GUNS: readonly WeaponId[] = WEAPON_IDS.filter((g) => WEAPONS[g].slot === 'heavy');

/**
 * A moment of the run whose level-up deal the wiki works out: the start, the
 * level new guns come from, and that level with each heavy gun owned (its
 * upgrade card, its attachment and Piercing come into the deal with it, and
 * every other heavy gun's card would replace it).
 */
export type DealScenarioId = 'start' | 'newGun' | 'gunOwned';

export interface DealScenario {
  id: DealScenarioId;
  /** The heavy gun owned, for 'gunOwned'; null otherwise. */
  gun: WeaponId | null;
  /** The cards that can come up, in the game's card order. */
  pool: CardKey[];
  /** Chance that each card of the pool is among the dealt cards. */
  cardChance: Partial<Record<CardKey, number>>;
  /** Chance that at least one card of each rarity is dealt. */
  rarityChance: Record<Rarity, number>;
}

function scenarioInput(id: DealScenarioId, gun: WeaponId | null): { levels: UpgradeLevels; opts: RollOptions } {
  const levels = initialLevels();
  switch (id) {
    case 'start':
      return { levels, opts: { playerLevel: 1 } };
    case 'newGun':
      return { levels, opts: { playerLevel: NEW_GUN_UNLOCK.minPlayerLevel } };
    case 'gunOwned':
      if (!gun) throw new Error('wiki: a gunOwned deal needs its gun');
      return {
        levels: { ...levels, [gun]: NEW_GUN_LEVEL },
        opts: { playerLevel: NEW_GUN_UNLOCK.minPlayerLevel },
      };
  }
}

/** A card's rarity, as the deal weighs it. */
export function keyRarity(key: CardKey): Rarity {
  if (key === 'heal') return cardRarity({ kind: 'heal' });
  const [kind, id] = key.split(':') as ['upgrade' | 'weapon' | 'attachment', string];
  if (kind === 'weapon') return cardRarity({ kind: 'weapon', id: id as WeaponId, level: NEW_GUN_LEVEL });
  if (kind === 'attachment') return cardRarity({ kind: 'attachment', id: id as AttachmentId });
  return cardRarity({ kind: 'upgrade', id: id as UpgradeId });
}

/** The scenarios worked out so far: thousands of deals each, and always the same, so once is enough for both languages. */
const scenarios = new Map<string, DealScenario>();

export function dealScenario(id: DealScenarioId, gun: WeaponId | null = null): DealScenario {
  const key = `${id}:${gun}`;
  const known = scenarios.get(key) ?? workOutScenario(id, gun);
  scenarios.set(key, known);
  return known;
}

function workOutScenario(id: DealScenarioId, gun: WeaponId | null): DealScenario {
  const { levels, opts } = scenarioInput(id, gun);
  const outcomes = dealOutcomes(levels, opts);
  const cardChance: Partial<Record<CardKey, number>> = {};
  const rarityChance = Object.fromEntries(RARITIES.map((r) => [r, 0])) as Record<Rarity, number>;
  for (const o of outcomes) {
    for (const k of new Set(o.cards)) cardChance[k] = (cardChance[k] ?? 0) + o.p;
    for (const r of new Set(o.cards.map(keyRarity))) rarityChance[r] += o.p;
  }
  const pool: CardKey[] = availableUpgrades(levels).map((u) => `upgrade:${u}` as CardKey);
  for (const k of Object.keys(cardChance) as CardKey[]) if (!pool.includes(k)) pool.push(k);
  return { id, gun: id === 'gunOwned' ? gun : null, pool, cardChance, rarityChance };
}

/** The deals the wiki works out: the start, the new guns' level, and that level with each heavy gun owned. */
export const DEAL_SCENARIOS: readonly { id: DealScenarioId; gun: WeaponId | null }[] = [
  { id: 'start', gun: null },
  { id: 'newGun', gun: null },
  ...HEAVY_GUNS.map((gun) => ({ id: 'gunOwned' as const, gun })),
];

export interface RarityRow {
  id: Rarity;
  weight: number;
  /** The cards of this rarity (an empty list: none yet). */
  cards: CardKey[];
}

export function rarityRows(): RarityRow[] {
  return RARITIES.map((id) => ({
    id,
    weight: RARITY_WEIGHT[id],
    cards: [
      ...UPGRADE_IDS.filter((u) => CARD_RARITY[u] === id).map((u) => `upgrade:${u}` as CardKey),
      ...WEAPON_IDS.filter((g) => NEW_WEAPON_RARITY[g] === id).map((g) => `weapon:${g}` as CardKey),
      ...ATTACHMENT_IDS.filter((a) => ATTACHMENTS[a].rarity === id).map((a) => `attachment:${a}` as CardKey),
      ...(cardRarity({ kind: 'heal' }) === id ? (['heal'] as CardKey[]) : []),
    ],
  }));
}

/** Levels with only the given upgrades raised (the pistol at its starting level, as in a run). */
function levelsWith(raised: Partial<UpgradeLevels>): UpgradeLevels {
  return { ...initialLevels(), ...raised };
}

export interface WeaponLevelRow {
  level: number;
  /** Bonus sums from the gun's own levels. */
  damageBonus: number;
  attackSpeedBonus: number;
  /** Damage of one round (one pellet for the shotgun). */
  damage: number;
  /** Rounds a shot: 1, or the shotgun's pellets (beta 1.0). */
  pellets: number;
  /** Damage of a whole shot to one zombie when every round strikes (damage × pellets; a burst of flame's once). */
  damagePerShot: number;
  fireRate: number;
  range: number;
  /** Zombies a round of its own passes through, with no Piercing card (the sniper's, B1); 0 for the others. */
  pierce: number;
  /** A rocket's burst radius (B3); 0 for a gun that fires no rockets. */
  blastRadius: number;
  /** Health a burning zombie loses a second (B4); 0 for a gun that sets nothing burning. */
  burnPerSec: number;
  /** Damage a second to one zombie while the magazine or the tank lasts (damagePerShot × fire rate). */
  burstDps: number;
}

export interface WeaponInfo {
  id: WeaponId;
  /** Which of the two slots it takes (beta 1.0, Z3). */
  slot: GunSlot;
  /** Its card's rarity; null for the gun the run starts with. */
  rarity: Rarity | null;
  damage: number;
  pellets: number;
  /** The cone the pellets spread over (degrees; 0 for one round). */
  spreadDeg: number;
  fireRate: number;
  range: number;
  magazine: number;
  /** How it reloads: the whole magazine at once, or shell by shell (the shotgun). */
  reload: 'magazine' | 'shells';
  /** The whole magazine's time, or one shell's. */
  reloadSec: number;
  bulletSpeed: number;
  /** How fast it turns onto a new target (degrees a second; Z2). */
  turnDegPerSec: number;
  /** How much it slows the soldier while in the hands (a fraction, B6): 0 for the pistol. */
  carryMovePct: number;
  /** The soldier's move speed with it in the hands and no other boost (metres a second, B6). */
  heldMoveSpeed: number;
  /** Whether Piercing works with it (X3). */
  highCaliber: boolean;
  /** What leaves the muzzle (beta 1.2): rounds, a rocket that bursts, or flames. */
  projectile: 'round' | 'rocket' | 'flame';
  /** Zombies a round of its own passes through at level 1 (the sniper, B1); 0 for the others. */
  pierce: number;
  /** A rocket's burst at level 1 (B3); null without rockets. */
  blast: BlastDef | null;
  /** The flames and the burn they set (B4); null without flames. */
  flame: FlameDef | null;
  /** Litres a shot burns from a fuel tank (B4); 0 for a gun with a magazine. */
  fuelPerShot: number;
  /** A full tank in litres (magazine × fuelPerShot); 0 for a gun with a magazine. */
  tankLitres: number;
  levels: WeaponLevelRow[];
}

export function weaponInfo(id: WeaponId): WeaponInfo {
  const def = WEAPONS[id];
  const levels: WeaponLevelRow[] = [];
  for (let level = 1; level <= gunMaxLevel(id); level++) {
    const s = computeStats(levelsWith({ [id]: level }), NO_SUPPLY, id);
    // A burst of flame scorches each zombie once, however many of its puffs reach it (B4): its puffs are not pellets.
    const blowsOnOne = s.projectile === 'flame' ? 1 : s.pellets;
    levels.push({
      level,
      damageBonus: s.damageBonus,
      attackSpeedBonus: s.attackSpeedBonus,
      damage: s.damage,
      pellets: s.pellets,
      damagePerShot: s.damage * blowsOnOne,
      fireRate: s.fireRate,
      range: s.range,
      pierce: s.pierce,
      blastRadius: s.blast?.radius ?? 0,
      burnPerSec: s.flame ? s.flame.burnTick / s.flame.burnTickSec : 0,
      burstDps: s.damage * blowsOnOne * s.fireRate,
    });
  }
  return {
    id,
    slot: def.slot,
    rarity: NEW_WEAPON_RARITY[id],
    damage: def.damage,
    pellets: def.pellets,
    spreadDeg: def.spreadDeg,
    fireRate: def.fireRate,
    range: def.range,
    magazine: def.magazine,
    reload: def.reload,
    reloadSec: def.reloadSec,
    bulletSpeed: def.bulletSpeed,
    turnDegPerSec: (AIM_TURN.baseRate * def.turnFactor * 180) / Math.PI,
    carryMovePct: def.carryMovePct,
    heldMoveSpeed: PLAYER.moveSpeed * (1 + def.carryMovePct),
    highCaliber: def.highCaliber,
    projectile: def.projectile,
    pierce: def.pierce,
    blast: def.blast,
    flame: def.flame,
    fuelPerShot: def.fuelPerShot,
    tankLitres: def.magazine * def.fuelPerShot,
    levels,
  };
}

export type PassiveId = 'damage' | 'attackSpeed' | 'hp' | 'move' | 'pickup' | 'xpGain' | 'regen' | 'range' | 'crit' | 'dodge';
export const PASSIVE_IDS: readonly PassiveId[] = [
  'damage',
  'attackSpeed',
  'hp',
  'move',
  'pickup',
  'xpGain',
  'regen',
  // beta 1.1 (A2–A4)
  'range',
  'crit',
  'dodge',
];

export interface PierceRow {
  level: number;
  /**
   * Zombies a round passes through with this level of Piercing: for the M4A1
   * and the minigun (the same), for each pellet of the combat shotgun (beta
   * 1.1, A1), for the rocket launcher and the flamethrower (never) and for
   * the pistol (never).
   */
  highCaliber: number;
  shotgun: number;
  areaGuns: number;
  pistol: number;
}

/** Piercing's levels (X3), as the game's stats work them out for each kind of gun. */
export function pierceLevels(): PierceRow[] {
  const rows: PierceRow[] = [];
  for (let level = 1; level <= MAX_UPGRADE_LEVEL; level++) {
    const at = (gun: WeaponId) => computeStats(levelsWith({ piercing: level, [gun]: NEW_GUN_LEVEL }), NO_SUPPLY, gun).pierce;
    const rifle = at('rifle');
    if (at('minigun') !== rifle) throw new Error('wiki: the minigun pierces as the M4A1 does, or the table needs its own column');
    const area = at('rocket');
    if (at('flamethrower') !== area) throw new Error('wiki: the rocket launcher and the flamethrower share a column');
    rows.push({ level, highCaliber: rifle, shotgun: at('shotgun'), areaGuns: area, pistol: at('pistol') });
  }
  return rows;
}

/**
 * The sniper's piercing (B1): its own, one more each of its levels, and the
 * Piercing card's added on, up to PIERCE.max; past it, each one more adds
 * PIERCE.overflowDamagePct to the damage instead. One row a sniper level, one
 * column a card level.
 */
export interface SniperPierceRow {
  level: number;
  cells: { pierce: number; damagePct: number }[];
}
/** The card levels the sniper's table shows, from none to the top. */
export const SNIPER_PIERCE_CARD_LEVELS: readonly number[] = [0, 2, 4, 6, 8, 10];

export function sniperPierce(): SniperPierceRow[] {
  const rows: SniperPierceRow[] = [];
  for (let level = 1; level <= gunMaxLevel('sniper'); level++) {
    rows.push({
      level,
      cells: SNIPER_PIERCE_CARD_LEVELS.map((card) => {
        const p = pierceOf('sniper', levelsWith({ sniper: level, piercing: card }));
        return { pierce: p.pierce, damagePct: p.overflow * PIERCE.overflowDamagePct };
      }),
    });
  }
  return rows;
}

export interface PassiveLevelRow {
  level: number;
  /**
   * What this level adds: a share for damage, fire rate, move speed, pickup
   * range, XP gain and range; health for hp; health a second for regeneration;
   * a chance (0..1) for critical hits and dodging.
   */
  step: number;
  /** What all levels so far add up to, in the same unit. */
  total: number;
  /**
   * The value in play with only this upgrade raised: pistol damage, pistol fire
   * rate, max health, move speed, the range orbs are pulled in from (m), the XP
   * an orb gives as a multiple, health a second, the pistol's range (m), the
   * chance of a critical hit, the chance to dodge.
   */
  value: number;
}

export function passiveLevels(id: PassiveId): PassiveLevelRow[] {
  const rows: PassiveLevelRow[] = [];
  const base = computeStats(levelsWith({}));
  let prev = base;
  for (let level = 1; level <= MAX_UPGRADE_LEVEL; level++) {
    const s = computeStats(levelsWith({ [id]: level }));
    switch (id) {
      case 'damage':
        rows.push({ level, step: s.damageBonus - prev.damageBonus, total: s.damageBonus - base.damageBonus, value: s.damage });
        break;
      case 'attackSpeed':
        rows.push({
          level,
          step: s.attackSpeedBonus - prev.attackSpeedBonus,
          total: s.attackSpeedBonus - base.attackSpeedBonus,
          value: s.fireRate,
        });
        break;
      case 'hp':
        rows.push({ level, step: s.maxHp - prev.maxHp, total: s.maxHp - base.maxHp, value: s.maxHp });
        break;
      case 'move':
        rows.push({
          level,
          step: s.moveSpeed / base.moveSpeed - prev.moveSpeed / base.moveSpeed,
          total: s.moveSpeed / base.moveSpeed - 1,
          value: s.moveSpeed,
        });
        break;
      case 'pickup':
        rows.push({
          level,
          step: s.pickupRadius / base.pickupRadius - prev.pickupRadius / base.pickupRadius,
          total: s.pickupRadius / base.pickupRadius - 1,
          value: s.pickupRadius,
        });
        break;
      case 'xpGain':
        rows.push({ level, step: s.xpGain - prev.xpGain, total: s.xpGain - base.xpGain, value: s.xpGain });
        break;
      case 'regen':
        rows.push({ level, step: s.regen - prev.regen, total: s.regen - base.regen, value: s.regen });
        break;
      case 'range':
        rows.push({
          level,
          step: s.range / base.range - prev.range / base.range,
          total: s.range / base.range - 1,
          value: s.range,
        });
        break;
      case 'crit':
        rows.push({ level, step: s.critChance - prev.critChance, total: s.critChance - base.critChance, value: s.critChance });
        break;
      case 'dodge':
        rows.push({ level, step: s.dodge - prev.dodge, total: s.dodge - base.dodge, value: s.dodge });
        break;
    }
    prev = s;
  }
  return rows;
}

export interface XpRow {
  level: number;
  /** XP needed to go from this level to the next. */
  toNext: number;
  /** XP collected from the start of the run to reach the next level. */
  total: number;
}

export function xpRows(count = XP_TABLE_LEVELS): XpRow[] {
  const rows: XpRow[] = [];
  let total = 0;
  for (let level = 1; level <= count; level++) {
    const toNext = xpToNext(level);
    total += toNext;
    rows.push({ level, toNext, total });
  }
  return rows;
}

export interface EnemyInfo {
  id: EnemyKind;
  hp: number;
  speed: number;
  damage: number;
  cooldown: number;
  windup: number;
  attackRange: number;
  knockbackResist: number;
  scalesWithTime: boolean;
  /** Whether the difficulty curve also raises its speed. */
  speedScales: boolean;
  /** Whether rounds stop in it, Piercing or not. */
  stopsRounds: boolean;
  xp: number;
}

export function enemyInfo(id: EnemyKind): EnemyInfo {
  const e = ENEMIES[id];
  return {
    id,
    hp: e.hp,
    speed: e.speed,
    damage: e.damage,
    cooldown: e.cooldown,
    windup: e.windup,
    attackRange: e.attackRange,
    knockbackResist: e.knockbackResist,
    scalesWithTime: e.scalesWithTime,
    speedScales: e.speedScales,
    stopsRounds: e.stopsRounds,
    xp: XP_VALUE[id],
  };
}

/** Every enemy, weakest first and the Giant last. */
export const ENEMY_IDS: readonly EnemyKind[] = ['walker', 'spitter', 'runner', 'exploder', 'tank', 'boss'];

/** A zombie's values as it appears at a given minute. */
export interface ScaledEnemy {
  hp: number;
  damage: number;
  speed: number;
}

export interface DifficultyMinute extends DifficultyRow {
  minute: number;
  /** Each zombie that grows with time, as it appears at the start of this minute. */
  walker: ScaledEnemy;
  spitter: ScaledEnemy;
  runner: ScaledEnemy;
  exploder: ScaledEnemy;
  tank: ScaledEnemy;
}

/** A zombie's values on a row of the curve, the way the game spawns it (Run.spawnEnemy). */
export function scaledEnemy(kind: EnemyKind, row: DifficultyRow): ScaledEnemy {
  const e = ENEMIES[kind];
  const grows = e.scalesWithTime;
  return {
    hp: e.hp * (grows ? row.hpMul : 1),
    damage: e.damage * (grows ? row.damageMul : 1),
    speed: e.speed * (grows && e.speedScales ? row.speedMul : 1),
  };
}

export function difficultyMinutes(): DifficultyMinute[] {
  return DIFFICULTY.map((row, minute) => ({
    ...row,
    minute,
    walker: scaledEnemy('walker', row),
    spitter: scaledEnemy('spitter', row),
    runner: scaledEnemy('runner', row),
    exploder: scaledEnemy('exploder', row),
    tank: scaledEnemy('tank', row),
  }));
}

export interface DifficultyModeRow extends DifficultyMode {
  id: DifficultyId;
}

/** The four difficulties of the map's options (Y6): what each multiplies, from the start of a run to its end. */
export function difficultyModes(): DifficultyModeRow[] {
  return DIFFICULTY_IDS.map((id) => ({ id, ...DIFFICULTY_MODES[id] }));
}

export interface LootRow {
  kind: LootKind;
  rarity: LootRarity;
  /** Chance a broken crate holds this loot, by its rarity. */
  chance: number;
}

export function lootRows(): LootRow[] {
  const chances = lootChances(LOOT_RARITY, NORMAL_RULES);
  return LOOT_KINDS.map((kind) => ({ kind, rarity: LOOT_RARITY[kind], chance: chances[kind] }));
}

export interface BlockRow {
  kind: BlockKind;
  weight: number;
  /** Share of the city's blocks of this kind, apart from the start plaza. */
  share: number;
}

export function blockRows(): BlockRow[] {
  const total = BLOCK_KIND_WEIGHTS.reduce((a, b) => a + b, 0);
  return BLOCK_KINDS.map((kind, i) => {
    const weight = BLOCK_KIND_WEIGHTS[i] as number;
    return { kind, weight, share: weight / total };
  });
}

export interface MapInfo {
  chunkSize: number;
  chunksPerSide: number;
  side: number;
  area: number;
  /** Seconds to walk straight across at the survivor's base speed. */
  crossSec: number;
  blocks: BlockRow[];
}

export function mapInfo(): MapInfo {
  const side = WORLD_MAX - WORLD_MIN;
  return {
    chunkSize: CHUNK_SIZE,
    chunksPerSide: 2 * MAP.chunkRadius + 1,
    side,
    area: side * side,
    crossSec: side / PLAYER.moveSpeed,
    blocks: blockRows(),
  };
}

/** The Speedloader's effect on the combat shotgun, as the game's stats work it out. */
function speedloaderInfo(): WikiData['speedloader'] {
  const levels = levelsWith({ shotgun: NEW_GUN_LEVEL });
  const plain = computeStats(levels, NO_SUPPLY, 'shotgun', undefined, false, NO_ATTACHMENTS);
  const fitted = computeStats(levels, NO_SUPPLY, 'shotgun', undefined, false, { ...NO_ATTACHMENTS, speedloader: true });
  return {
    reloadCut: SPEEDLOADER.reloadCut,
    shellSec: plain.reloadSec,
    shellSecWith: fitted.reloadSec,
    tubeSec: plain.reloadSec * plain.magazine,
    tubeSecWith: fitted.reloadSec * fitted.magazine,
  };
}

export interface AttachmentInfo extends AttachmentDef {
  id: AttachmentId;
}

/** Everything the wiki prints, as numbers. */
export interface WikiData {
  /** The game's version (X1). */
  version: string;
  run: { bossTimeSec: number; surgeAtSecond: number; surgeRingRadius: number };
  player: typeof PLAYER;
  /** The survivor's move speed with the move upgrade at its top level (m/s). */
  topMoveSpeed: number;
  rarities: RarityRow[];
  deals: DealScenario[];
  /** The player level from which a new gun's card can come (NEW_GUN_UNLOCK). */
  newGunUnlockLevel: number;
  newGunLevel: number;
  maxUpgradeLevel: number;
  healFraction: number;
  weapons: WeaponInfo[];
  passives: Record<PassiveId, PassiveLevelRow[]>;
  passiveStep: typeof PASSIVES;
  pierce: PierceRow[];
  /** The sniper's own piercing with the card's (B1), and the limit. */
  sniperPierce: SniperPierceRow[];
  pierceLimit: typeof PIERCE;
  /** Explosive Bullets (B1) and the Napalm Rocket (B3). */
  explosiveBullets: typeof EXPLOSIVE_BULLETS;
  napalm: typeof NAPALM;
  attachments: AttachmentInfo[];
  dualPistols: typeof DUAL_PISTOLS;
  militaryDrum: typeof MILITARY_DRUM;
  /** The Speedloader (beta 1.1, A1): the share it cuts, and one shell's and a full tube's time without and with it. */
  speedloader: { reloadCut: number; shellSec: number; shellSecWith: number; tubeSec: number; tubeSecWith: number };
  /** Revive (A5): the health it gives back and the shield's seconds. */
  revive: typeof REVIVE;
  /** Critical hits (A3): the chance at the start and the damage multiple. */
  crit: { base: number; multiplier: number };
  /** Dodging (A2): the chance at the start and the blows that cannot be dodged. */
  dodge: { base: number; unavoidable: readonly string[] };
  /** The two slots (beta 1.0, Z3): a new gun's card for a full slot weighs this much of its rarity's weight. */
  inventory: typeof INVENTORY;
  /** Damage lost with distance (Z7): this share at the gun's full range. */
  falloff: typeof DAMAGE_FALLOFF;
  /** The aim's turn rate (Z2), before each gun's factor. */
  aimTurnDegPerSec: number;
  /** The soldier's move speed with nothing raising or lowering it (metres a second). */
  baseMoveSpeed: number;
  rerollsPerRun: number;
  xp: XpRow[];
  enemies: EnemyInfo[];
  spitter: { fireRange: number; preferredMin: number; preferredMax: number; projectileSpeed: number; projectileRange: number };
  tankSlam: typeof TANK_SLAM;
  exploderBlast: typeof EXPLODER_BLAST;
  difficulty: DifficultyMinute[];
  bossPhase: typeof BOSS_PHASE_SPAWN;
  bossHp: number;
  crate: typeof CRATE;
  loot: LootRow[];
  map: MapInfo;
  maps: readonly MapId[];
  modes: DifficultyModeRow[];
  /** Zombies whose move speed the difficulty leaves alone (Y6). */
  modeSpeedExempt: EnemyKind[];
  night: typeof NIGHT;
  cheats: typeof CHEATS;
}

export function wikiData(): WikiData {
  return {
    version: GAME_VERSION,
    run: { bossTimeSec: RUN.bossTimeSec, surgeAtSecond: SURGE.atSecond, surgeRingRadius: SURGE.ringRadius },
    player: PLAYER,
    topMoveSpeed: computeStats(levelsWith({ move: MAX_UPGRADE_LEVEL })).moveSpeed,
    rarities: rarityRows(),
    deals: DEAL_SCENARIOS.map((s) => dealScenario(s.id, s.gun)),
    newGunUnlockLevel: NEW_GUN_UNLOCK.minPlayerLevel,
    newGunLevel: NEW_GUN_LEVEL,
    maxUpgradeLevel: MAX_UPGRADE_LEVEL,
    healFraction: HEAL_FRACTION,
    weapons: WEAPON_IDS.map(weaponInfo),
    passives: Object.fromEntries(PASSIVE_IDS.map((id) => [id, passiveLevels(id)])) as Record<PassiveId, PassiveLevelRow[]>,
    passiveStep: PASSIVES,
    pierce: pierceLevels(),
    sniperPierce: sniperPierce(),
    pierceLimit: PIERCE,
    explosiveBullets: EXPLOSIVE_BULLETS,
    napalm: NAPALM,
    attachments: ATTACHMENT_IDS.map((id) => ({ id, ...ATTACHMENTS[id] })),
    dualPistols: DUAL_PISTOLS,
    militaryDrum: MILITARY_DRUM,
    speedloader: speedloaderInfo(),
    revive: REVIVE,
    crit: { base: PLAYER.critChance, multiplier: CRIT.multiplier },
    dodge: { base: PLAYER.dodge, unavoidable: DODGE.unavoidable },
    inventory: INVENTORY,
    falloff: DAMAGE_FALLOFF,
    aimTurnDegPerSec: (AIM_TURN.baseRate * 180) / Math.PI,
    baseMoveSpeed: PLAYER.moveSpeed,
    rerollsPerRun: REROLL.perRun,
    xp: xpRows(),
    enemies: ENEMY_IDS.map(enemyInfo),
    spitter: {
      fireRange: SPITTER.fireRange,
      preferredMin: SPITTER.preferredMin,
      preferredMax: SPITTER.preferredMax,
      projectileSpeed: SPITTER.projectileSpeed,
      projectileRange: SPITTER.projectileRange,
    },
    tankSlam: TANK_SLAM,
    exploderBlast: EXPLODER_BLAST,
    difficulty: difficultyMinutes(),
    bossPhase: BOSS_PHASE_SPAWN,
    bossHp: BOSS.hp,
    crate: CRATE,
    loot: lootRows(),
    map: mapInfo(),
    maps: MAP_IDS,
    modes: difficultyModes(),
    modeSpeedExempt: ENEMY_IDS.filter((id) => !ENEMIES[id].speedScales),
    night: NIGHT,
    cheats: CHEATS,
  };
}
