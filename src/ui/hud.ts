/**
 * In-play overlay: a thin XP bar across the top with the level, the time
 * under it, kills and the pause button on the right, the weapon and passives
 * on the left, a health bar with its number (80/100) under the survivor's
 * feet and the rounds left under it (a filling bar while reloading), the boss bar while the
 * boss lives and a short warning banner. It writes to the page only when a
 * shown value changes, so the per-frame `update` costs next to nothing.
 * `relabel` rewrites its fixed texts after a language change.
 */
import { UPGRADE_IDS, type UpgradeId } from '../config/balance';
import { DEFAULT_LANG, formatTime, stringsFor, type Strings } from '../config/strings';
import { xpToNext } from '../sim/leveling';
import { activeWeapon, type UpgradeLevels } from '../sim/stats';
import { h } from './dom';
import { icon } from './icons';

/** What the HUD reads from a run (a Run satisfies it). */
export interface HudSource {
  time: number;
  kills: number;
  player: {
    hp: number;
    maxHp: number;
    levels: UpgradeLevels;
    xp: { level: number; xp: number };
    ammo: number;
    reloadLeft: number;
    stats: { magazine: number; reloadSec: number };
  };
  boss: { hp: number; maxHp: number; alive: boolean } | null;
}

/** Seconds of play a warning banner stays up. */
export const WARNING_SEC = 3;
/** Below this health share the bar is marked low. */
const LOW_HP = 0.3;
/** At or below this share of the magazine the round count is marked low. */
const LOW_AMMO = 0.25;

export interface HudOptions {
  onPause: () => void;
  /** Texts of the language in use (English if omitted). */
  text?: () => Strings;
}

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
  private readonly ammo: HTMLElement;
  private readonly ammoFill: HTMLElement;
  /** "9/17", or the reloading label; its text node is rewritten in place. */
  private readonly ammoNum = document.createTextNode('');
  private readonly bossBar: HTMLElement;
  private readonly bossFill: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly pauseBtn: HTMLElement;
  private readonly killsWrap: HTMLElement;
  private readonly text: () => Strings;
  /** What the banner says, read again on a language change. */
  private warnText: () => string = () => '';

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
    buildKey: '',
    ammoText: '',
    ammoLabel: '',
    ammoLow: false,
    reloading: false,
    reloadFill: -1,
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
    this.build = h('ul', { class: 'build' });
    this.hpFill = h('i');
    this.hpBar = h('div', { class: 'hpbar', role: 'meter', 'aria-valuemin': '0' }, [
      this.hpFill,
      h('span', { class: 'hpnum' }, this.hpNum),
    ]);
    this.ammoFill = h('i', { class: 'ammo-fill' });
    this.ammo = h('div', { class: 'ammo', role: 'status' }, [
      icon('ammo'),
      h('span', { class: 'ammo-num' }, this.ammoNum),
      this.ammoFill,
    ]);
    this.bossFill = h('i', { class: 'bossfill' });
    this.bossName = h('span', { class: 'boss-name' });
    this.bossBar = h('div', { class: 'bossbar' }, [
      this.bossName,
      h('div', { class: 'bar' }, this.bossFill),
    ]);
    this.bossBar.hidden = true;
    this.banner = h('div', { class: 'banner', role: 'status' });
    this.banner.hidden = true;

    const pause = h('button', { class: 'pause-btn cut', type: 'button' }, icon('pause'));
    pause.addEventListener('click', () => opts.onPause());
    this.pauseBtn = pause;
    this.killsWrap = h('span', { class: 'kills' }, [icon('kills'), this.killsEl]);

    this.el = h('div', { class: 'hud' }, [
      h('div', { class: 'xpbar', 'aria-hidden': 'true' }, this.xpFill),
      h('div', { class: 'hud-top' }, [
        this.build,
        h('div', { class: 'clock' }, [this.levelEl, this.timeEl]),
        h('div', { class: 'hud-right' }, [
          this.killsWrap,
          pause,
        ]),
      ]),
      this.bossBar,
      this.banner,
      this.hpBar,
      this.ammo,
    ]);
    parent.append(this.el);
    this.relabel();
  }

  /** Rewrites every fixed text in the language in use. */
  relabel(): void {
    const t = this.text();
    this.bossName.textContent = t.boss.name;
    this.pauseBtn.setAttribute('aria-label', t.hud.pause);
    this.pauseBtn.setAttribute('title', t.hud.pause);
    this.killsWrap.setAttribute('aria-label', t.hud.kills);
    this.killsWrap.setAttribute('title', t.hud.kills);
    this.hpBar.setAttribute('aria-label', t.hud.health);
    if (!this.banner.hidden) this.banner.textContent = this.warnText();
    // Force the level, the build slots and the round count to be written again.
    this.shown.level = -1;
    this.shown.buildKey = '';
    this.shown.ammoText = '';
    this.shown.ammoLabel = '';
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
  warn(text: string | (() => string), time: number): void {
    this.warnText = typeof text === 'function' ? text : () => text;
    this.banner.textContent = this.warnText();
    this.banner.hidden = false;
    this.warnUntil = time + WARNING_SEC;
  }

  /** Call every frame while playing; `projectPlayer` gives the feet in page pixels. */
  update(run: HudSource, projectPlayer: () => { x: number; y: number }): void {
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
    this.updateBuild(p.levels);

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
      this.ammo.style.transform = `translate3d(${x}px, ${y}px, 0px)`;
    }
    this.updateAmmo(p);

    const boss = run.boss && run.boss.alive ? Math.max(0, run.boss.hp / run.boss.maxHp) : -1;
    if (boss !== s.boss) {
      s.boss = boss;
      this.bossBar.hidden = boss < 0;
      if (boss >= 0) this.bossFill.style.transform = `scaleX(${boss.toFixed(4)})`;
    }

    if (!this.banner.hidden && this.lastTime >= this.warnUntil) this.banner.hidden = true;
  }

  private updateAmmo(p: HudSource['player']): void {
    const s = this.shown;
    const t = this.text();
    const mag = p.stats.magazine;
    const count = `${Math.max(0, p.ammo)}/${mag}`;
    const reloading = p.reloadLeft > 0;
    if (reloading !== s.reloading) {
      s.reloading = reloading;
      this.ammo.classList.toggle('reloading', reloading);
      if (!reloading) s.reloadFill = -1;
    }
    const text = reloading ? t.hud.reloading : count;
    if (text !== s.ammoText) {
      s.ammoText = text;
      this.ammoNum.data = text;
    }
    const label = `${t.hud.ammo} ${count}`;
    if (label !== s.ammoLabel) {
      s.ammoLabel = label;
      this.ammo.setAttribute('aria-label', label);
    }
    const fill = reloading && p.stats.reloadSec > 0 ? Math.max(0, Math.min(1, 1 - p.reloadLeft / p.stats.reloadSec)) : 0;
    if (fill !== s.reloadFill) {
      s.reloadFill = fill;
      this.ammoFill.style.transform = `scaleX(${fill.toFixed(4)})`;
    }
    const low = !reloading && mag > 0 && p.ammo / mag <= LOW_AMMO;
    if (low !== s.ammoLow) {
      s.ammoLow = low;
      this.ammo.classList.toggle('low', low);
    }
  }

  private updateBuild(levels: UpgradeLevels): void {
    const key = UPGRADE_IDS.map((id) => levels[id]).join(',');
    if (key === this.shown.buildKey) return;
    this.shown.buildKey = key;
    const gun = activeWeapon(levels);
    for (const id of UPGRADE_IDS) {
      // A gun the other one replaced is not in the hands any more.
      const lv = (id === 'pistol' || id === 'rifle') && id !== gun ? 0 : levels[id];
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
