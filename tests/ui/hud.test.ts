// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { WEAPON_IDS } from '../../src/config/balance';
import { stringsFor } from '../../src/config/strings';
import { xpToNext } from '../../src/sim/leveling';
import { initialLevels } from '../../src/sim/stats';
import { Hud, MARKER_INSET, MARKER_LIFT, reloadProgress, TOAST_SEC, type HudSource } from '../../src/ui/hud';

const STR = stringsFor('en');

function source(over: Partial<HudSource> = {}): HudSource {
  return {
    time: 462,
    kills: 132,
    player: {
      hp: 80,
      maxHp: 100,
      levels: initialLevels(),
      weapon: 'pistol',
      rounds: { pistol: 17, rifle: 30, shotgun: 8, sniper: 5, minigun: 500, rocket: 1, flamethrower: 180 },
      xp: { level: 4, xp: 3 },
      ammo: 17,
      reloadLeft: 0,
      stats: { magazine: 17, reloadSec: 1.4 },
    },
    boss: null,
    ...over,
  };
}

const scaleX = (el: Element | null) => Number(/scaleX\(([\d.]+)\)/.exec((el as HTMLElement).style.transform)?.[1]);

describe('Hud', () => {
  let parent: HTMLElement;
  let paused: number;
  let hud: Hud;
  const feet = () => ({ x: 400, y: 300 });

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    paused = 0;
    hud = new Hud(parent, { onPause: () => paused++ });
  });

  it('shows the time, the kills, the level and how full the XP bar is', () => {
    hud.update(source(), feet);
    expect(hud.el.querySelector('.time')?.textContent).toBe('07:42');
    expect(hud.el.querySelector('.kills b')?.textContent).toBe('132');
    expect(hud.el.querySelector('.hud-level')?.textContent).toBe(`${STR.hud.levelShort} 4`);
    expect(scaleX(hud.el.querySelector('.xpfill'))).toBeCloseTo(3 / xpToNext(4), 3);
  });

  it('keeps the health bar under the survivor and marks low health', () => {
    hud.update(source(), feet);
    const bar = hud.el.querySelector<HTMLElement>('.hpbar')!;
    expect(bar.style.transform).toContain('translate3d(400px, 300px, 0px)');
    expect(scaleX(bar.querySelector('i'))).toBeCloseTo(0.8, 3);
    expect(bar.classList.contains('low')).toBe(false);
    hud.update(source({ player: { ...source().player, hp: 20, maxHp: 100, levels: initialLevels(), xp: { level: 4, xp: 3 } } }), () => ({ x: 10, y: 20 }));
    expect(bar.style.transform).toContain('translate3d(10px, 20px, 0px)');
    expect(bar.classList.contains('low')).toBe(true);
  });

  it('writes the health as a number inside the bar, current over max', () => {
    const num = () => hud.el.querySelector('.hpbar .hpnum')?.textContent;
    const at = (hp: number, maxHp = 100) => hud.update(source({ player: { ...source().player, hp, maxHp, levels: initialLevels(), xp: { level: 4, xp: 3 } } }), feet);
    at(80);
    expect(num()).toBe('80/100');
    // Part of a point left is still alive: round up, never show 0 while living.
    at(79.4);
    expect(num()).toBe('80/100');
    at(0.4);
    expect(num()).toBe('1/100');
    at(0);
    expect(num()).toBe('0/100');
    // The Health passive raises the maximum.
    at(120, 140);
    expect(num()).toBe('120/140');
  });

  it('exposes the health bar as a meter with a label in the language in use', () => {
    hud.update(source(), feet);
    const bar = hud.el.querySelector<HTMLElement>('.hpbar')!;
    expect(bar.getAttribute('role')).toBe('meter');
    expect(bar.getAttribute('aria-hidden')).toBeNull();
    expect(bar.getAttribute('aria-label')).toBe(STR.hud.health);
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('80');
    const tr = stringsFor('tr');
    const parent2 = document.createElement('div');
    const hudTr = new Hud(parent2, { onPause: () => {}, text: () => tr });
    expect(hudTr.el.querySelector('.hpbar')?.getAttribute('aria-label')).toBe(tr.hud.health);
  });

  it('does not rewrite the health number while it stays the same', () => {
    hud.update(source(), feet);
    const node = hud.el.querySelector('.hpbar .hpnum')!.firstChild;
    hud.update(source({ player: { ...source().player, hp: 79.7, maxHp: 100, levels: initialLevels(), xp: { level: 4, xp: 3 } } }), feet);
    expect(hud.el.querySelector('.hpbar .hpnum')!.firstChild).toBe(node);
  });

  it('hides the health bar and its number when extra info is off, and brings them back', () => {
    hud.update(source(), feet);
    const bar = hud.el.querySelector<HTMLElement>('.hpbar')!;
    expect(bar.hidden).toBe(false);
    hud.showHealth(false);
    expect(bar.hidden).toBe(true);
    hud.showHealth(true);
    expect(bar.hidden).toBe(false);
  });

  it('counts the rounds left under the survivor, under the health bar', () => {
    hud.update(source({ player: { ...source().player, ammo: 9 } }), feet);
    const ammo = hud.el.querySelector<HTMLElement>('.ammo')!;
    expect(ammo.querySelector('.ammo-num')?.textContent).toBe('9/17');
    expect(hud.el.querySelector<HTMLElement>('.ammo-row')!.style.transform).toContain('translate3d(400px, 300px, 0px)');
    expect(hud.el.querySelector<HTMLElement>('.ammo-left')!.hidden).toBe(true);
    expect(ammo.getAttribute('aria-label')).toBe(`${STR.hud.ammo} 9/17`);
    expect(ammo.classList.contains('reloading')).toBe(false);
  });

  it('marks the last quarter of the magazine', () => {
    const ammo = () => hud.el.querySelector<HTMLElement>('.ammo')!;
    hud.update(source({ player: { ...source().player, ammo: 5 } }), feet);
    expect(ammo().classList.contains('low')).toBe(false);
    hud.update(source({ player: { ...source().player, ammo: 4 } }), feet);
    expect(ammo().classList.contains('low')).toBe(true);
  });

  it('loads the shotgun shell by shell: LOADING until the first shell is in, then the count, the bar over the whole tube (beta 1.0)', () => {
    const ammo = () => hud.el.querySelector<HTMLElement>('.ammo')!;
    const shotgun = (ammo: number, reloadLeft: number) =>
      source({
        player: {
          ...source().player,
          weapon: 'shotgun',
          levels: { ...initialLevels(), shotgun: 1 },
          ammo,
          reloadLeft,
          stats: { magazine: 8, reloadSec: 0.5, reload: 'shells' },
        },
      });
    // Empty, the first shell half in.
    hud.update(shotgun(0, 0.25), feet);
    expect(ammo().classList.contains('reloading')).toBe(true);
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe(STR.hud.loading);
    expect(scaleX(ammo().querySelector('.ammo-fill'))).toBeCloseTo(0.5 / 8, 3);
    // Three in and the fourth going: the count shows, ready to fire in manual aim.
    hud.update(shotgun(3, 0.125), feet);
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe('3/8');
    expect(scaleX(ammo().querySelector('.ammo-fill'))).toBeCloseTo(3.75 / 8, 3);
    hud.update(shotgun(8, 0), feet);
    expect(ammo().classList.contains('reloading')).toBe(false);
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe('8/8');
  });

  it('shows the flamethrower’s tank in litres, and REFUELLING while it fills (B4)', () => {
    const ammo = () => hud.el.querySelector<HTMLElement>('.ammo')!;
    const flame = (ammo: number, reloadLeft: number) =>
      source({
        player: {
          ...source().player,
          weapon: 'flamethrower',
          levels: { ...initialLevels(), flamethrower: 1 },
          ammo,
          reloadLeft,
          stats: { magazine: 180, reloadSec: 3, reload: 'magazine', fuelPerShot: 0.1 },
        },
      });
    hud.update(flame(125, 0), feet);
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe(STR.hud.litresOf(12.5, 18));
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe('12.5/18 L');
    expect(ammo().getAttribute('aria-label')).toBe(`${STR.hud.fuel} 12.5/18 L`);
    // The gun's button shows its litres too.
    const flameButton = hud.el.querySelector<HTMLElement>('.weapons [data-weapon="flamethrower"]')!;
    expect(flameButton.hidden).toBe(false);
    expect(flameButton.querySelector('.weapon-rounds')?.textContent).toBe(STR.hud.litres(12.5));
    hud.update(flame(0, 1.5), feet);
    expect(ammo().classList.contains('reloading')).toBe(true);
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe(STR.hud.refuelling);
    // In Turkish the litres keep the Turkish decimal comma.
    const tr = new Hud(parent, { onPause: () => {}, text: () => stringsFor('tr') });
    tr.update(flame(125, 0), feet);
    expect(tr.el.querySelector('.ammo .ammo-num')?.textContent).toBe('12,5/18 L');
  });

  it('works out a reload’s progress: the magazine by its time, the shells over the tube', () => {
    expect(reloadProgress(0, 17, 1.05, 1.4, false)).toBeCloseTo(0.25, 9);
    expect(reloadProgress(5, 17, 0.35, 1.4, false)).toBeCloseTo(0.75, 9);
    expect(reloadProgress(0, 8, 0.5, 0.5, true)).toBe(0);
    expect(reloadProgress(4, 8, 0.25, 0.5, true)).toBeCloseTo(4.5 / 8, 9);
    expect(reloadProgress(7, 8, 0, 0.5, true)).toBe(1);
    expect(reloadProgress(3, 8, 0.1, 0, true)).toBe(1);
  });

  it('shows the reload filling up while the magazine is changed', () => {
    const ammo = () => hud.el.querySelector<HTMLElement>('.ammo')!;
    hud.update(source({ player: { ...source().player, ammo: 0, reloadLeft: 1.05 } }), feet);
    expect(ammo().classList.contains('reloading')).toBe(true);
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe(STR.hud.reloading);
    expect(scaleX(ammo().querySelector('.ammo-fill'))).toBeCloseTo(0.25, 3);
    hud.update(source({ player: { ...source().player, ammo: 17, reloadLeft: 0 } }), feet);
    expect(ammo().classList.contains('reloading')).toBe(false);
    expect(ammo().querySelector('.ammo-num')?.textContent).toBe('17/17');
  });

  describe('the dual pistols (X7)', () => {
    const dual = (over: Partial<HudSource['player']> = {}): HudSource =>
      source({
        player: {
          ...source().player,
          attachments: { dualPistols: true, militaryDrum: false, speedloader: false, revive: false, explosiveBullets: false, napalm: false },
          offhand: { ammo: 11, reloadLeft: 0 },
          ...over,
        },
      });
    const right = () => hud.el.querySelector<HTMLElement>('.ammo:not(.ammo-left)')!;
    const left = () => hud.el.querySelector<HTMLElement>('.ammo-left')!;

    it('counts each pistol on its own, the left hand on the left', () => {
      hud.update(dual({ ammo: 9 }), feet);
      const row = hud.el.querySelector<HTMLElement>('.ammo-row')!;
      expect(row.classList.contains('dual')).toBe(true);
      expect(left().hidden).toBe(false);
      expect(right().querySelector('.ammo-num')?.textContent).toBe('9/17');
      expect(left().querySelector('.ammo-num')?.textContent).toBe('11/17');
      expect(right().getAttribute('aria-label')).toBe(STR.hud.ammoHand('right', '9/17'));
      expect(left().getAttribute('aria-label')).toBe(STR.hud.ammoHand('left', '11/17'));
    });

    it('shows each reload under its own pistol, with the short label', () => {
      hud.update(dual({ ammo: 6, offhand: { ammo: 0, reloadLeft: 0.7 } }), feet);
      expect(left().classList.contains('reloading')).toBe(true);
      expect(left().querySelector('.ammo-num')?.textContent).toBe(STR.hud.reloadingShort);
      expect(scaleX(left().querySelector('.ammo-fill'))).toBeCloseTo(0.5, 3);
      expect(right().classList.contains('reloading')).toBe(false);
      expect(right().querySelector('.ammo-num')?.textContent).toBe('6/17');
    });

    it('goes back to one count with the rifle in the hands', () => {
      hud.update(dual(), feet);
      hud.update(dual({ weapon: 'rifle', ammo: 30, stats: { magazine: 30, reloadSec: 2.2 } }), feet);
      expect(hud.el.querySelector('.ammo-row')!.classList.contains('dual')).toBe(false);
      expect(left().hidden).toBe(true);
      expect(right().querySelector('.ammo-num')?.textContent).toBe('30/30');
      expect(right().getAttribute('aria-label')).toBe(`${STR.hud.ammo} 30/30`);
    });

    it('shows one count without the attachment', () => {
      hud.update(dual({ attachments: { dualPistols: false, militaryDrum: false, speedloader: false, revive: false, explosiveBullets: false, napalm: false } }), feet);
      expect(left().hidden).toBe(true);
    });
  });

  it('keeps the round count when extra info hides the health bar', () => {
    hud.showHealth(false);
    hud.update(source(), feet);
    expect(hud.el.querySelector<HTMLElement>('.ammo')!.hidden).toBe(false);
  });

  it('lists the weapon and every passive taken, with their levels', () => {
    const levels = { ...initialLevels(), pistol: 3, hp: 2 };
    hud.update(source({ player: { ...source().player, hp: 80, maxHp: 140, levels, xp: { level: 4, xp: 0 } } }), feet);
    const slots = [...hud.el.querySelectorAll('.build .slot')];
    expect(slots.map((s) => s.getAttribute('data-id'))).toEqual(['pistol', 'hp']);
    expect(slots.map((s) => s.querySelector('b')?.textContent)).toEqual(['3', '2']);
    expect(slots[1]!.getAttribute('aria-label')).toBe(`${STR.upgrades.hp.name} ${STR.hud.levelShort} 2`);
  });

  it('shows only the gun in the hands: the rifle slot replaces the pistol one', () => {
    const before = { ...initialLevels(), pistol: 4, hp: 2 };
    hud.update(source({ player: { ...source().player, levels: before } }), feet);
    const after = { ...before, rifle: 4 };
    hud.update(source({ player: { ...source().player, levels: after, weapon: 'rifle' } }), feet);
    const shown = [...hud.el.querySelectorAll<HTMLElement>('.build .slot')].filter((s) => !s.hidden);
    expect(shown.map((s) => s.getAttribute('data-id'))).toEqual(['rifle', 'hp']);
    expect(shown[0]!.querySelector('b')?.textContent).toBe('4');
    expect(shown[0]!.getAttribute('aria-label')).toBe(`Assault Rifle ${STR.hud.levelShort} 4`);
  });

  it('shows the pistol slot again when the pistol is taken back out (U8)', () => {
    const levels = { ...initialLevels(), pistol: 3, rifle: 5, hp: 2 };
    hud.update(source({ player: { ...source().player, levels, weapon: 'rifle' } }), feet);
    hud.update(source({ player: { ...source().player, levels, weapon: 'pistol' } }), feet);
    const shown = [...hud.el.querySelectorAll<HTMLElement>('.build .slot')].filter((s) => !s.hidden);
    expect(shown.map((s) => s.getAttribute('data-id'))).toEqual(['pistol', 'hp']);
    expect(shown[0]!.querySelector('b')?.textContent).toBe('3');
  });

  describe('weapon buttons (U8)', () => {
    const armed = (over: Partial<HudSource['player']> = {}) =>
      source({
        player: {
          ...source().player,
          levels: { ...initialLevels(), pistol: 3, rifle: 3 },
          weapon: 'rifle',
          ammo: 15,
          rounds: { pistol: 9, rifle: 30, shotgun: 8, sniper: 5, minigun: 500, rocket: 1, flamethrower: 180 },
          stats: { magazine: 30, reloadSec: 2 },
          ...over,
        },
      });
    const buttons = () => [...hud.el.querySelectorAll<HTMLButtonElement>('.weapons .weapon-btn')];
    const shown = () => buttons().filter((b) => !b.hidden);

    it('are hidden while only the pistol is owned', () => {
      hud.update(source(), feet);
      expect(hud.el.querySelector<HTMLElement>('.weapons')!.hidden).toBe(true);
    });

    it('show one button per gun once the rifle is owned, the gun in the hands pressed', () => {
      hud.update(armed(), feet);
      const group = hud.el.querySelector<HTMLElement>('.weapons')!;
      expect(group.hidden).toBe(false);
      expect(group.getAttribute('role')).toBe('group');
      expect(group.getAttribute('aria-label')).toBe('Weapons');
      // A button for every gun in the game; only the guns owned show (beta 1.0: a light and a heavy slot).
      expect(buttons().map((b) => b.dataset.weapon)).toEqual([...WEAPON_IDS]);
      expect(buttons().map((b) => b.hidden)).toEqual(WEAPON_IDS.map((id) => id !== 'pistol' && id !== 'rifle'));
      expect(shown().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
      expect(shown()[0]!.getAttribute('aria-label')).toBe('Service Pistol, key 1');
      expect(shown()[1]!.getAttribute('aria-label')).toBe('Assault Rifle, key 2');
    });

    it('show the shotgun in the heavy slot on key 2 once it takes the rifle’s place', () => {
      hud.update(
        armed({
          weapon: 'shotgun',
          ammo: 5,
          levels: { ...initialLevels(), rifle: 0, shotgun: 1 },
          rounds: { pistol: 17, rifle: 30, shotgun: 5, sniper: 5, minigun: 500, rocket: 1, flamethrower: 180 },
          stats: { magazine: 8, reloadSec: 0.5, reload: 'shells' },
        }),
        feet,
      );
      expect(shown().map((b) => b.dataset.weapon)).toEqual(['pistol', 'shotgun']);
      expect(shown()[1]!.getAttribute('aria-label')).toBe('Combat Shotgun, key 2');
      expect(shown().map((b) => b.querySelector('.weapon-rounds')?.textContent)).toEqual(['17', '5']);
    });

    it('show the rounds in each gun: the magazine in the hands and the rounds kept in the other', () => {
      hud.update(armed(), feet);
      expect(shown().map((b) => b.querySelector('.weapon-rounds')?.textContent)).toEqual(['9', '15']);
      hud.update(armed({ weapon: 'pistol', ammo: 4, rounds: { pistol: 9, rifle: 15, shotgun: 8, sniper: 5, minigun: 500, rocket: 1, flamethrower: 180 } }), feet);
      expect(shown().map((b) => b.querySelector('.weapon-rounds')?.textContent)).toEqual(['4', '15']);
      expect(shown().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    });

    it('fill the button of the gun in the hands while its magazine is changed', () => {
      hud.update(armed({ ammo: 0, reloadLeft: 0.5 }), feet);
      const rifle = buttons()[1]!;
      expect(rifle.classList.contains('reloading')).toBe(true);
      expect(scaleX(rifle.querySelector('.weapon-fill'))).toBeCloseTo(0.75, 3);
      expect(buttons()[0]!.classList.contains('reloading')).toBe(false);
      hud.update(armed(), feet);
      expect(rifle.classList.contains('reloading')).toBe(false);
    });

    it('ask to switch when a button is pressed', () => {
      const asked: string[] = [];
      document.body.innerHTML = '';
      const host = document.createElement('div');
      document.body.append(host);
      const h2 = new Hud(host, { onPause: () => {}, onSwitchWeapon: (id) => void asked.push(id) });
      h2.update(armed(), feet);
      host.querySelector<HTMLButtonElement>('.weapon-btn[data-weapon="pistol"]')!.click();
      expect(asked).toEqual(['pistol']);
    });

    it('show the gun picture when there is one', () => {
      document.body.innerHTML = '';
      const host = document.createElement('div');
      document.body.append(host);
      const h2 = new Hud(host, { onPause: () => {}, thumbnail: (gun) => `data:image/png;base64,${gun}` });
      h2.update(armed(), feet);
      const img = host.querySelector<HTMLImageElement>('.weapon-btn[data-weapon="rifle"] img');
      expect(img?.getAttribute('src')).toBe('data:image/png;base64,rifle');
      expect(img?.getAttribute('alt')).toBe('');
    });

    it('drawn before the models have loaded, trade their icons for pictures when they come', () => {
      document.body.innerHTML = '';
      const host = document.createElement('div');
      document.body.append(host);
      let loaded = false;
      const h2 = new Hud(host, { onPause: () => {}, thumbnail: (gun) => (loaded ? `data:${gun}` : null) });
      h2.update(armed(), feet);
      expect(host.querySelector('.weapon-btn[data-weapon="rifle"] img')).toBeNull();
      loaded = true;
      h2.picturesReady();
      expect(host.querySelector('.weapon-btn[data-weapon="rifle"] img')?.getAttribute('src')).toBe('data:rifle');
    });

    it('are named in Turkish after a language change', () => {
      let lang: 'en' | 'tr' = 'en';
      document.body.innerHTML = '';
      const host = document.createElement('div');
      document.body.append(host);
      const h2 = new Hud(host, { onPause: () => {}, text: () => stringsFor(lang) });
      h2.update(armed(), feet);
      lang = 'tr';
      h2.relabel();
      h2.update(armed(), feet);
      expect(host.querySelector('.weapons')?.getAttribute('aria-label')).toBe('Silahlar');
      expect(host.querySelector('.weapon-btn[data-weapon="pistol"]')?.getAttribute('aria-label')).toBe('Beylik Tabanca, tuş 1');
    });
  });

  it('shows the boss bar only while the boss lives', () => {
    hud.update(source(), feet);
    const bar = hud.el.querySelector<HTMLElement>('.bossbar')!;
    expect(bar.hidden).toBe(true);
    hud.update(source({ boss: { hp: 750, maxHp: 1000, alive: true } }), feet);
    expect(bar.hidden).toBe(false);
    expect(bar.textContent).toContain(STR.boss.name);
    expect(scaleX(bar.querySelector('.bossfill'))).toBeCloseTo(0.75, 3);
    hud.update(source({ boss: { hp: 0, maxHp: 1000, alive: false } }), feet);
    expect(bar.hidden).toBe(true);
  });

  it('pauses from its button', () => {
    hud.el.querySelector<HTMLButtonElement>('button.pause-btn')!.click();
    expect(paused).toBe(1);
    expect(hud.el.querySelector('button.pause-btn')?.getAttribute('aria-label')).toBe(STR.hud.pause);
  });

  it('shows a warning banner for a few seconds of play', () => {
    hud.update(source({ time: 600 }), feet);
    hud.warn(STR.boss.incoming, 600);
    const banner = hud.el.querySelector<HTMLElement>('.banner')!;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toBe(STR.boss.incoming);
    hud.update(source({ time: 602 }), feet);
    expect(banner.hidden).toBe(false);
    hud.update(source({ time: 603.5 }), feet);
    expect(banner.hidden).toBe(true);
  });

  it('leaves the page alone when nothing it shows has changed', async () => {
    hud.update(source(), feet);
    const changes: MutationRecord[] = [];
    const obs = new MutationObserver((r) => changes.push(...r));
    obs.observe(hud.el, { subtree: true, childList: true, characterData: true, attributes: true });
    hud.update(source({ time: 462.4 }), feet);
    await Promise.resolve();
    obs.disconnect();
    expect(changes.length).toBe(0);
  });

  it('relabels its fixed texts when the language changes', () => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    let t = stringsFor('en');
    const own = new Hud(parent, { onPause: () => paused++, text: () => t });
    const levels = { ...initialLevels(), hp: 2 };
    own.update(source({ player: { ...source().player, levels }, boss: { hp: 5, maxHp: 10, alive: true } }), feet);
    expect(own.el.querySelector('.hud-level')?.textContent).toBe('LV 4');
    t = stringsFor('tr');
    own.relabel();
    own.update(source({ player: { ...source().player, levels }, boss: { hp: 5, maxHp: 10, alive: true } }), feet);
    const TR = stringsFor('tr');
    expect(own.el.querySelector('.hud-level')?.textContent).toBe(`${TR.hud.levelShort} 4`);
    expect(own.el.querySelector('button.pause-btn')?.getAttribute('aria-label')).toBe(TR.hud.pause);
    expect(own.el.querySelector('.kills')?.getAttribute('aria-label')).toBe(TR.hud.kills);
    expect(own.el.querySelector('.boss-name')?.textContent).toBe(TR.boss.name);
    expect(own.el.querySelector('.slot[data-id="hp"]')?.getAttribute('aria-label')).toBe(`${TR.upgrades.hp.name} ${TR.hud.levelShort} 2`);
    expect(own.el.querySelector('.ammo')?.getAttribute('aria-label')).toBe(`${TR.hud.ammo} 17/17`);
  });
});


describe('Hud: supply crates', () => {
  const VIEW = { w: 800, h: 600, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
  /** A plain top-down view, 20 px a metre, the survivor (20, 20) in the middle; height lifts a point up the page. */
  const world = (x: number, y: number, z: number) => ({ x: 400 + (x - 20) * 20, y: 300 + (z - 20) * 20 - y * 20 });
  const feet = () => world(20, 0, 20);
  let hud: Hud;

  function crateSource(over: Partial<HudSource> = {}): HudSource {
    return {
      time: 100,
      kills: 3,
      player: {
        x: 20,
        z: 20,
        hp: 80,
        maxHp: 100,
        levels: initialLevels(),
        weapon: 'pistol',
        rounds: { pistol: 17, rifle: 30, shotgun: 8, sniper: 5, minigun: 500, rocket: 1, flamethrower: 180 },
        xp: { level: 2, xp: 1 },
        ammo: 17,
        reloadLeft: 0,
        stats: { magazine: 17, reloadSec: 1.4 },
      },
      boss: null,
      crate: null,
      boosts: { damage: 0, attackSpeed: 0, xpGain: 0, freeze: 0 },
      ...over,
    };
  }
  const marker = () => hud.el.querySelector<HTMLElement>('.crate-marker')!;
  const at = (el: HTMLElement) => /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(el.style.transform)?.slice(1).map(Number);

  beforeEach(() => {
    document.body.innerHTML = '';
    const parent = document.createElement('div');
    document.body.append(parent);
    hud = new Hud(parent, { onPause: () => {}, viewport: () => VIEW });
  });

  it('shows no marker while no crate stands', () => {
    hud.update(crateSource(), feet, world);
    expect(marker().hidden).toBe(true);
  });

  it('puts the marker over a crate in view, with its distance in metres', () => {
    hud.update(crateSource({ crate: { x: 25, z: 20, alive: true } }), feet, world);
    const m = marker();
    expect(m.hidden).toBe(false);
    expect(m.classList.contains('offscreen')).toBe(false);
    const over = world(25, MARKER_LIFT, 20);
    expect(at(m)).toEqual([over.x, over.y]);
    expect(m.querySelector('.crate-dist')?.textContent).toBe('5 m');
    expect(m.getAttribute('aria-label')).toBe(STR.supply.indicator(5));
  });

  it('moves the marker to the page edge toward a crate out of view, its arrow pointing at it', () => {
    hud.update(crateSource({ crate: { x: 60, z: 20, alive: true } }), feet, world);
    const m = marker();
    expect(m.classList.contains('offscreen')).toBe(true);
    expect(at(m)).toEqual([VIEW.w - MARKER_INSET.right, 300]);
    expect(m.querySelector<HTMLElement>('.crate-arrow')?.style.transform).toBe('rotate(0rad)');
    expect(m.querySelector('.crate-dist')?.textContent).toBe('40 m');
  });

  it('keeps the marker inside the safe area of a notched screen', () => {
    document.body.innerHTML = '';
    const parent = document.createElement('div');
    document.body.append(parent);
    const notched = { ...VIEW, safe: { top: 0, right: 44, bottom: 0, left: 44 } };
    hud = new Hud(parent, { onPause: () => {}, viewport: () => notched });
    hud.update(crateSource({ crate: { x: 60, z: 20, alive: true } }), feet, world);
    expect(at(marker())?.[0]).toBe(VIEW.w - 44 - MARKER_INSET.right);
  });

  it('hides the marker once the crate has broken', () => {
    hud.update(crateSource({ crate: { x: 25, z: 20, alive: true } }), feet, world);
    hud.update(crateSource({ crate: null }), feet, world);
    expect(marker().hidden).toBe(true);
  });

  it('lists each boost in force with the whole seconds left and a draining bar', () => {
    hud.update(crateSource({ boosts: { damage: 7.5, attackSpeed: 0, xpGain: 0, freeze: 0 } }), feet, world);
    const chips = [...hud.el.querySelectorAll<HTMLElement>('.boost')].filter((c) => !c.hidden);
    expect(chips.map((c) => c.dataset.boost)).toEqual(['damage']);
    expect(chips[0]?.querySelector('.boost-name')?.textContent).toBe(STR.supply.got.damage(0.5));
    expect(chips[0]?.querySelector('.boost-sec')?.textContent).toBe('8 s');
    expect(scaleX(chips[0]?.querySelector('.boost-time') ?? null)).toBeCloseTo(7.5 / 15, 3);
    hud.update(crateSource({ boosts: { damage: 0, attackSpeed: 14, xpGain: 0, freeze: 0 } }), feet, world);
    const now = [...hud.el.querySelectorAll<HTMLElement>('.boost')].filter((c) => !c.hidden);
    expect(now.map((c) => c.dataset.boost)).toEqual(['attackSpeed']);
  });

  it('shows what the loot gave for a moment over the survivor', () => {
    hud.update(crateSource(), feet, world);
    hud.toast(() => STR.supply.got.heal(40), 100);
    const toast = hud.el.querySelector<HTMLElement>('.loot-toast')!;
    expect(toast.hidden).toBe(false);
    expect(toast.textContent).toBe('+40 health');
    hud.update(crateSource({ time: 100 + TOAST_SEC + 0.1 }), feet, world);
    expect(toast.hidden).toBe(true);
  });

  it('gives the supply banner its own tone', () => {
    hud.update(crateSource(), feet, world);
    hud.warn(STR.supply.dropped, 100, 'supply');
    const banner = hud.el.querySelector<HTMLElement>('.banner')!;
    expect(banner.dataset.tone).toBe('supply');
    hud.warn(STR.boss.incoming, 101);
    expect(banner.dataset.tone).toBe('danger');
  });

  it('relabels the marker and the boosts in Turkish', () => {
    document.body.innerHTML = '';
    const parent = document.createElement('div');
    document.body.append(parent);
    let t = stringsFor('en');
    hud = new Hud(parent, { onPause: () => {}, viewport: () => VIEW, text: () => t });
    const src = crateSource({ crate: { x: 25, z: 20, alive: true }, boosts: { damage: 5, attackSpeed: 0, xpGain: 0, freeze: 0 } });
    hud.update(src, feet, world);
    t = stringsFor('tr');
    hud.relabel();
    hud.update(src, feet, world);
    const TR = stringsFor('tr');
    expect(marker().getAttribute('aria-label')).toBe(TR.supply.indicator(5));
    expect(hud.el.querySelector('.boost .boost-name')?.textContent).toBe(TR.supply.got.damage(0.5));
    expect(hud.el.querySelector('.boost .boost-sec')?.textContent).toBe('5 sn');
  });
});
