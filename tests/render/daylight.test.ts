/** Day (daylight.ts): one switch lights the sky, the sun, the materials and what glows; the night stays as it was. */
import { Color, CustomBlending, MeshBasicMaterial, ShaderLib } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { PAL } from '../../src/config/palette';
import { DAY, NO_DAY } from '../../src/render/daylight';
import { withDayGlow } from '../../src/render/fx/day-glow';
import { OrbView } from '../../src/render/fx/orbs';
import { dayStrength } from '../../src/render/night-view';
import { QUALITY } from '../../src/render/quality';
import { SceneSetup } from '../../src/render/scene-setup';
import { nightReflections, paintWorldReflections, worldReflections } from '../../src/render/skin/reflections';
import { Run } from '../../src/sim/run';

const light = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const run = (timeOfDay: 'day' | 'night') => new Run({ seed: 1, aimMode: 'auto', spawning: false, crates: false, timeOfDay });

/** What the scene is lit with, as plain numbers. */
function levels(s: SceneSetup) {
  s.follow(0, 0);
  return {
    sky: light(s.scene.background as Color),
    fog: light(s.fog.color),
    onGround: light(s.hemi.color) * s.hemi.intensity + light(s.moon.color) * s.moon.intensity * s.moon.position.clone().normalize().y,
    south: s.moon.position.z,
    near: s.fog.near,
  };
}

afterEach(() => {
  DAY.uDay.value = 0;
  paintWorldReflections(0);
});

describe('daylight', () => {
  it('is for a run by day; the night and the menu’s city have none', () => {
    expect(dayStrength(run('day'), 'playing')).toBe(1);
    expect(dayStrength(run('day'), 'result')).toBe(1);
    expect(dayStrength(run('day'), 'menu')).toBe(0);
    expect(dayStrength(run('night'), 'playing')).toBe(0);
  });

  it('lights sky, haze and ground far above the night, with the sun on the camera’s side', () => {
    const s = new SceneSetup(QUALITY.high);
    s.frame({ minX: -20, maxX: 20, minZ: -16, maxZ: 12 }, 30);
    const night = levels(s);
    s.setDay(1);
    const day = levels(s);
    expect(DAY.uDay.value).toBe(1);
    expect(day.sky).toBeGreaterThan(night.sky * 20);
    expect(day.fog).toBeGreaterThan(night.fog * 20);
    expect(day.onGround).toBeGreaterThan(night.onGround * 2);
    expect(night.south).toBeLessThan(0);
    expect(day.south).toBeGreaterThan(0);
    expect(day.near).toBeGreaterThan(night.near);
    s.setDay(0);
    expect(levels(s)).toEqual(night);
    expect(DAY.uDay.value).toBe(0);
  });

  it('repaints what the city mirrors, never what the menus’ pictures do', () => {
    const s = new SceneSetup(QUALITY.high);
    const sum = (d: ArrayLike<number>) => Array.from(d).reduce((a, b) => a + b, 0);
    const world = worldReflections();
    const [before, menu] = [sum(world.image.data as Float32Array), sum(nightReflections().image.data as Float32Array)];
    let letGo = 0;
    world.addEventListener('dispose', () => letGo++);
    s.setDay(1);
    expect(letGo).toBe(1);
    expect(sum(world.image.data as Float32Array)).toBeGreaterThan(before * 1.2);
    expect(sum(nightReflections().image.data as Float32Array)).toBe(menu);
    expect(NO_DAY.uDay.value).toBe(0);
  });

  it('lets a glow cover the ground by day, in the real shader, after everything else', () => {
    const m = withDayGlow(new MeshBasicMaterial({ transparent: true }), { tint: PAL.shotDay });
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader };
    m.onBeforeCompile(shader as never, undefined as never);
    expect(m.blending).toBe(CustomBlending);
    expect(shader.uniforms['uDay']).toBe(DAY.uDay);
    const f = shader.fragmentShader;
    expect(f.indexOf('float glowCover')).toBeGreaterThan(f.indexOf('vec3 outgoingLight'));
    expect(f.trimEnd().endsWith('gl_FragColor.a * glowCover );\n}')).toBe(true);
    expect(m.customProgramCacheKey()).toContain('dayGlow');
  });

  it('gives an orb the colour of XP in the sun, where a pale gem would be a white speck', () => {
    const v = new OrbView(2);
    v.sync([], 1, 0);
    expect(v.gems.material.color.getHex()).toBe(PAL.xpCore);
    DAY.uDay.value = 1;
    v.sync([], 1, 0);
    expect(v.gems.material.color.getHex()).toBe(PAL.xp);
    DAY.uDay.value = 0;
    v.dispose();
  });
});
