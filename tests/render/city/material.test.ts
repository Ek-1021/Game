import { ShaderLib, UniformsUtils, Vector3, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { createCityMaterial, sectionPatch } from '../../../src/render/city/material';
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

  it('gives each shader its own cache key', () => {
    const keys = (['ground', 'building', 'mark'] as const).flatMap((k) => [true, false].map((full) => createCityMaterial(k, u, { full }).customProgramCacheKey()));
    expect(new Set(keys).size).toBe(6);
  });
});

describe('sectionPatch', () => {
  it('draws cut-open walls unlit and dark: the floors that were cut away still cast their shadow there', () => {
    const cam = { value: new Vector3() };
    const s = compiled(createCityMaterial('building', u, { full: true, patches: [sectionPatch(cam, 2.2)] }));
    expect(s.uniforms.uSectionCam).toBe(cam);
    const at = s.fragmentShader.indexOf('if ( ! gl_FrontFacing ) outgoingLight = sectionColor;');
    expect(at).toBeGreaterThan(0);
    // After the rooms' own dimming, right before the result is written.
    expect(at).toBeGreaterThan(s.fragmentShader.indexOf('outgoingLight *= 1.0 -'));
    expect(at).toBeLessThan(s.fragmentShader.indexOf('#include <opaque_fragment>'));
  });
});
