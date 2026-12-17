// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { UI } from '../../src/config/palette';
import { applyTheme, cssVarName, h } from '../../src/ui/dom';

describe('applyTheme', () => {
  it('turns every UI palette token into a CSS custom property', () => {
    const el = document.createElement('div');
    applyTheme(el);
    for (const [key, value] of Object.entries(UI)) {
      expect(el.style.getPropertyValue(cssVarName(key))).toBe(value);
    }
    expect(cssVarName('panelRaised')).toBe('--c-panel-raised');
  });
});

describe('h', () => {
  it('builds an element with a class, attributes, text and children', () => {
    const el = h('button', { class: 'btn primary', type: 'button', 'aria-label': 'Duraklat' }, [
      h('span', { class: 'label' }, 'BAŞLA'),
      'tail',
    ]);
    expect(el.tagName).toBe('BUTTON');
    expect(el.className).toBe('btn primary');
    expect(el.getAttribute('type')).toBe('button');
    expect(el.getAttribute('aria-label')).toBe('Duraklat');
    expect(el.querySelector('.label')?.textContent).toBe('BAŞLA');
    expect(el.textContent).toBe('BAŞLAtail');
  });

  it('skips attributes set to false or undefined and sets true ones empty', () => {
    const el = h('input', { type: 'checkbox', disabled: false, checked: true, title: undefined });
    expect(el.hasAttribute('disabled')).toBe(false);
    expect(el.getAttribute('checked')).toBe('');
    expect(el.hasAttribute('title')).toBe(false);
  });
});
