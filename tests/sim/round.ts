/**
 * A round in flight for tests that fly rounds by hand: a pistol round by
 * default, fields overridden by `o`. Every shot record is the round's own.
 */
import type { Bullet } from '../../src/sim/entities';

export function round(o: Partial<Bullet>): Bullet {
  return {
    kind: 'round',
    weapon: 'pistol',
    x: 0,
    z: 0,
    prevX: 0,
    prevZ: 0,
    dirX: 1,
    dirZ: 0,
    traveled: 0,
    damage: 10,
    speed: 34,
    range: 9,
    alive: true,
    pierce: 0,
    hits: [],
    knockback: 0.25,
    critChance: 0,
    shot: { struck: false, scorched: [], scorchedCrate: false },
    blast: null,
    napalm: null,
    flame: null,
    explosive: null,
    ...o,
  };
}
