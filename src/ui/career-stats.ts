/** The statistics of a save's runs together, as the career screen lists them. */
import { ENEMY_KINDS } from '../config/balance';
import { formatTime, type Strings } from '../config/strings';
import { favouriteGun, totalKills, type Totals } from '../save/stats';
import { h } from './dom';

export function careerStats(t: Strings, totals: Totals): HTMLElement[] {
  const K = t.career;
  const S = t.stats;
  const { sums, best } = totals;
  if (sums.runs === 0 && sums.playSec === 0) return [h('p', { class: 'hint' }, K.none)];
  const count = (v: number): string => S.num(Math.floor(v), 0);
  const gun = favouriteGun(totals);
  const section = (title: string, rows: readonly (readonly [string, string, string])[]): HTMLElement =>
    h('section', { class: 'stats-section' }, [
      h('h3', { class: 'stats-heading' }, title),
      h(
        'dl',
        { class: 'run-tally' },
        rows.map(([key, label, value]) => h('div', { 'data-total': key }, [h('dt', {}, label), h('dd', {}, value)])),
      ),
    ]);
  return [
    h('p', { class: 'hint' }, K.hint),
    h('dl', { class: 'career-playtime' }, [
      h('div', { 'data-total': 'playtime' }, [h('dt', {}, K.playtime), h('dd', {}, K.time(sums.playSec))]),
    ]),
    h('dl', { class: 'run-tally career-runs' }, [
      ...(
        [
          ['runs', K.runs, sums.runs],
          ['wins', K.wins, sums.wins],
          ['deaths', K.deaths, sums.deaths],
        ] as const
      ).map(([key, label, v]) => h('div', { 'data-total': key }, [h('dt', {}, label), h('dd', {}, count(v))])),
    ]),
    section(K.best, [
      ['bestTime', K.bestTime, formatTime(best.time)],
      ['bestKills', K.bestKills, count(best.kills)],
      ['bestLevel', K.bestLevel, count(best.level)],
    ]),
    section(K.fight, [
      ...(gun ? [['gun', K.favourite, t.upgrades[gun].name] as const] : []),
      ['damageDealt', S.damageDealt, count(sums.damageDealt)],
      ['damageTaken', S.damageTaken, count(sums.damageTaken)],
      ['shots', S.shotsFired, count(sums.shots)],
      ['accuracy', S.accuracy, S.percent(sums.shots > 0 ? sums.hits / sums.shots : 0)],
      ['crits', S.crits, count(sums.crits)],
      ['dodges', S.dodges, count(sums.dodges)],
    ]),
    section(K.zombies, [
      ['kills', S.kills, count(totalKills(totals))],
      ...ENEMY_KINDS.map((kind) => [`kills:${kind}`, t.cheats.zombieNames[kind], count(totals.kills[kind])] as const),
    ]),
    section(K.rest, [
      ['walked', K.walked, K.km(sums.walked)],
      ['crates', S.cratesOpened, count(sums.crates)],
      ['xp', S.xpCollected, count(sums.xp)],
    ]),
  ];
}
