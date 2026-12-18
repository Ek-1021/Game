import { appendFileSync } from 'node:fs';
import { it } from 'vitest';
const OUT = process.env.MEASURE_OUT ?? '/tmp/claude-0/s/727299483108/scratchpad/measure-u2.txt';
const log = (m: string) => appendFileSync(OUT, m + '\n');
import { Run, type RunOptions } from '../../src/sim/run';
import { KitingBot, playWithBot } from './kiting-bot';

const range = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i);
const S240 = [...range(1, 24), ...range(101, 24), ...range(201, 96), ...range(301, 96)];
const S48 = [...range(1, 24), ...range(101, 24)];
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;

class NoCrates extends Run {
  constructor(o: RunOptions) { super({ ...o, crates: false }); }
}

function full(seed: number, crates: boolean) {
  const run = new Run({ seed, aimMode: 'auto', crates });
  const bot = new KitingBot();
  let loot = 0;
  while (run.time < 1800) {
    if (run.state === 'levelup') { run.choose(bot.choose(run)); continue; }
    if (run.state !== 'playing') break;
    run.step(1 / 60, bot.input(run));
    for (const e of run.drainEvents()) if (e.type === 'lootCollected') loot++;
  }
  return { time: run.time, outcome: run.state, kills: run.kills, opened: run.tally.cratesOpened, loot };
}

it('measure', () => {
  for (const [name, C] of [['crates on', Run], ['crates off', NoCrates]] as const) {
    const early = S240.map((s) => playWithBot(s, 180, C as typeof Run)).filter((r) => r.outcome === 'defeat');
    const r48 = S48.map((s) => playWithBot(s, 180, C as typeof Run));
    const alive = r48.filter((r) => r.outcome !== 'defeat');
    log(`${name}: early deaths ${early.length}/240; 48 @3:00 alive ${alive.length}, median level ${med(alive.map((r) => r.level))}, median kills ${med(alive.map((r) => r.kills))}`);
  }
  for (const crates of [true, false]) {
    const rs = range(1, 32).map((s) => full(s, crates));
    const mean = rs.reduce((a, r) => a + r.time, 0) / rs.length;
    const outcomes = rs.reduce((m, r) => ({ ...m, [r.outcome]: (m[r.outcome] ?? 0) + 1 }), {} as Record<string, number>);
    log(`full 1-32 crates=${crates}: mean end ${mmss(mean)}, median end ${mmss(med(rs.map((r) => r.time))!)}, median kills ${med(rs.map((r) => r.kills))}, outcomes ${JSON.stringify(outcomes)}, crates opened median ${med(rs.map((r) => r.opened))}, loot taken median ${med(rs.map((r) => r.loot))}`);
  }
}, 3_600_000);
