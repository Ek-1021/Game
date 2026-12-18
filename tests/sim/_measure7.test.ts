import { appendFileSync } from 'node:fs';
import { it } from 'vitest';
import { RARITY_WEIGHT } from '../../src/config/balance';
import { Run } from '../../src/sim/run';
import { KitingBot } from './kiting-bot';
const OUT = '/tmp/claude-0/s/727299483108/scratchpad/measure-u7.txt';
const log = (m: string) => appendFileSync(OUT, m + '\n');
const range = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i);
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;

function full(seed: number) {
  const run = new Run({ seed, aimMode: 'auto' });
  const bot = new KitingBot();
  let offeredAt = -1, offeredLevel = -1, at5 = -1;
  while (run.time < 1800) {
    if (run.state === 'levelup') {
      if (at5 < 0 && run.player.xp.level >= 5) at5 = run.time;
      if (offeredAt < 0 && run.choices.some((c) => c.kind === 'weapon')) { offeredAt = run.time; offeredLevel = run.player.xp.level; }
      run.choose(bot.choose(run));
      continue;
    }
    if (run.state !== 'playing') break;
    run.step(1 / 60, bot.input(run));
    run.drainEvents();
  }
  return { time: run.time, outcome: run.state, kills: run.kills, offeredAt, offeredLevel, at5 };
}

it('measure U7', () => {
  for (const w of [3, 30]) {
    (RARITY_WEIGHT as Record<string, number>).legendary = w;
    const rs = range(1, 32).map(full);
    const reach5 = rs.filter((r) => r.at5 >= 0);
    const off = rs.filter((r) => r.offeredAt >= 0);
    const mean = rs.reduce((a, r) => a + r.time, 0) / rs.length;
    const outcomes = rs.reduce((m, r) => ({ ...m, [r.outcome]: (m[r.outcome] ?? 0) + 1 }), {} as Record<string, number>);
    log(`legendary=${w}: reached level 5 ${reach5.length}/32; rifle offered ${off.length}/32, median at ${off.length ? mmss(med(off.map((r) => r.offeredAt))!) : '-'} (level ${off.length ? med(off.map((r) => r.offeredLevel)) : '-'}), median wait after level 5 ${off.length ? mmss(med(off.map((r) => r.offeredAt - r.at5))!) : '-'}; mean end ${mmss(mean)}, median end ${mmss(med(rs.map((r) => r.time))!)}, median kills ${med(rs.map((r) => r.kills))}, outcomes ${JSON.stringify(outcomes)}`);
  }
}, 3_600_000);
