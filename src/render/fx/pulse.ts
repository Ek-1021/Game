/**
 * A soft ring of light that runs over the street round the survivor: inward
 * when the magnet calls the orbs, outward when the cold breaks out. A few at
 * most at once, each drawn only while it runs.
 */
import { Color, DataTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, RGBAFormat } from 'three';
import { groundHeightAt } from '../art/ground';
import { withDayGlow } from './day-glow';

export interface PulseLook {
  /** Radius at the start and at the end (m). */
  from: number;
  to: number;
  sec: number;
  color: number;
  strength: number;
}

const SIZE = 128;
const LIFT = 0.05;

/** A thin bright rim with a long soft tail inside it. */
function ringTexture(): DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const r = Math.hypot((x + 0.5) / SIZE - 0.5, (y + 0.5) / SIZE - 0.5) * 2;
      const rim = Math.exp(-(((r - 0.9) / 0.035) ** 2));
      const tail = r < 0.9 ? 0.35 * Math.max(0, (r - 0.45) / 0.45) ** 2 : 0;
      data.fill(Math.round(255 * Math.min(1, rim + tail) * (r < 1 ? 1 : 0)), (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4);
    }
  }
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Pulses {
  readonly group = new Group();
  private readonly tex = ringTexture();
  private readonly geo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly rings: { mesh: Mesh<PlaneGeometry, MeshBasicMaterial>; look: PulseLook | null; age: number }[];
  private next = 0;

  constructor(max: number) {
    this.group.name = 'pulses';
    this.rings = Array.from({ length: max }, () => {
      const mesh = new Mesh(
        this.geo,
        withDayGlow(new MeshBasicMaterial({ alphaMap: this.tex, transparent: true, depthWrite: false, fog: false, toneMapped: false })),
      );
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      return { mesh, look: null, age: 0 };
    });
  }

  get running(): number {
    return this.rings.filter((r) => r.look).length;
  }

  start(x: number, z: number, look: PulseLook): void {
    const r = this.rings[this.next]!;
    this.next = (this.next + 1) % this.rings.length;
    r.look = look;
    r.age = 0;
    r.mesh.position.set(x, groundHeightAt(x, z) + LIFT, z);
  }

  update(dt: number): void {
    for (const r of this.rings) {
      if (!r.look) {
        r.mesh.visible = false;
        continue;
      }
      r.age += dt;
      const u = r.age / r.look.sec;
      if (u >= 1) {
        r.look = null;
        r.mesh.visible = false;
        continue;
      }
      const { from, to, color, strength } = r.look;
      // Outward it bursts and slows down; inward it is drawn in faster and faster.
      const k = to > from ? 1 - (1 - u) ** 3 : u * u;
      const size = from + (to - from) * k;
      r.mesh.scale.set(size, 1, size);
      r.mesh.material.color.copy(new Color(color)).multiplyScalar(strength * Math.min(1, u / 0.15) * (1 - u) ** 0.8);
      r.mesh.visible = true;
    }
  }

  /** Drawn for one frame as a point, so that its shader is ready before the first ring. */
  warm(): void {
    const { mesh, look } = this.rings[this.next]!;
    if (look) return;
    mesh.scale.setScalar(0);
    mesh.visible = true;
  }

  clear(): void {
    for (const r of this.rings) {
      r.look = null;
      r.mesh.visible = false;
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.tex.dispose();
    for (const r of this.rings) r.mesh.material.dispose();
  }
}
