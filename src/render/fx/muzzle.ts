/**
 * Pistol muzzle flash: a short star of light pointing along the shot plus a
 * point light that throws the flash onto the survivor, the street and the
 * nearest zombies. The light always stays in the scene (intensity 0 when
 * idle) so the shader's light count never changes mid-fight.
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PointLight,
} from 'three';
import { PAL } from '../../config/palette';
import { Rng } from '../../core/rng';
import { withDayGlow } from './day-glow';
import { FX } from './fx-config';

/** Four-pointed cone of flame along +Z (unit length), white-hot at the base. */
function flashGeometry(): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const spikes = 5;
  const base = 0.22;
  for (let i = 0; i < spikes; i++) {
    const a0 = (i / spikes) * Math.PI * 2;
    const a1 = ((i + 0.5) / spikes) * Math.PI * 2;
    const a2 = ((i + 1) / spikes) * Math.PI * 2;
    const reach = i % 2 === 0 ? 0.55 : 0.4;
    // Side petal
    pos.push(0, 0, 0, Math.cos(a0) * base, Math.sin(a0) * base, 0.15, Math.cos(a1) * reach, Math.sin(a1) * reach, 0.35);
    col.push(1, 1, 1, 0.8, 0.8, 0.8, 0, 0, 0);
    pos.push(0, 0, 0, Math.cos(a1) * reach, Math.sin(a1) * reach, 0.35, Math.cos(a2) * base, Math.sin(a2) * base, 0.15);
    col.push(1, 1, 1, 0, 0, 0, 0.8, 0.8, 0.8);
    // Forward tongue
    pos.push(0, 0, 0, Math.cos(a0) * base, Math.sin(a0) * base, 0.15, 0, 0, 1);
    col.push(1, 1, 1, 0.8, 0.8, 0.8, 0, 0, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

export class MuzzleFlash {
  readonly flash = new Group();
  readonly light: PointLight;
  private readonly mat: MeshBasicMaterial;
  private readonly cone: Mesh;
  private age = Infinity;
  /** Spawned since the last update: the next frame shows the flash at full strength. */
  private fresh = false;
  /** Current flash size (m), before it shrinks with age. */
  size = 1;
  private readonly rng: Rng;

  constructor(rng: Rng = new Rng(0x6d7a)) {
    this.rng = rng;
    this.mat = new MeshBasicMaterial({
      color: PAL.muzzle,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.cone = new Mesh(flashGeometry(), withDayGlow(this.mat, { tint: PAL.shotDay }));
    this.flash.add(this.cone);
    this.flash.visible = false;
    this.flash.name = 'muzzleFlash';
    this.flash.rotation.order = 'YXZ';
    const L = FX.muzzle.light;
    this.light = new PointLight(PAL.muzzle, 0, L.distance, L.decay);
    this.light.name = 'muzzleLight';
  }

  /**
   * A shot left the muzzle at (x, z) heading (dirX, dirZ), on ground of height
   * `groundY`, `height` above it (the gun's flight height); `scale` sizes the flash.
   */
  spawn(x: number, z: number, dirX: number, dirZ: number, groundY = 0, scale = 1, height: number = FX.gunHeight): void {
    this.age = 0;
    this.fresh = true;
    this.size = FX.muzzle.size * scale * this.rng.range(0.8, 1.15);
    const y = groundY + height;
    this.flash.position.set(x, y, z);
    this.flash.rotation.set(0, Math.atan2(dirX, dirZ), this.rng.next() * Math.PI * 2);
    this.light.position.set(x + dirX * 0.3, y + 0.1, z + dirZ * 0.3);
  }

  update(dt: number): void {
    // A long frame must not swallow the flash before it is ever drawn.
    if (this.fresh) this.fresh = false;
    else this.age += dt;
    const life = FX.muzzle.life;
    if (this.age >= life) {
      this.flash.visible = false;
      this.light.intensity = 0;
      return;
    }
    const k = 1 - this.age / life;
    this.flash.visible = true;
    this.cone.scale.setScalar(this.size * (0.75 + 0.25 * k));
    this.mat.opacity = k;
    this.light.intensity = FX.muzzle.light.intensity * k * k;
  }

  /** Puts the flash out at once (new run). */
  reset(): void {
    this.age = Infinity;
    this.fresh = false;
    this.flash.visible = false;
    this.light.intensity = 0;
  }

  dispose(): void {
    this.cone.geometry.dispose();
    this.mat.dispose();
    this.light.dispose();
  }
}
