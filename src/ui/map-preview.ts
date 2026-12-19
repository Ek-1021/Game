/**
 * The map's picture for the maps screen (Y6): the city seen from above,
 * drawn from the game's own city plan (sim/city-layout), so it shows what
 * the city is made of: streets, blocks of buildings, parks with trees,
 * plazas with fountains, parking lots, rubble. Each run builds its streets
 * anew from the same rules, so the picture is one such city: the one of
 * MAP_PREVIEW_SEED, the same every time. The playable square (W3) is all of
 * it, the invisible walls a thin line round it.
 */
import { MAP } from '../config/balance';
import { hexToCss, MAP_PREVIEW } from '../config/palette';
import { ASPHALT, BLOCK_MIN, CHUNK_SIZE, generateChunk, PLAYER_START, type BlockKind, type ChunkLayout } from '../sim/city-layout';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The city the picture shows: any seed draws a city of the same kind; this one reads well small. */
export const MAP_PREVIEW_SEED = 7;

const KIND_FILL: Readonly<Record<BlockKind, number>> = {
  buildings: MAP_PREVIEW.buildingsGround,
  park: MAP_PREVIEW.park,
  plaza: MAP_PREVIEW.plaza,
  parking: MAP_PREVIEW.parking,
  rubble: MAP_PREVIEW.rubble,
};

let cached: { seed: number; chunks: ChunkLayout[] } | null = null;

/** The chunks of the playable square, built once (about a tenth of a second) and kept. */
function chunksOf(seed: number): ChunkLayout[] {
  if (cached?.seed === seed) return cached.chunks;
  const r = MAP.chunkRadius;
  const chunks: ChunkLayout[] = [];
  for (let cz = -r; cz <= r; cz++) for (let cx = -r; cx <= r; cx++) chunks.push(generateChunk(cx, cz, seed));
  cached = { seed, chunks };
  return chunks;
}

function el(name: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** A rectangle of `w` × `d` centred on (x, z), turned `rot` radians the way the models turn (+Z at 0). */
function box(x: number, z: number, w: number, d: number, rot: number, fill: number): SVGElement {
  const deg = (-rot * 180) / Math.PI;
  return el('rect', {
    x: x - w / 2,
    y: z - d / 2,
    width: w,
    height: d,
    fill: hexToCss(fill),
    transform: `rotate(${deg.toFixed(1)} ${x.toFixed(2)} ${z.toFixed(2)})`,
  });
}

/** The picture as an <svg>, scaling to its box; `label` is read out in place of it. */
export function mapPreview(label: string, seed = MAP_PREVIEW_SEED): SVGSVGElement {
  const r = MAP.chunkRadius;
  const min = -r * CHUNK_SIZE;
  const size = (2 * r + 1) * CHUNK_SIZE;
  const svg = el('svg', {
    viewBox: `${min} ${min} ${size} ${size}`,
    role: 'img',
    'aria-label': label,
    preserveAspectRatio: 'xMidYMid slice',
    class: 'map-preview',
  }) as SVGSVGElement;
  svg.append(el('rect', { x: min, y: min, width: size, height: size, fill: hexToCss(MAP_PREVIEW.road) }));
  const ground = el('g', {});
  const detail = el('g', {});
  for (const c of chunksOf(seed)) {
    const x0 = c.cx * CHUNK_SIZE;
    const z0 = c.cz * CHUNK_SIZE;
    // Sidewalk ring, then the block inside it.
    ground.append(el('rect', { x: x0 + ASPHALT, y: z0 + ASPHALT, width: CHUNK_SIZE - 2 * ASPHALT, height: CHUNK_SIZE - 2 * ASPHALT, fill: hexToCss(MAP_PREVIEW.sidewalk) }));
    const inner = CHUNK_SIZE - 2 * BLOCK_MIN;
    ground.append(el('rect', { x: x0 + BLOCK_MIN, y: z0 + BLOCK_MIN, width: inner, height: inner, fill: hexToCss(KIND_FILL[c.kind]) }));
    for (const b of c.buildings) {
      detail.append(box(b.x, b.z, b.w, b.d, 0, b.ruin > 0.6 ? MAP_PREVIEW.buildingRuined : MAP_PREVIEW.building));
    }
    for (const p of c.props) {
      switch (p.type) {
        case 'tree':
        case 'deadTree':
          detail.append(el('circle', { cx: p.x, cy: p.z, r: 1.7, fill: hexToCss(MAP_PREVIEW.tree) }));
          break;
        case 'fountain':
          detail.append(el('circle', { cx: p.x, cy: p.z, r: 3, fill: hexToCss(MAP_PREVIEW.water) }));
          break;
        case 'car':
        case 'van':
        case 'carBurnt':
          detail.append(box(p.x, p.z, 2, 4.2, p.rot, MAP_PREVIEW.car));
          break;
        case 'parkingLine':
          detail.append(box(p.x, p.z, 0.3, 4.6, p.rot, MAP_PREVIEW.parkingLine));
          break;
        default:
          break;
      }
    }
  }
  svg.append(ground, detail);
  // The invisible walls round the playable square, and where Kerem starts.
  svg.append(
    el('rect', { x: min + 1, y: min + 1, width: size - 2, height: size - 2, fill: 'none', stroke: hexToCss(MAP_PREVIEW.edge), 'stroke-width': 2, 'stroke-opacity': 0.7 }),
    el('circle', { cx: PLAYER_START.x, cy: PLAYER_START.z, r: 4, fill: hexToCss(MAP_PREVIEW.start) }),
  );
  return svg;
}
