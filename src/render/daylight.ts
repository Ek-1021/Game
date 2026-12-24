/**
 * Day and night in one switch. Eren: "Gündüz modunda oynuyoruz ama pek gündüz
 * gibi durmuyor ... gerçekten gündüz olduğu belli olsun, hava aydınlık olsun."
 *
 * The city was painted and tuned under the moon, and a run by day used to have
 * that same moon. Now a day has a sun of its own, high in the south-west: it
 * lights the walls the camera sees, and its shadows are short and fall away
 * from the camera. All that follows from it reads the one uniform here, which
 * the scene (scene-setup.ts) writes: how far the materials of the city and of
 * the bodies lift their dark pictures, what glass and water mirror, whether
 * the lamps burn. The night, the menu's city and the pictures of the menus
 * are as they were: there it is 0.
 */
import { Vector3 } from 'three';

/** 0 = moonlight, 1 = full day. */
export const DAY = { uDay: { value: 0 } };

/** For what is lit away from the world (portraits): it never sees the day. */
export const NO_DAY = { uDay: { value: 0 } };

/** Direction to the light in the sky (world), by night and by day. */
export const MOON_DIR = new Vector3(-0.55, 1, -0.38);
export const SUN_DIR = new Vector3(-0.5, 1, 0.34);

/** What lights the ground by day: no lamp is on, and a fire is lost beside the sun (its flames still show). */
export const DAY_LAMPS = { street: 0, fire: 0 } as const;

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/** GLSL for a number, or a direction, that has one value by night and another by day. */
export const byDay = (night: number, day: number): string => (night === day ? f(night) : `mix( ${f(night)}, ${f(day)}, uDay )`);

export const lightDir = (): string => {
  const v = (d: Vector3) => `vec3( ${f(d.x)}, ${f(d.y)}, ${f(d.z)} )`;
  return `normalize( mix( ${v(MOON_DIR)}, ${v(SUN_DIR)}, uDay ) )`;
};
