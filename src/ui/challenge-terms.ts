/** What a challenge comes with: who is played, where, with which gun and how hard, and when its last Giant comes. */
import {
  CHALLENGES,
  CHARACTERS,
  DEFAULT_CHARACTER,
  MAP_IDS,
  type ChallengeId,
  type CharacterId,
  type DifficultyId,
  type MapId,
  type TimeOfDay,
  type WeaponId,
} from '../config/balance';

export interface ChallengeTerms {
  character: CharacterId;
  map: MapId;
  gun: WeaponId;
  difficulty: DifficultyId;
  timeOfDay: TimeOfDay;
  /** Seconds into the run. */
  giantAt: number;
}

export function challengeTerms(id: ChallengeId): ChallengeTerms {
  const r = CHALLENGES[id];
  const character = r.character ?? DEFAULT_CHARACTER;
  return {
    character,
    map: r.map ?? MAP_IDS[0]!,
    gun: r.startingGun ?? CHARACTERS[character].startingGun,
    difficulty: r.difficulty ?? 'normal',
    timeOfDay: r.timeOfDay ?? 'day',
    giantAt: r.giants.at(-1)!.atSec,
  };
}
