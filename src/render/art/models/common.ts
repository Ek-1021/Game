import type { BufferGeometry } from 'three';
import { type AOOptions, bakeAO } from '../ao';
import { chamferBox, merge, place, type Vec3 } from '../geo';
import { type AuthoredPart, defineRig, type RigDef } from '../../rig/rig';

/**
 * Bake AO for every part against the whole rest-pose body (so an arm darkens
 * the torso side and the torso darkens the inner arm), then build the rig.
 */
export function bakeRig(parts: AuthoredPart[], opts: AOOptions, apart: [string[], string[]][] = []): RigDef {
  // Parts listed on opposite sides of an `apart` pair never shade each other:
  // the rest pose is not a game pose (hanging forearms sit inside the hips).
  const separated = (a: string, b: string): boolean =>
    apart.some(([x, y]) => (x.includes(a) && y.includes(b)) || (x.includes(b) && y.includes(a)));
  for (const p of parts) {
    const occluders = parts.filter((q) => q !== p && !separated(p.name, q.name)).map((q) => q.geometry);
    bakeAO(p.geometry, { ...opts, occluders });
  }
  return defineRig(parts);
}

/** Merge a part's pieces (model space). */
export function part(name: string, parent: string | null, pivot: AuthoredPart['pivot'], pieces: BufferGeometry[]): AuthoredPart {
  return { name, parent, pivot, geometry: merge(pieces) };
}

/** Place a piece at (x, y, z), optionally rotated (Euler XYZ). */
export function at(g: BufferGeometry, x: number, y: number, z: number, rot?: Vec3): BufferGeometry {
  return place(g, { pos: [x, y, z], ...(rot ? { rot } : {}) });
}


/** 12-triangle box (no bevel) for small details on crowd models. */
export function box(w: number, h: number, d: number, color: number): BufferGeometry {
  return chamferBox(w, h, d, 0, color);
}
