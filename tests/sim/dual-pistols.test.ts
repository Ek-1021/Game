/**
 * The dual pistols (X7): a legendary attachment for the pistol, taken once,
 * with no levels. A second Glock in the left hand with its own magazine,
 * reload and target: in auto aim the right gun takes the nearest zombie and
 * the left the next nearest, both the one when only one is in view.
 */
import { describe, expect, it } from 'vitest';
import { ATTACHMENTS, DUAL_PISTOLS, PISTOL, RUN, WEAPONS } from '../../src/config/balance';
import { dualPistolsInHands } from '../../src/sim/attachments';
import type { RunEvent } from '../../src/sim/events';
import type { InputState } from '../../src/sim/input';
import { Run } from '../../src/sim/run';
import { availableAttachments, cardRarity, rollChoices } from '../../src/sim/upgrades';
import { Rng } from '../../src/core/rng';
import { initialLevels } from '../../src/sim/stats';
import { chunksWith } from './prop-scene';

const DT = RUN.fixedDt;
const FIRE: InputState = { move: { x: 0, z: 0 }, aim: { x: 0, z: 1 }, fire: true };
const IDLE: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false } as unknown as InputState;

function openRun(aimMode: 'auto' | 'manual' = 'manual'): Run {
  return new Run({ seed: 1, aimMode, spawning: false, chunks: chunksWith([]) });
}
function dualRun(aimMode: 'auto' | 'manual' = 'manual'): Run {
  const run = openRun(aimMode);
  run.applyUpgrade({ kind: 'attachment', id: 'dualPistols' });
  run.drainEvents();
  return run;
}
function play(run: Run, seconds: number, input: InputState): RunEvent[] {
  const events: RunEvent[] = [];
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    run.step(DT, input);
    events.push(...run.drainEvents());
  }
  return events;
}
type Shot = Extract<RunEvent, { type: 'shot' }>;
const shots = (events: RunEvent[], hand: 'right' | 'left') =>
  events.filter((e): e is Shot => e.type === 'shot' && e.hand === hand);

describe('the dual pistols: the card', () => {
  it('is a legendary attachment for the pistol, dealt from survivor level 5', () => {
    expect(ATTACHMENTS.dualPistols).toEqual({ gun: 'pistol', rarity: 'legendary', minPlayerLevel: 5 });
    expect(cardRarity({ kind: 'attachment', id: 'dualPistols' })).toBe('legendary');
  });

  it('is dealt from level 5, with the pistol in the hands or put away (Y1), and only until it is taken', () => {
    const pistol = initialLevels();
    const both = { ...initialLevels(), rifle: 1 };
    const none = { dualPistols: false, militaryDrum: false, speedloader: false, revive: false, explosiveBullets: false, napalm: false };
    // Revive (A5) fits no gun, so it is dealt beside it from the same level.
    expect(availableAttachments(pistol, 5, none)).toEqual(['dualPistols', 'revive']);
    expect(availableAttachments(pistol, 4, none)).toEqual([]);
    // The rifle in the hands, the pistol on the belt: still dealt (beside the rifle's drum, Z4).
    expect(availableAttachments(both, 9, { ...none, militaryDrum: true })).toContain('dualPistols');
    expect(availableAttachments(pistol, 9, { ...none, dualPistols: true })).not.toContain('dualPistols');
  });

  it('turns up in the draw once it can be dealt, and never once taken', () => {
    const deal = (playerLevel: number, taken: boolean) => {
      const rng = new Rng(3);
      let seen = 0;
      for (let i = 0; i < 400; i++) {
        const attachments = { dualPistols: taken, militaryDrum: false, speedloader: false, revive: false, explosiveBullets: false, napalm: false };
        const cards = rollChoices(initialLevels(), rng, { playerLevel, attachments });
        if (cards.some((c) => c.kind === 'attachment' && c.id === 'dualPistols')) seen++;
      }
      return seen;
    };
    expect(deal(4, false)).toBe(0);
    expect(deal(5, false)).toBeGreaterThan(0);
    expect(deal(9, true)).toBe(0);
  });
});

describe('the dual pistols: taking them', () => {
  it('puts a loaded second pistol in the left hand, once', () => {
    const run = openRun();
    expect(dualPistolsInHands(run.player)).toBe(false);
    run.applyUpgrade({ kind: 'attachment', id: 'dualPistols' });
    expect(run.drainEvents()).toContainEqual({ type: 'attachmentGained', id: 'dualPistols' });
    expect(dualPistolsInHands(run.player)).toBe(true);
    expect(run.player.offhand.ammo).toBe(WEAPONS.pistol.magazine);
    expect(run.player.offhand.reloadLeft).toBe(0);
    // Taken again (it cannot be dealt again, but nothing breaks): no second event.
    run.applyUpgrade({ kind: 'attachment', id: 'dualPistols' });
    expect(run.drainEvents().filter((e) => e.type === 'attachmentGained')).toHaveLength(0);
  });

  it('changes no upgrade level: an attachment has none', () => {
    const run = openRun();
    const before = { ...run.player.levels };
    run.applyUpgrade({ kind: 'attachment', id: 'dualPistols' });
    expect(run.player.levels).toEqual(before);
  });
});

describe('the dual pistols: firing', () => {
  it('fires both pistols, one from each side of the aim line, the left half a shot behind', () => {
    const run = dualRun();
    const p = run.player;
    const events = play(run, 1, FIRE);
    const right = shots(events, 'right');
    const left = shots(events, 'left');
    // About fireRate shots a second each.
    expect(right.length).toBeGreaterThanOrEqual(Math.floor(PISTOL.fireRate));
    expect(Math.abs(left.length - right.length)).toBeLessThanOrEqual(1);
    // Aim north (+Z): the right is −X, the left +X.
    expect(right[0]!.x).toBeCloseTo(p.x - DUAL_PISTOLS.muzzleSide, 1);
    expect(left[0]!.x).toBeCloseTo(p.x + DUAL_PISTOLS.muzzleSide, 1);
    // The two never fire in the same step at the start: they take turns.
    const firstRight = events.findIndex((e) => e.type === 'shot' && e.hand === 'right');
    const firstLeft = events.findIndex((e) => e.type === 'shot' && e.hand === 'left');
    expect(firstLeft).toBeGreaterThan(firstRight);
  });

  it('fires only the right pistol without the attachment', () => {
    const run = openRun();
    const events = play(run, 1, FIRE);
    expect(shots(events, 'right').length).toBeGreaterThan(0);
    expect(shots(events, 'left')).toHaveLength(0);
  });

  it('keeps a magazine in each pistol and reloads each on its own', () => {
    const run = dualRun();
    const p = run.player;
    p.ammo = 1;
    p.offhand.ammo = 10;
    const events = play(run, 1, FIRE);
    expect(events.filter((e) => e.type === 'reloadStart')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'offhandReloadStart')).toHaveLength(0);
    // While the right one reloads, the left one goes on firing.
    expect(p.reloadLeft).toBeGreaterThan(0);
    expect(p.offhand.reloadLeft).toBe(0);
    expect(p.offhand.ammo).toBeLessThan(10);
    const after = shots(events, 'left').length;
    expect(after).toBeGreaterThan(1);

    p.offhand.ammo = 1;
    // Its last round goes at its next turn (one shot interval at most), then the reload.
    const more = play(run, 1 / PISTOL.fireRate + PISTOL.reloadSec + 0.1, FIRE);
    expect(more.filter((e) => e.type === 'offhandReloadStart')).toEqual([{ type: 'offhandReloadStart', sec: PISTOL.reloadSec }]);
    expect(more.filter((e) => e.type === 'reloadEnd')).toHaveLength(1);
    expect(more.filter((e) => e.type === 'offhandReloadEnd')).toHaveLength(1);
  });

  it('keeps the left pistol’s rounds while the rifle is out, and starts a reload cut short again', () => {
    const run = dualRun();
    const p = run.player;
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    expect(dualPistolsInHands(p)).toBe(false);
    p.offhand.ammo = 7;
    const events = play(run, 1, FIRE);
    expect(shots(events, 'left')).toHaveLength(0);
    expect(p.offhand.ammo).toBe(7);
    // An empty left pistol put away comes back reloading from the start.
    p.offhand.ammo = 0;
    p.offhand.reloadLeft = 0.1;
    run.switchWeapon('pistol');
    expect(p.offhand.reloadLeft).toBe(PISTOL.reloadSec);
    run.switchWeapon('rifle');
    p.offhand.ammo = 9;
    run.switchWeapon('pistol');
    expect(p.offhand.reloadLeft).toBe(0);
    expect(p.offhand.ammo).toBe(9);
  });

  it('never runs dry with the endless-magazine cheat', () => {
    const run = dualRun();
    run.setInfiniteAmmo(true);
    const events = play(run, 4, FIRE);
    expect(events.some((e) => e.type === 'offhandReloadStart' || e.type === 'reloadStart')).toBe(false);
    expect(run.player.offhand.ammo).toBe(WEAPONS.pistol.magazine);
  });
});

describe('the dual pistols: auto aim', () => {
  function withZombies(spots: [number, number][]) {
    const run = dualRun('auto');
    const p = run.player;
    const zs = spots.map(([dx, dz]) => run.spawnEnemy('walker', p.x + dx, p.z + dz));
    return { run, p, zs };
  }
  const heading = (s: Shot) => Math.atan2(s.dirX, s.dirZ);

  it('shoots the nearest zombie with the right pistol and the next nearest with the left', () => {
    const { run, p } = withZombies([
      [6, 0],
      [-9, 0],
    ]);
    const events = play(run, 0.5, IDLE);
    const right = shots(events, 'right');
    const left = shots(events, 'left');
    expect(right.length).toBeGreaterThan(0);
    expect(left.length).toBeGreaterThan(0);
    // The nearest stands east (+X), the other west.
    expect(right.every((s) => s.dirX > 0.9)).toBe(true);
    expect(left.every((s) => s.dirX < -0.9)).toBe(true);
    expect(p.offhand.aiming).toBe(true);
    expect(p.offhand.aimX).toBeLessThan(-0.9);
  });

  it('turns the body halfway between the two targets', () => {
    const { run, p } = withZombies([
      [6, 6],
      [-6, 6.5],
    ]);
    // The pistols turn from the start's facing (south) onto their targets first (Z2).
    play(run, 0.5, IDLE);
    // One north-east, one north-west: the chest faces north.
    expect(Math.abs(p.facing)).toBeLessThan(0.15);
  });

  it('shoots both pistols at the one zombie in view', () => {
    const { run } = withZombies([[0, 7]]);
    const events = play(run, 0.5, IDLE);
    const right = shots(events, 'right');
    const left = shots(events, 'left');
    expect(left.length).toBeGreaterThan(0);
    for (const s of [...right, ...left]) expect(Math.abs(heading(s))).toBeLessThan(0.1);
  });
});

describe('the dual pistols: taken back by the level cheat', () => {
  it('goes when the level that gave its card is taken back', () => {
    const run = openRun();
    run.debugGrantXp(5_000);
    while (run.state === 'levelup' && run.choices.length > 0) {
      const i = run.choices.findIndex((c) => c.kind !== 'attachment');
      run.choose(i < 0 ? 0 : i);
    }
    // Deal the dual pistols as the next card picked.
    run.cheatLevel(1);
    play(run, DT, IDLE);
    expect(run.state).toBe('levelup');
    run.choices = [{ kind: 'attachment', id: 'dualPistols' }];
    run.choose(0);
    expect(run.player.attachments.dualPistols).toBe(true);
    expect(run.cheatLevel(-1)).toBe(true);
    expect(run.player.attachments.dualPistols).toBe(false);
    run.switchWeapon('pistol');
    const events = play(run, 1, FIRE);
    expect(shots(events, 'left')).toHaveLength(0);
  });
});
