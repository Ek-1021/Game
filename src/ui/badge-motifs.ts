/**
 * The pictures struck on the badges (./badges.ts), on a 96-unit square whose
 * middle 54 units are free of the frame. Each is a stack of layers from back to
 * front; every layer gets its own relief and shadow, so what lies in front
 * looks laid on top. Bold shapes and few of them: a phone shows a badge about
 * half the size it is drawn at.
 */
import { BADGE } from '../config/palette';
import type { AchievementId } from '../achievements/definitions';

/** A gradient of BADGE; 'metal' is the badge's own rim metal. */
export type Paint = 'metal' | 'steel' | 'brass' | 'bone' | 'dark' | 'red' | 'toxic' | 'acid' | 'wood' | 'fire' | 'ice' | 'leather' | 'banana' | 'skin' | 'lock';

const f = (paint: Paint, d: string, attrs = ''): string => `<path d="${d}" fill="url(#${paint})" ${attrs}/>`;
/** A stroke painted like a shape. */
const st = (paint: Paint, d: string, w: number, attrs = ''): string =>
  `<path d="${d}" fill="none" stroke="${BADGE[paint === 'metal' ? 'steel' : paint][1]}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${attrs}/>`;
/** A line cut into the shape under it. */
const cut = (d: string, w = 1.6, o = 0.75): string =>
  `<path d="${d}" fill="none" stroke="${BADGE.cut}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${o}"/>`;
/** A hole or a hollow. */
const hole = (d: string, o = 0.85): string => `<path d="${d}" fill="${BADGE.cut}" opacity="${o}"/>`;
/** A streak of light. */
const glint = (d: string, w = 1.6, o = 0.6): string =>
  `<path d="${d}" fill="none" stroke="${BADGE.gloss}" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`;
const turn = (deg: number, inner: string, x = 48, y = 48): string => `<g transform="rotate(${deg} ${x} ${y})">${inner}</g>`;
const move = (x: number, y: number, k: number, inner: string): string => `<g transform="translate(${x} ${y}) scale(${k})">${inner}</g>`;
const disc = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const rect = (x: number, y: number, w: number, hgt: number, r = 0): string =>
  r === 0
    ? `M${x} ${y}h${w}v${hgt}h${-w}Z`
    : `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${hgt - 2 * r}q0 ${r} ${-r} ${r}h${-(w - 2 * r)}q${-r} 0 ${-r} ${-r}v${-(hgt - 2 * r)}q0 ${-r} ${r} ${-r}Z`;
const star = (x: number, y: number, r: number, n = 5, k = 0.42): string => {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const q = i % 2 ? r * k : r;
    d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * q).toFixed(2)} ${(y + Math.sin(a) * q).toFixed(2)}`;
  }
  return `${d}Z`;
};
/** The same shape `n` times round the middle. */
const around = (n: number, inner: string, x = 48, y = 48): string =>
  Array.from({ length: n }, (_, i) => turn((i * 360) / n, inner, x, y)).join('');

const SKULL =
  'M48 24C33.500 24 25 33.500 25 46C25 53 28 57.500 32 60.500V66Q32 69 35 69H38V74Q38 76 40 76H56Q58 76 58 74V69H61Q64 69 64 66V60.500C68 57.500 71 53 71 46C71 33.500 62.500 24 48 24Z';
/** A loaded round, point up, standing on (x, y), `k` times 10 units wide. */
const round = (x: number, y: number, k: number, tip: Paint = 'red'): string =>
  move(x, y, k, f('brass', 'M-5 0V-20Q-5 -22 -4 -23H4Q5 -22 5 -20V0Z') + f(tip, 'M-4 -23C-4 -31 -2 -36 0 -38C2 -36 4 -31 4 -23Z') + cut('M-5 -3.500H5', 1.2) + glint('M-2.800 -18V-7', 1.2));
/** A crate seen from the front, its middle at (x, y). */
const crate = (x: number, y: number, k: number): string =>
  move(
    x,
    y,
    k,
    f('wood', rect(-13, -11, 26, 22, 1.5)) + cut('M-13 -4H13M-13 4H13', 1.2, 0.55) + f('steel', rect(-13, -11, 4.5, 22, 1)) + f('steel', rect(8.5, -11, 4.5, 22, 1)),
  );
/** A figure running flat out to the right, feet at about (0, 26). */
const RUNNER =
  'M11 -26a6.200 6.200 0 1 0 .1 0ZM-6 -11.500C-2 -15 6 -14.500 9 -10L12.500 -4.500L20 -7Q23 -8 24 -5.500Q25 -3 22.500 -1.800L12.500 2Q10.500 2.500 9 .8L5.500 -3.500L1.500 6L10 11.500Q12.500 13.500 12 16.500L9.500 28Q8.800 31 5.800 30.300Q3 29.500 3.700 26.500L5.800 17L-6 11Q-9.500 9 -8.200 5L-4 -5.500L-9.500 -5.500L-13.500 2.500Q-15 5.500 -17.800 4Q-20.300 2.500 -19 -.3L-14 -9.800Q-13 -11.500 -11 -11.500ZM-8.500 13.500L-2 17L-6.500 23.500Q-7.500 25 -9.500 25H-20Q-23.300 25 -23.300 22Q-23.300 19 -20 19H-12Z';
/** An open hand, palm to us, the wrist at (0, 24). */
const HAND =
  'M-9 26V12C-14 7 -18 3 -20 -1Q-21.500 -4 -19 -5.500Q-16.500 -7 -14.500 -4.500L-10 1V-15Q-10 -18.500 -7 -18.500Q-4 -18.500 -4 -15V-4L-3 -4V-20Q-3 -23.500 0 -23.500Q3 -23.500 3 -20V-4H4V-17.500Q4 -21 7 -21Q10 -21 10 -17.500V-2H11V-11Q11 -14 13.500 -14Q16 -14 16 -11V6C16 14 13 18 11 21V26Z';
/** The Glock from its left side, muzzle left. */
const PISTOL = {
  slide: 'M-24 -13H20Q23 -13 23 -10V-3H-24Q-26 -3 -26 -5V-11Q-26 -13 -24 -13Z',
  frame: 'M-22 -3H24L25 -7Q28 -6 27 -3L25 1L30 21Q30.500 24 28 24H15Q12.500 24 12 21.500L9 8H-1Q-6 8 -6 3V1H-22Z',
  guard: 'M-3 1H7L8 5.500H0Q-3 5.500 -3 3Z',
};

export const MOTIFS: Readonly<Record<AchievementId, readonly string[]>> = {
  // ---- the watch ----
  /** The lamp of the last lit corner. */
  reportIn: [
    st('steel', 'M37 33C37 18 59 18 59 33', 3),
    f('steel', 'M37 36L40 30H56L59 36Z') + f('steel', rect(44, 25, 8, 6, 1.5)) + f('steel', rect(33, 68, 30, 6, 2)),
    f('fire', 'M37 38H59L61 67H35Z') + `<path d="M48 41C53 48 56 53 54 59C53 63 50 65 48 65C46 65 43 63 42 59C40 53 43 48 48 41Z" fill="${BADGE.fire[0]}"/>`,
    cut('M42 38L41 67M54 38L55 67', 1.8),
  ],
  halfTime: [
    f('ice', 'M34 28H62C62 40 52 43 52 48C52 53 62 56 62 68H34C34 56 44 53 44 48C44 43 34 40 34 28Z', 'opacity=".85"'),
    f('brass', 'M37.500 36H58.500C56 41 50 43 48 47C46 43 40 41 37.500 36Z') + f('brass', 'M36 68C37 60 45 60 48 56C51 60 59 60 60 68Z') + st('brass', 'M48 47V56', 1.5),
    f('wood', rect(30, 22, 36, 7, 2.5)) + f('wood', rect(30, 67, 36, 7, 2.5)),
  ],
  extraTime: [
    f('steel', rect(44, 18, 8, 9, 1.5)) + turn(38, f('steel', rect(45, 21, 6, 7, 1.5)), 48, 52),
    f('steel', disc(48, 52, 24)),
    f('bone', disc(48, 52, 18.5)),
    f('red', 'M48 52V33.500A18.500 18.500 0 0 1 64 42.700Z') + cut('M48 35V38M48 66V69M31 52H34M62 52H65', 2),
    st('dark', 'M48 52L58 46', 3.2) + f('dark', disc(48, 52, 3)),
  ],
  /** A pinwheel. */
  winEasy: [
    f('wood', rect(45.500, 42, 5, 38, 2)),
    around(4, f('red', 'M48 42C44 30 50 17 63 17C68 17 70 20 69 24L48 42Z') + f('bone', 'M48 42L69 24C69 33 60 43 48 42Z'), 48, 42),
    f('brass', disc(48, 42, 4)),
  ],
  /** The shift's mug. */
  winNormal: [
    st('bone', 'M41 32C38 28 44 26 41 21M51 32C48 28 54 26 51 21', 2.6, 'opacity=".75"'),
    st('steel', 'M60 45C72 43 72 62 59 61', 4.5),
    f('steel', 'M30 38H62V64Q62 73 53 73H39Q30 73 30 64Z'),
    f('dark', 'M30 38H62V41.500H30Z') + f('dark', 'M50 48.500A9 9 0 1 0 53.500 61A7.500 7.500 0 1 1 50 48.500Z') + glint('M34 45V63', 2),
  ],
  /** An old boot. */
  winHard: [
    f('leather', 'M36 21H57V47C61 52 73 53 75 60V66H32V52Q36 48 36 40Z'),
    f('dark', 'M30 65H76V69Q76 72 73 72H53L51 70H46V74H33Q30 74 30 71Z'),
    f('leather', 'M34 19H59V27H34Z') + cut('M56 53C62 55 66 58 67 64', 1.4, 0.6),
    st('bone', 'M48 31L57 33M48 37L57 39M49 43L58 45M53 48L60 47', 2),
  ],
  /** An eye that will not close. */
  winNightmare: [
    f('bone', 'M20 48C30 30 66 30 76 48C66 66 30 66 20 48Z'),
    `<path d="M25 47L35 45L38 41M27 51L36 53M71 47L62 44L60 39M70 51L60 54L57 58" fill="none" stroke="${BADGE.red[1]}" stroke-width="1.5" stroke-linecap="round"/>`,
    f('red', disc(48, 48, 12)) + hole(disc(48, 48, 6), 1) + `<path d="${disc(44, 43.500, 2.600)}" fill="${BADGE.gloss}"/>`,
    st('leather', 'M20 46C30 27 66 27 76 46', 4) + st('leather', 'M24 54C34 69 62 69 72 54', 3),
  ],
  winDay: [
    around(12, f('brass', 'M45 24L48 15L51 24Z')),
    f('fire', disc(48, 48, 20)),
    f('brass', disc(48, 48, 15)) + cut('M40 45Q42 42 44 45M52 45Q54 42 56 45', 2) + cut('M40 51C43 57 53 57 56 51', 2.2),
  ],
  winNight: [
    f('brass', 'M60 19C46 21 37 32 38 45C39 55 45 61 53 64C35 66 22 54 23 39C24 27 34 17 47 16C52 16 57 17 60 19Z'),
    f('steel', 'M48 76V52C48 39 72 39 72 52V76Z') + cut('M60 50V64M54.500 55H65.500', 3.2, 0.8),
    f('toxic', 'M43 77C45 70 50 71 52 75C54 69 58 71 60 75C62 69 67 70 68 75C71 71 75 73 76 77Z'),
  ],
  /** A worn sole. */
  longWalk: [
    turn(
      14,
      f('leather', 'M48 17C58 17 63 26 62 37C61 45 58 48 58 53H38C38 48 34 45 34 37C33 26 38 17 48 17Z') + f('leather', 'M38.500 57H57.500V66C57.500 80 38.500 80 38.500 66Z'),
    ),
    turn(14, cut('M39 27H57M37 33H59M37.500 39H58.500M39.500 45H57M42 63H54M42 69H54', 3, 0.7) + f('steel', disc(48, 22, 1.8))),
  ],
  /** The watchman himself. */
  all: [
    f('dark', 'M23 79C24 67 33 62 48 62C63 62 72 67 73 79Z') + f('leather', 'M37 59H59V67Q48 74 37 67Z'),
    f('skin', 'M35 42H61V52C61 61 54 67 48 67C42 67 35 61 35 52Z') + hole('M35 42H61V46.500Q48 43 35 46.500Z', 0.5) + hole(disc(42.500, 51.500, 2.300), 0.95) + hole(disc(53.500, 51.500, 2.300), 0.95) + cut('M38.500 48.300L46 49M50 49L57.500 48.300', 1.8, 0.85) + cut('M44 60H52', 1.8, 0.7),
    f('metal', 'M26 45C25 26 36 17 48 17C60 17 71 26 70 45C64 41.500 57 40.500 48 40.500C39 40.500 32 41.500 26 45Z'),
    f('dark', 'M38 34L48 25.500L58 34V38L48 29.500L38 38Z') + st('dark', 'M34 43.500C35 52 38 60 44 66M62 43.500C61 52 58 60 52 66', 1.8),
  ],

  // ---- the horde ----
  firstKill: [
    f('bone', SKULL),
    hole(disc(39, 48, 6)) + hole(disc(57, 48, 6)) + hole('M48 53L51.500 60H44.500Z') + cut('M43 69V75M48 69V75M53 69V75', 1.6),
    hole(disc(52, 33, 3.6), 1) + cut('M52 33L60 27M52 33L43 29M52 33L47 40M52 33L61 37', 1.3),
  ],
  /** Say it, don't spray it. */
  killSpitter: [
    f('acid', 'M34 50H62V59C62 63 58 63 58 67V72Q58 76 55 76Q52 76 52 72V66C52 63 47 63 47 67V69Q47 72 44.500 72Q42 72 42 69V64C42 61 34 62 34 57Z'),
    f('toxic', 'M22 44C24 28 36 22 48 22C60 22 72 28 74 44C68 38 60 37 48 37C36 37 28 38 22 44Z') + f('toxic', 'M25 50C30 58 36 58 42 60L34 50Z') + f('toxic', 'M71 50C66 58 62 59 58 60L62 50Z'),
    f('bone', 'M29 41L33 39L35 48L31 46ZM35.500 38.500L41 37.500L41.500 48L37 47.500ZM43 37.300L53 37.300L52 48L44 48ZM55 37.500L60.500 38.500L59 47.500L54.500 48ZM63 39L67 41L65 46L61 48Z'),
    f('acid', disc(27, 66, 3.4)) + f('acid', disc(69, 63, 2.6)),
  ],
  /** No running. */
  killRunner: [
    f('bone', disc(48, 48, 25)),
    move(46.5, 47.5, 0.72, f('toxic', RUNNER)),
    f('red', 'M48 20a28 28 0 1 0 .1 0ZM48 26.500a21.500 21.500 0 1 1 -.1 0Z', 'fill-rule="evenodd"') + f('red', 'M30.500 35L35 30.500L65.500 61L61 65.500Z'),
  ],
  /** It went off in its own hands. */
  killExploder: [
    f('fire', star(47, 53, 30, 11, 0.62)),
    turn(35, f('dark', rect(41.500, 31, 9, 8, 1.500)), 46, 54) + f('toxic', disc(46, 54, 17)) + glint('M34 51C35 46 38 43 42 41', 2.2, 0.5),
    st('leather', 'M58 37C61 30 66 34 69 27', 2.6) + f('fire', star(70, 25, 7, 8, 0.42)) + cut('M46 40L43 48L50 53L44 61L48 69M43 48L34 47M50 53L60 56M44 61L35 64', 1.8),
  ],
  /** Timber! */
  killTank: [
    f('wood', 'M27 76C31 72 32 66 32 58H64C64 66 65 72 69 76Z') + cut('M38 63V74M46 62V75M55 63V74', 1.4, 0.5),
    f('bone', 'M48 52c10 0 16 2.700 16 6s-6 6 -16 6s-16 -2.700 -16 -6s6 -6 16 -6Z') + cut('M48 54.800c6 0 9.500 1.200 9.500 3.200s-3.500 3.200 -9.500 3.200s-9.500 -1.200 -9.500 -3.200s3.500 -3.200 9.500 -3.200Z', 1.1, 0.5),
    turn(-38, f('wood', rect(46, 16, 5.5, 42, 2.2)) + f('steel', 'M44 47H54V60H44C38 61 33 63 30 66C31 58 31 50 30 42C33 45 38 46.500 44 47Z') + glint('M33 47C34 52 34 56 33 61', 1.6), 48, 56),
  ],
  /** The shepherd's sling, with its stone. */
  killGiant: [
    st('leather', 'M31 27C34 40 42 42 48 42C54 42 62 40 65 27', 3),
    f('wood', 'M27 22Q31 20 34 24C36 38 41 46 48 46C55 46 60 38 62 24Q65 20 69 22Q71 24 70 28C68 44 60 52 53 55V74Q53 78 48 78Q43 78 43 74V55C36 52 28 44 26 28Q25 24 27 22Z'),
    f('leather', rect(40, 60, 16, 12, 3)) + cut('M40 64H56M40 68H56', 1.2),
    f('steel', 'M42 34L47 30L54 32L56 38L51 43L44 42Z'),
  ],
  /** A tally that ran long. */
  kills: [
    f('steel', disc(48, 50, 26)) + f('steel', rect(43, 18, 10, 10, 2)),
    f('dark', disc(48, 50, 21)),
    st('bone', 'M36 38V62M43.500 38V62M51 38V62M58.500 38V62', 4.4),
    st('red', 'M30 59L66 41', 5),
  ],

  // ---- the build ----
  /** The first moustache. */
  level10: [
    f('brass', 'M30 38L48 28L66 38V45L48 35L30 45Z'),
    f('leather', 'M48 54C44 46 36 45.500 31.500 51C28.500 55 24 56 19.500 53.500C22 64 31 69.500 39 67C44 65.500 47 62 48 59C49 62 52 65.500 57 67C65 69.500 74 64 76.500 53.500C72 56 67.500 55 64.500 51C60 45.500 52 46 48 54Z'),
    cut('M27 60C32 62 38 60 42 56M69 60C64 62 58 60 54 56M34 64C38 64 42 62 44 59M62 64C58 64 54 62 52 59', 1.2, 0.45),
  ],
  level20: [
    f('brass', 'M26 66L48 54L70 66V74L48 62L26 74Z') + f('brass', 'M26 54L48 42L70 54V62L48 50L26 62Z') + f('brass', 'M26 42L48 30L70 42V50L48 38L26 50Z'),
    f('steel', star(48, 25, 9)),
  ],
  /** A ring with a round for its stone. */
  maxGun: [
    f('brass', 'M22 58C22 48 34 43 48 43C62 43 74 48 74 58H66C66 53 58 50 48 50C38 50 30 53 30 58Z'),
    round(48, 76, 1.45, 'red'),
    f('brass', 'M22 57C22 68 34 73 48 73C62 73 74 68 74 57H66C66 62 58 65 48 65C38 65 30 62 30 57Z') + glint('M27 62C30 66 36 68 42 69', 1.8),
    f('ice', star(69, 34, 7, 4, 0.28)) + f('ice', star(28, 35, 5, 4, 0.28)),
  ],
  /** Ten skills on ten fingers: the pocket knife. */
  tenKinds: [
    turn(-52, f('steel', 'M44 52V24Q44 20 48 18Q52 22 52 26V52Z'), 48, 54) + turn(52, f('steel', 'M45 52V22H51V26H49V30H51V52Z'), 48, 54),
    turn(-14, f('steel', 'M44 52V22Q48 14 52 22V52Z') + glint('M46.500 24V46', 1.2), 48, 54) + turn(20, f('steel', 'M44.500 52V28L43 24Q43 19 46 18V24H50V18Q53 19 53 24L51.500 28V52Z'), 48, 54),
    f('red', 'M30 49H66Q76 49 76 59Q76 69 66 69H30Q20 69 20 59Q20 49 30 49Z') + glint('M29 53H60', 1.8, 0.5),
    f('steel', 'M46 54H50V57H53V61H50V64H46V61H43V57H46Z') + f('steel', disc(28, 59, 2.4)) + f('steel', disc(68, 59, 2.4)),
  ],
  /** A sweet in every chamber. */
  allGuns: [
    f('steel', disc(48, 48, 27)) + around(7, hole('M46 18.500a2.600 2.600 0 0 0 4 0Z', 0.6)),
    around(7, hole(disc(48, 31.5, 6.6), 0.8)),
    turn(0, f('red', disc(48, 31.5, 5))) + turn(360 / 7, f('bone', disc(48, 31.5, 5))) + turn(720 / 7, f('acid', disc(48, 31.5, 5))) + turn(1080 / 7, f('brass', disc(48, 31.5, 5))) + turn(1440 / 7, f('red', disc(48, 31.5, 5))) + turn(1800 / 7, f('ice', disc(48, 31.5, 5))) + turn(2160 / 7, f('fire', disc(48, 31.5, 5))),
    f('dark', disc(48, 48, 5)) + f('steel', star(48, 48, 3.4, 6, 0.6)),
  ],
  allAttachments: [
    turn(45, f('steel', 'M44 36V68Q44 74 48 74Q52 74 52 68V36C57 34 59 29 58 23L54 28H42L38 23C37 29 39 34 44 36Z') + hole(disc(48, 68, 2.2)) + glint('M46 40V62', 1.4)),
    turn(-45, f('steel', 'M46.500 20H49.500L50.500 48H45.500Z') + f('red', 'M43 47H53V50L55 53V71Q55 76 48 76Q41 76 41 71V53L43 50Z') + cut('M45 55V72M51 55V72', 1.4)),
    f('brass', disc(48, 48, 5.5)) + cut('M44.500 48H51.500', 1.8),
  ],

  // ---- supplies ----
  crate: [
    st('bone', 'M24 37L41 60M72 37L55 60M39 38L45 60M57 38L51 60', 1.5),
    f('bone', 'M21 38C22 24 34 17 48 17C62 17 74 24 75 38Q71 33 66 38Q61 33 57 38Q48 32 39 38Q35 33 30 38Q25 33 21 38Z') + f('red', 'M39 38C39 28 43 20 48 17C53 20 57 28 57 38Q48 32 39 38Z'),
    crate(48, 67, 0.92),
  ],
  /** Four leaves: a lucky find. */
  crateGun: [
    st('toxic', 'M48 48C49 60 54 68 62 74', 4),
    around(4, f('toxic', 'M48 47C40 44 34 36 39 30C42 26.500 46.500 28 48 32C49.500 28 54 26.500 57 30C62 36 56 44 48 47Z') + cut('M48 44V35', 1.3, 0.5), 48, 47),
    f('brass', disc(48, 47, 3.4)),
  ],
  freeze: [
    around(6, f('ice', 'M46 48V20H50V48Z') + f('ice', 'M48 33L39 27L41 24L48 29L55 24L57 27Z') + f('ice', 'M48 42L41.500 37.500L43 35L48 38.500L53 35L54.500 37.500Z')),
    f('ice', star(48, 48, 8, 6, 0.75)),
  ],
  magnet: [
    turn(
      -30,
      f('red', 'M27 30H39V50C39 62 57 62 57 50V30H69V50C69 79 27 79 27 50Z') + f('steel', 'M27 22H39V32H27ZM57 22H69V32H57Z') + glint('M31 36V52C32 60 36 65 41 67', 2.2, 0.45),
      48,
      50,
    ),
    f('toxic', 'M39 17L43 21L39 25L35 21Z') + f('toxic', 'M53 25L58 30L53 35L48 30Z') + f('toxic', 'M30 31L33 34L30 37L27 34Z'),
  ],
  /** Light on everything in the chest. */
  allLoot: [
    `<path d="M36 46L24 18L36 22ZM43 44L40 14L50 14L50 44ZM58 46L60 22L73 20Z" fill="${BADGE.brass[0]}" opacity=".55"/>`,
    f('steel', 'M29 48V37H33V41H37V37H41V48Z') + f('red', rect(43, 34, 11, 14, 2)) + f('bone', 'M47 36.500H50V39.500H53V42.500H50V45.500H47V42.500H44V39.500H47Z') + round(62, 50, 0.45, 'steel'),
    f('wood', 'M24 48H72V71Q72 74 69 74H27Q24 74 24 71Z') + cut('M24 57H72M24 66H72', 1.3, 0.5),
    f('brass', rect(24, 48, 6, 26, 1)) + f('brass', rect(66, 48, 6, 26, 1)) + f('brass', rect(42, 50, 12, 12, 2)) + hole('M48 53a2 2 0 0 1 1 3.700V59.500H47V56.700A2 2 0 0 1 48 53Z'),
  ],
  crates: [
    crate(34, 65, 0.86) + crate(61, 65, 0.86),
    crate(47, 43, 0.92),
    turn(38, f('red', 'M46 12H51V62Q51 68 57 68H60V73H56Q46 73 46 62Z') + f('red', 'M46 12Q43 10 43 6L48.500 8L54 6Q54 10 51 12Z'), 48, 42),
  ],

  // ---- feats ----
  /** So many, waving goodbye. */
  rush: [
    move(31, 47, 0.72, turn(-14, f('toxic', HAND), 0, 24)) + move(66, 47, 0.72, turn(14, f('toxic', HAND), 0, 24)),
    move(49, 52, 0.95, f('toxic', HAND) + cut('M-10 2V-14M3.500 -5V-14M-3.500 -5V-14M10.500 -3V-10', 1, 0.6)),
    f('dark', 'M20 78C24 70 32 68 36 72C40 67 45 69 48 72C51 69 57 67 61 72C65 68 72 70 76 78Z'),
  ],
  rocket: [
    f('fire', 'M37 59C30 60 23 67 21 76C30 74 37 67 38 60Z') + `<path d="M36 60C31 62 28 66 27 70C31 69 35 66 37 61Z" fill="${BADGE.fire[0]}"/>`,
    turn(45, f('steel', 'M40 58L33 70V74L43 68ZM56 58L63 70V74L53 68Z') + f('steel', rect(43, 40, 10, 32, 1.5)) + f('toxic', 'M48 13C58 22 59 32 53 41H43C37 32 38 22 48 13Z') + cut('M41 35H55', 1.6) + f('brass', rect(42, 41, 12, 5, 1.2)) + glint('M44.500 20C41.500 26 41.500 31 43 36', 1.6)),
  ],
  /** Skewered. */
  round: [
    turn(
      -45,
      st('steel', 'M48 14V84', 2.6) + f('brass', 'M44 24C44 15 46 10 48 8C50 10 52 15 52 24Z') + f('toxic', rect(37, 26, 22, 12, 4)) + f('bone', rect(39, 39, 18, 7, 3)) + f('red', rect(37, 47, 22, 12, 4)) + f('toxic', rect(38, 60, 20, 11, 4)) + cut('M42 30L45 34M51 30L54 34M42 51L45 55M51 51L54 55M43 63L46 67M51 63L54 67', 1.6, 0.5),
    ),
  ],
  /** The grill is on. */
  fire: [
    f('fire', 'M48 15C51 24 62 29 62 40C62 45 60 48 58 50H38C35 48 34 44 34 40C34 35 37 33 38 29C41 31 42 33 42 36C46 30 48 24 48 15Z') + `<path d="M48 32C51 38 55 40 55 45C55 48 54 50 52 51H44C42 50 41 48 41 45C41 41 46 38 48 32Z" fill="${BADGE.fire[0]}"/>`,
    st('steel', 'M37 64L30 79M59 64L66 79M48 66V77', 3),
    f('dark', 'M25 52H71C70 62 61 68 48 68C35 68 26 62 25 52Z') + f('steel', rect(23, 49, 50, 4.5, 2)) + f('red', disc(48, 60, 2.4)),
  ],
  /** A banana skin. */
  dodge: [
    f('bone', 'M44 33C30 34 20 44 18 60C26 52 34 49 43 49ZM52 33C66 34 76 44 78 60C70 52 62 49 53 49Z'),
    f('banana', 'M45 27C30 26 19 38 17 62C15 65 18 67 20 64C24 50 32 41 44 41ZM51 27C66 26 77 38 79 62C81 65 78 67 76 64C72 50 64 41 52 41Z'),
    f('banana', 'M43 30C44 24 45 21 44 17H52C51 21 52 24 53 30C57 44 57 60 50 74Q48 78 46 74C39 60 39 44 43 30Z') + f('leather', rect(43.500, 13, 9, 6, 1.500)),
    cut('M48 28C49.500 42 49.500 56 48 68', 1.4, 0.35) + cut('M42 33C32 34 25 41 21 53M54 33C64 34 71 41 75 53', 1.3, 0.3),
  ],
  /** Every stitch by hand. */
  manual: [
    `<path d="${disc(45, 51, 21)}" fill="none" stroke="${BADGE.red[0]}" stroke-width="3.200" stroke-dasharray="7 4" stroke-linecap="round"/><path d="M45 25V39M45 63V77M19 51H33M57 51H71" stroke="${BADGE.red[0]}" stroke-width="3.200" stroke-dasharray="5 3.500" stroke-linecap="round"/>`,
    turn(45, f('steel', 'M46 12Q48 8 50 12L50.500 58L48 74L45.500 58Z') + hole('M47.200 14H48.800V21H47.200Z', 1), 50, 46),
    st('red', 'M73 24C80 34 66 36 70 44', 2),
  ],
  /** Take the cards as they fall. */
  noHelp: [
    turn(-16, f('bone', rect(26, 25, 27, 41, 4)) + cut('M31 31H48V60H31Z', 1.6, 0.5), 40, 46),
    turn(12, f('bone', rect(42, 28, 28, 42, 4)), 56, 50),
    turn(12, f('red', 'M56 38C60 44 65 46 65 51C65 55 61 56 58 54L59.500 60H52.500L54 54C51 56 47 55 47 51C47 46 52 44 56 38Z') + f('red', disc(47, 34, 2)) + f('red', disc(65, 64, 2)), 56, 50),
  ],
  /** Not a hair out of place. */
  untouched: [
    turn(-24, f('brass', 'M22 38Q22 32 28 32H68Q74 32 74 38V46H70V64H67V46H64V64H61V46H58V64H55V46H52V64H49V46H46V64H43V46H40V64H37V46H34V64H31V46H28V64H22Z') + glint('M27 36.500H67', 1.8)),
    f('ice', star(70, 29, 8, 4, 0.26)) + f('ice', star(29, 69, 5.5, 4, 0.26)),
  ],

  // ---- the challenges ----
  /** The first love: the old Glock. */
  oldFaithful: [
    f('red', 'M48 77C34 66 21 56 21 41C21 30 29 23 37 23C43 23 46 26 48 30C50 26 53 23 59 23C67 23 75 30 75 41C75 56 62 66 48 77Z'),
    move(46, 46, 0.78, f('dark', PISTOL.frame) + hole(PISTOL.guard, 1)),
    move(46, 46, 0.78, f('steel', PISTOL.slide) + cut('M10 -11V-5M13.500 -11V-5M17 -11V-5', 1.500) + hole(rect(-6, -11.5, 9, 3.4), 0.6)) + move(66, 58, 1, cut('M-4 -3L3 -4M-3 1L4 0', 1.4)),
  ],
  /** The baton goes round: a chequered flag. */
  gunRace: [
    turn(-14, f('steel', rect(26, 17, 4.5, 62, 2)) + f('brass', disc(28.2, 17, 3.6)), 48, 48),
    turn(-14, f('bone', 'M31 21C40 16 48 27 57 23C62 21 67 20 72 22V52C67 50 62 51 57 53C48 57 40 46 31 51Z'), 48, 48),
    turn(-14, hole('M31 21C34 19.300 37.500 19.500 41 20.500V31C37.500 30 34 29.600 31 31ZM51.500 24.200C55 24.500 58 22.300 62 21.300V31.500C58 32.500 55 34.400 51.500 34.200ZM41 31C44.500 32 48 34 51.500 34.200V44.300C48 44 44.500 42 41 41ZM62 31.500C65.500 30.800 69 30.900 72 32V42C69 41 65.500 41 62 41.700ZM31 41C34 39.600 37.500 40 41 41V50.700C37.500 49.700 34 49.700 31 51ZM51.500 44.300C55 44.500 58 42.600 62 41.700V51.400C58 52.400 55 54.500 51.500 54.300Z', 0.92), 48, 48),
    turn(0, round(62, 80, 0.62, 'steel')),
  ],
  /** The pack, flat out. */
  marathon: [
    move(37, 43, 0.6, f('dark', RUNNER)) + move(63, 43, 0.6, f('dark', RUNNER)),
    move(48, 49, 0.96, f('toxic', RUNNER)),
    st('bone', 'M23 46L31 46.500M22 53L29 53.500M27 73L33 73.500', 2.2, 'opacity=".7"'),
  ],
  powderKeg: [
    f('wood', 'M31 30H65C72 42 72 60 65 74H31C24 60 24 42 31 30Z') + cut('M40 30C36 44 36 60 40 74M48 30V74M56 30C60 44 60 60 56 74', 1.4, 0.55),
    f('steel', 'M29.500 34H66.500L69 41H27ZM27 63H69L66.500 70H29.500Z') + f('steel', 'M31 28H65V31.500H31Z'),
    f('bone', 'M48 43.500C43.500 43.500 41 46.500 41 50C41 52.500 42 54 43.500 55V58H52.500V55C54 54 55 52.500 55 50C55 46.500 52.500 43.500 48 43.500Z') + hole(disc(45.300, 50.500, 1.8), 1) + hole(disc(50.700, 50.500, 1.8), 1),
    st('leather', 'M52 29C53 21 61 25 63 18', 2.6) + f('fire', star(64.500, 17.500, 8, 8, 0.42)),
  ],
  /** Blood by the hour. */
  bloodDebt: [
    f('red', 'M48 15C56 30 70 42 70 56C70 69 60 78 48 78C36 78 26 69 26 56C26 42 40 30 48 15Z') + glint('M33 53C34 46 38 41 41 36', 3, 0.5),
    f('bone', disc(48, 57, 13.5)) + cut('M48 46V48M48 66V68M37 57H39M57 57H59', 1.6),
    st('dark', 'M48 57V49.500M48 57L53.500 60', 2.8) + f('red', disc(48, 57, 2.2)),
  ],
  /** The Giant's fist under the moon. */
  giantsNight: [
    f('bone', disc(61, 33, 16)) + hole(disc(66, 29, 2.6), 0.25) + hole(disc(58, 38, 2), 0.25),
    f('toxic', 'M31 78V62C26 58 24 53 24 47V40Q24 35 28.500 35Q30 31 34.500 31Q38 31 39.500 33.500Q42 30.500 45.500 31Q49 31.500 50 34.500Q53 32.500 56 34Q60 35.500 60 40V52C60 58 58 61 55 64V78Z'),
    cut('M34 36V46M44 36V46M54 38V46M24 48H46C51 48 51 55 46 55H36', 2, 0.7) + f('leather', rect(28, 68, 30, 9, 2)) + f('steel', disc(35, 72.500, 1.8)) + f('steel', disc(43, 72.500, 1.8)) + f('steel', disc(51, 72.500, 1.8)),
  ],
  /** A cannon made of glass. */
  glassCannon: [
    turn(-24, f('ice', 'M22 40Q18 40 18 36Q18 32 22 32L25 28Q28 25 33 25L70 29V27H77V45H70V43L33 47Q28 47 25 44Z', 'opacity=".92"') + glint('M31 30.500L68 32.500', 2.2, 0.85), 40, 46) ,
    cut('M58 27L53 32L57 36L51 41M57 36L63 38M53 32L46 31', 1.5, 0.8),
    f('wood', disc(40, 60, 16)) + hole(disc(40, 60, 11.5), 0.75),
    around(4, f('wood', rect(38.500, 46, 3, 28)), 40, 60) + f('brass', disc(40, 60, 4)),
  ],
  allChallenges: [
    st('brass', 'M34 35C20 34 24 53 39 53M62 35C76 34 72 53 57 53', 3.6),
    f('brass', 'M33 30H63C63 48 58 58 48 58C38 58 33 48 33 30Z') + f('brass', 'M45.500 57H50.500V65H45.500Z') + f('dark', 'M36 65H60V74H36Z') + glint('M38 34C38 44 40 49 43 52', 2),
    f('steel', star(48, 43, 8)),
    [-54, -36, -18, 0, 18, 36, 54].map((a) => turn(a, f('bone', star(48, 19.500, 3.600)), 48, 54)).join(''),
  ],

  // ---- secrets ----
  /** A heart with a fuse. */
  groupHug: [
    f('red', 'M48 78C34 68 22 58 22 45C22 35 29 29 37 29C42 29 46 31.500 48 35.500C50 31.500 54 29 59 29C67 29 74 35 74 45C74 58 62 68 48 78Z') + glint('M28 45C28 39 32 35 37 35', 3, 0.5),
    st('leather', 'M48 36C47 27 55 28 57 20', 2.6) + f('fire', star(58, 18, 8, 8, 0.42)),
    st('toxic', 'M21 62C28 50 38 50 46 57M75 62C68 50 58 50 50 57', 5.5) + f('toxic', disc(46, 57.500, 4.4)) + f('toxic', disc(50.500, 60, 4.4)),
  ],
  /** None for me. */
  declineGun: [
    move(48, 50, 1.12, f('bone', HAND)),
    move(48, 50, 1.12, cut('M-3.500 -5V-15M3.500 -5V-15M10.500 -3V-10M-9 11C-5 3 2 2 7 6', 1.3, 0.5)) + f('dark', rect(33, 73, 32, 7, 2)),
  ],
  /** Stone. */
  statue: [
    f('steel', 'M30 38L26 41V56L31 58ZM66 38L70 41V56L65 58Z'),
    f('steel', 'M32 76C35 70 33 64 31 58V30C31 22 38 18 48 18C58 18 65 22 65 30V58C63 64 61 70 64 76Z'),
    f('steel', 'M31 35C38 31 45 33 48 36C51 33 58 31 65 35V40L53 40.500V52C56 53 56 57 53 57.500H43C40 57 40 53 43 52V40.500L31 40Z'),
    hole('M34 41.500H42.500V46C39 47.500 36 46 34 44ZM62 41.500H53.500V46C57 47.500 60 46 62 44Z', 0.75) + cut('M39.500 64C44 62 52 62 56.500 64', 2.8, 0.75) + cut('M37 24L41 28M60 48L58 54', 1.3, 0.4),
    f('toxic', 'M25 79C27 72 33 73 36 75C40 71 45 73 48 75C51 73 56 71 60 75C63 73 69 72 71 79Z'),
  ],
  /** The one that got away. */
  soClose: [
    st('steel', 'M36 20V50C36 66 58 66 58 51', 4.4) + f('steel', 'M58 41L65 53L58 50L51 53Z') + f('steel', disc(36, 21, 4)),
    move(58, 34, 1, turn(-32, f('acid', 'M-17 0C-10 -10 4 -10 11 -2L19 -9V9L11 2C4 10 -10 10 -17 0Z') + hole(disc(-9, -1.5, 1.8), 1) + cut('M-3 -6C-1 -2 -1 2 -3 6M3 -4C4 -1 4 1 3 4', 1.3, 0.5), 0, 0)),
    f('acid', disc(71, 58, 2.2)) + f('acid', disc(67, 66, 1.6)),
  ],
};

export const LOCK: readonly string[] = [
  `<path d="M37 47V38C37 23 59 23 59 38V47" fill="none" stroke="${BADGE.lock[0]}" stroke-width="5.500"/>`,
  f('lock', rect(31, 45, 34, 27, 4)) + hole('M48 53a3.600 3.600 0 0 1 2 6.600V65.500H46V59.600A3.600 3.600 0 0 1 48 53Z', 0.8),
];

export const QUESTION: readonly string[] = [
  `<path d="M37 39C37 24 60 24 60 39C60 49 48.500 48 48.500 58" fill="none" stroke="${BADGE.lock[0]}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` + f('lock', disc(48.500, 70, 4.6)),
];
