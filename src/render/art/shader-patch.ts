/**
 * Small pieces of a three.js built-in shader changed before it compiles
 * (`onBeforeCompile`). Each has a stable key, part of the program cache key,
 * so three.js compiles one program per distinct set of patches.
 */
import type { WebGLProgramParametersWithUniforms } from 'three';

export interface ShaderPatch {
  /** Stable id; part of the program cache key. */
  key: string;
  apply(shader: WebGLProgramParametersWithUniforms): void;
}

/** Inserts `code` on the line after `marker` (throws if the marker is missing). */
export function insertAfter(src: string, marker: string, code: string): string {
  if (!src.includes(marker)) throw new Error(`shader marker missing: ${marker}`);
  return src.replace(marker, `${marker}\n${code}`);
}

/** Inserts `code` on the line before `marker` (throws if the marker is missing). */
export function insertBefore(src: string, marker: string, code: string): string {
  if (!src.includes(marker)) throw new Error(`shader marker missing: ${marker}`);
  return src.replace(marker, `${code}\n${marker}`);
}
