/** An achievement's description, for its screen and the wiki. */
import { achievement, type AchievementId } from '../achievements/definitions';
import type { Strings } from '../config/strings';

/** What an achievement asks for, in the language in use. */
export function achievementHow(t: Strings, id: AchievementId): string {
  const { challenge, difficulty, kind, values = [] } = achievement(id);
  const A = t.achievements;
  if (challenge) return A.winChallenge(t.challenges.names[challenge]);
  const how = A.how[id as keyof typeof A.how] as string | ((...v: (number | string)[]) => string);
  if (typeof how === 'string') return how;
  if (difficulty) return how(t.maps.difficulties[difficulty]);
  return kind ? how(t.cheats.zombieNames[kind]) : how(...values);
}
