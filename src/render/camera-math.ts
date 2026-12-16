import type { ViewBox } from '../config/balance';

const DEG = Math.PI / 180;

/** A ground-plane point relative to the camera target (x right, z toward the viewer). */
export interface GroundPoint {
  x: number;
  z: number;
}

/**
 * Where the four frustum corner rays meet the ground, for a camera at
 * `distance` from its target, looking down at `pitchDeg` (yaw 0: looking
 * toward −Z). Order: near-left, near-right, far-right, far-left. Rays above
 * the horizon are clipped to a far distance.
 */
export function visibleGround(distance: number, fovDeg: number, aspect: number, pitchDeg: number): GroundPoint[] {
  const pitch = pitchDeg * DEG;
  const tv = Math.tan((fovDeg * DEG) / 2);
  const th = tv * aspect;
  const camY = distance * Math.sin(pitch);
  const camZ = distance * Math.cos(pitch);
  // Camera basis (yaw 0): forward f, right r, up u.
  const f = { x: 0, y: -Math.sin(pitch), z: -Math.cos(pitch) };
  const u = { x: 0, y: Math.cos(pitch), z: -Math.sin(pitch) };
  const out: GroundPoint[] = [];
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as [number, number][]) {
    const dx = sx * th;
    const dy = f.y + u.y * sy * tv;
    const dz = f.z + u.z * sy * tv;
    // Ray: cam + t·d; ground at y = 0.
    const t = dy < -1e-4 ? camY / -dy : (distance * 20) / Math.hypot(dx, dy, dz);
    out.push({ x: dx * t, z: camZ + dz * t });
  }
  return out;
}

/** Radius of the largest circle around the target that fits inside the visible ground. */
export function inscribedRadius(poly: readonly GroundPoint[]): number {
  let r = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as GroundPoint;
    const b = poly[(i + 1) % poly.length] as GroundPoint;
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len = Math.hypot(ex, ez) || 1;
    // Distance from the origin to the edge's line.
    r = Math.min(r, Math.abs(a.x * ez - a.z * ex) / len);
  }
  return r;
}

export function boundingBox(poly: readonly GroundPoint[]): ViewBox {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * Camera distance at which a ground circle of `radius` around the target
 * just fits on screen, whatever the aspect ratio (portrait pulls back).
 */
export function cameraDistanceForRadius(radius: number, fovDeg: number, aspect: number, pitchDeg: number): number {
  let lo = 0.1;
  let hi = 2000;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (inscribedRadius(visibleGround(mid, fovDeg, aspect, pitchDeg)) >= radius) hi = mid;
    else lo = mid;
  }
  return hi;
}
