/**
 * The map of the city (Eren: "klasik bir harita görünümü"): opened with M or
 * the small button in the corner, it lies over the game, which stands still
 * meanwhile. The sheet itself is city-map-art.ts; here are the marks on it,
 * the list of what they mean, and the way back.
 */
import type { LootKind, WeaponId } from '../config/balance';
import { DEFAULT_LANG, stringsFor, type Strings } from '../config/strings';
import { placesOf, type Places } from '../sim/special-places';
import { CHUNK_SIZE } from '../sim/city-layout';
import { drawCity, onSheet, type MapCity } from './city-map-art';
import { LOOT_ICON } from './crate-options';
import { clear, h } from './dom';
import { icon, type IconName } from './icons';
import './city-map.css';

/** What the map shows of a run (a Run satisfies it). */
export interface CityMapSource {
  readonly map: MapCity;
  readonly player: { readonly x: number; readonly z: number; readonly facing: number };
  /** The crate that dropped, if it stands. */
  readonly crate: { readonly x: number; readonly z: number; readonly alive: boolean } | null;
  /** The army camp's crates: what is in them is known. */
  readonly campCrates: readonly { readonly x: number; readonly z: number; readonly alive: boolean; readonly loot: LootKind | null }[];
  /** Loot lying about, waiting to be taken. */
  readonly loot: readonly { readonly x: number; readonly z: number; readonly alive: boolean; readonly kind: LootKind; readonly gun: WeaponId | null }[];
}

type MarkKind = 'camp' | 'checkpoint' | 'crate' | 'loot';

interface Mark {
  readonly kind: MarkKind;
  readonly icon: IconName;
  readonly name: string;
  readonly x: number;
  readonly z: number;
}

/** What stands in the city now, in the order it is drawn: what matters most lies on top. */
export function marksOf(run: CityMapSource, t: Strings): Mark[] {
  const marks: Mark[] = [];
  if (run.map.places) {
    const { camp, checkpoints }: Places = placesOf(run.map.seed);
    marks.push({ kind: 'camp', icon: 'camp', name: t.cityMap.camp, x: (camp.cx + 1) * CHUNK_SIZE, z: (camp.cz + 1) * CHUNK_SIZE });
    for (const c of checkpoints) {
      const [x, z] = c.alongX ? [c.cx + 0.5, c.cz + 1] : [c.cx + 1, c.cz + 0.5];
      marks.push({ kind: 'checkpoint', icon: 'checkpoint', name: t.cityMap.checkpoint, x: x * CHUNK_SIZE, z: z * CHUNK_SIZE });
    }
  }
  for (const l of run.loot) if (l.alive) marks.push({ kind: 'loot', icon: l.gun ?? LOOT_ICON[l.kind], name: t.supply.loot[l.kind], x: l.x, z: l.z });
  for (const c of run.campCrates) if (c.alive) marks.push({ kind: 'crate', icon: c.loot ? LOOT_ICON[c.loot] : 'crate', name: c.loot ? t.cityMap.campCrate(t.supply.loot[c.loot]) : t.cityMap.crate, x: c.x, z: c.z });
  if (run.crate?.alive) marks.push({ kind: 'crate', icon: 'crate', name: t.cityMap.crate, x: run.crate.x, z: run.crate.z });
  return marks;
}

export interface CityMapOptions {
  text?: () => Strings;
  onClose: () => void;
}

export class CityMapView {
  readonly el: HTMLElement;
  private readonly title: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly sheet: HTMLElement;
  private readonly marks: HTMLElement;
  private readonly legend: HTMLElement;
  private readonly closeBtn: HTMLElement;
  private run: CityMapSource | null = null;
  /** What the canvas shows now. */
  private drawn = '';
  private readonly sizes: ResizeObserver | null;

  constructor(
    parent: HTMLElement,
    private readonly opts: CityMapOptions,
  ) {
    this.title = h('h2', { id: 'city-map-title' });
    this.canvas = h('canvas', { class: 'city-map-canvas', role: 'img' });
    this.marks = h('div', { class: 'city-map-marks', 'aria-hidden': 'true' });
    this.sheet = h('div', { class: 'city-map-sheet' }, [this.canvas, this.marks]);
    this.legend = h('ul', { class: 'city-map-legend' });
    this.closeBtn = h('button', { type: 'button', class: 'btn cut city-map-close' });
    this.closeBtn.addEventListener('click', () => opts.onClose());
    const side = h('div', { class: 'city-map-side' }, [this.title, this.legend, this.closeBtn]);
    this.el = h('section', { class: 'screen city-map', 'data-ui': true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'city-map-title' }, [this.sheet, side]);
    this.el.hidden = true;
    // Beside the map is back in the street too.
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) opts.onClose();
    });
    this.sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.paint());
    this.sizes?.observe(this.sheet);
    parent.append(this.el);
  }

  show(run: CityMapSource): void {
    this.run = run;
    this.el.hidden = false;
    this.write();
    this.paint();
    this.closeBtn.focus({ preventScroll: true });
  }

  hide(): void {
    this.run = null;
    this.el.hidden = true;
  }

  /** Rewrites the texts in the language in use. */
  relabel(): void {
    if (this.run) this.write();
  }

  dispose(): void {
    this.sizes?.disconnect();
  }

  private write(): void {
    const { run } = this;
    if (!run) return;
    const t = this.opts.text?.() ?? stringsFor(DEFAULT_LANG);
    this.title.textContent = t.maps.names.cinderfall;
    this.closeBtn.textContent = t.cityMap.close;
    const marks = marksOf(run, t);
    clear(this.marks);
    for (const m of marks) this.marks.append(this.mark(m.kind, m.icon, m.x, m.z));
    const here = this.mark('here', 'here', run.player.x, run.player.z);
    // The arrow's drawing points up, which is −Z in the city.
    here.firstElementChild!.setAttribute('style', `transform: rotate(${(Math.PI - run.player.facing).toFixed(3)}rad)`);
    this.marks.append(here);

    clear(this.legend);
    const rows = new Map<string, [string, IconName]>([[t.cityMap.you, ['here', 'here']]]);
    for (const m of [...marks].reverse()) if (!rows.has(m.name)) rows.set(m.name, [m.kind, m.icon]);
    for (const [name, [kind, image]] of rows) {
      this.legend.append(h('li', {}, [h('span', { class: 'map-mark', 'data-mark': kind, 'aria-hidden': 'true' }, icon(image)), h('span', {}, name)]));
    }
    this.canvas.setAttribute('aria-label', t.cityMap.spoken);
  }

  private mark(kind: MarkKind | 'here', image: IconName, x: number, z: number): HTMLElement {
    const [u, v] = onSheet(x, z);
    return h('span', { class: 'map-mark', 'data-mark': kind, style: `left: ${(u * 100).toFixed(2)}%; top: ${(v * 100).toFixed(2)}%` }, icon(image));
  }

  /** Draws the sheet, if the city or its size on the screen has changed. */
  private paint(): void {
    const { run, canvas } = this;
    if (!run) return;
    const side = Math.round(this.sheet.clientWidth * Math.min(3, window.devicePixelRatio || 1));
    const key = `${run.map.seed} ${run.map.places} ${side}`;
    if (side === 0 || key === this.drawn) return;
    canvas.width = canvas.height = side;
    const g = canvas.getContext('2d');
    if (!g) return;
    drawCity(g, side, run.map, getComputedStyle(this.title).fontFamily);
    this.drawn = key;
  }
}
