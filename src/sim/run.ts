import {
  ATTACHMENTS,
  CHALLENGES,
  CHARACTERS,
  CHEATS,
  DEFAULT_CHARACTER,
  CRIT,
  DEFAULT_CRATE_SETTINGS,
  ENEMIES,
  ENEMY_KINDS,
  GIANT_VISIT_XP,
  HEAL_FRACTION,
  LOOT_KINDS,
  NEW_GUN_LEVEL,
  NORMAL_RULES,
  PISTOL,
  REROLL,
  RUN,
  SIM,
  SPAWN,
  WEAPON_IDS,
  WEAPONS,
  XP_VALUE,
  DIFFICULTY_MODES,
  type AttachmentId,
  type ChallengeId,
  type CharacterId,
  type CrateSettings,
  type DifficultyId,
  type DifficultyMode,
  type EnemyKind,
  type TimeOfDay,
  type LootKind,
  type RunRules,
  type SupplyBoost,
  type ViewBox,
  type WeaponId,
} from '../config/balance';
import { Rng } from '../core/rng';
import {
  cheatBonus,
  enemyFactor,
  noCheats,
  stepCheat,
  stepEnemyCheat,
  stepSpecial,
  type CheatStat,
  type CheatState,
  type EnemyCheatStat,
  type SpecialCheat,
} from './cheats';
import { difficultyAt } from './difficulty';
import { PLAYER_START } from './city-layout';
import { CrateDirector, crateGuns, giveGun, lootChances } from './crate-sim';
import { burst, removeCorpses, updateEnemies, updateSpits } from './enemy-sim';
import type { Bullet, Charge, Crate, Enemy, FireZone, Loot, Orb, Player, Spit } from './entities';
import type { RunEvent } from './events';
import { updateBurns, updateCharges, updateFires } from './fire-sim';
import { FlowField } from './flowfield';
import { pickStart } from './start-point';
import type { AimMode, InputState } from './input';
import { addXp, xpToNext } from './leveling';
import { dropOrb, updateOrbs } from './pickup-sim';
import { newNightLook, updateNightLook } from './night';
import { loadBullets, loadCrate, loadSpit, RUN_SAVE_VERSION, saveBullets, saveCrate, saveSpit, type CardPick, type RunSave } from './run-save';
import { payDebt, updatePlayer } from './player-sim';
import { SpatialHash } from './spatial-hash';
import { SpawnDirector } from './spawner';
import {
  activeWeapon,
  computeStats,
  gunInSlot,
  hpBonus,
  initialLevels,
  NO_ATTACHMENTS,
  noAttachments,
  supplyBonus,
  type PlayerStats,
  type SupplyBonus,
  type UpgradeLevels,
} from './stats';
import { applyChoice, rollChoices, type UpgradeChoice } from './upgrades';
import { updateBullets, updateWeapon } from './weapon-sim';
import { WorldMap, type ChunkGenerator } from './world-map';

/** 'offer': a crate's gun lies underfoot and its slot is full, so the run waits for a yes or a no (Run.offer). */
export type RunState = 'playing' | 'levelup' | 'offer' | 'victory' | 'defeat';

/** A crate's gun waiting for an answer: the one to take and the one it would throw away. */
export interface GunOffer {
  loot: Loot;
  take: WeaponId;
  drop: WeaponId;
}

export interface RunOptions {
  seed: number;
  aimMode: AimMode;
  /** False turns off the spawn director (tests place zombies by hand). */
  spawning?: boolean;
  /** Builds the city's chunks; tests pass hand-made ones. */
  chunks?: ChunkGenerator;
  /** False: a city without its special places, as runs saved before there were any know it. */
  places?: boolean;
  /** Where the survivor begins; by default a place picked from the seed (start-point.ts). */
  start?: { readonly x: number; readonly z: number };
  /** False: no supply crates drop by themselves and none stand in the army's camp (default: as `spawning`). */
  crates?: boolean;
  /** Who is played, from start to end; DEFAULT_CHARACTER if left out. */
  character?: CharacterId;
  /** The run's difficulty (Y6), in force from start to end; Normal by default. */
  difficulty?: DifficultyId;
  /** Day or night (Y6/Y7); day by default. */
  timeOfDay?: TimeOfDay;
  /** The challenge played, if any: its rules hold from start to end, over the difficulty, the time of day and the crate settings. */
  challenge?: ChallengeId | null;
  /** The player's own crate settings; the game's by default. */
  crateSettings?: CrateSettings;
}

/** Running totals of a play-through, for the stats screen. */
export interface RunTally {
  /** Zombie health actually removed (an overkill counts only what was left). */
  damageDealt: number;
  /** Player health actually lost (blows stopped by the grace window count 0). */
  damageTaken: number;
  /** XP of every orb collected. */
  xpCollected: number;
  shotsFired: number;
  /** Rounds that struck a zombie. */
  hits: number;
  /** Supply crates broken open. */
  cratesOpened: number;
  /** Blows the survivor dodged (A2). */
  dodges: number;
  /** Blows of rounds and pellets that were critical hits (A3). */
  crits: number;
}

export interface SpawnOptions {
  /** Seconds the zombie spends rising from the ground before it acts. */
  emerge?: number;
}

/**
 * One play-through, from 00:00 to victory or defeat. Pure simulation: it
 * never touches the DOM or three.js. The app calls step() at a fixed rate and
 * reads the public fields and drained events to draw and play sounds.
 */
export class Run {
  readonly map: WorldMap;
  readonly player: Player;
  readonly enemies: Enemy[] = [];
  readonly bullets: Bullet[] = [];
  readonly spits: Spit[] = [];
  /** The dead about to go off (the powder keg challenge). */
  readonly charges: Charge[] = [];
  /** Napalm fires burning on the ground (B3). */
  readonly fires: FireZone[] = [];
  readonly orbs: Orb[] = [];
  /** The supply crate that dropped, while it stands (one at a time). */
  crate: Crate | null = null;
  /** The army camp's own crates that still stand, each with loot that is known. */
  readonly campCrates: Crate[] = [];
  /** Loot left by broken crates, waiting to be taken. */
  readonly loot: Loot[] = [];
  /** Seconds left of each supply boost (0 = not in force). */
  readonly boosts: Record<SupplyBoost, number> = { damage: 0, attackSpeed: 0, xpGain: 0, freeze: 0 };
  /** The gun a crate gave whose slot is full, while the run waits for the answer. */
  offer: GunOffer | null = null;
  readonly spawner: SpawnDirector;
  readonly crates: CrateDirector;
  flow = new FlowField(SIM.flowRadiusCells);
  readonly hash = new SpatialHash(SIM.hashCell);

  time = 0;
  kills = 0;
  readonly tally: RunTally = { damageDealt: 0, damageTaken: 0, xpCollected: 0, shotsFired: 0, hits: 0, cratesOpened: 0, dodges: 0, crits: 0 };
  state: RunState = 'playing';
  choices: UpgradeChoice[] = [];
  boss: Enemy | null = null;
  /** The zombie auto aim is locked on, if any. */
  target: Enemy | null = null;
  aimMode: AimMode;
  /** God mode: nothing hurts the survivor (the I debug key and the cheat panel). */
  invulnerable = false;
  /** Cheats in force (V3); all off unless the player turns them on from the pause menu. */
  readonly cheats: CheatState = noCheats();
  /** Who is played: their starting gun and weapon set. */
  readonly character: CharacterId;
  /** The challenge played, if any, and the rules in force (NORMAL_RULES without one). */
  readonly challenge: ChallengeId | null;
  readonly rules: RunRules;
  /** How often crates drop, how long their loot lasts and how rare each is. */
  readonly crateSettings: CrateSettings;
  /** The gun race: which gun of the order is in the hands, and the kills made with it. */
  raceStep = 0;
  raceKills = 0;
  /** Giants that have come so far (RunRules.giants). */
  get giantsCome(): number {
    return this.spawner.giantsCome;
  }
  /** Most zombies killed by one round as it went through them (not by a burst it set off). */
  bestRound = 0;
  /** When the survivor last took a step of their own (s of play); being shoved is not one. */
  lastStepAt = 0;
  /** True once a debug helper or the level cheat had a hand in the run: such a run earns no achievements. */
  assisted = false;
  /** The run's difficulty (Y6): picked before the run, the same to its end. */
  readonly difficulty: DifficultyId;
  /** Day or night (Y6/Y7). */
  readonly timeOfDay: TimeOfDay;
  readonly spawning: boolean;
  /** Supply crates drop by themselves. */
  readonly dropping: boolean;
  /** Visible ground around the player; the renderer keeps this current. */
  view: ViewBox = { ...SPAWN.defaultView };
  /** Seconds since victory or defeat (for the outro). */
  endTime = 0;
  /** Level-ups earned but not yet chosen. */
  pendingLevels = 0;
  /** Rerolls of the level-up cards left this run (X2). */
  rerollsLeft: number = REROLL.perRun;
  nextEnemyId = 1;
  nextOrbId = 1;
  nextFireId = 1;

  private events: RunEvent[] = [];
  private readonly standing: Crate[] = [];
  /**
   * Each card picked, oldest first, as the upgrade levels before and after it
   * and the attachment it gave (X7), so the level cheat can take the newest
   * level-up back exactly (V3).
   */
  private readonly picks: CardPick[] = [];
  private bossDefeated = false;
  private readonly cardRng: Rng;
  private readonly lootRng: Rng;
  /** Where each shotgun pellet goes within the cone (Z1). */
  readonly pelletRng: Rng;
  /** Whether a blow that can be dodged is dodged (A2). */
  readonly dodgeRng: Rng;
  /** Whether a round's blow is a critical hit (A3). */
  readonly critRng: Rng;
  private flowTimer = 0;
  private flowCellX = Number.NaN;
  private flowCellZ = Number.NaN;
  private pruneTimer: number = SIM.pruneIntervalSec;

  constructor(opts: RunOptions) {
    const root = new Rng(opts.seed);
    this.map = new WorldMap(opts.seed, opts.chunks, opts.places);
    this.spawner = new SpawnDirector(root.fork(1));
    this.cardRng = root.fork(2);
    this.lootRng = root.fork(3);
    this.crates = new CrateDirector(root.fork(4));
    this.pelletRng = root.fork(5);
    this.dodgeRng = root.fork(6);
    this.critRng = root.fork(7);
    this.aimMode = opts.aimMode;
    this.challenge = opts.challenge ?? null;
    this.rules = this.challenge ? CHALLENGES[this.challenge] : NORMAL_RULES;
    this.character = this.rules.character ?? opts.character ?? DEFAULT_CHARACTER;
    this.difficulty = this.rules.difficulty ?? opts.difficulty ?? 'normal';
    this.timeOfDay = this.rules.timeOfDay ?? opts.timeOfDay ?? 'day';
    this.crateSettings = (this.challenge ? null : opts.crateSettings) ?? DEFAULT_CRATE_SETTINGS;
    this.spawning = opts.spawning ?? true;
    // With every loot set to never, no crate comes: it would have nothing in it.
    const chances = lootChances(this.crateSettings.rarity, this.rules);
    this.dropping = (opts.crates ?? this.spawning) && LOOT_KINDS.some((k) => chances[k] > 0);
    // A hand-made map (tests) has neither the city's open ground nor its camp.
    const start = opts.start ?? (opts.chunks ? PLAYER_START : pickStart(this.map, this.flow, root.fork(8)));
    const startingGun = this.rules.startingGun ?? CHARACTERS[this.character].startingGun;
    const levels = initialLevels(startingGun);
    const stats = this.statsFor(levels, startingGun, NO_ATTACHMENTS);
    this.player = {
      x: start.x,
      z: start.z,
      prevX: start.x,
      prevZ: start.z,
      vx: 0,
      vz: 0,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      iframes: 0,
      regenWait: 0,
      reviveShield: 0,
      reviveUsed: false,
      facing: Math.PI,
      aimX: 0,
      aimZ: -1,
      aiming: false,
      fireCooldown: 0,
      ammo: stats.magazine,
      reloadLeft: 0,
      weapon: stats.weapon,
      rounds: Object.fromEntries(WEAPON_IDS.map((g) => [g, WEAPONS[g].magazine])) as Record<WeaponId, number>,
      attachments: noAttachments(),
      offhand: { ammo: WEAPONS.pistol.magazine, reloadLeft: 0, fireCooldown: 0, aimX: 0, aimZ: -1, aiming: false },
      animPhase: 0,
      nightLook: newNightLook(Math.PI),
      levels,
      stats,
      xp: { level: 1, xp: 0 },
    };
    this.updateFlow(0, true);
    if ((opts.crates ?? this.spawning) && this.map.places && !opts.chunks) this.crates.stockCamp(this);
  }

  /**
   * The run as plain data, to play on from later (./run-save.ts); null once it is
   * over. It shares its records with the run: write it down before the next step.
   */
  save(): RunSave | null {
    if (this.state === 'victory' || this.state === 'defeat') return null;
    const { stats: _, ...player } = this.player;
    const { time, kills, invulnerable, assisted, raceStep, raceKills, bestRound, lastStepAt, pendingLevels, rerollsLeft } = this;
    const { nextEnemyId, nextOrbId, nextFireId } = this;
    return {
      v: RUN_SAVE_VERSION,
      seed: this.map.seed,
      places: this.map.places,
      character: this.character,
      difficulty: this.difficulty,
      timeOfDay: this.timeOfDay,
      challenge: this.challenge,
      crateSettings: this.crateSettings,
      spawning: this.spawning,
      dropping: this.dropping,
      state: this.state,
      now: {
        time,
        kills,
        invulnerable,
        assisted,
        raceStep,
        raceKills,
        bestRound,
        lastStepAt,
        pendingLevels,
        rerollsLeft,
        nextEnemyId,
        nextOrbId,
        nextFireId,
      },
      tally: this.tally,
      boosts: this.boosts,
      cheats: this.cheats,
      player,
      enemies: this.enemies,
      boss: this.boss ? this.enemies.indexOf(this.boss) : -1,
      target: this.target ? this.enemies.indexOf(this.target) : -1,
      ...saveBullets(this.bullets),
      spits: this.spits.map(saveSpit),
      charges: this.charges,
      fires: this.fires,
      orbs: this.orbs,
      crate: this.crate && saveCrate(this.crate),
      campCrates: this.campCrates.map(saveCrate),
      loot: this.loot,
      offer: this.offer && { loot: this.loot.indexOf(this.offer.loot), take: this.offer.take, drop: this.offer.drop },
      choices: this.choices,
      picks: this.picks,
      rng: {
        card: this.cardRng.position,
        loot: this.lootRng.position,
        pellet: this.pelletRng.position,
        dodge: this.dodgeRng.position,
        crit: this.critRng.position,
      },
      spawner: this.spawner.save(),
      crates: this.crates.save(),
      flow: { ...this.flow.target, timer: this.flowTimer },
      pruneTimer: this.pruneTimer,
    };
  }

  /**
   * The saved run, to be played on. `s` comes from readRunSave and belongs to the
   * new run from here on. The survivor is moved to open ground if the city of
   * this version stands where they stood.
   */
  static load(s: RunSave, opts: Pick<RunOptions, 'aimMode' | 'chunks'>): Run {
    const { seed, character, difficulty, timeOfDay, challenge, crateSettings, spawning } = s;
    const run = new Run({ ...opts, seed, places: s.places ?? false, character, difficulty, timeOfDay, challenge, crateSettings, spawning, crates: s.dropping });
    Object.assign(run, s.now);
    Object.assign(run.tally, s.tally);
    Object.assign(run.boosts, s.boosts);
    Object.assign(run.cheats, s.cheats);
    Object.assign(run.player, s.player);
    run.refreshStats();
    run.enemies.push(...s.enemies);
    run.boss = run.enemies[s.boss] ?? null;
    run.target = opts.aimMode === 'auto' ? (run.enemies[s.target] ?? null) : null;
    run.bullets.push(...loadBullets(s));
    run.spits.push(...s.spits.map(loadSpit));
    run.charges.push(...s.charges);
    run.fires.push(...s.fires);
    run.orbs.push(...s.orbs);
    run.crate = s.crate && loadCrate(s.crate);
    run.campCrates.splice(0, Infinity, ...(s.campCrates ?? []).map(loadCrate));
    run.loot.push(...s.loot);
    run.offer = s.offer && { loot: run.loot[s.offer.loot]!, take: s.offer.take, drop: s.offer.drop };
    run.choices = s.choices;
    run.picks.push(...s.picks);
    run.cardRng.at(s.rng.card);
    run.lootRng.at(s.rng.loot);
    run.pelletRng.at(s.rng.pellet);
    run.dodgeRng.at(s.rng.dodge);
    run.critRng.at(s.rng.crit);
    run.spawner.load(s.spawner);
    run.crates.load(s.crates);
    run.state = s.state;
    const p = run.player;
    const open = run.map.blockedAt(p.x, p.z) ? run.map.findWalkableNear(p.x, p.z, 24) : null;
    if (open) {
      p.x = p.prevX = open.x;
      p.z = p.prevZ = open.z;
      run.updateFlow(0, true);
    } else {
      run.flow.update(s.flow.x, s.flow.z, run.map);
      run.flowCellX = Math.floor(s.flow.x);
      run.flowCellZ = Math.floor(s.flow.z);
      run.flowTimer = s.flow.timer;
    }
    run.pruneTimer = s.pruneTimer;
    return run;
  }

  /** Advances the run by one fixed step. Does nothing while cards are shown or a gun waits for an answer. */
  step(dt: number, input: InputState): void {
    if (this.state === 'levelup' || this.state === 'offer') return;
    if (this.state === 'victory' || this.state === 'defeat') {
      // Let falls, orbs and corpses finish behind the result screen.
      this.endTime += dt;
      for (const e of this.enemies) {
        e.prevX = e.x;
        e.prevZ = e.z;
        if (!e.alive) e.deathTime += dt;
      }
      removeCorpses(this);
      return;
    }

    this.time += dt;
    this.rebuildHash();
    updatePlayer(this, dt, input);
    updateWeapon(this, dt, input);
    updateNightLook(this, dt, input);
    updateBullets(this, dt);
    // Fire bites after the shots of this step, before the zombies move (B3, B4).
    updateFires(this, dt);
    updateBurns(this, dt);
    updateCharges(this, dt);
    this.updateFlow(dt, false);
    updateEnemies(this, dt);
    updateSpits(this, dt);
    updateOrbs(this, dt);
    this.crates.update(this, dt, this.dropping);
    this.spawner.update(this, dt);
    removeCorpses(this);
    // After the kills of this step: the next gun of the race, and the debt they paid.
    this.advanceRace();
    payDebt(this, dt);

    this.pruneTimer -= dt;
    if (this.pruneTimer <= 0) {
      this.pruneTimer += SIM.pruneIntervalSec;
      this.map.prune(this.player.x, this.player.z, SIM.pruneKeepChunks);
    }

    this.resolveOutcome();
  }

  /** Answers a crate's gun: takes it for the gun it replaces, or leaves it lying. */
  answerOffer(take: boolean): void {
    const offer = this.offer;
    if (this.state !== 'offer' || !offer) return;
    this.offer = null;
    if (take) {
      giveGun(this, offer.loot);
      this.loot.splice(this.loot.indexOf(offer.loot), 1);
    } else {
      offer.loot.declined = true;
    }
    this.state = 'playing';
    this.openLevelUp();
  }

  /** True once the gun race has no gun left to give (always, without one). */
  raceOver(): boolean {
    const race = this.rules.race;
    return !race || this.raceStep >= race.guns.length - 1;
  }

  /**
   * The gun race: once enough zombies fell to the gun in the hands, the next one
   * takes its place, loaded, at the same level. Kills to spare (one rocket, many
   * zombies) count toward the one after it.
   */
  private advanceRace(): void {
    const race = this.rules.race;
    if (!race || this.raceOver()) return;
    const goal = race.kills[this.raceStep] ?? 0;
    if (this.raceKills < goal) return;
    const p = this.player;
    const old = p.weapon;
    const next = race.guns[++this.raceStep]!;
    this.raceKills -= goal;
    p.levels = { ...p.levels, [old]: 0, [next]: p.levels[old] };
    p.weapon = next;
    p.reloadLeft = 0;
    p.offhand.aiming = false;
    this.refreshStats();
    p.ammo = p.stats.magazine;
    this.emit({ type: 'weaponChange', weapon: next });
    this.emit({ type: 'raceGun', weapon: next, step: this.raceStep + 1, of: race.guns.length });
  }

  /** Picks card i of the current level-up; shows the next round if one is queued. */
  choose(i: number): void {
    if (this.state !== 'levelup') return;
    const choice = this.choices[i];
    if (!choice) return;
    const before = this.player.levels;
    this.applyUpgrade(choice);
    this.picks.push({ before, after: this.player.levels, attachment: choice.kind === 'attachment' ? choice.id : null });
    this.pendingLevels = Math.max(0, this.pendingLevels - 1);
    this.choices = [];
    this.state = 'playing';
    // The next level's cards, if one is waiting and there is anything left to deal.
    this.openLevelUp();
  }

  /**
   * Deals the level-up cards again (X2), by the same rules as the first deal
   * (the same card may come back), and spends one reroll. False, and nothing
   * changes, outside the cards or with no rerolls left.
   */
  reroll(): boolean {
    if (this.state !== 'levelup' || this.rerollsLeft <= 0) return false;
    this.rerollsLeft--;
    this.choices = this.rollCards();
    this.emit({ type: 'reroll', left: this.rerollsLeft });
    return true;
  }

  /** Applies a card's effect to the player (also used by tests and debug). */
  applyUpgrade(choice: UpgradeChoice): void {
    const p = this.player;
    if (choice.kind === 'heal') {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * HEAL_FRACTION);
      return;
    }
    if (choice.kind === 'attachment') {
      this.gainAttachment(choice.id);
      return;
    }
    const before = hpBonus(p.levels.hp);
    p.levels = applyChoice(p.levels, choice);
    if (choice.kind === 'weapon') {
      // The new gun comes loaded into the hands; the old one is put away with
      // its rounds (a reload of it is dropped and starts again when it is back).
      // A gun it replaces is thrown away (Z3): taken again later, it comes loaded.
      p.rounds[p.weapon] = p.ammo;
      if (choice.replaces) p.rounds[choice.replaces] = WEAPONS[choice.replaces].magazine;
      p.weapon = choice.id;
      p.reloadLeft = 0;
    }
    p.stats = this.statsFor(p.levels, p.weapon);
    // Loaded with the magazine it has now (a rifle taken back with its drum holds 100).
    if (choice.kind === 'weapon') p.ammo = p.stats.magazine;
    const gained = hpBonus(p.levels.hp) - before;
    p.maxHp = p.stats.maxHp;
    if (gained > 0) p.hp = Math.min(p.maxHp, p.hp + gained);
    if (choice.kind === 'weapon') this.emit({ type: 'weaponChange', weapon: p.weapon });
  }

  /**
   * Takes an attachment for good (X7). The second pistol comes loaded and
   * half a shot behind the first, so the two fire in turn.
   */
  private gainAttachment(id: AttachmentId): void {
    const p = this.player;
    if (p.attachments[id]) return;
    p.attachments[id] = true;
    if (id === 'dualPistols') {
      const o = p.offhand;
      o.ammo = WEAPONS.pistol.magazine;
      o.reloadLeft = 0;
      o.fireCooldown = p.stats.fireInterval / 2;
      o.aiming = false;
    } else if (id === 'speedloader' || id === 'explosiveBullets' || id === 'napalm') {
      // Shells load faster from the next one on (A1); the next round, rocket, burst (B1, B3).
      this.refreshStats();
    } else if (id === 'militaryDrum') {
      // The drum goes on full (Z4): a reload of the rifle under way is dropped.
      this.refreshStats();
      const drum = computeStats(p.levels, this.supplyBonus(), 'rifle', cheatBonus(this.cheats), false, p.attachments).magazine;
      p.rounds.rifle = drum;
      if (p.weapon === 'rifle') {
        const wasReloading = p.reloadLeft > 0;
        p.ammo = drum;
        p.reloadLeft = 0;
        if (wasReloading) this.emit({ type: 'reloadEnd', weapon: p.weapon });
      }
    }
    this.emit({ type: 'attachmentGained', id });
  }

  /** Takes an attachment back (the level cheat undoing its card). */
  private loseAttachment(id: AttachmentId): void {
    const p = this.player;
    if (!p.attachments[id]) return;
    p.attachments[id] = false;
    if (id === 'dualPistols') {
      p.offhand.aiming = false;
      p.offhand.reloadLeft = 0;
    } else if (id === 'militaryDrum') {
      // Back to the 30-round magazine: rounds over it are gone.
      this.refreshStats();
      p.rounds.rifle = Math.min(p.rounds.rifle, WEAPONS.rifle.magazine);
      if (p.weapon === 'rifle') p.ammo = Math.min(p.ammo, p.stats.magazine);
    } else if (id === 'speedloader' || id === 'explosiveBullets' || id === 'napalm') {
      this.refreshStats();
    }
    // A Revive taken back stays spent if it was used (A5): `reviveUsed` keeps its card out of the deal.
  }

  /**
   * Puts the gun in the hands away and takes out `id` (U8). Each gun keeps
   * the rounds left in its magazine; a reload cut short starts again from the
   * beginning when that gun comes back. False (and nothing changes) for a gun
   * not owned or the one already in the hands.
   */
  switchWeapon(id: WeaponId): boolean {
    const p = this.player;
    if (id === p.weapon || p.levels[id] <= 0) return false;
    p.rounds[p.weapon] = p.ammo;
    p.weapon = id;
    p.stats = this.statsFor(p.levels, id);
    p.ammo = this.cheats.infiniteAmmo ? p.stats.magazine : Math.min(p.rounds[id], p.stats.magazine);
    p.reloadLeft = p.ammo <= 0 ? p.stats.reloadSec : 0;
    // The second pistol kept its rounds while put away; a reload cut short starts again.
    const o = p.offhand;
    o.aiming = false;
    if (id === 'pistol') {
      if (this.cheats.infiniteAmmo) o.ammo = p.stats.magazine;
      o.reloadLeft = o.ammo <= 0 ? p.stats.reloadSec : 0;
    }
    this.emit({ type: 'weaponChange', weapon: id });
    return true;
  }

  /** The supply boosts in force, as stat percentages. */
  supplyBonus(): SupplyBonus {
    return supplyBonus(this.boosts);
  }

  /** Recomputes the player's values after a boost or a cheat starts or ends. */
  refreshStats(): void {
    this.player.stats = this.statsFor(this.player.levels, this.player.weapon);
  }

  /** The player's values for these levels and gun, with the boosts, cheats and attachments in force. */
  private statsFor(
    levels: UpgradeLevels,
    held: WeaponId,
    attachments: Readonly<Record<AttachmentId, boolean>> = this.player.attachments,
  ): PlayerStats {
    return computeStats(levels, this.supplyBonus(), held, cheatBonus(this.cheats), this.timeOfDay === 'night', attachments, this.rules);
  }

  /** Puts a supply crate at (x, z), replacing any standing one (tests and debug). */
  placeCrate(x: number, z: number, rot = 0): Crate {
    return this.crates.place(this, x, z, rot);
  }

  /** Every crate that stands, the dropped one first. The list is the run's own: read it before asking again. */
  standingCrates(): readonly Crate[] {
    const list = this.standing;
    list.length = 0;
    if (this.crate?.alive) list.push(this.crate);
    for (const c of this.campCrates) if (c.alive) list.push(c);
    return list;
  }

  /** Damages a crate as a round from (dirX, dirZ) would at its centre; true if it broke. */
  damageCrate(crate: Crate, amount: number, dirX: number, dirZ: number): boolean {
    return this.crates.damage(this, crate, amount, crate.x, crate.z, dirX, dirZ);
  }

  /** Leaves loot of a kind on the ground (tests and debug). */
  dropLoot(kind: LootKind, x: number, z: number, gun: WeaponId | null = null): Loot {
    return this.crates.drop(this, kind, x, z, gun);
  }

  setAimMode(mode: AimMode): void {
    this.aimMode = mode;
    if (mode === 'manual') this.target = null;
  }

  /** The ground on screen. A camera zoomed far out sees past the path field, which then grows to where zombies come from. */
  setView(view: ViewBox): void {
    this.view = { ...view };
    const reach = Math.max(-view.minX, view.maxX, -view.minZ, view.maxZ) + 2 * SPAWN.margin;
    const cells = Math.max(SIM.flowRadiusCells, Math.ceil(reach));
    if (cells === this.flow.radiusCells) return;
    const { x, z } = this.flow.target;
    this.flow = new FlowField(cells);
    if (!Number.isNaN(this.flowCellX)) this.flow.update(x, z, this.map);
  }

  emit(e: RunEvent): void {
    this.events.push(e);
  }

  drainEvents(): RunEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  aliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }

  /** What the run's difficulty multiplies (Y6). */
  get mode(): DifficultyMode {
    return DIFFICULTY_MODES[this.difficulty];
  }

  /** Elapsed minutes (fractional), used for enemy scaling. */
  minutes(): number {
    return this.time / 60;
  }

  /** Creates a zombie at (x, z) with stats scaled to the current time. */
  spawnEnemy(kind: EnemyKind, x: number, z: number, opts: SpawnOptions = {}): Enemy {
    const def = ENEMIES[kind];
    // The difficulty curve (W4) for zombies that scale with time; the boss is as defined.
    const d = def.scalesWithTime ? difficultyAt(this.minutes()) : null;
    // A health cheat on its kind (Y4) counts from birth, as it does for the ones already out.
    // The run's difficulty (Y6) on top, the same all run long: health, damage
    // and attack speed for every kind, move speed only where the curve moves it.
    const mode = this.mode;
    const maxHp = def.hp * (d?.hpMul ?? 1) * mode.hp * enemyFactor(this.cheats, kind, 'hp');
    const damage = def.damage * (d?.damageMul ?? 1) * mode.damage;
    // The Runner is at its top speed already (ruling X-5): the curve leaves its speed alone.
    const speedMul = def.speedScales ? (d?.speedMul ?? 1) * mode.speed : 1;
    const speed = def.speed * speedMul * (1 + this.lootRng.range(-def.speedJitter, def.speedJitter));
    const p = this.player;
    const e: Enemy = {
      id: this.nextEnemyId++,
      kind,
      x,
      z,
      prevX: x,
      prevZ: z,
      hp: maxHp,
      maxHp,
      speed,
      damage,
      attackRate: mode.attackSpeed,
      radius: def.radius,
      scale: def.scale,
      state: 'chase',
      stateTime: 0,
      cooldown: kind === 'spitter' ? SIM.spitterFirstDelay : 0,
      facing: Math.atan2(p.x - x, p.z - z),
      flash: 0,
      animPhase: this.lootRng.range(0, 1),
      deathTime: 0,
      alive: true,
      age: 0,
      emerge: opts.emerge ?? 0,
      knockX: 0,
      knockZ: 0,
      deathDirX: 0,
      deathDirZ: 0,
      strideAcc: 0,
      aimX: x,
      aimZ: z,
      burst: false,
      burnLeft: 0,
      burnWait: 0,
      burnTick: 0,
      burnEvery: 0,
    };
    this.enemies.push(e);
    if (kind === 'boss') this.boss = e;
    return e;
  }

  /** Deals damage; returns true if this blow killed the zombie. */
  /** `knockback`: metres the blow pushes a zombie back (a pistol round's by default); `crit`: it is a critical hit, its damage doubled already. */
  damageEnemy(e: Enemy, amount: number, dirX: number, dirZ: number, knockback: number = PISTOL.knockback, crit = false): boolean {
    if (!e.alive) return false;
    this.tally.damageDealt += Math.min(amount, e.hp);
    e.hp -= amount;
    e.flash = 1;
    if (e.hp <= 0) {
      e.hp = 0;
      this.killEnemy(e, dirX, dirZ, crit);
      return true;
    }
    const resist = ENEMIES[e.kind].knockbackResist;
    const push = knockback * SIM.knockbackRate * (1 - resist);
    e.knockX += dirX * push;
    e.knockZ += dirZ * push;
    return false;
  }

  killEnemy(e: Enemy, dirX: number, dirZ: number, crit = false): void {
    if (!e.alive) return;
    e.alive = false;
    e.state = 'dying';
    e.stateTime = 0;
    e.deathTime = 0;
    e.deathDirX = dirX;
    e.deathDirZ = dirZ;
    e.knockX = 0;
    e.knockZ = 0;
    this.kills++;
    if (this.target === e) this.target = null;
    this.emit({ type: 'enemyDied', id: e.id, kind: e.kind, x: e.x, z: e.z, dirX, dirZ });
    // Beating the run's last Giant wins it; one that came before leaves XP.
    const last = e.kind === 'boss' && (this.rules.giants.length <= 1 || this.spawner.bossSpawned);
    if (last) this.bossDefeated = true;
    const xp = e.kind === 'boss' && !last ? GIANT_VISIT_XP : XP_VALUE[e.kind];
    // A critical kill always leaves a crit orb, any other as often as the chance of one says.
    const critOrb = crit || this.critRng.next() < this.player.stats.critChance;
    dropOrb(this, e.x, e.z, critOrb ? xp * CRIT.orbXp : xp, this.lootRng, critOrb);
    this.raceKills++;
    const { powder, debt } = this.rules;
    if (powder) this.charges.push({ x: e.x, z: e.z, wait: powder.fuseSec, damage: e.maxHp * powder.share });
    const p = this.player;
    if (debt && p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + debt.heal[e.kind]);
    // An Exploder shot dead bursts all the same (X6, Eren: "canı bitip öldüğünde patlayacak").
    if (e.kind === 'exploder') burst(this, e, true);
  }

  dropOrb(x: number, z: number, value: number, crit = false): Orb | null {
    return dropOrb(this, x, z, value, this.lootRng, crit);
  }

  // ---- cheats (V3: only reachable with the Cheats setting on) ----

  /**
   * Moves a numeric cheat one step up (+1) or down (−1). Max health carries
   * the survivor's health with it, as a max-health card does, but never down
   * to zero: a cheat does not kill. Returns how much the cheat moved.
   */
  cheatStep(stat: CheatStat, dir: 1 | -1): number {
    const moved = stepCheat(this.cheats, stat, dir);
    if (moved === 0) return 0;
    const p = this.player;
    const oldMax = p.maxHp;
    this.refreshStats();
    p.maxHp = p.stats.maxHp;
    if (stat === 'maxHp') {
      const delta = p.maxHp - oldMax;
      p.hp = Math.max(Math.min(1, p.maxHp), Math.min(p.maxHp, p.hp + delta));
    } else {
      p.hp = Math.min(p.hp, p.maxHp);
    }
    return moved;
  }

  /** Turns god mode on or off (the same switch as the I debug key). */
  setGodMode(on: boolean): void {
    this.invulnerable = on;
  }

  /**
   * Turns the endless magazine on or off. On, the gun in the hands is loaded
   * at once (a reload under way is dropped) and never empties; off, it goes
   * on from a full magazine.
   */
  setInfiniteAmmo(on: boolean): void {
    if (this.cheats.infiniteAmmo === on) return;
    this.cheats.infiniteAmmo = on;
    if (!on) return;
    const p = this.player;
    const wasReloading = p.reloadLeft > 0;
    p.ammo = p.stats.magazine;
    p.reloadLeft = 0;
    if (wasReloading) this.emit({ type: 'reloadEnd', weapon: p.weapon });
    const o = p.offhand;
    const offWasReloading = o.reloadLeft > 0;
    o.ammo = WEAPONS.pistol.magazine;
    o.reloadLeft = 0;
    if (offWasReloading && p.attachments.dualPistols) this.emit({ type: 'offhandReloadEnd' });
  }

  /** Fills the survivor's health. */
  cheatHeal(): void {
    this.player.hp = this.player.maxHp;
  }

  /**
   * The level cheat. Up: one level-up, earned at once, with its cards (dealt
   * when play goes on, like any level-up). Down: takes the newest level back,
   * first a level-up not yet chosen, else the newest card picked, whose
   * upgrade is undone. Level 1 is the floor. Returns false when nothing changed.
   */
  cheatLevel(dir: 1 | -1): boolean {
    const xp = this.player.xp;
    if (dir > 0) {
      if (this.state === 'victory' || this.state === 'defeat') return false;
      this.debugGrantXp(xpToNext(xp.level) - xp.xp);
      return true;
    }
    if (xp.level <= 1) return false;
    if (this.pendingLevels > 0) {
      this.pendingLevels--;
      if (this.pendingLevels === 0 && this.state === 'levelup') {
        this.state = 'playing';
        this.choices = [];
      }
    } else {
      const pick = this.picks.pop();
      if (pick) {
        this.undoPick(pick.before, pick.after);
        if (pick.attachment) this.loseAttachment(pick.attachment);
      }
    }
    xp.level--;
    xp.xp = 0;
    return true;
  }

  /**
   * The Guns cheat (W2): gives a gun the survivor does not own, at level 1
   * (NEW_GUN_LEVEL), into the hands as its card does, throwing away the gun in
   * the slot it takes (Z3; the panel asks first). False, and nothing changes,
   * for a gun already owned.
   */
  cheatGun(id: WeaponId): boolean {
    const p = this.player;
    if (p.levels[id] > 0) return false;
    const replaces = gunInSlot(p.levels, WEAPONS[id].slot);
    this.applyUpgrade(
      replaces ? { kind: 'weapon', id, level: NEW_GUN_LEVEL, replaces } : { kind: 'weapon', id, level: NEW_GUN_LEVEL },
    );
    return true;
  }

  /** Whether the Loot cheat can leave this loot: a gun only while one is not owned. */
  canCheatLoot(kind: LootKind): boolean {
    return kind !== 'gun' || crateGuns(this).length > 0;
  }

  /** The Loot cheat: leaves loot at the survivor's feet, taken as a crate's is once play goes on. */
  cheatLoot(kind: LootKind): boolean {
    if (!this.canCheatLoot(kind)) return false;
    this.dropLoot(kind, this.player.x, this.player.z);
    return true;
  }

  /**
   * Whether the Attachments cheat (beta 1.1) can give this attachment now: not
   * taken, its gun owned (one that fits no gun needs none), and a Revive not
   * used up this run (A5). The survivor's level does not matter to a cheat.
   */
  canCheatAttachment(id: AttachmentId): boolean {
    const p = this.player;
    const gun = ATTACHMENTS[id].gun;
    if (p.attachments[id] || (id === 'revive' && p.reviveUsed)) return false;
    return gun === null || p.levels[gun] > 0;
  }

  /** The Attachments cheat (beta 1.1): takes an attachment as its card does. False, and nothing changes, when it cannot be had now. */
  cheatAttachment(id: AttachmentId): boolean {
    if (!this.canCheatAttachment(id)) return false;
    this.gainAttachment(id);
    return true;
  }

  /**
   * Moves one kind of zombie's cheat one step (Y4). Speed, damage and attack
   * speed are read as they are used, so the zombies already out change at
   * once; a health step scales their health and max health by the same share,
   * so a wounded zombie stays as wounded. Returns how much the cheat moved.
   */
  cheatEnemyStep(kind: EnemyKind, stat: EnemyCheatStat, dir: 1 | -1): number {
    const before = enemyFactor(this.cheats, kind, 'hp');
    const moved = stepEnemyCheat(this.cheats, kind, stat, dir);
    if (moved !== 0 && stat === 'hp') this.rescaleEnemyHp(kind, before);
    return moved;
  }

  /** Moves a step cheat of the Game group (crate frequency, slam area, spit speed) one step (Y4). */
  cheatSpecialStep(cheat: SpecialCheat, dir: 1 | -1): number {
    return stepSpecial(this.cheats, cheat, dir);
  }

  /** Sets the game speed (Y4): one of CHEATS.gameSpeeds; anything else changes nothing. */
  setGameSpeed(speed: number): boolean {
    if (!CHEATS.gameSpeeds.includes(speed) || this.cheats.gameSpeed === speed) return false;
    this.cheats.gameSpeed = speed;
    return true;
  }

  /** Turns the Exploder's one-shot blast on or off (Y4). */
  setExploderOneShot(on: boolean): void {
    this.cheats.exploderOneShot = on;
  }

  /** Turns the Runners' stealth on or off (Y4); the view reads it. */
  setRunnerStealth(on: boolean): void {
    this.cheats.runnerStealth = on;
  }

  /** Scales the living zombies of a kind from the health factor they had to the one now. */
  private rescaleEnemyHp(kind: EnemyKind, before: number): void {
    const k = enemyFactor(this.cheats, kind, 'hp') / before;
    if (k === 1) return;
    for (const e of this.enemies) {
      if (!e.alive || e.kind !== kind) continue;
      e.maxHp *= k;
      e.hp *= k;
    }
  }

  /** Takes every cheat out of force (the Cheats setting was turned off). Levels and guns stay. */
  resetCheats(): void {
    const hpBefore = ENEMY_KINDS.map((k) => enemyFactor(this.cheats, k, 'hp'));
    Object.assign(this.cheats, noCheats());
    ENEMY_KINDS.forEach((k, i) => this.rescaleEnemyHp(k, hpBefore[i]!));
    this.invulnerable = false;
    const p = this.player;
    this.refreshStats();
    p.maxHp = p.stats.maxHp;
    p.hp = Math.max(Math.min(1, p.maxHp), Math.min(p.hp, p.maxHp));
  }

  /** Subtracts what one card added (its levels after minus before) from the levels now. */
  private undoPick(before: UpgradeLevels, after: UpgradeLevels): void {
    const p = this.player;
    const next = { ...p.levels };
    for (const id of Object.keys(next) as (keyof UpgradeLevels)[]) {
      const added = after[id] - before[id];
      if (added !== 0) next[id] = Math.max(0, next[id] - added);
    }
    this.setLevels(next);
  }

  /**
   * Replaces the upgrade levels (the cheats' way back). A gun no longer owned
   * leaves the hands for the gun the run falls back to (the heavy gun if one is
   * owned, else the pistol); health keeps its value within the new max.
   */
  private setLevels(levels: UpgradeLevels): void {
    const p = this.player;
    p.levels = levels;
    if (levels[p.weapon] <= 0) {
      p.rounds[p.weapon] = p.ammo;
      const next = activeWeapon(levels);
      p.weapon = next;
      p.stats = this.statsFor(levels, next);
      p.ammo = this.cheats.infiniteAmmo ? p.stats.magazine : Math.min(p.rounds[next], p.stats.magazine);
      p.reloadLeft = p.ammo <= 0 ? p.stats.reloadSec : 0;
      this.emit({ type: 'weaponChange', weapon: next });
    } else {
      p.stats = this.statsFor(levels, p.weapon);
    }
    p.maxHp = p.stats.maxHp;
    p.hp = Math.max(Math.min(1, p.maxHp), Math.min(p.hp, p.maxHp));
  }

  // ---- debug (only reachable with ?debug) ----

  debugGrantXp(amount: number): void {
    this.assisted = true;
    const gained = addXp(this.player.xp, amount);
    for (let i = 0; i < gained; i++) {
      this.pendingLevels++;
      this.emit({ type: 'levelUp', level: this.player.xp.level - gained + 1 + i });
    }
    if (this.state === 'playing') this.openLevelUp();
  }

  debugSkipTo(sec: number): void {
    this.assisted = true;
    this.time = Math.max(this.time, sec);
    this.spawner.onTimeSkip(this.time);
  }

  debugSpawnBoss(): void {
    if (this.boss) return;
    this.debugSkipTo(RUN.bossTimeSec);
  }

  debugKillAll(): void {
    this.assisted = true;
    for (const e of this.enemies) if (e.alive) this.killEnemy(e, 0, 1);
  }

  // ---- internals ----

  private rebuildHash(): void {
    this.hash.clear();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i] as Enemy;
      if (e.alive) this.hash.insert(i, e.x, e.z);
    }
  }

  /** Recomputes the path field when the player changes cell, at most every flowIntervalSec. */
  private updateFlow(dt: number, force: boolean): void {
    this.flowTimer -= dt;
    const cx = Math.floor(this.player.x);
    const cz = Math.floor(this.player.z);
    const moved = cx !== this.flowCellX || cz !== this.flowCellZ;
    if (force || (moved && this.flowTimer <= 0)) {
      this.flow.update(this.player.x, this.player.z, this.map);
      this.flowCellX = cx;
      this.flowCellZ = cz;
      this.flowTimer = SIM.flowIntervalSec;
    }
  }

  private openLevelUp(): void {
    if (this.pendingLevels <= 0) return;
    const cards = this.rollCards();
    if (cards.length === 0) {
      // Every card is taken and the rules have no first aid to fill in: nothing to pick, play on.
      this.pendingLevels = 0;
      return;
    }
    this.state = 'levelup';
    this.choices = cards;
  }

  private rollCards(): UpgradeChoice[] {
    const p = this.player;
    return rollChoices(p.levels, this.cardRng, {
      playerLevel: p.xp.level,
      weapons: CHARACTERS[this.character].weapons,
      attachments: p.attachments,
      spent: { revive: p.reviveUsed },
      rules: this.rules,
    });
  }

  /** Victory beats defeat, defeat beats a crate's gun, that beats a level-up, all in the same step. */
  private resolveOutcome(): void {
    if (this.bossDefeated) {
      this.state = 'victory';
      this.choices = [];
      this.emit({ type: 'victory' });
      return;
    }
    if (this.player.hp <= 0) {
      this.state = 'defeat';
      this.choices = [];
      this.emit({ type: 'defeat' });
      return;
    }
    if (this.offer) {
      this.state = 'offer';
      return;
    }
    this.openLevelUp();
  }
}
