/**
 * Opens the buildings that stand between the camera and the survivor, the way
 * a doll's house opens: a building is either whole or taken down to a floor
 * plan at waist height, all of it at once, and moves from one to the other in
 * well under a second. Nothing is ever see-through by halves, and no edge
 * creeps over a roof as the survivor walks.
 *
 * Whether a building has to open is worked out from its real shape, floor by
 * floor: rays go from points on the ground around the survivor to the camera,
 * and it opens when it stands in the way of one close to them, or of a good
 * share of those farther out. It closes again only when it hides next to
 * nothing, so walking along its edge does not make it flap. A building that
 * reaches right up to the camera opens too, or one would look into its hollow.
 *
 * What one can walk under (an open tent, a lookout) opens the same way as soon as it hides the survivor or what is close by.
 *
 * A tree loses its leaves and keeps its wood. It is small, and what goes behind it soon comes out again: only what it hides
 * close to the survivor counts, or the trees of a park would be bare all the time.
 *
 * The heights the buildings are cut at go to the graphics card in one small
 * texture: a row for each chunk, a column for each building (`cutCode`, written
 * into the geometry by mesh-builder.ts). Their shadows stay: the building is
 * still there, only out of sight.
 */
import { DataTexture, FloatType, NearestFilter, type PerspectiveCamera, RedFormat, Vector3 } from 'three';
import { type BuildingSpec, CHUNK_SIZE } from '../../sim/city-layout';
import { insertAfter, type ShaderPatch } from '../art/shader-patch';

export const CUTAWAY = {
  /** What is left standing of an opened building (m): just under the sills of its street windows. */
  low: 0.95,
  /** The height (m) of what must not be hidden: a body's chest. */
  eye: 1,
  /** Rings of points around the survivor: radius (m), how many. */
  rings: [
    [0, 1],
    [1.3, 6],
    [2.6, 8],
    [4, 10],
    [5.6, 12],
    [7.2, 14],
  ],
  /** A point hidden within this radius opens the building by itself. */
  core: 2.7,
  /** Share of all points hidden that opens a building, and below which it closes. */
  openAt: 0.1,
  closeAt: 0.03,
  /** Seconds it takes to open or close, and the least time it stays as it is. */
  seconds: 0.45,
  hold: 0.6,
  /** A building this much (×) of the camera's near distance away from it opens as well. */
  lens: 1.1,
  /** A tree opens when it hides a point within the first radius, and closes when it hides none within the second. */
  tree: [2.7, 4.1],
} as const;

/** Rows and columns of the texture: chunks (8 × 8 of them, by their number modulo 8), things that open in one chunk. */
const SPAN = 8;
export const CUT_SLOTS = 64;
/** Height that cuts nothing. */
const WHOLE = 1e4;

/**
 * What part of a thing a face belongs to: see `cutCode`. A tree does not open like a building: its
 * leaves go, each at its own time (its `glow` byte says when), and the branches stay.
 */
export type CutPart = 'shell' | 'room' | 'leaf';

/**
 * The byte a face carries: which thing of its chunk it belongs to (1.., 0 = nothing that opens), and
 * whether it is wholly gone once that is open (64), only seen then (128: rooms, never cut themselves) or a leaf (192).
 */
export function cutCode(slot: number, part: CutPart, lowest: number): number {
  if (slot === 0) return 0;
  if (slot < 0 || slot >= CUT_SLOTS) throw new Error(`no such cut slot: ${slot}`);
  if (part === 'leaf') return slot + 192;
  return part === 'room' ? slot + 128 : lowest > CUTAWAY.low ? slot + 64 : slot;
}

/** A thing that can open: its columns stand on a grid over its footprint. */
export interface Openable {
  x: number;
  z: number;
  w: number;
  d: number;
  nx: number;
  nz: number;
  /** Height (m) of each column, row by row (west to east, north to south). */
  tops: readonly number[];
  /** It starts at this height (m), and one can stand under it: a tree's crown, an open tent. */
  crown?: number;
  /** A tree: it thins out instead of being taken down. */
  leaves?: true;
}

interface Cut extends Openable {
  row: number;
  slot: number;
  /** Its highest column. */
  top: number;
  /** 0 = whole … 1 = open. */
  open: number;
  wanted: boolean;
  /** Seconds since `wanted` changed. */
  since: number;
  fresh: boolean;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);
const wrap = (c: number): number => ((c % SPAN) + SPAN) % SPAN;

/** Is (x, z), at chest height, hidden from a camera at `cam` by this thing? */
export function hides(o: Openable, x: number, z: number, cam: { x: number; y: number; z: number }): boolean {
  const dx = cam.x - x;
  const dz = cam.z - z;
  const rise = cam.y - CUTAWAY.eye;
  const [x0, z0] = [o.x - o.w / 2, o.z - o.d / 2];
  // Where the ray is over the footprint.
  let from = 0;
  let to = 1;
  for (const [p, v, lo, hi] of [
    [x, dx, x0, x0 + o.w],
    [z, dz, z0, z0 + o.d],
  ] as const) {
    if (Math.abs(v) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    const [a, b] = [(lo - p) / v, (hi - p) / v];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  if (from >= to) return false;
  const [cw, cd] = [o.w / o.nx, o.d / o.nz];
  const step = (Math.min(cw, cd) * 0.5) / Math.max(1e-6, Math.hypot(dx, dz));
  for (let s = from + 1e-4; s < to; s += step) {
    const i = Math.min(o.nx - 1, Math.max(0, Math.floor((x + dx * s - x0) / cw)));
    const j = Math.min(o.nz - 1, Math.max(0, Math.floor((z + dz * s - z0) / cd)));
    const y = CUTAWAY.eye + rise * s;
    if (o.tops[j * o.nx + i]! > y && y > (o.crown ?? 0)) return true;
  }
  return false;
}

const POINTS: readonly (readonly [number, number, number])[] = CUTAWAY.rings.flatMap(([r, n], ring) =>
  Array.from({ length: n }, (_, k) => {
    const a = ((k + (ring % 2) * 0.5) / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, r] as const;
  }),
);

const _corner = new Vector3();

/** Everything around the survivor that can open, and how far open it is. */
export class Cutaway {
  readonly data = new Float32Array(CUT_SLOTS * SPAN * SPAN).fill(WHOLE);
  readonly texture = new DataTexture(this.data, CUT_SLOTS, SPAN * SPAN, RedFormat, FloatType);
  readonly uniform = { value: this.texture };
  private readonly chunks = new Map<string, Cut[]>();
  private readonly free = new Uint8Array(POINTS.length);

  constructor() {
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** `things[k]` has slot k + 1. */
  add(cx: number, cz: number, things: readonly Openable[]): void {
    const row = wrap(cx) + wrap(cz) * SPAN;
    this.data.fill(WHOLE, row * CUT_SLOTS, (row + 1) * CUT_SLOTS);
    this.texture.needsUpdate = true;
    this.chunks.set(`${cx},${cz}`, things.map((o, k) => ({ ...o, row, slot: k + 1, top: Math.max(...o.tops), open: 0, wanted: false, since: Infinity, fresh: true })));
  }

  drop(cx: number, cz: number): void {
    this.chunks.delete(`${cx},${cz}`);
  }

  /** How open the thing standing at (x, z) is (tests, tools). */
  openAt(x: number, z: number): number {
    for (const list of this.chunks.values()) for (const c of list) if (Math.abs(x - c.x) < c.w / 2 && Math.abs(z - c.z) < c.d / 2) return c.open;
    return 0;
  }

  update(camera: PerspectiveCamera, px: number, pz: number, dt: number): void {
    const cam = _corner.setFromMatrixPosition(camera.matrixWorld).clone();
    const lens = lensBox(camera);
    // Points inside a building are nowhere to be; under a tree one can stand.
    let points = 0;
    POINTS.forEach(([dx, dz], k) => {
      let inside = 0;
      for (const list of this.chunks.values()) for (const c of list) if (c.crown === undefined && Math.abs(px + dx - c.x) < c.w / 2 && Math.abs(pz + dz - c.z) < c.d / 2) inside = 1;
      this.free[k] = 1 - inside;
      points += 1 - inside;
    });
    for (const list of this.chunks.values()) for (const c of list) this.move(c, this.wants(c, cam, lens, px, pz, points), cam.y, dt);
  }

  private wants(c: Cut, cam: Vector3, lens: Box, px: number, pz: number, points: number): boolean {
    if (c.top > lens.y0 && reaches(c, lens)) return true;
    // Only what lies between the points and the camera can be in the way.
    const R = CUTAWAY.rings[CUTAWAY.rings.length - 1]![0];
    if (c.x + c.w / 2 < Math.min(px - R, cam.x) || c.x - c.w / 2 > Math.max(px + R, cam.x) || c.z + c.d / 2 < Math.min(pz - R, cam.z) || c.z - c.d / 2 > Math.max(pz + R, cam.z)) return false;
    const tree = c.crown !== undefined;
    const least = (c.wanted ? CUTAWAY.closeAt : CUTAWAY.openAt) * points;
    const core = tree ? CUTAWAY.tree[c.wanted ? 1 : 0]! : CUTAWAY.core;
    let hidden = 0;
    for (let k = 0; k < POINTS.length; k++) {
      if (!this.free[k]) continue;
      const [dx, dz, r] = POINTS[k]!;
      if (tree && r >= core) return false; // (the rings go outward)
      if (!hides(c, px + dx, pz + dz, cam)) continue;
      if (r < core || ++hidden > least) return true;
    }
    return false;
  }

  private move(c: Cut, wanted: boolean, eye: number, dt: number): void {
    c.since += dt;
    if (wanted !== c.wanted && (c.fresh || c.since >= CUTAWAY.hold)) {
      c.wanted = wanted;
      c.since = 0;
    }
    const goal = c.wanted ? 1 : 0;
    // One that has only just come into the world is already as it should be.
    const open = c.fresh ? goal : c.open + Math.sign(goal - c.open) * Math.min(Math.abs(goal - c.open), dt / CUTAWAY.seconds);
    if (open === c.open && !c.fresh) return;
    c.fresh = false;
    c.open = open;
    this.texture.needsUpdate = true;
    if (c.leaves) {
      this.data[c.row * CUT_SLOTS + c.slot] = open === 0 ? WHOLE : 1 - open;
      return;
    }
    // It is taken down from as high as the camera sees it.
    const from = Math.min(c.top + 0.6, eye * 0.85);
    this.data[c.row * CUT_SLOTS + c.slot] = open === 0 ? WHOLE : from + (CUTAWAY.low - from) * smooth(open);
  }

  dispose(): void {
    this.texture.dispose();
  }
}

/** Does one of the columns stand in the box? */
function reaches(o: Openable, b: Box): boolean {
  const [cw, cd] = [o.w / o.nx, o.d / o.nz];
  const [x0, z0] = [o.x - o.w / 2, o.z - o.d / 2];
  return o.tops.some((top, k) => {
    const x = x0 + (k % o.nx) * cw;
    const z = z0 + Math.floor(k / o.nx) * cd;
    return top > b.y0 && x < b.x1 && x + cw > b.x0 && z < b.z1 && z + cd > b.z0;
  });
}

interface Box {
  x0: number;
  x1: number;
  y0: number;
  z0: number;
  z1: number;
}

/** The space right in front of the camera, which it cannot draw. */
function lensBox(camera: PerspectiveCamera): Box {
  const p = _corner.setFromMatrixPosition(camera.matrixWorld);
  const b: Box = { x0: p.x, x1: p.x, y0: p.y, z0: p.z, z1: p.z };
  const d = camera.near * CUTAWAY.lens;
  const h = Math.tan((camera.fov * Math.PI) / 360) * d;
  const w = h * camera.aspect;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const q = _corner.set(sx * w, sy * h, -d).applyMatrix4(camera.matrixWorld);
      b.x0 = Math.min(b.x0, q.x);
      b.x1 = Math.max(b.x1, q.x);
      b.y0 = Math.min(b.y0, q.y);
      b.z0 = Math.min(b.z0, q.z);
      b.z1 = Math.max(b.z1, q.z);
    }
  }
  return b;
}

/** Cuts a city material at the height of the building each face belongs to. */
export function cutawayPatch(cut: { value: DataTexture }): ShaderPatch {
  return {
    key: 'cutaway',
    apply(shader) {
      shader.uniforms.uCut = cut;
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <common>', 'uniform highp sampler2D uCut;\nflat varying float vCut;\nvarying float vCutY;');
      shader.vertexShader = insertAfter(
        shader.vertexShader,
        '#include <project_vertex>',
        `
{
  int cutCode = int( surf.y + 0.5 );
  ivec2 cutChunk = ivec2( floor( modelMatrix[ 3 ].xz / ${CHUNK_SIZE.toFixed(1)} + 0.5 ) ) & ${SPAN - 1};
  vCut = texelFetch( uCut, ivec2( cutCode & ${CUT_SLOTS - 1}, cutChunk.x + cutChunk.y * ${SPAN} ), 0 ).r;
  vCutY = transformed.y;
  bool cutGone = ( cutCode & 64 ) != 0 && vCut < ${(CUTAWAY.low + 0.005).toFixed(3)};
  if ( cutCode >= 192 ) {
    cutGone = vCityMix.y > vCut;
    vCityMix.y = 0.0;
    vCut = ${WHOLE.toFixed(1)};
  } else if ( ( cutCode & 128 ) != 0 ) {
    // Rooms nobody can see into are not drawn; opened, they stand whole.
    cutGone = vCut > ${(WHOLE / 2).toFixed(1)};
    vCut = ${WHOLE.toFixed(1)};
  }
  if ( cutGone ) gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
}`,
      );
      shader.fragmentShader = insertAfter(shader.fragmentShader, '#include <common>', 'flat varying float vCut;\nvarying float vCutY;');
      shader.fragmentShader = insertAfter(shader.fragmentShader, '#include <clipping_planes_fragment>', 'if ( vCutY > vCut ) discard;');
    },
  };
}

/** The shape of a building as the cutaway needs it. */
export type ShapeOf = (spec: BuildingSpec) => Openable;
