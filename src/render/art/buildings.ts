/**
 * Ruined city buildings from a layout BuildingSpec. The footprint is split
 * into ~4 m columns; ruin knocks floors off the columns around one collapse
 * corner, leaving broken tops, exposed floor slabs and stepped interiors.
 *
 * Geometry is building-local (footprint centred on the origin, ground at
 * y = 0) and split in two: `solid` (walls, trim, roofs) and `glass` (window
 * panes, lit windows), which the chunk renderer draws with a glossier
 * material. Detail goes where the camera looks: the camera faces north, so
 * south facades get everything, east/west facades windows and ledges, and
 * north facades (never seen) bare walls.
 */
import type { BufferGeometry, Color } from 'three';
import { PAL } from '../../config/palette';
import { Rng } from '../../core/rng';
import type { BuildingSpec } from '../../sim/city-layout';
import { chamferBox, hull, limb, linear, merge, place, prism, type Vec3 } from './geo';
import { at } from './models/common';
import { TriBuilder } from './tri-builder';

/** Visual building dimensions (metres). Not gameplay: collision uses the footprint only. */
export const BUILDING_ART = {
  cell: 4,
  floorH: 3.0,
  shopGroundH: 3.8,
  apartmentGroundH: 3.4,
  towerGroundH: 3.6,
  parapet: 0.55,
  bay: 3.0,
  window: { w: 1.15, h: 1.55, sill: 0.85 },
  awningOut: 1.0,
  balconyOut: 0.95,
  /** Nothing below this height may stick out of the footprint (people walk there). */
  clearance: 2.45,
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

// ── helpers ────────────────────────────────────────────────────────────────

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Ground-contact darkening baked into wall colours. */
const groundAO = (c: Color, y: number): Color => c.clone().multiplyScalar(0.55 + 0.45 * smooth(0, 2.8, y));

/** A private copy of a palette colour (linear() returns a shared, cached instance). */
const lin = (hex: number): Color => linear(hex).clone();

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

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

interface Look {
  wall: Color;
  trim: Color;
  roof: Color;
  inner: Color;
  awning: number;
}

function lookFor(spec: BuildingSpec, rng: Rng): Look {
  const walls =
    spec.style === 'tower'
      ? [PAL.concrete, PAL.concreteLight, PAL.concreteDark]
      : spec.style === 'shop'
        ? [PAL.plaster, PAL.brick, PAL.plasterTeal]
        : [PAL.plaster, PAL.plasterTeal, PAL.brick, PAL.concreteLight];
  const wallHex = rng.pick(walls);
  const tone = rng.range(0.88, 1.04);
  const trimHex =
    wallHex === PAL.brick ? PAL.concreteLight : wallHex === PAL.concrete || wallHex === PAL.concreteLight ? PAL.concreteDark : PAL.plasterDark;
  return {
    wall: lin(wallHex).multiplyScalar(tone),
    trim: lin(trimHex),
    roof: lin(PAL.concreteDark).multiplyScalar(0.85),
    inner: lin(PAL.plasterDark).multiplyScalar(0.75),
    awning: rng.pick([PAL.awningRed, PAL.awningTeal, PAL.awningMustard]),
  };
}

// ── builder ────────────────────────────────────────────────────────────────

class BuildingBuilder {
  readonly sb = new TriBuilder();
  readonly gb = new TriBuilder();
  readonly pieces: BufferGeometry[] = [];
  readonly grid: BuildingGrid;
  readonly look: Look;
  readonly rng: Rng;
  readonly x0: number;
  readonly z0: number;
  readonly hasShops: boolean;

  constructor(readonly spec: BuildingSpec) {
    this.grid = buildingHeights(spec);
    this.rng = new Rng(spec.seed ^ 0xb1d);
    this.look = lookFor(spec, this.rng);
    this.x0 = -spec.w / 2;
    this.z0 = -spec.d / 2;
    this.hasShops = spec.style === 'shop' || (spec.style === 'apartment' && this.rng.chance(0.6));
  }

  floorsAt(i: number, j: number): number {
    const { nx, nz } = this.grid;
    if (i < 0 || j < 0 || i >= nx || j >= nz) return 0;
    return this.grid.floors[j * nx + i]!;
  }

  top(f: number): number {
    return floorTop(this.grid, f);
  }

  build(): { solid: BufferGeometry; glass: BufferGeometry } {
    const { nx, nz } = this.grid;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) this.roofCell(i, j);
    for (const side of [0, 1, 2, 3] as const) this.facade(this.facadeOf(side));
    this.steps();
    this.floor();
    const solid = merge([this.sb.build(), ...this.pieces]);
    const glass = this.gb.build();
    return { solid, glass };
  }

  /** Downward floor over the footprint: what shows as the section cap when the shell is cut open. */
  floor(): void {
    const hw = this.spec.w / 2;
    const hd = this.spec.d / 2;
    const y = 0.02;
    this.sb.quad([-hw, y, -hd], [hw, y, -hd], [hw, y, hd], [-hw, y, hd], [0, -1, 0], this.look.wall);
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

  // ── facades ──────────────────────────────────────────────────────────────

  facade(f: Facade): void {
    const P = (u: number, y: number, o = 0): Vec3 => add(add(add(f.origin, f.t, u), f.n, o), [0, y, 0]);
    const detail = f.side === 0 ? 0 : f.side === 2 ? 2 : 1;
    const isFront = f.side === this.spec.front;
    const segFloors = (u: number) => f.floors[Math.max(0, Math.min(f.floors.length - 1, Math.floor(u / f.seg)))]!;

    // Walls per column and floor, with the ground darkening baked in.
    f.floors.forEach((fl, k) => {
      const u0 = k * f.seg;
      const u1 = u0 + f.seg;
      for (let level = 0; level < fl; level++) {
        const y0 = this.top(level);
        const y1 = this.top(level + 1);
        this.sb.quadColors(P(u0, y0), P(u1, y0), P(u1, y1), P(u0, y1), f.n, groundAO(this.look.wall, y0), groundAO(this.look.wall, y0), groundAO(this.look.wall, y1), groundAO(this.look.wall, y1));
      }
      const h = this.top(fl);
      if (fl === this.grid.full) {
        this.sb.quad(P(u0, h), P(u1, h), P(u1, h + BUILDING_ART.parapet), P(u0, h + BUILDING_ART.parapet), f.n, this.look.wall);
      } else {
        this.brokenTop(P, f, u0, u1, h);
      }
    });
    if (detail === 0) return;

    // Corner pilasters.
    if (this.spec.style !== 'tower') {
      for (const [ua, ub, side] of [
        [0, 0.38, -1],
        [f.L - 0.38, f.L, 1],
      ] as [number, number, number][]) {
        const h = this.top(segFloors((ua + ub) / 2));
        this.sb.quad(P(ua, 0, 0.06), P(ub, 0, 0.06), P(ub, h, 0.06), P(ua, h, 0.06), f.n, this.look.trim);
        const ui = side < 0 ? ub : ua;
        const inward: Vec3 = [f.t[0] * -side, 0, f.t[2] * -side];
        this.sb.quad(P(ui, 0, 0), P(ui, 0, 0.06), P(ui, h, 0.06), P(ui, h, 0), inward, this.look.trim);
      }
    }

    // Floor ledges: one strip per run of columns that rise past the line.
    if (this.spec.style !== 'tower') {
      const maxF = Math.max(...f.floors);
      for (let level = 1; level < maxF; level++) {
        const y = this.top(level);
        let runStart = -1;
        for (let k = 0; k <= f.floors.length; k++) {
          const tall = k < f.floors.length && f.floors[k]! > level;
          if (tall && runStart < 0) runStart = k;
          if (!tall && runStart >= 0) {
            this.ledge(P, f.n, runStart * f.seg, k * f.seg, y);
            runStart = -1;
          }
        }
      }
    }

    // Ground floor.
    if (isFront && this.hasShops) this.shopfront(P, f);
    else if (isFront) this.entrance(P, f);

    // Upper floors (and ground-floor windows where there is no shopfront).
    if (this.spec.style === 'tower') this.ribbonWindows(P, f, isFront);
    else this.punchedWindows(P, f, detail, isFront);
  }

  ledge(P: (u: number, y: number, o?: number) => Vec3, n: Vec3, u0: number, u1: number, y: number): void {
    const out = 0.12;
    this.sb.quad(P(u0, y + 0.08, 0), P(u1, y + 0.08, 0), P(u1, y + 0.08, out), P(u0, y + 0.08, out), [0, 1, 0], this.look.trim);
    this.sb.quad(P(u0, y - 0.08, out), P(u1, y - 0.08, out), P(u1, y + 0.08, out), P(u0, y + 0.08, out), n, this.look.trim);
  }

  brokenTop(P: (u: number, y: number, o?: number) => Vec3, f: Facade, u0: number, u1: number, h: number): void {
    const r = this.rng;
    // Jagged shards of wall above the broken line.
    let u = u0;
    while (u < u1 - 0.3) {
      const w = r.range(0.5, 1.4);
      const ue = Math.min(u1, u + w);
      if (r.chance(0.7)) {
        const peak = r.range(0.35, 1.5);
        const um = r.range(u + 0.1, ue - 0.1);
        this.triFacing(P(u, h), P(ue, h), P(um, h + peak), f.n, this.look.wall);
      }
      u = ue;
    }
    if (f.side === 0) return;
    // An exposed slab hanging over the edge, rebar, rubble on the stump.
    if (r.chance(0.6)) {
      const len = (u1 - u0) * r.range(0.4, 0.7);
      const uc = r.range(u0 + len / 2, u1 - len / 2);
      const out = r.range(0.25, 0.55);
      const c = P(uc, h - 0.1, out - 0.45);
      const yaw = Math.atan2(f.t[0], f.t[2]) + Math.PI / 2;
      this.pieces.push(at(chamferBox(len, 0.2, 0.9, 0.02, PAL.concrete), c[0], c[1], c[2], [r.range(-0.1, 0.1), yaw, r.range(-0.06, 0.06)]));
    }
    for (let i = r.int(1, 3); i > 0; i--) {
      const base = P(r.range(u0 + 0.2, u1 - 0.2), h, -0.15);
      const tip = add(base, [r.range(-0.3, 0.3), r.range(0.4, 0.9), r.range(-0.3, 0.3)]);
      this.pieces.push(limb(base, tip, 0.016, 0.014, 4, PAL.rebar));
    }
  }

  triFacing(a: Vec3, b: Vec3, c: Vec3, n: Vec3, color: Color): void {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const [p, q] = nx * n[0] + ny * n[1] + nz * n[2] >= 0 ? [b, c] : [c, b];
    this.sb.tri(a[0], a[1], a[2], p[0], p[1], p[2], q[0], q[1], q[2], color);
  }

  /** One window: frame, pane state, sill, sometimes a rain stain. */
  window(P: (u: number, y: number, o?: number) => Vec3, n: Vec3, uc: number, yb: number, w: number, h: number, lightable: boolean): void {
    const r = this.rng;
    const u0 = uc - w / 2;
    const u1 = uc + w / 2;
    const yt = yb + h;
    this.sb.quad(P(u0 - 0.09, yb - 0.09, 0.006), P(u1 + 0.09, yb - 0.09, 0.006), P(u1 + 0.09, yt + 0.09, 0.006), P(u0 - 0.09, yt + 0.09, 0.006), n, this.look.trim);
    const roll = r.next();
    const pane = (color: number | Color, glow = 0, layer: TriBuilder = this.gb) =>
      layer.quad(P(u0, yb, 0.012), P(u1, yb, 0.012), P(u1, yt, 0.012), P(u0, yt, 0.012), n, color, glow);
    if (lightable && roll < 0.035) pane(PAL.windowLit, 1);
    else if (roll < 0.5) pane(lin(PAL.windowGlass).lerp(lin(PAL.windowDark), r.range(0, 0.35)));
    else if (roll < 0.58) pane(PAL.glassBroken);
    else if (roll < 0.86) pane(PAL.windowDark, 0, this.sb);
    else {
      pane(PAL.windowDark, 0, this.sb);
      for (let k = 0; k < 3; k++) {
        const y = yb + 0.2 + k * (h - 0.4) / 2;
        const tilt = r.range(-0.12, 0.12);
        this.sb.quad(P(u0 - 0.05, y - 0.09 + tilt, 0.02), P(u1 + 0.05, y - 0.09 - tilt, 0.02), P(u1 + 0.05, y + 0.09 - tilt, 0.02), P(u0 - 0.05, y + 0.09 + tilt, 0.02), n, PAL.plank);
      }
    }
    // Sill.
    this.sb.quad(P(u0 - 0.12, yb - 0.03, 0), P(u1 + 0.12, yb - 0.03, 0), P(u1 + 0.12, yb - 0.03, 0.1), P(u0 - 0.12, yb - 0.03, 0.1), [0, 1, 0], this.look.trim);
    this.sb.quad(P(u0 - 0.12, yb - 0.1, 0.1), P(u1 + 0.12, yb - 0.1, 0.1), P(u1 + 0.12, yb - 0.03, 0.1), P(u0 - 0.12, yb - 0.03, 0.1), n, this.look.trim);
    if (r.chance(0.16)) {
      const len = Math.min(r.range(0.6, 1.6), yb - 0.25);
      const sw = w * r.range(0.25, 0.5);
      const su = uc + r.range(-0.2, 0.2);
      this.sb.quad(P(su - sw / 2, yb - 0.1 - len, 0.003), P(su + sw / 2, yb - 0.1 - len, 0.003), P(su + sw / 2, yb - 0.1, 0.003), P(su - sw / 2, yb - 0.1, 0.003), n, this.look.wall.clone().multiplyScalar(0.72));
    }
  }

  punchedWindows(P: (u: number, y: number, o?: number) => Vec3, f: Facade, detail: number, isFront: boolean): void {
    const nb = Math.max(1, Math.floor(f.L / BUILDING_ART.bay));
    const bw = f.L / nb;
    const win = BUILDING_ART.window;
    const w = bw < 1.9 ? bw * 0.55 : win.w;
    const balconies = detail === 2 && this.spec.style === 'apartment';
    for (let b = 0; b < nb; b++) {
      const uc = (b + 0.5) * bw;
      const fl = f.floors[Math.min(f.floors.length - 1, Math.floor(uc / f.seg))]!;
      const ruined = fl < this.grid.full;
      const balconyHere = balconies && this.rng.chance(0.35);
      for (let level = 0; level < fl; level++) {
        if (level === 0 && isFront) continue;
        const yb = this.top(level) + (level === 0 ? 1.0 : win.sill);
        if (yb + win.h > this.top(level + 1) - 0.15) continue;
        this.window(P, f.n, uc, yb, w, win.h, !ruined);
        if (balconyHere && level >= 1) this.balcony(P, f, uc, this.top(level), Math.min(bw - 0.3, 2.3));
      }
    }
  }

  ribbonWindows(P: (u: number, y: number, o?: number) => Vec3, f: Facade, isFront: boolean): void {
    const r = this.rng;
    f.floors.forEach((fl, k) => {
      const u0 = k * f.seg + 0.15;
      const u1 = (k + 1) * f.seg - 0.15;
      const ruined = fl < this.grid.full;
      for (let level = isFront ? 1 : 0; level < fl; level++) {
        const yb = this.top(level) + 0.9;
        const yt = this.top(level + 1) - 0.55;
        // Spandrel band and window band.
        this.sb.quad(P(u0 - 0.15, yb - 0.08, 0.01), P(u1 + 0.15, yb - 0.08, 0.01), P(u1 + 0.15, yb, 0.01), P(u0 - 0.15, yb, 0.01), f.n, this.look.trim);
        const panels = Math.max(1, Math.round((u1 - u0) / 1.3));
        const pw = (u1 - u0) / panels;
        for (let p = 0; p < panels; p++) {
          const a = u0 + p * pw + 0.04;
          const b = u0 + (p + 1) * pw - 0.04;
          const roll = r.next();
          const layer = roll < 0.3 ? this.sb : this.gb;
          const color =
            !ruined && roll > 0.975 ? PAL.windowLit : roll < 0.3 ? PAL.windowDark : roll < 0.4 ? PAL.glassBroken : PAL.windowGlass;
          layer.quad(P(a, yb, 0.012), P(b, yb, 0.012), P(b, yt, 0.012), P(a, yt, 0.012), f.n, color, color === PAL.windowLit ? 1 : 0);
          this.sb.quad(P(b, yb, 0.008), P(b + 0.08, yb, 0.008), P(b + 0.08, yt, 0.008), P(b, yt, 0.008), f.n, PAL.metalDark);
        }
      }
    });
  }

  balcony(P: (u: number, y: number, o?: number) => Vec3, f: Facade, uc: number, y: number, w: number): void {
    const out = BUILDING_ART.balconyOut;
    const n = f.n;
    const u0 = uc - w / 2;
    const u1 = uc + w / 2;
    const sag = this.rng.chance(0.15) ? 0.3 : 0;
    const slab = lin(PAL.concrete);
    this.sb.quad(P(u0, y + 0.15, 0), P(u1, y + 0.15, 0), P(u1, y + 0.15 - sag, out), P(u0, y + 0.15 - sag, out), [0, 1, 0], slab);
    this.sb.quad(P(u0, y - sag, out), P(u1, y - sag, out), P(u1, y + 0.15 - sag, out), P(u0, y + 0.15 - sag, out), n, slab.clone().multiplyScalar(0.85));
    if (sag > 0) return;
    const rail = lin(PAL.metalDark);
    this.sb.quad(P(u0, y + 0.15, out - 0.03), P(u1, y + 0.15, out - 0.03), P(u1, y + 1.0, out - 0.03), P(u0, y + 1.0, out - 0.03), n, rail);
    for (const [u, s] of [
      [u0, -1],
      [u1, 1],
    ] as [number, number][]) {
      const side: Vec3 = [f.t[0] * s, 0, f.t[2] * s];
      this.sb.quad(P(u, y + 0.15, 0), P(u, y + 0.15, out - 0.03), P(u, y + 1.0, out - 0.03), P(u, y + 1.0, 0), side, rail);
    }
  }

  shopfront(P: (u: number, y: number, o?: number) => Vec3, f: Facade): void {
    const r = this.rng;
    const gh = this.grid.groundH;
    const nu = Math.max(1, Math.round(f.L / 5));
    const uw = f.L / nu;
    // The valance hangs 0.2 m below the awning's front edge: keep it above head height.
    const awningLow = BUILDING_ART.clearance + 0.2;
    const awningTop = Math.max(gh - 0.85, awningLow + 0.35);
    for (let k = 0; k < nu; k++) {
      const u0 = k * uw + 0.35;
      const u1 = (k + 1) * uw - 0.35;
      const y0 = 0.12;
      const y1 = awningLow - 0.15;
      const state = r.next();
      // Dark interior behind everything.
      this.sb.quad(P(u0, y0, 0.004), P(u1, y0, 0.004), P(u1, y1, 0.004), P(u0, y1, 0.004), f.n, PAL.windowDark);
      if (state < 0.4) {
        this.shutter(P, f.n, u0, u1, y0, y1);
      } else if (state < 0.65) {
        const mid = r.range(y0 + 0.8, y1 - 0.4);
        this.shutter(P, f.n, u0, u1, mid, y1);
        this.gb.quad(P(u0, y0, 0.012), P(u1, y0, 0.012), P(u0 + (u1 - u0) * 0.4, mid, 0.012), P(u0, mid, 0.012), f.n, PAL.glassBroken);
      } else {
        // Smashed shop window: one shard of glass left, a mullion.
        this.gb.quad(P(u0, y0, 0.012), P(u0 + (u1 - u0) * r.range(0.3, 0.6), y0, 0.012), P(u0, y1 - r.range(0.2, 1.2), 0.012), P(u0, y1, 0.012), f.n, PAL.windowGlass);
        const um = (u0 + u1) / 2;
        this.sb.quad(P(um - 0.04, y0, 0.016), P(um + 0.04, y0, 0.016), P(um + 0.04, y1, 0.016), P(um - 0.04, y1, 0.016), f.n, PAL.metalDark);
      }
      // Sign board (blank: no real brands) and a torn awning.
      if (r.chance(0.8)) {
        // Stands proud of the floor ledge it may overlap.
        const sy0 = awningTop + 0.1;
        const sy1 = sy0 + 0.6;
        this.sb.quad(P(u0, sy0, 0.15), P(u1, sy0, 0.15), P(u1, sy1, 0.15), P(u0, sy1, 0.15), f.n, PAL.signBoard);
        this.sb.quad(P(u0, sy1, 0), P(u1, sy1, 0), P(u1, sy1, 0.15), P(u0, sy1, 0.15), [0, 1, 0], PAL.signBoard);
      }
      if (r.chance(0.6)) this.awning(P, f.n, u0, u1, awningTop, awningLow);
    }
    // Piers between the units.
    for (let k = 0; k <= nu; k++) {
      const a = Math.max(0, k * uw - 0.35);
      const b = Math.min(f.L, k * uw + 0.35);
      this.sb.quad(P(a, 0, 0.03), P(b, 0, 0.03), P(b, gh, 0.03), P(a, gh, 0.03), f.n, this.look.trim);
    }
  }

  shutter(P: (u: number, y: number, o?: number) => Vec3, n: Vec3, u0: number, u1: number, y0: number, y1: number): void {
    this.sb.quad(P(u0, y0, 0.02), P(u1, y0, 0.02), P(u1, y1, 0.02), P(u0, y1, 0.02), n, PAL.shutter);
    for (let y = y0 + 0.22; y < y1 - 0.05; y += 0.26) {
      this.sb.quad(P(u0, y, 0.024), P(u1, y, 0.024), P(u1, y + 0.035, 0.024), P(u0, y + 0.035, 0.024), n, PAL.shutterDark);
    }
    this.sb.quad(P(u0, y0, 0.028), P(u1, y0, 0.028), P(u1, y0 + 0.08, 0.028), P(u0, y0 + 0.08, 0.028), n, PAL.metalDark);
  }

  awning(P: (u: number, y: number, o?: number) => Vec3, n: Vec3, u0: number, u1: number, yTop: number, yLow: number): void {
    const r = this.rng;
    const cols = Math.max(2, Math.round((u1 - u0) / 0.7));
    const cw = (u1 - u0) / cols;
    const base = lin(this.look.awning);
    for (let c = 0; c < cols; c++) {
      if (r.chance(0.18)) continue;
      const a = u0 + c * cw;
      const b = a + cw;
      const reach = BUILDING_ART.awningOut * (r.chance(0.3) ? r.range(0.35, 0.8) : 1);
      const yEnd = yTop - (yTop - yLow) * (reach / BUILDING_ART.awningOut);
      const tone = base.clone().multiplyScalar(c % 2 === 0 ? 1 : 0.82);
      const up: Vec3 = [n[0] * 0.45, 1, n[2] * 0.45];
      this.sb.quad(P(a, yTop, 0), P(b, yTop, 0), P(b, yEnd, reach), P(a, yEnd, reach), up, tone);
      if (reach >= BUILDING_ART.awningOut * 0.99) {
        this.sb.quad(P(a, yEnd - 0.2, reach), P(b, yEnd - 0.2, reach), P(b, yEnd, reach), P(a, yEnd, reach), n, tone.clone().multiplyScalar(0.8));
      }
    }
  }

  entrance(P: (u: number, y: number, o?: number) => Vec3, f: Facade): void {
    const uc = f.L / 2;
    const gh = this.grid.groundH;
    this.sb.quad(P(uc - 0.95, 0, 0.006), P(uc + 0.95, 0, 0.006), P(uc + 0.95, 2.6, 0.006), P(uc - 0.95, 2.6, 0.006), f.n, this.look.trim);
    this.sb.quad(P(uc - 0.75, 0.02, 0.012), P(uc + 0.75, 0.02, 0.012), P(uc + 0.75, 2.4, 0.012), P(uc - 0.75, 2.4, 0.012), f.n, PAL.windowDark);
    // Canopy above the door.
    const y = Math.min(gh - 0.3, 2.9);
    this.sb.quad(P(uc - 1.2, y, 0), P(uc + 1.2, y, 0), P(uc + 1.2, y, 0.8), P(uc - 1.2, y, 0.8), [0, 1, 0], PAL.concrete);
    this.sb.quad(P(uc - 1.2, y - 0.15, 0.8), P(uc + 1.2, y - 0.15, 0.8), P(uc + 1.2, y, 0.8), P(uc - 1.2, y, 0.8), f.n, PAL.concreteDark);
    // Ground-floor windows either side.
    const nb = Math.max(1, Math.floor(f.L / BUILDING_ART.bay));
    const bw = f.L / nb;
    for (let b = 0; b < nb; b++) {
      const u = (b + 0.5) * bw;
      if (Math.abs(u - uc) < 1.6) continue;
      this.window(P, f.n, u, 1.0, Math.min(BUILDING_ART.window.w, bw * 0.55), Math.min(BUILDING_ART.window.h, gh - 1.5), false);
    }
  }

  // ── roofs and interiors ─────────────────────────────────────────────────

  roofCell(i: number, j: number): void {
    const { cw, cd } = this.grid;
    const fl = this.floorsAt(i, j);
    const h = this.top(fl);
    const xa = this.x0 + i * cw;
    const za = this.z0 + j * cd;
    const xb = xa + cw;
    const zb = za + cd;
    const intact = fl === this.grid.full;
    const roof = intact ? this.look.roof : lin(PAL.concrete).multiplyScalar(0.8);
    this.sb.rect(xa, za, xb, zb, h, roof);
    const r = this.rng;
    if (!intact) {
      for (let k = r.int(1, 3); k > 0; k--) {
        const x = r.range(xa + 0.4, xb - 0.4);
        const z = r.range(za + 0.4, zb - 0.4);
        const s = r.range(0.2, 0.45);
        this.pieces.push(place(hull(rockPoints(r, s), r.chance(0.5) ? PAL.rubble : PAL.concreteLight), { pos: [x, h, z] }));
      }
      return;
    }
    // Parapet caps and inner faces on edges that drop away.
    const P = BUILDING_ART.parapet;
    const t = 0.22;
    const edges: [number, number, Vec3, Vec3, Vec3][] = [
      [i, j - 1, [xa, 0, za], [xb, 0, za], [0, 0, 1]],
      [i, j + 1, [xb, 0, zb], [xa, 0, zb], [0, 0, -1]],
      [i - 1, j, [xa, 0, zb], [xa, 0, za], [1, 0, 0]],
      [i + 1, j, [xb, 0, za], [xb, 0, zb], [-1, 0, 0]],
    ];
    for (const [ni, nj, a, b, inward] of edges) {
      if (this.floorsAt(ni, nj) >= fl) continue;
      const a2 = add(a, inward, t);
      const b2 = add(b, inward, t);
      const y1 = h + P;
      this.sb.quad([a[0], y1, a[2]], [b[0], y1, b[2]], [b2[0], y1, b2[2]], [a2[0], y1, a2[2]], [0, 1, 0], this.look.trim);
      this.sb.quad([a2[0], h, a2[2]], [b2[0], h, b2[2]], [b2[0], y1, b2[2]], [a2[0], y1, a2[2]], inward, this.look.wall.clone().multiplyScalar(0.8));
      // An outer face for parapets over an interior step (exterior ones continue the facade).
      if (this.floorsAt(ni, nj) > 0) {
        const out: Vec3 = [-inward[0], 0, -inward[2]];
        this.sb.quad([a[0], h, a[2]], [b[0], h, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]], out, this.look.wall);
      }
    }
    // Roof clutter.
    if (r.chance(0.3)) {
      const x = r.range(xa + 0.9, xb - 0.9);
      const z = r.range(za + 0.9, zb - 0.9);
      this.pieces.push(at(chamferBox(1.1, 0.7, 0.8, 0.04, PAL.metal), x, h + 0.35, z, [0, r.range(0, 1.5), 0]));
    } else if (r.chance(0.25)) {
      this.pieces.push(at(prism(6, 0.12, 0.12, 0.9, PAL.metalDark), r.range(xa + 0.5, xb - 0.5), h + 0.45, r.range(za + 0.5, zb - 0.5)));
    }
    if (this.spec.style === 'tower' && i === 0 && j === 0 && r.chance(0.7)) {
      const cx = xa + cw / 2;
      const cz = za + cd / 2;
      this.pieces.push(at(prism(10, 0.9, 0.9, 1.7, PAL.rust), cx, h + 1.25 + 0.85, cz));
      this.pieces.push(at(prism(10, 0.05, 0.95, 0.35, PAL.rustDark), cx, h + 1.25 + 1.88, cz));
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as [number, number][]) {
        this.pieces.push(limb([cx + sx * 0.6, h, cz + sz * 0.6], [cx + sx * 0.6, h + 1.25, cz + sz * 0.6], 0.05, 0.05, 4, PAL.metalDark));
      }
    }
  }

  /** Walls inside the footprint where a column rises above its neighbour: exposed floors. */
  steps(): void {
    const { nx, nz, cw, cd } = this.grid;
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
          const [lo, hi, n] = here > there ? [there, here, dir] : [here, there, [-dir[0], 0, -dir[2]] as Vec3];
          for (let level = lo; level < hi; level++) {
            const y0 = this.top(level);
            const y1 = this.top(level + 1);
            this.sb.quad([a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]], n, this.look.inner);
            const s0 = add(a, n, 0.03);
            const s1 = add(b, n, 0.03);
            this.sb.quad([s0[0], y1 - 0.24, s0[2]], [s1[0], y1 - 0.24, s1[2]], [s1[0], y1, s1[2]], [s0[0], y1, s0[2]], n, PAL.concrete);
          }
        }
      }
    }
  }
}

function rockPoints(r: Rng, s: number): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < 8; i++) pts.push([r.range(-s, s), r.range(0, s * 0.7), r.range(-s, s)]);
  return pts;
}

export function buildBuilding(spec: BuildingSpec): { solid: BufferGeometry; glass: BufferGeometry } {
  return new BuildingBuilder(spec).build();
}
