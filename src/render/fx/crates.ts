/**
 * The supply crate and its loot in the city (U2). The crate drops in from
 * above when it appears, blinks and leans when a round strikes it and has a
 * soft stencil-yellow pool under it so it can be found at night. Loot hovers,
 * turns and bobs over a glow pool in its kind's colour until the survivor
 * takes it; a gun lies there as itself.
 *
 * The models are files, so there is nothing to see until `equip`.
 */
import {
  BufferGeometry,
  Color,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshLambertMaterial,
  type MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
} from 'three';
import { LOOT_KINDS, type LootKind, type WeaponId } from '../../config/balance';
import { PAL } from '../../config/palette';
import type { Crate, Loot } from '../../sim/entities';
import { groundHeightAt } from '../art/ground';
import type { GunRack } from '../art/models/gun-rack';
import { gunAsLoot, LOOT_POSE, LOOT_SIGNATURE, type SupplyRack } from '../art/models/supply-rack';
import type { QualityProfile } from '../quality';
import { worldReflections } from '../skin/reflections';
import { createRigidMaterial } from '../skin/skin-material';
import { FX } from './fx-config';
import { radialTexture } from './shared';
import { withDayGlow } from './day-glow';

const GLOW_LIFT = 0.02;

/** Height of the crate's base over the ground `age` seconds after it appeared (falls, then settles). */
export function crateDropOffset(age: number): number {
  const C = FX.crate;
  if (age < C.dropSec) {
    const k = age / C.dropSec;
    return C.dropHeight * (1 - k * k);
  }
  const s = (age - C.dropSec) / C.settleSec;
  return s < 1 ? -C.settleDip * Math.sin(Math.PI * s) : 0;
}

function glowMaterial(color: number, strength: number, tex: ReturnType<typeof radialTexture>): MeshBasicMaterial {
  return withDayGlow(
    new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(strength),
      alphaMap: tex,
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
  );
}

/** What is drawn for one piece of loot; `look` is its kind, or the gun it is. */
interface LootVisual {
  group: Group;
  item: Object3D;
  pool: Mesh;
  look: string;
}

type SupplyMaterial = MeshStandardMaterial | MeshLambertMaterial;

/** What is drawn for one crate, and which crate it was last seen as. */
interface CrateBox {
  mesh: Mesh<BufferGeometry, SupplyMaterial>;
  glow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  shownId: number;
  landed: boolean;
}

export class CrateView {
  private readonly tex = radialTexture(2);
  readonly group = new Group();
  /** What is drawn for the crates: the dropped one's first, then one for each of the camp's. */
  private readonly boxes: CrateBox[] = [];
  private readonly crateGlow = glowMaterial(PAL.crateStar, FX.crate.glowStrength, this.tex);
  private readonly lootGlow: Record<LootKind, MeshBasicMaterial>;
  private readonly glowGeo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly loot = new Map<number, LootVisual>();
  private readonly spare = new Map<string, LootVisual[]>();
  /** The models, once they have loaded, and what they are drawn with. */
  private models: { supply: SupplyRack; guns: GunRack; loot: SupplyMaterial; gun: SupplyMaterial } | null = null;
  private plain = false;
  private shadows = false;
  private readonly order: LootKind[] = [];

  constructor() {
    const glow = {} as Record<LootKind, MeshBasicMaterial>;
    for (const k of LOOT_KINDS) glow[k] = glowMaterial(LOOT_SIGNATURE[k], FX.loot.glowStrength, this.tex);
    this.lootGlow = glow;
    this.group.name = 'supply';
    this.box(0);
  }

  /** The dropped crate's mesh. */
  get crate(): CrateBox['mesh'] {
    return this.box(0).mesh;
  }

  /** The meshes of the i-th crate, made when first asked for. */
  private box(i: number): CrateBox {
    let b = this.boxes[i];
    if (!b) {
      const mesh = new Mesh<BufferGeometry, SupplyMaterial>(new BufferGeometry());
      mesh.name = 'supplyCrate';
      mesh.receiveShadow = true;
      mesh.castShadow = this.shadows;
      const glow = new Mesh(this.glowGeo, this.crateGlow);
      glow.name = 'supplyCrateGlow';
      mesh.visible = glow.visible = false;
      b = { mesh, glow, shownId: -1, landed: false };
      this.boxes[i] = b;
      this.group.add(glow, mesh);
      if (this.models) this.dress(b, this.models.supply);
    }
    return b;
  }

  /** Gives a crate its model and a material of its own: it blinks when it is hit. */
  private dress(b: CrateBox, supply: SupplyRack): void {
    b.mesh.geometry = supply.model('crate');
    b.mesh.material.dispose();
    b.mesh.material = this.made(supply);
  }

  private made(rack: SupplyRack | GunRack): SupplyMaterial {
    return createRigidMaterial({ textures: rack.textures, detail: this.plain ? 'plain' : 'full', reflections: worldReflections() });
  }

  /** Gives the view its models, once they have loaded. */
  equip(supply: SupplyRack, guns: GunRack): void {
    this.paint(supply, guns);
  }

  onQuality(profile: QualityProfile): void {
    const plain = profile.level === 'low';
    const repaint = plain !== this.plain;
    this.plain = plain;
    this.shadows = profile.shadows;
    for (const b of this.boxes) b.mesh.castShadow = profile.shadows;
    if (this.models && repaint) this.paint(this.models.supply, this.models.guns);
    else this.forget();
  }

  /** Makes the materials for the present quality, and has the loot drawn anew with them. */
  private paint(supply: SupplyRack, guns: GunRack): void {
    for (const b of this.boxes) this.dress(b, supply);
    this.models?.loot.dispose();
    this.models?.gun.dispose();
    this.models = { supply, guns, loot: this.made(supply), gun: this.made(guns) };
    this.forget();
  }

  /** Kinds of loot drawn now, in the run's order (tests). */
  lootShown(): LootKind[] {
    return this.order;
  }

  /**
   * Places the crates (the dropped one and the camp's) and the loot for this
   * frame. Returns where the dropped crate touched down if it landed since the
   * last call (for the dust), else null.
   */
  sync(dropped: Crate | null, camp: readonly Crate[], loot: readonly Loot[], time: number): { x: number; z: number } | null {
    const landedAt = this.place(this.box(0), dropped, time);
    for (let i = 0; i < Math.max(camp.length, this.boxes.length - 1); i++) this.place(this.box(1 + i), camp[i] ?? null, time);

    this.order.length = 0;
    const seen = new Set<number>();
    for (const l of loot) {
      if (!l.alive) continue;
      seen.add(l.id);
      let v = this.loot.get(l.id);
      if (!v) {
        v = this.take(l.kind, l.gun);
        this.loot.set(l.id, v);
      }
      this.order.push(l.kind);
      const L = FX.loot;
      const gy = groundHeightAt(l.x, l.z);
      const pop = Math.min(1, l.age / L.pop);
      const k = pop * pop * (3 - 2 * pop);
      const { item, pool } = v;
      const pose = LOOT_POSE[l.kind];
      const phase = l.id * 1.3;
      const turn = pose.sway ? Math.sin(time * L.swayRate + phase) * L.sway : time * L.spin + phase;
      item.position.set(l.x, gy + L.height + Math.sin(time * L.bobRate + phase) * L.bob, l.z);
      item.rotation.set(pose.tilt, turn, 0);
      item.scale.setScalar(Math.max(1e-3, k * L.scale));
      pool.position.set(l.x, gy + GLOW_LIFT, l.z);
      pool.scale.set(L.glowRadius * k + 1e-3, 1, L.glowRadius * k + 1e-3);
    }
    for (const [id, v] of this.loot) if (!seen.has(id)) this.release(id, v);
    return landedAt;
  }

  /** Draws one crate, or hides its meshes; where it touched down, if it just did. */
  private place(b: CrateBox, crate: Crate | null, time: number): { x: number; z: number } | null {
    const c = crate?.alive ? crate : null;
    const { mesh, glow } = b;
    mesh.visible = glow.visible = !!c;
    if (!c) return null;
    let landedAt: { x: number; z: number } | null = null;
    if (c.id !== b.shownId) {
      b.shownId = c.id;
      b.landed = c.age >= FX.crate.dropSec;
    }
    if (!b.landed && c.age >= FX.crate.dropSec) {
      b.landed = true;
      landedAt = { x: c.x, z: c.z };
    }
    const gy = groundHeightAt(c.x, c.z);
    mesh.position.set(c.x, gy + crateDropOffset(c.age), c.z);
    mesh.rotation.set(0, c.rot, Math.sin(c.age * 50) * c.flash * FX.crate.hitLean);
    if (this.models) mesh.material.emissive.setScalar(c.flash * FX.crate.flash);
    const near = Math.max(0, 1 - crateDropOffset(c.age) / FX.crate.dropHeight);
    const pulse = 1 + Math.sin(time * 2.4) * FX.crate.glowPulse;
    const r = Math.max(1e-3, FX.crate.glowRadius * near * pulse);
    // A crate whose loot is known glows in its colour.
    glow.material = c.loot ? this.lootGlow[c.loot] : this.crateGlow;
    glow.position.set(c.x, gy + GLOW_LIFT, c.z);
    glow.scale.set(r, 1, r);
    return landedAt;
  }

  /** Forgets the crate and loot of the last run. */
  reset(): void {
    for (const b of this.boxes) {
      b.shownId = -1;
      b.landed = false;
    }
    for (const [id, v] of this.loot) this.release(id, v);
    this.order.length = 0;
  }

  private release(id: number, v: LootVisual): void {
    this.loot.delete(id);
    this.group.remove(v.group);
    const spare = this.spare.get(v.look);
    if (spare) spare.push(v);
    else this.spare.set(v.look, [v]);
  }

  /** Lets go of every piece of loot made so far; those in the street are made anew on the next frame. */
  private forget(): void {
    for (const v of this.loot.values()) this.group.remove(v.group);
    this.loot.clear();
    this.spare.clear();
  }

  private take(kind: LootKind, gun: WeaponId | null): LootVisual {
    const look = kind === 'gun' ? `gun:${gun}` : kind;
    const v = this.spare.get(look)?.pop() ?? this.makeLoot(kind, gun, look);
    this.group.add(v.group);
    return v;
  }

  private makeLoot(kind: LootKind, gun: WeaponId | null, look: string): LootVisual {
    const group = new Group();
    group.name = `loot:${look}`;
    const item = new Object3D();
    const m = this.models;
    if (m) {
      const mesh =
        kind === 'gun' ? new Mesh<BufferGeometry, Material>(m.guns.gun(gun ?? 'pistol'), m.gun) : new Mesh<BufferGeometry, Material>(m.supply.model(kind), m.loot);
      if (kind === 'gun') {
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(gunAsLoot(mesh.geometry));
      }
      mesh.castShadow = this.shadows;
      item.add(mesh);
    }
    const pool = new Mesh(this.glowGeo, this.lootGlow[kind]);
    group.add(item, pool);
    return { group, item, pool, look };
  }

  dispose(): void {
    for (const b of this.boxes) b.mesh.material.dispose();
    this.crateGlow.dispose();
    this.glowGeo.dispose();
    this.tex.dispose();
    this.models?.loot.dispose();
    this.models?.gun.dispose();
    for (const k of LOOT_KINDS) this.lootGlow[k].dispose();
  }
}
