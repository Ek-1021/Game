// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { StickTracker } from '../../src/input/stick-tracker';
import { JoystickView } from '../../src/ui/joystick-view';

describe('JoystickView', () => {
  let parent: HTMLElement;
  let move: StickTracker;
  let aim: StickTracker;
  let view: JoystickView;

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    move = new StickTracker({ radius: 50, deadzone: 0.1, follow: true });
    aim = new StickTracker({ radius: 50, deadzone: 0.1 });
    view = new JoystickView(parent, { move, aim });
  });

  const sticks = () => [...parent.querySelectorAll<HTMLElement>('.stick')];

  it('draws nothing while no thumb is down', () => {
    view.update();
    expect(sticks().every((s) => s.hidden)).toBe(true);
  });

  it('draws the ring where the thumb landed and the knob under it', () => {
    move.begin(1, 120, 400);
    move.move(1, 150, 360);
    view.update();
    const [m, a] = sticks();
    expect(m!.hidden).toBe(false);
    expect(a!.hidden).toBe(true);
    expect(m!.style.transform).toBe('translate3d(120px, 400px, 0px)');
    expect(m!.style.getPropertyValue('--r')).toBe('50px');
    expect(m!.querySelector<HTMLElement>('.stick-knob')!.style.transform).toBe('translate3d(30px, -40px, 0px)');
    move.end(1);
    view.update();
    expect(m!.hidden).toBe(true);
  });

  it('marks the aim stick as firing while it is held', () => {
    aim.begin(2, 700, 380);
    view.update();
    const a = sticks()[1]!;
    expect(a.hidden).toBe(false);
    expect(a.classList.contains('aim')).toBe(true);
    expect(a.classList.contains('firing')).toBe(true);
  });
});
