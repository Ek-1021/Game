import { DEFAULT_LANG, stringsFor, type Strings } from '../config/strings';
import { FpsMeter } from '../render/quality';
import { h } from './dom';

/** Frame rate readout ("58 FPS"), refreshed twice a second while visible. */
export class FpsView {
  readonly el: HTMLElement;
  private readonly meter = new FpsMeter();
  private shown = -1;

  constructor(
    parent: HTMLElement,
    private readonly text: () => Strings = () => stringsFor(DEFAULT_LANG),
  ) {
    this.el = h('div', { class: 'fps', 'aria-hidden': 'true', hidden: true });
    parent.append(this.el);
  }

  /** `frameSec`: real, unclamped seconds since the previous frame. */
  update(frameSec: number, visible: boolean): void {
    if (this.el.hidden === visible) this.el.hidden = !visible;
    const rate = this.meter.sample(frameSec);
    if (!visible || rate === null) return;
    const n = Math.round(rate);
    if (n === this.shown) return;
    this.shown = n;
    this.el.textContent = `${n} ${this.text().debug.fps}`;
  }
}
