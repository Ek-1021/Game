import { describe, expect, it } from 'vitest';
import { boundingBox, cameraDistanceForRadius, inscribedRadius, visibleGround } from '../../src/render/camera-math';

describe('camera framing', () => {
  it('pulls back further in portrait than in landscape for the same radius', () => {
    expect(cameraDistanceForRadius(16, 40, 0.5, 58)).toBeGreaterThan(cameraDistanceForRadius(16, 40, 2, 58));
  });

  it('keeps a circle of the requested radius on screen in every orientation', () => {
    for (const aspect of [0.46, 0.75, 1, 1.6, 2.2]) {
      const d = cameraDistanceForRadius(10, 40, aspect, 58);
      const ground = visibleGround(d, 40, aspect, 58);
      expect(inscribedRadius(ground)).toBeGreaterThanOrEqual(10 - 1e-3);
      expect(inscribedRadius(ground)).toBeLessThan(10.05);
    }
  });

  it('reports the visible ground box around the target (far side is up-screen, -Z)', () => {
    const d = cameraDistanceForRadius(10, 40, 1.78, 58);
    const box = boundingBox(visibleGround(d, 40, 1.78, 58));
    expect(box.minZ).toBeLessThan(-10);
    expect(box.maxZ).toBeGreaterThan(9.99);
    expect(-box.minZ).toBeGreaterThan(box.maxZ);
    expect(box.maxX).toBeCloseTo(-box.minX, 6);
    expect(box.maxX).toBeGreaterThan(10);
  });
});

describe('CameraRig', () => {
  it('sits south of and above the target and looks at it (yaw 0)', async () => {
    const { CameraRig } = await import('../../src/render/camera-rig');
    const rig = new CameraRig();
    rig.resize(16 / 9);
    rig.snap(20, 20);
    rig.update(20, 20, 1 / 60);
    const c = rig.camera.position;
    expect(c.x).toBeCloseTo(20, 6);
    expect(c.z).toBeGreaterThan(20);
    expect(c.y).toBeGreaterThan(10);
    const dir = rig.camera.getWorldDirection(c.clone());
    expect(dir.z).toBeLessThan(0);
    expect(dir.y).toBeLessThan(0);
  });

  it('shake fades out completely', async () => {
    const { CameraRig } = await import('../../src/render/camera-rig');
    const rig = new CameraRig();
    rig.resize(1);
    rig.snap(0, 0);
    rig.update(0, 0, 1 / 60);
    const rest = rig.camera.position.clone();
    rig.shake(1);
    rig.update(0, 0, 1 / 60);
    expect(rig.camera.position.distanceTo(rest)).toBeGreaterThan(0);
    for (let i = 0; i < 240; i++) rig.update(0, 0, 1 / 60);
    expect(rig.camera.position.distanceTo(rest)).toBeLessThan(1e-6);
  });

  it('maps the screen centre to the followed ground point', async () => {
    const { CameraRig } = await import('../../src/render/camera-rig');
    const rig = new CameraRig();
    rig.resize(1.5);
    rig.snap(5, -3);
    rig.update(5, -3, 1 / 60);
    const g = rig.aimPointAtNdc(0, 0);
    expect(g?.x).toBeCloseTo(5, 4);
    expect(g?.z).toBeCloseTo(-3, 4);
  });
});
