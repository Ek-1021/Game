// Do the city's surfaces catch the light the right way round? node lit.mjs
// Even detail pictures that tilt every pixel one way, drawn with the game's own material and mesh builder: a facet that
// leans to the light has to be brighter than a flat one, and one that leans away darker. Try new materials here too.
import { fakePage, openGame } from './stage.mjs';

const { createCanvas } = await fakePage();
const { load, close } = await openGame();
const T = await load('three');
const { createCityMaterial } = await load('/src/render/city/material.ts');
const { MeshBuilder } = await load('/src/render/city/mesh-builder.ts');
const { SURFACES } = await load('/src/render/city/pictures.ts');

const layer = SURFACES.findIndex((s) => s.kind === 'tiled');
const even = (r, g, b) => {
  const data = new Uint8Array(SURFACES.length * 4);
  for (let i = 0; i < SURFACES.length; i++) data.set([r, g, b, 255], i * 4);
  return Object.assign(new T.DataArrayTexture(data, 1, 1, SURFACES.length), { needsUpdate: true });
};
const canvas = createCanvas(64, 64, { backend: 'swiftshader' });
canvas.addEventListener ??= () => {};
const renderer = new T.WebGLRenderer({ canvas, context: canvas.getContext('webgl2') });
renderer.setSize(64, 64, false);

/** `n` is where the face looks, `right` and `down` how its picture lies on it. */
const FACES = {
  ground: { kind: 'ground', n: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1], build: (b) => b.floor(-5, -5, 5, 5, 0, { layer }) },
  floor: { kind: 'building', n: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1], build: (b) => b.floor(-5, -5, 5, 5, 0, { layer }) },
  'south wall': { kind: 'building', n: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0], build: (b) => b.box(-5, -5, -1, 5, 5, 0, { layer }) },
  'east wall': { kind: 'building', n: [1, 0, 0], right: [0, 0, 1], down: [0, -1, 0], build: (b) => b.box(-1, -5, -5, 0, 5, 5, { layer }) },
  mark: {
    kind: 'mark',
    n: [0, 0, 1],
    right: [1, 0, 0],
    down: [0, -1, 0],
    build: (b) => b.picture([[-5, 5, 0], [5, 5, 0], [5, -5, 0], [-5, -5, 0]], [0, 0, 1], { layer, u0: 0, u1: 1, v0: 0, v1: 1, w: 10, h: 10 }),
  },
};
const paint = even(40, 40, 40);
let wrong = 0;
for (const [name, f] of Object.entries(FACES)) {
  const builder = new MeshBuilder();
  f.build(builder);
  const geometry = builder.build();
  const n = new T.Vector3(...f.n);
  const camera = new T.PerspectiveCamera(20, 1, 0.1, 100);
  camera.position.copy(n).multiplyScalar(12).add(new T.Vector3(...f.right));
  if (f.n[1]) camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  const brightness = (tilt, from) => {
    const scene = new T.Scene();
    scene.add(new T.Mesh(geometry, createCityMaterial(f.kind, { uCityColor: { value: paint }, uCityDetail: { value: even(...tilt, 255) } }, { full: true })));
    // Strong, so that the fill light from the camera's side does not decide.
    const light = new T.DirectionalLight(0xffffff, 3.2);
    light.position.copy(from).multiplyScalar(20);
    scene.add(light);
    renderer.render(scene, camera);
    const px = new Uint8Array(4);
    const gl = renderer.getContext();
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px[0];
  };
  for (const [axis, toward, away] of [['right', [190, 128], [66, 128]], ['down', [128, 190], [128, 66]]]) {
    const from = n.clone().add(new T.Vector3(...f[axis])).normalize();
    const [a, flat, b] = [brightness(toward, from), brightness([128, 128], from), brightness(away, from)];
    const ok = a > flat && flat > b;
    if (!ok) wrong++;
    console.log(`${name}, light from its ${axis}:`.padEnd(32), `leaning to it ${a}, flat ${flat}, away ${b}`, ok ? 'ok' : 'WRONG');
  }
}
console.log(wrong ? `${wrong} wrong` : 'all lit the right way round');
await close();
process.exit(wrong ? 1 : 0);
