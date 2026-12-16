import type { AimMode, InputState } from '../sim/input';
import { KeyboardMouse, keysToVector } from './keyboard-mouse';
import { screenToWorld } from './screen-to-world';
import { TouchControls } from './touch-controls';

/** What the input layer needs from the rest of the app. */
export interface InputContext {
  aimMode(): AimMode;
  /** Camera yaw in radians (0 = looking north). */
  yaw(): number;
  /** World ground point under a client-pixel position, or null. */
  groundAt(clientX: number, clientY: number): { x: number; z: number } | null;
  playerPos(): { x: number; z: number };
}

export type InputDevice = 'keyboard' | 'touch';

/**
 * Merges keyboard, mouse and touch into one InputState per step, in world
 * space. Remembers the last aim so a held but centred aim stick keeps firing
 * in the same direction.
 */
export class InputManager {
  readonly keyboard: KeyboardMouse;
  readonly touch: TouchControls;
  device: InputDevice;
  onDeviceChange: ((d: InputDevice) => void) | null = null;

  private readonly lastAim = { x: 0, z: -1 };
  private readonly state: InputState = { move: { x: 0, z: 0 }, aim: null, fire: false };

  constructor(
    root: HTMLElement,
    private readonly ctx: InputContext,
  ) {
    this.keyboard = new KeyboardMouse(root);
    this.touch = new TouchControls(root, () => ctx.aimMode());
    this.device = window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.keyboard.onActivity = () => this.setDevice('keyboard');
    this.touch.onActivity = () => this.setDevice('touch');
  }

  read(): InputState {
    const s = this.state;
    const yaw = this.ctx.yaw();
    const stick = this.touch.move;
    const mv = stick.active ? stick.value : keysToVector(this.keyboard.keys);
    const m = screenToWorld(mv.x, mv.y, yaw);
    s.move.x = m.x;
    s.move.z = m.z;
    s.aim = null;
    s.fire = false;
    if (this.ctx.aimMode() === 'auto') return s;

    const aimStick = this.touch.aim;
    if (aimStick.active) {
      if (aimStick.engaged) {
        const a = screenToWorld(aimStick.value.x, aimStick.value.y, yaw);
        this.setAim(a.x, a.z);
      }
      s.aim = this.lastAim;
      s.fire = true;
      return s;
    }
    if (this.device === 'keyboard' && this.keyboard.hasMouse) {
      const g = this.ctx.groundAt(this.keyboard.mouseX, this.keyboard.mouseY);
      if (g) {
        const p = this.ctx.playerPos();
        this.setAim(g.x - p.x, g.z - p.z);
      }
      s.aim = this.lastAim;
      s.fire = this.keyboard.firing;
    }
    return s;
  }

  /** Drops every held key, button and stick (pause, tab hidden, mode change). */
  reset(): void {
    this.keyboard.reset();
    this.touch.reset();
  }

  /** Call on resize/rotation. */
  resize(): void {
    this.touch.resize();
  }

  dispose(): void {
    this.keyboard.dispose();
    this.touch.dispose();
  }

  private setAim(x: number, z: number): void {
    const l = Math.hypot(x, z);
    if (l < 0.05) return;
    this.lastAim.x = x / l;
    this.lastAim.z = z / l;
  }

  private setDevice(d: InputDevice): void {
    if (this.device === d) return;
    this.device = d;
    this.onDeviceChange?.(d);
  }
}
