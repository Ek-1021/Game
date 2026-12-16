/**
 * Baked per-vertex ambient occlusion. Flat-shaded low poly reads as plastic
 * without it; with it, armpits, the gap under a car, the base of a wall and
 * the corners of a window recess get the soft darkening that makes a model
 * feel solid. It is baked once at build time into the vertex colours, so it
 * costs nothing per frame.
 */
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export interface AOOptions {
  /** Rays per vertex (cosine-weighted hemisphere). */
  samples?: number;
  /** Occluders farther than this do not darken. Model units (metres). */
  distance?: number;
  /** 0 = no effect, 1 = fully occluded vertices go black. */
  strength?: number;
  /** A ground plane at this height also occludes (feet, car bellies). */
  groundY?: number | null;
  /** Extra geometry (same space) that casts occlusion but is not shaded. */
  occluders?: BufferGeometry[];
  /** Ray start offset along the normal, avoids self-hits. */
  bias?: number;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Deterministic cosine-weighted directions around +Y. */
function hemisphere(samples: number): Vector3[] {
  const dirs: Vector3[] = [];
  for (let i = 0; i < samples; i++) {
    const u = (i + 0.5) / samples;
    const r = Math.sqrt(u);
    const phi = i * GOLDEN_ANGLE;
    dirs.push(new Vector3(r * Math.cos(phi), Math.sqrt(1 - u), r * Math.sin(phi)));
  }
  return dirs;
}

function positionsOnly(geos: BufferGeometry[]): BufferGeometry {
  let total = 0;
  for (const g of geos) total += g.getAttribute('position').count;
  const arr = new Float32Array(total * 3);
  let offset = 0;
  for (const g of geos) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      arr[offset++] = p.getX(i);
      arr[offset++] = p.getY(i);
      arr[offset++] = p.getZ(i);
    }
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(arr, 3));
  return out;
}

/**
 * Darken `geo`'s vertex colours in place by how enclosed each vertex is.
 * Vertices with glow > 0 are left alone (lights do not sit in shadow).
 * Calling it twice compounds the effect — bake once per model.
 */
export function bakeAO(geo: BufferGeometry, opts: AOOptions = {}): void {
  const samples = opts.samples ?? 24;
  const distance = opts.distance ?? 0.5;
  const strength = opts.strength ?? 0.85;
  const groundY = opts.groundY ?? null;
  const bias = opts.bias ?? 0.002;

  const occluder = positionsOnly([geo, ...(opts.occluders ?? [])]);
  const bvh = new MeshBVH(occluder, { verbose: false });
  const dirs = hemisphere(samples);

  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const col = geo.getAttribute('color');
  const glw = geo.getAttribute('glow');

  const cache = new Map<string, number>();
  const p = new Vector3();
  const n = new Vector3();
  const t = new Vector3();
  const bt = new Vector3();
  const ray = new Ray();
  const helper = new Vector3();

  for (let i = 0; i < pos.count; i++) {
    if (glw && glw.getX(i) > 0) continue;
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nrm, i);
    const key =
      `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}|` +
      `${Math.round(n.x * 100)},${Math.round(n.y * 100)},${Math.round(n.z * 100)}`;
    let factor = cache.get(key);
    if (factor === undefined) {
      // tangent frame around the normal
      helper.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0);
      t.crossVectors(helper, n).normalize();
      bt.crossVectors(n, t);
      let occlusion = 0;
      for (const d of dirs) {
        ray.direction.set(0, 0, 0).addScaledVector(t, d.x).addScaledVector(n, d.y).addScaledVector(bt, d.z);
        // Start 2·bias off the surface and one bias step back along the ray:
        // the vertex's own (convex) face stays behind the ray, while a surface
        // that merely touches the vertex (a wall on a floor) is still hit.
        ray.origin.copy(p).addScaledVector(n, 2 * bias).addScaledVector(ray.direction, -bias);
        let hitT = Infinity;
        const hit = bvh.raycastFirst(ray, DoubleSide, 0, distance + bias);
        if (hit) hitT = Math.max(0, hit.distance - bias);
        if (groundY !== null && ray.direction.y < -1e-6) {
          // origin under the plane (float drift on a vertex at groundY) → blocked at once
          const g = Math.max(0, (groundY - ray.origin.y) / ray.direction.y - bias);
          if (g < hitT) hitT = g;
        }
        if (hitT < distance) occlusion += 1 - hitT / distance;
      }
      const ao = 1 - occlusion / samples;
      factor = 1 - strength * (1 - ao);
      cache.set(key, factor);
    }
    col.setXYZ(i, col.getX(i) * factor, col.getY(i) * factor, col.getZ(i) * factor);
  }
  col.needsUpdate = true;
  occluder.dispose();
}
