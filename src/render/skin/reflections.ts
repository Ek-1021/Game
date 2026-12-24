/** What metal and wet surfaces mirror: a night street, painted once into a small panorama. */
import { Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, RGBAFormat, Vector3 } from 'three';
import { PAL } from '../../config/palette';

const W = 64;
const H = 32;

/** The lights in it: direction, how wide (cosine power), colour, strength. */
const LIGHTS: readonly { dir: [number, number, number]; tight: number; color: number; power: number }[] = [
  { dir: [-0.55, 1, -0.38], tight: 60, color: PAL.moon, power: 7 },
  { dir: [0.8, 0.35, 0.5], tight: 40, color: PAL.lampWarm, power: 3.2 },
  { dir: [-0.6, 0.3, 0.75], tight: 40, color: PAL.lampWarm, power: 2.2 },
];

let made: DataTexture | null = null;

export function nightReflections(): DataTexture {
  if (made) return made;
  const data = new Float32Array(W * H * 4);
  const sky = new Color(PAL.hemiSky);
  const ground = new Color(PAL.hemiGround);
  const lights = LIGHTS.map((l) => ({ dir: new Vector3(...l.dir).normalize(), tight: l.tight, color: new Color(l.color), power: l.power }));
  const d = new Vector3();
  const c = new Color();
  for (let j = 0; j < H; j++) {
    const polar = ((j + 0.5) / H - 0.5) * Math.PI; // the first row is straight down
    for (let i = 0; i < W; i++) {
      const a = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      d.set(Math.cos(polar) * Math.cos(a), Math.sin(polar), Math.cos(polar) * Math.sin(a));
      // Brightest at the horizon, where the street's lit walls are.
      const up = d.y;
      const wall = Math.exp(-12 * up * up);
      c.lerpColors(ground, sky, up * 0.5 + 0.5).multiplyScalar(0.35 + 0.75 * wall);
      for (const l of lights) {
        const k = Math.pow(Math.max(0, d.dot(l.dir)), l.tight) * l.power;
        c.r += l.color.r * k;
        c.g += l.color.g * k;
        c.b += l.color.b * k;
      }
      const o = (j * W + i) * 4;
      data[o] = c.r;
      data[o + 1] = c.g;
      data[o + 2] = c.b;
      data[o + 3] = 1;
    }
  }
  made = new DataTexture(data, W, H, RGBAFormat, FloatType);
  made.mapping = EquirectangularReflectionMapping;
  made.minFilter = made.magFilter = LinearFilter;
  made.needsUpdate = true;
  return made;
}
