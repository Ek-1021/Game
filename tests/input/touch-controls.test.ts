// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TouchControls } from '../../src/input/touch-controls';

/** A cancelable touchmove from `target`, bubbling up to the controls' root like a real one. */
function touchMove(target: Element): Event {
  const e = new Event('touchmove', { bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
}

describe('TouchControls touchmove', () => {
  let root: HTMLElement;
  let controls: TouchControls;

  beforeEach(() => {
    root = document.createElement('div');
    document.body.append(root);
    controls = new TouchControls(root, () => 'auto');
  });

  afterEach(() => {
    controls.dispose();
    root.remove();
  });

  it('cancels a drag on the play field so the page does not scroll or bounce', () => {
    const field = document.createElement('canvas');
    root.append(field);
    expect(touchMove(field).defaultPrevented).toBe(true);
  });

  it('leaves a drag inside a menu alone so the menu can scroll', () => {
    const menus = document.createElement('div');
    menus.setAttribute('data-ui', '');
    const row = document.createElement('p');
    menus.append(row);
    root.append(menus);
    expect(touchMove(row).defaultPrevented).toBe(false);
  });
});
