/**
 * Every achievement: what it asks for, how hard it is and where it stands in
 * the list. Names and descriptions live in the string tables (`achievements`),
 * the pictures in src/ui/badges.ts, the counting in ./tracker.ts.
 *
 * An id is forever: it is what the players' saves and the world counter
 * (server/achievements/) remember. Add new ones, never rename or reuse one.
 */
import {
  ATTACHMENT_IDS,
  CHALLENGE_IDS,
  LOOT_KINDS,
  RUN,
  WEAPON_IDS,
  type ChallengeId,
  type DifficultyId,
  type EnemyKind,
} from '../config/balance';

/** The list's groups, in the order they are shown. */
export const ACHIEVEMENT_GROUPS = ['watch', 'horde', 'build', 'supplies', 'feats', 'challenges', 'secrets'] as const;
export type AchievementGroup = (typeof ACHIEVEMENT_GROUPS)[number];

/** How hard one is to get: the badge's metal. Iron comes in the first runs, gold asks for a very good one. */
export type AchievementTier = 'iron' | 'bronze' | 'silver' | 'gold';

/** What the achievements ask for. The texts take these numbers from here. */
export const GOALS = {
  halfTimeSec: 300,
  extraTimeSec: RUN.bossTimeSec,
  /** Metres on foot, all runs together: a marathon. A full run covers about 3 km. */
  walkedM: 42_000,
  /** All runs together. A full run on Normal leaves about 600 dead. */
  kills: 10_000,
  levels: [10, 20],
  /** Different upgrades held in one run, guns included. */
  kinds: 10,
  /** All runs together; about six crates drop in ten minutes. */
  crates: 50,
  /** Zombies standing when the freeze is taken. */
  frozen: 50,
  /** XP orbs one magnet pulls in. */
  pulled: 100,
  /** The most health a win may cost: half of what a run starts with. */
  untouchedHp: 50,
  rush: { kills: 25, sec: 3 },
  rocketKills: 12,
  roundKills: 5,
  fireKills: 100,
  dodges: 10,
  /** The share of the Giant's health left when the run is lost. */
  soCloseShare: 0.1,
  /** Longer than a new run on Normal can be stood through; on Easy, or with a good gun, just possible. */
  statueSec: 40,
} as const;

/** What the player gathers over many runs (AchievementData.lifetime). */
export type LifetimeCounter = 'kills' | 'crates' | 'walked' | 'loot' | 'attachments' | 'guns' | 'challenges';

interface Def {
  id: string;
  group: AchievementGroup;
  tier: AchievementTier;
  /** Its name and description stay secret until it is earned. */
  hidden?: boolean;
  /** Counted over many runs: the row shows how far it is. */
  counts?: { counter: LifetimeCounter | 'achievements'; goal: number };
  /** The numbers its description names, in order. */
  values?: readonly number[];
  /** The challenge to win, the difficulty to win on or the kind to kill: its description names it. */
  challenge?: ChallengeId;
  difficulty?: DifficultyId;
  kind?: EnemyKind;
}

const DEFS = [
  // The watch: runs, minutes and difficulties.
  { id: 'reportIn', group: 'watch', tier: 'iron' },
  { id: 'halfTime', group: 'watch', tier: 'iron', values: [GOALS.halfTimeSec / 60] },
  { id: 'extraTime', group: 'watch', tier: 'bronze', values: [GOALS.extraTimeSec / 60] },
  { id: 'winEasy', group: 'watch', tier: 'bronze', difficulty: 'easy' },
  { id: 'winNormal', group: 'watch', tier: 'silver', difficulty: 'normal' },
  { id: 'winHard', group: 'watch', tier: 'gold', difficulty: 'hard' },
  { id: 'winNightmare', group: 'watch', tier: 'gold', difficulty: 'nightmare' },
  { id: 'winDay', group: 'watch', tier: 'bronze' },
  { id: 'winNight', group: 'watch', tier: 'silver' },
  { id: 'longWalk', group: 'watch', tier: 'silver', counts: { counter: 'walked', goal: GOALS.walkedM }, values: [GOALS.walkedM / 1000] },

  // The horde: the first of each kind (a run's first zombie is a Walker), and all of them together.
  { id: 'firstKill', group: 'horde', tier: 'iron' },
  { id: 'killSpitter', group: 'horde', tier: 'iron', kind: 'spitter' },
  { id: 'killRunner', group: 'horde', tier: 'iron', kind: 'runner' },
  { id: 'killExploder', group: 'horde', tier: 'iron', kind: 'exploder' },
  { id: 'killTank', group: 'horde', tier: 'bronze', kind: 'tank' },
  { id: 'killGiant', group: 'horde', tier: 'silver', kind: 'boss' },
  { id: 'kills', group: 'horde', tier: 'gold', counts: { counter: 'kills', goal: GOALS.kills }, values: [GOALS.kills] },

  // The build: levels, guns and attachments.
  { id: 'level10', group: 'build', tier: 'iron', values: [GOALS.levels[0]] },
  { id: 'level20', group: 'build', tier: 'silver', values: [GOALS.levels[1]] },
  { id: 'maxGun', group: 'build', tier: 'gold' },
  { id: 'tenKinds', group: 'build', tier: 'silver', values: [GOALS.kinds] },
  { id: 'allGuns', group: 'build', tier: 'silver', counts: { counter: 'guns', goal: WEAPON_IDS.length }, values: [WEAPON_IDS.length] },
  {
    id: 'allAttachments',
    group: 'build',
    tier: 'gold',
    counts: { counter: 'attachments', goal: ATTACHMENT_IDS.length },
    values: [ATTACHMENT_IDS.length],
  },

  // Supplies: the crates and what they hold.
  { id: 'crate', group: 'supplies', tier: 'iron' },
  { id: 'crateGun', group: 'supplies', tier: 'bronze' },
  { id: 'freeze', group: 'supplies', tier: 'bronze', values: [GOALS.frozen] },
  { id: 'magnet', group: 'supplies', tier: 'silver', values: [GOALS.pulled] },
  { id: 'allLoot', group: 'supplies', tier: 'silver', counts: { counter: 'loot', goal: LOOT_KINDS.length }, values: [LOOT_KINDS.length] },
  { id: 'crates', group: 'supplies', tier: 'silver', counts: { counter: 'crates', goal: GOALS.crates }, values: [GOALS.crates] },

  // Feats: one moment, or one whole run, played well.
  { id: 'rush', group: 'feats', tier: 'bronze', values: [GOALS.rush.kills, GOALS.rush.sec] },
  { id: 'rocket', group: 'feats', tier: 'bronze', values: [GOALS.rocketKills] },
  { id: 'round', group: 'feats', tier: 'silver', values: [GOALS.roundKills] },
  { id: 'fire', group: 'feats', tier: 'bronze', values: [GOALS.fireKills] },
  { id: 'dodge', group: 'feats', tier: 'bronze', values: [GOALS.dodges] },
  { id: 'manual', group: 'feats', tier: 'silver' },
  { id: 'noHelp', group: 'feats', tier: 'silver' },
  { id: 'untouched', group: 'feats', tier: 'gold', values: [GOALS.untouchedHp] },

  // The challenges, each won once.
  { id: 'oldFaithful', group: 'challenges', tier: 'silver', challenge: 'oldFaithful' },
  { id: 'gunRace', group: 'challenges', tier: 'silver', challenge: 'gunRace' },
  { id: 'marathon', group: 'challenges', tier: 'silver', challenge: 'marathon' },
  { id: 'powderKeg', group: 'challenges', tier: 'silver', challenge: 'powderKeg' },
  { id: 'bloodDebt', group: 'challenges', tier: 'gold', challenge: 'bloodDebt' },
  { id: 'giantsNight', group: 'challenges', tier: 'gold', challenge: 'giantsNight' },
  { id: 'glassCannon', group: 'challenges', tier: 'gold', challenge: 'glassCannon' },
  {
    id: 'allChallenges',
    group: 'challenges',
    tier: 'gold',
    counts: { counter: 'challenges', goal: CHALLENGE_IDS.length },
    values: [CHALLENGE_IDS.length],
  },

  // Secrets: nothing is said about these until they are earned.
  { id: 'groupHug', group: 'secrets', tier: 'iron', hidden: true },
  { id: 'declineGun', group: 'secrets', tier: 'iron', hidden: true },
  { id: 'statue', group: 'secrets', tier: 'bronze', hidden: true, values: [GOALS.statueSec] },
  { id: 'soClose', group: 'secrets', tier: 'bronze', hidden: true, values: [GOALS.soCloseShare] },

  // Every other one.
  { id: 'all', group: 'watch', tier: 'gold' },
] as const satisfies readonly Def[];

export type AchievementId = (typeof DEFS)[number]['id'];
export interface AchievementDef extends Def {
  id: AchievementId;
}

/** Everything before the last one, which asks for all of them. */
const OTHERS = DEFS.length - 1;

export const ACHIEVEMENTS: readonly AchievementDef[] = DEFS.map((d: AchievementDef) =>
  d.id === 'all' ? { ...d, counts: { counter: 'achievements', goal: OTHERS } } : d,
);
export const ACHIEVEMENT_IDS: readonly AchievementId[] = DEFS.map((d) => d.id);

const BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a])) as Record<AchievementId, AchievementDef>;

export function achievement(id: AchievementId): AchievementDef {
  return BY_ID[id];
}

export function isAchievementId(v: unknown): v is AchievementId {
  return typeof v === 'string' && Object.hasOwn(BY_ID, v);
}
