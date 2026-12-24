import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Scene,
  Vector3,
} from 'three';
import { PAL } from '../config/palette';
import type { ViewBox } from '../config/balance';
import { NIGHT_VIEW, withVision } from './art/vision';
import { DAY, MOON_DIR, SUN_DIR } from './daylight';
import { FX } from './fx/fx-config';
import type { QualityProfile } from './quality';
import { paintWorldReflections } from './skin/reflections';

/** Lighting levels of the night and the day; dawn values blend in on a night's victory. */
const LIGHT = {
  hemiNight: 1.6,
  hemiDawn: 2.4,
  hemiDay: 1.9,
  moonNight: 3.0,
  sunDawn: 3.4,
  sunDay: 4.8,
  /** Directions toward the moon and the sun (from the followed point). */
  moonDir: MOON_DIR.clone().normalize(),
  sunDir: SUN_DIR.clone().normalize(),
  /** The day's haze begins farther off, so the far end of the street stays clear. */
  dayClear: 1.35,
  /** Distance of the shadow camera from its target. */
  lightDistance: 60,
} as const;

const up = new Vector3(0, 1, 0);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/**
 * Sky colour, fog, ambient hemisphere and a moon (by day: the sun) that casts shadows over the
 * visible area and follows the survivor (snapped to shadow texels so edges
 * do not crawl while walking).
 */
export class SceneSetup {
  readonly scene = new Scene();
  readonly hemi: HemisphereLight;
  readonly moon: DirectionalLight;
  readonly fog: Fog;
  /** Endless dark ground under the streamed city chunks. */
  readonly baseGround: Mesh;

  private shadowHalf = 24;
  private shadowMapSize = 2048;
  private readonly right = new Vector3();
  private readonly upInLight = new Vector3();
  private readonly tmp = new Vector3();
  private dawn = 0;
  private night = 0;
  private day = 0;
  private frost = 0;
  /** What `frame` was last given. */
  private reach = 0;
  private cameraDistance = 0;

  private readonly skyNight = new Color(PAL.sky);
  private readonly skyDawn = new Color(PAL.dawnSky);
  private readonly fogNight = new Color(PAL.fog);
  private readonly fogDawn = new Color(PAL.dawnFog);
  private readonly hemiSkyNight = new Color(PAL.hemiSky);
  private readonly hemiSkyDawn = new Color(PAL.dawnHemiSky);
  private readonly moonColor = new Color(PAL.moon);
  private readonly sunColor = new Color(PAL.dawnSun);
  private readonly frostColor = new Color(PAL.frostLight);
  private readonly skyDay = new Color(PAL.daySky);
  private readonly fogDay = new Color(PAL.dayFog);
  private readonly hemiSkyDay = new Color(PAL.dayHemiSky);
  private readonly hemiGroundNight = new Color(PAL.hemiGround);
  private readonly hemiGroundDay = new Color(PAL.dayHemiGround);
  private readonly daySun = new Color(PAL.daySun);

  constructor(profile: QualityProfile) {
    this.scene.background = this.skyNight.clone();
    this.fog = new Fog(PAL.fog, 30, 70);
    this.scene.fog = this.fog;

    this.hemi = new HemisphereLight(PAL.hemiSky, PAL.hemiGround, LIGHT.hemiNight);
    this.scene.add(this.hemi);

    this.moon = new DirectionalLight(PAL.moon, LIGHT.moonNight);
    this.moon.shadow.camera.near = 1;
    this.moon.shadow.camera.far = LIGHT.lightDistance * 2;
    this.moon.shadow.bias = -0.0004;
    this.moon.shadow.normalBias = 0.03;
    this.moon.shadow.radius = 2;
    this.scene.add(this.moon);
    this.scene.add(this.moon.target);

    const g = new PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    this.baseGround = new Mesh(g, withVision(new MeshLambertMaterial({ color: PAL.asphaltDark })));
    this.baseGround.scale.set(600, 1, 600);
    this.baseGround.position.y = -0.02;
    this.baseGround.receiveShadow = true;
    this.baseGround.name = 'baseGround';
    this.scene.add(this.baseGround);

    this.applyQuality(profile);
  }

  applyQuality(profile: QualityProfile): void {
    this.moon.castShadow = profile.shadows;
    if (profile.shadowMapSize !== this.shadowMapSize) {
      this.shadowMapSize = profile.shadowMapSize;
      this.moon.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      this.moon.shadow.map?.dispose();
      this.moon.shadow.map = null;
    } else {
      this.moon.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
    }
  }

  /** Fits fog and the shadow area to the camera's view. */
  frame(view: ViewBox, cameraDistance: number): void {
    const reach = Math.max(-view.minX, view.maxX, -view.minZ, view.maxZ);
    this.shadowHalf = reach + 4;
    const cam = this.moon.shadow.camera;
    cam.left = -this.shadowHalf;
    cam.right = this.shadowHalf;
    cam.top = this.shadowHalf;
    cam.bottom = -this.shadowHalf;
    cam.updateProjectionMatrix();
    this.reach = reach;
    this.cameraDistance = cameraDistance;
    this.placeFog();
  }

  /** Fog starts past the followed point and swallows the far edge of the view. */
  private placeFog(): void {
    const clear = 1 + (LIGHT.dayClear - 1) * this.day;
    this.fog.near = this.cameraDistance * 0.95 * clear;
    this.fog.far = (this.cameraDistance + this.reach * 1.6) * clear;
  }

  /** Moves the moon and its shadow box with the followed point. */
  follow(x: number, z: number): void {
    const dir = this.day > 0.5 ? LIGHT.sunDir : LIGHT.moonDir;
    this.right.crossVectors(up, dir).normalize();
    this.upInLight.crossVectors(dir, this.right).normalize();
    const texel = (2 * this.shadowHalf) / this.shadowMapSize;
    this.tmp.set(x, 0, z);
    const a = this.tmp.dot(this.right);
    const b = this.tmp.dot(this.upInLight);
    const da = Math.round(a / texel) * texel - a;
    const db = Math.round(b / texel) * texel - b;
    this.tmp.addScaledVector(this.right, da).addScaledVector(this.upInLight, db);
    this.moon.target.position.copy(this.tmp);
    this.moon.position.copy(this.tmp).addScaledVector(dir, LIGHT.lightDistance);
    this.moon.target.updateMatrixWorld();
    this.moon.updateMatrixWorld();
  }

  /** 0 = night, 1 = dawn (victory). */
  setDawn(t: number): void {
    const k = Math.max(0, Math.min(1, t));
    if (k === this.dawn) return;
    this.dawn = k;
    this.paintSky();
    this.paintLights();
  }

  /** 1 while a run by day is played: the sun is out (daylight.ts). */
  setDay(strength: number): void {
    const k = Math.max(0, Math.min(1, strength));
    if (k === this.day) return;
    this.day = k;
    DAY.uDay.value = k;
    paintWorldReflections(k);
    this.placeFog();
    this.paintSky();
    this.paintLights();
  }

  /** How cold a crate's freeze has made it (0..1): the world's light turns a little blue, the city's own lamps do not. */
  setFrost(cold: number): void {
    const k = Math.max(0, Math.min(1, cold));
    if (k === this.frost) return;
    this.frost = k;
    this.paintLights();
  }

  private paintLights(): void {
    const k = this.dawn;
    const F = FX.freeze.light;
    const blue = this.frost * F.mix;
    const lift = 1 + this.frost * F.lift;
    const d = this.day;
    this.fog.color.lerpColors(this.fogNight, this.fogDawn, k).lerp(this.fogDay, d);
    this.hemi.color.lerpColors(this.hemiSkyNight, this.hemiSkyDawn, k).lerp(this.hemiSkyDay, d).lerp(this.frostColor, blue);
    this.hemi.groundColor.lerpColors(this.hemiGroundNight, this.hemiGroundDay, d);
    this.hemi.intensity = lerp(lerp(LIGHT.hemiNight, LIGHT.hemiDawn, k), LIGHT.hemiDay, d) * lift;
    this.moon.color.lerpColors(this.moonColor, this.sunColor, k).lerp(this.daySun, d).lerp(this.frostColor, blue);
    this.moon.intensity = lerp(lerp(LIGHT.moonNight, LIGHT.sunDawn, k), LIGHT.sunDay, d) * lift;
  }

  /**
   * How strong the night's dark is (Y7: 0 by day, 1 at night, lifting with the
   * dawn). The world's surfaces darken in their shaders; this darkens the sky
   * behind them to the same level.
   */
  setNight(strength: number): void {
    const k = Math.max(0, Math.min(1, strength));
    if (k === this.night) return;
    this.night = k;
    this.paintSky();
  }

  private paintSky(): void {
    const sky = this.scene.background as Color;
    sky.lerpColors(this.skyNight, this.skyDawn, this.dawn).lerp(this.skyDay, this.day);
    sky.multiplyScalar(1 - this.night * (1 - NIGHT_VIEW.dark));
  }
}
