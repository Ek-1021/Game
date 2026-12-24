/**
 * The soldier as the game draws him: one skinned body and, hung on its
 * parts, whatever he carries: the gun in his hands, the one put away (the
 * pistol in its thigh holster, a long gun across his back), the second
 * pistol of the dual pistols, the flamethrower's pack and its hose. Another
 * gun is another geometry on the same meshes, so changing guns costs nothing.
 */
import { Group, type Material, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import type { WeaponId } from '../config/balance';
import { type GunLook, GUN_MODELS, gunLook, isLongGun } from './art/models/guns';
import { FLAME_PACK_IN_TORSO, HOLSTERED, hoseEnds, slungMatrix, STOWED_WAND } from './art/models/carry';
import type { GunRack } from './art/models/gun-rack';
import { HoseView } from './hose-view';
import { FRONT_GRIP_IN_HAND, GUN_IN_HAND, LEFT_GRIP_TURN } from './rig/gun-hold';
import { modelPivot } from './rig/gait';
import type { Pose, RigDef } from './rig/rig';
import { SV } from './rig/skeletons';
import type { SkinnedCrowd } from './skin/skinned-crowd';

/** What he carries, as far as it shows. */
export interface Loadout {
  weapon: WeaponId;
  /** The gun put away, if he owns two. */
  stowed: WeaponId | null;
  /** The dual pistols: a second pistol in the left hand, or on the left thigh. */
  dual: boolean;
  /** The M4A1's military drum. */
  drum: boolean;
}

/** One thing he carries: a mesh that follows a part of him. */
interface Carried {
  mesh: Mesh;
  part: number;
  /** From the thing's own space to the part's frame. */
  at: Matrix4;
}

const IN_RIGHT_HAND = new Matrix4().makeTranslation(...GUN_IN_HAND);
/** The left hand is turned to close round a grip: the gun in it is turned back. */
const IN_LEFT_HAND = new Matrix4()
  .makeRotationFromQuaternion(new Quaternion(...LEFT_GRIP_TURN).invert())
  .multiply(new Matrix4().makeTranslation(...FRONT_GRIP_IN_HAND));
const _look = { flash: 0 };

export class SoldierView extends Group {
  /** The M4A1's rig, the pistol's …: all the same body. */
  readonly rig: RigDef;
  readonly hose: HoseView;
  private readonly right: Carried;
  private readonly left: Carried;
  private readonly away: Carried;
  private readonly awayLeft: Carried;
  private readonly pack: Carried;
  private readonly all: Carried[];
  /** Model space to the rest frame of a part. */
  private readonly toPart: Matrix4[];
  private key = '';

  constructor(
    readonly body: SkinnedCrowd,
    private readonly rack: GunRack,
    material: Material,
  ) {
    super();
    this.name = 'survivor';
    this.rig = body.rig;
    this.toPart = this.rig.parts.map((p) => {
      const [x, y, z] = modelPivot(this.rig, p.name);
      return new Matrix4().makeTranslation(-x, -y, -z);
    });
    const carried = (name: string, part: number): Carried => {
      const mesh = new Mesh(rack.gun('pistol'), material);
      mesh.name = name;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.add(mesh);
      return { mesh, part, at: new Matrix4() };
    };
    this.right = carried('gun', SV.handR);
    this.left = carried('gunLeft', SV.handL);
    this.away = carried('gunAway', SV.torso);
    this.awayLeft = carried('gunAwayLeft', SV.thighL);
    this.pack = carried('flamePack', SV.torso);
    this.all = [this.right, this.left, this.away, this.awayLeft, this.pack];
    this.hose = new HoseView();
    // The body is placed by its bones, its things by their matrices: all of them in the world.
    this.add(body.mesh, this.hose.mesh);
    this.carry({ weapon: 'pistol', stowed: null, dual: false, drum: false });
  }

  /** The gun in his hands. */
  get gun(): Mesh {
    return this.right.mesh;
  }

  /** Puts these things in his hands and on him. */
  carry(l: Loadout): void {
    const key = `${l.weapon}|${l.stowed}|${l.dual}|${l.drum}`;
    if (key === this.key) return;
    this.key = key;
    const put = (c: Carried, look: GunLook | 'flamePack' | null, part = c.part, at?: Matrix4): void => {
      c.mesh.visible = look !== null;
      if (look === null) return;
      c.mesh.geometry = this.rack.gun(look);
      c.part = part;
      if (at) c.at.copy(at);
    };
    const inTorso = (m: Matrix4): Matrix4 => new Matrix4().multiplyMatrices(this.toPart[SV.torso]!, m);
    const stowed = l.stowed === l.weapon ? null : l.stowed;
    put(this.right, gunLook(l.weapon, l.drum), SV.handR, IN_RIGHT_HAND);
    put(this.left, l.dual && l.weapon === 'pistol' ? 'pistol' : null, SV.handL, IN_LEFT_HAND);
    if (stowed === null) put(this.away, null);
    else if (stowed === 'flamethrower') put(this.away, 'flamethrower', SV.torso, inTorso(STOWED_WAND));
    else if (isLongGun(stowed)) put(this.away, gunLook(stowed, l.drum), SV.torso, inTorso(slungMatrix(stowed, this.rack.leftDepth(stowed))));
    else put(this.away, 'pistol', SV.thighR, new Matrix4().multiplyMatrices(this.toPart[SV.thighR]!, HOLSTERED.R));
    put(
      this.awayLeft,
      l.dual && stowed === 'pistol' ? 'pistol' : null,
      SV.thighL,
      new Matrix4().multiplyMatrices(this.toPart[SV.thighL]!, HOLSTERED.L),
    );
    const flame = l.weapon === 'flamethrower' || stowed === 'flamethrower';
    put(this.pack, flame ? 'flamePack' : null, SV.torso, inTorso(FLAME_PACK_IN_TORSO));
    this.hose.join(flame ? hoseEnds(this.rig, l.weapon === 'flamethrower') : null);
  }

  /** Draws him in `pose` with his feet at `root`. */
  draw(root: Matrix4, pose: Pose): void {
    this.body.begin();
    this.body.add(root, pose, _look);
    this.body.end();
    const parts = this.body.parts;
    for (const c of this.all) {
      if (!c.mesh.visible) continue;
      c.mesh.matrix.multiplyMatrices(parts[c.part]!, c.at);
      c.mesh.matrixWorldNeedsUpdate = true;
    }
    this.hose.follow(parts);
  }

  /** Where a point of the gun in his hands is (gun space to the world). */
  gunPoint(p: readonly [number, number, number], out: Vector3): Vector3 {
    return out.set(...p).applyMatrix4(this.right.mesh.matrix);
  }

  /** The muzzle of the gun `weapon` in his hands, in the world. */
  muzzle(weapon: WeaponId, out: Vector3): Vector3 {
    return this.gunPoint(GUN_MODELS[weapon].muzzle, out);
  }

  /** Draws everything he carries with this material from now on. */
  setGunMaterial(material: Material): void {
    (this.gun.material as Material).dispose();
    for (const c of this.all) c.mesh.material = material;
  }

  setShadows(cast: boolean): void {
    this.body.setShadows(cast);
    for (const c of this.all) c.mesh.castShadow = cast;
    this.hose.mesh.castShadow = cast;
  }
}
