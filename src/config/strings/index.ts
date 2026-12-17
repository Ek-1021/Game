/**
 * Languages of the game. English is the default; Turkish is the second
 * language. Every player-facing text comes from one of these tables, and a
 * new text is always added to every language (HANDOVER §2).
 */
import { en } from './en';
import { tr } from './tr';
import type { Strings } from './types';

export type { Strings };

export type Lang = 'en' | 'tr';

export const LANGS: readonly Lang[] = ['en', 'tr'];

export const DEFAULT_LANG: Lang = 'en';

/** Each language in its own name, as language pickers show them. */
export const LANG_NAMES: Readonly<Record<Lang, string>> = { en: 'English', tr: 'Türkçe' };

/** Short codes for the compact switch on the main menu. */
export const LANG_CODES: Readonly<Record<Lang, string>> = { en: 'EN', tr: 'TR' };

const TABLES: Readonly<Record<Lang, Strings>> = { en, tr };

export function stringsFor(lang: Lang): Strings {
  return TABLES[lang];
}

export function isLang(v: unknown): v is Lang {
  return v === 'en' || v === 'tr';
}

/** mm:ss, the same in every language. */
export function formatTime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
