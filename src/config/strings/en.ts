/**
 * English, the default language. This table defines the shape every other
 * language must match (see ./types.ts); a key added here and missing from
 * another language is a type error, and tests/config/strings.test.ts checks
 * the rest (line counts, empty texts, letters).
 * Names and story are placeholders (spec header): change them here and in
 * every other language, nowhere else. A name is a name of its own in each
 * language, not always a translation; only the game's title is one and the
 * same (Eren's ruling after beta 1.4).
 */
import type { StatKey } from '../../sim/stat-breakdown';
import type { AchievementGroup, AchievementId } from '../../achievements/definitions';
import type { VoidReason } from '../../achievements/tracker';
import type {
  AttachmentId,
  ChallengeId,
  CharacterId,
  DifficultyId,
  LootKind,
  MapId,
  RunRules,
  SupplyBoost,
  TimeOfDay,
  UpgradeId,
  WeaponId,
} from '../balance';

const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** A share with its sign: +25%, −10%. */
const signed = (v: number): string => `${v < 0 ? '\u2212' : '+'}${pct(Math.abs(v))}`;
/** A number with at most `digits` decimals, grouped the English way (1,234.5). */
const num = (v: number, digits: number): string => v.toLocaleString('en-US', { maximumFractionDigits: digits });
/** A time in play, as the clock shows it (2:30, 10:00). */
const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
/** Time played: 45 min, 3 h 20 min. */
const playtime = (sec: number): string => {
  const min = Math.floor(sec / 60);
  return min < 1 ? (sec > 0 ? 'under 1 min' : '0 min') : min < 60 ? `${min} min` : `${num(Math.floor(min / 60), 0)} h ${min % 60} min`;
};
/** A day, from its time in ms. */
const day = (at: number): string => new Date(at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

/** The numbers an attachment's card text names, read from balance.ts by the caller (attachmentDesc). */
export interface AttachmentValues {
  drumRounds: number;
  /** The share of a shell's loading time the Speedloader cuts. */
  reloadCut: number;
  reviveHp: number;
  reviveSec: number;
  /** Explosive Bullets (B1): the burst's radius (m) and its share of the killing blow. */
  explosiveRadius: number;
  explosiveShare: number;
  /** Napalm Rocket (B3): seconds the fire lasts, seconds between its bites, and each bite's share of the rocket's damage. */
  napalmSec: number;
  napalmTickSec: number;
  napalmTickShare: number;
}

export const en = {
  /** The brand: the same in every language. */
  gameTitle: 'SON NÖBET',
  tagline: 'Hold out until dawn.',
  story:
    'The forty-first night of the outbreak. The evacuation convoys left long ago; the only corner of the city with a light still on is where one soldier stands watch. An old pistol in hand, ten minutes until dawn.',
  loading: 'Preparing the city…',
  loadingCharacters: (percent: number) => `Loading the characters… ${percent}%`,

  menu: {
    play: 'PLAY',
    settings: 'SETTINGS',
    resume: 'RESUME',
    mainMenu: 'MAIN MENU',
    /** Goes on with the run left unfinished. */
    continueRun: 'CONTINUE',
    /** The pause menu's way out: the run waits in the main menu. */
    saveQuit: 'SAVE AND QUIT',
    retry: 'TRY AGAIN',
    back: 'BACK',
    paused: 'PAUSED',
    stats: 'STATS',
    /** The pause menu's way to the cheat panel (only with the Cheats setting on). */
    cheats: 'CHEATS',
    /** The in-game wiki (beta 1.2, B5), from the main menu and the pause menu. */
    wiki: 'WIKI',
  },

  /** The in-game wiki (beta 1.2, B5): a spoiler warning first, then the same document as the PDF wiki. */
  wiki: {
    warnTitle: 'SPOILERS AHEAD',
    warnText:
      'The wiki lists everything in the game: every card and its odds, every gun, attachment and zombie, with their numbers. Part of the fun is finding them out yourself.',
    open: 'OPEN THE WIKI',
    loading: 'Opening the wiki…',
    contents: 'Contents',
    toTop: 'Back to the contents',
  },

  /** The character screen after PLAY: who holds out, before the map. */
  characters: {
    title: 'CHARACTERS',
    hint: 'Who holds out tonight?',
    names: { soldier: 'Soldier' } satisfies Record<CharacterId, string>,
    roles: { soldier: 'The last watch' } satisfies Record<CharacterId, string>,
    descs: {
      soldier: 'Hand him a gun and he knows what to do with it.',
    } satisfies Record<CharacterId, string>,
    /** Spoken name of a character's picture. */
    picture: (name: string): string => `${name}, standing ready`,
    startsWith: 'Starts with',
    weapons: 'Weapon set',
    /** The kind of weapons, never their names: which guns there are is for the run to show. */
    weaponSets: { soldier: 'Modern firearms' } satisfies Record<CharacterId, string>,
    choose: 'CHOOSE MAP',
  },

  /** The maps screen after the character, and each map's options (Y6). */
  maps: {
    title: 'MAPS',
    hint: 'Tap a map to start.',
    names: { cinderfall: 'Cinderfall' } satisfies Record<MapId, string>,
    descs: { cinderfall: 'A ruined city: streets, parks, plazas with fountains, parking lots.' } satisfies Record<MapId, string>,
    /** Spoken name of a map's card. */
    playOn: (name: string): string => `Play on ${name}`,
    /** Spoken name of a map's picture. */
    picture: (name: string): string => `${name} from above`,
    options: 'CUSTOMIZE',
    /** The options picked, under the map's name. */
    picked: (time: string, difficulty: string, customCrates: boolean): string =>
      `${time} · ${difficulty}${customCrates ? ' · Custom crates' : ''}`,
    time: 'Time',
    times: { day: 'Day', night: 'Night' } satisfies Record<TimeOfDay, string>,
    dayHint: 'The sun is out and the whole street is in view.',
    nightHint: (xpPct: number): string =>
      `Orbs give ${pct(xpPct)} more XP, but you see only a cone ahead: the sides and the back are dark.`,
    difficulty: 'Difficulty',
    difficulties: { easy: 'Easy', normal: 'Normal', hard: 'Hard', nightmare: 'Nightmare' } satisfies Record<DifficultyId, string>,
    normalHint: 'The zombies as they are.',
    /** What a difficulty changes, as shares more or less (0.25 = +25%). */
    effect: (hp: number, damage: number, attackSpeed: number, speed: number, count: number): string =>
      `Zombie health ${signed(hp)}, damage ${signed(damage)}, attack speed ${signed(attackSpeed)}, move speed ${signed(speed)}, numbers ${signed(count)}.`,
    hint2: 'Picked once, kept for every run until you change it. The time over a run stays the same.',
  },

  /** The crates of a custom run, on the map's options. */
  crates: {
    title: 'Supply crates',
    hint: 'How often a crate drops, and how long what it gives lasts.',
    none: 'No crates drop in this run.',
    rate: 'Frequency',
    duration: 'Boost and freeze length',
    /** How many times the usual. */
    times: (v: number): string => (v === 0 ? 'None' : `×${num(v, 1)}`),
    rarities: 'What is inside',
    raritiesHint: 'The rarity of each loot, and its chance in a crate.',
    never: 'Never',
    chance: (p: number): string => `${num(p * 100, 1)}%`,
    customHint: 'These are not the usual crates: a run with them earns no achievements.',
    reset: 'RESTORE THE USUAL CRATES',
  },

  /** The two ways on after PLAY. */
  modes: {
    title: 'PLAY',
    main: 'STANDARD RUN',
    mainLine: 'Pick your character and the map, and set it up your way.',
  },

  /** Challenge runs, inside PLAY: the list, and each one's rules and terms. */
  challenges: {
    title: 'CHALLENGES',
    hint: 'The same watch under rules of its own. Tap one to read its rules.',
    /** On the card after PLAY. */
    cardLine: 'Nothing to set up: pick your trouble and start.',
    count: (won: number, of: number): string => `${won} of ${of} completed`,
    won: 'Completed',
    danger: (n: number, of: number): string => `Danger ${n} of ${of}`,
    rulesTitle: 'Rules',
    termsTitle: 'Terms',
    startsWith: 'Starts with',
    win: 'To win',
    character: 'Character',
    map: 'Map',
    ownTerms: 'All of it comes with the challenge, crates included. Nothing to pick: just start.',
    play: 'START',
    names: {
      oldFaithful: 'Old Faithful',
      gunRace: 'Arms Race',
      marathon: 'Dead Sprint',
      powderKeg: 'Powder Keg',
      bloodDebt: 'Blood Debt',
      giantsNight: 'Night of the Giants',
      glassCannon: 'Glass Cannon',
    } satisfies Record<ChallengeId, string>,
    lines: {
      oldFaithful: 'One pistol. Ten minutes. No plan B.',
      gunRace: 'Seven guns, and every kill pulls the next one closer.',
      marathon: 'Nothing out here walks.',
      powderKeg: 'Whatever dies goes off.',
      bloodDebt: 'You are bleeding, and only they can pay.',
      giantsNight: 'No small ones tonight.',
      glassCannon: 'Hit like a storm. Break like a window.',
    } satisfies Record<ChallengeId, string>,
    rules: {
      oldFaithful: (_r: RunRules, gun: (id: WeaponId) => string): string[] => [
        `The ${gun('pistol')} is your only gun from the first second to the last.`,
        'No card and no crate brings another gun.',
        'The dual pistols never come.',
      ],
      gunRace: (r: RunRules, gun: (id: WeaponId) => string): string[] => [
        'With enough kills the gun in your hands turns into the next one by itself.',
        `The order: ${r.race!.guns.map(gun).join(', ')}.`,
        `Kills to move on: ${r.race!.kills.join(', ')}.`,
        'Each gun takes over the level of the one before it.',
        'No gun cards, no guns in crates; the only attachment is the Revive.',
        'The Giant does not come before you hold the last gun.',
      ],
      marathon: (_r: RunRules, _gun: (id: WeaponId) => string): string[] => [
        'There are no Walkers: until the Giant, everything that comes is a Runner.',
        'Fewer come than usual, but you cannot walk away from any of them.',
      ],
      powderKeg: (r: RunRules, _gun: (id: WeaponId) => string): string[] => [
        'Every zombie that dies explodes.',
        'The blast hurts the zombies around it, and the ones it kills explode too.',
        `Within ${num(r.powder!.blast.radius, 1)} m it takes ${num(r.powder!.playerDamage, 0)} health from you as well.`,
      ],
      bloodDebt: (r: RunRules, _gun: (id: WeaponId) => string): string[] => [
        `Your health runs out by itself: ${num(r.debt!.perSec, 1)} a second at first, ${num(r.debt!.perSecPerMin, 1)} more with every minute.`,
        `Only kills give it back: ${num(r.debt!.heal.walker, 0)} for a Walker or a Runner, ${num(r.debt!.heal.spitter, 0)} for a Spitter or an Exploder, ${num(r.debt!.heal.tank, 0)} for a Tank.`,
        'No first aid, no regeneration, no medkits in crates.',
      ],
      giantsNight: (r: RunRules, gun: (id: WeaponId) => string): string[] => [
        `The ${gun('rocket').toLowerCase()} is your only gun.`,
        'No ordinary zombies: only Tanks, more of them every minute.',
        `The Giant comes ${r.giants.length} times, stronger each time: ${r.giants.map((g) => clock(g.atSec)).join(', ')}.`,
      ],
      glassCannon: (r: RunRules, _gun: (id: WeaponId) => string): string[] => [
        `You have ${num(r.maxHp, 0)} health: the first blow that lands kills you.`,
        `Every gun does ${num(r.damage, 1)} times its damage.`,
        'No health cards, no medkits, no Revive.',
      ],
    } satisfies Record<ChallengeId, (r: RunRules, gun: (id: WeaponId) => string) => string[]>,
    /** What wins it (`at`: when the last Giant comes, "10:00"). */
    wins: {
      oldFaithful: (at: string): string => `Beat the Giant that comes at ${at}`,
      gunRace: (at: string): string => `Beat the Giant with the last gun, from ${at} on`,
      marathon: (at: string): string => `Beat the Giant that comes at ${at}`,
      powderKeg: (at: string): string => `Beat the Giant that comes at ${at}`,
      bloodDebt: (at: string): string => `Beat the Giant that comes at ${at}`,
      giantsNight: (at: string): string => `Beat the last Giant, at ${at}`,
      glassCannon: (at: string): string => `Beat the Giant that comes at ${at}`,
    } satisfies Record<ChallengeId, (at: string) => string>,
    /** In play: the gun race's step, and the note when the next gun comes. */
    raceStep: (step: number, of: number): string => `GUN ${step}/${of}`,
    raceLeft: (kills: number): string => `${num(kills, 0)} to go`,
    raceGun: (gun: string, step: number, of: number): string => `${gun} (${step}/${of})`,
    /** The pause menu's way to the rules. */
    showRules: 'RULES',
  },

  stats: {
    title: 'STATS',
    run: 'This run',
    valuesTitle: 'Values',
    upgrades: 'Upgrades',
    time: 'Time',
    kills: 'Kills',
    level: 'Level',
    xpCollected: 'XP collected',
    damageDealt: 'Damage dealt',
    damageTaken: 'Damage taken',
    shotsFired: 'Shots fired',
    hits: 'Hits',
    accuracy: 'Accuracy',
    cratesOpened: 'Crates opened',
    dodges: 'Blows dodged',
    crits: 'Critical hits',
    /** Under the Values heading (A6): each row opens on a tap. */
    valuesHint: 'Tap a value for where it comes from.',
    names: {
      damage: 'Damage',
      pellets: 'Pellets',
      blastRadius: 'Blast radius',
      burn: 'Burn',
      fireRate: 'Fire rate',
      turnSpeed: 'Turn speed',
      moveSpeed: 'Move speed',
      maxHp: 'Max health',
      range: 'Range',
      magazine: 'Magazine',
      tank: 'Fuel tank',
      reloadTime: 'Reload time',
      refuelTime: 'Refuel time',
      shellTime: 'Shell load time',
      pickupRadius: 'Pickup radius',
      pierce: 'Piercing',
      xpGain: 'XP gain',
      regen: 'Regeneration',
      critChance: 'Crit chance',
      dodge: 'Dodge',
    } satisfies Record<StatKey, string>,
    /** The rocket launcher's load (B3), in place of the magazine value: rockets, not rounds. */
    rockets: (v: number): string => `${num(v, 0)} ${v === 1 ? 'rocket' : 'rockets'}`,
    /** Each value with its unit. */
    values: {
      damage: (v: number): string => num(v, 1),
      pellets: (v: number): string => `${num(v, 0)} a shot`,
      blastRadius: (v: number): string => `${num(v, 1)} m`,
      /** What a burning zombie loses each second. */
      burn: (v: number): string => `${num(v, 1)}/s`,
      fireRate: (v: number): string => `${num(v, 2)}/s`,
      /** Kept in radians a second; shown in degrees. */
      turnSpeed: (v: number): string => `${num((v * 180) / Math.PI, 0)}°/s`,
      moveSpeed: (v: number): string => `${num(v, 2)} m/s`,
      maxHp: (v: number): string => num(v, 1),
      range: (v: number): string => `${num(v, 1)} m`,
      magazine: (v: number): string => `${num(v, 0)} ${v === 1 ? 'round' : 'rounds'}`,
      tank: (v: number): string => `${num(v, 1)} L`,
      reloadTime: (v: number): string => `${num(v, 2)} s`,
      refuelTime: (v: number): string => `${num(v, 2)} s`,
      shellTime: (v: number): string => `${num(v, 2)} s a shell`,
      pickupRadius: (v: number): string => `${num(v, 1)} m`,
      pierce: (v: number): string => `${num(v, 0)} ${v === 1 ? 'zombie' : 'zombies'}`,
      /** What an orb's XP counts for: 100% as dropped. */
      xpGain: (v: number): string => pct(v),
      regen: (v: number): string => `${num(v, 2)} HP/s`,
      critChance: (v: number): string => pct(v),
      dodge: (v: number): string => pct(v),
    } satisfies Record<StatKey, (v: number) => string>,
    base: 'Base',
    boost: 'Boost',
    none: 'none',
    totalBoost: 'Total boost',
    current: 'Current',
    /** Where an owned gun is (U8). */
    slot: { hands: 'In the hands', belt: 'On the belt', back: 'On the back' },
    /** The gun in the hands. */
    weapon: 'Weapon',
    /** The move-speed source that is the gun in the hands' weight (B6), before the gun's name. */
    weight: 'Weight',
    /** The damage source that is the piercing past the cap (B1): the sniper turns it into damage. */
    pierceOverflow: (max: number): string => `Piercing past ${num(max, 0)}`,
    /** The list that picks whose values the Values section shows (W1). */
    gunPick: 'Show weapon',
    /** An attachment whose gun is not carried now (beta 1.0, Q2): it is kept for when the gun comes back. */
    attachmentResting: (gun: string): string => `Kept for when you carry the ${gun} again.`,
    /** A Revive that has saved the survivor (A5). */
    attachmentUsed: 'Used: it brought you back once this run.',
    noBoostYet: 'No boost yet',
    levelOf: (level: number, max: number): string => `LV ${level}/${max}`,
    /** A boost with its sign; only a cheat can be negative. */
    pctBoost: (v: number): string => `${v < 0 ? '\u2212' : '+'}${pct(Math.abs(v))}`,
    flatBoost: (v: number): string => `${v < 0 ? '\u2212' : '+'}${num(Math.abs(v), 1)}`,
    /** Seconds added or taken off a time (the Speedloader's, beta 1.1). */
    secondsBoost: (v: number): string => `${v < 0 ? '\u2212' : '+'}${num(Math.abs(v), 2)} s`,
    percent: (v: number): string => pct(v),
    num,
  },

  settings: {
    title: 'SETTINGS',
    language: 'Language',
    aimMode: 'Aim',
    aimAuto: 'Auto',
    aimManual: 'Manual',
    aimAutoHint: 'The gun aims and fires at the nearest zombie in its line of sight.',
    aimManualHintDesktop: 'Aim with the mouse and hold the left button to fire.',
    aimManualHintTouch: 'Left stick moves, right stick aims. Holding the right side fires.',
    volume: 'Volume',
    mute: 'Mute',
    quality: 'Graphics',
    qualityAuto: 'Auto',
    qualityHigh: 'High',
    qualityLow: 'Low',
    showFps: 'Show frame rate',
    /** How close the camera is. */
    zoom: 'Camera zoom',
    zoomValue: (v: number): string => pct(v),
    zoomHint: '100% is the usual view. Farther out you see more of the city; closer in, zombies show up later.',
    extraInfo: 'Extra info',
    extraInfoHint: 'Health bar, damage numbers and dodges',
    on: 'On',
    off: 'Off',
    cheats: 'Cheats',
    cheatsHint: 'With Yes, the pause menu gets a Cheats button.',
    yes: 'Yes',
    no: 'No',
  },

  /** The cheat panel (V3), opened from the pause menu. */
  cheats: {
    title: 'CHEATS',
    hint: 'Each + adds a step and each \u2212 takes one back. A value can go below zero.',
    /** The stats screen's name for a boost from a cheat. */
    source: 'Cheat',
    level: 'Level',
    /** Level-ups earned by the cheat and not yet chosen. */
    pending: (n: number): string => `${num(n, 0)} to choose`,
    levelHint: 'New levels deal their cards when you resume.',
    damage: 'Damage',
    fireRate: 'Fire rate',
    turnSpeed: 'Turn speed',
    range: 'Range',
    crit: 'Crit chance',
    moveSpeed: 'Move speed',
    maxHp: 'Max health',
    dodge: 'Dodge',
    pickup: 'Pickup range',
    xpGain: 'XP gain',
    regen: 'Regeneration',
    health: (hp: number, max: number): string => `Health ${num(Math.ceil(hp), 0)}/${num(Math.round(max), 0)}`,
    heal: 'FILL HEALTH',
    godMode: 'God mode',
    /** The Guns cheat (W2): one row, a button to the list of every gun. */
    guns: 'Guns',
    gunsOpen: '+ GET',
    gunsTitle: 'GUNS',
    gunsHint: 'Tap a gun to get it at level 1, straight into your hands. One light and one heavy gun at most. The rarer the gun, the less often its card comes.',
    /** In place of a rarity, for the gun every run starts with. */
    startingGun: 'Starting gun',
    get: 'Get',
    owned: 'Owned',
    gunGet: (name: string): string => `Get the ${name}`,
    gunOwned: (name: string): string => `${name}, owned`,
    /** The Attachments cheat (beta 1.1): one row, a button to the list of every attachment. */
    attachments: 'Attachments',
    attachmentsTitle: 'ATTACHMENTS',
    attachmentsHint: "Tap an attachment to take it at once. A gun's attachment needs that gun owned.",
    /** An attachment whose gun is not owned. */
    needsGun: (gun: string): string => `Needs the ${gun}`,
    /** A Revive that has already brought the survivor back. */
    used: 'Used',
    attachmentGet: (name: string): string => `Take ${name}`,
    attachmentOwned: (name: string): string => `${name}, taken`,
    attachmentLocked: (name: string, why: string): string => `${name}: ${why}`,
    infiniteAmmo: 'Endless magazine',
    /** The panel's groups (Y4), each opening and closing like a toggle. */
    groups: { character: 'Character', game: 'Game', zombies: 'Zombies' },
    gameSpeed: 'Game speed',
    gameSpeedValue: (v: number): string => `${num(v, 1)}×`,
    crateRate: 'Crate frequency',
    loot: 'Loot',
    lootOpen: '+ DROP',
    lootTitle: 'LOOT',
    lootHint: 'Tap a loot: it lies at your feet when you go back to the game, as if a crate had left it. It works just as it always does.',
    lootDrop: (name: string): string => `Drop: ${name}`,
    lootDropped: (n: number): string => `Dropped: ${num(n, 0)}`,
    lootNoGun: 'All owned',
    zombieNames: { walker: 'Walker', spitter: 'Spitter', runner: 'Runner', exploder: 'Exploder', tank: 'Tank', boss: 'Giant' },
    enemyStats: { hp: 'Health', damage: 'Damage', speed: 'Move speed', attackSpeed: 'Attack speed' },
    stealth: 'Stealth',
    stealthHint: 'All but invisible while it runs, until it attacks.',
    oneShot: 'One-shot blast',
    oneShotHint: 'Its blast kills you at any health. God mode still holds.',
    slamArea: 'Slam area',
    spitSpeed: 'Spit speed',
    /** Spoken names of the step buttons. */
    raise: (name: string): string => `${name}: one step up`,
    lower: (name: string): string => `${name}: one step down`,
  },

  hud: {
    levelShort: 'LV',
    /** Rises over the survivor when a blow was dodged (beta 1.1, A2). */
    dodged: 'DODGE',
    /** The banner when the Revive brings the survivor back (A5). */
    revived: 'REVIVED',
    pause: 'Pause',
    map: 'Map',
    /** The map's key, on its button where there is a keyboard: the same in every language. */
    mapKey: 'M',
    health: 'Health',
    kills: 'Kills',
    /** Spoken label of the round counter ("Ammo 9/17"). */
    ammo: 'Ammo',
    /** Shown in place of the count while the magazine is changed. */
    reloading: 'RELOADING',
    /** Shown under the count while a gun loads shell by shell (the shotgun, beta 1.0). */
    loading: 'LOADING',
    /** The same, under each of the two narrower counts of the dual pistols (X7). */
    reloadingShort: 'RELOAD',
    /** Spoken label of one dual pistol's count (X7). */
    ammoHand: (hand: 'left' | 'right', count: string): string =>
      `${hand === 'left' ? 'Left' : 'Right'} pistol, ammo ${count}`,
    /** Spoken label of the flamethrower's fuel gauge ("Fuel 16.4/18 L", B4). */
    fuel: 'Fuel',
    /** Shown in place of the fuel while the flamethrower's tank is refilled (B4). */
    refuelling: 'REFUELLING',
    /** The fuel left in the tank out of a full one, in litres (B4). */
    litresOf: (left: number, full: number): string => `${num(left, 1)}/${num(full, 0)} L`,
    /** The fuel left on the flamethrower's weapon button (B4). */
    litres: (v: number): string => `${num(v, 0)} L`,
    /** Spoken name of the weapon buttons (U8). */
    weapons: 'Weapons',
    /** Spoken name of one weapon button: the gun and its key. */
    weaponButton: (gun: string, key: number): string => `${gun}, key ${key}`,
  },

  levelUp: {
    title: 'LEVEL UP',
    subtitle: 'Pick an upgrade',
    fresh: 'NEW',
    levelLabel: (from: number, to: number): string => (from === 0 ? 'NEW' : `LV ${from} → ${to}`),
    keyHint: (n: number): string => `${n}`,
    /** The tag of a card that brings a new gun. */
    newWeapon: 'New weapon',
    /** The level a new gun starts at. */
    weaponLevel: (level: number): string => `LV ${level}`,
    /** The button under the cards that deals three new ones (X2). */
    reroll: 'Reroll',
    /** Its key on a keyboard. */
    rerollKey: 'R',
    /** What a screen reader says for it. */
    rerollLabel: (left: number): string =>
      left > 0 ? `Deal three new cards, ${num(left, 0)} ${left === 1 ? 'reroll' : 'rerolls'} left` : 'No rerolls left',
    /** The tag of an attachment's card (X7): it has no levels, it is taken once. */
    once: 'ONCE',
    /** A new gun's card when its slot is full (beta 1.0, Z3): the gun it would throw away. */
    replaces: (gun: string): string => `Replaces the ${gun}`,
    /** The question asked before that gun is thrown away. */
    swapTitle: 'SWAP GUNS?',
    swapQuestion: (take: string, drop: string): string => `Take the ${take} and throw away the ${drop}?`,
    swapNote: (drop: string): string =>
      `The ${drop} loses its own level. Its attachments and the upgrades for it are kept for when you take it again.`,
    swapDrop: 'Throw away',
    swapTake: 'Take',
    swapYes: 'Yes, swap',
    swapNo: 'No',
    /** The comparison's damage row: one round's, or all the pellets' of one shot. */
    damagePerShot: 'Damage a shot',
    /** The magazine row when one gun has a magazine and the other a fuel tank (B4). */
    magazineOrTank: 'Magazine / tank',
    /** A value the gun does not have (a burst for a gun that fires rounds). */
    swapNone: '\u2014',
  },

  /** Card rarities (U7), most common first. */
  rarity: {
    common: 'Common',
    uncommon: 'Uncommon',
    rare: 'Rare',
    veryRare: 'Very rare',
    epic: 'Epic',
    legendary: 'Legendary',
  },

  upgrades: {
    pistol: {
      /** No gun carries a maker's name (Eren: brand names go); every one is called by what it is. */
      name: 'Service Pistol',
      kind: 'Pistol',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Damage +${pct(damagePct)}, fire rate +${pct(attackSpeedPct)}.`,
    },
    rifle: {
      name: 'Assault Rifle',
      kind: 'Rifle',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Damage +${pct(damagePct)}, fire rate +${pct(attackSpeedPct)}.`,
      /** A line on the rifle's cards for Eren's friend (U6, ruling U6-1). */
      flavor: 'Legendary Navy SEAL Marine Abdullah knew this gun inside out.',
    },
    shotgun: {
      name: 'Combat Shotgun',
      kind: 'Shotgun',
      desc: (damagePct: number, pellets: number, rangePct: number): string =>
        `Damage +${pct(damagePct)}${pellets > 0 ? `, +${num(pellets, 0)} ${pellets === 1 ? 'pellet' : 'pellets'}` : ''}, range +${pct(rangePct)}.`,
    },
    /** The guns of beta 1.2. */
    sniper: {
      name: 'Sniper Rifle',
      kind: 'Sniper',
      /** `pierce`: zombies more its rounds pass through. */
      desc: (damagePct: number, pierce: number, attackSpeedPct: number, rangePct: number): string =>
        `Damage +${pct(damagePct)}, passes through ${num(pierce, 0)} more ${pierce === 1 ? 'zombie' : 'zombies'}, fire rate +${pct(attackSpeedPct)}, range +${pct(rangePct)}.`,
    },
    minigun: {
      name: 'Minigun',
      kind: 'Machine gun',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Damage +${pct(damagePct)}, fire rate +${pct(attackSpeedPct)}.`,
    },
    rocket: {
      name: 'Rocket Launcher',
      kind: 'Explosive',
      desc: (damagePct: number, blastRadiusPct: number): string =>
        `Damage +${pct(damagePct)}, blast radius +${pct(blastRadiusPct)}.`,
    },
    flamethrower: {
      name: 'Flamethrower',
      kind: 'Incendiary',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Damage +${pct(damagePct)}, fire rate +${pct(attackSpeedPct)}.`,
    },
    hp: {
      name: 'Health',
      kind: 'Passive',
      desc: (amount: number): string => `Max health +${amount}. Heals by the same amount.`,
    },
    move: {
      name: 'Move Speed',
      kind: 'Passive',
      desc: (p: number): string => `Move speed +${pct(p)}.`,
    },
    attackSpeed: {
      name: 'Attack Speed',
      kind: 'Passive',
      desc: (p: number): string => `Fire rate +${pct(p)}.`,
    },
    damage: {
      name: 'Damage',
      kind: 'Passive',
      desc: (p: number): string => `Base damage +${pct(p)}.`,
    },
    piercing: {
      name: 'Piercing',
      kind: 'Passive',
      /** `n` = zombies a round passes through at this level. */
      desc: (n: number): string =>
        `Rounds pass through ${n} ${n === 1 ? 'zombie' : 'zombies'}, shotgun pellets too; the sniper adds its own. Not the pistol, the rocket launcher or the flamethrower.`,
    },
    pickup: {
      name: 'Pickup Range',
      kind: 'Passive',
      desc: (p: number): string => `XP orbs are pulled in from ${pct(p)} farther.`,
    },
    xpGain: {
      name: 'XP Gain',
      kind: 'Passive',
      desc: (p: number): string => `XP orbs give ${pct(p)} more XP.`,
    },
    regen: {
      name: 'Regeneration',
      kind: 'Passive',
      /** `perSec` = health a second at this level; `pauseSec` = the pause after a hit. */
      desc: (perSec: number, pauseSec: number): string =>
        `Heals ${num(perSec, 2)} health a second. Stops for ${num(pauseSec, 0)} s after a hit.`,
    },
    range: {
      name: 'Range',
      kind: 'Passive',
      desc: (p: number): string => `Every gun reaches ${pct(p)} farther.`,
    },
    crit: {
      name: 'Critical Hit',
      kind: 'Passive',
      /** `p` = chance added; `mult` = what a crit multiplies the damage by; `xp` = and what a crit orb multiplies the XP by. */
      desc: (p: number, mult: number, xp: number): string =>
        `Critical hit chance +${pct(p)}. A critical hit deals ${num(mult, 0)}× damage. Orange orbs, worth ${num(xp, 0)}× XP, drop more often.`,
    },
    dodge: {
      name: 'Dodge',
      kind: 'Passive',
      desc: (p: number): string =>
        `Dodge chance +${pct(p)}. A dodged blow does no damage. The Tank's slam and blasts cannot be dodged.`,
    },
  } satisfies Record<UpgradeId, { name: string; kind: string; desc: (...a: number[]) => string; flavor?: string }>,

  /** Attachments (X7): no levels, each taken once, for one gun. */
  attachments: {
    dualPistols: {
      name: 'Dual Wielding',
      kind: 'Pistol attachment',
      desc: (): string => 'A second pistol in the left hand, with its own magazine and reload. Each gun picks its own target.',
    },
    militaryDrum: {
      name: 'Military Drum',
      kind: 'Rifle attachment',
      desc: (v: AttachmentValues): string => `A ${v.drumRounds}-round drum for the Assault Rifle. The reload takes as long as ever.`,
    },
    speedloader: {
      name: 'Speedloader',
      kind: 'Shotgun attachment',
      desc: (v: AttachmentValues): string => `Loading each shell into the Combat Shotgun takes ${pct(v.reloadCut)} less time.`,
    },
    revive: {
      name: 'Revive',
      kind: 'Attachment',
      desc: (v: AttachmentValues): string =>
        `At zero health you come back with ${v.reviveHp} health, untouchable for ${v.reviveSec} seconds. Once a run.`,
    },
    explosiveBullets: {
      /** Eren: "Explosive Bullets gibi bir ad olabilir". */
      name: 'Explosive Bullets',
      kind: 'Sniper attachment',
      desc: (v: AttachmentValues): string =>
        `Every zombie a sniper round kills bursts, hurting the zombies within ${num(v.explosiveRadius, 1)} m for up to ${pct(v.explosiveShare)} of the blow.`,
    },
    napalm: {
      /** Eren: "napalm bomb gibi veya napalm rocket olabilir". */
      name: 'Napalm Rocket',
      kind: 'Rocket launcher attachment',
      desc: (v: AttachmentValues): string =>
        `A rocket's burst leaves fire for ${num(v.napalmSec, 0)} s: every ${num(v.napalmTickSec, 1)} s each zombie in it loses ${pct(v.napalmTickShare)} of the rocket's damage.`,
    },
  } satisfies Record<AttachmentId, { name: string; kind: string; desc: (v: AttachmentValues) => string }>,

  heal: {
    name: 'First Aid',
    kind: 'Supply',
    desc: (fraction: number): string => `Restores ${pct(fraction)} of max health.`,
  },

  boss: {
    name: 'GIANT',
    incoming: 'THE GIANT IS COMING',
    /** Its bar in a run where it comes more than once. */
    visit: (n: number, of: number): string => `GIANT ${n}/${of}`,
  },

  /** Military supply crates and what they give. */
  /** The city's map (M, or the small button in the corner). */
  cityMap: {
    you: 'You',
    camp: 'Army camp',
    checkpoint: 'Checkpoint',
    crate: 'Supply crate',
    /** A crate of the army camp, whose contents are known. */
    campCrate: (loot: string): string => `Crate: ${loot}`,
    close: 'BACK TO THE STREET',
    /** Read out in place of the picture. */
    spoken: 'The city from above',
  },

  supply: {
    /** The banner when a crate drops. */
    dropped: 'SUPPLY DROP',
    /** Distance to the crate on its marker. */
    distance: (m: number): string => `${num(m, 0)} m`,
    /** What a screen reader says for the marker. */
    indicator: (m: number): string => `Supply crate, ${num(m, 0)} m away`,
    /** What each kind of loot is. */
    loot: {
      heal: 'Medkit',
      damage: 'Damage boost',
      attackSpeed: 'Fire rate boost',
      xpGain: 'XP boost',
      magnet: 'Magnet',
      freeze: 'Freeze',
      levelUp: 'Level-up',
      gun: 'Gun',
    } satisfies Record<LootKind, string>,
    /** What the survivor just took, shown for a moment. */
    got: {
      heal: (hp: number): string => `+${num(hp, 0)} health`,
      damage: (p: number): string => `Damage +${pct(p)}`,
      attackSpeed: (p: number): string => `Fire rate +${pct(p)}`,
      xpGain: (p: number): string => `XP gain +${pct(p)}`,
      magnet: (orbs: number): string => `Magnet: ${num(orbs, 0)} XP ${orbs === 1 ? 'orb' : 'orbs'} on the way`,
      freeze: (sec: number): string => `Zombies frozen for ${num(sec, 1)} s`,
      levelUp: (levels: number): string => `+${num(levels, 0)} level`,
    } satisfies Record<Exclude<LootKind, 'gun'>, (v: number) => string>,
    /** A gun from a crate, by its name. */
    gotGun: (gun: string): string => `${gun} is yours`,
    /** A boost in force, beside the seconds it has left (`p`: its share). */
    boost: {
      damage: (p: number): string => `Damage +${pct(p)}`,
      attackSpeed: (p: number): string => `Fire rate +${pct(p)}`,
      xpGain: (p: number): string => `XP gain +${pct(p)}`,
      freeze: (): string => 'Frozen',
    } satisfies Record<SupplyBoost, (p: number) => string>,
    /** Whole seconds left, rounded up. */
    secondsLeft: (s: number): string => `${Math.ceil(s - 1e-6)} s`,
    /** The stats screen's name for a boost from a crate. */
    source: 'Supply boost',
  },

  result: {
    victory: 'DAWN HAS COME',
    victorySub: 'The Giant fell. The watch is over; morning is here.',
    /** The same after a run by day, when there is no dawn to wait for. */
    victoryDay: 'THE STREET IS YOURS',
    victoryDaySub: 'The Giant fell. The watch is over, and the sun is still high.',
    defeat: 'THE WATCH IS OVER',
    defeatSub: 'Tonight the city took you too.',
    time: 'Time',
    kills: 'Kills',
    level: 'Level',
  },

  /**
   * The achievements (src/achievements/definitions.ts). A name never says what is asked for; `how` does,
   * with its numbers from the definitions, in the order of `values` there.
   */
  /** The three saves on this device (src/save/). */
  saves: {
    title: 'SAVES',
    hint: 'Each save has achievements, statistics and an unfinished run of its own. The game saves by itself, on this device only.',
    name: (n: number): string => `Save ${n}`,
    /** The corner button of the main menu, read out. */
    open: (n: number): string => `Save ${n} in use. Change save`,
    current: 'In use',
    empty: 'Empty',
    playtime: (sec: number): string => `${playtime(sec)} played`,
    achievements: (have: number, all: number): string => `${num(have, 0)} of ${num(all, 0)} achievements`,
    /** An unfinished run, in one line. */
    run: (time: string, level: number): string => `${time} · Level ${num(level, 0)}`,
    waiting: (run: string): string => `Unfinished run: ${run}`,
    erase: 'ERASE',
    eraseName: (n: number): string => `Erase save ${n}`,
    eraseTitle: (n: number): string => `ERASE SAVE ${n}?`,
    eraseQuestion: 'Its achievements, its statistics and its unfinished run are gone for good. Your settings stay.',
    eraseYes: 'ERASE IT',
    eraseNo: 'KEEP IT',
    /** Asked before a new run takes the unfinished one's place. */
    replaceTitle: 'START A NEW RUN?',
    replaceQuestion: (run: string): string =>
      `You have an unfinished run (${run}). A save keeps one run, so starting a new one ends it. What it did stays in your statistics.`,
    replaceYes: 'START A NEW ONE',
    replaceNo: 'GO BACK',
  },

  /** Achievements and the statistics of all runs, side by side. */
  career: {
    title: 'CAREER',
    achievements: 'Achievements',
    stats: 'Statistics',
    hint: 'All runs of this save together. With cheats on, a run adds only its playtime.',
    none: 'Nothing here yet: your first run fills this page.',
    playtime: 'Playtime',
    time: playtime,
    runs: 'Runs',
    wins: 'Wins',
    deaths: 'Deaths',
    best: 'Best in one run',
    bestTime: 'Longest run',
    bestKills: 'Most kills',
    bestLevel: 'Highest level',
    fight: 'Combat',
    favourite: 'Favorite gun',
    zombies: 'Zombies killed',
    rest: 'On the streets',
    walked: 'Distance walked',
    km: (m: number): string => `${num(m / 1000, 1)} km`,
    reset: 'RESET STATISTICS',
    resetTitle: 'RESET STATISTICS?',
    resetQuestion: 'Playtime, kills, bests and every other number on this page go back to zero. Your achievements and your unfinished run stay.',
    resetYes: 'RESET THEM',
    resetNo: 'KEEP THEM',
  },

  achievements: {
    title: 'ACHIEVEMENTS',
    /** How many are earned, under the title. */
    total: (have: number, all: number): string => `${num(have, 0)} of ${num(all, 0)} earned`,
    groups: {
      watch: 'The Watch',
      horde: 'The Horde',
      build: 'Soldiering',
      supplies: 'Supplies',
      feats: 'Feats',
      challenges: 'Challenges',
      secrets: 'Secrets',
    } satisfies Record<AchievementGroup, string>,
    /** A counted one's progress, and a group's. */
    progress: (have: number, goal: number): string => `${num(have, 0)} of ${num(goal, 0)}`,
    progressKm: (have: number, goal: number): string => `${num(Math.floor(have * 10) / 10, 1)} of ${num(goal, 0)} km`,
    earnedOn: (at: number): string => `Earned ${day(at)}`,
    /** What a screen reader says for one not earned yet. */
    locked: 'Not earned yet',
    /** One whose name and description are kept secret. */
    secret: 'Secret achievement',
    secretHow: 'You find out when you earn it.',
    /** The share of all players who have it (0..1). */
    share: (p: number): string =>
      p <= 0 ? 'No player has it yet' : p < 0.01 ? 'Fewer than 1% of players' : `${pct(p)} of players`,
    /** Where the shares come from. */
    shareSource: (players: number, at: number): string => `Percentages from ${num(players, 0)} players, ${day(at)}`,
    winsNote: 'A challenge plays by its own rules: winning one counts here, not as a win on a difficulty, by day or by night.',
    reset: 'RESET ACHIEVEMENTS',
    resetTitle: 'START OVER?',
    resetQuestion: (earned: number): string =>
      `This erases ${earned === 1 ? 'the 1 achievement' : `all ${num(earned, 0)} achievements`} you have earned, with their dates, the challenges you completed and your totals over all runs. They cannot be brought back.`,
    resetWorld: 'The percentages of all players stay as they are: earning one again does not count you twice.',
    resetYes: 'ERASE THEM',
    resetNo: 'KEEP THEM',
    /** The notice in play, over the name. */
    earned: 'Achievement earned',
    /** On the result screen. */
    thisRun: 'Earned in this run',
    /** Why a run earns nothing. */
    voided: {
      cheats: 'Cheats were on: this run earns no achievements.',
      crates: 'You changed the crate settings: this run earns no achievements.',
      debug: 'Test tools were used: this run earns no achievements.',
    } satisfies Record<VoidReason, string>,
    /** Under the Cheats row in the settings. */
    cheatsWarning: 'A run with Cheats on earns no achievements, even if you turn them off again.',
    winChallenge: (name: string): string => `Win the ${name} challenge.`,
    names: {
      reportIn: 'Reporting for Duty',
      halfTime: 'Half-Time',
      extraTime: 'Extra Time',
      winEasy: 'Walk in the Park',
      winNormal: 'Just Another Shift',
      winHard: 'Tough as Old Boots',
      winNightmare: 'Sleep Is Overrated',
      winDay: "Sun's Out, Guns Out",
      winNight: 'Graveyard Shift',
      longWalk: 'Sole Survivor',
      all: 'The Last Watchman',
      firstKill: 'Icebreaker',
      killSpitter: "Say It, Don't Spray It",
      killRunner: 'No Running in the Halls',
      killExploder: 'Party Popper',
      killTank: 'Timber!',
      killGiant: 'David Sends His Regards',
      kills: 'Population Control',
      level10: 'Growing Pains',
      level20: 'Old Hand',
      maxGun: 'Till Death Do Us Part',
      tenKinds: 'Jack of All Trades',
      allGuns: 'Kid in a Candy Store',
      allAttachments: 'Some Assembly Required',
      crate: 'Special Delivery',
      crateGun: 'Finders Keepers',
      freeze: 'Cold Reception',
      magnet: 'Animal Magnetism',
      allLoot: 'The Full Menu',
      crates: 'Unboxing Video',
      rush: 'Rush Hour',
      rocket: 'Group Discount',
      round: 'Shish Kebab',
      fire: 'Barbecue Season',
      dodge: 'Slippery Customer',
      manual: 'Hand-Stitched',
      noHelp: 'No Safety Net',
      untouched: 'Not a Hair out of Place',
      oldFaithful: 'Old Flame',
      gunRace: 'Pass the Baton',
      marathon: "Runner's High",
      powderKeg: 'Domino Effect',
      bloodDebt: 'Paid in Full',
      giantsNight: 'Giant Headache',
      glassCannon: 'Handle with Care',
      allChallenges: 'Against All Odds',
      groupHug: 'Group Hug',
      declineGun: 'No, Thank You',
      statue: 'Guard of Honour',
      soClose: 'The One That Got Away',
    } satisfies Record<AchievementId, string>,
    /** A difficulty, a zombie or a challenge is named by its own name elsewhere in this table. */
    how: {
      reportIn: 'Start a run.',
      halfTime: (min: number): string => `Stay alive for ${num(min, 0)} minutes.`,
      extraTime: (min: number): string => `Stay alive for ${num(min, 0)} minutes, until the Giant comes.`,
      winEasy: (difficulty: string): string => `Win a run on ${difficulty} or a harder difficulty.`,
      winNormal: (difficulty: string): string => `Win a run on ${difficulty} or a harder difficulty.`,
      winHard: (difficulty: string): string => `Win a run on ${difficulty} or a harder difficulty.`,
      winNightmare: (difficulty: string): string => `Win a run on ${difficulty}.`,
      winDay: 'Win a run by day.',
      winNight: 'Win a run by night.',
      longWalk: (km: number): string => `Walk ${num(km, 0)} km over all your runs.`,
      all: 'Earn every other achievement.',
      firstKill: 'Kill your first zombie.',
      killSpitter: (zombie: string): string => `Kill a ${zombie}.`,
      killRunner: (zombie: string): string => `Kill a ${zombie}.`,
      killExploder: (zombie: string): string => `Shoot an ${zombie} dead before it bursts by itself.`,
      killTank: (zombie: string): string => `Kill a ${zombie}.`,
      killGiant: (zombie: string): string => `Beat the ${zombie}.`,
      kills: (n: number): string => `Kill ${num(n, 0)} zombies over all your runs.`,
      level10: (level: number): string => `Reach level ${num(level, 0)} in a run.`,
      level20: (level: number): string => `Reach level ${num(level, 0)} in a run.`,
      maxGun: 'Take a gun to its highest level.',
      tenKinds: (n: number): string => `Hold ${num(n, 0)} different upgrades in one run. Your guns count.`,
      allGuns: (n: number): string => `Carry each of the ${num(n, 0)} guns at least once.`,
      allAttachments: (n: number): string => `Take each of the ${num(n, 0)} attachments at least once.`,
      crate: 'Break open a supply crate.',
      crateGun: 'Take a gun out of a crate.',
      freeze: (n: number): string => `Freeze ${num(n, 0)} zombies with one Freeze.`,
      magnet: (n: number): string => `Pull in ${num(n, 0)} XP orbs with one Magnet.`,
      allLoot: (n: number): string => `Take each of the ${num(n, 0)} kinds of crate loot at least once.`,
      crates: (n: number): string => `Break open ${num(n, 0)} supply crates over all your runs.`,
      rush: (n: number, sec: number): string => `Kill ${num(n, 0)} zombies within ${num(sec, 0)} seconds.`,
      rocket: (n: number): string => `Kill ${num(n, 0)} zombies with one rocket.`,
      round: (n: number): string => `Kill ${num(n, 0)} zombies with one bullet that goes right through them.`,
      fire: (n: number): string => `Kill ${num(n, 0)} zombies with fire in one run.`,
      dodge: (n: number): string => `Dodge ${num(n, 0)} blows in one run.`,
      manual: 'Win a run with manual aim from start to finish.',
      noHelp: 'Win a run without a reroll and without Revive.',
      untouched: (hp: number): string => `Win a run losing no more than ${num(hp, 0)} health in all.`,
      allChallenges: (n: number): string => `Win all ${num(n, 0)} challenges.`,
      groupHug: "Lose a run to an Exploder's blast.",
      declineGun: 'Leave a gun from a crate lying on the ground.',
      statue: (sec: number): string => `Do not take a single step for ${num(sec, 0)} seconds.`,
      soClose: (share: number): string => `Lose a run with ${pct(share)} or less of the Giant's health to go.`,
    } satisfies Record<Exclude<AchievementId, ChallengeId>, string | ((a: number, b: number) => string) | ((name: string) => string)>,
  },

  a11y: {
    gameCanvas: 'Game area',
  },

  debug: {
    /** A unit: the same in every language. */
    fps: 'FPS',
  },
};
