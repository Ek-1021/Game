/**
 * Developer overlay (?debug, C key): the collision shapes around the survivor
 * drawn as outlines at the ground and at each shape's top, so the shapes can
 * be checked against the art they stand for.
 */
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, type Scene } from 'three';
import type { AppSystem, FrameContext } from '../app/app';
import { PAL } from '../config/palette';
import { CHUNK_SIZE } from '../sim/city-layout';
import type { Collider } from '../sim/colliders';
import type { WorldMap } from '../sim/world-map';

/** Height of the ground ring (just above the street so it is not hidden in it). */
export const OUTLINE_GROUND_Y = 0.03;
/** Sides of the polygon a circle is drawn as. */
const CIRCLE_SIDES = 24;
/** Shapes this far around the survivor are drawn (m). */
const RADIUS = 24;
/** The outlines are rebuilt once the survivor has moved this far (m). */
const REBUILD_STEP = 4;

/** Pushes line segments (vertex pairs, x y z each) outlining `c` at the ground and at its top. */
export function colliderOutline(c: Collider, out: number[]): void {
  const pts: [number, number][] = [];
  if (c.round) {
    for (let i = 0; i < CIRCLE_SIDES; i++) {
      const a = (i / CIRCLE_SIDES) * Math.PI * 2;
      pts.push([c.x + Math.cos(a) * c.r, c.z + Math.sin(a) * c.r]);
    }
  } else {
    // The box's own X axis is (cos, -sin) in the world, its Z axis (sin, cos).
    for (const [sx, sz] of [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ] as const) {
      const lx = sx * c.hx;
      const lz = sz * c.hz;
      pts.push([c.x + c.cos * lx + c.sin * lz, c.z - c.sin * lx + c.cos * lz]);
    }
  }
  for (const y of [OUTLINE_GROUND_Y, c.top]) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as [number, number];
      const b = pts[(i + 1) % pts.length] as [number, number];
      out.push(a[0], y, a[1], b[0], y, b[1]);
    }
  }
  // Four uprights join the rings.
  const step = pts.length / 4;
  for (let k = 0; k < 4; k++) {
    const a = pts[k * step] as [number, number];
    out.push(a[0], OUTLINE_GROUND_Y, a[1], a[0], c.top, a[1]);
  }
}

/** Every collider whose shape reaches within `r` of (x, z), each once. */
export function collidersNear(map: WorldMap, x: number, z: number, r: number): Collider[] {
  const found: Collider[] = [];
  for (let cz = Math.floor((z - r) / CHUNK_SIZE); cz <= Math.floor((z + r) / CHUNK_SIZE); cz++) {
    for (let cx = Math.floor((x - r) / CHUNK_SIZE); cx <= Math.floor((x + r) / CHUNK_SIZE); cx++) {
      for (const c of map.chunk(cx, cz).colliders) if (Math.hypot(c.x - x, c.z - z) - c.r <= r) found.push(c);
    }
  }
  return found;
}

/** Draws the outlines while switched on; costs nothing while off. */
export class ColliderOverlay implements AppSystem {
  private readonly lines: LineSegments;
  private builtX = Number.NaN;
  private builtZ = Number.NaN;
  private map: WorldMap | null = null;
  on = false;

  constructor(scene: Scene) {
    this.lines = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: PAL.debugCollider, depthTest: false }));
    this.lines.renderOrder = 999;
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
  }

  toggle(): void {
    this.on = !this.on;
    this.builtX = Number.NaN;
  }

  frame(ctx: FrameContext): void {
    this.lines.visible = this.on;
    if (!this.on) return;
    const p = ctx.run.player;
    if (this.map === ctx.run.map && Math.hypot(p.x - this.builtX, p.z - this.builtZ) < REBUILD_STEP) return;
    this.map = ctx.run.map;
    this.builtX = p.x;
    this.builtZ = p.z;
    const pos: number[] = [];
    for (const c of collidersNear(ctx.run.map, p.x, p.z, RADIUS)) colliderOutline(c, pos);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    this.lines.geometry.dispose();
    this.lines.geometry = geo;
  }
}
