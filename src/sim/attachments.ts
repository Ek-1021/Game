/**
 * Attachments in use (X7). Shared by the simulation, the HUD and the view so
 * all three agree on when the second pistol is out.
 */
import type { AttachmentId, WeaponId } from '../config/balance';

export interface AttachmentHolder {
  weapon: WeaponId;
  attachments: Readonly<Record<AttachmentId, boolean>>;
}

/** The dual pistols are out: the attachment is taken and the pistol is in the hands. */
export function dualPistolsInHands(p: AttachmentHolder): boolean {
  return p.weapon === 'pistol' && p.attachments.dualPistols;
}
