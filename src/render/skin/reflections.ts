/** What metal and wet surfaces mirror: a small painted panorama of the street, by night or by day. */
import { Color, DataTexture, EquirectangularReflectionMapping, FloatType, LinearFilter, RGBAFormat, Vector3 } from 'three';
import { PAL } from '../../config/palette';
import { MOON_DIR, SUN_DIR } from '../daylight';

const W = 64;
const H = 32;

/** A street's light: its sky and ground, and the lights in it: direction, how wide (cosine power), colour, strength. */
interface Street {
  sky: number;
  ground: number;
  lights: readonly { dir: readonly [number, number, number]; tight: number; color: number; power: number }[];
}

const NIGHT_STREET: Street = {
  sky: PAL.hemiSky,
  ground: PAL.hemiGround,
  lights: [
    { dir: MOON_DIR.toArray(), tight: 60, color: PAL.moon, power: 7 },
    { dir: [0.8, 0.35, 0.5], tight: 40, color: PAL.lampWarm, power: 3.2 },
    { dir: [-0.6, 0.3, 0.75], tight: 40, color: PAL.lampWarm, power: 2.2 },
  ],
};

const DAY_STREET: Street = {
  sky: PAL.dayHemiSky,
  ground: PAL.dayHemiGround,
  lights: [{ dir: SUN_DIR.toArray(), tight: 90, color: PAL.daySun, power: 12 }],
};

function paint(data: Float32Array, street: Street): void {
  const sky = new Color(street.sky);
  const ground = new Color(street.ground);
  const lights = street.lights.map((l) => ({ dir: new Vector3(...l.dir).normalize(), tight: l.tight, color: new Color(l.color), power: l.power }));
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
}

function panorama(street: Street): DataTexture {
  const data = new Float32Array(W * H * 4);
  paint(data, street);
  const t = new DataTexture(data, W, H, RGBAFormat, FloatType);
  t.mapping = EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

let night: DataTexture | null = null;
let world: DataTexture | null = null;
let worldDay = 0;

/** For the pictures of the menus: always the night street. */
export const nightReflections = (): DataTexture => (night ??= panorama(NIGHT_STREET));

/** For what stands in the city: the street as it is now. */
export const worldReflections = (): DataTexture => (world ??= panorama(worldDay > 0.5 ? DAY_STREET : NIGHT_STREET));

/** Repaints the city's street for the day or the night. */
export function paintWorldReflections(day: number): void {
  if (day > 0.5 === worldDay > 0.5) return;
  worldDay = day;
  if (!world) return;
  paint(world.image.data as Float32Array, day > 0.5 ? DAY_STREET : NIGHT_STREET);
  // The renderer keeps a blurred copy per texture, and makes a new one only once the old is let go.
  world.dispose();
  world.needsUpdate = true;
}
