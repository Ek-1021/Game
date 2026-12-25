// Pictures of the game's real scene (its own code, shaders and files), drawn in software: node shot.mjs scenes/<name>.json
// The fields of a job are in README.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fakePage, kitOf, openGame } from './stage.mjs';

if (!process.argv[2]) throw new Error('node shot.mjs scenes/<name>.json');
const jobs = JSON.parse(readFileSync(process.argv[2], 'utf8'));
await fakePage();
const { load, close } = await openGame();
const T = await load('three');
const from = async (path, ...names) => {
  const m = await load(path);
  return names.map((n) => m[n]);
};
const [SceneSetup] = await from('/src/render/scene-setup.ts', 'SceneSetup');
const [CameraRig] = await from('/src/render/camera-rig.ts', 'CameraRig');
const [CityView] = await from('/src/render/city-view.ts', 'CityView');
const [SyncChunkBuilder] = await from('/src/render/city-builders.ts', 'SyncChunkBuilder');
const [GameView] = await from('/src/render/game-view.ts', 'GameView');
const [FxView] = await from('/src/render/fx-view.ts', 'FxView');
const [GameRenderer] = await from('/src/render/renderer.ts', 'GameRenderer');
const [QUALITY] = await from('/src/render/quality.ts', 'QUALITY');
const [Run] = await from('/src/sim/run.ts', 'Run');
const [loadCast] = await from('/src/render/skin/cast.ts', 'loadCast');
const [teleportDebug, spawnDebugCrowd] = await from('/src/app/debug.ts', 'teleportDebug', 'spawnDebugCrowd');
const [dawnOf, nightStrength, dayStrength] = await from('/src/render/night-view.ts', 'dawnOf', 'nightStrength', 'dayStrength');
const kit = await kitOf(load);
let cast = null;

/** The whole view of the game at one graphics level, with its files loaded. */
async function open(level, w, h, lang) {
  const q = QUALITY[level];
  const root = { clientWidth: w, clientHeight: h, prepend() {} };
  const renderer = new GameRenderer(root, q);
  const setup = new SceneSetup(q);
  const rig = new CameraRig();
  const city = new CityView(setup.scene, q, { builder: new SyncChunkBuilder(kit) });
  const game = new GameView(setup.scene, q);
  const fx = new FxView(setup.scene, q, { onCold: (cold) => setup.setFrost?.(cold) });
  cast ??= await loadCast(level === 'high' ? {} : { maxTexture: 1024 });
  game.equip(cast);
  // (Before beta 1.5 the effects took the guns alone.)
  fx.equip(cast.supply ? cast : cast.guns);
  if (city.textures) {
    await city.textures.load(level, lang);
    while (!city.textures.complete) city.textures.upload(renderer.renderer, 99);
  }
  return { q, root, renderer, setup, rig, city, game, fx };
}

/** Waits for the graphics side and gives the picture's pixels. */
function save(gl, out) {
  const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4;
      const d = (y * w + x) * 3;
      rgb[d] = px[s];
      rgb[d + 1] = px[s + 1];
      rgb[d + 2] = px[s + 2];
    }
  }
  const raw = join(tmpdir(), `shot-${process.pid}.rgb`);
  writeFileSync(raw, rgb);
  mkdirSync(dirname(out), { recursive: true });
  execFileSync('convert', ['-size', `${w}x${h}`, '-depth', '8', `rgb:${raw}`, out]);
  rmSync(raw);
}

const STILL = { move: { x: 0, z: 0 }, aim: null, aimPoint: null, firing: false };
const views = new Map();
for (const j of jobs) {
  const t0 = performance.now();
  const level = j.quality ?? 'high';
  const [w, h] = [j.w ?? 1280, j.h ?? 720];
  window.devicePixelRatio = j.dpr ?? 1;
  const lang = j.lang ?? 'en';
  const which = `${level} ${lang}`;
  if (!views.has(which)) views.set(which, await open(level, w, h, lang));
  const { q, root, renderer, setup, rig, city, game, fx } = views.get(which);
  root.clientWidth = w;
  root.clientHeight = h;
  const aspect = renderer.resize();
  rig.resize(aspect);
  setup.frame(rig.view, rig.distance);

  const run = new Run({ seed: j.seed ?? 7, timeOfDay: j.time ?? 'day', spawning: false, crates: true });
  run.invulnerable = true;
  run.setView(rig.view);
  if (j.at) teleportDebug(run, j.at[0], j.at[1]);
  if (j.crowd) spawnDebugCrowd(run, j.crowd);
  if (j.facing !== undefined) run.player.facing = (j.facing * Math.PI) / 180;
  const p = run.player;
  for (const s of [city, game, fx]) s.onRunStart?.(run);
  rig.snap(p.x, p.z);
  rig.update(p.x, p.z, 0.001);
  setup.follow(p.x, p.z);
  setup.setDawn(dawnOf(run));
  setup.setNight(nightStrength(run, 'playing'));
  setup.setDay(dayStrength(run, 'playing'));
  const ctx = { run, alpha: 1, dt: 0.016, frameSec: 0.016, time: 1, screen: 'playing', camera: rig, setup, renderer, quality: q };

  for (const kind of j.cheat ?? []) run.cheatLoot(kind);
  for (let i = 0; i < (j.live ?? 0); i++) {
    run.step(1 / 60, STILL);
    ctx.time += 1 / 60;
    const events = run.drainEvents();
    for (const s of [game, fx]) {
      s.onEvents?.(events, ctx);
      s.frame(ctx);
    }
  }
  if (j.crate) run.crate = { id: 1, x: p.x + j.crate[0], z: p.z + j.crate[1], rot: j.crate[2] ?? 0.4, hp: 1, maxHp: 1, flash: 0, age: 5, alive: true, loot: null };
  for (const [kind, x, z, gun] of j.loot ?? []) run.dropLoot(kind, p.x + x, p.z + z, gun ?? null).age = 3;
  for (const [x, z, value, crit] of j.orbs ?? []) Object.assign(run.dropOrb(p.x + x, p.z + z, value, !!crit), { age: 1, vx: 0, vz: 0 });
  run.drainEvents();
  // Nothing opens in front of a camera of its own.
  if (city.cutaway) city.cutaway.update = j.cam?.uncut ? () => {} : Object.getPrototypeOf(city.cutaway).update;
  // Blocks come one a frame.
  for (let i = 0; i < 12; i++) city.frame(ctx);
  for (const s of [game, fx]) for (let i = 0; i < 3; i++) s.frame(ctx);

  let camera = rig.camera;
  if (j.cam) {
    const o = j.cam.abs ? [0, 0] : [p.x, p.z];
    const { pos, look } = j.cam;
    camera = new T.PerspectiveCamera(j.cam.fov ?? 35, aspect, 0.1, 400);
    camera.position.set(o[0] + pos[0], pos[1], o[1] + pos[2]);
    camera.lookAt(o[0] + look[0], look[1], o[1] + look[2]);
    camera.updateMatrixWorld();
    if (j.cam.shadow) {
      const r = j.cam.shadow;
      setup.frame({ minX: -r, maxX: r, minZ: -r, maxZ: r }, rig.distance);
      setup.follow(o[0] + look[0], o[1] + look[2]);
    }
    setup.fog.near = 200;
    setup.fog.far = 400;
  }
  const hide = (process.env.HIDE ?? '').split(',').filter(Boolean);
  city.group.traverse((o) => {
    if (o.isMesh) o.visible = !hide.includes(o.name);
  });

  const gl = renderer.renderer.getContext();
  const px = new Uint8Array(4);
  const draw = () => {
    const t = performance.now();
    renderer.render(setup.scene, camera);
    // Comes back only when all is drawn.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return performance.now() - t;
  };
  const first = draw();
  if (j.bench) {
    const ms = Array.from({ length: j.bench }, draw).sort((a, b) => a - b);
    console.log(`${level} ${w}x${h}: first frame ${Math.round(first)} ms, then median ${Math.round(ms[ms.length >> 1])}, least ${Math.round(ms[0])}`);
  }
  renderer.render(setup.scene, camera);
  const { render, memory } = renderer.renderer.info;
  save(gl, j.out);
  const error = gl.getError();
  console.log(`${j.out}: ${render.calls} draws, ${render.triangles} triangles, ${memory.textures} textures, survivor at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, ${Math.round(performance.now() - t0)} ms${error ? `, GL ERROR ${error}` : ''}`);
}
await close();
process.exit(0);
