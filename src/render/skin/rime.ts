/**
 * Zombies frozen by a crate's freeze: rime over their own skin and clothes, in
 * the shader every body is drawn with, so that it costs no draw call and is
 * the same at every level of detail. It settles on what faces up first, in
 * patches of crystals, pales the outline and dulls what shines by itself.
 *
 * How far each body is frozen comes with the body; `uRimeAny` is the most any
 * of them is, and while that is 0 the shader skips all of this.
 */
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';
import { PAL } from '../../config/palette';
import { Rng } from '../../core/rng';

const SIZE = 128;

/** Crystals: needles of ice at a few angles, thicker in blots; tiles both ways. */
function rimeTexture(): DataTexture {
  const rng = new Rng(0x1ce);
  const field = new Float32Array(SIZE * SIZE);
  const at = (x: number, y: number) => ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
  for (let k = 0; k < 26; k++) {
    // Soft blots: where the rime is thick.
    const [cx, cy, r, h] = [rng.int(0, SIZE - 1), rng.int(0, SIZE - 1), rng.range(8, 24), rng.range(0.15, 0.4)];
    for (let y = -Math.ceil(r); y <= r; y++) {
      for (let x = -Math.ceil(r); x <= r; x++) {
        const d = 1 - (x * x + y * y) / (r * r);
        if (d > 0) field[at(cx + x, cy + y)]! += h * d * d;
      }
    }
  }
  for (let k = 0; k < 420; k++) {
    // Needles, at sixty degrees to one another as ice grows.
    const a = (rng.int(0, 5) * Math.PI) / 3 + rng.range(-0.2, 0.2);
    const len = rng.range(4, 13);
    let [x, y] = [rng.range(0, SIZE), rng.range(0, SIZE)];
    for (let i = 0; i < len; i++) {
      field[at(Math.floor(x), Math.floor(y))]! += 0.3 * (1 - i / len);
      x += Math.cos(a);
      y += Math.sin(a);
    }
  }
  const data = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(255 * Math.min(1, 0.12 + field[i]! * 0.72));
  const t = new DataTexture(data, SIZE, SIZE, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** The one set of uniforms every body reads; the game view writes `uRimeAny` once a frame. */
export const RIME = {
  uRimeAny: { value: 0 },
  uRimeMap: { value: rimeTexture() },
  uRimeColor: { value: new Color(PAL.frost) },
  uRimeDeep: { value: new Color(PAL.frostDeep) },
};

export const RIME_HEAD = 'uniform float uRimeAny;\nuniform sampler2D uRimeMap;\nuniform vec3 uRimeColor, uRimeDeep;';

/** Reads `bodyFacing` and changes `diffuseColor`; leaves how frozen the body is in `rimeAll`, and how much of this spot is ice in `rimeHere`. */
export const RIME_FRAGMENT = [
  'float rimeAll = 0.0, rimeHere = 0.0;',
  'if ( uRimeAny > 0.0 ) {',
  '  rimeAll = vBody.w;',
  '  float rimeBlot = texture2D( uRimeMap, vMapUv * 5.0 ).r;',
  '  float rimeGrain = texture2D( uRimeMap, vMapUv * 17.0 ).r;',
  '  float rimeUp = dot( nonPerturbedNormal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );',
  '  float rimeBare = 1.0 - rimeAll * ( 0.70 + 0.42 * rimeUp );',
  '  rimeHere = rimeAll * smoothstep( rimeBare, rimeBare + 0.34, rimeBlot * 0.7 + rimeGrain * 0.45 );',
  // The colours under it go grey first: skin seen through ice, and no teal left to be taken for spit.
  '  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ), 0.68 * rimeAll );',
  '  diffuseColor.rgb = mix( diffuseColor.rgb, mix( uRimeDeep, uRimeColor, 0.2 + rimeGrain ), 0.20 * rimeAll + 0.60 * rimeHere );',
  '  totalEmissiveRadiance += uRimeColor * rimeAll * ( 0.26 * pow( 1.0 - bodyFacing, 2.5 ) + 0.03 * rimeHere );',
  '}',
].join('\n');

/** Bare ice is slick (only where the material has highlights). */
export const RIME_ROUGHNESS = 'roughnessFactor = mix( roughnessFactor, 0.36, 0.6 * rimeAll * ( 1.0 - rimeHere ) );';
