import { App } from './app/app';

const root = document.getElementById('app');
if (!root) throw new Error('#app missing');

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const app = new App(root, seedParam ? { seed: Number(seedParam) >>> 0 } : {});
app.start();
if (params.has('autostart')) app.newRun(seedParam ? Number(seedParam) >>> 0 : undefined);
root.dataset.ready = '1';
