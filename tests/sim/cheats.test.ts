/**
 * Cheats (V3), as the run applies them. Every numeric cheat moves one step a
 * press either way and may go below zero (Eren: "fazla bastığımızda eksiye
 * bile gitsin"); a minus takes back what a plus added. The level cheat earns a
 * level-up with its cards, and its minus takes the newest level back with the
 * upgrade it gave. God mode and the endless magazine are switches.
 */
import { describe, expect, it } from 'vitest';
import { CHEATS, PISTOL, PLAYER, RIFLE, RUN, WEAPON_IDS } from '../../src/config/balance';
import { cheatAmount, cheatLimit, noCheats, stepCheat } from '../../src/sim/cheats';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { hurtPlayer } from '../../src/sim/player-sim';
import { Run } from '../../src/sim/run';
import { statBreakdown } from '../../src/sim/stat-breakdown';
import { cheatBonus } from '../../src/sim/cheats';
import { computeStats, NO_SUPPLY } from '../../src/sim/stats';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
/** Aimed the way the survivor faces at the start, so the gun has no turning to do before it fires (Z2). */
const FIRE: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, fire: true };
const WALK: InputState = { move: { x: 1, z: 0 }, aim: null, fire: false };

function openRun(): Run {
  return new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
}

function play(run: Run, seconds: number, input: InputState): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    run.step(DT, input);
    events.push(...run.drainEvents());
  }
  return events;
}

const count = (events: RunEvent[], type: RunEvent['type']) => events.filter((e) => e.type === type).length;

describe('cheat steps', () => {
  it('a run starts with no cheat in force', () => {
    const run = openRun();
    expect(run.cheats).toEqual(noCheats());
    expect(run.invulnerable).toBe(false);
  });

  it('moves a value one step per press, either way, and a minus takes back a plus exactly', () => {
    const c = noCheats();
    for (let i = 0; i < 3; i++) stepCheat(c, 'fireRate', 1);
    expect(c.attackSpeedPct).toBeCloseTo(CHEATS.attackSpeedStepPct * 3, 12);
    for (let i = 0; i < 3; i++) stepCheat(c, 'fireRate', -1);
    expect(c.attackSpeedPct).toBe(0);
    expect(Object.is(c.attackSpeedPct, -0)).toBe(false);
  });

  it('goes below zero when pressed past it', () => {
    const c = noCheats();
    stepCheat(c, 'damage', -1);
    stepCheat(c, 'damage', -1);
    expect(c.damagePct).toBe(-2 * CHEATS.damageStepPct);
  });

  it('stops at its limit either way and reports that nothing moved', () => {
    const c = noCheats();
    const steps = Math.round(CHEATS.maxPct / CHEATS.damageStepPct);
    for (let i = 0; i < steps; i++) stepCheat(c, 'damage', 1);
    expect(c.damagePct).toBe(cheatLimit('damage'));
    expect(stepCheat(c, 'damage', 1)).toBe(0);
    expect(cheatLimit('maxHp')).toBe(CHEATS.maxHpFlat);
  });
});

describe('numeric cheats on the player', () => {
  it('damage: +50% a press, summed with the upgrades like any boost (user rule)', () => {
    const run = openRun();
    run.cheatStep('damage', 1);
    expect(run.player.stats.damage).toBeCloseTo(PISTOL.damage * (1 + CHEATS.damageStepPct), 9);
    run.player.levels = { ...run.player.levels, damage: 2 };
    run.refreshStats();
    expect(run.player.stats.damage).toBeCloseTo(PISTOL.damage * (1 + 0.2 + CHEATS.damageStepPct), 9);
    run.cheatStep('damage', -1);
    expect(run.player.stats.damage).toBeCloseTo(PISTOL.damage * 1.2, 9);
  });

  it('damage below −100% floors the value at zero, not below', () => {
    const run = openRun();
    for (let i = 0; i < 3; i++) run.cheatStep('damage', -1);
    expect(run.cheats.damagePct).toBe(-1.5);
    expect(run.player.stats.damage).toBe(CHEATS.minDamage);
  });

  it('fire rate never drops under its floor, so the gun still fires', () => {
    const run = openRun();
    for (let i = 0; i < 8; i++) run.cheatStep('fireRate', -1);
    expect(run.player.stats.fireRate).toBeCloseTo(PISTOL.fireRate * CHEATS.minFireRateFactor, 9);
    expect(count(play(run, 1 / run.player.stats.fireRate + 0.05, FIRE), 'shot')).toBeGreaterThanOrEqual(1);
  });

  it('move speed: the survivor walks faster with it, and stands still at −100%', () => {
    const fast = openRun();
    fast.cheatStep('moveSpeed', 1);
    expect(fast.player.stats.moveSpeed).toBeCloseTo(PLAYER.moveSpeed * (1 + CHEATS.moveStepPct), 9);
    const slow = openRun();
    for (let i = 0; i < 4; i++) slow.cheatStep('moveSpeed', -1);
    expect(slow.player.stats.moveSpeed).toBe(0);
    const x0 = slow.player.x;
    play(slow, 0.5, WALK);
    expect(slow.player.x).toBe(x0);
  });

  it('max health carries the health with it, as a card does, and taking it back never kills', () => {
    const run = openRun();
    const p = run.player;
    p.hp = 80;
    run.cheatStep('maxHp', 1);
    expect(p.maxHp).toBe(PLAYER.maxHp + CHEATS.hpStep);
    expect(p.hp).toBe(80 + CHEATS.hpStep);
    run.cheatStep('maxHp', -1);
    expect(p.maxHp).toBe(PLAYER.maxHp);
    expect(p.hp).toBe(80);
    for (let i = 0; i < 10; i++) run.cheatStep('maxHp', -1);
    expect(p.maxHp).toBe(CHEATS.minMaxHp);
    expect(p.hp).toBe(CHEATS.minMaxHp);
    expect(p.hp).toBeGreaterThan(0);
  });

  it('fill health tops the health up to the max in force', () => {
    const run = openRun();
    run.cheatStep('maxHp', 1);
    run.player.hp = 3;
    run.cheatHeal();
    expect(run.player.hp).toBe(run.player.maxHp);
  });

  it('survives a gun switch and a card: the values are always computed with the cheats', () => {
    const run = openRun();
    run.cheatStep('damage', 1);
    run.cheatGun('rifle');
    expect(run.player.weapon).toBe('rifle');
    expect(run.player.stats.damage).toBeCloseTo(RIFLE.damage * (1 + CHEATS.damageStepPct), 9);
    run.switchWeapon('pistol');
    expect(run.player.stats.damage).toBeCloseTo(PISTOL.damage * (1 + CHEATS.damageStepPct), 9);
    run.applyUpgrade({ kind: 'upgrade', id: 'move', from: 0, to: 1 });
    expect(run.player.stats.damage).toBeCloseTo(PISTOL.damage * (1 + CHEATS.damageStepPct), 9);
  });
});

describe('the stats screen lists a cheat as its own source', () => {
  it('with its sign, after the upgrades', () => {
    const c = noCheats();
    stepCheat(c, 'damage', -1);
    stepCheat(c, 'maxHp', 1);
    const levels = { pistol: 1, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 1, attackSpeed: 0, hp: 0, move: 0, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 };
    const b = statBreakdown(levels, NO_SUPPLY, 'pistol', cheatBonus(c));
    expect(b.damage.sources.at(-1)).toEqual({ id: 'cheat', level: 0, amount: -CHEATS.damageStepPct });
    expect(b.damage.total).toBeCloseTo(0.1 - CHEATS.damageStepPct, 12);
    expect(b.damage.value).toBe(computeStats(levels, NO_SUPPLY, 'pistol', cheatBonus(c)).damage);
    expect(b.maxHp.sources).toEqual([{ id: 'cheat', level: 0, amount: CHEATS.hpStep }]);
    expect(b.fireRate.sources).toEqual([]);
  });
});

describe('god mode', () => {
  it('nothing hurts the survivor while it is on; off, blows land again', () => {
    const run = openRun();
    run.setGodMode(true);
    expect(hurtPlayer(run, 50, 0, 0, 'melee')).toBe(false);
    expect(run.player.hp).toBe(PLAYER.maxHp);
    run.setGodMode(false);
    expect(hurtPlayer(run, 50, 0, 0, 'melee')).toBe(true);
    expect(run.player.hp).toBe(PLAYER.maxHp - 50);
  });
});

describe('the endless magazine', () => {
  it('fires past a full magazine without a reload', () => {
    const run = openRun();
    run.setInfiniteAmmo(true);
    const events = play(run, (PISTOL.magazine + 5) / PISTOL.fireRate, FIRE);
    expect(count(events, 'shot')).toBeGreaterThan(PISTOL.magazine);
    expect(count(events, 'reloadStart')).toBe(0);
    expect(run.player.ammo).toBe(PISTOL.magazine);
  });

  it('turned on mid-reload, loads the gun at once', () => {
    const run = openRun();
    play(run, (PISTOL.magazine - 1) / PISTOL.fireRate + 0.05, FIRE);
    expect(run.player.reloadLeft).toBeGreaterThan(0);
    run.setInfiniteAmmo(true);
    expect(run.player.reloadLeft).toBe(0);
    expect(run.player.ammo).toBe(PISTOL.magazine);
    expect(run.drainEvents()).toContainEqual({ type: 'reloadEnd', weapon: 'pistol' });
  });

  it('turned off, the gun goes on from a full magazine and reloads as usual', () => {
    const run = openRun();
    run.setInfiniteAmmo(true);
    play(run, 2, FIRE);
    run.setInfiniteAmmo(false);
    const events = play(run, (PISTOL.magazine + 1) / PISTOL.fireRate, FIRE);
    expect(count(events, 'reloadStart')).toBe(1);
  });

  it('a gun taken out is loaded too', () => {
    const run = openRun();
    run.cheatGun('rifle');
    run.player.rounds.pistol = 2;
    run.setInfiniteAmmo(true);
    run.switchWeapon('pistol');
    expect(run.player.ammo).toBe(PISTOL.magazine);
  });
});

describe('the level cheat', () => {
  it('up: earns one level with its cards', () => {
    const run = openRun();
    expect(run.cheatLevel(1)).toBe(true);
    expect(run.player.xp.level).toBe(2);
    expect(run.player.xp.xp).toBe(0);
    expect(run.state).toBe('levelup');
    expect(run.choices.length).toBeGreaterThan(0);
    expect(run.drainEvents()).toContainEqual({ type: 'levelUp', level: 2 });
  });

  it('pressed three times, queues three rounds of cards', () => {
    const run = openRun();
    for (let i = 0; i < 3; i++) run.cheatLevel(1);
    expect(run.player.xp.level).toBe(4);
    expect(run.pendingLevels).toBe(3);
  });

  it('down: first takes back a level-up not yet chosen, closing the cards when none is left', () => {
    const run = openRun();
    run.cheatLevel(1);
    run.cheatLevel(1);
    expect(run.cheatLevel(-1)).toBe(true);
    expect(run.player.xp.level).toBe(2);
    expect(run.pendingLevels).toBe(1);
    expect(run.state).toBe('levelup');
    run.cheatLevel(-1);
    expect(run.player.xp.level).toBe(1);
    expect(run.pendingLevels).toBe(0);
    expect(run.state).toBe('playing');
    expect(run.choices).toEqual([]);
  });

  it('down: takes back the newest card picked, with its upgrade', () => {
    const run = openRun();
    run.cheatLevel(1);
    const i = run.choices.findIndex((c) => c.kind === 'upgrade' && c.id === 'hp');
    const pick = i >= 0 ? i : 0;
    const choice = run.choices[pick]!;
    const before = { ...run.player.levels };
    run.choose(pick);
    expect(run.player.levels).not.toEqual(before);
    run.cheatLevel(-1);
    expect(run.player.levels).toEqual(before);
    expect(run.player.xp.level).toBe(1);
    expect(run.player.maxHp).toBe(computeStats(before).maxHp);
    expect(choice.kind).toBe('upgrade');
  });

  it('down: a rifle taken on a card goes back, and the pistol comes back to the hands', () => {
    const run = openRun();
    run.player.xp.level = 5;
    run.debugGrantXp(1000);
    // Deal until the rifle card shows, then take it; no other gun before it, so the pistol is the one it puts away.
    let picked = false;
    for (let guard = 0; guard < 200 && !picked && run.state === 'levelup'; guard++) {
      const i = run.choices.findIndex((c) => c.kind === 'weapon' && c.id === 'rifle');
      if (i >= 0) {
        run.choose(i);
        picked = true;
      } else run.choose(Math.max(0, run.choices.findIndex((c) => c.kind !== 'weapon')));
    }
    expect(picked).toBe(true);
    expect(run.player.weapon).toBe('rifle');
    run.pendingLevels = 0;
    run.state = 'playing';
    run.choices = [];
    // Picks after the rifle come off first; then the rifle itself.
    while (run.player.levels.rifle > 0) expect(run.cheatLevel(-1)).toBe(true);
    expect(run.player.weapon).toBe('pistol');
    expect(run.player.levels.pistol).toBeGreaterThanOrEqual(1);
  });

  it('does not go below level 1', () => {
    const run = openRun();
    expect(run.cheatLevel(-1)).toBe(false);
    expect(run.player.xp.level).toBe(1);
  });

  it('a capped card taken back leaves the level where the card found it', () => {
    const run = openRun();
    run.player.levels = { ...run.player.levels, move: 10 };
    run.refreshStats();
    run.cheatLevel(1);
    run.choices = [{ kind: 'upgrade', id: 'move', from: 10, to: 11 }];
    run.choose(0);
    expect(run.player.levels.move).toBe(10);
    run.cheatLevel(-1);
    expect(run.player.levels.move).toBe(10);
  });
});

describe('the Guns cheat (W2)', () => {
  it('gives the M4A1 into the hands, loaded, at level 1 on its own progression', () => {
    const run = openRun();
    run.player.levels = { ...run.player.levels, pistol: 3 };
    expect(run.cheatGun('rifle')).toBe(true);
    expect(run.player.weapon).toBe('rifle');
    expect(run.player.levels.rifle).toBe(1);
    expect(run.player.levels.pistol).toBe(3);
    expect(run.player.ammo).toBe(RIFLE.magazine);
    expect(run.drainEvents()).toContainEqual({ type: 'weaponChange', weapon: 'rifle' });
  });

  it('does nothing for a gun already owned: the pistol from the start, the rifle once got', () => {
    const run = openRun();
    expect(run.cheatGun('pistol')).toBe(false);
    run.cheatGun('rifle');
    run.player.levels = { ...run.player.levels, rifle: 4 };
    expect(run.cheatGun('rifle')).toBe(false);
    expect(run.player.levels.rifle).toBe(4);
  });

  it('a gun got this way is a gun like any other: switching works and it keeps its own rounds', () => {
    const run = openRun();
    run.player.ammo = 5;
    run.cheatGun('rifle');
    expect(run.switchWeapon('pistol')).toBe(true);
    expect(run.player.ammo).toBe(5);
    expect(run.switchWeapon('rifle')).toBe(true);
    expect(run.player.ammo).toBe(RIFLE.magazine);
  });
});

describe('the Loot cheat', () => {
  it('leaves the loot at the survivor’s feet, taken like a crate’s once play goes on', () => {
    const run = openRun();
    expect(run.cheatLoot('freeze')).toBe(true);
    expect(run.boosts.freeze).toBe(0);
    const events = play(run, DT, { move: { x: 0, z: 0 }, aim: null, fire: false });
    expect(events).toContainEqual(expect.objectContaining({ type: 'lootCollected', kind: 'freeze' }));
    expect(run.boosts.freeze).toBeGreaterThan(0);
    expect(run.loot).toHaveLength(0);
  });

  it('leaves a gun only while one is not owned', () => {
    const run = openRun();
    expect(run.canCheatLoot('gun')).toBe(true);
    for (const id of WEAPON_IDS) run.player.levels = { ...run.player.levels, [id]: 1 };
    expect(run.canCheatLoot('gun')).toBe(false);
    expect(run.cheatLoot('gun')).toBe(false);
    expect(run.loot).toHaveLength(0);
  });
});

describe('turning the Cheats setting off', () => {
  it('takes every cheat out of force; levels and guns stay', () => {
    const run = openRun();
    run.cheatStep('damage', 1);
    run.cheatStep('maxHp', 1);
    run.cheatHeal();
    run.setGodMode(true);
    run.setInfiniteAmmo(true);
    run.cheatGun('rifle');
    run.resetCheats();
    expect(run.cheats).toEqual(noCheats());
    expect(run.invulnerable).toBe(false);
    expect(run.player.maxHp).toBe(PLAYER.maxHp);
    expect(run.player.hp).toBe(PLAYER.maxHp);
    expect(run.player.stats.damage).toBe(RIFLE.damage);
    expect(run.player.weapon).toBe('rifle');
    expect(cheatAmount(run.cheats, 'damage')).toBe(0);
  });
});
