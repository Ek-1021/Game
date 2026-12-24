/** From a loaded character to something the scene can draw: its crowd and its materials. */
import { type Color, DoubleSide, FrontSide, type Texture } from 'three';
import type { ShaderPatch } from '../art/shader-patch';
import type { QualityLevel } from '../quality';
import type { CastMember } from './cast';
import { createSkinDepthMaterial, createSkinMaterial } from './skin-material';
import { type CrowdMaterials, SkinnedCrowd } from './skinned-crowd';

export interface ActorOptions {
  flash: Color;
  quality: QualityLevel;
  patches?: ShaderPatch[];
  transparent?: boolean;
  depthWrite?: boolean;
  vision?: boolean;
  /** What its metal mirrors. */
  reflections?: Texture;
}

/** Normal maps and highlights everywhere but on the weakest phones. */
export function actorMaterials(member: CastMember, o: ActorOptions): (bones: SkinnedCrowd['bones']) => CrowdMaterials {
  return (bones) => ({
    body: createSkinMaterial({
      textures: member.textures,
      bones,
      flash: o.flash,
      detail: o.quality === 'low' ? 'plain' : 'full',
      cutout: member.cutout,
      side: member.twoSided ? DoubleSide : FrontSide,
      ...(o.patches ? { patches: o.patches } : {}),
      ...(o.transparent !== undefined ? { transparent: o.transparent } : {}),
      ...(o.depthWrite !== undefined ? { depthWrite: o.depthWrite } : {}),
      ...(o.reflections ? { reflections: o.reflections } : {}),
      ...(o.vision !== undefined ? { vision: o.vision } : {}),
    }),
    shadow: createSkinDepthMaterial({ bones, textures: member.textures, cutout: member.cutout }),
  });
}

export function createActor(name: string, member: CastMember, max: number, o: ActorOptions): SkinnedCrowd {
  return new SkinnedCrowd(member.model, max, name, actorMaterials(member, o));
}
