/**
 * Ice on the screen while a freeze lasts: ferns of frost that creep in from
 * the edges, and melt back in the freeze's last seconds. It is drawn by the
 * game's own canvas, a frame along the edges in one draw call: the interface
 * lies over it and no touch ever meets it, and the middle of the screen, where
 * nothing is iced, costs nothing.
 *
 * The ice is a texture (scripts/models/frost_texture.py): a strip that starts
 * on the edge, with the moment each point freezes in red, the amount of ice in
 * green and its relief in blue.
 */
import { BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial, type Texture, Vector2, type WebGLRenderer } from 'three';
import { PAL } from '../../config/palette';
import { VISION } from '../art/vision';
import { FX } from './fx-config';

/** The strip's width against its depth. */
const STRIP_ASPECT = 1024 / 448;

const VERTEX = /* glsl */ `
  attribute vec2 inner;
  uniform vec2 uSize;
  uniform float uDepth;
  varying vec2 vAt;
  void main() {
    // Outer corners on the screen's own, inner ones a strip's depth inside it.
    vec2 p = position.xy - inner * 2.0 * uDepth / uSize;
    vAt = ( p * 0.5 + 0.5 ) * uSize;
    gl_Position = vec4( p, 0.0, 1.0 );
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uIce;
  uniform vec2 uSize;
  uniform float uDepth, uGrown, uMelt, uLight, uSolid;
  uniform vec3 uFrost, uDeep;
  varying vec2 vAt;

  /** How much ice there is, and its relief: from the edge \`away\` pixels off, at \`along\` it. */
  vec2 ice( float along, float away, float turn ) {
    // Only the corners lie within reach of two edges: elsewhere one of the two is not read.
    if ( away >= uDepth ) return vec2( 0.0 );
    vec3 t = texture2D( uIce, vec2( along / ( uDepth * ${STRIP_ASPECT.toFixed(4)} ) + turn, away / uDepth ) ).rgb;
    float there = smoothstep( t.r - 0.02, t.r + 0.10, uGrown * 1.12 );
    // Melting, the thin ice goes first and the veins last.
    float left = clamp( t.g * ( 1.0 + uMelt ) - uMelt * 2.0, 0.0, 1.0 );
    // Nothing is cut off where the strip ends.
    return vec2( there * left * ( 1.0 - smoothstep( 0.86, 1.0, away / uDepth ) ), t.b );
  }

  void main() {
    vec2 far = uSize - vAt;
    vec2 a = vAt.x < far.x ? ice( vAt.y, vAt.x, 0.0 ) : ice( vAt.y, far.x, 0.61 );
    vec2 b = vAt.y < far.y ? ice( vAt.x, vAt.y, 0.27 ) : ice( vAt.x, far.y, 0.83 );
    float thin = mix( ${FX.freeze.screen.top.toFixed(2)}, 1.0, smoothstep( 0.0, 1.0, far.y / uDepth ) );
    vec2 i = a.x > b.x ? a : b;
    float amount = max( a.x, b.x ) + min( a.x, b.x ) * 0.25;
    // Breath on cold glass: a faint mist under the ice, dense at the very edge.
    vec2 near = min( vAt, far ) / uDepth;
    float mist = pow( 1.0 - clamp( min( near.x, near.y ), 0.0, 1.0 ), 2.2 ) * uGrown * ( 1.0 - uMelt );
    vec3 colour = mix( uDeep, uFrost, clamp( i.y * 1.35 - 0.18, 0.0, 1.0 ) );
    float alpha = clamp( amount * ${FX.freeze.screen.opacity.toFixed(2)} + mist * ${FX.freeze.screen.mist.toFixed(2)}, 0.0, 0.92 );
    alpha *= thin * uSolid;
    if ( alpha < 0.004 ) discard;
    gl_FragColor = vec4( mix( uDeep, colour, clamp( amount * 2.0, 0.0, 1.0 ) ) * uLight, alpha );
    #include <colorspace_fragment>
  }
`;

/** The band between the screen's edges (`inner` 0) and a rectangle inside it (`inner` toward it). */
function frameGeometry(): BufferGeometry {
  const pos: number[] = [];
  const inner: number[] = [];
  for (const k of [0, 1]) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      pos.push(x, y, 0);
      inner.push(x * k, y * k);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    index.push(i, j, 4 + j, i, 4 + j, 4 + i);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('inner', new Float32BufferAttribute(inner, 2));
  g.setIndex(index);
  return g;
}

/** How deep the ice reaches from the edge on a screen this large (CSS pixels). */
export function frostDepth(width: number, height: number): number {
  const S = FX.freeze.screen;
  const share = height > width ? S.uprightShare : S.share;
  return Math.max(S.depth[0], Math.min(S.depth[1], Math.min(width, height) * share));
}

export class ScreenFrost {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly uniforms = {
    uIce: { value: null as Texture | null },
    uSize: { value: new Vector2(1, 1) },
    uDepth: { value: 100 },
    uGrown: { value: 0 },
    uMelt: { value: 0 },
    uLight: { value: 1 },
    uSolid: { value: 1 },
    uFrost: { value: new Color(PAL.frost) },
    uDeep: { value: new Color(PAL.frostDeep) },
  };
  private cold = 0;

  /** `still`: for a player who asked for less motion, the ice fades in and out where it is instead of growing. */
  constructor(private readonly still = false) {
    const material = new ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new Mesh(frameGeometry(), material);
    this.mesh.name = 'screenFrost';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
    this.mesh.visible = false;
    const size = new Vector2();
    this.mesh.onBeforeRender = (renderer) => {
      (renderer as unknown as WebGLRenderer).getSize(size);
      this.uniforms.uSize.value.copy(size);
      this.uniforms.uDepth.value = frostDepth(size.x, size.y);
      material.uniformsNeedUpdate = true;
    };
  }

  equip(ice: Texture): void {
    this.uniforms.uIce.value = ice;
  }

  /** Whether its picture has loaded. */
  get ready(): boolean {
    return this.uniforms.uIce.value !== null;
  }

  reset(): void {
    this.cold = 0;
    this.show(0, false);
  }

  /** How far the ice has come in, and how far it has melted, 0..1 each. */
  get state(): { grown: number; melt: number } {
    return { grown: this.uniforms.uGrown.value, melt: this.uniforms.uMelt.value };
  }

  /**
   * Shows the ice for how `cold` it is. Falling, it melts where it stands:
   * ice does not go back the way it came. `dt`: seconds of the run since the last call.
   */
  sync(cold: number, dt: number): void {
    this.show(cold, cold < this.cold, dt);
    this.cold = cold;
  }

  private show(cold: number, melting: boolean, dt = 0): void {
    const u = this.uniforms;
    u.uSolid.value = this.still ? cold : 1;
    if (cold <= 0) {
      u.uGrown.value = 0;
      u.uMelt.value = 0;
    } else if (this.still) {
      u.uGrown.value = 1;
    } else if (melting) {
      u.uMelt.value = 1 - cold;
    } else {
      // Fast at first, then the last of it creeps on for as long as it is cold.
      const S = FX.freeze.screen;
      const goal = 1 - (1 - cold) * (1 - cold);
      const reach = S.quick * goal + (u.uGrown.value > S.quick ? u.uGrown.value - S.quick : 0);
      u.uGrown.value = Math.min(1, Math.max(u.uGrown.value, reach) + (cold >= 1 ? dt / S.creepSec : 0));
      u.uMelt.value = Math.max(0, u.uMelt.value - dt * 2);
    }
    // At night the whole picture is dark, and ice in full light would dazzle.
    u.uLight.value = 1 - VISION.uVisionOn.value * FX.freeze.screen.nightDim;
    this.mesh.visible = u.uIce.value !== null && u.uGrown.value > 0 && u.uMelt.value < 1;
  }

  /** Drawn for one frame with nothing to see, so that its shader is ready before the first freeze. */
  warm(): void {
    this.uniforms.uMelt.value = 1;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
