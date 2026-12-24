/**
 * Model lab (developer tool, not part of the game): lab.html?model=<name>
 *
 *   light=night|studio  game moonlight (default) or neutral studio light
 *   cam=close|game      orbit close-up (default) or the real game camera
 *                       angle + distance, to judge how a model reads in play
 *   angle=<deg>         model yaw; still = no turntable (for screenshots)
 *   zoom=<k>            close-up zoom factor
 *   focus=<x>,<y>,<z>   close-up looks at this point (m) instead of the model's centre
 *   pitch=<deg>         close-up camera pitch (the game camera looks down at 58°)
 *   anim=<name>         animation of a rigged model (links in the overlay)
 *   time=<sec>          freeze the animation at this time (for screenshots)
 *   radius=<m>          game camera view radius override (framing experiments)
 *
 * Drag rotates, wheel zooms.
 */
import { Box3, Color, MeshLambertMaterial, type Object3D, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { PAL, UI } from '../config/palette';
import { CATALOG } from '../render/art/catalog';
import { CAMERA } from '../render/camera-rig';
import { cameraDistanceForRadius } from '../render/camera-math';
import { QUALITY } from '../render/quality';
import { GameRenderer } from '../render/renderer';
import { SceneSetup } from '../render/scene-setup';

const DEG = Math.PI / 180;
const root = document.getElementById('lab')!;
const params = new URLSearchParams(location.search);
const names = Object.keys(CATALOG);
const name = params.get('model') && CATALOG[params.get('model')!] ? params.get('model')! : names[0]!;
const light = params.get('light') === 'studio' ? 'studio' : 'night';
const camMode = params.get('cam') === 'game' ? 'game' : 'close';
const still = params.has('still');
let yaw = Number(params.get('angle') ?? 35) * DEG;
let zoom = Number(params.get('zoom') ?? 1) || 1;
const pitchParam = Number(params.get('pitch'));
const entry = CATALOG[name]!;
const anims = entry.anims ?? [];
const anim = params.get('anim') && anims.includes(params.get('anim')!) ? params.get('anim')! : (anims[0] ?? '');
const frozenAt = params.has('time') ? Number(params.get('time')) || 0 : null;
const viewRadius = Number(params.get('radius')) || CAMERA.viewRadius;

const profile = QUALITY.high;
const view = new GameRenderer(root, profile);
const setup = new SceneSetup(profile);
if (light === 'studio') {
  (setup.scene.background as Color).set(PAL.labSky);
  setup.hemi.color.set(PAL.labLight);
  setup.hemi.groundColor.set(PAL.labLightGround);
  setup.hemi.intensity = 2.2;
  setup.moon.color.set(PAL.labLight);
  setup.moon.intensity = 2.6;
  (setup.baseGround.material as MeshLambertMaterial).color.set(PAL.labGround);
}

const camera = new PerspectiveCamera(camMode === 'game' ? CAMERA.fovDeg : 35, 1, 0.05, 500);
const built = await entry.build(anim);
const model: Object3D = built.object;
built.update?.(frozenAt ?? 0);
setup.scene.add(model);
model.updateMatrixWorld(true);

const bounds = built.bounds
  ? new Box3(new Vector3(-built.bounds.radius, 0, -built.bounds.radius), new Vector3(built.bounds.radius, built.bounds.height, built.bounds.radius))
  : new Box3().setFromObject(model);
const sphere = bounds.getBoundingSphere(new Sphere());
// The moon's shadow box covers the whole model (galleries and city blocks are large).
const reach = Math.max(8, Math.ceil(Math.max(-bounds.min.x, bounds.max.x, -bounds.min.z, bounds.max.z)));
setup.frame({ minX: -reach, maxX: reach, minZ: -reach, maxZ: reach }, 10);
setup.fog.near = 200;
setup.fog.far = 400;
setup.follow(0, 0);
const focus = sphere.center.clone();
const focusAt = (params.get('focus') ?? '').split(',').map(Number);
if (focusAt.length === 3 && focusAt.every(Number.isFinite)) focus.set(focusAt[0]!, focusAt[1]!, focusAt[2]!);

function placeCamera(): void {
  const aspect = view.width / Math.max(1, view.height);
  camera.aspect = aspect;
  let distance: number;
  let pitch: number;
  if (camMode === 'game') {
    pitch = CAMERA.pitchDeg * DEG;
    distance = cameraDistanceForRadius(viewRadius, CAMERA.fovDeg, aspect, CAMERA.pitchDeg);
    focus.set(0, CAMERA.lookHeight, 0);
  } else {
    pitch = (Number.isFinite(pitchParam) && params.has('pitch') ? pitchParam : (entry.pitchDeg ?? 18)) * DEG;
    const fit = sphere.radius / Math.sin((camera.fov * DEG) / 2) / Math.min(1, aspect);
    distance = (fit * 1.08) / zoom;
  }
  // Camera looks north (−Z) like the game camera, from the south.
  camera.position.set(focus.x, focus.y + Math.sin(pitch) * distance, focus.z + Math.cos(pitch) * distance);
  camera.lookAt(focus);
  camera.updateProjectionMatrix();
}

// ── overlay ────────────────────────────────────────────────────────────────
const ui = document.createElement('div');
ui.style.cssText =
  `position:absolute;left:12px;top:12px;font:12px/1.5 system-ui,sans-serif;color:${UI.text};` +
  `background:${UI.panel};padding:8px 10px;border-radius:6px;max-width:46ch`;
root.style.position = 'relative';
root.appendChild(ui);

function link(overrides: Record<string, string | null>, label: string, active: boolean): string {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null) p.delete(k);
    else p.set(k, v);
  }
  const style = active ? `color:${UI.xp};text-decoration:none` : `color:${UI.text}`;
  return `<a style="${style}" href="?${p.toString()}">${label}</a>`;
}

let tris = 0;
model.traverse((o) => {
  const g = (o as { geometry?: { getAttribute(n: string): { count: number } | undefined } }).geometry;
  const p = g?.getAttribute('position');
  if (p) tris += p.count / 3;
});

function drawOverlay(): void {
  ui.innerHTML =
    `<div><b>${name}</b> — ${entry.note}</div>` +
    `<div>${Math.round(tris)} üçgen · ${view.drawCalls()} çizim</div>` +
    `<div>${names.map((n) => link({ model: n }, n, n === name)).join(' · ')}</div>` +
    `<div>ışık: ${link({ light: null }, 'gece', light === 'night')} · ${link({ light: 'studio' }, 'stüdyo', light === 'studio')}` +
    ` · kamera: ${link({ cam: null }, 'yakın', camMode === 'close')} · ${link({ cam: 'game' }, 'oyun', camMode === 'game')}</div>` +
    (anims.length ? `<div>anim: ${anims.map((a) => link({ anim: a }, a, a === anim)).join(' · ')}</div>` : '');
}

// ── interaction ───────────────────────────────────────────────────────────
let dragX: number | null = null;
root.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('a')) return;
  dragX = e.clientX;
  root.setPointerCapture(e.pointerId);
});
root.addEventListener('pointermove', (e) => {
  if (dragX === null) return;
  yaw += (e.clientX - dragX) * 0.01;
  dragX = e.clientX;
});
root.addEventListener('pointerup', () => (dragX = null));
root.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    zoom = Math.min(8, Math.max(0.3, zoom * Math.exp(-e.deltaY * 0.001)));
    placeCamera();
  },
  { passive: false },
);
window.addEventListener('resize', () => {
  view.resize();
  placeCamera();
});

// ── loop ──────────────────────────────────────────────────────────────────
let last = performance.now();
let clock = 0;
let frames = 0;
function tick(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  if (!still && dragX === null) yaw += dt * 0.5;
  model.rotation.y = yaw;
  model.updateMatrix();
  built.update?.(frozenAt ?? clock);
  view.render(setup.scene, camera);
  if (frames++ % 30 === 0) drawOverlay();
  if (frames === 2) root.dataset.ready = '1';
  requestAnimationFrame(tick);
}

view.resize();
placeCamera();
requestAnimationFrame(tick);
