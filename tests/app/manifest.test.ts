import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { UI } from '../../src/config/palette';
import { DEFAULT_LANG, stringsFor } from '../../src/config/strings';

const STR = stringsFor(DEFAULT_LANG);

const root = resolve(import.meta.dirname, '../..');
const publicDir = resolve(root, 'public');
const manifestPath = resolve(publicDir, 'manifest.webmanifest');

interface Icon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

function readManifest(): Record<string, unknown> & { icons: Icon[] } {
  return JSON.parse(readFileSync(manifestPath, 'utf8'));
}

/** Width and height from a PNG's IHDR chunk. */
function pngSize(path: string): { w: number; h: number } {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

/** PNG colour type from IHDR: 2 is RGB without alpha, so the icon is fully opaque. */
function pngColourType(path: string): number {
  return readFileSync(path)[25]!;
}

/** Icon paths in the manifest resolve against the manifest's own URL, which sits at the public root. */
function iconFile(src: string): string {
  return resolve(publicDir, src);
}

describe('web app manifest (home-screen install)', () => {
  it('exists in public/ so Vite serves it under the base path', () => {
    expect(existsSync(manifestPath)).toBe(true);
  });

  it('names the game from the strings file and opens full screen at the game page', () => {
    const m = readManifest();
    expect(m.name).toBe(STR.gameTitle);
    expect(m.short_name).toBe(STR.gameTitle);
    // The default language; the title is the same brand in every language.
    expect(m.lang).toBe('en');
    // Relative to the manifest URL (…/Game/manifest.webmanifest), so this is …/Game/ under any base.
    expect(m.start_url).toBe('./');
    expect(m.scope).toBe('./');
    expect(m.display).toBe('fullscreen');
    expect(m.prefer_related_applications).toBeUndefined();
  });

  it('takes its splash and bar colours from the palette', () => {
    const m = readManifest();
    expect(m.background_color).toBe(UI.bg);
    expect(m.theme_color).toBe(UI.bg);
  });

  it('lists 192 px and 512 px PNG icons for any use, each file present at its declared size', () => {
    const icons = readManifest().icons;
    for (const size of [192, 512]) {
      const icon = icons.find((i) => i.sizes === `${size}x${size}` && (i.purpose ?? 'any') === 'any');
      expect(icon, `any ${size}`).toBeDefined();
      expect(icon!.type).toBe('image/png');
      expect(pngSize(iconFile(icon!.src))).toEqual({ w: size, h: size });
    }
  });

  it('has a separate 512 px maskable icon (Android shapes) and never combines purposes in one file', () => {
    const icons = readManifest().icons;
    const mask = icons.find((i) => i.purpose === 'maskable');
    expect(mask).toBeDefined();
    expect(mask!.sizes).toBe('512x512');
    expect(pngSize(iconFile(mask!.src))).toEqual({ w: 512, h: 512 });
    for (const i of icons) expect((i.purpose ?? 'any').split(/\s+/)).toHaveLength(1);
  });

  it('keeps every icon opaque (iOS and Android fill transparency with a colour of their own)', () => {
    const files = [...readManifest().icons.map((i) => iconFile(i.src)), resolve(publicDir, 'icons/apple-touch-icon.png')];
    for (const f of files) expect(pngColourType(f), f).toBe(2);
  });
});

describe('index.html head (home-screen install)', () => {
  const html = readFileSync(resolve(root, 'index.html'), 'utf8');

  it('declares the default language (English) before the game sets the chosen one', () => {
    expect(html).toMatch(/<html lang="en">/);
    expect(html.replaceAll(STR.gameTitle, '')).not.toMatch(/[çğıöşüÇĞİÖŞÜ]/);
  });

  it('links the manifest by its public path', () => {
    expect(html).toMatch(/<link rel="manifest" href="\/manifest\.webmanifest" \/>/);
  });

  it('links a 180 px apple-touch-icon that exists (iOS prefers it over manifest icons)', () => {
    const m = html.match(/<link rel="apple-touch-icon" href="\/([^"]+)" \/>/);
    expect(m).not.toBeNull();
    expect(pngSize(resolve(publicDir, m![1]!))).toEqual({ w: 180, h: 180 });
  });

  it('uses the palette background as its theme colour', () => {
    expect(html).toContain(`<meta name="theme-color" content="${UI.bg}" />`);
  });
});
