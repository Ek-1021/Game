/** Ground-plane vector. The world is Y-up; gameplay happens on X/Z. */
export interface Vec2 {
  x: number;
  z: number;
}

export function len(x: number, z: number): number {
  return Math.hypot(x, z);
}

export function dist(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(bx - ax, bz - az);
}

export function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
}

/** Writes the normalized (x, z) into out; zero vectors stay zero. */
export function normalizeInto(x: number, z: number, out: Vec2): Vec2 {
  const l = Math.hypot(x, z);
  if (l < 1e-9) {
    out.x = 0;
    out.z = 0;
  } else {
    out.x = x / l;
    out.z = z / l;
  }
  return out;
}

/** Clamps a vector to length <= max (in place). */
export function clampLength(v: Vec2, max: number): Vec2 {
  const l = Math.hypot(v.x, v.z);
  if (l > max && l > 0) {
    v.x = (v.x / l) * max;
    v.z = (v.z / l) * max;
  }
  return v;
}

/** Heading angle (radians) of a direction; 0 = +Z, increasing toward +X. */
export function headingOf(x: number, z: number): number {
  return Math.atan2(x, z);
}

/** Smallest signed difference b - a between two angles, in (-PI, PI]. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Frame-rate independent exponential smoothing factor. */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}
