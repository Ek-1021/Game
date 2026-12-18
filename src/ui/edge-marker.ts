/**
 * Where an off-screen target's marker goes (the supply crate, U2). Pure page
 * geometry. The ground line from the survivor to the crate stays a straight
 * line on the page, so the marker sits where that line leaves the safe area;
 * its direction is taken from a point one step from the survivor toward the
 * crate, which is always in front of the camera even when the crate is not.
 */

export interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Placement {
  /** Page pixels. */
  x: number;
  y: number;
  /** Page angle toward the target (radians, 0 = right, π/2 = down). */
  angle: number;
  /** True when the target itself is in the safe area and the marker sits on it. */
  onScreen: boolean;
}

interface Point {
  x: number;
  y: number;
}

/**
 * @param origin the survivor on the page
 * @param toward a point on the page one step from the survivor toward the target
 * @param target the target on the page, or null if it cannot be projected
 */
export function placeMarker(
  origin: Point,
  toward: Point,
  target: Point | null,
  w: number,
  h: number,
  inset: Inset,
): Placement {
  const x0 = inset.left;
  const x1 = w - inset.right;
  const y0 = inset.top;
  const y1 = h - inset.bottom;

  let dx = toward.x - origin.x;
  let dy = toward.y - origin.y;
  let l = Math.hypot(dx, dy);
  if (l < 1e-9 && target) {
    dx = target.x - origin.x;
    dy = target.y - origin.y;
    l = Math.hypot(dx, dy);
  }
  if (l < 1e-9) {
    dx = 0;
    dy = 1;
    l = 1;
  }
  dx /= l;
  dy /= l;
  const angle = Math.atan2(dy, dx);

  if (target && target.x >= x0 && target.x <= x1 && target.y >= y0 && target.y <= y1) {
    return { x: target.x, y: target.y, angle, onScreen: true };
  }

  const ox = Math.min(x1, Math.max(x0, origin.x));
  const oy = Math.min(y1, Math.max(y0, origin.y));
  let t = Infinity;
  if (dx > 1e-12) t = Math.min(t, (x1 - ox) / dx);
  if (dx < -1e-12) t = Math.min(t, (x0 - ox) / dx);
  if (dy > 1e-12) t = Math.min(t, (y1 - oy) / dy);
  if (dy < -1e-12) t = Math.min(t, (y0 - oy) / dy);
  if (!Number.isFinite(t)) t = 0;
  return { x: ox + dx * t, y: oy + dy * t, angle, onScreen: false };
}
