/**
 * The game wiki's numbers (W5). Every value here is read from the game's own
 * configuration (src/config/balance.ts) or worked out by the game's own code
 * (the card deal, the stat sums, the XP curve), so the wiki is rebuilt, never
 * edited by hand, when the game changes. wiki-doc.ts turns these numbers into
 * the wiki's text in each language; build_wiki.py lays that out as a PDF.
 */
import {
  BOSS,
  BOSS_PHASE_SPAWN,
  CARD_RARITY,
  CHEATS,
  CRATE,
  DIFFICULTY,
  ENEMIES,
  HEAL_FRACTION,
  LOOT_KINDS,
  MAP,
  MAX_UPGRADE_LEVEL,
  NEW_GUN_LEVEL,
  NEW_WEAPON_RARITY,
  PASSIVES,
  PLAYER,
  RARITIES,
  RARITY_WEIGHT,
  RIFLE_UNLOCK,
  RUN,
  SPITTER,
  SURGE,
  UPGRADE_IDS,
  WEAPONS,
  WEAPON_IDS,
  XP_VALUE,
  type AttachmentId,
  type DifficultyRow,
  type EnemyKind,
  type LootKind,
  type Rarity,
  type UpgradeId,
  type WeaponId,
} from '../../src/config/balance';
import { Rng } from '../../src/core/rng';
import { BLOCK_KINDS, BLOCK_KIND_WEIGHTS, CHUNK_SIZE, type BlockKind } from '../../src/sim/city-layout';
import { xpToNext } from '../../src/sim/leveling';
import { computeStats, initialLevels, NO_SUPPLY, type UpgradeLevels } from '../../src/sim/stats';
import { availableUpgrades, cardRarity, rollChoices, type RollOptions, type UpgradeChoice } from '../../src/sim/upgrades';
import { WORLD_MAX, WORLD_MIN } from '../../src/sim/world-bounds';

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

/** A moment of the run whose level-up deal the wiki works out. */
export type DealScenarioId = 'start' | 'newGun' | 'rifleHeld';

export interface DealScenario {
  id: DealScenarioId;
  /** The cards that can come up, in the game's card order. */
  pool: CardKey[];
  /** Chance that each card of the pool is among the dealt cards. */
  cardChance: Partial<Record<CardKey, number>>;
  /** Chance that at least one card of each rarity is dealt. */
  rarityChance: Record<Rarity, number>;
}

function scenarioInput(id: DealScenarioId): { levels: UpgradeLevels; opts: RollOptions } {
  const levels = initialLevels();
  switch (id) {
    case 'start':
      return { levels, opts: { playerLevel: 1, held: 'pistol' } };
    case 'newGun':
      return { levels, opts: { playerLevel: RIFLE_UNLOCK.minPlayerLevel, held: 'pistol' } };
    case 'rifleHeld':
      return {
        levels: { ...levels, rifle: NEW_GUN_LEVEL },
        opts: { playerLevel: RIFLE_UNLOCK.minPlayerLevel, held: 'rifle' },
      };
  }
}

/** A card's rarity, as the deal weighs it. */
export function keyRarity(key: CardKey): Rarity {
  if (key === 'heal') return cardRarity({ kind: 'heal' });
  const [kind, id] = key.split(':') as ['upgrade' | 'weapon' | 'attachment', string];
  if (kind === 'weapon') return cardRarity({ kind: 'weapon', id: id as 'rifle' });
  if (kind === 'attachment') return cardRarity({ kind: 'attachment', id: id as AttachmentId });
  return cardRarity({ kind: 'upgrade', id: id as UpgradeId });
}

export function dealScenario(id: DealScenarioId): DealScenario {
  const { levels, opts } = scenarioInput(id);
  const outcomes = dealOutcomes(levels, opts);
  const cardChance: Partial<Record<CardKey, number>> = {};
  const rarityChance = Object.fromEntries(RARITIES.map((r) => [r, 0])) as Record<Rarity, number>;
  for (const o of outcomes) {
    for (const k of new Set(o.cards)) cardChance[k] = (cardChance[k] ?? 0) + o.p;
    for (const r of new Set(o.cards.map(keyRarity))) rarityChance[r] += o.p;
  }
  const pool: CardKey[] = availableUpgrades(levels, opts.held).map((u) => `upgrade:${u}` as CardKey);
  for (const k of Object.keys(cardChance) as CardKey[]) if (!pool.includes(k)) pool.push(k);
  return { id, pool, cardChance, rarityChance };
}

export const DEAL_SCENARIOS: readonly DealScenarioId[] = ['start', 'newGun', 'rifleHeld'];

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
      ...(Object.keys(NEW_WEAPON_RARITY) as 'rifle'[])
        .filter((g) => NEW_WEAPON_RARITY[g] === id)
        .map((g) => `weapon:${g}` as CardKey),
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
  damage: number;
  fireRate: number;
  /** Damage a second while the magazine lasts (damage × fire rate). */
  burstDps: number;
}

export interface WeaponInfo {
  id: WeaponId;
  damage: number;
  fireRate: number;
  range: number;
  magazine: number;
  reloadSec: number;
  bulletSpeed: number;
  levels: WeaponLevelRow[];
}

export function weaponInfo(id: WeaponId): WeaponInfo {
  const def = WEAPONS[id];
  const levels: WeaponLevelRow[] = [];
  for (let level = 1; level <= MAX_UPGRADE_LEVEL; level++) {
    const s = computeStats(levelsWith({ [id]: level }), NO_SUPPLY, id);
    levels.push({
      level,
      damageBonus: s.damageBonus,
      attackSpeedBonus: s.attackSpeedBonus,
      damage: s.damage,
      fireRate: s.fireRate,
      burstDps: s.damage * s.fireRate,
    });
  }
  return {
    id,
    damage: def.damage,
    fireRate: def.fireRate,
    range: def.range,
    magazine: def.magazine,
    reloadSec: def.reloadSec,
    bulletSpeed: def.bulletSpeed,
    levels,
  };
}

export type PassiveId = 'damage' | 'attackSpeed' | 'hp' | 'move';
export const PASSIVE_IDS: readonly PassiveId[] = ['damage', 'attackSpeed', 'hp', 'move'];

export interface PassiveLevelRow {
  level: number;
  /** What this level adds: a share for damage, fire rate and move speed, health for hp. */
  step: number;
  /** What all levels so far add up to, in the same unit. */
  total: number;
  /** The value in play with only this upgrade raised (pistol damage, pistol fire rate, max health, move speed). */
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
    xp: XP_VALUE[id],
  };
}

export const ENEMY_IDS: readonly EnemyKind[] = ['walker', 'spitter', 'boss'];

export interface DifficultyMinute extends DifficultyRow {
  minute: number;
  /** A walker's and a spitter's values when they appear at the start of this minute. */
  walker: { hp: number; damage: number; speed: number };
  spitter: { hp: number; damage: number; speed: number };
}

export function difficultyMinutes(): DifficultyMinute[] {
  return DIFFICULTY.map((row, minute) => {
    const scaled = (k: 'walker' | 'spitter') => ({
      hp: ENEMIES[k].hp * row.hpMul,
      damage: ENEMIES[k].damage * row.damageMul,
      speed: ENEMIES[k].speed * row.speedMul,
    });
    return { ...row, minute, walker: scaled('walker'), spitter: scaled('spitter') };
  });
}

export interface LootRow {
  kind: LootKind;
  /** Chance a broken crate holds this loot (each kind is equally likely). */
  chance: number;
}

export function lootRows(): LootRow[] {
  return LOOT_KINDS.map((kind) => ({ kind, chance: 1 / LOOT_KINDS.length }));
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

/** Everything the wiki prints, as numbers. */
export interface WikiData {
  run: { bossTimeSec: number; surgeAtSecond: number; surgeRingRadius: number };
  player: typeof PLAYER;
  rarities: RarityRow[];
  deals: DealScenario[];
  rifleUnlockLevel: number;
  newGunLevel: number;
  maxUpgradeLevel: number;
  healFraction: number;
  weapons: WeaponInfo[];
  passives: Record<PassiveId, PassiveLevelRow[]>;
  passiveStep: typeof PASSIVES;
  xp: XpRow[];
  enemies: EnemyInfo[];
  spitter: { fireRange: number; preferredMin: number; preferredMax: number; projectileSpeed: number; projectileRange: number };
  difficulty: DifficultyMinute[];
  bossPhase: typeof BOSS_PHASE_SPAWN;
  bossHp: number;
  crate: typeof CRATE;
  loot: LootRow[];
  map: MapInfo;
  cheats: typeof CHEATS;
}

export function wikiData(): WikiData {
  return {
    run: { bossTimeSec: RUN.bossTimeSec, surgeAtSecond: SURGE.atSecond, surgeRingRadius: SURGE.ringRadius },
    player: PLAYER,
    rarities: rarityRows(),
    deals: DEAL_SCENARIOS.map(dealScenario),
    rifleUnlockLevel: RIFLE_UNLOCK.minPlayerLevel,
    newGunLevel: NEW_GUN_LEVEL,
    maxUpgradeLevel: MAX_UPGRADE_LEVEL,
    healFraction: HEAL_FRACTION,
    weapons: WEAPON_IDS.map(weaponInfo),
    passives: Object.fromEntries(PASSIVE_IDS.map((id) => [id, passiveLevels(id)])) as Record<PassiveId, PassiveLevelRow[]>,
    passiveStep: PASSIVES,
    xp: xpRows(),
    enemies: ENEMY_IDS.map(enemyInfo),
    spitter: {
      fireRange: SPITTER.fireRange,
      preferredMin: SPITTER.preferredMin,
      preferredMax: SPITTER.preferredMax,
      projectileSpeed: SPITTER.projectileSpeed,
      projectileRange: SPITTER.projectileRange,
    },
    difficulty: difficultyMinutes(),
    bossPhase: BOSS_PHASE_SPAWN,
    bossHp: BOSS.hp,
    crate: CRATE,
    loot: lootRows(),
    map: mapInfo(),
    cheats: CHEATS,
  };
}
