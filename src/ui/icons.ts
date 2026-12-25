/**
 * The interface's own icon set: solid, faceted glyphs on a 24 grid, cut with
 * straight lines only, so they match the low poly art instead of a stock
 * line-icon look. Every shape is filled with `currentColor`; CSS colours it.
 */

export const ICON_NAMES = [
  'pistol',
  'rifle',
  'shotgun',
  'sniper',
  'minigun',
  'rocket',
  'flamethrower',
  'damage',
  'attackSpeed',
  'hp',
  'move',
  'piercing',
  'pickup',
  'xpGain',
  'regen',
  'range',
  'crit',
  'dodge',
  'dualPistols',
  'militaryDrum',
  'speedloader',
  'revive',
  'explosiveBullets',
  'napalm',
  'reroll',
  'heal',
  'pause',
  'kills',
  'ammo',
  'crate',
  'freeze',
  'levelUp',
  'skull',
  'map',
  'here',
  'camp',
  'checkpoint',
] as const;
export type IconName = (typeof ICON_NAMES)[number];

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A regular star polygon (outer/inner radii alternate), as path data. */
function star(cx: number, cy: number, points: number, outer: number, inner: number, turn = 0): string {
  const out: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = turn + (i * Math.PI) / points;
    out.push(`${(cx + Math.sin(a) * r).toFixed(2)} ${(cy - Math.cos(a) * r).toFixed(2)}`);
  }
  return `M${out.join(' L')} Z`;
}

/** Six arms round the centre, each a bar with a pair of barbs near its tip (the arms meet in a cut-free hub). */
function snowflake(): string {
  const arm: [number, number][] = [
    [0.95, 1.65],
    [0.95, 5.1],
    [3.3, 7.4],
    [2.1, 8.6],
    [0.95, 7.5],
    [0.95, 10.6],
    [-0.95, 10.6],
    [-0.95, 7.5],
    [-2.1, 8.6],
    [-3.3, 7.4],
    [-0.95, 5.1],
    [-0.95, 1.65],
  ];
  const out: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    for (const [x, y] of arm) {
      out.push(`${(12 + x * Math.cos(a) + y * Math.sin(a)).toFixed(2)} ${(12 + x * Math.sin(a) - y * Math.cos(a)).toFixed(2)}`);
    }
  }
  return `M${out.join(' L')} Z`;
}

/** One cartridge standing on `bottom`, left edge at `x`. */
function cartridge(x: number, bottom: number): string {
  const top = bottom - 13.2;
  const caseTop = top + 5;
  return (
    // Bullet: a cut ogive.
    `M${x} ${caseTop - 0.7} V${top + 2.2} L${x + 1.2} ${top} H${x + 2.8} L${x + 4} ${top + 2.2} V${caseTop - 0.7} Z ` +
    // Case, with the extractor groove cut out near the base.
    `M${x} ${caseTop} H${x + 4} V${bottom - 2.4} H${x + 3.4} V${bottom - 1.6} H${x + 4} V${bottom} H${x} V${bottom - 1.6} ` +
    `H${x + 0.6} V${bottom - 2.4} H${x} Z`
  );
}

/**
 * A thick arc with an arrowhead at its end, as one closed path: angles are
 * clockwise from straight up (radians), `w` is the band's width, and the
 * arc is cut into `steps` straight facets like the rest of the set.
 */
function arcArrow(cx: number, cy: number, r: number, w: number, from: number, to: number, steps: number): string {
  const p = (a: number, rr: number) => `${(cx + Math.sin(a) * rr).toFixed(2)} ${(cy - Math.cos(a) * rr).toFixed(2)}`;
  const outer: string[] = [];
  const inner: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    outer.push(p(a, r + w / 2));
    inner.unshift(p(a, r - w / 2));
  }
  const wing = w * 0.85;
  const head = [p(to, r + w / 2 + wing), p(to + 0.52, r), p(to, r - w / 2 - wing)];
  return `M${[...outer, ...head, ...inner].join(' L')} Z`;
}

/**
 * Moves and scales path data written with M, L, H, V and Z only (absolute
 * coordinates, like this set's paths): x → x·sx + tx, y → y·sy + ty. A
 * negative sx mirrors the shape.
 */
function transformPath(d: string, sx: number, sy: number, tx: number, ty: number): string {
  const tokens = d.match(/[MLHVZ]|-?\d*\.?\d+/g) ?? [];
  const out: string[] = [];
  let cmd = '';
  let pair: number[] = [];
  const fx = (x: number) => (x * sx + tx).toFixed(2);
  const fy = (y: number) => (y * sy + ty).toFixed(2);
  for (const tok of tokens) {
    if (/^[MLHVZ]$/.test(tok)) {
      cmd = tok;
      out.push(tok);
      pair = [];
      continue;
    }
    const v = Number(tok);
    if (cmd === 'H') out.push(fx(v));
    else if (cmd === 'V') out.push(fy(v));
    else {
      pair.push(v);
      if (pair.length === 2) {
        out.push(`${fx(pair[0] as number)} ${fy(pair[1] as number)}`);
        pair = [];
      }
    }
  }
  return out.join(' ');
}

const PISTOL_PATH =
  'M2 6.2 H21.2 L22 7 V10.4 H2 Z ' +
  'M3.2 6.9 H3.8 V9.7 H3.2 Z M4.5 6.9 H5.1 V9.7 H4.5 Z M5.8 6.9 H6.4 V9.7 H5.8 Z ' +
  'M4.3 11 H21 V12.4 H13.9 L13.2 15.4 H9.1 L7.9 20.2 H3.7 L3 19.2 L3.9 13.3 Z ' +
  'M9.8 12.9 H13 L12.6 14.6 H10 Z ' +
  'M11.2 12.9 H11.8 L11.4 14.2 H11 Z';

/** Path data per icon; `evenodd` cuts the inner subpaths out. */
const PATHS: Readonly<Record<IconName, string>> = {
  // Glock silhouette, muzzle right: slide with rear serrations, dust cover,
  // trigger guard with the trigger inside, raked grip.
  pistol: PISTOL_PATH,
  // M4A1 silhouette, muzzle right: angled stock, receiver under the carry
  // handle, handguard with the A-frame front sight, barrel and flash hider,
  // raked grip, trigger guard and the curved 30-round magazine.
  rifle:
    'M1 10.4 L5.2 9.6 V13 L1.7 15.2 L1 14.5 Z ' +
    'M5.2 9.4 H13.8 V12.8 H5.2 Z ' +
    'M6.6 7.1 H12.4 V8.1 H6.6 Z M6.8 8.1 H7.7 V9.4 H6.8 Z M11.3 8.1 H12.2 V9.4 H11.3 Z ' +
    'M13.8 9.8 H19.2 V12.4 H13.8 Z ' +
    'M17.6 9.8 V7.4 H18.5 V9.8 Z ' +
    'M19.2 10.6 H22.1 V11.6 H19.2 Z M22.1 10.2 H23.2 V12 H22.1 Z ' +
    'M6.4 12.8 H8.7 L7.5 17 H5.3 Z ' +
    'M8.19 14.6 H10.4 L10.63 15.4 H7.96 Z ' +
    'M9.9 12.8 H12.7 L14.2 17.6 L11.5 18.5 Z',
  // Pump shotgun silhouette, muzzle right (beta 1.0, Z1): straight classic stock with
  // no pistol grip, receiver, long barrel with its bead, the magazine tube under it
  // with the ribbed pump in the middle, trigger guard and trigger.
  shotgun:
    'M1 10.6 L6 10 V13 L1.8 15.6 L1 14.8 Z ' +
    'M6 9.6 H11.4 V13 H6 Z ' +
    'M11.4 9.6 H23 V10.9 H11.4 Z M22.2 9 H22.8 V9.6 H22.2 Z ' +
    'M11.4 11.4 H13.2 V12.4 H11.4 Z M18.4 11.4 H21.6 V12.4 H18.4 Z ' +
    'M13.2 11.1 H18.4 V13.5 H13.2 Z ' +
    'M14.3 11.7 H14.8 V12.9 H14.3 Z M15.55 11.7 H16.05 V12.9 H15.55 Z M16.8 11.7 H17.3 V12.9 H16.8 Z ' +
    'M7.2 13 H7.8 V14.2 H10.6 V14.8 H7.2 Z M8.8 13 H9.3 L9.1 14 H8.8 Z',
  // The sniper, muzzle right (beta 1.2, B1): angled stock, receiver under a long scope with its
  // bells and two mounts, the long barrel and its muzzle brake, raked grip, a short box
  // magazine, and the bipod folded forward under the barrel.
  sniper:
    'M1 11 L5 10.4 V13.2 L2 15 L1 14.4 Z ' +
    'M5 10 H11 V12.6 H5 Z ' +
    'M11 10.6 H22 V11.6 H11 Z M22 10.2 H23.4 V12 H22 Z ' +
    'M5.6 7 H12.4 V8.6 H5.6 Z M4.4 6.5 H5.6 V9.1 H4.4 Z M12.4 6.3 H13.8 V9.3 H12.4 Z ' +
    'M6.8 8.6 H7.6 V10 H6.8 Z M10.4 8.6 H11.2 V10 H10.4 Z ' +
    'M6.2 12.6 H8.2 L7.2 16.4 H5.4 Z ' +
    'M9 12.6 H10.8 V14.8 H9 Z ' +
    'M13.6 11.6 H14.6 L18.4 14.6 L17.8 15.4 Z',
  // The minigun, muzzle right (B2): the motor housing with its spade grips behind, the carry
  // handle on top, three of the six barrels seen from the side between their two clamps,
  // and the ammunition box below with its feed chute.
  minigun:
    'M3.6 7 H10 V14 H3.6 Z M1.4 8 H3.6 V9.2 H1.4 Z M1.4 11.8 H3.6 V13 H1.4 Z ' +
    'M5 4.4 H11 V5.4 H5 Z M5 5.4 H6 V7 H5 Z M10 5.4 H11 V7 H10 Z ' +
    'M10 8.2 H15 V9.2 H10 Z M10 10.1 H15 V11.1 H10 Z M10 12 H15 V13 H10 Z ' +
    'M15 7.4 H16.2 V13.8 H15 Z ' +
    'M16.2 8.2 H21.4 V9.2 H16.2 Z M16.2 10.1 H21.4 V11.1 H16.2 Z M16.2 12 H21.4 V13 H16.2 Z ' +
    'M21.4 7.4 H22.8 V13.8 H21.4 Z ' +
    'M8.4 14 H9.6 V15.6 H8.4 Z M3.8 15.6 H10.2 V21 H3.8 Z M5 17 H9 V18 H5 Z',
  // The rocket launcher, muzzle right (B3): the tube with its venturi flaring behind and the
  // wider muzzle ring in front, the band cut round it, the sight on top, the shoulder rest,
  // the two grips and the bipod.
  rocket:
    'M1 7.6 L2.6 8.6 V12.4 L1 13.4 Z ' +
    'M2.6 8.6 H20 V12.4 H2.6 Z M15.6 9.2 H16.6 V11.8 H15.6 Z ' +
    'M20 8 H22.8 V13 H20 Z ' +
    'M8.4 6.2 H11.6 V8.6 H8.4 Z ' +
    'M3.8 12.4 H6.4 V14 H3.8 Z ' +
    'M7.6 12.4 H9.4 L8.6 16.4 H7 Z M12.8 12.4 H14.6 L14 16 H12.4 Z ' +
    'M17.6 12.4 H18.6 L20.4 17.6 H19.4 Z',
  // The flamethrower (B4): the fuel tank upright on the left with its band cut out, the hose
  // across to the wand, the wand's grip and nozzle, and a tongue of flame at its tip.
  flamethrower:
    'M3.2 4.2 H6.6 L7.4 5 V19.2 L6.6 20 H3.2 L2.4 19.2 V5 Z M3.2 8 H6.6 V8.8 H3.2 Z ' +
    'M7.4 15.4 H9.4 L10.6 14.2 V11.8 H11.6 V14.6 L9.8 16.4 H7.4 Z ' +
    'M10.6 10.2 H19.4 V11.8 H10.6 Z ' +
    'M14 11.8 H15.6 L15.2 14.4 H13.6 Z ' +
    'M19.4 9.8 H20.8 V12.2 H19.4 Z ' +
    'M21.2 10.5 L23.9 7.8 L23.3 10 L23.9 11 L23.3 12 L23.9 14.2 L21.2 11.5 Z',
  // The M4A1's drum magazine (Z4): a faceted drum, its short neck on top, the hub cut out.
  militaryDrum:
    'M9.1 7.6 H14.9 L19 11.7 V17.5 L14.9 21.6 H9.1 L5 17.5 V11.7 Z ' +
    'M10.2 2.6 H13.8 L13.4 7.6 H10.6 Z ' +
    'M10.6 13.2 H13.4 V16 H10.6 Z',
  // A round passing through two plates, the plates broken where it went (X3).
  piercing:
    'M7 3.5 H9.6 V10.2 H7 Z M7 13.8 H9.6 V20.5 H7 Z M13.4 3.5 H16 V10.2 H13.4 Z M13.4 13.8 H16 V20.5 H13.4 Z ' +
    'M1.5 11 H18.4 V8.6 L22.8 12 L18.4 15.4 V13 H1.5 Z',
  // A faceted horseshoe magnet, poles up, the caps split off: orbs pulled from farther (Y2).
  pickup:
    'M4 7 H9 V12 L12 15 L15 12 V7 H20 V13 L12 21 L4 13 Z ' + 'M4 2.5 H9 V5.8 H4 Z M15 2.5 H20 V5.8 H15 Z',
  // A faceted orb with a rising chevron cut out: more XP from each orb (Y2).
  xpGain:
    'M12 2 L20.7 7 V17 L12 22 L3.3 17 V7 Z ' +
    'M12 6.6 L17.4 12 L15.4 14 L12 10.6 L8.6 14 L6.6 12 Z ' +
    'M8.6 15.2 H15.4 V17.4 H8.6 Z',
  // The health heart with a cross cut out: health coming back (Y2).
  regen:
    'M12 20.6 L2.8 11.2 V6.8 L6 3.6 H9.2 L12 6.4 L14.8 3.6 H18 L21.2 6.8 V11.2 Z ' +
    'M10.8 7.6 H13.2 V10.3 H15.9 V12.7 H13.2 V15.4 H10.8 V12.7 H8.1 V10.3 H10.8 Z',
  // A double-headed arrow over a ruler's three ticks: reaching farther (beta 1.1, A4).
  range:
    'M1.2 10.5 L5 6.9 V9.5 H19 V6.9 L22.8 10.5 L19 14.1 V11.5 H5 V14.1 Z ' +
    'M5.3 16 H6.9 V20.6 H5.3 Z M11.2 16 H12.8 V20.6 H11.2 Z M17.1 16 H18.7 V20.6 H17.1 Z',
  // A faceted target, its ring cut out, a diamond in the bull: a hit that lands right (A3).
  crit:
    'M8 2 H16 L22 8 V16 L16 22 H8 L2 16 V8 Z ' +
    'M9 4.6 L4.6 9 V15 L9 19.4 H15 L19.4 15 V9 L15 4.6 Z ' +
    'M12 7.4 L16.6 12 L12 16.6 L7.4 12 Z',
  // An arrow stepping aside round the blow (the square) it slips past (A2).
  dodge:
    'M1.6 16.4 H7.4 L11.4 8.4 H17.6 V5.4 L22.4 9.8 L17.6 14.2 V11.2 H13.2 L9.2 19.2 H1.6 Z ' +
    'M15.4 16 H20 V20.6 H15.4 Z',
  // Four shotgun shells, brass bases down, held in a loader strip (A1).
  speedloader:
    'M3 3.6 H6.6 V14.2 H3 Z M2.6 14.8 H7 V17.6 H2.6 Z ' +
    'M8.2 3.6 H11.8 V14.2 H8.2 Z M7.8 14.8 H12.2 V17.6 H7.8 Z ' +
    'M13.4 3.6 H17 V14.2 H13.4 Z M13 14.8 H17.4 V17.6 H13 Z ' +
    'M18.6 3.6 H22.2 V14.2 H18.6 Z M18.2 14.8 H22.6 V17.6 H18.2 Z ' +
    'M1.6 18.6 H23.4 L22.6 21 H2.4 Z',
  // A burst with a round cut out of it: a kill that blows up (B1).
  explosiveBullets: `${star(12, 12, 8, 11.4, 6.8, Math.PI / 8)} M10.4 16.6 V9.6 L11.4 7.4 H12.6 L13.6 9.6 V16.6 Z`,
  // A faceted fire with its heart cut out: the fire a rocket leaves (B3).
  napalm:
    'M12 1.8 L15.4 7.4 L14.6 10.4 L17.4 8.4 L19.8 13 V16.8 L16.2 21.6 H7.8 L4.2 16.8 V13 L6.8 9.2 L8.6 12 L9.6 7 Z ' +
    'M12 11.4 L14.6 15 L13.8 17.4 L12 19.2 L10.2 17.4 L9.4 15 Z',
  // The health heart with a rising arrow cut out: back on one's feet (A5).
  revive:
    'M12 20.6 L2.8 11.2 V6.8 L6 3.6 H9.2 L12 6.4 L14.8 3.6 H18 L21.2 6.8 V11.2 Z ' +
    'M12 7.8 L16.4 12.2 H13.4 V17 H10.6 V12.2 H7.6 Z',
  // Two Glocks, one in each hand: the left one mirrored and lower (X7).
  dualPistols: `${transformPath(PISTOL_PATH, 0.6, 0.6, 0.2, 1.2)} ${transformPath(PISTOL_PATH, -0.6, 0.6, 23.8, 9.6)}`,
  // Two arrows chasing each other round: deal the cards again (X2).
  reroll: `${arcArrow(12, 12, 7.4, 2.6, 0.35, 2.45, 6)} ${arcArrow(12, 12, 7.4, 2.6, 3.49, 5.59, 6)}`,
  // Faceted burst: a hit landing.
  damage: `${star(12, 12, 8, 10, 4.4, Math.PI / 8)} ${star(12, 12, 4, 2.6, 1.2)}`,
  // Three cartridges climbing: faster fire.
  attackSpeed: `${cartridge(3, 21)} ${cartridge(10, 19.5)} ${cartridge(17, 18)}`,
  // Low poly heart: straight facets, no cut (a centre cut reads as a broken heart).
  hp: 'M12 20.6 L2.8 11.2 V6.8 L6 3.6 H9.2 L12 6.4 L14.8 3.6 H18 L21.2 6.8 V11.2 Z',
  // Double chevron: moving on.
  move: 'M2.5 5 H7.6 L14 12 L7.6 19 H2.5 L8.9 12 Z M10.5 5 H15.6 L22 12 L15.6 19 H10.5 L16.9 12 Z',
  // First aid case: chamfered box, handle, cross cut out.
  heal:
    'M3.8 7.6 H20.2 L21 8.4 V18.8 L20.2 19.6 H3.8 L3 18.8 V8.4 Z ' +
    'M10.8 10.2 H13.2 V12.5 H15.5 V14.9 H13.2 V17.2 H10.8 V14.9 H8.5 V12.5 H10.8 Z ' +
    'M8.6 7 V4.6 H15.4 V7 H13.9 V5.9 H10.1 V7 Z',
  pause: 'M6.9 4.5 H10.2 V19.5 H6 V5.4 Z M14.7 4.5 H18 V19.5 H13.8 V5.4 Z',
  // One stout cartridge, upright: the rounds left in the magazine.
  ammo:
    'M8.4 9.2 V6.4 L10.5 3 H13.5 L15.6 6.4 V9.2 Z ' +
    'M8.4 10 H15.6 V18.4 H14.7 V19.5 H15.6 V21 H8.4 V19.5 H9.3 V18.4 H8.4 Z',
  // A supply crate seen from the front: the frame, the panel cut out, one brace across it.
  crate:
    'M3.8 5 H20.2 L21 5.8 V19.2 L20.2 20 H3.8 L3 19.2 V5.8 Z ' +
    'M5.2 7.2 H18.8 V17.8 H5.2 Z ' +
    'M5.2 15.8 L16.4 7.2 H18.8 V9.2 L7.6 17.8 H5.2 Z',
  // Three bars crossed into a six-armed ice crystal, a barb on every arm: everything stands still.
  freeze: snowflake(),
  // A sheet folded in three, a route across it: the city's map.
  map:
    'M2.5 5.6 L8.4 3 V18.4 L2.5 21 Z M9.4 3 L14.6 5.6 V21 L9.4 18.4 Z M15.6 5.6 L21.5 3 V18.4 L15.6 21 Z ' +
    'M10.6 9.2 L13.4 10.6 V13 L10.6 11.6 Z',
  // An arrowhead, notched: the survivor on the map, and the way they face.
  here: 'M12 2 L20.4 21 L12 16.6 L3.6 21 Z',
  // An army tent, its flap open.
  camp: 'M12 3.4 L22.4 20.4 H15.4 L12 12.6 L8.6 20.4 H1.6 Z',
  // A barrier on two posts, its stripes cut out.
  checkpoint:
    'M2 7 H22 V13 H2 Z M4.4 13.8 H7 V20.4 H4.4 Z M17 13.8 H19.6 V20.4 H17 Z ' +
    'M5.4 8.4 H8.2 L6.2 11.6 H3.4 Z M12 8.4 H14.8 L12.8 11.6 H10 Z M18.6 8.4 H20.6 V9 L19 11.6 H16.6 Z',
  // Two chevrons climbing over a bar: a level gained.
  levelUp: 'M12 2 L20.5 10.5 V14.5 L12 6 L3.5 14.5 V10.5 Z M12 9.2 L20.5 17.7 V21.7 L12 13.2 L3.5 21.7 V17.7 Z',
  // A watchman's tally: four strokes and the slash across them.
  kills:
    'M4.2 5 H6 V19 H4.2 Z M7.9 5 H9.7 V19 H7.9 Z M11.6 5 H13.4 V19 H11.6 Z M15.3 5 H17.1 V19 H15.3 Z ' +
    'M2.2 15.4 L19.8 5.2 L20.8 6.9 L3.2 17.1 Z',
  // A skull, sockets, nose and the gaps between its teeth cut out: how dangerous a challenge is.
  skull:
    'M12 2 C6.6 2 3 5.7 3 10.5 C3 13.5 4.3 15.6 6.2 16.9 V20 C6.2 21 6.9 21.7 7.9 21.7 H16.1 C17.1 21.7 17.8 21 17.8 20 V16.9 C19.7 15.6 21 13.5 21 10.5 C21 5.7 17.4 2 12 2 Z ' +
    'M8.2 8.4 A2.4 2.6 0 1 0 8.21 8.4 Z M15.8 8.4 A2.4 2.6 0 1 0 15.81 8.4 Z M12 13.4 L10.6 16.2 H13.4 Z ' +
    'M9.3 18.6 H10.3 V21.7 H9.3 Z M13.7 18.6 H14.7 V21.7 H13.7 Z',
};

/** A fresh SVG element for `name` (class `icon icon-<name>`). */
export function icon(name: IconName, extraClass = ''): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', `icon icon-${name}${extraClass ? ` ${extraClass}` : ''}`);
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', PATHS[name]);
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}
