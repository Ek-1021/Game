/**
 * In-play overlay: a thin XP bar across the top with the level, the time
 * under it, kills and the pause button on the right, the weapon and passives
 * on the left with the supply boosts in force under them, a health bar with
 * its number (80/100) under the survivor's feet and the rounds left under it
 * (a filling bar while reloading; with the dual pistols out, one count per
 * pistol, the left hand's on the left), the boss bar while the boss lives, a short
 * warning banner, the supply crate's marker (over the crate, or on the page
 * edge toward it, with its distance) and a short note of what loot gave. It
 * writes to the page only when a shown value changes, so the per-frame
 * `update` costs next to nothing. `relabel` rewrites its fixed texts after a
 * language change.
 */
import {
  CRATE,
  SUPPLY_BOOST,
  SUPPLY_BOOSTS,
  UPGRADE_IDS,
  WEAPON_IDS,
  WEAPONS,
  type AttachmentId,
  type RunRules,
  type SupplyBoost,
  type UpgradeId,
  type WeaponId,
} from '../config/balance';
import { DEFAULT_LANG, formatTime, stringsFor, type Strings } from '../config/strings';
import { dualPistolsInHands } from '../sim/attachments';
import { xpToNext } from '../sim/leveling';
import type { UpgradeLevels } from '../sim/stats';
import { h } from './dom';
import { placeMarker, type Inset } from './edge-marker';
import { icon } from './icons';

/** What the HUD reads from a run (a Run satisfies it). */
export interface HudSource {
  time: number;
  kills: number;
  player: {
    /** Where the survivor stands (for the crate's distance and direction). */
    x?: number;
    z?: number;
    hp: number;
    maxHp: number;
    levels: UpgradeLevels;
    /** The gun in the hands (U8). */
    weapon: WeaponId;
    /** Rounds kept in each gun while it is put away (the one in the hands counts in `ammo`). */
    rounds: Readonly<Record<WeaponId, number>>;
    xp: { level: number; xp: number };
    ammo: number;
    reloadLeft: number;
    stats: { magazine: number; reloadSec: number; reload?: 'magazine' | 'shells'; fuelPerShot?: number };
    /** Attachments taken (X7); absent counts as none. */
    attachments?: Readonly<Record<AttachmentId, boolean>>;
    /** The second pistol's magazine (X7), counted while the dual pistols are out. */
    offhand?: { ammo: number; reloadLeft: number };
  };
  boss: { hp: number; maxHp: number; alive: boolean } | null;
  /** The supply crate standing in the city, if any. */
  crate?: { x: number; z: number; alive: boolean } | null;
  /** Seconds left of each supply boost. */
  boosts?: Readonly<Record<SupplyBoost, number>>;
  /** How much longer than usual a boost lasts in this run (the player's crate settings). */
  crateSettings?: { readonly duration: number };
  /** A challenge's rules, as far as the HUD shows them: the gun race's step, and which of its Giants stands. */
  rules?: RunRules;
  raceStep?: number;
  raceKills?: number;
  /** Giants that have come so far. */
  giantsCome?: number;
}

/** A world point (m) on the page (px). */
export type WorldToPage = (x: number, y: number, z: number) => { x: number; y: number };

/** The page size and the parts of it a notch or rounded corner covers. */
export interface Viewport {
  w: number;
  h: number;
  safe: Inset;
}

/** Seconds of play a warning banner stays up. */
export const WARNING_SEC = 3;
/** Below this health share the bar is marked low. */
const LOW_HP = 0.3;
/** At or below this share of the magazine the round count is marked low. */
const LOW_AMMO = 0.25;
/** Seconds of play the note of what loot gave stays up. */
export const TOAST_SEC = 1.6;
/** The crate's marker floats this high over the crate (m): clear of it from the game camera. */
export const MARKER_LIFT = CRATE.height + 1.6;
/** How far inside the safe area an edge marker stays (px): clear of the top bar with the map button under it, and the page edge. */
export const MARKER_INSET: Inset = { top: 114, right: 34, bottom: 44, left: 34 };
/** The note of what loot gave floats this high over the survivor's feet (m). */
const TOAST_LIFT = 2.3;
/** A point this far from the survivor toward the crate gives the marker's direction (m). */
const DIRECTION_STEP = 1;

export interface HudOptions {
  onPause: () => void;
  /** The map button was pressed. */
  onMap?: () => void;
  /** A weapon button was pressed (U8). */
  onSwitchWeapon?: (id: WeaponId) => void;
  /** Picture of a gun (data URL) for its button, or null to use the icon. */
  thumbnail?: (gun: WeaponId) => string | null;
  /** Texts of the language in use (English if omitted). */
  text?: () => Strings;
  /** The page size and safe area (measured from the page if omitted). */
  viewport?: () => Viewport;
}

/** The banner's colour: danger red, supply yellow, or the XP green of a Revive (beta 1.1, A5). */
export type BannerTone = 'danger' | 'supply' | 'revive' | 'challenge';

export class Hud {
  readonly el: HTMLElement;
  private readonly xpFill: HTMLElement;
  private readonly levelEl: HTMLElement;
  private readonly timeEl: HTMLElement;
  private readonly killsEl: HTMLElement;
  private readonly build: HTMLElement;
  private readonly slots = new Map<UpgradeId, { el: HTMLElement; num: HTMLElement }>();
  private readonly hpBar: HTMLElement;
  private readonly hpFill: HTMLElement;
  /** The "80/100" inside the health bar; its text node is rewritten in place. */
  private readonly hpNum = document.createTextNode('');
  /** The round counts under the health bar: the gun in the hands, and the left pistol's (X7). */
  private readonly ammoRow: HTMLElement;
  private readonly ammo: AmmoCounter;
  private readonly ammoLeft: AmmoCounter;
  /** The gun race's step and the kills to the next gun, under the clock. */
  private readonly raceEl: HTMLElement;
  private readonly raceStep = document.createTextNode('');
  private readonly raceLeft = document.createTextNode('');
  private readonly raceFill: HTMLElement;
  private readonly bossBar: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly pauseBtn: HTMLElement;
  private readonly mapBtn: HTMLElement;
  private readonly mapKey: HTMLElement;
  private readonly killsWrap: HTMLElement;
  private readonly marker: HTMLElement;
  private readonly markerArrow: HTMLElement;
  /** The marker's "23 m"; its text node is rewritten in place. */
  private readonly markerDist = document.createTextNode('');
  private readonly boostEls = new Map<SupplyBoost, { el: HTMLElement; name: HTMLElement; sec: Text; bar: HTMLElement }>();
  private readonly toastEl: HTMLElement;
  /** The two weapon buttons (U8), shown once both guns are owned. */
  private readonly weapons: HTMLElement;
  private readonly weaponBtns = new Map<
    WeaponId,
    { el: HTMLButtonElement; rounds: Text; fill: HTMLElement; art: HTMLElement; pictured: boolean }
  >();
  private readonly thumbnail: ((gun: WeaponId) => string | null) | undefined;
  private readonly safeProbe: HTMLElement;
  private readonly viewport: () => Viewport;
  private readonly text: () => Strings;
  /** What the banner says, read again on a language change. */
  private warnText: () => string = () => '';
  /** What the loot note says, read again on a language change. */
  private toastText: () => string = () => '';
  private toastUntil = -Infinity;

  // Last values written, so unchanged ones are skipped.
  private shown = {
    xp: -1,
    level: -1,
    sec: -1,
    kills: -1,
    hp: -1,
    hpText: '',
    low: false,
    x: NaN,
    y: NaN,
    boss: -1,
    bossName: '',
    race: '',
    buildKey: '',
    dual: false,
    marker: false,
    markerX: NaN,
    markerY: NaN,
    markerAngle: NaN,
    markerOff: false,
    markerMetres: -1,
    markerLabel: '',
    boostKey: '',
    boostBars: '',
    toastX: NaN,
    toastY: NaN,
    weaponsKey: '',
    weaponFill: -1,
  };
  private warnUntil = -Infinity;
  private lastTime = 0;

  constructor(parent: HTMLElement, opts: HudOptions) {
    const english = stringsFor(DEFAULT_LANG);
    this.text = opts.text ?? (() => english);
    this.xpFill = h('i', { class: 'xpfill' });
    this.levelEl = h('span', { class: 'hud-level' });
    this.timeEl = h('span', { class: 'time' });
    this.killsEl = h('b');
    this.raceFill = h('i');
    this.raceEl = h('div', { class: 'race' }, [
      h('span', { class: 'race-step' }, this.raceStep),
      h('span', { class: 'race-bar', 'aria-hidden': 'true' }, this.raceFill),
      h('span', { class: 'race-left' }, this.raceLeft),
    ]);
    this.raceEl.hidden = true;
    this.build = h('ul', { class: 'build' });
    this.hpFill = h('i');
    this.hpBar = h('div', { class: 'hpbar', role: 'meter', 'aria-valuemin': '0' }, [
      this.hpFill,
      h('span', { class: 'hpnum' }, this.hpNum),
    ]);
    this.ammo = new AmmoCounter('ammo');
    this.ammoLeft = new AmmoCounter('ammo ammo-left');
    this.ammoLeft.el.hidden = true;
    this.ammoRow = h('div', { class: 'ammo-row' }, [this.ammo.el, this.ammoLeft.el]);
    this.bossFill = h('i', { class: 'bossfill' });
    this.bossName = h('span', { class: 'boss-name' });
    this.bossBar = h('div', { class: 'bossbar' }, [
      this.bossName,
      h('div', { class: 'bar' }, this.bossFill),
    ]);
    this.bossBar.hidden = true;
    this.banner = h('div', { class: 'banner', role: 'status' });
    this.banner.hidden = true;
    this.markerArrow = h('i', { class: 'crate-arrow', 'aria-hidden': 'true' });
    this.marker = h('div', { class: 'crate-marker', role: 'img' }, [
      this.markerArrow,
      h('span', { class: 'crate-badge cut' }, icon('crate')),
      h('b', { class: 'crate-dist', 'aria-hidden': 'true' }, this.markerDist),
    ]);
    this.marker.hidden = true;
    this.toastEl = h('div', { class: 'loot-toast', role: 'status' });
    this.toastEl.hidden = true;
    this.safeProbe = h('div', { class: 'safe-probe', 'aria-hidden': 'true' });
    const boostList = h('ul', { class: 'boosts' });
    for (const k of SUPPLY_BOOSTS) {
      const name = h('span', { class: 'boost-name' });
      const sec = document.createTextNode('');
      const bar = h('i', { class: 'boost-time' });
      const el = h('li', { class: 'boost cut', 'data-boost': k }, [icon(k), name, h('b', { class: 'boost-sec' }, sec), bar]);
      el.hidden = true;
      this.boostEls.set(k, { el, name, sec, bar });
      boostList.append(el);
    }

    this.thumbnail = opts.thumbnail;
    this.weapons = h('div', { class: 'weapons', role: 'group', 'data-ui': true });
    this.weapons.hidden = true;
    for (const id of WEAPON_IDS) {
      const rounds = document.createTextNode('');
      const fill = h('i', { class: 'weapon-fill', 'aria-hidden': 'true' });
      const art = h('span', { class: 'weapon-art', 'aria-hidden': 'true' }, icon(id));
      const el = h('button', { class: 'weapon-btn cut', type: 'button', 'data-weapon': id, 'aria-pressed': 'false' }, [
        art,
        h('b', { class: 'weapon-rounds', 'aria-hidden': 'true' }, rounds),
        h('span', { class: 'weapon-key', 'aria-hidden': 'true' }, String(slotKey(id))),
        fill,
      ]) as HTMLButtonElement;
      el.addEventListener('click', () => opts.onSwitchWeapon?.(id));
      this.weaponBtns.set(id, { el, rounds, fill, art, pictured: false });
      this.weapons.append(el);
    }

    const pause = h('button', { class: 'pause-btn cut', type: 'button' }, icon('pause'));
    pause.addEventListener('click', () => opts.onPause());
    this.pauseBtn = pause;
    // Small to the eye, a full thumb's width to the touch.
    this.mapKey = h('span', { class: 'map-key', 'aria-hidden': 'true' });
    this.mapBtn = h('button', { class: 'map-btn', type: 'button', 'data-ui': true }, h('span', { class: 'map-btn-face cut' }, [icon('map'), this.mapKey]));
    this.mapBtn.addEventListener('click', () => opts.onMap?.());
    this.killsWrap = h('span', { class: 'kills' }, [icon('kills'), this.killsEl]);

    this.el = h('div', { class: 'hud' }, [
      this.safeProbe,
      h('div', { class: 'xpbar', 'aria-hidden': 'true' }, this.xpFill),
      h('div', { class: 'hud-top' }, [
        h('div', { class: 'hud-left' }, [this.build, boostList]),
        h('div', { class: 'clock' }, [this.levelEl, this.timeEl, this.raceEl]),
        h('div', { class: 'hud-right' }, [
          this.killsWrap,
          pause,
        ]),
      ]),
      this.mapBtn,
      this.bossBar,
      this.banner,
      this.hpBar,
      this.ammoRow,
      this.toastEl,
      this.marker,
      this.weapons,
    ]);
    parent.append(this.el);
    this.viewport = opts.viewport ?? (() => this.measure(parent));
    this.relabel();
  }

  /** The page size and safe area, read from the page. */
  private measure(parent: HTMLElement): Viewport {
    const w = parent.clientWidth;
    const hgt = parent.clientHeight;
    const p = this.safeProbe;
    // The probe spans the safe area; without layout (no size) the whole page counts.
    if (p.offsetWidth <= 0 || p.offsetHeight <= 0) return { w, h: hgt, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
    const top = p.offsetTop;
    const left = p.offsetLeft;
    return { w, h: hgt, safe: { top, left, right: w - left - p.offsetWidth, bottom: hgt - top - p.offsetHeight } };
  }

  /** Rewrites every fixed text in the language in use. */
  relabel(): void {
    const t = this.text();
    this.pauseBtn.setAttribute('aria-label', t.hud.pause);
    this.pauseBtn.setAttribute('title', t.hud.pause);
    this.mapBtn.setAttribute('aria-label', t.hud.map);
    this.mapBtn.setAttribute('title', t.hud.map);
    this.mapKey.textContent = t.hud.mapKey;
    this.killsWrap.setAttribute('aria-label', t.hud.kills);
    this.killsWrap.setAttribute('title', t.hud.kills);
    this.hpBar.setAttribute('aria-label', t.hud.health);
    this.weapons.setAttribute('aria-label', t.hud.weapons);
    for (const id of WEAPON_IDS) {
      const label = t.hud.weaponButton(t.upgrades[id].name, slotKey(id));
      const btn = this.weaponBtns.get(id)!.el;
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    }
    if (!this.banner.hidden) this.banner.textContent = this.warnText();
    if (!this.toastEl.hidden) this.toastEl.textContent = this.toastText();
    // Force the level, the build slots, the round count, the marker and the boosts to be written again.
    this.shown.level = -1;
    this.shown.buildKey = '';
    this.ammo.invalidate();
    this.ammoLeft.invalidate();
    this.shown.markerLabel = '';
    this.shown.markerMetres = -1;
    this.shown.boostKey = '';
    this.shown.bossName = '';
    this.shown.race = '';
  }

  /** Extra info setting: shows or hides the health bar and its number. */
  showHealth(on: boolean): void {
    if (this.hpBar.hidden === !on) return;
    this.hpBar.hidden = !on;
  }

  /**
   * Shows a warning in the banner until `WARNING_SEC` of play after `time`.
   * Pass a function to have the text follow a language change.
   */
  warn(text: string | (() => string), time: number, tone: BannerTone = 'danger'): void {
    this.warnText = typeof text === 'function' ? text : () => text;
    this.banner.textContent = this.warnText();
    this.banner.dataset.tone = tone;
    this.banner.hidden = false;
    this.warnUntil = time + WARNING_SEC;
  }

  /** Shows what loot gave over the survivor for `TOAST_SEC` of play after `time`. */
  toast(text: () => string, time: number): void {
    this.toastText = text;
    this.toastEl.textContent = text();
    this.toastEl.hidden = false;
    // Restart the rise even when one is still showing.
    this.toastEl.classList.remove('show');
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('show');
    this.toastUntil = time + TOAST_SEC;
  }

  /**
   * Call every frame while playing; `projectPlayer` gives the feet in page
   * pixels, `world` any world point (needed for the crate marker and the loot note).
   */
  update(run: HudSource, projectPlayer: () => { x: number; y: number }, world?: WorldToPage): void {
    const p = run.player;
    const s = this.shown;
    this.lastTime = run.time;

    const xp = Math.min(1, Math.max(0, p.xp.xp / xpToNext(p.xp.level)));
    if (xp !== s.xp) {
      s.xp = xp;
      this.xpFill.style.transform = `scaleX(${xp.toFixed(4)})`;
    }
    if (p.xp.level !== s.level) {
      s.level = p.xp.level;
      this.levelEl.textContent = `${this.text().hud.levelShort} ${p.xp.level}`;
    }
    const sec = Math.floor(run.time);
    if (sec !== s.sec) {
      s.sec = sec;
      this.timeEl.textContent = formatTime(sec);
    }
    if (run.kills !== s.kills) {
      s.kills = run.kills;
      this.killsEl.textContent = String(run.kills);
    }
    this.updateBuild(p.levels, p.weapon);
    this.updateWeapons(p);

    const hp = p.maxHp > 0 ? Math.max(0, Math.min(1, p.hp / p.maxHp)) : 0;
    if (hp !== s.hp) {
      s.hp = hp;
      this.hpFill.style.transform = `scaleX(${hp.toFixed(4)})`;
    }
    // A sliver of a point left is still alive: round up (the epsilon absorbs float dust).
    const now = Math.max(0, Math.ceil(p.hp - 1e-6));
    const max = Math.round(p.maxHp);
    const hpText = `${now}/${max}`;
    if (hpText !== s.hpText) {
      s.hpText = hpText;
      this.hpNum.data = hpText;
      this.hpBar.setAttribute('aria-valuenow', String(now));
      this.hpBar.setAttribute('aria-valuemax', String(max));
    }
    const low = hp < LOW_HP;
    if (low !== s.low) {
      s.low = low;
      this.hpBar.classList.toggle('low', low);
    }
    const feet = projectPlayer();
    const x = Math.round(feet.x);
    const y = Math.round(feet.y);
    if (x !== s.x || y !== s.y) {
      s.x = x;
      s.y = y;
      this.hpBar.style.transform = `translate3d(${x}px, ${y}px, 0px)`;
      this.ammoRow.style.transform = `translate3d(${x}px, ${y}px, 0px)`;
    }
    this.updateAmmo(p);

    const boss = run.boss && run.boss.alive ? Math.max(0, run.boss.hp / run.boss.maxHp) : -1;
    if (boss !== s.boss) {
      s.boss = boss;
      this.bossBar.hidden = boss < 0;
      if (boss >= 0) this.bossFill.style.transform = `scaleX(${boss.toFixed(4)})`;
    }
    const giants = run.rules?.giants.length ?? 1;
    const bossName = giants > 1 ? this.text().boss.visit(Math.max(1, run.giantsCome ?? 1), giants) : this.text().boss.name;
    if (bossName !== s.bossName) this.bossName.textContent = s.bossName = bossName;
    this.updateRace(run);

    if (!this.banner.hidden && this.lastTime >= this.warnUntil) this.banner.hidden = true;
    this.updateBoosts(run.boosts, run.crateSettings?.duration ?? 1);
    this.updateMarker(run, feet, world);
    this.updateToast(run, feet, world);
  }

  /** The gun race: which gun this is, and how many kills are left to the next one. */
  private updateRace(run: HudSource): void {
    const race = run.rules?.race;
    if (!race) {
      if (!this.raceEl.hidden) this.raceEl.hidden = true;
      return;
    }
    if (this.raceEl.hidden) this.raceEl.hidden = false;
    const step = run.raceStep ?? 0;
    const goal = race.kills[step] ?? 0;
    const kills = Math.min(goal, run.raceKills ?? 0);
    const key = `${step}:${kills}`;
    if (key === this.shown.race) return;
    this.shown.race = key;
    const C = this.text().challenges;
    this.raceStep.data = C.raceStep(step + 1, race.guns.length);
    this.raceLeft.data = goal > 0 ? C.raceLeft(goal - kills) : '';
    this.raceFill.style.transform = `scaleX(${goal > 0 ? (kills / goal).toFixed(3) : 1})`;
  }

  private updateBoosts(boosts: HudSource['boosts'], stretch: number): void {
    const whole = (k: SupplyBoost): number => SUPPLY_BOOST[k].sec * stretch;
    const s = this.shown;
    const t = this.text();
    let key = '';
    let bars = '';
    for (const k of SUPPLY_BOOSTS) {
      const left = boosts ? boosts[k] : 0;
      key += left > 0 ? `${k}:${t.supply.secondsLeft(left)};` : '';
      bars += left > 0 ? `${(left / whole(k)).toFixed(3)};` : '-;';
    }
    if (key !== s.boostKey) {
      s.boostKey = key;
      for (const k of SUPPLY_BOOSTS) {
        const b = this.boostEls.get(k);
        if (!b) continue;
        const left = boosts ? boosts[k] : 0;
        b.el.hidden = left <= 0;
        if (left <= 0) continue;
        b.name.textContent = t.supply.boost[k](SUPPLY_BOOST[k].pct);
        b.sec.data = t.supply.secondsLeft(left);
      }
    }
    if (bars !== s.boostBars) {
      s.boostBars = bars;
      for (const k of SUPPLY_BOOSTS) {
        const left = boosts ? boosts[k] : 0;
        const b = this.boostEls.get(k);
        if (b && left > 0) b.bar.style.transform = `scaleX(${Math.min(1, left / whole(k)).toFixed(3)})`;
      }
    }
  }

  private updateMarker(run: HudSource, feet: { x: number; y: number }, world?: WorldToPage): void {
    const s = this.shown;
    const c = run.crate;
    const p = run.player;
    const show = !!(c && c.alive && world && p.x !== undefined && p.z !== undefined);
    if (show !== s.marker) {
      s.marker = show;
      this.marker.hidden = !show;
    }
    if (!show || !c || !world || p.x === undefined || p.z === undefined) return;

    const dx = c.x - p.x;
    const dz = c.z - p.z;
    const dist = Math.hypot(dx, dz);
    const ux = dist > 1e-6 ? dx / dist : 0;
    const uz = dist > 1e-6 ? dz / dist : 1;
    const toward = world(p.x + ux * DIRECTION_STEP, 0, p.z + uz * DIRECTION_STEP);
    const over = world(c.x, MARKER_LIFT, c.z);
    const v = this.viewport();
    const inset: Inset = {
      top: v.safe.top + MARKER_INSET.top,
      right: v.safe.right + MARKER_INSET.right,
      bottom: v.safe.bottom + MARKER_INSET.bottom,
      left: v.safe.left + MARKER_INSET.left,
    };
    const m = placeMarker(feet, toward, Number.isFinite(over.x) && Number.isFinite(over.y) ? over : null, v.w, v.h, inset);
    const x = Math.round(m.x);
    const y = Math.round(m.y);
    if (x !== s.markerX || y !== s.markerY) {
      s.markerX = x;
      s.markerY = y;
      this.marker.style.transform = `translate3d(${x}px, ${y}px, 0px)`;
    }
    const off = !m.onScreen;
    if (off !== s.markerOff) {
      s.markerOff = off;
      this.marker.classList.toggle('offscreen', off);
    }
    // In view the arrow points down at the crate; at the edge, out toward it.
    const angle = off ? Math.round(m.angle * 100) / 100 : Math.PI / 2;
    if (angle !== s.markerAngle) {
      s.markerAngle = angle;
      this.markerArrow.style.transform = `rotate(${angle}rad)`;
    }
    const metres = Math.round(dist);
    if (metres !== s.markerMetres) {
      s.markerMetres = metres;
      const t = this.text();
      this.markerDist.data = t.supply.distance(metres);
      const label = t.supply.indicator(metres);
      if (label !== s.markerLabel) {
        s.markerLabel = label;
        this.marker.setAttribute('aria-label', label);
      }
    }
  }

  private updateToast(run: HudSource, feet: { x: number; y: number }, world?: WorldToPage): void {
    if (this.toastEl.hidden) return;
    if (this.lastTime >= this.toastUntil) {
      this.toastEl.hidden = true;
      this.toastEl.classList.remove('show');
      return;
    }
    const p = run.player;
    const at = world && p.x !== undefined && p.z !== undefined ? world(p.x, TOAST_LIFT, p.z) : { x: feet.x, y: feet.y - 90 };
    const x = Math.round(at.x);
    const y = Math.round(at.y);
    if (x !== this.shown.toastX || y !== this.shown.toastY) {
      this.shown.toastX = x;
      this.shown.toastY = y;
      this.toastEl.style.transform = `translate3d(${x}px, ${y}px, 0px)`;
    }
  }

  /** One count for the gun in the hands, or one per pistol with the dual pistols out (X7). */
  private updateAmmo(p: HudSource['player']): void {
    const t = this.text();
    const dual = !!p.attachments && !!p.offhand && dualPistolsInHands({ weapon: p.weapon, attachments: p.attachments });
    if (dual !== this.shown.dual) {
      this.shown.dual = dual;
      this.ammoRow.classList.toggle('dual', dual);
      this.ammoLeft.el.hidden = !dual;
      this.ammo.invalidate();
      this.ammoLeft.invalidate();
    }
    const mag = p.stats.magazine;
    const sec = p.stats.reloadSec;
    const shells = p.stats.reload === 'shells';
    const fuel = p.stats.fuelPerShot ?? 0;
    if (fuel > 0) {
      // A fuel tank (the flamethrower, B4): litres left of a full tank, and refuelling in place of reloading.
      this.ammo.update(p.ammo, mag, p.reloadLeft, sec, t.hud.refuelling, (count) => `${t.hud.fuel} ${count}`, false, (a, m) =>
        t.hud.litresOf(a * fuel, m * fuel),
      );
    } else if (dual) {
      const o = p.offhand!;
      this.ammo.update(p.ammo, mag, p.reloadLeft, sec, t.hud.reloadingShort, (count) => t.hud.ammoHand('right', count));
      this.ammoLeft.update(o.ammo, mag, o.reloadLeft, sec, t.hud.reloadingShort, (count) =>
        t.hud.ammoHand('left', count),
      );
    } else if (shells) {
      // Shell by shell (the shotgun): the count climbs as each shell goes in, the bar fills over the whole tube.
      this.ammo.update(p.ammo, mag, p.reloadLeft, sec, t.hud.loading, (count) => `${t.hud.ammo} ${count}`, true);
    } else {
      this.ammo.update(p.ammo, mag, p.reloadLeft, sec, t.hud.reloading, (count) => `${t.hud.ammo} ${count}`);
    }
  }

  /**
   * The weapon buttons: shown with two guns owned (one light, one heavy: Z3),
   * a button for each gun owned, the one in the hands pressed, its fill while
   * reloading.
   */
  private updateWeapons(p: HudSource['player']): void {
    const s = this.shown;
    const owned = WEAPON_IDS.filter((id) => p.levels[id] > 0);
    const both = owned.length >= 2;
    const reloading = both && p.reloadLeft > 0;
    const left = (id: WeaponId) => Math.max(0, Math.round(id === p.weapon ? p.ammo : p.rounds[id]));
    // The flamethrower's button shows litres (B4).
    const leftText = (id: WeaponId) => (WEAPONS[id].fuelPerShot > 0 ? this.text().hud.litres(left(id) * WEAPONS[id].fuelPerShot) : String(left(id)));
    // Keyed on the text itself, so a change of language rewrites the litres.
    const key = both ? `${p.weapon}:${owned.map((id) => `${id}=${leftText(id)}`).join(',')}:${reloading}` : 'none';
    if (key !== s.weaponsKey) {
      s.weaponsKey = key;
      this.weapons.hidden = !both;
      if (both) {
        for (const [id, b] of this.weaponBtns) {
          const has = owned.includes(id);
          b.el.hidden = !has;
          if (!has) continue;
          const held = id === p.weapon;
          b.el.setAttribute('aria-pressed', String(held));
          b.el.classList.toggle('held', held);
          b.el.classList.toggle('reloading', held && reloading);
          b.rounds.data = leftText(id);
          if (!b.pictured) this.picture(id, b);
        }
        s.weaponFill = -1;
      }
    }
    if (reloading) {
      const fill = reloadProgress(p.ammo, p.stats.magazine, p.reloadLeft, p.stats.reloadSec, p.stats.reload === 'shells');
      if (fill !== s.weaponFill) {
        s.weaponFill = fill;
        this.weaponBtns.get(p.weapon)!.fill.style.transform = `scaleX(${fill.toFixed(4)})`;
      }
    }
  }

  /** Puts the gun's picture on its button the first time the buttons show (the icon stays without one). */
  private picture(id: WeaponId, b: { art: HTMLElement; pictured: boolean }): void {
    b.pictured = true;
    const src = this.thumbnail?.(id) ?? null;
    if (!src) return;
    b.art.replaceChildren(h('img', { src, alt: '', draggable: 'false' }));
  }

  /** The models have loaded: the buttons drawn with icons until now get their pictures. */
  picturesReady(): void {
    for (const [id, b] of this.weaponBtns) if (b.pictured && !b.art.querySelector('img')) this.picture(id, b);
  }

  private updateBuild(levels: UpgradeLevels, gun: WeaponId): void {
    const key = `${gun}:${UPGRADE_IDS.map((id) => levels[id]).join(',')}`;
    if (key === this.shown.buildKey) return;
    this.shown.buildKey = key;
    for (const id of UPGRADE_IDS) {
      // Only the gun in the hands has a slot; the weapon buttons show both.
      const lv = id in WEAPONS && id !== gun ? 0 : levels[id];
      let slot = this.slots.get(id);
      if (lv <= 0) {
        if (slot) slot.el.hidden = true;
        continue;
      }
      if (!slot) {
        const num = h('b');
        const el = h('li', { class: 'slot cut', 'data-id': id }, [icon(id), num]);
        slot = { el, num };
        this.slots.set(id, slot);
        // Keep the slots in UPGRADE_IDS order whatever order they were taken in.
        const next = UPGRADE_IDS.slice(UPGRADE_IDS.indexOf(id) + 1)
          .map((n) => this.slots.get(n)?.el)
          .find((e) => e !== undefined);
        this.build.insertBefore(el, next ?? null);
      }
      slot.el.hidden = false;
      slot.num.textContent = String(lv);
      const t = this.text();
      slot.el.setAttribute('aria-label', `${t.upgrades[id].name} ${t.hud.levelShort} ${lv}`);
    }
  }
}

/**
 * One round count: "9/17" with the bullet icon, or the reloading label with a
 * bar under it that fills while the magazine is changed, warm when few rounds
 * are left. It writes to the page only when a shown value changes.
 */
class AmmoCounter {
  readonly el: HTMLElement;
  private readonly fill: HTMLElement;
  /** "9/17", or the reloading label; its text node is rewritten in place. */
  private readonly num = document.createTextNode('');
  private text = '';
  private label = '';
  private low = false;
  private reloading = false;
  private fillShown = -1;

  constructor(className: string) {
    this.fill = h('i', { class: 'ammo-fill' });
    this.el = h('div', { class: className, role: 'status' }, [
      icon('ammo'),
      h('span', { class: 'ammo-num' }, this.num),
      this.fill,
    ]);
  }

  /** Makes the next update write its texts again (a language change, a new layout). */
  invalidate(): void {
    this.text = '';
    this.label = '';
  }

  update(
    ammo: number,
    magazine: number,
    reloadLeft: number,
    reloadSec: number,
    /** Shown in place of the count while the magazine is changed. */
    reloadingLabel: string,
    spoken: (count: string) => string,
    /** Loaded shell by shell (the shotgun): the count shows as soon as a shell is in, the bar fills over the tube. */
    shells = false,
    /** How the count reads: rounds of a magazine, or litres of a tank (B4). */
    format: (ammo: number, magazine: number) => string = (a, m) => `${a}/${m}`,
  ): void {
    const count = format(Math.max(0, ammo), magazine);
    const reloading = reloadLeft > 0;
    if (reloading !== this.reloading) {
      this.reloading = reloading;
      this.el.classList.toggle('reloading', reloading);
      if (!reloading) this.fillShown = -1;
    }
    const text = reloading && (!shells || ammo <= 0) ? reloadingLabel : count;
    if (text !== this.text) {
      this.text = text;
      this.num.data = text;
    }
    const label = spoken(count);
    if (label !== this.label) {
      this.label = label;
      this.el.setAttribute('aria-label', label);
    }
    const fill = reloading ? reloadProgress(ammo, magazine, reloadLeft, reloadSec, shells) : 0;
    if (fill !== this.fillShown) {
      this.fillShown = fill;
      this.fill.style.transform = `scaleX(${fill.toFixed(4)})`;
    }
    const low = !reloading && magazine > 0 && ammo / magazine <= LOW_AMMO;
    if (low !== this.low) {
      this.low = low;
      this.el.classList.toggle('low', low);
    }
  }
}

/**
 * How far a reload has come, 0 to 1: the magazine's time, or for a gun loaded
 * shell by shell the shells in plus the one going in, over the whole tube.
 */
export function reloadProgress(ammo: number, magazine: number, reloadLeft: number, reloadSec: number, shells: boolean): number {
  if (reloadSec <= 0) return 1;
  const part = Math.max(0, Math.min(1, 1 - reloadLeft / reloadSec));
  if (!shells) return part;
  return magazine > 0 ? Math.max(0, Math.min(1, (Math.max(0, ammo) + part) / magazine)) : 1;
}

/** The key that takes a gun out: 1 for the light slot, 2 for the heavy one (Z3). */
function slotKey(id: WeaponId): number {
  return WEAPONS[id].slot === 'light' ? 1 : 2;
}
