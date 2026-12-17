import { App } from './app/app';
import { parseAt, spawnDebugCrowd, teleportDebug } from './app/debug';
import { AudioEngine } from './audio/audio-engine';
import { connectAudio } from './audio/connect';
import { SoundSystem } from './audio/sound-director';
import { WorkerChunkBuilder } from './render/city-builders';
import { CityView } from './render/city-view';
import { FxView } from './render/fx-view';
import { GameView } from './render/game-view';
import { createDamageOverlay } from './ui/damage-overlay';

const root = document.getElementById('app');
if (!root) throw new Error('#app missing');

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const debug = params.has('debug');
const app = new App(root, seedParam ? { seed: Number(seedParam) >>> 0 } : {});
// City chunks are built in a worker so streaming never stalls a frame.
const cityBuilder = new WorkerChunkBuilder(() =>
  typeof Worker === 'undefined' ? null : new Worker(new URL('./render/city-worker.ts', import.meta.url), { type: 'module' }),
);
app.addSystem(new CityView(app.setup.scene, app.quality, { builder: cityBuilder }));
app.addSystem(new GameView(app.setup.scene, app.quality));
app.addSystem(new FxView(app.setup.scene, app.quality, { onVignette: createDamageOverlay(root) }));
// Audio waits for the first touch, click or key (browsers forbid sound before one).
const AudioCtor =
  window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
const audio = new AudioEngine(() => {
  if (!AudioCtor) throw new Error('Web Audio unavailable');
  return new AudioCtor();
});
connectAudio(audio, app.settings, window, document);
app.addSystem(new SoundSystem(audio));
app.start();
if (params.has('autostart')) app.newRun(seedParam ? Number(seedParam) >>> 0 : undefined);
if (debug) {
  (window as unknown as { __app: App }).__app = app;
  (window as unknown as { __audio: AudioEngine }).__audio = audio;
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
