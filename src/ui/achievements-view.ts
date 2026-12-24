/**
 * Everything the interface shows of the achievements: the screen that lists
 * them, the notice while playing, what a run earned on its result screen, and
 * the quiet line that says why a run earns nothing. What they are and how they
 * are earned is src/achievements/; the pictures are ./badges.ts.
 */
import { ACHIEVEMENT_GROUPS, ACHIEVEMENTS, achievement, type AchievementDef, type AchievementId } from '../achievements/definitions';
import { progressOf } from '../achievements/store';
import type { AchievementSource } from '../app/achievement-system';
import type { Strings } from '../config/strings';
import { badge, lockedBadge } from './badges';
import { clear, h } from './dom';
import './achievements.css';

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

/** A thin bar, filled to `share` (0..1). */
function bar(share: number, cls = ''): HTMLElement {
  const fill = h('span', { class: 'ach-bar-fill' });
  fill.style.transform = `scaleX(${Math.max(0, Math.min(1, share)).toFixed(4)})`;
  return h('span', { class: `ach-bar${cls}`, 'aria-hidden': 'true' }, fill);
}

function row(t: Strings, def: AchievementDef, source: AchievementSource): HTMLElement {
  const A = t.achievements;
  const data = source.store.get();
  const at = data.unlocked[def.id];
  const earned = at !== undefined;
  const secret = def.hidden === true && !earned;
  const progress = earned ? null : progressOf(def.id, data);
  const facts: HTMLElement[] = [];
  if (earned) facts.push(h('span', { class: 'ach-date' }, A.earnedOn(at)));
  if (progress) {
    // Metres are gathered, kilometres are read.
    const km = def.counts?.counter === 'walked';
    const { have, goal } = progress;
    facts.push(h('span', { class: 'ach-progress' }, km ? A.progressKm(have / 1000, goal / 1000) : A.progress(have, goal)));
  }
  facts.push(h('span', { class: 'ach-share', 'data-share': def.id }));
  return h('li', { class: `ach-row cut ${earned ? 'earned' : 'locked'}`, 'data-achievement': def.id }, [
    earned ? badge(def.id) : lockedBadge(def.id),
    h('div', { class: 'ach-text' }, [
      h('h4', { class: 'ach-name' }, secret ? A.secret : A.names[def.id]),
      ...(earned ? [] : [h('span', { class: 'sr-only' }, A.locked)]),
      h('p', { class: 'ach-how' }, secret ? A.secretHow : achievementHow(t, def.id)),
      ...(progress ? [bar(progress.have / progress.goal)] : []),
      h('p', { class: 'ach-facts' }, facts),
    ]),
  ]);
}

/** The screen's own content, between its title and its buttons. */
export function achievementsList(t: Strings, source: AchievementSource): HTMLElement[] {
  const A = t.achievements;
  const { unlocked } = source.store.get();
  const have = (list: readonly AchievementDef[]): number => list.filter((a) => unlocked[a.id] !== undefined).length;
  return [
    h('div', { class: 'ach-total' }, [
      h('p', { class: 'ach-total-text' }, A.total(have(ACHIEVEMENTS), ACHIEVEMENTS.length)),
      bar(have(ACHIEVEMENTS) / ACHIEVEMENTS.length, ' whole'),
      h('p', { class: 'hint', 'data-share-source': true }),
    ]),
    ...ACHIEVEMENT_GROUPS.map((group) => {
      const list = ACHIEVEMENTS.filter((a) => a.group === group);
      return h('section', { class: 'ach-group', 'data-group': group }, [
        h('h3', { class: 'stats-heading' }, [A.groups[group], h('span', { class: 'ach-count' }, A.progress(have(list), list.length))]),
        ...(group === 'challenges' ? [h('p', { class: 'hint' }, A.winsNote)] : []),
        h(
          'ul',
          { class: 'ach-list' },
          list.map((a) => row(t, a, source)),
        ),
      ]);
    }),
  ];
}

/**
 * Writes the world's shares into an open list, now and whenever newer ones
 * come. A share that is not known leaves its line empty and out of sight.
 */
export function writeShares(root: ParentNode, t: Strings, source: AchievementSource): void {
  const A = t.achievements;
  for (const el of root.querySelectorAll<HTMLElement>('[data-share]')) {
    const share = source.world?.share(el.dataset.share as AchievementId) ?? null;
    el.textContent = share === null ? '' : A.share(share);
    el.hidden = share === null;
  }
  const line = root.querySelector<HTMLElement>('[data-share-source]');
  if (!line) return;
  const from = source.world?.source ?? null;
  line.textContent = from ? A.shareSource(from.players, from.at) : '';
  line.hidden = from === null;
}

/** The question before everything is erased: what is lost, and that the world's shares stay. */
export function resetQuestion(t: Strings, source: AchievementSource): HTMLElement[] {
  const A = t.achievements;
  const earned = Object.keys(source.store.get().unlocked).length;
  return [
    h('h2', { class: 'heading' }, A.resetTitle),
    h('p', { class: 'ach-reset-text' }, A.resetQuestion(earned)),
    ...(source.world?.active ? [h('p', { class: 'ach-reset-text' }, A.resetWorld)] : []),
  ];
}

/** Why the run in play, or just over, earns nothing; nothing when it counts. */
export function voidNote(t: Strings, source: AchievementSource | undefined): HTMLElement[] {
  const why = source?.voided() ?? null;
  return why === null ? [] : [h('p', { class: 'hint ach-void' }, t.achievements.voided[why])];
}

/** What the run earned, on its result screen. */
export function earnedInRun(t: Strings, source: AchievementSource | undefined): HTMLElement[] {
  const A = t.achievements;
  const earned = source?.earned() ?? [];
  if (earned.length === 0) return [];
  return [
    h('section', { class: 'ach-run' }, [
      h('h3', { class: 'stats-heading' }, [A.thisRun, h('span', { class: 'ach-count' }, String(earned.length))]),
      h(
        'ul',
        { class: 'ach-run-list' },
        earned.map((id) => h('li', { 'data-achievement': id, title: achievementHow(t, id) }, [badge(id), h('span', {}, A.names[id])])),
      ),
    ]),
  ];
}

/** Seconds a notice stays; shorter while others wait behind it. */
const NOTICE_SEC = 3.6;
const NOTICE_BUSY_SEC = 2.2;
/** Seconds between two notices: the first one leaves before the next one comes. */
const NOTICE_GAP_SEC = 0.35;

/**
 * The notice while playing: the badge and its name under the clock, one at a
 * time. It takes no touches, and it waits while the run does (the cards, the
 * pause menu), so none goes by unseen.
 */
export class AchievementNotice {
  readonly el: HTMLElement;
  private readonly waiting: AchievementId[] = [];
  private left = 0;
  private gap = 0;

  constructor(
    parent: HTMLElement,
    private readonly text: () => Strings,
    private readonly onShow: () => void = () => {},
  ) {
    this.el = h('div', { class: 'ach-notice', role: 'status' });
    parent.append(this.el);
  }

  push(id: AchievementId): void {
    this.waiting.push(id);
  }

  /** One frame of `dt` seconds; `playing` while the run is on screen with nothing over it. */
  update(dt: number, playing: boolean): void {
    this.el.classList.toggle('held', !playing);
    if (!playing) return;
    if (this.left > 0) {
      this.left -= dt;
      if (this.left <= 0) {
        this.el.classList.remove('show');
        this.gap = NOTICE_GAP_SEC;
      }
      return;
    }
    this.gap -= dt;
    if (this.gap > 0) return;
    const id = this.waiting.shift();
    if (id === undefined) return;
    this.left = this.waiting.length > 0 ? NOTICE_BUSY_SEC : NOTICE_SEC;
    const A = this.text().achievements;
    clear(this.el);
    this.el.append(
      h('div', { class: 'ach-notice-card cut' }, [
        badge(id),
        h('div', { class: 'ach-text' }, [h('span', { class: 'ach-notice-label' }, A.earned), h('strong', { class: 'ach-name' }, A.names[id])]),
      ]),
    );
    this.el.classList.add('show');
    this.onShow();
  }

  /** The run is over: what was still waiting stands on its result screen. */
  clear(): void {
    this.waiting.length = 0;
    this.left = 0;
    this.gap = 0;
    this.el.classList.remove('show');
    clear(this.el);
  }
}
