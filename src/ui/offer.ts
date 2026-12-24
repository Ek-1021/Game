/**
 * A gun from a crate whose slot is full: the run stands still and asks whether
 * to take it for the gun in that slot, with the same comparison as the level-up
 * cards' swap question (Z3). No leaves the gun lying where it is.
 */
import type { WeaponId } from '../config/balance';
import { DEFAULT_LANG, stringsFor, type Strings } from '../config/strings';
import { clear, h } from './dom';
import { swapContent, type SwapStats } from './swap-confirm';

export interface OfferOptions {
  text?: () => Strings;
  /** The two guns as each would be in the hands now. */
  swapStats?: (take: WeaponId, drop: WeaponId) => SwapStats | null;
  /** Taps and keys this soon after the question appears are ignored (ms): a thumb was on the stick. */
  armDelayMs?: number;
  now?: () => number;
}

export class OfferView {
  readonly el: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly armDelay: number;
  private readonly now: () => number;
  private asked: { take: WeaponId; drop: WeaponId } | null = null;
  private onAnswer: ((take: boolean) => void) | null = null;
  private shownAt = 0;

  constructor(
    parent: HTMLElement,
    private readonly opts: OfferOptions = {},
  ) {
    this.armDelay = opts.armDelayMs ?? 300;
    this.now = opts.now ?? (() => performance.now());
    this.panel = h('div', { class: 'swap-confirm cut', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'swap-title' });
    this.el = h('section', { class: 'screen levelup swapping offer', 'data-ui': true }, this.panel);
    this.el.hidden = true;
    parent.append(this.el);
  }

  show(take: WeaponId, drop: WeaponId, onAnswer: (take: boolean) => void): void {
    this.asked = { take, drop };
    this.onAnswer = onAnswer;
    this.shownAt = this.now();
    this.draw();
    this.el.hidden = false;
    this.panel.querySelector<HTMLElement>('[data-key="swap:no"]')?.focus({ preventScroll: true });
  }

  hide(): void {
    this.asked = null;
    this.onAnswer = null;
    this.el.hidden = true;
    clear(this.panel);
  }

  /** Rewrites the question in the language in use. */
  relabel(): void {
    if (this.asked) this.draw();
  }

  /** Answers the question once; does nothing in the first moment it shows. */
  answer(take: boolean): void {
    if (!this.onAnswer || this.now() - this.shownAt < this.armDelay) return;
    const fn = this.onAnswer;
    this.onAnswer = null;
    fn(take);
  }

  private draw(): void {
    if (!this.asked) return;
    const { take, drop } = this.asked;
    const t = this.opts.text?.() ?? stringsFor(DEFAULT_LANG);
    clear(this.panel);
    this.panel.append(
      ...swapContent(t, take, drop, this.opts.swapStats?.(take, drop) ?? null, () => this.answer(true), () => this.answer(false)),
    );
  }
}
