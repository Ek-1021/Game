/**
 * Red vignette over the play view that shows damage (FxView decides how
 * strong). A plain gradient layer: no blur or filters, cheap on phones.
 */
import { PAL } from '../config/palette';

/** CSS gradient for the vignette: clear centre, deep red rim. */
export function vignetteGradient(hex: number = PAL.hurt): string {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  const c = (a: number) => `rgba(${r}, ${g}, ${b}, ${a})`;
  // Radii are measured from the centre: at 72 % the screen edges sit ~0.7 of
  // the way out and the corners just past the rim.
  return `radial-gradient(ellipse 72% 72% at 50% 50%, ${c(0)} 42%, ${c(0.5)} 74%, ${c(0.95)} 100%)`;
}

/** Adds the overlay to `parent` and returns the setter for its strength (0..1). */
export function createDamageOverlay(parent: HTMLElement): (value: number) => void {
  const el = document.createElement('div');
  el.className = 'damage-vignette';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    background: vignetteGradient(),
    opacity: '0',
    zIndex: '2',
  });
  parent.appendChild(el);
  return (value: number) => {
    el.style.opacity = String(Math.max(0, Math.min(1, value)));
  };
}
