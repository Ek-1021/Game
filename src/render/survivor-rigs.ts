/**
 * The survivor's rigs, one for each look the game can show (a gun in the
 * hands, a gun put away, the dual pistols, the M4A1's drum), built when they
 * are first needed and kept.
 *
 * Until beta 1.1 every look was built up front. With the four guns of beta
 * 1.2 that came to about a hundred looks and four seconds of building as the
 * game opened, before the menu could show (more on a phone). Now only the
 * pistol's rig is built at the start. The rest is built while the game is
 * paused, never in the middle of a fight:
 * - on the level-up screen, for every card dealt (`prepareChoices`): the
 *   looks that card would bring are ready before it is picked;
 * - when what the soldier carries changes another way (the Guns and Attachments
 *   cheats, used from the pause menu), for both ways round of the two guns
 *   carried (`prepare`), so a switch of guns mid-fight never builds anything.
 * The parts each look shares are built once: the M4A1's rig, every other gun
 * in hand on it, the dual pistols' hands.
 */
import type { WeaponId } from '../config/balance';
import type { AttachmentId } from '../config/balance';
import { applyChoice, type UpgradeChoice } from '../sim/upgrades';
import { attachmentActive, ownedGuns, type UpgradeLevels } from '../sim/stats';
import { isLongGun } from './art/models/guns';
import { buildSurvivorRig, stowGun, withDualPistols, withGunInHand } from './art/models/survivor';
import type { RigDef } from './rig/rig';

/** A gun as the survivor rig shows it: the M4A1 with its drum is a look of its own (Z4). */
export type GunLook = 'pistol' | 'rifle' | 'rifleDrum' | 'shotgun' | 'sniper' | 'minigun' | 'rocket' | 'flamethrower';

function gunLook(gun: WeaponId, drum: boolean): GunLook {
  return gun === 'rifle' && drum ? 'rifleDrum' : gun;
}

/**
 * Which survivor rig is drawn: the gun in the hands, the gun put away (null
 * for none), whether the dual pistols are taken (X7) and whether the M4A1
 * has its drum (Z4), as one key: "hands|stowed|dual".
 */
export function survivorLook(weapon: WeaponId, stowed: WeaponId | null, dualPistols: boolean, drum = false): string {
  return `${gunLook(weapon, drum)}|${stowed ? gunLook(stowed, drum) : 'none'}|${dualPistols ? 'dual' : 'single'}`;
}

/** What the soldier carries, as far as his rig shows it. */
export interface Carried {
  levels: UpgradeLevels;
  attachments: Readonly<Record<AttachmentId, boolean>>;
}

export class SurvivorRigs {
  private rifle: RigDef | null = null;
  private readonly hands = new Map<GunLook, RigDef>();
  private readonly bases = new Map<string, RigDef>();
  private readonly looks = new Map<string, RigDef>();

  constructor(pistol: RigDef) {
    this.hands.set('pistol', pistol);
  }

  /** How many looks are built so far (for tests). */
  get built(): number {
    return this.looks.size;
  }

  /** Whether this look is built already (for tests). */
  has(weapon: WeaponId, stowed: WeaponId | null, dual: boolean, drum = false): boolean {
    return this.looks.has(survivorLook(weapon, stowed, dual, drum));
  }

  /** The rig for this look, built now if it is not yet. */
  get(weapon: WeaponId, stowed: WeaponId | null, dual: boolean, drum = false): RigDef {
    const key = survivorLook(weapon, stowed, dual, drum);
    const kept = this.looks.get(key);
    if (kept) return kept;
    const base = this.base(weapon, dual, drum);
    // The drum belongs to the M4A1 wherever it is: in the hands or on the back.
    const rig = stowed ? stowGun(base, weapon, stowed, dual, { drum }) : base;
    this.looks.set(key, rig);
    return rig;
  }

  /** The looks of what the soldier carries: each of his guns in the hands, the other one put away. */
  prepare(carried: Carried): void {
    const guns = ownedGuns(carried.levels);
    const dual = carried.attachments.dualPistols;
    const drum = attachmentActive('militaryDrum', carried.levels, carried.attachments);
    for (const held of guns) this.get(held, guns.find((g) => g !== held) ?? null, dual, drum);
  }

  /** The looks each card dealt would bring, ready before one is picked. */
  prepareChoices(carried: Carried, choices: readonly UpgradeChoice[]): void {
    for (const c of choices) {
      if (c.kind === 'weapon' || c.kind === 'upgrade') {
        this.prepare({ levels: applyChoice(carried.levels, c), attachments: carried.attachments });
      } else if (c.kind === 'attachment') {
        this.prepare({ levels: carried.levels, attachments: { ...carried.attachments, [c.id]: true } });
      }
    }
  }

  /** The gun in the hands, with the dual pistols' left hand when they are taken. */
  private base(weapon: WeaponId, dual: boolean, drum: boolean): RigDef {
    const look = gunLook(weapon, drum);
    const key = `${look}|${dual ? 'dual' : 'single'}`;
    const kept = this.bases.get(key);
    if (kept) return kept;
    const hands = this.inHands(weapon, look);
    const rig = dual ? withDualPistols(hands, weapon) : hands;
    this.bases.set(key, rig);
    return rig;
  }

  /** The gun in the hands: the pistol's rig, the M4A1's, or the M4A1's with another long gun in its hands. */
  private inHands(weapon: WeaponId, look: GunLook): RigDef {
    const kept = this.hands.get(look);
    if (kept) return kept;
    if (!isLongGun(weapon)) throw new Error(`no rig for ${weapon}`);
    this.rifle ??= buildSurvivorRig('rifle');
    const rig = look === 'rifle' ? this.rifle : withGunInHand(this.rifle, weapon, { drum: look === 'rifleDrum' });
    this.hands.set(look, rig);
    return rig;
  }
}
