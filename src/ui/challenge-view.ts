/**
 * What the challenge screens show (Eren: "Oyuncu challenge'lara girmek
 * istediğinde orada challenge'ları okuyacak. Kurallarını, şartlarını okuyacak.
 * Ona göre oynamak istediği bir challenge'ı seçip oynayacak"): a tile for each
 * challenge, and one challenge's rules and terms. Every number is read from
 * the rules the run itself plays by (CHALLENGES).
 */
import { CHALLENGE_DANGER, CHALLENGES, CHARACTERS, DEFAULT_CHARACTER, MAP_IDS, MAX_DANGER, type ChallengeId } from '../config/balance';
import { formatTime, type Strings } from '../config/strings';
import { challengeEmblem } from './challenge-emblem';
import { h } from './dom';
import { icon } from './icons';

/** How hard a challenge is, in skulls. */
function danger(t: Strings, id: ChallengeId): HTMLElement {
  const n = CHALLENGE_DANGER[id];
  return h(
    'span',
    { class: 'danger', role: 'img', 'aria-label': t.challenges.danger(n, MAX_DANGER) },
    Array.from({ length: MAX_DANGER }, (_, i) => h('i', { class: i < n ? 'on' : '' }, icon('skull'))),
  );
}

const wonMark = (t: Strings): HTMLElement => h('span', { class: 'challenge-won' }, t.challenges.won);

/** One challenge in the list; a tap opens its rules. */
export function challengeTile(t: Strings, id: ChallengeId, won: boolean, onOpen: () => void): HTMLButtonElement {
  const C = t.challenges;
  const tile = h('button', { type: 'button', class: 'challenge-tile cut', 'data-challenge': id, 'data-key': `challenge:${id}` }, [
    h('span', { class: 'challenge-emblem', 'aria-hidden': 'true' }, challengeEmblem(id)),
    h('span', { class: 'challenge-text' }, [
      h('span', { class: 'challenge-name' }, C.names[id]),
      h('span', { class: 'challenge-line' }, C.lines[id]),
      h('span', { class: 'challenge-marks' }, won ? [danger(t, id), wonMark(t)] : [danger(t, id)]),
    ]),
  ]);
  tile.classList.toggle('won', won);
  tile.addEventListener('click', onOpen);
  return tile;
}

/** One challenge in full: its rules, and the terms it is played on. */
export function challengeSheet(t: Strings, id: ChallengeId, won: boolean): HTMLElement {
  const C = t.challenges;
  const R = CHALLENGES[id];
  const character = R.character ?? DEFAULT_CHARACTER;
  const gun = R.race?.guns[0] ?? R.startingGun ?? CHARACTERS[character].startingGun;
  const last = R.giants.at(-1)!;
  const term = (label: string, value: string) => h('div', {}, [h('dt', {}, label), h('dd', {}, value)]);
  return h('div', { class: 'challenge-sheet cut' }, [
    h('div', { class: 'challenge-head' }, [
      h('span', { class: 'challenge-emblem', 'aria-hidden': 'true' }, challengeEmblem(id)),
      h('div', { class: 'challenge-text' }, [
        h('h2', { class: 'heading' }, C.names[id]),
        h('p', { class: 'challenge-line' }, C.lines[id]),
        h('div', { class: 'challenge-marks' }, won ? [danger(t, id), wonMark(t)] : [danger(t, id)]),
      ]),
    ]),
    h('h3', { class: 'options-heading' }, C.rulesTitle),
    h('ol', { class: 'challenge-rules' }, C.rules[id](R, (g) => t.upgrades[g].name).map((line) => h('li', {}, line))),
    h('h3', { class: 'options-heading' }, C.termsTitle),
    h('dl', { class: 'challenge-terms' }, [
      term(C.character, t.characters.names[character]),
      term(C.map, t.maps.names[R.map ?? MAP_IDS[0]!]),
      term(C.startsWith, t.upgrades[gun].name),
      term(t.maps.difficulty, t.maps.difficulties[R.difficulty ?? 'normal']),
      term(t.maps.time, t.maps.times[R.timeOfDay ?? 'day']),
      term(C.win, C.wins[id](formatTime(last.atSec))),
    ]),
    h('p', { class: 'hint' }, C.ownTerms),
  ]);
}
