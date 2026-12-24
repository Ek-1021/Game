/**
 * The supply crates of a custom run, on the map's options. Eren: "Oraya sandık
 * ayarlarını da ekleyelim. İşte sıklığı, nadirlikleri ... sandık nadirlikleriyle
 * ilgili ayarlamaları bir toggle şeklinde yap": how often crates drop and how
 * long their boosts last, and behind a toggle the rarity of each loot with the
 * chance it comes to.
 */
import {
  CRATE_DURATIONS,
  CRATE_RATES,
  DEFAULT_CRATE_SETTINGS,
  LOOT_KINDS,
  LOOT_RARITIES,
  NORMAL_RULES,
  type CrateSettings,
  type LootKind,
} from '../config/balance';
import type { Strings } from '../config/strings';
import { customCrates } from '../settings/settings';
import { lootChances } from '../sim/crate-sim';
import { foldGroup, stepper } from './controls';
import { h } from './dom';
import { icon, type IconName } from './icons';

/** The magnet is the pickup range card's horseshoe, a gun the first one there is. */
export const LOOT_ICON: Readonly<Record<LootKind, IconName>> = {
  heal: 'heal',
  damage: 'damage',
  attackSpeed: 'attackSpeed',
  xpGain: 'xpGain',
  magnet: 'pickup',
  freeze: 'freeze',
  levelUp: 'levelUp',
  gun: 'pistol',
};

export interface CrateOptionsDeps {
  t: Strings;
  get(): CrateSettings;
  update(crates: CrateSettings): void;
  sound(): void;
  /** Whether the rarities are open, and what hears them open and close. */
  open: boolean;
  onFold(open: boolean): void;
}

/** The value `dir` steps along `list` from `from`, or null at the end of it. */
function along<T>(list: readonly T[], from: T, dir: 1 | -1): T | null {
  return list[list.indexOf(from) + dir] ?? null;
}

export function crateOptions(deps: CrateOptionsDeps): { rows: Node[]; sync(): void } {
  const { t } = deps;
  const C = t.crates;
  const D = DEFAULT_CRATE_SETTINGS;
  const change = (patch: Partial<CrateSettings> | null): boolean => {
    if (!patch) return false;
    deps.sound();
    deps.update({ ...deps.get(), ...patch });
    sync();
    return true;
  };
  const step = (key: 'rate' | 'duration', list: readonly number[], dir: 1 | -1) => () => {
    const to = along(list, deps.get()[key], dir);
    return change(to === null ? null : { [key]: to });
  };
  const stepRarity = (kind: LootKind, dir: 1 | -1) => () => {
    const { rarity } = deps.get();
    const to = along(LOOT_RARITIES, rarity[kind], dir);
    return change(to === null ? null : { rarity: { ...rarity, [kind]: to } });
  };
  const row = (label: Node | string, key: string, control: Node) =>
    h('div', { class: 'row', 'data-option': key }, [h('span', { class: 'row-label' }, label), h('div', { class: 'row-controls' }, [control])]);

  const rate = stepper(C.rate, t.cheats, step('rate', CRATE_RATES, -1), step('rate', CRATE_RATES, 1), 'crates:rate');
  const duration = stepper(C.duration, t.cheats, step('duration', CRATE_DURATIONS, -1), step('duration', CRATE_DURATIONS, 1), 'crates:duration');
  const loot = LOOT_KINDS.map((kind) => {
    const st = stepper(t.supply.loot[kind], t.cheats, stepRarity(kind, -1), stepRarity(kind, 1), `crates:${kind}`);
    const chance = h('span', { class: 'loot-chance' });
    const el = row(h('span', { class: 'loot-name' }, [icon(LOOT_ICON[kind]), h('span', {}, [t.supply.loot[kind], chance])]), `loot-${kind}`, st.el);
    el.classList.add('loot-row');
    return { kind, st, chance, el };
  });
  const reset = h('button', { type: 'button', class: 'btn cut crates-reset', 'data-key': 'crates:reset' }, C.reset);
  reset.addEventListener('click', () => {
    change({ ...D });
    // The button is gone with the last change: the focus stays on the crates.
    rate.el.querySelector<HTMLElement>('.up')?.focus({ preventScroll: true });
  });
  const custom = h('div', { class: 'crates-custom', role: 'status' }, [h('p', { class: 'hint' }, C.customHint), reset]);
  const hint = h('p', { class: 'hint', 'data-hint': 'crates' });

  const sync = () => {
    const c = deps.get();
    rate.set(C.times(c.rate), c.rate > CRATE_RATES[0]!, c.rate < CRATE_RATES.at(-1)!, c.rate !== D.rate);
    duration.set(C.times(c.duration), c.duration > CRATE_DURATIONS[0]!, c.duration < CRATE_DURATIONS.at(-1)!, c.duration !== D.duration);
    const chances = lootChances(c.rarity, NORMAL_RULES);
    for (const { kind, st, chance, el } of loot) {
      const r = c.rarity[kind];
      st.set(r === 'never' ? C.never : t.rarity[r], r !== LOOT_RARITIES[0], r !== LOOT_RARITIES.at(-1), r !== D.rarity[kind]);
      chance.textContent = C.chance(chances[kind]);
      el.dataset.rarity = r;
    }
    const none = c.rate <= 0 || LOOT_KINDS.every((k) => c.rarity[k] === 'never');
    hint.textContent = none ? C.none : C.hint;
    custom.hidden = !customCrates(c);
  };
  sync();
  return {
    rows: [
      h('h3', { class: 'options-heading' }, C.title),
      hint,
      row(C.rate, 'crate-rate', rate.el),
      row(C.duration, 'crate-duration', duration.el),
      foldGroup('crates:rarities', C.rarities, [h('p', { class: 'hint' }, C.raritiesHint), ...loot.map((l) => l.el)], deps.open, (open) => {
        deps.sound();
        deps.onFold(open);
      }),
      custom,
    ],
    sync,
  };
}
