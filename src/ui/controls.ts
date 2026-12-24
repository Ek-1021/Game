/**
 * The controls the menus are built from: a row of exclusive options, a − value +
 * stepper, an on/off switch, and a group that opens and closes.
 */
import type { Strings } from '../config/strings';
import { h } from './dom';
import { holdRepeat, type StepFn } from './hold-repeat';

/**
 * A row of mutually exclusive buttons (ARIA radio group). `key` names the
 * group so a redraw can put the focus back on the same option.
 */
export function radioGroup<T extends string>(
  label: string,
  options: readonly (readonly [T, string])[],
  onPick: (v: T) => void,
  key = '',
): { el: HTMLElement; set(v: T): void } {
  const buttons = options.map(([value, text]) => {
    const attrs: Record<string, string> = { type: 'button', role: 'radio', 'aria-checked': 'false', class: 'seg-option' };
    if (key) attrs['data-key'] = `${key}:${value}`;
    const b = h('button', attrs, text);
    b.addEventListener('click', () => onPick(value));
    return [value, b] as const;
  });
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, buttons.map(([, b]) => b));
  return {
    el,
    set(v: T) {
      for (const [value, b] of buttons) b.setAttribute('aria-checked', String(value === v));
    },
  };
}

export interface Stepper {
  el: HTMLElement;
  /** `changed` marks a value that is not where it starts. */
  set(value: string, canDown: boolean, canUp: boolean, changed?: boolean): void;
}

/**
 * A − value + control for one number (V3). `set` writes the value and turns off
 * a button that would change nothing (a floor or a limit). `key` names the
 * control so a redraw can put the focus back on the same button.
 */
export function stepper(
  name: string,
  spoken: { raise: (name: string) => string; lower: (name: string) => string },
  onDown: StepFn,
  onUp: StepFn,
  key: string,
): Stepper {
  const down = h('button', { type: 'button', class: 'step-btn down', 'aria-label': spoken.lower(name), 'data-key': `${key}:down` }, '\u2212');
  const up = h('button', { type: 'button', class: 'step-btn up', 'aria-label': spoken.raise(name), 'data-key': `${key}:up` }, '+');
  const value = h('output', { class: 'step-value', 'aria-live': 'polite' });
  // Held down, a button steps again and again, faster the longer it is held (Y3).
  holdRepeat(down, onDown);
  holdRepeat(up, onUp);
  const el = h('div', { class: 'stepper', role: 'group', 'aria-label': name }, [down, value, up]);
  return {
    el,
    set(text, canDown, canUp, changed = false) {
      value.textContent = text;
      down.disabled = !canDown;
      up.disabled = !canUp;
      el.classList.toggle('changed', changed);
    },
  };
}

/** An on/off switch showing On/Off in the language in use, or its own name when `named`. */
export function toggle(t: Strings, label: string, onFlip: () => void, named = false): { el: HTMLElement; set(on: boolean): void } {
  const text = h('span', { class: 'switch-text' }, named ? label : '');
  const el = h('button', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': label, class: 'switch' }, [
    h('i', { class: 'switch-knob', 'aria-hidden': 'true' }),
    text,
  ]);
  el.addEventListener('click', () => onFlip());
  return {
    el,
    set(on: boolean) {
      el.setAttribute('aria-checked', String(on));
      if (!named) text.textContent = on ? t.settings.on : t.settings.off;
    },
  };
}

/**
 * A group of rows (Y4): a header button with a turning arrow that opens and
 * closes the rows under it, like a Notion toggle. `sub` draws a group inside
 * another one. `onFlip` hears each opening and closing.
 */
export function foldGroup(
  key: string,
  label: string,
  body: Node[],
  open: boolean,
  onFlip: (open: boolean) => void,
  variant: '' | 'sub' = '',
): HTMLElement {
  const bodyId = key.replaceAll(':', '-');
  const content = h('div', { class: 'cheat-group-body', id: bodyId }, body);
  const head = h('button', { type: 'button', class: 'cheat-group-head', 'aria-controls': bodyId, 'data-key': key }, [
    h('span', { class: 'cheat-group-arrow', 'aria-hidden': 'true' }),
    h('span', { class: 'cheat-group-label' }, label),
  ]);
  const set = (isOpen: boolean) => {
    head.setAttribute('aria-expanded', String(isOpen));
    content.hidden = !isOpen;
  };
  set(open);
  head.addEventListener('click', () => {
    const isOpen = !!content.hidden;
    set(isOpen);
    onFlip(isOpen);
  });
  return h('section', { class: `cheat-group${variant ? ` ${variant}` : ''}` }, [head, content]);
}
