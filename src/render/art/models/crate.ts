/**
 * Supply crate and its loot (U2), low poly. The crate follows Eren's
 * reference photo of a military crate: olive-drab wood, framed faces with a
 * diagonal brace, metal handles on the ends, two latches on the lid seam and
 * a stencil-yellow star on the lid. It fills the simulation's collider
 * (CRATE.halfLength × halfWidth × height), stands on y = 0 and runs along x.
 *
 * Loot, one look per kind so it reads before it is taken: a green medkit
 * with a white cross (heal), a cluster of XP gems (xp), an ammo can with a
 * red band (damage boost) and two magazines taped together (fire rate boost).
 */
import type { BufferGeometry } from 'three';
import { CRATE, type LootKind } from '../../../config/balance';
import { PAL } from '../../../config/palette';
import { bakeAO } from '../ao';
import { chamferBox, extrudeProfile, glow, lathe, merge, place, type Pt2, type Vec3 } from '../geo';

const at = (g: BufferGeometry, pos: Vec3, rot: Vec3 = [0, 0, 0]): BufferGeometry => place(g, { pos, rot });

/** The colour that identifies each kind of loot (tests and the glow under it). */
export const LOOT_SIGNATURE: Readonly<Record<LootKind, number>> = {
  heal: PAL.lootMedkit,
  damage: PAL.lootRed,
  attackSpeed: PAL.lootTape,
  xpGain: PAL.xp,
  magnet: PAL.lootRed,
  freeze: PAL.xpCore,
  levelUp: PAL.xpCore,
  gun: PAL.crateStar,
};

/** Five-pointed star outline (XY), `r` to the tips. */
function starOutline(r: number, inner: number): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : inner;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  return pts;
}

/** One framed face: rails, stiles and a diagonal brace, in the face's own (u across, v up) plane, then placed. */
function framedFace(width: number, bottom: number, top: number, board: number, thick: number): BufferGeometry[] {
  const c = PAL.crateOliveDark;
  const h = top - bottom;
  const mid = (top + bottom) / 2;
  const parts = [
    at(chamferBox(width, board, thick, 0, c), [0, top - board / 2, 0]),
    at(chamferBox(width, board, thick, 0, c), [0, bottom + board / 2, 0]),
    at(chamferBox(board, h, thick, 0, c), [-(width - board) / 2, mid, 0]),
    at(chamferBox(board, h, thick, 0, c), [(width - board) / 2, mid, 0]),
  ];
  // Brace between the inner corners, bottom-left to top-right.
  const iw = width - 2 * board;
  const ih = h - 2 * board;
  const len = Math.hypot(iw, ih);
  const ang = Math.atan2(ih, iw);
  parts.push(at(chamferBox(len, board * 0.9, thick, 0, c), [0, mid, 0], [0, 0, ang]));
  return parts;
}

export function buildCrate(): BufferGeometry {
  const L = CRATE.halfLength * 2;
  const W = CRATE.halfWidth * 2;
  const H = CRATE.height;
  const skid = 0.06;
  const frame = 0.022;
  const bodyL = L - 0.08;
  const bodyW = W - 0.08;
  const lidT = 0.04;
  const bodyTop = H - lidT;
  const board = 0.07;
  // Runners under the crate, then the box and its lid (the lid overhangs a little: the seam reads as a shadow).
  const shellParts: BufferGeometry[] = [];
  for (const z of [-W * 0.34, W * 0.34]) shellParts.push(at(chamferBox(L - 0.02, skid, 0.1, 0.01, PAL.crateOliveDark), [0, skid / 2, z]));
  shellParts.push(at(chamferBox(bodyL, bodyTop - skid, bodyW, 0.012, PAL.crateOlive), [0, (bodyTop + skid) / 2, 0]));
  shellParts.push(at(chamferBox(bodyL + 0.03, lidT, bodyW + 0.03, 0.01, PAL.crateOlive), [0, H - lidT / 2, 0]));
  const shell = merge(shellParts);
  // The shell's big faces have vertices only at their corners, which the frame boards cover: baked
  // against the trim they would go dark all over. So the shell sees only itself and the ground.
  bakeAO(shell, { samples: 24, distance: 0.25, groundY: 0 });

  const parts: BufferGeometry[] = [];

  // Long faces (±z): framed with a brace, mirrored so the braces run the same way seen from either side.
  for (const s of [1, -1]) {
    for (const g of framedFace(bodyL, skid + 0.01, bodyTop - 0.01, board, frame)) {
      parts.push(place(g, { pos: [0, 0, s * (bodyW / 2 + frame / 2)], rot: [0, s > 0 ? 0 : Math.PI, 0] }));
    }
  }
  // Short ends (±x): framed, with a metal handle on two blocks.
  for (const s of [1, -1]) {
    for (const g of framedFace(bodyW, skid + 0.01, bodyTop - 0.01, board, frame)) {
      parts.push(place(g, { pos: [s * (bodyL / 2 + frame / 2), 0, 0], rot: [0, (s * Math.PI) / 2, 0] }));
    }
    const hx = s * (bodyL / 2 + frame + 0.012);
    for (const z of [-0.13, 0.13]) parts.push(at(chamferBox(0.024, 0.05, 0.045, 0.005, PAL.metalDark), [hx, 0.46, z]));
    parts.push(at(chamferBox(0.022, 0.024, 0.3, 0.005, PAL.metal), [hx + s * 0.016, 0.46, 0]));
  }
  // Two latches across the lid seam on the front (+z).
  for (const x of [-0.3, 0.3]) {
    const z = bodyW / 2 + frame + 0.004;
    parts.push(at(chamferBox(0.075, 0.09, 0.008, 0.002, PAL.metalDark), [x, bodyTop - 0.02, z]));
    parts.push(at(chamferBox(0.03, 0.03, 0.012, 0.002, PAL.metal), [x, bodyTop - 0.035, z + 0.006]));
  }
  // Lid: border boards and the stencil star.
  const lidTop = H;
  for (const z of [-1, 1]) parts.push(at(chamferBox(bodyL + 0.03, 0.01, 0.06, 0.003, PAL.crateOliveDark), [0, lidTop + 0.005 - 0.01, z * (bodyW / 2 - 0.015)]));
  for (const x of [-1, 1]) parts.push(at(chamferBox(0.06, 0.01, bodyW - 0.09, 0.003, PAL.crateOliveDark), [x * (bodyL / 2 - 0.015), lidTop - 0.005, 0]));
  const star = place(extrudeProfile(starOutline(0.17, 0.068), 0.006, 0, PAL.crateStar), { rot: [-Math.PI / 2, 0, 0] });
  parts.push(glow(at(star, [0, lidTop + 0.001, 0]), 0.22));

  const trim = merge(parts);
  bakeAO(trim, { samples: 24, distance: 0.25, groundY: 0, occluders: [shell] });
  return merge([shell, trim]);
}

function medkit(): BufferGeometry {
  const parts = [
    at(chamferBox(0.42, 0.15, 0.3, 0.025, PAL.lootMedkit), [0, 0.075, 0]),
    at(chamferBox(0.16, 0.03, 0.04, 0.008, PAL.crateOliveDark), [0, 0.16, 0]),
    // White cross on the lid and on the front.
    at(chamferBox(0.16, 0.006, 0.05, 0, PAL.lootCross), [0, 0.152, 0.06]),
    at(chamferBox(0.05, 0.006, 0.12, 0, PAL.lootCross), [0, 0.152, 0.06]),
    at(chamferBox(0.11, 0.035, 0.006, 0, PAL.lootCross), [0, 0.075, 0.151]),
    at(chamferBox(0.035, 0.11, 0.006, 0, PAL.lootCross), [0, 0.075, 0.151]),
  ];
  return merge(parts);
}

function xpBundle(): BufferGeometry {
  const gem = (h: number): BufferGeometry =>
    glow(lathe([[0, 0], [h * 0.36, h * 0.42], [0, h]], 6, PAL.xp), 0.85);
  return merge([at(gem(0.32), [0, 0, 0]), at(gem(0.22), [0.13, 0, 0.05], [0, 0, -0.35]), at(gem(0.2), [-0.12, 0, -0.04], [0, 0, 0.3])]);
}

function ammoCan(): BufferGeometry {
  return merge([
    at(chamferBox(0.36, 0.2, 0.16, 0.012, PAL.lootAmmoCan), [0, 0.1, 0]),
    at(chamferBox(0.37, 0.03, 0.17, 0.008, PAL.lootAmmoCan), [0, 0.205, 0]),
    at(chamferBox(0.364, 0.04, 0.164, 0, PAL.lootRed), [0, 0.13, 0]),
    at(chamferBox(0.12, 0.018, 0.03, 0.006, PAL.metalDark), [0, 0.232, 0]),
    at(chamferBox(0.03, 0.05, 0.03, 0.006, PAL.metal), [0.16, 0.2, 0.09]),
  ]);
}

function tapedMagazines(): BufferGeometry {
  // A curved 30-round magazine side profile (x forward, y up), extruded across z.
  const mag: Pt2[] = [[0, 0], [0.085, 0], [0.12, 0.25], [0.035, 0.255]];
  const one = (z: number, flip: boolean): BufferGeometry =>
    at(extrudeProfile(mag, 0.028, 0.004, PAL.rifleFde), [flip ? 0.06 : -0.06, flip ? 0.255 : 0, z], flip ? [0, 0, Math.PI] : [0, 0, 0]);
  const pair = merge([
    one(-0.016, false),
    one(0.016, true),
    // Tape around the pair, a little wider than both.
    at(chamferBox(0.13, 0.05, 0.075, 0.004, PAL.lootTape), [0, 0.13, 0], [0, 0, -0.07]),
  ]);
  // Laid on their side: from the game camera above, upright magazines show only their tops.
  return place(pair, { rot: [Math.PI / 2, 0, 0], pos: [0, 0.038, -0.128] });
}

export function buildLoot(kind: LootKind): BufferGeometry {
  const geo = kind === 'heal' ? medkit() : kind === 'damage' ? ammoCan() : kind === 'attackSpeed' ? tapedMagazines() : xpBundle();
  bakeAO(geo, { samples: 16, distance: 0.12, groundY: 0 });
  return geo;
}
