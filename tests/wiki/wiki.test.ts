import { describe, expect, it } from 'vitest';
import {
  CARD_RARITY,
  DIFFICULTY,
  MAP,
  MAX_UPGRADE_LEVEL,
  PASSIVES,
  RARITIES,
  RARITY_WEIGHT,
  NEW_GUN_UNLOCK,
  WEAPONS,
  WEAPON_IDS,
  WALKER,
  SPITTER,
  ENEMIES,
  REROLL,
  ATTACHMENTS,
  PLAYER,
  SPEEDLOADER,
  REVIVE,
  CRIT,
  DODGE,
  EXPLOSIVE_BULLETS,
  NAPALM,
  PIERCE,
  type Rarity,
  type WeaponId,
} from '../../src/config/balance';
import { GAME_VERSION } from '../../src/config/version';
import { Rng } from '../../src/core/rng';
import { LANGS } from '../../src/config/strings';
import { UI } from '../../src/config/palette';
import { xpToNext } from '../../src/sim/leveling';
import { computeStats, initialLevels, NO_SUPPLY } from '../../src/sim/stats';
import { rollChoices } from '../../src/sim/upgrades';
import {
  cardKey,
  dealScenario,
  DEAL_SCENARIOS,
  keyRarity,
  mapInfo,
  passiveLevels,
  pierceLevels,
  rarityRows,
  scaledEnemy,
  sniperPierce,
  SNIPER_PIERCE_CARD_LEVELS,
  weaponInfo,
  wikiData,
  xpRows,
  type CardKey,
} from '../../src/wiki/wiki-data';
import { dealOutcomes } from './deal-replay';
import { wikiDocument, type Block, type Cell, type WikiDoc } from '../../src/wiki/wiki-doc';
import { wikiEn, wikiTr } from '../../src/wiki/wiki-text';

const META = { date: '2026-12-18', commit: 'abc1234' };

/** Letters only Turkish has; the English wiki must not contain them. */
const TURKISH_ONLY = /[ğĞşŞıİ]/;

const cellText = (c: Cell): string => (typeof c === 'string' ? c : c.text);

/** Every text a block shows. */
function blockTexts(b: Block): string[] {
  switch (b.type) {
    case 'h3':
      return [b.text, ...(b.sub !== undefined ? [b.sub] : [])];
    case 'p':
    case 'quote':
    case 'note':
      return [b.text];
    case 'facts':
      return b.rows.flat();
    case 'table':
      return [...b.head, ...b.rows.flat().map(cellText)];
  }
}

function docTexts(d: WikiDoc): string[] {
  return [
    d.title,
    d.subtitle,
    d.version,
    d.tagline,
    d.story,
    d.generated,
    d.tocTitle,
    d.footer,
    d.pageLabel,
    ...d.sections.flatMap((s) => [s.title, ...s.blocks.flatMap(blockTexts)]),
  ];
}

/** The shape of a document without its words: what a translation must keep. */
function docShape(d: WikiDoc): unknown {
  return d.sections.map((s) => ({
    id: s.id,
    blocks: s.blocks.map((b) =>
      b.type === 'table'
        ? { type: b.type, cols: b.head.length, rows: b.rows.length, widths: b.widths, align: b.align }
        : b.type === 'facts'
          ? { type: b.type, rows: b.rows.length }
          : { type: b.type },
    ),
  }));
}

describe('wiki data: the level-up deal', () => {
  it('works out the same chances as the game’s own deal replayed in every order its cards can come', () => {
    const outcomes = dealOutcomes(initialLevels(), { playerLevel: 1 });
    expect(outcomes.reduce((a, o) => a + o.p, 0)).toBeCloseTo(1, 12);
    expect(outcomes.every((o) => o.cards.length === 3 && new Set(o.cards).size === 3)).toBe(true);
    const cards: Partial<Record<CardKey, number>> = {};
    const rarities: Partial<Record<Rarity, number>> = {};
    for (const o of outcomes) {
      for (const k of o.cards) cards[k] = (cards[k] ?? 0) + o.p;
      for (const r of new Set(o.cards.map(keyRarity))) rarities[r] = (rarities[r] ?? 0) + o.p;
    }
    const s = dealScenario('start');
    expect([...s.pool].sort()).toEqual(Object.keys(cards).sort());
    for (const k of s.pool) expect(s.cardChance[k]).toBeCloseTo(cards[k]!, 12);
    for (const r of RARITIES) expect(s.rarityChance[r]).toBeCloseTo(rarities[r] ?? 0, 12);
  });

  it('gives each scenario card chances that add up to the three cards dealt', () => {
    expect(DEAL_SCENARIOS.filter((d) => d.id === 'gunOwned').map((d) => d.gun)).toEqual(
      WEAPON_IDS.filter((g) => WEAPONS[g].slot === 'heavy'),
    );
    for (const { id, gun } of DEAL_SCENARIOS) {
      const s = dealScenario(id, gun);
      expect(s.gun).toBe(gun);
      const sum = Object.values(s.cardChance).reduce((a, p) => a + (p ?? 0), 0);
      expect(sum).toBeCloseTo(3, 12);
      for (const k of s.pool) expect(s.cardChance[k]).toBeGreaterThan(0);
    }
  });

  it('matches the game’s own random deal over many level-ups', () => {
    // The worked-out chances against the real deal with the real generator.
    const s = dealScenario('newGun');
    const counts: Partial<Record<CardKey, number>> = {};
    const N = 40_000;
    const rng = new Rng(12345);
    for (let i = 0; i < N; i++) {
      for (const c of rollChoices(initialLevels(), rng, { playerLevel: NEW_GUN_UNLOCK.minPlayerLevel })) {
        const k = cardKey(c);
        counts[k] = (counts[k] ?? 0) + 1;
      }
    }
    // Each count is a sample: it lies within four standard deviations of the worked-out chance. A fixed
    // 0.005 failed by chance once the pool grew to nineteen cards (beta 1.2): xpGain drew 2.8 deviations off.
    for (const k of s.pool) {
      const p = s.cardChance[k] ?? 0;
      expect(Math.abs((counts[k] ?? 0) / N - p), k).toBeLessThanOrEqual(4 * Math.sqrt((p * (1 - p)) / N));
    }
  });

  it('offers the new gun only from its unlock level, and the rifle’s upgrades only with the rifle in hand', () => {
    expect(dealScenario('start').pool).not.toContain('weapon:rifle');
    expect(dealScenario('newGun').pool).toContain('weapon:rifle');
    expect(dealScenario('start').pool).toContain('upgrade:pistol');
    expect(dealScenario('gunOwned', 'rifle').pool).toContain('upgrade:rifle');
    // Every gun owned is upgraded, in the hands or not (Y1).
    expect(dealScenario('gunOwned', 'rifle').pool).toContain('upgrade:pistol');
    // Piercing comes with the shotgun too, and the Speedloader only with it (beta 1.1).
    expect(dealScenario('gunOwned', 'shotgun').pool).toContain('upgrade:piercing');
    expect(dealScenario('gunOwned', 'shotgun').pool).toContain('attachment:speedloader');
    expect(dealScenario('gunOwned', 'rifle').pool).not.toContain('attachment:speedloader');
    // beta 1.2: each gun's attachment with it; Piercing with the sniper and the minigun, not with the area guns.
    expect(dealScenario('gunOwned', 'sniper').pool).toContain('attachment:explosiveBullets');
    expect(dealScenario('gunOwned', 'rocket').pool).toContain('attachment:napalm');
    expect(dealScenario('gunOwned', 'sniper').pool).not.toContain('attachment:napalm');
    expect(dealScenario('gunOwned', 'sniper').pool).toContain('upgrade:piercing');
    expect(dealScenario('gunOwned', 'minigun').pool).toContain('upgrade:piercing');
    expect(dealScenario('gunOwned', 'rocket').pool).not.toContain('upgrade:piercing');
    expect(dealScenario('gunOwned', 'flamethrower').pool).not.toContain('upgrade:piercing');
    expect(dealScenario('newGun').pool).toContain('attachment:revive');
    expect(dealScenario('start').pool).not.toContain('attachment:revive');
  });

  it('sorts every card under its rarity with the rarity’s weight', () => {
    const rows = rarityRows();
    expect(rows.map((r) => r.weight)).toEqual(rows.map((r) => RARITY_WEIGHT[r.id]));
    expect(rows.find((r) => r.id === CARD_RARITY.damage)?.cards).toContain('upgrade:damage');
    expect(rows.find((r) => r.id === 'legendary')?.cards).toEqual([
      'weapon:rifle',
      'weapon:minigun',
      'weapon:rocket',
      'attachment:dualPistols',
      'attachment:militaryDrum',
      'attachment:revive',
      'attachment:explosiveBullets',
      'attachment:napalm',
    ]);
    // The combat shotgun comes as a very rare card; its own level cards are uncommon (beta 1.0).
    expect(rows.find((r) => r.id === 'veryRare')?.cards).toContain('weapon:shotgun');
    expect(rows.find((r) => r.id === 'uncommon')?.cards).toContain('upgrade:shotgun');
    // beta 1.2: the sniper and the flamethrower are epic, their level cards uncommon.
    expect(rows.find((r) => r.id === 'epic')?.cards).toEqual([
      'upgrade:piercing',
      'weapon:sniper',
      'weapon:flamethrower',
      'attachment:speedloader',
    ]);
    for (const g of ['sniper', 'minigun', 'rocket', 'flamethrower']) {
      expect(rows.find((r) => r.id === 'uncommon')?.cards).toContain(`upgrade:${g}`);
    }
    // beta 1.1 (A2–A4): Range and Critical hit are rare, Dodge very rare.
    expect(rows.find((r) => r.id === 'rare')?.cards).toEqual(expect.arrayContaining(['upgrade:range', 'upgrade:crit']));
    expect(rows.find((r) => r.id === 'veryRare')?.cards).toContain('upgrade:dodge');
    expect(rows.find((r) => r.id === 'common')?.cards).toContain('heal');
  });
});

describe('wiki data: values', () => {
  it('reads each gun’s values from the game, level 1 being its base', () => {
    for (const id of WEAPON_IDS) {
      const g = weaponInfo(id);
      expect(g.levels).toHaveLength(MAX_UPGRADE_LEVEL);
      expect(g.levels[0]?.damage).toBeCloseTo(WEAPONS[id].damage, 9);
      expect(g.levels[0]?.fireRate).toBeCloseTo(WEAPONS[id].fireRate, 9);
      expect(g.levels[0]?.pellets).toBe(WEAPONS[id].pellets);
      expect(g.slot).toBe(WEAPONS[id].slot);
      expect(g.reload).toBe(WEAPONS[id].reload);
      for (const l of g.levels) {
        const s = computeStats({ ...initialLevels(), [id]: l.level }, NO_SUPPLY, id);
        expect(l.damage).toBeCloseTo(s.damage, 9);
        expect(l.pellets).toBe(s.pellets);
        expect(l.range).toBeCloseTo(s.range, 9);
        // A whole shot's damage a second to one zombie: every pellet of a shotgun shot counts; a burst of
        // flame scorches a zombie once however many of its puffs reach it (beta 1.2).
        const blows = s.projectile === 'flame' ? 1 : s.pellets;
        expect(l.burstDps).toBeCloseTo(s.damage * blows * s.fireRate, 9);
      }
    }
    // The shotgun: 9 pellets at level 1, 14 at level 10, its range up only a little (Eren: "çok minik").
    const shotgun = weaponInfo('shotgun');
    expect(shotgun.levels[0]!.pellets).toBe(9);
    expect(shotgun.levels.at(-1)!.pellets).toBe(14);
    expect(shotgun.levels.at(-1)!.range / shotgun.levels[0]!.range).toBeCloseTo(1.09, 9);
    // The turn speed follows each gun's size: the pistol fastest, the rifle slowest.
    expect(weaponInfo('pistol').turnDegPerSec).toBeGreaterThan(shotgun.turnDegPerSec);
    expect(shotgun.turnDegPerSec).toBeGreaterThan(weaponInfo('rifle').turnDegPerSec);
    // The weight of the gun in the hands (B6): the soldier's move speed as the game computes it.
    for (const id of WEAPON_IDS) {
      const g = weaponInfo(id);
      const levels = { ...initialLevels(), [id]: Math.max(1, initialLevels()[id]) };
      expect(g.heldMoveSpeed, id).toBeCloseTo(computeStats(levels, undefined, id).moveSpeed, 12);
    }
    expect(weaponInfo('pistol').carryMovePct).toBe(0);
  });

  it('adds up the passive upgrades the way the game does', () => {
    const hp = passiveLevels('hp');
    expect(hp.at(-1)?.total).toBe(PASSIVES.hpPerLevel.reduce((a, b) => a + b, 0));
    expect(hp.map((r) => r.step)).toEqual([...PASSIVES.hpPerLevel]);
    expect(passiveLevels('damage').at(-1)?.total).toBeCloseTo(PASSIVES.damagePct * MAX_UPGRADE_LEVEL, 9);
    expect(passiveLevels('move').at(-1)?.total).toBeCloseTo(PASSIVES.movePct * MAX_UPGRADE_LEVEL, 9);
  });

  it('counts the XP to each level from the game’s curve', () => {
    let total = 0;
    for (const r of xpRows()) {
      expect(r.toNext).toBe(xpToNext(r.level));
      total += r.toNext;
      expect(r.total).toBe(total);
    }
  });

  it('scales the zombies of each minute by the difficulty curve', () => {
    for (const m of wikiData().difficulty) {
      const row = DIFFICULTY[m.minute];
      expect(m.walker.hp).toBeCloseTo(WALKER.hp * (row?.hpMul ?? NaN), 9);
      expect(m.spitter.damage).toBeCloseTo(SPITTER.damage * (row?.damageMul ?? NaN), 9);
    }
  });

  it('lists every enemy, the new zombies included, with the game’s own values (0.8v)', () => {
    const d = wikiData();
    expect(d.enemies.map((e) => e.id)).toEqual(['walker', 'spitter', 'runner', 'exploder', 'tank', 'boss']);
    for (const e of d.enemies) {
      expect(e.hp).toBe(ENEMIES[e.id].hp);
      expect(e.stopsRounds).toBe(ENEMIES[e.id].stopsRounds);
    }
    expect(d.version).toBe(GAME_VERSION);
    expect(d.rerollsPerRun).toBe(REROLL.perRun);
    expect(d.attachments).toEqual([
      { id: 'dualPistols', ...ATTACHMENTS.dualPistols },
      { id: 'militaryDrum', ...ATTACHMENTS.militaryDrum },
      { id: 'speedloader', ...ATTACHMENTS.speedloader },
      { id: 'revive', ...ATTACHMENTS.revive },
      { id: 'explosiveBullets', ...ATTACHMENTS.explosiveBullets },
      { id: 'napalm', ...ATTACHMENTS.napalm },
    ]);
  });

  it('scales the new zombies as the game spawns them: the Runner’s speed and the Tank’s stay as they are', () => {
    for (const m of wikiData().difficulty) {
      const row = DIFFICULTY[m.minute]!;
      expect(m.runner.hp).toBeCloseTo(ENEMIES.runner.hp * row.hpMul, 9);
      expect(m.runner.speed).toBe(ENEMIES.runner.speed);
      expect(m.exploder.damage).toBeCloseTo(ENEMIES.exploder.damage * row.damageMul, 9);
      expect(m.exploder.speed).toBeCloseTo(ENEMIES.exploder.speed * row.speedMul, 9);
      // The Tank grows in health and damage (Y5), never in speed.
      expect(scaledEnemy('tank', row)).toEqual({
        hp: ENEMIES.tank.hp * row.hpMul,
        damage: ENEMIES.tank.damage * row.damageMul,
        speed: ENEMIES.tank.speed,
      });
    }
  });

  it('gives Piercing to the rifle, the minigun and each shotgun pellet (beta 1.1), never the pistol or the area guns, one zombie a level', () => {
    const rows = pierceLevels();
    expect(rows).toHaveLength(MAX_UPGRADE_LEVEL);
    rows.forEach((r, i) => {
      expect(r.highCaliber).toBe((i + 1) * PASSIVES.piercePerLevel);
      expect(r.shotgun).toBe((i + 1) * PASSIVES.piercePerLevel);
      expect(r.areaGuns).toBe(0);
      expect(r.pistol).toBe(0);
    });
  });

  it('works out the sniper\u2019s own piercing with the card, up to the limit and into damage past it (B1)', () => {
    const rows = sniperPierce();
    expect(rows).toHaveLength(MAX_UPGRADE_LEVEL);
    rows.forEach((r) => {
      r.cells.forEach((c, k) => {
        const total = r.level + SNIPER_PIERCE_CARD_LEVELS[k]! * PASSIVES.piercePerLevel;
        expect(c.pierce, `sniper ${r.level}, card ${SNIPER_PIERCE_CARD_LEVELS[k]}`).toBe(Math.min(PIERCE.max, total));
        expect(c.damagePct).toBeCloseTo(Math.max(0, total - PIERCE.max) * PIERCE.overflowDamagePct, 9);
      });
    });
  });

  it('describes the guns of beta 1.2 from the game\u2019s own numbers', () => {
    const d = wikiData();
    const gun = (id: WeaponId) => d.weapons.find((g) => g.id === id)!;
    expect(gun('sniper').pierce).toBe(WEAPONS.sniper.pierce);
    expect(gun('sniper').levels.map((l) => l.pierce)).toEqual(gun('sniper').levels.map((l) => l.level));
    expect(gun('rocket').blast).toEqual(WEAPONS.rocket.blast);
    expect(gun('rocket').levels[0]!.blastRadius).toBeCloseTo(WEAPONS.rocket.blast!.radius, 9);
    expect(gun('rocket').levels.at(-1)!.blastRadius).toBeGreaterThan(gun('rocket').levels[0]!.blastRadius);
    const f = WEAPONS.flamethrower;
    expect(gun('flamethrower').tankLitres).toBeCloseTo(f.magazine * f.fuelPerShot, 9);
    expect(gun('flamethrower').levels[0]!.burnPerSec).toBeCloseTo((f.damage * f.flame!.burnTickShare) / f.flame!.burnTickSec, 9);
    // A burst of flame scorches a zombie once, however many puffs reach it: its puffs do not multiply the damage.
    expect(gun('flamethrower').levels[0]!.damagePerShot).toBeCloseTo(f.damage, 9);
    expect(gun('flamethrower').levels[0]!.burstDps).toBeCloseTo(f.damage * f.fireRate, 9);
    for (const id of ['pistol', 'rifle', 'shotgun', 'minigun'] as const) {
      expect(gun(id).levels.every((l) => l.blastRadius === 0 && l.burnPerSec === 0), id).toBe(true);
    }
    expect(d.explosiveBullets).toEqual(EXPLOSIVE_BULLETS);
    expect(d.napalm).toEqual(NAPALM);
  });

  it('lists the beta 1.1 passives the way the game adds them up (A2–A4)', () => {
    const range = passiveLevels('range');
    expect(range.at(-1)?.total).toBeCloseTo(PASSIVES.rangePct * MAX_UPGRADE_LEVEL, 9);
    expect(range.at(-1)?.value).toBeCloseTo(WEAPONS.pistol.range * (1 + PASSIVES.rangePct * MAX_UPGRADE_LEVEL), 9);
    const crit = passiveLevels('crit');
    expect(crit.at(-1)?.total).toBeCloseTo(PASSIVES.critPct * MAX_UPGRADE_LEVEL, 9);
    expect(crit.at(-1)?.value).toBeCloseTo(PLAYER.critChance + PASSIVES.critPct * MAX_UPGRADE_LEVEL, 9);
    const dodge = passiveLevels('dodge');
    expect(dodge.at(-1)?.total).toBeCloseTo(PASSIVES.dodgePct * MAX_UPGRADE_LEVEL, 9);
    expect(dodge.at(-1)?.value).toBeCloseTo(PLAYER.dodge + PASSIVES.dodgePct * MAX_UPGRADE_LEVEL, 9);
  });

  it('works out the Speedloader on the shotgun and reads the other beta 1.1 numbers from the game', () => {
    const d = wikiData();
    expect(d.speedloader.shellSec).toBeCloseTo(WEAPONS.shotgun.reloadSec, 9);
    expect(d.speedloader.shellSecWith).toBeCloseTo(WEAPONS.shotgun.reloadSec * (1 - SPEEDLOADER.reloadCut), 9);
    expect(d.speedloader.tubeSecWith).toBeCloseTo(d.speedloader.shellSecWith * WEAPONS.shotgun.magazine, 9);
    expect(d.revive).toEqual(REVIVE);
    expect(d.crit).toEqual({ base: PLAYER.critChance, multiplier: CRIT.multiplier, orbXp: CRIT.orbXp, full: PLAYER.critChance + PASSIVES.critPct * MAX_UPGRADE_LEVEL });
    expect(d.dodge).toEqual({ base: PLAYER.dodge, unavoidable: DODGE.unavoidable });
  });

  it('deals the dual pistols from their level, with the pistol in the hands or put away', () => {
    expect(dealScenario('start').pool).not.toContain('attachment:dualPistols');
    expect(dealScenario('newGun').pool).toContain('attachment:dualPistols');
    expect(dealScenario('gunOwned', 'rifle').pool).toContain('attachment:dualPistols');
  });

  it('measures the bounded city', () => {
    const m = mapInfo();
    expect(m.chunksPerSide).toBe(2 * MAP.chunkRadius + 1);
    expect(m.side).toBe(m.chunksPerSide * m.chunkSize);
    expect(m.blocks.reduce((a, b) => a + b.share, 0)).toBeCloseTo(1, 12);
  });
});

describe('wiki document', () => {
  const docs = LANGS.map((lang) => wikiDocument(lang, META));

  it('has no empty text in any language', () => {
    for (const d of docs) for (const t of docTexts(d)) expect(t.trim()).not.toBe('');
  });

  it('keeps the same sections, blocks and tables in every language', () => {
    const [first, ...rest] = docs.map(docShape);
    for (const shape of rest) expect(shape).toEqual(first);
  });

  it('gives every table row as many cells as the table has columns', () => {
    for (const d of docs) {
      for (const s of d.sections) {
        for (const b of s.blocks) {
          if (b.type !== 'table') continue;
          expect(b.widths).toHaveLength(b.head.length);
          expect(b.align).toHaveLength(b.head.length);
          for (const row of b.rows) expect(row).toHaveLength(b.head.length);
        }
      }
    }
  });

  it('colours cells only with the game’s palette', () => {
    for (const d of docs)
      for (const s of d.sections)
        for (const b of s.blocks)
          if (b.type === 'table')
            for (const c of b.rows.flat()) if (typeof c !== 'string' && c.color) expect(UI).toHaveProperty(c.color);
  });

  it('writes the English wiki in English', () => {
    const en = docs[LANGS.indexOf('en')] as WikiDoc;
    for (const t of docTexts(en)) expect(t, t).not.toMatch(TURKISH_ONLY);
  });

  it('writes numbers the language’s way', () => {
    expect(wikiEn.num(1234.5, 1)).toBe('1,234.5');
    expect(wikiTr.num(1234.5, 1)).toBe('1.234,5');
    expect(wikiEn.pct(0.153)).toBe('15.3%');
    expect(wikiTr.pct(0.153)).toBe('%15,3');
    expect(wikiEn.clock(600)).toBe('10:00');
  });

  it('puts the page number where the layout expects it', () => {
    for (const d of docs) expect(d.pageLabel).toContain('{n}');
  });
});
