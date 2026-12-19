/**
 * The one material family for code-built models: vertex colours, flat
 * shading, matte surface, plus a per-vertex `glow` attribute that adds the
 * vertex colour as emissive light. That is how eyes, the spitter's sac,
 * lamps and lit windows shine without a bloom pass.
 *
 * Further shader patches (e.g. the crowd's per-instance hit flash) compose
 * through `patches`, each with a cache key so three.js compiles one program
 * per distinct patch set.
 */
import {
  type Color,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Side,
  type WebGLProgramParametersWithUniforms,
} from 'three';

/** Name of the per-instance hit-flash attribute read by `flashPatch`. */
export const FLASH_ATTRIBUTE = 'aFlash';

export interface ShaderPatch {
  /** Stable id; part of the program cache key. */
  key: string;
  apply(shader: WebGLProgramParametersWithUniforms): void;
}

export interface FlatMaterialOptions {
  /** 'standard' = soft specular sheen; 'lambert' = cheaper diffuse only. */
  kind?: 'standard' | 'lambert';
  roughness?: number;
  metalness?: number;
  /** Multiplier for the `glow` attribute's emissive contribution. */
  glowStrength?: number;
  transparent?: boolean;
  opacity?: number;
  side?: Side;
  depthWrite?: boolean;
  fog?: boolean;
  patches?: ShaderPatch[];
}

export type FlatMaterial = (MeshStandardMaterial | MeshLambertMaterial) & {
  userData: { glow: { value: number } };
};

/** Inserts `code` on the line after `marker` (throws if the marker is missing). */
export function insertAfter(src: string, marker: string, code: string): string {
  if (!src.includes(marker)) throw new Error(`shader marker missing: ${marker}`);
  return src.replace(marker, `${marker}\n${code}`);
}

/** Inserts `code` on the line before `marker` (throws if the marker is missing). */
export function insertBefore(src: string, marker: string, code: string): string {
  if (!src.includes(marker)) throw new Error(`shader marker missing: ${marker}`);
  return src.replace(marker, `${code}\n${marker}`);
}

/** Adds `attribute float glow` → emissive = diffuse colour × glow × strength. */
function glowPatch(uniform: { value: number }): ShaderPatch {
  return {
    key: 'glow',
    apply(shader) {
      shader.uniforms.uGlowStrength = uniform;
      shader.vertexShader = insertAfter(
        shader.vertexShader,
        '#include <common>',
        'attribute float glow;\nvarying float vGlow;',
      );
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <color_vertex>', 'vGlow = glow;');
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <common>',
        'varying float vGlow;\nuniform float uGlowStrength;',
      );
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += diffuseColor.rgb * vGlow * uGlowStrength;',
      );
    },
  };
}

/**
 * Per-instance hit flash for crowds: reads `attribute float aFlash` (0..1,
 * one value per instance on an InstancedBufferAttribute) and adds the flash
 * colour as emissive light, so a struck zombie blinks bright for a moment.
 */
export function flashPatch(color: Color): ShaderPatch {
  const uniform = { value: color };
  return {
    key: 'flash',
    apply(shader) {
      shader.uniforms.uFlashColor = uniform;
      shader.vertexShader = insertAfter(
        shader.vertexShader,
        '#include <common>',
        `attribute float ${FLASH_ATTRIBUTE};\nvarying float vFlash;`,
      );
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <color_vertex>', `vFlash = ${FLASH_ATTRIBUTE};`);
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <common>',
        'varying float vFlash;\nuniform vec3 uFlashColor;',
      );
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += uFlashColor * vFlash;',
      );
    },
  };
}

/** How a ghostly body is drawn (`ghostPatch`). */
export interface GhostLook {
  /** Alpha of a surface facing the camera. */
  opacity: number;
  /** Alpha added where a surface turns edge-on to the camera (its outline). */
  rimOpacity: number;
  /** Higher = a thinner outline. */
  rimPower: number;
  /** How far the outline takes on the rim colour (0..1). */
  rimMix: number;
  /** Alpha added by a full hit flash: a ghost struck shows for a moment. Needs `flashPatch` before it. */
  hitOpacity: number;
}

/**
 * A ghost (Y4, the Runners' stealth cheat): the body is all but clear, the
 * ground seen through it, and only its outline shows faintly, tinted
 * `rimColor`. Needs a transparent material with depthWrite off, and
 * `flashPatch` in front of it (it reads the flash for the hit reveal).
 */
export function ghostPatch(rimColor: Color, look: GhostLook): ShaderPatch {
  const uniforms = {
    uGhostRimColor: { value: rimColor },
    uGhostOpacity: { value: look.opacity },
    uGhostRimOpacity: { value: look.rimOpacity },
    uGhostRimPower: { value: look.rimPower },
    uGhostRimMix: { value: look.rimMix },
    uGhostHitOpacity: { value: look.hitOpacity },
  };
  return {
    key: 'ghost',
    apply(shader) {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <common>',
        'uniform vec3 uGhostRimColor;\nuniform float uGhostOpacity, uGhostRimOpacity, uGhostRimPower, uGhostRimMix, uGhostHitOpacity;',
      );
      shader.fragmentShader = insertBefore(
        shader.fragmentShader,
        '#include <opaque_fragment>',
        [
          'float ghostFacing = abs(dot(normalize(vViewPosition), normal));',
          'float ghostRim = pow(1.0 - ghostFacing, uGhostRimPower);',
          'outgoingLight = mix(outgoingLight, uGhostRimColor, ghostRim * uGhostRimMix);',
          'diffuseColor.a = min(1.0, uGhostOpacity + ghostRim * uGhostRimOpacity + vFlash * uGhostHitOpacity);',
        ].join('\n'),
      );
    },
  };
}

export function createFlatMaterial(opts: FlatMaterialOptions = {}): FlatMaterial {
  const common = {
    vertexColors: true,
    flatShading: true,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    depthWrite: opts.depthWrite ?? true,
    fog: opts.fog ?? true,
    ...(opts.side !== undefined ? { side: opts.side } : {}),
  };
  const material =
    opts.kind === 'lambert'
      ? new MeshLambertMaterial(common)
      : new MeshStandardMaterial({ ...common, roughness: opts.roughness ?? 0.88, metalness: opts.metalness ?? 0 });

  const glowUniform = { value: opts.glowStrength ?? 1.6 };
  const patches = [glowPatch(glowUniform), ...(opts.patches ?? [])];
  material.userData.glow = glowUniform;
  material.onBeforeCompile = (shader) => {
    for (const p of patches) p.apply(shader);
  };
  const cacheKey = `flat:${opts.kind ?? 'standard'}:${patches.map((p) => p.key).join('+')}`;
  material.customProgramCacheKey = () => cacheKey;
  return material as FlatMaterial;
}
