// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { UPGRADE_IDS } from '../../src/config/balance';
import { ICON_NAMES, icon } from '../../src/ui/icons';

describe('icons', () => {
  it('has an icon for every upgrade, first aid, pause and the kill tally', () => {
    for (const id of UPGRADE_IDS) expect(ICON_NAMES).toContain(id);
    for (const name of ['heal', 'pause', 'kills'] as const) expect(ICON_NAMES).toContain(name);
  });

  it('draws each icon on a 24 grid, hidden from screen readers, in the text colour only', () => {
    for (const name of ICON_NAMES) {
      const svg = icon(name);
      expect(svg.tagName.toLowerCase()).toBe('svg');
      expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.querySelectorAll('path, polygon, rect').length).toBeGreaterThan(0);
      // Colours come from CSS (currentColor), never from the icon itself.
      expect(svg.outerHTML).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
      expect(svg.classList.contains(`icon-${name}`)).toBe(true);
    }
  });
});
