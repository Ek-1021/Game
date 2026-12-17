import { NoToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer, type Camera, type Scene } from 'three';
import type { QualityProfile } from './quality';

/**
 * Owns the WebGL canvas: colour pipeline (linear lighting, sRGB output, no
 * tone curve), shadows, pixel ratio and the dynamic resolution
 * scale used when frame time is too high.
 */
export class GameRenderer {
  readonly renderer: WebGLRenderer;
  width = 1;
  height = 1;
  /** 0.5..1 multiplier on the capped device pixel ratio (dynamic resolution). */
  resolutionScale = 1;
  contextLost = false;
  onContextChange: ((lost: boolean) => void) | null = null;

  private profile: QualityProfile;

  constructor(
    private readonly container: HTMLElement,
    profile: QualityProfile,
  ) {
    this.profile = profile;
    this.renderer = new WebGLRenderer({
      antialias: profile.level !== 'low',
      powerPreference: 'high-performance',
      stencil: false,
    });
    const r = this.renderer;
    r.outputColorSpace = SRGBColorSpace;
    // The palette is the look: no tone curve, so authored colours reach the
    // screen as designed. (ACES crushes dark tones to ~20 %, PBR Neutral
    // oversaturates them; both fight a night palette.) Light levels are
    // budgeted so lit surfaces stay below clipping; only flashes clip.
    r.toneMapping = NoToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = profile.shadows;
    r.shadowMap.type = PCFShadowMap;
    const canvas = r.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    // Its screen-reader label follows the chosen language (UiSystem sets it).
    container.prepend(canvas);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.onContextChange?.(true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.onContextChange?.(false);
    });
    this.resize();
  }

  setQuality(profile: QualityProfile): void {
    this.profile = profile;
    this.renderer.shadowMap.enabled = profile.shadows;
    this.renderer.shadowMap.needsUpdate = true;
    this.applyPixelRatio();
  }

  setResolutionScale(scale: number): void {
    const s = Math.max(0.5, Math.min(1, scale));
    if (Math.abs(s - this.resolutionScale) < 0.01) return;
    this.resolutionScale = s;
    this.applyPixelRatio();
  }

  /** Matches the canvas to its container; returns the aspect ratio. */
  resize(): number {
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.applyPixelRatio();
    return this.width / this.height;
  }

  render(scene: Scene, camera: Camera): void {
    if (this.contextLost) return;
    this.renderer.render(scene, camera);
  }

  /** Draw calls of the last frame (performance checks). */
  drawCalls(): number {
    return this.renderer.info.render.calls;
  }

  dispose(): void {
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private applyPixelRatio(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, this.profile.pixelRatioCap) * this.resolutionScale;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
  }
}
