/**
 * Level-up cards: three choices side by side in landscape, stacked in
 * portrait (CSS). Number keys 1–3 pick on keyboards. A short arming delay
 * after the cards appear swallows a tap meant for the play field, and each
 * showing accepts exactly one pick.
 */
import { HEAL_FRACTION, MAX_UPGRADE_LEVEL, PASSIVES, PISTOL_LEVELS } from '../config/balance';
import { STR } from '../config/strings.tr';
import type { UpgradeChoice } from '../sim/upgrades';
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
}

export function cardModel(choice: UpgradeChoice): CardModel {
  if (choice.kind === 'heal') {
    return { icon: 'heal', name: STR.heal.name, kind: STR.heal.kind, level: '', desc: STR.heal.desc(HEAL_FRACTION), from: 0, to: 0 };
  }
  const { id, from, to } = choice;
  const s = STR.upgrades[id];
  let desc: string;
  switch (id) {
    case 'pistol': {
      // PISTOL_LEVELS[0] is the bonus for reaching level 2.
      const lv = PISTOL_LEVELS[to - 2] ?? { damagePct: 0, attackSpeedPct: 0 };
      desc = STR.upgrades.pistol.desc(lv.damagePct, lv.attackSpeedPct);
      break;
    }
    case 'hp':
      desc = STR.upgrades.hp.desc(PASSIVES.hpPerLevel[to - 1] ?? 0);
      break;
    case 'move':
      desc = STR.upgrades.move.desc(PASSIVES.movePct);
      break;
    case 'attackSpeed':
      desc = STR.upgrades.attackSpeed.desc(PASSIVES.attackSpeedPct);
      break;
    case 'damage':
      desc = STR.upgrades.damage.desc(PASSIVES.damagePct);
      break;
  }
  return { icon: id, name: s.name, kind: s.kind, level: STR.levelUp.levelLabel(from, to), desc, from, to };
}

export interface LevelUpOptions {
  /** Data URL of the gun picture for the pistol card, or null to use the icon. */
  thumbnail?: () => string | null;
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

export class LevelUpView {
  readonly el: HTMLElement;
  private readonly cards: HTMLElement;
  private onPick: ((i: number) => void) | null = null;
  private shownAt = 0;
  private readonly armDelay: number;
  private readonly now: () => number;

  constructor(
    parent: HTMLElement,
    private readonly opts: LevelUpOptions = {},
  ) {
    this.armDelay = opts.armDelayMs ?? 300;
    this.now = opts.now ?? (() => performance.now());
    this.cards = h('div', { class: 'cards' });
    this.el = h('section', { class: 'screen levelup', 'data-ui': true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'levelup-title' }, [
      h('header', { class: 'levelup-head' }, [
        h('h2', { class: 'levelup-title', id: 'levelup-title' }, STR.levelUp.title),
        h('p', { class: 'levelup-sub' }, STR.levelUp.subtitle),
      ]),
      this.cards,
    ]);
    this.el.hidden = true;
    parent.append(this.el);
    window.addEventListener('keydown', (e) => {
      const i = KEY_INDEX[e.code];
      if (i === undefined || this.el.hidden) return;
      e.preventDefault();
      this.pick(i);
    });
  }

  show(choices: readonly UpgradeChoice[], onPick: (i: number) => void): void {
    this.onPick = onPick;
    this.shownAt = this.now();
    clear(this.cards);
    choices.forEach((choice, i) => this.cards.append(this.card(choice, i)));
    this.el.hidden = false;
    this.cards.querySelector<HTMLButtonElement>('button.card')?.focus({ preventScroll: true });
  }

  hide(): void {
    this.el.hidden = true;
    this.onPick = null;
  }

  private pick(i: number): void {
    if (!this.onPick || this.now() - this.shownAt < this.armDelay) return;
    if (i >= this.cards.children.length) return;
    const fn = this.onPick;
    this.onPick = null; // one pick per showing
    fn(i);
  }

  private card(choice: UpgradeChoice, i: number): HTMLElement {
    const m = cardModel(choice);
    const thumb = m.icon === 'pistol' ? (this.opts.thumbnail?.() ?? null) : null;
    const art = thumb ? h('img', { src: thumb, alt: '', draggable: 'false' }) : icon(m.icon);
    const body: (Node | string)[] = [
      h('span', { class: 'card-kind' }, m.kind),
      h('span', { class: 'card-name' }, m.name),
    ];
    if (m.level) body.push(h('span', { class: 'card-level' + (m.from === 0 ? ' fresh' : '') }, m.level));
    body.push(h('span', { class: 'card-desc' }, m.desc));
    if (m.to > 0) {
      const pips: HTMLElement[] = [];
      for (let lv = 1; lv <= MAX_UPGRADE_LEVEL; lv++) {
        pips.push(h('i', { class: lv <= m.from ? 'pip on' : lv === m.to ? 'pip next' : 'pip' }));
      }
      body.push(h('span', { class: 'ladder', 'aria-hidden': 'true' }, pips));
    }
    const btn = h('button', { class: `card cut card-${m.icon}`, type: 'button', style: `--i: ${i}` }, [
      h('span', { class: 'card-key', 'aria-hidden': 'true' }, STR.levelUp.keyHint(i + 1)),
      h('span', { class: 'card-art' }, art),
      h('span', { class: 'card-body' }, body),
    ]);
    btn.addEventListener('click', () => this.pick(i));
    return btn;
  }
}
