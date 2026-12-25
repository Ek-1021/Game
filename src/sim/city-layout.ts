/**
 * Procedural ruined-city layout. Pure data: the simulation uses the collision
 * cells, the renderer turns props and buildings into meshes.
 *
 * A chunk is 40 × 40 m (one cell = 1 m). Local layout along each axis:
 *   [0,4) asphalt half-road · [4,6) sidewalk · [6,34) block · [34,36) sidewalk · [36,40) asphalt
 * Two neighbouring chunks therefore form an 8 m road with sidewalks on both sides.
 */
import { Rng, hash2 } from '../core/rng';
import { bounds, buildingCollider, overlapsRect, propColliders, shifted, type Collider } from './colliders';
import { beforeBreach, CAMP, campAt, type CampQuarter, CHECKPOINTS, checkpointAt, FLOOD, type Item, turned } from './special-places';

export const CHUNK_SIZE = 40;
export const ASPHALT = 4;
export const BLOCK_MIN = 6;
export const BLOCK_MAX = 34;
/** The middle of the city's middle plaza (chunk 0,0): where a run on a hand-made map begins (a city's own start: start-point.ts). */
export const PLAYER_START = { x: 20, z: 20 } as const;

export const Cell = { Walk: 0, Low: 1, Tall: 2 } as const;
export type Cell = (typeof Cell)[keyof typeof Cell];

/** 'camp': the army's, one of the city's special places (special-places.ts), not drawn by chance like the others. */
export type BlockKind = 'buildings' | 'park' | 'plaza' | 'parking' | 'rubble' | 'camp';

export type PropType =
  | 'car'
  | 'carBurnt'
  | 'van'
  | 'barrier'
  | 'cone'
  | 'streetlight'
  | 'trafficLight'
  | 'bench'
  | 'tree'
  | 'deadTree'
  | 'bush'
  | 'fountain'
  | 'planter'
  | 'trashBags'
  | 'dumpster'
  | 'fireBarrel'
  | 'debris'
  | 'rubblePile'
  | 'wallRuin'
  | 'booth'
  | 'hydrant'
  | 'apc'
  | 'patrol'
  | 'armyTruck'
  | 'hedgehog'
  | 'dragonTooth'
  | 'blastWall'
  | 'gabion'
  | 'sandbags'
  | 'razorWire'
  | 'boomGate'
  | 'crowdFence'
  | 'tent'
  | 'canopy'
  | 'cot'
  | 'campTable'
  | 'armyCrates'
  | 'generator'
  | 'lightTower'
  | 'watchtower'
  | 'armySign'
  | 'toilet'
  | 'luggage'
  | 'tank'
  | 'helicopter'
  | 'container'
  | 'windsock'
  | 'manhole'
  | 'crosswalk'
  | 'crack'
  | 'puddle'
  | 'parkingLine';

export interface PropPlacement {
  type: PropType;
  /** World position (metres). */
  x: number;
  z: number;
  /** Rotation around Y (radians). Models face +Z at rot 0. */
  rot: number;
  variant: number;
  /** Uniform size factor; for 'wallRuin' the wall length (m), for 'rubblePile' the footprint side (m). */
  scale: number;
}

export type BuildingStyle = 'shop' | 'apartment' | 'tower';

/** 0 = faces -Z (north), 1 = +X (east), 2 = +Z (south), 3 = -X (west). */
export type Facing = 0 | 1 | 2 | 3;

export interface BuildingSpec {
  /** Footprint centre, world metres. */
  x: number;
  z: number;
  w: number;
  d: number;
  floors: number;
  style: BuildingStyle;
  /** 0 = intact, 1 = heavily destroyed. */
  ruin: number;
  front: Facing;
  seed: number;
}

export interface LightSpot {
  x: number;
  z: number;
  on: boolean;
  /** 'flood': the army's light tower. */
  kind: 'street' | 'fire' | 'flood';
}

export interface ChunkLayout {
  cx: number;
  cz: number;
  kind: BlockKind;
  /** The quarter of the army's camp on this block, if there is one (special-places.ts). */
  camp: CampQuarter | null;
  /** What the layout reserved per cell (placement and ground shading). */
  cells: Uint8Array;
  props: PropPlacement[];
  buildings: BuildingSpec[];
  lights: LightSpot[];
  /** Exact collision shapes of the props and buildings, world space, all inside the chunk. */
  colliders: Collider[];
  /** Per cell: 1 where a walker may not path (reserved, or touched by any collider). */
  blocked: Uint8Array;
  /** Colliders touching each cell: indices cellItems[cellStart[i] .. cellStart[i + 1]). */
  cellStart: Uint32Array;
  cellItems: Uint16Array;
}

export function localIndex(lx: number, lz: number): number {
  return lz * CHUNK_SIZE + lx;
}

/** The kinds of city block chance draws. */
export type DrawnKind = Exclude<BlockKind, 'camp'>;

/** How often each is drawn: BLOCK_KIND_WEIGHTS, same order (the start chunk is always a plaza). */
export const BLOCK_KINDS: readonly DrawnKind[] = ['buildings', 'park', 'plaza', 'parking', 'rubble'];
export const BLOCK_KIND_WEIGHTS: readonly number[] = [52, 14, 8, 14, 12];

export function blockKindFor(cx: number, cz: number, seed: number, places = true): BlockKind {
  if (cx === 0 && cz === 0) return 'plaza';
  if (places && campAt(seed, cx, cz)) return 'camp';
  const r = new Rng(hash2(cx, cz, seed ^ 0x0b10c));
  return BLOCK_KINDS[r.weightedIndex(BLOCK_KIND_WEIGHTS)] as BlockKind;
}

/** Accumulates a chunk's contents in local coordinates. */
class ChunkBuilder {
  readonly cells = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
  readonly props: PropPlacement[] = [];
  readonly buildings: BuildingSpec[] = [];
  readonly lights: LightSpot[] = [];
  readonly ox: number;
  readonly oz: number;

  constructor(
    readonly cx: number,
    readonly cz: number,
    readonly rng: Rng,
  ) {
    this.ox = cx * CHUNK_SIZE;
    this.oz = cz * CHUNK_SIZE;
  }

  /** Marks every cell whose centre lies in the local rect [x0,x1)×[z0,z1). */
  mark(x0: number, z0: number, x1: number, z1: number, type: Cell): void {
    const ax = Math.max(0, Math.ceil(x0 - 0.5));
    const az = Math.max(0, Math.ceil(z0 - 0.5));
    const bx = Math.min(CHUNK_SIZE - 1, Math.ceil(x1 - 0.5) - 1);
    const bz = Math.min(CHUNK_SIZE - 1, Math.ceil(z1 - 0.5) - 1);
    for (let z = az; z <= bz; z++) {
      for (let x = ax; x <= bx; x++) {
        const i = localIndex(x, z);
        if ((this.cells[i] as number) < type) this.cells[i] = type;
      }
    }
  }

  markCircle(lx: number, lz: number, r: number, type: Cell): void {
    for (let z = Math.floor(lz - r); z <= Math.ceil(lz + r); z++) {
      for (let x = Math.floor(lx - r); x <= Math.ceil(lx + r); x++) {
        if (x < 0 || z < 0 || x >= CHUNK_SIZE || z >= CHUNK_SIZE) continue;
        const dx = x + 0.5 - lx;
        const dz = z + 0.5 - lz;
        if (dx * dx + dz * dz <= r * r) {
          const i = localIndex(x, z);
          if ((this.cells[i] as number) < type) this.cells[i] = type;
        }
      }
    }
  }

  /** True if every cell centre in the local rect is still walkable. */
  isFree(x0: number, z0: number, x1: number, z1: number): boolean {
    const ax = Math.max(0, Math.ceil(x0 - 0.5));
    const az = Math.max(0, Math.ceil(z0 - 0.5));
    const bx = Math.min(CHUNK_SIZE - 1, Math.ceil(x1 - 0.5) - 1);
    const bz = Math.min(CHUNK_SIZE - 1, Math.ceil(z1 - 0.5) - 1);
    for (let z = az; z <= bz; z++) {
      for (let x = ax; x <= bx; x++) if (this.cells[localIndex(x, z)] !== Cell.Walk) return false;
    }
    return true;
  }

  prop(type: PropType, lx: number, lz: number, rot = 0, variant = 0, scale = 1): void {
    this.props.push({ type, x: this.ox + lx, z: this.oz + lz, rot, variant, scale });
  }

  light(lx: number, lz: number, on: boolean, kind: LightSpot['kind']): void {
    this.lights.push({ x: this.ox + lx, z: this.oz + lz, on, kind });
  }

  /**
   * Places a solid rectangular prop centred at (lx, lz) with an along/across
   * footprint, if the space is free. `alongX` = long side runs along X.
   */
  solid(
    type: PropType,
    lx: number,
    lz: number,
    along: number,
    across: number,
    alongX: boolean,
    rot: number,
    cell: Cell,
    variant = 0,
    scale = 1,
  ): boolean {
    const hx = (alongX ? along : across) / 2;
    const hz = (alongX ? across : along) / 2;
    if (!this.isFree(lx - hx, lz - hz, lx + hx, lz + hz)) return false;
    this.mark(lx - hx, lz - hz, lx + hx, lz + hz, cell);
    this.prop(type, lx, lz, rot, variant, scale);
    return true;
  }
}

/**
 * Puts down one thing of a special place at a local position, and marks the cells it stands on. A light tower and a
 * barrel bring their light along.
 */
function placeItem(b: ChunkBuilder, type: PropType, lx: number, lz: number, rot: number, variant: number, lit: boolean): void {
  b.prop(type, lx, lz, rot, variant);
  const p = b.props[b.props.length - 1] as PropPlacement;
  for (const c of propColliders(p)) {
    const [x0, z0, x1, z1] = bounds(c);
    for (let z = Math.max(0, Math.floor(z0 - b.oz)); z <= Math.min(CHUNK_SIZE - 1, Math.floor(z1 - b.oz)); z++) {
      for (let x = Math.max(0, Math.floor(x0 - b.ox)); x <= Math.min(CHUNK_SIZE - 1, Math.floor(x1 - b.ox)); x++) {
        // (only where it covers the middle of the cell: what lies slantwise does not claim the corners of its box)
        if (!overlapsRect(c, b.ox + x + 0.4, b.oz + z + 0.4, b.ox + x + 0.6, b.oz + z + 0.6)) continue;
        const i = localIndex(x, z);
        b.cells[i] = Math.max(b.cells[i] as number, c.top > 1.2 ? Cell.Tall : Cell.Low);
      }
    }
  }
  if (type === 'fireBarrel') b.light(lx, lz, true, 'fire');
  if (type === 'lightTower') b.light(lx + Math.sin(rot) * FLOOD.reach, lz + Math.cos(rot) * FLOOD.reach, lit, 'flood');
}

/** What of the army's camp stands on this chunk: its plan goes out from a crossing, one of the chunk's corners. */
function buildCamp(b: ChunkBuilder, { camp, x, z }: CampQuarter): void {
  for (const [type, u, v, yaw = 0, variant = 0] of CAMP) {
    const [dx, dz] = turned(camp, u, v);
    if (dx < 0 !== x > 0 || dz < 0 !== z > 0) continue;
    placeItem(b, type, x + dx, z + dz, yaw + (camp.turn * Math.PI) / 2, variant, true);
  }
}

/** The sides of a chunk (north, south, west, east) where a street runs inside the camp. */
export const innerSides = (camp: CampQuarter | null): readonly boolean[] => (camp ? [camp.z === 0, camp.z > 0, camp.x === 0, camp.x > 0] : [false, false, false, false]);

/**
 * This chunk's half of the checkpoint on one of its roads, if there is one there. A design is drawn along the road
 * (t = 0 … 40) and across it (s = −4 … 4): what lies on the near side of the middle belongs to one chunk, the rest to the other.
 */
function buildCheckpoint(b: ChunkBuilder, side: number, seed: number): boolean {
  const alongX = side < 2;
  // The road belongs to the chunk north or west of it.
  const near = side % 2 === 1;
  const place = checkpointAt(seed, b.cx - (alongX || near ? 0 : 1), b.cz - (!alongX || near ? 0 : 1), alongX);
  if (!place) return false;
  for (const item of CHECKPOINTS[place.design]) {
    const [type, t0, s0, yaw0 = 0, variant = 0] = item as Item;
    const [t, s, yaw] = place.turned ? [CHUNK_SIZE - t0, -s0, yaw0 + Math.PI] : [t0, s0, yaw0];
    if (s < 0 !== near) continue;
    const across = near ? CHUNK_SIZE + s : s;
    // A road along Z is the same one turned by a quarter: along it runs from south to north.
    if (alongX) placeItem(b, type, t, across, yaw, variant, place.lit);
    else placeItem(b, type, across, CHUNK_SIZE - t, yaw + Math.PI / 2, variant, place.lit);
  }
  return true;
}

/** Deterministic yes/no shared by both chunks that touch a world-space feature. */
function sharedChance(x: number, z: number, salt: number, seed: number, p: number): boolean {
  return hash2(x * 7 + salt, z * 13 - salt, seed) / 4294967296 < p;
}

interface RoadSegment {
  /** Along-axis is X for north/south segments, Z for west/east. */
  alongX: boolean;
  /** Lane centre on the across axis (local). */
  lane: number;
  /** Which way traffic faces in this half-road. */
  rot: number;
}

const SEGMENTS: readonly RoadSegment[] = [
  { alongX: true, lane: 2, rot: -Math.PI / 2 }, // north half-road, faces -X
  { alongX: true, lane: 38, rot: Math.PI / 2 }, // south half-road, faces +X
  { alongX: false, lane: 2, rot: 0 }, // west half-road, faces +Z
  { alongX: false, lane: 38, rot: Math.PI }, // east half-road, faces -Z
];

function placeAlong(seg: RoadSegment, t: number, offset: number): [number, number] {
  return seg.alongX ? [t, seg.lane + offset] : [seg.lane + offset, t];
}

function buildRoads(b: ChunkBuilder, seed: number, places: boolean, inner: readonly boolean[]): void {
  const r = b.rng;
  for (const [side, seg] of SEGMENTS.entries()) {
    // (where the army has closed the road, or built its camp on it, there are no cars, only what it put there)
    const closed = inner[side] || (places && buildCheckpoint(b, side, seed));
    // Abandoned vehicles: 0–2 per half-road.
    const count = closed ? 0 : r.weightedIndex([40, 42, 18]);
    const used: number[] = [];
    for (let i = 0; i < count; i++) {
      const t = r.range(8, 32);
      if (used.some((u) => Math.abs(u - t) < 6.5)) continue;
      const roll = r.next();
      const type: PropType = roll < 0.24 ? 'carBurnt' : roll < 0.4 ? 'van' : 'car';
      const len = type === 'van' ? 4.8 : 4.3;
      const wid = type === 'van' ? 2.0 : 1.9;
      const flip = r.chance(0.2) ? Math.PI : 0;
      const tilt = r.chance(0.25) ? r.range(-0.45, 0.45) : r.range(-0.1, 0.1);
      const [lx, lz] = placeAlong(seg, t, r.range(-0.3, 0.3));
      // Tilted cars need a slightly wider footprint.
      const extra = Math.abs(Math.sin(tilt)) * len * 0.5;
      if (b.solid(type, lx, lz, len, wid + extra, seg.alongX, seg.rot + flip + tilt, Cell.Tall, r.int(0, 5))) {
        used.push(t);
      }
    }

    // Concrete barrier rows across the half-road.
    if (!closed && r.chance(0.12)) {
      const t = r.range(10, 30);
      const n = r.int(1, 2);
      for (let k = 0; k < n; k++) {
        const [lx, lz] = placeAlong(seg, t, -1 + k * 2.1);
        b.solid('barrier', lx, lz, 2.0, 0.7, !seg.alongX, seg.rot + Math.PI / 2 + r.range(-0.2, 0.2), Cell.Low);
      }
    }

    // Small decor: cones, debris, decals.
    if (r.chance(0.15)) {
      const t = r.range(8, 32);
      for (let k = r.int(2, 4); k > 0; k--) {
        const [lx, lz] = placeAlong(seg, t + r.range(-2, 2), r.range(-1.6, 1.6));
        b.prop('cone', lx, lz, r.range(0, Math.PI * 2), r.chance(0.35) ? 1 : 0);
      }
    }
    if (r.chance(0.5)) {
      const [lx, lz] = placeAlong(seg, r.range(9, 31), r.range(-0.8, 0.8));
      b.prop('manhole', lx, lz, 0);
    }
    for (let k = r.int(0, 2); k > 0; k--) {
      const [lx, lz] = placeAlong(seg, r.range(6, 34), r.range(-1.5, 1.5));
      b.prop('crack', lx, lz, r.range(0, Math.PI * 2), r.int(0, 2), r.range(0.8, 1.6));
    }
    if (r.chance(0.35)) {
      const [lx, lz] = placeAlong(seg, r.range(6, 34), r.range(-1.5, 1.5));
      b.prop('puddle', lx, lz, r.range(0, Math.PI * 2), r.int(0, 2), r.range(0.8, 1.5));
    }
    for (let k = r.int(0, 3); k > 0; k--) {
      const [lx, lz] = placeAlong(seg, r.range(5, 35), r.range(-1.8, 1.8));
      b.prop('debris', lx, lz, r.range(0, Math.PI * 2), r.int(0, 3), r.range(0.7, 1.2));
    }
  }

  // Crosswalks next to each of the four corner intersections, agreed with the neighbour.
  const corners: [number, number][] = [
    [0, 0],
    [CHUNK_SIZE, 0],
    [0, CHUNK_SIZE],
    [CHUNK_SIZE, CHUNK_SIZE],
  ];
  for (const [kx, kz] of corners) {
    const wx = b.ox + kx;
    const wz = b.oz + kz;
    const inX = kx === 0 ? 1 : -1;
    const inZ = kz === 0 ? 1 : -1;
    // Crossing the road that runs along X (spans across Z), just inside the block side.
    if (!inner[kz === 0 ? 0 : 1] && sharedChance(wx, wz, 11, seed, 0.55)) {
      b.prop('crosswalk', kx + inX * 5.5, kz + inZ * 2, Math.PI / 2, 0);
    }
    // Crossing the road that runs along Z.
    if (!inner[kx === 0 ? 2 : 3] && sharedChance(wx, wz, 23, seed, 0.55)) {
      b.prop('crosswalk', kx + inX * 2, kz + inZ * 5.5, 0, 0);
    }
  }
}

/** Positions along the sidewalk ring: [lx, lz, rotTowardRoad]. */
function sidewalkSpots(t: number): [number, number, number][] {
  return [
    [t, 4.7, Math.PI], // north side, road is -Z
    [t, 35.3, 0], // south side
    [4.7, t, -Math.PI / 2], // west side
    [35.3, t, Math.PI / 2], // east side
  ];
}

/** `inner`: the sides that lie inside the army's camp. No lamp of the city's stands there, nor anything of its own clutter. */
function buildSidewalks(b: ChunkBuilder, inner: readonly boolean[], camp: CampQuarter | null): void {
  const r = b.rng;
  const kept = (lx: number, lz: number) => camp !== null && beforeBreach(camp.camp, lx - camp.x, lz - camp.z);
  for (const t of [8, 20, 32]) {
    for (const [side, [lx, lz, rot]] of sidewalkSpots(t + r.range(-1.5, 1.5)).entries()) {
      if (inner[side] || !r.chance(0.72) || kept(lx, lz)) continue;
      if (b.solid('streetlight', lx, lz, 0.6, 0.6, true, rot, Cell.Low, r.int(0, 1))) {
        const on = r.chance(0.42);
        b.light(lx + Math.sin(rot) * 1.6, lz + Math.cos(rot) * 1.6, on, 'street');
      }
    }
  }
  // Traffic lights on some corners.
  for (const [lx, lz, rot] of [
    [4.7, 4.7, Math.PI * 1.25],
    [35.3, 4.7, Math.PI * 0.75],
    [4.7, 35.3, -Math.PI * 0.25],
    [35.3, 35.3, Math.PI * 0.25],
  ] as [number, number, number][]) {
    if (inner[lz < CHUNK_SIZE / 2 ? 0 : 1] || inner[lx < CHUNK_SIZE / 2 ? 2 : 3]) continue;
    if (r.chance(0.3)) b.solid('trafficLight', lx, lz, 0.6, 0.6, true, rot, Cell.Low, r.int(0, 1));
  }
  // Clutter along the four sides.
  for (let side = 0; side < 4; side++) {
    if (inner[side]) continue;
    const t = r.range(10, 30);
    const spot = sidewalkSpots(t)[side] as [number, number, number];
    const [lx, lz, rot] = spot;
    const roll = kept(lx, lz) ? 1 : r.next();
    if (roll < 0.22) b.solid('trashBags', lx, lz, 1.4, 1.0, side < 2, r.range(0, 6.28), Cell.Low, r.int(0, 2));
    else if (roll < 0.36) b.solid('hydrant', lx, lz, 0.5, 0.5, true, rot, Cell.Low);
    else if (roll < 0.46) b.solid('bench', lx, lz, 1.8, 0.7, side < 2, rot + Math.PI, Cell.Low);
    else if (roll < 0.52) {
      if (b.solid('fireBarrel', lx, lz, 0.7, 0.7, true, 0, Cell.Low)) b.light(lx, lz, true, 'fire');
    }
    for (let k = r.int(0, 2); k > 0; k--) {
      const s = sidewalkSpots(r.range(6, 34))[side] as [number, number, number];
      b.prop('debris', s[0], s[1], r.range(0, 6.28), r.int(0, 3), r.range(0.6, 1));
    }
  }
}

function frontFacing(x0: number, z0: number, x1: number, z1: number): Facing {
  // Prefer a street-facing side; the camera looks north, so south (+Z) reads best.
  if (z1 >= BLOCK_MAX - 0.01) return 2;
  if (x0 <= BLOCK_MIN + 0.01) return 3;
  if (x1 >= BLOCK_MAX - 0.01) return 1;
  if (z0 <= BLOCK_MIN + 0.01) return 0;
  return 2;
}

function buildBuildingsBlock(b: ChunkBuilder): void {
  const r = b.rng;
  const lots: [number, number, number, number][] = [];
  const split = r.weightedIndex([25, 30, 20, 25]);
  const m = BLOCK_MIN;
  const M = BLOCK_MAX;
  const mid = (m + M) / 2 + r.range(-3, 3);
  const midZ = (m + M) / 2 + r.range(-3, 3);
  const alley = 1.3;
  if (split === 0) lots.push([m, m, M, M]);
  else if (split === 1) lots.push([m, m, mid - alley, M], [mid + alley, m, M, M]);
  else if (split === 2) lots.push([m, m, M, midZ - alley], [m, midZ + alley, M, M]);
  else {
    lots.push(
      [m, m, mid - alley, midZ - alley],
      [mid + alley, m, M, midZ - alley],
      [m, midZ + alley, mid - alley, M],
      [mid + alley, midZ + alley, M, M],
    );
  }

  for (const [x0, z0, x1, z1] of lots) {
    if (!r.chance(0.88)) {
      // Vacant lot: rubble and junk.
      for (let k = r.int(1, 3); k > 0; k--) {
        const s = r.range(1.6, 2.8);
        const px = r.range(x0 + s, x1 - s);
        const pz = r.range(z0 + s, z1 - s);
        b.solid('rubblePile', px, pz, s, s, true, r.range(0, 6.28), Cell.Low, r.int(0, 2), s);
      }
      continue;
    }
    const w0 = x1 - x0;
    const d0 = z1 - z0;
    const area = w0 * d0;
    const styleRoll = r.next();
    let style: BuildingStyle;
    if (area > 500) style = styleRoll < 0.6 ? 'tower' : 'apartment';
    else if (area > 250) style = styleRoll < 0.25 ? 'shop' : styleRoll < 0.75 ? 'apartment' : 'tower';
    else style = styleRoll < 0.55 ? 'shop' : 'apartment';

    // Inset non-street sides a little so buildings don't read as one slab.
    const ix0 = x0 + (x0 > m + 0.01 ? r.range(0, 1) : 0);
    const iz0 = z0 + (z0 > m + 0.01 ? r.range(0, 1) : 0);
    const ix1 = x1 - (x1 < M - 0.01 ? r.range(0, 1) : 0);
    const iz1 = z1 - (z1 < M - 0.01 ? r.range(0, 1) : 0);
    const w = Math.floor((ix1 - ix0) * 2) / 2;
    const d = Math.floor((iz1 - iz0) * 2) / 2;
    const floors =
      style === 'shop' ? r.int(1, 2) : style === 'apartment' ? r.int(3, 6) : r.int(7, 11);
    const ruin = Math.min(1, r.range(0.15, 0.85) + (style === 'tower' ? 0.15 : 0));
    const spec: BuildingSpec = {
      x: b.ox + ix0 + w / 2,
      z: b.oz + iz0 + d / 2,
      w,
      d,
      floors,
      style,
      ruin,
      front: frontFacing(ix0, iz0, ix0 + w, iz0 + d),
      seed: hash2(b.cx * 31 + b.buildings.length, b.cz * 17, 0x51ab),
    };
    b.buildings.push(spec);
    b.mark(ix0, iz0, ix0 + w, iz0 + d, Cell.Tall);

    // Rubble spilling at the foot of ruined buildings.
    if (ruin > 0.45) {
      for (let k = r.int(1, 2); k > 0; k--) {
        const side = r.int(0, 3);
        const s = r.range(1.4, 2.4);
        const along = r.range(0.2, 0.8);
        const px = side === 1 ? ix0 + w + s / 2 : side === 3 ? ix0 - s / 2 : ix0 + w * along;
        const pz = side === 2 ? iz0 + d + s / 2 : side === 0 ? iz0 - s / 2 : iz0 + d * along;
        if (px - s / 2 >= m && px + s / 2 <= M && pz - s / 2 >= m && pz + s / 2 <= M) {
          b.solid('rubblePile', px, pz, s, s, true, r.range(0, 6.28), Cell.Low, r.int(0, 2), s);
        }
      }
    }
  }

  // Alley clutter.
  if (split !== 0) {
    for (let k = r.int(1, 3); k > 0; k--) {
      const px = split === 2 ? r.range(m + 2, M - 2) : mid + r.range(-0.4, 0.4);
      const pz = split === 1 ? r.range(m + 2, M - 2) : midZ + r.range(-0.4, 0.4);
      const roll = r.next();
      if (roll < 0.4) b.solid('dumpster', px, pz, 1.8, 1.1, split === 2, r.range(-0.2, 0.2) + (split === 2 ? 0 : Math.PI / 2), Cell.Tall, r.int(0, 1));
      else if (roll < 0.8) b.solid('trashBags', px, pz, 1.2, 1.0, true, r.range(0, 6.28), Cell.Low, r.int(0, 2));
      else if (b.solid('fireBarrel', px, pz, 0.7, 0.7, true, 0, Cell.Low)) b.light(px, pz, true, 'fire');
    }
  }
}

function scatterTrees(b: ChunkBuilder, n: number, avoid: (x: number, z: number) => boolean): void {
  const r = b.rng;
  for (let i = 0; i < n; i++) {
    const x = r.range(BLOCK_MIN + 1.5, BLOCK_MAX - 1.5);
    const z = r.range(BLOCK_MIN + 1.5, BLOCK_MAX - 1.5);
    if (avoid(x, z)) continue;
    const dead = r.chance(0.25);
    if (b.isFree(x - 1.2, z - 1.2, x + 1.2, z + 1.2)) {
      b.mark(x - 0.5, z - 0.5, x + 0.5, z + 0.5, Cell.Low);
      b.prop(dead ? 'deadTree' : 'tree', x, z, r.range(0, 6.28), r.int(0, 2), r.range(0.85, 1.25));
    }
  }
}

function buildPark(b: ChunkBuilder): void {
  const r = b.rng;
  const c = CHUNK_SIZE / 2;
  b.markCircle(c, c, 3.2, Cell.Low);
  b.prop('fountain', c, c, r.range(0, 6.28), r.int(0, 1));
  const onPath = (x: number, z: number) => Math.abs(x - c) < 2.2 || Math.abs(z - c) < 2.2;
  scatterTrees(b, r.int(7, 12), (x, z) => onPath(x, z) || Math.hypot(x - c, z - c) < 6);
  for (let k = r.int(6, 10); k > 0; k--) {
    const x = r.range(BLOCK_MIN + 1, BLOCK_MAX - 1);
    const z = r.range(BLOCK_MIN + 1, BLOCK_MAX - 1);
    if (!onPath(x, z) && b.isFree(x - 0.6, z - 0.6, x + 0.6, z + 0.6)) {
      b.prop('bush', x, z, r.range(0, 6.28), r.int(0, 2), r.range(0.7, 1.3));
    }
  }
  for (const [dx, dz, rot] of [
    [0, -7, 0],
    [0, 7, Math.PI],
    [-7, 0, Math.PI / 2],
    [7, 0, -Math.PI / 2],
  ] as [number, number, number][]) {
    if (r.chance(0.55)) {
      const bx = c + dx + (dz !== 0 ? 3.2 : 0);
      const bz = c + dz + (dx !== 0 ? 3.2 : 0);
      b.solid('bench', bx, bz, 1.8, 0.7, dz !== 0, rot, Cell.Low);
    }
  }
  for (const [dx, dz] of [
    [-9, -9],
    [9, 9],
  ]) {
    const x = c + (dx as number);
    const z = c + (dz as number);
    if (b.solid('streetlight', x, z, 0.6, 0.6, true, r.range(0, 6.28), Cell.Low, 2)) b.light(x, z, r.chance(0.5), 'street');
  }
}

function buildPlaza(b: ChunkBuilder, isStart: boolean): void {
  const r = b.rng;
  const c = CHUNK_SIZE / 2;
  const fz = isStart ? 11 : c;
  b.markCircle(c, fz, 3.2, Cell.Low);
  b.prop('fountain', c, fz, isStart ? 0 : r.range(0, 6.28), r.int(0, 1));
  const keepClear = (x: number, z: number) =>
    (isStart && x > 13 && x < 27 && z > 13 && z < 27) || Math.hypot(x - c, z - fz) < 5;
  // Planters at the corners of the square.
  for (const [px, pz] of [
    [10, 10],
    [30, 10],
    [10, 30],
    [30, 30],
  ] as [number, number][]) {
    if (r.chance(0.7) && !keepClear(px, pz)) {
      b.solid('planter', px, pz, 1.8, 1.8, true, 0, Cell.Low, r.int(0, 1));
    }
  }
  // Benches facing the fountain.
  for (const [dx, dz, rot] of [
    [0, -5.5, 0],
    [0, 5.5, Math.PI],
    [-5.5, 0, Math.PI / 2],
    [5.5, 0, -Math.PI / 2],
  ] as [number, number, number][]) {
    const bx = c + dx;
    const bz = fz + dz;
    if (isStart && bz > 13) continue;
    if (r.chance(0.6)) b.solid('bench', bx, bz, 1.8, 0.7, dz !== 0, rot, Cell.Low);
  }
  for (const [px, pz] of [
    [8, 20],
    [32, 20],
    [20, 32],
  ] as [number, number][]) {
    if (keepClear(px, pz)) continue;
    if (b.solid('streetlight', px, pz, 0.6, 0.6, true, r.range(0, 6.28), Cell.Low, 2)) b.light(px, pz, r.chance(0.55), 'street');
  }
  if (isStart) {
    // The survivor's corner: a burning barrel and a crashed car frame the start.
    if (b.solid('fireBarrel', 27.5, 23, 0.7, 0.7, true, 0, Cell.Low)) b.light(27.5, 23, true, 'fire');
    b.solid('carBurnt', 31, 27, 4.3, 2.2, false, 0.35, Cell.Tall, 0);
    b.solid('barrier', 9, 26, 2.0, 0.7, true, 0.15, Cell.Low);
    b.solid('barrier', 11.2, 27.2, 2.0, 0.7, true, -0.25, Cell.Low);
  } else if (r.chance(0.35)) {
    b.solid('carBurnt', r.range(10, 30), r.range(28, 31), 4.3, 2.2, true, r.range(-0.4, 0.4), Cell.Tall, 0);
  }
  for (let k = r.int(3, 7); k > 0; k--) {
    const x = r.range(BLOCK_MIN + 1, BLOCK_MAX - 1);
    const z = r.range(BLOCK_MIN + 1, BLOCK_MAX - 1);
    b.prop('debris', x, z, r.range(0, 6.28), r.int(0, 3), r.range(0.6, 1.1));
  }
}

function buildParking(b: ChunkBuilder): void {
  const r = b.rng;
  for (const rowZ of [11.5, 28.5]) {
    for (let x = 8.5; x <= 31.5; x += 2.6) {
      b.prop('parkingLine', x - 1.3, rowZ, 0, 0);
      if (!r.chance(0.45)) continue;
      const burnt = r.chance(0.2);
      const flip = rowZ < 20 ? 0 : Math.PI;
      b.solid(burnt ? 'carBurnt' : 'car', x, rowZ, 4.3, 1.9, false, flip + r.range(-0.12, 0.12), Cell.Tall, r.int(0, 5));
    }
  }
  if (r.chance(0.4)) b.solid('booth', 30, 20, 2.2, 2.2, true, Math.PI / 2, Cell.Tall);
  for (const [px, pz] of [
    [9, 20],
    [21, 20],
  ] as [number, number][]) {
    if (b.solid('streetlight', px, pz, 0.6, 0.6, true, 0, Cell.Low, 2)) b.light(px, pz, r.chance(0.4), 'street');
  }
}

function buildRubble(b: ChunkBuilder): void {
  const r = b.rng;
  for (let k = r.int(1, 3); k > 0; k--) {
    const len = r.range(5, 11);
    const alongX = r.chance(0.5);
    const x = r.range(BLOCK_MIN + len / 2 + 1, BLOCK_MAX - len / 2 - 1);
    const z = r.range(BLOCK_MIN + 2, BLOCK_MAX - 2);
    const [px, pz] = alongX ? [x, z] : [z, x];
    // The wall's length rides in `scale` so the renderer can match the footprint.
    b.solid('wallRuin', px, pz, len, 0.7, alongX, alongX ? 0 : Math.PI / 2, Cell.Tall, r.int(0, 2), len);
  }
  for (let k = r.int(4, 8); k > 0; k--) {
    const s = r.range(1.8, 3.4);
    const x = r.range(BLOCK_MIN + s, BLOCK_MAX - s);
    const z = r.range(BLOCK_MIN + s, BLOCK_MAX - s);
    b.solid('rubblePile', x, z, s, s, true, r.range(0, 6.28), Cell.Low, r.int(0, 2), s);
  }
  if (r.chance(0.45)) b.solid('carBurnt', r.range(10, 30), r.range(10, 30), 4.3, 2.2, r.chance(0.5), r.range(0, 6.28), Cell.Tall, 0);
  if (r.chance(0.5)) {
    const x = r.range(10, 30);
    const z = r.range(10, 30);
    if (b.solid('fireBarrel', x, z, 0.7, 0.7, true, 0, Cell.Low)) b.light(x, z, true, 'fire');
  }
  scatterTrees(b, r.int(0, 3), () => false);
}

/** `places`: with its special places; a run saved before there were any plays on in the city it knows. */
export function generateChunk(cx: number, cz: number, seed: number, places = true): ChunkLayout {
  const rng = new Rng(hash2(cx, cz, seed));
  const b = new ChunkBuilder(cx, cz, rng);
  const camp = places ? campAt(seed, cx, cz) : null;
  const kind = blockKindFor(cx, cz, seed, places);
  const isStart = cx === 0 && cz === 0;

  // Block contents first (they own the most space), then sidewalks and roads.
  if (camp) buildCamp(b, camp);
  else if (kind === 'buildings') buildBuildingsBlock(b);
  else if (kind === 'park') buildPark(b);
  else if (kind === 'plaza') buildPlaza(b, isStart);
  else if (kind === 'parking') buildParking(b);
  else buildRubble(b);

  buildSidewalks(b, innerSides(camp), camp);
  buildRoads(b, seed, places, innerSides(camp));

  return assembleChunk(cx, cz, kind, b.cells, b.props, b.buildings, b.lights, camp);
}

/**
 * Completes a chunk: builds its colliders and the per-cell lists the map
 * queries. A prop whose shape would cross the chunk's edge (a tilted car on
 * the outer lane) is nudged inside, so every collider can be found from the
 * cells of its own chunk. Tests use it to build chunks by hand.
 */
export function assembleChunk(
  cx: number,
  cz: number,
  kind: BlockKind,
  cells: Uint8Array,
  props: PropPlacement[],
  buildings: BuildingSpec[],
  lights: LightSpot[],
  camp: CampQuarter | null = null,
): ChunkLayout {
  const colliders: Collider[] = [];
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  const x1 = x0 + CHUNK_SIZE;
  const z1 = z0 + CHUNK_SIZE;
  for (const p of props) {
    let list = propColliders(p);
    if (list.length === 0) continue;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const c of list) {
      const [ax, az, bx, bz] = bounds(c);
      minX = Math.min(minX, ax);
      minZ = Math.min(minZ, az);
      maxX = Math.max(maxX, bx);
      maxZ = Math.max(maxZ, bz);
    }
    const dx = Math.max(0, x0 - minX) - Math.max(0, maxX - x1);
    const dz = Math.max(0, z0 - minZ) - Math.max(0, maxZ - z1);
    if (dx !== 0 || dz !== 0) {
      p.x += dx;
      p.z += dz;
      list = list.map((c) => shifted(c, dx, dz));
    }
    colliders.push(...list);
  }
  for (const bld of buildings) colliders.push(buildingCollider(bld));

  const n = CHUNK_SIZE * CHUNK_SIZE;
  const blocked = new Uint8Array(n);
  for (let i = 0; i < n; i++) blocked[i] = cells[i] === Cell.Walk ? 0 : 1;
  const touched: number[][] = Array.from({ length: n }, () => []);
  for (const [ci, c] of colliders.entries()) {
    const [ax, az, bx, bz] = bounds(c);
    const lx0 = Math.max(0, Math.floor(ax - x0));
    const lz0 = Math.max(0, Math.floor(az - z0));
    const lx1 = Math.min(CHUNK_SIZE - 1, Math.floor(bx - x0));
    const lz1 = Math.min(CHUNK_SIZE - 1, Math.floor(bz - z0));
    for (let lz = lz0; lz <= lz1; lz++) {
      for (let lx = lx0; lx <= lx1; lx++) {
        if (!overlapsRect(c, x0 + lx, z0 + lz, x0 + lx + 1, z0 + lz + 1)) continue;
        const i = localIndex(lx, lz);
        (touched[i] as number[]).push(ci);
        blocked[i] = 1;
      }
    }
  }
  const cellStart = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) cellStart[i + 1] = (cellStart[i] as number) + (touched[i] as number[]).length;
  const cellItems = new Uint16Array(cellStart[n] as number);
  for (let i = 0; i < n; i++) cellItems.set(touched[i] as number[], cellStart[i] as number);
  return { cx, cz, kind, camp, cells, props, buildings, lights, colliders, blocked, cellStart, cellItems };
}
