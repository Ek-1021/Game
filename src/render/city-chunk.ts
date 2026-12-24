/**
 * Turns one ChunkLayout into a handful of merged geometries in chunk-local
 * space ([0, 40] on X and Z, positioned at the chunk origin by CityView):
 *
 * - `ground`: asphalt, kerbs, pavements, block surfaces (textured);
 * - `marks`: what lies on the ground and the walls: cracks, paint, dirt,
 *   graffiti (textured, see-through);
 * - `buildings`: buildings with their rooms, roofs and rubble, and the
 *   modelled props (textured);
 * - `props`: the props not modelled yet, plus the glowing heads of lit
 *   streetlights (vertex colours).
 *
 * Props come from a template cache: one geometry per type, variant and size
 * bucket, with ambient occlusion baked into it once. A chunk only copies
 * transformed template vertices, so streaming a new chunk stays cheap.
 */
import { BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Vector3 } from 'three';
import { CHUNK_SIZE, type ChunkLayout, type PropPlacement } from '../sim/city-layout';
import { builtSize, PROP_SIZE_STEP, sizeKeyOf, templateRng } from '../sim/prop-shapes';
import { bakeAO } from './art/ao';
import { raiseBuilding } from './art/buildings';
import { buildGround, groundHeightAt } from './art/ground';
import { buildProp, isModelled, isSolid, LAMP_HEADS, lampGlow, type PlainProp, PROP_VARIANTS, propSizeKind, raiseProp } from './art/props';
import type { Kit } from './city/kit';
import { MeshBuilder } from './city/mesh-builder';

export interface ChunkGeometry {
  ground: BufferGeometry;
  marks: BufferGeometry;
  buildings: BufferGeometry;
  props: BufferGeometry;
}

/** Template baking settings; tuned from close-up screenshots. */
export const PROP_AO = {
  distance: 0.7,
  strength: 0.75,
  /** Size buckets (m) for props generated at their layout size; shared with the collision shapes. */
  sizeStep: PROP_SIZE_STEP,
  /** Lamp head ↔ light spot matching tolerance (m). */
  lampMatch: 0.05,
} as const;

/** Cache of prop geometries in model space, AO baked once per template. */
export class PropTemplates {
  private readonly cache = new Map<string, BufferGeometry>();
  private readonly aoSamples: number;

  constructor(opts: { aoSamples: number }) {
    this.aoSamples = opts.aoSamples;
  }

  get size(): number {
    return this.cache.size;
  }

  get(type: PlainProp, variant: number, size: number): BufferGeometry {
    const v = ((variant % PROP_VARIANTS[type]) + PROP_VARIANTS[type]) % PROP_VARIANTS[type];
    const step = PROP_SIZE_STEP[type] ?? 0;
    const sizeKey = sizeKeyOf(type, size);
    const key = `${type}:${v}:${sizeKey}`;
    let g = this.cache.get(key);
    if (!g) {
      g = buildProp(type, v, templateRng(type, v, sizeKey), step > 0 ? sizeKey * step : 1);
      if (this.aoSamples > 0) {
        bakeAO(g, { samples: this.aoSamples, distance: PROP_AO.distance, strength: PROP_AO.strength, groundY: 0 });
      }
      this.cache.set(key, g);
    }
    return g;
  }

  dispose(): void {
    for (const g of this.cache.values()) g.dispose();
    this.cache.clear();
  }
}

const _normal = new Matrix3();
const _v = new Vector3();

/** Collects (geometry, transform) parts and writes them into one geometry. */
class LayerBuilder {
  private readonly parts: { geo: BufferGeometry; m: Matrix4 | null }[] = [];

  add(geo: BufferGeometry, m: Matrix4 | null = null): void {
    this.parts.push({ geo, m });
  }

  build(): BufferGeometry {
    let total = 0;
    for (const p of this.parts) total += p.geo.getAttribute('position').count;
    const pos = new Float32Array(total * 3);
    const nrm = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const glw = new Float32Array(total);
    let o = 0;
    for (const { geo, m } of this.parts) {
      const P = geo.getAttribute('position');
      const N = geo.getAttribute('normal');
      const C = geo.getAttribute('color');
      const G = geo.getAttribute('glow');
      if (m) _normal.getNormalMatrix(m);
      for (let i = 0; i < P.count; i++, o++) {
        _v.fromBufferAttribute(P, i);
        if (m) _v.applyMatrix4(m);
        pos[o * 3] = _v.x;
        pos[o * 3 + 1] = _v.y;
        pos[o * 3 + 2] = _v.z;
        _v.fromBufferAttribute(N, i);
        if (m) _v.applyMatrix3(_normal).normalize();
        nrm[o * 3] = _v.x;
        nrm[o * 3 + 1] = _v.y;
        nrm[o * 3 + 2] = _v.z;
        col[o * 3] = C.getX(i);
        col[o * 3 + 1] = C.getY(i);
        col[o * 3 + 2] = C.getZ(i);
        glw[o] = G ? G.getX(i) : 0;
      }
    }
    const out = new BufferGeometry();
    out.setAttribute('position', new Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
    out.setAttribute('color', new Float32BufferAttribute(col, 3));
    out.setAttribute('glow', new Float32BufferAttribute(glw, 1));
    out.computeBoundingSphere();
    return out;
  }
}

const glowCache = new Map<number, BufferGeometry>();
function lampGlowOf(variant: number): BufferGeometry {
  let g = glowCache.get(variant);
  if (!g) {
    g = lampGlow(variant);
    glowCache.set(variant, g);
  }
  return g;
}

function propMatrix(p: PropPlacement, ox: number, oz: number): Matrix4 {
  const s = propSizeKind(p.type) === 'size' ? 1 : p.scale;
  return new Matrix4()
    .makeRotationY(p.rot)
    .scale(_v.set(s, s, s))
    .setPosition(p.x - ox, groundHeightAt(p.x, p.z), p.z - oz);
}

function lampIsLit(layout: ChunkLayout, p: PropPlacement): boolean {
  const head = LAMP_HEADS[((p.variant % LAMP_HEADS.length) + LAMP_HEADS.length) % LAMP_HEADS.length];
  if (!head) return false;
  const hx = p.x + Math.sin(p.rot) * head.z;
  const hz = p.z + Math.cos(p.rot) * head.z;
  for (const l of layout.lights) {
    if (l.kind === 'street' && Math.abs(l.x - hx) < PROP_AO.lampMatch && Math.abs(l.z - hz) < PROP_AO.lampMatch) return l.on;
  }
  return false;
}

export function buildChunkGeometry(layout: ChunkLayout, templates: PropTemplates, kit: Kit): ChunkGeometry {
  const ox = layout.cx * CHUNK_SIZE;
  const oz = layout.cz * CHUNK_SIZE;
  const ground = new MeshBuilder();
  const marks = new MeshBuilder(true);
  const buildings = new MeshBuilder(true);
  const props = new LayerBuilder();

  buildGround(layout, kit, ground, marks);
  layout.buildings.forEach((spec, k) => {
    buildings.slot = marks.slot = k + 1;
    buildings.stand(spec.x - ox, 0, spec.z - oz);
    marks.stand(spec.x - ox, 0, spec.z - oz);
    raiseBuilding(spec, kit, buildings, marks);
  });
  buildings.slot = marks.slot = 0;
  for (const p of layout.props) {
    if (!isSolid(p.type)) continue;
    if (isModelled(p.type)) {
      const sized = propSizeKind(p.type) === 'size';
      buildings.stand(p.x - ox, groundHeightAt(p.x, p.z), p.z - oz, p.rot, sized ? 1 : p.scale);
      raiseProp(buildings, kit, p.type, p.variant, templateRng(p.type, p.variant, sizeKeyOf(p.type, p.scale)), builtSize(p.type, p.scale));
      continue;
    }
    const m = propMatrix(p, ox, oz);
    props.add(templates.get(p.type as PlainProp, p.variant, p.scale), m);
    if (p.type === 'streetlight' && lampIsLit(layout, p)) props.add(lampGlowOf(p.variant % LAMP_HEADS.length), m);
  }
  return { ground: ground.build(), marks: marks.build(), buildings: buildings.build(), props: props.build() };
}
