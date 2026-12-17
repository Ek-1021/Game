/** Helpers shared by the effects: a radial falloff texture built in code. */
import { DataTexture, LinearFilter, RGBAFormat } from 'three';

const TEX_SIZE = 64;

/**
 * Round falloff, dense in the middle and zero at the rim: `(1 − r²)^power`.
 * All four channels carry it (three.js reads an alphaMap's green channel).
 */
export function radialTexture(power = 1.6): DataTexture {
  const data = new Uint8Array(TEX_SIZE * TEX_SIZE * 4);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const dx = (x + 0.5) / TEX_SIZE - 0.5;
      const dy = (y + 0.5) / TEX_SIZE - 0.5;
      const r = Math.min(1, Math.hypot(dx, dy) * 2);
      const a = Math.round(Math.pow(1 - r * r, power) * 255);
      const i = (y * TEX_SIZE + x) * 4;
      data[i] = a;
      data[i + 1] = a;
      data[i + 2] = a;
      data[i + 3] = a;
    }
  }
  const tex = new DataTexture(data, TEX_SIZE, TEX_SIZE, RGBAFormat);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
