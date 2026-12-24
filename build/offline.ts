// Offline play: a build-only Vite plugin that writes dist/sw.js, a service worker
// that keeps every file the game needs in Cache Storage after the first visit.
//
// The worker's runtime is build/sw.js (plain script). This plugin prepends the build's
// manifest to it: the file list, a version (names the cache; any change gives a new
// sw.js, which browsers detect and install) and the SHA-256 of index.html, which the
// worker checks so a cached page never points at files from another deploy.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

export interface OfflineManifest {
  /** 16 hex digits; the cache is named `son-nobet-<version>`. */
  version: string;
  /** Paths relative to the service worker's folder (the base path), sorted. */
  files: string[];
  /** Files only some players need: kept for offline play once the game has used them. */
  later: string[];
  /** SHA-256 (hex) of this build's index.html. */
  index: string;
}

/** Everything the game needs to start offline: built files minus source maps, the developer lab page and the worker itself. */
export function precacheList(names: readonly string[]): string[] {
  const keep = names.filter((n) => !n.endsWith('.map') && n !== 'lab.html' && n !== 'sw.js');
  return [...new Set(keep)].sort();
}

/**
 * True for a source file only some players need: the city's large pictures, which are for high graphics.
 * Phones and tablets start with the small ones (`name.s.webp`), and 11 MB they never show is a lot of mobile data.
 */
export function neededLater(source: string): boolean {
  return /(^|\/)src\/assets\/city\/[^/.]+\.(webp|jpg)$/.test(source);
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** A short digest over every file's name and bytes, in list order. */
export function versionOf(files: readonly (readonly [string, Uint8Array])[]): string {
  const h = createHash('sha256');
  for (const [name, bytes] of files) {
    h.update(name);
    h.update('\0');
    h.update(sha256Hex(bytes));
    h.update('\n');
  }
  return h.digest('hex').slice(0, 16);
}

/** The emitted sw.js: one line assigning the manifest, then the runtime. */
export function swSource(manifest: OfflineManifest, runtime: string): string {
  return `self.__SON_NOBET_SW = ${JSON.stringify(manifest)};\n${runtime}`;
}

function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out;
}

/** @param runtimePath absolute path of build/sw.js */
export function offline(runtimePath: string): Plugin {
  let publicDir = '';
  return {
    name: 'son-nobet-offline',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const bytes = new Map<string, Uint8Array>();
      const later: string[] = [];
      for (const [name, item] of Object.entries(bundle)) {
        const src = item.type === 'chunk' ? item.code : item.source;
        bytes.set(name, typeof src === 'string' ? new TextEncoder().encode(src) : src);
        if (item.type === 'asset' && item.originalFileNames.some(neededLater)) later.push(name);
      }
      if (publicDir) for (const name of listFiles(publicDir)) bytes.set(name, readFileSync(join(publicDir, name)));
      const page = bytes.get('index.html');
      if (!page) this.error('offline: index.html is not in the bundle');
      const files = precacheList([...bytes.keys()].filter((n) => !later.includes(n)));
      const manifest: OfflineManifest = {
        version: versionOf([...files, ...later.sort()].map((f) => [f, bytes.get(f)!] as const)),
        files,
        later,
        index: sha256Hex(page),
      };
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(manifest, readFileSync(runtimePath, 'utf8')) });
    },
  };
}
