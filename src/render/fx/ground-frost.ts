/**
 * The street freezes over where the cold broke out: ferns of ice run outward
 * from the spot, stay while the freeze lasts and melt with it. One flat disc
 * laid over the ground's own heights, with the screen ice's texture bent round
 * its middle; lit and darkened like the street.
 */
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Mesh, MeshLambertMaterial, type Texture } from 'three';
import { PAL } from '../../config/palette';
import { groundHeightAt } from '../art/ground';
import { insertAfter } from '../art/shader-patch';
import { withVision } from '../art/vision';
import { FX } from './fx-config';

const RINGS = 9;
const SPOKES = 48;
/** Over the street and what is painted and stained on it. */
const LIFT = 0.016;

export class GroundFrost {
  readonly mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly uniforms = { uIce: { value: null as Texture | null }, uGrown: { value: 0 }, uMelt: { value: 0 }, uDeep: { value: new Color(PAL.frostDeep) } };
  private grown = 0;

  constructor() {
    const g = new BufferGeometry();
    const n = RINGS * (SPOKES + 1);
    const position = new BufferAttribute(new Float32Array(n * 3), 3);
    position.setUsage(DynamicDrawUsage);
    const strip = new Float32Array(n * 2);
    const normal = new Float32Array(n * 3);
    const index: number[] = [];
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s <= SPOKES; s++) {
        const i = r * (SPOKES + 1) + s;
        strip.set([(s / SPOKES) * 2, r / (RINGS - 1)], i * 2);
        normal[i * 3 + 1] = 1;
        if (r + 1 < RINGS && s < SPOKES) index.push(i, i + SPOKES + 2, i + 1, i, i + SPOKES + 1, i + SPOKES + 2);
      }
    }
    g.setAttribute('position', position);
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('strip', new BufferAttribute(strip, 2));
    g.setIndex(index);
    const material = new MeshLambertMaterial({ color: PAL.frost, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <common>', 'attribute vec2 strip;\nvarying vec2 vStrip;');
      shader.vertexShader = insertAfter(shader.vertexShader, '#include <begin_vertex>', 'vStrip = strip;');
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <common>',
        'varying vec2 vStrip;\nuniform sampler2D uIce;\nuniform float uGrown, uMelt;\nuniform vec3 uDeep;',
      );
      shader.fragmentShader = insertAfter(
        shader.fragmentShader,
        '#include <map_fragment>',
        [
          'vec3 frostIce = texture2D( uIce, vStrip ).rgb;',
          'float frostThere = smoothstep( vStrip.y - 0.02, vStrip.y + 0.12, uGrown * 1.12 );',
          'float frostLeft = clamp( frostIce.g * ( 1.0 + uMelt ) - uMelt * 2.0, 0.0, 1.0 );',
          'diffuseColor.rgb = mix( uDeep, diffuseColor.rgb, clamp( frostIce.b * 1.3 - 0.1, 0.0, 1.0 ) );',
          'diffuseColor.a = frostThere * frostLeft * ( 1.0 - smoothstep( 0.72, 1.0, vStrip.y ) ) * ' + FX.freeze.ground.opacity.toFixed(2) + ';',
        ].join('\n'),
      );
    };
    material.customProgramCacheKey = () => 'ground-frost';
    this.mesh = new Mesh(g, withVision(material));
    this.mesh.name = 'groundFrost';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  equip(ice: Texture): void {
    this.uniforms.uIce.value = ice;
  }

  /** The cold breaks out at (x, z). */
  start(x: number, z: number): void {
    const G = FX.freeze.ground;
    const p = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let r = 0; r < RINGS; r++) {
      const d = 0.12 + (r / (RINGS - 1)) * G.radius;
      for (let s = 0; s <= SPOKES; s++) {
        const a = (s / SPOKES) * Math.PI * 2;
        const px = x + Math.cos(a) * d;
        const pz = z - Math.sin(a) * d;
        p.setXYZ(r * (SPOKES + 1) + s, px, groundHeightAt(px, pz) + LIFT, pz);
      }
    }
    p.needsUpdate = true;
    this.grown = 1e-3;
  }

  reset(): void {
    this.grown = 0;
    this.mesh.visible = false;
  }

  sync(cold: number, dt: number): void {
    if (this.grown > 0) this.grown = Math.min(1, this.grown + dt / FX.freeze.ground.growSec);
    if (cold <= 0 && dt > 0) this.grown = 0;
    const left = 1 - this.grown;
    this.uniforms.uGrown.value = 1 - left * left * left;
    this.uniforms.uMelt.value = this.grown >= 1 ? 1 - cold : 0;
    this.mesh.visible = this.uniforms.uIce.value !== null && this.grown > 0;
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
