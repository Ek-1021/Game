/**
 * The combat rules of beta 1.1 (docs/handover/tasks-2026-12-21.md):
 * - A2 dodge: a 5% chance from the start, raised by a very rare card; a blow
 *   that can be dodged deals nothing; the Tank's slam and a blast always land.
 * - A3 critical hits: 5% from the start, raised by a rare card; every blow of a
 *   round or pellet rolls on its own and a crit deals twice the final damage.
 * - A4 range: a rare card that lengthens every gun's range, +30% at level 10.
 * - A1 the shotgun: Piercing works for its pellets; the epic Speedloader
 *   halves the time each shell takes to load.
 * - A5 Revive: a legendary attachment for no gun; at zero health the survivor
 *   comes back with 50 health and a few seconds of safety, once.
 */
import { describe, expect, it } from 'vitest';
import {
  ATTACHMENTS,
  CARD_RARITY,
  CHEATS,
  CRIT,
  MAX_UPGRADE_LEVEL,
  PASSIVES,
  PISTOL,
  PLAYER,
  REVIVE,
  RIFLE,
  RUN,
  SHOTGUN,
  SPEEDLOADER,
  UPGRADE_IDS,
  XP_VALUE,
} from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { canDodge, hurtPlayer, strikePlayer } from '../../src/sim/player-sim';
import { Run } from '../../src/sim/run';
import { statBreakdown } from '../../src/sim/stat-breakdown';
import { computeStats, initialLevels, noAttachments, NO_CHEAT, NO_SUPPLY, type UpgradeLevels } from '../../src/sim/stats';
import { availableAttachments, availableUpgrades, cardRarity, rollChoices } from '../../src/sim/upgrades';
import { damageAt, updateBullets } from '../../src/sim/weapon-sim';
import { Rng } from '../../src/core/rng';
import { AT, chunksWith } from './prop-scene';
import { round } from './round';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };
const levelsWith = (o: Partial<UpgradeLevels>): UpgradeLevels => ({ ...initialLevels(), ...o });

/** Open ground around AT, no director spawns; the survivor stands at AT. */
function openRun(seed = 1): Run {
  const run = new Run({ seed, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
  run.player.x = run.player.prevX = AT.x;
  run.player.z = run.player.prevZ = AT.z;
  return run;
}

/** Sets a chance cheat (dodge or crit) to exactly `to` by whole steps from where it is. */
function setChance(run: Run, stat: 'dodge' | 'crit', to: number): void {
  const step = stat === 'dodge' ? CHEATS.dodgeStep : CHEATS.critStep;
  const base = stat === 'dodge' ? PLAYER.dodge : PLAYER.critChance;
  const want = Math.round((to - base) / step);
  const now = Math.round((stat === 'dodge' ? run.cheats.dodge : run.cheats.critChance) / step);
  const dir = want > now ? 1 : -1;
  for (let i = now; i !== want; i += dir) run.cheatStep(stat, dir);
}

function stepFor(run: Run, seconds: number): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    run.step(DT, IDLE);
    events.push(...run.drainEvents());
  }
  return events;
}

/** Takes the first card of every level-up waiting. */
function chooseAll(run: Run): void {
  while (run.state === 'levelup') run.choose(0);
}

const ofType = <T extends RunEvent['type']>(events: RunEvent[], type: T) =>
  events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);

describe('beta 1.1: the new cards', () => {
  it('come last in card order, at the rarities chosen (range and crit rare, dodge very rare)', () => {
    expect(UPGRADE_IDS.slice(-3)).toEqual(['range', 'crit', 'dodge']);
    expect(CARD_RARITY.range).toBe('rare');
    expect(CARD_RARITY.crit).toBe('rare');
    expect(CARD_RARITY.dodge).toBe('veryRare');
  });

  it('are dealt from the first level-up and stop at level 10', () => {
    expect(availableUpgrades(initialLevels())).toEqual(expect.arrayContaining(['range', 'crit', 'dodge']));
    const maxed = levelsWith({ range: MAX_UPGRADE_LEVEL, crit: MAX_UPGRADE_LEVEL, dodge: MAX_UPGRADE_LEVEL });
    for (const id of ['range', 'crit', 'dodge'] as const) expect(availableUpgrades(maxed)).not.toContain(id);
  });
});

describe('A2 dodge', () => {
  it('starts at 5% and grows 4 points a card level, 45% at level 10', () => {
    expect(computeStats(initialLevels()).dodge).toBeCloseTo(0.05, 12);
    expect(computeStats(levelsWith({ dodge: 1 })).dodge).toBeCloseTo(0.09, 12);
    expect(computeStats(levelsWith({ dodge: MAX_UPGRADE_LEVEL })).dodge).toBeCloseTo(0.45, 12);
  });

  it('is a chance kept within 0..1 whatever the cheat', () => {
    const low = { ...NO_CHEAT, dodge: -1 };
    const high = { ...NO_CHEAT, dodge: 1 };
    expect(computeStats(initialLevels(), NO_SUPPLY, 'pistol', low).dodge).toBe(0);
    expect(computeStats(levelsWith({ dodge: 10 }), NO_SUPPLY, 'pistol', high).dodge).toBe(1);
  });

  it('can dodge a swing and spit, never the Tank slam or a blast (Eren: "kaçınılmaz olacak")', () => {
    expect(canDodge('melee')).toBe(true);
    expect(canDodge('boss')).toBe(true);
    expect(canDodge('spit')).toBe(true);
    expect(canDodge('slam')).toBe(false);
    expect(canDodge('blast')).toBe(false);
  });

  it('a dodged blow deals nothing, starts no grace window and is told; a sure dodge misses every time', () => {
    const run = openRun();
    setChance(run, 'dodge', 1);
    for (let i = 0; i < 20; i++) {
      expect(strikePlayer(run, 30, AT.x + 1, AT.z, 'melee')).toBe('dodged');
      expect(run.player.iframes).toBe(0);
    }
    expect(run.player.hp).toBe(PLAYER.maxHp);
    expect(run.tally.dodges).toBe(20);
    expect(ofType(run.drainEvents(), 'playerDodged')).toHaveLength(20);
  });

  it('with dodge at 100%, the Tank slam and a blast still land', () => {
    const run = openRun();
    setChance(run, 'dodge', 1);
    expect(hurtPlayer(run, 10, AT.x + 1, AT.z, 'slam')).toBe(true);
    run.player.iframes = 0;
    expect(hurtPlayer(run, 10, AT.x + 1, AT.z, 'blast')).toBe(true);
    expect(run.player.hp).toBe(PLAYER.maxHp - 20);
  });

  it('with dodge at 0, every blow lands', () => {
    const run = openRun();
    setChance(run, 'dodge', 0);
    for (let i = 0; i < 20; i++) {
      run.player.iframes = 0;
      expect(strikePlayer(run, 1, AT.x + 1, AT.z, 'melee')).toBe('hit');
    }
  });

  it('dodges about as often as its chance says, over many blows (seeded, so always the same)', () => {
    const run = openRun(5);
    setChance(run, 'dodge', 0.25);
    run.setGodMode(false);
    let dodged = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      run.player.iframes = 0;
      run.player.hp = run.player.maxHp;
      if (strikePlayer(run, 1, AT.x + 1, AT.z, 'melee') === 'dodged') dodged++;
    }
    // 4000 rolls at 25%: the standard deviation is about 27, so ±4 of them is far outside chance.
    expect(dodged / n).toBeGreaterThan(0.22);
    expect(dodged / n).toBeLessThan(0.28);
  });

  it('a dodged spit flies on past the survivor and never hits them', () => {
    const run = openRun();
    setChance(run, 'dodge', 1);
    run.spawnEnemy('spitter', AT.x + 7, AT.z);
    const events = stepFor(run, 6);
    expect(ofType(events, 'spitFired').length).toBeGreaterThan(0);
    expect(ofType(events, 'playerDodged').some((e) => e.source === 'spit')).toBe(true);
    expect(ofType(events, 'spitLanded').every((e) => !e.hitPlayer)).toBe(true);
    expect(run.player.hp).toBe(PLAYER.maxHp);
  });
});

/** Fires one round east from AT at zombies in a row 2 m apart; returns the events. */
function shoot(run: Run, critChance: number, pierce = 0): RunEvent[] {
  run.enemies.forEach((e, i) => run.hash.insert(i, e.x, e.z));
  run.bullets.push(
    round({
      x: AT.x,
      z: AT.z,
      prevX: AT.x,
      prevZ: AT.z,
      dirX: 1,
      dirZ: 0,
      traveled: 0,
      damage: 5,
      speed: RIFLE.bulletSpeed,
      range: RIFLE.range,
      alive: true,
      pierce,
      hits: [],
      knockback: 0,
      critChance,
    }),
  );
  const events: RunEvent[] = [];
  for (let i = 0; i < 120 && run.bullets.length > 0; i++) {
    updateBullets(run, DT);
    events.push(...run.drainEvents());
  }
  return events;
}

/** Holds the trigger east (turning the aim first, Z2) until one shot leaves the muzzle. */
function fireOnce(run: Run): void {
  for (let i = 0; i < 120; i++) {
    run.step(DT, { move: { x: 0, z: 0 }, aim: { x: 1, z: 0 }, fire: true });
    if (run.drainEvents().some((e) => e.type === 'shot')) return;
  }
  throw new Error('no shot in two seconds');
}

describe('A3 critical hits', () => {
  it('start at 5% and grow 5 points a card level, 55% at level 10; the multiplier is ×2', () => {
    expect(CRIT.multiplier).toBe(2);
    expect(computeStats(initialLevels()).critChance).toBeCloseTo(0.05, 12);
    expect(computeStats(levelsWith({ crit: MAX_UPGRADE_LEVEL })).critChance).toBeCloseTo(0.55, 12);
  });

  it('a crit deals exactly twice the round\u2019s final damage there (falloff and boosts in), and says so', () => {
    const run = openRun();
    const z = run.spawnEnemy('tank', AT.x + 4, AT.z);
    const events = shoot(run, 1);
    const hit = ofType(events, 'bulletHit').find((e) => e.enemyId === z.id)!;
    expect(hit.crit).toBe(true);
    const plain = damageAt({ damage: 5, traveled: hit.x - AT.x, range: RIFLE.range });
    expect(hit.damage).toBeCloseTo(plain * CRIT.multiplier, 9);
    expect(z.maxHp - z.hp).toBeCloseTo(plain * CRIT.multiplier, 9);
    expect(run.tally.crits).toBe(1);
  });

  it('a round with no crit chance never crits', () => {
    const run = openRun();
    const z = run.spawnEnemy('tank', AT.x + 4, AT.z);
    const hit = ofType(shoot(run, 0), 'bulletHit').find((e) => e.enemyId === z.id)!;
    expect(hit.crit).toBe(false);
    expect(run.tally.crits).toBe(0);
  });

  it('every zombie a piercing round passes through rolls on its own', () => {
    const run = openRun();
    for (let i = 0; i < 4; i++) run.spawnEnemy('walker', AT.x + 2 + i * 2, AT.z);
    const hits = ofType(shoot(run, 1, 3), 'bulletHit').filter((e) => e.enemyId !== null);
    expect(hits).toHaveLength(4);
    expect(hits.every((e) => e.crit)).toBe(true);
  });

  it('a supply crate takes crits too (Eren: "Verilen her hasar")', () => {
    const run = openRun();
    const crate = run.placeCrate(AT.x + 4, AT.z);
    const before = crate.hp;
    const events = shoot(run, 1);
    const hit = ofType(events, 'crateHit')[0]!;
    expect(hit.crit).toBe(true);
    expect(before - crate.hp).toBeCloseTo(hit.damage, 9);
  });

  it('the rounds a gun fires carry the survivor\u2019s crit chance, each pellet too', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'shotgun', level: 1 });
    run.applyUpgrade({ kind: 'upgrade', id: 'crit', from: 0, to: 1 });
    run.spawnEnemy('walker', AT.x + 4, AT.z);
    fireOnce(run);
    const fired = run.bullets.filter((b) => b.alive);
    expect(fired.length).toBe(SHOTGUN.pellets);
    for (const b of fired) expect(b.critChance).toBeCloseTo(PLAYER.critChance + PASSIVES.critPct, 12);
  });
});

describe('A4 range', () => {
  it('adds 3% of every gun\u2019s base range a level, 30% at level 10, summed with the shotgun\u2019s own levels', () => {
    expect(computeStats(levelsWith({ range: 10 }), NO_SUPPLY, 'pistol').range).toBeCloseTo(PISTOL.range * 1.3, 9);
    const rifle = levelsWith({ rifle: 1, range: 5 });
    expect(computeStats(rifle, NO_SUPPLY, 'rifle').range).toBeCloseTo(RIFLE.range * 1.15, 9);
    const top = levelsWith({ shotgun: 10, range: 10 });
    // The shotgun's levels add 9%; together 39%, once on the base (the user rule).
    expect(computeStats(top, NO_SUPPLY, 'shotgun').range).toBeCloseTo(SHOTGUN.range * 1.39, 9);
  });

  it('keeps the shotgun short-ranged: at its best it reaches no farther than the pistol\u2019s best', () => {
    const top = levelsWith({ pistol: 10, shotgun: 10, range: 10 });
    expect(computeStats(top, NO_SUPPLY, 'shotgun').range).toBeLessThan(computeStats(top, NO_SUPPLY, 'pistol').range);
  });

  it('a range cheat can pull it down, never below a tenth of the base', () => {
    const c = { ...NO_CHEAT, rangePct: -5 };
    expect(computeStats(initialLevels(), NO_SUPPLY, 'pistol', c).range).toBeCloseTo(PISTOL.range * CHEATS.minRangeFactor, 9);
  });

  it('shows on the stats screen as its own source', () => {
    const b = statBreakdown(levelsWith({ range: 4 }));
    expect(b.range.sources).toEqual([{ id: 'range', level: 4, amount: PASSIVES.rangePct * 4 }]);
  });
});

describe('A1 the shotgun: Piercing and the Speedloader', () => {
  it('lets Piercing be dealt with only the shotgun owned', () => {
    expect(availableUpgrades(levelsWith({ shotgun: 1 }))).toContain('piercing');
  });

  it('the Speedloader is an epic attachment for the shotgun, from level 5, dealt only while the shotgun is owned', () => {
    expect(ATTACHMENTS.speedloader).toEqual({ gun: 'shotgun', rarity: 'epic', minPlayerLevel: 5 });
    expect(cardRarity({ kind: 'attachment', id: 'speedloader' })).toBe('epic');
    const none = noAttachments();
    expect(availableAttachments(levelsWith({ shotgun: 1 }), 5, none)).toContain('speedloader');
    expect(availableAttachments(levelsWith({ shotgun: 1 }), 4, none)).not.toContain('speedloader');
    expect(availableAttachments(levelsWith({ rifle: 1 }), 9, none)).not.toContain('speedloader');
    expect(availableAttachments(levelsWith({ shotgun: 1 }), 9, { ...none, speedloader: true })).not.toContain('speedloader');
  });

  it('halves each shell\u2019s loading time, for the shotgun only, and only while it is owned', () => {
    expect(SPEEDLOADER.reloadCut).toBe(0.5);
    const taken = { ...noAttachments(), speedloader: true };
    const s = computeStats(levelsWith({ shotgun: 1 }), NO_SUPPLY, 'shotgun', NO_CHEAT, false, taken);
    expect(s.reloadSec).toBeCloseTo(SHOTGUN.reloadSec * 0.5, 12);
    expect(computeStats(levelsWith({ shotgun: 1 }), NO_SUPPLY, 'pistol', NO_CHEAT, false, taken).reloadSec).toBe(PISTOL.reloadSec);
    const b = statBreakdown(levelsWith({ shotgun: 1 }), NO_SUPPLY, 'shotgun', NO_CHEAT, false, taken);
    expect(b.shellTime.sources).toEqual([{ id: 'speedloader', level: 0, amount: -SHOTGUN.reloadSec * 0.5 }]);
    expect(b.shellTime.value).toBeCloseTo(SHOTGUN.reloadSec * 0.5, 12);
  });

  it('in a run, an empty shotgun with it loads all eight shells in half the time', () => {
    const run = openRun();
    run.applyUpgrade({ kind: 'weapon', id: 'shotgun', level: 1 });
    run.applyUpgrade({ kind: 'attachment', id: 'speedloader' });
    const p = run.player;
    p.ammo = 1;
    run.setInfiniteAmmo(false);
    run.spawnEnemy('tank', AT.x + 4, AT.z);
    fireOnce(run);
    expect(p.ammo).toBe(0);
    const t0 = run.time;
    let t = t0;
    while (p.ammo < SHOTGUN.magazine && t - t0 < 10) {
      run.step(DT, IDLE);
      t = run.time;
    }
    expect(p.ammo).toBe(SHOTGUN.magazine);
    expect(t - t0).toBeCloseTo(SHOTGUN.reloadSec * 0.5 * SHOTGUN.magazine, 1);
  });
});

describe('A5 Revive', () => {
  it('is a legendary attachment for no gun, from level 5', () => {
    expect(ATTACHMENTS.revive).toEqual({ gun: null, rarity: 'legendary', minPlayerLevel: 5 });
    expect(availableAttachments(initialLevels(), 5, noAttachments())).toContain('revive');
    expect(availableAttachments(initialLevels(), 4, noAttachments())).not.toContain('revive');
  });

  it('is never dealt again once taken, nor once used (Eren: "kullanıldıktan sonra da zaten tekrar çıkmasın")', () => {
    const taken = { ...noAttachments(), revive: true };
    expect(availableAttachments(initialLevels(), 9, taken)).not.toContain('revive');
    expect(availableAttachments(initialLevels(), 9, noAttachments(), { revive: true })).not.toContain('revive');
    const rng = new Rng(4);
    for (let i = 0; i < 300; i++) {
      const cards = rollChoices(initialLevels(), rng, { playerLevel: 9, attachments: noAttachments(), spent: { revive: true } });
      expect(cards.some((c) => c.kind === 'attachment' && c.id === 'revive')).toBe(false);
    }
  });

  it('at zero health brings the survivor back with 50 health, untouchable for a few seconds, once', () => {
    const run = openRun();
    setChance(run, 'dodge', 0);
    run.applyUpgrade({ kind: 'attachment', id: 'revive' });
    const p = run.player;
    expect(hurtPlayer(run, 500, AT.x + 1, AT.z, 'slam')).toBe(true);
    expect(p.hp).toBe(REVIVE.hp);
    expect(p.reviveUsed).toBe(true);
    expect(p.reviveShield).toBe(REVIVE.shieldSec);
    const events = run.drainEvents();
    expect(ofType(events, 'revived')).toEqual([{ type: 'revived', hp: REVIVE.hp, sec: REVIVE.shieldSec }]);
    // Untouchable for the shield's seconds, then blows land again.
    run.player.iframes = 0;
    expect(hurtPlayer(run, 10, AT.x + 1, AT.z, 'slam')).toBe(false);
    stepFor(run, REVIVE.shieldSec + DT);
    expect(p.reviveShield).toBe(0);
    expect(run.state).toBe('playing');
    // Used up: the next fatal blow ends the run.
    expect(hurtPlayer(run, 500, AT.x + 1, AT.z, 'slam')).toBe(true);
    expect(p.hp).toBe(0);
    run.step(DT, IDLE);
    expect(run.state).toBe('defeat');
  });

  it('heals no higher than max health when a cheat holds that under 50', () => {
    const run = openRun();
    setChance(run, 'dodge', 0);
    run.applyUpgrade({ kind: 'attachment', id: 'revive' });
    for (let i = 0; i < 3; i++) run.cheatStep('maxHp', -1);
    expect(run.player.maxHp).toBe(PLAYER.maxHp - 3 * CHEATS.hpStep);
    hurtPlayer(run, 500, AT.x + 1, AT.z, 'blast');
    expect(run.player.hp).toBe(run.player.maxHp);
  });

  it('a run without it ends at zero health as before', () => {
    const run = openRun();
    hurtPlayer(run, 500, AT.x + 1, AT.z, 'slam');
    run.step(DT, IDLE);
    expect(run.state).toBe('defeat');
  });

  it('the level cheat taking the card back does not let a used Revive be dealt again', () => {
    const run = openRun();
    run.debugGrantXp(1000);
    chooseAll(run);
    run.applyUpgrade({ kind: 'attachment', id: 'revive' });
    hurtPlayer(run, 500, AT.x + 1, AT.z, 'slam');
    expect(run.player.reviveUsed).toBe(true);
    // Every later deal leaves it out.
    for (let i = 0; i < 40; i++) {
      run.cheatLevel(1);
      for (const c of run.choices) expect(c.kind === 'attachment' && c.id === 'revive').toBe(false);
      chooseAll(run);
    }
  });
});

/** Kills `n` walkers with a blow that is or is not critical, at this chance of one; counts the orbs left. */
function orbsOf(chance: number, crit: boolean, n: number): { plain: Run['orbs'][number][]; crits: Run['orbs'][number][] } {
  const run = openRun();
  setChance(run, 'crit', chance);
  for (let i = 0; i < n; i++) {
    const e = run.spawnEnemy('spitter', AT.x + 3 + (i % 10), AT.z + Math.floor(i / 10));
    run.damageEnemy(e, e.hp, 1, 0, 0, crit);
  }
  return { plain: run.orbs.filter((o) => !o.crit), crits: run.orbs.filter((o) => o.crit) };
}

describe('crit orbs (Eren)', () => {
  it('are what every critical kill leaves, in place of the plain orb, with twice its XP', () => {
    const { plain, crits } = orbsOf(0, true, 40);
    expect(plain).toHaveLength(0);
    expect(crits).toHaveLength(40);
    for (const o of crits) expect(o.value).toBe(XP_VALUE.spitter * 2);
  });

  it('are left by any other kill as often as the chance of a critical hit says', () => {
    expect(orbsOf(0, false, 100).crits).toHaveLength(0);
    expect(orbsOf(1, false, 100).plain).toHaveLength(0);
    const { plain, crits } = orbsOf(0.25, false, 400);
    expect(plain.length + crits.length).toBe(400);
    expect(crits.length / 400).toBeGreaterThan(0.19);
    expect(crits.length / 400).toBeLessThan(0.31);
    for (const o of plain) expect(o.value).toBe(XP_VALUE.spitter);
  });

  it('come of a round\u2019s crit, and of a fire\u2019s kill only by chance', () => {
    const run = openRun();
    const e = run.spawnEnemy('walker', AT.x + 3, AT.z);
    e.hp = 1;
    setChance(run, 'crit', 0);
    shoot(run, 1);
    expect(run.orbs).toMatchObject([{ crit: true, value: XP_VALUE.walker * CRIT.orbXp }]);
    const burning = run.spawnEnemy('walker', AT.x + 5, AT.z);
    Object.assign(burning, { hp: 1, burnLeft: 1, burnTick: 5, burnEvery: 0.5, burnWait: 0 });
    run.step(DT, IDLE);
    expect(burning.alive).toBe(false);
    expect(run.orbs.at(-1)).toMatchObject({ crit: false, value: XP_VALUE.walker });
  });

  it('give their XP with the XP Gain on top, and say what they were', () => {
    const run = openRun();
    run.player.levels.xpGain = 5;
    run.refreshStats();
    run.dropOrb(AT.x, AT.z, 2, true);
    run.step(DT, IDLE);
    expect(run.drainEvents().find((e) => e.type === 'xpCollected')).toMatchObject({ crit: true, value: expect.closeTo(2 * (1 + 5 * PASSIVES.xpGainPct), 6) });
  });
});
