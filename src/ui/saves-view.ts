/**
 * What the menus show of the three saves (src/save/): the card of each on their
 * screen, the line about a run left unfinished, and the small button in the
 * main menu's corner that leads there.
 */
import { ACHIEVEMENTS } from '../achievements/definitions';
import type { SlotInfo } from '../app/save-system';
import { formatTime, type Strings } from '../config/strings';
import type { RunInfo } from '../save/run-store';
import type { SlotId } from '../save/slots';
import { h } from './dom';
import './saves.css';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A memory card, drawn here because only this button wears it. */
function cardIcon(): SVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('fill-rule', 'evenodd');
  path.setAttribute('d', 'M4 2 H15 L20 7 V22 H4 Z M7 4 V9 H9 V4 Z M10.5 4 V9 H12.5 V4 Z M14 5 V9 H16 V7 Z M7 13 V19 H17 V13 Z');
  svg.append(path);
  return svg;
}

/** Where a run stands: its time and its level. */
export const runLine = (t: Strings, run: RunInfo): string => t.saves.run(formatTime(run.time), run.level);

/** What was being played: the challenge, or the map with its options. */
function runKind(t: Strings, run: RunInfo): string {
  if (run.challenge) return t.challenges.names[run.challenge];
  return `${t.maps.times[run.timeOfDay]} · ${t.maps.difficulties[run.difficulty]}`;
}

export function slotButton(t: Strings, slot: SlotId, onOpen: () => void): HTMLElement {
  const b = h('button', { type: 'button', class: 'slot-button cut', 'aria-label': t.saves.open(slot), 'data-key': 'saves' }, [
    h('span', {}, t.saves.name(slot)),
  ]);
  b.prepend(cardIcon());
  b.addEventListener('click', onOpen);
  return b;
}

/** One save: a tap on it goes on with it, and one that holds something can be erased. */
export function slotCard(t: Strings, info: SlotInfo, current: boolean, onPick: () => void, onErase: () => void): HTMLElement {
  const S = t.saves;
  const lines = info.empty
    ? [h('span', { class: 'slot-line' }, S.empty)]
    : [
        h('span', { class: 'slot-line' }, S.playtime(info.totals.sums.playSec)),
        h('span', { class: 'slot-line' }, S.achievements(info.achievements, ACHIEVEMENTS.length)),
        ...(info.run ? [h('span', { class: 'slot-line waiting' }, S.waiting(`${runLine(t, info.run)} · ${runKind(t, info.run)}`))] : []),
      ];
  const pick = h('button', { type: 'button', class: 'slot-pick', 'aria-pressed': String(current), 'data-key': `slot:${info.slot}` }, [
    h('span', { class: 'slot-name' }, [S.name(info.slot), ...(current ? [h('span', { class: 'slot-current' }, S.current)] : [])]),
    ...lines,
  ]);
  pick.addEventListener('click', onPick);
  const card = h('li', { class: `slot-card cut${current ? ' current' : ''}${info.empty ? ' empty' : ''}`, 'data-slot': info.slot }, [pick]);
  if (!info.empty) {
    const erase = h('button', { type: 'button', class: 'slot-erase', 'aria-label': S.eraseName(info.slot), 'data-key': `slot-erase:${info.slot}` }, S.erase);
    erase.addEventListener('click', onErase);
    card.append(erase);
  }
  return card;
}
