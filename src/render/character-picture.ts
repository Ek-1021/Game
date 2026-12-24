/**
 * The pictures the interface shows of what the game draws: a character for
 * the character screen, standing with the gun held low, and each gun for its
 * card. Drawn once each, with the same small renderer.
 */
import { Box3, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { WeaponId } from '../config/balance';
import { PAL } from '../config/palette';
import { poseSurvivor } from './rig/poses';
import { createPose } from './rig/rig';
import { createActor } from './skin/actors';
import type { Cast } from './skin/cast';
import { nightReflections } from './skin/reflections';
import { createRigidMaterial } from './skin/skin-material';
import { SoldierView } from './soldier-view';
import { renderModelThumbnail } from './thumbnail';

/** Width over height of a character's picture: a standing figure. */
export const PORTRAIT_ASPECT = 0.48;
/** From the front, a little to the side the gun is on and a little above. */
const FRONT = new Vector3(-0.42, 0.16, 0.9).normalize();
/** Black guns on a dark card: they need this much light from the front. */
const GUN_FILL = 9;
/** … and their darks are lifted this much, and their metal dulled, to be told apart at a thumbnail's size. */
const GUN_LIFT = 9;
const GUN_METAL = 0.35;
/** The room he takes standing at ease (m). */
const FIGURE = new Box3(new Vector3(-0.34, 0, -0.2), new Vector3(0.34, 1.86, 0.2));

const gunMaterial = (cast: Cast, lift = 1): ReturnType<typeof createRigidMaterial> =>
  createRigidMaterial({ textures: cast.guns.textures, detail: 'full', reflections: nightReflections(), vision: false, lift });

/** The soldier with `gun` in his hands as a data URL, `height` pixels tall; '' where WebGL is unavailable. */
export function characterPicture(cast: Cast, gun: WeaponId, height: number): string {
  const flash = new Color(0);
  const body = createActor('portrait', cast.soldier, 1, { flash, quality: 'high', vision: false, reflections: nightReflections() });
  const soldier = new SoldierView(body, cast.guns, gunMaterial(cast));
  const pose = createPose(soldier.rig);
  poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 0, recoil: 0, weapon: gun });
  soldier.carry({ weapon: gun, stowed: null, dual: false, drum: false });
  soldier.draw(new Matrix4(), pose);
  return renderModelThumbnail(soldier, FIGURE, height, { dir: FRONT, aspect: PORTRAIT_ASPECT, fill: 2.6 });
}

/** A gun as a data URL, `size` pixels a side; the flamethrower with its pack behind it. */
export function gunPicture(cast: Cast, gun: WeaponId, size: number): string {
  const material = gunMaterial(cast, GUN_LIFT);
  if (material instanceof MeshStandardMaterial) material.metalness = GUN_METAL;
  const model = new Group();
  model.add(new Mesh(cast.guns.gun(gun), material));
  if (gun === 'flamethrower') {
    const pack = new Mesh(cast.guns.gun('flamePack'), material);
    // Beyond the wand, its tanks standing behind the middle of it.
    pack.position.set(0.28, -1.17, 0.68);
    model.add(pack);
  }
  model.updateMatrixWorld(true);
  const picture = renderModelThumbnail(model, new Box3().setFromObject(model), size, { fill: GUN_FILL, fillColor: PAL.labLight });
  material.dispose();
  return picture;
}
