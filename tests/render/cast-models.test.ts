/**
 * The characters' and guns' files (src/assets/models, written by
 * scripts/models): complete, sound, the size of the thing they show, light
 * enough for a phone, and shining only where a warning or an eye shines.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { GUN_MODELS, isLongGun } from '../../src/render/art/models/guns';
import { RACK_ITEMS } from '../../src/render/art/models/gun-rack';
import { SUPPLY_ITEMS, supplyFile } from '../../src/render/art/models/supply-rack';
import { createPose } from '../../src/render/rig/rig';
import { EXPLODER_PARTS, SPITTER_PARTS, SURVIVOR_PARTS, WALKER_PARTS } from '../../src/render/rig/skeletons';
import { CAST_NAMES, type CastName } from '../../src/render/skin/cast';
import { parseSkinModel } from '../../src/render/skin/skin-model';
import { WEAPONS, type WeaponId } from '../../src/config/balance';
import { gunModel, MODEL_DIR, modelFile, posedBounds, skinModel, triangles } from './support/cast';

const PARTS: Record<CastName, readonly string[]> = {
  soldier: SURVIVOR_PARTS,
  walkerA: WALKER_PARTS,
  walkerB: WALKER_PARTS,
  spitter: SPITTER_PARTS,
  runner: WALKER_PARTS,
  tank: WALKER_PARTS,
  exploder: EXPLODER_PARTS,
  boss: WALKER_PARTS,
};
/** Triangles at most: a few in view, many, and a horde; there is one soldier and one Giant, so they have no third. */
const BUDGET: Record<CastName, number[]> = {
  soldier: [15000, 7000],
  walkerA: [4600, 2000, 950],
  walkerB: [4600, 2000, 950],
  spitter: [5500, 2400, 1150],
  runner: [7500, 3000, 1350],
  tank: [7000, 3000, 1550],
  exploder: [7500, 3000, 1350],
  boss: [9000, 4500],
};

describe('the character files', () => {
  for (const name of CAST_NAMES) {
    const m = skinModel(name);

    it(`(${name}) have the parts the poses move, in their order, joined to parts before them`, () => {
      expect(m.rig.parts.map((p) => p.name)).toEqual([...PARTS[name]]);
      m.rig.parts.forEach((p, i) => expect(p.parent).toBeLessThan(i));
      expect(m.bind).toHaveLength(m.rig.parts.length);
      for (const b of m.bind) expect(b.elements.every(Number.isFinite)).toBe(true);
    });

    it(`(${name}) have sound levels of detail within their budget`, () => {
      expect(m.levels).toHaveLength(BUDGET[name].length);
      m.levels.forEach((g, l) => {
        const n = g.getAttribute('position').count;
        expect(triangles(g), `level ${l}`).toBeLessThanOrEqual(BUDGET[name][l]!);
        const index = g.getIndex()!.array;
        let top = 0;
        for (const i of index) top = Math.max(top, i);
        expect(top).toBeLessThan(n);
        const [b, w] = [g.getAttribute('bones'), g.getAttribute('weights')];
        for (let i = 0; i < n; i++) {
          let sum = 0;
          for (let k = 0; k < 4; k++) {
            sum += w.getComponent(i, k);
            if (w.getComponent(i, k) > 0 && b.getComponent(i, k) >= m.rig.parts.length) throw new Error(`vertex ${i} hangs on no part`);
          }
          if (Math.abs(sum - 1) > 0.012) throw new Error(`vertex ${i}: weights add up to ${sum}`);
        }
      });
    });

    it(`(${name}) stand on the ground at rest, a person's height before any scaling`, () => {
      const b = posedBounds(m, createPose(m.rig));
      expect(b.min.y).toBeGreaterThan(-0.03);
      expect(b.min.y).toBeLessThan(0.03);
      expect(b.max.y).toBeGreaterThan(1.6);
      expect(b.max.y).toBeLessThan(2.1);
    });
  }

  it('refuse a file that is something else', () => {
    expect(() => parseSkinModel(new ArrayBuffer(64))).toThrow(/not a skinned model/);
    const wrong = modelFile('walkerA').slice(0);
    new Uint8Array(wrong).set(new TextEncoder().encode('{"format":2'), 8);
    expect(() => parseSkinModel(wrong)).toThrow();
  });
});

describe('the gun files', () => {
  it('span the gun table\u2019s butt to its muzzle, the muzzle at the front, on the gun\u2019s own axis', () => {
    for (const gun of Object.keys(WEAPONS) as WeaponId[]) {
      const g = gunModel(gun);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const { muzzle, butt } = GUN_MODELS[gun];
      expect(b.max.z, gun).toBeGreaterThan(muzzle[2] - 0.012);
      expect(b.max.z, gun).toBeLessThan(muzzle[2] + 0.03);
      if (butt) expect(b.min.z, gun).toBeLessThan(butt[2] + 0.012);
      expect(muzzle[1], gun).toBeGreaterThan(b.min.y);
      expect(muzzle[1], gun).toBeLessThan(b.max.y);
      expect(b.min.x, gun).toBeLessThan(0);
      expect(b.max.x, gun).toBeGreaterThan(0);
    }
  });

  it('have the overall lengths of the guns they are drawn from', () => {
    const length = (gun: WeaponId) => gunModel(gun).boundingBox!.getSize(new Vector3()).z;
    expect(length('pistol')).toBeGreaterThan(0.2); // Glock 17: 202 mm; a touch larger here, so it reads in his hand
    expect(length('pistol')).toBeLessThan(0.24);
    expect(Math.abs(length('rifle') - 0.756)).toBeLessThan(0.03); // M4A1, stock in: 756 mm
    expect(Math.abs(length('shotgun') - 1.0)).toBeLessThan(0.04); // a 20" pump gun: about 1 m
    expect(Math.abs(length('sniper') - 1.25)).toBeLessThan(0.03); // AXMC: 1250 mm
    expect(Math.abs(length('minigun') - 0.8016)).toBeLessThan(0.04); // M134: 801.6 mm
    expect(Math.abs(length('rocket') - 0.95)).toBeLessThan(0.09); // 950 mm, and a larger flare at its back
  });

  it('hang the military drum under the receiver: it stands out on both sides, and the rest of the gun is where it was', () => {
    const [plain, drum] = [gunModel('rifle'), gunModel('rifleDrum')];
    plain.computeBoundingBox();
    drum.computeBoundingBox();
    const [p, d] = [plain.boundingBox!, drum.boundingBox!];
    // Below the receiver: how far the magazine, or the drum, reaches to each side.
    const side = (item: 'rifle' | 'rifleDrum') => {
      const v = gunModel(item).getAttribute('position');
      let [lo, hi] = [0, 0];
      for (let i = 0; i < v.count; i++) {
        if (v.getY(i) > -0.06 || v.getZ(i) < 0.05) continue;
        lo = Math.min(lo, v.getX(i));
        hi = Math.max(hi, v.getX(i));
      }
      return [-lo, hi] as const;
    };
    side('rifleDrum').forEach((x, i) => expect(x).toBeGreaterThan(side('rifle')[i]! * 1.8));
    expect(d.min.y).toBeLessThan(-0.12);
    expect(d.max.z).toBeCloseTo(p.max.z, 2);
    expect(d.min.z).toBeCloseTo(p.min.z, 2);
  });

  it('keep every gun within what one gun in the hands may cost', () => {
    for (const item of RACK_ITEMS) {
      expect(triangles(gunModel(item)), item).toBeLessThan(15000);
      const n = gunModel(item).getAttribute('position').array as Float32Array;
      expect(n.every(Number.isFinite), item).toBe(true);
    }
  });

  it('name the guns held against the shoulder or the side', () => {
    expect(isLongGun('pistol')).toBe(false);
    for (const gun of ['rifle', 'shotgun', 'sniper', 'minigun', 'rocket', 'flamethrower'] as const) expect(isLongGun(gun), gun).toBe(true);
    expect(GUN_MODELS.sniper.support).toBe('handguard');
    for (const gun of ['minigun', 'rocket', 'flamethrower'] as const) expect(GUN_MODELS[gun].support, gun).toBe('grip');
  });
});

describe('the whole folder', () => {
  const files = readdirSync(MODEL_DIR).filter((f) => f !== 'CREDITS.md');

  it('has every model and its pictures, and no file nobody uses', () => {
    const wanted = new Set<string>();
    for (const n of [...CAST_NAMES, 'guns', 'loot']) for (const f of ['col.webp', 'nrm.jpg']) wanted.add(`${n}_${f}`);
    for (const n of CAST_NAMES) wanted.add(`${n}.snm`);
    for (const n of ['soldier', 'guns', 'loot']) wanted.add(`${n}_orm.jpg`);
    for (const i of RACK_ITEMS) wanted.add(`gun_${i}.snm`);
    for (const i of SUPPLY_ITEMS) wanted.add(`${supplyFile(i)}.snm`);
    wanted.add('frost.webp');
    wanted.add('splats.webp');
    expect([...files].sort()).toEqual([...wanted].sort());
  });

  it('stays small enough to be fetched on a phone\u2019s connection', () => {
    const bytes = files.reduce((n, f) => n + statSync(join(MODEL_DIR, f)).size, 0);
    // 9.1 MB of characters and guns, 1.1 MB of supply crate, loot and frost, 0.3 MB of blood and soot.
    expect(bytes).toBeLessThan(10.6e6);
  });

  it('holds the game\u2019s own format only, never the files a model was made from', () => {
    for (const f of files) expect(f).toMatch(/\.(snm|webp|jpg)$/);
    for (const f of files.filter((x) => x.endsWith('.snm'))) expect(readFileSync(join(MODEL_DIR, f)).subarray(0, 4).toString()).toBe('SNM1');
  });
});
