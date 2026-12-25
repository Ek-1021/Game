/**
 * The night as drawn (Y7): one shader patch darkens every lit surface outside
 * the soldier's sight and warms the cone; the game view draws only the zombies he
 * sees; the sky darkens with them; the dawn of a victory lifts it all.
 */
import { Color, MeshLambertMaterial, Scene, ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext, Screen } from '../../src/app/app';
import { NIGHT, RUN } from '../../src/config/balance';
import { PAL } from '../../src/config/palette';
import { createFlatMaterial } from '../../src/render/art/material';
import { NIGHT_VIEW, VISION, visionPatch, withVision } from '../../src/render/art/vision';
import { GameView } from '../../src/render/game-view';
import { dawnOf, NightView, nightStrength } from '../../src/render/night-view';
import { QUALITY } from '../../src/render/quality';
import { SceneSetup } from '../../src/render/scene-setup';
import { inSight } from '../../src/sim/night';
import { Run } from '../../src/sim/run';
import { PLAYER_START } from '../../src/sim/city-layout';
import { castFromDisk } from './support/cast';

function shaderOf(lib: 'lambert' | 'physical' | 'basic') {
  return {
    uniforms: {} as Record<string, unknown>,
    vertexShader: ShaderLib[lib].vertexShader,
    fragmentShader: ShaderLib[lib].fragmentShader,
  };
}

function nightRun(): Run {
  return new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START, crates: false, timeOfDay: 'night' });
}

function ctx(run: Run, screen: Screen = 'playing'): FrameContext {
  return { run, alpha: 1, dt: RUN.fixedDt, time: 0, screen, quality: QUALITY.high } as unknown as FrameContext;
}

describe('visionPatch', () => {
  it('fits the real shaders: world x/z from the vertex, instancing included, and the dark applied after fog', () => {
    for (const lib of ['lambert', 'physical', 'basic'] as const) {
      const shader = shaderOf(lib);
      visionPatch().apply(shader as never);
      const v = shader.vertexShader;
      expect(v).toContain('varying vec2 vVisionXZ;');
      expect(v).toContain('visionPos = instanceMatrix * visionPos;');
      expect(v.indexOf('vVisionXZ = ( modelMatrix * visionPos ).xz;')).toBeGreaterThan(v.indexOf('#include <project_vertex>'));
      const f = shader.fragmentShader;
      expect(f.indexOf('gl_FragColor.rgb *= mix( vec3( 1.0 ), visionLight, uVisionOn );')).toBeGreaterThan(f.indexOf('#include <fog_fragment>'));
      expect(f).toContain('uniform vec2 uVisionEye, uVisionDir;');
    }
  });

  it('hands every program the same uniforms, so one write a frame reaches them all', () => {
    const a = shaderOf('lambert');
    const b = shaderOf('physical');
    visionPatch().apply(a as never);
    visionPatch().apply(b as never);
    expect(a.uniforms.uVisionEye).toBe(VISION.uVisionEye);
    expect(b.uniforms.uVisionEye).toBe(VISION.uVisionEye);
    expect(a.uniforms.uVisionOn).toBe(b.uniforms.uVisionOn);
  });

  it('ends the light at the same line as the simulation: the cone’s edge, its reach and the circle round the soldier', () => {
    expect(VISION.uVisionCosEdge.value).toBeCloseTo(Math.cos((NIGHT.coneDeg / 2) * (Math.PI / 180)), 10);
    expect(VISION.uVisionCosFull.value).toBeGreaterThan(VISION.uVisionCosEdge.value);
    expect(VISION.uVisionRange.value).toBe(NIGHT.coneRange);
    expect(VISION.uVisionSense.value).toBe(NIGHT.senseRadius);
    expect(VISION.uVisionDark.value).toBe(NIGHT_VIEW.dark);
    expect(VISION.uVisionTint.value.getHex()).toBe(new Color(PAL.nightCone).getHex());
  });

  it('is on every flat material but a card picture’s', () => {
    expect(createFlatMaterial().customProgramCacheKey()).toContain('vision');
    expect(createFlatMaterial({ vision: false }).customProgramCacheKey()).not.toContain('vision');
  });

  it('goes on a plain material after what it already patches, and into its cache key', () => {
    const m = new MeshLambertMaterial();
    const seen: string[] = [];
    m.onBeforeCompile = () => seen.push('own');
    m.customProgramCacheKey = () => 'own';
    withVision(m);
    const shader = shaderOf('lambert');
    m.onBeforeCompile(shader as never, undefined as never);
    expect(seen).toEqual(['own']);
    expect(shader.fragmentShader).toContain('visionLight');
    expect(m.customProgramCacheKey()).toBe('own+vision');
  });
});

describe('NightView', () => {
  it('by day leaves everything lit and drawn', () => {
    const run = new Run({ seed: 1, aimMode: 'auto', spawning: false, start: PLAYER_START });
    const view = new NightView();
    view.update(run, 'playing', 0, 0, 0);
    expect(VISION.uVisionOn.value).toBe(0);
    expect(view.sees(0, -10)).toBe(true);
  });

  it('at night writes the eye and the heading, and draws only what is in sight', () => {
    const run = nightRun();
    const view = new NightView();
    view.update(run, 'playing', 4, -2, Math.PI / 2);
    expect(VISION.uVisionOn.value).toBe(1);
    expect(VISION.uVisionEye.value.toArray()).toEqual([4, -2]);
    expect(VISION.uVisionDir.value.x).toBeCloseTo(1, 10);
    expect(VISION.uVisionDir.value.y).toBeCloseTo(0, 10);
    for (const [x, z] of [[12, -2], [-4, -2], [4.5, -1], [4, 8], [18, 3]] as const) {
      expect(view.sees(x, z)).toBe(inSight(4, -2, Math.PI / 2, x, z));
    }
    expect(view.sees(12, -2)).toBe(true);
    expect(view.sees(-4, -2)).toBe(false);
  });

  it('is off on the main menu, where the city is only a backdrop', () => {
    const run = nightRun();
    expect(nightStrength(run, 'menu')).toBe(0);
    expect(nightStrength(run, 'paused')).toBe(1);
    expect(nightStrength(run, 'result')).toBe(1);
  });

  it('lifts with the dawn of a victory, as the sky does', () => {
    const run = nightRun();
    run.state = 'victory';
    run.endTime = NIGHT_VIEW.dawnSec / 2;
    expect(dawnOf(run)).toBeCloseTo(0.5, 10);
    expect(nightStrength(run, 'result')).toBeCloseTo(0.5, 10);
    const view = new NightView();
    view.update(run, 'result', 0, 0, 0);
    // once the dawn has begun every zombie shows again
    expect(view.sees(0, -10)).toBe(true);
    run.endTime = NIGHT_VIEW.dawnSec * 2;
    expect(nightStrength(run, 'result')).toBe(0);
  });
});

describe('GameView at night', () => {
  it('draws the zombies the soldier sees, and neither the body nor the shadow of the rest', () => {
    const view = new GameView(new Scene(), QUALITY.high);
    view.equip(castFromDisk());
    const walkers = () => view.actors!.walkerA.crowd.count + view.actors!.walkerB.crowd.count;
    const spitters = () => view.actors!.spitters.crowd.count;
    const run = nightRun();
    view.onRunStart(run);
    const f = run.player.facing;
    const ahead = { x: run.player.x + Math.sin(f) * 8, z: run.player.z + Math.cos(f) * 8 };
    const behind = { x: run.player.x - Math.sin(f) * 8, z: run.player.z - Math.cos(f) * 8 };
    run.spawnEnemy('walker', ahead.x, ahead.z);
    run.spawnEnemy('walker', behind.x, behind.z);
    run.spawnEnemy('spitter', behind.x + 1, behind.z);
    view.frame(ctx(run));
    expect(walkers()).toBe(1);
    expect(spitters()).toBe(0);
    // the survivor's and the one walker in sight
    expect(view.blobs.mesh.count).toBe(2);
    expect(view.trackedEnemies()).toBe(3);
    // on the main menu nothing is hidden
    view.frame(ctx(run, 'menu'));
    expect(walkers()).toBe(2);
    expect(spitters()).toBe(1);
  });
});

describe('SceneSetup at night', () => {
  it('darkens the sky to the level of the dark, and the dawn still brightens it', () => {
    const setup = new SceneSetup(QUALITY.high);
    const sky = setup.scene.background as Color;
    const day = sky.clone();
    setup.setNight(1);
    expect(sky.r).toBeCloseTo(day.r * NIGHT_VIEW.dark, 6);
    expect(sky.b).toBeCloseTo(day.b * NIGHT_VIEW.dark, 6);
    setup.setNight(0);
    expect(sky.getHex()).toBe(day.getHex());
    setup.setDawn(1);
    const dawn = sky.clone();
    setup.setNight(0.5);
    expect(sky.r).toBeCloseTo(dawn.r * (1 - 0.5 * (1 - NIGHT_VIEW.dark)), 6);
  });
});
