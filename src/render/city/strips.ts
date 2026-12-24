/**
 * Draws only the part of a block that is in view.
 *
 * A block is one mesh of 40 m, and the picture shows a slice of it: without
 * this the graphics card works on all its triangles, twice with shadows. So
 * the triangles are sorted into strips from north to south, each with the box
 * it fills, and before a mesh is drawn (for the picture or for the shadows)
 * its range is set from the first strip in view to the last. That costs no
 * further draw calls.
 *
 * What throws shadows has a second, coarser list of triangles for them at the
 * end of its index (mesh-builder.ts), sorted in the same way.
 *
 * Only for meshes whose triangles may be drawn in any order: not the marks,
 * which are laid one over another.
 */
import { Box3, type BufferGeometry, type Camera, Frustum, Matrix4, type Mesh } from 'three';

export const STRIPS = 10;
/** Numbers kept per strip: first index, how many, and its box (least x, y, z, most x, y, z). */
const KEPT = 8;

/** The strips of the picture, then those of the shadows, if it throws any. */
export type Strips = Float32Array;

type Index = Uint16Array | Uint32Array;

/** Sorts index[from, to) by strip, and writes the strips to `out`. */
function sortPart(index: Index, from: number, to: number, p: ArrayLike<number>, out: Float32Array): void {
  const triangles = (to - from) / 3;
  const middle = (t: number) => (p[index[from + t * 3]! * 3 + 2]! + p[index[from + t * 3 + 1]! * 3 + 2]! + p[index[from + t * 3 + 2]! * 3 + 2]!) / 3;
  let lo = Infinity;
  let hi = -Infinity;
  for (let t = 0; t < triangles; t++) {
    const z = middle(t);
    lo = Math.min(lo, z);
    hi = Math.max(hi, z);
  }
  const k = hi > lo ? STRIPS / (hi - lo) : 0;
  const strip = new Uint8Array(triangles);
  const counts = new Uint32Array(STRIPS);
  for (let t = 0; t < triangles; t++) counts[(strip[t] = Math.min(STRIPS - 1, Math.floor((middle(t) - lo) * k)))]!++;

  const next = new Uint32Array(STRIPS);
  for (let s = 0, first = from; s < STRIPS; s++) {
    next[s] = first;
    out.set([first, counts[s]! * 3, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], s * KEPT);
    first += counts[s]! * 3;
  }
  const old = index.slice(from, to);
  for (let t = 0; t < triangles; t++) {
    const s = strip[t]!;
    for (let c = 0; c < 3; c++) {
      const v = old[t * 3 + c]!;
      index[next[s]!++] = v;
      for (let a = 0; a < 3; a++) {
        const x = p[v * 3 + a]!;
        const at = s * KEPT + 2 + a;
        if (x < out[at]!) out[at] = x;
        if (x > out[at + 3]!) out[at + 3] = x;
      }
    }
  }
}

/** Sorts the triangles into strips; the last `shades` numbers of the index are the shadows'. Writes `userData.strips`. */
export function intoStrips(g: BufferGeometry, shades = 0): void {
  const index = g.index!.array as Index;
  const p = g.getAttribute('position').array;
  const seen = index.length - shades;
  const strips = new Float32Array(STRIPS * KEPT * (shades > 0 ? 2 : 1));
  sortPart(index, 0, seen, p, strips.subarray(0, STRIPS * KEPT));
  if (shades > 0) sortPart(index, seen, index.length, p, strips.subarray(STRIPS * KEPT));
  useStrips(g, strips);
}

/** Hands a geometry its strips. Until a camera chooses among them, it draws the whole picture. */
export function useStrips(g: BufferGeometry, strips: Strips): void {
  g.userData.strips = strips;
  const last = (STRIPS - 1) * KEPT;
  g.setDrawRange(0, strips[last]! + strips[last + 1]!);
}

const frustum = new Frustum();
const matrix = new Matrix4();
const box = new Box3();

/** Sets the mesh's range to the strips `camera` can see: those of the picture, or of the shadows. */
export function showStrips(mesh: Mesh, camera: Camera, shadows = false): void {
  const strips = mesh.geometry.userData.strips as Strips | undefined;
  if (!strips) return;
  matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(matrix, camera.coordinateSystem, camera.reversedDepth);
  const own = STRIPS * KEPT;
  const part = shadows && strips.length > own ? own : 0;
  let from = Infinity;
  let to = 0;
  for (let at = part; at < part + own; at += KEPT) {
    const count = strips[at + 1]!;
    if (count === 0) continue;
    box.min.fromArray(strips, at + 2);
    box.max.fromArray(strips, at + 5);
    if (!frustum.intersectsBox(box.applyMatrix4(mesh.matrixWorld))) continue;
    from = Math.min(from, strips[at]!);
    to = Math.max(to, strips[at]! + count);
  }
  if (to > 0) mesh.geometry.setDrawRange(from, to - from);
  else mesh.geometry.setDrawRange(0, 0);
}

/** From now on the mesh draws its strips in view, in the picture and in the shadows. */
export function drawInStrips(mesh: Mesh): void {
  mesh.onBeforeRender = (_renderer, _scene, camera) => showStrips(mesh, camera);
  mesh.onBeforeShadow = (_renderer, _object, _camera, shadowCamera) => showStrips(mesh, shadowCamera, true);
}
