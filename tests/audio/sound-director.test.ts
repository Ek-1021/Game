import { describe, expect, it } from 'vitest';
import type { PlayOptions, SfxName } from '../../src/audio/sfx';
import { SOUND, SoundDirector } from '../../src/audio/sound-director';
import type { LootKind } from '../../src/config/balance';
import type { RunEvent } from '../../src/sim/events';

function recorder() {
  const calls: { name: SfxName; opts: PlayOptions }[] = [];
  return { calls, play: (name: SfxName, opts: PlayOptions = {}) => void calls.push({ name, opts }) };
}

describe('SoundDirector', () => {
  it('lets at most one zombie moan through per second', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    for (let i = 0; i < 10; i++) d.handle([{ type: 'walkerWindup', id: i }], i * 0.09);
    expect(r.calls.filter((c) => c.name === 'moan').length).toBe(1);
    d.handle([{ type: 'walkerWindup', id: 99 }], 1.2);
    expect(r.calls.filter((c) => c.name === 'moan').length).toBe(2);
  });

  it('raises the XP pitch on quick pickups and starts over after a pause', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    const xp = (t: number) => {
      d.handle([{ type: 'xpCollected', value: 1, x: 0, z: 0, crit: false }], t);
      return r.calls.at(-1)!.opts.pitch ?? 1;
    };
    const p0 = xp(0);
    const p1 = xp(0.1);
    const p2 = xp(0.2);
    expect(p1).toBeGreaterThan(p0);
    expect(p2).toBeGreaterThan(p1);
    const after = xp(0.2 + SOUND.xpChainGap + 0.01);
    expect(after).toBeCloseTo(p0, 6);
    // Just inside the gap the chain goes on.
    const q = xp(0.2 + SOUND.xpChainGap + 0.01 + SOUND.xpChainGap * 0.9);
    expect(q).toBeGreaterThan(after);
  });

  it('turns run events into the matching sounds', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    const events: RunEvent[] = [
      { type: 'shot', x: 0, z: 0, dirX: 1, dirZ: 0, weapon: 'pistol', hand: 'right' },
      { type: 'spitCharge', id: 1 },
      { type: 'spitFired', id: 1, x: 3, z: 0 },
      { type: 'spitLanded', x: 1, z: 0, hitPlayer: false },
      { type: 'playerHurt', amount: 5, hp: 95, fromX: 1, fromZ: 0, source: 'melee' },
      { type: 'enemyDied', id: 2, kind: 'walker', x: 2, z: 0, dirX: 1, dirZ: 0 },
      { type: 'levelUp', level: 2 },
      { type: 'bossSpawned', id: 3, x: 10, z: 0 },
      { type: 'victory' },
    ];
    d.handle(events, 0);
    expect(r.calls.map((c) => c.name)).toEqual(['pistol', 'spitCharge', 'spitFire', 'acidSizzle', 'hurt', 'death', 'levelUp', 'bossRoar', 'victory']);
  });

  it('rings a tick over a critical hit, swishes on a dodge and plays the Revive (beta 1.1)', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'bulletHit', x: 1, z: 0, dirX: 1, dirZ: 0, enemyId: 3, killed: false, damage: 20, crit: true }], 0);
    d.handle([{ type: 'bulletHit', x: 1, z: 0, dirX: 1, dirZ: 0, enemyId: 3, killed: false, damage: 10, crit: false }], 1);
    d.handle([{ type: 'crateHit', x: 2, z: 0, dirX: 1, dirZ: 0, damage: 20, broken: false, crit: true }], 2);
    d.handle([{ type: 'playerDodged', fromX: 1, fromZ: 0, source: 'melee' }], 3);
    d.handle([{ type: 'revived', hp: 50, sec: 3 }], 4);
    expect(r.calls.map((c) => c.name)).toEqual(['hit', 'crit', 'hit', 'woodHit', 'crit', 'dodge', 'revive']);
  });

  it('fires the rifle with its own sound and racks the charging handle when it is taken', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'weaponChange', weapon: 'rifle' }], 0);
    d.handle([{ type: 'shot', x: 0, z: 0, dirX: 1, dirZ: 0, weapon: 'rifle', hand: 'right' }], 0.1);
    expect(r.calls.map((c) => c.name)).toEqual(['equip', 'rifle']);
  });

  it('beeps the radio when a crate drops, knocks wood on a hit, cracks it open and chimes for the loot', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'crateDropped', x: 10, z: 0 }], 0);
    d.handle([{ type: 'crateHit', x: 10, z: 0, dirX: 1, dirZ: 0, damage: 10, broken: false, crit: false }], 1);
    d.handle([{ type: 'crateBroken', x: 10, z: 0, kind: 'xpGain' }], 2);
    d.handle([{ type: 'lootCollected', kind: 'xpGain', gun: null, amount: 1, x: 10, z: 0 }], 3);
    expect(r.calls.map((c) => c.name)).toEqual(['radio', 'woodHit', 'woodBreak', 'loot']);
    // The radio is the survivor's own: not faded by the crate's distance.
    expect(r.calls[0]?.opts.volume ?? 1).toBe(1);
    // The hit comes from the crate's side.
    expect(r.calls[1]?.opts.pan).toBeGreaterThan(0);
  });

  it('gives the freeze, the magnet, the level-up and the gun a sound of their own, and the rest a chime each at its own height', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    const take = (kind: LootKind) => {
      r.calls.length = 0;
      d.handle([{ type: 'lootCollected', kind, gun: kind === 'gun' ? 'rifle' : null, amount: 1, x: 0, z: 0 }], 0);
      expect(r.calls).toHaveLength(1);
      return r.calls[0]!;
    };
    expect((['freeze', 'magnet', 'levelUp', 'gun'] as const).map((k) => take(k).name)).toEqual(['freeze', 'magnet', 'lootRank', 'lootGun']);
    // The gun is heard after the sound of changing guns, not in it.
    expect(take('gun').opts.delay).toBeGreaterThan(0);
    const chimes = (['heal', 'damage', 'attackSpeed', 'xpGain'] as const).map(take);
    expect(chimes.every((c) => c.name === 'loot')).toBe(true);
    const pitches = chimes.map((c) => c.opts.pitch!);
    expect(pitches).toEqual([...pitches].sort((a, b) => a - b));
    for (let i = 1; i < pitches.length; i++) expect(pitches[i]! / pitches[i - 1]!).toBeGreaterThan(1.05);
  });

  it('cracks the ice when a freeze ends, and stays quiet when a boost does', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'boostEnded', kind: 'damage' }], 0);
    expect(r.calls).toEqual([]);
    d.handle([{ type: 'boostEnded', kind: 'freeze' }], 1);
    expect(r.calls.map((c) => c.name)).toEqual(['thaw']);
  });

  it('keeps a powder keg chain at one loudness, however many go off', () => {
    /** What `perSec` bursts a second add up to (the power of all pops) in each of `sec` seconds, right beside the survivor. */
    const power = (perSec: number, sec = 3) => {
      const r = recorder();
      const d = new SoundDirector(r);
      const out: number[] = [];
      for (let s = 0; s < sec; s++) {
        r.calls.length = 0;
        for (let f = 0; f < 60; f++) {
          const due = Math.floor(((f + 1) * perSec) / 60) - Math.floor((f * perSec) / 60);
          d.handle(Array.from({ length: due }, () => ({ type: 'blast', x: 0, z: 0, radius: 2.2, source: 'powder', hits: 1 }) as const), s + f / 60);
        }
        expect(r.calls.every((c) => c.name === 'powder')).toBe(true);
        out.push(r.calls.reduce((n, c) => n + (c.opts.volume ?? 1) ** 2, 0));
      }
      return out.at(-1)!;
    };
    const steady = 1 / SOUND.powderFade;
    // One alone is heard in full; twenty or two hundred a second are no louder than a few.
    expect(power(1)).toBeGreaterThan(0.9);
    for (const n of [20, 60, 200]) {
      expect(power(n), `${n} a second`).toBeLessThan(steady * 1.1);
      expect(power(n), `${n} a second`).toBeGreaterThan(steady * 0.6);
    }
  });

  it('gives the new zombies their own sounds: a Runner shrieks, a Tank growls and slams, an Exploder booms (0.8v)', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'runnerPounce', id: 1, x: -6, z: 0 }], 0);
    d.handle([{ type: 'tankWindup', id: 2, x: 3, z: 0, radius: 3.2, sec: 1 }], 1);
    d.handle([{ type: 'tankSlam', id: 2, x: 3, z: 0, radius: 3.2, hit: false }], 2);
    d.handle([{ type: 'explosion', id: 3, x: 0, z: 4, shot: true, hitPlayer: false }], 3);
    expect(r.calls.map((c) => c.name)).toEqual(['runnerShriek', 'tankGrowl', 'tankSlam', 'explosion']);
    expect(r.calls[0]?.opts.pan).toBeLessThan(0);
  });

  it('plays a Tank’s footstep as a lighter, higher Giant’s step', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'bossStep', x: 4, z: 0 }], 0);
    d.handle([{ type: 'tankStep', x: 4, z: 0 }], 1);
    const [boss, tank] = r.calls;
    expect(tank?.name).toBe('bossStep');
    expect(tank!.opts.volume!).toBeCloseTo(boss!.opts.volume! * SOUND.tankStepVolume, 6);
    expect(tank!.opts.pitch!).toBeGreaterThan(boss!.opts.pitch! * 1.15);
  });

  it('clicks the magazine out when a reload starts and in when it ends', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'reloadStart', sec: 1.4, weapon: 'pistol' }], 0);
    d.handle([{ type: 'reloadEnd', weapon: 'pistol' }], 1.4);
    expect(r.calls.map((c) => c.name)).toEqual(['reloadOut', 'reloadIn']);
  });

  it('gives each gun of beta 1.2 its own shot, the flamethrower a tank filled instead of a magazine', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    for (const weapon of ['sniper', 'minigun', 'rocket', 'flamethrower'] as const) d.handle([{ type: 'shot', x: 0, z: 0, dirX: 1, dirZ: 0, weapon, hand: 'right' }], 0);
    expect(r.calls.map((c) => c.name)).toEqual(['sniper', 'minigun', 'rocket', 'flamethrower']);
    r.calls.length = 0;
    d.handle([{ type: 'reloadStart', sec: 3, weapon: 'flamethrower' }], 1);
    d.handle([{ type: 'reloadEnd', weapon: 'flamethrower' }], 4);
    expect(r.calls.map((c) => c.name)).toEqual(['refuel']);
  });

  it('booms a rocket\u2019s burst deeper than an Explosive Bullet\u2019s, which is softer, and lights napalm with a whoosh', () => {
    const r = recorder();
    const d = new SoundDirector(r, 3);
    d.handle([{ type: 'blast', x: 0, z: 3, radius: 3, source: 'rocket', hits: 1 }], 0);
    const r2 = recorder();
    new SoundDirector(r2, 3).handle([{ type: 'blast', x: 0, z: 3, radius: 1.5, source: 'explosive', hits: 1 }], 0);
    const [rocket] = r.calls;
    const [explosive] = r2.calls;
    expect(rocket!.name).toBe('explosion');
    expect(explosive!.name).toBe('explosion');
    expect(explosive!.opts.pitch! / rocket!.opts.pitch!).toBeCloseTo(SOUND.explosiveBlastPitch / SOUND.rocketBlastPitch, 9);
    expect(explosive!.opts.volume!).toBeCloseTo(rocket!.opts.volume! * SOUND.explosiveBlastVolume, 9);
    d.handle([{ type: 'fireStarted', id: 1, x: 0, z: 3, radius: 2, sec: 4 }], 1);
    expect(r.calls.at(-1)!.name).toBe('ignite');
  });

  it('gives the left pistol of the dual pistols its own, slightly higher shot and reload (X7)', () => {
    // Two directors with the same seed draw the same random spread, so only the hand differs.
    const pitchOf = (ev: RunEvent) => {
      const r = recorder();
      new SoundDirector(r, 7).handle([ev], 0);
      expect(r.calls).toHaveLength(1);
      return r.calls[0]!;
    };
    const shot = (hand: 'right' | 'left'): RunEvent => ({ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1, weapon: 'pistol', hand });
    const right = pitchOf(shot('right'));
    const left = pitchOf(shot('left'));
    expect(left.name).toBe('pistol');
    expect(left.opts.pitch! / right.opts.pitch!).toBeCloseTo(SOUND.offhandPitch, 9);
    const out = pitchOf({ type: 'offhandReloadStart', sec: 1.4 });
    const ownOut = pitchOf({ type: 'reloadStart', sec: 1.4, weapon: 'pistol' });
    expect(out.name).toBe('reloadOut');
    expect(out.opts.pitch! / ownOut.opts.pitch!).toBeCloseTo(SOUND.offhandPitch, 9);
    const inn = pitchOf({ type: 'offhandReloadEnd' });
    const ownIn = pitchOf({ type: 'reloadEnd', weapon: 'pistol' });
    expect(inn.name).toBe('reloadIn');
    expect(inn.opts.pitch! / ownIn.opts.pitch!).toBeCloseTo(SOUND.offhandPitch, 9);
  });

  it('racks a pistol when the dual pistols are taken (X7)', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.handle([{ type: 'attachmentGained', id: 'dualPistols' }], 0);
    expect(r.calls.map((c) => c.name)).toEqual(['equip']);
  });

  it('rings the gun race’s bell a tone higher with every gun won', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    const steps = [2, 3, 7];
    for (const step of steps) d.handle([{ type: 'weaponChange', weapon: 'rifle' }, { type: 'raceGun', weapon: 'rifle', step, of: 7 }], step);
    const bells = r.calls.filter((c) => c.name === 'raceGun');
    expect(bells.map((c) => Math.round(Math.log2(c.opts.pitch!) * 12))).toEqual([0, 2, 10]);
  });

  it('pans sounds toward their side and fades far boss steps', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    d.setListener(0, 0);
    d.handle([{ type: 'bossStep', x: 4, z: 0 }], 0);
    d.handle([{ type: 'bossStep', x: -30, z: 0 }], 1);
    const [near, far] = r.calls;
    expect(near!.opts.pan!).toBeGreaterThan(0);
    expect(far!.opts.pan!).toBeLessThan(0);
    expect(far!.opts.volume!).toBeLessThan(near!.opts.volume!);
  });

  it('keeps the crowd moaning between event batches (ambient is not capped per batch)', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    const times: number[] = [];
    let t = 0;
    for (let i = 0; i < 1200; i++) {
      t += 1 / 30;
      const before = r.calls.length;
      d.ambient(SOUND.ambientCrowd, 1 / 30, t, 2, 0);
      if (r.calls.length > before) times.push(t);
    }
    // 0.65 tries a second behind a 1 s cooldown: about one moan every 2.5 s.
    expect(times.length).toBeGreaterThan(8);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(SOUND.moanCooldown - 1e-9);
  });

  it('thins out a hail of hits and deaths in one frame', () => {
    const r = recorder();
    const d = new SoundDirector(r);
    const hits: RunEvent[] = Array.from({ length: 30 }, (_, i) => ({ type: 'bulletHit', x: i, z: 0, dirX: 1, dirZ: 0, enemyId: i, killed: false, damage: 10, crit: false }));
    d.handle(hits, 0);
    expect(r.calls.filter((c) => c.name === 'hit').length).toBeLessThanOrEqual(SOUND.maxPerFrame);
  });
});
