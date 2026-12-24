/** The emblem of each challenge. */
import type { ChallengeId } from '../config/balance';
import { icon, type IconName } from './icons';

const EMBLEMS: Readonly<Record<ChallengeId, IconName>> = {
  oldFaithful: 'pistol',
  gunRace: 'reroll',
  marathon: 'move',
  powderKeg: 'explosiveBullets',
  bloodDebt: 'hp',
  giantsNight: 'rocket',
  glassCannon: 'damage',
};

export function challengeEmblem(id: ChallengeId): Element {
  return icon(EMBLEMS[id]);
}
