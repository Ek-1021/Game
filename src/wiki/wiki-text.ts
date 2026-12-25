/**
 * The wiki's own words (W5) in every language of the game. Names that the
 * game already has (cards, rarities, guns, zombies, loot, maps) come from the
 * game's strings instead (src/config/strings), so the wiki and the game never
 * disagree. English defines the shape; Turkish must match it
 * (tests/wiki/wiki.test.ts). Numbers arrive as numbers and are written the
 * language's way here.
 */
import type { DrawnKind } from '../sim/city-layout';
import type { PassiveId } from './wiki-data';

const pctEn = (v: number): string => `${num(v * 100, 1, 'en-US')}%`;
const pctTr = (v: number): string => `%${num(v * 100, 1, 'tr-TR')}`;
const num = (v: number, digits: number, locale: string): string =>
  v.toLocaleString(locale, { maximumFractionDigits: digits });
const n = (v: number, digits = 2): string => num(v, digits, 'en-US');
const nTr = (v: number, digits = 2): string => num(v, digits, 'tr-TR');
/** A signed share, for bonuses that may be zero. */
/** A share with its sign: +25%, −75% (a true minus, as the game writes it), 0%. */
const signedEn = (v: number): string => (v === 0 ? '0%' : v > 0 ? `+${pctEn(v)}` : `\u2212${pctEn(-v)}`);
const signedTr = (v: number): string => (v === 0 ? '%0' : v > 0 ? `+${pctTr(v)}` : `\u2212${pctTr(-v)}`);
const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

export const wikiEn = {
  locale: 'en-US',
  num: n,
  pct: pctEn,
  signedPct: signedEn,
  clock,
  /** Names joined the language's way: "A, B and C". */
  list: (items: readonly string[]): string =>
    items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`,
  subtitle: 'Game Wiki',
  generated: (date: string, commit: string, version: string): string =>
    `Built from the code of game version ${version} on ${date} (commit ${commit}).`,
  /** The game's version on the cover. */
  versionLabel: (version: string): string => `Version ${version}`,
  tocTitle: 'Contents',
  footer: 'SON NÖBET · Game Wiki',
  /** The page number line; the layout puts the number in place of {n}. */
  page: 'Page {n}',
  none: 'none yet',
  yes: 'Yes',
  no: 'No',
  units: {
    perSec: (v: number): string => `${n(v)}/s`,
    metres: (v: number): string => `${n(v, 1)} m`,
    metresPerSec: (v: number): string => `${n(v, 2)} m/s`,
    seconds: (v: number): string => `${n(v, 2)} s`,
    secondsRange: (a: number, b: number): string => `${n(a, 0)}–${n(b, 0)} s`,
    metresRange: (a: number, b: number): string => `${n(a, 1)}–${n(b, 1)} m`,
    rounds: (v: number): string => `${n(v, 0)} rounds`,
    rockets: (v: number): string => `${n(v, 0)} ${v === 1 ? 'rocket' : 'rockets'}`,
    times: (v: number): string => `×${n(v, 2)}`,
    squareMetres: (v: number): string => `${n(v, 0)} m²`,
    degPerSec: (v: number): string => `${n(v, 0)}°/s`,
    count: (v: number): string => n(v, 0),
  },

  overview: {
    title: 'Overview',
    goal: (bossClock: string): string =>
      `The soldier has to hold out until dawn. At ${bossClock} the Giant comes; defeat it and the night is won. Zombies come from every side, more and stronger as the minutes pass. Each one killed drops XP; every level up deals three cards to choose from.`,
    survivorTitle: 'The soldier at the start',
    maxHp: 'Max health',
    moveSpeed: 'Move speed',
    pickupRadius: 'Orbs are pulled in from',
    iframes: 'Safe time after a hit',
    dodge: 'Chance to dodge a blow',
    crit: 'Chance of a critical hit',
    bossTime: 'The Giant arrives at',
    startGun: 'Starting gun',
  },

  rarity: {
    title: 'Rarities and odds',
    intro:
      'Every level-up card has a rarity, and a card’s weight in the draw comes from its rarity: the higher the weight, the more often it comes. One card weighs less: a new gun for a slot already taken (see Carrying guns). Three cards are drawn one at a time by weight, and a card never comes twice in one deal. When fewer than three upgrades are left to raise, the empty places become one First Aid card.',
    tableHead: ['Rarity', 'Weight', 'Cards'],
    emptyNote: (rarities: string): string => `${rarities}: no card yet, kept for the guns and upgrades still to come.`,
    oddsTitle: 'Odds in a deal',
    oddsIntro:
      'How likely a card is depends on which cards are in the draw at that moment. The tables below come from the game’s own deal: every order in which the cards can be drawn was worked out, with its chance. They hold while no upgrade has reached its top level; a maxed upgrade leaves the draw and every other card comes a little more often.',
    scenario: {
      start: (unlock: number): string => `Start of the run (levels 1–${unlock - 1}, pistol in hand)`,
      newGun: (unlock: number): string => `From level ${unlock} on, before taking a heavy gun or the dual pistols (pistol in hand)`,
      gunOwned: (gun: string): string => `With the ${gun} owned (either gun in hand): every other heavy gun’s card would replace it`,
    },
    cardHead: ['Card', 'Rarity', 'Chance to be dealt'],
    rarityHead: ['Rarity', 'At least one card of it'],
  },

  cards: {
    title: 'Level-up cards',
    intro: (max: number): string =>
      `Each upgrade goes up to level ${max}. Every gun owned gets upgrade cards, in the hands or put away; a card for the gun put away says where it is, and the gun comes out at its new level. A gun thrown away gets none until it is taken again. The text below is the text on the cards.`,
    levelHead: ['Level reached', 'What the card says'],
    says: 'What the card says',
    kindRarity: (kind: string, rarity: string): string => `${kind} · ${rarity}`,
    startsAt: 'Starts at level',
    when: 'Comes up',
    newGunWhen: (unlock: number, slot: string, fullWeight: number): string =>
      `from level ${unlock} on, while this gun is not owned. It goes in the ${slot}; if that slot holds another gun, the card says which, comes ${pctEn(1 - fullWeight)} less often, and taking it asks first whether to throw that gun away.`,
    healWhen: 'only when fewer than three upgrades are left to raise',
    pistolWhen: 'The soldier starts the run with it, at level 1.',
    piercingWhen: (guns: string, not: string): string =>
      `Comes up only once a gun it works with is owned: ${guns}. It does nothing for ${not}.`,
    rerollTitle: 'Rerolling the cards',
    reroll: (n: number): string =>
      `Each run has ${n} rerolls. The round arrow button under the cards (or R on a keyboard) deals three new cards by the same rules, so a card may come back. A reroll used is gone for the run.`,
    attachmentWhen: (level: number, gun: string): string => `from level ${level} on, while the ${gun} is owned (in the hands or put away), until it is taken`,
    attachmentWhenAny: (level: number): string =>
      `from level ${level} on, whatever guns are owned, until it is taken; once used it never comes again in that run`,
    takes: 'Taken',
    takesOnce: 'once, for good; it has no levels',
    dualHow: (side: number): string =>
      `A second pistol in the left hand, with its own magazine, reload and fire timing; the two fire in turn, half a shot apart. In auto aim the right pistol shoots the nearest zombie and the left one the next nearest; with one zombie in view both shoot it. Each shot starts ${n(side, 2)} m to its own side. With the rifle out, both pistols wait in thigh holsters and keep their rounds.`,
    drumHow: (from: number, to: number): string =>
      `A round drum under the Assault Rifle in place of its magazine: ${n(from, 0)} rounds become ${n(to, 0)}, and the reload takes as long as before. If the rifle is thrown away the drum is kept, resting, and works again once the rifle is taken back.`,
    speedloaderHow: (cut: number, shell: number, shellWith: number, tube: number, tubeWith: number): string =>
      `Cuts the combat shotgun’s loading time by ${pctEn(cut)}: one shell takes ${n(shellWith, 2)} s instead of ${n(shell, 2)} s, a full tube ${n(tubeWith, 1)} s instead of ${n(tube, 1)} s. The tube’s size, the damage and the fire rate stay as they are. If the shotgun is thrown away it is kept, resting, and works again once the shotgun is taken back.`,
    reviveHow: (hp: number, sec: number): string =>
      `When health reaches zero, the soldier gets back up with ${n(hp, 0)} health (never more than his max health) and cannot be hurt for ${n(sec, 0)} s, a green glow around him; then everything is as before. It works once: after that the card never comes again in that run.`,
    explosiveHow: (share: number, radius: number, edge: number): string =>
      `A zombie a sniper round kills bursts: every other zombie within ${n(radius, 1)} m of it takes ${pctEn(share)} of the blow that killed it at the middle, ${pctEn(edge)} of that at the edge, and is pushed away. A round that pierces on bursts every zombie it kills. A zombie the burst itself kills does not burst in turn. Each blow of the burst rolls its own critical hit. The burst never harms the soldier. If the sniper rifle is thrown away it is kept, resting, and works again once the sniper rifle is taken back.`,
    napalmHow: (sec: number, tick: number, share: number): string =>
      `Every rocket’s burst leaves fire over the burst’s whole area for ${n(sec, 0)} s. Every ${n(tick, 1)} s each zombie standing in it loses ${pctEn(share)} of the rocket’s damage, ${pctEn((share * sec) / tick)} of it over the whole fire for a zombie that stays in it. Fires that overlap each burn. A fire’s bites are never critical hits, and fire never harms the soldier. If the rocket launcher is thrown away it is kept, resting, and works again once the rocket launcher is taken back.`,
  },

  weapons: {
    title: 'Weapons',
    intro:
      'Each gun levels up on its own and starts at level 1. Percentages are added up first and applied once to the gun’s base value; the passive cards, the supply boosts and the cheats join the same sum.',
    damage: 'Damage',
    damagePerPellet: 'Damage a pellet',
    pellets: 'Pellets a shot',
    pelletsValue: (pellets: number, spread: number): string => `${n(pellets, 0)}, over a ${n(spread, 0)}° cone`,
    fireRate: 'Fire rate',
    range: 'Range',
    magazine: 'Magazine',
    reload: 'Reload (automatic, upgrades do not change it)',
    reloadShells: 'Loading one shell (automatic, upgrades do not change it)',
    bulletSpeed: 'Bullet speed',
    rocketSpeed: 'Rocket speed',
    flameSpeed: 'Flame speed',
    rocketDamage: 'Damage at the middle of the burst',
    flameDamage: 'Damage a burst, to each zombie it reaches',
    blast: 'Burst',
    blastValue: (radius: number, edge: number): string => `${n(radius, 1)} m round where the rocket strikes; ${pctEn(edge)} of the damage at its edge`,
    flames: 'Flames',
    flamesValue: (puffs: number, spread: number, r0: number, r1: number): string =>
      `${n(puffs, 0)} puffs a burst over a ${n(spread, 0)}° cone, each ${n(r0 * 2, 1)} m across at the nozzle and ${n(r1 * 2, 1)} m at the end`,
    burn: 'Burn',
    burnValue: (sec: number, tick: number, share: number): string =>
      `${n(sec, 0)} s, ${pctEn(share)} of the burst’s damage every ${n(tick, 1)} s (${pctEn((share * sec) / tick)} in all); it does not stack`,
    tank: 'Fuel tank',
    tankValue: (litres: number, perShot: number, bursts: number): string => `${n(litres, 0)} L, ${n(perShot, 2)} L a burst (${n(bursts, 0)} bursts)`,
    refuel: 'Refuelling (automatic, upgrades do not change it)',
    ownPierce: 'Its own piercing',
    ownPierceValue: (first: number): string =>
      `passes through ${n(first, 0)} ${first === 1 ? 'zombie' : 'zombies'} at level 1, one more with each level (see Piercing)`,
    turnSpeed: 'Turn speed onto a new target',
    heldMove: 'The soldier’s move speed with it in the hands',
    heldMoveValue: (speed: string, pct: number): string => (pct === 0 ? `${speed} (no slowdown)` : `${speed} (${signedEn(pct)})`),
    piercing: 'Piercing',
    piercingWorks: (works: boolean): string => (works ? 'works (a high-calibre gun)' : 'does not work'),
    howToGet: 'How to get it',
    slot: 'Slot',
    slotName: { light: 'light slot', heavy: 'heavy slot' },
    pistolGet: 'In the hands from the start.',
    cardGet: (unlock: number, rarity: string): string => `On a ${rarity} card, from level ${unlock} on; it comes into the hands at level 1.`,
    levelHead: ['Level', 'Damage bonus', 'Fire rate bonus', 'Damage', 'Fire rate', 'Damage/s'],
    pelletLevelHead: ['Level', 'Damage bonus', 'Pellet damage', 'Pellets', 'Shot damage', 'Range', 'Damage/s'],
    sniperLevelHead: ['Level', 'Damage bonus', 'Fire rate bonus', 'Damage', 'Fire rate', 'Range', 'Passes through', 'Damage/s'],
    rocketLevelHead: ['Level', 'Damage bonus', 'Damage', 'Burst radius', 'Fire rate', 'Damage/s'],
    flameLevelHead: ['Level', 'Damage bonus', 'Fire rate bonus', 'Burst damage', 'Burn a second', 'Fire rate', 'Damage/s'],
    rocketHow:
      'The rocket bursts on the first zombie it strikes, on a wall, on the crate, or at the end of its range. Every zombie the burst reaches takes the damage, the most at its middle and less towards its edge, and is pushed away from the middle. The Tank and the Giant take the burst like any other zombie. The burst never harms the soldier.',
    flameHow:
      'Each burst sends its puffs of flame over the cone; a puff grows as it flies, passes through zombies and stops at a wall. Every zombie a burst’s puffs touch is scorched once for that burst, however many reach it, and set burning. A zombie that is scorched again while it burns starts its burn over, at the larger of the two bites. When the tank runs dry it is refilled at once, on its own.',
    shellsHow:
      'It is loaded one shell at a time. In auto aim it loads until the tube is full and then fires. In manual aim, pressing fire stops the loading and fires the shells already in; the loading starts again when the tube runs dry.',
    dpsNote:
      'Damage/s is damage × pellets × fire rate while the magazine or the tank lasts, on one zombie, with every round striking and none losing damage to distance; reloading is not counted. For the rocket launcher it is the damage at a burst’s middle to one zombie, every zombie in the burst taking its own share; for the flamethrower, the bursts’ damage to one zombie, the burn not counted.',
    carryTitle: 'Carrying guns',
    carry: (fullWeight: number, light: string, heavy: string): string =>
      `The soldier carries two guns at most: one light gun (${light}) and one heavy gun (${heavy}). A new gun’s card still comes when its slot is taken, ${pctEn(1 - fullWeight)} less often, and says which gun it would replace. Picking it asks first, with the two guns side by side; yes throws the old gun away. The thrown-away gun’s own levels are lost: taken again, it starts at level 1. Its attachment and the upgrades that act on it (Piercing) are kept, resting, and work again when the gun comes back. The soldier’s own upgrades (damage, attack speed, health and the others) never change. On a keyboard, 1 takes out the light gun, 2 the heavy one and Q the other one.`,
    turnTitle: 'Turn speed',
    turn: (base: number, order: string): string =>
      `When a zombie dies the gun turns onto the next one and fires once it points at it. The turn rate starts from ${n(base, 0)}°/s and depends on the gun’s size and weight; from the fastest to the slowest: ${order}. The stats screen shows it, and the cheats can raise or lower it.`,
    weightTitle: 'Weight',
    weight: (base: string): string =>
      `The gun in the hands slows the soldier by its weight. With the pistol he moves at ${base}, as if he carried nothing; every other gun takes a share of that away, shown with each gun above, and the bigger and heavier the gun the larger the share. The share joins the Move card and the cheats in the same sum. Only the gun in the hands counts, so taking out the pistol makes him faster at once. The stats screen shows it under move speed as Weight.`,
    falloffTitle: 'Damage over distance',
    falloff: (atMax: number): string =>
      `Every round and puff of flame loses a little damage as it flies: it strikes for its full damage at the muzzle and ${pctEn(atMax)} less at the end of the gun’s range, evenly in between. The rocket is the exception: it bursts for its full damage however far it flew. A puff scorches for what it had left where it reached the zombie. Nothing goes farther than its range. A burn’s and a fire’s bites lose nothing to distance.`,
  },

  passives: {
    title: 'Passive upgrades',
    intro: 'Passive cards raise one value of the survivor for the rest of the run, whatever gun is in the hands.',
    name: {
      damage: 'Damage',
      attackSpeed: 'Attack speed',
      hp: 'Health',
      move: 'Move speed',
      pickup: 'Pickup range',
      xpGain: 'XP gain',
      regen: 'Regeneration',
      range: 'Range',
      crit: 'Critical hit',
      dodge: 'Dodge',
    } satisfies Record<PassiveId, string>,
    valueHead: {
      damage: 'Pistol damage',
      attackSpeed: 'Pistol fire rate',
      hp: 'Max health',
      move: 'Move speed',
      pickup: 'Orbs pulled in from',
      xpGain: 'XP per orb',
      regen: 'Health a second',
      range: 'Pistol range',
      crit: 'Crit chance',
      dodge: 'Dodge chance',
    } satisfies Record<PassiveId, string>,
    head: (value: string): string[] => ['Level', 'This level', 'Total', value],
    hpNote: 'A health card also heals by the amount it adds.',
    xpGainNote: (night: number): string =>
      `Every orb’s XP is multiplied by this. At night the night’s ${pctEn(night)} is added to it, as one sum.`,
    regenNote: (pause: number): string =>
      `Health comes back a little every moment, never above the max. It stops for ${n(pause, 0)} s after each hit, so it helps between fights, not in the middle of one.`,
    rangeNote:
      'Every gun’s range grows by the same share, added to the gun’s own range bonus; a round still loses its damage over distance up to the new range.',
    critNote: (base: number): string =>
      `Each card adds points to the chance, on top of the ${pctEn(base)} the soldier starts with. See Dodging and critical hits.`,
    dodgeNote: (base: number): string =>
      `Each card adds points to the chance, on top of the ${pctEn(base)} the soldier starts with. See Dodging and critical hits.`,
    pierceTitle: 'Piercing',
    pierceHead: (rounds: string, shotgun: string, area: string, pistol: string): string[] => [
      'Level',
      `Passed through: ${rounds}`,
      `${shotgun}, each pellet`,
      area,
      pistol,
    ],
    pierceNote:
      'A round hits every zombie it passes through for full damage, never the same one twice, and still ends at the gun’s range, on a wall or on a crate. Each pellet of a shotgun shot pierces on its own. The Tank and the Giant stop it. The rocket launcher and the flamethrower strike an area, so the card does nothing for them.',
    sniperPierceTitle: 'The sniper rifle’s piercing',
    sniperPierce: (max: number, pct: number): string =>
      `The sniper rifle pierces on its own: its round passes through one zombie at level 1 and one more with each of its levels. The Piercing card adds its zombies to these. A round passes through ${n(max, 0)} zombies at most; for the sniper rifle every one beyond that adds ${pctEn(pct)} to its damage instead, in the same sum as every damage bonus. In the table, the share in brackets is that damage added.`,
    sniperPierceHead: (cards: readonly number[]): string[] => ['Sniper level', ...cards.map((c) => (c === 0 ? 'No card' : `Piercing ${n(c, 0)}`))],
    sniperPierceCell: (pierce: number, damagePct: number): string => (damagePct > 0 ? `${n(pierce, 0)} (+${pctEn(damagePct)})` : n(pierce, 0)),
  },

  combat: {
    title: 'Dodging and critical hits',
    dodgeTitle: 'Dodging',
    dodge: (base: number): string =>
      `Every blow that would hurt the soldier first rolls against his dodge chance (${pctEn(base)} at the start; the Dodge card raises it). A dodge means no damage at all and no safe time after it, so the next blow rolls again; a dodged spit flies on past him. A blow that is not dodged does its full damage. With Extra info on, DODGE shows above the soldier.`,
    dodgeable: 'Can be dodged',
    dodgeableList: 'a zombie’s strike from close by (the Giant’s too) and a spitter’s spit',
    unavoidable: 'Cannot be dodged',
    unavoidableList: 'the Tank’s ground slam and an Exploder’s blast, which hit an area',
    critTitle: 'Critical hits',
    crit: (base: number, mult: number): string =>
      `Every blow rolls on its own (${pctEn(base)} at the start; the Critical hit card raises it): each round and each pellet of a shotgun shot every time it strikes a zombie or a crate, each zombie or crate a burst catches, and each zombie a burst of flame scorches. A critical hit does ${n(mult, 0)} times the damage the blow would do there: after every bonus (cards, supply boosts, cheats) and after the loss over distance. A burn’s and a fire’s bites are never critical. With Extra info on, it shows as a bigger orange number.`,
  },

  xp: {
    title: 'XP and levels',
    critOrbs: (mult: number, base: number, full: number): string =>
      `Some zombies leave a bigger, orange orb instead of the green one, with ${n(mult, 0)} times the XP. A zombie killed by a critical hit always leaves one. Any other zombie leaves one as often as the soldier’s chance of a critical hit says: ${pctEn(base)} at the start, ${pctEn(full)} with the Critical hit card at its highest level.`,
    intro: (walker: number, spitter: number, base: number, step: number): string =>
      `A killed walker drops ${n(walker, 0)} XP and a spitter ${n(spitter, 0)}; the Giant drops none. The first level takes ${n(base, 0)} XP and every level after it takes ${n(step, 0)} more.`,
    head: ['Level', 'XP to the next level', 'XP from the start'],
  },

  enemies: {
    title: 'Enemies',
    head: ['Enemy', 'Health', 'Speed', 'Damage', 'Between attacks', 'XP'],
    walker: 'Walks up to the soldier and strikes from close by.',
    spitter: (min: number, max: number, fire: number, speed: number, reach: number): string =>
      `Keeps ${n(min, 1)}–${n(max, 1)} m away and spits from ${n(fire, 1)} m; the spit flies ${n(speed, 0)} m/s and reaches ${n(reach, 1)} m.`,
    runner: (speed: number, topPlayer: number): string =>
      `Gallops on all fours at ${n(speed, 1)} m/s, faster than the soldier can ever run (${n(topPlayer, 1)} m/s with move speed at its top level), and springs at him as it strikes. Little health; the curve raises its health and damage but not its speed.`,
    exploder: (radius: number, cap: number): string =>
      `No melee: it bursts when the soldier comes within reach, and when it is shot dead. The blast hits the soldier within ${n(radius, 1)} m and never the other zombies; it never takes more than ${pctEn(cap)} of his max health, so one blast from full health never kills. Bursting by itself it leaves no XP.`,
    tank: (radius: number, crack: number, alive: number): string =>
      `The slowest walk and attack. It raises both fists, then slams them into the ground in front of it even if the soldier steps away; everything within ${n(radius, 1)} m of the slam is hit, and the crack stays ${n(crack, 1)} s. It cannot be pushed back. The curve raises its health and damage like the others’, never its speed; at most ${n(alive, 0)} live at once.`,
    boss: (clock: string): string =>
      `Comes at ${clock}. It cannot be pushed back and does not grow with time, but it is made stronger than a Tank ever gets: no Tank reaches its health or its damage, on any difficulty. Defeating it wins the night.`,
    scalingNote: (names: string): string => `The values above are the values at the start for ${names}; they rise with the difficulty curve.`,
    roundsNote: (names: string): string => `Rounds stop in ${names}, Piercing or not.`,
  },

  difficulty: {
    title: 'Difficulty curve',
    intro:
      'The night grows harder minute by minute, one more way at a time, and never in a jump: through each minute the game moves smoothly from one row to the next. First the zombies’ health rises, then their numbers too, then their speed, then their damage; from there everything keeps rising until the Giant.',
    head: ['Minute', 'Health', 'Damage', 'Speed', 'Alive at once', 'Arrivals/s', 'Spitters', 'Wave'],
    enemyTitle: 'Zombies at the start of each minute',
    enemyHead: ['Minute', 'Walker health', 'Walker damage', 'Walker speed', 'Spitter health', 'Spitter damage'],
    surgeNote: (second: number, radius: number): string =>
      `Wave: at second ${n(second, 0)} of every minute a ring of zombies rises from the ground ${n(radius, 0)} m around the soldier.`,
    bossNote: (clock: string, alive: number, perSec: number, share: number): string =>
      `From ${clock}, while the Giant lives, the trickle keeps ${n(alive, 0)} zombies alive at once, ${n(perSec, 1)} arrivals a second, ${pctEn(share)} of them spitters.`,
    speedNote: (player: number, runner: string): string =>
      `The soldier walks ${n(player, 1)} m/s: even at the top of the curve every zombie but the ${runner} stays slower than him.`,
    newTitle: 'The new zombies by minute',
    newHead: ['Minute', 'Runners', 'Runner health', 'Exploders', 'Blast', 'Tanks', 'Tank health'],
    newNote: (alive: number): string =>
      `The shares are of the zombies that arrive; the rest are walkers. At most ${n(alive, 0)} Tanks live at once. The blast is before the cap on the soldier’s max health. The wave at second 30 is walkers and spitters only.`,
    normalNote: 'These tables are for Normal; the other difficulties multiply them (see Difficulties and the night).',
  },

  modes: {
    title: 'Difficulties and the night',
    intro:
      'In the standard run PLAY leads to the characters: for now the soldier, with his starting gun and weapon set. CHOOSE MAP goes on to the maps. Under a map, CUSTOMIZE opens its options: the time (day or night), one of four difficulties, and the supply crates. They are kept for every run until changed, and they hold from the start of a run to its end, on top of the difficulty curve.',
    head: ['Difficulty', 'Health', 'Damage', 'Attack speed', 'Move speed', 'Numbers'],
    speedNote: (names: string): string =>
      `The move speed column leaves the ${names} alone: the Runner already outruns the soldier, and the slow ones stay slow, so everything but the Runner can still be outrun on Nightmare.`,
    bossNote: 'The Giant is the strongest zombie on every difficulty.',
    nightTitle: 'The night',
    nightIntro:
      'By day the sun is out, the street lamps are off and the whole street is in view. At night the soldier sees only a cone ahead, tinted like a torch; the sides and the back are dark, and the zombies there are not drawn at all. What shines by itself still shows in the dark: muzzle flashes, XP orbs, acid spit, street lamps, the crates’ beacons. Walls do not cut the sight.',
    xpBonus: 'Extra XP per orb',
    cone: 'Cone of sight',
    coneValue: (deg: number, range: number): string => `${n(deg, 0)}°, ${n(range, 0)} m`,
    sense: 'Seen all round within',
    scan: 'Auto aim scan',
    scanValue: (half: number, rate: number): string => `±${n(half, 0)}° of the walk, ${n(rate, 1)} rad/s`,
    hurtTurn: 'Turn toward a hit from the dark',
    hurtTurnValue: (rate: number, sec: number): string => `${n(rate, 0)} rad/s, held ${n(sec, 0)} s`,
    aimNote:
      'Auto aim fires only at zombies in sight. With none in the cone, the soldier sweeps slowly left and right of the way he walked; hit from out of sight, he turns toward the blow and fires. With manual aim the cone follows the aim, or the walk.',
  },

  crates: {
    title: 'Supply crates',
    intro:
      'A military supply crate drops near the soldier now and then. Shoot it open, then walk over the loot to take it. Only one of these is out at a time.',
    camp: (hp: number): string =>
      `Three more stand in the army camp from the start of every run, and what is in them never changes: two hold a level-up, one a medkit. They are tougher (${n(hp, 0)} health) and do not come back. The map shows where they are.`,
    first: 'First crate',
    next: 'Next crate',
    nextValue: (a: number, b: number): string => `${n(a, 0)}–${n(b, 0)} s after the last one broke`,
    distance: 'Drops this far from the soldier',
    health: 'Crate health',
    pickup: 'Loot is taken from',
    lootHead: ['Loot', 'Rarity', 'Chance', 'What it gives'],
    heal: (fraction: number): string => `Heals ${pctEn(fraction)} of max health.`,
    magnet: 'Every XP orb on the map flies to the soldier, through walls, cars and crates. It stays on the ground while no orb is out.',
    freeze: (sec: number): string =>
      `Every zombie stops where it is for ${n(sec, 0)} s: it neither walks, strikes nor spits, and it can be hurt all the while. The clock runs on.`,
    levelUp: 'One level, whatever the XP bar holds.',
    gun: 'A gun the soldier does not have yet, whatever his level; the rarer its card, the rarer here. It goes into the hands at level 1. If its slot is taken, the game asks first which one to keep.',
    boost: (pct: number, sec: number, what: string): string => `${what} +${pctEn(pct)} for ${n(sec, 0)} s.`,
    boostNote: 'Taking the same boost again starts its time over.',
    damage: 'Damage',
    fireRate: 'Fire rate',
    xpGain: 'XP gain',
    ownTitle: 'Your own crates',
    ownIntro: (rates: readonly number[], durations: readonly number[]): string =>
      `Under a map, CUSTOMIZE sets the crates of a custom run: how often they drop (${n(Math.min(...rates), 1)} to ${n(Math.max(...rates), 1)} times the usual), how long a boost or the freeze lasts (${n(Math.min(...durations), 1)} to ${n(Math.max(...durations), 1)} times), and the rarity of each loot, from Never to Common. The chance beside each loot follows. With anything but the usual crates a run earns no achievements.`,
  },

  challenges: {
    title: 'Challenges',
    intro:
      'PLAY leads two ways: the standard run, and the challenges. A challenge is the same game under rules of its own. Character, map, difficulty, time of day and crates come with it, so there is nothing to set up: read its rules and start. TRY AGAIN starts the same challenge over.',
    head: ['Starts with', 'Difficulty', 'Time', 'Danger', 'To win'],
    danger: (v: number, of: number): string => `${n(v, 0)}/${n(of, 0)}`,
  },

  saves: {
    title: 'Saves, statistics and the camera',
    slots: (slots: number): string =>
      `There are ${n(slots, 0)} saves on this device. Each has its own achievements, its own statistics and one unfinished run; the settings are shared. The button in the corner of the main menu names the save in use and opens the others, where a save can also be erased.`,
    auto: (sec: number): string =>
      `The game saves by itself: at every pause, at every choice of a card, when the page is left, and every ${n(sec, 0)} seconds in between. SAVE AND QUIT in the pause menu leads to the main menu, where CONTINUE opens the run paused, just as it was. A run that is won or lost cannot be continued, and a new run takes the place of the unfinished one, after a question.`,
    stats: 'CAREER in the main menu holds the achievements and the statistics: playtime, runs, wins, the best of a single run, kills of every zombie and more, over all runs of the save. Each of the two pages is reset on its own. With Cheats on, a run adds only its playtime.',
    zoom: (min: number, max: number): string =>
      `Camera zoom, in the settings, goes from ${n(min * 100, 0)}% to ${n(max * 100, 0)}%. Closer in, zombies still come from as far away as usual; farther out, they come from beyond the wider view.`,
  },

  achievements: {
    title: 'Achievements',
    intro: (all: number, secret: number): string =>
      `${n(all, 0)} achievements, listed under CAREER in the main menu; ${n(secret, 0)} of them are secret until they are earned. They are kept in the save in use, and RESET ACHIEVEMENTS at the end of the list clears them. Where the game shows what share of all players has one, it counts each player once, by a random number and nothing else.`,
    head: ['Achievement', 'How it is earned'],
    offNote: 'A run with Cheats on, or with crates of your own, earns none. What it had earned before Cheats came on stays.',
  },

  map: {
    title: 'The map',
    intro:
      'The city is a square held by invisible walls. The streets go on beyond them to look at, but nothing walks or appears there; zombies, XP orbs and the soldier stay inside, and bullets fly over the wall. Every run builds a new city from the same parts, and every run begins somewhere else in it.',
    name: (name: string): string => `Its name on the maps screen: ${name}.`,
    side: 'One side',
    area: 'Area',
    chunks: 'Parts',
    chunksValue: (perSide: number, size: number): string => `${perSide} × ${perSide}, ${size} m each`,
    cross: 'Walking straight across',
    crossValue: (sec: number): string => `about ${n(sec, 0)} s`,
    blockHead: ['Kind of block', 'Share of the city'],
    block: {
      buildings: 'Buildings and streets',
      park: 'Park',
      plaza: 'Plaza with a fountain',
      parking: 'Parking lot',
      rubble: 'Ruins',
    } satisfies Record<DrawnKind, string>,
    places: 'The army’s last posts',
    placesNote: (checkpoints: number): string =>
      `Besides these blocks, the army left its mark on every city, in other streets each run: one camp and ${n(checkpoints, 0)} road checkpoints. The camp closes off four blocks and the streets between them, and never lies next to where the run begins. Behind its wall stand the headquarters and the soldiers’ tents, battle tanks and armoured carriers, a field hospital, and a helicopter that never took off again. There is a gate on each side and a breach in each wall, and the zombies use them too. A checkpoint closes a road with tank traps, concrete and an armoured vehicle, but there is always a way through on foot. Concrete, sandbags and vehicles stop bullets and zombies alike; the light towers show the way at night.`,
    screen: 'The map can be opened during a run with M or the small button under the pause button. It shows the city from above with the soldier, the supply crates, the camp and the checkpoints on it, but no zombies; the game stands still meanwhile.',
  },

  cheats: {
    title: 'Cheats',
    intro:
      'Settings, at the very bottom: Cheats, Yes. The pause menu then gets a CHEATS button. The cheats come in three groups that open and close with a tap on their title: Character, Game, Zombies. Each + adds one step and each − takes one back; a value may go below zero. Held down, a + or − keeps stepping: after a short wait a few steps a second, then faster.',
    characterTitle: 'Character',
    head: ['Cheat', 'One step', 'Limit'],
    level: 'Level',
    levelStep: '+ one level; − takes back the last level and its card',
    levelLimit: 'Level 1',
    pctLimit: (max: number): string => `±${pctEn(max)}`,
    flatLimit: (max: number): string => `±${n(max, 0)}`,
    floorNote: (fireFloor: number, hpFloor: number, turnFloor: number, rangeFloor: number): string =>
      `Whatever the cheats, damage and move speed never go below zero, fire rate never below ${pctEn(fireFloor)} of the gun’s base, turn speed never below ${pctEn(turnFloor)}, range never below ${pctEn(rangeFloor)} and max health never below ${n(hpFloor, 0)}. Crit and dodge chances stay between 0% and 100%.`,
    chanceStep: (step: number): string => `±${n(step * 100, 0)} points of the chance`,
    chanceLimit: (max: number): string => `±${n(max * 100, 0)} points`,
    toggles: 'Switches: God mode, Endless magazine. FILL HEALTH fills health at once.',
    guns: 'Guns: + GET opens every gun; a tap gives that gun at level 1, straight into the hands. If its slot holds another gun, it first asks whether to throw that one away, with the two side by side. A gun already owned is faded and cannot be picked.',
    attachments:
      'Attachments: + GET opens every attachment; a tap fits it at once. One already fitted is faded; one whose gun is not owned is locked until that gun is taken; a Revive already used cannot be taken again.',
    regenStep: (v: number): string => `±${n(v, 1)} health a second`,
    gameTitle: 'Game',
    gameSpeed: (values: string): string => `Game speed: ${values}. The game runs faster with the same rules.`,
    crateRate: (step: number, min: number, max: number): string =>
      `Crate frequency: ±${pctEn(step)} a step, from ×${n(min, 2)} to ×${n(max, 0)} of the usual.`,
    loot: 'Loot: + DROP opens everything a crate can hold; a tap leaves one at the soldier’s feet, taken as soon as the game goes on.',
    zombiesTitle: 'Zombies',
    zombies: (step: number, max: number, hpFloor: number, damageFloor: number): string =>
      `Each zombie has its own group: health, damage, move speed and attack speed, ±${pctEn(step)} a step up to +${pctEn(max)}. Health and attack speed go down to ${signedEn(hpFloor)} (a zombie must still die and still strike), damage and speed down to ${signedEn(damageFloor)}. A change reaches the zombies already out there too. The Exploder has no attack speed: it does not strike, it bursts.`,
    specials: (step: number, min: number, max: number): string =>
      `Each kind’s own cheat. Runner, Stealth: while it runs it is all but see-through, only its outline faintly showing, until it attacks. Exploder, One-shot blast: its blast kills whatever the health (god mode still holds). Tank, Slam area, and Spitter, Spit speed: ±${pctEn(step)} a step, from ×${n(min, 2)} to ×${n(max, 0)}.`,
    offNote: 'With Cheats set back to No, the cheats stop working, but levels and guns taken with them stay.',
  },
};

export type WikiText = typeof wikiEn;

export const wikiTr: WikiText = {
  locale: 'tr-TR',
  num: nTr,
  pct: pctTr,
  signedPct: signedTr,
  clock,
  list: (items: readonly string[]): string =>
    items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ve ${items.at(-1)}`,
  subtitle: 'Oyun Rehberi',
  generated: (date: string, commit: string, version: string): string =>
    `Oyunun ${version} sürümünün kodundan ${date} tarihinde üretildi (kod kaydı ${commit}).`,
  versionLabel: (version: string): string => `Sürüm ${version}`,
  tocTitle: 'İçindekiler',
  footer: 'SON NÖBET · Oyun Rehberi',
  page: 'Sayfa {n}',
  none: 'henüz yok',
  yes: 'Evet',
  no: 'Hayır',
  units: {
    perSec: (v: number): string => `${nTr(v)}/sn`,
    metres: (v: number): string => `${nTr(v, 1)} m`,
    metresPerSec: (v: number): string => `${nTr(v, 2)} m/sn`,
    seconds: (v: number): string => `${nTr(v, 2)} sn`,
    secondsRange: (a: number, b: number): string => `${nTr(a, 0)}–${nTr(b, 0)} sn`,
    metresRange: (a: number, b: number): string => `${nTr(a, 1)}–${nTr(b, 1)} m`,
    rounds: (v: number): string => `${nTr(v, 0)} mermi`,
    rockets: (v: number): string => `${nTr(v, 0)} roket`,
    times: (v: number): string => `×${nTr(v, 2)}`,
    squareMetres: (v: number): string => `${nTr(v, 0)} m²`,
    degPerSec: (v: number): string => `${nTr(v, 0)}°/sn`,
    count: (v: number): string => nTr(v, 0),
  },

  overview: {
    title: 'Genel bakış',
    goal: (bossClock: string): string =>
      `Asker şafağa kadar dayanmalı. Saat ${bossClock} olunca Dev gelir; onu yenince gece kazanılır. Zombiler her yandan gelir, dakikalar geçtikçe hem çoğalır hem güçlenir. Ölen her zombi XP bırakır; her seviye atlayışta seçmek için üç kart gelir.`,
    survivorTitle: 'Başlangıçta asker',
    maxHp: 'Maksimum can',
    moveSpeed: 'Hareket hızı',
    pickupRadius: 'Kürelerin çekildiği mesafe',
    iframes: 'Hasar aldıktan sonra korunma süresi',
    dodge: 'Bir darbeden kaçınma şansı',
    crit: 'Kritik vuruş şansı',
    bossTime: 'Dev’in gelişi',
    startGun: 'Başlangıç silahı',
  },

  rarity: {
    title: 'Nadirlikler ve olasılıklar',
    intro:
      'Seviye atlayınca gelen her kartın bir nadirliği vardır ve kartın çekilişteki ağırlığı nadirliğinden gelir: ağırlık ne kadar yüksekse kart o kadar sık gelir. Bir kart daha hafiftir: yuvası dolu yeni bir silahın kartı (bkz. Silah taşıma). Üç kart ağırlıklarına göre tek tek çekilir ve bir çekilişte aynı kart iki kez gelmez. Yükseltilecek geliştirme üçten azsa boş kalan yerlere tek bir İlk Yardım kartı gelir.',
    tableHead: ['Nadirlik', 'Ağırlık', 'Kartlar'],
    emptyNote: (rarities: string): string => `${rarities}: henüz kart yok, sonra gelecek silah ve geliştirmelere ayrıldı.`,
    oddsTitle: 'Bir çekilişteki olasılıklar',
    oddsIntro:
      'Bir kartın gelme şansı, o an çekilişte hangi kartların olduğuna bağlıdır. Aşağıdaki tablolar oyunun kendi çekiliş kodundan çıkarıldı: kartların çekilebileceği her sıra, şansıyla birlikte tek tek hesaplandı. Hiçbir geliştirme en üst seviyeye ulaşmamışken geçerlidir; en üst seviyedeki geliştirme çekilişten çıkar ve diğer kartlar biraz daha sık gelir.',
    scenario: {
      start: (unlock: number): string => `Oyunun başı (1–${unlock - 1}. seviye, elde tabanca)`,
      newGun: (unlock: number): string => `${unlock}. seviyeden sonra, ağır silah ve çift tabanca alınmadan (elde tabanca)`,
      gunOwned: (gun: string): string => `${gun} alındıktan sonra (elde hangi silah olursa olsun): diğer her ağır silahın kartı onun yerine geçer`,
    },
    cardHead: ['Kart', 'Nadirlik', 'Gelme şansı'],
    rarityHead: ['Nadirlik', 'O nadirlikten en az bir kart'],
  },

  cards: {
    title: 'Seviye atlama kartları',
    intro: (max: number): string =>
      `Her geliştirme ${max}. seviyeye kadar çıkar. Sahip olunan her silahın geliştirme kartı gelir, elde olsun olmasın; kılıftaki silahın kartında silahın nerede olduğu yazar, silah ele alınınca yeni seviyesiyle gelir. Atılan silahın kartı, silah yeniden alınana kadar gelmez. Aşağıdaki yazılar kartların üstünde yazanlardır.`,
    levelHead: ['Ulaşılan seviye', 'Kartta yazan'],
    says: 'Kartta yazan',
    kindRarity: (kind: string, rarity: string): string => `${kind} · ${rarity}`,
    startsAt: 'Başladığı seviye',
    when: 'Ne zaman gelir',
    newGunWhen: (unlock: number, slot: string, fullWeight: number): string =>
      `${unlock}. seviyeden itibaren, bu silah alınmamışken. Girdiği yer: ${slot}. O yuvada başka bir silah varsa kart hangisi olduğunu yazar, ${pctTr(1 - fullWeight)} daha seyrek gelir ve alınırken önce o silahın atılıp atılmayacağı sorulur.`,
    healWhen: 'yalnızca yükseltilecek geliştirme üçten az kaldığında',
    pistolWhen: 'Asker oyuna onunla, 1. seviyede başlar.',
    piercingWhen: (guns: string, not: string): string => `Yalnızca işlediği bir silah alındıktan sonra gelir: ${guns}. ${not} için işe yaramaz.`,
    rerollTitle: 'Kartları yenileme',
    reroll: (n: number): string =>
      `Her oyunda ${nTr(n, 0)} yenileme hakkı vardır. Kartların altındaki dairesel oklu düğme (klavyede R) aynı kurallarla üç yeni kart çeker, yani aynı kart yeniden gelebilir. Kullanılan hak o oyun için gider.`,
    attachmentWhen: (level: number, gun: string): string => `${level}. seviyeden itibaren, ${gun} askerdeyken (elde ya da üstte), alınana kadar`,
    attachmentWhenAny: (level: number): string =>
      `${level}. seviyeden itibaren, hangi silahlar olursa olsun, alınana kadar; bir kez kullanılınca o oyunda bir daha gelmez`,
    takes: 'Alınır',
    takesOnce: 'bir kez, kalıcı olarak; seviyesi yoktur',
    dualHow: (side: number): string =>
      `Sol elde kendi şarjörü, dolumu ve atış zamanlaması olan ikinci bir tabanca. İkisi yarım atış arayla sırayla ateş eder. Otomatik nişanda sağ tabanca en yakın zombiye, sol tabanca ikinci en yakına ateş eder; görüşte tek zombi varsa ikisi de ona ateş eder. Her atış kendi yanında ${nTr(side, 2)} m’den başlar. Tüfek elindeyken iki tabanca uyluk kılıflarında bekler ve mermilerini korur.`,
    drumHow: (from: number, to: number): string =>
      `Piyade Tüfeği’nin şarjörünün yerine altına takılan yuvarlak bir tambur: ${nTr(from, 0)} mermi ${nTr(to, 0)} olur, dolum süresi değişmez. Tüfek atılırsa tambur saklanır, bekler ve tüfek yeniden alınınca yine çalışır.`,
    speedloaderHow: (cut: number, shell: number, shellWith: number, tube: number, tubeWith: number): string =>
      `Pompalının doldurma süresini ${pctTr(cut)} kısaltır: bir fişek ${nTr(shell, 2)} sn yerine ${nTr(shellWith, 2)} sn, dolu bir hazne ${nTr(tube, 1)} sn yerine ${nTr(tubeWith, 1)} sn sürer. Haznenin büyüklüğü, hasar ve atış hızı değişmez. Pompalı atılırsa saklanır, bekler ve pompalı yeniden alınınca yine çalışır.`,
    reviveHow: (hp: number, sec: number): string =>
      `Can sıfıra inince asker ${nTr(hp, 0)} canla ayağa kalkar (maksimum canından fazla değil) ve ${nTr(sec, 0)} sn boyunca hasar almaz, çevresinde yeşil bir ışık olur; sonra her şey eskisi gibidir. Bir kez işe yarar: ondan sonra kart o oyunda bir daha gelmez.`,
    explosiveHow: (share: number, radius: number, edge: number): string =>
      `Nişancı tüfeği mermisinin öldürdüğü zombi patlar: ${nTr(radius, 1)} m içindeki diğer her zombi, onu öldüren darbenin ortada ${pctTr(share)} kadarını, kenarda bunun ${pctTr(edge)} kadarını alır ve dışarı itilir. Delip geçen mermi, öldürdüğü her zombiyi patlatır. Patlamanın kendisinin öldürdüğü zombi ayrıca patlamaz. Patlamanın her darbesi ayrı ayrı kritik zarı atar. Patlama askere hiç zarar vermez. Nişancı tüfeği atılırsa saklanır, bekler ve nişancı tüfeği yeniden alınınca yine çalışır.`,
    napalmHow: (sec: number, tick: number, share: number): string =>
      `Her roketin patlaması, patlama alanının tamamında ${nTr(sec, 0)} sn yanan bir ateş bırakır. Ateşin içinde duran her zombi her ${nTr(tick, 1)} sn’de roket hasarının ${pctTr(share)} kadarını kaybeder; ateş boyunca içinde kalan zombi bunun ${pctTr((share * sec) / tick)} kadarını. Üst üste binen ateşlerin her biri ayrı yakar. Ateşin ısırıkları hiç kritik olmaz ve ateş askere hiç zarar vermez. Roketatar atılırsa saklanır, bekler ve roketatar yeniden alınınca yine çalışır.`,
  },

  weapons: {
    title: 'Silahlar',
    intro:
      'Her silah kendi seviyesiyle ilerler ve 1. seviyeden başlar. Yüzdeler önce toplanır, sonra silahın taban değerine bir kez uygulanır; pasif kartlar, sandık güçlendirmeleri ve hileler de aynı toplama katılır.',
    damage: 'Hasar',
    damagePerPellet: 'Saçma başına hasar',
    pellets: 'Atış başına saçma',
    pelletsValue: (pellets: number, spread: number): string => `${nTr(pellets, 0)}, ${nTr(spread, 0)}° bir koniye yayılır`,
    fireRate: 'Atış hızı',
    range: 'Menzil',
    magazine: 'Şarjör',
    reload: 'Şarjör değiştirme (kendiliğinden, geliştirmeler değiştirmez)',
    reloadShells: 'Bir fişek doldurma (kendiliğinden, geliştirmeler değiştirmez)',
    bulletSpeed: 'Mermi hızı',
    rocketSpeed: 'Roket hızı',
    flameSpeed: 'Alev hızı',
    rocketDamage: 'Patlamanın ortasındaki hasar',
    flameDamage: 'Bir alev atışının ulaştığı her zombiye hasarı',
    blast: 'Patlama',
    blastValue: (radius: number, edge: number): string => `roketin çarptığı yerin ${nTr(radius, 1)} m çevresi; kenarında hasarın ${pctTr(edge)} kadarı`,
    flames: 'Alevler',
    flamesValue: (puffs: number, spread: number, r0: number, r1: number): string =>
      `atış başına ${nTr(puffs, 0)} alev topu, ${nTr(spread, 0)}° bir koniye yayılır; her biri namluda ${nTr(r0 * 2, 1)} m, menzilin sonunda ${nTr(r1 * 2, 1)} m genişliğinde`,
    burn: 'Yanma',
    burnValue: (sec: number, tick: number, share: number): string =>
      `${nTr(sec, 0)} sn, her ${nTr(tick, 1)} sn’de atış hasarının ${pctTr(share)} kadarı (toplam ${pctTr((share * sec) / tick)}); birikmez`,
    tank: 'Yakıt deposu',
    tankValue: (litres: number, perShot: number, bursts: number): string => `${nTr(litres, 0)} L, atış başına ${nTr(perShot, 2)} L (${nTr(bursts, 0)} atış)`,
    refuel: 'Depo doldurma (kendiliğinden, geliştirmeler değiştirmez)',
    ownPierce: 'Kendi delmesi',
    ownPierceValue: (first: number): string => `1. seviyede ${nTr(first, 0)} zombinin içinden geçer, her seviyede bir fazlası (bkz. Delme)`,
    turnSpeed: 'Yeni hedefe dönüş hızı',
    heldMove: 'Eldeyken askerin hareket hızı',
    heldMoveValue: (speed: string, pct: number): string => (pct === 0 ? `${speed} (yavaşlatmaz)` : `${speed} (${signedTr(pct)})`),
    piercing: 'Delme',
    piercingWorks: (works: boolean): string => (works ? 'işler (yüksek kalibreli)' : 'işlemez'),
    howToGet: 'Nasıl edinilir',
    slot: 'Yuva',
    slotName: { light: 'hafif silah yuvası', heavy: 'ağır silah yuvası' },
    pistolGet: 'Oyunun başından beri elde.',
    cardGet: (unlock: number, rarity: string): string => `${rarity} bir kartla, ${unlock}. seviyeden itibaren; 1. seviyede ele gelir.`,
    levelHead: ['Seviye', 'Hasar artışı', 'Atış hızı artışı', 'Hasar', 'Atış hızı', 'Hasar/sn'],
    pelletLevelHead: ['Seviye', 'Hasar artışı', 'Saçma hasarı', 'Saçma sayısı', 'Atış hasarı', 'Menzil', 'Hasar/sn'],
    sniperLevelHead: ['Seviye', 'Hasar artışı', 'Atış hızı artışı', 'Hasar', 'Atış hızı', 'Menzil', 'İçinden geçtiği', 'Hasar/sn'],
    rocketLevelHead: ['Seviye', 'Hasar artışı', 'Hasar', 'Patlama yarıçapı', 'Atış hızı', 'Hasar/sn'],
    flameLevelHead: ['Seviye', 'Hasar artışı', 'Atış hızı artışı', 'Atış hasarı', 'Saniyede yanma', 'Atış hızı', 'Hasar/sn'],
    rocketHow:
      'Roket çarptığı ilk zombide, duvarda, sandıkta ya da menzilinin sonunda patlar. Patlamanın ulaştığı her zombi hasarı alır, en çoğunu ortada, kenara doğru daha azını, ve ortadan dışarı itilir. Azman ve Dev de patlamayı diğer zombiler gibi alır. Patlama askere hiç zarar vermez.',
    flameHow:
      'Her atış alev toplarını koniye yayar; top uçtukça büyür, zombilerin içinden geçer ve duvarda durur. Bir atışın toplarının değdiği her zombi, kaç top ulaşırsa ulaşsın o atış için bir kez yanar ve tutuşur. Yanarken yeniden alev alan zombinin yanması baştan başlar, iki ısırıktan büyüğüyle. Depo boşalınca hemen, kendiliğinden doldurulur.',
    shellsHow:
      'Fişekler tek tek doldurulur. Otomatik nişanda tüp dolana kadar doldurur, sonra ateş eder. Manuel nişanda ateşe basınca dolum durur ve içerideki fişeklerle ateş eder; tüp boşalınca dolum yeniden başlar.',
    dpsNote:
      'Hasar/sn, şarjör ya da depo bitene kadar tek bir zombiye hasar × saçma sayısı × atış hızıdır; her merminin isabet ettiği ve mesafeden hasar kaybetmediği varsayılır. Dolum süresi sayılmadı. Roketatarda bir patlamanın ortasında tek bir zombiye verdiği hasardır, patlamadaki her zombi kendi payını alır; alev makinesinde atışların tek bir zombiye verdiği hasardır, yanma sayılmadı.',
    carryTitle: 'Silah taşıma',
    carry: (fullWeight: number, light: string, heavy: string): string =>
      `Asker en fazla iki silah taşır: bir hafif silah (${light}) ve bir ağır silah (${heavy}). Yuvası dolu olsa da yeni silahın kartı gelir; ${pctTr(1 - fullWeight)} daha seyrek gelir ve hangi silahın yerine geçeceğini yazar. Seçince önce iki silahı yan yana gösteren bir soru açılır; Evet eski silahı atar. Atılan silahın kendi seviyeleri silinir: yeniden alınırsa 1. seviyeden başlar. Eklentisi ve ona işleyen geliştirmeler (Delme) saklanır, bekler ve silah geri gelince yine çalışır. Askerin kendi geliştirmeleri (hasar, saldırı hızı, can ve diğerleri) hiç değişmez. Klavyede 1 hafif silahı, 2 ağır silahı, Q diğerini ele alır.`,
    turnTitle: 'Dönüş hızı',
    turn: (base: number, order: string): string =>
      `Bir zombi ölünce silah bir sonrakine döner ve ona doğrulunca ateş eder. Dönüş hızı ${nTr(base, 0)}°/sn’den başlar ve silahın büyüklüğüne ve ağırlığına göre değişir; en hızlıdan en yavaşa: ${order}. İstatistik ekranında görünür; hilelerle artırılıp azaltılabilir.`,
    weightTitle: 'Ağırlık',
    weight: (base: string): string =>
      `Eldeki silah, ağırlığı kadar askeri yavaşlatır. Tabancayla hiçbir şey taşımıyormuş gibi ${base} hızla yürür; diğer her silah bunun bir payını alır, payı yukarıda her silahın yanında yazar ve silah büyüdükçe, ağırlaştıkça pay da büyür. Bu pay, Hareket kartı ve hilelerle aynı toplama girer. Yalnızca eldeki silah sayılır; tabancayı ele alınca asker hemen hızlanır. İstatistik ekranında hareket hızının altında Ağırlık olarak görünür.`,
    falloffTitle: 'Mesafeyle hasar',
    falloff: (atMax: number): string =>
      `Her mermi ve alev topu uçtukça biraz hasar kaybeder: namluda tam hasarla vurur, silahın menzilinin sonunda ${pctTr(atMax)} daha az; arada eşit olarak azalır. Roket bunun dışındadır: ne kadar uçarsa uçsun tam hasarıyla patlar. Alev topu, zombiye ulaştığı yerde kalan hasarla yakar. Hiçbiri menzilinden öteye gitmez. Yanmanın ve ateşin ısırıkları mesafeyle hasar kaybetmez.`,
  },

  passives: {
    title: 'Pasif geliştirmeler',
    intro: 'Pasif kartlar, eldeki silah hangisi olursa olsun, askerin bir değerini oyunun sonuna kadar artırır.',
    name: {
      damage: 'Hasar',
      attackSpeed: 'Saldırı hızı',
      hp: 'Can',
      move: 'Hareket hızı',
      pickup: 'Toplama menzili',
      xpGain: 'XP kazancı',
      regen: 'Yenilenme',
      range: 'Menzil',
      crit: 'Kritik vuruş',
      dodge: 'Kaçınma',
    },
    valueHead: {
      damage: 'Tabanca hasarı',
      attackSpeed: 'Tabanca atış hızı',
      hp: 'Maksimum can',
      move: 'Hareket hızı',
      pickup: 'Kürelerin çekildiği mesafe',
      xpGain: 'Küre başına XP',
      regen: 'Saniyede can',
      range: 'Tabanca menzili',
      crit: 'Kritik şansı',
      dodge: 'Kaçınma şansı',
    },
    head: (value: string): string[] => ['Seviye', 'Bu seviye', 'Toplam', value],
    hpNote: 'Can kartı, eklediği kadar canı da doldurur.',
    xpGainNote: (night: number): string =>
      `Her kürenin XP’si bununla çarpılır. Gece, gecenin ${pctTr(night)} artışı buna eklenir, ikisi tek bir toplam olur.`,
    regenNote: (pause: number): string =>
      `Can her an biraz geri gelir, maksimumu hiç geçmez. Her darbeden sonra ${nTr(pause, 0)} sn durur; yani çatışmanın ortasında değil, çatışmalar arasında işe yarar.`,
    rangeNote:
      'Her silahın menzili aynı oranda artar; bu, silahın kendi menzil artışına eklenir. Mermi yeni menzilin sonuna kadar yine mesafeyle hasar kaybeder.',
    critNote: (base: number): string =>
      `Her kart, askerin başta sahip olduğu ${pctTr(base)} şansın üstüne puan ekler. Ayrıntı: Kaçınma ve kritik vuruş.`,
    dodgeNote: (base: number): string =>
      `Her kart, askerin başta sahip olduğu ${pctTr(base)} şansın üstüne puan ekler. Ayrıntı: Kaçınma ve kritik vuruş.`,
    pierceTitle: 'Delme',
    pierceHead: (rounds: string, shotgun: string, area: string, pistol: string): string[] => [
      'Seviye',
      `İçinden geçilen: ${rounds}`,
      `${shotgun}, her saçma`,
      area,
      pistol,
    ],
    pierceNote:
      'Mermi içinden geçtiği her zombiye tam hasar verir, aynı zombiye iki kez değmez, yine de silahın menzilinin sonunda, duvarda ya da sandıkta durur. Pompalı atışının her saçması ayrı ayrı deler. Azman ve Dev mermiyi durdurur. Roketatar ve alev makinesi alana vurduğu için kart onlarda işe yaramaz.',
    sniperPierceTitle: 'Nişancı tüfeğinin delmesi',
    sniperPierce: (max: number, pct: number): string =>
      `Nişancı tüfeği kendiliğinden deler: mermisi 1. seviyede bir zombinin içinden geçer, her seviyesinde bir fazlasının. Delme kartı kendi zombilerini bunlara ekler. Bir mermi en çok ${nTr(max, 0)} zombinin içinden geçer; nişancı tüfeğinde bunun ötesindeki her biri, delme yerine hasarına ${pctTr(pct)} ekler, bütün hasar artışlarıyla aynı toplamda. Tabloda parantez içindeki pay, eklenen bu hasardır.`,
    sniperPierceHead: (cards: readonly number[]): string[] => ['Nişancı tüfeğinin seviyesi', ...cards.map((c) => (c === 0 ? 'Kartsız' : `Delme ${nTr(c, 0)}`))],
    sniperPierceCell: (pierce: number, damagePct: number): string => (damagePct > 0 ? `${nTr(pierce, 0)} (+${pctTr(damagePct)})` : nTr(pierce, 0)),
  },

  combat: {
    title: 'Kaçınma ve kritik vuruş',
    dodgeTitle: 'Kaçınma',
    dodge: (base: number): string =>
      `Askere hasar verecek her darbe önce onun kaçınma şansına karşı zar atar (başta ${pctTr(base)}; Kaçınma kartı artırır). Kaçınınca hiç hasar alınmaz ve ardından korunma süresi başlamaz, yani sonraki darbe yine zar atar; kaçınılan tükürük askerin yanından geçip uçmaya devam eder. Kaçınılamayan darbe tam hasarını verir. Ek bilgi açıkken askerin üstünde KAÇINDI yazar.`,
    dodgeable: 'Kaçınılabilir',
    dodgeableList: 'bir zombinin yakından vuruşu (Dev’inki de) ve Tükürgen’in tükürüğü',
    unavoidable: 'Kaçınılamaz',
    unavoidableList: 'alana vuran Azman’ın yer yumruğu ve Patlayan’ın patlaması',
    critTitle: 'Kritik vuruş',
    crit: (base: number, mult: number): string =>
      `Her darbe ayrı ayrı zar atar (başta ${pctTr(base)}; Kritik vuruş kartı artırır): her mermi ve pompalı atışının her saçması bir zombiye ya da sandığa her değişinde, bir patlamanın yakaladığı her zombi ya da sandık, bir alev atışının yaktığı her zombi. Kritik vuruş, darbenin orada vereceği hasarın ${nTr(mult, 0)} katını verir: bütün artışlardan (kartlar, sandık güçlendirmeleri, hileler) ve mesafeyle hasar kaybından sonra. Yanmanın ve ateşin ısırıkları hiç kritik olmaz. Ek bilgi açıkken daha büyük, turuncu bir sayı olarak görünür.`,
  },

  xp: {
    title: 'XP ve seviyeler',
    critOrbs: (mult: number, base: number, full: number): string =>
      `Bazı zombiler yeşil küre yerine daha büyük, turuncu bir küre bırakır; içinde ${nTr(mult, 0)} kat XP vardır. Kritik vuruşla ölen zombi onu her zaman bırakır. Başka türlü ölen zombi, askerin kritik vuruş şansı kadar ihtimalle bırakır: başta ${pctTr(base)}, Kritik vuruş kartının son seviyesinde ${pctTr(full)}.`,
    intro: (walker: number, spitter: number, base: number, step: number): string =>
      `Ölen bir Yürüyen ${nTr(walker, 0)}, bir Tükürgen ${nTr(spitter, 0)} XP bırakır; Dev XP bırakmaz. İlk seviye için ${nTr(base, 0)} XP gerekir, sonraki her seviye ${nTr(step, 0)} XP daha fazlasını ister.`,
    head: ['Seviye', 'Sonraki seviyeye XP', 'Baştan beri XP'],
  },

  enemies: {
    title: 'Düşmanlar',
    head: ['Düşman', 'Can', 'Hız', 'Hasar', 'Saldırı arası', 'XP'],
    walker: 'Askere yürüyerek yaklaşır ve yakından vurur.',
    spitter: (min: number, max: number, fire: number, speed: number, reach: number): string =>
      `${nTr(min, 1)}–${nTr(max, 1)} m uzakta durur ve ${nTr(fire, 1)} m’den tükürür; tükürük saniyede ${nTr(speed, 0)} m gider, ${nTr(reach, 1)} m’ye kadar ulaşır.`,
    runner: (speed: number, topPlayer: number): string =>
      `Dört ayak üstünde saniyede ${nTr(speed, 1)} m dörtnala koşar, askerin ulaşabileceği en yüksek hızdan (hareket hızı en üst seviyedeyken ${nTr(topPlayer, 1)} m/sn) hızlıdır ve saldırırken üstüne atılır. Canı azdır; zorluk eğrisi canını ve hasarını artırır, hızını artırmaz.`,
    exploder: (radius: number, cap: number): string =>
      `Yakın saldırısı yoktur: asker yanına girince ya da vurulup ölünce patlar. Patlama askeri ${nTr(radius, 1)} m içinde vurur, diğer zombilere dokunmaz; askerin maksimum canının ${pctTr(cap)} kadarından fazlasını hiçbir zaman almaz, yani can doluyken tek patlama öldürmez. Kendiliğinden patlarsa XP bırakmaz.`,
    tank: (radius: number, crack: number, alive: number): string =>
      `En yavaş yürüyen ve en yavaş saldıran zombidir. İki yumruğunu kaldırır, asker uzaklaşsa bile önüne vurur; vurduğu yerin ${nTr(radius, 1)} m çevresindeki her şey hasar alır, yerdeki çatlak ${nTr(crack, 1)} sn kalır. Geri itilemez. Zorluk eğrisi canını ve hasarını diğerleri gibi artırır, hızını hiç artırmaz; aynı anda en fazla ${nTr(alive, 0)} tane olur.`,
    boss: (clock: string): string =>
      `Saat ${clock} olunca gelir. Geri itilemez ve zamanla güçlenmez, ama hiçbir Azman’ın ulaşamayacağı kadar güçlü yapılmıştır: hiçbir zorlukta hiçbir Azman onun canına ya da hasarına varmaz. Onu yenmek geceyi kazandırır.`,
    scalingNote: (names: string): string => `${names} için yukarıda yazılanlar başlangıç değerleridir; zorluk eğrisiyle artarlar.`,
    roundsNote: (names: string): string => `Mermi, Delme olsa da olmasa da ${names} içinde durur.`,
  },

  difficulty: {
    title: 'Zorluk eğrisi',
    intro:
      'Gece dakika dakika zorlaşır, her seferinde bir yönden daha, ama hiçbir zaman birden değil: oyun her dakikanın içinde bir satırdan ötekine yumuşakça geçer. Önce zombilerin canı artar, sonra sayıları, sonra hızları, sonra hasarları; oradan sonra her şey Dev’e kadar artmaya devam eder.',
    head: ['Dakika', 'Can', 'Hasar', 'Hız', 'Aynı anda', 'Geliş/sn', 'Tükürgen', 'Dalga'],
    enemyTitle: 'Her dakikanın başında zombiler',
    enemyHead: ['Dakika', 'Yürüyen canı', 'Yürüyen hasarı', 'Yürüyen hızı', 'Tükürgen canı', 'Tükürgen hasarı'],
    surgeNote: (second: number, radius: number): string =>
      `Dalga: her dakikanın ${nTr(second, 0)}. saniyesinde askerin ${nTr(radius, 0)} m çevresinde yerden bir halka zombi çıkar.`,
    bossNote: (clock: string, alive: number, perSec: number, share: number): string =>
      `Dev geldikten sonra (${clock}), o yaşadıkça aynı anda ${nTr(alive, 0)} zombi tutulur, saniyede ${nTr(perSec, 1)} zombi gelir ve gelenlerin ${pctTr(share)} kadarı Tükürgen’dir.`,
    speedNote: (player: number, runner: string): string =>
      `Asker saniyede ${nTr(player, 1)} m yürür: eğrinin en üstünde bile ${runner} dışındaki bütün zombiler ondan yavaştır.`,
    newTitle: 'Yeni zombiler dakika dakika',
    newHead: ['Dakika', 'Koşucu', 'Koşucu canı', 'Patlayan', 'Patlama', 'Azman', 'Azman canı'],
    newNote: (alive: number): string =>
      `Paylar gelen zombilerin payıdır; geri kalanı Yürüyen’dir. Aynı anda en fazla ${nTr(alive, 0)} Azman olur. Patlama değeri, askerin maksimum canına göre konan sınırdan öncedir. 30. saniyedeki dalga yalnızca Yürüyen ve Tükürgen’den oluşur.`,
    normalNote: 'Bu tablolar Standart zorluk içindir; diğer zorluklar bunları çarpar (bkz. Zorluklar ve gece).',
  },

  modes: {
    title: 'Zorluklar ve gece',
    intro:
      'Standart oyunda önce karakter seçilir: şimdilik asker, başlangıç silahı ve silah setiyle. HARİTA SEÇ haritalara geçer. Haritanın altındaki ÖZELLEŞTİR, onun seçeneklerini açar: zaman (gündüz ya da gece), dört zorluktan biri ve ikmal sandıkları. Değiştirilene kadar her oyunda kalırlar ve oyunun başından sonuna, zorluk eğrisinin üstüne geçerlidirler.',
    head: ['Zorluk', 'Can', 'Hasar', 'Saldırı hızı', 'Hareket hızı', 'Sayı'],
    speedNote: (names: string): string =>
      `Hareket hızı sütunu ${names} için geçerli değildir: Koşucu zaten askerden hızlıdır, yavaşlar da yavaş kalır; böylece Kâbus’ta bile Koşucu dışındaki her zombiden kaçılabilir.`,
    bossNote: 'Dev, her zorlukta en güçlü zombidir.',
    nightTitle: 'Gece',
    nightIntro:
      'Gündüz güneş tepededir, sokak lambaları söner ve bütün sokak görünür. Gece asker yalnızca önündeki, fener ışığı gibi renklenmiş bir koniyi görür; yanlar ve arka karanlıktır ve oradaki zombiler hiç çizilmez. Kendiliğinden parlayanlar karanlıkta da görünür: namlu ateşi, XP küreleri, asit tükürüğü, sokak lambaları, sandıkların işaret ışıkları. Duvarlar görüşü kesmez.',
    xpBonus: 'Küre başına ek XP',
    cone: 'Görüş konisi',
    coneValue: (deg: number, range: number): string => `${nTr(deg, 0)}°, ${nTr(range, 0)} m`,
    sense: 'Her yönde görülen mesafe',
    scan: 'Otomatik nişanın taraması',
    scanValue: (half: number, rate: number): string => `yürüyüşün ±${nTr(half, 0)}°’si, ${nTr(rate, 1)} rad/sn`,
    hurtTurn: 'Karanlıktan gelen darbeye dönüş',
    hurtTurnValue: (rate: number, sec: number): string => `${nTr(rate, 0)} rad/sn, ${nTr(sec, 0)} sn tutulur`,
    aimNote:
      'Otomatik nişan yalnızca görülen zombilere ateş eder. Konide zombi yoksa asker yürüdüğü yönün sağına soluna yavaşça bakarak tarar; görmediği yerden vurulursa darbeye döner ve ateş eder. Manuel nişanda koni nişan alınan ya da yürünen yöne bakar.',
  },

  crates: {
    title: 'İkmal sandıkları',
    intro:
      'Arada bir askerin yakınına askerî bir ikmal sandığı düşer. Ateş ederek kırılır, ganimet üstünden yürüyerek alınır. Bunlardan aynı anda yalnızca biri olur.',
    camp: (hp: number): string =>
      `Askeri kampta her oyunun başından beri üç sandık daha durur ve içlerindekiler hiç değişmez: ikisinde seviye atlama, birinde sağlık çantası. Daha sağlamdırlar (${nTr(hp, 0)} can) ve kırılınca yenisi gelmez. Yerlerini harita gösterir.`,
    first: 'İlk sandık',
    next: 'Sonraki sandık',
    nextValue: (a: number, b: number): string => `öncekinin kırılmasından ${nTr(a, 0)}–${nTr(b, 0)} sn sonra`,
    distance: 'Askere uzaklığı',
    health: 'Sandığın canı',
    pickup: 'Ganimetin alındığı mesafe',
    lootHead: ['Ganimet', 'Nadirlik', 'Şans', 'Ne verir'],
    heal: (fraction: number): string => `Maksimum canın ${pctTr(fraction)} kadarını doldurur.`,
    magnet: 'Haritadaki bütün XP küreleri duvarların, araçların ve sandıkların içinden geçerek askere uçar. Yerde küre yokken alınmaz, durur.',
    freeze: (sec: number): string =>
      `Bütün zombiler ${nTr(sec, 0)} sn oldukları yerde donar: yürümez, vurmaz, tükürmez; bu sırada vurulabilirler. Süre akmaya devam eder.`,
    levelUp: 'XP çubuğu ne kadar dolu olursa olsun bir seviye.',
    gun: 'Seviyesi ne olursa olsun askerin henüz sahip olmadığı bir silah; kartı ne kadar nadirse burada da o kadar nadirdir. 1. seviyede ele gelir. Yuvası doluysa oyun önce hangisinin kalacağını sorar.',
    boost: (pct: number, sec: number, what: string): string => `${nTr(sec, 0)} sn boyunca ${what.toLocaleLowerCase('tr-TR')} +${pctTr(pct)}.`,
    boostNote: 'Aynı güçlendirme yeniden alınırsa süresi baştan başlar.',
    damage: 'Hasar',
    fireRate: 'Atış hızı',
    xpGain: 'XP kazancı',
    ownTitle: 'Kendi sandıkların',
    ownIntro: (rates: readonly number[], durations: readonly number[]): string =>
      `Haritanın altındaki ÖZELLEŞTİR, özel bir oyunun sandıklarını ayarlar: ne sıklıkta düştükleri (her zamankinin ${nTr(Math.min(...rates), 1)}–${nTr(Math.max(...rates), 1)} katı), güçlendirme ve donmanın ne kadar sürdüğü (${nTr(Math.min(...durations), 1)}–${nTr(Math.max(...durations), 1)} katı) ve her ganimetin nadirliği (Hiç ile Sıradan arası). Her ganimetin yanındaki şans buna göre değişir. Her zamankinden farklı sandıklarla oynarken başarım kazanılmaz.`,
  },

  challenges: {
    title: 'Meydan okumalar',
    intro:
      'OYNA iki yola ayrılır: standart oyun ve meydan okumalar. Meydan okuma, aynı oyunun kendine özgü kurallarla oynanan halidir. Karakter, harita, zorluk, zaman ve sandıklar onunla hazır gelir; ayarlanacak bir şey yoktur: kurallarını oku ve başla. TEKRAR aynı meydan okumayı baştan başlatır.',
    head: ['Başlangıç silahı', 'Zorluk', 'Zaman', 'Tehlike', 'Kazanmak için'],
    danger: (v: number, of: number): string => `${nTr(v, 0)}/${nTr(of, 0)}`,
  },

  saves: {
    title: 'Kayıtlar, istatistikler ve kamera',
    slots: (slots: number): string =>
      `Bu cihazda ${nTr(slots, 0)} kayıt vardır. Her birinin başarımları, istatistikleri ve yarım kalan bir oyunu ayrıdır; ayarlar ortaktır. Ana menünün köşesindeki düğme kullanılan kaydı gösterir ve ötekileri açar; bir kayıt oradan silinebilir de.`,
    auto: (sec: number): string =>
      `Oyun kendiliğinden kaydedilir: her duraklatmada, her kart seçiminde, sayfadan çıkınca ve arada her ${nTr(sec, 0)} saniyede bir. Duraklatma menüsündeki KAYDET VE ÇIK ana menüye döner; oradaki DEVAM ET oyunu bıraktığın gibi, duraklatılmış açar. Kazanılan ya da kaybedilen oyuna dönülemez. Yeni bir oyun, sana sorduktan sonra yarım kalanın yerine geçer.`,
    stats: 'Ana menüdeki KARİYER başarımları ve istatistikleri tutar: oynama süresi, oyun sayısı, kazanılanlar, tek oyundaki en iyiler, her zombi türünden öldürülenler ve daha fazlası, o kayıttaki bütün oyunların toplamıyla. İki sayfa ayrı ayrı sıfırlanır. Hileler açıkken yalnızca oynama süresi sayılır.',
    zoom: (min: number, max: number): string =>
      `Ayarlardaki Kamera yakınlığı ${pctTr(min)} ile ${pctTr(max)} arasındadır. Yaklaşınca zombiler yine her zamanki uzaklıktan gelir; uzaklaşınca geniş görüntünün dışından gelirler.`,
  },

  achievements: {
    title: 'Başarımlar',
    intro: (all: number, secret: number): string =>
      `Ana menüdeki KARİYER ekranında ${nTr(all, 0)} başarım var; ${nTr(secret, 0)} tanesi kazanılana kadar sırdır. Kullanılan kayıtta saklanırlar, listenin sonundaki BAŞARIMLARI SIFIRLA hepsini siler. Oyun, bir başarımı oyuncuların yüzde kaçının kazandığını gösterdiğinde her oyuncuyu bir kez, yalnızca rastgele bir numarayla sayar.`,
    head: ['Başarım', 'Nasıl kazanılır'],
    offNote: 'Hileler açıkken ya da kendi sandık ayarlarınla oynanan oyunda başarım kazanılmaz. Hileler açılmadan önce kazanılanlar kalır.',
  },

  map: {
    title: 'Harita',
    intro:
      'Şehir, görünmez duvarlarla çevrili bir karedir. Sokaklar duvarın ötesinde de görünür ama orada hiçbir şey yürümez ya da ortaya çıkmaz; zombiler, XP küreleri ve asker içeride kalır, mermiler duvarın üstünden geçer. Her oyun aynı parçalardan yeni bir şehir kurar ve şehrin başka bir yerinde başlar.',
    name: (name: string): string => `Harita ekranındaki adı: ${name}.`,
    side: 'Bir kenarı',
    area: 'Alanı',
    chunks: 'Parçalar',
    chunksValue: (perSide: number, size: number): string => `${perSide} × ${perSide}, her biri ${size} m`,
    cross: 'Bir uçtan ötekine yürümek',
    crossValue: (sec: number): string => `yaklaşık ${nTr(sec, 0)} sn`,
    blockHead: ['Bölge türü', 'Şehirdeki payı'],
    block: {
      buildings: 'Binalar ve sokaklar',
      park: 'Park',
      plaza: 'Çeşmeli meydan',
      parking: 'Otopark',
      rubble: 'Yıkıntı',
    },
    places: 'Ordunun son mevzileri',
    placesNote: (checkpoints: number): string =>
      `Bu blokların dışında ordu her şehirde iz bırakmıştır, her oyunda başka sokaklarda: bir askeri yerleşke ve ${nTr(checkpoints, 0)} yol kontrol noktası. Yerleşke dört bloğu ve aralarındaki yolları kapatır, oyunun başladığı yerin hemen yanında olmaz. Duvarının arkasında karargâh ve asker çadırları, paletli ve tekerlekli zırhlı araçlar, bir sahra hastanesi ve bir daha havalanamamış bir helikopter durur. Her yanında bir kapı, her duvarında bir gedik vardır; zombiler de onları kullanır. Kontrol noktası yolu çelik engeller, beton ve zırhlı araçla kapatır, ama yaya olarak her zaman bir geçit vardır. Beton, kum torbaları ve araçlar mermiyi de zombiyi de durdurur; ışık kuleleri gece yol gösterir.`,
    screen: 'Oyun sırasında M tuşuyla ya da duraklatma düğmesinin altındaki küçük düğmeyle harita açılır. Şehri kuş bakışı gösterir; üstünde asker, ikmal sandıkları, askeri kamp ve kontrol noktaları vardır, zombiler yoktur. Bu sırada oyun durur.',
  },

  cheats: {
    title: 'Hileler',
    intro:
      'Ayarlar’ın en altında Hileler: Evet. Böylece duraklatma menüsüne HİLELER düğmesi gelir. Hileler, başlığına dokununca açılıp kapanan üç grupta durur: Karakter, Oyun, Zombiler. Her + bir adım ekler, her − bir adım geri alır; bir değer sıfırın altına da inebilir. Basılı tutulan + ya da − adım atmaya devam eder: kısa bir beklemeden sonra saniyede birkaç adım, sonra daha hızlı.',
    characterTitle: 'Karakter',
    head: ['Hile', 'Bir adım', 'Sınır'],
    level: 'Seviye',
    levelStep: '+ bir seviye; − son seviyeyi ve onun kartını geri alır',
    levelLimit: '1. seviye',
    pctLimit: (max: number): string => `±${pctTr(max)}`,
    flatLimit: (max: number): string => `±${nTr(max, 0)}`,
    floorNote: (fireFloor: number, hpFloor: number, turnFloor: number, rangeFloor: number): string =>
      `Hileler ne olursa olsun hasar ve hareket hızı sıfırın altına, atış hızı silahın taban değerinin ${pctTr(fireFloor)} kadarının altına, dönüş hızı ${pctTr(turnFloor)} altına, menzil ${pctTr(rangeFloor)} altına, maksimum can ${nTr(hpFloor, 0)} değerinin altına inmez. Kritik ve kaçınma şansı %0 ile %100 arasında kalır.`,
    chanceStep: (step: number): string => `şansa ±${nTr(step * 100, 0)} puan`,
    chanceLimit: (max: number): string => `±${nTr(max * 100, 0)} puan`,
    toggles: 'Aç/kapa hileler: Ölümsüzlük, Sınırsız mermi. CANI DOLDUR canı hemen doldurur.',
    guns: 'Silahlar: + EDİN tüm silahları açar; birine dokununca o silah 1. seviyeden doğrudan ele gelir. Yuvasında başka bir silah varsa önce, iki silahı yan yana göstererek, onun atılıp atılmayacağını sorar. Zaten sahip olunan silah soluktur ve seçilemez.',
    attachments:
      'Eklentiler: + EDİN tüm eklentileri açar; birine dokununca hemen takılır. Takılı olan soluktur; silahı alınmamış olan, o silah alınana kadar kilitlidir; kullanılmış bir Diriliş yeniden alınamaz.',
    regenStep: (v: number): string => `saniyede ±${nTr(v, 1)} can`,
    gameTitle: 'Oyun',
    gameSpeed: (values: string): string => `Oyun hızı: ${values}. Oyun aynı kurallarla daha hızlı akar.`,
    crateRate: (step: number, min: number, max: number): string =>
      `Sandık sıklığı: adım başına ±${pctTr(step)}, olağanın ×${nTr(min, 2)} katından ×${nTr(max, 0)} katına kadar.`,
    loot: 'Ganimetler: + BIRAK sandıktan çıkabilecek her şeyi açar; dokunulan ganimet askerin ayağının dibine düşer ve oyuna dönünce hemen alınır.',
    zombiesTitle: 'Zombiler',
    zombies: (step: number, max: number, hpFloor: number, damageFloor: number): string =>
      `Her zombinin kendi grubu vardır: can, hasar, hareket hızı ve saldırı hızı; adım başına ±${pctTr(step)}, en çok +${pctTr(max)}. Can ve saldırı hızı en az ${signedTr(hpFloor)} değerine (zombi hâlâ ölebilmeli ve vurabilmeli), hasar ve hız ${signedTr(damageFloor)} değerine kadar iner. Değişiklik sahadaki zombilere de hemen işler. Patlayan’ın saldırı hızı yoktur: vurmaz, patlar.`,
    specials: (step: number, min: number, max: number): string =>
      `Her türün kendi hilesi. Koşucu, Gizlilik: koşarken saldırana kadar neredeyse şeffaftır, yalnızca dış çizgisi çok hafif seçilir. Patlayan, Tek atış: patlaması can ne olursa olsun öldürür (ölümsüzlük yine korur). Azman, Yumruk alanı ve Tükürgen, Tükürük hızı: adım başına ±${pctTr(step)}, ×${nTr(min, 2)} ile ×${nTr(max, 0)} arası.`,
    offNote: 'Hileler yeniden Hayır yapılınca hileler çalışmaz, ama onlarla alınan seviyeler ve silahlar kalır.',
  },
};
