import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import type { ViewBox } from '../config/balance';
import { boundingBox, cameraDistanceForRadius, visibleGround } from './camera-math';

/** Framing of the play camera. */
export const CAMERA = {
  fovDeg: 40,
  /** Look-down angle from the horizon. */
  pitchDeg: 58,
  /** Ground radius around the survivor that is always on screen (both orientations). */
  viewRadius: 10,
  /** How fast the camera catches up with the survivor (per second). */
  followRate: 9,
  /** Height of the look-at point above the ground (chest height reads better than feet). */
  lookHeight: 0.9,
  /** Largest shake offset in metres at full trauma. */
  shakeMax: 0.45,
  /** Trauma lost per second. */
  shakeDecay: 1.8,
} as const;

/**
 * Third-person top-down camera that follows a ground point, keeps a fixed
 * radius visible whatever the screen shape, and shakes on impacts.
 */
export class CameraRig {
  readonly camera: PerspectiveCamera;
  /** Rotation around the vertical axis; 0 looks north (screen up = −Z). */
  yaw = 0;
  distance = 30;
  /** Visible ground relative to the followed point (yaw 0 frame). */
  view: ViewBox = { minX: -15, maxX: 15, minZ: -14, maxZ: 10 };
  /**
   * The ground the run plays on: what is visible, and never less than at zoom 1,
   * so zombies do not come from closer by for who only looks from closer by.
   */
  playView: ViewBox = this.view;

  private readonly focus = new Vector3();
  private trauma = 0;
  private time = 0;
  private readonly ray = new Raycaster();
  private readonly ground = new Plane(new Vector3(0, 1, 0), 0);
  private readonly ndc = new Vector2();
  private readonly hit = new Vector3();

  constructor() {
    this.camera = new PerspectiveCamera(CAMERA.fovDeg, 1, 0.5, 220);
  }

  /** Re-frames for a new aspect ratio (resize, rotation) or zoom. */
  resize(aspect: number, zoom = 1): void {
    this.camera.aspect = aspect;
    const usual = cameraDistanceForRadius(CAMERA.viewRadius, CAMERA.fovDeg, aspect, CAMERA.pitchDeg);
    this.distance = usual / zoom;
    this.camera.near = Math.max(0.5, this.distance * 0.25);
    this.camera.far = this.distance * 4.5;
    this.camera.updateProjectionMatrix();
    const ground = (distance: number): ViewBox => boundingBox(visibleGround(distance, CAMERA.fovDeg, aspect, CAMERA.pitchDeg));
    this.view = ground(this.distance);
    this.playView = zoom > 1 ? ground(usual) : this.view;
  }

  /** Jumps to a point without easing (new run, teleport). */
  snap(x: number, z: number): void {
    this.focus.set(x, CAMERA.lookHeight, z);
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(targetX: number, targetZ: number, dt: number): void {
    this.time += dt;
    const k = 1 - Math.exp(-CAMERA.followRate * dt);
    this.focus.x += (targetX - this.focus.x) * k;
    this.focus.z += (targetZ - this.focus.z) * k;
    this.focus.y = CAMERA.lookHeight;

    const pitch = (CAMERA.pitchDeg * Math.PI) / 180;
    const horiz = this.distance * Math.cos(pitch);
    // Screen-down direction in world space is (−sin yaw, cos yaw); the camera sits that way.
    const ox = -Math.sin(this.yaw) * horiz;
    const oz = Math.cos(this.yaw) * horiz;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (this.trauma > 0) {
      const a = this.trauma * this.trauma * CAMERA.shakeMax;
      const t = this.time;
      // Sum of incommensurate sines: smooth, never repeating noise.
      sx = a * (Math.sin(t * 37.1) * 0.6 + Math.sin(t * 61.7 + 1.3) * 0.4);
      sy = a * (Math.sin(t * 43.3 + 2.1) * 0.6 + Math.sin(t * 71.9 + 0.7) * 0.4) * 0.6;
      sz = a * (Math.sin(t * 53.9 + 4.2) * 0.6 + Math.sin(t * 29.3 + 3.3) * 0.4);
      this.trauma = Math.max(0, this.trauma - CAMERA.shakeDecay * dt);
    }
    this.camera.position.set(this.focus.x + ox + sx, this.focus.y + this.distance * Math.sin(pitch) + sy, this.focus.z + oz + sz);
    this.camera.lookAt(this.focus.x + sx, this.focus.y + sy, this.focus.z + sz);
    this.camera.updateMatrixWorld();
  }

  /** Point at chest height (where the pistol aims) under normalised device coordinates (−1..1). */
  aimPointAtNdc(nx: number, ny: number): { x: number; z: number } | null {
    this.ndc.set(nx, ny);
    this.ray.setFromCamera(this.ndc, this.camera);
    this.ground.constant = -CAMERA.lookHeight;
    const p = this.ray.ray.intersectPlane(this.ground, this.hit);
    return p ? { x: p.x, z: p.z } : null;
  }
}
