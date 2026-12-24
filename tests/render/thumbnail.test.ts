import { Box3, BoxGeometry, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { renderModelThumbnail, thumbnailFraming } from '../../src/render/thumbnail';

describe('thumbnailFraming', () => {
  it('fits every corner of the model inside the view, tightly', () => {
    const box = new Box3(new Vector3(-0.02, -0.07, -0.1), new Vector3(0.02, 0.07, 0.1));
    const dir = new Vector3(-0.94, 0.22, 0.26).normalize();
    const fov = 26;
    const margin = 1.05;
    const { target, distance } = thumbnailFraming(box, fov, margin, dir);
    const cam = new PerspectiveCamera(fov, 1, 0.001, 100);
    cam.position.copy(target).addScaledVector(dir, distance);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    let edge = 0;
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const p = new Vector3(x, y, z).project(cam);
          edge = Math.max(edge, Math.abs(p.x), Math.abs(p.y));
        }
    expect(edge).toBeLessThanOrEqual(1);
    // Tight: the widest corner sits at the margin, not far inside it.
    expect(edge).toBeGreaterThan(1 / margin - 0.05);
  });
});

describe('renderModelThumbnail', () => {
  it('returns an empty string where WebGL is not available instead of throwing', () => {
    expect(renderModelThumbnail(new Mesh(new BoxGeometry()), new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1)), 64)).toBe('');
  });
});
