/**
 * The ground of one city chunk, in chunk-local space ([0, 40] on X and Z):
 * worn asphalt with kerbstones and gutters, slab pavements, and a block
 * surface by kind (stone plaza, dry lawn with trodden paths, parking lot,
 * rubble, yards). A one-metre grid whose corners say which two surfaces meet
 * there and how much of each, how wet it is and how dark (at the foot of
 * walls), so everything runs into everything else instead of ending in edges.
 *
 * What lies on it goes into `marks`: cracks, potholes, repairs, paint, drains,
 * oil, leaves, litter, weeds. Each is a picture on its own small quad.
 * The marks a layout asks for by name (crosswalks, manholes, parking lines,
 * cracks, puddles) are drawn here too.
 */
import { HELIPAD, turned } from '../../sim/special-places';
import { CITY_TINTS } from '../../config/palette';
import { hash2, Rng } from '../../core/rng';
import { ASPHALT, CHUNK_SIZE, Cell, type ChunkLayout, innerSides, localIndex } from '../../sim/city-layout';
import { type Kit, pieceOf } from '../city/kit';
import { blend, MeshBuilder, shade, type Tint, WHITE } from '../city/mesh-builder';
import { LAYER, type PictureName, PICTURES, sizeOf } from '../city/pictures';
import type { Vec3 } from './geo';

/** Height of sidewalks and block surfaces above the asphalt (m). */
export const SIDEWALK_Y = 0.05;

const S = CHUNK_SIZE;
/** Inner edge of the sidewalk ring. */
const SIDEWALK_IN = ASPHALT + 2;

/** How worn the ground is (art, not balance). Pairs are least and most per chunk. */
export const WEAR = {
  /** One piece of a demolished house's floor lies about so far from the next (m). */
  slab: 3.1,
  /** A yard is poured in squares of this size (m); two metres of seam are one picture. */
  pour: 4,
  yardWeeds: 0.3,
  yardMarks: [18, 28],
  gutter: 0.34,
  kerb: { width: 0.17, rise: 0.035, bevel: 0.025, stone: 1 },
  /** Along the chunk's four half-roads. */
  roadCracks: [9, 14],
  roadPatches: [2, 4],
  potholes: [1, 3],
  crazed: [2, 4],
  seals: [2, 4],
  roadOil: [2, 5],
  skids: [0, 2],
  drains: 0.35,
  /** On the pavement ring. */
  weeds: [10, 18],
  leaves: [3, 7],
  litter: [2, 4],
  dust: [5, 9],
  /** Chance of an oil stain in a parking bay. */
  bayStain: 0.6,
  lawnTufts: 420,
  rubbleTufts: 60,
  chunks: [26, 38],
  /** Weight of the slow light and dark drift over every surface. */
  drift: 0.3,
} as const;

/** Heights of the marks above their surface (m). They are drawn in the order they are added, so they need no steps between them. */
const MARK_Y = 0.004;

const localOf = (v: number): number => v - Math.floor(v / S) * S;
const isRoad = (lx: number, lz: number): boolean => lx < ASPHALT || lx >= S - ASPHALT || lz < ASPHALT || lz >= S - ASPHALT;

/** Where "DUR" and arrows are painted in a block: in the lane that comes up to a crossing, to be read by who drives in it. Traffic keeps right. */
export const LETTERED_LANES = [
  { x: 2, z: 10.2, yaw: 0 },
  { x: S - 2, z: S - 10.2, yaw: Math.PI },
  { x: S - 10.2, z: 2, yaw: -Math.PI / 2 },
  { x: 10.2, z: S - 2, yaw: Math.PI / 2 },
] as const;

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

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const ramp = (a: number, b: number, v: number): number => clamp((v - a) / (b - a));

type Region = 'road' | 'sidewalk' | 'block';

function regionOf(lx: number, lz: number): Region {
  if (isRoad(lx, lz)) return 'road';
  if (lx < SIDEWALK_IN || lx >= S - SIDEWALK_IN || lz < SIDEWALK_IN || lz >= S - SIDEWALK_IN) return 'sidewalk';
  return 'block';
}

/** What the ground is at a grid corner. */
interface Soil {
  /** Share of the second surface. */
  share: number;
  tint: Tint;
  /** 0 dry … 1 standing water. */
  wet: number;
}

class GroundBuilder {
  readonly ox: number;
  readonly oz: number;
  readonly fountain: { x: number; z: number } | null;
  readonly puddles: { x: number; z: number; r: number }[];
  readonly rng: Rng;
  /** The sides (north, south, west, east) whose street lies inside the camp. */
  readonly inner: readonly boolean[];
  /** The camp's landing pad, if it lies on this block. */
  readonly pad: { x: number; z: number } | null;

  constructor(
    readonly layout: ChunkLayout,
    readonly kit: Kit,
    readonly ground: MeshBuilder,
    readonly marks: MeshBuilder,
  ) {
    this.ox = layout.cx * S;
    this.oz = layout.cz * S;
    this.rng = new Rng(hash2(layout.cx, layout.cz, 0x7a3e));
    this.inner = innerSides(layout.camp);
    this.pad = this.landingPad();
    const f = layout.props.find((p) => p.type === 'fountain');
    this.fountain = f ? { x: f.x - this.ox, z: f.z - this.oz } : null;
    this.puddles = layout.props.filter((p) => p.type === 'puddle').map((p) => ({ x: p.x - this.ox, z: p.z - this.oz, r: 1.1 * p.scale }));
  }

  landingPad(): { x: number; z: number } | null {
    const { camp } = this.layout;
    if (!camp) return null;
    const [dx, dz] = turned(camp.camp, HELIPAD.u, HELIPAD.v);
    const [x, z] = [camp.x + dx, camp.z + dz];
    return x > 0 && x < S && z > 0 && z < S ? { x, z } : null;
  }

  /** Does this place lie within `deep` metres of an edge of the chunk along which one of the camp's own streets runs? */
  within(lx: number, lz: number, deep: number): boolean {
    const [n, s, w, e] = this.inner;
    return (n! && lz < deep) || (s! && lz > S - deep) || (w! && lx < deep) || (e! && lx > S - deep);
  }

  /** The two surfaces that meet in a region. */
  pair(region: Region): readonly [number, number] {
    if (region === 'road') return [LAYER.asphalt, LAYER.dirt];
    if (region === 'sidewalk') return [LAYER.pavement, LAYER.dirt];
    switch (this.layout.kind) {
      case 'park':
        return [LAYER.grass, LAYER.dirt];
      case 'plaza':
        return [LAYER.plaza, LAYER.dirt];
      case 'parking':
        return [LAYER.asphalt, LAYER.dirt];
      case 'rubble':
        return [LAYER.rubble, LAYER.dirt];
      case 'camp':
        return [LAYER.concrete, LAYER.dirt];
      default:
        return [LAYER.concrete, LAYER.rubble];
    }
  }

  soil(region: Region, lx: number, lz: number): Soil {
    const wx = this.ox + lx;
    const wz = this.oz + lz;
    const slow = noise(wx, wz, 9, 0x77);
    const mid = noise(wx, wz, 3.2, 0x51);
    const fine = noise(wx, wz, 1.6, 0x3d);
    const drift = 1 + WEAR.drift * (slow * 0.6 + mid * 0.4 - 0.5);
    let share = 0;
    let tint: Tint = shade(WHITE, drift);
    // Rain gathers in broad hollows, in the gutters, and where the layout puts a puddle.
    let wet = ramp(0.6, 0.95, noise(wx, wz, 5, 0x91)) * 0.62 + fine * 0.06;
    for (const p of this.puddles) wet = Math.max(wet, 0.95 - 0.55 * (Math.hypot(lx - p.x, lz - p.z) / p.r));
    if (region === 'road') {
      const trodden = this.within(lx, lz, ASPHALT + 0.01);
      const across = Math.min(Math.abs(localOf(lx + ASPHALT) - ASPHALT), Math.abs(localOf(lz + ASPHALT) - ASPHALT));
      const kerb = ramp(1.6, 4, Math.max(across, 0));
      share = 0.12 + 0.34 * ramp(0.55, 0.95, mid) + 0.22 * kerb * fine;
      // (the camp's own streets: mud carried in on tracks and boots)
      if (trodden) share = Math.max(share, 0.3 + 0.6 * ramp(0.4, 0.75, slow * 0.5 + mid * 0.5));
      wet = Math.max(wet, 0.42 * kerb + 0.2 * mid);
      tint = blend(tint, [0.86, 0.87, 0.9], 0.3 * slow);
    } else if (region === 'sidewalk') {
      share = 0.1 + 0.4 * ramp(0.6, 0.95, mid);
      wet *= 0.7;
    } else {
      switch (this.layout.kind) {
        case 'park': {
          const path = Math.min(Math.abs(lx - S / 2), Math.abs(lz - S / 2));
          const f = this.fountain ? Math.hypot(lx - this.fountain.x, lz - this.fountain.z) : Infinity;
          share = Math.max(ramp(3.4, 1.7, path), ramp(7, 5.4, f), 0.12 + 0.6 * ramp(0.55, 0.9, mid * 0.6 + slow * 0.4));
          tint = blend(tint, [1.06, 0.98, 0.84], 0.5 * noise(wx, wz, 6, 0x44));
          break;
        }
        case 'plaza':
          share = 0.06 + 0.5 * ramp(0.62, 0.95, mid);
          break;
        case 'parking':
          share = 0.14 + 0.4 * ramp(0.5, 0.95, mid);
          tint = shade(tint, 1.12);
          break;
        case 'rubble':
          share = 0.32 + 0.66 * ramp(0.3, 0.7, slow * 0.55 + mid * 0.45);
          wet *= 0.75;
          break;
        case 'camp': {
          // Along its streets is where everybody walked and drove; the pad was swept.
          const { x = 0, z = 0 } = this.layout.camp ?? {};
          const lane = Math.min(Math.abs(lx - x), Math.abs(lz - z));
          share = Math.max(0.95 * ramp(9.5, 6, lane + (mid - 0.5) * 4), 0.05 + 0.85 * ramp(0.56, 0.72, slow * 0.7 + mid * 0.3));
          tint = shade(blend(tint, [1.02, 0.95, 0.82], 0.5 * slow), 0.52 + 0.1 * mid);
          if (this.pad) {
            // Sealed black before its signs were painted on.
            const off = ramp(HELIPAD.r + 0.1, HELIPAD.r + 1.1, Math.hypot(lx - this.pad.x, lz - this.pad.z));
            share *= off;
            tint = shade(tint, 0.62 + 0.38 * off);
          }
          wet *= 0.7;
          break;
        }
        default: {
          // Yards: poured slabs, broken up in a few places and along the walls, where debris gathers.
          const wall = this.wallDistance(lx, lz);
          share = Math.max(0.95 * ramp(0.55, 0.78, slow * 0.6 + mid * 0.4), 0.62 * ramp(2.2, 0.2, wall) * ramp(0.35, 0.7, mid));
          // No two pours are of one colour; feet and rain darken them towards the walls.
          const pour = hash2(Math.floor((lx - SIDEWALK_IN) / WEAR.pour), Math.floor((lz - SIDEWALK_IN) / WEAR.pour), this.layout.cx * 57 + this.layout.cz) / 4294967296;
          tint = shade(blend(tint, [1, 0.95, 0.86], 0.6 * noise(wx, wz, 7, 0x2e)), (0.56 + 0.2 * pour) * (1 - 0.18 * ramp(1.6, 0, wall)));
          wet *= 0.8;
        }
      }
    }
    return { share: clamp(share), tint, wet: clamp(wet) };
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
    ] as const) {
      const x = ix + dx;
      const z = iz + dz;
      if (x < 0 || z < 0 || x >= S || z >= S) continue;
      const c = this.layout.cells[localIndex(x, z)];
      if (c === Cell.Tall) tall++;
      else if (c === Cell.Low) low++;
    }
    return 1 - 0.5 * (tall / 4) - 0.14 * (low / 4);
  }

  /** Whether (x, z) is within `margin` metres of a building's footprint (negative: that far inside it). */
  atBuilding(x: number, z: number, margin: number): boolean {
    return this.layout.buildings.some((b) => Math.abs(x + this.ox - b.x) < b.w / 2 + margin && Math.abs(z + this.oz - b.z) < b.d / 2 + margin);
  }

  /** How far (x, z) is from the nearest building (0 inside one). */
  wallDistance(x: number, z: number): number {
    let near = Infinity;
    for (const b of this.layout.buildings) near = Math.min(near, Math.hypot(Math.max(Math.abs(x + this.ox - b.x) - b.w / 2, 0), Math.max(Math.abs(z + this.oz - b.z) - b.d / 2, 0)));
    return near;
  }

  surface(): void {
    const corners = new Map<number, number>();
    const corner = (region: Region, x: number, z: number): number => {
      const key = ((z * (S + 1) + x) << 2) | (region === 'road' ? 0 : region === 'sidewalk' ? 1 : 2);
      let i = corners.get(key);
      if (i === undefined) {
        const [a, b] = this.pair(region);
        const s = this.soil(region, x, z);
        const k = 1 / sizeOf(a);
        i = this.ground.vertex(x, region === 'road' ? 0 : SIDEWALK_Y, z, [0, 1, 0], x * k, z * k, shade(s.tint, this.shadeAt(x, z)), 1 - s.wet, a, b, s.share);
        corners.set(key, i);
      }
      return i;
    };
    for (let z = 0; z < S; z++) {
      for (let x = 0; x < S; x++) {
        if (this.atBuilding(x + 0.5, z + 0.5, -0.51)) continue;
        // (inside the camp the pavement went under with the yards)
        const own = regionOf(x + 0.5, z + 0.5);
        const r = own === 'sidewalk' && this.within(x + 0.5, z + 0.5, SIDEWALK_IN) ? 'block' : own;
        const [a, b, c, d] = [corner(r, x, z), corner(r, x, z + 1), corner(r, x + 1, z + 1), corner(r, x + 1, z)];
        this.ground.tri(a, b, c);
        this.ground.tri(a, c, d);
      }
    }
  }

  /** Kerbstones a metre long, each with its own tone and set, and the gutter at their foot. */
  kerbs(): void {
    const K = WEAR.kerb;
    const rng = new Rng(hash2(this.layout.cx, this.layout.cz, 0x6b));
    const a = ASPHALT;
    const n = S - 2 * ASPHALT;
    const layer = LAYER.concrete;
    // Each side: a corner to start from, the way along it, and the way out to the road.
    const sides: readonly [Vec3, Vec3, Vec3][] = [
      [[a, 0, a], [1, 0, 0], [0, 0, -1]],
      [[S - a, 0, a], [0, 0, 1], [1, 0, 0]],
      [[S - a, 0, S - a], [-1, 0, 0], [0, 0, 1]],
      [[a, 0, S - a], [0, 0, -1], [-1, 0, 0]],
    ];
    for (const [from, t, out] of sides) {
      for (let k = 0; k < n; k += K.stone) {
        const worn = rng.next();
        const lost = worn < 0.05;
        const top = SIDEWALK_Y + (lost ? 0.004 : K.rise - rng.next() * 0.012 - (worn < 0.16 ? 0.02 : 0));
        const lean = rng.range(-0.008, 0.008);
        const g0 = k + rng.range(0.004, 0.014);
        const g1 = Math.min(n, k + K.stone) - rng.range(0.004, 0.014);
        const tone = shade([1.05, 1.03, 1], rng.range(0.74, 1.08));
        const P = (u: number, o: number, y: number): Vec3 => [from[0] + t[0] * u + out[0] * o, y, from[2] + t[2] * u + out[2] * o];
        const slope: Vec3 = [out[0] * 0.707, 0.707, out[2] * 0.707];
        const s = { layer, tint: tone };
        const shift = [rng.range(0, 4), rng.range(0, 4)] as const;
        const down: Vec3 = [out[0], 0, out[2]];
        const [y0, y1] = [top + lean, top - lean];
        // Face (darker towards the road), bevel, top, and the drop to the pavement behind.
        this.ground.sheet([P(g0, 0, 0), P(g1, 0, 0), P(g1, 0, y1 - K.bevel), P(g0, 0, y0 - K.bevel)], out, t, [0, -1, 0], { layer, tints: [shade(tone, 0.5), shade(tone, 0.5), shade(tone, 0.85), shade(tone, 0.85)] }, shift);
        this.ground.sheet([P(g0, 0, y0 - K.bevel), P(g1, 0, y1 - K.bevel), P(g1, -K.bevel, y1), P(g0, -K.bevel, y0)], slope, t, down, { layer, tint: shade(tone, 1.18) }, shift);
        this.ground.sheet([P(g0, -K.bevel, y0), P(g1, -K.bevel, y1), P(g1, -K.width, y1), P(g0, -K.width, y0)], [0, 1, 0], t, down, s, shift);
        this.ground.sheet([P(g0, -K.width, SIDEWALK_Y), P(g1, -K.width, SIDEWALK_Y), P(g1, -K.width, y1), P(g0, -K.width, y0)], [-out[0], 0, -out[2]], t, [0, -1, 0], { layer, tint: shade(tone, 0.6) }, shift);
      }
      // The gutter: a strip of poured concrete, silted up and mostly wet.
      const w = WEAR.gutter;
      const P = (u: number, o: number): Vec3 => [from[0] + t[0] * u + out[0] * o, 0.003, from[2] + t[2] * u + out[2] * o];
      for (let k = 0; k < n; k += 2) {
        const v = (u: number, o: number): number => {
          const [x, , z] = P(u, o);
          const m = noise(this.ox + x, this.oz + z, 2.5, 0x6c);
          const q = 1 / sizeOf(layer);
          return this.ground.vertex(x, 0.003, z, [0, 1, 0], (x * Math.abs(t[0]) + z * Math.abs(t[2])) * q, o * q, shade([0.62, 0.62, 0.63], 0.85 + 0.3 * m - (o < 0.1 ? 0.25 : 0)), 1 - (0.3 + 0.55 * m) * (o < 0.1 ? 1 : 0.7), layer, LAYER.dirt, 0.2 + 0.55 * m * (o < 0.1 ? 1.2 : 0.5));
        };
        const [p, q, r, s] = [v(k, 0), v(k + 2, 0), v(k + 2, w), v(k, w)];
        // Seen from above: the road lies to the left of `t`.
        this.ground.tri(p, q, r);
        this.ground.tri(p, r, s);
      }
    }
  }

  // ── marks ────────────────────────────────────────────────────────────────

  mark(name: PictureName, x: number, z: number, yaw: number, o: { scale?: number; opacity?: number; tint?: Tint; mirror?: boolean; w?: number; h?: number } = {}): void {
    const y = (isRoad(x, z) ? 0 : SIDEWALK_Y) + MARK_Y;
    const { scale, w, h } = o;
    this.marks.lay(PICTURES[name], x, z, y, yaw, { tint: o.tint ?? WHITE, extra: o.opacity ?? 1, ...(scale ? { scale } : {}), ...(w ? { w } : {}), ...(h ? { h } : {}) }, o.mirror);
  }

  /** A place on one of the four half-roads: `reach` metres from kerb and chunk edge. */
  onRoad(reach: number, along = reach): { x: number; z: number; yaw: number } {
    const r = this.rng;
    const side = r.int(0, 3);
    const across = r.range(Math.min(reach, 1.8), ASPHALT - WEAR.gutter - Math.min(reach, 1.6));
    const t = r.range(along, S - along);
    const o = side < 2 ? across : S - across;
    return side % 2 === 0 ? { x: t, z: o, yaw: 0 } : { x: o, z: t, yaw: Math.PI / 2 };
  }

  /** `margin` metres inside the chunk's own ground, clear of walls. */
  fits(x: number, z: number, margin: number): boolean {
    return x > margin && z > margin && x < S - margin && z < S - margin && !this.atBuilding(x, z, margin * 0.6);
  }

  roadMarks(): void {
    const r = this.rng;
    const some = (range: readonly [number, number] | readonly number[], put: () => void) => {
      for (let k = r.int(range[0]!, range[1]!); k > 0; k--) put();
    };
    const half = (yaw: number) => yaw + (r.chance(0.5) ? Math.PI : 0) + r.range(-0.12, 0.12);
    some(WEAR.roadPatches, () => {
      const p = this.onRoad(1.3, 2.4);
      this.mark(r.pick(['patch_1', 'patch_2']), p.x, p.z, p.yaw + (r.chance(0.5) ? Math.PI : 0), { scale: r.range(0.75, 1.15), tint: shade(WHITE, r.range(0.8, 1.05)), mirror: r.chance(0.5) });
    });
    some(WEAR.crazed, () => {
      const p = this.onRoad(1.3, 2);
      this.mark('crazed_1', p.x, p.z, r.range(0, 6.28), { scale: r.range(0.8, 1.35), mirror: r.chance(0.5) });
    });
    some(WEAR.skids, () => {
      const p = this.onRoad(1.4, 3);
      this.mark('skid', p.x, p.z, half(p.yaw), { scale: r.range(1, 1.4), opacity: r.range(0.5, 0.85) });
    });
    some(WEAR.seals, () => {
      const p = this.onRoad(1.2, 3);
      this.mark('seal_1', p.x, p.z, half(p.yaw) + r.range(-0.3, 0.3), { scale: r.range(0.9, 1.3), mirror: r.chance(0.5) });
    });
    some(WEAR.roadCracks, () => {
      const p = this.onRoad(1.1, 2.2);
      this.mark(r.pick(['crack_1', 'crack_2', 'crack_3']), p.x, p.z, r.chance(0.6) ? half(p.yaw) : r.range(0, 6.28), { scale: r.range(1.05, 1.8), mirror: r.chance(0.5) });
    });
    some(WEAR.roadOil, () => {
      const p = this.onRoad(1.2, 1.5);
      this.mark(r.pick(['oil_1', 'oil_2']), p.x, p.z, r.range(0, 6.28), { scale: r.range(0.7, 1.5), opacity: r.range(0.6, 1) });
    });
    some(WEAR.potholes, () => {
      const p = this.onRoad(1.2, 1.5);
      this.mark(r.pick(['pothole_1', 'pothole_2']), p.x, p.z, r.range(0, 6.28), { scale: r.range(0.75, 1.15), mirror: r.chance(0.5) });
    });
    // Storm drains in the gutter, one near each corner that has one.
    for (const [x, z, yaw] of [
      [ASPHALT + 3, ASPHALT - 0.28, 0],
      [S - ASPHALT - 3, S - ASPHALT + 0.28, Math.PI],
      [ASPHALT - 0.28, S - ASPHALT - 3, Math.PI / 2],
      [S - ASPHALT + 0.28, ASPHALT + 3, -Math.PI / 2],
    ] as const) {
      if (r.chance(WEAR.drains)) this.mark('drain', x, z, yaw);
    }
    for (let k = r.int(2, 5); k > 0; k--) {
      const side = r.int(0, 3);
      const t = r.range(6, S - 6);
      const o = side < 2 ? ASPHALT - 0.7 : S - ASPHALT + 0.7;
      const [x, z] = side % 2 === 0 ? [t, o] : [o, t];
      this.mark(r.pick(['leaves', 'litter', 'dust', 'leaves', 'rubble_scatter']), x, z, r.range(0, 6.28), { scale: r.range(0.7, 1.1) });
    }
  }

  /** The faded centre line on the west and north edges (each road's line belongs to one chunk), and lettering where roads meet. */
  roadPaint(): void {
    const r = this.rng;
    for (let t = 9.5; t < S - 8; t += 6) {
      for (const vertical of [true, false]) {
        const wear = noise(this.ox + (vertical ? 0 : t), this.oz + (vertical ? t : 0), 5, 0x1a);
        if (wear > 0.8) continue;
        const o = { opacity: 0.95 - wear * 0.6, tint: CITY_TINTS.roadPaint };
        if (vertical) this.mark('line', 0, t, 0, o);
        else this.mark('line', t, 0, Math.PI / 2, o);
      }
    }
    for (const l of LETTERED_LANES) {
      const roll = r.next();
      if (roll < 0.24) this.mark('stop', l.x, l.z, l.yaw, { opacity: r.range(0.55, 0.9), w: 2.3, h: 2.2 });
      else if (roll < 0.42) this.mark('arrow', l.x, l.z, l.yaw, { opacity: r.range(0.5, 0.85) });
    }
  }

  /** Cracks, manholes, crosswalks and parking lines the layout asks for. */
  laidOut(): void {
    for (const p of this.layout.props) {
      const x = p.x - this.ox;
      const z = p.z - this.oz;
      const r = new Rng(hash2(Math.round(p.x * 50), Math.round(p.z * 50), 0x3f1));
      if (p.type === 'manhole') this.mark('manhole', x, z, r.range(0, 6.28), { scale: 0.95 });
      else if (p.type === 'crack') this.mark(r.pick(['crack_1', 'crack_2', 'crack_3']), x, z, p.rot, { scale: 0.75 * p.scale, mirror: r.chance(0.5) });
      else if (p.type === 'parkingLine') this.mark('bay', x, z, p.rot + (r.chance(0.5) ? Math.PI : 0), { opacity: r.range(0.5, 0.95) });
      else if (p.type === 'crosswalk') {
        const c = Math.cos(p.rot);
        const s = Math.sin(p.rot);
        for (let i = 0; i < 4; i++) {
          if (r.chance(0.05)) continue;
          const u = -1.5 + i;
          this.mark('bar', x + u * c, z - u * s, p.rot + (r.chance(0.5) ? Math.PI : 0), { opacity: r.range(0.55, 1), mirror: r.chance(0.5) });
        }
      }
    }
  }

  /** Dust, leaves, litter and weeds on the pavement and at the foot of walls. */
  pavementMarks(): void {
    const r = this.rng;
    const ring = (o: number): { x: number; z: number; yaw: number } => {
      const side = r.int(0, 3);
      const t = r.range(5.5, S - 5.5);
      const far = side < 2 ? ASPHALT + o : S - ASPHALT - o;
      return side % 2 === 0 ? { x: t, z: far, yaw: side ? Math.PI : 0 } : { x: far, z: t, yaw: Math.PI / 2 };
    };
    const several = (range: readonly number[], put: () => void) => {
      for (let k = r.int(range[0]!, range[1]!); k > 0; k--) put();
    };
    several(WEAR.dust, () => {
      const p = ring(r.range(0.8, 1.7));
      this.mark('dust', p.x, p.z, r.range(0, 6.28), { scale: r.range(0.8, 1.6) });
    });
    several(WEAR.leaves, () => {
      const p = ring(r.range(0.9, 1.6));
      if (this.fits(p.x, p.z, 0.6)) this.mark('leaves', p.x, p.z, r.range(0, 6.28), { scale: r.range(0.7, 1.15), mirror: r.chance(0.5) });
    });
    several(WEAR.litter, () => {
      const p = ring(r.range(0.9, 1.6));
      if (this.fits(p.x, p.z, 0.6)) this.mark('litter', p.x, p.z, r.range(0, 6.28), { scale: r.range(0.7, 1), mirror: r.chance(0.5) });
    });
    // Weeds keep to the joints: behind the kerb and along the slabs.
    several(WEAR.weeds, () => {
      const p = ring(r.chance(0.6) ? 0.22 : r.int(1, 2));
      if (this.fits(p.x, p.z, 0.3)) this.mark(r.pick(['weeds_1', 'weeds_2']), p.x, p.z, p.yaw + r.range(-0.2, 0.2), { scale: r.range(0.7, 1.3), mirror: r.chance(0.5) });
    });
    if (this.layout.kind === 'plaza') {
      for (let k = r.int(8, 14); k > 0; k--) {
        const x = r.range(SIDEWALK_IN + 1, S - SIDEWALK_IN - 1);
        const z = r.range(SIDEWALK_IN + 1, S - SIDEWALK_IN - 1);
        if (!this.fits(x, z, 1)) continue;
        this.mark(r.pick(['leaves', 'litter', 'dust', 'dust', 'crack_1', 'crack_2', 'crack_3', 'oil_2', 'weeds_1']), x, z, r.range(0, 6.28), { scale: r.range(0.7, 1.2), mirror: r.chance(0.5) });
      }
    }
  }

  /** The seams between a yard's slabs, with grass in them, and what the years did to the concrete. */
  yard(): void {
    const r = this.rng;
    const [lo, hi] = [SIDEWALK_IN, S - SIDEWALK_IN];
    for (let line = lo + WEAR.pour; line < hi; line += WEAR.pour) {
      for (let t = lo + 1; t < hi; t += 2) {
        for (const vertical of [true, false]) {
          const [x, z] = vertical ? [line, t] : [t, line];
          const along = (q: number): readonly [number, number] => (vertical ? [x, z + q] : [x + q, z]);
          if ([-1, 0, 1].some((q) => this.atBuilding(...along(q), 0.12))) continue;
          this.mark(r.chance(0.45) ? 'joint_1' : 'joint_2', x, z, (vertical ? Math.PI / 2 : 0) + (r.chance(0.5) ? Math.PI : 0), { mirror: r.chance(0.5) });
          if (r.chance(WEAR.yardWeeds)) this.tuft(...along(r.range(-0.9, 0.9)), r.range(0.12, 0.3), blend([1.0, 1.0, 0.85], [1.5, 1.3, 0.95], r.next()));
        }
      }
    }
    for (let k = r.int(WEAR.yardMarks[0], WEAR.yardMarks[1]); k > 0; k--) {
      const x = r.range(lo + 1, hi - 1);
      const z = r.range(lo + 1, hi - 1);
      if (!this.fits(x, z, 1)) continue;
      const name = r.pick(['crack_1', 'crack_2', 'crack_3', 'crack_2', 'patch_2', 'seal_1', 'oil_1', 'oil_2', 'dust', 'leaves', 'leaves', 'litter', 'rubble_scatter'] as const);
      this.mark(name, x, z, name === 'patch_2' ? (r.int(0, 3) * Math.PI) / 2 : r.range(0, 6.28), { scale: r.range(0.8, 1.25), mirror: r.chance(0.5) });
    }
  }

  /** Tyre tracks along its streets, oil where engines stood, and the landing pad: a ring and an H. */
  campMarks(): void {
    const r = this.rng;
    const mud: Tint = [0.5, 0.42, 0.33];
    const { x: mx = 0, z: mz = 0 } = this.layout.camp ?? {};
    for (const vertical of [false, true]) {
      for (const lane of [0.9, 1.7, 4.9]) {
        const axis = vertical ? mx : mz;
        for (let t = 7.5; t < S - 4; t += 3.1) {
          if (r.chance(0.2)) continue;
          for (const wheel of [0, 0.95]) {
            const o = Math.abs(axis - lane - wheel - r.range(-0.08, 0.08));
            this.mark('skid', vertical ? o : t, vertical ? t : o, (vertical ? Math.PI / 2 : 0) + r.range(-0.04, 0.04), { opacity: r.range(0.3, 0.65), tint: mud, mirror: r.chance(0.5) });
          }
        }
      }
    }
    for (let k = r.int(16, 24); k > 0; k--) {
      const x = r.range(7.5, S - 7.5);
      const z = r.range(7.5, S - 7.5);
      this.mark(r.pick(['litter', 'litter', 'dust', 'dust', 'oil_1', 'oil_2', 'leaves', 'crack_1', 'crack_3']), x, z, r.range(0, 6.28), { scale: r.range(0.7, 1.2), opacity: r.range(0.6, 1), mirror: r.chance(0.5) });
    }
    const pad = this.pad;
    if (!pad) return;
    const paint = { tint: CITY_TINTS.padPaint };
    const n = 44;
    const side = (2 * HELIPAD.r * Math.PI) / n;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      this.mark('bar', pad.x + Math.sin(a) * HELIPAD.r, pad.z + Math.cos(a) * HELIPAD.r, a + Math.PI / 2, { ...paint, w: 0.5, h: side * 1.03, opacity: r.range(0.85, 1), mirror: r.chance(0.5) });
    }
    // To be read by the camera, whichever way the camp lies. Painted twice over: what one coat lost the other kept.
    for (const mirror of [false, true]) {
      for (const s of [-1, 1]) for (const k of [-1, 1]) this.mark('bar', pad.x + s * 2.1, pad.z + k * 1.55, mirror ? Math.PI : 0, { ...paint, w: 1.1, h: 3.15, mirror });
      this.mark('bar', pad.x, pad.z, mirror ? -Math.PI / 2 : Math.PI / 2, { ...paint, w: 1.1, h: 3.3, mirror });
    }
  }

  lotMarks(): void {
    const r = this.rng;
    for (const row of [11.5, 28.5]) {
      for (let x = 8.5; x <= 31.5; x += 2.6) {
        if (r.chance(WEAR.bayStain)) this.mark(r.pick(['oil_1', 'oil_2']), x + r.range(-0.3, 0.3), row + r.range(-1.2, 1.2), r.range(0, 6.28), { scale: r.range(0.6, 1.1), opacity: r.range(0.6, 1) });
      }
    }
    for (let k = r.int(9, 14); k > 0; k--) {
      const x = r.range(8, S - 8);
      const z = r.range(8, S - 8);
      this.mark(r.pick(['crack_1', 'crack_2', 'crack_3', 'crazed_1', 'patch_2', 'seal_1', 'leaves', 'litter', 'pothole_1']), x, z, r.range(0, 6.28), { scale: r.range(0.7, 1.2), mirror: r.chance(0.5) });
    }
    for (const [x, yaw] of [[14, Math.PI / 2], [26, -Math.PI / 2]] as const) this.mark('arrow', x, S / 2 + (yaw > 0 ? -1.6 : 1.6), yaw, { opacity: 0.6 });
  }

  // ── relief ───────────────────────────────────────────────────────────────

  /** A tuft of dry grass: blades leaning out from (x, z). Each blade is one triangle seen from both sides. */
  tuft(x: number, z: number, size: number, tint: Tint): void {
    const r = this.rng;
    const layer = LAYER.grass;
    const turn = r.range(0, 6.28);
    const blades = r.int(5, 8);
    const u = r.next();
    const v = r.next();
    for (let k = 0; k < blades; k++) {
      const a = turn + (k / blades) * Math.PI * 2 + r.range(-0.3, 0.3);
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const w = 0.022 * (1 + size);
      const reach = r.range(0.35, 0.8) * size * 0.5;
      const h = r.range(0.6, 1) * size;
      const n: Vec3 = [dx * 0.35, 0.92, dz * 0.35];
      const foot = shade(tint, 0.5);
      const at = (sx: number, t: Tint, px: number, py: number, pz: number) => this.ground.vertex(px, SIDEWALK_Y + py, pz, n, u + sx * 0.012, v + py * 0.06, t, 1, layer);
      const p = at(-1, foot, x - dz * w, 0, z + dx * w);
      const q = at(1, foot, x + dz * w, 0, z - dx * w);
      const t = at(0, shade(tint, 1.35), x + dx * reach, h, z + dz * reach);
      this.ground.tri(p, q, t);
      this.ground.tri(q, p, t);
    }
  }

  lawn(): void {
    const r = this.rng;
    for (let k = 0; k < WEAR.lawnTufts; k++) {
      const x = r.range(SIDEWALK_IN + 0.3, S - SIDEWALK_IN - 0.3);
      const z = r.range(SIDEWALK_IN + 0.3, S - SIDEWALK_IN - 0.3);
      const bare = this.soil('block', x, z).share;
      if (bare > 0.62 || (bare > 0.35 && r.chance(bare))) continue;
      this.tuft(x, z, r.range(0.14, 0.34), blend([1.0, 1.0, 0.92], [1.5, 1.3, 0.95], r.next()));
    }
    for (let k = r.int(10, 16); k > 0; k--) {
      const x = r.range(8, S - 8);
      const z = r.range(8, S - 8);
      this.mark(r.pick(['leaves', 'leaves', 'litter', 'dust']), x, z, r.range(0, 6.28), { scale: r.range(0.8, 1.3), mirror: r.chance(0.5) });
    }
  }

  /** A ring of dressed stone around the fountain. */
  fountainRing(): void {
    const f = this.fountain;
    if (!f) return;
    const [r0, r1] = this.layout.kind === 'plaza' ? [4.2, 4.75] : [3.0, 5.2];
    const n = 28;
    const y = SIDEWALK_Y + 0.006;
    const layer = this.layout.kind === 'plaza' ? LAYER.concrete : LAYER.plaza;
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [(i / n) * Math.PI * 2 + 0.004, ((i + 1) / n) * Math.PI * 2 - 0.004];
      const P = (a: number, r: number): Vec3 => [f.x + Math.cos(a) * r, y, f.z + Math.sin(a) * r];
      const tone = shade(WHITE, 0.72 + 0.4 * (hash2(i, this.layout.cx * 31 + this.layout.cz, 0x99) / 4294967296));
      this.ground.sheet([P(a0, r0), P(a0, r1), P(a1, r1), P(a1, r0)], [0, 1, 0], [1, 0, 0], [0, 0, 1], { layer, tint: tone });
    }
  }

  /** A demolished house: its floor slab broken up, lumps of concrete, brick ends, weeds. */
  ruins(): void {
    const r = this.rng;
    const lo = SIDEWALK_IN + 1;
    const hi = S - SIDEWALK_IN - 1;
    const clear = (x: number, z: number) => this.layout.cells[localIndex(Math.floor(x), Math.floor(z))] === Cell.Walk;
    if (r.chance(0.75)) {
      const w = r.int(4, 6) * 2;
      const d = r.int(3, 5) * 2;
      const x0 = r.range(lo, hi - w);
      const z0 = r.range(lo, hi - d);
      const [cols, rows] = [Math.round(w / WEAR.slab), Math.round(d / WEAR.slab)];
      // Its kitchen was tiled; the rest is bare concrete.
      const kitchen = r.int(0, cols * rows - 1);
      for (let k = 0; k < cols * rows; k++) {
        if (k !== kitchen && r.chance(0.3)) continue;
        const x = x0 + (((k % cols) + 0.5) / cols) * w + r.range(-0.3, 0.3);
        const z = z0 + ((Math.floor(k / cols) + 0.5) / rows) * d + r.range(-0.3, 0.3);
        // The house stood square to the streets: its floor still does, but for what has slipped.
        const yaw = (r.int(0, 3) * Math.PI) / 2 + r.range(-0.05, 0.05);
        this.mark(k === kitchen ? 'slab_1' : 'slab_2', x, z, yaw, { scale: r.range(1.15, 1.55), mirror: r.chance(0.5), tint: shade(WHITE, k === kitchen ? 0.8 : r.range(0.55, 0.72)) });
      }
    }
    for (let k = r.int(WEAR.chunks[0], WEAR.chunks[1]); k > 0; k--) {
      const x = r.range(lo, hi);
      const z = r.range(lo, hi);
      if (!clear(x, z)) continue;
      // Low enough to step over: nothing here stops a walker.
      const s = r.range(0.25, 0.6);
      this.ground.piece(pieceOf(this.kit, `chunk_${r.int(1, 6)}`), { x, y: SIDEWALK_Y - 0.03, z, yaw: r.range(0, 6.28), scale: s, tint: shade(WHITE, r.range(0.75, 1)) });
    }
    for (let k = 0; k < WEAR.rubbleTufts; k++) this.tuft(r.range(lo, hi), r.range(lo, hi), r.range(0.16, 0.4), [1.4, 1.2, 0.85]);
    for (let k = r.int(12, 18); k > 0; k--) this.mark(r.pick(['rubble_scatter', 'dust', 'litter', 'leaves', 'oil_2']), r.range(lo, hi), r.range(lo, hi), r.range(0, 6.28), { scale: r.range(0.8, 1.4), mirror: r.chance(0.5) });
  }

  build(): void {
    this.surface();
    this.kerbs();
    this.fountainRing();
    this.roadMarks();
    this.roadPaint();
    this.laidOut();
    this.pavementMarks();
    const kind = this.layout.kind;
    if (kind === 'parking') this.lotMarks();
    else if (kind === 'rubble') this.ruins();
    else if (kind === 'park') this.lawn();
    else if (kind === 'buildings') this.yard();
    else if (kind === 'camp') this.campMarks();
  }
}

/** Adds the chunk's ground, and what lies on it, to the two meshes. */
export function buildGround(layout: ChunkLayout, kit: Kit, ground: MeshBuilder, marks: MeshBuilder): void {
  new GroundBuilder(layout, kit, ground, marks).build();
}
