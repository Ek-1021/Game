import { Color, Matrix4, type MeshStandardMaterial, Scene, ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { RUN } from '../../src/config/balance';
import { CHARACTER_VIEW, GameView, runnerHidden } from '../../src/render/game-view';
import { flashPatch, ghostPatch } from '../../src/render/art/material';
import { SIDEWALK_Y } from '../../src/render/art/ground';
import { QUALITY } from '../../src/render/quality';
import { Run } from '../../src/sim/run';

function ctx(run: Run, alpha = 1, quality = QUALITY.high): FrameContext {
  return { run, alpha, dt: RUN.fixedDt, time: 0, screen: 'playing', quality } as unknown as FrameContext;
}

describe('GameView', () => {
  const scene = new Scene();
  const view = new GameView(scene, QUALITY.high);

  it('draws every zombie in its crowd, corpses included, and the boss on its own', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    run.spawnEnemy('walker', 3, 0);
    run.spawnEnemy('walker', -3, 0);
    const dead = run.spawnEnemy('walker', 0, 3);
    run.spawnEnemy('spitter', 5, 5);
    run.spawnEnemy('spitter', -5, 5);
    run.spawnEnemy('boss', 0, -6);
    run.killEnemy(dead, 0, 1);
    view.frame(ctx(run));
    expect(view.walkers.count).toBe(3);
    expect(view.spitters.count).toBe(2);
    expect(view.bosses.count).toBe(1);
    // one blob per zombie plus the survivor
    expect(view.blobs.mesh.count).toBe(7);
  });

  it('interpolates the survivor between simulation steps and forgets vanished zombies', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    run.spawnEnemy('walker', 3, 0);
    view.frame(ctx(run));
    expect(view.trackedEnemies()).toBe(1);
    run.player.prevX = 0;
    run.player.x = 1;
    run.enemies.length = 0;
    view.frame(ctx(run, 0.5));
    expect(view.survivor.position.x).toBeCloseTo(0.5);
    expect(view.trackedEnemies()).toBe(0);
  });

  it('kicks the survivor recoil on a shot and casts crowd shadows only on high quality', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    view.onEvents([{ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1, weapon: 'pistol', hand: 'right' }]);
    expect(view.recoil).toBe(1);
    view.onQuality(QUALITY.medium);
    expect(view.walkers.meshes.every((m) => !m.castShadow)).toBe(true);
    view.onQuality(QUALITY.high);
    expect(view.walkers.meshes.every((m) => m.castShadow)).toBe(true);
  });

  it('puts the M4A1 in the survivor\'s hands once the rifle is taken, and the pistol back for a new run', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    view.frame(ctx(run));
    const hand = () => view.survivor.meshes.find((m) => m.name === 'handR')!.geometry;
    const pistolHand = hand();
    const torsoVerts = view.survivor.meshes.find((m) => m.name === 'torso')!.geometry.getAttribute('position').count;
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    view.frame(ctx(run));
    expect(hand()).not.toBe(pistolHand);
    expect(hand().getAttribute('position').count).toBeGreaterThan(pistolHand.getAttribute('position').count);
    // The body stays the same shape.
    expect(view.survivor.meshes.find((m) => m.name === 'torso')!.geometry.getAttribute('position').count).toBe(torsoVerts);
    const fresh = new Run({ seed: 2, aimMode: 'auto', spawning: false });
    view.onRunStart(fresh);
    view.frame(ctx(fresh));
    expect(hand()).toBe(pistolHand);
  });

  it('puts the other gun away: the pistol in the holster under the rifle, the rifle on the back under the pistol (U8)', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    view.frame(ctx(run));
    const verts = (name: string) => view.survivor.meshes.find((m) => m.name === name)!.geometry.getAttribute('position').count;
    const plain = { hand: verts('handR'), thigh: verts('thighR'), torso: verts('torso') };
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    view.frame(ctx(run));
    expect(verts('thighR')).toBeGreaterThan(plain.thigh);
    expect(verts('torso')).toBe(plain.torso);
    expect(run.switchWeapon('pistol')).toBe(true);
    view.frame(ctx(run));
    expect(verts('handR')).toBe(plain.hand);
    expect(verts('thighR')).toBe(plain.thigh);
    expect(verts('torso')).toBeGreaterThan(plain.torso);
    expect(run.switchWeapon('rifle')).toBe(true);
    view.frame(ctx(run));
    expect(verts('thighR')).toBeGreaterThan(plain.thigh);
    expect(verts('torso')).toBe(plain.torso);
  });

  it('stands characters and their contact shadows on the raised sidewalk, not inside it', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    // Chunk (0, 0): asphalt for local x < 4, raised paving inside the curbs.
    run.player.x = run.player.prevX = 20;
    run.player.z = run.player.prevZ = 20;
    run.spawnEnemy('walker', 2, 12);
    run.spawnEnemy('walker', 9, 12);
    const rootY: number[] = [];
    const add = view.walkers.add.bind(view.walkers);
    view.walkers.add = (root, pose, flash) => {
      rootY.push(root.elements[13] as number);
      return add(root, pose, flash);
    };
    view.frame(ctx(run));
    view.walkers.add = add;
    expect(view.survivor.position.y).toBeCloseTo(SIDEWALK_Y, 6);
    expect((rootY[1] as number) - (rootY[0] as number)).toBeCloseTo(SIDEWALK_Y, 6);
    const m = new Matrix4();
    const blobY = (i: number) => {
      view.blobs.mesh.getMatrixAt(i, m);
      return m.elements[13];
    };
    // Blob 0 is the survivor's, then one per zombie in order.
    expect(blobY(2) - blobY(1)).toBeCloseTo(SIDEWALK_Y, 6);
    expect(blobY(0)).toBeCloseTo(blobY(2), 6);

    run.player.x = run.player.prevX = 2;
    view.frame(ctx(run));
    expect(view.survivor.position.y).toBeCloseTo(0, 6);
  });
});

describe('the Runners’ stealth cheat (Y4)', () => {
  const scene = new Scene();
  const view = new GameView(scene, QUALITY.high);

  it('draws a running Runner as a ghost with no contact shadow, and shows it from its pounce and in its fall', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false });
    view.onRunStart(run);
    const running = run.spawnEnemy('runner', 20, 0);
    const pouncing = run.spawnEnemy('runner', -20, 0);
    pouncing.state = 'windup';
    const dead = run.spawnEnemy('runner', 0, 20);
    run.killEnemy(dead, 0, 1);
    view.frame(ctx(run));
    expect(view.runners.count).toBe(3);
    expect(view.ghostRunners.count).toBe(0);
    run.setRunnerStealth(true);
    expect(runnerHidden(run, running)).toBe(true);
    expect(runnerHidden(run, pouncing)).toBe(false);
    expect(runnerHidden(run, dead)).toBe(false);
    view.frame(ctx(run));
    expect(view.ghostRunners.count).toBe(1);
    expect(view.runners.count).toBe(2);
    // the survivor and the two Runners that show: none under the ghost
    expect(view.blobs.mesh.count).toBe(3);
  });

  it('draws the ghosts see-through, last of the crowds, and casting no shadow', () => {
    const m = view.ghostRunners.meshes[0]!.material as MeshStandardMaterial;
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
    expect(view.crowds().at(-1)).toBe(view.ghostRunners);
    expect(view.ghostRunners.meshes.every((mesh) => !mesh.castShadow)).toBe(true);
  });
});

describe('ghostPatch', () => {
  it('fits the real shader: a faint body, its outline brighter, a hit showing it for a moment', () => {
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    };
    flashPatch(new Color(1, 1, 1)).apply(shader as never);
    ghostPatch(new Color(0.5, 0.6, 0.7), CHARACTER_VIEW.stealth).apply(shader as never);
    expect(shader.fragmentShader).toContain('float ghostRim');
    expect(shader.fragmentShader.indexOf('diffuseColor.a = min(1.0')).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
    expect(shader.uniforms.uGhostOpacity).toEqual({ value: CHARACTER_VIEW.stealth.opacity });
    expect(CHARACTER_VIEW.stealth.opacity).toBeLessThan(0.1);
  });
});
