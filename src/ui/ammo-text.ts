import type { Strings } from '../config/strings';

/**
 * A gun's load as the cards, the stats screen and the swap question write it:
 * the rocket launcher's in rockets (B3), every other magazine in rounds.
 */
export function magazineText(S: Strings['stats'], projectile: 'round' | 'rocket' | 'flame', rounds: number): string {
  return projectile === 'rocket' ? S.rockets(rounds) : S.values.magazine(rounds);
}
