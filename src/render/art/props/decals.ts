/**
 * Flat markings lying on the asphalt: manholes, zebra crossings, parking
 * lines, cracks and puddles. All stay within 4 cm of the ground.
 */
import type { BufferGeometry } from 'three';
import { PAL } from '../../../config/palette';
import type { Rng } from '../../../core/rng';
import { linear } from '../geo';
import { TriBuilder } from '../tri-builder';

function circle(r: number, n: number, ox = 0, oz = 0): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([ox + Math.cos(a) * r, oz + Math.sin(a) * r]);
  }
  return pts;
}

export function manhole(): BufferGeometry {
  const tb = new TriBuilder();
  tb.poly(circle(0.42, 16), 0.008, PAL.asphaltDark);
  tb.poly(circle(0.37, 16), 0.014, PAL.manhole);
  // Cast grid pattern on the lid.
  for (const o of [-0.24, -0.12, 0, 0.12, 0.24]) {
    const h = Math.sqrt(0.33 * 0.33 - o * o);
    tb.ribbon(
      [
        [o, -h],
        [o, h],
      ],
      0.025,
      0.019,
      PAL.metalDark,
    );
    tb.ribbon(
      [
        [-h, o],
        [h, o],
      ],
      0.025,
      0.02,
      PAL.metalDark,
    );
  }
  return tb.build();
}

/** Half a zebra crossing: x ∈ [-2, 2] across one half-road, stripes along Z. */
export function crosswalk(_v: number, rng: Rng): BufferGeometry {
  const tb = new TriBuilder();
  const base = linear(PAL.crosswalk);
  const asphalt = linear(PAL.asphalt);
  for (let i = 0; i < 5; i++) {
    const x = -1.7 + i * 0.85;
    let z = -1.3;
    while (z < 1.3) {
      const seg = rng.range(0.35, 1.1);
      const z1 = Math.min(1.3, z + seg);
      const wear = rng.range(0, 0.45);
      const c = base.clone().lerp(asphalt, wear);
      tb.rect(x - 0.25, z, x + 0.25, z1, 0.012, c);
      z = z1 + rng.range(0.03, 0.14);
    }
  }
  return tb.build();
}

/** One painted parking-bay line along Z, 5 m long. */
export function parkingLine(_v: number, rng: Rng): BufferGeometry {
  const tb = new TriBuilder();
  const base = linear(PAL.crosswalk);
  const asphalt = linear(PAL.asphalt);
  let z = -2.5;
  while (z < 2.5) {
    const z1 = Math.min(2.5, z + rng.range(0.6, 1.8));
    tb.rect(-0.06, z, 0.06, z1, 0.012, base.clone().lerp(asphalt, rng.range(0.1, 0.5)));
    z = z1 + rng.range(0.05, 0.25);
  }
  return tb.build();
}

export function crack(variant: number, rng: Rng): BufferGeometry {
  const tb = new TriBuilder();
  const walk = (x: number, z: number, dir: number, len: number, n: number): [number, number][] => {
    const pts: [number, number][] = [[x, z]];
    for (let i = 0; i < n; i++) {
      dir += rng.range(-0.55, 0.55);
      x += Math.cos(dir) * (len / n);
      z += Math.sin(dir) * (len / n);
      pts.push([x, z]);
    }
    return pts;
  };
  const main = walk(-0.9, rng.range(-0.15, 0.15), rng.range(-0.2, 0.2), 1.8, 9);
  tb.ribbon(main, (t) => 0.055 * (1 - Math.abs(t - 0.45) * 1.3) + 0.012, 0.006, PAL.crack);
  for (let b = 0; b < variant + 1; b++) {
    const from = main[rng.int(2, main.length - 3)]!;
    const branch = walk(from[0], from[1], rng.range(0, Math.PI * 2), rng.range(0.4, 0.8), 5);
    tb.ribbon(branch, (t) => 0.03 * (1 - t) + 0.008, 0.007, PAL.crack);
  }
  return tb.build();
}

export function puddle(variant: number, rng: Rng): BufferGeometry {
  const tb = new TriBuilder();
  const color = linear(PAL.puddle);
  const n = 16;
  const r0 = 0.55 + variant * 0.15;
  const p1 = rng.range(0, 6.28);
  const p2 = rng.range(0, 6.28);
  const rim: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = r0 * (1 + 0.22 * Math.sin(2 * a + p1) + 0.14 * Math.sin(3 * a + p2) + rng.range(-0.06, 0.06));
    rim.push([Math.cos(a) * r * 1.35, Math.sin(a) * r]);
  }
  for (let i = 0; i < n; i++) {
    const [ax, az] = rim[i]!;
    const [bx, bz] = rim[(i + 1) % n]!;
    tb.tri(0, 0.008, 0, bx, 0.008, bz, ax, 0.008, az, color);
  }
  return tb.build();
}
