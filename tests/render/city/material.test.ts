import { DoubleSide, FrontSide, ShaderLib, UniformsUtils, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { createCityMaterial } from '../../../src/render/city/material';
import { SURFACES } from '../../../src/render/city/pictures';
import { CityTextures } from '../../../src/render/city/textures';

const u = new CityTextures().uniforms;

function compiled(m: ReturnType<typeof createCityMaterial>): WebGLProgramParametersWithUniforms {
  const src = ShaderLib[m.type === 'MeshLambertMaterial' ? 'lambert' : 'standard'];
  const shader = { uniforms: UniformsUtils.clone(src.uniforms), vertexShader: src.vertexShader, fragmentShader: src.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, null as unknown as WebGLRenderer);
  return shader;
}

describe('createCityMaterial', () => {
  it('reads the shared pictures, the lamps and the night in every kind, on both graphics paths', () => {
    for (const kind of ['ground', 'building', 'mark'] as const) {
      for (const full of [true, false]) {
        const s = compiled(createCityMaterial(kind, u, { full }));
        expect(s.uniforms.uCityColor).toBe(u.uCityColor);
        expect(s.uniforms.uCityDetail).toBe(u.uCityDetail);
        expect(s.uniforms.uLampAt).toBeDefined();
        expect(s.fragmentShader).toContain('uVisionOn');
        // The lamps' light has to be known before the night darkens the picture.
        expect(s.fragmentShader.indexOf('visionLamp = min')).toBeGreaterThan(0);
        expect(s.fragmentShader.indexOf('visionLamp = min')).toBeLessThan(s.fragmentShader.indexOf('vec3( visionLamp )'));
        expect((s.uniforms.uCitySurface as { value: unknown[] }).value).toHaveLength(SURFACES.length);
      }
    }
  });

  it('spares low graphics the relief, water and reflections', () => {
    const low = compiled(createCityMaterial('ground', u, { full: false })).fragmentShader;
    const high = compiled(createCityMaterial('ground', u, { full: true })).fragmentShader;
    for (const s of ['cityMirror', 'cityWater', 'cityN']) {
      expect(high).toContain(s);
      expect(low).not.toContain(s);
    }
  });

  it('draws every face from one side only, but lets thin ones cast a shadow either way', () => {
    // From both sides the inside of every wall was painted under its outside, at the full price.
    for (const kind of ['ground', 'building', 'mark'] as const) {
      const m = createCityMaterial(kind, u, { full: true });
      expect([m.side, m.shadowSide]).toEqual([FrontSide, DoubleSide]);
    }
  });

  it('gives each shader its own cache key', () => {
    const keys = (['ground', 'building', 'mark'] as const).flatMap((k) => [true, false].map((full) => createCityMaterial(k, u, { full }).customProgramCacheKey()));
    expect(new Set(keys).size).toBe(6);
  });
});
