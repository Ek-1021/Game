/**
 * Glows that can be seen in the sun. A glow adds its light to what lies under
 * it: over a dark street it shines, over sunlit paving it only bleaches. So
 * by day (daylight.ts) the same glow covers what is under it as paint does,
 * in a deeper colour. One uniform moves between the two: at night the ground
 * is covered by nothing and the light is added, as it always was.
 */
import { Color, CustomBlending, type MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import { DAY } from '../daylight';

export interface DayGlowOptions {
  /** Multiplies its colour by day: a pale yellow streak becomes an orange one. */
  tint?: number;
  /** Multiplies the tint. */
  gain?: number;
}

/** Turns an additive material into one that covers by day. Black, which adds nothing, covers nothing either. */
export function withDayGlow<M extends MeshBasicMaterial>(material: M, o: DayGlowOptions = {}): M {
  const tint = new Color(o.tint ?? 0xffffff).multiplyScalar(o.gain ?? 1);
  material.blending = CustomBlending;
  material.blendSrc = OneFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, DAY, { uDayTint: { value: tint } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDay;\nuniform vec3 uDayTint;')
      .replace(
        '#include <opaque_fragment>',
        `float glowCover = smoothstep( 0.0, 0.12, max( outgoingLight.r, max( outgoingLight.g, outgoingLight.b ) ) ) * uDay;
outgoingLight *= mix( vec3( 1.0 ), uDayTint, uDay );
#include <opaque_fragment>`,
      )
      // Last of all: the colour is on its way to the screen, and is weighed there as blending would weigh it.
      .replace(/}\s*$/, 'gl_FragColor = vec4( gl_FragColor.rgb * gl_FragColor.a, gl_FragColor.a * glowCover );\n}');
  };
  material.customProgramCacheKey = () => `${key()}+dayGlow`;
  return material;
}
