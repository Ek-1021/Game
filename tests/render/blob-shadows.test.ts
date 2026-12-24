import { Matrix4, type MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BlobShadows } from '../../src/render/fx/blob-shadows';

describe('BlobShadows', () => {
  it('lays one flat disc per caster, sized by its radius', () => {
    const blobs = new BlobShadows(4);
    blobs.begin();
    blobs.add(2, -3, 0.5);
    blobs.add(0, 0, 1.2);
    blobs.end();
    expect(blobs.mesh.count).toBe(2);
    const m = new Matrix4();
    blobs.mesh.getMatrixAt(1, m);
    const pos = new Vector3();
    const scale = new Vector3();
    m.decompose(pos, new Quaternion(), scale);
    expect(scale.x).toBeCloseTo(2.4);
    expect(scale.z).toBeCloseTo(2.4);
    blobs.mesh.getMatrixAt(0, m);
    pos.setFromMatrixPosition(m);
    expect(pos.x).toBeCloseTo(2);
    expect(pos.z).toBeCloseTo(-3);
    expect(pos.y).toBeGreaterThan(0);
    expect(pos.y).toBeLessThan(0.05);
  });

  it('fades the disc out toward its rim in the channel three.js reads for alphaMap (green)', () => {
    const blobs = new BlobShadows(1);
    const tex = (blobs.mesh.material as MeshBasicMaterial).alphaMap!;
    const { data, width, height } = tex.image as { data: Uint8Array; width: number; height: number };
    const green = (x: number, y: number) => data[(y * width + x) * 4 + 1]!;
    expect(green(width >> 1, height >> 1)).toBeGreaterThan(200);
    expect(green(0, 0)).toBe(0);
    expect(green(width - 1, height >> 1)).toBeLessThan(40);
  });
});
