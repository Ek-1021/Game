// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { CARD_RARITY, HEAL_FRACTION, PASSIVES, PISTOL_LEVELS, RIFLE, RIFLE_LEVELS } from '../../src/config/balance';
import { stringsFor } from '../../src/config/strings';
import type { UpgradeChoice } from '../../src/sim/upgrades';
import { cardModel, LevelUpView } from '../../src/ui/levelup';

const STR = stringsFor('en');

const pistol12: UpgradeChoice = { kind: 'upgrade', id: 'pistol', from: 1, to: 2 };
const hpNew: UpgradeChoice = { kind: 'upgrade', id: 'hp', from: 0, to: 1 };
const move34: UpgradeChoice = { kind: 'upgrade', id: 'move', from: 3, to: 4 };
const heal: UpgradeChoice = { kind: 'heal' };
const newRifle: UpgradeChoice = { kind: 'weapon', id: 'rifle', level: 4 };
const rifle45: UpgradeChoice = { kind: 'upgrade', id: 'rifle', from: 4, to: 5 };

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

  it('presents the rifle as a new weapon at the pistol level that sends the pistol to the belt', () => {
    const m = cardModel(newRifle);
    expect(m.icon).toBe('rifle');
    expect(m.name).toBe('M4A1 Carbine');
    expect(m.kind).toBe(STR.levelUp.newWeapon);
    expect(m.level).toBe(STR.levelUp.weaponLevel(4));
    expect(m.desc).toBe(STR.levelUp.joins(STR.upgrades.pistol.name, RIFLE.magazine));
    expect([m.from, m.to]).toEqual([4, 4]);
  });

  it('describes a rifle level with the rifle bonuses of the level it reaches', () => {
    const m = cardModel(rifle45);
    const lv = RIFLE_LEVELS[3]!;
    expect(m.icon).toBe('rifle');
    expect(m.kind).toBe(STR.upgrades.rifle.kind);
    expect(m.level).toBe(STR.levelUp.levelLabel(4, 5));
    expect(m.desc).toBe(STR.upgrades.rifle.desc(lv.damagePct, lv.attackSpeedPct));
  });

  it('writes the new weapon card in Turkish too', () => {
    const tr = stringsFor('tr');
    const m = cardModel(newRifle, tr);
    expect(m.kind).toBe('Yeni silah');
    expect(m.level).toBe('SV 4');
    expect(m.desc).toBe(tr.levelUp.joins('Glock 17', RIFLE.magazine));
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
  const make = (thumbnail?: (gun: 'pistol' | 'rifle') => string | null) =>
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

  it('shows the rifle picture on the new weapon card and marks the card as a weapon', () => {
    const asked: string[] = [];
    const v = make((gun) => {
      asked.push(gun);
      return `data:image/png;base64,${gun}`;
    });
    v.show([newRifle, hpNew, move34], () => undefined);
    const card = v.el.querySelector('button.card');
    expect(card?.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,rifle');
    expect(card?.classList.contains('card-weapon')).toBe(true);
    expect(card?.querySelectorAll('.pip.on').length).toBe(4);
    expect(card?.querySelectorAll('.pip.next').length).toBe(0);
    expect(asked).toEqual(['rifle']);
  });

  it('falls back to the pistol icon without a picture, and focuses the first card', () => {
    const v = make(() => null);
    v.show([pistol12, hpNew, move34], () => undefined);
    expect(v.el.querySelector('button.card img')).toBeNull();
    expect(v.el.querySelector('button.card svg.icon-pistol')).not.toBeNull();
    expect(document.activeElement).toBe(v.el.querySelector('button.card'));
  });

  it('labels each card with its rarity, in the language in use', () => {
    let lang: 'en' | 'tr' = 'en';
    const v = new LevelUpView(document.body, { armDelayMs: 0, text: () => stringsFor(lang) });
    v.show([newRifle, pistol12, hpNew], () => undefined);
    const cards = [...v.el.querySelectorAll<HTMLElement>('button.card')];
    expect(cards.map((c) => c.dataset.rarity)).toEqual(['legendary', 'common', CARD_RARITY.hp]);
    const label = () => cards.map((c) => c.querySelector('.card-rarity')?.textContent);
    expect(label()[0]).toBe('Legendary');
    lang = 'tr';
    v.relabel();
    const tr = [...v.el.querySelectorAll<HTMLElement>('button.card')].map((c) => c.querySelector('.card-rarity')?.textContent);
    expect(tr[0]).toBe('Efsanevi');
    expect(tr[1]).toBe('Sıradan');
  });

  it('adds the rifle\'s line about Abdullah to its cards only, in both languages', () => {
    const TR = stringsFor('tr');
    expect(STR.upgrades.rifle.flavor).toBe('Legendary Navy SEAL Marine Abdullah knew this gun inside out.');
    expect(TR.upgrades.rifle.flavor).toBe('Efsanevi Navy SEAL deniz piyadesi Abdullah bu silahı avucunun içi gibi bilirdi.');
    expect(cardModel(newRifle).flavor).toBe(STR.upgrades.rifle.flavor);
    expect(cardModel(rifle45).flavor).toBe(STR.upgrades.rifle.flavor);
    expect(cardModel(newRifle, TR).flavor).toBe(TR.upgrades.rifle.flavor);
    expect(cardModel(pistol12).flavor).toBe('');
    expect(cardModel(heal).flavor).toBe('');
    const v = make(() => null);
    v.show([newRifle, rifle45, pistol12], () => undefined);
    const lines = [...v.el.querySelectorAll('button.card')].map((c) => c.querySelector('.card-flavor')?.textContent ?? null);
    expect(lines).toEqual([STR.upgrades.rifle.flavor, STR.upgrades.rifle.flavor, null]);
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

