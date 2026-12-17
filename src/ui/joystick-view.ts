/**
 * Draws the touch joysticks: a ring where the thumb landed and a knob under
 * the thumb. The aim stick (manual aim) is marked as firing while held. Pure
 * DOM transforms each frame; nothing is drawn while no thumb is down.
 */
import type { StickTracker } from '../input/stick-tracker';
import { h } from './dom';

interface StickEl {
  root: HTMLElement;
  knob: HTMLElement;
  shown: boolean;
  key: string;
}

export class JoystickView {
  private readonly move: StickEl;
  private readonly aim: StickEl;

  constructor(
    parent: HTMLElement,
    private readonly sticks: { move: StickTracker; aim: StickTracker },
  ) {
    const make = (cls: string): StickEl => {
      const knob = h('i', { class: 'stick-knob' });
      const root = h('div', { class: `stick ${cls}`, 'aria-hidden': 'true' }, [h('i', { class: 'stick-ring' }), knob]);
      root.hidden = true;
      parent.append(root);
      return { root, knob, shown: false, key: '' };
    };
    this.move = make('move');
    this.aim = make('aim firing');
  }

  /** Call every frame. */
  update(): void {
    this.draw(this.move, this.sticks.move);
    this.draw(this.aim, this.sticks.aim);
  }

  private draw(el: StickEl, s: StickTracker): void {
    if (!s.active) {
      if (el.shown) {
        el.root.hidden = true;
        el.shown = false;
      }
      return;
    }
    const ox = Math.round(s.origin.x);
    const oy = Math.round(s.origin.y);
    const kx = Math.round(s.knob.x - s.origin.x);
    const ky = Math.round(s.knob.y - s.origin.y);
    const key = `${ox},${oy},${kx},${ky},${s.radius}`;
    if (key !== el.key) {
      el.key = key;
      el.root.style.transform = `translate3d(${ox}px, ${oy}px, 0px)`;
      el.root.style.setProperty('--r', `${Math.round(s.radius)}px`);
      el.knob.style.transform = `translate3d(${kx}px, ${ky}px, 0px)`;
    }
    if (!el.shown) {
      el.root.hidden = false;
      el.shown = true;
    }
  }
}
