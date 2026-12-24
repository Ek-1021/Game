/**
 * The achievements' badges: struck metal and enamel, like the insignia on a
 * uniform. A shared frame whose metal and shape tell how hard the achievement
 * is, enamel in its group's colour, and a picture of its own (./badge-motifs.ts)
 * in relief. Each badge is a small SVG file made in code and shown as an image,
 * so the browser draws its light and shadow once and keeps the result.
 */
import { BADGE } from '../config/palette';
import type { ChallengeId } from '../config/balance';
import { achievement, ACHIEVEMENTS, type AchievementId, type AchievementTier } from '../achievements/definitions';
import { LOCK, MOTIFS, QUESTION, type Paint } from './badge-motifs';
import { h } from './dom';

type Tones = readonly [string, string, string];
type Field = 'watch' | 'horde' | 'build' | 'supplies' | 'feats' | 'challenges' | 'secrets' | 'plate';

const PAINTS: readonly Exclude<Paint, 'metal'>[] = ['steel', 'brass', 'bone', 'dark', 'red', 'toxic', 'acid', 'wood', 'fire', 'ice', 'leather', 'banana', 'skin', 'lock'];

const circle = (r: number): string => `M${48 - r} 48a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** A ring of `n` round lobes. */
function scallop(n: number, r: number, depth: number): string {
  const at = (i: number, k: number): string => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return `${(48 + Math.cos(a) * k).toFixed(2)} ${(48 + Math.sin(a) * k).toFixed(2)}`;
  };
  let d = `M${at(0, r - depth)}`;
  for (let i = 0; i < n; i++) d += `Q${at(i + 0.5, r + depth)} ${at(i + 1, r - depth)}`;
  return `${d}Z`;
}

/** The outline by tier: a disc, a six-sided plate, a shield, a sunburst. */
const OUTLINE: Readonly<Record<AchievementTier, string>> = {
  iron: circle(42),
  bronze: 'M42.5 5.6Q48 2.6 53.5 5.6L80.5 21.2Q86 24.4 86 30.6V65.4Q86 71.6 80.5 74.8L53.5 90.4Q48 93.4 42.5 90.4L15.5 74.8Q10 71.6 10 65.4V30.6Q10 24.4 15.5 21.2Z',
  silver:
    'M48 3.5C56 9.5 68 11.5 80 9.5Q83 9 83.6 12C88 27 88.500 44 83 58C76 75 62 86 48 92.500C34 86 20 75 13 58C7.500 44 8 27 12.400 12Q13 9 16 9.500C28 11.500 40 9.500 48 3.500Z',
  gold: scallop(16, 44, 3.4),
};
/** Where the enamel lies inside it, as a share of the outline. */
const INSET: Readonly<Record<AchievementTier, number>> = { iron: 0.85, bronze: 0.84, silver: 0.86, gold: 0.79 };

const scaled = (d: string, k: number, attrs: string): string => `<path d="${d}" transform="translate(48 48) scale(${k}) translate(-48 -48)" ${attrs}/>`;

const down = (id: string, [a, b, c]: Tones, x2 = 0, y2 = 1): string =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;

/** Rays pressed into the metal under the enamel, seen through it. */
const RAYS = Array.from({ length: 28 }, (_, i) => {
  const a = (i / 28) * Math.PI * 2;
  return `M48 48L${(48 + Math.cos(a) * 46).toFixed(1)} ${(48 + Math.sin(a) * 46).toFixed(1)}`;
}).join('');

/** Fine scratches on the rim and the enamel, different on every badge. */
function wear(seed: number): string {
  let s = seed * 7919 + 17;
  const rnd = (): number => ((s = (s * 16807) % 2147483647), s / 2147483647);
  let d = '';
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 26 + rnd() * 16;
    const x = 48 + Math.cos(a) * r;
    const y = 48 + Math.sin(a) * r;
    const len = 3 + rnd() * 7;
    const t = rnd() * Math.PI;
    d += `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(t) * len).toFixed(1)} ${(Math.sin(t) * len).toFixed(1)}`;
  }
  return d;
}

interface Look {
  tier: AchievementTier;
  metal: Tones;
  field: Field;
  layers: readonly string[];
  seed: number;
  /** A plate with nothing struck on it: no rays, no gloss. */
  dull?: boolean;
}

function svg({ tier, metal, field, layers, seed, dull = false }: Look): string {
  const outline = OUTLINE[tier];
  const inset = INSET[tier];
  const [lit, own, deep] = BADGE[field];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="192" height="192"><defs>` +
    down('rim', metal, 0.55, 1) +
    down('rimIn', [metal[2], metal[1], metal[0]], 0.55, 1) +
    down('metal', metal) +
    PAINTS.map((p) => down(p, BADGE[p])).join('') +
    `<radialGradient id="field" cx=".42" cy=".3" r=".82"><stop offset="0" stop-color="${lit}"/><stop offset=".55" stop-color="${own}"/><stop offset="1" stop-color="${deep}"/></radialGradient>` +
    // Relief: light from the upper left along every edge, and a shadow on the enamel below.
    `<filter id="up" x="-15%" y="-15%" width="130%" height="135%" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur in="SourceAlpha" stdDeviation=".8" result="a"/>` +
    `<feSpecularLighting in="a" surfaceScale="2.6" specularConstant=".75" specularExponent="16" lighting-color="${BADGE.gloss}" result="l"><feDistantLight azimuth="235" elevation="38"/></feSpecularLighting>` +
    `<feComposite in="l" in2="SourceAlpha" operator="in" result="l"/>` +
    `<feDropShadow in="SourceGraphic" dx=".3" dy="1.3" stdDeviation=".9" flood-color="${BADGE.cut}" flood-opacity=".7" result="s"/>` +
    `<feMerge><feMergeNode in="s"/><feMergeNode in="l"/></feMerge></filter>` +
    `<clipPath id="in">${scaled(outline, inset, '')}</clipPath><clipPath id="on">${scaled(outline, 0.97, '')}</clipPath></defs>` +
    `<g filter="url(#up)">${scaled(outline, 1, 'fill="url(#rim)"')}</g>` +
    scaled(outline, inset + 0.045, 'fill="url(#rimIn)"') +
    scaled(outline, inset, 'fill="url(#field)"') +
    `<g clip-path="url(#in)">` +
    (dull ? '' : `<path d="${RAYS}" stroke="${lit}" stroke-width=".7" opacity=".28"/>`) +
    `</g>` +
    layers.map((l) => `<g filter="url(#up)">${l}</g>`).join('') +
    `<g clip-path="url(#in)">` +
    (dull ? '' : `<path d="M8 40C10 16 30 4 52 6C74 8 88 20 90 34C72 22 34 20 8 40Z" fill="${BADGE.gloss}" opacity=".1"/>`) +
    `</g>` +
    `<g clip-path="url(#on)"><path d="${wear(seed)}" stroke="${BADGE.gloss}" stroke-width=".45" stroke-linecap="round" opacity=".3" fill="none"/>` +
    `<path d="${wear(seed + 31)}" stroke="${BADGE.cut}" stroke-width=".5" stroke-linecap="round" opacity=".4" fill="none"/></g></svg>`
  );
}

const files = new Map<string, string>();

/** The badge as an image file, made once. */
function fileOf(key: string, look: () => Look): string {
  let file = files.get(key);
  if (!file) files.set(key, (file = `data:image/svg+xml,${encodeURIComponent(svg(look()))}`));
  return file;
}

const image = (src: string, cls = ''): HTMLImageElement =>
  h('img', { class: `badge${cls}`, src, alt: '', draggable: 'false', decoding: 'async' }) as HTMLImageElement;

/** An achievement's badge, in full. It says nothing by itself: the name stands beside it. */
export function badge(id: AchievementId): HTMLImageElement {
  const def = achievement(id);
  return image(
    fileOf(id, () => ({
      tier: def.tier,
      metal: BADGE[def.tier],
      field: def.group,
      layers: MOTIFS[id],
      seed: ACHIEVEMENTS.indexOf(def) + 1,
    })),
  );
}

/** What stands in for a badge not earned yet: a bare plate of its shape with a lock, or a question mark for a secret one. */
export function lockedBadge(id: AchievementId): HTMLImageElement {
  const { tier, hidden } = achievement(id);
  const src = fileOf(`${tier}:${hidden ? 'secret' : 'locked'}`, () => ({
    tier,
    metal: BADGE.plate,
    field: 'plate',
    layers: hidden ? QUESTION : LOCK,
    seed: 0,
    dull: true,
  }));
  return image(src, ' badge-locked');
}

/** A challenge's emblem, always in full: the badge its win earns. For any screen, at any size (CSS). */
export function challengeEmblem(id: ChallengeId): HTMLImageElement {
  return badge(id);
}
