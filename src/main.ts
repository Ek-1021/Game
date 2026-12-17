import { App } from './app/app';
import { spawnDebugCrowd } from './app/debug';
import { GameView } from './render/game-view';

const root = document.getElementById('app');
if (!root) throw new Error('#app missing');

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const debug = params.has('debug');
const app = new App(root, seedParam ? { seed: Number(seedParam) >>> 0 } : {});
app.addSystem(new GameView(app.setup.scene, app.quality));
app.start();
if (params.has('autostart')) app.newRun(seedParam ? Number(seedParam) >>> 0 : undefined);
if (debug) {
  (window as unknown as { __app: App }).__app = app;
  const crowd = Number(params.get('crowd') ?? 0);
  if (crowd > 0) {
    app.run.invulnerable = true;
    spawnDebugCrowd(app.run, crowd);
  }
}
root.dataset.ready = '1';
