// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { stringsFor } from '../../src/config/strings';
import { xpToNext } from '../../src/sim/leveling';
import { initialLevels } from '../../src/sim/stats';
import { Hud, type HudSource } from '../../src/ui/hud';

const STR = stringsFor('en');

function source(over: Partial<HudSource> = {}): HudSource {
  return {
    time: 462,
    kills: 132,
    player: { hp: 80, maxHp: 100, levels: initialLevels(), xp: { level: 4, xp: 3 } },
    boss: null,
    ...over,
  };
}

const scaleX = (el: Element | null) => Number(/scaleX\(([\d.]+)\)/.exec((el as HTMLElement).style.transform)?.[1]);

describe('Hud', () => {
  let parent: HTMLElement;
  let paused: number;
  let hud: Hud;
  const feet = () => ({ x: 400, y: 300 });

  beforeEach(() => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    paused = 0;
    hud = new Hud(parent, { onPause: () => paused++ });
  });

  it('shows the time, the kills, the level and how full the XP bar is', () => {
    hud.update(source(), feet);
    expect(hud.el.querySelector('.time')?.textContent).toBe('07:42');
    expect(hud.el.querySelector('.kills b')?.textContent).toBe('132');
    expect(hud.el.querySelector('.hud-level')?.textContent).toBe(`${STR.hud.levelShort} 4`);
    expect(scaleX(hud.el.querySelector('.xpfill'))).toBeCloseTo(3 / xpToNext(4), 3);
  });

  it('keeps the health bar under the survivor and marks low health', () => {
    hud.update(source(), feet);
    const bar = hud.el.querySelector<HTMLElement>('.hpbar')!;
    expect(bar.style.transform).toContain('translate3d(400px, 300px, 0px)');
    expect(scaleX(bar.querySelector('i'))).toBeCloseTo(0.8, 3);
    expect(bar.classList.contains('low')).toBe(false);
    hud.update(source({ player: { hp: 20, maxHp: 100, levels: initialLevels(), xp: { level: 4, xp: 3 } } }), () => ({ x: 10, y: 20 }));
    expect(bar.style.transform).toContain('translate3d(10px, 20px, 0px)');
    expect(bar.classList.contains('low')).toBe(true);
  });

  it('lists the weapon and every passive taken, with their levels', () => {
    const levels = { ...initialLevels(), pistol: 3, hp: 2 };
    hud.update(source({ player: { hp: 80, maxHp: 140, levels, xp: { level: 4, xp: 0 } } }), feet);
    const slots = [...hud.el.querySelectorAll('.build .slot')];
    expect(slots.map((s) => s.getAttribute('data-id'))).toEqual(['pistol', 'hp']);
    expect(slots.map((s) => s.querySelector('b')?.textContent)).toEqual(['3', '2']);
    expect(slots[1]!.getAttribute('aria-label')).toBe(`${STR.upgrades.hp.name} ${STR.hud.levelShort} 2`);
  });

  it('shows the boss bar only while the boss lives', () => {
    hud.update(source(), feet);
    const bar = hud.el.querySelector<HTMLElement>('.bossbar')!;
    expect(bar.hidden).toBe(true);
    hud.update(source({ boss: { hp: 750, maxHp: 1000, alive: true } }), feet);
    expect(bar.hidden).toBe(false);
    expect(bar.textContent).toContain(STR.boss.name);
    expect(scaleX(bar.querySelector('.bossfill'))).toBeCloseTo(0.75, 3);
    hud.update(source({ boss: { hp: 0, maxHp: 1000, alive: false } }), feet);
    expect(bar.hidden).toBe(true);
  });

  it('pauses from its button', () => {
    hud.el.querySelector<HTMLButtonElement>('button.pause-btn')!.click();
    expect(paused).toBe(1);
    expect(hud.el.querySelector('button.pause-btn')?.getAttribute('aria-label')).toBe(STR.hud.pause);
  });

  it('shows a warning banner for a few seconds of play', () => {
    hud.update(source({ time: 600 }), feet);
    hud.warn(STR.boss.incoming, 600);
    const banner = hud.el.querySelector<HTMLElement>('.banner')!;
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toBe(STR.boss.incoming);
    hud.update(source({ time: 602 }), feet);
    expect(banner.hidden).toBe(false);
    hud.update(source({ time: 603.5 }), feet);
    expect(banner.hidden).toBe(true);
  });

  it('leaves the page alone when nothing it shows has changed', async () => {
    hud.update(source(), feet);
    const changes: MutationRecord[] = [];
    const obs = new MutationObserver((r) => changes.push(...r));
    obs.observe(hud.el, { subtree: true, childList: true, characterData: true, attributes: true });
    hud.update(source({ time: 462.4 }), feet);
    await Promise.resolve();
    obs.disconnect();
    expect(changes.length).toBe(0);
  });

  it('relabels its fixed texts when the language changes', () => {
    document.body.innerHTML = '';
    parent = document.createElement('div');
    document.body.append(parent);
    let t = stringsFor('en');
    const own = new Hud(parent, { onPause: () => paused++, text: () => t });
    const levels = { ...initialLevels(), hp: 2 };
    own.update(source({ player: { ...source().player, levels }, boss: { hp: 5, maxHp: 10, alive: true } }), feet);
    expect(own.el.querySelector('.hud-level')?.textContent).toBe('LV 4');
    t = stringsFor('tr');
    own.relabel();
    own.update(source({ player: { ...source().player, levels }, boss: { hp: 5, maxHp: 10, alive: true } }), feet);
    const TR = stringsFor('tr');
    expect(own.el.querySelector('.hud-level')?.textContent).toBe(`${TR.hud.levelShort} 4`);
    expect(own.el.querySelector('button.pause-btn')?.getAttribute('aria-label')).toBe(TR.hud.pause);
    expect(own.el.querySelector('.kills')?.getAttribute('aria-label')).toBe(TR.hud.kills);
    expect(own.el.querySelector('.boss-name')?.textContent).toBe(TR.boss.name);
    expect(own.el.querySelector('.slot[data-id="hp"]')?.getAttribute('aria-label')).toBe(`${TR.upgrades.hp.name} ${TR.hud.levelShort} 2`);
  });
});

