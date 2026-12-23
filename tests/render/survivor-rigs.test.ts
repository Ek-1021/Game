/**
 * The survivor's looks, built when first needed (beta 1.2): only the pistol's
 * rig as the game opens, every other look while the game is paused (the cards
 * dealt, what the soldier carries), never in the middle of a fight. Building them all
 * up front took about four seconds as the game opened once four guns were added.
 */
import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import type { App, FrameContext } from '../../src/app/app';
import { RUN } from '../../src/config/balance';
import { buildSurvivorRig } from '../../src/render/art/models/survivor';
import { GameView } from '../../src/render/game-view';
import { QUALITY } from '../../src/render/quality';
import type { RigDef } from '../../src/render/rig/rig';
import { SurvivorRigs } from '../../src/render/survivor-rigs';
import { initialLevels, noAttachments } from '../../src/sim/stats';
import { Run } from '../../src/sim/run';
import type { UpgradeChoice } from '../../src/sim/upgrades';

// A bake takes about a second: once per file.
const pistolRig = buildSurvivorRig('pistol');
const part = (rig: RigDef, name: string) => rig.parts.find((p) => p.name === name)!.geometry;

describe('SurvivorRigs', () => {
  it('builds nothing up front, the pistol\u2019s look from the rig it is given, and each look once', () => {
    const rigs = new SurvivorRigs(pistolRig);
    expect(rigs.built).toBe(0);
    const plain = rigs.get('pistol', null, false);
    expect(plain).toBe(pistolRig);
    expect(rigs.get('pistol', null, false)).toBe(plain);
    expect(rigs.built).toBe(1);
  });

  it('readies both ways round of the two guns carried, and nothing else', () => {
    const rigs = new SurvivorRigs(pistolRig);
    rigs.prepare({ levels: { ...initialLevels(), sniper: 1 }, attachments: noAttachments() });
    expect(rigs.built).toBe(2);
    expect(rigs.has('sniper', 'pistol', false)).toBe(true);
    expect(rigs.has('pistol', 'sniper', false)).toBe(true);
    const sniperOut = rigs.get('sniper', 'pistol', false);
    const pistolOut = rigs.get('pistol', 'sniper', false);
    // The sniper in the hands on its own rig; the pistol's look shares the pistol rig but the back, where the sniper hangs.
    expect(part(sniperOut, 'handR')).not.toBe(part(pistolRig, 'handR'));
    expect(part(pistolOut, 'handR')).toBe(part(pistolRig, 'handR'));
    expect(part(pistolOut, 'torso')).not.toBe(part(pistolRig, 'torso'));
    expect(part(pistolOut, 'head')).toBe(part(pistolRig, 'head'));
    expect(rigs.built).toBe(2);
  });

  it('readies the looks each card dealt would bring, before one is picked', () => {
    const rigs = new SurvivorRigs(pistolRig);
    const choices: UpgradeChoice[] = [
      { kind: 'weapon', id: 'rocket', level: 1 },
      { kind: 'attachment', id: 'dualPistols' },
      { kind: 'upgrade', id: 'damage', from: 0, to: 1 },
      { kind: 'heal' },
    ];
    rigs.prepareChoices({ levels: initialLevels(), attachments: noAttachments() }, choices);
    expect(rigs.has('rocket', 'pistol', false)).toBe(true);
    expect(rigs.has('pistol', 'rocket', false)).toBe(true);
    expect(rigs.has('pistol', null, true)).toBe(true);
    expect(rigs.has('pistol', null, false)).toBe(true);
    expect(rigs.built).toBe(4);
  });

  it('readies the M4A1 with its drum, in the hands and on the back, and a new gun in place of a gun thrown away', () => {
    const rigs = new SurvivorRigs(pistolRig);
    const levels = { ...initialLevels(), rifle: 3 };
    rigs.prepare({ levels, attachments: { ...noAttachments(), militaryDrum: true } });
    expect(rigs.has('rifle', 'pistol', false, true)).toBe(true);
    expect(rigs.has('pistol', 'rifle', false, true)).toBe(true);
    expect(part(rigs.get('rifle', 'pistol', false, true), 'handR')).not.toBe(part(rigs.get('rifle', 'pistol', false), 'handR'));
    // The shotgun dealt for the rifle's slot: the rifle goes, the shotgun comes with the pistol.
    rigs.prepareChoices({ levels, attachments: noAttachments() }, [{ kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' }]);
    expect(rigs.has('shotgun', 'pistol', false)).toBe(true);
    expect(rigs.has('pistol', 'shotgun', false)).toBe(true);
  });
});

describe('GameView and the survivor\u2019s looks', () => {
  const ctx = (run: Run) =>
    ({ run, alpha: 1, dt: RUN.fixedDt, time: 0, screen: 'playing', quality: QUALITY.high }) as unknown as FrameContext;

  it('builds only the pistol\u2019s look to open, the cards\u2019 looks on the level-up screen, and nothing on the frame after the pick', () => {
    const view = new GameView(new Scene(), QUALITY.high);
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    view.frame(ctx(run));
    expect(view.survivorLooksBuilt()).toBe(1);
    // A level-up dealing the dual pistols: their look is built while the cards are up.
    run.cheatLevel(1);
    run.choices = [{ kind: 'attachment', id: 'dualPistols' }];
    view.onScreen('levelup', { run } as unknown as App);
    expect(view.survivorLooksBuilt()).toBe(2);
    run.choose(0);
    view.frame(ctx(run));
    expect(view.survivorLooksBuilt()).toBe(2);
    expect(view.survivor.rig.parts.find((p) => p.name === 'handL')!.geometry).not.toBe(part(pistolRig, 'handL'));
  });
  // Both ways round of the two guns carried are readied together (SurvivorRigs.prepare above), and a switch of
  // guns changes neither the guns carried nor the attachments, so it draws a look built already.

});
