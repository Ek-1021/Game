/**
 * Level-up cards: three choices side by side in landscape, stacked in
 * portrait (CSS). Number keys 1–3 pick on keyboards. A short arming delay
 * after the cards appear swallows a tap meant for the play field, and each
 * showing accepts exactly one pick.
 */
import { HEAL_FRACTION, MAX_UPGRADE_LEVEL, PASSIVES, WEAPON_LEVELS, WEAPONS, type Rarity, type WeaponId } from '../config/balance';
import { DEFAULT_LANG, stringsFor, type Strings } from '../config/strings';
import { cardRarity, type UpgradeChoice } from '../sim/upgrades';
import { regenAt } from '../sim/stats';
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
}

/** Where a gun goes when it is put away (U8). */
const STOWED_AT: Readonly<Record<WeaponId, 'belt' | 'back'>> = { pistol: 'belt', rifle: 'back' };

/** One value line of a new gun's card. */
export interface CardSpec {
  key: 'damage' | 'fireRate' | 'magazine';
  label: string;
  value: string;
}

/**
 * One card's texts in the language `t` (English by default). `held` is the gun
 * in the hands: an upgrade card for the other gun says where that gun is.
 */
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
    };
  }
  if (choice.kind === 'weapon') {
    const lv = choice.level;
    const gun = WEAPONS[choice.id];
    const S = t.stats;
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
      flavor: t.upgrades.rifle.flavor,
      // The gun's own values at the level it starts at (level 1 adds nothing).
      specs: [
        { key: 'damage', label: S.names.damage, value: S.values.damage(gun.damage) },
        { key: 'fireRate', label: S.names.fireRate, value: S.values.fireRate(gun.fireRate) },
        { key: 'magazine', label: S.names.magazine, value: S.values.magazine(gun.magazine) },
      ],
      stowed: null,
    };
  }
  if (choice.kind === 'attachment') {
    const a = t.attachments[choice.id];
    return {
      icon: choice.id,
      name: a.name,
      kind: a.kind,
      level: t.levelUp.once,
      desc: a.desc,
      from: 0,
      to: 0,
      weapon: false,
      rarity: cardRarity(choice),
      flavor: '',
      specs: [],
      stowed: null,
    };
  }
  const { id, from, to } = choice;
  const s = t.upgrades[id];
  let desc: string;
  switch (id) {
    case 'pistol':
    case 'rifle': {
      // The level table's row 0 is the bonus for reaching level 2.
      const lv = WEAPON_LEVELS[id][to - 2] ?? { damagePct: 0, attackSpeedPct: 0 };
      desc = t.upgrades[id].desc(lv.damagePct, lv.attackSpeedPct);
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
    stowed: (id === 'pistol' || id === 'rifle') && held !== null && id !== held ? STOWED_AT[id] : null,
  };
}

export interface LevelUpOptions {
  /** Texts of the language in use (English if omitted). */
  text?: () => Strings;
  /** Data URL of a gun's picture for its cards, or null to use the icon. */
  thumbnail?: (gun: WeaponId) => string | null;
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
    this.el = h('section', { class: 'screen levelup', 'data-ui': true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'levelup-title' }, [
      h('header', { class: 'levelup-head' }, [
        this.title,
        this.subtitle,
      ]),
      this.cards,
      h('div', { class: 'levelup-foot' }, [this.rerollBtn]),
    ]);
    this.el.hidden = true;
    parent.append(this.el);
    this.relabel();
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden || e.repeat) return;
      if (e.code === 'KeyR') {
        e.preventDefault();
        this.doReroll();
        return;
      }
      const i = KEY_INDEX[e.code];
      if (i === undefined) return;
      e.preventDefault();
      this.pick(i);
    });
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
    if (!r || r.left <= 0 || !this.onPick || this.now() - this.shownAt < this.armDelay) return;
    // One action per showing: the cards come back redrawn with a fresh offer.
    this.onPick = null;
    this.reroll = null;
    r.onReroll();
  }

  private pick(i: number): void {
    if (!this.onPick || this.now() - this.shownAt < this.armDelay) return;
    if (i >= this.cards.children.length) return;
    const fn = this.onPick;
    this.onPick = null; // one pick per showing
    fn(i);
  }

  private card(choice: UpgradeChoice, i: number): HTMLElement {
    const t = this.t;
    const m = cardModel(choice, t, this.held);
    const thumb = m.icon === 'pistol' || m.icon === 'rifle' ? (this.opts.thumbnail?.(m.icon) ?? null) : null;
    const art = thumb ? h('img', { src: thumb, alt: '', draggable: 'false' }) : icon(m.icon);
    const body: (Node | string)[] = [
      h('span', { class: 'card-meta' }, [h('span', { class: 'card-rarity' }, t.rarity[m.rarity]), h('span', { class: 'card-kind' }, m.kind)]),
      h('span', { class: 'card-name' }, m.name),
    ];
    if (m.level) body.push(h('span', { class: 'card-level' + (m.from === 0 || m.weapon ? ' fresh' : '') }, m.level));
    // The gun this card raises is put away (Y1): say where, so it is clear which gun gets it.
    if (m.stowed) body.push(h('span', { class: 'card-slot' }, t.stats.slot[m.stowed]));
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
      for (let lv = 1; lv <= MAX_UPGRADE_LEVEL; lv++) {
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
