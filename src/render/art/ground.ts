/**
 * The ground of one city chunk, in chunk-local space ([0, 40] on X and Z):
 * mottled asphalt with faded lane dashes, raised sidewalks with curbs and
 * slab joints, and a block surface by kind (paving, grass and paths, dirt).
 * One metre grid with colours per vertex, so mottling and the darkening at
 * the foot of buildings and cars blend smoothly instead of reading as tiles.
 * Paving is laid in 2 m slabs, each with its own tone (some stained,
 * cracked or, on plazas, knocked out); the asphalt carries repair patches,
 * oil stains and a concrete gutter; unpaved lots get low relief: debris
 * chips, brick ends and weed tufts, and on rubble lots the pad of a
 * demolished house. Marks sit a few millimetres above what they mark.
 */
import type { BufferGeometry, Color } from 'three';
import { PAL } from '../../config/palette';
import { hash2, Rng } from '../../core/rng';
import { ASPHALT, CHUNK_SIZE, Cell, type ChunkLayout, localIndex } from '../../sim/city-layout';
import { linear, type Pt2, type Vec3 } from './geo';
import { TriBuilder } from './tri-builder';

/** Height of sidewalks and block surfaces above the asphalt (m). */
export const SIDEWALK_Y = 0.05;

const S = CHUNK_SIZE;
const lin = (hex: number): Color => linear(hex).clone();

function localOf(v: number): number {
  return v - Math.floor(v / S) * S;
}

function isRoad(lx: number, lz: number): boolean {
  return lx < ASPHALT || lx >= S - ASPHALT || lz < ASPHALT || lz >= S - ASPHALT;
}

/** Visual ground height at a world position: 0 on asphalt, SIDEWALK_Y inside the curbs. */
export function groundHeightAt(x: number, z: number): number {
  return isRoad(localOf(x), localOf(z)) ? 0 : SIDEWALK_Y;
}

/** Smooth value noise in [0, 1] on a lattice of `cell` metres (world space, so chunks join). */
function noise(x: number, z: number, cell: number, salt: number): number {
  const gx = Math.floor(x / cell);
  const gz = Math.floor(z / cell);
  const fx = x / cell - gx;
  const fz = z / cell - gz;
  const h = (i: number, j: number) => hash2(gx + i, gz + j, salt) / 4294967296;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = h(0, 0) + (h(1, 0) - h(0, 0)) * sx;
  const b = h(0, 1) + (h(1, 1) - h(0, 1)) * sx;
  return a + (b - a) * sz;
}

const SIDEWALK_IN = ASPHALT + 2;

/** Paving slab size (m); joints fall on even metres in every chunk. */
const SLAB = 2;

/** How worn the ground looks: amounts and sizes of the marks (art, not balance). */
export const WEAR = {
  slabTone: 0.18,
  stainChance: 0.09,
  crackChance: 0.12,
  /** Plaza slabs knocked out, showing the dirt bed. */
  brokenChance: 0.035,
  gutterWidth: 0.32,
  patches: [3, 6],
  roadStains: [3, 6],
  /** Chance of an oil stain in a parking bay. */
  bayStain: 0.55,
  scorches: [4, 7],
  foundationChance: 0.6,
  chips: 240,
  /** Share of chips heaped around rubble piles and ruined walls. */
  chipsNearRuins: 0.8,
  /** Share of debris that is broken brick rather than concrete chips. */
  brickShare: 0.12,
  rubbleTufts: 34,
  parkTufts: 60,
} as const;

/** Heights of the marks above their surface (m), each layer its own so none z-fight. */
const MARK = {
  gutter: 0.0008,
  patch: 0.0025,
  patchStep: 0.0003,
  stain: 0.0045,
  stainStep: 0.0001,
  scorch: 0.0015,
  pad: 0.0025,
  joint: 0.002,
  slabCrack: 0.003,
} as const;

interface Slab {
  /** Brightness factor of the whole slab. */
  tone: number;
  /** How far the slab is stained toward dirt (0 = clean). */
  stain: number;
  broken: boolean;
  crack: boolean;
}

/** Triangle wound so that its face normal points along `outward`. */
function triOut(tb: TriBuilder, a: Vec3, b: Vec3, c: Vec3, outward: Vec3, ca: Color, cb: Color = ca, cc: Color = ca): void {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  if (nx * outward[0] + ny * outward[1] + nz * outward[2] >= 0) tb.tri(...a, ...b, ...c, ca, cb, cc);
  else tb.tri(...a, ...c, ...b, ca, cc, cb);
}

/** Irregular blob outline around (x, z): `n` points, radius r, stretched by sx/sz. */
function blob(rng: Rng, x: number, z: number, r: number, n: number, sx = 1, sz = 1): Pt2[] {
  const p1 = rng.range(0, 6.28);
  const p2 = rng.range(0, 6.28);
  const pts: Pt2[] = [[x, z]];
  for (let i = 0; i <= n; i++) {
    const a = ((i % n) / n) * Math.PI * 2;
    const k = 1 + 0.2 * Math.sin(2 * a + p1) + 0.12 * Math.sin(3 * a + p2);
    pts.push([x + Math.cos(a) * r * k * sx, z + Math.sin(a) * r * k * sz]);
  }
  return pts;
}

type Region = 'road' | 'sidewalk' | 'block';

function regionOf(lx: number, lz: number): Region {
  if (isRoad(lx, lz)) return 'road';
  if (lx < SIDEWALK_IN || lx >= S - SIDEWALK_IN || lz < SIDEWALK_IN || lz >= S - SIDEWALK_IN) return 'sidewalk';
  return 'block';
}

class GroundBuilder {
  readonly tb = new TriBuilder();
  readonly ox: number;
  readonly oz: number;
  readonly fountain: { x: number; z: number } | null;

  constructor(readonly layout: ChunkLayout) {
    this.ox = layout.cx * S;
    this.oz = layout.cz * S;
    const f = layout.props.find((p) => p.type === 'fountain');
    this.fountain = f ? { x: f.x - this.ox, z: f.z - this.oz } : null;
  }

  /** Base colour of a region at a vertex (world-space noise). */
  colorAt(region: Region, lx: number, lz: number): Color {
    const wx = this.ox + lx;
    const wz = this.oz + lz;
    const n1 = noise(wx, wz, 3, 0x51);
    const n2 = noise(wx, wz, 7, 0x77);
    if (region === 'road') {
      const c = lin(PAL.asphalt).lerp(lin(PAL.asphaltDark), n1 * 0.7);
      if (n2 > 0.68) c.lerp(lin(PAL.asphaltPatch), (n2 - 0.68) * 2.2);
      return c;
    }
    if (region === 'sidewalk') return lin(PAL.sidewalk).lerp(lin(PAL.sidewalkDark), n1 * 0.55);
    switch (this.layout.kind) {
      case 'park': {
        const c = lin(PAL.grass).lerp(lin(PAL.grassDry), n2 * 0.8).lerp(lin(PAL.dirt), Math.max(0, n1 - 0.6) * 1.6);
        const path = Math.min(Math.abs(lx - S / 2), Math.abs(lz - S / 2));
        const f = this.fountain ? Math.hypot(lx - this.fountain.x, lz - this.fountain.z) : Infinity;
        if (f < 5.2) return lin(PAL.sidewalk).lerp(lin(PAL.sidewalkDark), n1 * 0.4);
        if (path < 2.2) return lin(PAL.dirt).lerp(lin(PAL.sidewalkDark), 0.35 + n1 * 0.3);
        return c;
      }
      case 'plaza':
        return lin(PAL.sidewalk).lerp(lin(PAL.concrete), 0.25).lerp(lin(PAL.sidewalkDark), n1 * 0.5);
      case 'parking':
        return lin(PAL.asphaltPatch).lerp(lin(PAL.asphaltDark), n1 * 0.6);
      case 'rubble':
        return lin(PAL.dirt).lerp(lin(PAL.rubbleDark), n1 * 0.8).lerp(lin(PAL.grassDry), Math.max(0, n2 - 0.55) * 1.5);
      default:
        return lin(PAL.sidewalkDark).lerp(lin(PAL.dirt), n2 * 0.6);
    }
  }

  /** Contact darkening from the occupancy of the four cells around a grid vertex. */
  shadeAt(ix: number, iz: number): number {
    let tall = 0;
    let low = 0;
    for (const [dx, dz] of [
      [-1, -1],
      [0, -1],
      [-1, 0],
      [0, 0],
    ] as [number, number][]) {
      const x = ix + dx;
      const z = iz + dz;
      if (x < 0 || z < 0 || x >= S || z >= S) continue;
      const c = this.layout.cells[localIndex(x, z)];
      if (c === Cell.Tall) tall++;
      else if (c === Cell.Low) low++;
    }
    return 1 - 0.42 * (tall / 4) - 0.12 * (low / 4);
  }

  underBuilding(cx: number, cz: number): boolean {
    for (const b of this.layout.buildings) {
      const lx = b.x - this.ox;
      const lz = b.z - this.oz;
      if (Math.abs(cx - lx) < b.w / 2 - 0.01 && Math.abs(cz - lz) < b.d / 2 - 0.01) return true;
    }
    return false;
  }

  /** Paving covers sidewalks, plazas and the yards between buildings. */
  paved(region: Region): boolean {
    if (region === 'sidewalk') return true;
    if (region === 'road') return false;
    return this.layout.kind === 'plaza' || this.layout.kind === 'buildings';
  }

  /** The paving slab holding cell (ix, iz), keyed by world slab so chunks join. */
  slab(ix: number, iz: number): Slab {
    const sx = Math.floor((this.ox + ix) / SLAB);
    const sz = Math.floor((this.oz + iz) / SLAB);
    const h = (salt: number) => hash2(sx, sz, salt) / 4294967296;
    const roll = h(0x5a1c);
    const plaza = this.layout.kind === 'plaza' && regionOf(ix + 0.5, iz + 0.5) === 'block';
    return {
      tone: 1 - WEAR.slabTone / 2 + WEAR.slabTone * h(0x5a1b),
      stain: roll < WEAR.stainChance ? 0.25 + 0.3 * h(0x5a1d) : 0,
      broken: plaza && roll >= WEAR.stainChance && roll < WEAR.stainChance + WEAR.brokenChance,
      crack: h(0x5a1e) < WEAR.crackChance,
    };
  }

  /** Bare dirt bed (under knocked-out slabs). */
  dirtAt(lx: number, lz: number): Color {
    return lin(PAL.dirt).lerp(lin(PAL.rubbleDark), noise(this.ox + lx, this.oz + lz, 2, 0x3d) * 0.7);
  }

  /** Whether a building covers any of the slab at (x0, z0). */
  slabUnderBuilding(x0: number, z0: number): boolean {
    const h = SLAB / 2;
    for (const b of this.layout.buildings) {
      const lx = b.x - this.ox;
      const lz = b.z - this.oz;
      if (Math.abs(x0 + h - lx) < b.w / 2 + h && Math.abs(z0 + h - lz) < b.d / 2 + h) return true;
    }
    return false;
  }

  surface(): void {
    const dirt = lin(PAL.dirt);
    const border = lin(PAL.plazaBorder);
    const plaza = this.layout.kind === 'plaza';
    for (let iz = 0; iz < S; iz++) {
      for (let ix = 0; ix < S; ix++) {
        if (this.underBuilding(ix + 0.5, iz + 0.5)) continue;
        const region = regionOf(ix + 0.5, iz + 0.5);
        const y = region === 'road' ? 0 : SIDEWALK_Y;
        const slab = this.paved(region) ? this.slab(ix, iz) : null;
        // The outer ring of plaza slabs is a darker stone frame.
        const framed = plaza && region === 'block' && (ix < SIDEWALK_IN + SLAB || ix >= S - SIDEWALK_IN - SLAB || iz < SIDEWALK_IN + SLAB || iz >= S - SIDEWALK_IN - SLAB);
        const corner = (x: number, z: number) => {
          let c: Color;
          if (slab?.broken) c = this.dirtAt(x, z);
          else {
            c = this.colorAt(region, x, z);
            if (framed) c.lerp(border, 0.7);
            if (slab) {
              c.multiplyScalar(slab.tone);
              if (slab.stain > 0) c.lerp(dirt, slab.stain);
            }
          }
          return c.multiplyScalar(this.shadeAt(x, z));
        };
        this.tb.rectGradient(ix, iz, ix + 1, iz + 1, y, corner(ix, iz), corner(ix, iz + 1), corner(ix + 1, iz + 1), corner(ix + 1, iz));
      }
    }
  }

  /** Cracks across some slabs, and the broken remains of knocked-out plaza slabs. */
  slabDetails(): void {
    const y = SIDEWALK_Y + MARK.slabCrack;
    const n = S / SLAB;
    for (let j = 2; j < n - 2; j++) {
      for (let i = 2; i < n - 2; i++) {
        const x0 = i * SLAB;
        const z0 = j * SLAB;
        const region = regionOf(x0 + 1, z0 + 1);
        if (!this.paved(region) || this.slabUnderBuilding(x0, z0)) continue;
        const slab = this.slab(x0, z0);
        if (!slab.broken && !slab.crack) continue;
        const rng = new Rng(hash2(Math.floor((this.ox + x0) / SLAB), Math.floor((this.oz + z0) / SLAB), 0x5a1f));
        const base = this.colorAt(region, x0 + 1, z0 + 1).multiplyScalar(slab.tone);
        if (slab.broken) {
          // Two or three slab fragments still lying in the bed.
          for (let k = rng.int(2, 3); k > 0; k--) {
            const fx = x0 + rng.range(0.75, 1.25);
            const fz = z0 + rng.range(0.75, 1.25);
            const pts = blob(rng, fx, fz, rng.range(0.2, 0.36), 5, rng.range(0.8, 1.25), rng.range(0.8, 1.25));
            this.tb.poly(pts, y, base.clone().multiplyScalar(rng.range(0.8, 1.0)));
          }
          continue;
        }
        const across = rng.chance(0.5);
        const pts: Pt2[] = [];
        for (let t = 0; t <= 3; t++) {
          const u = 0.1 + (t / 3) * 1.8;
          const v = t === 0 || t === 3 ? rng.range(0.3, 1.7) : rng.range(0.5, 1.5);
          pts.push(across ? [x0 + u, z0 + v] : [x0 + v, z0 + u]);
        }
        this.tb.ribbon(pts, (t) => 0.03 * (1 - Math.abs(t - 0.5)) + 0.008, y, base.clone().multiplyScalar(0.5));
      }
    }
  }

  curbs(): void {
    const a = ASPHALT;
    const b = S - ASPHALT;
    const face = lin(PAL.curb).multiplyScalar(0.7);
    const top = lin(PAL.curb);
    const y = SIDEWALK_Y;
    // Vertical faces toward the road and a lighter curbstone strip on top.
    this.tb.quad([a, 0, a], [a, 0, b], [a, y, b], [a, y, a], [-1, 0, 0], face);
    this.tb.quad([b, 0, a], [b, 0, b], [b, y, b], [b, y, a], [1, 0, 0], face);
    this.tb.quad([a, 0, a], [b, 0, a], [b, y, a], [a, y, a], [0, 0, -1], face);
    this.tb.quad([a, 0, b], [b, 0, b], [b, y, b], [a, y, b], [0, 0, 1], face);
    const k = 0.16;
    const yt = y + 0.002;
    this.tb.rect(a, a, a + k, b, yt, top);
    this.tb.rect(b - k, a, b, b, yt, top);
    this.tb.rect(a + k, a, b - k, a + k, yt, top);
    this.tb.rect(a + k, b - k, b - k, b, yt, top);
    // Slab joints across the sidewalk ring, on the slab grid.
    const joint = lin(PAL.sidewalkDark).multiplyScalar(0.8);
    const yj = y + MARK.joint;
    for (let t = a + SLAB; t < b - 0.5; t += SLAB) {
      this.tb.ribbon([[t, a + k], [t, SIDEWALK_IN]], 0.03, yj, joint);
      this.tb.ribbon([[t, b - k], [t, S - SIDEWALK_IN]], 0.03, yj, joint);
      this.tb.ribbon([[a + k, t], [SIDEWALK_IN, t]], 0.03, yj, joint);
      this.tb.ribbon([[b - k, t], [S - SIDEWALK_IN, t]], 0.03, yj, joint);
    }
  }

  /** Faded centre dashes on the west and north edges (each road line drawn once). */
  laneLines(): void {
    const base = lin(PAL.roadLine);
    const asphalt = lin(PAL.asphalt);
    for (let t = 8; t < S - 8; t += 6) {
      for (const vertical of [true, false]) {
        const wx = this.ox + (vertical ? 0 : t);
        const wz = this.oz + (vertical ? t : 0);
        const wear = noise(wx, wz, 5, 0x1a);
        if (wear > 0.78) continue;
        const c = base.clone().lerp(asphalt, 0.25 + wear * 0.5);
        const len = 3 * (1 - Math.max(0, wear - 0.5));
        if (vertical) this.tb.rect(-0.07, t, 0.07, t + len, 0.008, c);
        else this.tb.rect(t, -0.07, t + len, 0.07, 0.008, c);
      }
    }
  }

  /** Concrete gutter on the asphalt along the curbs, in 2 m pours of varied tone. */
  gutters(): void {
    const a = ASPHALT;
    const b = S - ASPHALT;
    const w = WEAR.gutterWidth;
    const y = MARK.gutter;
    const tone = (t: number, salt: number) =>
      lin(PAL.gutter).lerp(lin(PAL.dirt), noise(this.ox + t, this.oz + salt, 4, 0x6b) * 0.45).multiplyScalar(0.92 + 0.12 * (hash2(Math.floor(this.ox + t), Math.floor(this.oz) + salt, 0x6c) / 4294967296));
    for (let t = a - w; t < b + w - 1e-6; t += SLAB) {
      const t1 = Math.min(t + SLAB, b + w);
      this.tb.rect(a - w, t, a, t1, y, tone(t, 1));
      this.tb.rect(b, t, b + w, t1, y, tone(t, 2));
    }
    for (let t = a; t < b - 1e-6; t += SLAB) {
      const t1 = Math.min(t + SLAB, b);
      this.tb.rect(t, a - w, t1, a, y, tone(t, 3));
      this.tb.rect(t, b, t1, b + w, y, tone(t, 4));
    }
  }

  /**
   * A rectangle in one of the chunk's four road strips: `across` measured from
   * the chunk edge (kept clear of the gutter), `along` the road.
   */
  roadRect(side: number, across0: number, across1: number, along0: number, along1: number, y: number, c: Color): void {
    if (side === 0) this.tb.rect(across0, along0, across1, along1, y, c);
    else if (side === 1) this.tb.rect(along0, across0, along1, across1, y, c);
    else if (side === 2) this.tb.rect(S - across1, along0, S - across0, along1, y, c);
    else this.tb.rect(along0, S - across1, along1, S - across0, y, c);
  }

  /** Repair patches and oil stains on the chunk's asphalt. */
  roadWear(): void {
    const rng = new Rng(hash2(this.layout.cx, this.layout.cz, 0x7a3e));
    const room = ASPHALT - WEAR.gutterWidth - 0.13;
    for (let k = rng.int(WEAR.patches[0], WEAR.patches[1]); k > 0; k--) {
      const side = rng.int(0, 3);
      const wid = rng.range(0.8, 2.2);
      const len = rng.range(1.4, 4.2);
      const across = rng.range(0.15, room - wid);
      const along = rng.range(0.3, S - 0.3 - len);
      const c = lin(PAL.asphaltPatch).lerp(lin(PAL.asphaltDark), rng.range(0, 0.6)).multiplyScalar(rng.range(0.92, 1.05));
      this.roadRect(side, across, across + wid, along, along + len, MARK.patch + k * MARK.patchStep, c);
    }
    for (let k = rng.int(WEAR.roadStains[0], WEAR.roadStains[1]); k > 0; k--) {
      const side = rng.int(0, 3);
      const across = rng.range(0.9, room - 0.9);
      const along = rng.range(1, S - 1);
      const [x, z] = side === 0 ? [across, along] : side === 1 ? [along, across] : side === 2 ? [S - across, along] : [along, S - across];
      const r = rng.range(0.3, 0.7);
      const stretch = rng.range(1.2, 1.7);
      const pts = side % 2 === 0 ? blob(rng, x, z, r, 9, 1, stretch) : blob(rng, x, z, r, 9, stretch, 1);
      this.tb.poly(pts, MARK.stain + k * MARK.stainStep, this.colorAt('road', x, z).lerp(lin(PAL.oil), rng.range(0.45, 0.7)));
    }
  }

  /** Oil dripped in the parking bays, under where engines stood. */
  lotStains(): void {
    const rng = new Rng(hash2(this.layout.cx, this.layout.cz, 0x7a3f));
    let k = 0;
    for (const row of [11.5, 28.5]) {
      for (let x = 8.5; x <= 31.5; x += 2.6) {
        if (!rng.chance(WEAR.bayStain)) continue;
        const z = row + (row < S / 2 ? -1 : 1) * rng.range(0.6, 1.3);
        const pts = blob(rng, x + rng.range(-0.3, 0.3), z, rng.range(0.3, 0.6), 9, 1, rng.range(1.1, 1.5));
        this.tb.poly(pts, SIDEWALK_Y + MARK.stain + (k++ % 8) * MARK.stainStep, this.colorAt('block', x, z).lerp(lin(PAL.oil), rng.range(0.4, 0.65)));
      }
    }
  }

  /** Small irregular three-sided chip of concrete or rubble lying at (x, z). */
  chip(x: number, z: number, size: number, rng: Rng, c: Color): void {
    const y0 = SIDEWALK_Y;
    const rot = rng.range(0, 6.28);
    const base: Vec3[] = [];
    for (let k = 0; k < 3; k++) {
      const a = rot + (k / 3) * Math.PI * 2;
      const r = size * rng.range(0.7, 1.2);
      base.push([x + Math.cos(a) * r, y0, z + Math.sin(a) * r]);
    }
    const apex: Vec3 = [x + rng.range(-0.3, 0.3) * size, y0 + size * rng.range(0.45, 0.8), z + rng.range(-0.3, 0.3) * size];
    for (let k = 0; k < 3; k++) {
      const p = base[k]!;
      const q = base[(k + 1) % 3]!;
      const out: Vec3 = [(p[0] + q[0]) / 2 - x, 0.3 * size, (p[2] + q[2]) / 2 - z];
      triOut(this.tb, p, q, apex, out, c.clone().multiplyScalar(0.75), c.clone().multiplyScalar(0.75), c);
    }
  }

  /** A broken brick end lying flat. */
  brick(x: number, z: number, rng: Rng, c: Color): void {
    const rot = rng.range(0, 6.28);
    const hx = rng.range(0.07, 0.11);
    const hz = 0.05;
    const h = 0.06;
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    const at = (u: number, v: number, y: number): Vec3 => [x + u * cs - v * sn, SIDEWALK_Y + y, z + u * sn + v * cs];
    const top = c.clone();
    const side = c.clone().multiplyScalar(0.72);
    this.tb.quad(at(-hx, -hz, h), at(hx, -hz, h), at(hx, hz, h), at(-hx, hz, h), [0, 1, 0], top);
    const faces: [number, number, number, number][] = [
      [-hx, -hz, hx, -hz],
      [hx, -hz, hx, hz],
      [hx, hz, -hx, hz],
      [-hx, hz, -hx, -hz],
    ];
    for (const [u0, v0, u1, v1] of faces) {
      const mu = (u0 + u1) / 2;
      const mv = (v0 + v1) / 2;
      this.tb.quad(at(u0, v0, 0), at(u1, v1, 0), at(u1, v1, h), at(u0, v0, h), [mu * cs - mv * sn, 0, mu * sn + mv * cs], side);
    }
  }

  /** A weed tuft: a few blades leaning out from (x, z), drawn from both sides. */
  tuft(x: number, z: number, rng: Rng, dry: number): void {
    const blades = rng.int(4, 7);
    const rot = rng.range(0, 6.28);
    const tip = lin(PAL.grass).lerp(lin(PAL.grassDry), dry).multiplyScalar(rng.range(0.95, 1.2));
    const foot = tip.clone().multiplyScalar(0.55);
    for (let k = 0; k < blades; k++) {
      const a = rot + (k / blades) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const w = 0.04;
      const reach = rng.range(0.1, 0.22);
      const h = rng.range(0.2, 0.36);
      const p: Vec3 = [x + dx * 0.02 - dz * w, SIDEWALK_Y, z + dz * 0.02 + dx * w];
      const q: Vec3 = [x + dx * 0.02 + dz * w, SIDEWALK_Y, z + dz * 0.02 - dx * w];
      const t: Vec3 = [x + dx * reach, SIDEWALK_Y + h, z + dz * reach];
      triOut(this.tb, p, q, t, [dx, 0.4, dz], foot, foot, tip);
      triOut(this.tb, p, q, t, [-dx, -0.4, -dz], foot, foot, tip);
    }
  }

  /** Inside the block, clear of the sidewalk ring by `margin`. */
  inBlock(x: number, z: number, margin = 0.3): boolean {
    const lo = SIDEWALK_IN + margin;
    const hi = S - SIDEWALK_IN - margin;
    return x > lo && x < hi && z > lo && z < hi;
  }

  /** Rubble lots: scorched patches, the pad of a demolished house, chips and weeds. */
  rubbleGround(): void {
    const rng = new Rng(hash2(this.layout.cx, this.layout.cz, 0x3b11));
    const lo = SIDEWALK_IN;
    const hi = S - SIDEWALK_IN;
    let layer = 0;
    for (let k = rng.int(WEAR.scorches[0], WEAR.scorches[1]); k > 0; k--) {
      const r = rng.range(1.2, 2.6);
      const m = r * 1.35 + 0.3;
      const x = rng.range(lo + m, hi - m);
      const z = rng.range(lo + m, hi - m);
      const c = lin(PAL.rubbleDark).lerp(lin(PAL.dirt), rng.range(0.2, 0.55)).multiplyScalar(rng.range(0.82, 0.95));
      this.tb.poly(blob(rng, x, z, r, 11, rng.range(0.8, 1.2), rng.range(0.8, 1.2)), SIDEWALK_Y + MARK.scorch + (layer++ % 5) * 0.0001, c);
    }
    if (rng.chance(WEAR.foundationChance)) this.foundation(rng);
    const anchors = this.layout.props.filter((p) => p.type === 'rubblePile' || p.type === 'wallRuin');
    const palette = [PAL.rubble, PAL.rubbleDark, PAL.concrete, PAL.concreteLight, PAL.concreteDark];
    for (let k = 0; k < WEAR.chips; k++) {
      let x: number;
      let z: number;
      const near = anchors.length > 0 && rng.chance(WEAR.chipsNearRuins);
      if (near) {
        const a = anchors[rng.int(0, anchors.length - 1)]!;
        const ax = a.x - this.ox;
        const az = a.z - this.oz;
        if (a.type === 'wallRuin') {
          const along = rng.range(-0.5, 0.5) * a.scale;
          const off = (rng.chance(0.5) ? 1 : -1) * rng.range(0.45, 1.9);
          x = ax + Math.cos(a.rot) * along + Math.sin(a.rot) * off;
          z = az - Math.sin(a.rot) * along + Math.cos(a.rot) * off;
        } else {
          const ang = rng.range(0, 6.28);
          const d = a.scale * 0.45 + rng.range(0.1, 2.2) * rng.range(0.4, 1);
          x = ax + Math.cos(ang) * d;
          z = az + Math.sin(ang) * d;
        }
      } else {
        x = rng.range(lo + 0.4, hi - 0.4);
        z = rng.range(lo + 0.4, hi - 0.4);
      }
      if (!this.inBlock(x, z)) continue;
      if (rng.chance(WEAR.brickShare)) this.brick(x, z, rng, lin(rng.chance(0.5) ? PAL.brick : PAL.brickDark));
      else this.chip(x, z, rng.range(0.05, near ? 0.17 : 0.11), rng, lin(palette[rng.int(0, palette.length - 1)]!).multiplyScalar(rng.range(0.85, 1.1)));
    }
    for (let k = 0; k < WEAR.rubbleTufts; k++) {
      const x = rng.range(lo + 0.5, hi - 0.5);
      const z = rng.range(lo + 0.5, hi - 0.5);
      this.tuft(x, z, rng, rng.range(0.6, 1));
    }
  }

  /** The concrete pad of a demolished house: slabs with gaps, broken edges and wall stubs. */
  foundation(rng: Rng): void {
    const w = SLAB * rng.int(4, 6);
    const d = SLAB * rng.int(3, 5);
    const x0 = rng.range(SIDEWALK_IN + 1, S - SIDEWALK_IN - 1 - w);
    const z0 = rng.range(SIDEWALK_IN + 1, S - SIDEWALK_IN - 1 - d);
    const y = SIDEWALK_Y + MARK.pad;
    const inset = 0.05;
    for (let j = 0; j < d / SLAB; j++) {
      for (let i = 0; i < w / SLAB; i++) {
        if (rng.chance(0.2)) continue;
        let ax = x0 + i * SLAB + inset;
        let az = z0 + j * SLAB + inset;
        let bx = ax + SLAB - 2 * inset;
        let bz = az + SLAB - 2 * inset;
        const edge = i === 0 || j === 0 || i === w / SLAB - 1 || j === d / SLAB - 1;
        if (edge && rng.chance(0.35)) {
          // A broken-off corner of an edge slab.
          if (rng.chance(0.5)) ax += rng.range(0.4, 1.2);
          else bx -= rng.range(0.4, 1.2);
          if (rng.chance(0.5)) az += rng.range(0.3, 0.9);
          else bz -= rng.range(0.3, 0.9);
        }
        const c = lin(PAL.foundation).multiplyScalar(rng.range(0.82, 1.08)).lerp(lin(PAL.dirt), rng.range(0, 0.3));
        this.tb.rect(ax, az, bx, bz, y, c);
      }
    }
    // Stubs of the outer walls along part of the perimeter.
    const stub = lin(PAL.concreteDark).multiplyScalar(0.85);
    const ring: [Pt2, Pt2][] = [
      [[x0, z0], [x0 + w, z0]],
      [[x0 + w, z0], [x0 + w, z0 + d]],
      [[x0 + w, z0 + d], [x0, z0 + d]],
      [[x0, z0 + d], [x0, z0]],
    ];
    for (const [[sx, sz], [ex, ez]] of ring) {
      const len = Math.hypot(ex - sx, ez - sz);
      for (let t = 0; t < len; t += SLAB) {
        if (rng.chance(0.4)) continue;
        const t1 = Math.min(len, t + SLAB);
        const p: Pt2 = [sx + ((ex - sx) * t) / len, sz + ((ez - sz) * t) / len];
        const q: Pt2 = [sx + ((ex - sx) * t1) / len, sz + ((ez - sz) * t1) / len];
        this.tb.ribbon([p, q], 0.24, y + 0.0005, stub);
      }
    }
  }

  /** Weed tufts on the park lawn, clear of paths and the fountain paving. */
  parkTufts(): void {
    const rng = new Rng(hash2(this.layout.cx, this.layout.cz, 0x3b12));
    for (let k = 0; k < WEAR.parkTufts; k++) {
      const x = rng.range(SIDEWALK_IN + 0.5, S - SIDEWALK_IN - 0.5);
      const z = rng.range(SIDEWALK_IN + 0.5, S - SIDEWALK_IN - 0.5);
      if (Math.min(Math.abs(x - S / 2), Math.abs(z - S / 2)) < 2.6) continue;
      if (this.fountain && Math.hypot(x - this.fountain.x, z - this.fountain.z) < 5.6) continue;
      this.tuft(x, z, rng, rng.range(0.1, 0.8));
    }
  }

  blockPattern(): void {
    const kind = this.layout.kind;
    const y = SIDEWALK_Y + 0.002;
    if (kind === 'plaza') {
      const line = lin(PAL.sidewalkDark).multiplyScalar(0.85);
      for (let t = SIDEWALK_IN + 2; t < S - SIDEWALK_IN; t += 2) {
        this.tb.ribbon([[t, SIDEWALK_IN], [t, S - SIDEWALK_IN]], 0.04, y, line);
        this.tb.ribbon([[SIDEWALK_IN, t], [S - SIDEWALK_IN, t]], 0.04, y, line);
      }
    }
    if ((kind === 'plaza' || kind === 'park') && this.fountain) {
      const ring: [number, number][] = [];
      const r = kind === 'plaza' ? 4.6 : 5.2;
      for (let i = 0; i <= 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        ring.push([this.fountain.x + Math.cos(a) * r, this.fountain.z + Math.sin(a) * r]);
      }
      this.tb.ribbon(ring, 0.35, y + 0.001, lin(PAL.stone).multiplyScalar(0.8));
    }
  }

  build(): BufferGeometry {
    this.surface();
    this.slabDetails();
    this.curbs();
    this.gutters();
    this.roadWear();
    this.laneLines();
    this.blockPattern();
    const kind = this.layout.kind;
    if (kind === 'parking') this.lotStains();
    else if (kind === 'rubble') this.rubbleGround();
    else if (kind === 'park') this.parkTufts();
    return this.tb.build();
  }
}

export function buildGround(layout: ChunkLayout): BufferGeometry {
  return new GroundBuilder(layout).build();
}
