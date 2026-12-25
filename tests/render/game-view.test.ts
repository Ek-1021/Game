import { Matrix4, type Mesh, type MeshStandardMaterial, Scene, ShaderLib, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/app/app';
import { RUN } from '../../src/config/balance';
import { CHARACTER_VIEW, GameView, runnerHidden } from '../../src/render/game-view';
import { SIDEWALK_Y } from '../../src/render/art/ground';
import { QUALITY } from '../../src/render/quality';
import { Run } from '../../src/sim/run';
import { PLAYER_START } from '../../src/sim/city-layout';
import { FX } from '../../src/render/fx/fx-config';
import { RIME } from '../../src/render/skin/rime';
import { castFromDisk, gunModel, skinModel } from './support/cast';

const cast = castFromDisk();
const equipped = (scene = new Scene()): GameView => {
  const v = new GameView(scene, QUALITY.high);
  v.equip(cast);
  return v;
};
const walkers = (v: GameView): number => v.actors!.walkerA.crowd.count + v.actors!.walkerB.crowd.count;

function ctx(run: Run, alpha = 1, quality = QUALITY.high): FrameContext {
  return { run, alpha, dt: RUN.fixedDt, time: 0, screen: 'playing', quality } as unknown as FrameContext;
}

describe('GameView', () => {
  const view = equipped();
  /** Where he stands: the root of his body, under the middle of his pelvis. */
  const feet = () => {
    const p = new Vector3().setFromMatrixPosition(view.actors!.soldier.body.parts[0]!);
    return p.sub(atOrigin);
  };
  const atOrigin = (() => {
    const v = equipped();
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    run.player.x = run.player.prevX = run.player.z = run.player.prevZ = 0;
    v.frame(ctx(run));
    return new Vector3().setFromMatrixPosition(v.actors!.soldier.body.parts[0]!).setZ(0);
  })();

  it('draws every zombie in its crowd, corpses included, and the boss on its own', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    run.spawnEnemy('walker', 3, 0);
    run.spawnEnemy('walker', -3, 0);
    const dead = run.spawnEnemy('walker', 0, 3);
    run.spawnEnemy('spitter', 5, 5);
    run.spawnEnemy('spitter', -5, 5);
    run.spawnEnemy('boss', 0, -6);
    run.killEnemy(dead, 0, 1);
    view.frame(ctx(run));
    expect(walkers(view)).toBe(3);
    expect(view.actors!.spitters.crowd.count).toBe(2);
    expect(view.actors!.bosses.crowd.count).toBe(1);
    // one blob per zombie plus the survivor
    expect(view.blobs.mesh.count).toBe(7);
  });

  it('interpolates the survivor between simulation steps and forgets vanished zombies', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    run.spawnEnemy('walker', 3, 0);
    view.frame(ctx(run));
    expect(view.trackedEnemies()).toBe(1);
    run.player.prevX = 0;
    run.player.x = 1;
    run.enemies.length = 0;
    view.frame(ctx(run, 0.5));
    expect(feet().x).toBeCloseTo(0.5);
    expect(view.trackedEnemies()).toBe(0);
  });

  it('kicks the survivor recoil on a shot and casts crowd shadows only on high quality', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    view.onEvents([{ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1, weapon: 'pistol', hand: 'right' }]);
    expect(view.recoil).toBe(1);
    view.onQuality(QUALITY.medium);
    expect(view.actors!.walkerA.crowd.mesh.castShadow).toBe(false);
    view.onQuality(QUALITY.high);
    expect(view.actors!.walkerA.crowd.mesh.castShadow).toBe(true);
  });

  it('puts the guns he owns in his hands and on him, and the pistol back for a new run', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    view.frame(ctx(run));
    const soldier = view.actors!.soldier;
    const away = () => soldier.children.find((c) => c.name === 'gunAway') as Mesh;
    expect(soldier.gun.geometry).toBe(gunModel('pistol'));
    expect(away().visible).toBe(false);
    run.applyUpgrade({ kind: 'weapon', id: 'rifle', level: 1 });
    view.frame(ctx(run));
    expect(soldier.gun.geometry).toBe(gunModel('rifle'));
    expect(away().geometry).toBe(gunModel('pistol'));
    expect(run.switchWeapon('pistol')).toBe(true);
    view.frame(ctx(run));
    expect(soldier.gun.geometry).toBe(gunModel('pistol'));
    expect(away().geometry).toBe(gunModel('rifle'));
    const fresh = new Run({ seed: 2, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(fresh);
    view.frame(ctx(fresh));
    expect(soldier.gun.geometry).toBe(gunModel('pistol'));
    expect(away().visible).toBe(false);
  });

  it('gives him the second pistol with its attachment and kicks each hand on its own shot', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    run.applyUpgrade({ kind: 'attachment', id: 'dualPistols' });
    view.frame(ctx(run));
    expect(view.actors!.soldier.children.find((c) => c.name === 'gunLeft')!.visible).toBe(true);
    view.onEvents([{ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1, weapon: 'pistol', hand: 'left' }]);
    expect([view.recoil, view.recoilLeft]).toEqual([0, 1]);
    view.onEvents([{ type: 'shot', x: 0, z: 0, dirX: 0, dirZ: 1, weapon: 'pistol', hand: 'right' }]);
    expect(view.recoil).toBe(1);
  });

  it('draws lighter models the more zombies are in view, the big ones a level finer, and does not flicker at the line', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    const { runners, tanks } = view.actors!;
    const level = (name: 'runner' | 'tank', t: typeof runners) =>
      skinModel(name).levels.findIndex((g) => g.getIndex() === t.crowd.mesh.geometry.getIndex());
    /** The levels of the runners and the tank with `n` zombies in view, the tank among them. */
    const levels = (n: number) => {
      while (run.enemies.length < n) run.spawnEnemy(run.enemies.length === 0 ? 'tank' : 'runner', 20, run.enemies.length % 20);
      run.enemies.length = n;
      view.frame(ctx(run));
      return [level('runner', runners), level('tank', tanks)];
    };
    const [full, middle] = CHARACTER_VIEW.detailBodies.high;
    const slack = CHARACTER_VIEW.detailSlack;
    expect(levels(full)).toEqual([0, 0]);
    expect(levels(full + 1)).toEqual([1, 0]);
    expect(levels(full)).toEqual([1, 0]);
    expect(levels(full - slack)).toEqual([0, 0]);
    view.onQuality(QUALITY.medium);
    const [, many] = CHARACTER_VIEW.detailBodies.medium;
    expect(levels(2)).toEqual([1, 0]);
    expect(levels(many + 1)).toEqual([2, 1]);
    expect(levels(many - slack)).toEqual([1, 0]);
    view.onQuality(QUALITY.low);
    expect(levels(2)).toEqual([1, 1]);
    expect(levels(CHARACTER_VIEW.detailBodies.low[1] + 1)).toEqual([2, 2]);
    view.onQuality(QUALITY.high);
    expect(levels(2)).toEqual([0, 0]);
    expect(middle).toBeGreaterThan(full);
  });

  it('holds play until its characters have loaded, and draws none before', () => {
    const early = new GameView(new Scene(), QUALITY.high);
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    run.spawnEnemy('walker', 3, 0);
    expect(early.holds()).toBe(true);
    early.frame(ctx(run));
    early.onQuality(QUALITY.low);
    early.equip(cast);
    expect(early.holds()).toBe(false);
    early.frame(ctx(run));
    expect(walkers(early)).toBe(1);
  });

  it('stands characters and their contact shadows on the raised sidewalk, not inside it', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    // Chunk (0, 0): asphalt for local x < 4, raised paving inside the curbs.
    run.player.x = run.player.prevX = 20;
    run.player.z = run.player.prevZ = 20;
    run.spawnEnemy('walker', 2, 12);
    run.spawnEnemy('walker', 9, 12);
    const rootY: number[] = [];
    const crowds = [view.actors!.walkerA.crowd, view.actors!.walkerB.crowd];
    const adds = crowds.map((c) => c.add.bind(c));
    crowds.forEach((c, i) => {
      c.add = (root, pose, look) => {
        rootY.push(root.elements[13] as number);
        return adds[i]!(root, pose, look);
      };
    });
    view.frame(ctx(run));
    crowds.forEach((c, i) => (c.add = adds[i]!));
    expect(feet().y).toBeCloseTo(SIDEWALK_Y, 6);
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
    expect(feet().y).toBeCloseTo(0, 6);
  });
});

describe('the Runners’ stealth cheat (Y4)', () => {
  const view = equipped();

  it('draws a running Runner as a ghost with no contact shadow, and shows it from its pounce and in its fall', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    const running = run.spawnEnemy('runner', 20, 0);
    const pouncing = run.spawnEnemy('runner', -20, 0);
    pouncing.state = 'windup';
    const dead = run.spawnEnemy('runner', 0, 20);
    run.killEnemy(dead, 0, 1);
    view.frame(ctx(run));
    expect(view.actors!.runners.crowd.count).toBe(3);
    expect(view.actors!.ghostRunners.crowd.count).toBe(0);
    run.setRunnerStealth(true);
    expect(runnerHidden(run, running)).toBe(true);
    expect(runnerHidden(run, pouncing)).toBe(false);
    expect(runnerHidden(run, dead)).toBe(false);
    view.frame(ctx(run));
    expect(view.actors!.ghostRunners.crowd.count).toBe(1);
    expect(view.actors!.runners.crowd.count).toBe(2);
    // the survivor and the two Runners that show: none under the ghost
    expect(view.blobs.mesh.count).toBe(3);
  });

  it('draws the ghosts see-through, last of the crowds, and casting no shadow', () => {
    const m = view.actors!.ghostRunners.crowd.mesh.material as MeshStandardMaterial;
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
    expect(view.actors!.troops.at(-1)).toBe(view.actors!.ghostRunners);
    expect(view.actors!.ghostRunners.crowd.mesh.castShadow).toBe(false);
  });
});

describe('the ghosts\u2019 material', () => {
  it('fits the real shader: a faint body, its outline brighter, a hit showing it for a moment', () => {
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    };
    const m = equipped().actors!.ghostRunners.crowd.mesh.material as MeshStandardMaterial;
    m.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('float ghostRim');
    expect(shader.fragmentShader.indexOf('diffuseColor.a = min(1.0')).toBeLessThan(shader.fragmentShader.indexOf('#include <opaque_fragment>'));
    expect(shader.uniforms.uGhostOpacity).toEqual({ value: CHARACTER_VIEW.stealth.opacity });
    expect(CHARACTER_VIEW.stealth.opacity).toBeLessThan(0.1);
  });
});

describe('a freeze', () => {
  /** A crowd of every kind that has walked for a while, and what steps it: `dt` of the run a frame. */
  const caught = () => {
    const scene = new Scene();
    const view = equipped(scene);
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    view.onRunStart(run);
    for (const [i, kind] of (['walker', 'walker', 'spitter', 'exploder', 'boss'] as const).entries()) run.spawnEnemy(kind, 4 + i * 2, 5 - i).emerge = 0;
    const step = (n: number, dt = 1 / 60) => {
      for (let i = 0; i < n; i++) {
        run.time += dt;
        for (const e of run.enemies) {
          e.prevX = e.x;
          e.prevZ = e.z;
          // As the simulation does it: nothing of a frozen zombie moves on.
          if (run.boosts.freeze > 0 && e.emerge <= 0) continue;
          e.x -= 0.02;
          e.animPhase += 0.02;
        }
        view.frame(ctx(run));
      }
    };
    const actors = () => view.actors!;
    const crowds = () => [actors().walkerA.crowd, actors().walkerB.crowd, actors().spitters.crowd, actors().exploders.crowd, actors().bosses.crowd];
    /** Every bone of every zombie, as the graphics card gets it. */
    const poses = () => crowds().map((c) => [...(c.bones.image as unknown as { data: Float32Array }).data.slice(0, c.count * c.rig.parts.length * 12)]);
    const frosts = () => crowds().flatMap((c) => Array.from({ length: c.count }, (_, i) => c.mesh.geometry.getAttribute('aBody').getW(i)));
    const drawn = () => {
      let n = 0;
      scene.traverseVisible((o) => {
        if ((o as Mesh).isMesh) n++;
      });
      return n;
    };
    return { view, run, step, poses, frosts, drawn };
  };

  it('holds every zombie in the pose it was caught in, rime growing over it, and lets it go on from there', () => {
    const { run, step, poses, frosts, drawn } = caught();
    const furthest = (a: number[][], b: number[][]) => Math.max(...a.map((c, k) => Math.max(...c.map((v, i) => Math.abs(v - b[k]![i]!)))));
    step(39);
    const last = poses();
    step(1);
    /** How far a bone moves in one frame of walking. */
    const stride = furthest(poses(), last);
    expect(stride).toBeGreaterThan(0);
    expect(frosts().every((f) => f === 0)).toBe(true);
    expect(RIME.uRimeAny.value).toBe(0);
    const [before, meshes] = [poses(), drawn()];
    run.boosts.freeze = 6;
    step(1);
    const held = poses();
    step(100);
    expect(poses()).toEqual(held);
    expect(frosts()).toHaveLength(5);
    expect(frosts().every((f) => f === 1)).toBe(true);
    expect(RIME.uRimeAny.value).toBe(1);
    // The pose of the last frame before the ice, a frame's walk apart at most; and not one more thing to draw.
    expect(furthest(held, before)).toBeLessThan(stride * 1.5);
    expect(drawn()).toBe(meshes);
    run.boosts.freeze = 0;
    step(1);
    // No jump: the time in the ice is not walked off at once.
    expect(furthest(poses(), held)).toBeLessThan(stride * 2);
    step(90);
    expect(poses()).not.toEqual(held);
    expect(RIME.uRimeAny.value).toBe(0);
  });

  it('has them strain against the ice just before it gives way', () => {
    const { run, step, poses } = caught();
    step(10);
    run.boosts.freeze = 3;
    step(2);
    const held = poses();
    run.boosts.freeze = FX.freeze.shiverSec * 0.3;
    step(1);
    expect(poses()).not.toEqual(held);
    poses().forEach((c, k) => c.forEach((v, i) => expect(Math.abs(v - held[k]![i]!)).toBeLessThan(0.1)));
  });

  it('lets one that is still climbing out of the ground come up first', () => {
    const { run, step, frosts } = caught();
    run.enemies.length = 1;
    run.enemies[0]!.emerge = 0.5;
    run.boosts.freeze = 5;
    step(30);
    expect(frosts()).toEqual([0]);
    run.enemies[0]!.emerge = 0;
    step(60);
    expect(frosts()).toEqual([1]);
  });

  it('is forgotten with the run', () => {
    const { view, run, step } = caught();
    run.boosts.freeze = 5;
    step(60);
    expect(view.cold.value).toBe(1);
    view.onRunStart(new Run({ seed: 2, aimMode: 'auto', spawning: false, start: PLAYER_START }));
    expect(view.cold.value).toBe(0);
    expect(RIME.uRimeAny.value).toBe(0);
  });
});
