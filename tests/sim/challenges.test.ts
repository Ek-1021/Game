/**
 * Challenge runs: the main game under rules of their own (RunRules). The seven
 * challenges and their rules are Eren's picks; each `describe` quotes the rule
 * it was offered with, and holds the game to it.
 */
import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_IDS,
  CHALLENGES,
  DEFAULT_CRATE_SETTINGS,
  ENEMIES,
  GIANT_VISIT_XP,
  LOOT_KINDS,
  NORMAL_RULES,
  PLAYER,
  RUN,
  WEAPON_IDS,
  type ChallengeId,
  type LootKind,
} from '../../src/config/balance';
import { lootChances } from '../../src/sim/crate-sim';
import type { Enemy } from '../../src/sim/entities';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { Run, type RunOptions } from '../../src/sim/run';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

/** An open field with nothing coming, under a challenge's rules. */
function field(challenge: ChallengeId | null, opts: Partial<RunOptions> = {}): Run {
  return new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]), challenge, ...opts });
}

function play(run: Run, seconds: number, input: InputState = IDLE): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    run.step(DT, input);
    events.push(...run.drainEvents());
  }
  return events;
}

const of = <T extends RunEvent['type']>(events: RunEvent[], type: T) =>
  events.filter((e): e is Extract<RunEvent, { type: T }> => e.type === type);

function zombie(run: Run, x: number, z: number, kind: Enemy['kind'] = 'walker'): Enemy {
  const e = run.spawnEnemy(kind, run.player.x + x, run.player.z + z);
  e.emerge = 0;
  e.speed = 0;
  return e;
}

function kill(run: Run, e: Enemy): void {
  run.damageEnemy(e, e.hp + 1, 0, 1, 0);
}

/** Every card dealt over many levels, as the rules leave them. */
function cardsSeen(run: Run, rounds: number): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < rounds; i++) {
    run.debugGrantXp(1e4);
    if (run.state !== 'levelup') play(run, DT);
    while (run.state === 'levelup') {
      for (const c of run.choices) seen.add(c.kind === 'heal' ? 'heal' : `${c.kind}:${c.id}`);
      run.choose(i % run.choices.length);
    }
  }
  return seen;
}

/** The kinds a run's own spawner brings in its first minutes. */
function comers(challenge: ChallengeId, seconds: number): Set<string> {
  const run = new Run({ seed: 3, aimMode: 'manual', challenge });
  run.invulnerable = true;
  const kinds = new Set<string>();
  for (let t = 0; t < seconds; t += DT) {
    run.step(DT, IDLE);
    for (const e of run.enemies) kinds.add(e.kind);
    run.drainEvents();
  }
  return kinds;
}

describe('a challenge run', () => {
  it('without one, the rules change nothing', () => {
    const run = field(null, { difficulty: 'hard', timeOfDay: 'night' });
    expect(run.challenge).toBeNull();
    expect(run.rules).toBe(NORMAL_RULES);
    expect(run.difficulty).toBe('hard');
    expect(run.timeOfDay).toBe('night');
    expect(run.player.maxHp).toBe(PLAYER.maxHp);
    expect(run.player.weapon).toBe('pistol');
  });

  it('has its own difficulty and time of day, and the main game’s crates, whatever the player set', () => {
    for (const id of CHALLENGE_IDS) {
      const crateSettings = { ...DEFAULT_CRATE_SETTINGS, rate: 10 };
      const run = field(id, { difficulty: 'easy', timeOfDay: 'night', crateSettings });
      expect(run.challenge, id).toBe(id);
      expect(run.difficulty, id).toBe(CHALLENGES[id].difficulty);
      expect(run.difficulty, id).not.toBe('easy');
      expect(run.timeOfDay, id).toBe(id === 'giantsNight' ? 'night' : 'day');
      expect(run.crateSettings, id).toBe(DEFAULT_CRATE_SETTINGS);
    }
  });

  it('there are seven, every one listed once', () => {
    expect([...CHALLENGE_IDS].sort()).toEqual(Object.keys(CHALLENGES).sort());
    expect(CHALLENGE_IDS).toHaveLength(7);
  });
});

describe('Emektar: "Baştan sona tek bir Glock. Yeni silah, çift tabanca ve sandıktan silah yok."', () => {
  it('no card brings a gun or the dual pistols, and no crate holds one', () => {
    const run = field('oldFaithful');
    const seen = cardsSeen(run, 120);
    expect([...seen].filter((c) => c.startsWith('weapon:'))).toEqual([]);
    expect(seen.has('attachment:dualPistols')).toBe(false);
    expect(seen.has('upgrade:pistol')).toBe(true);
    expect(lootChances(DEFAULT_CRATE_SETTINGS.rarity, run.rules).gun).toBe(0);
    expect(WEAPON_IDS.filter((g) => run.player.levels[g] > 0)).toEqual(['pistol']);
  });
});

describe('Silah Yarışı: "Belli sayıda zombi öldürünce elindeki silah kendiliğinden bir sonrakine geçer"', () => {
  const race = CHALLENGES.gunRace.race!;

  it('goes through all seven guns in order, each loaded and at the level of the last', () => {
    expect(race.guns).toEqual(WEAPON_IDS);
    expect(race.kills).toHaveLength(race.guns.length - 1);
    const run = field('gunRace');
    run.applyUpgrade({ kind: 'upgrade', id: 'pistol', from: 1, to: 2 });
    for (let step = 0; step < race.kills.length; step++) {
      expect(run.player.weapon).toBe(race.guns[step]);
      for (let i = 0; i < race.kills[step]! - 1; i++) kill(run, zombie(run, 9, 9));
      play(run, DT);
      expect(run.raceStep).toBe(step);
      kill(run, zombie(run, 9, 9));
      const events = play(run, DT);
      while (run.state === 'levelup') run.choose(run.choices.length - 1);
      expect(of(events, 'raceGun')[0]).toMatchObject({ weapon: race.guns[step + 1], step: step + 2, of: 7 });
      const { player: p } = run;
      expect(p.weapon).toBe(race.guns[step + 1]);
      expect(WEAPON_IDS.filter((g) => p.levels[g] > 0)).toEqual([race.guns[step + 1]]);
      expect(p.levels[p.weapon]).toBeGreaterThanOrEqual(2);
      expect(p.ammo).toBe(p.stats.magazine);
      for (const o of run.orbs) o.alive = false;
    }
    expect(run.raceOver()).toBe(true);
  });

  it('kills to spare count toward the gun after the next', () => {
    const run = field('gunRace');
    for (let i = 0; i < race.kills[0]! + 4; i++) kill(run, zombie(run, 9, 9));
    play(run, DT);
    expect(run.raceStep).toBe(1);
    expect(run.raceKills).toBe(4);
  });

  it('no card brings a gun', () => {
    const seen = cardsSeen(field('gunRace'), 80);
    expect([...seen].filter((c) => c.startsWith('weapon:'))).toEqual([]);
  });

  it('the Giant waits for the last gun', () => {
    const run = new Run({ seed: 2, aimMode: 'manual', challenge: 'gunRace' });
    run.invulnerable = true;
    run.debugSkipTo(RUN.bossTimeSec + 5);
    play(run, 1);
    expect(run.boss).toBeNull();
    run.raceStep = race.guns.length - 1;
    play(run, 1);
    expect(run.boss?.alive).toBe(true);
  });
});

describe('Maraton: "Yürüyen zombi yok: gelenlerin hepsi Koşucu."', () => {
  it('only Runners come, rings and all, fewer than the main game’s walkers', () => {
    expect([...comers('marathon', 100)]).toEqual(['runner']);
    const most = (challenge: ChallengeId | null) => {
      const run = new Run({ seed: 3, aimMode: 'manual', challenge });
      run.debugSkipTo(300);
      return run.spawner.row(run).targetAlive;
    };
    expect(most('marathon')).toBeLessThan(most(null));
  });
});

describe('Barut Fıçısı: "Ölen her zombi patlar. Patlama hem yanındaki zombilere hem sana zarar verir."', () => {
  it('a kill goes off a moment later, and the blast runs on through a crowd', () => {
    const run = field('powderKeg');
    // A crowd as tight as they walk in.
    const row = [6, 6.8, 7.6, 8.4].map((z) => zombie(run, 0, z));
    const far = zombie(run, 0, 20);
    kill(run, row[0]!);
    expect(row[1]!.alive).toBe(true);
    const events = play(run, 1.5);
    expect(row.map((e) => e.alive)).toEqual([false, false, false, false]);
    expect(of(events, 'blast').every((b) => b.source === 'powder')).toBe(true);
    expect(of(events, 'blast')).toHaveLength(4);
    expect(far.hp).toBe(far.maxHp);
    // Out of its reach, the survivor feels nothing.
    expect(run.player.hp).toBe(run.player.maxHp);
  });

  it('burns the survivor who stands close', () => {
    const run = field('powderKeg');
    kill(run, zombie(run, 0, 1.2));
    // A dodge is luck: this blow lands.
    run.player.stats.dodge = 0;
    const hurt = of(play(run, 0.5), 'playerHurt');
    expect(hurt).toHaveLength(1);
    expect(hurt[0]!.source).toBe('blast');
    expect(run.player.hp).toBeCloseTo(run.player.maxHp - CHALLENGES.powderKeg.powder!.playerDamage, 6);
  });

  it('in the main game the dead stay dead', () => {
    const run = field(null);
    kill(run, zombie(run, 0, 1.2));
    expect(of(play(run, 1), 'blast')).toHaveLength(0);
  });
});

describe('Kan Borcu: "Canın durmadan azalır. Can yalnızca zombi öldürünce geri gelir."', () => {
  const debt = CHALLENGES.bloodDebt.debt!;

  it('drains health, faster each minute, with no blow; a kill gives some back', () => {
    const run = field('bloodDebt');
    const p = run.player;
    const events = play(run, 10);
    expect(p.hp).toBeCloseTo(p.maxHp - 10 * debt.perSec, 0);
    expect(p.hp).toBeLessThan(p.maxHp - 10 * debt.perSec);
    expect(of(events, 'playerHurt')).toHaveLength(0);
    const before = p.hp;
    kill(run, zombie(run, 5, 5));
    expect(p.hp).toBeCloseTo(before + debt.heal.walker, 6);
    p.hp = p.maxHp;
    kill(run, zombie(run, 5, 5));
    expect(p.hp).toBe(p.maxHp);
  });

  it('kills the one who hides', () => {
    const run = field('bloodDebt');
    play(run, 100);
    expect(run.state).toBe('defeat');
  });

  it('the Revive steps in once, and its shield holds the debt', () => {
    const run = field('bloodDebt');
    run.applyUpgrade({ kind: 'attachment', id: 'revive' });
    run.player.hp = 0.01;
    const events = play(run, 0.5);
    expect(of(events, 'revived')).toHaveLength(1);
    expect(run.state).toBe('playing');
    const { hp } = run.player;
    play(run, 0.5);
    expect(run.player.hp).toBe(hp);
  });

  it('no first aid, regeneration or medkit', () => {
    const run = field('bloodDebt');
    const seen = cardsSeen(run, 200);
    expect(seen.has('heal')).toBe(false);
    expect(seen.has('upgrade:regen')).toBe(false);
    expect(lootChances(DEFAULT_CRATE_SETTINGS.rarity, run.rules).heal).toBe(0);
  });

  it('with every card taken and no first aid to fill in, play goes on', () => {
    const run = field('bloodDebt');
    // The gun cards never run out (a gun can always be swapped back), so they are out of it here.
    Object.assign(run, { rules: { ...run.rules, newGuns: false } });
    run.invulnerable = true;
    cardsSeen(run, 260);
    run.debugGrantXp(1e4);
    play(run, DT);
    expect(run.state).toBe('playing');
    expect(run.pendingLevels).toBe(0);
  });
});

describe('Devler Gecesi: "Roketatarla başlarsın ve yalnızca onu kullanırsın. Sadece Tanklar ve belli aralıklarla Dev gelir."', () => {
  const visits = CHALLENGES.giantsNight.giants;

  it('starts with the rocket launcher alone, and no other gun comes', () => {
    const run = field('giantsNight');
    expect(WEAPON_IDS.filter((g) => run.player.levels[g] > 0)).toEqual(['rocket']);
    expect(run.player.weapon).toBe('rocket');
    const seen = cardsSeen(run, 80);
    expect([...seen].filter((c) => c.startsWith('weapon:'))).toEqual([]);
    expect(lootChances(DEFAULT_CRATE_SETTINGS.rarity, run.rules).gun).toBe(0);
  });

  it('only Tanks come, and no ring of them', () => {
    expect([...comers('giantsNight', 45)]).toEqual(['tank']);
  });

  it('the Giant comes at its times, stronger each time; only the last one wins', () => {
    const run = new Run({ seed: 4, aimMode: 'manual', challenge: 'giantsNight' });
    run.invulnerable = true;
    visits.forEach((visit, i) => {
      run.debugSkipTo(visit.atSec);
      play(run, 0.5);
      const boss = run.boss;
      expect(boss?.alive, `visit ${i}`).toBe(true);
      expect(boss!.maxHp).toBeCloseTo(ENEMIES.boss.hp * visit.hp * run.mode.hp, 6);
      // Never weaker than a Tank of its time.
      const tank = run.spawnEnemy('tank', run.player.x + 9, run.player.z);
      expect(boss!.maxHp).toBeGreaterThan(tank.maxHp);
      const orbs = run.orbs.length;
      kill(run, boss!);
      const dropped = run.orbs.slice(orbs).reduce((sum, o) => sum + o.value, 0);
      const last = i === visits.length - 1;
      if (!last) expect(dropped).toBeCloseTo(GIANT_VISIT_XP, 6);
      play(run, DT);
      expect(run.state === 'victory').toBe(last);
    });
  });
});

describe('Cam Adam: "Canın 1: ilk darbede ölürsün. Karşılığında hasarın 3 katı."', () => {
  it('has one health and three times the damage', () => {
    const run = field('glassCannon');
    expect(run.player.maxHp).toBe(1);
    expect(run.player.hp).toBe(1);
    expect(run.player.stats.damage).toBeCloseTo(field(null).player.stats.damage * 3, 6);
  });

  it('dies at the first blow, however small', () => {
    const run = field('glassCannon');
    run.player.stats.dodge = 0;
    const e = run.spawnEnemy('walker', run.player.x, run.player.z + 1);
    e.emerge = 0;
    const events = play(run, 3);
    expect(of(events, 'playerHurt')).toHaveLength(1);
    expect(run.state).toBe('defeat');
  });

  it('no health card, first aid, medkit or Revive', () => {
    const run = field('glassCannon');
    const seen = cardsSeen(run, 200);
    for (const c of ['heal', 'upgrade:hp', 'upgrade:regen', 'attachment:revive']) expect(seen.has(c), c).toBe(false);
    const chance = lootChances(DEFAULT_CRATE_SETTINGS.rarity, run.rules);
    expect(chance.heal).toBe(0);
    expect(LOOT_KINDS.filter((k: LootKind) => chance[k] > 0).length).toBeGreaterThan(5);
  });
});
