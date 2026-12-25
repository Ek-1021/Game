import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LANG, isLang, LANG_NAMES, LANGS, stringsFor, type Lang } from '../../src/config/strings';
import { CHALLENGES, type ChallengeId, type RunRules } from '../../src/config/balance';
import { attachmentValues } from '../../src/ui/levelup';
import { wikiDocument } from '../../src/wiki/wiki-doc';

/**
 * The texts that may read the same in English and Turkish, each with its
 * reason. Everything else has a wording of its own in each language, names
 * included (Eren after beta 1.4: only the game's title stays the same).
 */
const SAME_IN_BOTH: Readonly<Record<string, string>> = {
  '.gameTitle': 'the game’s title, the same on purpose',
  '.debug.fps': 'FPS: an abbreviation',
  '.hud.mapKey': 'the letter of a key (M)',
  '.hud.litres': 'a number and its unit (L)',
  '.career.km': 'a number and its unit (km)',
  '.supply.distance': 'a number and its unit (m)',
  '.levelUp.keyHint': 'the number of a key',
  '.levelUp.rerollKey': 'the letter of a key (R)',
  '.levelUp.swapNone': 'a dash, for a value a gun does not have',
  '.challenges.raceGun': 'joins a translated gun name and two numbers',
  '.cheats.attachmentLocked': 'joins two translated texts with a colon',
};

/**
 * English words that once stood in the Turkish texts, which have a Turkish one
 * now: the guns, the Tank, the wiki, the sticks. With suffixes too ("wikiyi").
 */
const ENGLISH_IN_TURKISH = /(?<!\p{L})(sniper|minigun|shotgun|combat|carbine|rifle|tank|wiki|spoiler|joystick|ekstra|commit)/iu;

/** Letters only Turkish uses; English text must not contain them. */
const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;

/** Walks two string tables side by side and lists every key path whose shape differs. */
function shapeDiff(a: unknown, b: unknown, path = ''): string[] {
  const kind = (v: unknown) => (Array.isArray(v) ? 'array' : typeof v);
  if (kind(a) !== kind(b)) return [`${path || '(root)'}: ${kind(a)} vs ${kind(b)}`];
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length ? [] : [`${path}: ${a.length} lines vs ${b.length}`];
  }
  if (a && typeof a === 'object' && b && typeof b === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    const out: string[] = [];
    for (const k of new Set([...ka, ...kb])) {
      if (!(k in a)) out.push(`${path}.${k}: missing in the first`);
      else if (!(k in b)) out.push(`${path}.${k}: missing in the second`);
      else out.push(...shapeDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`));
    }
    return out;
  }
  return [];
}

/**
 * Every text in a table, calling functions with sample numbers; an
 * attachment's card text takes the numbers the game gives it (attachmentValues),
 * a challenge's rules the rules it is played by (the guns they name are the caller's).
 */
function texts(v: unknown, path = ''): { path: string; text: string }[] {
  if (typeof v === 'string') return [{ path, text: v }];
  if (typeof v === 'function' && /\.attachments\.\w+\.desc$/.test(path)) {
    const out = (v as (a: ReturnType<typeof attachmentValues>) => unknown)(attachmentValues());
    return typeof out === 'string' ? [{ path, text: out }] : [{ path, text: '' }];
  }
  const rules = /\.challenges\.rules\.(\w+)$/.exec(path);
  if (typeof v === 'function' && rules) {
    const id = rules[1] as ChallengeId;
    const lines = (v as (r: RunRules, gun: () => string) => string[])(CHALLENGES[id], () => '…');
    return lines.length > 0 ? texts(lines, path) : [{ path, text: '' }];
  }
  if (typeof v === 'function') {
    const args = Array.from({ length: v.length }, (_, i) => [0.5, 20, 3][i] ?? 1);
    const out = (v as (...a: number[]) => unknown)(...args);
    return typeof out === 'string' ? [{ path, text: out }] : [{ path, text: '' }];
  }
  if (Array.isArray(v)) return v.flatMap((x, i) => texts(x, `${path}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => texts(x, `${path}.${k}`));
  return [];
}

describe('string tables', () => {
  it('offers English and Turkish, English first and by default', () => {
    expect(LANGS).toEqual(['en', 'tr']);
    expect(DEFAULT_LANG).toBe('en');
    expect(LANG_NAMES).toEqual({ en: 'English', tr: 'Türkçe' });
  });

  it('recognises only the offered languages', () => {
    expect(isLang('en')).toBe(true);
    expect(isLang('tr')).toBe(true);
    expect(isLang('de')).toBe(false);
    expect(isLang(undefined)).toBe(false);
  });

  it('gives both languages the same keys, line counts and kinds of entry', () => {
    expect(shapeDiff(stringsFor('en'), stringsFor('tr'))).toEqual([]);
  });

  it.each(LANGS)('has no empty text in %s (functions included)', (lang: Lang) => {
    const empty = texts(stringsFor(lang)).filter((t) => t.text.trim() === '');
    expect(empty.map((t) => t.path)).toEqual([]);
  });

  it.each(LANGS)('fills every number a text names in %s: no "undefined" or "NaN" left', (lang: Lang) => {
    const broken = texts(stringsFor(lang)).filter((t) => /undefined|NaN/.test(t.text));
    expect(broken.map((t) => `${t.path}: ${t.text}`)).toEqual([]);
  });

  it('writes English without Turkish letters, except the names kept in both languages', () => {
    const en = stringsFor('en');
    const kept = new Set([en.gameTitle]);
    const bad = texts(en).filter((t) => TURKISH.test(t.text) && !kept.has(t.text));
    expect(bad).toEqual([]);
  });

  it('keeps the game title the same in both languages', () => {
    expect(stringsFor('tr').gameTitle).toBe(stringsFor('en').gameTitle);
  });

  it('actually translates: no player text is identical in both languages except the ones listed, each for its reason', () => {
    const en = texts(stringsFor('en'));
    const tr = new Map(texts(stringsFor('tr')).map((t) => [t.path, t.text]));
    const same = en.filter((t) => tr.get(t.path) === t.text).map((t) => t.path);
    expect(same.sort()).toEqual(Object.keys(SAME_IN_BOTH).sort());
  });

  it('leaves no English word in the Turkish texts, the wiki’s included', () => {
    const wiki = texts(wikiDocument('tr', { date: '2026-12-24', commit: 'abc1234' })).filter((t) => !/\.(id|type|color)$/.test(t.path));
    expect(wiki.length).toBeGreaterThan(500);
    const left = [...texts(stringsFor('tr')), ...wiki].filter((t) => ENGLISH_IN_TURKISH.test(t.text));
    expect(left.map((t) => `${t.path}: ${t.text}`)).toEqual([]);
  });

  it('gives the map a name of its own in each language', () => {
    expect(stringsFor('en').maps.names.cinderfall).toBe('Cinderfall');
    expect(stringsFor('tr').maps.names.cinderfall).toBe('Kül Mahallesi');
  });

  it('names the six rarities in both languages, as Eren listed them', () => {
    expect(stringsFor('en').rarity).toEqual({
      common: 'Common',
      uncommon: 'Uncommon',
      rare: 'Rare',
      veryRare: 'Very rare',
      epic: 'Epic',
      legendary: 'Legendary',
    });
    expect(stringsFor('tr').rarity).toEqual({
      common: 'Sıradan',
      uncommon: 'Sıra dışı',
      rare: 'Nadir',
      veryRare: 'Çok nadir',
      epic: 'Epik',
      legendary: 'Efsanevi',
    });
  });

  it('names the supply crate, its loot and its boosts in both languages', () => {
    const en = stringsFor('en');
    const tr = stringsFor('tr');
    expect(en.supply.dropped).toBe('SUPPLY DROP');
    expect(tr.supply.dropped).toBe('İKMAL SANDIĞI');
    expect(en.supply.distance(23)).toBe('23 m');
    expect(tr.supply.distance(23)).toBe('23 m');
    expect(en.supply.indicator(23)).toContain('23 m');
    expect(tr.supply.indicator(23)).toContain('23 m');
    expect(en.supply.got.heal(40)).toBe('+40 health');
    expect(tr.supply.got.heal(40)).toBe('+40 can');
    expect(en.supply.got.xpGain(1)).toBe('XP gain +100%');
    expect(tr.supply.got.xpGain(1)).toBe('XP kazancı +%100');
    expect(en.supply.got.magnet(1)).toBe('Magnet: 1 XP orb on the way');
    expect(tr.supply.got.freeze(8)).toBe('Zombiler 8 sn dondu');
    expect(en.supply.gotGun('Service Pistol')).toBe('Service Pistol is yours');
    expect(en.supply.got.damage(0.5)).toBe('Damage +50%');
    expect(tr.supply.got.damage(0.5)).toBe('Hasar +%50');
    expect(en.supply.got.attackSpeed(0.5)).toBe('Fire rate +50%');
    expect(tr.supply.got.attackSpeed(0.5)).toBe('Atış hızı +%50');
    expect(en.supply.secondsLeft(12.2)).toBe('13 s');
    expect(tr.supply.secondsLeft(12.2)).toBe('13 sn');
    expect(en.supply.source).toBe('Supply boost');
    expect(tr.supply.source).toBe('İkmal güçlendirmesi');
    expect(en.stats.cratesOpened).toBe('Crates opened');
    expect(tr.stats.cratesOpened).toBe('Açılan sandık');
  });

  it('names the guns in each language, the rifle by its model in both', () => {
    const en = stringsFor('en');
    const tr = stringsFor('tr');
    expect(en.upgrades.rifle.name).toBe('Assault Rifle');
    expect(tr.upgrades.rifle.name).toBe('Piyade Tüfeği');
    const names = (t: typeof en) => (['pistol', 'shotgun', 'sniper', 'minigun', 'rocket', 'flamethrower'] as const).map((g) => t.upgrades[g].name);
    expect(names(en)).toEqual(['Service Pistol', 'Combat Shotgun', 'Sniper Rifle', 'Minigun', 'Rocket Launcher', 'Flamethrower']);
    expect(names(tr)).toEqual(['Beylik Tabanca', 'Taktik Pompalı', 'Nişancı Tüfeği', 'Altı Namlulu', 'Roketatar', 'Alev Makinesi']);
    expect(en.upgrades.rifle.kind).toBe('Rifle');
    expect(tr.upgrades.rifle.kind).toBe('Tüfek');
    expect(en.levelUp.newWeapon).toBe('New weapon');
    expect(tr.levelUp.newWeapon).toBe('Yeni silah');
    expect(en.levelUp.weaponLevel(4)).toBe('LV 4');
    expect(tr.levelUp.weaponLevel(4)).toBe('SV 4');
    expect(en.hud.weapons).toBe('Weapons');
    expect(tr.hud.weapons).toBe('Silahlar');
    expect(en.hud.weaponButton('Assault Rifle', 2)).toBe('Assault Rifle, key 2');
    expect(tr.hud.weaponButton('Piyade Tüfeği', 2)).toBe('Piyade Tüfeği, tuş 2');
    expect(en.stats.slot).toEqual({ hands: 'In the hands', belt: 'On the belt', back: 'On the back' });
    expect(tr.stats.slot).toEqual({ hands: 'Elde', belt: 'Belde', back: 'Sırtta' });
    expect(en.stats.weapon).toBe('Weapon');
    expect(tr.stats.weapon).toBe('Silah');
  });

  it('writes percentages the way each language does', () => {
    expect(stringsFor('en').upgrades.damage.desc(0.5)).toContain('50%');
    expect(stringsFor('tr').upgrades.damage.desc(0.5)).toContain('%50');
  });

  it('writes the numbers of the stats screen the way each language does', () => {
    const en = stringsFor('en').stats;
    const tr = stringsFor('tr').stats;
    expect(en.num(1234.5, 1)).toBe('1,234.5');
    expect(tr.num(1234.5, 1)).toBe('1.234,5');
    expect(en.num(17.0001, 1)).toBe('17');
    expect(en.pctBoost(0.5)).toBe('+50%');
    expect(tr.pctBoost(0.5)).toBe('+%50');
    expect(en.flatBoost(20)).toBe('+20');
    expect(en.percent(0.7)).toBe('70%');
    expect(tr.percent(0.7)).toBe('%70');
    expect(en.values.fireRate(2.016)).toBe('2.02/s');
    expect(tr.values.fireRate(2.016)).toBe('2,02/sn');
    expect(en.values.range(9)).toBe('9 m');
    expect(en.levelOf(4, 10)).toBe('LV 4/10');
    expect(tr.levelOf(4, 10)).toBe('SV 4/10');
  });
});

/** Source files that may hold player-facing words. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? sourceFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('player-facing text lives only in the string tables', () => {
  it('has no Turkish string literal in the game code', () => {
    const root = join(import.meta.dirname, '../../src');
    // Lab pages and their model notes are a developer tool, not part of the game. The wiki's own text (wikiEn and
    // wikiTr, beta 1.2: now under src/ for the in-game wiki) is a string table of its own, in both languages.
    const labNotes = ['render/art/catalog.ts', 'render/art/cast-catalog.ts'];
    const skip = (rel: string) =>
      rel.startsWith('config/strings/') || rel.startsWith('lab/') || labNotes.includes(rel) || rel === 'wiki/wiki-text.ts';
    const hits: string[] = [];
    for (const file of sourceFiles(root)) {
      const rel = relative(root, file).split('\\').join('/');
      if (skip(rel)) continue;
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
      for (const m of code.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)) {
        const s = m[1] ?? m[2] ?? m[3] ?? '';
        if (TURKISH.test(s)) hits.push(`${rel}: ${s.slice(0, 60)}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
