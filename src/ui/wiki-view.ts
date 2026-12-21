/**
 * The in-game wiki (beta 1.2, B5): the same document the PDF wiki is laid out
 * from (src/wiki/wiki-doc.ts), drawn as one long screen. Eren: "Bu zamana
 * kadar oluşturduğumuz güncel wiki'yi oyunun içine entegre et. Ve bundan
 * sonraki güncellemeleri de oyunun içindeki o kısma güncellemeye devam et."
 * Nothing here holds the wiki's words or numbers: they come from the
 * document, so a change to the game reaches the PDF and this screen at once.
 *
 * Layout: the title and the version, a contents list (each entry jumps to
 * its section), then every section with its blocks. Tables sit in a box that
 * scrolls sideways on a narrow screen, so no column is squeezed out of reach.
 */
import type { Block, Cell, WikiDoc } from '../wiki/wiki-doc';
import { cssVarName, h } from './dom';

export interface WikiViewText {
  contents: string;
  toTop: string;
}

/** The element id of a section's heading, for the contents' jumps. */
export const wikiSectionId = (id: string): string => `wiki-${id}`;

function cell(tag: 'td' | 'th', c: Cell, align: 'l' | 'r' | 'c'): HTMLElement {
  const text = typeof c === 'string' ? c : c.text;
  const el = h(tag, { class: `wiki-cell align-${align}` }, text);
  if (typeof c !== 'string') {
    if (c.bold) el.classList.add('bold');
    // A palette key from the document: its colour is the theme's custom property, never a colour written here.
    if (c.color) el.style.color = `var(${cssVarName(c.color)})`;
  }
  return el;
}

function block(b: Block): HTMLElement {
  switch (b.type) {
    case 'h3':
      return h('h4', { class: 'wiki-h3' }, [b.text, ...(b.sub ? [h('span', { class: 'wiki-sub' }, b.sub)] : [])]);
    case 'p':
      return h('p', { class: 'wiki-p' }, b.text);
    case 'quote':
      return h('blockquote', { class: 'wiki-quote' }, b.text);
    case 'note':
      return h('p', { class: 'wiki-note' }, b.text);
    case 'facts':
      return h(
        'dl',
        { class: 'wiki-facts' },
        b.rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
      );
    case 'table': {
      const total = b.widths.reduce((a, w) => a + w, 0);
      const cols = h(
        'colgroup',
        {},
        b.widths.map((w) => h('col', { style: `width: ${((w / total) * 100).toFixed(2)}%` })),
      );
      const head = h('thead', {}, h('tr', {}, b.head.map((c, i) => cell('th', c, b.align[i] ?? 'l'))));
      const body = h(
        'tbody',
        {},
        b.rows.map((row) => h('tr', {}, row.map((c, i) => cell('td', c, b.align[i] ?? 'l')))),
      );
      return h('div', { class: 'wiki-table-wrap' }, h('table', { class: 'wiki-table' }, [cols, head, body]));
    }
  }
}

/**
 * The wiki's content: the title block, the contents and the sections. `jump`
 * scrolls the screen to an element (the menus pass their own, so the screen's
 * scroll box moves, not the page).
 */
export function wikiContent(doc: WikiDoc, text: WikiViewText, jump: (el: HTMLElement) => void): HTMLElement {
  const sections = doc.sections.map((s) =>
    h('section', { class: 'wiki-section', 'data-section': s.id }, [
      h('h3', { class: 'wiki-h2', id: wikiSectionId(s.id), tabindex: -1 }, s.title),
      ...s.blocks.map(block),
    ]),
  );
  const contentsTitle = h('h3', { class: 'wiki-h2 wiki-toc-title', tabindex: -1 }, text.contents);
  const toc = h(
    'ol',
    { class: 'wiki-toc' },
    doc.sections.map((s, i) => {
      const go = h('button', { type: 'button', class: 'wiki-toc-link', 'data-key': `wiki:${s.id}` }, s.title);
      go.addEventListener('click', () => {
        const target = sections[i]?.querySelector<HTMLElement>('.wiki-h2');
        if (!target) return;
        jump(target);
        target.focus({ preventScroll: true });
      });
      return h('li', {}, go);
    }),
  );
  // After every section, a way back up to the contents.
  for (const s of sections) {
    const up = h('button', { type: 'button', class: 'wiki-to-top' }, text.toTop);
    up.addEventListener('click', () => {
      jump(contentsTitle);
      contentsTitle.focus({ preventScroll: true });
    });
    s.append(up);
  }
  return h('div', { class: 'wiki' }, [
    h('p', { class: 'wiki-version' }, `${doc.subtitle} · ${doc.version}`),
    h('blockquote', { class: 'wiki-quote' }, doc.story),
    contentsTitle,
    toc,
    ...sections,
  ]);
}
