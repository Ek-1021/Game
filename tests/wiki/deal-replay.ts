/**
 * The level-up deal replayed in full: the game's own rollChoices run once for
 * every order its cards can come in, each with its chance. Slow and plain; the
 * wiki's own sums (dealScenario) are checked against it.
 */
import { Rng } from '../../src/core/rng';
import type { UpgradeLevels } from '../../src/sim/stats';
import { rollChoices, type RollOptions } from '../../src/sim/upgrades';
import { cardKey, type CardKey } from '../../src/wiki/wiki-data';

/**
 * Plays back a chosen sequence of picks to the deal: the n-th weighted pick
 * returns script[n], and the chance of that sequence is multiplied up. A
 * pick past the script returns 0 and is noted, so the caller can branch on
 * it. The deal draws only weighted picks; any other draw is a mistake here.
 */
class ScriptedRng extends Rng {
  /** Chance of the scripted picks so far. */
  probability = 1;
  /** Options at the first pick past the script, or null when every pick was scripted. */
  unscripted: number | null = null;
  private picks = 0;

  constructor(private readonly script: readonly number[]) {
    super(0);
  }

  override weightedIndex(weights: readonly number[]): number {
    const n = this.picks++;
    const index = this.script[n];
    if (index === undefined) {
      if (this.unscripted === null) this.unscripted = weights.length;
      return 0;
    }
    let total = 0;
    for (const w of weights) total += Math.max(0, w);
    this.probability *= Math.max(0, weights[index] as number) / total;
    return index;
  }

  override next(): number {
    throw new Error('ScriptedRng: the card deal drew something other than a weighted pick');
  }
}

/** Every way a deal can come out, each with its chance (the chances add up to 1). */
export function dealOutcomes(levels: UpgradeLevels, opts: RollOptions): { cards: CardKey[]; p: number }[] {
  const out: { cards: CardKey[]; p: number }[] = [];
  const explore = (script: number[]): void => {
    const rng = new ScriptedRng(script);
    const cards = rollChoices(levels, rng, opts);
    if (rng.unscripted !== null) {
      for (let i = 0; i < rng.unscripted; i++) explore([...script, i]);
      return;
    }
    out.push({ cards: cards.map(cardKey), p: rng.probability });
  };
  explore([]);
  return out;
}
