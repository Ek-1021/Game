// @vitest-environment happy-dom
/**
 * The swap question (beta 1.0, Z3): asked on the level-up cards before a new
 * gun throws away the gun in its slot. Eren: "bir onay tablosu çıksın.
 * Onaylıyor musunuz gibisinden. Evet ya da hayır gibi", with what is thrown
 * away and a short comparison of the two guns.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stringsFor } from '../../src/config/strings';
import { FLAMETHROWER, PLAYER, RIFLE, ROCKET, SHOTGUN } from '../../src/config/balance';
import { swapPreview } from '../../src/sim/upgrades';
import { computeStats, initialLevels } from '../../src/sim/stats';
import type { UpgradeChoice } from '../../src/sim/upgrades';
import { LevelUpView } from '../../src/ui/levelup';
import { swapContent, swapRows, type SwapStats } from '../../src/ui/swap-confirm';

const EN = stringsFor('en');
const TR = stringsFor('tr');

/** The rifle at level 4 in the hands, the shotgun offered for its slot. */
function rifleForShotgun(): SwapStats {
  const levels = { ...initialLevels(), rifle: 4 };
  return swapPreview(levels, 'shotgun', 'rifle');
}

describe('the swap comparison', () => {
  it('compares the gun thrown away with the one taken, row by row, with the way each value goes', () => {
    const rows = swapRows(rifleForShotgun(), EN);
    expect(rows.map((r) => r.key)).toEqual([
      'damagePerShot',
      'pellets',
      'fireRate',
      'magazine',
      'range',
      'turnSpeed',
      'moveSpeed',
    ]);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    // Nine pellets a shot hit harder than one rifle round; the shotgun fires slower, holds fewer, reaches less,
    // turns faster and, being lighter, lets the soldier move faster (B6).
    expect(by.damagePerShot!.trend).toBe('up');
    expect(by.pellets!.trend).toBe('up');
    expect(by.fireRate!.trend).toBe('down');
    expect(by.magazine!.trend).toBe('down');
    expect(by.range!.trend).toBe('down');
    expect(by.turnSpeed!.trend).toBe('up');
    expect(by.moveSpeed!.trend).toBe('up');
    expect(by.moveSpeed!.take).toBe(EN.stats.values.moveSpeed(PLAYER.moveSpeed * (1 + SHOTGUN.carryMovePct)));
    expect(by.moveSpeed!.drop).toBe(EN.stats.values.moveSpeed(PLAYER.moveSpeed * (1 + RIFLE.carryMovePct)));
  });

  it('shows the gun thrown away at its own level and the new gun at level 1', () => {
    const s = rifleForShotgun();
    const rifle4 = computeStats({ ...initialLevels(), rifle: 4 }, undefined, 'rifle');
    const shotgun1 = computeStats({ ...initialLevels(), rifle: 0, shotgun: 1 }, undefined, 'shotgun');
    expect(s.drop.damage).toBeCloseTo(rifle4.damage, 9);
    expect(s.take.damage).toBeCloseTo(shotgun1.damage, 9);
    expect(s.take.pellets).toBe(shotgun1.pellets);
  });

  it('counts the rocket launcher\u2019s load in rockets, in both languages, still against the rounds it replaces (B3)', () => {
    const s = swapPreview({ ...initialLevels(), rifle: 3 }, 'rocket', 'rifle');
    const ammo = swapRows(s, EN).find((r) => r.key === 'magazine')!;
    expect(ammo.label).toBe(EN.stats.names.magazine);
    expect(ammo.drop).toBe('30 rounds');
    expect(ammo.take).toBe('1 rocket');
    expect(ammo.trend).toBe('down');
    expect(swapRows(s, TR).find((r) => r.key === 'magazine')!.take).toBe('1 roket');
    expect(ROCKET.magazine).toBe(1);
  });

  it('compares a magazine with a fuel tank each in its own unit, marking neither better (B4)', () => {
    const s = swapPreview({ ...initialLevels(), rifle: 3 }, 'flamethrower', 'rifle');
    const rows = swapRows(s, EN);
    const ammo = rows.find((r) => r.key === 'magazine')!;
    expect(ammo.label).toBe(EN.levelUp.magazineOrTank);
    expect(ammo.drop).toBe(EN.stats.values.magazine(RIFLE.magazine));
    expect(ammo.take).toBe(EN.stats.values.tank(FLAMETHROWER.magazine * FLAMETHROWER.fuelPerShot));
    expect(ammo.trend).toBe('same');
    // The flamethrower's puffs are one burst: no pellet row, and a shot's damage is the burst's.
    expect(rows.map((r) => r.key)).not.toContain('pellets');
    expect(rows.find((r) => r.key === 'damagePerShot')!.take).toBe(EN.stats.values.damage(FLAMETHROWER.damage));
  });

  it("shows the rocket launcher's burst, a dash for the gun that has none (B3)", () => {
    const s = swapPreview({ ...initialLevels(), rifle: 3 }, 'rocket', 'rifle');
    const blast = swapRows(s, EN).find((r) => r.key === 'blastRadius')!;
    expect(blast.drop).toBe(EN.levelUp.swapNone);
    expect(blast.take).toBe(EN.stats.values.blastRadius(ROCKET.blast.radius));
    expect(blast.trend).toBe('up');
  });

  it('leaves out the pellet row when neither gun fires pellets', () => {
    const levels = { ...initialLevels(), pistol: 3 };
    const s = swapPreview(levels, 'rifle', 'pistol');
    expect(swapRows(s, EN).map((r) => r.key)).not.toContain('pellets');
  });

  for (const [lang, t] of [
    ['en', EN],
    ['tr', TR],
  ] as const) {
    it(`(${lang}) builds the question: title, the two guns, the table, what is kept, No and Yes`, () => {
      const answers: string[] = [];
      const box = document.createElement('div');
      box.append(...swapContent(t, 'shotgun', 'rifle', rifleForShotgun(), () => answers.push('yes'), () => answers.push('no')));
      expect(box.querySelector('h3')?.textContent).toBe(t.levelUp.swapTitle);
      expect(box.querySelector('.swap-question')?.textContent).toBe(t.levelUp.swapQuestion(t.upgrades.shotgun.name, t.upgrades.rifle.name));
      expect(box.querySelector('.swap-note')?.textContent).toBe(t.levelUp.swapNote(t.upgrades.rifle.name));
      expect(box.querySelectorAll('.swap-table tbody tr').length).toBe(7);
      expect(box.querySelector('[data-row="moveSpeed"]')?.getAttribute('data-trend')).toBe('up');
      expect(box.querySelector('[data-row="damagePerShot"]')?.getAttribute('data-trend')).toBe('up');
      box.querySelector<HTMLButtonElement>('[data-key="swap:no"]')!.click();
      box.querySelector<HTMLButtonElement>('[data-key="swap:yes"]')!.click();
      expect(answers).toEqual(['no', 'yes']);
      expect(box.querySelector('[data-key="swap:yes"]')?.textContent).toBe(t.levelUp.swapYes);
    });
  }

  it('still asks when no values are given, without the table', () => {
    const box = document.createElement('div');
    box.append(...swapContent(EN, 'shotgun', 'rifle', null, () => undefined, () => undefined));
    expect(box.querySelector('.swap-table')).toBeNull();
    expect(box.querySelector('[data-key="swap:yes"]')).not.toBeNull();
  });
});

describe('the swap question on the level-up cards', () => {
  let parent: HTMLElement;
  let clock: number;
  const shotgunForRifle: UpgradeChoice = { kind: 'weapon', id: 'shotgun', level: 1, replaces: 'rifle' };
  const plainCard: UpgradeChoice = { kind: 'upgrade', id: 'damage', from: 0, to: 1 };
  const built: LevelUpView[] = [];
  const make = () => {
    const v = new LevelUpView(parent, { now: () => clock, armDelayMs: 300, swapStats: (take, drop) => (take === 'shotgun' && drop === 'rifle' ? rifleForShotgun() : null) });
    built.push(v);
    return v;
  };
  afterEach(() => {
    for (const v of built.splice(0)) v.dispose();
  });

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    clock = 1000;
  });

  it('marks the card with the gun it would replace', () => {
    const v = make();
    v.show([shotgunForRifle, plainCard], () => undefined);
    expect(v.el.querySelector('button.card .card-replaces')?.textContent).toBe(EN.levelUp.replaces(EN.upgrades.rifle.name));
  });

  it('asks before the pick goes through, and Yes picks the card', () => {
    const v = make();
    const picks: number[] = [];
    v.show([shotgunForRifle, plainCard], (i) => picks.push(i));
    clock += 400;
    v.el.querySelectorAll<HTMLButtonElement>('button.card')[0]!.click();
    expect(picks).toEqual([]);
    expect(v.asking).toBe(true);
    const box = v.el.querySelector<HTMLElement>('.swap-confirm')!;
    expect(box.hidden).toBe(false);
    expect(box.getAttribute('role')).toBe('alertdialog');
    expect(document.activeElement?.getAttribute('data-key')).toBe('swap:no');
    box.querySelector<HTMLButtonElement>('[data-key="swap:yes"]')!.click();
    expect(picks).toEqual([0]);
    expect(v.asking).toBe(false);
    expect(box.hidden).toBe(true);
  });

  it('No takes the question down and leaves the cards to pick from, the other card included', () => {
    const v = make();
    const picks: number[] = [];
    v.show([shotgunForRifle, plainCard], (i) => picks.push(i));
    clock += 400;
    v.el.querySelectorAll<HTMLButtonElement>('button.card')[0]!.click();
    v.el.querySelector<HTMLButtonElement>('[data-key="swap:no"]')!.click();
    expect(v.asking).toBe(false);
    expect(picks).toEqual([]);
    v.el.querySelectorAll<HTMLButtonElement>('button.card')[1]!.click();
    expect(picks).toEqual([1]);
  });

  it('while asking, the cards and their number keys do nothing, and Escape says no', () => {
    const v = make();
    const picks: number[] = [];
    v.show([shotgunForRifle, plainCard], (i) => picks.push(i));
    clock += 400;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' }));
    expect(v.asking).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' }));
    v.el.querySelectorAll<HTMLButtonElement>('button.card')[1]!.click();
    expect(picks).toEqual([]);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(v.asking).toBe(false);
    expect(picks).toEqual([]);
  });

  it('a card that fills an empty slot is picked at once, with no question', () => {
    const v = make();
    const picks: number[] = [];
    v.show([{ kind: 'weapon', id: 'shotgun', level: 1 }, plainCard], (i) => picks.push(i));
    clock += 400;
    v.el.querySelectorAll<HTMLButtonElement>('button.card')[0]!.click();
    expect(picks).toEqual([0]);
    expect(v.asking).toBe(false);
  });
});
