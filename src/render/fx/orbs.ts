/**
 * XP orbs: a small faceted light-green gem that spins and bobs half a metre
 * above the street, with a soft glow pool on the ground under it. Colours
 * and motion keep them apart from the spitter's acid (turquoise, arcing,
 * trailing glints) at a glance. An orb the magnet has hold of races in with a
 * streak of its light behind it.
 */
import {
  BufferGeometry,
  Color,
  DataTexture,
  DynamicDrawUsage,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  RGBAFormat,
  Vector3,
} from 'three';
import { PAL } from '../../config/palette';
import type { Orb } from '../../sim/entities';
import { groundHeightAt } from '../art/ground';
import { withDayGlow } from './day-glow';
import { FX } from './fx-config';
import { radialTexture } from './shared';
import { DAY } from '../daylight';

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _axis = new Vector3(0, 1, 0);
const GLOW_LIFT = 0.018;
/** The gem's colour, and how much it shines by itself, by night and by day. */
const GEM = { night: new Color(PAL.xpCore), day: new Color(PAL.xp), shine: [0.85, 0.3] } as const;
/** Seconds a fresh orb takes to pop up to full size. */
const POP = 0.22;

/** Gem edge size for an orb carrying `value` XP: grows with the value, capped. */
export function orbSize(value: number): number {
  const grow = 1 + 0.38 * Math.log2(Math.max(1, value));
  return FX.orb.size * Math.min(FX.orb.maxGrow, grow);
}

/** A streak of light: bright and round at its head (v 0), thinning out to its tail. */
function streakTexture(): DataTexture {
  const [w, h] = [16, 64];
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const along = 1 - (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const across = Math.abs((x + 0.5) / w - 0.5) * 2;
      // Narrower toward the tail, so its outline is a drop and not a bar.
      const side = Math.max(0, 1 - (across / (0.25 + 0.75 * along)) ** 2);
      const a = side * side * along ** 1.7 * Math.min(1, (1 - along) / 0.06);
      data.fill(Math.round(255 * a), (y * w + x) * 4, (y * w + x) * 4 + 4);
    }
  }
  const t = new DataTexture(data, w, h, RGBAFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class OrbView {
  readonly gems: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  readonly glows: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  /** One for each orb the magnet draws in: its head at the orb, its tail where the orb came from. */
  readonly streaks: InstancedMesh<BufferGeometry, MeshBasicMaterial>;

  constructor(readonly max: number) {
    const gemGeo = new OctahedronGeometry(1, 0);
    gemGeo.scale(0.62, 1, 0.62);
    const gemMat = new MeshLambertMaterial({
      color: PAL.xpCore,
      emissive: new Color(PAL.xp),
      emissiveIntensity: GEM.shine[0],
      flatShading: true,
    });
    this.gems = new InstancedMesh(gemGeo, gemMat, max);
    this.gems.name = 'xpGems';

    const glowGeo = new PlaneGeometry(2, 2);
    glowGeo.rotateX(-Math.PI / 2);
    const glowMat = new MeshBasicMaterial({
      color: new Color(PAL.xp).multiplyScalar(FX.orb.glowStrength),
      alphaMap: radialTexture(2.2),
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.glows = new InstancedMesh(glowGeo, withDayGlow(glowMat, { tint: PAL.xpDay }), max);
    this.glows.name = 'xpGlows';
    const streakGeo = new PlaneGeometry(1, 1);
    // Lying flat, from its tail at the origin's −z to its head on the origin.
    streakGeo.rotateX(-Math.PI / 2);
    streakGeo.translate(0, 0, -0.5);
    const streakMat = new MeshBasicMaterial({
      color: new Color(PAL.xp).multiplyScalar(FX.magnet.streak.strength),
      alphaMap: streakTexture(),
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.streaks = new InstancedMesh(streakGeo, withDayGlow(streakMat), max);
    this.streaks.name = 'xpStreaks';
    this.streaks.visible = false;
    for (const m of [this.gems, this.glows, this.streaks]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
    }
  }

  sync(orbs: readonly Orb[], alpha: number, time: number): void {
    // In the sun a gem that is pale and shines as at night would be a white speck.
    const day = DAY.uDay.value;
    this.gems.material.color.copy(GEM.night).lerp(GEM.day, day);
    this.gems.material.emissiveIntensity = GEM.shine[0] + (GEM.shine[1] - GEM.shine[0]) * day;
    let n = 0;
    let racing = 0;
    const S = FX.magnet.streak;
    for (const o of orbs) {
      if (!o.alive || n >= this.max) continue;
      const x = o.prevX + (o.x - o.prevX) * alpha;
      const z = o.prevZ + (o.z - o.prevZ) * alpha;
      const gy = groundHeightAt(x, z);
      const pop = Math.min(1, o.age / POP);
      const k = pop * pop * (3 - 2 * pop);
      const size = orbSize(o.value) * k;
      const phase = o.id * 1.7;
      const y = gy + FX.orb.height + Math.sin(time * FX.orb.bobRate + phase) * FX.orb.bob;
      _q.setFromAxisAngle(_axis, time * FX.orb.spin + phase);
      _m.compose(_p.set(x, y, z), _q, _s.set(size, size, size));
      this.gems.setMatrixAt(n, _m);
      const r = FX.orb.glowRadius * (size / FX.orb.size);
      _q.identity();
      _m.compose(_p.set(x, gy + GLOW_LIFT, z), _q, _s.set(r, 1, r));
      this.glows.setMatrixAt(n, _m);
      const speed = o.vacuum ? Math.hypot(o.vx, o.vz) : 0;
      if (speed > 1) {
        _q.setFromAxisAngle(_axis, Math.atan2(o.vx, o.vz));
        const width = S.width * (size / FX.orb.size);
        _m.compose(_p.set(x, y, z), _q, _s.set(width, 1, Math.min(S.length[1], Math.max(S.length[0], speed * S.perSpeed))));
        this.streaks.setMatrixAt(racing++, _m);
      }
      n++;
    }
    this.gems.count = n;
    this.glows.count = n;
    this.gems.instanceMatrix.needsUpdate = true;
    this.glows.instanceMatrix.needsUpdate = true;
    this.streaks.count = racing;
    this.streaks.visible = racing > 0;
    if (racing > 0) this.streaks.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.gems, this.glows, this.streaks]) {
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
    this.glows.material.alphaMap?.dispose();
    this.streaks.material.alphaMap?.dispose();
  }
}
