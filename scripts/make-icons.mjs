// Draws the home-screen icons into public/icons/ from the palette.
// Run: npm run icons   (needs the Playwright Chromium the e2e uses; see README)
//
// The mark is the game's premise: the one lit corner of a dark city — a single
// sodium street lamp and the pool of light under it. Everything important sits
// inside the maskable safe zone (a centred circle of radius 40 %), so the same
// drawing serves the plain and the maskable icons; only the files differ.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { UI } from '../src/config/palette.ts';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const out = resolve(import.meta.dirname, '../public/icons');

/** The drawing on a 512 × 512 canvas; full-bleed and opaque (iOS fills transparency itself). */
function svg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="halo" cx="318" cy="160" r="200" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${UI.warm}" stop-opacity="0.6"/>
      <stop offset="0.35" stop-color="${UI.warm}" stop-opacity="0.18"/>
      <stop offset="1" stop-color="${UI.warm}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cone" x1="0" y1="168" x2="0" y2="396" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${UI.warm}" stop-opacity="0.46"/>
      <stop offset="1" stop-color="${UI.warm}" stop-opacity="0.1"/>
    </linearGradient>
    <radialGradient id="pool" cx="322" cy="396" r="180" gradientTransform="translate(0 396) scale(1 0.27) translate(0 -396)" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${UI.warm}" stop-opacity="0.95"/>
      <stop offset="0.5" stop-color="${UI.warm}" stop-opacity="0.35"/>
      <stop offset="1" stop-color="${UI.warm}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="${UI.bg}"/>
  <!-- the drawing's box (x 210–432, y 118–400) centred and enlarged; every part stays inside the safe circle -->
  <g transform="translate(256 256) scale(1.08) translate(-321 -259)">
    <circle cx="318" cy="160" r="200" fill="url(#halo)"/>
    <polygon points="300,168 336,168 432,396 212,396" fill="url(#cone)"/>
    <rect x="122" y="330" width="400" height="132" fill="url(#pool)"/>
    <!-- post, arm and head: a dark silhouette in front of its own light -->
    <rect x="210" y="386" width="46" height="14" rx="3" fill="${UI.ink}"/>
    <rect x="222" y="150" width="22" height="240" fill="${UI.ink}"/>
    <path d="M233 172 C 233 128, 262 118, 318 130" fill="none" stroke="${UI.ink}" stroke-width="15" stroke-linecap="round"/>
    <polygon points="292,126 344,126 336,162 300,162" fill="${UI.ink}"/>
    <ellipse cx="318" cy="164" rx="20" ry="6" fill="${UI.text}"/>
  </g>
</svg>`;
}

const files = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, size] of files) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><body style="margin:0;background:${UI.bg}">${svg(size)}</body></html>`);
    await page.screenshot({ path: resolve(out, name), clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
    console.log(`public/icons/${name}  ${size}×${size}`);
  }
} finally {
  await browser.close();
}
