/**
 * The city's materials: ground, buildings and the marks lying on both. All
 * read the same two texture arrays (textures.ts) by the layers written into
 * the geometry (mesh-builder.ts).
 *
 * - `ground` mixes two surfaces by height (dirt settles in the joints, grass
 *   breaks up at its edge) and can be wet: water fills what lies low.
 * - `building` shows one surface, on buildings and on what stands in the
 *   streets; what lies in a room is kept dim. A painted picture (things)
 *   takes the corner's colour only where its paint is.
 * - `mark` is laid over the others, see-through where its picture is.
 *
 * The moon stands behind the walls the camera sees, so a fill light from the
 * camera's side brings out their relief (as SKIN_LOOK.fill does for bodies).
 * On low graphics there are no normals, wetness or reflections.
 *
 * The pictures are painted dark, for the night. By day (daylight.ts) they are
 * lifted to the brightness such ground has in the sun.
 */
import { Color, DoubleSide, MeshLambertMaterial, MeshStandardMaterial, Vector4 } from 'three';
import { PAL } from '../../config/palette';
import { insertAfter, insertBefore, type ShaderPatch } from '../art/shader-patch';
import { visionPatch } from '../art/vision';
import { byDay, DAY, lightDir } from '../daylight';
import { lampCode, LAMPS } from './lamp-light';
import { type Surface, type SurfaceName, SURFACES } from './pictures';
import type { CityUniforms } from './textures';

/** Look of the city; tuned in the game's own light. */
export const CITY_LOOK = {
  /** Strength of the relief. */
  relief: { ground: 1.15, building: 1.2, mark: 1.0 },
  /** Lifts the pictures' darks so they read at night, as SKIN_LOOK.lift does. */
  lift: { ground: 0.8, building: 1.25, mark: 0.95 },
  dayLift: { ground: 3.4, building: 2.0, mark: 2.6 },
  /** Lifted colours pale; by day this gives them back. */
  dayVivid: 1.3,
  /** Fill light: direction to it (world), strength. */
  fillFrom: [0.5, 0.45, 0.74],
  fill: { ground: 0.0, building: 0.62, mark: 0.3 },
  dayFill: { ground: 0.0, building: 0.3, mark: 0.15 },
  /** Water: how dark wet ground gets, and how smooth water is. */
  damp: 0.42,
  dayDamp: 0.3,
  water: 0.24,
  /** What water and glass mirror. */
  mirror: 1.0,
  glow: 1.5,
  /** By day the lamps are off and a lit window hardly shows. */
  dayGlow: 0.12,
  /** Light left in the rooms an occlusion cut opens: they must not read as places to walk into. */
  indoors: 0.42,
  /** The same without shadows (low graphics), where nothing else keeps the moon out. */
  indoorsUnshaded: 0.24,
  /** By day the rooms are dim beside the street, not dark. */
  dayIndoors: 0.62,
  dayIndoorsUnshaded: 0.4,
} as const;

/** Roughness of each surface at mid height, and how much smoother its high, worn parts are. */
const ROUGH: Partial<Record<SurfaceName, readonly [number, number]>> = {
  asphalt: [0.82, 0.12],
  pavement: [0.86, 0.1],
  plaza: [0.74, 0.18],
  roof: [0.8, 0.1],
  tiles: [0.5, 0.2],
  parquet: [0.62, 0.15],
  metal: [0.55, 0.1],
  sheet: [0.5, 0.15],
  leaves: [0.8, 0],
};

/** The last number the shader has of a surface: what the blue of its detail picture means (0: height or cover). */
const PICTURED: Partial<Record<Surface['kind'], number>> = { atlas: 1, painted: 2, cutout: 3 };

export type CityMaterialKind = 'ground' | 'building' | 'mark';

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

const VERTEX_HEAD = `
attribute vec4 tint;
attribute vec4 surf;
varying vec2 vCityUv;
varying vec4 vCityTint;
varying vec2 vCityMix;
flat varying vec2 vCityLayer;`;

const VERTEX = `
vCityUv = uv;
vCityTint = tint;
vCityLayer = surf.xy;
vCityMix = surf.zw / 255.0;`;

/** World-space sky, horizon and lamp glow a smooth surface mirrors. */
const MIRROR = `
vec3 cityMirror( vec3 dir ) {
  float up = clamp( dir.y, 0.0, 1.0 );
  vec3 c = mix( mix( uCityHorizon, uCityHorizonDay, uDay ), mix( uCitySky, uCitySkyDay, uDay ), sqrt( up ) );
  return c + mix( uCityMoon, uCitySun, uDay ) * pow( max( 0.0, dot( dir, ${lightDir()} ) ), 48.0 );
}`;

/** Brightness (linear) of the paint in the pictures of painted things: a car of this grey looks as it was drawn. */
const PAINT_GREY = 0.125;

/**
 * Leaves end where their picture does, and seen from far off, where the picture's small copies have blurred them into the
 * gaps, a little beyond, or a tree would lose its leaves with distance; paint takes the colour, what is not paint (glass, rubber, rust) keeps its own.
 */
const PAINTED = `
vec2 cityStep = max( abs( dFdx( vCityUv ) ), abs( dFdy( vCityUv ) ) ) * float( textureSize( uCityDetail, 0 ).x );
if ( cityS.w > 2.5 && cityDetail.b * ( 1.0 + 0.15 * max( 0.0, log2( max( cityStep.x, cityStep.y ) ) ) ) < 0.5 ) discard;
if ( cityS.w > 1.5 && cityS.w < 2.5 ) cityTint = mix( vec3( 1.0 ), cityTint * ${f(1 / PAINT_GREY)}, smoothstep( 0.2, 0.32, cityDetail.b ) * ( 1.0 - smoothstep( 0.6, 0.74, cityDetail.b ) ) );
cityTint *= vCityTint.a;
`;

function cityPatch(kind: CityMaterialKind, full: boolean, u: CityUniforms): ShaderPatch {
  const L = CITY_LOOK;
  const ground = kind === 'ground';
  const mark = kind === 'mark';
  const lamps = lampCode(kind === 'building');
  const surfaces = {
    value: SURFACES.map((s) => {
      const [rough, polish] = ROUGH[s.name] ?? [0.92, 0.06];
      return new Vector4(s.size, rough, polish, PICTURED[s.kind] ?? 0);
    }),
  };
  const uniforms = {
    uCitySurface: surfaces,
    uCitySky: { value: new Color(PAL.hemiSky).multiplyScalar(0.55) },
    uCityHorizon: { value: new Color(PAL.lampWarm).multiplyScalar(0.12).add(new Color(PAL.hemiSky).multiplyScalar(0.35)) },
    uCityMoon: { value: new Color(PAL.moon).multiplyScalar(1.1) },
    uCitySkyDay: { value: new Color(PAL.daySky) },
    uCityHorizonDay: { value: new Color(PAL.dayFog).multiplyScalar(0.8) },
    uCitySun: { value: new Color(PAL.daySun).multiplyScalar(2) },
  };
  const read = `
vec2 cityUv = vCityUv;
int cityA = int( vCityLayer.x + 0.5 );
vec4 cityS = uCitySurface[ cityA ];
vec3 cityColor = texture( uCityColor, vec3( cityUv, float( cityA ) ) ).rgb;
vec3 cityDetail = texture( uCityDetail, vec3( cityUv, float( cityA ) ) ).rgb;`;
  const mixB = `
int cityB = int( vCityLayer.y + 0.5 );
vec4 cityT = uCitySurface[ cityB ];
vec2 cityUvB = cityUv * cityS.x / cityT.x;
vec3 cityColorB = texture( uCityColor, vec3( cityUvB, float( cityB ) ) ).rgb;
vec3 cityDetailB = texture( uCityDetail, vec3( cityUvB, float( cityB ) ) ).rgb;
float cityW = vCityMix.x;
float cityK = smoothstep( 0.0, 1.0, clamp( 0.5 + ( cityW - 0.5 + ( cityDetailB.b - cityDetail.b ) * 1.7 * min( 1.0, 4.0 * cityW * ( 1.0 - cityW ) ) ) * 2.6, 0.0, 1.0 ) );
cityColor = mix( cityColor, cityColorB, cityK );
cityDetail = mix( cityDetail, cityDetailB, cityK );
cityS = mix( cityS, cityT, cityK );`;
  const wet = `
float cityWet = 1.0 - vCityTint.a;
float cityWater = 0.0;
if ( cityWet > 0.16 ) {
  // Water stands by the lie of the land, not in every pore: the height is read blurred.
  float cityLie = mix( textureLod( uCityDetail, vec3( cityUv, float( cityA ) ), log2( float( textureSize( uCityDetail, 0 ).x ) ) - 4.0 ).b, cityDetail.b, 0.04 );
  cityWater = smoothstep( 0.0, 0.14, cityWet * 1.25 - 0.2 - cityLie * 0.95 );
}
cityColor *= 1.0 - ${byDay(L.damp, L.dayDamp)} * smoothstep( 0.05, 0.6, cityWet ) - 0.25 * cityWater;
// It only shines where it has already closed over the stones, or its edge would glitter.
float cityShine = smoothstep( 0.35, 1.0, cityWater );`;
  const paint = `
vec3 cityTint = vCityTint.rgb * vCityTint.rgb;
${kind === 'building' ? PAINTED : ''}vec3 cityPaint = cityColor;
float cityLift = ${byDay(L.lift[kind], L.dayLift[kind])};
cityColor *= cityLift / ( 1.0 + cityColor * ( cityLift - 1.0 ) );
cityColor = max( vec3( 0.0 ), mix( vec3( dot( cityColor, vec3( 0.3, 0.59, 0.11 ) ) ), cityColor, ${byDay(1, L.dayVivid)} ) );
${mark ? '' : '// A lamp that is off is grey glass.\ncityTint = mix( cityTint, vec3( 0.45 ), vCityMix.y * uDay );\n'}diffuseColor.rgb = cityColor * cityTint;
${mark ? 'diffuseColor.a *= min( 1.0, cityDetail.b * 1.45 ) * vCityTint.a;\nif ( diffuseColor.a < 0.02 ) discard;' : ''}`;
  return {
    key: `city-${kind}-${full ? 'full' : 'plain'}`,
    apply(shader) {
      Object.assign(shader.uniforms, uniforms, LAMPS, DAY, { uCityColor: u.uCityColor, uCityDetail: u.uCityDetail });
      let v = insertAfter(shader.vertexShader, '#include <common>', `${VERTEX_HEAD}\n${lamps.vertexHead}`);
      v = insertAfter(v, '#include <begin_vertex>', `${VERTEX}\n${lamps.vertex}`);
      shader.vertexShader = v;
      let s = insertAfter(
        shader.fragmentShader,
        '#include <common>',
        `
varying vec2 vCityUv;
varying vec4 vCityTint;
varying vec2 vCityMix;
flat varying vec2 vCityLayer;
uniform highp sampler2DArray uCityColor, uCityDetail;
uniform vec4 uCitySurface[ ${SURFACES.length} ];
uniform vec3 uCitySky, uCityHorizon, uCityMoon, uCitySkyDay, uCityHorizonDay, uCitySun;
uniform float uDay;
${lamps.fragmentHead}${full ? MIRROR : ''}`,
      );
      s = insertAfter(s, '#include <map_fragment>', [read, ground ? mixB : '', ground && full ? wet : '', paint].join('\n'));
      if (full) {
        const gloss = mark ? '0.0' : '( cityS.w > 2.5 ? 0.0 : min( cityS.w, 1.0 ) * cityDetail.b )';
        s = insertAfter(
          s,
          '#include <roughnessmap_fragment>',
          `
float cityGloss = ${gloss};
roughnessFactor = mix( cityS.y - cityS.z * ( ${mark ? '0.5' : 'cityDetail.b'} - 0.5 ) * 2.0, 0.14, cityGloss );
${ground ? `roughnessFactor = mix( roughnessFactor * ( 1.0 - 0.35 * smoothstep( 0.1, 0.8, cityWet ) ), ${f(L.water)}, cityShine );\ncityGloss = max( cityGloss, cityShine );` : ''}`,
        );
        const slope = `vec2 cityN = ( cityDetail.rg * 2.0 - 1.0 ) * ${f(L.relief[kind])}`;
        s = insertAfter(
          s,
          '#include <normal_fragment_maps>',
          ground
            ? // Its pictures all lie the same way (right is east, down is south): no need to work the directions out.
              `
{
  ${slope} * ( 1.0 - smoothstep( 0.0, 0.35, cityWater ) );
  normal = normalize( normal + ( viewMatrix * vec4( cityN.x, 0.0, cityN.y, 0.0 ) ).xyz );
}`
            : `
{
  vec3 cityQ0 = dFdx( - vViewPosition ), cityQ1 = dFdy( - vViewPosition );
  vec2 citySt0 = dFdx( vCityUv ), citySt1 = dFdy( vCityUv );
  vec3 cityP1 = cross( cityQ1, normal ), cityP0 = cross( normal, cityQ0 );
  vec3 cityT0 = cityP1 * citySt0.x + cityP0 * citySt1.x;
  vec3 cityB0 = cityP1 * citySt0.y + cityP0 * citySt1.y;
  float cityDet = max( dot( cityT0, cityT0 ), dot( cityB0, cityB0 ) );
  float cityInv = cityDet == 0.0 ? 0.0 : inversesqrt( cityDet );
  ${slope};
  normal = normalize( ( cityT0 * cityN.x + cityB0 * cityN.y ) * cityInv * faceDirection + normal * sqrt( max( 0.05, 1.0 - dot( cityN, cityN ) ) ) );
}`,
        );
        const mirror = mark
          ? ''
          : `
{
  vec3 cityV = normalize( vViewPosition );
  float cityF = 0.04 + 0.96 * pow( 1.0 - saturate( dot( normal, cityV ) ), 5.0 );
  totalEmissiveRadiance += cityMirror( inverseTransformDirection( reflect( - cityV, normal ), viewMatrix ) ) * cityGloss * cityF * ${f(L.mirror)};
}`;
        s = insertAfter(s, '#include <emissivemap_fragment>', mirror);
      }
      const from = L.fillFrom.map((n) => f(n)).join(', ');
      s = insertAfter(
        s,
        '#include <emissivemap_fragment>',
        `${lamps.fragment}
${ground ? '' : 'lampLight *= 1.0 - vCityMix.x;\nvisionLamp *= 1.0 - vCityMix.x;'}
totalEmissiveRadiance += diffuseColor.rgb * lampLight;
totalEmissiveRadiance += cityPaint * vCityMix.y * ${byDay(L.glow, L.dayGlow)};
${L.fill[kind] > 0 ? `totalEmissiveRadiance += diffuseColor.rgb * ( saturate( dot( inverseTransformDirection( normal, viewMatrix ), normalize( vec3( ${from} ) ) ) ) * ${byDay(L.fill[kind], L.dayFill[kind])} );` : ''}`,
      );
      if (!ground) s = insertBefore(s, '#include <opaque_fragment>', `outgoingLight *= mix( 1.0, ${full ? byDay(L.indoors, L.dayIndoors) : byDay(L.indoorsUnshaded, L.dayIndoorsUnshaded)}, vCityMix.x );`);
      shader.fragmentShader = s;
    },
  };
}

export interface CityMaterialOptions {
  /** Off on low graphics: colour only. */
  full: boolean;
  patches?: ShaderPatch[];
}

export function createCityMaterial(kind: CityMaterialKind, uniforms: CityUniforms, o: CityMaterialOptions): MeshStandardMaterial | MeshLambertMaterial {
  const common = {
    shadowSide: DoubleSide,
    ...(kind === 'mark' ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } : {}),
  };
  // Thin things cast their shadow whichever way they face the moon.
  const m = o.full ? new MeshStandardMaterial({ ...common, roughness: 1, metalness: 0 }) : new MeshLambertMaterial(common);
  const patches = [cityPatch(kind, o.full, uniforms), ...(o.patches ?? []), visionPatch()];
  m.onBeforeCompile = (shader) => {
    for (const p of patches) p.apply(shader);
  };
  const key = patches.map((p) => p.key).join('+');
  m.customProgramCacheKey = () => key;
  return m;
}

