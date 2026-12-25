/**
 * The city seen from straight above, drawn as a soldier's field map: pale
 * paper, light streets, the houses as dark footprints, parks in faded green.
 * It is drawn from the very layout the run is played in, so what stands on
 * the map stands in the street. What moves (the survivor, the crates) lies
 * over it as marks of its own (city-map.ts).
 */
import { MAP_INK as INK } from '../config/palette';
import { BLOCK_MAX, BLOCK_MIN, CHUNK_SIZE, type BlockKind, type ChunkLayout, type PropType } from '../sim/city-layout';
import { propColliders, type Collider } from '../sim/colliders';
import { HELIPAD, placesOf, turned } from '../sim/special-places';
import { WORLD_MAX, WORLD_MIN } from '../sim/world-bounds';

/** The paper's margin round the city, with the grid's letters and numbers (m). */
export const MARGIN = 14;
/** Side of the whole sheet (m). */
export const SHEET = WORLD_MAX - WORLD_MIN + 2 * MARGIN;
/** Half the side of the ground the camp's wall takes in (m). */
const CAMP_HALF = 33.5;

export interface MapCity {
  readonly seed: number;
  /** False: a city from before it had an army camp. */
  readonly places: boolean;
  chunk(cx: number, cz: number): ChunkLayout;
}

/** Where a place in the city lies on the sheet, as shares of its side. */
export const onSheet = (x: number, z: number): [number, number] => [(x - WORLD_MIN + MARGIN) / SHEET, (z - WORLD_MIN + MARGIN) / SHEET];

const GROUND: Readonly<Record<Exclude<BlockKind, 'camp'>, string>> = {
  buildings: INK.block,
  park: INK.park,
  plaza: INK.plaza,
  parking: INK.parking,
  rubble: INK.rubble,
};

/** Too small, or too much of the street itself, to be on a map. */
const LEFT_OUT: ReadonlySet<PropType> = new Set(['streetlight', 'trafficLight', 'hydrant', 'bench', 'trashBags', 'debris', 'fireBarrel', 'luggage', 'cot', 'windsock', 'armySign']);
const WALLS: ReadonlySet<PropType> = new Set(['blastWall', 'gabion', 'wallRuin', 'watchtower']);
const ARMY: ReadonlySet<PropType> = new Set(['tent', 'canopy', 'container', 'tank', 'apc', 'patrol', 'armyTruck', 'helicopter']);

const inkOf = (type: PropType): string => (WALLS.has(type) ? INK.wall : ARMY.has(type) ? INK.army : type === 'fountain' ? INK.water : INK.prop);

function trace(g: CanvasRenderingContext2D, c: Collider): void {
  if (c.round) {
    g.moveTo(c.x + c.r, c.z);
    g.arc(c.x, c.z, c.r, 0, Math.PI * 2);
    return;
  }
  // The box's own axes in the world, as Collider has them.
  const [ax, az, bx, bz] = [c.cos * c.hx, -c.sin * c.hx, c.sin * c.hz, c.cos * c.hz];
  g.moveTo(c.x + ax + bx, c.z + az + bz);
  g.lineTo(c.x + ax - bx, c.z + az - bz);
  g.lineTo(c.x - ax - bx, c.z - az - bz);
  g.lineTo(c.x - ax + bx, c.z - az + bz);
  g.closePath();
}

/** Fills all the shapes of one colour at once. */
function fillAll(g: CanvasRenderingContext2D, shapes: ReadonlyMap<string, readonly Collider[]>): void {
  for (const [ink, list] of shapes) {
    g.fillStyle = ink;
    g.beginPath();
    for (const c of list) trace(g, c);
    g.fill();
  }
}

/** Draws the sheet over a square of `side` canvas pixels. `letters`: the font of the grid's letters. */
export function drawCity(g: CanvasRenderingContext2D, side: number, city: MapCity, letters: string): void {
  const k = side / SHEET;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = INK.paper;
  g.fillRect(0, 0, side, side);
  // From here on in the city's own metres.
  const shift = MARGIN - WORLD_MIN;
  g.setTransform(k, 0, 0, k, shift * k, shift * k);
  const across = WORLD_MAX - WORLD_MIN;
  g.fillStyle = INK.street;
  g.fillRect(WORLD_MIN, WORLD_MIN, across, across);

  const chunks: ChunkLayout[] = [];
  for (let z = WORLD_MIN; z < WORLD_MAX; z += CHUNK_SIZE) for (let x = WORLD_MIN; x < WORLD_MAX; x += CHUNK_SIZE) chunks.push(city.chunk(x / CHUNK_SIZE, z / CHUNK_SIZE));

  // The middle line of every street.
  g.strokeStyle = INK.line;
  g.lineWidth = 0.5;
  g.setLineDash([3, 3]);
  g.beginPath();
  for (let c = WORLD_MIN + CHUNK_SIZE; c < WORLD_MAX; c += CHUNK_SIZE) {
    g.moveTo(c, WORLD_MIN);
    g.lineTo(c, WORLD_MAX);
    g.moveTo(WORLD_MIN, c);
    g.lineTo(WORLD_MAX, c);
  }
  g.stroke();
  g.setLineDash([]);

  const block = BLOCK_MAX - BLOCK_MIN;
  for (const c of chunks) {
    if (c.kind === 'camp') continue;
    const [ox, oz] = [c.cx * CHUNK_SIZE, c.cz * CHUNK_SIZE];
    g.fillStyle = INK.kerb;
    g.fillRect(ox + BLOCK_MIN - 2, oz + BLOCK_MIN - 2, block + 4, block + 4);
    g.fillStyle = GROUND[c.kind];
    g.fillRect(ox + BLOCK_MIN, oz + BLOCK_MIN, block, block);
  }
  if (city.places) drawCampGround(g, city.seed);

  const shapes = new Map<string, Collider[]>();
  const trees: { x: number; z: number; r: number }[] = [];
  for (const c of chunks) {
    for (const p of c.props) {
      if (p.type === 'tree' || p.type === 'bush') trees.push({ x: p.x, z: p.z, r: (p.type === 'tree' ? 2.3 : 1) * p.scale });
      if (p.type === 'tree' || LEFT_OUT.has(p.type)) continue;
      const ink = inkOf(p.type);
      const list = shapes.get(ink) ?? [];
      list.push(...propColliders(p));
      shapes.set(ink, list);
    }
  }
  fillAll(g, shapes);
  g.fillStyle = INK.tree;
  g.beginPath();
  for (const t of trees) {
    g.moveTo(t.x + t.r, t.z);
    g.arc(t.x, t.z, t.r, 0, Math.PI * 2);
  }
  g.fill();

  // Houses: a shadow to the lower right, then the footprint; a gutted one is paler, for its roof is gone.
  const houses = chunks.flatMap((c) => c.buildings);
  g.fillStyle = INK.shade;
  for (const b of houses) g.fillRect(b.x - b.w / 2 + 1, b.z - b.d / 2 + 1, b.w, b.d);
  g.strokeStyle = INK.houseEdge;
  g.lineWidth = 0.6;
  for (const b of houses) {
    g.fillStyle = b.ruin > 0.5 ? INK.houseRuin : INK.house;
    g.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
    g.strokeRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
  }

  drawFrame(g, letters);
  drawFolds(g);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

function drawCampGround(g: CanvasRenderingContext2D, seed: number): void {
  const { camp } = placesOf(seed);
  const [mx, mz] = [(camp.cx + 1) * CHUNK_SIZE, (camp.cz + 1) * CHUNK_SIZE];
  g.fillStyle = INK.kerb;
  g.fillRect(mx - CAMP_HALF - 2, mz - CAMP_HALF - 2, 2 * CAMP_HALF + 4, 2 * CAMP_HALF + 4);
  g.fillStyle = INK.camp;
  g.fillRect(mx - CAMP_HALF, mz - CAMP_HALF, 2 * CAMP_HALF, 2 * CAMP_HALF);
  const [hx, hz] = turned(camp, HELIPAD.u, HELIPAD.v);
  g.strokeStyle = INK.paper;
  g.lineWidth = 1;
  g.beginPath();
  g.arc(mx + hx, mz + hz, HELIPAD.r, 0, Math.PI * 2);
  g.stroke();
}

/** The line round the city, and a letter or a number for each row of blocks. */
function drawFrame(g: CanvasRenderingContext2D, letters: string): void {
  const across = WORLD_MAX - WORLD_MIN;
  g.strokeStyle = INK.ink;
  g.lineWidth = 1.4;
  g.strokeRect(WORLD_MIN, WORLD_MIN, across, across);
  g.fillStyle = INK.ink;
  g.font = `600 10px ${letters}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < across / CHUNK_SIZE; i++) {
    const at = WORLD_MIN + (i + 0.5) * CHUNK_SIZE;
    const [letter, number] = [String.fromCharCode(65 + i), String(i + 1)];
    for (const edge of [WORLD_MIN - MARGIN / 2, WORLD_MAX + MARGIN / 2]) {
      g.fillText(letter, at, edge);
      g.fillText(number, edge, at);
    }
  }
}

/** The sheet was carried folded: three creases each way, a dark side and a light one. */
function drawFolds(g: CanvasRenderingContext2D): void {
  const [from, side] = [WORLD_MIN - MARGIN, SHEET];
  for (let i = 1; i < 4; i++) {
    const at = from + (side * i) / 4;
    for (const [ink, off, w] of [[INK.foldDark, -3, 3], [INK.foldLight, 0, 1.6]] as const) {
      g.fillStyle = ink;
      g.fillRect(at + off, from, w, side);
      g.fillRect(from, at + off, side, w);
    }
  }
}
