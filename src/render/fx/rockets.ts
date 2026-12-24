/**
 * The rockets in flight (beta 1.2, B3): one instanced body per live rocket,
 * nose along its heading at its flight height, drawn where the frame's
 * interpolation puts it. Their smoke trails and motor glow are particles
 * (fx-view), laid from the same positions.
 */
import { BufferGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { WEAPONS } from '../../config/balance';
import type { Bullet } from '../../sim/entities';
import type { GunRack } from '../art/models/gun-rack';
import { nightReflections } from '../skin/reflections';
import { createRigidMaterial } from '../skin/skin-material';
import { FX } from './fx-config';

const FWD = new Vector3(0, 0, 1);
const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _d = new Vector3();
const ONE = new Vector3(1, 1, 1);

/** Where a rocket is drawn this frame, for its trail. */
export interface RocketSpot {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
}

export class Rockets {
  readonly mesh: InstancedMesh;
  /** Ground height under the shooter: rockets fly at their flight height above it. */
  baseY = 0;
  /** The rockets drawn on the last sync, for the trails. */
  readonly spots: RocketSpot[] = [];

  constructor(readonly max: number = FX.rocket.max) {
    this.mesh = new InstancedMesh(new BufferGeometry(), undefined, max);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'rockets';
  }

  /** Gives the rockets their model, once it has loaded. */
  equip(rack: GunRack): void {
    this.mesh.geometry = rack.gun('rocketShell');
    this.mesh.material = createRigidMaterial({ textures: rack.textures, detail: 'full', reflections: nightReflections() });
  }

  /** Places a body on each live rocket at its interpolated position. */
  sync(bullets: readonly Bullet[], alpha: number): void {
    let n = 0;
    this.spots.length = 0;
    for (const b of bullets) {
      if (!b.alive || b.kind !== 'rocket' || n >= this.max) continue;
      const x = b.prevX + (b.x - b.prevX) * alpha;
      const z = b.prevZ + (b.z - b.prevZ) * alpha;
      const y = this.baseY + WEAPONS[b.weapon].flightHeight;
      _q.setFromUnitVectors(FWD, _d.set(b.dirX, 0, b.dirZ).normalize());
      _m.compose(_p.set(x, y, z), _q, ONE);
      this.mesh.setMatrixAt(n++, _m);
      this.spots.push({ x, y, z, dirX: b.dirX, dirZ: b.dirZ });
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.dispose();
  }
}
