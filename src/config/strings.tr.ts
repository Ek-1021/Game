/**
 * Every player-facing text. Names and story are placeholders (spec header):
 * change them here and nowhere else.
 */
import type { UpgradeId } from './balance';

const pct = (v: number): string => `%${Math.round(v * 100)}`;

export const STR = {
  gameTitle: 'SON NÖBET',
  tagline: 'Sabaha kadar dayan.',
  heroName: 'Kerem',
  story:
    'Salgının kırk birinci gecesi. Tahliye konvoyları çoktan gitti; şehirde ışığı yanan tek köşe Kerem’in durduğu yer. Elinde eski bir tabanca var, şafağa on dakika.',
  loading: 'Şehir hazırlanıyor…',

  menu: {
    play: 'BAŞLA',
    settings: 'AYARLAR',
    howTo: 'NASIL OYNANIR',
    resume: 'DEVAM',
    mainMenu: 'ANA MENÜ',
    retry: 'TEKRAR',
    back: 'GERİ',
    paused: 'DURAKLATILDI',
  },

  howTo: {
    title: 'NASIL OYNANIR',
    desktop: [
      'WASD ya da ok tuşlarıyla hareket et.',
      'Otomatik nişanda silah en yakın zombiye kendisi ateş eder.',
      'Manuel nişanda fareyle nişan al, sol tıkı basılı tutarak ateş et.',
      'Yeşil küreleri topla, seviye atla, bir geliştirme seç.',
      'Esc ile duraklat. 10. dakikada Dev gelir: onu yen.',
    ],
    touch: [
      'Ekrana dokunup sürükleyerek hareket et.',
      'Otomatik nişanda silah en yakın zombiye kendisi ateş eder.',
      'Manuel nişanda sol joystick hareket, sağ joystick nişan; sağa basılı tuttukça ateş eder.',
      'Yeşil küreleri topla, seviye atla, bir geliştirme seç.',
      '10. dakikada Dev gelir: onu yen.',
    ],
  },

  settings: {
    title: 'AYARLAR',
    aimMode: 'Nişan',
    aimAuto: 'Otomatik',
    aimManual: 'Manuel',
    aimAutoHint: 'Silah görüş hattındaki en yakın zombiye kendisi nişan alıp ateş eder.',
    aimManualHintDesktop: 'Fareyle nişan al, sol tıkı basılı tutarak ateş et.',
    aimManualHintTouch: 'Sol joystick hareket, sağ joystick nişan. Sağa basılı tuttukça ateş eder.',
    volume: 'Ses düzeyi',
    mute: 'Sessiz',
    quality: 'Grafik',
    qualityAuto: 'Otomatik',
    qualityHigh: 'Yüksek',
    qualityLow: 'Düşük',
    showFps: 'Kare hızını göster',
    on: 'Açık',
    off: 'Kapalı',
  },

  hud: {
    levelShort: 'SV',
    pause: 'Duraklat',
    kills: 'Öldürülen',
  },

  levelUp: {
    title: 'SEVİYE ATLADIN',
    subtitle: 'Bir geliştirme seç',
    fresh: 'YENİ',
    levelLabel: (from: number, to: number): string => (from === 0 ? 'YENİ' : `SV ${from} → ${to}`),
    keyHint: (n: number): string => `${n}`,
  },

  upgrades: {
    pistol: {
      name: 'Glock 17',
      kind: 'Tabanca',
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
  } satisfies Record<UpgradeId, { name: string; kind: string; desc: (...a: number[]) => string }>,

  heal: {
    name: 'İlk Yardım',
    kind: 'Malzeme',
    desc: (fraction: number): string => `Maksimum canın ${pct(fraction)} kadarını yeniler.`,
  },

  boss: {
    name: 'DEV',
    incoming: 'DEV GELİYOR',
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

  debug: {
    fps: 'FPS',
  },
} as const;

export function formatTime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
