/**
 * Renders a model once to a small picture (data URL) for the interface, such
 * as the gun on the pistol card. Uses its own short-lived WebGL context so the
 * game renderer's state is untouched, then releases it. Returns '' where WebGL
 * is unavailable; callers fall back to an icon.
 */
import {
  Box3,
  type BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { PAL } from '../config/palette';
import { createFlatMaterial } from './art/material';

/** Thumbnail camera: vertical field of view and how much room around the model. */
const FOV = 26;
const MARGIN = 1.06;
/** Mostly side-on from −X (muzzle to screen right), a little above and toward the muzzle. */
const VIEW_DIR = new Vector3(-0.94, 0.22, 0.26).normalize();

/**
 * Camera target (box centre) and the shortest distance along `dir` (unit, from
 * the target toward the camera) at which every corner of `box` lies inside a
 * square view of `fovDeg`, with `margin` room (1.05 = 5 %).
 */
export function thumbnailFraming(box: Box3, fovDeg: number, margin: number, dir: Vector3): { target: Vector3; distance: number } {
  const target = box.getCenter(new Vector3());
  const t = Math.tan((fovDeg * Math.PI) / 360);
  const forward = dir.clone().negate();
  const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0));
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = new Vector3().crossVectors(right, forward).normalize();
  const v = new Vector3();
  let distance = 0;
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        v.set(x, y, z).sub(target);
        // Depth toward the camera, and the corner's offsets across the view.
        const near = v.dot(dir);
        const need = near + (Math.max(Math.abs(v.dot(right)), Math.abs(v.dot(up))) * margin) / t;
        distance = Math.max(distance, need);
      }
  return { target, distance };
}

export interface ThumbnailView {
  /** From the model toward the camera (unit); side-on by default. */
  dir?: Vector3;
  /** Width over height of the picture; `size` is its height. Square by default. */
  aspect?: number;
  /** Strength of a soft light from the camera's side, for a face the key light misses; none by default. */
  fill?: number;
}

/**
 * Draws `geometry` (vertex coloured, flat shaded) seen from its left side and a
 * little above, lit like the night street; transparent background. Model
 * space: +Z is forward (the muzzle), so it points to the right.
 */
export function renderModelThumbnail(geometry: BufferGeometry, size: number, view: ThumbnailView = {}): string {
  if (typeof document === 'undefined') return '';
  let renderer: WebGLRenderer | null = null;
  const { dir = VIEW_DIR, aspect = 1, fill = 0 } = view;
  const material = createFlatMaterial({ roughness: 0.55, fog: false, vision: false });
  try {
    const canvas = document.createElement('canvas');
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(Math.round(size * aspect), size, false);
    renderer.setClearColor(new Color(0x000000), 0);

    const scene = new Scene();
    // Cool moon key from the viewer's side, warm street-lamp rim from behind:
    // the black polymer keeps its colour and the silhouette still reads.
    scene.add(new HemisphereLight(PAL.hemiSky, PAL.hemiGround, 1.8));
    const key = new DirectionalLight(PAL.moon, 4.2);
    key.position.set(-1.4, 1.5, 0.6);
    const rim = new DirectionalLight(PAL.lampWarm, 3.2);
    rim.position.set(1.2, 0.9, -1.4);
    scene.add(key, rim);
    if (fill > 0) {
      const front = new DirectionalLight(PAL.lampWarm, fill);
      front.position.copy(dir);
      scene.add(front);
    }
    const mesh = new Mesh(geometry, material);
    scene.add(mesh);

    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new Box3();
    const { target, distance } = thumbnailFraming(box, FOV, MARGIN, dir);
    const camera = new PerspectiveCamera(FOV, aspect, distance / 20, distance * 4);
    camera.position.copy(target).addScaledVector(dir, distance);
    camera.lookAt(target);

    renderer.render(scene, camera);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  } finally {
    material.dispose();
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
  }
}
