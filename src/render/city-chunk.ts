/**
 * Turns one ChunkLayout into a handful of merged geometries in chunk-local
 * space ([0, 40] on X and Z, positioned at the chunk origin by CityView):
 *
 * - `ground`: asphalt, kerbs, pavements, block surfaces (textured);
 * - `marks`: what lies on the ground and the walls: cracks, paint, dirt,
 *   graffiti (textured, see-through);
 * - `buildings`: buildings with their rooms, roofs and rubble, and all that
 *   stands in the streets (textured).
 */
import type { BufferGeometry } from 'three';
import { CHUNK_SIZE, type ChunkLayout, type PropPlacement } from '../sim/city-layout';
import { builtSize, sizeKeyOf, templateRng } from '../sim/prop-shapes';
import { openable, raiseBuilding } from './art/buildings';
import { buildGround, groundHeightAt } from './art/ground';
import { CROWNS, isSolid, LAMP_HEADS, lightLamp, propSizeKind, raiseProp } from './art/props';
import type { Openable } from './city/cutaway';
import type { Kit } from './city/kit';
import { MeshBuilder } from './city/mesh-builder';
import { intoStrips } from './city/strips';

export interface ChunkGeometry {
  ground: BufferGeometry;
  marks: BufferGeometry;
  buildings: BufferGeometry;
}

/** How far a lamp's head and its light spot may lie apart (m). */
export const LAMP_MATCH = 0.05;

function lampIsLit(layout: ChunkLayout, p: PropPlacement): boolean {
  const head = LAMP_HEADS[((p.variant % LAMP_HEADS.length) + LAMP_HEADS.length) % LAMP_HEADS.length];
  if (!head) return false;
  const hx = p.x + Math.sin(p.rot) * head.z;
  const hz = p.z + Math.cos(p.rot) * head.z;
  for (const l of layout.lights) {
    if (l.kind === 'street' && Math.abs(l.x - hx) < LAMP_MATCH && Math.abs(l.z - hz) < LAMP_MATCH) return l.on;
  }
  return false;
}

/** Squares a crown is measured in, along each side. */
const CROWN_GRID = 5;

/** A tree's crown as the cutaway needs it: a dome, whichever way the tree is turned. */
function crownOf(p: PropPlacement): Openable {
  const { r, from, top } = CROWNS[p.variant % CROWNS.length]!;
  const n = CROWN_GRID;
  const tops = Array.from({ length: n * n }, (_, k) => {
    const q = Math.hypot(((k % n) + 0.5) / n - 0.5, (Math.floor(k / n) + 0.5) / n - 0.5) * 2;
    return q > 1 ? 0 : (from + (top - from) * Math.sqrt(1 - q * q * 0.75)) * p.scale;
  });
  const side = r * 2 * p.scale;
  return { x: p.x, z: p.z, w: side, d: side, nx: n, nz: n, tops, crown: from * p.scale };
}

/** What can open in a chunk (cutaway.ts): its buildings, then its trees. The k-th has slot k + 1 in the geometry. */
export const openables = (layout: ChunkLayout): Openable[] => [...layout.buildings.map(openable), ...layout.props.filter((p) => p.type === 'tree').map(crownOf)];

export function buildChunkGeometry(layout: ChunkLayout, kit: Kit): ChunkGeometry {
  const ox = layout.cx * CHUNK_SIZE;
  const oz = layout.cz * CHUNK_SIZE;
  const ground = new MeshBuilder();
  const marks = new MeshBuilder(true);
  const buildings = new MeshBuilder(true, true);

  buildGround(layout, kit, ground, marks);
  layout.buildings.forEach((spec, k) => {
    buildings.slot = marks.slot = k + 1;
    buildings.stand(spec.x - ox, 0, spec.z - oz);
    marks.stand(spec.x - ox, 0, spec.z - oz);
    raiseBuilding(spec, kit, buildings, marks);
  });
  buildings.slot = marks.slot = 0;
  let trees = layout.buildings.length;
  for (const p of layout.props) {
    if (!isSolid(p.type)) continue;
    const sized = propSizeKind(p.type) === 'size';
    buildings.slot = p.type === 'tree' ? ++trees : 0;
    buildings.stand(p.x - ox, groundHeightAt(p.x, p.z), p.z - oz, p.rot, sized ? 1 : p.scale);
    raiseProp(buildings, kit, p.type, p.variant, templateRng(p.type, p.variant, sizeKeyOf(p.type, p.scale)), builtSize(p.type, p.scale));
    if (p.type === 'streetlight' && lampIsLit(layout, p)) lightLamp(buildings, kit, p.variant);
  }
  const geo = { ground: ground.build(), marks: marks.build(), buildings: buildings.build() };
  intoStrips(geo.ground);
  return geo;
}
