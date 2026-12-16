/**
 * Turns a screen-space direction (x right, y down) into a world direction on
 * the ground. At yaw 0 the camera looks north: screen up is world −Z and
 * screen right is world +X. The camera rig uses the same convention.
 */
export function screenToWorld(sx: number, sy: number, yawRad: number): { x: number; z: number } {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return { x: sx * c - sy * s, z: sx * s + sy * c };
}
