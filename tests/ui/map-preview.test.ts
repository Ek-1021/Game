// @vitest-environment happy-dom
/**
 * The map's picture on the maps screen (Y6), drawn from the game's own city
 * plan: the playable square seen from above, its blocks in their colours,
 * the buildings, trees and fountains, the invisible walls round it and
 * where Kerem starts.
 */
import { describe, expect, it } from 'vitest';
import { MAP } from '../../src/config/balance';
import { hexToCss, MAP_PREVIEW } from '../../src/config/palette';
import { CHUNK_SIZE, generateChunk, PLAYER_START } from '../../src/sim/city-layout';
import { MAP_PREVIEW_SEED, mapPreview } from '../../src/ui/map-preview';

describe('mapPreview', () => {
  const svg = mapPreview('Demirkent from above');
  const r = MAP.chunkRadius;
  const chunks: ReturnType<typeof generateChunk>[] = [];
  for (let cz = -r; cz <= r; cz++) for (let cx = -r; cx <= r; cx++) chunks.push(generateChunk(cx, cz, MAP_PREVIEW_SEED));

  it('covers exactly the playable square, and is read out by its label', () => {
    const size = (2 * r + 1) * CHUNK_SIZE;
    expect(svg.getAttribute('viewBox')).toBe(`${-r * CHUNK_SIZE} ${-r * CHUNK_SIZE} ${size} ${size}`);
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('Demirkent from above');
  });

  it('draws every block in its kind’s colour, every building, tree and fountain of the city plan', () => {
    const fills = [...svg.querySelectorAll('rect')].map((e) => e.getAttribute('fill'));
    const parks = chunks.filter((c) => c.kind === 'park').length;
    expect(fills.filter((f) => f === hexToCss(MAP_PREVIEW.park))).toHaveLength(parks);
    const buildings = chunks.reduce((n, c) => n + c.buildings.length, 0);
    const drawnBuildings = fills.filter((f) => f === hexToCss(MAP_PREVIEW.building) || f === hexToCss(MAP_PREVIEW.buildingRuined));
    expect(drawnBuildings).toHaveLength(buildings);
    expect(buildings).toBeGreaterThan(20);
    const circles = [...svg.querySelectorAll('circle')].map((e) => e.getAttribute('fill'));
    const fountains = chunks.reduce((n, c) => n + c.props.filter((p) => p.type === 'fountain').length, 0);
    expect(fountains).toBeGreaterThan(0);
    expect(circles.filter((f) => f === hexToCss(MAP_PREVIEW.water))).toHaveLength(fountains);
    const trees = chunks.reduce((n, c) => n + c.props.filter((p) => p.type === 'tree' || p.type === 'deadTree').length, 0);
    expect(circles.filter((f) => f === hexToCss(MAP_PREVIEW.tree))).toHaveLength(trees);
  });

  it('rings the square with the invisible walls and marks where Kerem starts', () => {
    expect(svg.querySelector('rect[fill="none"]')?.getAttribute('stroke')).toBe(hexToCss(MAP_PREVIEW.edge));
    const start = [...svg.querySelectorAll('circle')].find((c) => c.getAttribute('fill') === hexToCss(MAP_PREVIEW.start));
    expect(Number(start?.getAttribute('cx'))).toBe(PLAYER_START.x);
    expect(Number(start?.getAttribute('cy'))).toBe(PLAYER_START.z);
  });

  it('draws the same city every time', () => {
    expect(mapPreview('x').innerHTML).toBe(mapPreview('x').innerHTML);
  });
});
