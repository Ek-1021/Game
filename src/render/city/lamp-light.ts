/**
 * The warm pools under the street lamps and burning barrels. The city's
 * surfaces work them out themselves, from one shared set of uniforms that
 * `fx/streetlights.ts` writes each frame, so a pool lights the asphalt, its
 * cracks and the walls beside it instead of lying over them as a flat disc.
 * Lamps also hold back the night's dark (`art/vision.ts`): their light is seen
 * from outside the cone of sight.
 */
import { Color, Vector4 } from 'three';

/** Lamps lit at once: every one that can be on the screen. */
export const LAMP_COUNT = 14;

export const LAMP_LIGHT = {
  /** Metres from the survivor between which a pool fades, so that none pops in or out. */
  fadeFrom: 26,
  fadeTo: 33,
  /** Pool strength (fx-config) to light on a surface. */
  gain: 13,
  /** How much of the night's dark the middle of a pool lifts. */
  lifts: 4,
  /** Height (m) over which a pool fades up a wall. */
  climb: 3.4,
} as const;

/** x, z, 1 / radius and strength of each lamp; its colour beside it. */
export const LAMPS = {
  uLampAt: { value: Array.from({ length: LAMP_COUNT }, () => new Vector4()) },
  uLampColor: { value: Array.from({ length: LAMP_COUNT }, () => new Color(0, 0, 0)) },
};

const UNIFORMS = `
uniform vec4 uLampAt[ ${LAMP_COUNT} ];
uniform vec3 uLampColor[ ${LAMP_COUNT} ];
vec3 lampPools( vec3 at ) {
  vec3 light = vec3( 0.0 );
  if ( at.y > ${LAMP_LIGHT.climb.toFixed(1)} ) return light;
  for ( int i = 0; i < ${LAMP_COUNT}; i ++ ) {
    vec2 d = ( at.xz - uLampAt[ i ].xy ) * uLampAt[ i ].z;
    float k = max( 0.0, 1.0 - dot( d, d ) );
    light += uLampColor[ i ] * ( k * sqrt( k ) * uLampAt[ i ].w );
  }
  return light * ( 1.0 - at.y / ${LAMP_LIGHT.climb.toFixed(1)} );
}`;

/** Leaves the light in `lampLight` and tells the night's sight how bright it is. */
const USE = `
visionLamp = min( 1.0, lampLight.r * ${LAMP_LIGHT.lifts.toFixed(1)} );
lampLight *= ${LAMP_LIGHT.gain.toFixed(1)};`;

interface LampCode {
  vertexHead: string;
  vertex: string;
  fragmentHead: string;
  fragment: string;
}

/**
 * On the ground, whose corners are a metre apart, a pool is worked out for each corner: a seventh
 * of the cost of doing it for each pixel, and it looks the same. Walls have corners metres apart.
 */
export function lampCode(fine: boolean): LampCode {
  return fine
    ? {
        vertexHead: 'varying vec3 vLampWorld;',
        vertex: 'vLampWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
        fragmentHead: `varying vec3 vLampWorld;${UNIFORMS}`,
        fragment: `vec3 lampLight = lampPools( vLampWorld );${USE}`,
      }
    : {
        vertexHead: `varying vec3 vLampLight;${UNIFORMS}`,
        vertex: 'vLampLight = lampPools( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz );',
        fragmentHead: 'varying vec3 vLampLight;',
        fragment: `vec3 lampLight = vLampLight;${USE}`,
      };
}
