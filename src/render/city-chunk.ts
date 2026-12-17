/**
 * Turns one ChunkLayout into a handful of merged geometries in chunk-local
 * space ([0, 40] on X and Z, positioned at the chunk origin by CityView):
 *
 * - `ground`: asphalt, sidewalks, block surfaces and flat road markings
 *   (cheap Lambert, never cut by the occlusion shader);
 * - `props`: every solid prop, plus the glowing heads of lit streetlights;
 * - `buildings`: building shells;
 * - `glass`: building windows and puddles (glossy material).
 *
 * Props come from a template cache: one geometry per type, variant and size
 * bucket, with ambient occlusion baked into it once. A chunk only copies
 * transformed template vertices, so streaming a new chunk stays cheap.
 */
import { BufferGeometry, Float32BufferAttribute, Matrix3, Matrix4, Vector3 } from 'three';
import { hash2, Rng } from '../core/rng';
import { CHUNK_SIZE, type ChunkLayout, type PropPlacement, type PropType } from '../sim/city-layout';
import { bakeAO } from './art/ao';
import { buildBuilding } from './art/buildings';
import { buildGround, groundHeightAt } from './art/ground';
import { buildProp, LAMP_HEADS, lampGlow, PROP_LAYER, PROP_TYPES, PROP_VARIANTS, propSizeKind } from './art/props';

export interface ChunkGeometry {
  ground: BufferGeometry;
  props: BufferGeometry;
  buildings: BufferGeometry;
  glass: BufferGeometry;
}

/** Template baking settings; tuned from close-up screenshots. */
export const PROP_AO = {
  distance: 0.7,
  strength: 0.75,
  /** Size buckets (m) for props generated at their layout size. */
  sizeStep: { wallRuin: 0.25, rubblePile: 0.2 } as Partial<Record<PropType, number>>,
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

  get(type: PropType, variant: number, size: number): BufferGeometry {
    const v = ((variant % PROP_VARIANTS[type]) + PROP_VARIANTS[type]) % PROP_VARIANTS[type];
    const step = propSizeKind(type) === 'size' ? (PROP_AO.sizeStep[type] ?? 0.25) : 0;
    const sizeKey = step > 0 ? Math.max(1, Math.round(size / step)) : 0;
    const key = `${type}:${v}:${sizeKey}`;
    let g = this.cache.get(key);
    if (!g) {
      const rng = new Rng(hash2(PROP_TYPES.indexOf(type), v * 131 + sizeKey, 0x9a11));
      g = buildProp(type, v, rng, step > 0 ? sizeKey * step : 1);
      if (PROP_LAYER[type] === 'solid' && this.aoSamples > 0) {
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

export function buildChunkGeometry(layout: ChunkLayout, templates: PropTemplates): ChunkGeometry {
  const ox = layout.cx * CHUNK_SIZE;
  const oz = layout.cz * CHUNK_SIZE;
  const ground = new LayerBuilder();
  const props = new LayerBuilder();
  const buildings = new LayerBuilder();
  const glass = new LayerBuilder();

  ground.add(buildGround(layout));
  for (const p of layout.props) {
    const m = propMatrix(p, ox, oz);
    const layer = PROP_LAYER[p.type];
    const target = layer === 'ground' ? ground : layer === 'glass' ? glass : props;
    target.add(templates.get(p.type, p.variant, p.scale), m);
    if (p.type === 'streetlight' && lampIsLit(layout, p)) props.add(lampGlowOf(p.variant % LAMP_HEADS.length), m);
  }
  for (const spec of layout.buildings) {
    const b = buildBuilding(spec);
    const m = new Matrix4().makeTranslation(spec.x - ox, 0, spec.z - oz);
    buildings.add(b.solid, m);
    glass.add(b.glass, m);
  }
  return { ground: ground.build(), props: props.build(), buildings: buildings.build(), glass: glass.build() };
}
