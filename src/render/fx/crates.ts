/**
 * The supply crate and its loot in the city (U2). The crate drops in from
 * above when it appears, blinks and leans when a round strikes it and has a
 * soft stencil-yellow pool under it so it can be found at night. Loot hovers,
 * spins and bobs over a glow pool in its kind's colour (green medkit, XP gems,
 * red-banded ammo can, yellow-taped magazines) until the survivor takes it.
 */
import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
} from 'three';
import { LOOT_KINDS, type LootKind } from '../../config/balance';
import { PAL } from '../../config/palette';
import type { Crate, Loot } from '../../sim/entities';
import { groundHeightAt } from '../art/ground';
import { createFlatMaterial, type FlatMaterial } from '../art/material';
import { buildCrate, buildLoot, LOOT_SIGNATURE } from '../art/models/crate';
import { FX } from './fx-config';
import { radialTexture } from './shared';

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
  return new MeshBasicMaterial({
    color: new Color(color).multiplyScalar(strength),
    alphaMap: tex,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}

interface LootVisual {
  group: Group;
  kind: LootKind;
}

export class CrateView {
  readonly crate: Mesh<BufferGeometry, FlatMaterial>;
  readonly group = new Group();
  private readonly crateGlow: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly lootGeo: Record<LootKind, BufferGeometry>;
  private readonly lootMat: FlatMaterial;
  private readonly lootGlow: Record<LootKind, MeshBasicMaterial>;
  private readonly glowGeo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly tex = radialTexture(2);
  private readonly loot = new Map<number, LootVisual>();
  private readonly spare: Record<LootKind, Group[]>;
  private shownId = -1;
  private landed = false;
  private readonly order: LootKind[] = [];

  constructor() {
    this.crate = new Mesh(buildCrate(), createFlatMaterial());
    this.crate.name = 'supplyCrate';
    this.crate.visible = false;
    this.crateGlow = new Mesh(this.glowGeo, glowMaterial(PAL.crateStar, FX.crate.glowStrength, this.tex));
    this.crateGlow.name = 'supplyCrateGlow';
    this.crateGlow.visible = false;
    this.lootMat = createFlatMaterial();
    const geo = {} as Record<LootKind, BufferGeometry>;
    const glow = {} as Record<LootKind, MeshBasicMaterial>;
    const spare = {} as Record<LootKind, Group[]>;
    for (const k of LOOT_KINDS) {
      geo[k] = buildLoot(k);
      glow[k] = glowMaterial(LOOT_SIGNATURE[k], FX.loot.glowStrength, this.tex);
      spare[k] = [];
    }
    this.lootGeo = geo;
    this.lootGlow = glow;
    this.spare = spare;
    this.group.name = 'supply';
    this.group.add(this.crateGlow, this.crate);
  }

  /** Kinds of loot drawn now, in the run's order (tests). */
  lootShown(): LootKind[] {
    return this.order;
  }

  /**
   * Places the crate and the loot for this frame. Returns where the crate
   * touched down if it landed since the last call (for the dust), else null.
   */
  sync(crate: Crate | null, loot: readonly Loot[], time: number): { x: number; z: number } | null {
    let landedAt: { x: number; z: number } | null = null;
    const c = crate && crate.alive ? crate : null;
    this.crate.visible = !!c;
    this.crateGlow.visible = !!c;
    if (c) {
      if (c.id !== this.shownId) {
        this.shownId = c.id;
        this.landed = c.age >= FX.crate.dropSec;
      }
      if (!this.landed && c.age >= FX.crate.dropSec) {
        this.landed = true;
        landedAt = { x: c.x, z: c.z };
      }
      const gy = groundHeightAt(c.x, c.z);
      this.crate.position.set(c.x, gy + crateDropOffset(c.age), c.z);
      this.crate.rotation.set(0, c.rot, Math.sin(c.age * 50) * c.flash * FX.crate.hitLean);
      this.crate.material.emissive.setScalar(c.flash * FX.crate.flash);
      const near = Math.max(0, 1 - crateDropOffset(c.age) / FX.crate.dropHeight);
      const pulse = 1 + Math.sin(time * 2.4) * FX.crate.glowPulse;
      const r = FX.crate.glowRadius * near * pulse;
      this.crateGlow.position.set(c.x, gy + GLOW_LIFT, c.z);
      this.crateGlow.scale.set(Math.max(1e-3, r), 1, Math.max(1e-3, r));
    }

    this.order.length = 0;
    const seen = new Set<number>();
    for (const l of loot) {
      if (!l.alive) continue;
      seen.add(l.id);
      let v = this.loot.get(l.id);
      if (!v) {
        v = { group: this.take(l.kind), kind: l.kind };
        this.loot.set(l.id, v);
      }
      this.order.push(l.kind);
      const L = FX.loot;
      const gy = groundHeightAt(l.x, l.z);
      const pop = Math.min(1, l.age / L.pop);
      const k = pop * pop * (3 - 2 * pop);
      const [item, pool] = v.group.children as [Mesh, Mesh];
      const phase = l.id * 1.3;
      item.position.set(l.x, gy + L.height + Math.sin(time * L.bobRate + phase) * L.bob, l.z);
      item.rotation.set(0, time * L.spin + phase, 0);
      item.scale.setScalar(Math.max(1e-3, k * L.scale));
      pool.position.set(l.x, gy + GLOW_LIFT, l.z);
      pool.scale.set(L.glowRadius * k + 1e-3, 1, L.glowRadius * k + 1e-3);
    }
    for (const [id, v] of this.loot) {
      if (seen.has(id)) continue;
      this.loot.delete(id);
      this.group.remove(v.group);
      this.spare[v.kind].push(v.group);
    }
    return landedAt;
  }

  /** Forgets the crate and loot of the last run. */
  reset(): void {
    this.shownId = -1;
    this.landed = false;
    for (const [id, v] of this.loot) {
      this.loot.delete(id);
      this.group.remove(v.group);
      this.spare[v.kind].push(v.group);
    }
    this.order.length = 0;
  }

  private take(kind: LootKind): Group {
    const g = this.spare[kind].pop() ?? this.makeLoot(kind);
    this.group.add(g);
    return g;
  }

  private makeLoot(kind: LootKind): Group {
    const g = new Group();
    g.name = `loot:${kind}`;
    const item = new Mesh(this.lootGeo[kind], this.lootMat);
    const pool = new Mesh(this.glowGeo, this.lootGlow[kind]);
    g.add(item, pool);
    return g;
  }

  dispose(): void {
    this.crate.geometry.dispose();
    this.crate.material.dispose();
    this.crateGlow.material.dispose();
    this.glowGeo.dispose();
    this.tex.dispose();
    this.lootMat.dispose();
    for (const k of LOOT_KINDS) {
      this.lootGeo[k].dispose();
      this.lootGlow[k].dispose();
    }
  }
}
