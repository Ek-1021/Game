/**
 * The achievements' badges, drawn by Eren: one picture for each, and for the
 * ones not earned yet the same outline as a dull plate with a lock (a question
 * mark for the secret ones), which gives nothing of the picture away. The
 * files are cut from one sheet by scripts/badges/cut_badges.py.
 */
import type { ChallengeId } from '../config/balance';
import type { AchievementId } from '../achievements/definitions';
import { h } from './dom';

/** Every file by its name: `<id>` and `<id>-locked`. */
const FILES = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../assets/badges/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })).map(([path, url]) => [
    path.slice(path.lastIndexOf('/') + 1, -'.webp'.length),
    url,
  ]),
);

function image(name: string, cls = ''): HTMLImageElement {
  return h('img', {
    class: `badge${cls}`,
    src: FILES[name]!,
    alt: '',
    width: '192',
    height: '192',
    draggable: 'false',
    decoding: 'async',
  }) as HTMLImageElement;
}

/** An achievement's badge, in full. It says nothing by itself: the name stands beside it. */
export function badge(id: AchievementId): HTMLImageElement {
  return image(id);
}

/** What stands in for a badge not earned yet. */
export function lockedBadge(id: AchievementId): HTMLImageElement {
  return image(`${id}-locked`, ' badge-locked');
}

/** A challenge's emblem, always in full: the badge its win earns. For any screen, at any size (CSS). */
export function challengeEmblem(id: ChallengeId): HTMLImageElement {
  return badge(id);
}
