/**
 * The night as it is drawn (Y7). Eren: "karakterin bir koni şeklinde görüş
 * alanı çiz. ... Aynı Project Zomboid gibi arkasını veya yanlarını tam
 * göremesin. Onlar karanlık olsun. Görüş açısını, o koniyi renklendir."
 *
 * The darkness itself is a shader patch on every lit surface
 * (`art/vision.ts`); this writes its uniforms from what is drawn this frame,
 * and tells the game view which zombies it may show.
 */
import type { Screen } from '../app/app';
import { inSight, isNight } from '../sim/night';
import type { Run } from '../sim/run';
import { NIGHT_VIEW, VISION } from './art/vision';

/** Seconds of dawn after a victory as a 0..1 blend (the sky's and the dark's). */
export function dawnOf(run: Run): number {
  return run.state === 'victory' ? Math.min(1, run.endTime / NIGHT_VIEW.dawnSec) : 0;
}

/**
 * How strong the night's dark is now: none by day, full at night, lifting
 * with the dawn. None on the main menu either: there the city is a backdrop,
 * and the night belongs to the run being played.
 */
export function nightStrength(run: Run, screen: Screen): number {
  if (screen === 'menu') return 0;
  return isNight(run) ? 1 - dawnOf(run) : 0;
}

/** Is the sun out (daylight.ts)? In a run by day; the menu's city keeps its evening. */
export function dayStrength(run: Run, screen: Screen): number {
  return screen === 'menu' || isNight(run) ? 0 : 1;
}

/**
 * Writes the shared uniforms from what is drawn this frame (the survivor's
 * in-between position and heading), and answers what the view may show.
 */
export class NightView {
  private strength = 0;
  private eyeX = 0;
  private eyeZ = 0;
  private facing = 0;

  update(run: Run, screen: Screen, eyeX: number, eyeZ: number, facing: number): void {
    this.strength = nightStrength(run, screen);
    this.eyeX = eyeX;
    this.eyeZ = eyeZ;
    this.facing = facing;
    VISION.uVisionOn.value = this.strength;
    VISION.uVisionEye.value.set(eyeX, eyeZ);
    VISION.uVisionDir.value.set(Math.sin(facing), Math.cos(facing));
  }

  /** True when a zombie standing here is drawn: always by day and at dawn, at night only in sight. */
  sees(x: number, z: number): boolean {
    if (this.strength < 1) return true;
    return inSight(this.eyeX, this.eyeZ, this.facing, x, z);
  }
}
