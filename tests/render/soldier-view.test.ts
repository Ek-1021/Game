/**
 * What the soldier carries, as SoldierView shows it: the gun in his hands,
 * the one put away in the holster or across his back, the second pistol, the
 * flamethrower's pack and hose. Changing guns swaps meshes and builds nothing.
 */
import { Box3, type BufferGeometry, Color, Matrix4, type Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GUN_MODELS, isLongGun } from '../../src/render/art/models/guns';
import { HOLSTER, HOLSTERED, slungMatrix } from '../../src/render/art/models/carry';
import { poseSurvivor } from '../../src/render/rig/poses';
import { createPose } from '../../src/render/rig/rig';
import { SV } from '../../src/render/rig/skeletons';
import { createActor } from '../../src/render/skin/actors';
import { type Loadout, SoldierView } from '../../src/render/soldier-view';
import type { WeaponId } from '../../src/config/balance';
import { castFromDisk, gunModel, ownerParts, posedVertices, skinModel } from './support/cast';

const cast = castFromDisk();
const make = () => new SoldierView(createActor('soldier', cast.soldier, 1, { flash: new Color(), quality: 'high' }), cast.guns, new MeshBasicMaterial());
const NOTHING: Loadout = { weapon: 'pistol', stowed: null, dual: false, drum: false };
const LONG = (Object.keys(GUN_MODELS) as WeaponId[]).filter(isLongGun);

function shown(v: SoldierView): Record<string, BufferGeometry> {
  const out: Record<string, BufferGeometry> = {};
  for (const c of v.children as Mesh[]) if (c.visible && c.name.startsWith('gun')) out[c.name] = c.geometry;
  return out;
}
const packOf = (v: SoldierView) => v.children.find((c) => c.name === 'flamePack')!;

/** He stands at rest, his arms hanging, at the origin. */
function atRest(v: SoldierView): void {
  v.draw(new Matrix4(), createPose(v.rig));
}
function boundsOf(v: SoldierView, name: string): Box3 {
  const m = v.children.find((c) => c.name === name) as Mesh;
  return new Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as never).applyMatrix4(m.matrix);
}

describe('SoldierView', () => {
  it('starts with the pistol in his right hand and nothing else on him', () => {
    expect(shown(make())).toEqual({ gun: gunModel('pistol') });
  });

  it('swaps the gun in his hands and the one put away, with the loaded models themselves', () => {
    const v = make();
    v.carry({ ...NOTHING, weapon: 'rifle', stowed: 'pistol' });
    expect(shown(v)).toEqual({ gun: gunModel('rifle'), gunAway: gunModel('pistol') });
    v.carry({ ...NOTHING, weapon: 'pistol', stowed: 'rifle' });
    expect(shown(v)).toEqual({ gun: gunModel('pistol'), gunAway: gunModel('rifle') });
    v.carry({ ...NOTHING, weapon: 'pistol', stowed: 'rifle', drum: true });
    expect(shown(v)).toEqual({ gun: gunModel('pistol'), gunAway: gunModel('rifleDrum') });
    v.carry({ ...NOTHING, weapon: 'rifle', stowed: 'pistol', drum: true });
    expect(shown(v).gun).toBe(gunModel('rifleDrum'));
    v.carry(NOTHING);
    expect(shown(v)).toEqual({ gun: gunModel('pistol') });
  });

  it('never puts away the gun in his hands', () => {
    const v = make();
    v.carry({ ...NOTHING, stowed: 'pistol' });
    expect(shown(v)).toEqual({ gun: gunModel('pistol') });
  });

  it('gives the dual pistols a second one: in the left hand, or on the left thigh under a long gun', () => {
    const v = make();
    v.carry({ ...NOTHING, dual: true });
    expect(Object.keys(shown(v)).sort()).toEqual(['gun', 'gunLeft']);
    v.carry({ ...NOTHING, weapon: 'rifle', stowed: 'pistol', dual: true });
    expect(Object.keys(shown(v)).sort()).toEqual(['gun', 'gunAway', 'gunAwayLeft']);
    atRest(v);
    const [r, l] = [boundsOf(v, 'gunAway'), boundsOf(v, 'gunAwayLeft')];
    expect(l.min.x).toBeCloseTo(-r.max.x, 1);
    expect(l.min.y).toBeCloseTo(r.min.y, 2);
  });

  it('wears the flamethrower\u2019s pack and hose whether the wand is in his hands or put away', () => {
    const v = make();
    expect(packOf(v).visible).toBe(false);
    expect(v.hose.mesh.visible).toBe(false);
    for (const l of [{ weapon: 'flamethrower', stowed: 'pistol' }, { weapon: 'pistol', stowed: 'flamethrower' }] as const) {
      v.carry({ ...NOTHING, ...l });
      atRest(v);
      expect(packOf(v).visible).toBe(true);
      expect(v.hose.mesh.visible).toBe(true);
    }
    v.carry(NOTHING);
    atRest(v);
    expect(packOf(v).visible).toBe(false);
    expect(v.hose.mesh.visible).toBe(false);
  });

  it('says where the muzzle is in the world, wherever he stands', () => {
    const v = make();
    const pose = createPose(v.rig);
    poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 1, recoil: 0, weapon: 'pistol' });
    v.draw(new Matrix4(), pose);
    const here = v.muzzle('pistol', new Vector3());
    v.draw(new Matrix4().makeTranslation(5, 0, -3), pose);
    expect(v.muzzle('pistol', new Vector3()).sub(here).distanceTo(new Vector3(5, 0, -3))).toBeLessThan(1e-5);
  });
});

describe('a gun put away', () => {
  /** His body at rest without his arms, which are not where a slung gun hangs. */
  const m = skinModel('soldier');
  const own = ownerParts(m);
  const trunk = posedVertices(m, createPose(m.rig)).filter((_, i) => own[i] === SV.torso || own[i] === SV.pelvis);

  it('the pistol hangs muzzle down in the holster on his thigh, its grip out of the mouth', () => {
    const muzzle = new Vector3(...GUN_MODELS.pistol.muzzle).applyMatrix4(HOLSTERED.R);
    expect(muzzle.y).toBeLessThan(HOLSTER.mouth[1] - 0.12);
    const legs = posedVertices(m, createPose(m.rig)).filter((_, i) => own[i] === SV.thighR);
    expect(Math.min(...legs.map((v) => v.distanceTo(muzzle)))).toBeLessThan(0.06);
  });

  it('a long gun lies across his back: muzzle over the left shoulder, butt at the right hip, behind the pack, not in it', () => {
    const back = Math.min(...trunk.map((v) => v.z));
    for (const gun of LONG.filter((g) => g !== 'flamethrower')) {
      const at = slungMatrix(gun, cast.guns.leftDepth(gun));
      const muzzle = new Vector3(...GUN_MODELS[gun].muzzle).applyMatrix4(at);
      const butt = new Vector3(...GUN_MODELS[gun].butt!).applyMatrix4(at);
      expect(muzzle.x, gun).toBeGreaterThan(0.12);
      expect(muzzle.y, gun).toBeGreaterThan(1.4);
      expect(butt.x, gun).toBeLessThan(-0.12);
      expect(butt.y, gun).toBeLessThan(1.05);
      const box = new Box3().setFromBufferAttribute(gunModel(gun).getAttribute('position') as never).applyMatrix4(at);
      expect(box.max.z, `${gun}: outside the pack`).toBeLessThan(back + 0.06);
      expect(box.max.z, `${gun}: on it`).toBeGreaterThan(back - 0.1);
    }
  });
});
