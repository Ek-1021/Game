/**
 * The simulation's collision shapes (src/sim/prop-shapes.ts) must match the
 * models the renderer draws, built from the very same template stream:
 * - every part of a model that stands between STEP_OVER and BODY_TOP lies
 *   inside a shape, so nothing can be walked through;
 * - no shape reaches more than TIGHT past the model, so there are no
 *   invisible walls;
 * - each shape's `top` is the model's highest point over that shape, so
 *   bullets and spit are stopped by what is drawn there.
 */
import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { isSolid, PROP_TYPES, PROP_VARIANTS, propAlone } from '../../src/render/art/props';
import { LAYER, sizeOf } from '../../src/render/city/pictures';
import type { PropType } from '../../src/sim/city-layout';
import { kit } from './city-stuff';
import {
  builtSize,
  PROP_SIZE_STEP,
  PROP_TYPE_ORDER,
  propShapes,
  sizeKeyOf,
  STEP_OVER,
  templateRng,
  type PropShape,
} from '../../src/sim/prop-shapes';

/** Things above this height do not stop a walking body (canopies, lamp arms, mirrors). */
const BODY_TOP = 0.9;
/** How far past its shape a model may reach (m). */
const CONTAIN = 0.03;
/** How far a shape may reach past the model (m). */
const TIGHT = 0.15;
/** Grid step for model columns (m). */
const GRID = 0.05;

/** Types a body walks through on purpose (see the T1 rulings). */
const PASSABLE: readonly PropType[] = ['cone', 'bush', 'debris'];

/** Of bars, coils and crossed beams: nobody slips between them, so more air may lie inside their shapes (m), and each bar counts. */
const BARRED: Partial<Record<PropType, number>> = { hedgehog: 0.42, razorWire: 0.25, crowdFence: 0.2 };

/** Sizes the layout can ask for, per size-kind type (src/sim/city-layout.ts). */
const LAYOUT_SIZES: Partial<Record<PropType, [number, number]>> = {
  wallRuin: [5, 11],
  rubblePile: [1.4, 3.4],
};

/** A metal or wooden strip narrower than this is a bar, a wire or a twig (m). */
const WIRE = 0.028;
/** On the page of leaves, bark lies below this (m from its top); above it are leaves, twigs and weeds, which give way. */
const BARK_FROM = 3.02;
const apart = (p: number[], q: number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);

interface Tri {
  a: number[];
  b: number[];
  c: number[];
}

function triangles(g: BufferGeometry, bars = false): Tri[] {
  const pos = g.getAttribute('position');
  const surf = g.getAttribute('surf');
  const uv = g.getAttribute('uv');
  const idx = g.getIndex();
  const n = idx ? idx.count : pos.count;
  const k = (i: number) => (idx ? idx.getX(i) : i);
  const out: Tri[] = [];
  for (let t = 0; t < n; t += 3) {
    const ids = [k(t), k(t + 1), k(t + 2)];
    // Flames and lamp glow are light, not matter.
    if (ids.some((i) => surf.getW(i) > 0)) continue;
    if (ids.every((i) => surf.getX(i) === LAYER.leaves && uv.getY(i) * sizeOf(LAYER.leaves) < BARK_FROM)) continue;
    const [a, b, c] = ids.map((i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]) as [number[], number[], number[]];
    // Rebar, wire and twigs are a finger thick: shots and bodies slip past them (see the T1 rulings).
    if (!bars && ids.every((i) => surf.getX(i) === LAYER.metal || surf.getX(i) === LAYER.leaves) && Math.min(apart(a, b), apart(b, c), apart(c, a)) < WIRE) continue;
    out.push({ a, b, c });
  }
  return out;
}

/** XZ points of the model where it stands between STEP_OVER and BODY_TOP (triangles clipped to that slab). */
function bodyPoints(tris: Tri[]): [number, number][] {
  const pts: [number, number][] = [];
  for (const t of tris) {
    let poly = [t.a, t.b, t.c];
    for (const [h, above] of [
      [STEP_OVER, true],
      [BODY_TOP, false],
    ] as const) {
      const next: number[][] = [];
      for (let e = 0; e < poly.length; e++) {
        const p = poly[e]!;
        const q = poly[(e + 1) % poly.length]!;
        const pin = above ? p[1]! >= h : p[1]! <= h;
        const qin = above ? q[1]! >= h : q[1]! <= h;
        if (pin) next.push(p);
        if (pin !== qin) {
          const s = (h - p[1]!) / (q[1]! - p[1]!);
          next.push([p[0]! + s * (q[0]! - p[0]!), h, p[2]! + s * (q[2]! - p[2]!)]);
        }
      }
      poly = next;
      if (poly.length === 0) break;
    }
    for (const p of poly) pts.push([p[0]!, p[2]!]);
  }
  return pts;
}

/** Highest model surface over each grid point (0 where nothing is above the ground). */
class Columns {
  readonly x0: number;
  readonly z0: number;
  readonly nx: number;
  readonly nz: number;
  readonly h: Float32Array;

  constructor(tris: Tri[]) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const t of tris) {
      for (const p of [t.a, t.b, t.c]) {
        minX = Math.min(minX, p[0]!);
        maxX = Math.max(maxX, p[0]!);
        minZ = Math.min(minZ, p[2]!);
        maxZ = Math.max(maxZ, p[2]!);
      }
    }
    this.x0 = Math.floor(minX / GRID) * GRID - GRID * 4;
    this.z0 = Math.floor(minZ / GRID) * GRID - GRID * 4;
    this.nx = Math.ceil((maxX - this.x0) / GRID) + 8;
    this.nz = Math.ceil((maxZ - this.z0) / GRID) + 8;
    this.h = new Float32Array(this.nx * this.nz);
    for (const { a, b, c } of tris) {
      const d = (b[2]! - c[2]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[2]! - c[2]!);
      if (Math.abs(d) < 1e-9) continue; // seen edge-on from above
      const i0 = Math.max(0, Math.floor((Math.min(a[0]!, b[0]!, c[0]!) - this.x0) / GRID));
      const i1 = Math.min(this.nx - 1, Math.ceil((Math.max(a[0]!, b[0]!, c[0]!) - this.x0) / GRID));
      const j0 = Math.max(0, Math.floor((Math.min(a[2]!, b[2]!, c[2]!) - this.z0) / GRID));
      const j1 = Math.min(this.nz - 1, Math.ceil((Math.max(a[2]!, b[2]!, c[2]!) - this.z0) / GRID));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const px = this.x0 + i * GRID;
          const pz = this.z0 + j * GRID;
          const l1 = ((b[2]! - c[2]!) * (px - c[0]!) + (c[0]! - b[0]!) * (pz - c[2]!)) / d;
          const l2 = ((c[2]! - a[2]!) * (px - c[0]!) + (a[0]! - c[0]!) * (pz - c[2]!)) / d;
          const l3 = 1 - l1 - l2;
          if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
          const y = l1 * a[1]! + l2 * b[1]! + l3 * c[1]!;
          const k = j * this.nx + i;
          if (y > (this.h[k] as number)) this.h[k] = y;
        }
      }
    }
  }

  point(i: number, j: number): [number, number] {
    return [this.x0 + i * GRID, this.z0 + j * GRID];
  }

  at(i: number, j: number): number {
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return 0;
    return this.h[j * this.nx + i] as number;
  }
}

/** Signed distance from (x, z) to the shape's outline (negative inside). */
function distance(s: PropShape, x: number, z: number): number {
  if (s.kind === 'circle') return Math.hypot(x - s.ox, z - s.oz) - s.r;
  const dx = Math.abs(x - s.ox) - s.hx;
  const dz = Math.abs(z - s.oz) - s.hz;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
  return outside > 0 ? outside : Math.max(dx, dz);
}

function sizesOf(type: PropType): number[] {
  const range = LAYOUT_SIZES[type];
  const step = PROP_SIZE_STEP[type];
  if (!range || !step) return [1];
  const out: number[] = [];
  for (let k = Math.round(range[0] / step); k <= Math.round(range[1] / step); k++) out.push(k * step);
  return out;
}

const SOLID = PROP_TYPES;

describe('prop shapes follow the art', () => {
  it('lists prop types in the order the art seeds its templates with', () => {
    // (what lies flat on the ground comes last there, and has no model)
    expect(PROP_TYPE_ORDER.slice(0, PROP_TYPES.length)).toEqual([...PROP_TYPES]);
    expect(PROP_TYPE_ORDER.slice(PROP_TYPES.length).some(isSolid)).toBe(false);
  });

  it('builds models at the size the shapes assume', () => {
    expect(builtSize('wallRuin', 7.13)).toBeCloseTo(7.25, 9);
    expect(sizeKeyOf('wallRuin', 7.13)).toBe(29);
    expect(builtSize('tree', 1.2)).toBe(1.2);
    expect(sizeKeyOf('tree', 1.2)).toBe(0);
  });

  it('gives decals and passable props no shape', () => {
    for (const type of PROP_TYPE_ORDER) {
      const solid = isSolid(type);
      if (solid && !PASSABLE.includes(type)) continue;
      for (let v = 0; v < (solid ? PROP_VARIANTS[type] : 1); v++) expect(propShapes(type, v, 1), `${type}/${v}`).toEqual([]);
    }
  });

  it('keeps debris below the step-over height, so passing over it is honest', () => {
    for (let v = 0; v < PROP_VARIANTS.debris; v++) {
      const g = propAlone(kit, 'debris', v, templateRng('debris', v, 0), 1);
      expect(bodyPoints(triangles(g)), `debris/${v}`).toEqual([]);
    }
  });

  for (const type of SOLID.filter((t) => !PASSABLE.includes(t))) {
    // One test a variant: the ruined walls come in many sizes, too much for one.
    for (let v = 0; v < PROP_VARIANTS[type]; v++) {
      it(`${type}/${v}: shapes cover the model, hug it and stand as tall as it`, () => {
        for (const size of sizesOf(type)) {
          const label = `${type}/${v}${size !== 1 ? ` @${size.toFixed(2)}` : ''}`;
          const g = propAlone(kit, type, v, templateRng(type, v, sizeKeyOf(type, size)), builtSize(type, size));
          const shapes = propShapes(type, v, size);
          expect(shapes.length, label).toBeGreaterThan(0);
          const tight = BARRED[type] ?? TIGHT;
          const tris = triangles(g, type in BARRED);
          let worstOut = 0;
          for (const [x, z] of bodyPoints(tris)) {
            worstOut = Math.max(worstOut, Math.min(...shapes.map((s) => distance(s, x, z))));
          }
          expect(worstOut, `${label}: model reaches past its shapes by`).toBeLessThanOrEqual(CONTAIN);
  
          const cols = new Columns(tris);
          const reach = Math.ceil(tight / GRID);
          for (const [si, s] of shapes.entries()) {
            let maxCol = 0;
            // Highest model point within one grid step of the shape: the grid can fall either side of a sharp peak.
            let maxNear = 0;
            let worstGap = 0;
            for (let j = 0; j < cols.nz; j++) {
              for (let i = 0; i < cols.nx; i++) {
                const [x, z] = cols.point(i, j);
                // Each grid point belongs to the shape it lies deepest in; on a shared edge to the taller, which stops what comes there.
                const d = distance(s, x, z);
                if (d <= GRID + 1e-9) maxNear = Math.max(maxNear, cols.at(i, j));
                if (d > 1e-9 || shapes.some((o) => distance(o, x, z) < d - (o.top > s.top ? -1e-3 : 1e-9))) continue;
                maxCol = Math.max(maxCol, cols.at(i, j));
                // Nearest grid point where the model stands at least STEP_OVER tall.
                let near = cols.at(i, j) >= STEP_OVER ? 0 : Infinity;
                for (let dj = -reach - 1; dj <= reach + 1 && near > 0; dj++) {
                  for (let di = -reach - 1; di <= reach + 1; di++) {
                    if (cols.at(i + di, j + dj) >= STEP_OVER) near = Math.min(near, Math.hypot(di, dj) * GRID);
                  }
                }
                worstGap = Math.max(worstGap, near);
              }
            }
            expect(worstGap, `${label} shape ${si}: empty space inside the shape`).toBeLessThanOrEqual(tight + 1e-9);
            const topTol = type === 'rubblePile' ? 0.1 * size : 0.12;
            expect(s.top, `${label} shape ${si}: top against model height ${maxCol.toFixed(2)}`).toBeGreaterThanOrEqual(maxCol - topTol);
            expect(s.top, `${label} shape ${si}: top against model height ${maxCol.toFixed(2)}`).toBeLessThanOrEqual(maxNear + Math.max(0.05, topTol / 2));
          }
        }
      });
    }
  }

  it('scales shapes with uniformly scaled props', () => {
    const one = propShapes('tree', 0, 1);
    const big = propShapes('tree', 0, 1.25);
    expect(big).toHaveLength(one.length);
    const [a, b] = [one[0]!, big[0]!];
    expect(b.top).toBeCloseTo(a.top * 1.25, 9);
    if (a.kind === 'circle' && b.kind === 'circle') expect(b.r).toBeCloseTo(a.r * 1.25, 9);
    else throw new Error('tree trunk should be a circle');
  });
});
