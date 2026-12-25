/**
 * Military supply crates (U2). A crate drops at a random time on open ground
 * near the survivor, one at a time. Rounds break it, and only then is its
 * loot rolled, each kind by its rarity (LOOT_RARITY, or the player's own crate
 * settings): a heal, a boost, the magnet, a freeze, a level-up or a gun. The
 * survivor takes the loot by walking over it; a gun whose slot is full is
 * asked about first. The crate is a box
 * that bodies, spit and orbs cannot pass; rounds strike it whatever their
 * height (ruling U2-4: it stands lower than a gun is held, yet it has to be
 * shot open).
 *
 * The army's camp has three crates of its own (CAMP_CRATES). They stand there
 * from the start, what is in each is fixed, and once broken they are gone; the
 * dropped crates come and go whatever happens to them.
 */
import {
  CHARACTERS,
  CRATE,
  LOOT_KINDS,
  NEW_GUN_LEVEL,
  NEW_WEAPON_RARITY,
  RARITY_WEIGHT,
  SUPPLY_BOOST,
  SUPPLY_BOOSTS,
  WEAPON_IDS,
  WEAPONS,
  type LootKind,
  type LootRarity,
  type RunRules,
  type SupplyBoost,
  type WeaponId,
} from '../config/balance';
import type { Rng } from '../core/rng';
import { specialFactor } from './cheats';
import { pushOut } from './colliders';
import type { Crate, Loot } from './entities';
import { CHUNK_SIZE } from './city-layout';
import { CAMP_CRATES, placesOf, turned } from './special-places';
import { addXp, xpToNext } from './leveling';
import type { Run } from './run';
import { crateBox, type CratesSave } from './run-save';
import { gunInSlot, type UpgradeLevels } from './stats';
import { compact } from './weapon-sim';

/** Radius of the circle around the crate's box. */
export const CRATE_RADIUS = Math.hypot(CRATE.halfLength, CRATE.halfWidth);

/** The age of a crate that did not just fall from the sky (s). */
const LONG_STANDING = 60;
/** Tries per drop at finding open ground before waiting `CRATE.retrySec`. */
const SPOT_TRIES = 24;
/** Cells findWalkableNear may move a spot. */
const SPOT_SEARCH = 3;

/** A loot's weight in the draw: its rarity's, or none for one that never comes. */
export const lootWeight = (rarity: LootRarity): number => (rarity === 'never' ? 0 : RARITY_WEIGHT[rarity]);

/**
 * The chance of each loot in a crate, by the rarities in force: none for a kind
 * the run's rules leave out. All zero when nothing can come (then no crate drops).
 */
export function lootChances(
  rarity: Readonly<Record<LootKind, LootRarity>>,
  rules: Pick<RunRules, 'noLoot'>,
  gunsLeft = true,
): Record<LootKind, number> {
  const weights = LOOT_KINDS.map((k) => (rules.noLoot.includes(k) || (k === 'gun' && !gunsLeft) ? 0 : lootWeight(rarity[k])));
  const total = weights.reduce((a, b) => a + b, 0);
  return Object.fromEntries(LOOT_KINDS.map((k, i) => [k, total > 0 ? weights[i]! / total : 0])) as Record<LootKind, number>;
}

/** The guns a crate can hold: any the character may use and does not own, whatever the survivor's level. */
export function crateGuns(run: Run): WeaponId[] {
  const { weapons } = CHARACTERS[run.character];
  return WEAPON_IDS.filter((g) => weapons.includes(g) && NEW_WEAPON_RARITY[g] !== null && run.player.levels[g] <= 0);
}

/** Decides when and where crates drop; owns their random numbers. */
export class CrateDirector {
  /** Seconds until the next drop (counts only while no crate stands). */
  timer: number;
  private nextId = 1;
  private nextLootId = 1;

  constructor(private readonly rng: Rng) {
    this.timer = rng.range(CRATE.firstMinSec, CRATE.firstMaxSec);
  }

  save(): CratesSave {
    return { rng: this.rng.position, timer: this.timer, nextId: this.nextId, nextLootId: this.nextLootId };
  }

  load(s: CratesSave): void {
    this.rng.at(s.rng);
    this.timer = s.timer;
    this.nextId = s.nextId;
    this.nextLootId = s.nextLootId;
  }

  update(run: Run, dt: number, dropping: boolean): void {
    if (dropping && !run.crate) {
      // The player's crate settings and the crate frequency cheat (Y4) run the wait faster or slower.
      this.timer -= dt * run.crateSettings.rate * specialFactor(run.cheats, 'crateRate');
      if (this.timer <= 0) {
        const spot = this.pickSpot(run);
        if (spot) this.place(run, spot.x, spot.z, spot.rot);
        else this.timer = CRATE.retrySec;
      }
    }
    const c = run.crate;
    if (c) tickCrate(c, dt);
    for (const camp of run.campCrates) tickCrate(camp, dt);
    collectLoot(run, dt);
    tickBoosts(run, dt);
  }

  /** Puts a crate at (x, z), replacing any standing one (also for tests and debug). */
  place(run: Run, x: number, z: number, rot = 0): Crate {
    if (run.crate) run.crate.alive = false;
    const crate = this.make(x, z, rot, CRATE.hp, null);
    run.crate = crate;
    run.emit({ type: 'crateDropped', x, z });
    return crate;
  }

  /**
   * Sets out the army camp's own crates, at the start of a run. A kind of loot
   * the run's rules or the player's crate settings leave out has no crate, and at
   * a crate rate of 0 there is none at all.
   */
  stockCamp(run: Run): void {
    if (run.crateSettings.rate === 0) return;
    const { camp } = placesOf(run.map.seed);
    const [mx, mz] = [(camp.cx + 1) * CHUNK_SIZE, (camp.cz + 1) * CHUNK_SIZE];
    for (const { kind, u, v, yaw } of CAMP_CRATES) {
      if (run.rules.noLoot.includes(kind) || run.crateSettings.rarity[kind] === 'never') continue;
      const [x, z] = turned(camp, u, v);
      const crate = this.make(mx + x, mz + z, yaw + (camp.turn * Math.PI) / 2, CRATE.campHp, kind);
      crate.age = LONG_STANDING;
      run.campCrates.push(crate);
    }
  }

  private make(x: number, z: number, rot: number, hp: number, loot: LootKind | null): Crate {
    return { id: this.nextId++, x, z, rot, hp, maxHp: hp, flash: 0, age: 0, alive: true, loot, collider: crateBox(x, z, rot) };
  }

  /**
   * Deals a round's damage to the crate (already doubled when `crit`, A3); at
   * zero it breaks and its loot is rolled now, unless it is known (the camp's).
   */
  damage(run: Run, crate: Crate, amount: number, hitX: number, hitZ: number, dirX: number, dirZ: number, crit = false): boolean {
    if (!crate.alive) return false;
    crate.hp = Math.max(0, crate.hp - amount);
    crate.flash = 1;
    const broken = crate.hp <= 0;
    run.emit({ type: 'crateHit', x: hitX, z: hitZ, dirX, dirZ, damage: amount, broken, crit });
    if (!broken) return false;
    crate.alive = false;
    const dropped = run.crate === crate;
    if (dropped) run.crate = null;
    else compact(run.campCrates);
    run.tally.cratesOpened++;
    const kind = crate.loot ?? this.rollKind(run);
    if (kind) {
      this.drop(run, kind, crate.x, crate.z);
      run.emit({ type: 'crateBroken', x: crate.x, z: crate.z, kind });
    }
    if (dropped) this.timer = this.rng.range(CRATE.nextMinSec, CRATE.nextMaxSec);
    return true;
  }

  /** What the crate that just broke gives, by the rarities in force; null when nothing can come. */
  private rollKind(run: Run): LootKind | null {
    const chances = lootChances(run.crateSettings.rarity, run.rules, crateGuns(run).length > 0);
    const weights = LOOT_KINDS.map((k) => chances[k]);
    return weights.some((w) => w > 0) ? LOOT_KINDS[this.rng.weightedIndex(weights)]! : null;
  }

  /** The gun in a crate: one not owned, each by the rarity of its card. Null when every gun is owned. */
  private rollGun(run: Run): WeaponId | null {
    const guns = crateGuns(run);
    if (guns.length === 0) return null;
    return guns[this.rng.weightedIndex(guns.map((g) => RARITY_WEIGHT[NEW_WEAPON_RARITY[g] ?? 'common']))]!;
  }

  /** Leaves loot of `kind` on the ground (a broken crate, tests and debug); a gun is rolled unless `gun` names it. */
  drop(run: Run, kind: LootKind, x: number, z: number, gun: WeaponId | null = null): Loot {
    const loot: Loot = {
      id: this.nextLootId++,
      kind,
      gun: kind === 'gun' ? (gun ?? this.rollGun(run)) : null,
      declined: false,
      x,
      z,
      age: 0,
      alive: true,
    };
    run.loot.push(loot);
    return loot;
  }

  /**
   * Open, reachable ground minDist..maxDist from the survivor, with room for
   * the crate and a margin around it. Null if none was found this time.
   */
  private pickSpot(run: Run): { x: number; z: number; rot: number } | null {
    const p = run.player;
    for (let i = 0; i < SPOT_TRIES; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const d = this.rng.range(CRATE.minDist, CRATE.maxDist);
      const at = run.map.findWalkableNear(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, SPOT_SEARCH);
      if (!at) continue;
      const dist = Math.hypot(at.x - p.x, at.z - p.z);
      if (dist < CRATE.minDist || dist > CRATE.maxDist) continue;
      if (run.map.blockedAt(at.x, at.z, CRATE_RADIUS + CRATE.clearance)) continue;
      if (!run.flow.reachable(at.x, at.z)) continue;
      if (run.campCrates.some((c) => Math.hypot(c.x - at.x, c.z - at.z) < CRATE.apart)) continue;
      // Square to the streets, give or take a little.
      const rot = this.rng.pick([0, Math.PI / 2]) + this.rng.range(-0.2, 0.2);
      return { x: at.x, z: at.z, rot };
    }
    return null;
  }
}

/** Pushes a circle of radius r out of the crates that stand. Mutates p; true if it moved. */
export function pushOutOfCrate(run: Run, p: { x: number; z: number }, r: number): boolean {
  let moved = false;
  for (const c of run.standingCrates()) if (pushOut(c.collider, p, r)) moved = true;
  return moved;
}

function tickCrate(c: Crate, dt: number): void {
  c.age += dt;
  if (c.flash > 0) c.flash = Math.max(0, c.flash - 6 * dt);
}

/** The survivor takes the loot they stand on. */
function collectLoot(run: Run, dt: number): void {
  if (run.loot.length === 0) return;
  const p = run.player;
  const r2 = CRATE.pickupRadius * CRATE.pickupRadius;
  const away2 = CRATE.askAgainRadius * CRATE.askAgainRadius;
  for (const l of run.loot) {
    if (!l.alive) continue;
    l.age += dt;
    const d2 = (l.x - p.x) ** 2 + (l.z - p.z) ** 2;
    if (l.declined && d2 > away2) l.declined = false;
    if (d2 > r2 || l.declined || !wanted(run, l)) continue;
    if (l.kind === 'gun') takeGun(run, l);
    else {
      l.alive = false;
      run.emit({ type: 'lootCollected', kind: l.kind, gun: null, amount: applyLoot(run, l.kind), x: l.x, z: l.z });
    }
  }
  compact(run.loot);
}

/**
 * Loot that would do nothing now stays on the ground for when it is needed: a
 * medkit while health is full, a magnet with no orb out. A gun taken from a card
 * meanwhile stays too, until it is lost again.
 */
function wanted(run: Run, l: Loot): boolean {
  if (l.kind === 'heal') return run.player.hp < run.player.maxHp;
  if (l.kind === 'magnet') return run.orbs.some((o) => o.alive && !o.vacuum);
  if (l.kind === 'gun') return l.gun !== null && run.player.levels[l.gun] <= 0;
  return true;
}

/** The gun now in the slot this one would take, thrown away if it is taken (Z3); null when the slot is empty. */
export function gunReplacedBy(levels: UpgradeLevels, gun: WeaponId): WeaponId | null {
  return gunInSlot(levels, WEAPONS[gun].slot) ?? null;
}

/** A gun from a crate: into the hands at once if its slot is empty, else the run stops and asks (Run.offer). */
function takeGun(run: Run, l: Loot): void {
  if (!l.gun) return;
  const drop = gunReplacedBy(run.player.levels, l.gun);
  if (drop) run.offer = { loot: l, take: l.gun, drop };
  else giveGun(run, l);
}

/** Puts a crate's gun into the hands, at the level every new gun starts at. */
export function giveGun(run: Run, l: Loot): void {
  if (!l.gun) return;
  const replaces = gunReplacedBy(run.player.levels, l.gun);
  l.alive = false;
  run.applyUpgrade({ kind: 'weapon', id: l.gun, level: NEW_GUN_LEVEL, ...(replaces ? { replaces } : {}) });
  run.emit({ type: 'lootCollected', kind: 'gun', gun: l.gun, amount: 1, x: l.x, z: l.z });
}

/** Applies loot to the survivor; returns what it gave (see the lootCollected event). */
function applyLoot(run: Run, kind: Exclude<LootKind, 'gun'>): number {
  const p = run.player;
  switch (kind) {
    case 'heal': {
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * CRATE.healFraction);
      return p.hp - before;
    }
    case 'levelUp': {
      // Exactly one level, whatever the bar holds: the XP one takes.
      const amount = xpToNext(p.xp.level);
      run.tally.xpCollected += amount;
      const gained = addXp(p.xp, amount);
      for (let i = 0; i < gained; i++) {
        run.pendingLevels++;
        run.emit({ type: 'levelUp', level: p.xp.level - gained + 1 + i });
      }
      return gained;
    }
    case 'magnet': {
      let n = 0;
      for (const o of run.orbs) {
        if (!o.alive || o.vacuum) continue;
        o.vacuum = true;
        n++;
      }
      return n;
    }
    case 'damage':
    case 'attackSpeed':
    case 'xpGain':
    case 'freeze':
      run.boosts[kind] = boostSec(run, kind);
      run.refreshStats();
      return kind === 'freeze' ? boostSec(run, kind) : SUPPLY_BOOST[kind].pct;
  }
}

/** Seconds a boost or a freeze lasts in this run (the player's crate settings can stretch it). */
export function boostSec(run: Run, kind: SupplyBoost): number {
  return SUPPLY_BOOST[kind].sec * run.crateSettings.duration;
}

/** Counts the boosts down; one that runs out takes its share away again. */
function tickBoosts(run: Run, dt: number): void {
  for (const k of SUPPLY_BOOSTS) {
    if (run.boosts[k] <= 0) continue;
    run.boosts[k] -= dt;
    if (run.boosts[k] <= 1e-9) {
      run.boosts[k] = 0;
      run.refreshStats();
      run.emit({ type: 'boostEnded', kind: k });
    }
  }
}
