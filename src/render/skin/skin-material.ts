/**
 * The material of the skinned characters: a colour texture and a detail
 * texture (red/green: the surface's normal, blue: how much it shines by
 * itself, such as eyes and an acid sac), skinned on the GPU from a texture
 * of bone matrices, one row per body, so a whole crowd is one draw call.
 *
 * Per body the crowd also passes a hit flash, a shade (no two walkers quite
 * the same), a heat that brightens what shines (a Spitter charging, an
 * Exploder about to burst) and how far it is frozen over (rime.ts).
 */
import {
  Color,
  type DataTexture,
  type IUniform,
  MeshDepthMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  ShaderChunk,
  type Side,
  type Texture,
  Vector2,
} from 'three';
import { PAL } from '../../config/palette';
import { insertAfter, insertBefore, type ShaderPatch } from '../art/shader-patch';
import { RIME, RIME_FRAGMENT, RIME_HEAD, RIME_ROUGHNESS } from './rime';
import { visionPatch } from '../art/vision';
import { byDay, DAY, NO_DAY } from '../daylight';

/** Per-body attribute: hit flash 0..1, shade −1..1, heat 0..1, frost 0..1. */
export const BODY_ATTRIBUTE = 'aBody';

/** Looks shared by every character; tuned from screenshots. */
export const SKIN_LOOK = {
  roughness: 0.88,
  normalScale: 1,
  /** Strength of what shiny surfaces mirror. */
  reflections: 1,
  /** Emissive strength of the detail texture's blue channel, cold and at full heat. */
  glow: 1.5,
  heatGlow: 2.2,
  /** Lifts the textures' darks: from the game's camera, at night, a body has to read against the street. */
  lift: 3.8,
  /** … and the soldier's: his cloth is lighter to begin with. */
  liftCloth: 2.8,
  /** By day (daylight.ts) the sun does most of that: the share of the lift that is left. */
  dayLift: 0.68,
  /** Keeps the lifted colours from paling: the zombies' hides, and the soldier's camouflage. */
  vivid: 1.42,
  vividCloth: 1.05,
  /** A faint light from where the camera is: the moon stands behind the bodies, so the side that is seen lies in its shade. */
  fill: 0.34,
  dayFill: 0.2,
  /** A cold edge of moonlight round every body: its strength, and how thin it is. */
  rim: 0.18,
  dayRim: 0.05,
  rimPower: 3.5,
  /** By day a body that is hit flashes less, or it would vanish on the sunlit ground. */
  dayFlash: 0.4,
  /** How far one body's brightness may stray from the next. */
  shade: 0.16,
} as const;

export interface SkinTextures {
  color: Texture;
  detail: Texture;
  /** Red: occlusion, green: roughness, blue: metal (the soldier). */
  surface?: Texture;
}

export interface SkinMaterialOptions {
  textures: SkinTextures;
  bones: DataTexture;
  flash: Color;
  /** 'full' = normal map and highlights; 'plain' = diffuse only, for weak phones. */
  detail: 'full' | 'plain';
  /** Torn cloth and hair have holes. */
  cutout?: boolean;
  side?: Side;
  transparent?: boolean;
  depthWrite?: boolean;
  /** What shiny surfaces mirror (`worldReflections`); none: they only catch the lights. */
  reflections?: Texture;
  /** Darkened outside the night's sight and lit by the day; off for a picture drawn away from the world. */
  vision?: boolean;
  patches?: ShaderPatch[];
}

const SKIN_VERTEX_HEAD = [
  'attribute vec4 bones;',
  'attribute vec4 weights;',
  'uniform highp sampler2D uBones;',
  'mat4 bodyBone( float bone ) {',
  '  int x = int( bone + 0.5 ) * 3;',
  '  vec4 a = texelFetch( uBones, ivec2( x, gl_InstanceID ), 0 );',
  '  vec4 b = texelFetch( uBones, ivec2( x + 1, gl_InstanceID ), 0 );',
  '  vec4 c = texelFetch( uBones, ivec2( x + 2, gl_InstanceID ), 0 );',
  '  return mat4( a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0 );',
  '}',
  'mat4 bodySkin() {',
  '  mat4 m = bodyBone( bones.x ) * weights.x;',
  '  if ( weights.y > 0.0 ) m += bodyBone( bones.y ) * weights.y;',
  '  if ( weights.z > 0.0 ) m += bodyBone( bones.z ) * weights.z;',
  '  if ( weights.w > 0.0 ) m += bodyBone( bones.w ) * weights.w;',
  '  return m;',
  '}',
].join('\n');

/** Moves the vertices with the bones. `normals`: the shader lights the surface (not the shadow pass). */
export function skinPatch(bones: DataTexture, normals: boolean): ShaderPatch {
  return {
    key: normals ? 'skin' : 'skinDepth',
    apply(shader) {
      shader.uniforms.uBones = { value: bones };
      let v = insertAfter(shader.vertexShader, '#include <common>', SKIN_VERTEX_HEAD);
      if (normals) {
        v = insertBefore(v, '#include <beginnormal_vertex>', 'mat4 skinned = bodySkin();');
        v = insertAfter(v, '#include <beginnormal_vertex>', 'objectNormal = mat3( skinned ) * objectNormal;');
        v = insertAfter(v, '#include <begin_vertex>', 'transformed = ( skinned * vec4( transformed, 1.0 ) ).xyz;');
      } else {
        v = insertAfter(v, '#include <begin_vertex>', 'transformed = ( bodySkin() * vec4( transformed, 1.0 ) ).xyz;');
      }
      shader.vertexShader = v;
    },
  };
}

const NORMAL_READ = 'texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;';

/** Works the normal's z out from its x and y: the detail texture's blue holds something else. */
function normalPatch(): ShaderPatch {
  return {
    key: 'normalXY',
    apply(shader) {
      const chunk = ShaderChunk.normal_fragment_maps;
      if (!chunk.includes(NORMAL_READ)) throw new Error('shader marker missing: the normal map read');
      const read = `${NORMAL_READ}\n\tmapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );`;
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', chunk.replace(NORMAL_READ, read));
    },
  };
}

/** Hit flash, shade and glow; the detail texture's blue is glow, so the normal's z is worked out from x and y. */
function bodyPatch(detail: Texture, flash: Color, lift: number, vivid: number, full: boolean, world: boolean): ShaderPatch {
  const uniforms: Record<string, IUniform> = {
    uFlashColor: { value: flash },
    uDetail: { value: detail },
    uGlow: { value: new Vector2(SKIN_LOOK.glow, SKIN_LOOK.heatGlow) },
    uShade: { value: SKIN_LOOK.shade },
    uLift: { value: lift },
    uVivid: { value: vivid },
    uRim: { value: new Color(PAL.moon) },
    ...(world ? DAY : NO_DAY),
  };
  return {
    key: full ? 'body' : 'bodyPlain',
    apply(shader) {
      Object.assign(shader.uniforms, uniforms, RIME);
      shader.vertexShader = insertAfter(
        shader.vertexShader,
        '#include <common>',
        `attribute vec4 ${BODY_ATTRIBUTE};\nvarying vec4 vBody;\nvarying float vFlash;`,
      );
      shader.vertexShader = insertAfter(
        shader.vertexShader,
        '#include <begin_vertex>',
        `vBody = ${BODY_ATTRIBUTE};\nvFlash = vBody.x;`,
      );
      let f = insertAfter(
        shader.fragmentShader,
        '#include <common>',
        `varying vec4 vBody;\nvarying float vFlash;\nuniform vec3 uFlashColor;\nuniform vec2 uGlow;\nuniform float uShade, uLift, uVivid, uDay;\nuniform vec3 uRim;\nuniform sampler2D uDetail;\n${RIME_HEAD}`,
      );
      f = insertAfter(
        f,
        '#include <map_fragment>',
        [
          // What shines keeps the colour it was painted with.
          'vec3 bodyPaint = diffuseColor.rgb;',
          `float bodyLift = uLift * ${byDay(1, SKIN_LOOK.dayLift)};`,
          'diffuseColor.rgb *= bodyLift / ( 1.0 + diffuseColor.rgb * ( bodyLift - 1.0 ) ) * ( 1.0 + vBody.y * uShade );',
          'diffuseColor.rgb = max( vec3( 0.0 ), mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ), diffuseColor.rgb, uVivid ) );',
        ].join('\n'),
      );
      f = insertAfter(
        f,
        '#include <emissivemap_fragment>',
        [
          'float bodyFacing = saturate( dot( normalize( vViewPosition ), nonPerturbedNormal ) );',
          `float bodyRim = pow( 1.0 - bodyFacing, ${SKIN_LOOK.rimPower.toFixed(1)} );`,
          RIME_FRAGMENT,
          ...(full ? [RIME_ROUGHNESS] : []),
          `totalEmissiveRadiance += diffuseColor.rgb * bodyFacing * ${byDay(SKIN_LOOK.fill, SKIN_LOOK.dayFill)};`,
          `totalEmissiveRadiance += uRim * bodyRim * ${byDay(SKIN_LOOK.rim, SKIN_LOOK.dayRim)} * ( 0.15 + diffuseColor.rgb );`,
          'float bodyGlow = texture2D( uDetail, vMapUv ).b;',
          'totalEmissiveRadiance += bodyPaint * bodyGlow * ( 1.0 - 0.85 * rimeAll ) * mix( uGlow.x, uGlow.x + uGlow.y, vBody.z );',
          `totalEmissiveRadiance += uFlashColor * ( vFlash * ${byDay(1, SKIN_LOOK.dayFlash)} );`,
        ].join('\n'),
      );
      shader.fragmentShader = f;
    },
  };
}

function patched<M extends MeshStandardMaterial | MeshLambertMaterial | MeshDepthMaterial>(m: M, kind: string, patches: ShaderPatch[]): M {
  m.onBeforeCompile = (shader) => {
    for (const p of patches) p.apply(shader);
  };
  const key = `${kind}:${patches.map((p) => p.key).join('+')}`;
  m.customProgramCacheKey = () => key;
  return m;
}

type SurfaceOptions = Pick<
  SkinMaterialOptions,
  'textures' | 'detail' | 'cutout' | 'side' | 'transparent' | 'depthWrite' | 'reflections'
>;

function surface(o: SurfaceOptions): MeshStandardMaterial | MeshLambertMaterial {
  const common = {
    map: o.textures.color,
    alphaTest: o.cutout ? 0.5 : 0,
    transparent: o.transparent ?? false,
    depthWrite: o.depthWrite ?? true,
    ...(o.side !== undefined ? { side: o.side } : {}),
  };
  if (o.detail === 'plain') return new MeshLambertMaterial(common);
  const s = o.textures.surface;
  return new MeshStandardMaterial({
    ...common,
    normalMap: o.textures.detail,
    // The textures' v runs down (they are not flipped on upload), so the normal's y does too.
    normalScale: new Vector2(SKIN_LOOK.normalScale, -SKIN_LOOK.normalScale),
    roughness: s ? 1 : SKIN_LOOK.roughness,
    metalness: s ? 1 : 0,
    ...(s ? { roughnessMap: s, metalnessMap: s } : {}),
    ...(o.reflections ? { envMap: o.reflections, envMapIntensity: SKIN_LOOK.reflections } : {}),
  });
}

export function createSkinMaterial(o: SkinMaterialOptions): MeshStandardMaterial | MeshLambertMaterial {
  // Only the soldier has a surface texture.
  const cloth = o.textures.surface !== undefined;
  const full = o.detail === 'full';
  return patched(surface(o), full ? 'skinFull' : 'skinPlain', [
    skinPatch(o.bones, true),
    bodyPatch(o.textures.detail, o.flash, cloth ? SKIN_LOOK.liftCloth : SKIN_LOOK.lift, cloth ? SKIN_LOOK.vividCloth : SKIN_LOOK.vivid, full, o.vision !== false),
    ...(full ? [normalPatch()] : []),
    ...(o.patches ?? []),
    ...(o.vision === false ? [] : [visionPatch()]),
  ]);
}

/** Lifts the darks of a surface's colour and leaves its lights: 1 changes nothing. */
function liftPatch(lift: number): ShaderPatch {
  return {
    key: `lift${lift}`,
    apply(shader) {
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <map_fragment>',
        `diffuseColor.rgb *= ${lift.toFixed(2)} / ( 1.0 + diffuseColor.rgb * ${(lift - 1).toFixed(2)} );`,
      );
    },
  };
}

/** The same surface for a rigid thing, such as a gun: no bones, no flash. */
export function createRigidMaterial(o: SurfaceOptions & Pick<SkinMaterialOptions, 'vision'> & { lift?: number }): MeshStandardMaterial | MeshLambertMaterial {
  const full = o.detail === 'full';
  return patched(surface(o), full ? 'rigidFull' : 'rigidPlain', [
    ...(full ? [normalPatch()] : []),
    ...(o.lift !== undefined ? [liftPatch(o.lift)] : []),
    ...(o.vision === false ? [] : [visionPatch()]),
  ]);
}

/** The shadow pass's material: the same bones, the same holes. */
export function createSkinDepthMaterial(o: Pick<SkinMaterialOptions, 'bones' | 'cutout' | 'textures'>): MeshDepthMaterial {
  const m = new MeshDepthMaterial(o.cutout ? { map: o.textures.color, alphaTest: 0.5 } : {});
  return patched(m, 'skinShadow', [skinPatch(o.bones, false)]);
}
