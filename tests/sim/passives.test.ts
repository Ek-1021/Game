/**
 * The passives of 0.9v (Y2): Pickup Range (common) pulls XP orbs in from
 * farther, XP Gain (uncommon) makes each orb worth more, Regeneration (rare)
 * heals a little every second, weak at first and decent at level 10, and
 * waits after every hit. Eren: "Düşük seviyelerde çok iş görmesin ama yüksek
 * seviyelerde fena olmayacak bir güçlendirme olmasını istiyorum."
 */
import { describe, expect, it } from 'vitest';
import { CARD_RARITY, CRATE, MAX_UPGRADE_LEVEL, PASSIVES, PLAYER, RUN, UPGRADE_IDS } from '../../src/config/balance';
import { cheatBonus, noCheats, stepCheat } from '../../src/sim/cheats';
import { emptyInput } from '../../src/sim/input';
import { orbXp, updateOrbs } from '../../src/sim/pickup-sim';
import { hurtPlayer, regenerate } from '../../src/sim/player-sim';
import { Run } from '../../src/sim/run';
import { shownStatKeys, statBreakdown, upgradeSummary } from '../../src/sim/stat-breakdown';
import { computeStats, initialLevels, NO_SUPPLY, regenAt, type UpgradeLevels } from '../../src/sim/stats';
import { availableUpgrades } from '../../src/sim/upgrades';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const levelsWith = (o: Partial<UpgradeLevels>): UpgradeLevels => ({ ...initialLevels(), ...o });

function openRun(): Run {
  return new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
}

/** Gives the run's player these levels the way a card does. */
function take(run: Run, id: 'pickup' | 'xpGain' | 'regen', level: number): void {
  for (let l = run.player.levels[id]; l < level; l++) run.applyUpgrade({ kind: 'upgrade', id, from: l, to: l + 1 });
}

describe('the three new cards (Y2)', () => {
  it('come after the earlier passives, at the rarities Eren named', () => {
    // Before the three of beta 1.1 (A2-A4).
    expect(UPGRADE_IDS.slice(-6, -3)).toEqual(['pickup', 'xpGain', 'regen']);
    expect(CARD_RARITY.pickup).toBe('common');
    expect(CARD_RARITY.xpGain).toBe('uncommon');
    expect(CARD_RARITY.regen).toBe('rare');
  });

  it('are dealt from the first level-up and stop at level 10', () => {
    expect(availableUpgrades(initialLevels())).toEqual(expect.arrayContaining(['pickup', 'xpGain', 'regen']));
    const maxed = levelsWith({ pickup: MAX_UPGRADE_LEVEL, xpGain: MAX_UPGRADE_LEVEL, regen: MAX_UPGRADE_LEVEL });
    for (const id of ['pickup', 'xpGain', 'regen'] as const) expect(availableUpgrades(maxed)).not.toContain(id);
  });
});

describe('Pickup Range', () => {
  it('grows the radius orbs are pulled in from by its share each level', () => {
    expect(computeStats(initialLevels()).pickupRadius).toBe(PLAYER.pickupRadius);
    for (let lv = 1; lv <= MAX_UPGRADE_LEVEL; lv++) {
      expect(computeStats(levelsWith({ pickup: lv })).pickupRadius).toBeCloseTo(PLAYER.pickupRadius * (1 + PASSIVES.pickupPct * lv), 10);
    }
  });

  it('pulls in an orb that lay out of reach before it', () => {
    const far = PLAYER.pickupRadius + 1; // 3.2 m: out of reach at level 0, inside 2.2 × 1.6 = 3.52 m at level 5
    const pulled = (level: number) => {
      const run = openRun();
      take(run, 'pickup', level);
      const p = run.player;
      run.orbs.push({ id: run.nextOrbId++, x: p.x + far, z: p.z, prevX: p.x + far, prevZ: p.z, value: 1, vx: 0, vz: 0, magnet: false, vacuum: false, alive: true, age: 0 });
      updateOrbs(run, DT);
      return run.orbs[0]?.magnet ?? false;
    };
    expect(pulled(0)).toBe(false);
    expect(pulled(5)).toBe(true);
  });

  it('leaves crate loot alone: it is still taken by standing on it', () => {
    const run = openRun();
    take(run, 'pickup', MAX_UPGRADE_LEVEL);
    const p = run.player;
    const loot = run.dropLoot('xpGain', p.x + CRATE.pickupRadius + 0.5, p.z);
    expect(CRATE.pickupRadius + 0.5).toBeLessThan(p.stats.pickupRadius);
    run.step(DT, emptyInput());
    expect(loot.alive).toBe(true);
  });
});

describe('XP Gain', () => {
  it('makes an orb worth its share more each level', () => {
    for (let lv = 0; lv <= MAX_UPGRADE_LEVEL; lv++) {
      expect(computeStats(levelsWith({ xpGain: lv })).xpGain).toBeCloseTo(1 + PASSIVES.xpGainPct * lv, 10);
    }
  });

  it('counts the larger amount when the orb is collected, fractions kept', () => {
    const run = openRun();
    take(run, 'xpGain', 5);
    const p = run.player;
    const xp0 = p.xp.xp;
    run.orbs.push({ id: run.nextOrbId++, x: p.x, z: p.z, prevX: p.x, prevZ: p.z, value: 3, vx: 0, vz: 0, magnet: true, vacuum: false, alive: true, age: 0 });
    updateOrbs(run, DT);
    expect(run.orbs).toHaveLength(0);
    expect(orbXp(run, 3)).toBeCloseTo(3 * 1.3, 10);
    expect(run.tally.xpCollected).toBeCloseTo(3.9, 10);
    expect(p.xp.xp - xp0).toBeCloseTo(3.9, 10);
    const ev = run.drainEvents().find((e) => e.type === 'xpCollected');
    expect(ev).toMatchObject({ type: 'xpCollected', value: expect.closeTo(3.9, 10) });
  });
});

describe('Regeneration', () => {
  it('heals more each level, weak at first, never overpowered', () => {
    expect(PASSIVES.regenPerLevel).toHaveLength(MAX_UPGRADE_LEVEL);
    for (let i = 1; i < PASSIVES.regenPerLevel.length; i++) {
      expect(PASSIVES.regenPerLevel[i]!).toBeGreaterThan(PASSIVES.regenPerLevel[i - 1]!);
    }
    expect(regenAt(0)).toBe(0);
    expect(regenAt(1) * 60).toBeLessThanOrEqual(6); // a minute at level 1: 6 health
    expect(regenAt(MAX_UPGRADE_LEVEL) * 60).toBeLessThanOrEqual(120); // a minute at level 10: 120 health
    expect(computeStats(levelsWith({ regen: 4 })).regen).toBe(PASSIVES.regenPerLevel[3]);
  });

  it('heals the survivor at its rate while nothing hits them', () => {
    const run = openRun();
    take(run, 'regen', MAX_UPGRADE_LEVEL);
    const p = run.player;
    p.hp = 40;
    for (let i = 0; i < 60; i++) run.step(DT, emptyInput());
    expect(p.hp).toBeCloseTo(40 + regenAt(MAX_UPGRADE_LEVEL), 6);
  });

  it('stops for a while after every hit, then heals only for the time left after the wait', () => {
    const run = openRun();
    take(run, 'regen', MAX_UPGRADE_LEVEL);
    const p = run.player;
    expect(hurtPlayer(run, 30, p.x + 1, p.z, 'melee')).toBe(true);
    const hurt = p.hp;
    regenerate(p, PASSIVES.regenPauseSec - 0.5);
    expect(p.hp).toBe(hurt);
    regenerate(p, 1); // half a second of wait left, half a second of healing
    expect(p.hp).toBeCloseTo(hurt + regenAt(MAX_UPGRADE_LEVEL) * 0.5, 10);
  });

  it('never heals past max health, nor back from death', () => {
    const run = openRun();
    take(run, 'regen', MAX_UPGRADE_LEVEL);
    const p = run.player;
    p.hp = p.maxHp - 0.1;
    regenerate(p, 5);
    expect(p.hp).toBe(p.maxHp);
    p.hp = 0;
    regenerate(p, 5);
    expect(p.hp).toBe(0);
  });

  it('does nothing without the card', () => {
    const run = openRun();
    run.player.hp = 50;
    regenerate(run.player, 10);
    expect(run.player.hp).toBe(50);
  });
});

describe('the stats screen (V2 rule: nothing given away)', () => {
  it('lists XP gain and regeneration only once something raises them', () => {
    expect(shownStatKeys(initialLevels(), 'pistol')).not.toContain('xpGain');
    expect(shownStatKeys(initialLevels(), 'pistol')).not.toContain('regen');
    const taken = levelsWith({ xpGain: 2, regen: 3 });
    expect(shownStatKeys(taken, 'pistol')).toEqual(expect.arrayContaining(['xpGain', 'regen']));
    const cheat = noCheats();
    stepCheat(cheat, 'regen', 1);
    const b = statBreakdown(initialLevels(), NO_SUPPLY, 'pistol', cheatBonus(cheat));
    expect(shownStatKeys(initialLevels(), 'pistol', b)).toContain('regen');
    expect(shownStatKeys(initialLevels(), 'pistol', b)).not.toContain('xpGain');
  });

  it('splits each value by where it comes from and ends where the game does', () => {
    const levels = levelsWith({ pickup: 3, xpGain: 4, regen: 5 });
    const b = statBreakdown(levels);
    const s = computeStats(levels);
    expect(b.pickupRadius.sources).toEqual([{ id: 'pickup', level: 3, amount: 3 * PASSIVES.pickupPct }]);
    expect(b.pickupRadius.value).toBe(s.pickupRadius);
    expect(b.xpGain).toMatchObject({ kind: 'pct', base: 1, value: s.xpGain });
    expect(b.regen).toMatchObject({ kind: 'flat', base: 0, value: s.regen, sources: [{ id: 'regen', level: 5, amount: regenAt(5) }] });
    const rows = Object.fromEntries(upgradeSummary(levels).map((u) => [u.id, u]));
    expect(rows.pickup?.effects).toEqual([{ stat: 'pickupRadius', kind: 'pct', amount: 3 * PASSIVES.pickupPct }]);
    expect(rows.xpGain?.effects).toEqual([{ stat: 'xpGain', kind: 'pct', amount: 4 * PASSIVES.xpGainPct }]);
    expect(rows.regen?.effects).toEqual([{ stat: 'regen', kind: 'flat', amount: regenAt(5) }]);
  });
});

describe('their cheats (Y3)', () => {
  it('move pickup range and XP gain by a quarter of the base and regeneration by half a health a second, either way', () => {
    const c = noCheats();
    expect(stepCheat(c, 'pickup', 1)).toBeCloseTo(0.25, 10);
    expect(stepCheat(c, 'xpGain', -1)).toBeCloseTo(-0.25, 10);
    expect(stepCheat(c, 'regen', 3)).toBeCloseTo(1.5, 10);
    const s = computeStats(initialLevels(), NO_SUPPLY, 'pistol', cheatBonus(c));
    expect(s.pickupRadius).toBeCloseTo(PLAYER.pickupRadius * 1.25, 10);
    expect(s.xpGain).toBeCloseTo(0.75, 10);
    expect(s.regen).toBeCloseTo(1.5, 10);
  });

  it('never take a value in play below zero', () => {
    const c = noCheats();
    stepCheat(c, 'pickup', -8);
    stepCheat(c, 'xpGain', -8);
    stepCheat(c, 'regen', -8);
    const s = computeStats(initialLevels(), NO_SUPPLY, 'pistol', cheatBonus(c));
    expect(s.pickupRadius).toBe(0);
    expect(s.xpGain).toBe(0);
    expect(s.regen).toBe(0);
  });
});
