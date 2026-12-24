/**
 * Ruined city buildings from a layout BuildingSpec. The footprint is split
 * into ~4 m columns; ruin knocks floors off the columns around one collapse
 * corner, leaving broken wall tops, floors open to the sky with the rooms'
 * wallpaper still on the walls behind them, and slabs hanging by their steel.
 *
 * Building-local geometry (footprint centred on the origin, ground at y = 0)
 * goes into two meshes: `solid` (the building itself: true-scale textured
 * walls with set-back windows, plus copies of the modelled parts of the kit)
 * and `marks` (soot, rain dirt, graffiti, ivy: pictures laid on the walls).
 *
 * Detail goes where the camera looks: it faces north, so south facades get
 * everything, east and west ones windows and dirt, and north ones (never
 * seen) stay bare. The ground floor has rooms, because the occlusion cut opens
 * the buildings between the camera and the survivor at about head height.
 */
import type { BufferGeometry } from 'three';
import { CITY_TINTS } from '../../config/palette';
import { Rng } from '../../core/rng';
import type { BuildingSpec } from '../../sim/city-layout';
import { type Kit, pieceOf } from '../city/kit';
import { blend, MeshBuilder, type Placing, shade, type Tint, WHITE } from '../city/mesh-builder';
import { LAYER, type PictureName, PICTURES } from '../city/pictures';
import { CUTAWAY, type Openable } from '../city/cutaway';
import type { Vec3 } from './geo';

/** Visual building dimensions (metres). Not gameplay: collision uses the footprint only. */
export const BUILDING_ART = {
  cell: 4,
  floorH: 3.0,
  shopGroundH: 3.8,
  apartmentGroundH: 3.4,
  towerGroundH: 3.6,
  parapet: 0.6,
  parapetThick: 0.24,
  /** Window sills above their floor, and above the street. */
  sill: 0.85,
  streetSill: 1.0,
  /** How far windows and shop fronts are set back into the wall. */
  recess: 0.17,
  frontRecess: 0.26,
  wall: 0.3,
  /** Height of the rooms' walls and of the tops they end in: just under where an opened building is cut. */
  roomH: CUTAWAY.low - 0.005,
  /** Height of the rooms' floors: clear of the pavement, which reaches a little way in under the walls. */
  roomY: 0.12,
  /** Nothing below this height may stick out of the footprint (people walk there). */
  clearance: 2.45,
  /** Most copies of the costlier parts on one building. */
  most: { balconies: 9, coolers: 4, tops: 18, edges: 16, furniture: 14 },
} as const;

export interface BuildingGrid {
  nx: number;
  nz: number;
  /** Column size along X / Z. */
  cw: number;
  cd: number;
  /** Floors per column, index j·nx + i (i west→east, j north→south). */
  floors: number[];
  /** The intact floor count. */
  full: number;
  groundH: number;
}

/** Height of the top of floor `f` (1 = ground floor). */
export function floorTop(grid: Pick<BuildingGrid, 'groundH'>, f: number): number {
  return f <= 0 ? 0 : grid.groundH + (f - 1) * BUILDING_ART.floorH;
}

export function buildingHeights(spec: BuildingSpec): BuildingGrid {
  const nx = Math.max(1, Math.round(spec.w / BUILDING_ART.cell));
  const nz = Math.max(1, Math.round(spec.d / BUILDING_ART.cell));
  const rng = new Rng(spec.seed ^ 0x5eed);
  const corner = rng.int(0, 3);
  const cx = corner & 1;
  const cz = corner >> 1;
  const ruin = spec.ruin < 0.15 ? 0 : spec.ruin;
  const floors: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const u = nx === 1 ? 0.5 : i / (nx - 1);
      const v = nz === 1 ? 0.5 : j / (nz - 1);
      const near = Math.max(0, 1 - Math.hypot(u - cx, v - cz) / Math.SQRT2);
      const loss = ruin * spec.floors * 1.15 * Math.pow(near, 1.3) + rng.range(-0.7, 0.7) * ruin;
      floors.push(Math.max(1, Math.min(spec.floors, Math.round(spec.floors - loss))));
    }
  }
  const groundH =
    spec.style === 'shop' ? BUILDING_ART.shopGroundH : spec.style === 'tower' ? BUILDING_ART.towerGroundH : BUILDING_ART.apartmentGroundH;
  return { nx, nz, cw: spec.w / nx, cd: spec.d / nz, floors, full: spec.floors, groundH };
}

/** The building as the cutaway sees it: how high each of its columns hides what is behind it. */
export function openable(spec: BuildingSpec): Openable {
  const g = buildingHeights(spec);
  return { x: spec.x, z: spec.z, w: spec.w, d: spec.d, nx: g.nx, nz: g.nz, tops: g.floors.map((f) => floorTop(g, f) + (f === g.full ? BUILDING_ART.parapet : 0)) };
}

// ── looks ──────────────────────────────────────────────────────────────────

const PAINTS: readonly Tint[] = CITY_TINTS.paints;
const ROOMS: readonly Tint[] = CITY_TINTS.rooms;
const CLOTHS: readonly Tint[] = CITY_TINTS.cloths;
const STONE: Tint = CITY_TINTS.stone;

/** The tops of the walls of an opened building: pale, so that its plan stands out from the dark rooms. */
const SECTION = { layer: LAYER.concrete, tint: CITY_TINTS.section as Tint, glow: 0.05 };

interface Facade {
  origin: Vec3;
  /** Unit vector to the right as seen from outside. */
  t: Vec3;
  n: Vec3;
  L: number;
  seg: number;
  /** Floors of the boundary columns, left to right. */
  floors: number[];
  side: 0 | 1 | 2 | 3;
}

/** A hole in a wall and the pictures set back in it. */
interface Opening {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  pics: readonly PictureName[];
  recess?: number;
  glow?: number;
  sill?: boolean;
}

type Bay = 'one' | 'two' | 'balcony' | 'bath' | 'blank';

const add = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const minus = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]];
const UP: Vec3 = [0, 1, 0];
const DOWN: Vec3 = [0, -1, 0];
const EAST: Vec3 = [1, 0, 0];
const SOUTH: Vec3 = [0, 0, 1];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ── builder ────────────────────────────────────────────────────────────────

class BuildingBuilder {
  readonly grid: BuildingGrid;
  readonly rng: Rng;
  readonly x0: number;
  readonly z0: number;
  readonly hasShops: boolean;
  readonly wallLayer: number;
  readonly wallTint: Tint;
  readonly trim: Tint;
  readonly cloth: Tint;
  readonly rail: string;
  /** The openings of the street level, by facade. */
  private readonly street: Partial<Record<Facade['side'], readonly Opening[]>> = {};
  /** Where on the pictures this building's walls and roofs start, so no two show the same stains. */
  readonly shift: readonly [number, number];
  private left: Record<keyof typeof BUILDING_ART.most, number> = { ...BUILDING_ART.most };

  constructor(
    readonly spec: BuildingSpec,
    readonly kit: Kit,
    readonly solid: MeshBuilder,
    readonly marks: MeshBuilder,
  ) {
    this.grid = buildingHeights(spec);
    const r = (this.rng = new Rng(spec.seed ^ 0xb1d));
    this.x0 = -spec.w / 2;
    this.z0 = -spec.d / 2;
    this.hasShops = spec.style === 'shop' || (spec.style === 'apartment' && r.chance(0.6));
    const kinds = spec.style === 'tower' ? [LAYER.panels, LAYER.panels, LAYER.concrete] : spec.style === 'shop' ? [LAYER.plaster, LAYER.brick] : [LAYER.plaster, LAYER.plaster, LAYER.plaster, LAYER.brick];
    this.wallLayer = r.pick(kinds);
    const tone = r.range(0.86, 1.04);
    this.wallTint = shade(this.wallLayer === LAYER.plaster ? r.pick(PAINTS) : r.pick(CITY_TINTS.masonry), tone);
    this.trim = shade(STONE, r.range(0.78, 1));
    this.cloth = r.pick(CLOTHS);
    this.rail = r.pick(['balcony_rail_1', 'balcony_rail_1', 'balcony_rail_2']);
    this.shift = [r.range(0, 12), r.int(0, 3)];
  }

  floorsAt(i: number, j: number): number {
    const { nx, nz } = this.grid;
    if (i < 0 || j < 0 || i >= nx || j >= nz) return 0;
    return this.grid.floors[j * nx + i]!;
  }

  top(f: number): number {
    return floorTop(this.grid, f);
  }

  /** Counts down the costlier parts; false when this building has had its share. */
  may(what: keyof typeof BUILDING_ART.most): boolean {
    return this.left[what]-- > 0;
  }

  put(name: string, at: Placing): void {
    this.solid.piece(this.kit, pieceOf(this.kit, name), at);
  }

  build(): void {
    const { nx, nz } = this.grid;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) this.cellTop(i, j);
    for (const side of [2, 1, 3, 0] as const) this.facade(this.facadeOf(side));
    this.steps();
    this.roofLife();
    this.indoors();
  }

  facadeOf(side: 0 | 1 | 2 | 3): Facade {
    const { nx, nz, cw, cd } = this.grid;
    const { w, d } = this.spec;
    const floors: number[] = [];
    if (side === 2) for (let i = 0; i < nx; i++) floors.push(this.floorsAt(i, nz - 1));
    if (side === 0) for (let i = nx - 1; i >= 0; i--) floors.push(this.floorsAt(i, 0));
    if (side === 1) for (let j = nz - 1; j >= 0; j--) floors.push(this.floorsAt(nx - 1, j));
    if (side === 3) for (let j = 0; j < nz; j++) floors.push(this.floorsAt(0, j));
    const frames: Record<number, [Vec3, Vec3, Vec3, number, number]> = {
      2: [[-w / 2, 0, d / 2], [1, 0, 0], [0, 0, 1], w, cw],
      0: [[w / 2, 0, -d / 2], [-1, 0, 0], [0, 0, -1], w, cw],
      1: [[w / 2, 0, d / 2], [0, 0, -1], [1, 0, 0], d, cd],
      3: [[-w / 2, 0, -d / 2], [0, 0, 1], [-1, 0, 0], d, cd],
    };
    const [origin, t, n, L, seg] = frames[side]!;
    return { origin, t, n, L, seg, floors, side };
  }

  /** Point on a facade: `u` along it, height `y`, `o` out of it. */
  at(f: Facade, u: number, y: number, o = 0): Vec3 {
    const p = add(add(f.origin, f.t, u), f.n, o);
    return [p[0], y, p[2]];
  }

  /** The turn that takes the kit's +Z to the facade's outside. */
  yawOf(n: Vec3): number {
    return Math.atan2(n[0], n[2]);
  }

  // ── walls ────────────────────────────────────────────────────────────────

  /** How dark the wall is at a height: dirt and shade at its foot. */
  foot(y: number): number {
    return 0.52 + 0.48 * smooth(0, 3.2, y);
  }

  /** A flat piece of facade in true scale, darkened at the foot. */
  slab(f: Facade, u0: number, u1: number, y0: number, y1: number, o = 0, tint = this.wallTint, layer = this.wallLayer): void {
    if (u1 - u0 < 1e-3 || y1 - y0 < 1e-3) return;
    const lo = shade(tint, this.foot(y0));
    const hi = shade(tint, this.foot(y1));
    // Floor lines meet the panels' joints: heights are measured from the first floor's top.
    const shift = [this.shift[0] + f.side * 3.7, this.grid.groundH + this.shift[1] * 3] as const;
    this.solid.sheet([this.at(f, u0, y0, o), this.at(f, u1, y0, o), this.at(f, u1, y1, o), this.at(f, u0, y1, o)], f.n, f.t, DOWN, { layer, tints: [lo, lo, hi, hi] }, shift);
  }

  /** A stretch of wall with openings in it (sorted along the wall, not overlapping). */
  wall(f: Facade, u0: number, u1: number, y0: number, y1: number, holes: readonly Opening[]): void {
    let u = u0;
    for (const h of holes) {
      this.slab(f, u, h.u0, y0, y1);
      this.slab(f, h.u0, h.u1, y0, h.y0);
      this.slab(f, h.u0, h.u1, h.y1, y1);
      this.opening(f, h);
      u = h.u1;
    }
    this.slab(f, u, u1, y0, y1);
  }

  /** The sides of a hole in the wall, what is set back in it, and its sill. */
  opening(f: Facade, h: Opening): void {
    const o = -(h.recess ?? BUILDING_ART.recess);
    const s = this.solid;
    const P = (u: number, y: number, k: number) => this.at(f, u, y, k);
    const edge = { layer: this.wallLayer === LAYER.brick ? LAYER.brick : LAYER.concrete, tint: shade(this.trim, 0.62 * this.foot(h.y0 + 0.6)) };
    s.sheet([P(h.u0, h.y0, 0), P(h.u0, h.y0, o), P(h.u0, h.y1, o), P(h.u0, h.y1, 0)], f.t, f.n, DOWN, edge);
    s.sheet([P(h.u1, h.y0, 0), P(h.u1, h.y0, o), P(h.u1, h.y1, o), P(h.u1, h.y1, 0)], minus(f.t), f.n, DOWN, edge);
    s.sheet([P(h.u0, h.y0, 0), P(h.u1, h.y0, 0), P(h.u1, h.y0, o), P(h.u0, h.y0, o)], UP, f.t, f.n, { ...edge, tint: shade(edge.tint, 1.4) });
    s.sheet([P(h.u0, h.y1, 0), P(h.u1, h.y1, 0), P(h.u1, h.y1, o), P(h.u0, h.y1, o)], DOWN, f.t, f.n, { ...edge, tint: shade(edge.tint, 0.5) });
    const w = (h.u1 - h.u0) / h.pics.length;
    h.pics.forEach((name, k) => {
      const [a, b] = [h.u0 + k * w, h.u0 + (k + 1) * w];
      // The top of a set-back window lies in the wall's shade.
      const tints = [shade(WHITE, 0.62), shade(WHITE, 0.62), WHITE, WHITE];
      s.picture([P(a, h.y1, o), P(b, h.y1, o), P(b, h.y0, o), P(a, h.y0, o)], f.n, PICTURES[name], { tints: h.glow ? [WHITE, WHITE, WHITE, WHITE] : tints, glow: h.glow ?? 0 }, name.startsWith('win') && (k + f.floors.length) % 2 === 1);
    });
    if (h.sill) this.rim(f, h.u0 - 0.08, h.u1 + 0.08, h.y0 - 0.07, h.y0 + 0.01, 0.1);
  }

  /** A strip of stone standing out of a facade: sills, floor lines, cornices. */
  rim(f: Facade, u0: number, u1: number, y0: number, y1: number, out: number, tint = this.trim, layer = LAYER.concrete): void {
    const s = this.solid;
    const P = (u: number, y: number, o: number) => this.at(f, u, y, o);
    const t = shade(tint, this.foot(y0));
    s.sheet([P(u0, y1, 0), P(u1, y1, 0), P(u1, y1, out), P(u0, y1, out)], UP, f.t, f.n, { layer, tint: shade(t, 1.12) });
    s.sheet([P(u0, y0, out), P(u1, y0, out), P(u1, y1, out), P(u0, y1, out)], f.n, f.t, DOWN, { layer, tint: t });
    s.sheet([P(u0, y0, 0), P(u0, y0, out), P(u0, y1, out), P(u0, y1, 0)], minus(f.t), f.n, DOWN, { layer, tint: shade(t, 0.8) });
    s.sheet([P(u1, y0, 0), P(u1, y0, out), P(u1, y1, out), P(u1, y1, 0)], f.t, f.n, DOWN, { layer, tint: shade(t, 0.8) });
  }

  /** A picture laid on the facade; `y` is its lower edge. */
  mark(f: Facade, name: PictureName, u: number, y: number, o: { w?: number; h?: number; opacity?: number; tint?: Tint; mirror?: boolean } = {}): void {
    const p = PICTURES[name];
    const w = o.w ?? p.w;
    const h = o.h ?? p.h;
    const k = 0.012;
    const P = (a: number, b: number) => this.at(f, a, b, k);
    this.marks.picture([P(u - w / 2, y + h), P(u + w / 2, y + h), P(u + w / 2, y), P(u - w / 2, y)], f.n, p, { tint: o.tint ?? WHITE, extra: o.opacity ?? 1 }, o.mirror);
  }

  /** Which picture a window shows. Whole ones are rare, lit ones rarer. */
  windowPicture(ruined: boolean): { pic: PictureName; glow: number } {
    const roll = this.rng.next();
    if (!ruined && roll > 0.965) return { pic: 'win_6', glow: 0.9 };
    const pics: readonly PictureName[] = ruined ? ['win_4', 'win_4', 'win_8', 'win_3', 'win_5'] : ['win_1', 'win_1', 'win_2', 'win_2', 'win_3', 'win_4', 'win_5', 'win_7', 'win_8'];
    return { pic: this.rng.pick(pics), glow: 0 };
  }

  facade(f: Facade): void {
    const r = this.rng;
    const bare = f.side === 0;
    const isFront = f.side === this.spec.front;
    const { full, groundH } = this.grid;
    const tower = this.spec.style === 'tower';

    // The street level runs along the whole facade: every column has one.
    const street = bare ? [] : isFront ? this.front(f) : this.sideStreet(f);
    this.street[f.side] = street;
    this.wall(f, 0, f.L, 0, groundH, street);
    if (!bare) this.streetDirt(f, street);

    // Upper floors by columns; a column keeps its kind of windows all the way up.
    const bays = f.floors.map((): Bay => {
      if (bare) return 'blank';
      const roll = r.next();
      if (f.side === 2 && this.spec.style === 'apartment' && roll < 0.42) return 'balcony';
      return roll < 0.72 ? (f.seg > 3.5 ? 'two' : 'one') : roll < 0.84 ? 'one' : roll < 0.92 ? 'bath' : 'blank';
    });
    f.floors.forEach((fl, k) => {
      const u0 = k * f.seg;
      const u1 = u0 + f.seg;
      const ruined = fl < full;
      for (let level = 1; level < fl; level++) {
        const y0 = this.top(level);
        const y1 = this.top(level + 1);
        const holes = bare ? [] : tower ? this.offices(f, u0, u1, y0, ruined) : this.windows(f, bays[k]!, u0, u1, y0, ruined);
        this.wall(f, u0, u1, y0, y1, holes);
      }
      if (fl < full) this.brokenTop(f, u0, u1, this.top(fl));
    });
    if (bare) return;

    // Lines of stone at the floors, one for each run of columns that rise past them.
    const maxF = Math.max(...f.floors);
    for (let level = 1; level < maxF; level++) {
      if (tower && level % 3 !== 1) continue;
      const y = this.top(level);
      let start = -1;
      for (let k = 0; k <= f.floors.length; k++) {
        const tall = k < f.floors.length && f.floors[k]! > level;
        if (tall && start < 0) start = k;
        if (!tall && start >= 0) {
          this.rim(f, start * f.seg, k * f.seg, y - 0.11, y + 0.05, level === 1 ? 0.13 : 0.08);
          start = -1;
        }
      }
    }
    if (tower) {
      for (let k = 0; k <= f.floors.length; k++) {
        const fl = Math.max(f.floors[k - 1] ?? 0, f.floors[k] ?? 0);
        const u = Math.min(f.L - 0.16, Math.max(0.16, k * f.seg));
        this.fin(f, u, 0.32, groundH, this.top(fl) + (fl === full ? BUILDING_ART.parapet : -0.3), 0.16);
      }
    }
    this.upperDirt(f, bays);
  }

  /** An upright rib on a tower's facade. */
  fin(f: Facade, u: number, w: number, y0: number, y1: number, out: number): void {
    if (y1 <= y0) return;
    const s = this.solid;
    const P = (a: number, y: number, o: number) => this.at(f, a, y, o);
    const [a, b] = [u - w / 2, u + w / 2];
    const t = this.trim;
    const layer = LAYER.concrete;
    s.sheet([P(a, y0, out), P(b, y0, out), P(b, y1, out), P(a, y1, out)], f.n, f.t, DOWN, { layer, tint: t }, [u * 1.7, 0]);
    s.sheet([P(a, y0, 0), P(a, y0, out), P(a, y1, out), P(a, y1, 0)], minus(f.t), f.n, DOWN, { layer, tint: shade(t, 0.72) });
    s.sheet([P(b, y0, 0), P(b, y0, out), P(b, y1, out), P(b, y1, 0)], f.t, f.n, DOWN, { layer, tint: shade(t, 0.72) });
    s.sheet([P(a, y1, 0), P(b, y1, 0), P(b, y1, out), P(a, y1, out)], UP, f.t, f.n, { layer, tint: t });
  }

  windows(f: Facade, bay: Bay, u0: number, u1: number, floor: number, ruined: boolean): Opening[] {
    const r = this.rng;
    const mid = (u0 + u1) / 2;
    const y0 = floor + BUILDING_ART.sill;
    const one = (u: number): Opening => {
      const { pic, glow } = this.windowPicture(ruined);
      const p = PICTURES[pic];
      const w = Math.min(p.w, u1 - u0 - 0.5);
      if (pic === 'win_8') this.mark(f, r.pick(['soot_1', 'soot_2']), u, y0 + p.h - 0.04, { h: 1.34, w: 1.9, mirror: r.chance(0.5) });
      else if (r.chance(0.3)) this.mark(f, r.pick(['streak_1', 'streak_2', 'streak_3', 'streak_2', 'rust_1']), u, y0 - 1.32, { h: 1.25, opacity: r.range(0.55, 1), mirror: r.chance(0.5) });
      return { u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + p.h, pics: [pic], glow, sill: true };
    };
    if (bay === 'blank') return [];
    if (bay === 'bath') {
      const p = PICTURES.bath_1;
      return [-0.8, 0.8].map((d) => ({ u0: mid + d - p.w / 2, u1: mid + d + p.w / 2, y0: floor + 1.6, y1: floor + 1.6 + p.h, pics: [r.pick(['bath_1', 'bath_2'] as const)], sill: true }));
    }
    if (bay === 'two') return [one(mid - 0.9), one(mid + 0.9)];
    if (bay === 'one') {
      if (floor > BUILDING_ART.clearance && r.chance(0.3) && this.may('coolers')) {
        const [x, , z] = this.at(f, mid + 1.15, 0, 0);
        this.put('ac_split', { x, y: floor + 1.05, z, yaw: this.yawOf(f.n), tint: shade(WHITE, r.range(0.85, 1.1)) });
      }
      return [one(mid)];
    }
    const wreck = ruined || r.chance(0.4);
    const p = PICTURES[wreck ? 'balcony_2' : 'balcony_1'];
    const rail = this.may('balconies');
    if (rail) {
      const [x, , z] = this.at(f, mid, 0, 0);
      const broken = r.chance(ruined ? 0.4 : 0.12);
      this.put(broken ? 'balcony_broken' : this.rail, { x, y: floor + 0.02, z, yaw: this.yawOf(f.n), scale: [Math.min(1.25, (u1 - u0 - 0.3) / 2.5), 1, 1], tint: this.rail === 'balcony_rail_2' && !broken ? blend(WHITE, this.wallTint, 0.7) : WHITE });
    }
    return [{ u0: mid - p.w / 2, u1: mid + p.w / 2, y0: floor + 0.03, y1: floor + 0.03 + p.h, pics: [wreck ? 'balcony_2' : 'balcony_1'], sill: !rail }];
  }

  offices(f: Facade, u0: number, u1: number, floor: number, ruined: boolean): Opening[] {
    const r = this.rng;
    const p = PICTURES.office_1;
    const n = Math.max(1, Math.floor((u1 - u0 - 0.5) / p.w));
    const w = Math.min(p.w * 1.12, (u1 - u0 - 0.5) / n) * n;
    const mid = (u0 + u1) / 2;
    const y0 = floor + 0.75;
    const pics: readonly PictureName[] = ruined ? ['office_3', 'office_4', 'office_4'] : ['office_1', 'office_1', 'office_2', 'office_3', 'office_4'];
    if (r.chance(0.12)) this.mark(f, r.pick(['soot_1', 'soot_2']), mid, y0 + p.h - 0.04, { w: 2.6, h: 1.25 });
    else if (r.chance(0.25)) this.mark(f, r.pick(['streak_1', 'streak_2', 'streak_3']), mid + r.range(-0.8, 0.8), floor - 0.45, { h: 1.15, opacity: 0.8 });
    return [{ u0: mid - w / 2, u1: mid + w / 2, y0, y1: y0 + p.h, pics: Array.from({ length: n }, () => r.pick(pics)), recess: 0.13, sill: true }];
  }

  // ── street level ─────────────────────────────────────────────────────────

  /** The facade on the street: shops with signs and awnings, or an entrance between windows. */
  front(f: Facade): Opening[] {
    const r = this.rng;
    const gh = this.grid.groundH;
    const holes: Opening[] = [];
    const y0 = 0.05;
    const door = (u: number): void => {
      const pic = r.pick(['door_1', 'door_2'] as const);
      const p = PICTURES[pic];
      holes.push({ u0: u - p.w / 2, u1: u + p.w / 2, y0, y1: y0 + p.h, pics: [pic], recess: BUILDING_ART.frontRecess });
      const [x, , z] = this.at(f, u, 0, 0);
      this.put('canopy', { x, y: 2.68, z, yaw: this.yawOf(f.n) });
    };
    if (this.hasShops) {
      const n = Math.max(1, Math.round(f.L / 5));
      const uw = f.L / n;
      const lobby = this.spec.style === 'apartment' && n > 1 ? r.int(0, n - 1) : -1;
      const signs = [1, 2, 3, 4, 5, 6].sort(() => r.next() - 0.5);
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) * uw;
        if (k === lobby) {
          door(u);
          continue;
        }
        const pic = r.pick(['shop_1', 'shop_1', 'shop_2', 'shop_2', 'shop_3', 'shop_4'] as const);
        const w = Math.min(PICTURES[pic].w * 1.1, uw - 0.5);
        const h = Math.min(PICTURES[pic].h, gh - 0.7);
        holes.push({ u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + h, pics: [pic], recess: BUILDING_ART.frontRecess });
        const awning = r.chance(0.55);
        const sign = PICTURES[`sign_${signs[k % 6]!}` as PictureName];
        const low = awning ? 3.1 : 2.62;
        if (awning) {
          const [x, , z] = this.at(f, u, 0, 0);
          this.put(`awning_${r.int(1, 3)}`, { x, y: BUILDING_ART.clearance + 0.03, z, yaw: this.yawOf(f.n), scale: [(w + 0.3) / 4.2, 1, 1], cloth: r.chance(0.7) ? this.cloth : r.pick(CLOTHS) });
        }
        if (low + sign.h < gh + 0.05 && r.chance(0.85)) {
          const sw = Math.min(sign.w, w);
          this.rim(f, u - sw / 2 - 0.04, u + sw / 2 + 0.04, low - 0.03, low + sign.h + 0.03, 0.14, [0.6, 0.6, 0.62], LAYER.metal);
          const P = (a: number, b: number) => this.at(f, a, b, 0.146);
          this.solid.picture([P(u - sw / 2, low + sign.h), P(u + sw / 2, low + sign.h), P(u + sw / 2, low), P(u - sw / 2, low)], f.n, sign);
        }
      }
      return holes.sort((a, b) => a.u0 - b.u0);
    }
    const mid = f.L / 2;
    door(mid);
    for (let u = 1.9; u < f.L - 1; u += 2.9) if (Math.abs(u - mid) > 2.2) holes.push(this.streetWindow(u));
    return holes.sort((a, b) => a.u0 - b.u0);
  }

  streetWindow(u: number): Opening {
    const pic = this.rng.pick(['win_5', 'win_5', 'win_4', 'win_7', 'win_3', 'win_8'] as const);
    const p = PICTURES[pic];
    const y0 = BUILDING_ART.streetSill;
    return { u0: u - p.w / 2, u1: u + p.w / 2, y0, y1: y0 + p.h, pics: [pic], sill: true };
  }

  sideStreet(f: Facade): Opening[] {
    const r = this.rng;
    const holes: Opening[] = [];
    f.floors.forEach((_, k) => {
      const u = (k + 0.5) * f.seg;
      const roll = r.next();
      if (roll < 0.5) holes.push(this.streetWindow(u));
      else if (roll < 0.62) {
        const p = PICTURES.service_1;
        holes.push({ u0: u - p.w / 2, u1: u + p.w / 2, y0: 0.05, y1: 0.05 + p.h, pics: ['service_1'] });
      }
    });
    return holes;
  }

  /** What people and weather left on the street-level wall. */
  streetDirt(f: Facade, holes: readonly Opening[]): void {
    const r = this.rng;
    const free = (u: number, w: number, y0 = 0, y1 = 3) => u - w / 2 > 0.1 && u + w / 2 < f.L - 0.1 && !holes.some((h) => h.y0 < y1 && h.y1 > y0 && h.u0 < u + w / 2 + 0.05 && h.u1 > u - w / 2 - 0.05);
    const g = PICTURES.grime;
    for (let u = g.w / 2; u < f.L + g.w / 2; u += g.w) {
      const w = Math.min(g.w, f.L - (u - g.w / 2));
      const mid = u - g.w / 2 + w / 2;
      if (w > 0.8 && free(mid, w - 0.2, 0, 0.8)) this.mark(f, 'grime', mid, 0, { w });
    }
    const words: PictureName[] = ['graffiti_1', 'graffiti_2', 'graffiti_3', 'graffiti_4', 'graffiti_5'];
    const taken: [number, number][] = [];
    const clear = (u: number, w: number) => free(u, w) && !taken.some(([a, b]) => a < u + w / 2 && b > u - w / 2);
    for (let k = 0; k < f.L * 0.9; k++) {
      const u = r.range(0.6, f.L - 0.6);
      const roll = r.next();
      const plaster = this.wallLayer === LAYER.plaster;
      const name: PictureName =
        roll < 0.24 ? r.pick(words) : roll < 0.42 ? r.pick(['ivy_1', 'ivy_2'] as const) : roll < 0.6 && plaster ? r.pick(['fallen_1', 'fallen_2', 'fallen_3'] as const) : roll < 0.74 ? r.pick(['notice_1', 'notice_2', 'notice_3'] as const) : roll < 0.86 ? 'bullets' : r.pick(['wallcrack_1', 'wallcrack_2'] as const);
      const p = PICTURES[name];
      if (!clear(u, p.w)) continue;
      taken.push([u - p.w / 2, u + p.w / 2]);
      const y = name.startsWith('ivy') ? 0 : name.startsWith('wallcrack') ? 0.1 : r.range(0.95, Math.max(1, 2.55 - p.h));
      this.mark(f, name, u, y, { opacity: name.startsWith('graffiti') ? r.range(0.75, 0.95) : 1, mirror: !name.startsWith('graffiti') && !name.startsWith('notice') && r.chance(0.5) });
    }
  }

  upperDirt(f: Facade, bays: readonly Bay[]): void {
    const r = this.rng;
    f.floors.forEach((fl, k) => {
      if (bays[k] !== 'blank' || this.spec.style === 'tower') return;
      for (let level = 1; level < fl; level++) {
        const roll = r.next();
        const u = (k + 0.5) * f.seg + r.range(-0.4, 0.4);
        const y = this.top(level) + 0.35;
        if (roll < 0.3 && this.wallLayer === LAYER.plaster) this.mark(f, r.pick(['fallen_1', 'fallen_2', 'fallen_3']), u, y + r.range(0, 0.8), { mirror: r.chance(0.5) });
        else if (roll < 0.55) this.mark(f, r.pick(['wallcrack_1', 'wallcrack_2']), u, y, { mirror: r.chance(0.5) });
        else if (roll < 0.75) this.mark(f, r.pick(['streak_1', 'streak_2', 'streak_3']), u, y + 0.3);
      }
    });
  }

  // ── what the collapse left ───────────────────────────────────────────────

  /** Broken masonry standing along the outer edge of a column that lost its upper floors. */
  brokenTop(f: Facade, u0: number, u1: number, h: number): void {
    const r = this.rng;
    const n = Math.max(1, Math.round((u1 - u0) / 2));
    const w = (u1 - u0) / n;
    for (let k = 0; k < n; k++) {
      if (r.chance(0.16) || !this.may('tops')) continue;
      const [x, , z] = this.at(f, u0 + (k + 0.5) * w, 0, -0.126);
      const flip = r.chance(0.5) ? -1 : 1;
      this.put(`top_${r.int(1, 4)}`, {
        x,
        y: h - 0.02,
        z,
        yaw: this.yawOf(f.n),
        scale: [(w / 2) * flip, r.range(0.8, 1.25), 1],
        cloth: this.wallLayer === LAYER.plaster ? this.wallTint : WHITE,
        clothLayer: this.wallLayer,
      });
    }
  }

  /** The top of one column: a flat roof behind a parapet, or a floor open to the sky. */
  cellTop(i: number, j: number): void {
    const { cw, cd, full } = this.grid;
    const r = this.rng;
    const fl = this.floorsAt(i, j);
    const h = this.top(fl);
    const xa = this.x0 + i * cw;
    const za = this.z0 + j * cd;
    const [xb, zb] = [xa + cw, za + cd];
    const edges: readonly [number, number, Vec3, Vec3, Vec3][] = [
      [i, j - 1, [xa, 0, za], [xb, 0, za], [0, 0, -1]],
      [i, j + 1, [xb, 0, zb], [xa, 0, zb], [0, 0, 1]],
      [i - 1, j, [xa, 0, zb], [xa, 0, za], [-1, 0, 0]],
      [i + 1, j, [xb, 0, za], [xb, 0, zb], [1, 0, 0]],
    ];
    if (fl < full) {
      const layer = r.pick([LAYER.tiles, LAYER.parquet, LAYER.concrete, LAYER.parquet]);
      this.solid.floor(xa, za, xb, zb, h, { layer, tint: shade(WHITE, r.range(0.7, 0.95)) }, [r.int(0, 9) * 0.3, r.int(0, 9) * 0.3]);
      for (let k = r.int(1, 2); k > 0; k--) {
        this.marks.lay(PICTURES[r.pick(['rubble_scatter', 'dust', 'litter', 'dust'] as const)], r.range(xa + 1, xb - 1), r.range(za + 1, zb - 1), h + 0.012, r.range(0, 6.28), { scale: 1.3 });
      }
      for (let k = r.int(1, 3); k > 0; k--) this.put(`chunk_${r.int(1, 6)}`, { x: r.range(xa + 0.6, xb - 0.6), y: h - 0.02, z: r.range(za + 0.6, zb - 0.6), yaw: r.range(0, 6.28), scale: r.range(0.5, 1.1), tint: shade(WHITE, r.range(0.8, 1)) });
      if (r.chance(0.3)) this.put(`slab_${r.int(1, 3)}`, { x: (xa + xb) / 2, y: h - 0.02, z: (za + zb) / 2, yaw: r.range(0, 6.28), scale: 0.9 });
      if (r.chance(0.3)) this.put(`rebar_${r.int(1, 3)}`, { x: r.range(xa + 0.6, xb - 0.6), y: h, z: r.range(za + 0.6, zb - 0.6), yaw: r.range(0, 6.28) });
      // Its floor ends in the air over lower columns: a torn edge with the steel showing.
      for (const [ni, nj, a, b, out] of edges) {
        const there = this.floorsAt(ni, nj);
        if (there === 0 || there >= fl) continue;
        this.torn(a, b, out, h);
      }
      return;
    }
    const layer = LAYER.roof;
    // Darker along the parapets, where water and dirt stand.
    const dark = (x: number, y: number) => {
      const near = [
        [i + (x ? 1 : -1), j],
        [i, j + (y ? 1 : -1)],
      ].filter(([a, b]) => this.floorsAt(a!, b!) < fl).length;
      return shade(WHITE, 1.05 - 0.2 * near);
    };
    this.solid.sheet([[xa, h, za], [xa, h, zb], [xb, h, zb], [xb, h, za]], UP, EAST, SOUTH, { layer, tints: [dark(0, 0), dark(0, 1), dark(1, 1), dark(1, 0)] }, [this.shift[0], this.shift[0] * 1.7]);
    const P = BUILDING_ART.parapet;
    const T = BUILDING_ART.parapetThick;
    for (const [ni, nj, a, b, out] of edges) {
      const there = this.floorsAt(ni, nj);
      if (there >= fl) continue;
      const t: Vec3 = [Math.sign(b[0] - a[0]), 0, Math.sign(b[2] - a[2])];
      const q = (p: Vec3, y: number, o: number): Vec3 => [p[0] + out[0] * o, y, p[2] + out[2] * o];
      const y1 = h + P;
      const wall = { layer: this.wallLayer, tint: this.wallTint };
      const inside = LAYER.plaster;
      // Outside (dirty from the coping's drip), inside, and a coping stone that overhangs both.
      this.solid.sheet([q(a, h, 0), q(b, h, 0), q(b, y1, 0), q(a, y1, 0)], out, t, DOWN, { ...wall, tints: [wall.tint, wall.tint, shade(wall.tint, 0.8), shade(wall.tint, 0.8)] }, [this.shift[0], this.grid.groundH + this.shift[1] * 3]);
      this.solid.sheet([q(a, h, -T), q(b, h, -T), q(b, y1, -T), q(a, y1, -T)], minus(out), t, DOWN, { layer: inside, tints: [[0.4, 0.4, 0.4], [0.4, 0.4, 0.4], [0.8, 0.8, 0.78], [0.8, 0.8, 0.78]] }, this.shift);
      const [c0, c1] = [y1, y1 + 0.07];
      const stone = { layer: LAYER.concrete, tint: shade(this.trim, 1.08) };
      this.solid.sheet([q(a, c1, 0.05), q(b, c1, 0.05), q(b, c1, -T - 0.04), q(a, c1, -T - 0.04)], UP, t, out, stone, this.shift);
      this.solid.sheet([q(a, c0, 0.05), q(b, c0, 0.05), q(b, c1, 0.05), q(a, c1, 0.05)], out, t, DOWN, { ...stone, tint: shade(this.trim, 0.85) }, this.shift);
      this.solid.sheet([q(a, c0, -T - 0.04), q(b, c0, -T - 0.04), q(b, c1, -T - 0.04), q(a, c1, -T - 0.04)], minus(out), t, DOWN, { ...stone, tint: shade(this.trim, 0.7) }, this.shift);
    }
  }

  /** Torn floor along a → b, standing out towards `out`, its top at `y`. */
  torn(a: Vec3, b: Vec3, out: Vec3, y: number): void {
    const r = this.rng;
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(1, Math.round(L / 2));
    for (let k = 0; k < n; k++) {
      if (r.chance(0.15) || !this.may('edges')) continue;
      const u = (k + 0.5) / n;
      this.put(`edge_${r.int(1, 4)}`, { x: a[0] + (b[0] - a[0]) * u, y: y + 0.005, z: a[2] + (b[2] - a[2]) * u, yaw: this.yawOf(out), scale: [L / n / 2, 1, r.range(0.8, 1.2)] });
    }
  }

  /** The rooms' walls laid bare where a column stands higher than its neighbour. */
  steps(): void {
    const { nx, nz, cw, cd } = this.grid;
    const r = this.rng;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const here = this.floorsAt(i, j);
        const pairs: [number, number, Vec3, Vec3, Vec3][] = [
          [i + 1, j, [this.x0 + (i + 1) * cw, 0, this.z0 + j * cd], [this.x0 + (i + 1) * cw, 0, this.z0 + (j + 1) * cd], [1, 0, 0]],
          [i, j + 1, [this.x0 + i * cw, 0, this.z0 + (j + 1) * cd], [this.x0 + (i + 1) * cw, 0, this.z0 + (j + 1) * cd], [0, 0, 1]],
        ];
        for (const [ni, nj, a, b, dir] of pairs) {
          if (ni >= nx || nj >= nz) continue;
          const there = this.floorsAt(ni, nj);
          if (here === there) continue;
          const [lo, hi, n] = here > there ? [there, here, dir] : [here, there, minus(dir)];
          const t: Vec3 = [Math.sign(b[0] - a[0]), 0, Math.sign(b[2] - a[2])];
          const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
          for (let level = lo; level < hi; level++) {
            const [y0, y1] = [this.top(level), this.top(level + 1)];
            const paper = r.pick(ROOMS);
            const q = (u: number, y: number, o: number): Vec3 => [a[0] + t[0] * u + n[0] * o, y, a[2] + t[2] * u + n[2] * o];
            const s = { layer: LAYER.inner, tints: [shade(paper, 0.62), shade(paper, 0.62), shade(paper, 0.95), shade(paper, 0.95)] };
            const shift = [r.range(0, 4), y0] as const;
            const wall = (u0: number, u1: number, v0: number, v1: number) => this.solid.sheet([q(u0, v0, 0), q(u1, v0, 0), q(u1, v1, 0), q(u0, v1, 0)], n, t, DOWN, s, shift);
            if (r.chance(0.45) && L > 2) {
              // A doorway into the dark of what still stands.
              const u = r.range(0.4, L - 1.4);
              const top = y0 + 2.1;
              wall(0, u, y0, y1);
              wall(u + 0.95, L, y0, y1);
              wall(u, u + 0.95, top, y1);
              this.solid.sheet([q(u, y0, -0.25), q(u + 0.95, y0, -0.25), q(u + 0.95, top, -0.25), q(u, top, -0.25)], n, t, DOWN, { layer: LAYER.inner, tint: [0.035, 0.035, 0.04] });
              for (const [v, m] of [[u, t], [u + 0.95, minus(t)]] as const) this.solid.sheet([q(v, y0, 0), q(v, y0, -0.25), q(v, top, -0.25), q(v, top, 0)], m, n, DOWN, { layer: LAYER.parquet, tint: [0.6, 0.6, 0.6] });
            } else wall(0, L, y0, y1);
            // The end of the floor above, sawtooth edge and steel.
            this.solid.sheet([q(0, y1 - 0.22, 0.03), q(L, y1 - 0.22, 0.03), q(L, y1, 0.03), q(0, y1, 0.03)], n, t, DOWN, { layer: LAYER.concrete, tint: [0.7, 0.68, 0.66] }, shift);
            if (level + 1 < hi || r.chance(0.5)) this.torn(q(0, 0, 0), q(L, 0, 0), n, y1);
          }
        }
      }
    }
  }

  // ── roofs ────────────────────────────────────────────────────────────────

  /** Machines, tanks, aerials and what people left on the roofs that still stand. */
  roofLife(): void {
    const { nx, nz, cw, cd, full } = this.grid;
    const r = this.rng;
    const free: [number, number][] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (this.floorsAt(i, j) === full) free.push([i, j]);
    for (let k = free.length - 1; k > 0; k--) {
      const q = r.int(0, k);
      [free[k], free[q]] = [free[q]!, free[k]!];
    }
    const h = this.top(full);
    const style = this.spec.style;
    const small = Math.min(cw, cd) < 3.4;
    const list: string[] = [];
    if (style !== 'shop' && !small) list.push('stairhouse');
    if (style === 'apartment') list.push('solar_heater', 'solar_heater', 'chimney', 'water_tank', 'dish', 'solar_heater', 'antenna', 'roof_junk', 'vent_pipe', 'solar_heater');
    else if (style === 'shop') list.push('ac_roof', 'skylight', 'vent_mushroom', 'chimney', 'dish', 'roof_junk');
    else list.push('ac_roof', 'duct', 'ac_roof', 'water_tank', 'vent_mushroom', 'antenna', 'skylight', 'ac_roof', 'duct');
    // About two cells in three hold something.
    const n = Math.min(list.length, Math.ceil(free.length * 0.62));
    for (let k = 0; k < n; k++) {
      const [i, j] = free[k]!;
      const name = list[k]!;
      const mx = this.x0 + (i + 0.5) * cw;
      const mz = this.z0 + (j + 0.5) * cd;
      const still = name === 'solar_heater' || name === 'stairhouse';
      const wander = name === 'stairhouse' ? 0.1 : 0.5;
      this.put(name, {
        x: mx + r.range(-wander, wander),
        y: h,
        z: mz + r.range(-wander, wander),
        yaw: still ? r.range(-0.06, 0.06) : r.range(0, 6.28),
        tint: shade(WHITE, r.range(0.85, 1.08)),
        cloth: this.wallTint,
      });
    }
    for (const [i, j] of free) {
      if (!r.chance(0.55)) continue;
      const pic = r.pick(['dust', 'leaves', 'oil_1', 'crack_1', 'crack_3', 'dust', 'litter', 'seal_1'] as const);
      this.marks.lay(PICTURES[pic], this.x0 + (i + r.range(0.3, 0.7)) * cw, this.z0 + (j + r.range(0.3, 0.7)) * cd, h + 0.012, r.range(0, 6.28), { scale: r.range(0.8, 1.1), extra: r.range(0.6, 1) }, r.chance(0.5));
    }
  }

  // ── indoors ──────────────────────────────────────────────────────────────

  /** The ground floor as the occlusion cut shows it from above: walls in section, rooms, what is left in them. */
  indoors(): void {
    const { w, d } = this.spec;
    const [hw, hd] = [w / 2, d / 2];
    const T = BUILDING_ART.wall;
    const H = BUILDING_ART.roomH;
    const s = this.solid;
    // The walls' tops at the height of the cut; where it goes through an opening, only behind what is set back in it.
    for (const side of [0, 1, 2, 3] as const) {
      const f = this.facadeOf(side);
      // The corners belong to the long pair.
      const end = side % 2 === 0 ? 0 : T;
      const top = (u0: number, u1: number, back: number): void => {
        const [a, b] = [this.at(f, Math.max(u0, end), H, -back), this.at(f, Math.min(u1, f.L - end), H, -T)];
        s.floor(Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]), H, SECTION);
      };
      let u = 0;
      for (const o of this.street[side] ?? []) {
        if (o.y0 >= H || o.y1 <= H) continue;
        top(u, o.u0, 0);
        top(o.u0, o.u1, o.recess ?? BUILDING_ART.recess);
        u = o.u1;
      }
      top(u, f.L, 0);
    }
    // Above it the inside of the shell, floor by floor, seen for the moment it takes to open.
    const inside = { layer: LAYER.inner, tint: shade(this.rng.pick(ROOMS), 0.6), indoors: 1 };
    for (const side of [0, 1, 2, 3] as const) {
      const f = this.facadeOf(side);
      f.floors.forEach((fl, k) => {
        for (let level = 0; level < fl; level++) {
          const [y0, y1] = [level === 0 ? H : this.top(level), this.top(level + 1) - 0.02];
          const [u0, u1] = [k * f.seg, (k + 1) * f.seg];
          s.sheet([this.at(f, u0, y0, -0.02), this.at(f, u1, y0, -0.02), this.at(f, u1, y1, -0.02), this.at(f, u0, y1, -0.02)], minus(f.n), f.t, DOWN, inside);
        }
      });
    }
    s.part = this.marks.part = 'room';
    this.room(-hw + T, -hd + T, hw - T, hd - T, 0, H);
    s.part = this.marks.part = 'shell';
  }

  /** A floor that darkens along its walls, where the light of the open roof does not reach. */
  roomFloor(x0: number, z0: number, x1: number, z1: number, y: number, layer: number, light: number, shift: readonly [number, number]): void {
    const rim = Math.min(0.7, (x1 - x0) * 0.3, (z1 - z0) * 0.3);
    const out: Vec3[] = [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]];
    const mid: Vec3[] = [[x0 + rim, y, z0 + rim], [x0 + rim, y, z1 - rim], [x1 - rim, y, z1 - rim], [x1 - rim, y, z0 + rim]];
    const [lit, dark] = [shade(WHITE, light), shade(WHITE, light * 0.34)];
    this.solid.sheet(mid as [Vec3, Vec3, Vec3, Vec3], UP, EAST, SOUTH, { layer, tint: lit, indoors: 1 }, shift);
    for (let k = 0; k < 4; k++) {
      const m = (k + 1) % 4;
      this.solid.sheet([out[k]!, out[m]!, mid[m]!, mid[k]!], UP, EAST, SOUTH, { layer, tints: [dark, dark, lit, lit], indoors: 1 }, shift);
    }
  }

  /** Splits a space by a wall with a doorway until it is a room, then furnishes it. */
  room(x0: number, z0: number, x1: number, z1: number, depth: number, H: number): void {
    const r = this.rng;
    const w = x1 - x0;
    const d = z1 - z0;
    const s = this.solid;
    const dim = 0.72;
    const y = BUILDING_ART.roomY;
    const big = this.spec.style === 'apartment' ? 26 : this.spec.style === 'shop' ? 46 : 60;
    if (w * d > big && Math.max(w, d) > 5 && depth < 6) {
      const T = 0.14;
      const across = w > d;
      const at = (across ? x0 : z0) + (across ? w : d) * r.range(0.36, 0.64);
      const [from, to] = across ? [z0, z1] : [x0, x1];
      const gap = r.range(from + 0.4, to - 1.5);
      const wall = { layer: LAYER.inner, tint: shade(r.pick(ROOMS), dim), indoors: 1 };
      // The doorway's threshold.
      const sill = { layer: LAYER.concrete, tint: shade(WHITE, dim * 0.8), indoors: 1 };
      if (across) s.floor(at - T / 2, gap, at + T / 2, gap + 1.05, y, sill);
      else s.floor(gap, at - T / 2, gap + 1.05, at + T / 2, y, sill);
      for (const [a, b] of [
        [from, gap],
        [gap + 1.05, to],
      ] as const) {
        if (b - a < 0.05) continue;
        const [px0, pz0, px1, pz1] = across ? [at - T / 2, a, at + T / 2, b] : [a, at - T / 2, b, at + T / 2];
        s.box(px0, y - 0.02, pz0, px1, H, pz1, wall, '+y-y');
        s.floor(px0, pz0, px1, pz1, H, SECTION);
      }
      if (across) {
        this.room(x0, z0, at - T / 2, z1, depth + 1, H);
        this.room(at + T / 2, z0, x1, z1, depth + 1, H);
      } else {
        this.room(x0, z0, x1, at - T / 2, depth + 1, H);
        this.room(x0, at + T / 2, x1, z1, depth + 1, H);
      }
      return;
    }
    const finish = this.spec.style === 'tower' ? [LAYER.tiles, LAYER.concrete] : [LAYER.parquet, LAYER.parquet, LAYER.tiles, LAYER.concrete];
    this.roomFloor(x0, z0, x1, z1, y, r.pick(finish), dim * r.range(0.9, 1.15), [r.int(0, 9) * 0.3, r.int(0, 9) * 0.3]);
    // Inner faces of the walls (the partitions' own sides already stand; these close the room against the shell).
    const paper = shade(r.pick(ROOMS), dim);
    const foot = shade(paper, 0.55);
    const e = this.spec;
    const T = BUILDING_ART.wall;
    const skin = { layer: LAYER.inner, tints: [foot, foot, paper, paper], indoors: 1 };
    const outer = (v: number, lim: number) => Math.abs(Math.abs(v) - (lim / 2 - T)) < 0.01;
    if (outer(z0, e.d)) s.sheet([[x0, y, z0], [x1, y, z0], [x1, H, z0], [x0, H, z0]], [0, 0, 1], EAST, DOWN, skin);
    if (outer(z1, e.d)) s.sheet([[x0, y, z1], [x1, y, z1], [x1, H, z1], [x0, H, z1]], [0, 0, -1], EAST, DOWN, skin);
    if (outer(x0, e.w)) s.sheet([[x0, y, z0], [x0, y, z1], [x0, H, z1], [x0, H, z0]], [1, 0, 0], SOUTH, DOWN, skin);
    if (outer(x1, e.w)) s.sheet([[x1, y, z0], [x1, y, z1], [x1, H, z1], [x1, H, z0]], [-1, 0, 0], SOUTH, DOWN, skin);

    const things =
      e.style === 'shop' ? ['shelf', 'shelf_fallen', 'counter', 'shelf', 'box_pile', 'cabinet'] : e.style === 'tower' ? ['desk', 'chair_fallen', 'cabinet', 'desk', 'box_pile', 'table'] : ['bed', 'sofa', 'table', 'chair_fallen', 'cabinet', 'desk', 'shelf'];
    const n = Math.min(4, 1 + Math.floor((w * d) / 11));
    const taken: [number, number, number][] = [];
    for (let k = 0; k < n; k++) {
      const name = r.pick(things);
      const p = pieceOf(this.kit, name);
      // Backs to a wall: north, west or east; the fallen lie where they fell.
      const lying = name.endsWith('fallen');
      const side = r.int(0, 2);
      const yaw = lying ? r.range(0, 6.28) : [0, Math.PI / 2, -Math.PI / 2][side]!;
      const half = Math.max(-p.min[0], p.max[0], p.max[2], -p.min[2]) + 0.05;
      if (w < 2 * half || d < 2 * half) continue;
      const back = -p.min[2] + 0.04;
      const x = !lying && side === 1 ? x0 + back : !lying && side === 2 ? x1 - back : r.range(x0 + half, x1 - half);
      const z = !lying && side === 0 ? z0 + back : r.range(z0 + half, z1 - half);
      // Nothing stands in something else.
      if (taken.some(([tx, tz, th]) => Math.max(Math.abs(tx - x), Math.abs(tz - z)) < th + half)) continue;
      if (!this.may('furniture')) break;
      taken.push([x, z, half]);
      this.put(name, { x, y, z, yaw, tint: shade(WHITE, dim * 1.15), indoors: 1 });
    }
    if (w > 2.4 && d > 2.4) {
      const cx = () => r.range(x0 + 1.1, x1 - 1.1);
      const cz = () => r.range(z0 + 1.1, z1 - 1.1);
      for (let k = r.int(1, 3); k > 0; k--) this.marks.lay(PICTURES[r.pick(['dust', 'litter', 'leaves', 'rubble_scatter', 'litter'] as const)], cx(), cz(), y + 0.012, r.range(0, 6.28), { tint: shade(WHITE, dim * 1.1), indoors: 1 }, r.chance(0.5));
      if (e.ruin > 0.45 && r.chance(0.3)) this.put(`chunk_${r.int(1, 6)}`, { x: cx(), y, z: cz(), yaw: r.range(0, 6.28), tint: shade(WHITE, dim * 1.1), indoors: 1 });
    }
  }
}

/** Adds a building to the two meshes, about their current origin. */
export function raiseBuilding(spec: BuildingSpec, kit: Kit, solid: MeshBuilder, marks: MeshBuilder): void {
  new BuildingBuilder(spec, kit, solid, marks).build();
}

/** One building on its own. */
export function buildBuilding(spec: BuildingSpec, kit: Kit): { solid: BufferGeometry; marks: BufferGeometry } {
  const solid = new MeshBuilder(true);
  const marks = new MeshBuilder(true);
  solid.slot = marks.slot = 1;
  raiseBuilding(spec, kit, solid, marks);
  return { solid: solid.build(), marks: marks.build() };
}
