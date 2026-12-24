/**
 * The pictures of the menus. Each map's picture on the maps screen, and the same picture small and
 * already blurred, which stands behind the maps and their options in place
 * of the 3D city (a live blur over the canvas would cost a phone frames).
 * How the two files are made: docs/handover/tasks-2026-12-23.md. The
 * challenges have such a pair too, from a picture Eren made for them.
 */
import type { MapId } from '../config/balance';
import { h } from './dom';
import cinderfall from '../assets/maps/cinderfall.webp';
import cinderfallBackdrop from '../assets/maps/cinderfall-backdrop.webp';
import challenges from '../assets/maps/challenges.webp';
import challengesBackdrop from '../assets/maps/challenges-backdrop.webp';

export interface MapArt {
  /** 16:9. */
  picture: string;
  backdrop: string;
}

export const MAP_ART: Readonly<Record<MapId, MapArt>> = {
  cinderfall: { picture: cinderfall, backdrop: cinderfallBackdrop },
};

/** A soldier behind a barrier, the horde coming up the street: the challenges' card, and behind their screens. */
export const CHALLENGE_ART: MapArt = { picture: challenges, backdrop: challengesBackdrop };

const picture = (src: string, alt: string): HTMLElement =>
  h('img', { class: 'map-art', src, alt, width: '1440', height: '810', draggable: 'false' });

/** The map's picture for its card; `label` is read out in place of it. */
export function mapPicture(map: MapId, label: string): HTMLElement {
  return picture(MAP_ART[map].picture, label);
}

/** The challenges' picture for their card, whose name says it all. */
export function challengePicture(): HTMLElement {
  return picture(CHALLENGE_ART.picture, '');
}
