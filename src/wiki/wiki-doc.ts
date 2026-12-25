/**
 * The wiki as a document (W5): sections of paragraphs, fact lists and tables,
 * all text already written in one language. build_wiki.py only lays these
 * blocks out; every word and number is decided here, from the game's data
 * (wiki-data.ts), the game's strings and the wiki's own words (wiki-text.ts).
 */
import {
  CHALLENGE_DANGER,
  CHALLENGE_IDS,
  CHALLENGES,
  CRATE_DURATIONS,
  CRATE_RATES,
  MAX_DANGER,
  MAX_UPGRADE_LEVEL,
  SUPPLY_BOOST,
  UPGRADE_IDS,
  WEAPON_IDS,
  WEAPONS,
  type AttachmentId,
  type EnemyKind,
  type Rarity,
  type UpgradeId,
  type WeaponId,
} from '../config/balance';
import { formatTime, LANGS, stringsFor, type Lang, type Strings } from '../config/strings';
import { ACHIEVEMENT_GROUPS, ACHIEVEMENTS } from '../achievements/definitions';
import { UI } from '../config/palette';
import { AUTOSAVE_SEC, SLOTS } from '../save/slots';
import { ZOOM } from '../settings/settings';
import { gunMaxLevel } from '../sim/stats';
import { achievementHow } from '../ui/achievement-text';
import { challengeTerms } from '../ui/challenge-terms';
import { cardModel } from '../ui/levelup';
import { keyRarity, PASSIVE_IDS, SNIPER_PIERCE_CARD_LEVELS, wikiData, type CardKey, type WikiData } from './wiki-data';
import { wikiEn, wikiTr, type WikiText } from './wiki-text';

/** A palette key (src/config/palette.ts UI) the layout colours a cell with. */
export type PaletteKey = keyof typeof UI;

export type Cell = string | { text: string; color?: PaletteKey; bold?: boolean };

export type Block =
  | { type: 'h3'; text: string; sub?: string }
  | { type: 'p'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'note'; text: string }
  | { type: 'facts'; rows: [string, string][] }
  | {
      type: 'table';
      head: string[];
      rows: Cell[][];
      /** Relative column widths. */
      widths: number[];
      /** Column alignment: left, right or centre. */
      align: ('l' | 'r' | 'c')[];
    };

export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}

export interface WikiDoc {
  lang: Lang;
  title: string;
  subtitle: string;
  /** The game's version on the cover (X1). */
  version: string;
  tagline: string;
  story: string;
  generated: string;
  tocTitle: string;
  footer: string;
  /** "Page {n}" with {n} for the layout to fill in. */
  pageLabel: string;
  sections: Section[];
}

export interface WikiMeta {
  /** The day the wiki was built, already written for the reader (YYYY-MM-DD). */
  date: string;
  /** Short id of the game's version the wiki was built from. */
  commit: string;
}

const WIKI_TEXT: Readonly<Record<Lang, WikiText>> = { en: wikiEn, tr: wikiTr };

const RARITY_COLOR: Readonly<Record<Rarity, PaletteKey>> = {
  common: 'rarityCommon',
  uncommon: 'rarityUncommon',
  rare: 'rarityRare',
  veryRare: 'rarityVeryRare',
  epic: 'rarityEpic',
  legendary: 'rarityLegendary',
};

const rarityCell = (t: Strings, r: Rarity): Cell => ({ text: t.rarity[r], color: RARITY_COLOR[r], bold: true });

/** A card's name as the wiki lists it. */
function cardName(t: Strings, key: CardKey): string {
  if (key === 'heal') return t.heal.name;
  const [kind, id] = key.split(':') as ['upgrade' | 'weapon' | 'attachment', string];
  if (kind === 'attachment') return t.attachments[id as AttachmentId].name;
  if (kind === 'weapon') return `${t.upgrades[id as UpgradeId].name} (${t.levelUp.newWeapon})`;
  return t.upgrades[id as UpgradeId].name;
}

function overview(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  return {
    id: 'overview',
    title: w.overview.title,
    blocks: [
      { type: 'quote', text: t.story },
      { type: 'p', text: w.overview.goal(w.clock(d.run.bossTimeSec)) },
      { type: 'h3', text: w.overview.survivorTitle },
      {
        type: 'facts',
        rows: [
          [w.overview.maxHp, u.count(d.player.maxHp)],
          [w.overview.moveSpeed, u.metresPerSec(d.player.moveSpeed)],
          [w.overview.pickupRadius, u.metres(d.player.pickupRadius)],
          [w.overview.iframes, u.seconds(d.player.iframesSec)],
          [w.overview.dodge, w.pct(d.dodge.base)],
          [w.overview.crit, w.pct(d.crit.base)],
          [w.overview.startGun, `${t.upgrades.pistol.name} (${t.upgrades.pistol.kind})`],
          [w.overview.bossTime, w.clock(d.run.bossTimeSec)],
        ],
      },
    ],
  };
}

/** A note naming the rarities that hold no card yet; none when every rarity has one. */
function emptyRarityNote(d: WikiData, t: Strings, w: WikiText): Block[] {
  const empty = d.rarities.filter((r) => r.cards.length === 0).map((r) => t.rarity[r.id]);
  return empty.length > 0 ? [{ type: 'note', text: w.rarity.emptyNote(empty.join(', ')) }] : [];
}

function rarities(d: WikiData, t: Strings, w: WikiText): Section {
  const blocks: Block[] = [
    { type: 'p', text: w.rarity.intro },
    {
      type: 'table',
      head: w.rarity.tableHead,
      rows: d.rarities.map((r) => [
        rarityCell(t, r.id),
        w.units.count(r.weight),
        r.cards.length > 0 ? r.cards.map((k) => cardName(t, k)).join(', ') : w.none,
      ]),
      widths: [2, 1.2, 5],
      align: ['l', 'r', 'l'],
    },
    ...emptyRarityNote(d, t, w),
    { type: 'h3', text: w.rarity.oddsTitle },
    { type: 'p', text: w.rarity.oddsIntro },
  ];
  for (const s of d.deals) {
    const heading = s.gun ? w.rarity.scenario.gunOwned(t.upgrades[s.gun].name) : w.rarity.scenario[s.id === 'newGun' ? 'newGun' : 'start'](d.newGunUnlockLevel);
    blocks.push({ type: 'h3', text: heading });
    blocks.push({
      type: 'table',
      head: w.rarity.cardHead,
      rows: s.pool.map((k) => [cardName(t, k), rarityCell(t, keyRarity(k)), w.pct(s.cardChance[k] ?? 0)]),
      widths: [4, 2, 2],
      align: ['l', 'l', 'r'],
    });
    const present = (Object.keys(s.rarityChance) as Rarity[]).filter((r) => s.rarityChance[r] > 0);
    blocks.push({
      type: 'table',
      head: w.rarity.rarityHead,
      rows: present.map((r) => [rarityCell(t, r), w.pct(s.rarityChance[r])]),
      widths: [4, 4],
      align: ['l', 'r'],
    });
  }
  return { id: 'rarities', title: w.rarity.title, blocks };
}

function cards(d: WikiData, t: Strings, w: WikiText): Section {
  const blocks: Block[] = [{ type: 'p', text: w.cards.intro(MAX_UPGRADE_LEVEL) }];
  for (const id of UPGRADE_IDS) {
    // A gun's upgrade cards start from level 1 → 2 (each gun starts at level 1); a passive's from 0 → 1.
    const first = id in WEAPONS ? 1 : 0;
    const steps: Cell[][] = [];
    let kind = '';
    let rarity: Rarity = 'common';
    let flavor = '';
    const top = id in WEAPONS ? gunMaxLevel(id as WeaponId) : MAX_UPGRADE_LEVEL;
    for (let from = first; from < top; from++) {
      const m = cardModel({ kind: 'upgrade', id, from, to: from + 1 }, t);
      kind = m.kind;
      rarity = m.rarity;
      flavor = m.flavor;
      steps.push([w.units.count(m.to), m.desc]);
    }
    blocks.push({ type: 'h3', text: t.upgrades[id].name, sub: w.cards.kindRarity(kind, t.rarity[rarity]) });
    if (id === 'pistol') blocks.push({ type: 'p', text: w.cards.pistolWhen });
    if (id === 'piercing') {
      const names = (works: boolean) => w.list(d.weapons.filter((g) => g.highCaliber === works).map((g) => t.upgrades[g.id].name));
      blocks.push({ type: 'p', text: w.cards.piercingWhen(names(true), names(false)) });
    }
    blocks.push({ type: 'table', head: w.cards.levelHead, rows: steps, widths: [1.4, 6], align: ['c', 'l'] });
    if (flavor) blocks.push({ type: 'quote', text: flavor });
  }
  // A new gun's card, for every gun that comes on a card (beta 1.0: the M4A1 and the combat shotgun).
  for (const id of WEAPON_IDS) {
    if (!d.weapons.find((g) => g.id === id)?.rarity) continue;
    const gun = cardModel({ kind: 'weapon', id, level: d.newGunLevel }, t);
    blocks.push({ type: 'h3', text: gun.name, sub: w.cards.kindRarity(gun.kind, t.rarity[gun.rarity]) });
    blocks.push({
      type: 'facts',
      rows: [
        [w.cards.when, w.cards.newGunWhen(d.newGunUnlockLevel, w.weapons.slotName[WEAPONS[id].slot], d.inventory.fullSlotWeight)],
        [w.cards.startsAt, w.units.count(gun.from)],
        ...gun.specs.map((sp): [string, string] => [sp.label, sp.value]),
      ],
    });
    if (gun.flavor) blocks.push({ type: 'quote', text: gun.flavor });
  }
  for (const a of d.attachments) {
    const m = cardModel({ kind: 'attachment', id: a.id }, t);
    blocks.push({ type: 'h3', text: m.name, sub: w.cards.kindRarity(m.kind, t.rarity[m.rarity]) });
    blocks.push({
      type: 'facts',
      rows: [
        [w.cards.when, a.gun ? w.cards.attachmentWhen(a.minPlayerLevel, t.upgrades[a.gun].name) : w.cards.attachmentWhenAny(a.minPlayerLevel)],
        [w.cards.takes, w.cards.takesOnce],
        [w.cards.says, m.desc],
      ],
    });
    if (a.id === 'dualPistols') blocks.push({ type: 'p', text: w.cards.dualHow(d.dualPistols.muzzleSide) });
    if (a.id === 'militaryDrum') {
      const rifle = d.weapons.find((g) => g.id === 'rifle');
      if (!rifle) throw new Error('wiki: the drum needs the rifle');
      blocks.push({ type: 'p', text: w.cards.drumHow(rifle.magazine, d.militaryDrum.magazine) });
    }
    if (a.id === 'speedloader') {
      const sl = d.speedloader;
      blocks.push({ type: 'p', text: w.cards.speedloaderHow(sl.reloadCut, sl.shellSec, sl.shellSecWith, sl.tubeSec, sl.tubeSecWith) });
    }
    if (a.id === 'revive') blocks.push({ type: 'p', text: w.cards.reviveHow(d.revive.hp, d.revive.shieldSec) });
    if (a.id === 'explosiveBullets') {
      const e = d.explosiveBullets;
      blocks.push({ type: 'p', text: w.cards.explosiveHow(e.damageShare, e.blast.radius, e.blast.edgeShare) });
    }
    if (a.id === 'napalm') blocks.push({ type: 'p', text: w.cards.napalmHow(d.napalm.sec, d.napalm.tickSec, d.napalm.tickShare) });
  }
  const heal = cardModel({ kind: 'heal' }, t);
  blocks.push({ type: 'h3', text: heal.name, sub: w.cards.kindRarity(heal.kind, t.rarity[heal.rarity]) });
  blocks.push({
    type: 'facts',
    rows: [
      [w.cards.when, w.cards.healWhen],
      [w.cards.says, heal.desc],
    ],
  });
  blocks.push({ type: 'h3', text: w.cards.rerollTitle });
  blocks.push({ type: 'p', text: w.cards.reroll(d.rerollsPerRun) });
  return { id: 'cards', title: w.cards.title, blocks };
}

function weapons(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  const blocks: Block[] = [{ type: 'p', text: w.weapons.intro }];
  for (const g of d.weapons) {
    const id: WeaponId = g.id;
    const pellets = g.projectile === 'round' && g.pellets > 1;
    const shells = g.reload === 'shells';
    const rocket = g.projectile === 'rocket' && g.blast !== null;
    const flame = g.projectile === 'flame' && g.flame !== null;
    blocks.push({ type: 'h3', text: t.upgrades[id].name, sub: t.upgrades[id].kind });
    const damageLabel = rocket ? w.weapons.rocketDamage : flame ? w.weapons.flameDamage : pellets ? w.weapons.damagePerPellet : w.weapons.damage;
    const rows: [string, string][] = [
      [w.weapons.howToGet, g.rarity ? w.weapons.cardGet(d.newGunUnlockLevel, t.rarity[g.rarity]) : w.weapons.pistolGet],
      [w.weapons.slot, w.weapons.slotName[g.slot]],
      [damageLabel, u.count(g.damage)],
    ];
    if (pellets) rows.push([w.weapons.pellets, w.weapons.pelletsValue(g.pellets, g.spreadDeg)]);
    if (rocket && g.blast) rows.push([w.weapons.blast, w.weapons.blastValue(g.blast.radius, g.blast.edgeShare)]);
    if (flame && g.flame) {
      rows.push([w.weapons.flames, w.weapons.flamesValue(g.pellets, g.spreadDeg, g.flame.radiusStart, g.flame.radiusEnd)]);
      rows.push([w.weapons.burn, w.weapons.burnValue(g.flame.burnSec, g.flame.burnTickSec, g.flame.burnTickShare)]);
    }
    if (g.pierce > 0) rows.push([w.weapons.ownPierce, w.weapons.ownPierceValue(g.pierce)]);
    rows.push([w.weapons.fireRate, u.perSec(g.fireRate)], [w.weapons.range, u.metres(g.range)]);
    if (g.fuelPerShot > 0) {
      rows.push([w.weapons.tank, w.weapons.tankValue(g.tankLitres, g.fuelPerShot, g.magazine)], [w.weapons.refuel, u.seconds(g.reloadSec)]);
    } else {
      rows.push(
        [w.weapons.magazine, rocket ? u.rockets(g.magazine) : u.rounds(g.magazine)],
        [shells ? w.weapons.reloadShells : w.weapons.reload, u.seconds(g.reloadSec)],
      );
    }
    rows.push(
      [rocket ? w.weapons.rocketSpeed : flame ? w.weapons.flameSpeed : w.weapons.bulletSpeed, u.metresPerSec(g.bulletSpeed)],
      [w.weapons.turnSpeed, u.degPerSec(g.turnDegPerSec)],
      [w.weapons.heldMove, w.weapons.heldMoveValue(u.metresPerSec(g.heldMoveSpeed), g.carryMovePct)],
      [w.weapons.piercing, w.weapons.piercingWorks(g.highCaliber)],
    );
    blocks.push({ type: 'facts', rows });
    if (pellets) {
      blocks.push({
        type: 'table',
        head: w.weapons.pelletLevelHead,
        rows: g.levels.map((l) => [
          u.count(l.level),
          w.signedPct(l.damageBonus),
          w.num(l.damage, 1),
          u.count(l.pellets),
          w.num(l.damagePerShot, 1),
          u.metres(l.range),
          w.num(l.burstDps, 1),
        ]),
        widths: [1, 1.5, 1.3, 1.1, 1.6, 1.3, 1.4],
        align: ['c', 'r', 'r', 'r', 'r', 'r', 'r'],
      });
    } else if (g.pierce > 0) {
      blocks.push({
        type: 'table',
        head: w.weapons.sniperLevelHead,
        rows: g.levels.map((l) => [
          u.count(l.level),
          w.signedPct(l.damageBonus),
          w.signedPct(l.attackSpeedBonus),
          w.num(l.damage, 1),
          u.perSec(l.fireRate),
          u.metres(l.range),
          u.count(l.pierce),
          w.num(l.burstDps, 1),
        ]),
        widths: [1, 1.5, 1.6, 1.2, 1.3, 1.2, 1.4, 1.3],
        align: ['c', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
      });
    } else if (rocket) {
      blocks.push({
        type: 'table',
        head: w.weapons.rocketLevelHead,
        rows: g.levels.map((l) => [
          u.count(l.level),
          w.signedPct(l.damageBonus),
          w.num(l.damage, 1),
          u.metres(l.blastRadius),
          u.perSec(l.fireRate),
          w.num(l.burstDps, 1),
        ]),
        widths: [1, 1.6, 1.3, 1.6, 1.4, 1.4],
        align: ['c', 'r', 'r', 'r', 'r', 'r'],
      });
    } else if (flame) {
      blocks.push({
        type: 'table',
        head: w.weapons.flameLevelHead,
        rows: g.levels.map((l) => [
          u.count(l.level),
          w.signedPct(l.damageBonus),
          w.signedPct(l.attackSpeedBonus),
          w.num(l.damage, 1),
          u.perSec(l.burnPerSec),
          u.perSec(l.fireRate),
          w.num(l.burstDps, 1),
        ]),
        widths: [1, 1.5, 1.6, 1.4, 1.5, 1.3, 1.3],
        align: ['c', 'r', 'r', 'r', 'r', 'r', 'r'],
      });
    } else {
      blocks.push({
        type: 'table',
        head: w.weapons.levelHead,
        rows: g.levels.map((l) => [
          u.count(l.level),
          w.signedPct(l.damageBonus),
          w.signedPct(l.attackSpeedBonus),
          w.num(l.damage, 1),
          u.perSec(l.fireRate),
          w.num(l.burstDps, 1),
        ]),
        widths: [1, 1.6, 1.8, 1.3, 1.5, 1.4],
        align: ['c', 'r', 'r', 'r', 'r', 'r'],
      });
    }
    if (shells) blocks.push({ type: 'p', text: w.weapons.shellsHow });
    if (rocket) blocks.push({ type: 'p', text: w.weapons.rocketHow });
    if (flame) blocks.push({ type: 'p', text: w.weapons.flameHow });
    const named = t.upgrades[id];
    if ('flavor' in named && named.flavor) blocks.push({ type: 'quote', text: named.flavor });
  }
  blocks.push({ type: 'note', text: w.weapons.dpsNote });
  const names = (ids: readonly WeaponId[]) => w.list(ids.map((g) => t.upgrades[g].name));
  blocks.push({ type: 'h3', text: w.weapons.carryTitle });
  blocks.push({
    type: 'p',
    text: w.weapons.carry(
      d.inventory.fullSlotWeight,
      names(d.weapons.filter((g) => g.slot === 'light').map((g) => g.id)),
      names(d.weapons.filter((g) => g.slot === 'heavy').map((g) => g.id)),
    ),
  });
  blocks.push({ type: 'h3', text: w.weapons.turnTitle });
  const byTurn = [...d.weapons].sort((a, b) => b.turnDegPerSec - a.turnDegPerSec).map((g) => g.id);
  blocks.push({ type: 'p', text: w.weapons.turn(d.aimTurnDegPerSec, names(byTurn)) });
  blocks.push({ type: 'h3', text: w.weapons.weightTitle });
  blocks.push({ type: 'p', text: w.weapons.weight(u.metresPerSec(d.baseMoveSpeed)) });
  blocks.push({ type: 'h3', text: w.weapons.falloffTitle });
  blocks.push({ type: 'p', text: w.weapons.falloff(d.falloff.atMaxRange) });
  return { id: 'weapons', title: w.weapons.title, blocks };
}

function passives(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  const blocks: Block[] = [{ type: 'p', text: w.passives.intro }];
  for (const id of PASSIVE_IDS) {
    const rows = d.passives[id];
    // Health and regeneration add flat amounts (health; health a second); the rest add shares.
    // Critical hits and dodging add points of a chance, shown as percentages too.
    const added = (v: number): string => {
      if (id === 'hp') return `+${u.count(v)}`;
      if (id === 'regen') return `+${u.perSec(v)}`;
      return w.signedPct(v);
    };
    const value = (v: number): string => {
      if (id === 'damage') return w.num(v, 1);
      if (id === 'attackSpeed' || id === 'regen') return u.perSec(v);
      if (id === 'move') return u.metresPerSec(v);
      if (id === 'pickup' || id === 'range') return u.metres(v);
      if (id === 'xpGain') return u.times(v);
      if (id === 'crit' || id === 'dodge') return w.pct(v);
      return u.count(v);
    };
    blocks.push({ type: 'h3', text: w.passives.name[id] });
    blocks.push({
      type: 'table',
      head: w.passives.head(w.passives.valueHead[id]),
      rows: rows.map((r) => [u.count(r.level), added(r.step), added(r.total), value(r.value)]),
      widths: [1, 1.5, 1.5, 2],
      align: ['c', 'r', 'r', 'r'],
    });
    if (id === 'hp') blocks.push({ type: 'note', text: w.passives.hpNote });
    if (id === 'xpGain') blocks.push({ type: 'note', text: w.passives.xpGainNote(d.night.xpBonusPct) });
    if (id === 'regen') blocks.push({ type: 'note', text: w.passives.regenNote(d.passiveStep.regenPauseSec) });
    if (id === 'range') blocks.push({ type: 'note', text: w.passives.rangeNote });
    if (id === 'crit') blocks.push({ type: 'note', text: w.passives.critNote(d.crit.base) });
    if (id === 'dodge') blocks.push({ type: 'note', text: w.passives.dodgeNote(d.dodge.base) });
  }
  blocks.push({ type: 'h3', text: w.passives.pierceTitle });
  const gun = (id: WeaponId) => t.upgrades[id].name;
  blocks.push({
    type: 'table',
    head: w.passives.pierceHead(w.list([gun('rifle'), gun('minigun')]), gun('shotgun'), w.list([gun('rocket'), gun('flamethrower')]), gun('pistol')),
    rows: d.pierce.map((r) => [u.count(r.level), u.count(r.highCaliber), u.count(r.shotgun), u.count(r.areaGuns), u.count(r.pistol)]),
    widths: [1, 2.4, 2, 2.2, 1.2],
    align: ['c', 'r', 'r', 'r', 'r'],
  });
  blocks.push({ type: 'note', text: w.passives.pierceNote });
  blocks.push({ type: 'h3', text: w.passives.sniperPierceTitle });
  blocks.push({ type: 'p', text: w.passives.sniperPierce(d.pierceLimit.max, d.pierceLimit.overflowDamagePct) });
  blocks.push({
    type: 'table',
    head: w.passives.sniperPierceHead(SNIPER_PIERCE_CARD_LEVELS),
    rows: d.sniperPierce.map((r) => [u.count(r.level), ...r.cells.map((c) => w.passives.sniperPierceCell(c.pierce, c.damagePct))]),
    widths: [1.3, ...SNIPER_PIERCE_CARD_LEVELS.map(() => 1.5)],
    align: ['c', ...SNIPER_PIERCE_CARD_LEVELS.map((): 'r' => 'r')],
  });
  return { id: 'passives', title: w.passives.title, blocks };
}

/** Dodging and critical hits (beta 1.1, A2–A3): how each roll works. */
function combat(d: WikiData, w: WikiText): Section {
  return {
    id: 'combat',
    title: w.combat.title,
    blocks: [
      { type: 'h3', text: w.combat.dodgeTitle },
      { type: 'p', text: w.combat.dodge(d.dodge.base) },
      {
        type: 'facts',
        rows: [
          [w.combat.dodgeable, w.combat.dodgeableList],
          [w.combat.unavoidable, w.combat.unavoidableList],
        ],
      },
      { type: 'h3', text: w.combat.critTitle },
      { type: 'p', text: w.combat.crit(d.crit.base, d.crit.multiplier) },
    ],
  };
}

function xp(d: WikiData, w: WikiText): Section {
  const walker = d.enemies.find((e) => e.id === 'walker');
  const spitter = d.enemies.find((e) => e.id === 'spitter');
  const first = d.xp[0];
  const second = d.xp[1];
  if (!walker || !spitter || !first || !second) throw new Error('wiki: XP section is missing its data');
  return {
    id: 'xp',
    title: w.xp.title,
    blocks: [
      { type: 'p', text: w.xp.intro(walker.xp, spitter.xp, first.toNext, second.toNext - first.toNext) },
      { type: 'p', text: w.xp.critOrbs(d.crit.orbXp, d.crit.base, d.crit.full) },
      {
        type: 'table',
        head: w.xp.head,
        rows: d.xp.map((r) => [w.units.count(r.level), w.units.count(r.toNext), w.units.count(r.total)]),
        widths: [1, 2, 2],
        align: ['c', 'r', 'r'],
      },
    ],
  };
}

function enemies(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  const runner = d.enemies.find((e) => e.id === 'runner');
  if (!runner) throw new Error('wiki: the Runner is missing from the enemies');
  const names = (list: readonly { id: EnemyKind }[]): string => w.list(list.map((e) => t.cheats.zombieNames[e.id]));
  const blocks: Block[] = [
    {
      type: 'table',
      head: w.enemies.head,
      rows: d.enemies.map((e) => [
        { text: t.cheats.zombieNames[e.id], bold: true },
        u.count(e.hp),
        u.metresPerSec(e.speed),
        u.count(e.damage),
        // The Exploder has no blows to space out: it bursts once.
        e.cooldown > 0 ? u.seconds(e.cooldown) : '–',
        u.count(e.xp),
      ]),
      widths: [1.6, 1, 1.4, 1, 1.5, 0.8],
      align: ['l', 'r', 'r', 'r', 'r', 'r'],
    },
    { type: 'facts', rows: [[t.cheats.zombieNames.walker, w.enemies.walker]] },
    {
      type: 'facts',
      rows: [
        [
          t.cheats.zombieNames.spitter,
          w.enemies.spitter(
            d.spitter.preferredMin,
            d.spitter.preferredMax,
            d.spitter.fireRange,
            d.spitter.projectileSpeed,
            d.spitter.projectileRange,
          ),
        ],
      ],
    },
    { type: 'facts', rows: [[t.cheats.zombieNames.runner, w.enemies.runner(runner.speed, d.topMoveSpeed)]] },
    {
      type: 'facts',
      rows: [[t.cheats.zombieNames.exploder, w.enemies.exploder(d.exploderBlast.radius, d.exploderBlast.maxShareOfMaxHp)]],
    },
    {
      type: 'facts',
      rows: [[t.cheats.zombieNames.tank, w.enemies.tank(d.tankSlam.radius, d.tankSlam.crackSec, d.tankSlam.maxAlive)]],
    },
    { type: 'facts', rows: [[t.cheats.zombieNames.boss, w.enemies.boss(w.clock(d.run.bossTimeSec))]] },
    { type: 'note', text: w.enemies.scalingNote(names(d.enemies.filter((e) => e.scalesWithTime))) },
    { type: 'note', text: w.enemies.roundsNote(names(d.enemies.filter((e) => e.stopsRounds))) },
  ];
  return { id: 'enemies', title: w.enemies.title, blocks };
}

function difficulty(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  const minuteCell = (m: number): string => w.clock(m * 60);
  return {
    id: 'difficulty',
    title: w.difficulty.title,
    blocks: [
      { type: 'p', text: w.difficulty.intro },
      {
        type: 'table',
        head: w.difficulty.head,
        rows: d.difficulty.map((r) => [
          minuteCell(r.minute),
          u.times(r.hpMul),
          u.times(r.damageMul),
          u.times(r.speedMul),
          u.count(r.targetAlive),
          w.num(r.perSec, 1),
          w.pct(r.spitterShare),
          u.count(r.surge),
        ]),
        widths: [1, 1, 1, 1, 1.2, 1.1, 1.1, 0.9],
        align: ['c', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
      },
      { type: 'note', text: w.difficulty.surgeNote(d.run.surgeAtSecond, d.run.surgeRingRadius) },
      { type: 'h3', text: w.difficulty.enemyTitle },
      {
        type: 'table',
        head: w.difficulty.enemyHead,
        rows: d.difficulty.map((r) => [
          minuteCell(r.minute),
          w.num(r.walker.hp, 1),
          w.num(r.walker.damage, 1),
          u.metresPerSec(r.walker.speed),
          w.num(r.spitter.hp, 1),
          w.num(r.spitter.damage, 1),
        ]),
        widths: [1, 1.3, 1.3, 1.4, 1.3, 1.3],
        align: ['c', 'r', 'r', 'r', 'r', 'r'],
      },
      { type: 'note', text: w.difficulty.speedNote(d.player.moveSpeed, t.cheats.zombieNames.runner) },
      { type: 'h3', text: w.difficulty.newTitle },
      {
        type: 'table',
        head: w.difficulty.newHead,
        rows: d.difficulty.map((r) => [
          minuteCell(r.minute),
          w.pct(r.runnerShare),
          w.num(r.runner.hp, 1),
          w.pct(r.exploderShare),
          w.num(r.exploder.damage, 1),
          w.pct(r.tankShare),
          u.count(r.tank.hp),
        ]),
        widths: [1, 1.1, 1.4, 1.2, 1.1, 1, 1.2],
        align: ['c', 'r', 'r', 'r', 'r', 'r', 'r'],
      },
      { type: 'note', text: w.difficulty.newNote(d.tankSlam.maxAlive) },
      {
        type: 'note',
        text: w.difficulty.bossNote(
          w.clock(d.run.bossTimeSec),
          d.bossPhase.targetAlive,
          d.bossPhase.perSec,
          d.bossPhase.spitterShare,
        ),
      },
      { type: 'note', text: w.difficulty.normalNote },
    ],
  };
}

function modes(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  const n = d.night;
  const names = w.list(d.modeSpeedExempt.map((id) => t.cheats.zombieNames[id]));
  return {
    id: 'modes',
    title: w.modes.title,
    blocks: [
      { type: 'p', text: w.modes.intro },
      {
        type: 'table',
        head: w.modes.head,
        rows: d.modes.map((m) => [
          { text: t.maps.difficulties[m.id], bold: true },
          u.times(m.hp),
          u.times(m.damage),
          u.times(m.attackSpeed),
          u.times(m.speed),
          u.times(m.count),
        ]),
        widths: [1.6, 1, 1, 1.3, 1.3, 1],
        align: ['l', 'r', 'r', 'r', 'r', 'r'],
      },
      { type: 'note', text: w.modes.speedNote(names) },
      { type: 'note', text: w.modes.bossNote },
      { type: 'h3', text: w.modes.nightTitle },
      { type: 'p', text: w.modes.nightIntro },
      {
        type: 'facts',
        rows: [
          [w.modes.xpBonus, w.signedPct(n.xpBonusPct)],
          [w.modes.cone, w.modes.coneValue(n.coneDeg, n.coneRange)],
          [w.modes.sense, u.metres(n.senseRadius)],
          [w.modes.scan, w.modes.scanValue(n.scanHalfDeg, n.scanRate)],
          [w.modes.hurtTurn, w.modes.hurtTurnValue(n.hurtTurnRate, n.hurtLookSec)],
        ],
      },
      { type: 'note', text: w.modes.aimNote },
    ],
  };
}

function crates(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  const c = d.crate;
  const gives = (kind: (typeof d.loot)[number]['kind']): string => {
    switch (kind) {
      case 'heal':
        return w.crates.heal(c.healFraction);
      case 'damage':
        return w.crates.boost(SUPPLY_BOOST.damage.pct, SUPPLY_BOOST.damage.sec, w.crates.damage);
      case 'attackSpeed':
        return w.crates.boost(SUPPLY_BOOST.attackSpeed.pct, SUPPLY_BOOST.attackSpeed.sec, w.crates.fireRate);
      case 'xpGain':
        return w.crates.boost(SUPPLY_BOOST.xpGain.pct, SUPPLY_BOOST.xpGain.sec, w.crates.xpGain);
      case 'magnet':
        return w.crates.magnet;
      case 'freeze':
        return w.crates.freeze(SUPPLY_BOOST.freeze.sec);
      case 'levelUp':
        return w.crates.levelUp;
      case 'gun':
        return w.crates.gun;
    }
  };
  return {
    id: 'crates',
    title: w.crates.title,
    blocks: [
      { type: 'p', text: w.crates.intro },
      { type: 'p', text: w.crates.camp(c.campHp) },
      {
        type: 'facts',
        rows: [
          [w.crates.first, u.secondsRange(c.firstMinSec, c.firstMaxSec)],
          [w.crates.next, w.crates.nextValue(c.nextMinSec, c.nextMaxSec)],
          [w.crates.distance, u.metresRange(c.minDist, c.maxDist)],
          [w.crates.health, u.count(c.hp)],
          [w.crates.pickup, u.metres(c.pickupRadius)],
        ],
      },
      {
        type: 'table',
        head: w.crates.lootHead,
        rows: d.loot.map((l) => [
          { text: t.supply.loot[l.kind], bold: true },
          l.rarity === 'never' ? '' : t.rarity[l.rarity],
          w.pct(l.chance),
          gives(l.kind),
        ]),
        widths: [2, 2, 1, 5],
        align: ['l', 'l', 'r', 'l'],
      },
      { type: 'note', text: w.crates.boostNote },
      { type: 'h3', text: w.crates.ownTitle },
      { type: 'p', text: w.crates.ownIntro(CRATE_RATES, CRATE_DURATIONS) },
    ],
  };
}

/** Every challenge as its own page in the game shows it (challenge-view.ts): its line, its rules, its terms. */
function challenges(t: Strings, w: WikiText): Section {
  const C = t.challenges;
  return {
    id: 'challenges',
    title: w.challenges.title,
    blocks: [
      { type: 'p', text: w.challenges.intro },
      ...CHALLENGE_IDS.flatMap((id): Block[] => {
        const r = CHALLENGES[id];
        const { gun, difficulty, timeOfDay, giantAt } = challengeTerms(id);
        return [
          { type: 'h3', text: C.names[id], sub: C.lines[id] },
          ...C.rules[id](r, (g) => t.upgrades[g].name).map((text): Block => ({ type: 'p', text })),
          {
            type: 'table',
            head: w.challenges.head,
            rows: [
              [
                t.upgrades[gun].name,
                t.maps.difficulties[difficulty],
                t.maps.times[timeOfDay],
                w.challenges.danger(CHALLENGE_DANGER[id], MAX_DANGER),
                C.wins[id](formatTime(giantAt)),
              ],
            ],
            widths: [1.6, 1.1, 1, 0.9, 3],
            align: ['l', 'l', 'l', 'r', 'l'],
          },
        ];
      }),
    ],
  };
}

function map(d: WikiData, t: Strings, w: WikiText): Section {
  const u = w.units;
  const m = d.map;
  return {
    id: 'map',
    title: w.map.title,
    blocks: [
      { type: 'p', text: w.map.intro },
      { type: 'p', text: w.map.name(t.maps.names[d.maps[0] ?? 'cinderfall']) },
      {
        type: 'facts',
        rows: [
          [w.map.side, u.metres(m.side)],
          [w.map.area, u.squareMetres(m.area)],
          [w.map.chunks, w.map.chunksValue(m.chunksPerSide, m.chunkSize)],
          [w.map.cross, w.map.crossValue(m.crossSec)],
        ],
      },
      {
        type: 'table',
        head: w.map.blockHead,
        rows: m.blocks.map((b) => [w.map.block[b.kind], w.pct(b.share)]),
        widths: [4, 2],
        align: ['l', 'r'],
      },
      { type: 'h3', text: w.map.places },
      { type: 'p', text: w.map.placesNote(m.checkpoints) },
      { type: 'p', text: w.map.screen },
    ],
  };
}

function cheats(d: WikiData, t: Strings, w: WikiText): Section {
  const c = d.cheats;
  const C = t.cheats;
  return {
    id: 'cheats',
    title: w.cheats.title,
    blocks: [
      { type: 'p', text: w.cheats.intro },
      { type: 'h3', text: w.cheats.characterTitle },
      {
        type: 'table',
        head: w.cheats.head,
        rows: [
          [{ text: C.level, bold: true }, w.cheats.levelStep, w.cheats.levelLimit],
          [{ text: C.damage, bold: true }, `±${w.pct(c.damageStepPct)}`, w.cheats.pctLimit(c.maxPct)],
          [{ text: C.fireRate, bold: true }, `±${w.pct(c.attackSpeedStepPct)}`, w.cheats.pctLimit(c.maxPct)],
          [{ text: C.turnSpeed, bold: true }, `±${w.pct(c.turnStepPct)}`, w.cheats.pctLimit(c.maxPct)],
          [{ text: C.range, bold: true }, `±${w.pct(c.rangeStepPct)}`, w.cheats.pctLimit(c.maxPct)],
          [{ text: C.crit, bold: true }, w.cheats.chanceStep(c.critStep), w.cheats.chanceLimit(c.maxChance)],
          [{ text: C.moveSpeed, bold: true }, `±${w.pct(c.moveStepPct)}`, w.cheats.pctLimit(c.maxPct)],
          [{ text: C.maxHp, bold: true }, `±${w.units.count(c.hpStep)}`, w.cheats.flatLimit(c.maxHpFlat)],
          [{ text: C.dodge, bold: true }, w.cheats.chanceStep(c.dodgeStep), w.cheats.chanceLimit(c.maxChance)],
          [{ text: C.pickup, bold: true }, `±${w.pct(c.pickupStepPct)}`, w.cheats.pctLimit(c.maxPct)],
          [{ text: C.xpGain, bold: true }, `±${w.pct(c.xpGainStepPct)}`, w.cheats.pctLimit(c.maxPct)],
          [{ text: C.regen, bold: true }, w.cheats.regenStep(c.regenStep), w.cheats.flatLimit(c.maxRegenFlat)],
        ],
        widths: [1.6, 4, 1.4],
        align: ['l', 'l', 'r'],
      },
      { type: 'p', text: w.cheats.toggles },
      { type: 'p', text: w.cheats.guns },
      { type: 'p', text: w.cheats.attachments },
      { type: 'note', text: w.cheats.floorNote(c.minFireRateFactor, c.minMaxHp, c.minTurnFactor, c.minRangeFactor) },
      { type: 'h3', text: w.cheats.gameTitle },
      { type: 'p', text: w.cheats.gameSpeed(w.list(c.gameSpeeds.map((v) => t.cheats.gameSpeedValue(v)))) },
      { type: 'p', text: w.cheats.crateRate(c.specialStepPct, 1 + c.specialMinPct, 1 + c.specialMaxPct) },
      { type: 'p', text: w.cheats.loot },
      { type: 'h3', text: w.cheats.zombiesTitle },
      { type: 'p', text: w.cheats.zombies(c.enemyStepPct, c.enemyMaxPct, c.enemyMinPct.hp, c.enemyMinPct.damage) },
      { type: 'p', text: w.cheats.specials(c.specialStepPct, 1 + c.specialMinPct, 1 + c.specialMaxPct) },
      { type: 'note', text: w.cheats.offNote },
    ],
  };
}

/**
 * The wiki document in one language. `meta` (the build's day and commit) is for the PDF's cover; the in-game wiki
 * (beta 1.2, B5) shows the version only and passes none, and its `generated` line is then empty.
 */
export function wikiDocument(lang: Lang, meta: WikiMeta | null, data: WikiData = wikiData()): WikiDoc {
  const t = stringsFor(lang);
  const w = WIKI_TEXT[lang];
  return {
    lang,
    title: t.gameTitle,
    subtitle: w.subtitle,
    version: w.versionLabel(data.version),
    tagline: t.tagline,
    story: t.story,
    generated: meta ? w.generated(meta.date, meta.commit, data.version) : '',
    tocTitle: w.tocTitle,
    footer: w.footer,
    pageLabel: w.page,
    sections: [
      overview(data, t, w),
      rarities(data, t, w),
      cards(data, t, w),
      weapons(data, t, w),
      passives(data, t, w),
      combat(data, w),
      xp(data, w),
      enemies(data, t, w),
      difficulty(data, t, w),
      crates(data, t, w),
      modes(data, t, w),
      challenges(t, w),
      saves(w),
      achievements(t, w),
      map(data, t, w),
      cheats(data, t, w),
    ],
  };
}

/** What is kept between visits, and how the player looks at the city. */
function saves(w: WikiText): Section {
  const S = w.saves;
  return {
    id: 'saves',
    title: S.title,
    blocks: [S.slots(SLOTS.length), S.auto(AUTOSAVE_SEC), S.stats, S.zoom(ZOOM.min, ZOOM.max)].map((text): Block => ({ type: 'p', text })),
  };
}

/** Every achievement by its group, with what it asks for; of the secret ones only how many there are. */
function achievements(t: Strings, w: WikiText): Section {
  const A = t.achievements;
  const open = ACHIEVEMENTS.filter((a) => !a.hidden);
  return {
    id: 'achievements',
    title: w.achievements.title,
    blocks: [
      { type: 'p', text: w.achievements.intro(ACHIEVEMENTS.length, ACHIEVEMENTS.length - open.length) },
      ...ACHIEVEMENT_GROUPS.flatMap((group): Block[] => {
        const list = open.filter((a) => a.group === group);
        if (list.length === 0) return [];
        return [
          { type: 'h3', text: A.groups[group] },
          {
            type: 'table',
            head: w.achievements.head,
            rows: list.map((a) => [{ text: A.names[a.id], bold: true }, achievementHow(t, a.id)]),
            widths: [2, 4],
            align: ['l', 'l'],
          },
        ];
      }),
      { type: 'p', text: A.winsNote },
      { type: 'note', text: w.achievements.offNote },
    ],
  };
}

/** What the layout needs besides the documents: the game's UI colours. */
export function wikiBundle(meta: WikiMeta): { palette: typeof UI; docs: Record<Lang, WikiDoc> } {
  const data = wikiData();
  const docs = Object.fromEntries(LANGS.map((lang) => [lang, wikiDocument(lang, meta, data)])) as Record<Lang, WikiDoc>;
  return { palette: UI, docs };
}
