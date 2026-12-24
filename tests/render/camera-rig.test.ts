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

  it('a zoom brings it closer or takes it away, and the run never plays on less ground than at the usual view', async () => {
    const { CameraRig } = await import('../../src/render/camera-rig');
    const usual = new CameraRig();
    usual.resize(16 / 9);
    const close = new CameraRig();
    close.resize(16 / 9, 2);
    expect(close.distance).toBeCloseTo(usual.distance / 2, 6);
    expect(close.view.maxX).toBeCloseTo(usual.view.maxX / 2, 6);
    expect(close.playView).toEqual(usual.view);
    const far = new CameraRig();
    far.resize(16 / 9, 0.7);
    expect(far.view.maxX).toBeGreaterThan(usual.view.maxX);
    expect(far.playView).toEqual(far.view);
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

describe('the end of a pistol round is on screen', () => {
  const SHAPES: [string, number][] = [
    ['phone portrait', 390 / 844],
    ['tall phone portrait', 412 / 915],
    ['tablet portrait', 834 / 1194],
    ['square', 1],
    ['tablet landscape', 1194 / 834],
    ['desktop', 16 / 9],
    ['phone landscape', 915 / 412],
  ];

  /** Largest |NDC| coordinate of the round's last point, over every direction (2° steps). */
  async function worstNdc(aspect: number, runSpeed: number): Promise<number> {
    const { CameraRig } = await import('../../src/render/camera-rig');
    const { PISTOL } = await import('../../src/config/balance');
    const { Vector3 } = await import('three');
    const v = new Vector3();
    let worst = 0;
    for (let deg = 0; deg < 360; deg += 2) {
      const dx = Math.cos((deg * Math.PI) / 180);
      const dz = Math.sin((deg * Math.PI) / 180);
      const rig = new CameraRig();
      rig.resize(aspect);
      rig.snap(0, 0);
      // The survivor runs the way it shoots for 2 s; the camera trails behind.
      let px = 0;
      let pz = 0;
      for (let i = 0; i < 120; i++) {
        px += dx * runSpeed / 60;
        pz += dz * runSpeed / 60;
        rig.update(px, pz, 1 / 60);
      }
      v.set(px + dx * PISTOL.range, PISTOL.shotHeight, pz + dz * PISTOL.range).project(rig.camera);
      worst = Math.max(worst, Math.abs(v.x), Math.abs(v.y));
    }
    return worst;
  }

  it.each(SHAPES)('%s: with the survivor standing still, inside 95% of the screen', async (_name, aspect) => {
    expect(await worstNdc(aspect, 0)).toBeLessThan(0.95);
  });

  it.each(SHAPES)('%s: with the survivor running the way it shoots, still on screen', async (_name, aspect) => {
    const { PLAYER } = await import('../../src/config/balance');
    expect(await worstNdc(aspect, PLAYER.moveSpeed)).toBeLessThan(1);
  });
});
