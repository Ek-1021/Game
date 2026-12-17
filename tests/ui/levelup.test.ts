// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { HEAL_FRACTION, PASSIVES, PISTOL_LEVELS } from '../../src/config/balance';
import { stringsFor } from '../../src/config/strings';
import type { UpgradeChoice } from '../../src/sim/upgrades';
import { cardModel, LevelUpView } from '../../src/ui/levelup';

const STR = stringsFor('en');

const pistol12: UpgradeChoice = { kind: 'upgrade', id: 'pistol', from: 1, to: 2 };
const hpNew: UpgradeChoice = { kind: 'upgrade', id: 'hp', from: 0, to: 1 };
const move34: UpgradeChoice = { kind: 'upgrade', id: 'move', from: 3, to: 4 };
const heal: UpgradeChoice = { kind: 'heal' };

describe('cardModel', () => {
  it('describes a weapon level with the bonuses of the level it reaches', () => {
    const m = cardModel(pistol12);
    const lv = PISTOL_LEVELS[0]!;
    expect(m.name).toBe(STR.upgrades.pistol.name);
    expect(m.kind).toBe(STR.upgrades.pistol.kind);
    expect(m.level).toBe(STR.levelUp.levelLabel(1, 2));
    expect(m.desc).toBe(STR.upgrades.pistol.desc(lv.damagePct, lv.attackSpeedPct));
    expect(m.icon).toBe('pistol');
  });

  it('marks a passive the survivor does not have yet as new', () => {
    const m = cardModel(hpNew);
    expect(m.level).toBe(STR.levelUp.fresh);
    expect(m.desc).toBe(STR.upgrades.hp.desc(PASSIVES.hpPerLevel[0]!));
  });

  it('describes first aid with its heal share and no level', () => {
    const m = cardModel(heal);
    expect(m.name).toBe(STR.heal.name);
    expect(m.desc).toBe(STR.heal.desc(HEAL_FRACTION));
    expect(m.icon).toBe('heal');
    expect(m.to).toBe(0);
  });
});

describe('LevelUpView', () => {
  let parent: HTMLElement;
  let clock: number;
  const make = (thumbnail?: () => string | null) =>
    new LevelUpView(parent, { now: () => clock, armDelayMs: 300, ...(thumbnail ? { thumbnail } : {}) });

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    clock = 1000;
  });

  it('shows three cards under the title, with key hints 1 to 3', () => {
    const v = make();
    v.show([pistol12, hpNew, move34], () => undefined);
    expect(v.el.hidden).toBe(false);
    expect(v.el.textContent).toContain(STR.levelUp.title);
    const cards = v.el.querySelectorAll('button.card');
    expect(cards.length).toBe(3);
    expect([...cards].map((c) => c.querySelector('.card-key')?.textContent)).toEqual(['1', '2', '3']);
    expect(cards[2]!.textContent).toContain(STR.upgrades.move.name);
  });

  it('ignores taps in the first moment, then takes exactly one pick', () => {
    const v = make();
    const picks: number[] = [];
    v.show([pistol12, hpNew, move34], (i) => picks.push(i));
    const cards = v.el.querySelectorAll<HTMLButtonElement>('button.card');
    cards[1]!.click();
    expect(picks).toEqual([]);
    clock += 301;
    cards[1]!.click();
    cards[2]!.click();
    expect(picks).toEqual([1]);
  });

  it('picks with the number keys while shown, and not after hiding', () => {
    const v = make();
    const picks: number[] = [];
    v.show([pistol12, hpNew, move34], (i) => picks.push(i));
    clock += 400;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3' }));
    expect(picks).toEqual([2]);
    v.show([pistol12, hpNew, heal], (i) => picks.push(i));
    clock += 400;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Numpad1' }));
    expect(picks).toEqual([2, 0]);
    v.show([pistol12, hpNew, heal], (i) => picks.push(i));
    v.hide();
    clock += 400;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' }));
    expect(picks).toEqual([2, 0]);
    expect(v.el.hidden).toBe(true);
  });

  it('ignores a number key with no card under it', () => {
    const v = make();
    const picks: number[] = [];
    // late in a run only two choices may be left
    v.show([pistol12, heal], (i) => picks.push(i));
    clock += 400;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit3' }));
    expect(picks).toEqual([]);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' }));
    expect(picks).toEqual([1]);
  });

  it('draws the level ladder: owned levels filled, the new one lit', () => {
    const v = make();
    v.show([move34, heal, hpNew], () => undefined);
    const [moveCard, healCard] = v.el.querySelectorAll('button.card');
    expect(moveCard!.querySelectorAll('.pip').length).toBe(10);
    expect(moveCard!.querySelectorAll('.pip.on').length).toBe(3);
    expect(moveCard!.querySelectorAll('.pip.next').length).toBe(1);
    expect(healCard!.querySelectorAll('.pip').length).toBe(0);
  });

  it('shows the 3D picture of the gun on the pistol card when one is available', () => {
    const v = make(() => 'data:image/png;base64,AAAA');
    v.show([pistol12, hpNew, move34], () => undefined);
    const img = v.el.querySelector('button.card img');
    expect(img?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(v.el.querySelectorAll('button.card svg.icon').length).toBe(2);
  });

  it('falls back to the pistol icon without a picture, and focuses the first card', () => {
    const v = make(() => null);
    v.show([pistol12, hpNew, move34], () => undefined);
    expect(v.el.querySelector('button.card img')).toBeNull();
    expect(v.el.querySelector('button.card svg.icon-pistol')).not.toBeNull();
    expect(document.activeElement).toBe(v.el.querySelector('button.card'));
  });

  it('writes the cards in the language it is given', () => {
    const TR = stringsFor('tr');
    const m = cardModel({ kind: 'upgrade', id: 'damage', from: 1, to: 2 }, TR);
    expect(m.name).toBe(TR.upgrades.damage.name);
    expect(m.level).toBe(TR.levelUp.levelLabel(1, 2));
    expect(m.desc).toBe(TR.upgrades.damage.desc(PASSIVES.damagePct));
    expect(cardModel({ kind: 'heal' }, TR).name).toBe(TR.heal.name);
  });
});

