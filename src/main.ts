import { AchievementStore } from './achievements/store';
import { counterFor, WorldStats } from './achievements/world-stats';
import { AchievementSystem } from './app/achievement-system';
import { App } from './app/app';
import { bindDebugKeys, parseAt, spawnDebugCrowd, teleportDebug } from './app/debug';
import { SaveSystem } from './app/save-system';
import { keepOffline, registerOffline } from './app/offline';
import { AudioEngine } from './audio/audio-engine';
import { connectAudio } from './audio/connect';
import { fetchBytes, loadSamples } from './audio/samples';
import { SoundSystem } from './audio/sound-director';
import { CHARACTERS, type CharacterId, type WeaponId } from './config/balance';
import { characterPicture, gunPicture } from './render/character-picture';
import { WorkerChunkBuilder } from './render/city-builders';
import { loadKit } from './render/city/kit';
import { CityView } from './render/city-view';
import kitUrl from './assets/city/kit.bin?url';
import propsUrl from './assets/city/props.bin?url';
import { ColliderOverlay } from './render/debug-colliders';
import { FxView } from './render/fx-view';
import { GameView } from './render/game-view';
import { type Cast, loadCast } from './render/skin/cast';
import { browserStorage } from './settings/settings';
import { createDamageOverlay } from './ui/damage-overlay';
import { UiSystem } from './ui/ui-system';

const root = document.getElementById('app');
if (!root) throw new Error('#app missing');

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const debug = params.has('debug');
const app = new App(root, seedParam ? { seed: Number(seedParam) >>> 0 } : {});
// City chunks are built in a worker so streaming never stalls a frame.
const cityBuilder = new WorkerChunkBuilder(() =>
  typeof Worker === 'undefined' ? null : new Worker(new URL('./render/city-worker.ts', import.meta.url), { type: 'module' }),
  [kitUrl, propsUrl],
  loadKit,
);
const cityView = new CityView(app.setup.scene, app.quality, { builder: cityBuilder });
app.addSystem(cityView);
if (import.meta.env.PROD) cityView.textures.onLoaded = (urls) => void keepOffline(navigator, urls, location.href);
void cityView.textures.load(app.quality.level, app.settings.get().lang);
app.settings.subscribe((s) => cityView.textures.onLanguage(s.lang));
const gameView = new GameView(app.setup.scene, app.quality);
app.addSystem(gameView);
const fxView = new FxView(app.setup.scene, app.quality, { onVignette: createDamageOverlay(root), onCold: (cold) => app.setup.setFrost(cold) });
app.addSystem(fxView);
// The characters and guns are files; the menu shows at once and play waits for them.
let cast: Cast | null = null;
let castShare = 0;
// Audio waits for the first touch, click or key (browsers forbid sound before one).
const AudioCtor =
  window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
const audio = new AudioEngine(() => {
  if (!AudioCtor) throw new Error('Web Audio unavailable');
  return new AudioCtor();
});
connectAudio(audio, app.settings, window, document);
// The recordings come once the page itself has loaded; until then every sound is synthesised.
window.addEventListener('load', () => void loadSamples(audio, fetchBytes), { once: true });
app.addSystem(new SoundSystem(audio));
// Achievements, and the world's share of each where there is a counter to ask (the published game only).
const achievementStore = new AchievementStore(browserStorage());
const worldStats = new WorldStats(achievementStore, {
  url: counterFor(location.hostname, navigator),
  storage: browserStorage(),
  fetch: (url, init) => fetch(url, init),
  online: () => navigator.onLine !== false,
  now: Date.now,
});
const achievements = new AchievementSystem(achievementStore, () => app.settings.get().cheats, worldStats);
app.addSystem(achievements);
const saves = new SaveSystem(app, {
  storage: browserStorage(),
  achievements,
  cheatsOn: () => app.settings.get().cheats,
  aimMode: () => app.settings.get().aimMode,
});
app.addSystem(saves);
const save = (): void => saves.save();
window.addEventListener('pagehide', save);
document.addEventListener('visibilitychange', save);
// Installed on the home screen, the game may ask the device to keep its saves when space runs short.
if (matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) void navigator.storage?.persist?.().catch(() => false);
window.addEventListener('online', () => worldStats.reconnected());
window.addEventListener('load', () => worldStats.refresh(), { once: true });
// Each gun's card picture is drawn once, the first time it is needed.
const gunPictures = new Map<WeaponId, string | null>();
const portraits = new Map<CharacterId, string | null>();
const ui = new UiSystem(root, app, {
  sfx: audio,
  achievements,
  saves,
  thumbnail: (gun) => {
    if (!cast) return null;
    if (!gunPictures.has(gun)) gunPictures.set(gun, gunPicture(cast, gun, 256) || null);
    return gunPictures.get(gun) ?? null;
  },
  portrait: (id) => {
    if (!cast) return null;
    if (!portraits.has(id)) portraits.set(id, characterPicture(cast, CHARACTERS[id].startingGun, 640) || null);
    return portraits.get(id) ?? null;
  },
  loading: () => (!cast ? { characters: castShare } : cityView.loading ? 'city' : null),
  debug,
  canvas: app.renderer.renderer.domElement,
});
app.addSystem(ui);
app.start();
// The largest textures are for the best screens; elsewhere they would only fill the phone's memory.
const maxTexture = app.quality.level === 'high' ? undefined : 1024;
void loadCast({ onProgress: (share) => (castShare = share), ...(maxTexture ? { maxTexture } : {}) }).then((loaded) => {
  cast = loaded;
  gameView.equip(loaded);
  fxView.equip(loaded);
  ui.picturesReady();
  root.dataset.cast = '1';
});
if (params.has('autostart')) app.newRun(seedParam ? Number(seedParam) >>> 0 : undefined);
if (debug) {
  (window as unknown as { __app: App }).__app = app;
  (window as unknown as { __gameView: GameView }).__gameView = gameView;
  (window as unknown as { __audio: AudioEngine }).__audio = audio;
  const colliders = new ColliderOverlay(app.setup.scene);
  app.addSystem(colliders);
  bindDebugKeys(window, () => ({ screen: app.screen, run: app.run, toggleColliders: () => colliders.toggle() }));
  const at = parseAt(params.get('at'));
  if (at) {
    teleportDebug(app.run, at.x, at.z);
    app.cameraRig.snap(app.run.player.x, app.run.player.z);
  }
  const crowd = Number(params.get('crowd') ?? 0);
  if (crowd > 0) {
    app.run.invulnerable = true;
    spawnDebugCrowd(app.run, crowd);
  }
}
root.dataset.ready = '1';
// Offline play (built game only; the dev server has no sw.js). Registered after the page has
// loaded so caching the game never competes with starting it.
if (import.meta.env.PROD) {
  const register = (): void => void registerOffline(navigator, import.meta.env.BASE_URL);
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
