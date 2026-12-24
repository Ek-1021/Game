/**
 * Turkish. Must match the English table's shape (`satisfies Strings`); the
 * tests check line counts, empty texts and that both languages stay in step.
 */
import type { AttachmentValues } from './en';
import type { Strings } from './types';

const pct = (v: number): string => `%${Math.round(v * 100)}`;
const signed = (v: number): string => `${v < 0 ? '\u2212' : '+'}${pct(Math.abs(v))}`;
/** A number with at most `digits` decimals, grouped the Turkish way (1.234,5). */
const num = (v: number, digits: number): string => v.toLocaleString('tr-TR', { maximumFractionDigits: digits });

export const tr = {
  gameTitle: 'SON NÖBET',
  tagline: 'Sabaha kadar dayan.',
  story:
    'Salgının kırk birinci gecesi. Tahliye konvoyları çoktan gitti; şehirde ışığı yanan tek köşe bir askerin nöbet tuttuğu yer. Elinde eski bir tabanca var, şafağa on dakika.',
  loading: 'Şehir hazırlanıyor…',
  loadingCharacters: (percent) => `Karakterler yükleniyor… %${percent}`,

  menu: {
    play: 'BAŞLA',
    settings: 'AYARLAR',
    howTo: 'NASIL OYNANIR',
    resume: 'DEVAM',
    mainMenu: 'ANA MENÜ',
    retry: 'TEKRAR',
    back: 'GERİ',
    paused: 'DURAKLATILDI',
    stats: 'İSTATİSTİKLER',
    cheats: 'HİLELER',
    wiki: 'REHBER',
  },

  wiki: {
    warnTitle: 'SÜRPRİZBOZAN UYARISI',
    warnText:
      'Rehber oyundaki her şeyi anlatır: bütün kartları ve çıkma olasılıklarını, bütün silahları, eklentileri ve zombileri, sayılarıyla. Bunları kendin keşfetmek de oyunun keyfinin bir parçası.',
    open: 'REHBERİ AÇ',
    loading: 'Rehber açılıyor…',
    contents: 'İçindekiler',
    toTop: 'İçindekilere dön',
  },

  characters: {
    title: 'KARAKTERLER',
    hint: 'Bu gece kim dayanacak?',
    names: { soldier: 'Asker' },
    roles: { soldier: 'Son nöbetçi' },
    descs: {
      soldier: 'Eline geçen her silahı kullanmayı bilir.',
    },
    picture: (name: string): string => `${name}, nöbette`,
    startsWith: 'Başlangıç silahı',
    weapons: 'Silah seti',
    weaponSets: { soldier: 'Modern ateşli silahlar' },
    choose: 'HARİTA SEÇ',
  },

  maps: {
    title: 'HARİTALAR',
    hint: 'Başlamak için bir haritaya dokun.',
    names: { cinderfall: 'Kül Mahallesi' },
    descs: { cinderfall: 'Şehrin yıkık bir mahallesi: caddeler, parklar, çeşmeli meydanlar, otoparklar.' },
    playOn: (name: string): string => `${name} haritasında oyna`,
    picture: (name: string): string => `${name}, yukarıdan`,
    options: 'ZORLUK',
    picked: (time: string, difficulty: string): string => `${time} · ${difficulty}`,
    time: 'Zaman',
    times: { day: 'Gündüz', night: 'Gece' },
    dayHint: 'Şehir bildiğin gibi.',
    nightHint: (xpPct: number): string =>
      `Küreler ${pct(xpPct)} daha çok XP verir ama yalnızca önündeki bir koniyi görürsün: yanların ve arkan karanlıktır.`,
    difficulty: 'Zorluk',
    difficulties: { easy: 'Kolay', normal: 'Standart', hard: 'Zor', nightmare: 'Kâbus' },
    normalHint: 'Zombiler oldukları gibi.',
    effect: (hp: number, damage: number, attackSpeed: number, speed: number, count: number): string =>
      `Zombi canı ${signed(hp)}, hasarı ${signed(damage)}, saldırı hızı ${signed(attackSpeed)}, hareket hızı ${signed(speed)}, sayısı ${signed(count)}.`,
    hint2: 'Bir kez seçilir, sen değiştirene kadar her oyunda kalır. Oyun boyunca zaman değişmez.',
  },

  stats: {
    title: 'İSTATİSTİKLER',
    run: 'Bu oyun',
    valuesTitle: 'Değerler',
    upgrades: 'Geliştirmeler',
    time: 'Süre',
    kills: 'Öldürülen',
    level: 'Seviye',
    xpCollected: 'Toplanan XP',
    damageDealt: 'Verilen hasar',
    damageTaken: 'Alınan hasar',
    shotsFired: 'Atılan mermi',
    hits: 'İsabet',
    accuracy: 'İsabet oranı',
    cratesOpened: 'Açılan sandık',
    dodges: 'Kaçınılan vuruş',
    crits: 'Kritik vuruş',
    valuesHint: 'Nereden geldiğini görmek için bir değere dokun.',
    names: {
      damage: 'Hasar',
      pellets: 'Saçma',
      blastRadius: 'Patlama alanı',
      burn: 'Yanma',
      fireRate: 'Atış hızı',
      turnSpeed: 'Dönüş hızı',
      moveSpeed: 'Hareket hızı',
      maxHp: 'Maksimum can',
      range: 'Menzil',
      magazine: 'Şarjör',
      tank: 'Yakıt deposu',
      reloadTime: 'Şarjör değiştirme',
      refuelTime: 'Depo doldurma',
      shellTime: 'Fişek doldurma',
      pickupRadius: 'Toplama yarıçapı',
      pierce: 'Delme',
      xpGain: 'XP kazancı',
      regen: 'Yenilenme',
      critChance: 'Kritik şansı',
      dodge: 'Kaçınma',
    },
    rockets: (v: number): string => `${num(v, 0)} roket`,
    values: {
      damage: (v: number): string => num(v, 1),
      pellets: (v: number): string => `atışta ${num(v, 0)}`,
      blastRadius: (v: number): string => `${num(v, 1)} m`,
      burn: (v: number): string => `${num(v, 1)}/sn`,
      fireRate: (v: number): string => `${num(v, 2)}/sn`,
      turnSpeed: (v: number): string => `${num((v * 180) / Math.PI, 0)}°/sn`,
      moveSpeed: (v: number): string => `${num(v, 2)} m/sn`,
      maxHp: (v: number): string => num(v, 1),
      range: (v: number): string => `${num(v, 1)} m`,
      magazine: (v: number): string => `${num(v, 0)} mermi`,
      tank: (v: number): string => `${num(v, 1)} L`,
      reloadTime: (v: number): string => `${num(v, 2)} sn`,
      refuelTime: (v: number): string => `${num(v, 2)} sn`,
      shellTime: (v: number): string => `fişek başına ${num(v, 2)} sn`,
      pickupRadius: (v: number): string => `${num(v, 1)} m`,
      pierce: (v: number): string => `${num(v, 0)} zombi`,
      xpGain: (v: number): string => pct(v),
      regen: (v: number): string => `${num(v, 2)} can/sn`,
      critChance: (v: number): string => pct(v),
      dodge: (v: number): string => pct(v),
    },
    base: 'Temel',
    boost: 'Artış',
    none: 'yok',
    totalBoost: 'Toplam artış',
    current: 'Şu an',
    slot: { hands: 'Elde', belt: 'Belde', back: 'Sırtta' },
    weapon: 'Silah',
    weight: 'Ağırlık',
    pierceOverflow: (max: number): string => `Sınırı aşan delme (${num(max, 0)} üstü)`,
    gunPick: 'Silah seç',
    attachmentResting: (gun: string): string => `${gun} yeniden elinde olunca çalışmak üzere saklanıyor.`,
    attachmentUsed: 'Kullanıldı: bu oyunda seni bir kez geri getirdi.',
    noBoostYet: 'Henüz artış yok',
    levelOf: (level: number, max: number): string => `SV ${level}/${max}`,
    pctBoost: (v: number): string => `${v < 0 ? '\u2212' : '+'}${pct(Math.abs(v))}`,
    flatBoost: (v: number): string => `${v < 0 ? '\u2212' : '+'}${num(Math.abs(v), 1)}`,
    secondsBoost: (v: number): string => `${v < 0 ? '\u2212' : '+'}${num(Math.abs(v), 2)} sn`,
    percent: (v: number): string => pct(v),
    num,
  },

  howTo: {
    title: 'NASIL OYNANIR',
    desktop: [
      'Önce karakterini, sonra haritayı seç: haritaya dokununca oyun başlar.',
      'WASD ya da ok tuşlarıyla hareket et.',
      'Otomatik nişanda silah en yakın zombiye kendisi ateş eder.',
      'Manuel nişanda fareyle nişan al, sol tıkı basılı tutarak ateş et.',
      'Yeşil küreleri topla, seviye atla, bir geliştirme seç.',
      'En fazla iki silah taşırsın: bir hafif, bir ağır. Q ya da 1 ve 2 ile değiştir.',
      'Esc ile duraklat. 10. dakikada Dev gelir: onu yen.',
    ],
    touch: [
      'Önce karakterini, sonra haritayı seç: haritaya dokununca oyun başlar.',
      'Ekrana dokunup sürükleyerek hareket et.',
      'Otomatik nişanda silah en yakın zombiye kendisi ateş eder.',
      'Manuel nişanda sol çubuk yürütür, sağ çubuk nişan alır; sağa basılı tuttukça ateş eder.',
      'Yeşil küreleri topla, seviye atla, bir geliştirme seç.',
      'En fazla iki silah taşırsın: bir hafif, bir ağır. Silah düğmeleriyle değiştir.',
      '10. dakikada Dev gelir: onu yen.',
    ],
  },

  settings: {
    title: 'AYARLAR',
    language: 'Dil',
    aimMode: 'Nişan',
    aimAuto: 'Otomatik',
    aimManual: 'Manuel',
    aimAutoHint: 'Silah görüş hattındaki en yakın zombiye kendisi nişan alıp ateş eder.',
    aimManualHintDesktop: 'Fareyle nişan al, sol tıkı basılı tutarak ateş et.',
    aimManualHintTouch: 'Sol çubuk yürütür, sağ çubuk nişan alır. Sağa basılı tuttukça ateş eder.',
    volume: 'Ses düzeyi',
    mute: 'Sessiz',
    quality: 'Grafik',
    qualityAuto: 'Otomatik',
    qualityHigh: 'Yüksek',
    qualityLow: 'Düşük',
    showFps: 'Kare hızını göster',
    extraInfo: 'Ek bilgiler',
    extraInfoHint: 'Can çubuğu, hasar sayıları ve kaçınmalar',
    on: 'Açık',
    off: 'Kapalı',
    cheats: 'Hileler',
    cheatsHint: 'Evet seçilince duraklatma menüsüne Hileler düğmesi gelir.',
    yes: 'Evet',
    no: 'Hayır',
  },

  cheats: {
    title: 'HİLELER',
    hint: 'Her + bir adım ekler, her \u2212 bir adım geri alır. Değer sıfırın altına da inebilir.',
    source: 'Hile',
    level: 'Seviye',
    pending: (n: number): string => `${num(n, 0)} seçim bekliyor`,
    levelHint: 'Yeni seviyelerin kartları oyuna dönünce gelir.',
    damage: 'Hasar',
    fireRate: 'Atış hızı',
    turnSpeed: 'Dönüş hızı',
    range: 'Menzil',
    crit: 'Kritik şansı',
    moveSpeed: 'Hareket hızı',
    maxHp: 'Maksimum can',
    dodge: 'Kaçınma',
    pickup: 'Toplama menzili',
    xpGain: 'XP kazancı',
    regen: 'Yenilenme',
    health: (hp: number, max: number): string => `Can ${num(Math.ceil(hp), 0)}/${num(Math.round(max), 0)}`,
    heal: 'CANI DOLDUR',
    godMode: 'Ölümsüzlük',
    guns: 'Silahlar',
    gunsOpen: '+ EDİN',
    gunsTitle: 'SİLAHLAR',
    gunsHint: 'Bir silaha dokun: 1. seviyeden doğrudan eline gelir. En fazla bir hafif ve bir ağır silah. Silah ne kadar nadirse kartı o kadar seyrek gelir.',
    startingGun: 'Başlangıç silahı',
    get: 'Edin',
    owned: 'Sahipsin',
    gunGet: (name: string): string => `${name} edin`,
    gunOwned: (name: string): string => `${name}, sahipsin`,
    attachments: 'Eklentiler',
    attachmentsTitle: 'EKLENTİLER',
    attachmentsHint: 'Bir eklentiye dokununca hemen alınır. Bir silahın eklentisi için o silah sende olmalı.',
    needsGun: (gun: string): string => `${gun} gerekir`,
    used: 'Kullanıldı',
    attachmentGet: (name: string): string => `${name} al`,
    attachmentOwned: (name: string): string => `${name}, alındı`,
    attachmentLocked: (name: string, why: string): string => `${name}: ${why}`,
    infiniteAmmo: 'Sınırsız mermi',
    groups: { character: 'Karakter', game: 'Oyun', zombies: 'Zombiler' },
    gameSpeed: 'Oyun hızı',
    gameSpeedValue: (v: number): string => `${num(v, 1)}×`,
    crateRate: 'Sandık sıklığı',
    zombieNames: { walker: 'Yürüyen', spitter: 'Tükürgen', runner: 'Koşucu', exploder: 'Patlayan', tank: 'Azman', boss: 'Dev' },
    enemyStats: { hp: 'Can', damage: 'Hasar', speed: 'Hareket hızı', attackSpeed: 'Saldırı hızı' },
    stealth: 'Gizlilik',
    stealthHint: 'Koşarken, saldırana kadar neredeyse görünmez.',
    oneShot: 'Tek atış',
    oneShotHint: 'Patlaması canın ne olursa olsun seni öldürür. Ölümsüzlük yine korur.',
    slamArea: 'Yumruk alanı',
    spitSpeed: 'Tükürük hızı',
    raise: (name: string): string => `${name}: bir adım artır`,
    lower: (name: string): string => `${name}: bir adım azalt`,
  },

  hud: {
    levelShort: 'SV',
    dodged: 'KAÇINDI',
    revived: 'DİRİLDİN',
    pause: 'Duraklat',
    health: 'Can',
    kills: 'Öldürülen',
    ammo: 'Mermi',
    reloading: 'ŞARJÖR DEĞİŞİYOR',
    loading: 'DOLDURULUYOR',
    reloadingShort: 'ŞARJÖR',
    ammoHand: (hand: 'left' | 'right', count: string): string =>
      `${hand === 'left' ? 'Sol' : 'Sağ'} tabanca, mermi ${count}`,
    fuel: 'Yakıt',
    refuelling: 'YAKIT DOLUYOR',
    litresOf: (left: number, full: number): string => `${num(left, 1)}/${num(full, 0)} L`,
    litres: (v: number): string => `${num(v, 0)} L`,
    weapons: 'Silahlar',
    weaponButton: (gun: string, key: number): string => `${gun}, tuş ${key}`,
  },

  levelUp: {
    title: 'SEVİYE ATLADIN',
    subtitle: 'Bir geliştirme seç',
    fresh: 'YENİ',
    levelLabel: (from: number, to: number): string => (from === 0 ? 'YENİ' : `SV ${from} → ${to}`),
    keyHint: (n: number): string => `${n}`,
    newWeapon: 'Yeni silah',
    weaponLevel: (level: number): string => `SV ${level}`,
    reroll: 'Yenile',
    rerollKey: 'R',
    rerollLabel: (left: number): string =>
      left > 0 ? `Üç yeni kart çek, ${num(left, 0)} yenileme hakkı kaldı` : 'Yenileme hakkı kalmadı',
    once: 'TEK SEFER',
    replaces: (gun: string): string => `${gun} yerine`,
    swapTitle: 'SİLAH DEĞİŞSİN Mİ?',
    swapQuestion: (take: string, drop: string): string => `${take} alınsın, ${drop} atılsın mı?`,
    swapNote: (drop: string): string =>
      `${drop} kendi seviyesini kaybeder. Eklentileri ve ona işleyen geliştirmeler, onu yeniden aldığında çalışmak üzere saklanır.`,
    swapDrop: 'Atılacak',
    swapTake: 'Alınacak',
    swapYes: 'Evet, değiştir',
    swapNo: 'Hayır',
    damagePerShot: 'Atış başına hasar',
    magazineOrTank: 'Şarjör / depo',
    swapNone: '\u2014',
  },

  /** Kart nadirlikleri (U7), en sık görülenden başlayarak. */
  rarity: {
    common: 'Sıradan',
    uncommon: 'Sıra dışı',
    rare: 'Nadir',
    veryRare: 'Çok nadir',
    epic: 'Epik',
    legendary: 'Efsanevi',
  },

  upgrades: {
    pistol: {
      name: 'Glock 17',
      kind: 'Tabanca',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Hasar +${pct(damagePct)}, atış hızı +${pct(attackSpeedPct)}.`,
    },
    rifle: {
      name: 'M4A1 Karabina',
      kind: 'Tüfek',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Hasar +${pct(damagePct)}, atış hızı +${pct(attackSpeedPct)}.`,
      flavor: 'Efsanevi Navy SEAL deniz piyadesi Abdullah bu silahı avucunun içi gibi bilirdi.',
    },
    shotgun: {
      name: 'Taktik Pompalı',
      kind: 'Pompalı',
      desc: (damagePct: number, pellets: number, rangePct: number): string =>
        `Hasar +${pct(damagePct)}${pellets > 0 ? `, +${num(pellets, 0)} saçma` : ''}, menzil +${pct(rangePct)}.`,
    },
    sniper: {
      name: 'Nişancı Tüfeği',
      kind: 'Keskin nişancı',
      desc: (damagePct: number, pierce: number, attackSpeedPct: number, rangePct: number): string =>
        `Hasar +${pct(damagePct)}, ${num(pierce, 0)} zombinin daha içinden geçer, atış hızı +${pct(attackSpeedPct)}, menzil +${pct(rangePct)}.`,
    },
    minigun: {
      name: 'Altı Namlulu',
      kind: 'Makineli',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Hasar +${pct(damagePct)}, atış hızı +${pct(attackSpeedPct)}.`,
    },
    rocket: {
      name: 'Roketatar',
      kind: 'Patlayıcı',
      desc: (damagePct: number, blastRadiusPct: number): string =>
        `Hasar +${pct(damagePct)}, patlama alanı +${pct(blastRadiusPct)}.`,
    },
    flamethrower: {
      name: 'Alev Makinesi',
      kind: 'Yakıcı',
      desc: (damagePct: number, attackSpeedPct: number): string =>
        `Hasar +${pct(damagePct)}, atış hızı +${pct(attackSpeedPct)}.`,
    },
    hp: {
      name: 'Can',
      kind: 'Pasif',
      desc: (amount: number): string => `Maksimum can +${amount}. Eklenen kadar can yenilenir.`,
    },
    move: {
      name: 'Hareket Hızı',
      kind: 'Pasif',
      desc: (p: number): string => `Hareket hızı +${pct(p)}.`,
    },
    attackSpeed: {
      name: 'Saldırı Hızı',
      kind: 'Pasif',
      desc: (p: number): string => `Atış hızı +${pct(p)}.`,
    },
    damage: {
      name: 'Hasar',
      kind: 'Pasif',
      desc: (p: number): string => `Temel hasar +${pct(p)}.`,
    },
    piercing: {
      name: 'Delme',
      kind: 'Pasif',
      desc: (n: number): string =>
        `Mermiler ${n} zombinin içinden geçer, pompalı saçmaları da; nişancı tüfeği kendi delmesini ekler. Tabancada, roketatarda ve alev makinesinde işlemez.`,
    },
    pickup: {
      name: 'Toplama Menzili',
      kind: 'Pasif',
      desc: (p: number): string => `XP küreleri ${pct(p)} daha uzaktan çekilir.`,
    },
    xpGain: {
      name: 'XP Kazancı',
      kind: 'Pasif',
      desc: (p: number): string => `XP küreleri ${pct(p)} daha çok XP verir.`,
    },
    regen: {
      name: 'Yenilenme',
      kind: 'Pasif',
      desc: (perSec: number, pauseSec: number): string =>
        `Saniyede ${num(perSec, 2)} can yeniler. Hasar alınca ${num(pauseSec, 0)} sn durur.`,
    },
    range: {
      name: 'Menzil',
      kind: 'Pasif',
      desc: (p: number): string => `Her silahın menzili +${pct(p)}.`,
    },
    crit: {
      name: 'Kritik Vuruş',
      kind: 'Pasif',
      desc: (p: number, mult: number): string => `Kritik vuruş şansı +${pct(p)}. Kritik vuruş ${num(mult, 0)} kat hasar verir.`,
    },
    dodge: {
      name: 'Kaçınma',
      kind: 'Pasif',
      desc: (p: number): string =>
        `Kaçınma şansı +${pct(p)}. Kaçınılan vuruş hasar vermez. Azman'ın yumruğundan ve patlamalardan kaçınılamaz.`,
    },
  },

  attachments: {
    dualPistols: {
      name: 'Çift Tabanca',
      kind: 'Tabanca eklentisi',
      desc: (): string => 'Sol eline ikinci bir Glock, kendi şarjörü ve kendi şarjör değiştirmesiyle. Her tabanca kendi hedefini seçer.',
    },
    militaryDrum: {
      name: 'Askerî Tambur',
      kind: 'Tüfek eklentisi',
      desc: (v: AttachmentValues): string => `M4A1 için ${v.drumRounds} mermilik tambur şarjör. Şarjör değiştirme süresi aynı kalır.`,
    },
    speedloader: {
      name: 'Hızlı Doldurucu',
      kind: 'Pompalı eklentisi',
      desc: (v: AttachmentValues): string => `Taktik Pompalı'nın her fişeği ${pct(v.reloadCut)} daha kısa sürede dolar.`,
    },
    revive: {
      name: 'Diriliş',
      kind: 'Eklenti',
      desc: (v: AttachmentValues): string =>
        `Can sıfıra inince ${v.reviveHp} canla geri dönersin, ${v.reviveSec} saniye hiçbir şey sana zarar veremez. Oyun başına bir kez.`,
    },
    explosiveBullets: {
      name: 'Patlayıcı Mermiler',
      kind: 'Nişancı tüfeği eklentisi',
      desc: (v: AttachmentValues): string =>
        `Nişancı tüfeği mermisinin öldürdüğü her zombi patlar; ${num(v.explosiveRadius, 1)} m içindeki zombilere öldüren darbenin ${pct(v.explosiveShare)} kadarına varan hasar verir.`,
    },
    napalm: {
      name: 'Napalm Roketi',
      kind: 'Roketatar eklentisi',
      desc: (v: AttachmentValues): string =>
        `Roketin patladığı yerde ${num(v.napalmSec, 0)} sn ateş kalır: her ${num(v.napalmTickSec, 1)} sn'de içindeki her zombi roket hasarının ${pct(v.napalmTickShare)} kadarını kaybeder.`,
    },
  },

  heal: {
    name: 'İlk Yardım',
    kind: 'Malzeme',
    desc: (fraction: number): string => `Maksimum canın ${pct(fraction)} kadarını yeniler.`,
  },

  boss: {
    name: 'DEV',
    incoming: 'DEV GELİYOR',
  },

  supply: {
    dropped: 'İKMAL SANDIĞI',
    distance: (m: number): string => `${num(m, 0)} m`,
    indicator: (m: number): string => `İkmal sandığı, ${num(m, 0)} m uzakta`,
    loot: {
      heal: 'Sağlık çantası',
      damage: 'Hasar artışı',
      attackSpeed: 'Atış hızı artışı',
      xpGain: 'XP artışı',
      magnet: 'Mıknatıs',
      freeze: 'Dondurma',
      levelUp: 'Seviye atlama',
      gun: 'Silah',
    },
    got: {
      heal: (hp: number): string => `+${num(hp, 0)} can`,
      damage: (p: number): string => `Hasar +${pct(p)}`,
      attackSpeed: (p: number): string => `Atış hızı +${pct(p)}`,
      xpGain: (p: number): string => `XP kazancı +${pct(p)}`,
      magnet: (orbs: number): string => `Mıknatıs: ${num(orbs, 0)} XP küresi geliyor`,
      freeze: (sec: number): string => `Zombiler ${num(sec, 1)} sn dondu`,
      levelUp: (levels: number): string => `+${num(levels, 0)} seviye`,
    },
    gotGun: (gun: string): string => `${gun} artık senin`,
    boost: {
      damage: (p: number): string => `Hasar +${pct(p)}`,
      attackSpeed: (p: number): string => `Atış hızı +${pct(p)}`,
      xpGain: (p: number): string => `XP kazancı +${pct(p)}`,
      freeze: (): string => 'Donuk',
    },
    secondsLeft: (s: number): string => `${Math.ceil(s - 1e-6)} sn`,
    source: 'İkmal güçlendirmesi',
  },

  result: {
    victory: 'ŞAFAK SÖKTÜ',
    victorySub: 'Dev düştü. Nöbet bitti, sabah geldi.',
    defeat: 'NÖBET BİTTİ',
    defeatSub: 'Şehir bu gece seni de aldı.',
    time: 'Süre',
    kills: 'Öldürülen',
    level: 'Seviye',
  },

  a11y: {
    gameCanvas: 'Oyun alanı',
  },

  debug: {
    fps: 'FPS',
  },
} satisfies Strings;
