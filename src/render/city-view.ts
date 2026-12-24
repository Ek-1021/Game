/**
 * Streams the ruined city around the survivor: the 3×3 chunks around the
 * survivor's chunk are kept as merged meshes (ground, marks, buildings,
 * props per chunk). When the survivor crosses into a new chunk, missing
 * neighbours are requested nearest first (a few at a time, from a worker in
 * the game) and added at most one per frame as they arrive; chunks left
 * behind are dropped, with a margin so walking along a border does not
 * rebuild them. Results for chunks that were dropped meanwhile, or that
 * belong to an earlier run, are thrown away.
 *
 * Also owns the occlusion uniforms that keep the survivor and the street
 * around them visible behind props and buildings (see occlusion.ts).
 */
import { Group, type Material, Mesh, type Scene, Vector3 } from 'three';
import type { AppSystem, FrameContext } from '../app/app';
import { CHUNK_SIZE } from '../sim/city-layout';
import type { Run } from '../sim/run';
import { openable } from './art/buildings';
import { groundHeightAt } from './art/ground';
import { createFlatMaterial } from './art/material';
import { createCityMaterial } from './city/material';
import { Cutaway, cutawayPatch } from './city/cutaway';
import { CityTextures } from './city/textures';
import { CHUNK_LAYERS, type CancelBuild, type ChunkBuilder, type LayerName } from './city-builders';
import type { ChunkGeometry } from './city-chunk';
import {
  createOcclusionUniforms,
  occlusionPatch,
  type OcclusionUniforms,
  updateOcclusion,
} from './occlusion';
import type { QualityProfile } from './quality';

export const CITY_VIEW = {
  /** Chunks stay until the survivor is this far (m) past the 3×3 neighbourhood. */
  keepMargin: 8,
  propRoughness: 0.9,
  /** Streaming requests allowed in flight at once (the run-start 3×3 is requested in one go). */
  maxInFlight: 2,
} as const;

interface ChunkView {
  cx: number;
  cz: number;
  group: Group;
  meshes: Record<LayerName, Mesh>;
}

/** Distance from p to the chunk's extent [c·S, (c+1)·S] along one axis. */
function axisDistance(p: number, c: number): number {
  const lo = c * CHUNK_SIZE;
  return Math.max(0, lo - p, p - (lo + CHUNK_SIZE));
}

interface Pending {
  cx: number;
  cz: number;
  cancel: CancelBuild | void;
}

interface Arrival {
  key: string;
  cx: number;
  cz: number;
  token: Pending;
  geo: ChunkGeometry;
}

const keyOf = (cx: number, cz: number) => `${cx},${cz}`;

function disposeChunk(geo: ChunkGeometry): void {
  for (const layer of CHUNK_LAYERS) geo[layer].dispose();
}

const _player = new Vector3();

export class CityView implements AppSystem {
  readonly group = new Group();
  readonly occlusion: OcclusionUniforms = createOcclusionUniforms();
  readonly cutaway = new Cutaway();
  readonly textures = new CityTextures();
  materials: Record<LayerName, Material>;

  private seed: number | null = null;
  private map: Run['map'] | null = null;
  private readonly chunks = new Map<string, ChunkView>();
  /** Requested, not yet arrived; the value identifies the request. */
  private readonly pending = new Map<string, Pending>();
  private readonly arrived: Arrival[] = [];
  private readonly builder: ChunkBuilder;
  private quality: QualityProfile;

  constructor(scene: Scene, quality: QualityProfile, opts: { builder: ChunkBuilder }) {
    this.quality = quality;
    this.builder = opts.builder;
    this.materials = this.makeMaterials();
    this.group.name = 'city';
    scene.add(this.group);
  }

  /** Low graphics draw the colours only: no relief, water or reflections. */
  private makeMaterials(): Record<LayerName, Material> {
    const u = this.occlusion;
    const full = this.quality.level !== 'low';
    const t = this.textures.uniforms;
    return {
      ground: createCityMaterial('ground', t, { full }),
      marks: createCityMaterial('mark', t, { full, patches: [cutawayPatch(this.cutaway.uniform)] }),
      buildings: createCityMaterial('building', t, {
        full,
        patches: [cutawayPatch(this.cutaway.uniform)],
      }),
      props: createFlatMaterial({ roughness: CITY_VIEW.propRoughness, patches: [occlusionPatch(u)] }),
    };
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(keyOf(cx, cz));
  }

  /** True while chunks around the survivor are still missing (loading). */
  get loading(): boolean {
    return this.pending.size > 0 || this.arrived.length > 0;
  }

  onRunStart(run: Run): void {
    for (const c of [...this.chunks.values()]) this.drop(c);
    for (const key of [...this.pending.keys()]) this.abandon(key);
    for (const a of this.arrived.splice(0)) disposeChunk(a.geo);
    this.seed = run.map.seed;
    this.map = run.map;
    const pcx = Math.floor(run.player.x / CHUNK_SIZE);
    const pcz = Math.floor(run.player.z / CHUNK_SIZE);
    const order: [number, number][] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) order.push([pcx + dx, pcz + dz]);
    order.sort((a, b) => Math.hypot(a[0] - pcx, a[1] - pcz) - Math.hypot(b[0] - pcx, b[1] - pcz));
    for (const [cx, cz] of order) this.request(cx, cz);
    // Whatever is ready now (a synchronous builder) goes in at once.
    while (this.arrived.length > 0) this.addArrival();
  }

  onQuality(profile: QualityProfile): void {
    const changed = (profile.level === 'low') !== (this.quality.level === 'low');
    this.quality = profile;
    this.textures.onQuality(profile.level);
    if (changed) {
      const old = this.materials;
      this.materials = this.makeMaterials();
      for (const c of this.chunks.values()) for (const layer of CHUNK_LAYERS) c.meshes[layer].material = this.materials[layer];
      for (const m of Object.values(old)) m.dispose();
    }
    for (const c of this.chunks.values()) this.applyShadows(c);
  }

  /**
   * Drops chunks left behind, requests at most one missing neighbour (nearest
   * first, while few requests are in flight) and adds at most one arrived chunk.
   */
  update(px: number, pz: number): void {
    const keep = CHUNK_SIZE + CITY_VIEW.keepMargin;
    const far = (cx: number, cz: number) => axisDistance(px, cx) > keep || axisDistance(pz, cz) > keep;
    for (const c of [...this.chunks.values()]) if (far(c.cx, c.cz)) this.drop(c);
    for (const [key, token] of [...this.pending]) if (far(token.cx, token.cz)) this.abandon(key);

    if (this.pending.size < CITY_VIEW.maxInFlight) {
      const pcx = Math.floor(px / CHUNK_SIZE);
      const pcz = Math.floor(pz / CHUNK_SIZE);
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = pcx + dx;
          const cz = pcz + dz;
          const key = keyOf(cx, cz);
          if (this.chunks.has(key) || this.pending.has(key)) continue;
          const d = Math.hypot((cx + 0.5) * CHUNK_SIZE - px, (cz + 0.5) * CHUNK_SIZE - pz);
          if (d < bestD) {
            bestD = d;
            best = [cx, cz];
          }
        }
      }
      if (best) this.request(best[0], best[1]);
    }
    this.addArrival();
  }

  frame(ctx: FrameContext): void {
    const p = ctx.run.player;
    const x = p.prevX + (p.x - p.prevX) * ctx.alpha;
    const z = p.prevZ + (p.z - p.prevZ) * ctx.alpha;
    this.update(x, z);
    this.textures.upload(ctx.renderer.renderer);
    const camera = ctx.camera.camera;
    camera.updateMatrixWorld();
    updateOcclusion(this.occlusion, camera, _player.set(x, groundHeightAt(x, z), z));
    this.cutaway.update(camera, x, z, ctx.dt);
  }

  dispose(): void {
    for (const c of [...this.chunks.values()]) this.drop(c);
    for (const key of [...this.pending.keys()]) this.abandon(key);
    for (const a of this.arrived.splice(0)) disposeChunk(a.geo);
    for (const m of Object.values(this.materials)) m.dispose();
    this.textures.dispose();
    this.cutaway.dispose();
    this.builder.dispose?.();
    this.group.removeFromParent();
  }

  private request(cx: number, cz: number): void {
    if (this.seed === null) return;
    const key = keyOf(cx, cz);
    const token: Pending = { cx, cz, cancel: undefined };
    this.pending.set(key, token);
    let delivered = false;
    const cancel = this.builder.build(
      { cx, cz, seed: this.seed, aoSamples: this.quality.aoSamples },
      (geo) => {
        delivered = true;
        if (this.pending.get(key) !== token) {
          disposeChunk(geo);
          return;
        }
        this.arrived.push({ key, cx, cz, token, geo });
      },
    );
    if (!delivered) token.cancel = cancel;
  }

  private abandon(key: string): void {
    const token = this.pending.get(key);
    if (!token) return;
    this.pending.delete(key);
    token.cancel?.();
  }

  /** Adds the oldest arrival that is still wanted; discards stale ones on the way. */
  private addArrival(): void {
    while (this.arrived.length > 0) {
      const a = this.arrived.shift() as Arrival;
      if (this.pending.get(a.key) !== a.token) {
        disposeChunk(a.geo);
        continue;
      }
      this.pending.delete(a.key);
      this.add(a.cx, a.cz, a.geo);
      return;
    }
  }

  private add(cx: number, cz: number, geo: ChunkGeometry): void {
    const group = new Group();
    group.name = `chunk ${cx},${cz}`;
    group.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
    const meshes = {} as Record<LayerName, Mesh>;
    for (const layer of CHUNK_LAYERS) {
      const mesh = new Mesh(geo[layer], this.materials[layer]);
      // The ground fills the screen and costs the most to draw: last, so that nothing standing on it is painted over it.
      if (layer === 'ground') mesh.renderOrder = 1;
      mesh.name = layer;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      meshes[layer] = mesh;
      group.add(mesh);
    }
    group.updateMatrixWorld(true);
    const view: ChunkView = { cx, cz, group, meshes };
    this.applyShadows(view);
    this.chunks.set(keyOf(cx, cz), view);
    this.cutaway.add(cx, cz, (this.map as Run['map']).chunk(cx, cz).buildings.map(openable));
    this.group.add(group);
  }

  private drop(c: ChunkView): void {
    for (const layer of CHUNK_LAYERS) c.meshes[layer].geometry.dispose();
    this.group.remove(c.group);
    this.cutaway.drop(c.cx, c.cz);
    this.chunks.delete(keyOf(c.cx, c.cz));
  }

  private applyShadows(c: ChunkView): void {
    const q = this.quality;
    c.meshes.ground.castShadow = false;
    c.meshes.ground.receiveShadow = true;
    c.meshes.marks.castShadow = false;
    c.meshes.marks.receiveShadow = true;
    c.meshes.props.castShadow = q.shadows && q.level === 'high';
    c.meshes.props.receiveShadow = true;
    c.meshes.buildings.castShadow = q.shadows;
    c.meshes.buildings.receiveShadow = true;
  }
}
