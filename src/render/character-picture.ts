/**
 * A character's picture for the character screen: their rig, standing with the
 * gun held low, drawn once with the same small renderer as the gun pictures.
 */
import { Matrix4, Vector3, type BufferGeometry } from 'three';
import { merge } from './art/geo';
import { poseSurvivor } from './rig/poses';
import { composeRig, createPose, type RigDef } from './rig/rig';
import { renderModelThumbnail } from './thumbnail';

/** Width over height of the picture: a standing figure. */
export const PORTRAIT_ASPECT = 0.48;
/** From the front, a little to the side the gun is on and a little above. */
const FRONT = new Vector3(-0.42, 0.16, 0.9).normalize();

/** The rig standing at ease, as one geometry in model space. */
export function standingFigure(rig: RigDef): BufferGeometry {
  const pose = createPose(rig);
  poseSurvivor(pose, 0, { phase: 0, moveSpeed: 0, moveAngleRel: 0, aimAngleRel: 0, aim: 0, recoil: 0, weapon: 'pistol' });
  const mats = rig.parts.map(() => new Matrix4());
  composeRig(rig, new Matrix4(), pose, mats);
  const placed = rig.parts.map((p, i) => p.geometry.clone().applyMatrix4(mats[i]!));
  const figure = merge(placed);
  for (const g of placed) g.dispose();
  return figure;
}

/** The picture as a data URL, `height` pixels tall; '' where WebGL is unavailable. */
export function characterPicture(rig: RigDef, height: number): string {
  const figure = standingFigure(rig);
  try {
    return renderModelThumbnail(figure, height, { dir: FRONT, aspect: PORTRAIT_ASPECT, fill: 2.6 });
  } finally {
    figure.dispose();
  }
}
