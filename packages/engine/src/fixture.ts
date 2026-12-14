import { HZ } from './filters.ts';

export type Mark = { time: number; kind: 'breath' | 'hold_start' | 'rollover' };
export type Fixture = { samples: number[]; marks: Mark[] };
export const FIXTURE_SECONDS = 126;
export const ROLLOVER_START = 53;
export const HOLD_START = 90;
export const HOLD_SECONDS = 14;

export function makeFixture(): Fixture {
  const samples: number[] = [];
  const marks: Mark[] = [];
  let seed = 9157;
  for (let i = 0; i < FIXTURE_SECONDS * HZ; i++) {
    const time = i / HZ;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = (seed / 2 ** 32 - 0.5) * 0.026;
    const moving = time >= ROLLOVER_START && time < ROLLOVER_START + 3;
    const holding = time >= HOLD_START && time < HOLD_START + HOLD_SECONDS;
    const envelope = holding ? Math.max(0, 1 - (time - HOLD_START) / 0.45) : 1;
    const breath = Math.cos(2 * Math.PI * (time - 2) / 4);
    samples.push(envelope * breath + noise + (moving ? noise * 350 : 0));
    if (i % (4 * HZ) === 2 * HZ && !moving && !holding) marks.push({ time, kind: 'breath' });
    if (time === ROLLOVER_START) marks.push({ time, kind: 'rollover' });
    if (time === HOLD_START) marks.push({ time, kind: 'hold_start' });
  }
  return { samples, marks };
}
