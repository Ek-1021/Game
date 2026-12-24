import { type BufferGeometry, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { handleChunkRequest, unpackChunk } from '../../../src/render/city-builders';
import { MeshBuilder } from '../../../src/render/city/mesh-builder';
import { drawInStrips, intoStrips, showStrips } from '../../../src/render/city/strips';
import { pieceOf } from '../../../src/render/city/kit';
import { kit } from '../city-stuff';

const SEED = 7;

/** A block as the game gets it: built in the worker's way, then taken apart and put together again. */
function block(cx: number, cz: number) {
  const { response } = handleChunkRequest({ id: 1, cx, cz, seed: SEED }, kit);
  if (!('arrays' in response)) throw new Error(response.error);
  return unpackChunk(response.arrays);
}

/** Every triangle as one number to sort by, whatever its place in the index. */
const triangles = (g: BufferGeometry): string[] => {
  const i = g.index!.array.slice(0, g.index!.count);
  return Array.from({ length: i.length / 3 }, (_, t) => `${i[t * 3]},${i[t * 3 + 1]},${i[t * 3 + 2]}`).sort();
};

const box = (b: MeshBuilder, x: number, z: number) => b.box(x - 1, 0, z - 1, x + 1, 2, z + 1, { layer: 0 });

describe('intoStrips', () => {
  it('changes the order of the triangles, and nothing else', () => {
    const b = new MeshBuilder();
    for (const z of [30, 5, 18, 39, 1, 5]) box(b, 10, z);
    const g = b.build();
    const before = triangles(g);
    intoStrips(g);
    expect(triangles(g)).toEqual(before);
  });

  it('does not mind an empty mesh', () => {
    const g = new MeshBuilder(false, true).build();
    showStrips(new Mesh(g), new PerspectiveCamera());
    expect(g.drawRange.count).toBe(0);
  });

  it('keeps the triangles of the shadows apart from those of the picture', () => {
    const b = new MeshBuilder(false, true);
    for (const z of [30, 5, 18]) box(b, 10, z);
    b.piece(pieceOf(kit, 'sedan'), { x: 5, y: 0, z: 12 });
    b.piece(pieceOf(kit, 'shelf'), { x: 5, y: 0, z: 20, indoors: 1 });
    const g = b.build();
    const [sedan, shelf] = [pieceOf(kit, 'sedan'), pieceOf(kit, 'shelf')];
    const walls = 3 * 12 * 3;
    // Until it is told otherwise it draws the picture, whole.
    expect(g.drawRange).toEqual({ start: 0, count: walls + sedan.indices + shelf.indices });
    expect(g.index!.count - g.drawRange.count).toBe(walls + sedan.shades);
    const moon = new OrthographicCamera(-50, 50, 50, -50, 0.1, 100);
    moon.position.set(10, 60, 20);
    moon.lookAt(10, 0, 20);
    moon.updateMatrixWorld();
    showStrips(new Mesh(g), moon, true);
    expect(g.drawRange).toEqual({ start: walls + sedan.indices + shelf.indices, count: walls + sedan.shades });
  });
});

describe('showStrips', () => {
  const city = [block(0, 0), block(-1, -1), block(1, 0)];
  const cameras = [
    // The game's eye, upright and on its side; the moon's, for the shadows.
    ...[0.5, 1.44].flatMap((aspect) => [-12, 4, 20, 36, 55].map((z) => {
      const c = new PerspectiveCamera(40, aspect, 0.5, 200);
      c.position.set(18, 26, z + 14);
      c.lookAt(18, 0, z);
      return c;
    })),
    ...[6, 30].map((z) => {
      const c = new OrthographicCamera(-16, 16, 16, -16, 0.5, 90);
      c.position.set(2, 40, z - 18);
      c.lookAt(20, 0, z);
      return c;
    }),
  ];

  it('leaves out nothing that is in view', () => {
    const v = new Vector4();
    for (const geo of city) {
      for (const g of [geo.ground, geo.buildings]) {
        const mesh = new Mesh(g);
        const [index, p] = [g.index!.array, g.getAttribute('position')];
        const whole = g.drawRange.count;
        for (const [camera, shadows] of cameras.map((c) => [c, g === geo.buildings && c instanceof OrthographicCamera] as const)) {
          camera.updateMatrixWorld();
          showStrips(mesh, camera, shadows);
          const { start, count } = g.drawRange;
          const [first, end] = shadows ? [whole, index.length] : [0, whole];
          const seen = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
          let missing = 0;
          for (let i = first; i < end; i++) {
            if (i >= start && i < start + count) continue;
            v.set(p.getX(index[i]!), p.getY(index[i]!), p.getZ(index[i]!), 1).applyMatrix4(seen);
            if (Math.abs(v.x) < v.w && Math.abs(v.y) < v.w && Math.abs(v.z) < v.w) missing++;
          }
          expect(missing).toBe(0);
        }
      }
    }
  });

  it('draws a good deal less than the whole block when only a slice is in view', () => {
    const g = city[1]!.buildings;
    const mesh = new Mesh(g);
    const [wide, edge] = [cameras[2]!, cameras[0]!];
    for (const c of [wide, edge]) c.updateMatrixWorld();
    showStrips(mesh, edge);
    expect(g.drawRange.count).toBeLessThan(g.index!.count * 0.5);
    showStrips(mesh, wide);
    expect(g.drawRange.count).toBeGreaterThan(0);
  });

  it('sets the range anew for the picture and for the shadows', () => {
    const b = new MeshBuilder();
    for (let z = 0; z < 40; z += 4) box(b, 10, z);
    const g = b.build();
    intoStrips(g);
    const mesh = new Mesh(g);
    drawInStrips(mesh);
    const eye = (z: number) => {
      const c = new OrthographicCamera(-20, 20, 4, -4, 0.1, 50);
      c.position.set(10, 20, z);
      c.up.set(0, 0, -1);
      c.lookAt(10, 0, z);
      c.updateMatrixWorld();
      return c;
    };
    const none = undefined as never;
    mesh.onBeforeShadow(none, none, none, eye(38), g, none, none);
    const south = { ...g.drawRange };
    mesh.onBeforeRender(none, none, eye(2), g, none, none);
    expect(g.drawRange.start).toBe(0);
    expect(south.start).toBeGreaterThan(g.drawRange.count);
    expect(south.start + south.count).toBe(g.index!.count);
    showStrips(mesh, eye(-50));
    expect(g.drawRange.count).toBe(0);
  });
});
