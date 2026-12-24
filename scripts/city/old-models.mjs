// Puts the plain-coloured models the city had before (beta 1.5) back in place of the modelled ones, group by group:
//   node scripts/city/old-models.mjs vehicles | street | junk | nature | <one type, e.g. booth> …
// Name all that are to be old: each run writes the list anew. The old code comes out of the repository's history, so it lies nowhere until it is wanted. What it changes stays in the
// working copy to be looked at, tested and committed. How and when: docs/handover/eski-modeller.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The last commit in which every model of the streets was the old one. */
const OLD = '2ea1972';
const GROUPS = {
  vehicles: ['car', 'carBurnt', 'van'],
  street: ['barrier', 'cone', 'streetlight', 'trafficLight', 'bench', 'booth', 'hydrant'],
  junk: ['trashBags', 'dumpster', 'fireBarrel', 'debris', 'rubblePile', 'wallRuin'],
  nature: ['tree', 'deadTree', 'bush', 'planter', 'fountain'],
};
const root = fileURLToPath(new URL('../../', import.meta.url));
const old = (path) => execFileSync('git', ['show', `${OLD}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
const every = Object.values(GROUPS).flat();
const asked = process.argv.slice(2).flatMap((a) => GROUPS[a] ?? [a]);
const wrong = asked.filter((t) => !every.includes(t));
if (asked.length === 0 || wrong.length > 0) {
  console.error(`which models? ${Object.keys(GROUPS).join(', ')}, or one of: ${every.join(', ')}${wrong.length ? `\nunknown: ${wrong.join(', ')}` : ''}`);
  process.exit(1);
}

const dir = `${root}src/render/art/props/plain`;
mkdirSync(dir, { recursive: true });
const NOTE = `// The city's models as they were before the semi-realistic ones; brought back by scripts/city/old-models.mjs.\n`;
const put = (name, text) => writeFileSync(`${dir}/${name}.ts`, NOTE + text);
/** The old files, reading each other and nothing of today's but the seeded numbers. */
const home = (text) =>
  text
    .replaceAll("'../geo'", "'./geo'")
    .replaceAll("'../tri-builder'", "'./tri-builder'")
    .replaceAll("'../../../core/rng'", "'../../../../core/rng'")
    .replaceAll("'../../../config/palette'", "'./palette'")
    .replaceAll("'../../../sim/prop-shapes'", "'../../../../sim/plain-shapes'");
for (const name of ['shared', 'junk', 'nature', 'street', 'vehicles']) put(name, home(old(`src/render/art/props/${name}.ts`)));
for (const name of ['geo', 'tri-builder']) put(name, old(`src/render/art/${name}.ts`).replaceAll("'../../core/rng'", "'../../../../core/rng'"));
put('palette', old('src/config/palette.ts'));
writeFileSync(`${root}src/sim/plain-shapes.ts`, NOTE + old('src/sim/prop-shapes.ts'));

put(
  'index',
  `/**
 * The city's plain-coloured models of before, written into the block's mesh
 * like the modelled ones, for the types that are to look the old way.
 */
import type { PropType } from '../../../../sim/city-layout';
import type { Vec3 } from '../../geo';
import { cutCode } from '../../../city/cutaway';
import type { MeshBuilder } from '../../../city/mesh-builder';
import { LAYER, sizeOf, SURFACES } from '../../../city/pictures';
import type { PropModel } from '../models';
import * as junk from './junk';
import * as nature from './nature';
import type { PropBuilder } from './shared';
import * as street from './street';
import * as vehicles from './vehicles';

const BUILDERS = { ...vehicles, ...street, ...junk, ...nature } as unknown as Record<string, PropBuilder>;
const IN_USE: readonly PropType[] = [${asked.map((t) => `'${t}'`).join(', ')}];

/** A calm, colourless surface under the plain colours. */
const UNDER = LAYER.plaster;
/** Leaves start here (m): from there up a tree thins out, facet by facet, where it hides the survivor. */
const CROWN = 1.9;

function add(b: MeshBuilder, g: ReturnType<PropBuilder>): void {
  const [p, n, c, lit] = ['position', 'normal', 'color', 'glow'].map((name) => g.getAttribute(name)!) as [never, never, never, never] as unknown as ReturnType<typeof g.getAttribute>[];
  const { mean } = SURFACES[UNDER]!;
  const k = 1 / sizeOf(UNDER);
  const second = cutCode(b.slot, b.part, 0);
  const leafy = b.part === 'leaf' && b.slot > 0;
  for (let i = 0; i < p!.count; i += 3) {
    const high = Math.min(p!.getY(i), p!.getY(i + 1), p!.getY(i + 2)) > CROWN;
    const [q0, q1, q2] = [i, i + 1, i + 2].map((q) => {
      const [x, y, z] = [p!.getX(q), p!.getY(q), p!.getZ(q)];
      const face: Vec3 = [n!.getX(q), n!.getY(q), n!.getZ(q)];
      const [u, v] = Math.abs(face[1]) > 0.7 ? [x, z] : Math.abs(face[0]) > Math.abs(face[2]) ? [z, -y] : [x, -y];
      const glow = !leafy ? (lit?.getX(q) ?? 0) : high ? (((i / 3) * 53) % 127 + 1) / 127 : 0;
      return b.vertex(x, y, z, face, u * k, v * k, [c!.getX(q) / mean.r, c!.getY(q) / mean.g, c!.getZ(q) / mean.b], 1, UNDER, second, 0, glow);
    }) as [number, number, number];
    b.tri(q0, q1, q2);
  }
}

/** The old model of a type, for those that are to have it. */
export function plainModel(type: PropType): PropModel | undefined {
  const build = IN_USE.includes(type) ? BUILDERS[type] : undefined;
  return build && ((b, _kit, variant, rng, size) => {
    if (type === 'tree') b.part = 'leaf';
    add(b, build(variant, rng, size));
    b.part = 'shell';
  });
}

/** The burning glass of an old lamp. */
export function lightPlain(b: MeshBuilder, variant: number): boolean {
  if (!IN_USE.includes('streetlight')) return false;
  add(b, street.lampGlow(variant));
  return true;
}
`,
);

/** Changes one place of a file, and stops if that place is no longer there. */
function edit(path, pairs) {
  let text = readFileSync(root + path, 'utf8');
  for (const [from, to] of pairs) {
    if (text.includes(to)) continue;
    if (text.split(from).length !== 2) throw new Error(`${path} has changed since this was written: look for\n${from}`);
    text = text.replace(from, () => to);
  }
  writeFileSync(root + path, text);
}
edit('src/render/art/props/index.ts', [
  ["import { CROWNS, LAMP_HEADS, lightLamp, MODELS, type PropModel } from './models';\n", "import { CROWNS, LAMP_HEADS, lightLamp as lightModelled, MODELS, type PropModel } from './models';\nimport { lightPlain, plainModel } from './plain';\n"],
  ['export { CROWNS, LAMP_HEADS, lightLamp };\n', "export { CROWNS, LAMP_HEADS };\nexport const lightLamp: typeof lightModelled = (b, kit, variant) => void (lightPlain(b, variant) || lightModelled(b, kit, variant));\n"],
  ['  (MODELS[type] as PropModel)(b, kit', '  (plainModel(type) ?? (MODELS[type] as PropModel))(b, kit'],
]);
const shapes = `const PLAIN: readonly PropType[] = [${asked.map((t) => `'${t}'`).join(', ')}];\n`;
const at = `${root}src/sim/prop-shapes.ts`;
writeFileSync(at, readFileSync(at, 'utf8').replace(/^const PLAIN: readonly PropType\[\] = .*\n/m, () => shapes));
edit('src/sim/prop-shapes.ts', [
  ["import type { PropType } from './city-layout';\n", "import type { PropType } from './city-layout';\nimport { propShapes as plainShapes } from './plain-shapes';\n"],
  ['export function propShapes(type: PropType, variant: number, scale: number): readonly PropShape[] {\n', `export function propShapes(type: PropType, variant: number, scale: number): readonly PropShape[] {\n  if (PLAIN.includes(type)) return plainShapes(type, variant, scale);\n`],
  ['const NONE: readonly PropShape[] = [];\n', `const NONE: readonly PropShape[] = [];\n\n/** Types that look the old way, and block the old way (scripts/city/old-models.mjs). */\n${shapes}`],
]);
console.log('old models:', asked.join(', '));
