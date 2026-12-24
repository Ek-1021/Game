/**
 * Full-screen menus over the live city: main menu (with the story), how to
 * play, pause, stats, settings, cheats (V3, only with the Cheats setting on)
 * and the result of a run. One screen shows at a time;
 * every button plays the menu sound first. Settings write to the store at
 * once and follow changes made elsewhere while open. Texts come from the
 * chosen language; changing it redraws the open screen in place, keeping the
 * focus on the same control.
 */
import { formatTime, LANG_CODES, LANG_NAMES, LANGS, stringsFor, type Lang, type Strings } from '../config/strings';
import { customCrates, ZOOM, type Quality, type Settings } from '../settings/settings';
import type { AimMode } from '../sim/input';
import {
  ATTACHMENT_IDS,
  ATTACHMENTS,
  CHALLENGE_IDS,
  CHARACTER_IDS,
  CHARACTERS,
  CHEATS,
  DEFAULT_CRATE_SETTINGS,
  DIFFICULTY_IDS,
  DIFFICULTY_MODES,
  ENEMY_KINDS,
  LOOT_KINDS,
  MAP_IDS,
  NEW_WEAPON_RARITY,
  NIGHT,
  PIERCE,
  TIMES_OF_DAY,
  WEAPON_IDS,
  WEAPONS,
  type ChallengeId,
  type CharacterId,
  type DifficultyId,
  type MapId,
  type RunRules,
  type TimeOfDay,
  type AttachmentId,
  type EnemyKind,
  type LootKind,
  type SupplyBoost,
  type WeaponId,
} from '../config/balance';
import type { RunTally } from '../sim/run';
import {
  cheatAmount,
  cheatBonus,
  cheatLimit,
  enemyCheatRange,
  enemyCheatStats,
  isPctCheat,
  specialAmount,
  specialRange,
  CHEAT_STATS,
  type CheatStat,
  type CheatState,
  type EnemyCheatStat,
  type SpecialCheat,
} from '../sim/cheats';
import {
  shownStatKeys,
  statBreakdown,
  statTrend,
  upgradeSummary,
  type BoostKind,
  type StatBreakdown,
  type StatKey,
  type StatSource,
} from '../sim/stat-breakdown';
import { attachmentActive, gunInSlot, noAttachments, supplyBonus, type UpgradeLevels } from '../sim/stats';
import { swapPreview } from '../sim/upgrades';
import { swapContent } from './swap-confirm';
import { attachmentDesc } from './levelup';
import { wikiContent } from './wiki-view';
import { careerStats } from './career-stats';
import { runLine, slotButton, slotCard } from './saves-view';
import type { SaveSource } from '../app/save-system';
import type { RunInfo } from '../save/run-store';
import type { SlotId } from '../save/slots';
import { achievementsList, earnedInRun, resetQuestion, voidNote, writeShares } from './achievements-view';
import type { AchievementSource } from '../app/achievement-system';
import { magazineText } from './ammo-text';
import type { WikiDoc } from '../wiki/wiki-doc';

/** How long (ms) the city stays in sight after the zoom slider is let go. */
const PEEK_MS = 700;

const isAttachmentId = (id: string): id is AttachmentId => id in ATTACHMENTS;
import { clear, h } from './dom';
import { challengeSheet, challengeTile } from './challenge-view';
import { foldGroup, radioGroup, stepper, toggle } from './controls';
import { crateOptions, LOOT_ICON } from './crate-options';
import { icon } from './icons';
import { CHALLENGE_ART, challengePicture, MAP_ART, mapPicture, type MapArt } from './map-art';

export interface MenuActions {
  /** Starts a run: a challenge's, or the main game's. */
  play(challenge?: ChallengeId): void;
  resume(): void;
  retry(): void;
  mainMenu(): void;
  /** Click feedback (the menu sound). */
  sound?(): void;
}

export interface MenuSettings {
  get(): Readonly<Settings>;
  update(patch: Partial<Settings>): void;
  subscribe(fn: (s: Readonly<Settings>) => void): () => void;
}

/** What the stats screen reads from a run (a Run satisfies it). */
export interface StatsSource {
  time: number;
  kills: number;
  player: {
    levels: UpgradeLevels;
    weapon: WeaponId;
    xp: { level: number };
    /** Attachments taken (X7); absent counts as none. */
    attachments?: Readonly<Record<AttachmentId, boolean>>;
    /** True once the Revive has brought the survivor back (A5); absent counts as not. */
    reviveUsed?: boolean;
  };
  tally: Readonly<RunTally>;
  /** Seconds left of each supply boost (0 = not in force). */
  boosts: Readonly<Record<SupplyBoost, number>>;
  /** Cheats in force (V3): listed as a source of their own. */
  cheats: Readonly<CheatState>;
  /** Day or night (Y7): the night's XP bonus is listed as a source of its own. Absent counts as day. */
  timeOfDay?: TimeOfDay;
  /** The rules in force (a challenge's change the base values). Absent counts as the main game's. */
  rules?: RunRules;
  /** The challenge being played; absent or null for the main game. */
  challenge?: ChallengeId | null;
}

/**
 * What the cheat panel reads and changes (a Run satisfies it). Every change
 * goes through the run's own cheat methods, so the panel holds no state.
 */
export interface CheatSource extends StatsSource {
  /** God mode. */
  readonly invulnerable: boolean;
  /** Level-ups earned but not yet chosen. */
  readonly pendingLevels: number;
  player: StatsSource['player'] & { hp: number; maxHp: number };
  cheatStep(stat: CheatStat, dir: 1 | -1): number;
  cheatLevel(dir: 1 | -1): boolean;
  setGodMode(on: boolean): void;
  setInfiniteAmmo(on: boolean): void;
  cheatGun(id: WeaponId): boolean;
  /** beta 1.1: the Attachments cheat. */
  canCheatAttachment(id: AttachmentId): boolean;
  cheatAttachment(id: AttachmentId): boolean;
  cheatHeal(): void;
  /** The Loot cheat: leaves a crate's loot at the survivor's feet. */
  canCheatLoot(kind: LootKind): boolean;
  cheatLoot(kind: LootKind): boolean;
  /** Y4: the Game and Zombies groups. */
  cheatEnemyStep(kind: EnemyKind, stat: EnemyCheatStat, dir: 1 | -1): number;
  cheatSpecialStep(cheat: SpecialCheat, dir: 1 | -1): number;
  setGameSpeed(speed: number): boolean;
  setExploderOneShot(on: boolean): void;
  setRunnerStealth(on: boolean): void;
}

/** The cheat panel's groups (Y4), each a toggle that opens and closes. */
export type CheatGroup = 'character' | 'game' | 'zombies' | `zombie:${EnemyKind}`;

/** Groups open the first time the panel opens in a run: the survivor's own cheats. */
const OPEN_AT_FIRST: readonly CheatGroup[] = ['character'];

/** What the result screen reads from a finished run (a Run satisfies it). */
export interface ResultSource extends StatsSource {
  state: string;
}

export interface MenusDeps {
  actions: MenuActions;
  settings: MenuSettings;
  /** True when the player is on a touch screen (aim hint). */
  isTouch: () => boolean;
  /** Picture of a gun (data URL) for the Guns cheat's tiles, or null for its icon. */
  thumbnail?: (gun: WeaponId) => string | null;
  /** Picture of a character (data URL), or null. */
  portrait?: (character: CharacterId) => string | null;
  /** The achievements; without them the main menu has no way to their screen. */
  achievements?: AchievementSource;
  /** The three saves; without them there is nothing to go on with, and no statistics of all runs. */
  saves?: SaveSource;
}

/** Live controls of the open settings screen. */
interface SettingsControls {
  sync(s: Readonly<Settings>): void;
}

export class Menus {
  readonly el: HTMLElement;
  private settingsView: SettingsControls | null = null;
  /** Back action of the open sub-screen (the settings, the stats), for Escape. */
  private back: (() => void) | null = null;
  /** Draws the open screen again (after a language change). */
  private redrawOpen: (() => void) | null = null;
  /** The in-game wiki's documents, made once per language on first opening (B5). */
  private readonly wikiDocs = new Map<Lang, Promise<WikiDoc>>();
  /** Counts the wiki openings, so a document that arrives after its screen was left is not drawn. */
  private wikiOpening = 0;
  /** Control to focus after the next redraw (the language option just picked). */
  private focusKey: string | null = null;
  private lang: Lang;
  /** Which cheat groups are open, for each run (Y4): kept while the run lasts, fresh for the next one. */
  private readonly cheatGroupsOpen = new WeakMap<object, Set<CheatGroup>>();
  /** Which stats rows are opened to their details, for each run (A6): kept while the run lasts. */
  private readonly statsOpen = new WeakMap<object, Set<StatKey>>();
  /** Whether the loot rarities are open on the map's options. */
  private raritiesOpen = false;
  private peekTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Marks the open screen while all of it is in view (`data-fits`): the dark
   * strip under its buttons is there to cover what scrolls by, and would hang
   * in the middle of a tall page with nothing to cover.
   */
  private readonly fits =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          const screen = this.el.querySelector<HTMLElement>('.screen');
          screen?.toggleAttribute('data-fits', screen.scrollHeight <= screen.clientHeight + 1);
        });

  constructor(
    parent: HTMLElement,
    private readonly deps: MenusDeps,
  ) {
    this.el = h('div', { class: 'menus', 'data-ui': true });
    this.el.hidden = true;
    parent.append(this.el);
    this.lang = deps.settings.get().lang;
    deps.settings.subscribe((s) => {
      if (s.lang !== this.lang) {
        this.lang = s.lang;
        this.redraw();
      } else {
        this.settingsView?.sync(s);
      }
    });
    deps.achievements?.world?.subscribe(() => this.writeShares());
  }

  /** The texts of the language in use. */
  private get t(): Strings {
    return stringsFor(this.deps.settings.get().lang);
  }

  private pickLang(lang: Lang, group: string): void {
    this.deps.actions.sound?.();
    // A click does not focus a button everywhere (Safari), so name the control to keep.
    this.focusKey = `${group}:${lang}`;
    this.deps.settings.update({ lang });
    this.focusKey = null;
  }

  /** Redraws the open screen and puts the focus back on the same control. */
  private redraw(): void {
    const draw = this.redrawOpen;
    if (!draw || this.el.hidden) return;
    const key =
      this.focusKey ?? (document.activeElement as HTMLElement | null)?.closest?.('[data-key]')?.getAttribute('data-key') ?? null;
    draw();
    if (key) this.el.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }

  /** The models have loaded: an open screen that was drawn without its pictures gets them. */
  picturesReady(): void {
    if (this.el.querySelector('span.character-art, .gun-tile-art svg')) this.redraw();
  }

  /** The first screen: at most five ways on, the unfinished run first of them. */
  showMain(): void {
    const t = this.t;
    const main = () => this.showMain();
    const { saves } = this.deps;
    const waiting = saves?.unfinished() ?? null;
    const langs = radioGroup<Lang>(
      t.settings.language,
      LANGS.map((id) => [id, LANG_CODES[id]] as const),
      (v) => this.pickLang(v, 'lang'),
      'lang',
    );
    langs.el.classList.add('lang-switch');
    langs.set(this.deps.settings.get().lang);
    this.open('menu-main', [
      h('div', { class: 'menu-corner' }, [
        ...(saves
          ? [
              slotButton(t, saves.slot, () => {
                this.deps.actions.sound?.();
                this.showSaves(main);
              }),
            ]
          : []),
        // A compact switch, so a player who cannot read English finds it at once.
        langs.el,
      ]),
      h('div', { class: 'menu-panel' }, [
        h('h1', { class: 'title' }, t.gameTitle),
        h('p', { class: 'tagline' }, t.tagline),
        h('p', { class: 'story' }, t.story),
        h('nav', { class: 'actions' }, [
          ...(waiting ? [this.continueButton(waiting)] : []),
          this.button(t.menu.play, () => this.showModes(main), waiting ? '' : 'primary'),
          ...(saves && this.deps.achievements ? [this.button(t.career.title, () => this.showCareer(main))] : []),
          h('div', { class: 'actions-pair' }, [this.button(t.menu.settings, () => this.showSettings(main)), this.wikiButton(main)]),
        ]),
      ]),
    ]);
    this.redrawOpen = main;
  }

  /** Goes on with the run left unfinished, and says where it stands. */
  private continueButton(run: RunInfo): HTMLButtonElement {
    const b = this.button(this.t.menu.continueRun, () => {
      // It cannot be read any more: the menu without it.
      if (!this.deps.saves?.resume()) this.showMain();
    }, 'primary continue');
    b.append(h('span', { class: 'btn-note' }, runLine(this.t, run)));
    return b;
  }

  /**
   * The two ways on after PLAY: the main game, whose character, map and options
   * the player picks, and the challenges, which come complete (Eren: "Bu
   * challenge'la oynama işini play butonunun içinde bir seçenek olarak göster").
   */
  showModes(back: () => void): void {
    const t = this.t;
    const C = t.challenges;
    const { map } = this.deps.settings.get();
    const again = () => this.showModes(back);
    const card = (mode: string, art: Node[], name: string, line: string, more: Node[], onOpen: () => void) => {
      const b = h('button', { type: 'button', class: 'mode-card cut', 'data-mode': mode, 'data-key': `mode:${mode}` }, [
        h('span', { class: 'mode-art', 'aria-hidden': 'true' }, art),
        h('span', { class: 'mode-name' }, name),
        h('span', { class: 'mode-line' }, line),
        ...more,
      ]);
      b.addEventListener('click', () => {
        this.deps.actions.sound?.();
        onOpen();
      });
      return b;
    };
    this.open('menu-modes', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, t.modes.title),
        h('div', { class: 'mode-list' }, [
          card('main', [mapPicture(map, '')], t.modes.main, t.modes.mainLine, [], () => this.showCharacters(again)),
          card(
            'challenges',
            [challengePicture()],
            C.title,
            C.cardLine,
            [h('span', { class: 'mode-count' }, C.count(this.challengesWon().length, CHALLENGE_IDS.length))],
            () => this.showChallenges(again),
          ),
        ]),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back)]),
      ]),
    ]);
    this.standMapBehind(map);
    // One of the two is the way on, so the first takes the focus rather than BACK.
    this.el.querySelector<HTMLButtonElement>('.mode-card')?.focus({ preventScroll: true });
    this.back = back;
    this.redrawOpen = again;
  }

  /**
   * The character screen, first of the main game's and before the maps: a tile for each
   * character and, for the one picked, who they are, their starting gun and
   * the kind of weapons they use, without naming the guns still to be found.
   * The pick is kept for the next run, so a player who changes nothing goes on
   * with one tap.
   */
  showCharacters(back: () => void): void {
    const t = this.t;
    const C = t.characters;
    const detail = h('div', { class: 'character-detail cut', 'aria-live': 'polite' });
    const tiles = CHARACTER_IDS.map((id) => {
      const tile = h('button', { type: 'button', class: 'character-tile cut', 'data-character': id, 'data-key': `character:${id}` }, [
        h('span', { class: 'character-tile-art' }, this.portrait(id, '')),
        h('span', { class: 'character-tile-name' }, C.names[id]),
      ]);
      tile.addEventListener('click', () => {
        this.deps.actions.sound?.();
        this.deps.settings.update({ character: id });
        sync();
      });
      return tile;
    });
    this.open('menu-characters', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, C.title),
        h('p', { class: 'hint' }, C.hint),
        h('div', { class: 'character-tiles', role: 'group', 'aria-label': C.title }, tiles),
        detail,
        h('nav', { class: 'actions' }, [
          this.button(C.choose, () => this.showMaps(() => this.showCharacters(back)), 'primary'),
          this.button(t.menu.back, back),
        ]),
      ]),
    ]);
    const sync = () => {
      const picked = this.deps.settings.get().character;
      for (const tile of tiles) tile.setAttribute('aria-pressed', String(tile.dataset.character === picked));
      clear(detail);
      detail.append(...this.characterDetail(picked));
    };
    sync();
    this.back = back;
    this.redrawOpen = () => this.showCharacters(back);
  }

  /** A character's picture, or their name's place left empty where none can be drawn. */
  private portrait(id: CharacterId, alt: string): HTMLElement {
    const src = this.deps.portrait?.(id);
    return src ? h('img', { class: 'character-art', src, alt, draggable: 'false' }) : h('span', { class: 'character-art' });
  }

  /** Everything the character screen says about one character; every number is read from CHARACTERS. */
  private characterDetail(id: CharacterId): HTMLElement[] {
    const t = this.t;
    const C = t.characters;
    const def = CHARACTERS[id];
    const gunName = t.upgrades[def.startingGun].name;
    const picture = this.deps.thumbnail?.(def.startingGun);
    return [
      h('div', { class: 'character-portrait' }, this.portrait(id, C.picture(C.names[id]))),
      h('div', { class: 'character-info' }, [
        h('h3', { class: 'character-name' }, C.names[id]),
        h('p', { class: 'character-role' }, C.roles[id]),
        h('p', { class: 'character-desc' }, C.descs[id]),
        h('h4', { class: 'character-label' }, C.startsWith),
        h('p', { class: 'character-start' }, [
          picture ? h('img', { src: picture, alt: '', draggable: 'false' }) : icon(def.startingGun),
          gunName,
        ]),
        h('h4', { class: 'character-label' }, C.weapons),
        h('p', { class: 'character-set' }, C.weaponSets[id]),
      ]),
    ];
  }

  /**
   * The maps screen (Y6), after the character: each map a card with its picture and
   * name, the options picked for it under the name. A tap on the card starts
   * the run; the button under it opens the map's options.
   */
  showMaps(back: () => void): void {
    const t = this.t;
    const M = t.maps;
    const s = this.deps.settings.get();
    const cards = MAP_IDS.map((id) => {
      const name = M.names[id];
      const card = h(
        'button',
        { type: 'button', class: 'map-card cut', 'data-map': id, 'data-key': `map:${id}`, 'aria-label': M.playOn(name) },
        [
          h('span', { class: 'map-card-art' }, mapPicture(id, M.picture(name))),
          h('span', { class: 'map-card-name' }, name),
          h('span', { class: 'map-card-desc' }, M.descs[id]),
          h('span', { class: 'map-card-picked' }, M.picked(M.times[s.timeOfDay], M.difficulties[s.difficulty], customCrates(s.crates))),
        ],
      );
      card.addEventListener('click', () => {
        this.deps.actions.sound?.();
        this.deps.settings.update({ map: id });
        this.play(() => this.showMaps(back));
      });
      const options = this.button(M.options, () => this.showMapOptions(id, () => this.showMaps(back)));
      options.classList.add('map-options-open');
      options.dataset.key = `map-options:${id}`;
      return h('div', { class: 'map-entry' }, [card, options]);
    });
    this.open('menu-maps', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, M.title),
        h('p', { class: 'hint' }, M.hint),
        h('div', { class: 'map-list' }, cards),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back)]),
      ]),
    ]);
    this.standMapBehind(s.map);
    // The map is the thing to pick here, so it takes the focus rather than BACK.
    this.el.querySelector<HTMLButtonElement>('.map-card')?.focus({ preventScroll: true });
    this.back = back;
    this.redrawOpen = () => this.showMaps(back);
  }

  private challengesWon(): readonly ChallengeId[] {
    return this.deps.achievements?.store.get().lifetime.challenges ?? [];
  }

  /** Every challenge, each with its emblem, its line, how hard it is and whether it is completed. */
  showChallenges(back: () => void): void {
    const t = this.t;
    const won = this.challengesWon();
    this.open('menu-challenges', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, t.challenges.title),
        h('p', { class: 'hint' }, t.challenges.hint),
        h(
          'div',
          { class: 'challenge-list' },
          CHALLENGE_IDS.map((id) =>
            challengeTile(t, id, won.includes(id), () => {
              this.deps.actions.sound?.();
              this.showChallenge(id, () => this.showChallenges(back));
            }),
          ),
        ),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back)]),
      ]),
    ]);
    this.standBehind(CHALLENGE_ART);
    this.back = back;
    this.redrawOpen = () => this.showChallenges(back);
  }

  /** One challenge's rules and terms, and START; `reading` leaves START out (from the pause menu). */
  showChallenge(id: ChallengeId, back: () => void, reading = false): void {
    const t = this.t;
    this.open('menu-challenge', [
      h('div', { class: 'menu-panel' }, [
        challengeSheet(t, id, this.challengesWon().includes(id)),
        h('nav', { class: 'actions' }, [
          ...(reading ? [] : [this.button(t.challenges.play, () => this.play(() => this.showChallenge(id, back, reading), id), 'primary')]),
          this.button(t.menu.back, back, reading ? 'primary' : ''),
        ]),
      ]),
    ]);
    this.standBehind(CHALLENGE_ART);
    this.back = back;
    this.redrawOpen = () => this.showChallenge(id, back, reading);
  }

  /**
   * A map's options (Y6): day or night, the difficulty, and the supply crates,
   * each with what it changes. Picked once and kept for every run until changed.
   */
  showMapOptions(map: MapId, back: () => void): void {
    const t = this.t;
    const M = t.maps;
    const set = (patch: Partial<Settings>) => {
      this.deps.actions.sound?.();
      this.deps.settings.update(patch);
      sync();
    };
    const time = radioGroup<TimeOfDay>(
      M.time,
      TIMES_OF_DAY.map((id) => [id, M.times[id]] as const),
      (v) => set({ timeOfDay: v }),
      'map-time',
    );
    const timeHint = h('p', { class: 'hint', 'data-hint': 'time' });
    const difficulty = radioGroup<DifficultyId>(
      M.difficulty,
      DIFFICULTY_IDS.map((id) => [id, M.difficulties[id]] as const),
      (v) => set({ difficulty: v }),
      'map-difficulty',
    );
    const difficultyHint = h('p', { class: 'hint', 'data-hint': 'difficulty' });
    const crates = crateOptions({
      t,
      get: () => this.deps.settings.get().crates,
      update: (c) => this.deps.settings.update({ crates: c }),
      sound: () => this.deps.actions.sound?.(),
      open: this.raritiesOpen,
      onFold: (open) => (this.raritiesOpen = open),
    });
    const row = (label: string, key: string, control: Node) =>
      h('div', { class: 'row', 'data-option': key }, [h('span', { class: 'row-label' }, label), h('div', { class: 'row-controls' }, [control])]);
    this.open('menu-map-options', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, M.names[map]),
        h('p', { class: 'hint' }, M.hint2),
        h('div', { class: 'settings map-options' }, [
          row(M.time, 'time', time.el),
          timeHint,
          row(M.difficulty, 'difficulty', difficulty.el),
          difficultyHint,
          ...crates.rows,
        ]),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);
    const sync = () => {
      const s = this.deps.settings.get();
      this.standMapBehind(map);
      time.set(s.timeOfDay);
      difficulty.set(s.difficulty);
      timeHint.textContent = s.timeOfDay === 'night' ? M.nightHint(NIGHT.xpBonusPct) : M.dayHint;
      difficultyHint.textContent = difficultyEffect(M, s.difficulty);
    };
    sync();
    this.back = back;
    this.redrawOpen = () => this.showMapOptions(map, back);
  }

  /** Puts a map's blurred picture behind the open screen, by day or by night as picked. */
  private standMapBehind(map: MapId): void {
    this.standBehind(MAP_ART[map]);
    const screen = this.el.querySelector<HTMLElement>('.screen');
    if (screen) screen.dataset.time = this.deps.settings.get().timeOfDay;
  }

  /** Puts a picture, blurred, behind the open screen in place of the 3D city. */
  private standBehind({ backdrop }: MapArt): void {
    this.el.querySelector<HTMLElement>('.screen')?.style.setProperty('--map-backdrop', `url("${backdrop}")`);
  }

  /** The WIKI button of the main and pause menus (B5): the spoiler warning first. */
  private wikiButton(back: () => void): HTMLButtonElement {
    const b = this.button(this.t.menu.wiki, () => this.showWikiWarning(back));
    b.dataset.key = 'menu:wiki';
    return b;
  }

  /**
   * The warning before the wiki (B5). Eren: "Buna basmadan önce de bir onay ekranı çıksın. Spoiler içerir gibisinden
   * oyunla ilgili küçük bir uyarı olsun." Shown every time: the wiki is opened rarely and the warning costs one tap.
   */
  showWikiWarning(back: () => void): void {
    const W = this.t.wiki;
    this.open('menu-wiki-warning', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, W.warnTitle),
        h('p', { class: 'wiki-warning' }, W.warnText),
        h('nav', { class: 'actions' }, [
          this.button(this.t.menu.back, back, 'primary'),
          (() => {
            const open = this.button(W.open, () => this.showWiki(back));
            open.dataset.key = 'wiki:open';
            return open;
          })(),
        ]),
      ]),
    ]);
    this.back = back;
    this.redrawOpen = () => this.showWikiWarning(back);
  }

  /**
   * The wiki itself (B5): the document the PDF is laid out from, in the language in use, made on first opening
   * (a separate part of the game, loaded then) and kept for the next. `back` goes back past the warning to where
   * the wiki was opened from. A language change redraws it in the new language.
   */
  showWiki(back: () => void): void {
    const t = this.t;
    const lang = this.deps.settings.get().lang;
    const opening = ++this.wikiOpening;
    const body = h('div', { class: 'wiki-body' }, h('p', { class: 'wiki-loading', role: 'status' }, t.wiki.loading));
    this.open('menu-wiki', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, t.gameTitle),
        body,
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);
    this.back = back;
    this.redrawOpen = () => this.showWiki(back);
    this.wikiDoc(lang)
      .then((doc) => {
        if (opening !== this.wikiOpening || !body.isConnected) return;
        const screen = this.el.querySelector<HTMLElement>('.screen');
        const jump = (el: HTMLElement) => {
          if (!screen) return;
          const top = el.getBoundingClientRect().top - screen.getBoundingClientRect().top + screen.scrollTop;
          screen.scrollTo({ top: Math.max(0, top - 8) });
        };
        body.replaceChildren(wikiContent(doc, t.wiki, jump));
      })
      .catch((e: unknown) => {
        // A wiki that cannot be made is a bug: say it in the console and leave the loading line in place.
        console.error(e);
      });
  }

  private wikiDoc(lang: Lang): Promise<WikiDoc> {
    let doc = this.wikiDocs.get(lang);
    if (!doc) {
      // A frame first, so the loading line is drawn before the document is worked out.
      doc = new Promise<void>((done) => requestAnimationFrame(() => done()))
        .then(() => import('../wiki/wiki-doc'))
        .then((m) => m.wikiDocument(lang, null));
      this.wikiDocs.set(lang, doc);
      doc.catch(() => this.wikiDocs.delete(lang));
    }
    return doc;
  }

  /**
   * The career: the achievements and the statistics of all runs, two pages of
   * one screen. `tab` is the page it opens on, and the one it comes back to.
   */
  showCareer(back: () => void, tab: 'achievements' | 'stats' = 'achievements'): void {
    const { achievements: source, saves } = this.deps;
    if (!source || !saves) return;
    const t = this.t;
    const K = t.career;
    const again = () => this.showCareer(back, tab);
    const tabs = radioGroup<'achievements' | 'stats'>(
      K.title,
      [
        ['achievements', K.achievements],
        ['stats', K.stats],
      ],
      (v) => {
        this.deps.actions.sound?.();
        this.showCareer(back, v);
        this.el.querySelector<HTMLElement>(`[data-key="career:${v}"]`)?.focus({ preventScroll: true });
      },
      'career',
    );
    tabs.set(tab);
    const onStats = tab === 'stats';
    const totals = saves.totals();
    const reset = onStats
      ? this.button(K.reset, () => this.showCareerReset(again))
      : this.button(t.achievements.reset, () => this.showAchievementsReset(again));
    reset.classList.add('ach-reset');
    reset.disabled = onStats ? totals.sums.runs === 0 && totals.sums.playSec === 0 : Object.keys(source.store.get().unlocked).length === 0;
    this.open(`menu-career menu-${onStats ? 'totals' : 'achievements'}`, [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, K.title),
        tabs.el,
        ...(onStats ? careerStats(t, totals) : achievementsList(t, source)),
        reset,
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);
    if (!onStats) {
      this.writeShares();
      source.world?.refresh();
    }
    this.back = back;
    this.redrawOpen = again;
  }

  /** The world's shares in the open list of achievements, as far as they are known now. */
  private writeShares(): void {
    if (this.deps.achievements) writeShares(this.el, this.t, this.deps.achievements);
  }

  /** A question before something is lost for good; keeping it is the answer in reach. */
  private ask(kind: string, title: string, text: Node[], no: string, yes: string, back: () => void, onYes: () => void): void {
    this.open(`menu-question ${kind}`, [
      h('div', { class: 'menu-panel', role: 'alertdialog', 'aria-label': title }, [
        h('h2', { class: 'heading' }, title),
        ...text,
        h('nav', { class: 'actions' }, [this.button(no, back, 'primary'), this.button(yes, onYes)]),
      ]),
    ]);
    this.back = back;
  }

  /** Asks before the achievements are erased. */
  private showAchievementsReset(back: () => void): void {
    const source = this.deps.achievements;
    if (!source) return;
    const A = this.t.achievements;
    this.ask('menu-achievements-reset', A.resetTitle, resetQuestion(this.t, source), A.resetNo, A.resetYes, back, () => {
      source.store.reset();
      back();
    });
    this.redrawOpen = () => this.showAchievementsReset(back);
  }

  private showCareerReset(back: () => void): void {
    const { saves } = this.deps;
    if (!saves) return;
    const K = this.t.career;
    this.ask('menu-totals-reset', K.resetTitle, [h('p', { class: 'question' }, K.resetQuestion)], K.resetNo, K.resetYes, back, () => {
      saves.resetTotals();
      back();
    });
    this.redrawOpen = () => this.showCareerReset(back);
  }

  /** The three saves: a tap on one goes on with it, back in the main menu. */
  showSaves(back: () => void): void {
    const { saves } = this.deps;
    if (!saves) return;
    const t = this.t;
    const S = t.saves;
    const again = () => this.showSaves(back);
    const cards = saves.slots().map((info) =>
      slotCard(
        t,
        info,
        info.slot === saves.slot,
        () => {
          this.deps.actions.sound?.();
          saves.select(info.slot);
          back();
        },
        () => {
          this.deps.actions.sound?.();
          this.showEraseSave(info.slot, again);
        },
      ),
    );
    this.open('menu-saves', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, S.title),
        h('p', { class: 'hint' }, S.hint),
        h('ul', { class: 'slot-list' }, cards),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back)]),
      ]),
    ]);
    this.el.querySelector<HTMLElement>(`[data-key="slot:${saves.slot}"]`)?.focus({ preventScroll: true });
    this.back = back;
    this.redrawOpen = again;
  }

  private showEraseSave(slot: SlotId, back: () => void): void {
    const S = this.t.saves;
    this.ask('menu-save-erase', S.eraseTitle(slot), [h('p', { class: 'question' }, S.eraseQuestion)], S.eraseNo, S.eraseYes, back, () => {
      this.deps.saves?.erase(slot);
      back();
    });
    this.redrawOpen = () => this.showEraseSave(slot, back);
  }

  /** Starts a run; one left unfinished would be lost to it, so that is asked first. */
  private play(back: () => void, challenge?: ChallengeId): void {
    const waiting = this.deps.saves?.unfinished() ?? null;
    if (!waiting) {
      this.deps.actions.play(challenge);
      return;
    }
    const S = this.t.saves;
    const text = h('p', { class: 'question' }, S.replaceQuestion(runLine(this.t, waiting)));
    this.ask('menu-replace', S.replaceTitle, [text], S.replaceNo, S.replaceYes, back, () => this.deps.actions.play(challenge));
    this.redrawOpen = () => this.play(back, challenge);
  }

  /** The pause menu; the Cheats button is there only while the Cheats setting is on (V3). */
  showPause(run: CheatSource): void {
    const a = this.deps.actions;
    const t = this.t;
    const cheats = this.deps.settings.get().cheats;
    const challenge = run.challenge;
    this.open('menu-pause', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, t.menu.paused),
        ...(run.challenge ? [h('p', { class: 'tagline' }, t.challenges.names[run.challenge])] : []),
        ...voidNote(t, this.deps.achievements),
        h('nav', { class: 'actions' }, [
          this.button(t.menu.resume, () => a.resume(), 'primary'),
          ...(challenge ? [this.button(t.challenges.showRules, () => this.showChallenge(challenge, () => this.showPause(run), true))] : []),
          this.button(t.menu.stats, () => this.showStats(run, () => this.showPause(run))),
          this.button(t.menu.settings, () => this.showSettings(() => this.showPause(run))),
          ...(cheats ? [this.button(t.menu.cheats, () => this.showCheats(run, () => this.showPause(run)), 'cheat')] : []),
          this.wikiButton(() => this.showPause(run)),
          this.button(this.deps.saves ? t.menu.saveQuit : t.menu.mainMenu, () => a.mainMenu()),
        ]),
      ]),
    ]);
    this.redrawOpen = () => this.showPause(run);
  }

  /**
   * Everything about the run so far: its totals, each player value as base,
   * boosts by source, total boost and the value in play, and every upgrade
   * with its level and what it has added.
   */
  /**
   * `gun` picks the gun whose values the Values section shows (W1: Eren
   * compares guns here, not on the card): any gun owned, the one in the
   * hands by default, each with every upgrade and boost it gets.
   */
  showStats(run: StatsSource, back: () => void, gun: WeaponId = run.player.weapon): void {
    const t = this.t;
    const S = t.stats;
    const count = (v: number) => S.num(Math.round(v), 0);

    const { tally } = run;
    const totals: (readonly [string, string, string])[] = [
      ['weapon', S.weapon, t.upgrades[run.player.weapon].name],
      ['time', S.time, formatTime(run.time)],
      ['kills', S.kills, count(run.kills)],
      ['level', S.level, count(run.player.xp.level)],
      ['xpCollected', S.xpCollected, count(tally.xpCollected)],
      ['damageDealt', S.damageDealt, count(tally.damageDealt)],
      ['damageTaken', S.damageTaken, count(tally.damageTaken)],
      ['shotsFired', S.shotsFired, count(tally.shotsFired)],
      ['hits', S.hits, count(tally.hits)],
      ['accuracy', S.accuracy, S.percent(tally.shotsFired > 0 ? tally.hits / tally.shotsFired : 0)],
      ['cratesOpened', S.cratesOpened, count(tally.cratesOpened)],
      ['dodges', S.dodges, count(tally.dodges)],
      ['crits', S.crits, count(tally.crits)],
    ];

    const owned = WEAPON_IDS.filter((id) => run.player.levels[id] > 0);
    // The gun whose values are shown: changed in place by the list (A7), kept for a redraw.
    let shown = owned.includes(gun) ? gun : run.player.weapon;
    const attachmentsTaken = run.player.attachments ?? noAttachments();
    const statList = h('ul', { class: 'stat-list' });
    const fillValues = () => {
      clear(statList);
      statList.append(...this.statLines(run, shown, attachmentsTaken));
    };
    fillValues();

    // Only the upgrades taken (V2): a card never picked is not given away.
    const upgrades = upgradeSummary(run.player.levels, run.player.weapon).map((u) => {
      const U = t.upgrades[u.id];
      const effect =
        u.effects.length === 0 ? S.noBoostYet : u.effects.map((e) => `${S.names[e.stat]} ${statBoostText(S, e.stat, e.kind, e.amount)}`).join(', ');
      const pips = Array.from({ length: u.max }, (_, i) => h('i', { class: i < u.level ? 'pip on' : 'pip' }));
      const stowed = u.slot !== null && u.slot !== 'hands';
      return h('li', { class: `upgrade${stowed ? ' stowed' : ''}`, 'data-upgrade': u.id }, [
        h('span', { class: 'upgrade-name' }, U.name),
        h('span', { class: 'upgrade-kind' }, U.kind),
        h('span', { class: 'upgrade-level' }, S.levelOf(u.level, u.max)),
        h('span', { class: 'ladder', 'aria-hidden': 'true' }, pips),
        ...(u.slot ? [h('span', { class: `upgrade-slot slot-${u.slot}` }, S.slot[u.slot])] : []),
        h('p', { class: 'upgrade-effect' }, effect),
      ]);
    });

    // Attachments taken (X7) under the upgrades: taken once, so no level ladder.
    // An attachment whose gun was thrown away rests on record until the gun is back (Q2), and says so;
    // a Revive that has brought the survivor back says it was used (A5).
    const attachments = ATTACHMENT_IDS.filter((id) => attachmentsTaken[id]).map((id) => {
      const A = t.attachments[id];
      const gunOf = ATTACHMENTS[id].gun;
      const resting = !attachmentActive(id, run.player.levels, attachmentsTaken);
      const used = id === 'revive' && run.player.reviveUsed === true;
      const effect = used ? S.attachmentUsed : resting && gunOf ? S.attachmentResting(t.upgrades[gunOf].name) : attachmentDesc(t, id);
      const state = used ? ' used' : resting ? ' resting' : '';
      return h('li', { class: `upgrade attachment${state}`, 'data-attachment': id }, [
        h('span', { class: 'upgrade-name' }, A.name),
        h('span', { class: 'upgrade-kind' }, A.kind),
        h('span', { class: 'upgrade-level' }, t.levelUp.once),
        h('p', { class: 'upgrade-effect' }, effect),
      ]);
    });

    const section = (title: string, body: Node) =>
      h('section', { class: 'stats-section' }, [h('h3', { class: 'stats-heading' }, title), body]);

    this.open('menu-stats', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, S.title),
        section(
          S.run,
          h('dl', { class: 'run-tally' }, totals.map(([key, label, value]) =>
            h('div', { 'data-tally': key }, [h('dt', {}, label), h('dd', {}, value)]),
          )),
        ),
        section(
          S.valuesTitle,
          h('div', { class: 'stat-values' }, [
            h('p', { class: 'hint stat-hint' }, S.valuesHint),
            // Picking a gun fills the list again in place (A7): the screen stays where it was
            // scrolled to and the list itself stays, so the phone's picker stays beside it.
            this.gunPick(owned, shown, (id) => {
              shown = id;
              fillValues();
            }),
            statList,
          ]),
        ),
        section(S.upgrades, h('ul', { class: 'upgrade-list' }, [...upgrades, ...attachments])),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);
    this.back = back;
    this.redrawOpen = () => this.showStats(run, back, shown);
  }

  /**
   * The stats screen's values as rows (A6, like Brotato's list): the name and
   * the value in play, green above its base and red below it (the other way
   * round where less is better), a tap away from its details: the base, every
   * boost by its source and the total. Rows opened stay open while the run lasts,
   * also when another gun is picked.
   */
  private statLines(
    run: StatsSource,
    gun: WeaponId,
    attachments: Readonly<Record<AttachmentId, boolean>>,
  ): HTMLElement[] {
    const t = this.t;
    const S = t.stats;
    const breakdown: StatBreakdown = statBreakdown(
      run.player.levels,
      supplyBonus(run.boosts),
      gun,
      cheatBonus(run.cheats),
      run.timeOfDay === 'night',
      attachments,
      run.rules,
    );
    let open = this.statsOpen.get(run);
    if (!open) {
      open = new Set();
      this.statsOpen.set(run, open);
    }
    const opened = open;
    const row = (kind: string, label: (Node | string)[], value: string) =>
      h('div', { class: `stat-row ${kind}`, 'data-row': kind }, [h('dt', {}, label), h('dd', {}, value)]);
    const lv = (level: number) => h('span', { class: 'stat-lv' }, `${t.hud.levelShort} ${level}`);
    /** Which boost a value's supply source is: fire rate, XP, or damage for the rest. */
    const supplyLeft = (key: StatKey) =>
      key === 'fireRate' ? run.boosts.attackSpeed : key === 'xpGain' ? run.boosts.xpGain : run.boosts.damage;
    /** What a source row says: where the boost comes from, with its level or its time left. */
    const sourceLabel = (src: StatSource, key: StatKey): (Node | string)[] => {
      switch (src.id) {
        case 'supply':
          return [t.supply.source, ' ', h('span', { class: 'stat-lv' }, t.supply.secondsLeft(supplyLeft(key)))];
        case 'cheat':
          return [t.cheats.source];
        case 'night':
          return [t.maps.times.night];
        // The gun in the hands slows the soldier by its weight (B6).
        case 'weight':
          return [S.weight, ' ', h('span', { class: 'stat-lv' }, t.upgrades[gun].name)];
        // The sniper turns piercing past the cap into damage (B1).
        case 'pierceOverflow':
          return [S.pierceOverflow(PIERCE.max)];
        default:
          return isAttachmentId(src.id) ? [t.attachments[src.id].name] : [t.upgrades[src.id].name, ' ', lv(src.level)];
      }
    };
    return shownStatKeys(run.player.levels, gun, breakdown).map((key) => {
      const line = breakdown[key];
      // The rocket launcher's load is counted in rockets (B3).
      const fmt =
        key === 'magazine' ? (v: number) => magazineText(S, WEAPONS[gun].projectile, v) : S.values[key];
      const boost = (amount: number) => statBoostText(S, key, line.kind, amount);
      const rows = [row('base', [S.base], fmt(line.base))];
      if (line.sources.length === 0) rows.push(row('none', [S.boost], S.none));
      for (const src of line.sources) {
        rows.push(row('source', sourceLabel(src, key), boost(src.amount)));
      }
      if (line.sources.length > 0) rows.push(row('total', [S.totalBoost], boost(line.total)));
      const trend = statTrend(key, line);
      const detailId = `stat-detail-${key}`;
      const isOpen = opened.has(key);
      const detail = h('dl', { class: 'stat-rows stat-detail', id: detailId }, rows);
      detail.hidden = !isOpen;
      const head = h(
        'button',
        {
          class: 'stat-line-head',
          type: 'button',
          'aria-expanded': String(isOpen),
          'aria-controls': detailId,
          'data-key': `stat:${key}`,
        },
        [
          h('span', { class: 'stat-name' }, S.names[key]),
          h('span', { class: 'stat-value' }, fmt(line.value)),
          h('span', { class: 'stat-chevron', 'aria-hidden': 'true' }),
        ],
      );
      const li = h('li', { class: `stat-line ${trend}${isOpen ? ' open' : ''}`, 'data-stat': key, 'data-trend': trend }, [
        head,
        detail,
      ]);
      head.addEventListener('click', () => {
        this.deps.actions.sound?.();
        const now = !opened.has(key);
        if (now) opened.add(key);
        else opened.delete(key);
        detail.hidden = !now;
        head.setAttribute('aria-expanded', String(now));
        li.classList.toggle('open', now);
      });
      return li;
    });
  }

  /**
   * The list of guns owned above the Values (W1). Picking one changes only the
   * values under it (A7): the list itself, the focus on it and the scroll of
   * the screen all stay as they are.
   */
  private gunPick(owned: readonly WeaponId[], shown: WeaponId, onPick: (id: WeaponId) => void): HTMLElement {
    const t = this.t;
    const select = h(
      'select',
      { class: 'gun-select', 'aria-label': t.stats.gunPick, 'data-key': 'stats:gun' },
      owned.map((id) => h('option', { value: id }, t.upgrades[id].name)),
    );
    select.value = shown;
    select.addEventListener('change', () => {
      this.deps.actions.sound?.();
      onPick(select.value as WeaponId);
    });
    return h('label', { class: 'gun-pick' }, [h('span', { class: 'gun-pick-label' }, t.stats.gunPick), h('span', { class: 'gun-select-wrap cut' }, select)]);
  }

  showSettings(back: () => void): void {
    const t = this.t;
    const S = t.settings;
    const store = this.deps.settings;
    const set = (patch: Partial<Settings>) => {
      this.deps.actions.sound?.();
      store.update(patch);
    };

    const lang = radioGroup<Lang>(
      S.language,
      LANGS.map((id) => [id, LANG_NAMES[id]] as const),
      (v) => this.pickLang(v, 'settings-lang'),
      'settings-lang',
    );
    const aim = radioGroup<AimMode>(S.aimMode, [
      ['auto', S.aimAuto],
      ['manual', S.aimManual],
    ], (v) => set({ aimMode: v }));
    const hint = h('p', { class: 'hint' });
    const volume = h('input', { type: 'range', min: 0, max: 100, step: 5, 'aria-label': S.volume, class: 'slider' });
    const readout = h('output', { class: 'slider-value', 'aria-hidden': 'true' });
    volume.addEventListener('input', () => store.update({ volume: Number(volume.value) / 100 }));
    volume.addEventListener('change', () => this.deps.actions.sound?.());
    // Beside the slider a bare "Off" would read as "sound off": this switch names itself.
    const mute = toggle(t, S.mute, () => set({ muted: !store.get().muted }), true);
    const quality = radioGroup<Quality>(S.quality, [
      ['auto', S.qualityAuto],
      ['high', S.qualityHigh],
      ['low', S.qualityLow],
    ], (v) => set({ quality: v }));
    const fps = toggle(t, S.showFps, () => set({ showFps: !store.get().showFps }));
    const extra = toggle(t, S.extraInfo, () => set({ extraInfo: !store.get().extraInfo }));
    const zoom = h('input', {
      type: 'range',
      min: ZOOM.min * 100,
      max: ZOOM.max * 100,
      step: ZOOM.step * 100,
      'aria-label': S.zoom,
      class: 'slider',
      'data-key': 'settings-zoom',
    });
    const zoomText = h('output', { class: 'slider-value', 'aria-hidden': 'true' });
    // The city shows through while the camera moves, so the choice is made by eye.
    zoom.addEventListener('input', () => {
      this.peek(true);
      store.update({ zoom: Number(zoom.value) / 100 });
    });
    zoom.addEventListener('change', () => {
      this.deps.actions.sound?.();
      this.peek(false);
    });
    // Yes or No, as Eren asked; the last row, under everything else.
    const cheats = radioGroup<'yes' | 'no'>(S.cheats, [
      ['yes', S.yes],
      ['no', S.no],
    ], (v) => set({ cheats: v === 'yes' }), 'settings-cheats');

    const row = (label: string, ...controls: (Node | string)[]) =>
      h('div', { class: 'row' }, [h('span', { class: 'row-label' }, label), h('div', { class: 'row-controls' }, controls)]);

    const zoomRow = row(S.zoom, zoom, zoomText);
    zoomRow.classList.add('zoom-row');
    this.open('menu-settings', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, S.title),
        h('div', { class: 'settings' }, [
          row(S.language, lang.el),
          row(S.aimMode, aim.el),
          hint,
          row(S.volume, volume, readout, mute.el),
          row(S.quality, quality.el),
          zoomRow,
          h('p', { class: 'hint' }, S.zoomHint),
          row(S.extraInfo, extra.el),
          h('p', { class: 'hint' }, S.extraInfoHint),
          row(S.showFps, fps.el),
          row(S.cheats, cheats.el),
          h('p', { class: 'hint' }, S.cheatsHint),
          h('p', { class: 'hint cheats-warning' }, t.achievements.cheatsWarning),
        ]),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);

    const view: SettingsControls = {
      sync: (s) => {
        lang.set(s.lang);
        aim.set(s.aimMode);
        hint.textContent =
          s.aimMode === 'auto' ? S.aimAutoHint : this.deps.isTouch() ? S.aimManualHintTouch : S.aimManualHintDesktop;
        const v = String(Math.round(s.volume * 100));
        if (volume.value !== v) volume.value = v;
        readout.textContent = v;
        mute.set(s.muted);
        const z = String(Math.round(s.zoom * 100));
        if (zoom.value !== z) zoom.value = z;
        zoomText.textContent = S.zoomValue(s.zoom);
        zoom.setAttribute('aria-valuetext', S.zoomValue(s.zoom));
        quality.set(s.quality);
        fps.set(s.showFps);
        extra.set(s.extraInfo);
        cheats.set(s.cheats ? 'yes' : 'no');
      },
    };
    this.settingsView = view;
    this.back = back;
    this.redrawOpen = () => this.showSettings(back);
    view.sync(store.get());
  }

  /**
   * The cheat panel (V3), in three groups that open and close like Notion's
   * toggles (Y4): Character (the survivor's values and switches), Game (its
   * speed and how often crates drop) and Zombies (each kind's values and its
   * own special cheat, a toggle of its own inside). Each numeric cheat has −
   * and + buttons, one step a press or faster held down, either way; the
   * on/off cheats are switches. Every change goes to the run at once and the
   * readouts are read back from it. Nothing opens it while the Cheats setting
   * is off. Which groups are open is kept for the rest of the run.
   */
  showCheats(run: CheatSource, back: () => void): void {
    if (!this.deps.settings.get().cheats) return;
    const t = this.t;
    const C = t.cheats;
    const S = t.stats;
    const click = (fn: () => void) => () => {
      this.deps.actions.sound?.();
      fn();
      sync();
    };
    /** One step of a +/− button: a sound and a redraw when it moved, and whether it did (a held button stops when not). */
    const step = (fn: () => boolean | number) => (): boolean => {
      const result = fn();
      const moved = typeof result === 'number' ? result !== 0 : result;
      if (moved) this.deps.actions.sound?.();
      sync();
      return moved;
    };
    const row = (label: string, key: string, ...controls: (Node | string)[]) =>
      h('div', { class: 'row', 'data-cheat': key }, [h('span', { class: 'row-label' }, label), h('div', { class: 'row-controls' }, controls)]);
    /** A share as the panel shows it: 0%, +25% or −25%. */
    const pctText = (v: number) => (v === 0 ? S.percent(0) : S.pctBoost(v));
    const readouts: (() => void)[] = [];

    // ── Character ─────────────────────────────────────────
    const level = stepper(C.level, C, step(() => run.cheatLevel(-1)), step(() => run.cheatLevel(1)), 'cheat:level');
    const pending = h('span', { class: 'cheat-pending' });
    const statNames: Record<CheatStat, string> = {
      damage: C.damage,
      fireRate: C.fireRate,
      turnSpeed: C.turnSpeed,
      range: C.range,
      crit: C.crit,
      moveSpeed: C.moveSpeed,
      maxHp: C.maxHp,
      dodge: C.dodge,
      pickup: C.pickup,
      xpGain: C.xpGain,
      regen: C.regen,
    };
    const steppers = CHEAT_STATS.map(
      (stat) => [stat, stepper(statNames[stat], C, step(() => run.cheatStep(stat, -1)), step(() => run.cheatStep(stat, 1)), `cheat:${stat}`)] as const,
    );
    readouts.push(() => {
      const lv = run.player.xp.level;
      level.set(`${t.hud.levelShort} ${lv}`, lv > 1, true);
      pending.textContent = run.pendingLevels > 0 ? C.pending(run.pendingLevels) : '';
      for (const [stat, st] of steppers) {
        const v = cheatAmount(run.cheats, stat);
        const text = v === 0 ? (isPctCheat(stat) ? S.percent(0) : S.num(0, 0)) : isPctCheat(stat) ? S.pctBoost(v) : S.flatBoost(v);
        const limit = cheatLimit(stat);
        st.set(text, v > -limit + 1e-9, v < limit - 1e-9, v !== 0);
      }
    });
    const health = h('span', { class: 'cheat-health' });
    const heal = this.button(C.heal, () => {
      run.cheatHeal();
      sync();
    });
    heal.classList.add('cheat-heal');
    const god = toggle(t, C.godMode, click(() => run.setGodMode(!run.invulnerable)));
    const ammo = toggle(t, C.infiniteAmmo, click(() => run.setInfiniteAmmo(!run.cheats.infiniteAmmo)));
    readouts.push(() => {
      health.textContent = C.health(run.player.hp, run.player.maxHp);
      heal.disabled = run.player.hp >= run.player.maxHp;
      god.set(run.invulnerable);
      ammo.set(run.cheats.infiniteAmmo);
    });
    // One row for every gun (W2): it opens the list of guns to get.
    const guns = this.button(C.gunsOpen, () => this.showCheatGuns(run, () => this.showCheats(run, back)));
    guns.classList.add('cheat-guns-open');
    // The same for every attachment (beta 1.1): one row, one list.
    const attachmentsOpen = this.button(C.gunsOpen, () => this.showCheatAttachments(run, () => this.showCheats(run, back)));
    attachmentsOpen.classList.add('cheat-attachments-open');

    // ── Game ──────────────────────────────────────────────
    const speeds = CHEATS.gameSpeeds.map((v) => [String(v), C.gameSpeedValue(v)] as const);
    const gameSpeed = radioGroup<string>(C.gameSpeed, speeds, (v) => {
      if (run.setGameSpeed(Number(v))) this.deps.actions.sound?.();
      sync();
    }, 'cheat-speed');
    readouts.push(() => gameSpeed.set(String(run.cheats.gameSpeed)));
    /** A − value + row for a step cheat of the Game group or a zombie's special one. */
    const special = (cheat: SpecialCheat, name: string) => {
      const st = stepper(name, C, step(() => run.cheatSpecialStep(cheat, -1)), step(() => run.cheatSpecialStep(cheat, 1)), `cheat:${cheat}`);
      const [min, max] = specialRange();
      readouts.push(() => {
        const v = specialAmount(run.cheats, cheat);
        st.set(pctText(v), v > min + 1e-9, v < max - 1e-9, v !== 0);
      });
      return st;
    };
    const crates = special('crateRate', C.crateRate);
    const lootOpen = this.button(C.lootOpen, () => this.showCheatLoot(run, () => this.showCheats(run, back)));
    lootOpen.classList.add('cheat-loot-open');

    // ── Zombies ───────────────────────────────────────────
    const zombieGroups = ENEMY_KINDS.map((kind) => {
      const rows = enemyCheatStats(kind).map((stat) => {
        const name = C.enemyStats[stat];
        const st = stepper(
          `${C.zombieNames[kind]}: ${name}`,
          C,
          step(() => run.cheatEnemyStep(kind, stat, -1)),
          step(() => run.cheatEnemyStep(kind, stat, 1)),
          `cheat:${kind}:${stat}`,
        );
        const [min, max] = enemyCheatRange(stat);
        readouts.push(() => {
          const v = run.cheats.enemies[kind][stat];
          st.set(pctText(v), v > min + 1e-9, v < max - 1e-9, v !== 0);
        });
        return row(name, `${kind}:${stat}`, st.el);
      });
      // Each kind's own cheat, if it has one.
      if (kind === 'runner') {
        const stealth = toggle(t, C.stealth, click(() => run.setRunnerStealth(!run.cheats.runnerStealth)));
        readouts.push(() => stealth.set(run.cheats.runnerStealth));
        rows.push(row(C.stealth, 'runner:stealth', stealth.el), h('p', { class: 'hint' }, C.stealthHint));
      } else if (kind === 'exploder') {
        const oneShot = toggle(t, C.oneShot, click(() => run.setExploderOneShot(!run.cheats.exploderOneShot)));
        readouts.push(() => oneShot.set(run.cheats.exploderOneShot));
        rows.push(row(C.oneShot, 'exploder:oneShot', oneShot.el), h('p', { class: 'hint' }, C.oneShotHint));
      } else if (kind === 'tank') {
        rows.push(row(C.slamArea, 'tank:slam', special('tankSlam', `${C.zombieNames.tank}: ${C.slamArea}`).el));
      } else if (kind === 'spitter') {
        rows.push(row(C.spitSpeed, 'spitter:spitSpeed', special('spitSpeed', `${C.zombieNames.spitter}: ${C.spitSpeed}`).el));
      }
      return this.cheatGroup(run, `zombie:${kind}`, C.zombieNames[kind], rows, 'sub');
    });

    this.open('menu-cheats', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, C.title),
        h('p', { class: 'hint' }, C.hint),
        h('div', { class: 'settings cheats' }, [
          this.cheatGroup(run, 'character', C.groups.character, [
            row(C.level, 'level', pending, level.el),
            h('p', { class: 'hint' }, C.levelHint),
            ...steppers.map(([stat, st]) => row(statNames[stat], stat, st.el)),
            row(C.godMode, 'godMode', god.el),
            h('div', { class: 'row cheat-health-row', 'data-cheat': 'heal' }, [health, h('div', { class: 'row-controls' }, [heal])]),
            row(C.infiniteAmmo, 'infiniteAmmo', ammo.el),
            row(C.guns, 'guns', guns),
            row(C.attachments, 'attachments', attachmentsOpen),
          ]),
          this.cheatGroup(run, 'game', C.groups.game, [
            row(C.gameSpeed, 'gameSpeed', gameSpeed.el),
            row(C.crateRate, 'crateRate', crates.el),
            row(C.loot, 'loot', lootOpen),
          ]),
          this.cheatGroup(run, 'zombies', C.groups.zombies, zombieGroups),
        ]),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);

    /** Reads every value back from the run. */
    const sync = () => {
      for (const r of readouts) r();
    };
    sync();
    this.back = back;
    this.redrawOpen = () => this.showCheats(run, back);
  }

  /**
   * One group of the cheat panel (Y4): a header button with a turning arrow
   * that opens and closes the rows under it, like a Notion toggle. `sub`
   * draws a group inside another one (each kind of zombie).
   */
  private cheatGroup(run: CheatSource, id: CheatGroup, label: string, body: Node[], variant: '' | 'sub' = ''): HTMLElement {
    let open = this.cheatGroupsOpen.get(run);
    if (!open) {
      open = new Set(OPEN_AT_FIRST);
      this.cheatGroupsOpen.set(run, open);
    }
    const openSet = open;
    const group = foldGroup(
      `cheat-group:${id}`,
      label,
      body,
      openSet.has(id),
      (isOpen) => {
        this.deps.actions.sound?.();
        if (isOpen) openSet.add(id);
        else openSet.delete(id);
      },
      variant,
    );
    group.dataset.group = id;
    return group;
  }

  /**
   * The Guns cheat's list (W2): every gun in the game, each a tile with its
   * picture and name. A tap gives the gun at level 1, into the hands. A gun
   * already owned is faded and cannot be picked; its tile says so.
   */
  showCheatGuns(run: CheatSource, back: () => void): void {
    if (!this.deps.settings.get().cheats) return;
    const t = this.t;
    const C = t.cheats;
    const tiles = WEAPON_IDS.map((id) => {
      const owned = run.player.levels[id] > 0;
      // How rare the gun's card is, as the cards say it; the starting gun has no card.
      const rarity = NEW_WEAPON_RARITY[id];
      const rarityText = rarity ? t.rarity[rarity] : C.startingGun;
      const picture = this.deps.thumbnail?.(id) ?? null;
      const art = picture ? h('img', { src: picture, alt: '', draggable: 'false' }) : icon(id);
      const tile = h(
        'button',
        {
          type: 'button',
          class: `gun-tile cut${owned ? ' owned' : ''}`,
          'data-gun': id,
          'data-key': `cheat-gun:${id}`,
          'data-rarity': rarity ?? undefined,
          'aria-label': `${owned ? C.gunOwned(t.upgrades[id].name) : C.gunGet(t.upgrades[id].name)} (${rarityText})`,
        },
        [
          h('span', { class: 'gun-tile-art' }, art),
          h('span', { class: 'gun-tile-name' }, t.upgrades[id].name),
          h('span', { class: 'gun-tile-rarity' }, rarityText),
          h('span', { class: 'gun-tile-state' }, owned ? C.owned : C.get),
        ],
      );
      tile.disabled = owned;
      tile.addEventListener('click', () => {
        // A gun for a full slot throws the gun there away: ask first, as the cards do (Z3).
        const drop = gunInSlot(run.player.levels, WEAPONS[id].slot);
        if (drop && !owned) {
          this.deps.actions.sound?.();
          this.showCheatSwap(run, back, id, drop);
          return;
        }
        this.giveCheatGun(run, back, id);
      });
      return tile;
    });
    this.open('menu-cheat-guns', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, C.gunsTitle),
        h('p', { class: 'hint' }, C.gunsHint),
        h('div', { class: 'gun-tiles' }, tiles),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);
    this.back = back;
    this.redrawOpen = () => this.showCheatGuns(run, back);
  }

  /**
   * The Attachments cheat's list (beta 1.1), built like the Guns list (W2): a
   * tile per attachment, its icon over its name. A tap takes it at once, as its
   * card would. One taken is faded and says so; one whose gun is not owned, or a
   * Revive used up (A5), is faded and says why.
   */
  showCheatAttachments(run: CheatSource, back: () => void): void {
    if (!this.deps.settings.get().cheats) return;
    const t = this.t;
    const C = t.cheats;
    const taken = run.player.attachments ?? noAttachments();
    const tiles = ATTACHMENT_IDS.map((id) => {
      const A = t.attachments[id];
      const gun = ATTACHMENTS[id].gun;
      const isTaken = taken[id];
      const usedUp = id === 'revive' && run.player.reviveUsed === true;
      const can = run.canCheatAttachment(id);
      const state = isTaken ? C.owned : usedUp ? C.used : !can && gun ? C.needsGun(t.upgrades[gun].name) : C.get;
      const label = isTaken ? C.attachmentOwned(A.name) : can ? C.attachmentGet(A.name) : C.attachmentLocked(A.name, state);
      const tile = h(
        'button',
        {
          type: 'button',
          class: `gun-tile attachment-tile cut ${ATTACHMENTS[id].rarity}${isTaken ? ' owned' : !can ? ' locked' : ''}`,
          'data-attachment': id,
          'data-rarity': ATTACHMENTS[id].rarity,
          'data-key': `cheat-attachment:${id}`,
          'aria-label': label,
        },
        [
          h('span', { class: 'gun-tile-art' }, icon(id)),
          h('span', { class: 'gun-tile-name' }, A.name),
          h('span', { class: 'gun-tile-rarity' }, t.rarity[ATTACHMENTS[id].rarity]),
          h('span', { class: 'gun-tile-state' }, state),
        ],
      );
      tile.disabled = !can;
      tile.addEventListener('click', () => {
        if (!run.cheatAttachment(id)) return;
        this.deps.actions.sound?.();
        // The tile taken takes no more taps, so the focus goes where the screen puts it (Back).
        this.showCheatAttachments(run, back);
      });
      return tile;
    });
    this.open('menu-cheat-attachments', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, C.attachmentsTitle),
        h('p', { class: 'hint' }, C.attachmentsHint),
        h('div', { class: 'gun-tiles' }, tiles),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);
    this.back = back;
    this.redrawOpen = () => this.showCheatAttachments(run, back);
  }

  /**
   * The Loot cheat's list, built like the Guns list: a tile per loot a crate can
   * hold. A tap leaves one at the survivor's feet, and the tile counts them; they
   * are taken, as a crate's are, once play goes on.
   */
  showCheatLoot(run: CheatSource, back: () => void, dropped: Partial<Record<LootKind, number>> = {}): void {
    if (!this.deps.settings.get().cheats) return;
    const t = this.t;
    const C = t.cheats;
    const tiles = LOOT_KINDS.map((kind) => {
      const can = run.canCheatLoot(kind);
      const rarity = DEFAULT_CRATE_SETTINGS.rarity[kind];
      const n = dropped[kind] ?? 0;
      const tile = h(
        'button',
        {
          type: 'button',
          class: `gun-tile loot-tile cut${can ? '' : ' locked'}`,
          'data-loot': kind,
          'data-rarity': rarity,
          'data-key': `cheat-loot:${kind}`,
          'aria-label': C.lootDrop(t.supply.loot[kind]),
        },
        [
          h('span', { class: 'gun-tile-art' }, icon(LOOT_ICON[kind])),
          h('span', { class: 'gun-tile-name' }, t.supply.loot[kind]),
          h('span', { class: 'gun-tile-rarity' }, rarity === 'never' ? '' : t.rarity[rarity]),
          h('span', { class: 'gun-tile-state' }, n > 0 ? C.lootDropped(n) : can ? C.lootOpen : C.lootNoGun),
        ],
      );
      tile.disabled = !can;
      tile.addEventListener('click', () => {
        if (!run.cheatLoot(kind)) return;
        this.deps.actions.sound?.();
        this.showCheatLoot(run, back, { ...dropped, [kind]: n + 1 });
        this.el.querySelector<HTMLElement>(`[data-key="cheat-loot:${kind}"]`)?.focus({ preventScroll: true });
      });
      return tile;
    });
    this.open('menu-cheat-loot', [
      h('div', { class: 'menu-panel' }, [
        h('h2', { class: 'heading' }, C.lootTitle),
        h('p', { class: 'hint' }, C.lootHint),
        h('div', { class: 'gun-tiles loot-tiles' }, tiles),
        h('nav', { class: 'actions' }, [this.button(t.menu.back, back, 'primary')]),
      ]),
    ]);
    this.back = back;
    this.redrawOpen = () => this.showCheatLoot(run, back, dropped);
  }

  /** Gives a gun through the cheat and shows the list again, the focus on its tile. */
  private giveCheatGun(run: CheatSource, back: () => void, id: WeaponId): void {
    if (!run.cheatGun(id)) return;
    this.deps.actions.sound?.();
    this.showCheatGuns(run, back);
    this.el.querySelector<HTMLElement>(`[data-key="cheat-gun:${id}"]`)?.focus({ preventScroll: true });
  }

  /** The swap question for the Guns cheat (Z3): Yes gives the gun, No goes back to the list. */
  private showCheatSwap(run: CheatSource, back: () => void, take: WeaponId, drop: WeaponId): void {
    const t = this.t;
    const toList = () => {
      this.showCheatGuns(run, back);
      this.el.querySelector<HTMLElement>(`[data-key="cheat-gun:${take}"]`)?.focus({ preventScroll: true });
    };
    const stats = swapPreview(
      run.player.levels,
      take,
      drop,
      supplyBonus(run.boosts),
      cheatBonus(run.cheats),
      run.timeOfDay === 'night',
      run.player.attachments ?? noAttachments(),
      run.rules,
    );
    this.open('menu-cheat-swap', [
      h(
        'div',
        { class: 'menu-panel swap-confirm', role: 'alertdialog', 'aria-labelledby': 'swap-title' },
        swapContent(t, take, drop, stats, () => this.giveCheatGun(run, back, take), () => {
          this.deps.actions.sound?.();
          toList();
        }),
      ),
    ]);
    this.back = toList;
    this.redrawOpen = () => this.showCheatSwap(run, back, take, drop);
    this.el.querySelector<HTMLElement>('[data-key="swap:no"]')?.focus({ preventScroll: true });
  }

  showResult(run: ResultSource): void {
    const won = run.state === 'victory';
    const byDay = run.timeOfDay === 'day';
    const a = this.deps.actions;
    const t = this.t;
    const R = t.result;
    const earned = earnedInRun(t, this.deps.achievements);
    this.open(`menu-result ${won ? 'victory' : 'defeat'}${earned.length > 0 ? ' with-earned' : ''}`, [
      h('div', { class: 'menu-panel' }, [
        ...(run.challenge ? [h('p', { class: 'result-challenge' }, t.challenges.names[run.challenge])] : []),
        h('h2', { class: 'heading result-title' }, won ? (byDay ? R.victoryDay : R.victory) : R.defeat),
        h('p', { class: 'tagline' }, won ? (byDay ? R.victoryDaySub : R.victorySub) : R.defeatSub),
        h('dl', { class: 'stats' }, [
          h('div', {}, [h('dt', {}, R.time), h('dd', {}, formatTime(run.time))]),
          h('div', {}, [h('dt', {}, R.kills), h('dd', {}, String(run.kills))]),
          h('div', {}, [h('dt', {}, R.level), h('dd', {}, String(run.player.xp.level))]),
        ]),
        ...voidNote(t, this.deps.achievements),
        ...earned,
        h('nav', { class: 'actions' }, [
          this.button(t.menu.retry, () => a.retry(), 'primary'),
          this.button(t.menu.stats, () => this.showStats(run, () => this.showResult(run))),
          ...(run.challenge ? [this.button(t.challenges.title, () => this.showChallenges(() => this.showResult(run)))] : []),
          this.button(t.menu.mainMenu, () => a.mainMenu()),
        ]),
      ]),
    ]);
    this.redrawOpen = () => this.showResult(run);
  }

  /** Escape: goes back from a sub-screen and returns true; false elsewhere. */
  escape(): boolean {
    const back = this.back;
    if (!back || this.el.hidden) return false;
    this.deps.actions.sound?.();
    back();
    return true;
  }

  /** True while the city can be seen through the open menu. */
  get peeking(): boolean {
    return this.peekTimer !== null || this.el.classList.contains('peek');
  }

  /** Shows the city through the menu; let go, the menu comes back a moment later. */
  private peek(on: boolean): void {
    if (this.peekTimer !== null) clearTimeout(this.peekTimer);
    this.peekTimer = null;
    if (on) this.el.classList.add('peek');
    else this.peekTimer = setTimeout(() => this.endPeek(), PEEK_MS);
  }

  private endPeek(): void {
    if (this.peekTimer !== null) clearTimeout(this.peekTimer);
    this.peekTimer = null;
    this.el.classList.remove('peek');
  }

  hide(): void {
    this.endPeek();
    this.el.hidden = true;
    this.settingsView = null;
    this.back = null;
    this.redrawOpen = null;
    clear(this.el);
  }

  /** Replaces the open screen with `content` and focuses its first button. */
  private open(kind: string, content: (Node | string)[]): void {
    this.endPeek();
    this.settingsView = null;
    this.back = null;
    this.redrawOpen = null;
    clear(this.el);
    const screen = h('section', { class: `screen ${kind}` }, content);
    this.el.append(screen);
    this.fits?.disconnect();
    for (const box of [screen, ...screen.children]) this.fits?.observe(box);
    // The pause menu's own screens (stats, settings, cheats) stand where the HUD is: styles.css hides it under them.
    this.el.parentElement?.setAttribute('data-menu', kind);
    this.el.hidden = false;
    // The screen's first action (not the language switch above it) takes the focus.
    (this.el.querySelector<HTMLButtonElement>('nav.actions button') ?? this.el.querySelector<HTMLButtonElement>('button'))?.focus({
      preventScroll: true,
    });
  }

  private button(label: string, fn: () => void, variant = ''): HTMLButtonElement {
    const b = h('button', { class: `btn cut${variant ? ` ${variant}` : ''}`, type: 'button' }, label);
    b.addEventListener('click', () => {
      this.deps.actions.sound?.();
      fn();
    });
    return b;
  }
}

/** What a difficulty changes, in words: Normal changes nothing. */
function difficultyEffect(M: Strings['maps'], id: DifficultyId): string {
  const m = DIFFICULTY_MODES[id];
  if (id === 'normal') return M.normalHint;
  return M.effect(m.hp - 1, m.damage - 1, m.attackSpeed - 1, m.speed - 1, m.count - 1);
}

/**
 * A boost as the stats screen writes it: a share of the base as a percentage,
 * a flat amount in units, and a chance (crit, dodge: A2/A3) in percentage points.
 */
export function statBoostText(S: Strings['stats'], key: StatKey, kind: BoostKind, amount: number): string {
  if (kind === 'pct' || key === 'critChance' || key === 'dodge') return S.pctBoost(amount);
  // A time in seconds to the hundredth, as the times themselves are shown.
  if (key === 'reloadTime' || key === 'shellTime') return S.secondsBoost(amount);
  return S.flatBoost(amount);
}
