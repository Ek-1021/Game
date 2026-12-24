// The pieces' shadows: node scripts/city/shades.mjs  (pack.py runs it). Works on the files in src/assets/city/, as often as you like.
//
// A shadow shows a piece's outline from far away, a car's door handles never. So each piece gets a second, coarse list of
// triangles over the same corners, for the shadow map alone (mesh-builder.ts): within CLOSE of its true shape. What is lower
// than LOW throws none. Leaves keep theirs: their picture is cut out, and a coarser leaf would be another picture.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as M } from 'meshoptimizer';

/** Metres. A shadow map's dot is 3 cm (high) to 5 cm (medium). */
const CLOSE = 0.025;
const LOW = 0.3;

const root = new URL('../../src/assets/city/', import.meta.url);
const { layers } = JSON.parse(readFileSync(new URL('layers.json', import.meta.url), 'utf8'));
const LEAVES = layers.findIndex((l) => l.name === 'leaves');
await M.ready;

for (const file of ['kit.bin', 'props.bin']) {
  const url = new URL(file, root);
  const bytes = readFileSync(url);
  const headerLength = bytes.readUInt32LE(4);
  const h = JSON.parse(bytes.subarray(8, 8 + headerLength).toString());
  const body = 8 + headerLength;
  const n = h.vertices;
  const old = h.indices;
  // An earlier run's shadows lie behind the pieces' own triangles.
  const own = Math.max(...Object.values(h.pieces).map((p) => p.i[0] + p.i[1]));
  const corners = bytes.subarray(body, body + n * 20);
  const copy = Uint8Array.from(corners);
  const position = new Int16Array(copy.buffer, 0, n * 4);
  const normal = new Int8Array(copy.buffer, n * 8, n * 4);
  const colour = new Uint8Array(copy.buffer, n * 12, n * 4);
  const index = new Uint16Array(Uint8Array.from(bytes.subarray(body + n * 20, body + n * 20 + old * 2)).buffer);
  const all = [index.subarray(0, own)];
  let [at, before, after] = [own, 0, 0];
  const rows = [];
  for (const [name, p] of Object.entries(h.pieces)) {
    const [first, count] = p.v;
    const list = Uint32Array.from(index.subarray(p.i[0], p.i[0] + p.i[1]));
    let shade = new Uint32Array(0);
    if (p.max[1] - p.min[1] >= LOW) {
      const pos = new Float32Array(count * 3);
      for (let k = 0; k < count; k++) for (let a = 0; a < 3; a++) pos[k * 3 + a] = position[(first + k) * 4 + a] * h.scale;
      // On the page of the leaves there is bark, too. Only a living tree tells them apart (a leaf has its turn to go).
      const turn = (i) => normal[(first + i) * 4 + 3];
      const living = list.some((i) => turn(i) > 0);
      const leaf = (t) => colour[(first + list[t]) * 4 + 3] === LEAVES && (!living || turn(list[t]) > 0);
      const [soft, hard] = [[], []];
      for (let t = 0; t < list.length; t += 3) (leaf(t) ? soft : hard).push(list[t], list[t + 1], list[t + 2]);
      // Corners that differ only in their look are one to a shadow.
      const same = M.generatePositionRemap(pos, 3);
      const welded = Uint32Array.from(hard, (i) => same[i]);
      // (without Permissive hard edges stay as they are, and these pieces are nearly all hard edges)
      const [coarse] = welded.length ? M.simplify(welded, pos, 3, 0, CLOSE, ['ErrorAbsolute', 'Prune', 'Permissive']) : [welded];
      shade = Uint32Array.from([...coarse, ...soft]);
    }
    p.s = [at, shade.length];
    all.push(Uint16Array.from(shade));
    at += shade.length;
    before += list.length / 3;
    after += shade.length / 3;
    rows.push(`${name} ${list.length / 3}→${shade.length / 3}`);
  }
  h.indices = at;
  let header = JSON.stringify(h);
  while ((8 + Buffer.byteLength(header)) % 4) header += ' ';
  const head = Buffer.alloc(8);
  head.writeUInt32LE(bytes.readUInt32LE(0), 0);
  head.writeUInt32LE(Buffer.byteLength(header), 4);
  writeFileSync(url, Buffer.concat([head, Buffer.from(header), corners, ...all.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))]));
  console.log(`${file}: ${before} triangles, ${after} for the shadows, ${(bytes.length / 1e6).toFixed(2)} → ${((8 + Buffer.byteLength(header) + n * 20 + at * 2) / 1e6).toFixed(2)} MB`);
  if (process.argv.includes('-v')) console.log(rows.join(' | '));
}
