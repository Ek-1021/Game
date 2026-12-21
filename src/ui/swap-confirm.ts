/**
 * The swap question (beta 1.0, Z3): asked before a new gun throws away the gun
 * in its slot, on the level-up cards and in the Guns cheat. Eren: "bir onay
 * tablosu çıksın. Onaylıyor musunuz gibisinden. Evet ya da hayır gibi" and
 * "neyin atılacağını ve bu iki silah arasında küçük bir kıyas açıklaması da
 * olsun": the gun to throw away, the gun to take, a short comparison of the
 * two, what is kept, and Yes or No.
 */
import type { WeaponId } from '../config/balance';
import type { Strings } from '../config/strings';
import type { PlayerStats } from '../sim/stats';
import { h } from './dom';

/**
 * What the swap question compares (Z3): the gun to throw away and the gun to
 * take, each with its values as they would be in the hands now.
 */
export interface SwapStats {
  drop: PlayerStats;
  take: PlayerStats;
}

/** One row of the swap question's comparison. */
export interface SwapRow {
  key: 'damagePerShot' | 'pellets' | 'fireRate' | 'magazine' | 'range' | 'turnSpeed' | 'moveSpeed';
  label: string;
  drop: string;
  take: string;
  /** Which way the value goes from the dropped gun to the new one, for the arrow (higher is better for each row). */
  trend: 'up' | 'down' | 'same';
}

/** The swap question's comparison rows, in the language `t`. */
export function swapRows(s: SwapStats, t: Strings): SwapRow[] {
  const S = t.stats;
  const perShot = (p: PlayerStats) => p.damage * p.pellets;
  const trend = (a: number, b: number): SwapRow['trend'] => (b > a + 1e-9 ? 'up' : b < a - 1e-9 ? 'down' : 'same');
  const rows: SwapRow[] = [
    {
      key: 'damagePerShot',
      label: t.levelUp.damagePerShot,
      drop: S.values.damage(perShot(s.drop)),
      take: S.values.damage(perShot(s.take)),
      trend: trend(perShot(s.drop), perShot(s.take)),
    },
  ];
  if (s.drop.pellets > 1 || s.take.pellets > 1) {
    rows.push({
      key: 'pellets',
      label: S.names.pellets,
      drop: S.values.pellets(s.drop.pellets),
      take: S.values.pellets(s.take.pellets),
      trend: trend(s.drop.pellets, s.take.pellets),
    });
  }
  const plain = (key: 'fireRate' | 'magazine' | 'range' | 'turnSpeed' | 'moveSpeed', a: number, b: number): SwapRow => ({
    key,
    label: S.names[key],
    drop: S.values[key](a),
    take: S.values[key](b),
    trend: trend(a, b),
  });
  rows.push(
    plain('fireRate', s.drop.fireRate, s.take.fireRate),
    plain('magazine', s.drop.magazine, s.take.magazine),
    plain('range', s.drop.range, s.take.range),
    plain('turnSpeed', s.drop.turnRate, s.take.turnRate),
    // How fast Kerem moves with each gun in the hands: the heavier the slower (B6).
    plain('moveSpeed', s.drop.moveSpeed, s.take.moveSpeed),
  );
  return rows;
}

/**
 * The question's content: title, question, comparison (when `stats` is
 * given), what is kept, and No and Yes. The caller holds it in a container
 * of its own.
 */
export function swapContent(
  t: Strings,
  take: WeaponId,
  drop: WeaponId,
  stats: SwapStats | null,
  onYes: () => void,
  onNo: () => void,
): HTMLElement[] {
  const L = t.levelUp;
  const takeName = t.upgrades[take].name;
  const dropName = t.upgrades[drop].name;
  const table = stats
    ? h('table', { class: 'swap-table' }, [
        h('thead', {}, [
          h('tr', {}, [
            h('th', {}, ''),
            h('th', { scope: 'col' }, `${L.swapDrop}: ${dropName}`),
            h('th', {}, ''),
            h('th', { scope: 'col' }, `${L.swapTake}: ${takeName}`),
          ]),
        ]),
        h(
          'tbody',
          {},
          swapRows(stats, t).map((r) =>
            h('tr', { 'data-row': r.key, 'data-trend': r.trend }, [
              h('th', { scope: 'row' }, r.label),
              h('td', { class: 'swap-drop' }, r.drop),
              h('td', { class: 'swap-arrow', 'aria-hidden': 'true' }, '\u2192'),
              h('td', { class: 'swap-take' }, r.take),
            ]),
          ),
        ),
      ])
    : null;
  const yes = h('button', { class: 'btn primary cut', type: 'button', 'data-key': 'swap:yes' }, L.swapYes);
  const no = h('button', { class: 'btn cut', type: 'button', 'data-key': 'swap:no' }, L.swapNo);
  yes.addEventListener('click', onYes);
  no.addEventListener('click', onNo);
  return [
    h('h3', { class: 'swap-title', id: 'swap-title' }, L.swapTitle),
    h('p', { class: 'swap-question' }, L.swapQuestion(takeName, dropName)),
    ...(table ? [table] : []),
    h('p', { class: 'swap-note' }, L.swapNote(dropName)),
    h('div', { class: 'swap-actions' }, [no, yes]),
  ];
}
