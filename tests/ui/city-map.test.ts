// @vitest-environment happy-dom
/** The map of the city: where the marks lie, what the list says, and that the sheet shows the run's own streets. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAP_INK } from '../../src/config/palette';
import { stringsFor, type Strings } from '../../src/config/strings';
import { Run } from '../../src/sim/run';
import { placesOf } from '../../src/sim/special-places';
import { CHUNK_SIZE } from '../../src/sim/city-layout';
import { WORLD_MAX, WORLD_MIN } from '../../src/sim/world-bounds';
import { CityMapView, marksOf } from '../../src/ui/city-map';
import { drawCity, MARGIN, onSheet, SHEET } from '../../src/ui/city-map-art';

const run = () => new Run({ seed: 3, aimMode: 'auto', spawning: false, crates: true });
const en = stringsFor('en');
const built: CityMapView[] = [];
function open(source: Run, text: () => Strings = () => en) {
  const view = new CityMapView(document.body, { text, onClose: () => {} });
  built.push(view);
  view.show(source);
  return view;
}
afterEach(() => {
  for (const v of built.splice(0)) v.dispose();
  document.body.innerHTML = '';
});

describe('the marks', () => {
  it('lie where the things stand: the city fills the sheet inside its margin', () => {
    expect(onSheet(WORLD_MIN, WORLD_MIN)).toEqual([MARGIN / SHEET, MARGIN / SHEET]);
    expect(onSheet(WORLD_MAX, WORLD_MAX)[0]).toBeCloseTo(1 - MARGIN / SHEET, 9);
    expect(onSheet((WORLD_MIN + WORLD_MAX) / 2, 0)[0]).toBeCloseTo(0.5, 9);
  });

  it('are the camp, its checkpoints, every crate that stands and the loot left lying', () => {
    const r = run();
    expect(marksOf(r, en).map((m) => m.kind).sort()).toEqual(['camp', ...Array(4).fill('checkpoint'), 'crate', 'crate', 'crate']);
    const { camp } = placesOf(3);
    expect(marksOf(r, en)[0]).toMatchObject({ x: (camp.cx + 1) * CHUNK_SIZE, z: (camp.cz + 1) * CHUNK_SIZE });
    r.placeCrate(r.player.x + 5, r.player.z);
    r.dropLoot('magnet', r.player.x - 5, r.player.z);
    r.damageCrate(r.campCrates[0]!, 1e6, 0, 1);
    const kinds = marksOf(r, en).map((m) => `${m.kind}:${m.icon}`);
    expect(kinds).toContain('crate:crate');
    expect(kinds).toContain('loot:pickup');
    expect(kinds.filter((k) => k.startsWith('crate:'))).toHaveLength(3);
  });

  it('leave the camp out in a city from before there was one', () => {
    const r = run();
    const old = { map: { seed: 3, places: false, chunk: r.map.chunk.bind(r.map) }, player: r.player, crate: null, campCrates: [], loot: [] };
    expect(marksOf(old, en)).toEqual([]);
  });
});

describe('the view', () => {
  it('puts the survivor on the sheet, turned the way they face, and names each kind of mark once', () => {
    const r = run();
    r.player.facing = Math.PI / 2;
    const { el } = open(r);
    const here = el.querySelector<HTMLElement>('.city-map-marks [data-mark="here"]')!;
    const [u, v] = onSheet(r.player.x, r.player.z);
    expect(parseFloat(here.style.left)).toBeCloseTo(u * 100, 1);
    expect(parseFloat(here.style.top)).toBeCloseTo(v * 100, 1);
    // Facing +x, the city's right: a quarter turn to the right of an arrow drawn pointing up.
    expect(here.innerHTML).toContain(`rotate(${(Math.PI / 2).toFixed(3)}rad)`);
    const names = [...el.querySelectorAll('.city-map-legend li')].map((li) => li.textContent);
    expect(names).toEqual(['You', 'Crate: Medkit', 'Crate: Level-up', 'Checkpoint', 'Army camp']);
  });

  it('follows the language', () => {
    let t = en;
    const view = open(run(), () => t);
    expect(view.el.querySelector('h2')!.textContent).toBe('Cinderfall');
    t = stringsFor('tr');
    view.relabel();
    expect(view.el.querySelector('h2')!.textContent).toBe('Kül Mahallesi');
    expect(view.el.querySelector('.city-map-close')!.textContent).toBe('SOKAĞA DÖN');
  });

  it('draws every house of the city where it stands, and the same run no other way for having been looked at', () => {
    const r = run();
    const fills: { ink: string; at: number[] }[] = [];
    const g = {
      fillStyle: '',
      fillRect(...at: number[]) {
        fills.push({ ink: this.fillStyle, at });
      },
      ...Object.fromEntries(['setTransform', 'strokeRect', 'beginPath', 'moveTo', 'lineTo', 'arc', 'closePath', 'fill', 'stroke', 'setLineDash', 'fillText'].map((n) => [n, vi.fn()])),
    };
    const before = JSON.stringify(r.save());
    drawCity(g as unknown as CanvasRenderingContext2D, 800, r.map, 'sans-serif');
    expect(JSON.stringify(r.save())).toBe(before);
    const drawn = fills.filter((f) => f.ink === MAP_INK.house || f.ink === MAP_INK.houseRuin).map((f) => f.at.join());
    let houses = 0;
    for (let cz = -4; cz <= 4; cz++) {
      for (let cx = -4; cx <= 4; cx++) {
        for (const b of r.map.chunk(cx, cz).buildings) {
          houses++;
          expect(drawn).toContain([b.x - b.w / 2, b.z - b.d / 2, b.w, b.d].join());
        }
      }
    }
    expect(houses).toBeGreaterThan(40);
    expect(drawn).toHaveLength(houses);
  });
});
