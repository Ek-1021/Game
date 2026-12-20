/**
 * Damage numbers: the damage a round dealt, popping over the zombie it hit,
 * rising and fading out. One DOM layer under the HUD with a fixed pool of
 * elements (the oldest number makes way when the pool is full); each frame
 * places the live ones by projecting their world point onto the page.
 * Times are run time, so a pause or a level-up card freezes them.
 */
import { h } from './dom';

export const DAMAGE_NUMBERS = {
  /** Most numbers on screen at once. */
  pool: 40,
  lifeSec: 0.7,
  /** Starting height over the hit point (m): about a zombie's head. */
  height: 1.9,
  /** How far it rises over its life (m). */
  rise: 0.9,
  /** Share of its life it stays fully opaque before fading. */
  holdShare: 0.45,
  /** Sideways offsets (page px) given in turn, so hits on one spot do not cover each other. */
  spreadPx: 14,
} as const;

/** Offsets cycled through, as a share of spreadPx. */
const SPREAD = [0, -0.7, 0.7, -0.35, 0.35, -1, 1] as const;

interface Num {
  el: HTMLElement;
  text: Text;
  x: number;
  z: number;
  born: number;
  offset: number;
  alive: boolean;
}

export type Projector = (x: number, y: number, z: number) => { x: number; y: number };

export class DamageNumbers {
  readonly el: HTMLElement;
  private readonly nums: Num[] = [];
  private spread = 0;

  constructor(parent: HTMLElement) {
    this.el = h('div', { class: 'dmg-layer', 'aria-hidden': 'true' });
    for (let i = 0; i < DAMAGE_NUMBERS.pool; i++) {
      const text = document.createTextNode('');
      const el = h('span', { class: 'dmg' }, text);
      el.hidden = true;
      this.el.append(el);
      this.nums.push({ el, text, x: 0, z: 0, born: 0, offset: 0, alive: false });
    }
    parent.append(this.el);
  }

  get active(): number {
    let n = 0;
    for (const m of this.nums) if (m.alive) n++;
    return n;
  }

  /**
   * A hit of `amount` at ground point (x, z) at run time `time`; `crit` for a
   * critical hit (beta 1.1, A3), drawn larger in its own colour.
   */
  spawn(x: number, z: number, amount: number, killed: boolean, time: number, crit = false): void {
    const slot = this.take(x, z, time);
    slot.text.data = String(Math.round(amount));
    slot.el.classList.toggle('kill', killed);
    slot.el.classList.toggle('crit', crit);
    slot.el.classList.remove('word');
  }

  /** A word rising like a number at (x, z): the survivor's dodge (A2). */
  spawnWord(x: number, z: number, word: string, time: number): void {
    const slot = this.take(x, z, time);
    slot.text.data = word;
    slot.el.classList.remove('kill', 'crit');
    slot.el.classList.add('word');
  }

  /** A free slot, or the oldest one, placed at (x, z) and born now. */
  private take(x: number, z: number, time: number): Num {
    let slot = this.nums.find((m) => !m.alive);
    if (!slot) {
      slot = this.nums[0] as Num;
      for (const m of this.nums) if (m.born < slot.born) slot = m;
    }
    slot.x = x;
    slot.z = z;
    slot.born = time;
    slot.alive = true;
    slot.offset = (SPREAD[this.spread++ % SPREAD.length] as number) * DAMAGE_NUMBERS.spreadPx;
    return slot;
  }

  clear(): void {
    for (const m of this.nums) {
      m.alive = false;
      m.el.hidden = true;
    }
  }

  /** Places and fades every live number at run time `time`. */
  update(time: number, project: Projector): void {
    const D = DAMAGE_NUMBERS;
    for (const m of this.nums) {
      if (!m.alive) continue;
      const k = (time - m.born) / D.lifeSec;
      if (k >= 1 || k < 0) {
        m.alive = false;
        m.el.hidden = true;
        continue;
      }
      // Ease out: quick pop upward, then it hangs and fades.
      const up = 1 - (1 - k) * (1 - k);
      const p = project(m.x, D.height + D.rise * up, m.z);
      const fade = k <= D.holdShare ? 1 : 1 - (k - D.holdShare) / (1 - D.holdShare);
      m.el.hidden = false;
      m.el.style.transform = `translate3d(${(p.x + m.offset).toFixed(1)}px, ${p.y.toFixed(1)}px, 0px)`;
      m.el.style.opacity = fade.toFixed(3);
    }
  }
}
