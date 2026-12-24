/**
 * The night's sight in the shaders (Y7): one patch, shared by every lit
 * surface of the world (all flat materials, the ground, blood and scorch
 * decals, gore). After fog it darkens what lies outside the cone of sight and
 * the small circle round the soldier, and gives what is inside the cone the warm
 * cast of a torch. The edges are soft on their inner side, so the light is
 * already down to the dark at the very line where a zombie stops being drawn
 * (the game view hides what is out of sight). What shines by itself (muzzle
 * flashes, tracers, XP orbs, acid spit, the crates' beacons) is left as it is: a
 * glob of acid flying out of the dark can still be dodged. A street lamp still
 * lights its patch of the city out there (`visionLamp`, city/lamp-light.ts).
 *
 * The uniforms are one set for the whole scene, like the scene's fog: the
 * patch hands the same objects to every program, and the night view
 * (`render/night-view.ts`) writes them once a frame.
 */
import { Color, type Material, Vector2 } from 'three';
import { NIGHT } from '../../config/balance';
import { PAL } from '../../config/palette';
import { CONE_HALF } from '../../sim/night';
import { insertAfter, type ShaderPatch } from './shader-patch';

export const NIGHT_VIEW = {
  /** Brightness left outside the sight (0 = black): the streets still read, dimly. */
  dark: 0.16,
  /** The edges fade over these on their inner side: degrees of the cone, metres of its reach and of the circle round the soldier. */
  edgeDeg: 12,
  rangeSoft: 3,
  senseSoft: 0.8,
  /** How far the cone takes on the torch colour (0..1). */
  tintMix: 0.22,
  /** Seconds for the dawn to lift the dark after a victory: the same as the sky's. */
  dawnSec: 4,
} as const;

const DEG = Math.PI / 180;

/** The one set of uniforms every patched program reads. */
export const VISION = {
  uVisionOn: { value: 0 },
  uVisionEye: { value: new Vector2() },
  uVisionDir: { value: new Vector2(0, 1) },
  /** Cosine at the cone's edge (dark) and where it is fully lit. */
  uVisionCosEdge: { value: Math.cos(CONE_HALF) },
  uVisionCosFull: { value: Math.cos(CONE_HALF - NIGHT_VIEW.edgeDeg * DEG) },
  uVisionRange: { value: NIGHT.coneRange },
  uVisionRangeSoft: { value: NIGHT_VIEW.rangeSoft },
  uVisionSense: { value: NIGHT.senseRadius },
  uVisionSenseSoft: { value: NIGHT_VIEW.senseSoft },
  uVisionDark: { value: NIGHT_VIEW.dark },
  uVisionTint: { value: new Color(PAL.nightCone) },
  uVisionTintMix: { value: NIGHT_VIEW.tintMix },
};

const VERTEX = [
  'vec4 visionPos = vec4( transformed, 1.0 );',
  '#ifdef USE_BATCHING',
  'visionPos = batchingMatrix * visionPos;',
  '#endif',
  '#ifdef USE_INSTANCING',
  'visionPos = instanceMatrix * visionPos;',
  '#endif',
  'vVisionXZ = ( modelMatrix * visionPos ).xz;',
].join('\n');

const FRAGMENT_HEAD = [
  'varying vec2 vVisionXZ;',
  'uniform float uVisionOn, uVisionCosEdge, uVisionCosFull, uVisionRange, uVisionRangeSoft, uVisionSense, uVisionSenseSoft, uVisionDark, uVisionTintMix;',
  'uniform vec2 uVisionEye, uVisionDir;',
  'uniform vec3 uVisionTint;',
  '/** 0..1: a lamp on this surface; a material that knows of one sets it. */',
  'float visionLamp = 0.0;',
].join('\n');

const FRAGMENT = [
  'if ( uVisionOn > 0.0 ) {',
  '  vec2 visionD = vVisionXZ - uVisionEye;',
  '  float visionDist = length( visionD );',
  '  float visionCos = visionDist > 1e-4 ? dot( visionD / visionDist, uVisionDir ) : 1.0;',
  '  float visionCone = smoothstep( uVisionCosEdge, uVisionCosFull, visionCos ) * ( 1.0 - smoothstep( uVisionRange - uVisionRangeSoft, uVisionRange, visionDist ) );',
  '  float visionNear = 1.0 - smoothstep( uVisionSense - uVisionSenseSoft, uVisionSense, visionDist );',
  '  float visionLit = max( visionCone, visionNear );',
  '  vec3 visionLight = mix( vec3( uVisionDark ), mix( vec3( 1.0 ), uVisionTint, uVisionTintMix * visionCone ), visionLit );',
  '  visionLight = max( visionLight, vec3( visionLamp ) );',
  '  gl_FragColor.rgb *= mix( vec3( 1.0 ), visionLight, uVisionOn );',
  '}',
].join('\n');

/** The night's sight on one material (see the file's note). Reads world x/z, instancing and batching included. */
export function visionPatch(): ShaderPatch {
  return {
    key: 'vision',
    apply(shader) {
      Object.assign(shader.uniforms, VISION);
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <common>', 'varying vec2 vVisionXZ;');
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <project_vertex>', VERTEX);
      shader.fragmentShader = insertAfter(shader.fragmentShader, '#include <common>', FRAGMENT_HEAD);
      shader.fragmentShader = insertAfter(shader.fragmentShader, '#include <fog_fragment>', FRAGMENT);
    },
  };
}

/** Puts the night's sight on a plain three.js material (one built without `createFlatMaterial`). */
export function withVision<M extends Material>(material: M): M {
  const patch = visionPatch();
  const before = material.onBeforeCompile.bind(material);
  const baseKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    patch.apply(shader);
  };
  material.customProgramCacheKey = () => `${baseKey()}+${patch.key}`;
  return material;
}
