/**
 * The fires that burn in the city's barrels: one upright card per fire, all
 * in one draw call, on which a shader lets tongues of flame climb and tear
 * off. The light they throw is streetlights.ts.
 */
import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { PAL } from '../../config/palette';
import { groundHeightAt } from '../art/ground';
import { FX } from './fx-config';

export interface FireSpot {
  x: number;
  z: number;
}

const VERTEX = /* glsl */ `
  attribute vec4 at; // the fire's foot, and a number of its own
  uniform vec2 uSize;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv;
    vSeed = at.w;
    // Stands upright and turns about its own axis to face the camera.
    vec3 right = normalize( vec3( viewMatrix[ 0 ][ 0 ], 0.0, viewMatrix[ 2 ][ 0 ] ) );
    vec3 p = at.xyz + right * position.x * uSize.x + vec3( 0.0, uv.y * uSize.y, 0.0 );
    gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCore;
  uniform vec3 uBody;
  uniform vec3 uEdge;
  varying vec2 vUv;
  varying float vSeed;
  float hash( vec2 p ) {
    p = fract( p * vec2( 0.1031, 0.1030 ) );
    p += dot( p, p.yx + 33.33 );
    return fract( ( p.x + p.y ) * p.x );
  }
  float noise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
  }
  void main() {
    float y = vUv.y;
    float t = mod( uTime, 512.0 );
    vec2 q = vec2( vUv.x * 3.2 + vSeed * 7.0, y * 2.6 - t * 2.3 );
    float slow = noise( q );
    float fast = noise( q * 2.3 + vec2( 4.7, -t * 1.6 ) );
    // The higher, the more the draught pushes it about.
    float x = ( vUv.x - 0.5 ) * 2.0 + ( slow - 0.5 ) * 1.1 * y + sin( t * 2.1 + vSeed * 9.0 ) * 0.10 * y;
    float width = 0.62 * pow( 1.0 - y, 0.62 ) * smoothstep( -0.08, 0.16, y );
    float heat = 1.0 - abs( x ) / max( width, 0.001 );
    heat += ( slow * 0.65 + fast * 0.55 - 0.62 ) * ( 0.35 + 1.5 * y );
    heat -= y * y * 0.55;
    float a = smoothstep( 0.0, 0.22, heat );
    // Nothing reaches the card's own edge.
    a *= smoothstep( 1.0, 0.82, y ) * smoothstep( 1.0, 0.8, abs( vUv.x - 0.5 ) * 2.0 );
    if ( a < 0.01 ) discard;
    vec3 c = mix( uEdge, uBody, smoothstep( 0.02, 0.42, heat ) );
    c = mix( c, uCore, smoothstep( 0.42, 0.95, heat - y * 0.35 ) );
    // Glows on top of what is behind it, and hides a little of it.
    gl_FragColor = vec4( c * a, a * 0.45 );
    #include <colorspace_fragment>
  }
`;

export class Flames {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly at: InstancedBufferAttribute;

  constructor(readonly max: number) {
    const F = FX.barrel;
    const card = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', card.getAttribute('position'));
    g.setAttribute('uv', card.getAttribute('uv'));
    g.setIndex(card.getIndex());
    this.at = new InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.at.setUsage(DynamicDrawUsage);
    g.setAttribute('at', this.at);
    g.instanceCount = 0;
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSize: { value: [F.width, F.height] },
          uCore: { value: new Color(PAL.blastCore) },
          uBody: { value: new Color(PAL.fire) },
          uEdge: { value: new Color(PAL.flameEdge) },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    this.mesh.name = 'flames';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  /** How many fires burn. */
  get count(): number {
    return this.mesh.geometry.instanceCount;
  }

  /** Lets the fires burn that stand within reach of (px, pz). */
  update(fires: readonly FireSpot[], px: number, pz: number, time: number): void {
    const F = FX.barrel;
    let n = 0;
    for (const f of fires) {
      if (n >= this.max) break;
      if (Math.hypot(f.x - px, f.z - pz) > F.reach) continue;
      const seed = Math.abs(Math.sin(f.x * 12.9898 + f.z * 78.233) * 43758.5453) % 1;
      this.at.setXYZW(n++, f.x, groundHeightAt(f.x, f.z) + F.mouth, f.z, seed);
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    this.mesh.material.uniforms.uTime!.value = time;
    if (n > 0) this.at.needsUpdate = true;
  }

  /** Drawn for one frame without a single fire, so that its shader is ready before the first one. */
  warm(): void {
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
