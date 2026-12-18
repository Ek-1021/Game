/**
 * Exact collision shapes placed in the world: oriented boxes and circles,
 * each with the height of what it stands for. Bodies are pushed out of them;
 * bullets and spit stop at one only if they pass it lower than its `top`.
 * Pure math, no three.js.
 */
import type { BuildingSpec, PropPlacement } from './city-layout';
import { propShapes } from './prop-shapes';

export interface Collider {
  readonly round: boolean;
  /** Centre, world metres. */
  readonly x: number;
  readonly z: number;
  /** Box half extents along its own axes (unused for circles). */
  readonly hx: number;
  readonly hz: number;
  /** Circle radius; for a box, the radius of the circle around it. */
  readonly r: number;
  /**
   * Cos and sin of the rotation about Y, as three.js turns a model: the box's
   * own X axis points along (cos, -sin) in the world and its Z axis along (sin, cos).
   */
  readonly cos: number;
  readonly sin: number;
  /** Height of the highest point over the shape (m above the ground). */
  readonly top: number;
  /** Scratch mark so a query visits each collider once. */
  stamp: number;
}

/** No building the art draws is lower than this (m); nothing that flies goes that high. */
export const BUILDING_TOP = 4.5;
/** Building walls stand out of their footprint by this much (cornices, sills; measured on the art). */
export const BUILDING_OVERHANG = 0.1;

/** An oriented box; also used for the supply crate, which moves in and out of the world. */
export function box(x: number, z: number, hx: number, hz: number, rot: number, top: number): Collider {
  return { round: false, x, z, hx, hz, r: Math.hypot(hx, hz), cos: Math.cos(rot), sin: Math.sin(rot), top, stamp: 0 };
}

function circle(x: number, z: number, r: number, top: number): Collider {
  return { round: true, x, z, hx: r, hz: r, r, cos: 1, sin: 0, top, stamp: 0 };
}

/** The colliders of one placed prop (none for decals, cones, bushes and debris). */
export function propColliders(p: PropPlacement): Collider[] {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  const out: Collider[] = [];
  for (const sh of propShapes(p.type, p.variant, p.scale)) {
    const x = p.x + c * sh.ox + s * sh.oz;
    const z = p.z - s * sh.ox + c * sh.oz;
    out.push(sh.kind === 'circle' ? circle(x, z, sh.r, sh.top) : box(x, z, sh.hx, sh.hz, p.rot, sh.top));
  }
  return out;
}

export function buildingCollider(b: BuildingSpec): Collider {
  return box(b.x, b.z, b.w / 2 + BUILDING_OVERHANG, b.d / 2 + BUILDING_OVERHANG, 0, BUILDING_TOP);
}

/** Axis-aligned bounds [minX, minZ, maxX, maxZ]. */
export function bounds(c: Collider): [number, number, number, number] {
  if (c.round) return [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r];
  const ex = Math.abs(c.cos) * c.hx + Math.abs(c.sin) * c.hz;
  const ez = Math.abs(c.sin) * c.hx + Math.abs(c.cos) * c.hz;
  return [c.x - ex, c.z - ez, c.x + ex, c.z + ez];
}

/** Moves a collider (used to keep a prop inside its chunk). */
export function shifted(c: Collider, dx: number, dz: number): Collider {
  return { ...c, x: c.x + dx, z: c.z + dz, stamp: 0 };
}

/** True if the collider overlaps the axis-aligned rect [x0,x1]×[z0,z1] (touching counts). */
export function overlapsRect(c: Collider, x0: number, z0: number, x1: number, z1: number): boolean {
  if (c.round) {
    const nx = Math.max(x0, Math.min(c.x, x1));
    const nz = Math.max(z0, Math.min(c.z, z1));
    return (c.x - nx) ** 2 + (c.z - nz) ** 2 <= c.r * c.r;
  }
  const [bx0, bz0, bx1, bz1] = bounds(c);
  if (bx1 < x0 || bx0 > x1 || bz1 < z0 || bz0 > z1) return false;
  // Separating axes of the box: project the rect's corners on the box's own axes.
  const cx = (x0 + x1) / 2 - c.x;
  const cz = (z0 + z1) / 2 - c.z;
  const ex = (x1 - x0) / 2;
  const ez = (z1 - z0) / 2;
  // Box X axis (cos, -sin), Z axis (sin, cos).
  const pX = Math.abs(cx * c.cos - cz * c.sin);
  const rX = ex * Math.abs(c.cos) + ez * Math.abs(c.sin);
  if (pX > c.hx + rX) return false;
  const pZ = Math.abs(cx * c.sin + cz * c.cos);
  const rZ = ex * Math.abs(c.sin) + ez * Math.abs(c.cos);
  return pZ <= c.hz + rZ;
}

/** Signed distance from (x, z) to the collider's outline (negative inside). */
export function distanceTo(c: Collider, x: number, z: number): number {
  const dx = x - c.x;
  const dz = z - c.z;
  if (c.round) return Math.hypot(dx, dz) - c.r;
  const lx = Math.abs(c.cos * dx - c.sin * dz) - c.hx;
  const lz = Math.abs(c.sin * dx + c.cos * dz) - c.hz;
  const out = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
  return out > 0 ? out : Math.max(lx, lz);
}

/**
 * Pushes a circle of radius `r` at p out of the collider. Mutates p; returns
 * true if it moved.
 */
export function pushOut(c: Collider, p: { x: number; z: number }, r: number): boolean {
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  if (c.round) {
    const min = c.r + r;
    const d2 = dx * dx + dz * dz;
    if (d2 >= min * min) return false;
    const d = Math.sqrt(d2);
    if (d < 1e-9) {
      p.x = c.x + min;
      return true;
    }
    p.x = c.x + (dx / d) * min;
    p.z = c.z + (dz / d) * min;
    return true;
  }
  let lx = c.cos * dx - c.sin * dz;
  let lz = c.sin * dx + c.cos * dz;
  const qx = Math.max(-c.hx, Math.min(lx, c.hx));
  const qz = Math.max(-c.hz, Math.min(lz, c.hz));
  const ox = lx - qx;
  const oz = lz - qz;
  const d2 = ox * ox + oz * oz;
  if (d2 > 1e-18) {
    if (d2 >= r * r) return false;
    const d = Math.sqrt(d2);
    lx = qx + (ox / d) * r;
    lz = qz + (oz / d) * r;
  } else {
    // Centre inside the box: leave through the nearest side.
    const px = c.hx - Math.abs(lx);
    const pz = c.hz - Math.abs(lz);
    if (px < pz) lx = (lx < 0 ? -1 : 1) * (c.hx + r);
    else lz = (lz < 0 ? -1 : 1) * (c.hz + r);
  }
  p.x = c.x + c.cos * lx + c.sin * lz;
  p.z = c.z - c.sin * lx + c.cos * lz;
  return true;
}

/**
 * Where the segment a→b is over the collider's footprint: [tIn, tOut] as
 * fractions of the segment, or null if it misses.
 */
export function segmentSpan(c: Collider, ax: number, az: number, bx: number, bz: number): [number, number] | null {
  let px = ax - c.x;
  let pz = az - c.z;
  let dx = bx - ax;
  let dz = bz - az;
  if (c.round) {
    const A = dx * dx + dz * dz;
    const B = px * dx + pz * dz;
    const C = px * px + pz * pz - c.r * c.r;
    if (A < 1e-18) return C <= 0 ? [0, 0] : null;
    const disc = B * B - A * C;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    const t0 = Math.max(0, (-B - sq) / A);
    const t1 = Math.min(1, (-B + sq) / A);
    return t0 <= t1 ? [t0, t1] : null;
  }
  // Into the box's own frame, then clip against its slab on each axis.
  const lpx = c.cos * px - c.sin * pz;
  const lpz = c.sin * px + c.cos * pz;
  const ldx = c.cos * dx - c.sin * dz;
  const ldz = c.sin * dx + c.cos * dz;
  px = lpx;
  pz = lpz;
  dx = ldx;
  dz = ldz;
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, h] of [
    [px, dx, c.hx],
    [pz, dz, c.hz],
  ] as const) {
    if (Math.abs(d) < 1e-12) {
      if (p < -h || p > h) return null;
      continue;
    }
    let ta = (-h - p) / d;
    let tb = (h - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

/**
 * Height of a projectile along a segment, as h(t) = h0 + h1 t + h2 t² for
 * t in 0..1. A bullet flies level (h1 = h2 = 0); spit follows an arc (h2 ≤ 0).
 */
export interface Flight {
  readonly h0: number;
  readonly h1: number;
  readonly h2: number;
}

/** Walk level: everything blocks it (direct paths for walkers). */
export const AT_GROUND: Flight = { h0: 0, h1: 0, h2: 0 };

export function level(h: number): Flight {
  return { h0: h, h1: 0, h2: 0 };
}

/**
 * First fraction of the segment a→b at which it is inside the collider and
 * lower than its top, or Infinity. The flight's height is concave, so over a
 * span it is lowest at one end.
 */
export function blockAlong(c: Collider, ax: number, az: number, bx: number, bz: number, f: Flight): number {
  const span = segmentSpan(c, ax, az, bx, bz);
  if (!span) return Infinity;
  const [t0, t1] = span;
  const h = (t: number) => f.h0 + f.h1 * t + f.h2 * t * t;
  if (h(t0) < c.top) return t0;
  if (h(t1) >= c.top) return Infinity;
  // Comes down through the top inside the span: the later root of h(t) = top.
  if (Math.abs(f.h2) < 1e-12) return Math.min(t1, Math.max(t0, (c.top - f.h0) / f.h1));
  const disc = f.h1 * f.h1 - 4 * f.h2 * (f.h0 - c.top);
  const sq = Math.sqrt(Math.max(0, disc));
  const ra = (-f.h1 + sq) / (2 * f.h2);
  const rb = (-f.h1 - sq) / (2 * f.h2);
  return Math.min(t1, Math.max(t0, Math.max(ra, rb)));
}
