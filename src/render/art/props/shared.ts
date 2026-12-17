/**
 * Helpers shared by the prop generators. Every generator builds in model
 * space: standing on y = 0, facing +Z, centred on its collision footprint.
 */
import type { BufferGeometry } from 'three';
import type { Rng } from '../../../core/rng';
import { computeFlatNormals, hull, jitter, place, type Vec3 } from '../geo';
import type { TriBuilder } from '../tri-builder';

export { at, box } from '../models/common';

export type PropBuilder = (variant: number, rng: Rng, size: number) => BufferGeometry;

/** Shift a geometry so its lowest point sits exactly on y = 0. */
export function grounded(g: BufferGeometry): BufferGeometry {
  g.computeBoundingBox();
  const dy = -g.boundingBox!.min.y;
  return place(g, { pos: [0, dy, 0] });
}

/** Flatten everything below y = 0 onto the ground (bags, bushes, roots sit flat). */
export function clampToGround(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, 0);
  p.needsUpdate = true;
  computeFlatNormals(g);
  return g;
}

/**
 * A faceted stone: the hull of `n` random points in an ellipsoid around
 * (cx, cy, cz), never dipping below the ground.
 */
export function rock(
  rng: Rng,
  centre: Vec3,
  radii: Vec3,
  color: number,
  n = 9,
  roughness = 0,
): BufferGeometry {
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const u = rng.range(-1, 1);
    const a = rng.range(0, Math.PI * 2);
    const s = Math.sqrt(1 - u * u);
    const k = rng.range(0.7, 1);
    pts.push([
      centre[0] + Math.cos(a) * s * radii[0] * k,
      Math.max(0, centre[1] + u * radii[1] * k),
      centre[2] + Math.sin(a) * s * radii[2] * k,
    ]);
  }
  const g = hull(pts, color);
  return roughness > 0 ? jitter(g, roughness, rng) : g;
}

/** Point on the bilinear patch bl-br-tr-tl at (u along bl→br, v along bl→tl). */
export function bilinear(bl: Vec3, br: Vec3, tr: Vec3, tl: Vec3, u: number, v: number): Vec3 {
  const lo = [0, 1, 2].map((i) => bl[i]! + (br[i]! - bl[i]!) * u);
  const hi = [0, 1, 2].map((i) => tl[i]! + (tr[i]! - tl[i]!) * u);
  return [lo[0]! + (hi[0]! - lo[0]!) * v, lo[1]! + (hi[1]! - lo[1]!) * v, lo[2]! + (hi[2]! - lo[2]!) * v];
}

/**
 * A pane (window, panel, stripe) on a planar face given by its corners,
 * covering [u0,u1]×[v0,v1] of it and lifted `lift` metres along `outward`.
 */
export function facePane(
  tb: TriBuilder,
  face: readonly [Vec3, Vec3, Vec3, Vec3],
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  outward: Vec3,
  color: number,
  lift = 0.006,
  glowAmount = 0,
): void {
  const [bl, br, tr, tl] = face;
  const len = Math.hypot(outward[0], outward[1], outward[2]) || 1;
  const o: Vec3 = [(outward[0] / len) * lift, (outward[1] / len) * lift, (outward[2] / len) * lift];
  const lifted = (p: Vec3): Vec3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
  tb.quad(
    lifted(bilinear(bl, br, tr, tl, u0, v0)),
    lifted(bilinear(bl, br, tr, tl, u1, v0)),
    lifted(bilinear(bl, br, tr, tl, u1, v1)),
    lifted(bilinear(bl, br, tr, tl, u0, v1)),
    outward,
    color,
    glowAmount,
  );
}

/** Normal of the plane through a, b, c (not normalised), flipped toward `hint`. */
export function faceNormal(a: Vec3, b: Vec3, c: Vec3, hint: Vec3): Vec3 {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n: Vec3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) n = [-n[0], -n[1], -n[2]];
  return n;
}

/** Points on an arc in the (a, b) plane, from angle t0 to t1. */
export function arc(ca: number, cb: number, r: number, t0: number, t1: number, steps: number, rb = r): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps;
    out.push([ca + Math.cos(t) * r, cb + Math.sin(t) * rb]);
  }
  return out;
}
