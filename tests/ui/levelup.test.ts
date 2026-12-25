// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CARD_RARITY,
  FLAMETHROWER,
  HEAL_FRACTION,
  MINIGUN,
  PASSIVES,
  PISTOL_LEVELS,
  RIFLE,
  RIFLE_LEVELS,
  ROCKET,
  SNIPER,
} from '../../src/config/balance';
import type { WeaponId } from '../../src/config/balance';
import { stringsFor } from '../../src/config/strings';
import type { UpgradeChoice } from '../../src/sim/upgrades';
import { attachmentDesc, cardModel, LevelUpView } from '../../src/ui/levelup';

const STR = stringsFor('en');

const pistol12: UpgradeChoice = { kind: 'upgrade', id: 'pistol', from: 1, to: 2 };
const hpNew: UpgradeChoice = { kind: 'upgrade', id: 'hp', from: 0, to: 1 };
const move34: UpgradeChoice = { kind: 'upgrade', id: 'move', from: 3, to: 4 };
const heal: UpgradeChoice = { kind: 'heal' };
const newRifle: UpgradeChoice = { kind: 'weapon', id: 'rifle', level: 1 };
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

  it('describes Piercing as an epic passive with the zombies a round passes through at the level it reaches (X3)', () => {
    const first = cardModel({ kind: 'upgrade', id: 'piercing', from: 0, to: 1 });
    expect(first.name).toBe(STR.upgrades.piercing.name);
    expect(first.kind).toBe(STR.upgrades.piercing.kind);
    expect(first.level).toBe(STR.levelUp.fresh);
    expect(first.rarity).toBe('epic');
    expect(first.icon).toBe('piercing');
    expect(first.desc).toBe(STR.upgrades.piercing.desc(PASSIVES.piercePerLevel));
    // Beta 1.1 (A1): the shotgun's pellets pierce too. Beta 1.2 (Eren): the sniper adds its own,
    // and the rocket launcher and the flamethrower strike an area, so the card does not reach them.
    expect(first.desc).toBe(
      'Rounds pass through 1 zombie, shotgun pellets too; the sniper adds its own. Not the pistol, the rocket launcher or the flamethrower.',
    );
    expect(cardModel({ kind: 'upgrade', id: 'piercing', from: 3, to: 4 }).desc).toBe(
      'Rounds pass through 4 zombies, shotgun pellets too; the sniper adds its own. Not the pistol, the rocket launcher or the flamethrower.',
    );
    expect(cardModel({ kind: 'upgrade', id: 'piercing', from: 1, to: 2 }, stringsFor('tr')).desc).toBe(
      'Mermiler 2 zombinin içinden geçer, pompalı saçmaları da; nişancı tüfeği kendi delmesini ekler. Tabancada, roketatarda ve alev makinesinde işlemez.',
    );
  });

  it('describes the passives of 0.9v with their own icons and rarities (Y2)', () => {
    const pickup = cardModel({ kind: 'upgrade', id: 'pickup', from: 0, to: 1 });
    expect(pickup).toMatchObject({ name: 'Pickup Range', icon: 'pickup', rarity: 'common', level: STR.levelUp.fresh });
    expect(pickup.desc).toBe('XP orbs are pulled in from 12% farther.');
    const xp = cardModel({ kind: 'upgrade', id: 'xpGain', from: 2, to: 3 });
    expect(xp).toMatchObject({ name: 'XP Gain', icon: 'xpGain', rarity: 'uncommon', level: STR.levelUp.levelLabel(2, 3) });
    expect(xp.desc).toBe('XP orbs give 6% more XP.');
    // Regeneration's card names the rate of the level it reaches.
    const regen = cardModel({ kind: 'upgrade', id: 'regen', from: 9, to: 10 });
    expect(regen).toMatchObject({ name: 'Regeneration', icon: 'regen', rarity: 'rare' });
    expect(regen.desc).toBe('Heals 2 health a second. Stops for 3 s after a hit.');
    const tr = stringsFor('tr');
    expect(cardModel({ kind: 'upgrade', id: 'pickup', from: 0, to: 1 }, tr).desc).toBe('XP küreleri %12 daha uzaktan çekilir.');
    expect(cardModel({ kind: 'upgrade', id: 'xpGain', from: 0, to: 1 }, tr).desc).toBe('XP küreleri %6 daha çok XP verir.');
    expect(cardModel({ kind: 'upgrade', id: 'regen', from: 0, to: 1 }, tr).desc).toBe('Saniyede 0,1 can yeniler. Hasar alınca 3 sn durur.');
  });

  it('marks a passive the survivor does not have yet as new', () => {
    const m = cardModel(hpNew);
    expect(m.level).toBe(STR.levelUp.fresh);
    expect(m.desc).toBe(STR.upgrades.hp.desc(PASSIVES.hpPerLevel[0]!));
  });

  it('presents the rifle as a new weapon at level 1 with its own values in short lines, no long text and no comparison (W1)', () => {
    const m = cardModel(newRifle);
    expect(m.icon).toBe('rifle');
    expect(m.name).toBe('Assault Rifle');
    expect(m.kind).toBe(STR.levelUp.newWeapon);
    expect(m.level).toBe(STR.levelUp.weaponLevel(1));
    expect(m.desc).toBe('');
    expect(m.specs).toEqual([
      { key: 'damage', label: 'Damage', value: STR.stats.values.damage(RIFLE.damage) },
      { key: 'fireRate', label: 'Fire rate', value: STR.stats.values.fireRate(RIFLE.fireRate) },
      { key: 'magazine', label: 'Magazine', value: STR.stats.values.magazine(RIFLE.magazine) },
    ]);
    expect([m.from, m.to]).toEqual([1, 1]);
  });

  it('says where the gun is on an upgrade card for the gun put away, and nothing for the gun in the hands (Y1)', () => {
    expect(cardModel(pistol12, STR, 'rifle').stowed).toBe('belt');
    expect(cardModel(rifle45, STR, 'pistol').stowed).toBe('back');
    expect(cardModel(pistol12, STR, 'pistol').stowed).toBeNull();
    expect(cardModel(pistol12).stowed).toBeNull();
    expect(cardModel(hpNew, STR, 'rifle').stowed).toBeNull();
  });

  it('gives no other card value lines', () => {
    expect(cardModel(hpNew).specs).toEqual([]);
    expect(cardModel(rifle45).specs).toEqual([]);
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
    expect(m.level).toBe('SV 1');
    expect(m.desc).toBe('');
    expect(m.specs.map((s) => `${s.label}: ${s.value}`)).toEqual([
      `Hasar: ${tr.stats.values.damage(RIFLE.damage)}`,
      `Atış hızı: ${tr.stats.values.fireRate(RIFLE.fireRate)}`,
      `Şarjör: ${tr.stats.values.magazine(RIFLE.magazine)}`,
    ]);
  });

  it('writes the new guns of beta 1.2 their own values: a burst for the rocket, litres for the flamethrower', () => {
    const spec = (id: 'sniper' | 'minigun' | 'rocket' | 'flamethrower', t = STR) =>
      cardModel({ kind: 'weapon', id, level: 1 }, t).specs.map((s) => `${s.label}: ${s.value}`);
    const V = STR.stats.values;
    expect(spec('sniper')).toEqual([
      `Damage: ${V.damage(SNIPER.damage)}`,
      `Fire rate: ${V.fireRate(SNIPER.fireRate)}`,
      `Magazine: ${V.magazine(SNIPER.magazine)}`,
    ]);
    expect(spec('rocket')).toEqual([
      `Damage: ${V.damage(ROCKET.damage)}`,
      `Blast radius: ${V.blastRadius(ROCKET.blast.radius)}`,
      `Fire rate: ${V.fireRate(ROCKET.fireRate)}`,
      `Magazine: ${STR.stats.rockets(ROCKET.magazine)}`,
    ]);
    // The flamethrower's puffs are one burst, not pellets; its tank is in litres (B4).
    expect(spec('flamethrower')).toEqual([
      `Damage: ${V.damage(FLAMETHROWER.damage)}`,
      `Fire rate: ${V.fireRate(FLAMETHROWER.fireRate)}`,
      `Fuel tank: ${V.tank(FLAMETHROWER.magazine * FLAMETHROWER.fuelPerShot)}`,
    ]);
    expect(spec('flamethrower', stringsFor('tr'))).toContain(
      `Yakıt deposu: ${stringsFor('tr').stats.values.tank(FLAMETHROWER.magazine * FLAMETHROWER.fuelPerShot)}`,
    );
    expect(spec('minigun')).toEqual([
      `Damage: ${V.damage(MINIGUN.damage)}`,
      `Fire rate: ${V.fireRate(MINIGUN.fireRate)}`,
      `Magazine: ${V.magazine(MINIGUN.magazine)}`,
    ]);
  });

  it('presents the dual pistols as a legendary pistol attachment, taken once, with no level ladder (X7)', () => {
    const m = cardModel({ kind: 'attachment', id: 'dualPistols' });
    expect(m.name).toBe(STR.attachments.dualPistols.name);
    expect(m.kind).toBe(STR.attachments.dualPistols.kind);
    expect(m.desc).toBe(attachmentDesc(STR, 'dualPistols'));
    expect(m.level).toBe(STR.levelUp.once);
    expect(m.rarity).toBe('legendary');
    expect(m.icon).toBe('dualPistols');
    expect(m.to).toBe(0);
    const tr = cardModel({ kind: 'attachment', id: 'dualPistols' }, stringsFor('tr'));
    expect(tr.name).toBe('Çift Tabanca');
    expect(tr.level).toBe('TEK SEFER');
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
  /** Every view a test builds, taken down after it so no keyboard listener outlives its test. */
  const built: LevelUpView[] = [];
  const track = (v: LevelUpView): LevelUpView => (built.push(v), v);
  const make = (thumbnail?: (gun: WeaponId) => string | null) =>
    track(new LevelUpView(parent, { now: () => clock, armDelayMs: 300, ...(thumbnail ? { thumbnail } : {}) }));
  afterEach(() => {
    for (const v of built.splice(0)) v.dispose();
  });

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

  it('stops listening to the keyboard and leaves the page once disposed', () => {
    const v = new LevelUpView(parent, { now: () => clock, armDelayMs: 300 });
    const picks: number[] = [];
    v.show([pistol12, hpNew, move34], (i) => picks.push(i));
    clock += 400;
    v.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1' }));
    expect(picks).toEqual([]);
    expect(parent.contains(v.el)).toBe(false);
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
    expect(card?.querySelectorAll('.pip.on').length).toBe(1);
    expect(card?.querySelectorAll('.pip.next').length).toBe(0);
    expect(asked).toEqual(['rifle']);
  });

  it('lays the new weapon card out as name, value lines, then the Abdullah line at the bottom (W1)', () => {
    const v = make(() => null);
    v.show([newRifle, hpNew, move34], () => undefined);
    const card = v.el.querySelector('button.card')!;
    expect(card.querySelector('.card-name')?.textContent).toBe('Assault Rifle');
    expect(card.querySelector('.card-desc')).toBeNull();
    const rows = [...card.querySelectorAll('.card-specs > div')].map((r) => [r.querySelector('dt')?.textContent, r.querySelector('dd')?.textContent]);
    expect(rows).toEqual([
      ['Damage', STR.stats.values.damage(RIFLE.damage)],
      ['Fire rate', STR.stats.values.fireRate(RIFLE.fireRate)],
      ['Magazine', STR.stats.values.magazine(RIFLE.magazine)],
    ]);
    const body = card.querySelector('.card-body')!;
    expect(body.lastElementChild?.classList.contains('card-flavor')).toBe(true);
    // No comparison with the pistol anywhere on the card.
    expect(card.textContent).not.toContain('Pistol');
    expect(card.querySelector('.card-specs .up, .card-specs .down')).toBeNull();
  });

  it('tags the card of the gun put away with where it is, in the language in use (Y1)', () => {
    const v = make();
    v.show([pistol12, hpNew, rifle45], () => {}, null, 'rifle');
    const cards = [...v.el.querySelectorAll('.card')];
    expect(cards[0]!.querySelector('.card-slot')?.textContent).toBe(STR.stats.slot.belt);
    expect(cards[1]!.querySelector('.card-slot')).toBeNull();
    expect(cards[2]!.querySelector('.card-slot')).toBeNull();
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
    const v = track(new LevelUpView(document.body, { armDelayMs: 0, text: () => stringsFor(lang) }));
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


describe('cardModel: the cards of beta 1.1', () => {
  const EN = stringsFor('en');

  it('describes Range, Critical Hit and Dodge with what each level adds', () => {
    const range = cardModel({ kind: 'upgrade', id: 'range', from: 0, to: 1 });
    expect(range.rarity).toBe('rare');
    expect(range.icon).toBe('range');
    expect(range.desc).toBe('Every gun reaches 3% farther.');
    const crit = cardModel({ kind: 'upgrade', id: 'crit', from: 2, to: 3 });
    expect(crit.rarity).toBe('rare');
    expect(crit.desc).toBe('Critical hit chance +5%. A critical hit deals 2× damage. Orange orbs, worth 2× XP, drop more often.');
    const dodge = cardModel({ kind: 'upgrade', id: 'dodge', from: 0, to: 1 });
    expect(dodge.rarity).toBe('veryRare');
    expect(dodge.desc).toBe(EN.upgrades.dodge.desc(0.04));
    expect(cardModel({ kind: 'upgrade', id: 'dodge', from: 0, to: 1 }, stringsFor('tr')).desc).toBe(
      "Kaçınma şansı +%4. Kaçınılan vuruş hasar vermez. Azman'ın yumruğundan ve patlamalardan kaçınılamaz.",
    );
  });

  it('shows the Speedloader as an epic attachment and Revive as a legendary one, each taken once', () => {
    const sl = cardModel({ kind: 'attachment', id: 'speedloader' });
    expect(sl.rarity).toBe('epic');
    expect(sl.name).toBe('Speedloader');
    expect(sl.level).toBe(EN.levelUp.once);
    expect(sl.icon).toBe('speedloader');
    const rv = cardModel({ kind: 'attachment', id: 'revive' });
    expect(rv.rarity).toBe('legendary');
    expect(rv.name).toBe('Revive');
    expect(rv.desc).toBe(attachmentDesc(EN, 'revive'));
    expect(cardModel({ kind: 'attachment', id: 'revive' }, stringsFor('tr')).name).toBe('Diriliş');
  });
});
