/** The game's own model files, read from disk, for tests that pose them (no textures: nothing is drawn here). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Box3, type BufferGeometry, Matrix4, Texture, Vector3 } from 'three';
import { GunRack, RACK_ITEMS, type RackItem } from '../../../src/render/art/models/gun-rack';
import { SUPPLY_ITEMS, supplyFile, type SupplyItem, SupplyRack } from '../../../src/render/art/models/supply-rack';
import { composeRig, type Pose } from '../../../src/render/rig/rig';
import { type Cast, CAST_NAMES, type CastName, surfaceOf } from '../../../src/render/skin/cast';
import { parseRigidModel, parseSkinModel, type SkinModel, skinMatrices } from '../../../src/render/skin/skin-model';

export const MODEL_DIR = join(import.meta.dirname, '../../../src/assets/models');

export function modelFile(name: string): ArrayBuffer {
  const b = readFileSync(join(MODEL_DIR, `${name}.snm`));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}

const models = new Map<CastName, SkinModel>();
export function skinModel(name: CastName): SkinModel {
  let m = models.get(name);
  if (!m) models.set(name, (m = parseSkinModel(modelFile(name))));
  return m;
}

const guns = new Map<RackItem, BufferGeometry>();
export function gunModel(item: RackItem): BufferGeometry {
  let g = guns.get(item);
  if (!g) guns.set(item, (g = parseRigidModel(modelFile(`gun_${item}`))));
  return g;
}

const supplies = new Map<SupplyItem, BufferGeometry>();
/** The supply crate, or a kind of loot that has a model of its own. */
export function supplyModel(item: SupplyItem): BufferGeometry {
  let g = supplies.get(item);
  if (!g) supplies.set(item, (g = parseRigidModel(modelFile(supplyFile(item)))));
  return g;
}

const blank = () => ({ color: new Texture(), detail: new Texture() });

/** Everything `loadCast` gives the game, but for the pictures. */
export function castFromDisk(): Cast {
  const members = CAST_NAMES.map((n) => [n, { model: skinModel(n), textures: blank(), ...surfaceOf(n) }] as const);
  const rack = new GunRack(Object.fromEntries(RACK_ITEMS.map((i) => [i, gunModel(i)])) as Record<RackItem, BufferGeometry>, blank());
  const supply = new SupplyRack(Object.fromEntries(SUPPLY_ITEMS.map((i) => [i, supplyModel(i)])) as Record<SupplyItem, BufferGeometry>, blank(), new Texture());
  return { ...Object.fromEntries(members), guns: rack, supply } as unknown as Cast;
}

export const triangles = (g: BufferGeometry): number => g.getIndex()!.count / 3;

/** Where every vertex of a posed model is, computed as the vertex shader does it. */
export function posedVertices(m: SkinModel, pose: Pose, level = 1, root = new Matrix4()): Vector3[] {
  const parts = m.rig.parts.map(() => new Matrix4());
  const skin = m.rig.parts.map(() => new Matrix4());
  composeRig(m.rig, root, pose, parts);
  skinMatrices(m, parts, skin);
  const g = m.levels[Math.min(level, m.levels.length - 1)]!;
  const [p, b, w] = [g.getAttribute('position'), g.getAttribute('bones'), g.getAttribute('weights')];
  const v = new Vector3();
  const out: Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    const at = new Vector3();
    for (let k = 0; k < 4; k++) {
      const share = w.getComponent(i, k);
      if (share > 0) at.addScaledVector(v.fromBufferAttribute(p, i).applyMatrix4(skin[b.getComponent(i, k)]!), share);
    }
    out.push(at);
  }
  return out;
}

const owners = new Map<BufferGeometry, Uint8Array>();
/** The part that carries most of each vertex. */
export function ownerParts(m: SkinModel, level = 1): Uint8Array {
  const g = m.levels[Math.min(level, m.levels.length - 1)]!;
  let own = owners.get(g);
  if (own) return own;
  const [b, w] = [g.getAttribute('bones'), g.getAttribute('weights')];
  own = new Uint8Array(b.count);
  for (let i = 0; i < b.count; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (w.getComponent(i, k) > w.getComponent(i, best)) best = k;
    own[i] = b.getComponent(i, best);
  }
  owners.set(g, own);
  return own;
}

/** Bounds of a posed model, or of what some of its parts carry. */
export function posedBounds(m: SkinModel, pose: Pose, ...names: string[]): Box3 {
  const verts = posedVertices(m, pose);
  const own = ownerParts(m);
  const wanted = new Set(names.map((n) => m.rig.parts.findIndex((p) => p.name === n)));
  const box = new Box3();
  verts.forEach((v, i) => {
    if (wanted.size === 0 || wanted.has(own[i]!)) box.expandByPoint(v);
  });
  return box;
}
