// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stringsFor } from '../../src/config/strings';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings/settings';
import {
  CHALLENGE_DANGER,
  CHALLENGE_IDS,
  CHALLENGES,
  CHARACTERS,
  CHEATS,
  DEFAULT_CRATE_SETTINGS,
  LOOT_KINDS,
  NEW_WEAPON_RARITY,
  PLAYER,
  RIFLE,
  SHOTGUN,
  WEAPON_IDS,
  type ChallengeId,
} from '../../src/config/balance';
import { AchievementStore, noLifetime } from '../../src/achievements/store';
import { noCheats } from '../../src/sim/cheats';
import { Run } from '../../src/sim/run';
import { chunksWith } from '../sim/prop-scene';
import { Menus, type CheatSource, type MenuActions, type ResultSource, type StatsSource } from '../../src/ui/menus';
import { attachmentDesc } from '../../src/ui/levelup';
import { MAP_ART } from '../../src/ui/map-art';

const STR = stringsFor('en');

/**
 * A run nine levels in: Glock 4, two damage passives, one attack speed, three
 * health. Its cheat methods do nothing (the cheat panel's own tests drive a real Run).
 */
const RUN: CheatSource = {
  time: 192,
  kills: 54,
  player: {
    levels: { pistol: 4, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 2, attackSpeed: 1, hp: 3, move: 0, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 },
    weapon: 'pistol',
    xp: { level: 9 },
    hp: 100,
    maxHp: 165,
  },
  tally: { damageDealt: 1234.4, damageTaken: 60, xpCollected: 130, shotsFired: 300, hits: 210, cratesOpened: 2, dodges: 0, crits: 0 },
  boosts: { damage: 0, attackSpeed: 0, xpGain: 0, freeze: 0 },
  cheats: noCheats(),
  invulnerable: false,
  pendingLevels: 0,
  cheatStep: () => 0,
  cheatLevel: () => false,
  setGodMode: () => {},
  setInfiniteAmmo: () => {},
  cheatGun: () => false,
  canCheatAttachment: () => false,
  cheatAttachment: () => false,
  canCheatLoot: () => true,
  cheatLoot: () => true,
  cheatHeal: () => {},
  cheatEnemyStep: () => 0,
  cheatSpecialStep: () => 0,
  setGameSpeed: () => false,
  setExploderOneShot: () => {},
  setRunnerStealth: () => {},
};

function result(state: string, time: number, kills: number, level: number): ResultSource & CheatSource {
  return { ...RUN, state, time, kills, player: { ...RUN.player, xp: { level } } };
}

/** [row kind, label, value] of every line in one value block of the stats screen. */
/**
 * A value's row on the stats screen (A6): the rows of its details (base,
 * each source, total), then ['value', the value in play] as the row shows it.
 */
function statRows(el: Element, stat: string): string[][] {
  const line = el.querySelector(`[data-stat="${stat}"]`);
  if (!line) throw new Error(`no row for ${stat}`);
  const detail = [...line.querySelectorAll<HTMLElement>('.stat-row')].map((r) => [
    r.dataset.row ?? '',
    r.querySelector('dt')?.textContent ?? '',
    r.querySelector('dd')?.textContent ?? '',
  ]);
  return [...detail, ['value', line.querySelector('.stat-value')?.textContent ?? '']];
}

function fakeSettings(initial: Partial<Settings> = {}) {
  let value: Settings = { ...DEFAULT_SETTINGS, ...initial };
  const listeners = new Set<(s: Readonly<Settings>) => void>();
  return {
    get: () => value,
    update(patch: Partial<Settings>) {
      value = { ...value, ...patch };
      for (const fn of listeners) fn(value);
    },
    subscribe(fn: (s: Readonly<Settings>) => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

const buttons = (el: Element) => [...el.querySelectorAll<HTMLButtonElement>('button')];
const byText = (el: Element, text: string) => {
  const b = buttons(el).find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error(`no button "${text}" in: ${buttons(el).map((x) => x.textContent).join(' | ')}`);
  return b;
};

describe('Menus', () => {
  let parent: HTMLElement;
  let calls: string[];
  let settings: ReturnType<typeof fakeSettings>;
  let touch: boolean;
  let menus: Menus;

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    calls = [];
    settings = fakeSettings();
    touch = false;
    const actions: MenuActions = {
      play: (challenge) => calls.push(challenge ? `play ${challenge}` : 'play'),
      resume: () => calls.push('resume'),
      retry: () => calls.push('retry'),
      mainMenu: () => calls.push('mainMenu'),
      sound: () => calls.push('sound'),
    };
    menus = new Menus(parent, { actions, settings, isTouch: () => touch });
  });

  /** On from PLAY to the standard run's screens. */
  const standard = () => menus.el.querySelector<HTMLButtonElement>('[data-mode="main"]')!.click();

  it('opens on the title, the story and the start button', () => {
    menus.showMain();
    expect(menus.el.hidden).toBe(false);
    expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);
    expect(menus.el.textContent).toContain(STR.tagline);
    expect(menus.el.textContent).toContain(STR.story);
    const actions = [...menus.el.querySelectorAll('nav.actions button')].map((b) => b.textContent);
    expect(actions).toEqual([STR.menu.play, STR.menu.howTo, STR.menu.settings, STR.menu.wiki]);
    expect(document.activeElement).toBe(byText(menus.el, STR.menu.play));
    // PLAY leads to the two kinds of run, the standard one to the characters, they to the maps (Y6); the run starts from a map.
    byText(menus.el, STR.menu.play).click();
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.modes.title);
    standard();
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.characters.title);
    byText(menus.el, STR.characters.choose).click();
    expect(calls).toEqual(['sound', 'sound', 'sound']);
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.maps.title);
  });

  describe('challenges and custom crates (inside PLAY)', () => {
    const text = (sel: string) => menus.el.querySelector(sel)?.textContent ?? '';
    const click = (sel: string) => menus.el.querySelector<HTMLButtonElement>(sel)!.click();

    it('PLAY leads to two ways on: the standard run with its picks, and the challenges, which come complete', () => {
      menus.showMain();
      byText(menus.el, STR.menu.play).click();
      expect([...menus.el.querySelectorAll('.mode-name')].map((n) => n.textContent)).toEqual([STR.modes.main, STR.challenges.title]);
      click('[data-mode="main"]');
      expect(menus.el.querySelector('.menu-characters')).not.toBeNull();
      expect(menus.escape()).toBe(true);
      click('[data-mode="challenges"]');
      expect(menus.el.querySelector('.menu-challenges')).not.toBeNull();
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('.menu-modes')).not.toBeNull();
      // Nothing about the challenges stands among the maps.
      menus.showMaps(() => {});
      expect(menus.el.textContent).not.toContain(STR.challenges.title);
    });

    it('the seven challenges are listed, each with its name, its line and how hard it is', () => {
      menus.showModes(() => {});
      expect(text('[data-mode="challenges"]')).toContain(STR.challenges.count(0, 7));
      click('[data-mode="challenges"]');
      const tiles = [...menus.el.querySelectorAll<HTMLElement>('.challenge-tile')];
      expect(tiles.map((t) => t.dataset.challenge)).toEqual([...CHALLENGE_IDS]);
      for (const t of tiles) {
        const id = t.dataset.challenge as ChallengeId;
        expect(t.textContent).toContain(STR.challenges.names[id]);
        expect(t.textContent).toContain(STR.challenges.lines[id]);
        expect(t.querySelectorAll('.danger i.on')).toHaveLength(CHALLENGE_DANGER[id]);
        expect(t.querySelector('.challenge-won')).toBeNull();
      }
    });

    it('a challenge shows its rules and terms before it starts, and BACK goes the way it came', () => {
      menus.showModes(() => {});
      click('[data-mode="challenges"]');
      click('[data-challenge="giantsNight"]');
      expect(calls.filter((c) => c.startsWith('play'))).toEqual([]);
      const rules = [...menus.el.querySelectorAll('.challenge-rules li')].map((li) => li.textContent);
      expect(rules).toEqual(STR.challenges.rules.giantsNight(CHALLENGES.giantsNight, (g) => STR.upgrades[g].name));
      expect(text('.challenge-terms')).toContain(STR.characters.names.soldier);
      expect(text('.challenge-terms')).toContain(STR.maps.names.cinderfall);
      expect(text('.challenge-terms')).toContain(STR.upgrades.rocket.name);
      expect(text('.challenge-terms')).toContain(STR.maps.times.night);
      expect(text('.challenge-terms')).toContain(STR.maps.difficulties.hard);
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('.menu-challenges')).not.toBeNull();
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('.menu-modes')).not.toBeNull();
    });

    it('START plays that challenge', () => {
      menus.showChallenge('powderKeg', () => {});
      click('nav.actions .primary');
      expect(calls).toContain('play powderKeg');
    });

    it('a completed challenge says so', () => {
      const store = new AchievementStore(null);
      store.add({ unlocked: {}, lifetime: { ...noLifetime(), challenges: ['marathon'] } });
      const achievements = { store, world: null, earned: () => [], voided: () => null, onUnlock: () => () => {} };
      const won = new Menus(parent, { actions: { play() {}, resume() {}, retry() {}, mainMenu() {} }, settings, isTouch: () => false, achievements });
      won.showChallenges(() => {});
      const marked = [...won.el.querySelectorAll('.challenge-tile')].filter((t) => t.querySelector('.challenge-won'));
      expect(marked.map((t) => (t as HTMLElement).dataset.challenge)).toEqual(['marathon']);
      won.showChallenge('marathon', () => {});
      expect(won.el.querySelector('.challenge-won')?.textContent).toBe(STR.challenges.won);
      won.el.remove();
    });

    it('the options set how often crates drop and how long boosts last, and say that achievements are off', () => {
      menus.showMapOptions('cinderfall', () => {});
      const custom = () => menus.el.querySelector<HTMLElement>('.crates-custom')!;
      expect(custom().hidden).toBe(true);
      expect(text('[data-option="crate-rate"] .step-value')).toBe('×1');
      click('[data-key="crates:rate:up"]');
      expect(settings.get().crates.rate).toBe(1.5);
      expect(text('[data-option="crate-rate"] .step-value')).toBe('×1.5');
      expect(custom().hidden).toBe(false);
      expect(custom().textContent).toContain(STR.crates.customHint);
      for (let i = 0; i < 10; i++) click('[data-key="crates:rate:down"]');
      expect(settings.get().crates.rate).toBe(0);
      expect(menus.el.querySelector<HTMLButtonElement>('[data-key="crates:rate:down"]')!.disabled).toBe(true);
      expect(text('[data-hint="crates"]')).toBe(STR.crates.none);
      click('[data-key="crates:reset"]');
      expect(settings.get().crates).toEqual(DEFAULT_CRATE_SETTINGS);
      expect(custom().hidden).toBe(true);
    });

    it('the rarities stay behind a toggle; each step shows the new chance of every loot', () => {
      menus.showMapOptions('cinderfall', () => {});
      const head = menus.el.querySelector<HTMLButtonElement>('[data-key="crates:rarities"]')!;
      const body = menus.el.querySelector<HTMLElement>('#crates-rarities')!;
      expect(body.hidden).toBe(true);
      head.click();
      expect(body.hidden).toBe(false);
      expect(body.querySelectorAll('.loot-row')).toHaveLength(LOOT_KINDS.length);
      const chances = () => [...body.querySelectorAll('.loot-chance')].map((c) => parseFloat(c.textContent!));
      const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
      expect(sum(chances())).toBeCloseTo(100, 0);
      const gun = LOOT_KINDS.indexOf('gun');
      const before = chances()[gun]!;
      click('[data-key="crates:gun:up"]');
      expect(settings.get().crates.rarity.gun).toBe('veryRare');
      expect(text('[data-option="loot-gun"] .step-value')).toBe(STR.rarity.veryRare);
      expect(chances()[gun]!).toBeGreaterThan(before);
      expect(sum(chances())).toBeCloseTo(100, 0);
      for (let i = 0; i < 6; i++) click('[data-key="crates:heal:down"]');
      expect(settings.get().crates.rarity.heal).toBe('never');
      expect(chances()[LOOT_KINDS.indexOf('heal')]).toBe(0);
      // Reopened, the toggle is as it was left, and the map's card says the crates are custom.
      menus.showMaps(() => {});
      expect(text('.map-card-picked')).toBe(STR.maps.picked('Day', 'Normal', true));
      menus.showMapOptions('cinderfall', () => {});
      expect(menus.el.querySelector<HTMLElement>('#crates-rarities')!.hidden).toBe(false);
    });
  });

  describe('the in-game wiki (beta 1.2, B5)', () => {
    /** Waits until the wiki screen has drawn its document (it is made after a frame, then kept). */
    async function wikiDrawn(): Promise<HTMLElement> {
      await vi.waitFor(
        () => {
          if (!menus.el.querySelector('.wiki')) throw new Error('not drawn yet');
        },
        { timeout: 10000, interval: 20 },
      );
      return menus.el.querySelector<HTMLElement>('.wiki')!;
    }

    it('opens from the main menu through a spoiler warning, and Back on the warning goes back', () => {
      menus.showMain();
      byText(menus.el, STR.menu.wiki).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.wiki.warnTitle);
      expect(menus.el.textContent).toContain(STR.wiki.warnText);
      // Back comes first and takes the focus: the wiki opens only on a second, deliberate tap.
      expect(buttons(menus.el).map((b) => b.textContent)).toEqual([STR.menu.back, STR.wiki.open]);
      expect(document.activeElement).toBe(byText(menus.el, STR.menu.back));
      byText(menus.el, STR.menu.back).click();
      expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);
    });

    it('shows the same document as the PDF wiki: every section, in the contents and in the page', async () => {
      const { wikiDocument } = await import('../../src/wiki/wiki-doc');
      const doc = wikiDocument('en', null);
      menus.showMain();
      byText(menus.el, STR.menu.wiki).click();
      byText(menus.el, STR.wiki.open).click();
      expect(menus.el.querySelector('.wiki-loading')?.textContent).toBe(STR.wiki.loading);
      const wiki = await wikiDrawn();
      expect([...wiki.querySelectorAll('.wiki-toc-link')].map((b) => b.textContent)).toEqual(doc.sections.map((s) => s.title));
      expect([...wiki.querySelectorAll('.wiki-h2')].slice(1).map((e) => e.textContent)).toEqual(doc.sections.map((s) => s.title));
      // Every block of the document is drawn: its tables with every row, its facts with every pair.
      const tables = doc.sections.flatMap((s) => s.blocks).filter((b) => b.type === 'table');
      const drawn = [...wiki.querySelectorAll('.wiki-table')];
      expect(drawn).toHaveLength(tables.length);
      drawn.forEach((t, i) => expect(t.querySelectorAll('tbody tr')).toHaveLength(tables[i]!.type === 'table' ? tables[i]!.rows.length : -1));
      expect(wiki.textContent).toContain(doc.version);
      // The PDF's build line (day and commit) is not part of the in-game wiki.
      expect(doc.generated).toBe('');
    });

    it('colours rarity cells from the theme, never with a colour written in the page', async () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.wiki).click();
      byText(menus.el, STR.wiki.open).click();
      const wiki = await wikiDrawn();
      const coloured = [...wiki.querySelectorAll<HTMLElement>('.wiki-cell')].filter((c) => c.style.color);
      expect(coloured.length).toBeGreaterThan(0);
      for (const c of coloured) expect(c.style.color).toMatch(/^var\(--c-rarity-/);
    });

    it('a contents entry jumps to its section; Back and Escape leave the wiki for where it was opened', async () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.wiki).click();
      byText(menus.el, STR.wiki.open).click();
      const wiki = await wikiDrawn();
      const link = wiki.querySelector<HTMLButtonElement>('.wiki-toc-link[data-key="wiki:weapons"]')!;
      link.click();
      expect(document.activeElement?.id).toBe('wiki-weapons');
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
    });

    it('opens in the language in use, and a language change redraws it in the new one', async () => {
      settings.update({ lang: 'tr' });
      const TR = stringsFor('tr');
      menus.showMain();
      byText(menus.el, TR.menu.wiki).click();
      byText(menus.el, TR.wiki.open).click();
      let wiki = await wikiDrawn();
      expect(wiki.querySelector('.wiki-toc-title')?.textContent).toBe(TR.wiki.contents);
      settings.update({ lang: 'en' });
      wiki = await wikiDrawn();
      expect(wiki.querySelector('.wiki-toc-title')?.textContent).toBe(STR.wiki.contents);
    });
  });

  describe('characters', () => {
    const open = () => {
      menus.showMain();
      byText(menus.el, STR.menu.play).click();
      standard();
    };

    it('shows the soldier picked: name, starting gun and the kind of weapons, no other gun named', () => {
      open();
      const tiles = [...menus.el.querySelectorAll<HTMLButtonElement>('.character-tile')];
      expect(tiles.map((b) => [b.dataset.character, b.getAttribute('aria-pressed')])).toEqual([['soldier', 'true']]);
      expect(menus.el.querySelector('.character-name')?.textContent).toBe('Soldier');
      expect(menus.el.querySelector('.character-start')?.textContent).toBe('Glock 17');
      expect(menus.el.querySelector('.character-set')?.textContent).toBe('Modern firearms');
      // Which guns there are is for the run to show (Eren, 2026-12-23).
      const says = menus.el.querySelector('.character-detail')!.innerHTML;
      for (const g of CHARACTERS.soldier.weapons) {
        if (g !== CHARACTERS.soldier.startingGun) expect(says).not.toContain(STR.upgrades[g].name);
      }
      // A returning player goes on with one tap.
      expect(document.activeElement).toBe(byText(menus.el, STR.characters.choose));
    });

    it('keeps the pick, draws the picture it is given, and says it all in Turkish too', () => {
      const other = new Menus(parent, { actions: { play() {}, resume() {}, retry() {}, mainMenu() {} }, settings, isTouch: () => false, portrait: (id) => `data:${id}` });
      settings.update({ lang: 'tr' });
      other.showCharacters(() => {});
      expect(other.el.querySelector('h2')?.textContent).toBe('KARAKTERLER');
      expect(other.el.querySelector('.character-name')?.textContent).toBe('Asker');
      expect(other.el.querySelector('.character-set')?.textContent).toBe('Modern ateşli silahlar');
      expect(other.el.querySelector('.character-portrait img')?.getAttribute('src')).toBe('data:soldier');
      other.el.querySelector<HTMLButtonElement>('.character-tile')!.click();
      expect(settings.get().character).toBe('soldier');
    });

    it('opened before the models have loaded, gets its pictures when they come and keeps the focus', () => {
      let loaded = false;
      const picture = (id: string) => (loaded ? `data:${id}` : null);
      const early = new Menus(parent, { actions: { play() {}, resume() {}, retry() {}, mainMenu() {} }, settings, isTouch: () => false, portrait: picture, thumbnail: picture });
      early.showCharacters(() => {});
      expect(early.el.querySelector('.character-portrait img')).toBeNull();
      const tile = early.el.querySelector<HTMLButtonElement>('.character-tile')!;
      tile.focus();
      loaded = true;
      early.picturesReady();
      expect(early.el.querySelector('.character-portrait img')?.getAttribute('src')).toBe('data:soldier');
      expect(early.el.querySelector('.character-start img')?.getAttribute('src')).toBe('data:pistol');
      expect((document.activeElement as HTMLElement).dataset.character).toBe('soldier');
      // A screen that lacks nothing is left as it is.
      const portrait = early.el.querySelector('.character-portrait');
      early.picturesReady();
      expect(early.el.querySelector('.character-portrait')).toBe(portrait);
    });
  });

  describe('maps (Y6)', () => {
    it('CHOOSE MAP opens the maps: one card with its picture, name and the options picked, and the options button under it', () => {
      menus.showMain();
      byText(menus.el, STR.menu.play).click();
      standard();
      byText(menus.el, STR.characters.choose).click();
      const cards = [...menus.el.querySelectorAll<HTMLButtonElement>('.map-card')];
      expect(cards.map((c) => c.dataset.map)).toEqual(['cinderfall']);
      const card = cards[0]!;
      const art = card.querySelector<HTMLImageElement>('img.map-art');
      expect(art?.getAttribute('src')).toBe(MAP_ART.cinderfall.picture);
      expect(art?.alt).toBe(STR.maps.picture('Cinderfall'));
      expect(card.querySelector('.map-card-name')?.textContent).toBe('Cinderfall');
      expect(card.querySelector('.map-card-picked')?.textContent).toBe(STR.maps.picked(STR.maps.times.day, STR.maps.difficulties.normal, false));
      expect(card.getAttribute('aria-label')).toBe(STR.maps.playOn('Cinderfall'));
      expect(menus.el.querySelector('.map-options-open')?.textContent).toBe(STR.maps.options);
      expect(document.activeElement).toBe(card);
    });

    it('stands the map’s own blurred picture behind the maps and their options, not the 3D city', () => {
      const backdrop = () => menus.el.querySelector<HTMLElement>('.screen')!.style.getPropertyValue('--map-backdrop');
      menus.showMaps(() => menus.showMain());
      expect(backdrop()).toContain(MAP_ART.cinderfall.backdrop);
      menus.el.querySelector<HTMLButtonElement>('.map-options-open')!.click();
      expect(backdrop()).toContain(MAP_ART.cinderfall.backdrop);
      byText(menus.el, STR.menu.back).click();
      byText(menus.el, STR.menu.back).click();
      expect(backdrop()).toBe('');
    });

    it('turns the picture and its backdrop to night with the time picked, at once', () => {
      const time = () => menus.el.querySelector<HTMLElement>('.screen')!.dataset.time;
      menus.showMaps(() => menus.showMain());
      expect(time()).toBe('day');
      menus.el.querySelector<HTMLButtonElement>('.map-options-open')!.click();
      menus.el.querySelector<HTMLButtonElement>('[data-key="map-time:night"]')!.click();
      expect(time()).toBe('night');
      byText(menus.el, STR.menu.back).click();
      expect(time()).toBe('night');
    });

    it('a tap on the map starts the run with the menu sound', () => {
      menus.showMaps(() => {});
      menus.el.querySelector<HTMLButtonElement>('.map-card')!.click();
      expect(calls).toEqual(['sound', 'play']);
      expect(settings.get().map).toBe('cinderfall');
    });

    it('BACK goes to the characters, to the two kinds of run, and to the main menu', () => {
      menus.showMain();
      byText(menus.el, STR.menu.play).click();
      standard();
      byText(menus.el, STR.characters.choose).click();
      byText(menus.el, STR.menu.back).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.characters.title);
      byText(menus.el, STR.menu.back).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.modes.title);
      byText(menus.el, STR.menu.back).click();
      expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);
    });

    it('the button under the map opens the map’s options: day or night and four difficulties, each saying what it changes', () => {
      menus.showMaps(() => {});
      menus.el.querySelector<HTMLButtonElement>('.map-options-open')!.click();
      expect(menus.el.querySelector('h2')?.textContent).toBe('Cinderfall');
      const options = (key: string) => [...menus.el.querySelectorAll<HTMLButtonElement>(`[data-option="${key}"] [role="radio"]`)];
      expect(options('time').map((b) => b.textContent)).toEqual(['Day', 'Night']);
      expect(options('difficulty').map((b) => b.textContent)).toEqual(['Easy', 'Normal', 'Hard', 'Nightmare']);
      const hint = (k: string) => menus.el.querySelector(`[data-hint="${k}"]`)?.textContent;
      expect(hint('time')).toBe(STR.maps.dayHint);
      expect(hint('difficulty')).toBe(STR.maps.normalHint);
      options('time')[1]!.click();
      expect(settings.get().timeOfDay).toBe('night');
      expect(hint('time')).toBe('Orbs give 30% more XP, but you see only a cone ahead: the sides and the back are dark.');
      options('difficulty')[3]!.click();
      expect(settings.get().difficulty).toBe('nightmare');
      expect(hint('difficulty')).toBe('Zombie health +80%, damage +70%, attack speed +30%, move speed +15%, numbers +45%.');
      options('difficulty')[0]!.click();
      expect(hint('difficulty')).toBe('Zombie health \u221225%, damage \u221230%, attack speed \u221210%, move speed \u22128%, numbers \u221215%.');
      expect(options('difficulty')[0]!.getAttribute('aria-checked')).toBe('true');
      // Back on the maps, the card shows what was picked.
      byText(menus.el, STR.menu.back).click();
      expect(menus.el.querySelector('.map-card-picked')?.textContent).toBe(STR.maps.picked('Night', 'Easy', false));
    });

    it('says it all in Turkish too', () => {
      settings.update({ lang: 'tr', difficulty: 'hard', timeOfDay: 'night' });
      menus.showMaps(() => {});
      expect(menus.el.querySelector('h2')?.textContent).toBe('HARİTALAR');
      expect(menus.el.querySelector('.map-card-picked')?.textContent).toBe('Gece · Zor');
      menus.el.querySelector<HTMLButtonElement>('.map-options-open')!.click();
      expect(menus.el.querySelector('[data-hint="difficulty"]')?.textContent).toBe(
        'Zombi canı +%35, hasarı +%30, saldırı hızı +%15, hareket hızı +%8, sayısı +%20.',
      );
    });
  });

  it('goes to the settings and back to where it came from', () => {
    menus.showMain();
    byText(menus.el, STR.menu.settings).click();
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.settings.title);
    byText(menus.el, STR.menu.back).click();
    expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);

    menus.showPause(RUN);
    byText(menus.el, STR.menu.settings).click();
    byText(menus.el, STR.menu.back).click();
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
  });

  it('explains the controls for the device in hand', () => {
    menus.showMain();
    byText(menus.el, STR.menu.howTo).click();
    expect(menus.el.textContent).toContain(STR.howTo.desktop[1]);
    byText(menus.el, STR.menu.back).click();
    touch = true;
    byText(menus.el, STR.menu.howTo).click();
    expect(menus.el.textContent).toContain(STR.howTo.touch[1]);
    expect(menus.el.textContent).not.toContain(STR.howTo.desktop[1]);
  });

  it('pauses with resume, stats, settings, the wiki and main menu', () => {
    menus.showPause(RUN);
    expect(buttons(menus.el).map((b) => b.textContent)).toEqual([
      STR.menu.resume,
      STR.menu.stats,
      STR.menu.settings,
      STR.menu.wiki,
      STR.menu.mainMenu,
    ]);
    byText(menus.el, STR.menu.resume).click();
    byText(menus.el, STR.menu.mainMenu).click();
    expect(calls).toEqual(['sound', 'resume', 'sound', 'mainMenu']);
  });

  it('changes every setting from its control and shows the current choice', () => {
    menus.showSettings(() => calls.push('back'));
    const radio = (label: string) =>
      [...menus.el.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((b) => b.textContent === label)!;
    expect(radio(STR.settings.aimAuto).getAttribute('aria-checked')).toBe('true');
    expect(menus.el.textContent).toContain(STR.settings.aimAutoHint);
    radio(STR.settings.aimManual).click();
    expect(settings.get().aimMode).toBe('manual');
    expect(radio(STR.settings.aimManual).getAttribute('aria-checked')).toBe('true');
    expect(radio(STR.settings.aimAuto).getAttribute('aria-checked')).toBe('false');
    expect(menus.el.textContent).toContain(STR.settings.aimManualHintDesktop);

    const volume = menus.el.querySelector<HTMLInputElement>('input[type="range"]')!;
    volume.value = '35';
    volume.dispatchEvent(new Event('input'));
    expect(settings.get().volume).toBeCloseTo(0.35, 5);

    const sw = (label: string) => menus.el.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${label}"]`)!;
    sw(STR.settings.mute).click();
    expect(settings.get().muted).toBe(true);
    expect(sw(STR.settings.mute).getAttribute('aria-checked')).toBe('true');
    sw(STR.settings.showFps).click();
    expect(settings.get().showFps).toBe(true);
    expect(menus.el.textContent).toContain(STR.settings.extraInfo);
    expect(menus.el.textContent).toContain(STR.settings.extraInfoHint);
    expect(sw(STR.settings.extraInfo).getAttribute('aria-checked')).toBe('true');
    sw(STR.settings.extraInfo).click();
    expect(settings.get().extraInfo).toBe(false);
    expect(sw(STR.settings.extraInfo).getAttribute('aria-checked')).toBe('false');

    radio(STR.settings.qualityLow).click();
    expect(settings.get().quality).toBe('low');

    byText(menus.el, STR.menu.back).click();
    expect(calls).toContain('back');
  });

  it('names the mute switch and reads the volume out', () => {
    menus.showSettings(() => undefined);
    const mute = menus.el.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${STR.settings.mute}"]`)!;
    // the switch beside the slider says what it does, never a bare "off"
    expect(mute.textContent).toBe(STR.settings.mute);
    mute.click();
    expect(mute.textContent).toBe(STR.settings.mute);
    const readout = menus.el.querySelector('output.slider-value')!;
    expect(readout.textContent).toBe('80');
    settings.update({ volume: 0.35 });
    expect(readout.textContent).toBe('35');
    const fps = menus.el.querySelector<HTMLButtonElement>(`[role="switch"][aria-label="${STR.settings.showFps}"]`)!;
    expect(fps.textContent).toBe(STR.settings.off);
  });

  it('follows settings changed elsewhere while open', () => {
    menus.showSettings(() => undefined);
    settings.update({ volume: 0.2, aimMode: 'manual' });
    expect(menus.el.querySelector<HTMLInputElement>('input[type="range"]')!.value).toBe('20');
    const manual = [...menus.el.querySelectorAll('[role="radio"]')].find((b) => b.textContent === STR.settings.aimManual)!;
    expect(manual.getAttribute('aria-checked')).toBe('true');
  });

  it('reports a won run with its time, kills and level', () => {
    menus.showResult(result('victory', 642, 812, 23));
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.victory);
    expect(menus.el.textContent).toContain(STR.result.victorySub);
    const stats = [...menus.el.querySelectorAll('.stats dd')].map((d) => d.textContent);
    expect(stats).toEqual(['10:42', '812', '23']);
    expect(menus.el.querySelector('.screen')?.classList.contains('victory')).toBe(true);
    byText(menus.el, STR.menu.retry).click();
    expect(calls).toEqual(['sound', 'retry']);
  });

  it('reports a lost run and offers the main menu', () => {
    menus.showResult(result('defeat', 75, 40, 3));
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.defeat);
    expect(menus.el.textContent).toContain(STR.result.defeatSub);
    byText(menus.el, STR.menu.mainMenu).click();
    expect(calls).toEqual(['sound', 'mainMenu']);
  });

  it('takes Escape as the back button in sub-screens only', () => {
    menus.showPause(RUN);
    expect(menus.escape()).toBe(false);
    byText(menus.el, STR.menu.settings).click();
    expect(menus.escape()).toBe(true);
    expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
    menus.showMain();
    byText(menus.el, STR.menu.howTo).click();
    expect(menus.escape()).toBe(true);
    expect(menus.el.querySelector('h1')?.textContent).toBe(STR.gameTitle);
    expect(menus.escape()).toBe(false);
  });

  describe('stats', () => {
    const S = STR.stats;

    it('opens from the pause and goes back to it', () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.stats).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(S.title);
      expect(document.activeElement).toBe(byText(menus.el, STR.menu.back));
      byText(menus.el, STR.menu.back).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
      expect(calls).toEqual(['sound', 'sound']);
    });

    it('takes Escape back to the pause', () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.stats).click();
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
    });

    it('shows damage as its base, the boost and the value in play (the Glock 4 example)', () => {
      menus.showStats({ ...RUN, player: { ...RUN.player, levels: { ...RUN.player.levels, damage: 0 } } }, () => {});
      expect(menus.el.querySelector('[data-stat="damage"] .stat-name')?.textContent).toBe(S.names.damage);
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Base', '10'],
        ['source', 'Glock 17 LV 4', '+50%'],
        ['total', 'Total boost', '+50%'],
        ['value', '15'],
      ]);
    });

    it('splits a boost by where it comes from and adds it up', () => {
      menus.showStats(RUN, () => {});
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Base', '10'],
        ['source', 'Glock 17 LV 4', '+50%'],
        ['source', 'Damage LV 2', '+20%'],
        ['total', 'Total boost', '+70%'],
        ['value', '17'],
      ]);
      // 1.6 shots a second, +26% from the Glock, +8% from one attack speed pick.
      expect(statRows(menus.el, 'fireRate')).toEqual([
        ['base', 'Base', '1.6/s'],
        ['source', 'Glock 17 LV 4', '+26%'],
        ['source', 'Attack Speed LV 1', '+8%'],
        ['total', 'Total boost', '+34%'],
        ['value', '2.14/s'],
      ]);
      // Health adds points, not a percentage: 20 + 20 + 25.
      expect(statRows(menus.el, 'maxHp')).toEqual([
        ['base', 'Base', '100'],
        ['source', 'Health LV 3', '+65'],
        ['total', 'Total boost', '+65'],
        ['value', '165'],
      ]);
    });

    it('says when nothing raises a value', () => {
      menus.showStats(RUN, () => {});
      expect(statRows(menus.el, 'moveSpeed')).toEqual([
        ['base', 'Base', '5 m/s'],
        ['none', 'Boost', 'none'],
        ['value', '5 m/s'],
      ]);
      expect(statRows(menus.el, 'range')).toEqual([
        ['base', 'Base', '9 m'],
        ['none', 'Boost', 'none'],
        ['value', '9 m'],
      ]);
      // The magazine and the reload: no upgrade changes them.
      expect(statRows(menus.el, 'magazine')).toEqual([
        ['base', 'Base', '17 rounds'],
        ['none', 'Boost', 'none'],
        ['value', '17 rounds'],
      ]);
      expect(statRows(menus.el, 'reloadTime')).toEqual([
        ['base', 'Base', '1.4 s'],
        ['none', 'Boost', 'none'],
        ['value', '1.4 s'],
      ]);
      // The aim turn speed: the Glock turns at the base rate, and nothing raises it.
      expect(statRows(menus.el, 'turnSpeed')).toEqual([
        ['base', 'Base', '688°/s'],
        ['none', 'Boost', 'none'],
        ['value', '688°/s'],
      ]);
      // Nine values, and from beta 1.1 the survivor's crit chance and dodge (A2, A3): eleven rows.
      expect(menus.el.querySelectorAll('[data-stat]').length).toBe(11);
    });

    it('lists the dual pistols under the upgrades once taken, as taken once, and never before (X7)', () => {
      menus.showStats(RUN, () => {});
      expect(menus.el.querySelector('[data-attachment]')).toBeNull();
      menus.showStats({ ...RUN, player: { ...RUN.player, attachments: { dualPistols: true, militaryDrum: false, speedloader: false, revive: false, explosiveBullets: false, napalm: false } } }, () => {});
      const li = menus.el.querySelector<HTMLElement>('.upgrade-list [data-attachment="dualPistols"]')!;
      const S = stringsFor('en');
      expect(li.querySelector('.upgrade-name')?.textContent).toBe(S.attachments.dualPistols.name);
      expect(li.querySelector('.upgrade-kind')?.textContent).toBe(S.attachments.dualPistols.kind);
      expect(li.querySelector('.upgrade-level')?.textContent).toBe(S.levelUp.once);
      expect(li.querySelector('.upgrade-effect')?.textContent).toBe(attachmentDesc(S, 'dualPistols'));
      expect(li.querySelector('.ladder')).toBeNull();
      // Last, after the upgrades.
      expect(menus.el.querySelector('.upgrade-list')!.lastElementChild).toBe(li);
    });

    it('lists the drum as resting while the rifle is not owned, and working once it is (beta 1.0, Q2)', () => {
      const S = stringsFor('en');
      const withDrum = { ...RUN.player, attachments: { dualPistols: false, militaryDrum: true, speedloader: false, revive: false, explosiveBullets: false, napalm: false } };
      menus.showStats({ ...RUN, player: withDrum }, () => {});
      const resting = menus.el.querySelector<HTMLElement>('[data-attachment="militaryDrum"]')!;
      expect(resting.classList.contains('resting')).toBe(true);
      expect(resting.querySelector('.upgrade-effect')?.textContent).toBe(S.stats.attachmentResting('M4A1 Carbine'));
      menus.showStats({ ...RUN, player: { ...withDrum, levels: { ...withDrum.levels, rifle: 1 } } }, () => {});
      const working = menus.el.querySelector<HTMLElement>('[data-attachment="militaryDrum"]')!;
      expect(working.classList.contains('resting')).toBe(false);
      expect(working.querySelector('.upgrade-effect')?.textContent).toBe(attachmentDesc(S, 'militaryDrum'));
    });

    it('lists every upgrade taken with its level and what it has added, and nothing never picked (V2)', () => {
      menus.showStats(RUN, () => {});
      const items = [...menus.el.querySelectorAll<HTMLElement>('.upgrade')];
      // Move speed was never picked: no row, no "LV 0" giving the card away.
      expect(items.map((li) => li.dataset.upgrade)).toEqual(['pistol', 'damage', 'attackSpeed', 'hp']);
      expect(menus.el.querySelector('[data-upgrade="move"]')).toBeNull();
      expect(menus.el.querySelector('.upgrade-list')?.textContent).not.toContain('LV 0');
      const text = (li: Element, cls: string) => li.querySelector(`.${cls}`)?.textContent;
      const pistol = items[0]!;
      expect(text(pistol, 'upgrade-name')).toBe('Glock 17');
      expect(text(pistol, 'upgrade-kind')).toBe('Pistol');
      expect(text(pistol, 'upgrade-level')).toBe('LV 4/10');
      expect(text(pistol, 'upgrade-effect')).toBe('Damage +50%, Fire rate +26%');
      expect(text(items[3]!, 'upgrade-effect')).toBe('Max health +65');
    });

    it('at the start of a run lists only the Glock', () => {
      menus.showStats({ ...RUN, player: { ...RUN.player, levels: { pistol: 1, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 0, attackSpeed: 0, hp: 0, move: 0, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 } } }, () => {});
      expect([...menus.el.querySelectorAll<HTMLElement>('.upgrade')].map((li) => li.dataset.upgrade)).toEqual(['pistol']);
    });

    it('names the gun in the hands at the top of the run', () => {
      menus.showStats(RUN, () => {});
      expect(menus.el.querySelector('[data-tally="weapon"] dt')?.textContent).toBe(S.weapon);
      expect(menus.el.querySelector('[data-tally="weapon"] dd')?.textContent).toBe('Glock 17');
    });

    describe('the gun list over the values (W1)', () => {
      const BOTH: StatsSource = { ...RUN, player: { ...RUN.player, weapon: 'pistol', levels: { ...RUN.player.levels, rifle: 2 } } };
      const select = () => menus.el.querySelector<HTMLSelectElement>('select.gun-select')!;
      /** Picks as a player does: the list takes the focus, then its value changes. */
      const pick = (id: string) => {
        select().focus();
        select().value = id;
        select().dispatchEvent(new Event('change'));
      };

      it('lists the guns owned, with the one in the hands chosen', () => {
        menus.showStats(BOTH, () => {});
        expect([...select().options].map((o) => [o.value, o.textContent])).toEqual([
          ['pistol', 'Glock 17'],
          ['rifle', 'M4A1 Carbine'],
        ]);
        expect(select().value).toBe('pistol');
        expect(select().getAttribute('aria-label')).toBe(S.gunPick);
      });

      it('with only the pistol owned, offers only the pistol', () => {
        menus.showStats(RUN, () => {});
        expect([...select().options].map((o) => o.value)).toEqual(['pistol']);
      });

      it('picking a gun shows all its values with every upgrade it gets, and keeps the pick on a language change', () => {
        menus.showStats(BOTH, () => {});
        expect(statRows(menus.el, 'damage')[0]).toEqual(['base', 'Base', '10']);
        pick('rifle');
        expect(calls).toContain('sound');
        expect(select().value).toBe('rifle');
        // 14 damage, rifle level 2 (+22.5%) and two damage passives (+20%): 19.95, shown as 20.
        expect(statRows(menus.el, 'damage')).toEqual([
          ['base', 'Base', '14'],
          ['source', 'M4A1 Carbine LV 2', '+23%'],
          ['source', 'Damage LV 2', '+20%'],
          ['total', 'Total boost', '+43%'],
          ['value', '20'],
        ]);
        expect(statRows(menus.el, 'magazine')[0]).toEqual(['base', 'Base', '30 rounds']);
        expect(document.activeElement).toBe(select());
        // The tally still names the gun in the hands.
        expect(menus.el.querySelector('[data-tally="weapon"] dd')?.textContent).toBe('Glock 17');
        settings.update({ lang: 'tr' });
        expect(select().value).toBe('rifle');
        expect(statRows(menus.el, 'magazine')[0]![2]).toBe('30 mermi');
      });

      it('counts the rocket launcher\u2019s load in rockets, the pistol\u2019s in rounds (B3)', () => {
        const ROCKETS: StatsSource = {
          ...RUN,
          player: { ...RUN.player, weapon: 'rocket', levels: { ...RUN.player.levels, rocket: 1 } },
        };
        menus.showStats(ROCKETS, () => {});
        expect(statRows(menus.el, 'magazine')[0]).toEqual(['base', 'Base', '1 rocket']);
        expect(statRows(menus.el, 'magazine').at(-1)).toEqual(['value', '1 rocket']);
        pick('pistol');
        expect(statRows(menus.el, 'magazine')[0]).toEqual(['base', 'Base', '17 rounds']);
        pick('rocket');
        settings.update({ lang: 'tr' });
        expect(statRows(menus.el, 'magazine')[0]![2]).toBe('1 roket');
      });

      it('picking a gun changes only the values: the list, the rest of the screen and its scroll stay (A7)', () => {
        menus.showStats(BOTH, () => {});
        const screen = menus.el.querySelector<HTMLElement>('.screen')!;
        const list = select();
        const tally = menus.el.querySelector('[data-tally="weapon"]');
        const upgrades = menus.el.querySelector('.upgrade-list');
        screen.scrollTop = 240;
        const scrolled = screen.scrollTop;
        pick('rifle');
        // The very same list element: a phone's picker stays beside it (Eren's recording).
        expect(select()).toBe(list);
        expect(menus.el.querySelector('.screen')).toBe(screen);
        expect(menus.el.querySelector('[data-tally="weapon"]')).toBe(tally);
        expect(menus.el.querySelector('.upgrade-list')).toBe(upgrades);
        expect(screen.scrollTop).toBe(scrolled);
        expect(statRows(menus.el, 'damage')[0]).toEqual(['base', 'Base', '14']);
        pick('pistol');
        expect(select()).toBe(list);
        expect(statRows(menus.el, 'damage')[0]).toEqual(['base', 'Base', '10']);
      });
    });

    describe('values as rows (A6)', () => {
      const line = (stat: string) => menus.el.querySelector<HTMLElement>(`[data-stat="${stat}"]`)!;
      const head = (stat: string) => line(stat).querySelector<HTMLButtonElement>('.stat-line-head')!;
      const detail = (stat: string) => line(stat).querySelector<HTMLElement>('.stat-detail')!;

      it('each row is the name and the value in play, its details closed until tapped', () => {
        menus.showStats(RUN, () => {});
        expect(head('damage').querySelector('.stat-name')?.textContent).toBe(S.names.damage);
        expect(head('damage').querySelector('.stat-value')?.textContent).toBe('17');
        expect(detail('damage').hidden).toBe(true);
        expect(head('damage').getAttribute('aria-expanded')).toBe('false');
        expect(head('damage').getAttribute('aria-controls')).toBe(detail('damage').id);
        head('damage').click();
        expect(calls).toContain('sound');
        expect(detail('damage').hidden).toBe(false);
        expect(head('damage').getAttribute('aria-expanded')).toBe('true');
        expect(line('damage').classList.contains('open')).toBe(true);
        head('damage').click();
        expect(detail('damage').hidden).toBe(true);
        expect(head('damage').getAttribute('aria-expanded')).toBe('false');
      });

      it('a row opened stays open when another gun is picked and when the screen is drawn again', () => {
        const both: StatsSource = { ...RUN, player: { ...RUN.player, levels: { ...RUN.player.levels, rifle: 2 } } };
        menus.showStats(both, () => {});
        head('damage').click();
        const sel = menus.el.querySelector<HTMLSelectElement>('select.gun-select')!;
        sel.value = 'rifle';
        sel.dispatchEvent(new Event('change'));
        expect(detail('damage').hidden).toBe(false);
        settings.update({ lang: 'tr' });
        expect(detail('damage').hidden).toBe(false);
        expect(detail('fireRate').hidden).toBe(true);
      });

      it('colours a value green above its base and red below it, and the other way round for a reload (data-trend)', () => {
        menus.showStats(RUN, () => {});
        // The Glock at level 4 with two damage picks: better than its base.
        expect(line('damage').dataset.trend).toBe('better');
        expect(line('damage').classList.contains('better')).toBe(true);
        // Nothing raises the move speed: as its base.
        expect(line('moveSpeed').dataset.trend).toBe('same');
        // A cheat that takes damage away: worse.
        const cheats = noCheats();
        cheats.damagePct = -1;
        menus.showStats({ ...RUN, cheats }, () => {});
        expect(line('damage').dataset.trend).toBe('worse');
      });

      it('a shell loaded faster by the Speedloader is better: less is better for a loading time', () => {
        const shotgun: StatsSource = {
          ...RUN,
          player: {
            ...RUN.player,
            weapon: 'shotgun',
            levels: { ...RUN.player.levels, shotgun: 1 },
            attachments: { dualPistols: false, militaryDrum: false, speedloader: true, revive: false, explosiveBullets: false, napalm: false },
          },
        };
        menus.showStats(shotgun, () => {});
        expect(line('shellTime').dataset.trend).toBe('better');
        expect(statRows(menus.el, 'shellTime')).toEqual([
          ['base', 'Base', '0.5 s a shell'],
          ['source', 'Speedloader', '\u22120.25 s'],
          ['total', 'Total boost', '\u22120.25 s'],
          ['value', '0.25 s a shell'],
        ]);
      });

      it('shows the weight of the gun in the hands as a move-speed source, so the move speed reads red (B6)', () => {
        const rifle: StatsSource = {
          ...RUN,
          player: { ...RUN.player, weapon: 'rifle', levels: { ...RUN.player.levels, rifle: 1 } },
        };
        menus.showStats(rifle, () => {});
        expect(line('moveSpeed').dataset.trend).toBe('worse');
        expect(statRows(menus.el, 'moveSpeed')).toEqual([
          ['base', 'Base', '5 m/s'],
          ['source', 'Weight M4A1 Carbine', '\u22126%'],
          ['total', 'Total boost', '\u22126%'],
          ['value', '4.7 m/s'],
        ]);
        settings.update({ lang: 'tr' });
        expect(statRows(menus.el, 'moveSpeed')[1]).toEqual(['source', 'Ağırlık M4A1 Karabina', '\u2212%6']);
        // The pistol weighs nothing: no source, the move speed as its base.
        settings.update({ lang: 'en' });
        menus.showStats(RUN, () => {});
        expect(statRows(menus.el, 'moveSpeed')[1]).toEqual(['none', 'Boost', 'none']);
      });

      it('lists crit chance and dodge from the start, as percentages, with a card as a point source', () => {
        menus.showStats({ ...RUN, player: { ...RUN.player, levels: { ...RUN.player.levels, crit: 2, dodge: 1 } } }, () => {});
        expect(statRows(menus.el, 'critChance')).toEqual([
          ['base', 'Base', '5%'],
          ['source', 'Critical Hit LV 2', '+10%'],
          ['total', 'Total boost', '+10%'],
          ['value', '15%'],
        ]);
        expect(statRows(menus.el, 'dodge')).toEqual([
          ['base', 'Base', '5%'],
          ['source', 'Dodge LV 1', '+4%'],
          ['total', 'Total boost', '+4%'],
          ['value', '9%'],
        ]);
        expect(menus.el.querySelector('[data-upgrade="crit"] .upgrade-effect')?.textContent).toBe('Crit chance +10%');
      });
    });

    describe('with the M4A1 Carbine in the hands', () => {
      const RIFLE_RUN: StatsSource = { ...RUN, player: { ...RUN.player, weapon: 'rifle', levels: { ...RUN.player.levels, rifle: 4 } } };
      const PISTOL_BACK_OUT: StatsSource = { ...RIFLE_RUN, player: { ...RIFLE_RUN.player, weapon: 'pistol' } };

      it('shows Piercing with the rifle once it is taken, and never with the pistol (X3)', () => {
        menus.showStats(RIFLE_RUN, () => {});
        expect(menus.el.querySelector('[data-stat="pierce"]')).toBeNull();
        const pierced: StatsSource = { ...RIFLE_RUN, player: { ...RIFLE_RUN.player, levels: { ...RIFLE_RUN.player.levels, piercing: 2 } } };
        menus.showStats(pierced, () => {});
        expect(statRows(menus.el, 'pierce')).toEqual([
          ['base', 'Base', '0 zombies'],
          ['source', 'Piercing LV 2', '+2'],
          ['total', 'Total boost', '+2'],
          ['value', '2 zombies'],
        ]);
        menus.showStats({ ...pierced, player: { ...pierced.player, weapon: 'pistol' } }, () => {});
        expect(menus.el.querySelector('[data-stat="pierce"]')).toBeNull();
        const row = menus.el.querySelector('[data-upgrade="piercing"]');
        expect(row?.querySelector('.upgrade-name')?.textContent).toBe('Piercing');
        expect(row?.textContent).toContain('+2');
      });

      it('names the rifle as the weapon', () => {
        menus.showStats(RIFLE_RUN, () => {});
        expect(menus.el.querySelector('[data-tally="weapon"] dd')?.textContent).toBe('M4A1 Carbine');
      });

      it('starts damage from the rifle base and credits the rifle level', () => {
        menus.showStats(RIFLE_RUN, () => {});
        // 14 damage, +75% from rifle level 4 (22.5 + 22.5 + 30), +20% from two damage picks.
        expect(statRows(menus.el, 'damage')).toEqual([
          ['base', 'Base', '14'],
          ['source', 'M4A1 Carbine LV 4', '+75%'],
          ['source', 'Damage LV 2', '+20%'],
          ['total', 'Total boost', '+95%'],
          ['value', '27.3'],
        ]);
        expect(statRows(menus.el, 'range')[0]).toEqual(['base', 'Base', '12 m']);
        expect(statRows(menus.el, 'magazine')[0]).toEqual(['base', 'Base', '30 rounds']);
        expect(statRows(menus.el, 'reloadTime')[0]).toEqual(['base', 'Base', '1.6 s']);
      });

      it('lists the rifle in the hands after the pistol on the belt', () => {
        menus.showStats(RIFLE_RUN, () => {});
        const items = [...menus.el.querySelectorAll<HTMLElement>('.upgrade')];
        expect(items.map((li) => li.dataset.upgrade)).toEqual(['pistol', 'rifle', 'damage', 'attackSpeed', 'hp']);
        const pistol = items[0]!;
        expect(pistol.classList.contains('stowed')).toBe(true);
        expect(pistol.querySelector('.upgrade-slot')?.textContent).toBe('On the belt');
        expect(pistol.querySelector('.upgrade-level')?.textContent).toBe('LV 4/10');
        expect(pistol.querySelector('.upgrade-effect')?.textContent).toBe('Damage +50%, Fire rate +26%');
        const rifle = items[1]!;
        expect(rifle.classList.contains('stowed')).toBe(false);
        expect(rifle.querySelector('.upgrade-slot')?.textContent).toBe('In the hands');
        expect(rifle.querySelector('.upgrade-name')?.textContent).toBe('M4A1 Carbine');
        expect(rifle.querySelector('.upgrade-kind')?.textContent).toBe('Rifle');
        expect(rifle.querySelector('.upgrade-effect')?.textContent).toBe('Damage +75%, Fire rate +39%');
        expect(items[2]!.querySelector('.upgrade-slot')).toBeNull();
      });

      it('with the pistol taken back out, counts the pistol and shows the rifle on the back', () => {
        menus.showStats(PISTOL_BACK_OUT, () => {});
        expect(menus.el.querySelector('[data-tally="weapon"] dd')?.textContent).toBe('Glock 17');
        expect(statRows(menus.el, 'damage')[0]).toEqual(['base', 'Base', '10']);
        expect(statRows(menus.el, 'magazine')[0]).toEqual(['base', 'Base', '17 rounds']);
        const rifle = menus.el.querySelector<HTMLElement>('[data-upgrade="rifle"]')!;
        expect(rifle.classList.contains('stowed')).toBe(true);
        expect(rifle.querySelector('.upgrade-slot')?.textContent).toBe('On the back');
      });

      it('names the places in Turkish too', () => {
        settings.update({ lang: 'tr' });
        menus.showStats(RIFLE_RUN, () => {});
        expect(menus.el.querySelector('[data-upgrade="pistol"] .upgrade-slot')?.textContent).toBe('Belde');
        expect(menus.el.querySelector('[data-upgrade="rifle"] .upgrade-slot')?.textContent).toBe('Elde');
        menus.showStats(PISTOL_BACK_OUT, () => {});
        expect(menus.el.querySelector('[data-upgrade="rifle"] .upgrade-slot')?.textContent).toBe('Sırtta');
      });
    });

    it('notes that the starting Glock has added nothing yet', () => {
      menus.showStats({ ...RUN, player: { ...RUN.player, levels: { pistol: 1, rifle: 0, shotgun: 0, sniper: 0, minigun: 0, rocket: 0, flamethrower: 0, damage: 0, attackSpeed: 0, hp: 0, move: 0, piercing: 0, pickup: 0, xpGain: 0, regen: 0, range: 0, crit: 0, dodge: 0 } } }, () => {});
      const pistol = menus.el.querySelector('[data-upgrade="pistol"]')!;
      expect(pistol.querySelector('.upgrade-effect')?.textContent).toBe(S.noBoostYet);
    });

    it('sums up the run so far', () => {
      menus.showStats(RUN, () => {});
      const tally = Object.fromEntries(
        [...menus.el.querySelectorAll<HTMLElement>('[data-tally]')].map((d) => [
          d.dataset.tally,
          [d.querySelector('dt')?.textContent, d.querySelector('dd')?.textContent],
        ]),
      );
      expect(tally).toEqual({
        weapon: [S.weapon, 'Glock 17'],
        time: [S.time, '03:12'],
        kills: [S.kills, '54'],
        level: [S.level, '9'],
        xpCollected: [S.xpCollected, '130'],
        damageDealt: [S.damageDealt, '1,234'],
        damageTaken: [S.damageTaken, '60'],
        shotsFired: [S.shotsFired, '300'],
        hits: [S.hits, '210'],
        accuracy: [S.accuracy, '70%'],
        cratesOpened: [S.cratesOpened, '2'],
        dodges: [S.dodges, '0'],
        crits: [S.crits, '0'],
      });
    });

    it('lists a supply boost in force with the seconds it has left', () => {
      menus.showStats({ ...RUN, boosts: { damage: 11.4, attackSpeed: 0, xpGain: 0, freeze: 0 } }, () => {});
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Base', '10'],
        ['source', 'Glock 17 LV 4', '+50%'],
        ['source', 'Damage LV 2', '+20%'],
        ['source', 'Supply boost 12 s', '+50%'],
        ['total', 'Total boost', '+120%'],
        ['value', '22'],
      ]);
      expect(statRows(menus.el, 'fireRate').some(([, label]) => label?.startsWith('Supply'))).toBe(false);
    });

    it('shows no accuracy before the first shot', () => {
      menus.showStats({ ...RUN, tally: { ...RUN.tally, shotsFired: 0, hits: 0 } }, () => {});
      expect(menus.el.querySelector('[data-tally="accuracy"] dd')?.textContent).toBe('0%');
    });

    it('opens from the result screen and goes back to it', () => {
      menus.showResult(result('defeat', 75, 40, 3));
      expect(buttons(menus.el).map((b) => b.textContent)).toEqual([STR.menu.retry, STR.menu.stats, STR.menu.mainMenu]);
      byText(menus.el, STR.menu.stats).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(S.title);
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.result.defeat);
    });

    it('reads in Turkish, with Turkish numbers', () => {
      const TR = stringsFor('tr');
      settings.update({ lang: 'tr' });
      menus.showPause(RUN);
      byText(menus.el, TR.menu.stats).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.stats.title);
      expect(menus.el.querySelector('[data-stat="damage"] .stat-name')?.textContent).toBe('Hasar');
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Temel', '10'],
        ['source', 'Glock 17 SV 4', '+%50'],
        ['source', 'Hasar SV 2', '+%20'],
        ['total', 'Toplam artış', '+%70'],
        ['value', '17'],
      ]);
      expect(statRows(menus.el, 'fireRate').at(-1)).toEqual(['value', '2,14/sn']);
      expect(menus.el.querySelector('[data-tally="damageDealt"] dd')?.textContent).toBe('1.234');
      expect(menus.el.querySelector('[data-tally="accuracy"] dd')?.textContent).toBe('%70');
    });

    it('redraws in the new language while open and stays on the stats', () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.stats).click();
      settings.update({ lang: 'tr' });
      expect(menus.el.querySelector('h2')?.textContent).toBe(stringsFor('tr').stats.title);
      byText(menus.el, stringsFor('tr').menu.back).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(stringsFor('tr').menu.paused);
    });
  });

  describe('cheats (V3)', () => {
    const radio = (label: string) =>
      [...menus.el.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((b) => b.textContent === label)!;
    const openRun = () => new Run({ seed: 1, aimMode: 'manual', spawning: false, crates: false, chunks: chunksWith([]) });
    const cheatRow = (key: string) => menus.el.querySelector<HTMLElement>(`[data-cheat="${key}"]`)!;
    const value = (key: string) => cheatRow(key).querySelector('.step-value')?.textContent;
    const press = (key: string, dir: 'up' | 'down') =>
      cheatRow(key).querySelector<HTMLButtonElement>(`.step-btn.${dir}`)!.click();
    const flip = (key: string) => cheatRow(key).querySelector<HTMLButtonElement>('[role="switch"]')!.click();

    it('the settings end with a Cheats row, No by default; Yes and No set it', () => {
      menus.showSettings(() => {});
      const rows = [...menus.el.querySelectorAll('.settings .row-label')].map((l) => l.textContent);
      expect(rows.at(-1)).toBe(STR.settings.cheats);
      expect(menus.el.textContent).toContain(STR.settings.cheatsHint);
      expect(radio(STR.settings.no).getAttribute('aria-checked')).toBe('true');
      radio(STR.settings.yes).click();
      expect(settings.get().cheats).toBe(true);
      expect(radio(STR.settings.yes).getAttribute('aria-checked')).toBe('true');
      radio(STR.settings.no).click();
      expect(settings.get().cheats).toBe(false);
    });

    it('with the setting off, the pause menu has no Cheats button and the panel does not open', () => {
      menus.showPause(RUN);
      expect(buttons(menus.el).map((b) => b.textContent)).not.toContain(STR.menu.cheats);
      menus.showCheats(RUN, () => {});
      expect(menus.el.querySelector('.menu-cheats')).toBeNull();
    });

    it('with the setting on, the pause menu leads to the panel and back', () => {
      settings.update({ cheats: true });
      menus.showPause(RUN);
      expect(buttons(menus.el).map((b) => b.textContent)).toEqual([
        STR.menu.resume,
        STR.menu.stats,
        STR.menu.settings,
        STR.menu.cheats,
        STR.menu.wiki,
        STR.menu.mainMenu,
      ]);
      byText(menus.el, STR.menu.cheats).click();
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.cheats.title);
      expect(menus.escape()).toBe(true);
      expect(menus.el.querySelector('h2')?.textContent).toBe(STR.menu.paused);
    });

    it('a setting turned on from the pause menu brings the button when the pause menu comes back', () => {
      menus.showPause(RUN);
      byText(menus.el, STR.menu.settings).click();
      radio(STR.settings.yes).click();
      byText(menus.el, STR.menu.back).click();
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(STR.menu.cheats);
    });

    it('lists every cheat the panel offers', () => {
      settings.update({ cheats: true });
      menus.showCheats(openRun(), () => {});
      const keys = [...menus.el.querySelectorAll<HTMLElement>('[data-cheat]')].map((r) => r.dataset.cheat);
      expect(keys).toEqual([
        // Character
        'level',
        'damage',
        'fireRate',
        'turnSpeed',
        'range',
        'crit',
        'moveSpeed',
        'maxHp',
        'dodge',
        'pickup',
        'xpGain',
        'regen',
        'godMode',
        'heal',
        'infiniteAmmo',
        'guns',
        'attachments',
        // Game
        'gameSpeed',
        'crateRate',
        'loot',
        // Zombies, each kind with its values and its own cheat
        'walker:hp',
        'walker:damage',
        'walker:speed',
        'walker:attackSpeed',
        'spitter:hp',
        'spitter:damage',
        'spitter:speed',
        'spitter:attackSpeed',
        'spitter:spitSpeed',
        'runner:hp',
        'runner:damage',
        'runner:speed',
        'runner:attackSpeed',
        'runner:stealth',
        'exploder:hp',
        'exploder:damage',
        'exploder:speed',
        'exploder:oneShot',
        'tank:hp',
        'tank:damage',
        'tank:speed',
        'tank:attackSpeed',
        'tank:slam',
        'boss:hp',
        'boss:damage',
        'boss:speed',
        'boss:attackSpeed',
      ]);
      // No switch for any one gun (W2): one Guns row with a button.
      expect(cheatRow('guns').querySelector('[role="switch"]')).toBeNull();
      expect(cheatRow('guns').querySelector('button')?.textContent).toBe(STR.cheats.gunsOpen);
    });

    it('damage: + adds 50% to the run and − takes it back, then below zero', () => {
      settings.update({ cheats: true });
      const run = openRun();
      menus.showCheats(run, () => {});
      expect(value('damage')).toBe('0%');
      press('damage', 'up');
      expect(run.cheats.damagePct).toBe(CHEATS.damageStepPct);
      expect(value('damage')).toBe('+50%');
      expect(cheatRow('damage').querySelector('.stepper')?.classList.contains('changed')).toBe(true);
      press('damage', 'down');
      press('damage', 'down');
      expect(run.cheats.damagePct).toBe(-CHEATS.damageStepPct);
      expect(value('damage')).toBe('\u221250%');
      expect(calls.filter((c) => c === 'sound').length).toBe(3);
    });

    it('a held + or − keeps stepping, faster the longer it is held, and stops at the limit (Y3)', () => {
      vi.useFakeTimers();
      try {
        settings.update({ cheats: true });
        const run = openRun();
        menus.showCheats(run, () => {});
        const up = cheatRow('damage').querySelector<HTMLButtonElement>('.step-btn.up')!;
        up.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
        vi.advanceTimersByTime(1000);
        up.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
        up.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        // The step at 0.4 s and four more an eighth of a second apart; the click that ends the hold is none.
        expect(run.cheats.damagePct).toBeCloseTo(5 * CHEATS.damageStepPct, 10);
        expect(value('damage')).toBe('+250%');
        // A light tap is one step.
        up.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
        vi.advanceTimersByTime(80);
        up.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
        vi.advanceTimersByTime(5);
        up.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        vi.advanceTimersByTime(1000);
        expect(run.cheats.damagePct).toBeCloseTo(6 * CHEATS.damageStepPct, 10);
        // Held long enough, it reaches the limit and the button goes grey.
        up.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
        vi.advanceTimersByTime(10_000);
        expect(run.cheats.damagePct).toBeCloseTo(CHEATS.maxPct, 10);
        expect(up.disabled).toBe(true);
        // The level cheat holds the same way: one level a step.
        const lvUp = cheatRow('level').querySelector<HTMLButtonElement>('.step-btn.up')!;
        lvUp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0 }));
        vi.advanceTimersByTime(1000);
        lvUp.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', button: 0 }));
        expect(run.player.xp.level).toBe(6);
      } finally {
        vi.useRealTimers();
      }
    });

    describe('groups (Y4)', () => {
      const group = (id: string) => menus.el.querySelector<HTMLElement>(`[data-group="${id}"]`)!;
      const head = (id: string) => group(id).querySelector<HTMLButtonElement>(':scope > .cheat-group-head')!;
      const body = (id: string) => group(id).querySelector<HTMLElement>(':scope > .cheat-group-body')!;

      it('puts the cheats in Character, Game and Zombies, the zombies each in a group of their own', () => {
        settings.update({ cheats: true });
        menus.showCheats(openRun(), () => {});
        const top = [...menus.el.querySelectorAll<HTMLElement>('.cheats > .cheat-group')].map((g) => g.dataset.group);
        expect(top).toEqual(['character', 'game', 'zombies']);
        expect(head('character').textContent).toBe(STR.cheats.groups.character);
        const kinds = [...body('zombies').querySelectorAll<HTMLElement>(':scope > .cheat-group')].map((g) => g.dataset.group);
        expect(kinds).toEqual(['zombie:walker', 'zombie:spitter', 'zombie:runner', 'zombie:exploder', 'zombie:tank', 'zombie:boss']);
        expect(head('zombie:boss').textContent).toBe(STR.cheats.zombieNames.boss);
        expect(group('character').contains(cheatRow('damage'))).toBe(true);
        expect(group('game').contains(cheatRow('crateRate'))).toBe(true);
        expect(group('zombie:runner').contains(cheatRow('runner:stealth'))).toBe(true);
      });

      it('opens Character at first and keeps the rest closed; a tap opens or closes a group, its arrow turning', () => {
        settings.update({ cheats: true });
        menus.showCheats(openRun(), () => {});
        expect(head('character').getAttribute('aria-expanded')).toBe('true');
        expect(body('character').hidden).toBe(false);
        for (const id of ['game', 'zombies', 'zombie:tank']) {
          expect(head(id).getAttribute('aria-expanded'), id).toBe('false');
          expect(body(id).hidden, id).toBe(true);
        }
        head('game').click();
        expect(head('game').getAttribute('aria-expanded')).toBe('true');
        expect(body('game').hidden).toBe(false);
        head('character').click();
        expect(body('character').hidden).toBe(true);
        expect(head('character').getAttribute('aria-controls')).toBe(body('character').id);
      });

      it('remembers which groups are open for the rest of the run, and starts over for a new one', () => {
        settings.update({ cheats: true });
        const run = openRun();
        menus.showCheats(run, () => {});
        head('zombies').click();
        head('zombie:tank').click();
        head('character').click();
        menus.showPause(run);
        menus.showCheats(run, () => {});
        expect(body('zombies').hidden).toBe(false);
        expect(body('zombie:tank').hidden).toBe(false);
        expect(body('character').hidden).toBe(true);
        menus.showCheats(openRun(), () => {});
        expect(body('zombies').hidden).toBe(true);
        expect(body('character').hidden).toBe(false);
      });

      it('game speed picks one of 1×, 1.5×, 2× and 3×', () => {
        settings.update({ cheats: true });
        const run = openRun();
        menus.showCheats(run, () => {});
        const options = [...cheatRow('gameSpeed').querySelectorAll<HTMLButtonElement>('[role="radio"]')];
        expect(options.map((o) => o.textContent)).toEqual(['1×', '1.5×', '2×', '3×']);
        expect(options[0]!.getAttribute('aria-checked')).toBe('true');
        options[3]!.click();
        expect(run.cheats.gameSpeed).toBe(3);
        expect(options[3]!.getAttribute('aria-checked')).toBe('true');
        expect(options[0]!.getAttribute('aria-checked')).toBe('false');
      });

      it('crate frequency moves by a quarter, from ×0.25 to ×4', () => {
        settings.update({ cheats: true });
        const run = openRun();
        menus.showCheats(run, () => {});
        press('crateRate', 'up');
        expect(run.cheats.crateRatePct).toBeCloseTo(0.25, 10);
        expect(value('crateRate')).toBe('+25%');
        for (let i = 0; i < 10; i++) press('crateRate', 'down');
        expect(run.cheats.crateRatePct).toBeCloseTo(-0.75, 10);
        expect(cheatRow('crateRate').querySelector<HTMLButtonElement>('.step-btn.down')!.disabled).toBe(true);
      });

      it('each zombie value moves its own kind alone, down only to its floor', () => {
        settings.update({ cheats: true });
        const run = openRun();
        menus.showCheats(run, () => {});
        press('tank:damage', 'up');
        expect(run.cheats.enemies.tank.damage).toBeCloseTo(0.25, 10);
        expect(run.cheats.enemies.walker.damage).toBe(0);
        expect(value('tank:damage')).toBe('+25%');
        for (let i = 0; i < 10; i++) press('walker:hp', 'down');
        expect(run.cheats.enemies.walker.hp).toBeCloseTo(-0.75, 10);
        expect(value('walker:hp')).toBe('\u221275%');
        // Health stops at −75% (×0.25): a zombie must still be killable.
        expect(cheatRow('walker:hp').querySelector<HTMLButtonElement>('.step-btn.down')!.disabled).toBe(true);
        flip('runner:stealth');
        expect(run.cheats.runnerStealth).toBe(true);
        flip('exploder:oneShot');
        expect(run.cheats.exploderOneShot).toBe(true);
        press('tank:slam', 'up');
        expect(run.cheats.tankSlamPct).toBeCloseTo(0.25, 10);
        press('spitter:spitSpeed', 'down');
        expect(run.cheats.spitSpeedPct).toBeCloseTo(-0.25, 10);
      });

      it('has no attack speed for the Exploder: it has no attack to speed up', () => {
        settings.update({ cheats: true });
        menus.showCheats(openRun(), () => {});
        expect(menus.el.querySelector('[data-cheat="exploder:attackSpeed"]')).toBeNull();
      });

      it('names every group and value in Turkish too', () => {
        settings.update({ cheats: true, lang: 'tr' });
        menus.showCheats(openRun(), () => {});
        const TR = stringsFor('tr');
        expect(head('game').textContent).toBe('Oyun');
        expect(head('zombie:spitter').textContent).toBe('Tükürgen');
        expect(cheatRow('tank:slam').querySelector('.row-label')?.textContent).toBe(TR.cheats.slamArea);
        expect(cheatRow('boss:attackSpeed').querySelector('.row-label')?.textContent).toBe('Saldırı hızı');
      });
    });

    it('max health shows the health beside it, and fill health tops it up', () => {
      settings.update({ cheats: true });
      const run = openRun();
      run.player.hp = 40;
      menus.showCheats(run, () => {});
      const health = () => menus.el.querySelector('.cheat-health')?.textContent;
      expect(health()).toBe(STR.cheats.health(40, PLAYER.maxHp));
      press('maxHp', 'up');
      expect(value('maxHp')).toBe(`+${CHEATS.hpStep}`);
      expect(health()).toBe(STR.cheats.health(40 + CHEATS.hpStep, PLAYER.maxHp + CHEATS.hpStep));
      byText(menus.el, STR.cheats.heal).click();
      expect(run.player.hp).toBe(run.player.maxHp);
      expect(byText(menus.el, STR.cheats.heal).disabled).toBe(true);
    });

    it('level: + earns a level with cards waiting, − takes it back; − is off at level 1', () => {
      settings.update({ cheats: true });
      const run = openRun();
      menus.showCheats(run, () => {});
      const down = () => cheatRow('level').querySelector<HTMLButtonElement>('.step-btn.down')!;
      expect(value('level')).toBe('LV 1');
      expect(down().disabled).toBe(true);
      press('level', 'up');
      press('level', 'up');
      expect(run.player.xp.level).toBe(3);
      expect(value('level')).toBe('LV 3');
      expect(cheatRow('level').querySelector('.cheat-pending')?.textContent).toBe(STR.cheats.pending(2));
      press('level', 'down');
      expect(run.player.xp.level).toBe(2);
      expect(cheatRow('level').querySelector('.cheat-pending')?.textContent).toBe(STR.cheats.pending(1));
    });

    it('god mode and the endless magazine are switches on the run', () => {
      settings.update({ cheats: true });
      const run = openRun();
      menus.showCheats(run, () => {});
      flip('godMode');
      expect(run.invulnerable).toBe(true);
      flip('infiniteAmmo');
      expect(run.cheats.infiniteAmmo).toBe(true);
      flip('godMode');
      expect(run.invulnerable).toBe(false);
    });

    describe('the Loot list', () => {
      const tile = (kind: string) => menus.el.querySelector<HTMLButtonElement>(`[data-loot="${kind}"]`)!;
      const openLoot = (run: Run) => {
        settings.update({ cheats: true });
        menus.showCheats(run, () => calls.push('back-to-pause'));
        cheatRow('loot').querySelector<HTMLButtonElement>('button')!.click();
      };

      it('lists every loot of the crates; a tap leaves one at the survivor’s feet and counts it', () => {
        const run = openRun();
        openLoot(run);
        expect(menus.el.querySelector('h2')?.textContent).toBe(STR.cheats.lootTitle);
        expect([...menus.el.querySelectorAll<HTMLElement>('.loot-tile')].map((e) => e.dataset.loot)).toEqual([...LOOT_KINDS]);
        expect(tile('freeze').querySelector('.gun-tile-name')?.textContent).toBe(STR.supply.loot.freeze);
        expect(tile('freeze').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.lootOpen);
        tile('freeze').click();
        tile('freeze').click();
        expect(run.loot.map((l) => [l.kind, l.x, l.z])).toEqual([
          ['freeze', run.player.x, run.player.z],
          ['freeze', run.player.x, run.player.z],
        ]);
        expect(tile('freeze').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.lootDropped(2));
        expect(tile('magnet').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.lootOpen);
      });

      it('has no gun to give once every gun is owned', () => {
        const run = openRun();
        for (const id of WEAPON_IDS) run.player.levels = { ...run.player.levels, [id]: 1 };
        openLoot(run);
        expect(tile('gun').disabled).toBe(true);
        expect(tile('gun').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.lootNoGun);
      });
    });

    describe('the Guns list (W2)', () => {
      const tile = (id: string) => menus.el.querySelector<HTMLButtonElement>(`[data-gun="${id}"]`)!;
      const openGuns = (run: Run) => {
        settings.update({ cheats: true });
        menus.showCheats(run, () => calls.push('back-to-pause'));
        cheatRow('guns').querySelector<HTMLButtonElement>('button')!.click();
      };

      it('opens from the Guns row with a tile for every gun in the game: picture, name, state', () => {
        openGuns(openRun());
        expect(menus.el.querySelector('h2')?.textContent).toBe(STR.cheats.gunsTitle);
        expect([...menus.el.querySelectorAll<HTMLElement>('.gun-tile')].map((e) => e.dataset.gun)).toEqual([
          'pistol',
          'rifle',
          'shotgun',
          'sniper',
          'minigun',
          'rocket',
          'flamethrower',
        ]);
        // Beta 1.2: the four new guns, each with its picture and name.
        for (const [id, name] of [
          ['sniper', 'Sniper Rifle'],
          ['minigun', 'Minigun'],
          ['rocket', 'Rocket Launcher'],
          ['flamethrower', 'Flamethrower'],
        ] as const) {
          expect(tile(id).querySelector('.gun-tile-name')?.textContent).toBe(name);
          expect(tile(id).querySelector('.gun-tile-art svg, .gun-tile-art img')).not.toBeNull();
        }
        expect(tile('shotgun').querySelector('.gun-tile-name')?.textContent).toBe('Combat Shotgun');
        expect(tile('shotgun').querySelector('.gun-tile-art svg, .gun-tile-art img')).not.toBeNull();
        expect(tile('rifle').querySelector('.gun-tile-name')?.textContent).toBe('M4A1 Carbine');
        expect(tile('rifle').querySelector('.gun-tile-art svg, .gun-tile-art img')).not.toBeNull();
        expect(tile('rifle').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.get);
      });

      it('says how rare each gun’s card is, in the cards’ words; the starting gun has none', () => {
        openGuns(openRun());
        for (const id of WEAPON_IDS) {
          const r = NEW_WEAPON_RARITY[id];
          expect(tile(id).querySelector('.gun-tile-rarity')?.textContent, id).toBe(r ? STR.rarity[r] : STR.cheats.startingGun);
          expect(tile(id).dataset.rarity, id).toBe(r ?? undefined);
        }
      });

      it('shows a gun owned faded, marked Owned, and it cannot be picked', () => {
        const run = openRun();
        openGuns(run);
        const pistol = tile('pistol');
        expect(pistol.disabled).toBe(true);
        expect(pistol.classList.contains('owned')).toBe(true);
        expect(pistol.querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.owned);
        expect(pistol.getAttribute('aria-label')).toBe(`${STR.cheats.gunOwned('Glock 17')} (${STR.cheats.startingGun})`);
        const before = { ...run.player.levels };
        pistol.click();
        expect(run.player.levels).toEqual(before);
      });

      it('a tap gives the gun at level 1 into the hands, and its tile turns to Owned', () => {
        const run = openRun();
        run.player.levels = { ...run.player.levels, pistol: 5 };
        openGuns(run);
        tile('rifle').click();
        expect(run.player.levels.rifle).toBe(1);
        expect(run.player.weapon).toBe('rifle');
        expect(run.player.ammo).toBe(RIFLE.magazine);
        expect(tile('rifle').disabled).toBe(true);
        expect(tile('rifle').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.owned);
        expect(calls).toContain('sound');
      });

      it('asks before a gun for a full slot throws the gun there away; No keeps everything (beta 1.0, Z3)', () => {
        const run = openRun();
        run.cheatGun('rifle');
        openGuns(run);
        tile('shotgun').click();
        expect(menus.el.querySelector('.menu-cheat-swap')).not.toBeNull();
        expect(menus.el.querySelector('.swap-question')?.textContent).toBe(STR.levelUp.swapQuestion('Combat Shotgun', 'M4A1 Carbine'));
        expect(menus.el.querySelectorAll('.swap-table tbody tr').length).toBeGreaterThan(0);
        expect(document.activeElement?.getAttribute('data-key')).toBe('swap:no');
        menus.el.querySelector<HTMLButtonElement>('[data-key="swap:no"]')!.click();
        expect(run.player.levels.rifle).toBe(1);
        expect(run.player.levels.shotgun).toBe(0);
        expect(menus.el.querySelector('h2')?.textContent).toBe(STR.cheats.gunsTitle);
      });

      it('Yes gives the gun at level 1 and throws away the gun in its slot', () => {
        const run = openRun();
        run.cheatGun('rifle');
        openGuns(run);
        tile('shotgun').click();
        menus.el.querySelector<HTMLButtonElement>('[data-key="swap:yes"]')!.click();
        expect(run.player.levels.shotgun).toBe(1);
        expect(run.player.levels.rifle).toBe(0);
        expect(run.player.weapon).toBe('shotgun');
        expect(run.player.ammo).toBe(SHOTGUN.magazine);
        expect(tile('shotgun').disabled).toBe(true);
        expect(tile('rifle').disabled).toBe(false);
      });

      it('Escape on the swap question goes back to the list, nothing changed', () => {
        const run = openRun();
        run.cheatGun('rifle');
        openGuns(run);
        tile('shotgun').click();
        expect(menus.escape()).toBe(true);
        expect(menus.el.querySelector('h2')?.textContent).toBe(STR.cheats.gunsTitle);
        expect(run.player.levels.rifle).toBe(1);
      });

      it('Back and Escape go back to the cheat panel', () => {
        openGuns(openRun());
        expect(menus.escape()).toBe(true);
        expect(menus.el.querySelector('h2')?.textContent).toBe(STR.cheats.title);
      });

      it('uses the gun picture when one is given', () => {
        document.body.innerHTML = '';
        const host = document.createElement('div');
        document.body.append(host);
        const withPictures = new Menus(host, {
          actions: { play() {}, resume() {}, retry() {}, mainMenu() {} },
          settings,
          isTouch: () => false,
          thumbnail: (gun) => `data:image/png;base64,${gun}`,
        });
        settings.update({ cheats: true });
        withPictures.showCheatGuns(openRun(), () => {});
        expect(withPictures.el.querySelector('[data-gun="rifle"] img')?.getAttribute('src')).toBe('data:image/png;base64,rifle');
      });

      it('does not open while the Cheats setting is off', () => {
        menus.showCheatGuns(openRun(), () => {});
        expect(menus.el.querySelector('.menu-cheat-guns')).toBeNull();
      });

      it('speaks Turkish too', () => {
        settings.update({ lang: 'tr' });
        const TR = stringsFor('tr');
        openGuns(openRun());
        expect(menus.el.querySelector('h2')?.textContent).toBe(TR.cheats.gunsTitle);
        expect(tile('pistol').querySelector('.gun-tile-state')?.textContent).toBe('Sahipsin');
      });
    });

    describe('the Attachments list (beta 1.1)', () => {
      const tile = (id: string) => menus.el.querySelector<HTMLButtonElement>(`[data-attachment="${id}"]`)!;
      const openList = (run: Run) => {
        settings.update({ cheats: true });
        menus.showCheats(run, () => calls.push('back-to-pause'));
        cheatRow('attachments').querySelector<HTMLButtonElement>('button')!.click();
      };

      it('opens from the Attachments row with a tile for every attachment: icon, name, state', () => {
        openList(openRun());
        expect(menus.el.querySelector('h2')?.textContent).toBe(STR.cheats.attachmentsTitle);
        expect([...menus.el.querySelectorAll<HTMLElement>('.attachment-tile')].map((e) => e.dataset.attachment)).toEqual([
          'dualPistols',
          'militaryDrum',
          'speedloader',
          'revive',
          'explosiveBullets',
          'napalm',
        ]);
        expect(tile('revive').querySelector('.gun-tile-name')?.textContent).toBe(STR.attachments.revive.name);
        // Beta 1.2: the sniper's and the rocket launcher's attachments wait for their guns.
        expect(tile('explosiveBullets').querySelector('.gun-tile-name')?.textContent).toBe('Explosive Bullets');
        expect(tile('explosiveBullets').disabled).toBe(true);
        expect(tile('explosiveBullets').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.needsGun('Sniper Rifle'));
        expect(tile('napalm').querySelector('.gun-tile-name')?.textContent).toBe('Napalm Rocket');
        expect(tile('napalm').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.needsGun('Rocket Launcher'));
        expect(tile('revive').querySelector('.gun-tile-art svg')).not.toBeNull();
      });

      it('a gun\u2019s attachment waits for its gun; one for no gun can be taken at once', () => {
        openList(openRun());
        expect(tile('dualPistols').disabled).toBe(false);
        expect(tile('dualPistols').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.get);
        expect(tile('militaryDrum').disabled).toBe(true);
        expect(tile('militaryDrum').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.needsGun('M4A1 Carbine'));
        expect(tile('speedloader').disabled).toBe(true);
        expect(tile('speedloader').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.needsGun('Combat Shotgun'));
        expect(tile('revive').disabled).toBe(false);
      });

      it('a tap takes it as its card would; the tile then says it is taken', () => {
        const run = openRun();
        openList(run);
        tile('revive').click();
        expect(run.player.attachments.revive).toBe(true);
        expect(calls).toContain('sound');
        expect(tile('revive').disabled).toBe(true);
        expect(tile('revive').classList.contains('owned')).toBe(true);
        expect(tile('revive').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.owned);
      });

      it('a Revive used up cannot be taken again', () => {
        const run = openRun();
        run.applyUpgrade({ kind: 'attachment', id: 'revive' });
        run.player.reviveUsed = true;
        run.player.attachments.revive = false;
        openList(run);
        expect(tile('revive').disabled).toBe(true);
        expect(tile('revive').querySelector('.gun-tile-state')?.textContent).toBe(STR.cheats.used);
      });

      it('a gun taken opens its attachment', () => {
        const run = openRun();
        run.cheatGun('shotgun');
        openList(run);
        tile('speedloader').click();
        expect(run.player.attachments.speedloader).toBe(true);
      });
    });

    it('the stats screen lists a cheat as its own source, with its sign', () => {
      settings.update({ cheats: true });
      const run = openRun();
      run.cheatStep('damage', -1);
      menus.showStats(run, () => {});
      expect(statRows(menus.el, 'damage')).toEqual([
        ['base', 'Base', '10'],
        ['source', STR.cheats.source, '\u221250%'],
        ['total', 'Total boost', '\u221250%'],
        ['value', '5'],
      ]);
    });

    it('speaks Turkish too, and gives every step button a spoken name', () => {
      settings.update({ cheats: true, lang: 'tr' });
      const TR = stringsFor('tr');
      menus.showCheats(openRun(), () => {});
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.cheats.title);
      expect(cheatRow('damage').querySelector('.step-btn.up')?.getAttribute('aria-label')).toBe(TR.cheats.raise(TR.cheats.damage));
      expect(cheatRow('damage').querySelector('.step-btn.down')?.getAttribute('aria-label')).toBe(TR.cheats.lower(TR.cheats.damage));
      expect(value('damage')).toBe('%0');
    });
  });

  it('hides away', () => {
    menus.showMain();
    menus.hide();
    expect(menus.el.hidden).toBe(true);
  });

  describe('language', () => {
    const TR = stringsFor('tr');
    const radios = (group: Element | null) => [...(group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])];

    it('offers English and Türkçe in the settings, English chosen by default', () => {
      menus.showSettings(() => menus.showMain());
      const group = menus.el.querySelector(`[role="radiogroup"][aria-label="${STR.settings.language}"]`);
      expect(radios(group).map((b) => b.textContent)).toEqual(['English', 'Türkçe']);
      expect(radios(group).map((b) => b.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    });

    it('redraws the open settings in Turkish at once and keeps the focus on the choice', () => {
      menus.showSettings(() => menus.showMain());
      byText(menus.el, 'Türkçe').click();
      expect(settings.get().lang).toBe('tr');
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.settings.title);
      expect(document.activeElement?.textContent).toBe('Türkçe');
      byText(menus.el, TR.menu.back).click();
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(TR.menu.play);
    });

    it('switches language from the main menu without opening the settings', () => {
      menus.showMain();
      const sw = menus.el.querySelector(`.lang-switch[role="radiogroup"][aria-label="${STR.settings.language}"]`);
      expect(radios(sw).map((b) => b.textContent)).toEqual(['EN', 'TR']);
      radios(sw)[1]!.click();
      expect(settings.get().lang).toBe('tr');
      expect(menus.el.querySelector('p.tagline')?.textContent).toBe(TR.tagline);
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(TR.menu.play);
      expect(document.activeElement?.textContent).toBe('TR');
    });

    it('follows a language change made elsewhere while a screen is open', () => {
      menus.showPause(RUN);
      settings.update({ lang: 'tr' });
      expect(menus.el.querySelector('h2')?.textContent).toBe(TR.menu.paused);
      expect(buttons(menus.el).map((b) => b.textContent)).toContain(TR.menu.resume);
    });

    it('shows the result screen in the chosen language', () => {
      settings.update({ lang: 'tr' });
      menus.showResult(result('defeat', 61, 3, 2));
      expect(menus.el.textContent).toContain(TR.result.defeat);
      expect(menus.el.textContent).toContain(TR.result.kills);
    });
  });
});
