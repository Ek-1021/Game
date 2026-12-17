/**
 * Bodies, bullets and spit against the exact shapes of the city's props
 * (T1). Every solid prop type is placed alone in an empty chunk, off the
 * cell grid and turned, then walked into, shot past and spat over.
 */
import { describe, expect, it } from 'vitest';
import { PISTOL, PLAYER, SPITTER } from '../../src/config/balance';
import { distanceTo, level, segmentSpan, type Collider } from '../../src/sim/colliders';
import { assembleChunk, CHUNK_SIZE, type BuildingSpec, type PropPlacement, type PropType } from '../../src/sim/city-layout';
import { updateSpits } from '../../src/sim/enemy-sim';
import { Spit } from '../../src/sim/entities';
import { FlowField } from '../../src/sim/flowfield';
import { Run } from '../../src/sim/run';
import { spitFlight, spitHeight } from '../../src/sim/spit-arc';
import { WorldMap, type ChunkGenerator } from '../../src/sim/world-map';
import { updateBullets } from '../../src/sim/weapon-sim';

/** Every prop type a body cannot walk through. */
const SOLID: readonly PropType[] = [
  'car',
  'carBurnt',
  'van',
  'barrier',
  'streetlight',
  'trafficLight',
  'bench',
  'tree',
  'deadTree',
  'fountain',
  'planter',
  'trashBags',
  'dumpster',
  'fireBarrel',
  'rubblePile',
  'wallRuin',
  'booth',
  'hydrant',
];

/** Off the cell grid on purpose. */
const AT = { x: 20.37, z: 19.61 } as const;

function sizeOf(type: PropType): number {
  return type === 'wallRuin' ? 7 : type === 'rubblePile' ? 2.4 : 1;
}

function chunksWith(props: PropPlacement[], buildings: BuildingSpec[] = []): ChunkGenerator {
  return (cx, cz) =>
    assembleChunk(
      cx,
      cz,
      'plaza',
      new Uint8Array(CHUNK_SIZE * CHUNK_SIZE),
      cx === 0 && cz === 0 ? props.map((p) => ({ ...p })) : [],
      cx === 0 && cz === 0 ? buildings : [],
      [],
    );
}

function mapWith(props: PropPlacement[], buildings: BuildingSpec[] = []): WorldMap {
  return new WorldMap(1, chunksWith(props, buildings));
}

function place(type: PropType, rotDeg: number, variant = 0): PropPlacement {
  return { type, x: AT.x, z: AT.z, rot: (rotDeg * Math.PI) / 180, variant, scale: sizeOf(type) };
}

const BUILDING: BuildingSpec = { x: AT.x, z: AT.z, w: 8.5, d: 6, floors: 3, style: 'apartment', ruin: 0.3, front: 2, seed: 7 };

/** How far the farthest collider reaches from (x, z). */
function reach(cols: readonly Collider[]): number {
  return Math.max(...cols.map((c) => Math.hypot(c.x - AT.x, c.z - AT.z) + c.r));
}

/**
 * Walks a body of the player's radius in a straight line from one side of the
 * prop to the other, resolving collisions every 10 cm as the game does.
 * Returns the deepest it got into any collider (radius minus distance) and
 * whether its centre's path ever crossed a collider.
 */
function walkThrough(map: WorldMap, angle: number): { deepest: number; crossed: boolean; touched: boolean } {
  const cols = map.chunk(0, 0).colliders;
  const r = PLAYER.radius;
  const far = reach(cols) + r + 1;
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  const p = { x: AT.x - dx * far, z: AT.z - dz * far };
  let deepest = -Infinity;
  let crossed = false;
  let touched = false;
  const steps = Math.ceil((2 * far) / 0.1);
  for (let i = 0; i < steps; i++) {
    const px = p.x;
    const pz = p.z;
    p.x += dx * 0.1;
    p.z += dz * 0.1;
    map.resolveCircle(p, r);
    for (const c of cols) {
      const d = distanceTo(c, p.x, p.z);
      deepest = Math.max(deepest, r - d);
      if (d < r + 0.02) touched = true;
      if (segmentSpan(c, px, pz, p.x, p.z)) crossed = true;
    }
  }
  return { deepest, crossed, touched };
}

const DIRECTIONS = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => (d * Math.PI) / 180);

describe('walking into props', () => {
  for (const type of SOLID) {
    it.each([0, 30, 45])(`${type} turned %i° stops a body from every side`, (rot) => {
      for (const variant of [0, 1, 2]) {
        const map = mapWith([place(type, rot, variant)]);
        expect(map.chunk(0, 0).colliders.length, `${type}/${variant} has colliders`).toBeGreaterThan(0);
        for (const a of DIRECTIONS) {
          const w = walkThrough(map, a);
          const label = `${type}/${variant} at ${rot}°, walking ${Math.round((a * 180) / Math.PI)}°`;
          expect(w.touched, `${label}: reaches the prop`).toBe(true);
          expect(w.deepest, `${label}: sinks in by`).toBeLessThanOrEqual(0.01);
          expect(w.crossed, `${label}: passes through`).toBe(false);
        }
      }
    });
  }

  it('a building stops a body from every side', () => {
    const map = mapWith([], [BUILDING]);
    for (const a of DIRECTIONS) {
      const w = walkThrough(map, a);
      expect(w.touched).toBe(true);
      expect(w.deepest).toBeLessThanOrEqual(0.01);
      expect(w.crossed).toBe(false);
    }
  });

  it('cones, bushes and debris can be walked through', () => {
    for (const type of ['cone', 'bush', 'debris'] as PropType[]) {
      expect(mapWith([place(type, 30)]).chunk(0, 0).colliders, type).toHaveLength(0);
    }
  });
});

describe('the walking grid', () => {
  it('marks every cell a turned car touches, so zombies path around its corners', () => {
    const map = mapWith([place('car', 30)]);
    const ch = map.chunk(0, 0);
    let marked = 0;
    for (let z = 10; z < 30; z++) {
      for (let x = 10; x < 30; x++) {
        // Does any collider reach into this cell?
        const touches = ch.colliders.some((c) => {
          const nx = Math.max(x, Math.min(c.x, x + 1));
          const nz = Math.max(z, Math.min(c.z, z + 1));
          return distanceTo(c, nx, nz) <= 0 || distanceTo(c, x + 0.5, z + 0.5) < Math.SQRT1_2;
        });
        if (touches && ch.colliders.some((c) => distanceTo(c, x + 0.5, z + 0.5) < 0)) {
          expect(map.isWalkable(x + 0.5, z + 0.5), `cell ${x},${z}`).toBe(false);
          marked++;
        }
      }
    }
    expect(marked).toBeGreaterThan(5);
    // A corner cell: its centre is outside the car but the car reaches into it.
    let corner = 0;
    for (let z = 10; z < 30; z++) {
      for (let x = 10; x < 30; x++) {
        const centreOut = ch.colliders.every((c) => distanceTo(c, x + 0.5, z + 0.5) > 0);
        const reaches = ch.colliders.some((c) => segmentSpan(c, x, z + 0.5, x + 1, z + 0.5) || segmentSpan(c, x + 0.5, z, x + 0.5, z + 1));
        if (centreOut && reaches) {
          expect(map.isWalkable(x + 0.5, z + 0.5), `corner cell ${x},${z}`).toBe(false);
          corner++;
        }
      }
    }
    expect(corner).toBeGreaterThan(0);
  });

  it('routes the flow field around a car instead of through it', () => {
    const map = mapWith([place('car', 45)]);
    const flow = new FlowField(20);
    flow.update(AT.x + 6, AT.z, map);
    const ch = map.chunk(0, 0);
    // Follow the field from the far side; the path never enters the car.
    const p = { x: AT.x - 6, z: AT.z };
    const d = { x: 0, z: 0 };
    for (let i = 0; i < 200; i++) {
      if (!flow.direction(p.x, p.z, d)) break;
      p.x += d.x * 0.1;
      p.z += d.z * 0.1;
      for (const c of ch.colliders) expect(distanceTo(c, p.x, p.z)).toBeGreaterThan(0);
    }
    expect(Math.hypot(p.x - (AT.x + 6), p.z - AT.z)).toBeLessThan(1.5);
  });
});

/** Fraction along a→b where a bullet is stopped, or Infinity. */
function bullet(map: WorldMap, ax: number, az: number, bx: number, bz: number): number {
  return map.shotBlockedAt(ax, az, bx, bz, level(PISTOL.shotHeight));
}

describe('bullets', () => {
  it.each(['streetlight', 'car', 'van', 'wallRuin', 'booth', 'tree'] as PropType[])(
    'stop at a %s, which stands as tall as the gun',
    (type) => {
      const map = mapWith([place(type, 30)]);
      const t = bullet(map, AT.x - 8, AT.z, AT.x + 8, AT.z);
      expect(t).toBeLessThan(0.5);
      expect(t).toBeGreaterThan(0.25);
    },
  );

  it.each(['bench', 'trashBags', 'hydrant', 'barrier', 'rubblePile', 'fireBarrel'] as PropType[])('fly over a low %s', (type) => {
    const map = mapWith([place(type, 30)]);
    expect(bullet(map, AT.x - 8, AT.z, AT.x + 8, AT.z)).toBe(Infinity);
  });

  it('stop at the tall lid of an open dumpster but fly over a closed one', () => {
    // The lid stands up along the back edge, from the middle to the right end.
    expect(bullet(mapWith([place('dumpster', 0, 1)]), AT.x - 8, AT.z - 0.5, AT.x + 8, AT.z - 0.5)).toBeCloseTo(0.5, 6);
    expect(bullet(mapWith([place('dumpster', 0, 0)]), AT.x - 8, AT.z, AT.x + 8, AT.z)).toBe(Infinity);
  });

  it('stop at a building', () => {
    const map = mapWith([], [BUILDING]);
    expect(bullet(map, AT.x - 10, AT.z, AT.x + 10, AT.z)).toBeCloseTo((10 - 4.25 - 0.1) / 20, 6);
  });

  it('a bullet in flight stops at the side of a car', () => {
    const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith([place('car', 0)]) });
    const x = AT.x - 6;
    run.bullets.push({ x, z: AT.z, prevX: x, prevZ: AT.z, dirX: 1, dirZ: 0, traveled: 0, damage: 10, alive: true });
    for (let i = 0; i < 30; i++) updateBullets(run, 1 / 60);
    const hit = run.drainEvents().find((e) => e.type === 'bulletHit');
    expect(hit).toBeDefined();
    if (hit && hit.type === 'bulletHit') {
      expect(hit.enemyId).toBeNull();
      expect(hit.x).toBeLessThan(AT.x - 0.8);
      expect(hit.x).toBeGreaterThan(AT.x - 1.2);
    }
  });
});

/** A spitter at the west, the player 10 m east, and one prop in between. */
function spitScene(props: PropPlacement[], buildings: BuildingSpec[] = []): { run: Run; spit: Spit } {
  const run = new Run({ seed: 1, aimMode: 'manual', spawning: false, chunks: chunksWith(props, buildings) });
  const from = AT.x - 6;
  run.player.x = AT.x + 4;
  run.player.z = AT.z;
  const spit = new Spit(from, AT.z, 1, 0, 10, SPITTER.projectileSpeed, 12, SPITTER.projectileRadius);
  run.spits.push(spit);
  return { run, spit };
}

function fly(run: Run): { hitPlayer: boolean; x: number } | null {
  for (let i = 0; i < 120; i++) {
    updateSpits(run, 1 / 60);
    const landed = run.drainEvents().find((e) => e.type === 'spitLanded');
    if (landed && landed.type === 'spitLanded') return { hitPlayer: landed.hitPlayer, x: landed.x };
  }
  return null;
}

describe('spit', () => {
  it('follows the arc the renderer draws', () => {
    for (const p0 of [0, 0.3, 0.8]) {
      const f = spitFlight(p0, 0.1);
      for (const t of [0, 0.5, 1]) expect(f.h0 + f.h1 * t + f.h2 * t * t).toBeCloseTo(spitHeight(p0 + 0.1 * t, 0), 9);
    }
  });

  it('splashes on a car near where it lands and spares the player behind it', () => {
    // The car stands 2 m before the player: the spit is coming down there.
    const { run } = spitScene([{ ...place('car', 90), x: AT.x + 2 }]);
    const hp = run.player.hp;
    const r = fly(run);
    expect(r).not.toBeNull();
    expect(r?.hitPlayer).toBe(false);
    expect(r?.x ?? 0).toBeLessThan(AT.x + 2);
    expect(run.player.hp).toBe(hp);
  });

  it('flies over a bench mid-flight and still hits the player', () => {
    const { run } = spitScene([{ ...place('bench', 90), x: AT.x - 1 }]);
    const r = fly(run);
    expect(r?.hitPlayer).toBe(true);
  });

  it('stops at a bench right before it lands', () => {
    // Spit height drops under the bench's top over the last metre of a 10 m flight.
    const land = AT.x + 4;
    const { run } = spitScene([{ ...place('bench', 90), x: land - 0.6 }]);
    run.player.x = land + 1.5;
    const r = fly(run);
    expect(r?.hitPlayer).toBe(false);
    expect(r?.x ?? 0).toBeLessThan(land);
  });

  it('splashes on the tall part of a ruined wall and on a building', () => {
    const wall = spitScene([{ ...place('wallRuin', 90), x: AT.x }]);
    // Aim through the wall's tallest stretch (it runs along Z here).
    const tallest = wall.run.map.chunk(0, 0).colliders.reduce((a, b) => (b.top > a.top ? b : a));
    expect(tallest.top).toBeGreaterThan(spitHeight(0.6, 0));
    wall.spit.z = tallest.z;
    wall.run.player.z = tallest.z;
    expect(fly(wall.run)?.hitPlayer).toBe(false);
    const bld = spitScene([], [{ ...BUILDING, x: AT.x, w: 2 }]);
    expect(fly(bld.run)?.hitPlayer).toBe(false);
  });

  it('a spitter does not spit at a player hidden behind a building', () => {
    const map = mapWith([], [BUILDING]);
    expect(map.lineOfSight(AT.x - 8, AT.z, AT.x + 8, AT.z, SPITTER.mouthHeight)).toBe(false);
    expect(map.lineOfSight(AT.x - 8, AT.z + 8, AT.x + 8, AT.z + 8, SPITTER.mouthHeight)).toBe(true);
  });
});
