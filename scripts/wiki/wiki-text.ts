/**
 * The wiki's own words (W5) in every language of the game. Names that the
 * game already has (cards, rarities, guns, loot, the Giant) come from the
 * game's strings instead (src/config/strings), so the wiki and the game never
 * disagree. English defines the shape; Turkish must match it
 * (tests/wiki/wiki.test.ts). Numbers arrive as numbers and are written the
 * language's way here.
 */
import type { BlockKind } from '../../src/sim/city-layout';
import type { DealScenarioId, PassiveId } from './wiki-data';

const pctEn = (v: number): string => `${num(v * 100, 1, 'en-US')}%`;
const pctTr = (v: number): string => `%${num(v * 100, 1, 'tr-TR')}`;
const num = (v: number, digits: number, locale: string): string =>
  v.toLocaleString(locale, { maximumFractionDigits: digits });
const n = (v: number, digits = 2): string => num(v, digits, 'en-US');
const nTr = (v: number, digits = 2): string => num(v, digits, 'tr-TR');
/** A signed share, for bonuses that may be zero. */
const signedEn = (v: number): string => (v === 0 ? '0%' : `+${pctEn(v)}`);
const signedTr = (v: number): string => (v === 0 ? '%0' : `+${pctTr(v)}`);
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
    times: (v: number): string => `×${n(v, 2)}`,
    squareMetres: (v: number): string => `${n(v, 0)} m²`,
    count: (v: number): string => n(v, 0),
  },

  overview: {
    title: 'Overview',
    goal: (bossClock: string): string =>
      `Kerem has to hold out until dawn. At ${bossClock} the Giant comes; defeat it and the night is won. Zombies come from every side, more and stronger as the minutes pass. Each one killed drops XP; every level up deals three cards to choose from.`,
    survivorTitle: 'The survivor at the start',
    maxHp: 'Max health',
    moveSpeed: 'Move speed',
    pickupRadius: 'Orbs are pulled in from',
    iframes: 'Safe time after a hit',
    bossTime: 'The Giant arrives at',
    startGun: 'Starting gun',
  },

  rarity: {
    title: 'Rarities and odds',
    intro:
      'Every level-up card has a rarity, and a card’s weight in the draw comes from its rarity alone: the higher the weight, the more often it comes. Three cards are drawn one at a time by weight, and a card never comes twice in one deal. When fewer than three upgrades are left to raise, the empty places become one First Aid card.',
    tableHead: ['Rarity', 'Weight', 'Cards'],
    emptyNote: (rarities: string): string => `${rarities}: no card yet, kept for the guns and upgrades still to come.`,
    oddsTitle: 'Odds in a deal',
    oddsIntro:
      'How likely a card is depends on which cards are in the draw at that moment. The tables below come from the game’s own deal: every order in which the cards can be drawn was worked out, with its chance. They hold while no upgrade has reached its top level; a maxed upgrade leaves the draw and every other card comes a little more often.',
    scenario: {
      start: (unlock: number): string => `Start of the run (levels 1–${unlock - 1}, pistol in hand)`,
      newGun: (unlock: number): string => `From level ${unlock} on, before taking the rifle or the dual pistols (pistol in hand)`,
      rifleOwned: (_unlock: number): string => 'With the rifle owned (either gun in hand)',
    } satisfies Record<DealScenarioId, (unlock: number) => string>,
    cardHead: ['Card', 'Rarity', 'Chance to be dealt'],
    rarityHead: ['Rarity', 'At least one card of it'],
  },

  cards: {
    title: 'Level-up cards',
    intro: (max: number): string =>
      `Each upgrade goes up to level ${max}. Every gun owned gets upgrade cards, in the hands or put away; a card for the gun put away says where it is, and the gun comes out at its new level. The text below is the text on the cards.`,
    levelHead: ['Level reached', 'What the card says'],
    says: 'What the card says',
    kindRarity: (kind: string, rarity: string): string => `${kind} · ${rarity}`,
    startsAt: 'Starts at level',
    when: 'Comes up',
    rifleWhen: (unlock: number): string => `from level ${unlock} on, while the rifle has not been taken`,
    healWhen: 'only when fewer than three upgrades are left to raise',
    pistolWhen: 'Kerem starts the run with it, at level 1.',
    piercingWhen: 'Comes up only once a high-calibre gun (the rifle) is owned; it does nothing for the pistol.',
    rerollTitle: 'Rerolling the cards',
    reroll: (n: number): string =>
      `Each run has ${n} rerolls. The round arrow button under the cards (or R on a keyboard) deals three new cards by the same rules, so a card may come back. A reroll used is gone for the run.`,
    attachmentWhen: (level: number, gun: string): string => `from level ${level} on, with the ${gun} in the hands, until it is taken`,
    takes: 'Taken',
    takesOnce: 'once, for good; it has no levels',
    dualHow: (side: number): string =>
      `A second Glock in the left hand, with its own magazine, reload and fire timing; the two fire in turn, half a shot apart. In auto aim the right pistol shoots the nearest zombie and the left one the next nearest; with one zombie in view both shoot it. Each shot starts ${n(side, 2)} m to its own side. With the rifle out, both pistols wait in thigh holsters and keep their rounds.`,
  },

  weapons: {
    title: 'Weapons',
    intro:
      'Each gun levels up on its own and starts at level 1. Percentages are added up first and applied once to the gun’s base value; the passive cards, the supply boosts and the cheats join the same sum.',
    damage: 'Damage',
    fireRate: 'Fire rate',
    range: 'Range',
    magazine: 'Magazine',
    reload: 'Reload (automatic, upgrades do not change it)',
    bulletSpeed: 'Bullet speed',
    piercing: 'Piercing',
    piercingWorks: (works: boolean): string => (works ? 'works (a high-calibre gun)' : 'does not work'),
    howToGet: 'How to get it',
    pistolGet: 'In the hands from the start.',
    rifleGet: (unlock: number): string =>
      `Its card can come up from level ${unlock} on; it goes into the hands and the pistol goes on the thigh.`,
    levelHead: ['Level', 'Damage bonus', 'Fire rate bonus', 'Damage', 'Fire rate', 'Damage/s'],
    dpsNote: 'Damage/s is damage × fire rate while the magazine lasts; reloading is not counted.',
  },

  passives: {
    title: 'Passive upgrades',
    intro: 'Passive cards raise one value of the survivor for the rest of the run, whatever gun is in the hands.',
    name: {
      damage: 'Damage',
      attackSpeed: 'Attack speed',
      hp: 'Health',
      move: 'Move speed',
    } satisfies Record<PassiveId, string>,
    valueHead: {
      damage: 'Pistol damage',
      attackSpeed: 'Pistol fire rate',
      hp: 'Max health',
      move: 'Move speed',
    } satisfies Record<PassiveId, string>,
    head: (value: string): string[] => ['Level', 'This level', 'Total', value],
    hpNote: 'A health card also heals by the amount it adds.',
    pierceTitle: 'Piercing',
    pierceHead: ['Level', 'Zombies passed through: rifle', 'Pistol'],
    pierceNote:
      'A round hits every zombie it passes through for full damage, never the same one twice, and still ends at the gun’s range, on a wall or on a crate. The Tank and the Giant stop it.',
  },

  xp: {
    title: 'XP and levels',
    intro: (walker: number, spitter: number, base: number, step: number): string =>
      `A killed walker drops ${n(walker, 0)} XP and a spitter ${n(spitter, 0)}; the Giant drops none. The first level takes ${n(base, 0)} XP and every level after it takes ${n(step, 0)} more.`,
    head: ['Level', 'XP to the next level', 'XP from the start'],
  },

  enemies: {
    title: 'Enemies',
    name: { walker: 'Walker', spitter: 'Spitter', runner: 'Runner', tank: 'Tank', exploder: 'Exploder', boss: 'Giant' },
    head: ['Enemy', 'Health', 'Speed', 'Damage', 'Between attacks', 'XP'],
    walker: 'Walks up to Kerem and strikes from close by.',
    spitter: (min: number, max: number, fire: number, speed: number, reach: number): string =>
      `Keeps ${n(min, 1)}–${n(max, 1)} m away and spits from ${n(fire, 1)} m; the spit flies ${n(speed, 0)} m/s and reaches ${n(reach, 1)} m.`,
    runner: (speed: number, topPlayer: number): string =>
      `Gallops on all fours at ${n(speed, 1)} m/s, faster than Kerem can ever run (${n(topPlayer, 1)} m/s with move speed at its top level), and springs at him as it strikes. Little health; the curve raises its health and damage but not its speed.`,
    exploder: (radius: number, cap: number): string =>
      `No melee: it bursts when Kerem comes within reach, and when it is shot dead. The blast hits Kerem within ${n(radius, 1)} m and never the other zombies; it never takes more than ${pctEn(cap)} of his max health, so one blast from full health never kills. Bursting by itself it leaves no XP.`,
    tank: (radius: number, crack: number, alive: number): string =>
      `The slowest walk and attack. It raises both fists, then slams them into the ground in front of it even if Kerem steps away; everything within ${n(radius, 1)} m of the slam is hit, and the crack stays ${n(crack, 1)} s. It cannot be pushed back and does not grow stronger with time; at most ${n(alive, 0)} live at once.`,
    boss: (clock: string): string =>
      `Comes at ${clock}. It cannot be pushed back and does not grow stronger with time; defeating it wins the night.`,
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
      `Wave: at second ${n(second, 0)} of every minute a ring of zombies rises from the ground ${n(radius, 0)} m around Kerem.`,
    bossNote: (clock: string, alive: number, perSec: number, share: number): string =>
      `From ${clock}, while the Giant lives, the trickle keeps ${n(alive, 0)} zombies alive at once, ${n(perSec, 1)} arrivals a second, ${pctEn(share)} of them spitters.`,
    speedNote: (player: number, runner: string): string =>
      `Kerem walks ${n(player, 1)} m/s: even at the top of the curve every zombie but the ${runner} stays slower than him.`,
    newTitle: 'The new zombies by minute',
    newHead: ['Minute', 'Runners', 'Runner health', 'Exploders', 'Blast', 'Tanks'],
    newNote: (alive: number): string =>
      `The shares are of the zombies that arrive; the rest are walkers. Tanks keep their values all night, and at most ${n(alive, 0)} live at once. The blast is before the cap on Kerem’s max health. The wave at second 30 is walkers and spitters only.`,
  },

  crates: {
    title: 'Supply crates',
    intro:
      'A military supply crate drops near Kerem now and then. Shoot it open, then walk over the loot to take it. Only one crate is out at a time.',
    first: 'First crate',
    next: 'Next crate',
    nextValue: (a: number, b: number): string => `${n(a, 0)}–${n(b, 0)} s after the last one broke`,
    distance: 'Drops this far from Kerem',
    health: 'Crate health',
    pickup: 'Loot is taken from',
    lootHead: ['Loot', 'Chance', 'What it gives'],
    heal: (fraction: number): string => `Heals ${pctEn(fraction)} of max health.`,
    xp: 'As much XP as the next level needs.',
    boost: (pct: number, sec: number, what: string): string => `${what} +${pctEn(pct)} for ${n(sec, 0)} s.`,
    boostNote: 'Taking the same boost again starts its time over.',
    damage: 'Damage',
    fireRate: 'Fire rate',
  },

  map: {
    title: 'The map',
    intro:
      'The city is a square held by invisible walls. The streets go on beyond them to look at, but nothing walks or appears there; zombies, XP orbs and Kerem stay inside, and bullets fly over the wall. Every run builds a new city from the same parts, around a plaza with a fountain at the start.',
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
    } satisfies Record<BlockKind, string>,
  },

  cheats: {
    title: 'Cheats',
    intro:
      'Settings, at the very bottom: Cheats, Yes. The pause menu then gets a CHEATS button. Each + adds one step and each − takes one back; a value may go below zero.',
    head: ['Cheat', 'One step', 'Limit'],
    level: 'Level',
    levelStep: '+ one level; − takes back the last level and its card',
    levelLimit: 'Level 1',
    pctLimit: (max: number): string => `±${pctEn(max)}`,
    flatLimit: (max: number): string => `±${n(max, 0)}`,
    floorNote: (fireFloor: number, hpFloor: number): string =>
      `Whatever the cheats, damage and move speed never go below zero, fire rate never below ${pctEn(fireFloor)} of the gun’s base and max health never below ${n(hpFloor, 0)}.`,
    toggles: 'Switches: God mode, Endless magazine. FILL HEALTH fills health at once.',
    guns: 'Guns: + GET opens every gun; a tap gives that gun at level 1, straight into the hands. A gun already owned is faded and cannot be picked.',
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
  subtitle: 'Oyun Wikisi',
  generated: (date: string, commit: string, version: string): string =>
    `Oyunun ${version} sürümünün kodundan ${date} tarihinde üretildi (commit ${commit}).`,
  versionLabel: (version: string): string => `Sürüm ${version}`,
  tocTitle: 'İçindekiler',
  footer: 'SON NÖBET · Oyun Wikisi',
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
    times: (v: number): string => `×${nTr(v, 2)}`,
    squareMetres: (v: number): string => `${nTr(v, 0)} m²`,
    count: (v: number): string => nTr(v, 0),
  },

  overview: {
    title: 'Genel bakış',
    goal: (bossClock: string): string =>
      `Kerem şafağa kadar dayanmalı. Saat ${bossClock} olunca Dev gelir; onu yenince gece kazanılır. Zombiler her yandan gelir, dakikalar geçtikçe hem çoğalır hem güçlenir. Ölen her zombi XP bırakır; her seviye atlayışta seçmek için üç kart gelir.`,
    survivorTitle: 'Başlangıçta Kerem',
    maxHp: 'Maksimum can',
    moveSpeed: 'Hareket hızı',
    pickupRadius: 'Kürelerin çekildiği mesafe',
    iframes: 'Hasar aldıktan sonra korunma süresi',
    bossTime: 'Dev’in gelişi',
    startGun: 'Başlangıç silahı',
  },

  rarity: {
    title: 'Nadirlikler ve olasılıklar',
    intro:
      'Seviye atlayınca gelen her kartın bir nadirliği vardır ve kartın çekilişteki ağırlığı yalnızca nadirliğinden gelir: ağırlık ne kadar yüksekse kart o kadar sık gelir. Üç kart ağırlıklarına göre tek tek çekilir ve bir çekilişte aynı kart iki kez gelmez. Yükseltilecek geliştirme üçten azsa boş kalan yerlere tek bir İlk Yardım kartı gelir.',
    tableHead: ['Nadirlik', 'Ağırlık', 'Kartlar'],
    emptyNote: (rarities: string): string => `${rarities}: henüz kart yok, sonra gelecek silah ve geliştirmelere ayrıldı.`,
    oddsTitle: 'Bir çekilişteki olasılıklar',
    oddsIntro:
      'Bir kartın gelme şansı, o an çekilişte hangi kartların olduğuna bağlıdır. Aşağıdaki tablolar oyunun kendi çekiliş kodundan çıkarıldı: kartların çekilebileceği her sıra, şansıyla birlikte tek tek hesaplandı. Hiçbir geliştirme en üst seviyeye ulaşmamışken geçerlidir; en üst seviyedeki geliştirme çekilişten çıkar ve diğer kartlar biraz daha sık gelir.',
    scenario: {
      start: (unlock: number): string => `Oyunun başı (1–${unlock - 1}. seviye, elde tabanca)`,
      newGun: (unlock: number): string => `${unlock}. seviyeden sonra, tüfek ve çift tabanca alınmadan (elde tabanca)`,
      rifleOwned: (_unlock: number): string => 'Tüfek alındıktan sonra (elde hangi silah olursa olsun)',
    },
    cardHead: ['Kart', 'Nadirlik', 'Gelme şansı'],
    rarityHead: ['Nadirlik', 'O nadirlikten en az bir kart'],
  },

  cards: {
    title: 'Seviye atlama kartları',
    intro: (max: number): string =>
      `Her geliştirme ${max}. seviyeye kadar çıkar. Sahip olunan her silahın geliştirme kartı gelir, elde olsun olmasın; kılıftaki silahın kartında silahın nerede olduğu yazar, silah ele alınınca yeni seviyesiyle gelir. Aşağıdaki yazılar kartların üstünde yazanlardır.`,
    levelHead: ['Ulaşılan seviye', 'Kartta yazan'],
    says: 'Kartta yazan',
    kindRarity: (kind: string, rarity: string): string => `${kind} · ${rarity}`,
    startsAt: 'Başladığı seviye',
    when: 'Ne zaman gelir',
    rifleWhen: (unlock: number): string => `${unlock}. seviyeden itibaren, tüfek alınmamışken`,
    healWhen: 'yalnızca yükseltilecek geliştirme üçten az kaldığında',
    pistolWhen: 'Kerem oyuna onunla, 1. seviyede başlar.',
    piercingWhen: 'Yalnızca yüksek kalibreli bir silah (tüfek) alındıktan sonra gelir; tabancada işe yaramaz.',
    rerollTitle: 'Kartları yenileme',
    reroll: (n: number): string =>
      `Her oyunda ${nTr(n, 0)} yenileme hakkı vardır. Kartların altındaki dairesel oklu düğme (klavyede R) aynı kurallarla üç yeni kart çeker, yani aynı kart yeniden gelebilir. Kullanılan hak o oyun için gider.`,
    attachmentWhen: (level: number, gun: string): string => `${level}. seviyeden itibaren, elde ${gun} varken, alınana kadar`,
    takes: 'Alınır',
    takesOnce: 'bir kez, kalıcı olarak; seviyesi yoktur',
    dualHow: (side: number): string =>
      `Sol elde kendi şarjörü, dolumu ve atış zamanlaması olan ikinci bir Glock. İkisi yarım atış arayla sırayla ateş eder. Otomatik nişanda sağ tabanca en yakın zombiye, sol tabanca ikinci en yakına ateş eder; görüşte tek zombi varsa ikisi de ona ateş eder. Her atış kendi yanında ${nTr(side, 2)} m’den başlar. Tüfek elindeyken iki tabanca uyluk kılıflarında bekler ve mermilerini korur.`,
  },

  weapons: {
    title: 'Silahlar',
    intro:
      'Her silah kendi seviyesiyle ilerler ve 1. seviyeden başlar. Yüzdeler önce toplanır, sonra silahın taban değerine bir kez uygulanır; pasif kartlar, sandık güçlendirmeleri ve hileler de aynı toplama katılır.',
    damage: 'Hasar',
    fireRate: 'Atış hızı',
    range: 'Menzil',
    magazine: 'Şarjör',
    reload: 'Şarjör değiştirme (kendiliğinden, geliştirmeler değiştirmez)',
    bulletSpeed: 'Mermi hızı',
    piercing: 'Delme',
    piercingWorks: (works: boolean): string => (works ? 'işler (yüksek kalibreli)' : 'işlemez'),
    howToGet: 'Nasıl edinilir',
    pistolGet: 'Oyunun başından beri elde.',
    rifleGet: (unlock: number): string =>
      `Kartı ${unlock}. seviyeden itibaren gelebilir; ele geçer, tabanca uyluktaki kılıfa gider.`,
    levelHead: ['Seviye', 'Hasar bonusu', 'Atış hızı bonusu', 'Hasar', 'Atış hızı', 'Hasar/sn'],
    dpsNote: 'Hasar/sn, şarjör bitene kadar hasar × atış hızıdır; şarjör değiştirme süresi sayılmadı.',
  },

  passives: {
    title: 'Pasif geliştirmeler',
    intro: 'Pasif kartlar, eldeki silah hangisi olursa olsun, Kerem’in bir değerini oyunun sonuna kadar artırır.',
    name: {
      damage: 'Hasar',
      attackSpeed: 'Saldırı hızı',
      hp: 'Can',
      move: 'Hareket hızı',
    },
    valueHead: {
      damage: 'Tabanca hasarı',
      attackSpeed: 'Tabanca atış hızı',
      hp: 'Maksimum can',
      move: 'Hareket hızı',
    },
    head: (value: string): string[] => ['Seviye', 'Bu seviye', 'Toplam', value],
    hpNote: 'Can kartı, eklediği kadar canı da doldurur.',
    pierceTitle: 'Delme',
    pierceHead: ['Seviye', 'İçinden geçilen zombi: tüfek', 'Tabanca'],
    pierceNote:
      'Mermi içinden geçtiği her zombiye tam hasar verir, aynı zombiye iki kez değmez, yine de silahın menzilinin sonunda, duvarda ya da sandıkta durur. Tank ve Dev mermiyi durdurur.',
  },

  xp: {
    title: 'XP ve seviyeler',
    intro: (walker: number, spitter: number, base: number, step: number): string =>
      `Ölen bir Yürüyen ${nTr(walker, 0)}, bir Tükürgen ${nTr(spitter, 0)} XP bırakır; Dev XP bırakmaz. İlk seviye için ${nTr(base, 0)} XP gerekir, sonraki her seviye ${nTr(step, 0)} XP daha fazlasını ister.`,
    head: ['Seviye', 'Sonraki seviyeye XP', 'Baştan beri XP'],
  },

  enemies: {
    title: 'Düşmanlar',
    name: { walker: 'Yürüyen', spitter: 'Tükürgen', runner: 'Koşucu', tank: 'Tank', exploder: 'Patlayan', boss: 'Dev' },
    head: ['Düşman', 'Can', 'Hız', 'Hasar', 'Saldırı arası', 'XP'],
    walker: 'Kerem’e yürüyerek yaklaşır ve yakından vurur.',
    spitter: (min: number, max: number, fire: number, speed: number, reach: number): string =>
      `${nTr(min, 1)}–${nTr(max, 1)} m uzakta durur ve ${nTr(fire, 1)} m’den tükürür; tükürük saniyede ${nTr(speed, 0)} m gider, ${nTr(reach, 1)} m’ye kadar ulaşır.`,
    runner: (speed: number, topPlayer: number): string =>
      `Dört ayak üstünde saniyede ${nTr(speed, 1)} m dörtnala koşar, Kerem’in ulaşabileceği en yüksek hızdan (hareket hızı en üst seviyedeyken ${nTr(topPlayer, 1)} m/sn) hızlıdır ve saldırırken üstüne atılır. Canı azdır; zorluk eğrisi canını ve hasarını artırır, hızını artırmaz.`,
    exploder: (radius: number, cap: number): string =>
      `Yakın saldırısı yoktur: Kerem yanına girince ya da vurulup ölünce patlar. Patlama Kerem’i ${nTr(radius, 1)} m içinde vurur, diğer zombilere dokunmaz; Kerem’in maksimum canının ${pctTr(cap)} kadarından fazlasını hiçbir zaman almaz, yani can doluyken tek patlama öldürmez. Kendiliğinden patlarsa XP bırakmaz.`,
    tank: (radius: number, crack: number, alive: number): string =>
      `En yavaş yürüyen ve en yavaş saldıran zombidir. İki yumruğunu kaldırır, Kerem uzaklaşsa bile önüne vurur; vurduğu yerin ${nTr(radius, 1)} m çevresindeki her şey hasar alır, yerdeki çatlak ${nTr(crack, 1)} sn kalır. Geri itilemez ve zamanla güçlenmez; aynı anda en fazla ${nTr(alive, 0)} tane olur.`,
    boss: (clock: string): string =>
      `Saat ${clock} olunca gelir. Geri itilemez ve zamanla güçlenmez; onu yenmek geceyi kazandırır.`,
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
      `Dalga: her dakikanın ${nTr(second, 0)}. saniyesinde Kerem’in ${nTr(radius, 0)} m çevresinde yerden bir halka zombi çıkar.`,
    bossNote: (clock: string, alive: number, perSec: number, share: number): string =>
      `Dev geldikten sonra (${clock}), o yaşadıkça aynı anda ${nTr(alive, 0)} zombi tutulur, saniyede ${nTr(perSec, 1)} zombi gelir ve gelenlerin ${pctTr(share)} kadarı Tükürgen’dir.`,
    speedNote: (player: number, runner: string): string =>
      `Kerem saniyede ${nTr(player, 1)} m yürür: eğrinin en üstünde bile ${runner} dışındaki bütün zombiler ondan yavaştır.`,
    newTitle: 'Yeni zombiler dakika dakika',
    newHead: ['Dakika', 'Koşucu', 'Koşucu canı', 'Patlayan', 'Patlama', 'Tank'],
    newNote: (alive: number): string =>
      `Paylar gelen zombilerin payıdır; geri kalanı Yürüyen’dir. Tank’ın değerleri gece boyunca değişmez ve aynı anda en fazla ${nTr(alive, 0)} tane olur. Patlama değeri, Kerem’in maksimum canına göre konan sınırdan öncedir. 30. saniyedeki dalga yalnızca Yürüyen ve Tükürgen’den oluşur.`,
  },

  crates: {
    title: 'İkmal sandıkları',
    intro:
      'Arada bir Kerem’in yakınına askerî bir ikmal sandığı düşer. Ateş ederek kırılır, ganimet üstünden yürüyerek alınır. Aynı anda yalnızca bir sandık olur.',
    first: 'İlk sandık',
    next: 'Sonraki sandık',
    nextValue: (a: number, b: number): string => `öncekinin kırılmasından ${nTr(a, 0)}–${nTr(b, 0)} sn sonra`,
    distance: 'Kerem’e uzaklığı',
    health: 'Sandığın canı',
    pickup: 'Ganimetin alındığı mesafe',
    lootHead: ['Ganimet', 'Şans', 'Ne verir'],
    heal: (fraction: number): string => `Maksimum canın ${pctTr(fraction)} kadarını doldurur.`,
    xp: 'Bir sonraki seviyeye yetecek kadar XP.',
    boost: (pct: number, sec: number, what: string): string => `${nTr(sec, 0)} sn boyunca ${what.toLocaleLowerCase('tr-TR')} +${pctTr(pct)}.`,
    boostNote: 'Aynı güçlendirme yeniden alınırsa süresi baştan başlar.',
    damage: 'Hasar',
    fireRate: 'Atış hızı',
  },

  map: {
    title: 'Harita',
    intro:
      'Şehir, görünmez duvarlarla çevrili bir karedir. Sokaklar duvarın ötesinde de görünür ama orada hiçbir şey yürümez ya da ortaya çıkmaz; zombiler, XP küreleri ve Kerem içeride kalır, mermiler duvarın üstünden geçer. Her oyun aynı parçalardan yeni bir şehir kurar; başlangıç noktası çeşmeli bir meydandır.',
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
  },

  cheats: {
    title: 'Hileler',
    intro:
      'Ayarlar’ın en altında Hileler: Evet. Böylece duraklatma menüsüne HİLELER düğmesi gelir. Her + bir adım ekler, her − bir adım geri alır; bir değer sıfırın altına da inebilir.',
    head: ['Hile', 'Bir adım', 'Sınır'],
    level: 'Seviye',
    levelStep: '+ bir seviye; − son seviyeyi ve onun kartını geri alır',
    levelLimit: '1. seviye',
    pctLimit: (max: number): string => `±${pctTr(max)}`,
    flatLimit: (max: number): string => `±${nTr(max, 0)}`,
    floorNote: (fireFloor: number, hpFloor: number): string =>
      `Hileler ne olursa olsun hasar ve hareket hızı sıfırın altına, atış hızı silahın taban değerinin ${pctTr(fireFloor)} kadarının altına, maksimum can ${nTr(hpFloor, 0)} değerinin altına inmez.`,
    toggles: 'Aç/kapa hileler: Ölümsüzlük, Sınırsız mermi. CANI DOLDUR canı hemen doldurur.',
    guns: 'Silahlar: + EDİN tüm silahları açar; birine dokununca o silah 1. seviyeden doğrudan ele gelir. Zaten sahip olunan silah soluktur ve seçilemez.',
    offNote: 'Hileler yeniden Hayır yapılınca hileler çalışmaz, ama onlarla alınan seviyeler ve silahlar kalır.',
  },
};
