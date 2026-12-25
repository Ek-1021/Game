import { PerspectiveCamera, ShaderLib, UniformsUtils, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, it } from 'vitest';
import { openables } from '../../../src/render/city-chunk';
import { CUT_SLOTS, CUTAWAY, Cutaway, cutawayPatch, cutCode, hides, type Openable } from '../../../src/render/city/cutaway';
import { CHUNK_SIZE } from '../../../src/sim/city-layout';
import { WorldMap } from '../../../src/sim/world-map';

const PITCH = (58 * Math.PI) / 180;
const DIST = 30;

/** The play camera, following a survivor at (px, pz). */
function camera(px = 0, pz = 0, aspect = 16 / 9): PerspectiveCamera {
  const cam = new PerspectiveCamera(40, aspect, DIST * 0.25, 130);
  cam.position.set(px, 0.9 + DIST * Math.sin(PITCH), pz + DIST * Math.cos(PITCH));
  cam.lookAt(px, 0.9, pz);
  cam.updateMatrixWorld();
  return cam;
}

const block = (over: Partial<Openable> = {}): Openable => ({ x: 0, z: 8, w: 12, d: 12, nx: 1, nz: 1, tops: [10], ...over });

/** The height a thing is cut at, as the shader reads it. */
const heightOf = (c: Cutaway, slot: number, cx = 0, cz = 0): number => c.data[((cx & 7) + (cz & 7) * 8) * CUT_SLOTS + slot]!;

/** Lets `seconds` pass with the survivor standing at (px, pz). Nothing moves but the things that open: tenths of a second do. */
function stand(c: Cutaway, px: number, pz: number, seconds = 2): void {
  const cam = camera(px, pz);
  for (let t = 0; t < seconds; t += 0.1) c.update(cam, px, pz, 0.1);
}

describe('hides', () => {
  const cam = camera().position;

  it('knows what stands between a point and the camera, and how high', () => {
    expect(hides(block(), 0, 0, cam)).toBe(true);
    // Too low to reach the line of sight, or behind the point, or beside it.
    expect(hides(block({ tops: [3] }), 0, 0, cam)).toBe(false);
    expect(hides(block({ z: -8 }), 0, 0, cam)).toBe(false);
    expect(hides(block({ x: 14 }), 0, 0, cam)).toBe(false);
  });

  it('sees through where a ruin has lost its floors', () => {
    const ruin = block({ nx: 3, nz: 1, tops: [10, 3, 10] });
    expect(hides(ruin, 0, 0, cam)).toBe(false);
    expect(hides(ruin, -4, 0, cam)).toBe(true);
  });
});

describe('Cutaway', () => {
  it('takes a building in front of the survivor down to a floor plan, and only that one', () => {
    const c = new Cutaway();
    c.add(0, 0, [block(), block({ z: -10 }), block({ x: 16 })]);
    stand(c, 0, 0);
    expect(heightOf(c, 1)).toBeCloseTo(CUTAWAY.low);
    expect(heightOf(c, 2)).toBeGreaterThan(1000);
    expect(heightOf(c, 3)).toBeGreaterThan(1000);
  });

  it('is already as it should be when the world appears, and moves in between afterwards', () => {
    const c = new Cutaway();
    c.add(0, 0, [block()]);
    c.update(camera(), 0, 0, 1 / 60);
    expect(c.openAt(0, 8)).toBe(1);
    // Walks away north: it closes over several frames, going up all the while.
    let last = heightOf(c, 1);
    let steps = 0;
    const cam = camera(0, -40);
    for (let i = 0; i < 120; i++) {
      c.update(cam, 0, -40, 1 / 60);
      const h = heightOf(c, 1);
      expect(h).toBeGreaterThanOrEqual(last);
      if (h > last) steps++;
      last = h;
    }
    expect(c.openAt(0, 8)).toBe(0);
    expect(steps).toBeGreaterThan(CUTAWAY.seconds * 60 * 0.8);
  });

  it('does not flap at the edge: once open it stays so until it hides next to nothing', () => {
    const c = new Cutaway();
    c.add(0, 0, [block()]);
    // Where it opens for one who comes nearer, step by step from the north.
    let z = -30;
    const settle = (at: number): number => (stand(c, 0, at, 1.5), c.openAt(0, 8));
    while (settle(z) === 0) z += 0.25;
    expect(settle(z - 0.25)).toBe(1);
    // ... and it does close again farther off.
    expect(settle(z - 6)).toBe(0);
  });

  it('opens what reaches up to the camera, and leaves the low part of such a tower alone', () => {
    const at = camera().position;
    const c = new Cutaway();
    c.add(0, 0, [block({ x: at.x, z: at.z, w: 24, d: 6, tops: [34] })]);
    stand(c, 0, 0);
    expect(c.openAt(at.x, at.z)).toBe(1);
    const low = new Cutaway();
    low.add(0, 0, [block({ x: at.x, z: at.z, w: 24, d: 6, tops: [8] })]);
    stand(low, 0, 0);
    expect(low.openAt(at.x, at.z)).toBe(0);
  });

  it('forgets the last chunk in a row of the table when another moves in', () => {
    const c = new Cutaway();
    c.add(0, 0, [block()]);
    stand(c, 0, 0);
    c.drop(0, 0);
    c.add(8, 0, [block({ x: 8 * CHUNK_SIZE, z: -10 })]);
    expect(heightOf(c, 1)).toBeGreaterThan(1000);
  });

  it('thins a tree over whoever stands under it, by its leaves and not from above', () => {
    const c = new Cutaway();
    c.add(0, 0, [block({ x: 0, z: 1, w: 4, d: 4, tops: [4.8], crown: 1.9, leaves: true })]);
    stand(c, 20, 20);
    expect(heightOf(c, 1)).toBeGreaterThan(1000);
    stand(c, 0, 0.5);
    expect(c.openAt(0, 1)).toBe(1);
    // What the shader compares each leaf's turn with: every leaf's is above 0, the wood's is 0.
    expect(heightOf(c, 1)).toBe(0);
  });

  it('takes the roof off an open tent over whoever stands under it, and leaves its posts', () => {
    const c = new Cutaway();
    c.add(0, 0, [block({ x: 0, z: 1, w: 4, d: 4, tops: [2.8], crown: 2 })]);
    stand(c, 20, 20);
    expect(heightOf(c, 1)).toBeGreaterThan(1000);
    stand(c, 0, 0.5);
    expect(c.openAt(0, 1)).toBe(1);
    expect(heightOf(c, 1)).toBeCloseTo(CUTAWAY.low, 5);
  });

  it('leaves a tree its leaves while it hides nothing close to the survivor', () => {
    const tree = block({ x: 0, z: 0, w: 4, d: 4, tops: [4.8], crown: 1.9 });
    const at = (z: number, from?: Cutaway) => {
      const c = from ?? new Cutaway();
      if (!from) c.add(0, 0, [tree]);
      stand(c, 0, z, 1.6);
      return c.openAt(0, 0);
    };
    // The crown stands south of what it hides. Right behind it: open; well past it, or in front of it: whole.
    expect(at(-2)).toBe(1);
    expect(at(-14)).toBe(0);
    expect(at(6)).toBe(0);
    // Between the two it stays as it was, so that walking along its edge does not make it flicker.
    const edges = Array.from({ length: 60 }, (_, k) => -2 - k * 0.2);
    const c = new Cutaway();
    c.add(0, 0, [tree]);
    const away = edges.map((z) => at(z, c));
    const back = [...edges].reverse().map((z) => at(z, c)).reverse();
    const closes = away.indexOf(0);
    const opens = back.lastIndexOf(1);
    expect(closes).toBeGreaterThan(0);
    expect(opens).toBeLessThan(closes - 2);
  });

  it('never leaves the survivor hidden, anywhere in the real city', () => {
    const map = new WorldMap(7);
    const c = new Cutaway();
    const all: { o: Openable; key: string }[] = [];
    for (let cz = -2; cz <= 2; cz++) {
      for (let cx = -2; cx <= 2; cx++) {
        const list = openables(map.chunk(cx, cz));
        c.add(cx, cz, list);
        for (const o of list) all.push({ o, key: `${cx},${cz}` });
      }
    }
    let covered = 0;
    let opened = 0;
    for (let z = -40; z < 60; z += 3.7) {
      for (let x = -50; x < 50; x += 4.3) {
        if (!map.isWalkable(x, z)) continue;
        stand(c, x, z, 1.6);
        const cam = camera(x, z).position;
        for (const { o } of all) {
          const open = c.openAt(o.x, o.z);
          opened += open;
          if (!hides(o, x, z, cam)) continue;
          covered++;
          expect(open, `${o.crown ? 'tree' : 'building'} at ${o.x},${o.z} hides a survivor at ${x},${z}`).toBe(1);
        }
      }
    }
    expect(covered).toBeGreaterThan(10);
    expect(opened).toBeGreaterThan(covered);
  });
});

describe('cutCode', () => {
  it('says whose a face is, and whether it is gone or only seen once that is open', () => {
    expect(cutCode(0, 'shell', 9)).toBe(0);
    expect(cutCode(3, 'shell', 0)).toBe(3);
    expect(cutCode(3, 'shell', CUTAWAY.low + 0.1)).toBe(3 + 64);
    expect(cutCode(3, 'room', 0)).toBe(3 + 128);
    expect(cutCode(3, 'leaf', 0)).toBe(3 + 192);
    expect(cutCode(0, 'leaf', 0)).toBe(0);
    expect(() => cutCode(CUT_SLOTS, 'shell', 0)).toThrow();
  });
});

describe('cutawayPatch', () => {
  it('cuts with one clean edge: no dither, and everything wholly above it dropped before it is drawn', () => {
    const c = new Cutaway();
    for (const lib of ['standard', 'lambert'] as const) {
      const src = ShaderLib[lib];
      const shader = { uniforms: UniformsUtils.clone(src.uniforms), vertexShader: src.vertexShader, fragmentShader: src.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
      cutawayPatch(c.uniform).apply(shader);
      expect(shader.uniforms.uCut).toBe(c.uniform);
      expect(shader.vertexShader).toContain('texelFetch( uCut');
      expect(shader.vertexShader).toContain('cutGone');
      expect(shader.fragmentShader).toContain('if ( vCutY > vCut ) discard;');
      expect(shader.fragmentShader).not.toContain('gl_FragCoord.xy');
    }
  });
});
