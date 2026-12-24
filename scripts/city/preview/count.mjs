// What a block costs: node count.mjs [seed]. Average / most over 81 blocks, by kind of block; then which kit pieces the triangles go to.
import { kitOf, openGame } from './stage.mjs';

const seed = Number(process.argv[2] ?? 7);
const { load, close } = await openGame();
const { generateChunk } = await load('/src/sim/city-layout.ts');
const { PropTemplates, buildChunkGeometry } = await load('/src/render/city-chunk.ts');
const { MeshBuilder } = await load('/src/render/city/mesh-builder.ts');
const kit = await kitOf(load);
const templates = new PropTemplates({ aoSamples: 16 });

const nameOf = new Map(Object.entries(kit.pieces).map(([name, p]) => [p, name]));
const used = new Map();
const piece = MeshBuilder.prototype.piece;
MeshBuilder.prototype.piece = function (k, p, at) {
  const u = used.get(p) ?? { n: 0, each: p.indices / 3 };
  u.n++;
  used.set(p, u);
  return piece.call(this, k, p, at);
};

const kinds = {};
for (let cz = -4; cz <= 4; cz++) {
  for (let cx = -4; cx <= 4; cx++) {
    const layout = generateChunk(cx, cz, seed);
    const t = performance.now();
    const geo = buildChunkGeometry(layout, templates, kit);
    const row = { ms: performance.now() - t, mb: 0 };
    for (const [layer, g] of Object.entries(geo)) {
      row[layer] = (g.index ? g.index.count : g.attributes.position.count) / 3;
      for (const a of [...Object.values(g.attributes), ...(g.index ? [g.index] : [])]) row.mb += a.array.byteLength / 1e6;
    }
    (kinds[layout.kind] ??= []).push(row);
  }
}
for (const [kind, rows] of Object.entries(kinds)) {
  const cell = (k) => {
    const v = rows.map((r) => r[k] ?? 0);
    return `${k} ${+(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}/${+Math.max(...v).toFixed(1)}`;
  };
  console.log(`${kind} (${rows.length})`.padEnd(16), ['ground', 'marks', 'buildings', 'props', 'ms', 'mb'].map(cell).join('  '));
}
console.log('\npiece, times used, triangles each, together');
const list = [...used].map(([p, u]) => [nameOf.get(p) ?? '?', u.n, u.each, u.n * u.each]).sort((a, b) => b[3] - a[3]);
for (const row of list.slice(0, 25)) console.log(row.join('  '));
await close();
process.exit(0);
