/**
 * Small DOM helpers for the interface: an element builder and the theme
 * (the UI palette as CSS custom properties, so styles.css holds no colours).
 */
import { UI } from '../config/palette';

type AttrValue = string | number | boolean | undefined;
type Child = Node | string;

/** `panelRaised` → `--c-panel-raised`. */
export function cssVarName(key: string): string {
  return `--c-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** Writes every UI palette token onto `el` as a custom property. */
export function applyTheme(el: HTMLElement): void {
  for (const [key, value] of Object.entries(UI)) el.style.setProperty(cssVarName(key), value);
}

/**
 * Creates `<tag>` with attributes (`class` included; false/undefined are
 * skipped, true becomes an empty attribute) and children or a text.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> = {},
  children: Child | readonly Child[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === false || value === undefined) continue;
    el.setAttribute(name, value === true ? '' : String(value));
  }
  const list = typeof children === 'string' || children instanceof Node ? [children] : children;
  for (const c of list) el.append(c);
  return el;
}

/** Removes every child of `el`. */
export function clear(el: Element): void {
  while (el.firstChild) el.firstChild.remove();
}

/** True on touch-first devices (no fine pointer). */
export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
}
