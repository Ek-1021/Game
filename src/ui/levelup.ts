/**
 * Level-up cards: three choices side by side in landscape, stacked in
 * portrait (CSS). Number keys 1–3 pick on keyboards. A short arming delay
 * after the cards appear swallows a tap meant for the play field, and each
 * showing accepts exactly one pick.
 */
import {
  CRIT,
  EXPLOSIVE_BULLETS,
  HEAL_FRACTION,
  MAX_UPGRADE_LEVEL,
  MILITARY_DRUM,
  NAPALM,
  PASSIVES,
  REVIVE,
  SPEEDLOADER,
  WEAPON_LEVELS,
  WEAPONS,
  type AttachmentId,
  type Rarity,
  type WeaponId,
} from '../config/balance';
import { DEFAULT_LANG, stringsFor, type Strings } from '../config/strings';
import type { AttachmentValues } from '../config/strings/en';
import { cardRarity, type UpgradeChoice } from '../sim/upgrades';
import { stowedAt } from '../sim/stat-breakdown';
import { gunMaxLevel, regenAt } from '../sim/stats';
import { swapContent, type SwapStats } from './swap-confirm';
import { magazineText } from './ammo-text';
import { clear, h } from './dom';
import { icon, type IconName } from './icons';

/** What one card shows. `from`/`to` are levels (0 for first aid). */
export interface CardModel {
  icon: IconName;
  name: string;
  kind: string;
  level: string;
  desc: string;
  from: number;
  to: number;
  /** A card that brings a new gun (it goes into the hands; the old one is put away). */
  weapon: boolean;
  /** How rare the card is (U7): its label and colour. */
  rarity: Rarity;
  /** A line at the bottom of the card (the rifle's, U6), or ''. */
  flavor: string;
  /**
   * Short value lines of a new gun (W1): its own damage, fire rate and
   * magazine, no comparison (Eren: the stats screen compares guns). Empty
   * for every other card.
   */
  specs: CardSpec[];
  /**
   * Where the gun an upgrade card raises is, when it is not in the hands (Y1):
   * 'belt' or 'back', shown on the card so it is clear which gun gets it. Null
   * for every other card.
   */
  stowed: 'belt' | 'back' | null;
  /**
   * A new gun's card for a full slot (beta 1.0, Z3): the name of the gun it
   * would throw away, said on the card; '' for every other card.
   */
  replaces: string;
  /** The highest level of what the card raises (its ladder's length); 0 for a card with no levels. */
  max: number;
}

/** True for an upgrade or icon id that names a gun. */
export const isGunId = (id: string): id is WeaponId => id in WEAPONS;

/** One value line of a new gun's card. */
export interface CardSpec {
  key: 'damage' | 'pellets' | 'blastRadius' | 'fireRate' | 'magazine' | 'tank';
  label: string;
  value: string;
}

/**
 * One card's texts in the language `t` (English by default). `held` is the gun
 * in the hands: an upgrade card for the other gun says where that gun is.
 */
/** An attachment's card text, with the numbers it names read from balance.ts (never written into the strings). */
export function attachmentDesc(t: Strings, id: AttachmentId): string {
  return t.attachments[id].desc(attachmentValues());
}

/** The numbers the attachments' card texts name, read from balance.ts. */
export function attachmentValues(): AttachmentValues {
  return {
    drumRounds: MILITARY_DRUM.magazine,
    reloadCut: SPEEDLOADER.reloadCut,
    reviveHp: REVIVE.hp,
    reviveSec: REVIVE.shieldSec,
    explosiveRadius: EXPLOSIVE_BULLETS.blast.radius,
    explosiveShare: EXPLOSIVE_BULLETS.damageShare,
    napalmSec: NAPALM.sec,
    napalmTickSec: NAPALM.tickSec,
    napalmTickShare: NAPALM.tickShare,
  };
}

export function cardModel(choice: UpgradeChoice, t: Strings = stringsFor(DEFAULT_LANG), held: WeaponId | null = null): CardModel {
  if (choice.kind === 'heal') {
    return {
      icon: 'heal',
      name: t.heal.name,
      kind: t.heal.kind,
      level: '',
      desc: t.heal.desc(HEAL_FRACTION),
      from: 0,
      to: 0,
      weapon: false,
      rarity: cardRarity(choice),
      flavor: '',
      specs: [],
      stowed: null,
      replaces: '',
      max: 0,
    };
  }
  if (choice.kind === 'weapon') {
    const lv = choice.level;
    const gun = WEAPONS[choice.id];
    const S = t.stats;
    const specs: CardSpec[] = [{ key: 'damage', label: S.names.damage, value: S.values.damage(gun.damage) }];
    // A shotgun's damage is one pellet's: the count beside it says how many a shot
    // fires. The flamethrower's puffs are one burst (B4), so they are not pellets.
    if (gun.projectile === 'round' && gun.pellets > 1) {
      specs.push({ key: 'pellets', label: S.names.pellets, value: S.values.pellets(gun.pellets) });
    }
    // The rocket's damage reaches every zombie in its burst (B3).
    if (gun.blast) specs.push({ key: 'blastRadius', label: S.names.blastRadius, value: S.values.blastRadius(gun.blast.radius) });
    specs.push({ key: 'fireRate', label: S.names.fireRate, value: S.values.fireRate(gun.fireRate) });
    // A gun fed from a tank shows its litres in place of a magazine (B4).
    specs.push(
      gun.fuelPerShot > 0
        ? { key: 'tank', label: S.names.tank, value: S.values.tank(gun.magazine * gun.fuelPerShot) }
        : { key: 'magazine', label: S.names.magazine, value: magazineText(S, gun.projectile, gun.magazine) },
    );
    return {
      icon: choice.id,
      name: t.upgrades[choice.id].name,
      kind: t.levelUp.newWeapon,
      level: t.levelUp.weaponLevel(lv),
      desc: '',
      from: lv,
      to: lv,
      weapon: true,
      rarity: cardRarity(choice),
      // Abdullah's line is the rifle's (U6).
      flavor: choice.id === 'rifle' ? t.upgrades.rifle.flavor : '',
      // The gun's own values at the level it starts at (level 1 adds nothing).
      specs,
      stowed: null,
      replaces: choice.replaces ? t.levelUp.replaces(t.upgrades[choice.replaces].name) : '',
      max: gunMaxLevel(choice.id),
    };
  }
  if (choice.kind === 'attachment') {
    const a = t.attachments[choice.id];
    return {
      icon: choice.id,
      name: a.name,
      kind: a.kind,
      level: t.levelUp.once,
      desc: attachmentDesc(t, choice.id),
      from: 0,
      to: 0,
      weapon: false,
      rarity: cardRarity(choice),
      flavor: '',
      specs: [],
      stowed: null,
      replaces: '',
      max: 0,
    };
  }
  const { id, from, to } = choice;
  const s = t.upgrades[id];
  let desc: string;
  switch (id) {
    case 'pistol':
    case 'rifle':
    case 'minigun':
    case 'flamethrower': {
      // The level table's row 0 is the bonus for reaching level 2.
      const lv = WEAPON_LEVELS[id][to - 2] ?? { damagePct: 0, attackSpeedPct: 0 };
      desc = t.upgrades[id].desc(lv.damagePct, lv.attackSpeedPct);
      break;
    }
    case 'sniper': {
      // Mostly damage, one zombie more to pass through, a little fire rate and range (B1).
      const lv = WEAPON_LEVELS.sniper[to - 2];
      desc = t.upgrades.sniper.desc(lv?.damagePct ?? 0, lv?.pierce ?? 0, lv?.attackSpeedPct ?? 0, lv?.rangePct ?? 0);
      break;
    }
    case 'rocket': {
      // Only damage and the burst's radius (B3).
      const lv = WEAPON_LEVELS.rocket[to - 2];
      desc = t.upgrades.rocket.desc(lv?.damagePct ?? 0, lv?.blastRadiusPct ?? 0);
      break;
    }
    case 'shotgun': {
      // The shotgun's levels raise damage, pellets and range, not fire rate (Q3).
      const lv = WEAPON_LEVELS.shotgun[to - 2];
      desc = t.upgrades.shotgun.desc(lv?.damagePct ?? 0, lv?.pellets ?? 0, lv?.rangePct ?? 0);
      break;
    }
    case 'hp':
      desc = t.upgrades.hp.desc(PASSIVES.hpPerLevel[to - 1] ?? 0);
      break;
    case 'move':
      desc = t.upgrades.move.desc(PASSIVES.movePct);
      break;
    case 'attackSpeed':
      desc = t.upgrades.attackSpeed.desc(PASSIVES.attackSpeedPct);
      break;
    case 'damage':
      desc = t.upgrades.damage.desc(PASSIVES.damagePct);
      break;
    case 'piercing':
      desc = t.upgrades.piercing.desc(PASSIVES.piercePerLevel * to);
      break;
    case 'pickup':
      desc = t.upgrades.pickup.desc(PASSIVES.pickupPct);
      break;
    case 'xpGain':
      desc = t.upgrades.xpGain.desc(PASSIVES.xpGainPct);
      break;
    case 'regen':
      // The table is the rate at each level, so the card says what the new level heals.
      desc = t.upgrades.regen.desc(regenAt(to), PASSIVES.regenPauseSec);
      break;
    case 'range':
      desc = t.upgrades.range.desc(PASSIVES.rangePct);
      break;
    case 'crit':
      desc = t.upgrades.crit.desc(PASSIVES.critPct, CRIT.multiplier, CRIT.orbXp);
      break;
    case 'dodge':
      desc = t.upgrades.dodge.desc(PASSIVES.dodgePct);
      break;
  }
  return {
    icon: id,
    name: s.name,
    kind: s.kind,
    level: t.levelUp.levelLabel(from, to),
    desc,
    from,
    to,
    weapon: false,
    rarity: cardRarity(choice),
    flavor: id === 'rifle' ? t.upgrades.rifle.flavor : '',
    specs: [],
    stowed: isGunId(id) && held !== null && id !== held ? stowedAt(id) : null,
    replaces: '',
    max: isGunId(id) ? gunMaxLevel(id) : MAX_UPGRADE_LEVEL,
  };
}

export interface LevelUpOptions {
  /** Texts of the language in use (English if omitted). */
  text?: () => Strings;
  /** Data URL of a gun's picture for its cards, or null to use the icon. */
  thumbnail?: (gun: WeaponId) => string | null;
  /**
   * The values the swap question compares (Z3): the gun to throw away and the
   * one to take, as each would be in the hands now. Without it the question
   * shows no comparison.
   */
  swapStats?: (take: WeaponId, drop: WeaponId) => SwapStats | null;
  /** Taps and keys this soon after the cards appear are ignored (ms). */
  armDelayMs?: number;
  now?: () => number;
}

const KEY_INDEX: Readonly<Record<string, number>> = {
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Numpad1: 0,
  Numpad2: 1,
  Numpad3: 2,
};

/** The reroll under the cards (X2): how many are left and what a press does. */
export interface RerollOffer {
  left: number;
  onReroll: () => void;
}

export class LevelUpView {
  readonly el: HTMLElement;
  private readonly cards: HTMLElement;
  private readonly rerollBtn: HTMLButtonElement;
  private readonly rerollLabel: HTMLElement;
  private readonly rerollCount: HTMLElement;
  private readonly rerollKey: HTMLElement;
  private reroll: RerollOffer | null = null;
  private onPick: ((i: number) => void) | null = null;
  private shownAt = 0;
  private readonly armDelay: number;
  private readonly now: () => number;
  private readonly title: HTMLElement;
  private readonly subtitle: HTMLElement;
  private choices: readonly UpgradeChoice[] = [];
  /** The gun in the hands while the cards show (Y1: the other gun's card says where it is). */
  private held: WeaponId | null = null;
  /** The swap question (Z3), over the cards while it is asked. */
  private readonly swap: HTMLElement;
  /** The card the swap question is about, or -1 when none is asked. */
  private swapIndex = -1;
  /** Removes the window listeners (`dispose`). */
  private readonly listening = new AbortController();

  constructor(
    parent: HTMLElement,
    private readonly opts: LevelUpOptions = {},
  ) {
    this.armDelay = opts.armDelayMs ?? 300;
    this.now = opts.now ?? (() => performance.now());
    this.cards = h('div', { class: 'cards' });
    this.title = h('h2', { class: 'levelup-title', id: 'levelup-title' });
    this.subtitle = h('p', { class: 'levelup-sub' });
    // Under the cards, centred: the classic circling-arrows button (X2).
    this.rerollLabel = h('span', { class: 'reroll-label' });
    this.rerollCount = h('span', { class: 'reroll-count' });
    this.rerollKey = h('span', { class: 'reroll-key', 'aria-hidden': 'true' });
    this.rerollBtn = h('button', { class: 'reroll cut', type: 'button' }, [
      this.rerollKey,
      icon('reroll'),
      this.rerollLabel,
      this.rerollCount,
    ]) as HTMLButtonElement;
    this.rerollBtn.addEventListener('click', () => this.doReroll());
    this.swap = h('div', { class: 'swap-confirm cut', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'swap-title' });
    this.swap.hidden = true;
    this.el = h('section', { class: 'screen levelup', 'data-ui': true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'levelup-title' }, [
      h('header', { class: 'levelup-head' }, [
        this.title,
        this.subtitle,
      ]),
      this.cards,
      h('div', { class: 'levelup-foot' }, [this.rerollBtn]),
      this.swap,
    ]);
    this.el.hidden = true;
    parent.append(this.el);
    this.relabel();
    window.addEventListener('keydown', (e) => this.onKey(e), { signal: this.listening.signal });
  }

  /** The number keys pick a card, R rerolls; while the swap question is asked only Escape (no) answers. */
  private onKey(e: KeyboardEvent): void {
    if (this.el.hidden || e.repeat) return;
    if (this.swapIndex >= 0) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.closeSwap();
      }
      return;
    }
    if (e.code === 'KeyR') {
      e.preventDefault();
      this.doReroll();
      return;
    }
    const i = KEY_INDEX[e.code];
    if (i === undefined) return;
    e.preventDefault();
    this.pick(i);
  }

  /** Stops listening to the keyboard and takes the view out of the page. */
  dispose(): void {
    this.listening.abort();
    this.el.remove();
  }

  private get t(): Strings {
    return this.opts.text?.() ?? stringsFor(DEFAULT_LANG);
  }

  /** Rewrites the heading, and the cards if they are showing, in the language in use. */
  relabel(): void {
    const t = this.t;
    this.title.textContent = t.levelUp.title;
    this.subtitle.textContent = t.levelUp.subtitle;
    this.drawReroll();
    if (!this.el.hidden) {
      const focused = [...this.cards.children].indexOf(document.activeElement as Element);
      this.drawCards();
      if (focused >= 0) (this.cards.children[focused] as HTMLElement | undefined)?.focus({ preventScroll: true });
      if (this.swapIndex >= 0) this.drawSwap(this.swapIndex);
    }
  }

  /**
   * Shows the cards. `reroll` offers the button under them (X2); without it
   * the button is hidden. A press, like a pick, waits out the arming delay.
   * `held` is the gun in the hands.
   */
  show(
    choices: readonly UpgradeChoice[],
    onPick: (i: number) => void,
    reroll: RerollOffer | null = null,
    held: WeaponId | null = null,
  ): void {
    this.onPick = onPick;
    this.held = held;
    this.reroll = reroll;
    this.shownAt = this.now();
    this.choices = choices;
    this.closeSwap(false);
    this.drawCards();
    this.drawReroll();
    this.el.hidden = false;
    this.cards.querySelector<HTMLButtonElement>('button.card')?.focus({ preventScroll: true });
  }

  private drawCards(): void {
    clear(this.cards);
    this.choices.forEach((choice, i) => this.cards.append(this.card(choice, i)));
  }

  hide(): void {
    this.closeSwap(false);
    this.el.hidden = true;
    this.onPick = null;
    this.reroll = null;
  }

  private drawReroll(): void {
    const t = this.t;
    const r = this.reroll;
    this.rerollBtn.hidden = r === null;
    const left = r?.left ?? 0;
    this.rerollLabel.textContent = t.levelUp.reroll;
    this.rerollCount.textContent = String(left);
    this.rerollKey.textContent = t.levelUp.rerollKey;
    this.rerollBtn.disabled = left <= 0;
    this.rerollBtn.setAttribute('aria-label', t.levelUp.rerollLabel(left));
  }

  private doReroll(): void {
    const r = this.reroll;
    if (!r || r.left <= 0 || !this.onPick || this.swapIndex >= 0 || this.now() - this.shownAt < this.armDelay) return;
    // One action per showing: the cards come back redrawn with a fresh offer.
    this.onPick = null;
    this.reroll = null;
    r.onReroll();
  }

  private pick(i: number): void {
    if (!this.onPick || this.swapIndex >= 0 || this.now() - this.shownAt < this.armDelay) return;
    if (i >= this.cards.children.length) return;
    // A new gun for a full slot throws a gun away: ask first (Z3; Eren: "bir onay tablosu çıksın").
    const choice = this.choices[i];
    if (choice?.kind === 'weapon' && choice.replaces) {
      this.drawSwap(i);
      return;
    }
    this.commit(i);
  }

  private commit(i: number): void {
    if (!this.onPick) return;
    const fn = this.onPick;
    this.onPick = null; // one pick per showing
    this.closeSwap(false);
    fn(i);
  }

  /** True while the swap question is asked. */
  get asking(): boolean {
    return this.swapIndex >= 0;
  }

  /**
   * Asks whether to throw the gun in the slot away for the card's gun: what
   * goes and what comes, a short comparison of the two, and Yes or No. No
   * goes back to the cards, still to pick from.
   */
  private drawSwap(i: number): void {
    const choice = this.choices[i];
    if (choice?.kind !== 'weapon' || !choice.replaces) return;
    const t = this.t;
    this.swapIndex = i;
    clear(this.swap);
    const stats = this.opts.swapStats?.(choice.id, choice.replaces) ?? null;
    this.swap.append(
      ...swapContent(
        t,
        choice.id,
        choice.replaces,
        stats,
        () => this.commit(i),
        () => this.closeSwap(),
      ),
    );
    this.swap.hidden = false;
    this.el.classList.add('swapping');
    this.swap.querySelector<HTMLElement>('[data-key="swap:no"]')?.focus({ preventScroll: true });
  }

  /** Takes the swap question down; `refocus` puts the focus back on its card. */
  private closeSwap(refocus = true): void {
    if (this.swapIndex < 0) return;
    const i = this.swapIndex;
    this.swapIndex = -1;
    this.swap.hidden = true;
    clear(this.swap);
    this.el.classList.remove('swapping');
    if (refocus) (this.cards.children[i] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }

  private card(choice: UpgradeChoice, i: number): HTMLElement {
    const t = this.t;
    const m = cardModel(choice, t, this.held);
    const thumb = isGunId(m.icon) ? (this.opts.thumbnail?.(m.icon) ?? null) : null;
    const art = thumb ? h('img', { src: thumb, alt: '', draggable: 'false' }) : icon(m.icon);
    const body: (Node | string)[] = [
      h('span', { class: 'card-meta' }, [h('span', { class: 'card-rarity' }, t.rarity[m.rarity]), h('span', { class: 'card-kind' }, m.kind)]),
      h('span', { class: 'card-name' }, m.name),
    ];
    if (m.level) body.push(h('span', { class: 'card-level' + (m.from === 0 || m.weapon ? ' fresh' : '') }, m.level));
    // The gun this card raises is put away (Y1): say where, so it is clear which gun gets it.
    if (m.stowed) body.push(h('span', { class: 'card-slot' }, t.stats.slot[m.stowed]));
    // A new gun for a full slot says which gun it would throw away (Z3).
    if (m.replaces) body.push(h('span', { class: 'card-replaces' }, m.replaces));
    if (m.desc) body.push(h('span', { class: 'card-desc' }, m.desc));
    if (m.specs.length > 0) {
      body.push(
        h(
          'dl',
          { class: 'card-specs' },
          m.specs.map((s) => h('div', { 'data-spec': s.key }, [h('dt', {}, s.label), h('dd', {}, s.value)])),
        ),
      );
    }
    if (m.to > 0) {
      const pips: HTMLElement[] = [];
      for (let lv = 1; lv <= m.max; lv++) {
        pips.push(h('i', { class: lv <= m.from ? 'pip on' : lv === m.to ? 'pip next' : 'pip' }));
      }
      body.push(h('span', { class: 'ladder', 'aria-hidden': 'true' }, pips));
    }
    // Last, by the bottom edge of the card (W1).
    if (m.flavor) body.push(h('span', { class: 'card-flavor' }, m.flavor));
    const btn = h(
      'button',
      { class: `card cut card-${m.icon}${m.weapon ? ' card-weapon' : ''}`, type: 'button', style: `--i: ${i}`, 'data-rarity': m.rarity },
      [
        h('span', { class: 'card-key', 'aria-hidden': 'true' }, t.levelUp.keyHint(i + 1)),
        h('span', { class: 'card-art' }, art),
        h('span', { class: 'card-body' }, body),
      ],
    );
    btn.addEventListener('click', () => this.pick(i));
    return btn;
  }
}
