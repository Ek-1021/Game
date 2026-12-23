/**
 * Each map's picture on the maps screen, and the same picture small and
 * already blurred, which stands behind the maps and their options in place
 * of the 3D city (a live blur over the canvas would cost a phone frames).
 * How the two files are made: docs/handover/tasks-2026-12-23.md.
 */
import type { MapId } from '../config/balance';
import { h } from './dom';
import demirkent from '../assets/maps/demirkent.webp';
import demirkentBackdrop from '../assets/maps/demirkent-backdrop.webp';

export interface MapArt {
  /** 16:9. */
  picture: string;
  backdrop: string;
}

export const MAP_ART: Readonly<Record<MapId, MapArt>> = {
  demirkent: { picture: demirkent, backdrop: demirkentBackdrop },
};

/** The map's picture for its card; `label` is read out in place of it. */
export function mapPicture(map: MapId, label: string): HTMLElement {
  return h('img', { class: 'map-art', src: MAP_ART[map].picture, alt: label, width: '1440', height: '810', draggable: 'false' });
}
