/** How the pistol picks its direction (chosen in Settings). */
export type AimMode = 'auto' | 'manual';

/**
 * One step of player intent, already in world space. `move` has length 0..1;
 * `aim` is a unit direction or null. Auto aim ignores `aim` and `fire`.
 */
export interface InputState {
  move: { x: number; z: number };
  aim: { x: number; z: number } | null;
  fire: boolean;
}

export function emptyInput(): InputState {
  return { move: { x: 0, z: 0 }, aim: null, fire: false };
}
