/**
 * A saved run goes on exactly as it would have: the run and its copy, written
 * down as text and read back, are stepped side by side with the same input and
 * end up the same to the last number.
 */
import { describe, expect, it } from 'vitest';
import { RUN, type ChallengeId } from '../../src/config/balance';
import { Run, type RunOptions } from '../../src/sim/run';
import { readRunSave, RUN_SAVE_VERSION, type RunSave } from '../../src/sim/run-save';
import { KitingBot } from './kiting-bot';

const text = (run: Run): string => JSON.stringify(run.save());
const copy = (run: Run, aimMode: Run['aimMode'] = 'auto'): Run => Run.load(readRunSave(JSON.parse(text(run)))!, { aimMode });

/** Steps every run with the input the bot gives the first one; cards and guns are answered at once. */
function play(runs: readonly Run[], bot: KitingBot, sec: number): void {
  for (let i = 0; i < sec / RUN.fixedDt; i++) {
    const input = bot.input(runs[0]!);
    for (const run of runs) {
      if (run.state === 'levelup') run.choose(i % run.choices.length);
      else if (run.state === 'offer') run.answerOffer(true);
      run.step(RUN.fixedDt, input);
      run.drainEvents();
    }
  }
}

/** A run in the thick of it: skipped ahead, unhurt, some cards taken. */
function busy(opts: Partial<RunOptions>, atSec: number): { run: Run; bot: KitingBot } {
  const run = new Run({ seed: 77, aimMode: 'auto', ...opts });
  const bot = new KitingBot();
  run.invulnerable = true;
  run.debugSkipTo(atSec);
  run.debugGrantXp(400);
  play([run], bot, 6);
  return { run, bot };
}

const CASES: [string, Partial<RunOptions>, number][] = [
  ['the main game by night, late', { timeOfDay: 'night', difficulty: 'hard' }, 480],
  ['the Giant on the field', {}, RUN.bossTimeSec - 2],
  ...(['gunRace', 'powderKeg', 'bloodDebt', 'giantsNight'] as ChallengeId[]).map(
    (challenge): [string, Partial<RunOptions>, number] => [`the ${challenge} challenge`, { challenge }, 300],
  ),
];

describe('a run saved and loaded', () => {
  for (const [name, opts, at] of CASES) {
    it(`goes on as the original does: ${name}`, () => {
      const { run, bot } = busy(opts, at);
      const again = copy(run);
      expect(text(again)).toBe(text(run));
      play([run, again], bot, 8);
      expect(run.enemies.length).toBeGreaterThan(5);
      expect(text(again)).toBe(text(run));
    });
  }

  it('keeps flying rockets, fires, a crate, loot on the ground, attachments and cheats', () => {
    const { run, bot } = busy({}, 420);
    run.cheatGun('rocket');
    run.cheatAttachment('napalm');
    run.cheatAttachment('revive');
    run.cheatStep('damage', 1);
    const { x, z } = run.player;
    run.placeCrate(x + 6, z + 1, 0.4);
    run.dropLoot('magnet', x + 9, z);
    let again: Run | null = null;
    // Saved at a moment with a rocket in the air and a fire on the ground.
    for (let i = 0; i < 400 && !again; i++) {
      play([run], bot, RUN.fixedDt);
      if (run.state === 'playing' && run.bullets.length > 0 && run.fires.length > 0) again = copy(run);
    }
    expect(again).not.toBeNull();
    play([run, again!], bot, 6);
    expect(text(again!)).toBe(text(run));
  });

  it('comes back to the same cards, and to a crate’s gun still waiting for its answer', () => {
    const run = new Run({ seed: 5, aimMode: 'auto', spawning: false });
    run.debugGrantXp(30);
    expect(run.state).toBe('levelup');
    const cards = copy(run);
    expect(cards.choices).toEqual(run.choices);
    cards.choose(1);
    run.choose(1);
    expect(text(cards)).toBe(text(run));

    while (run.state === 'levelup') run.choose(0);
    run.cheatGun('rifle');
    run.dropLoot('gun', run.player.x, run.player.z, 'shotgun');
    for (let i = 0; i < 120 && run.state !== 'offer'; i++) run.step(RUN.fixedDt, new KitingBot().input(run));
    expect(run.state).toBe('offer');
    const asked = copy(run);
    expect(asked.offer).toMatchObject({ take: 'shotgun', drop: 'rifle' });
    asked.answerOffer(true);
    expect(asked.player.weapon).toBe('shotgun');
    expect(asked.loot).toHaveLength(0);
  });

  it('is nothing to save once the run is over', () => {
    const run = new Run({ seed: 5, aimMode: 'auto', spawning: false });
    run.player.hp = 0;
    run.step(RUN.fixedDt, new KitingBot().input(run));
    expect(run.state).toBe('defeat');
    expect(run.save()).toBeNull();
  });

  it('stands the survivor on open ground when the city changed under their feet', () => {
    const run = new Run({ seed: 5, aimMode: 'auto', spawning: false });
    const s = JSON.parse(text(run)) as RunSave;
    // The middle of a building of this seed.
    outer: for (let x = -60; x < 60; x += 2)
      for (let z = -60; z < 60; z += 2)
        if (run.map.blockedAt(x, z, 1.5) && !run.map.isWalkable(x, z)) {
          Object.assign(s.player, { x, z });
          break outer;
        }
    expect(run.map.blockedAt(s.player.x, s.player.z)).toBe(true);
    const again = Run.load(readRunSave(s)!, { aimMode: 'auto' });
    expect(again.map.isWalkable(again.player.x, again.player.z)).toBe(true);
  });

  it('is not read from half a file, another version or names the game does not know', () => {
    const { run } = busy({}, 200);
    const good = (): RunSave => JSON.parse(text(run)) as RunSave;
    expect(readRunSave(good())).not.toBeNull();
    const broken: ((s: RunSave) => unknown)[] = [
      () => null,
      () => 'a run',
      () => [],
      (s) => ({ ...s, v: RUN_SAVE_VERSION + 1 }),
      (s) => ({ ...s, player: undefined }),
      (s) => ({ ...s, player: { ...s.player, x: null } }),
      (s) => ({ ...s, player: { ...s.player, weapon: 'spoon' } }),
      (s) => ({ ...s, player: { ...s.player, levels: { pistol: 1 } } }),
      (s) => ({ ...s, enemies: [{ ...s.enemies[0], kind: 'dragon' }] }),
      (s) => ({ ...s, enemies: 3 }),
      (s) => ({ ...s, now: { ...s.now, time: null } }),
      (s) => ({ ...s, challenge: 'gone' }),
      (s) => ({ ...s, state: 'levelup', choices: [] }),
      (s) => ({ ...s, state: 'offer', offer: null }),
    ];
    for (const spoil of broken) expect(readRunSave(spoil(good()))).toBeNull();
  });

  /**
   * The shape of a save, for whoever changes it: RUN_SAVE_VERSION goes up in the
   * same change, or players' saved runs are read as something they are not.
   */
  it('has the shape its version stands for', () => {
    const { run } = busy({}, 420);
    run.placeCrate(run.player.x + 8, run.player.z);
    run.dropLoot('heal', run.player.x + 12, run.player.z);
    const s = run.save()!;
    const shape = (v: unknown): string => Object.keys(v as object).sort().join(' ');
    expect({
      version: RUN_SAVE_VERSION,
      run: shape(s),
      now: shape(s.now),
      player: shape(s.player),
      levels: shape(s.player.levels),
      cheats: shape(s.cheats),
      tally: shape(s.tally),
      enemy: shape(s.enemies[0]),
      orb: shape(s.orbs[0]),
      crate: shape(s.crate),
      loot: shape(s.loot[0]),
    }).toMatchInlineSnapshot(`
      {
        "cheats": "attackSpeedPct crateRatePct critChance damagePct dodge enemies exploderOneShot gameSpeed infiniteAmmo maxHp movePct pickupPct rangePct regen runnerStealth spitSpeedPct tankSlamPct turnPct xpGainPct",
        "crate": "age alive flash hp id loot maxHp rot x z",
        "enemy": "age aimX aimZ alive animPhase attackRate burnEvery burnLeft burnTick burnWait burst cooldown damage deathDirX deathDirZ deathTime emerge facing flash hp id kind knockX knockZ maxHp prevX prevZ radius scale speed state stateTime strideAcc x z",
        "levels": "attackSpeed crit damage dodge flamethrower hp minigun move pickup piercing pistol range regen rifle rocket shotgun sniper xpGain",
        "loot": "age alive declined gun id kind x z",
        "now": "assisted bestRound invulnerable kills lastStepAt nextEnemyId nextFireId nextOrbId pendingLevels raceKills raceStep rerollsLeft time",
        "orb": "age alive crit id magnet prevX prevZ vacuum value vx vz x z",
        "player": "aimX aimZ aiming ammo animPhase attachments facing fireCooldown hp iframes levels maxHp nightLook offhand prevX prevZ regenWait reloadLeft reviveShield reviveUsed rounds vx vz weapon x xp z",
        "run": "boosts boss bullets campCrates challenge character charges cheats choices crate crateSettings crates difficulty dropping enemies fires flow loot now offer orbs picks places player pruneTimer rng seed shots spawner spawning spits state tally target timeOfDay v",
        "tally": "cratesOpened crits damageDealt damageTaken dodges hits shotsFired xpCollected",
        "version": 1,
      }
    `);
  });
});
