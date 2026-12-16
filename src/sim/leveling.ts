import { XP_CURVE } from '../config/balance';

export interface XpState {
  level: number;
  xp: number;
}

export function xpToNext(level: number): number {
  return XP_CURVE.base + XP_CURVE.perLevel * (level - 1);
}

/** Adds XP, levelling up as many times as it covers. Returns levels gained. */
export function addXp(state: XpState, amount: number): number {
  state.xp += amount;
  let gained = 0;
  while (state.xp >= xpToNext(state.level)) {
    state.xp -= xpToNext(state.level);
    state.level += 1;
    gained += 1;
  }
  return gained;
}
