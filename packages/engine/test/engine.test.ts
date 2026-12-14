import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Demodulator } from '../src/demod.ts';
import { Engine, HZ } from '../src/engine.ts';
import { HOLD_START, makeFixture } from '../src/fixture.ts';
import { fromCsv, replay } from '../src/lab.ts';

describe('signal engine', () => {
  it.each([6, 12, 20, 30])('measures a %i breath/min sine within one breath/min', (rate) => {
    const engine = new Engine();
    for (let i = 0; i < 110 * HZ; i++) engine.push(Math.sin(2 * Math.PI * rate * i / (60 * HZ)));
    expect(Math.abs(engine.state.rate! - rate)).toBeLessThanOrEqual(1);
    expect(engine.state.quality).toBeGreaterThan(0.35);
    expect(engine.state.quality).toBeLessThanOrEqual(1);
  });

  it('reports a gap within 10 to 11.5 seconds of the last breath for a 12-second interruption', () => {
    const data = makeFixture();
    for (let index = 102 * HZ; index < 104 * HZ; index++) {
      data.samples[index] = Math.cos(2 * Math.PI * (index / HZ - 2) / 4);
    }
    const { states } = replay(data);
    const red = states.find((state) => state.status === 'red');
    expect(red?.reason).toBe('gap');
    expect(red!.time - HOLD_START).toBeGreaterThanOrEqual(10);
    expect(red!.time - HOLD_START).toBeLessThanOrEqual(11.5);
    expect(red!.gap).toBeGreaterThanOrEqual(10);
  });

  it('classifies the wideband rollover as moving without a false alarm', () => {
    const { states } = replay(makeFixture());
    const window = states.filter((state) => state.time >= 53 && state.time < 63);
    expect(window.some((state) => state.status === 'moving')).toBe(true);
    expect(window.some((state) => state.status === 'red')).toBe(false);
  });

  it.each(['noise', 'silence'])('keeps %s out of green after warmup', (mode) => {
    const engine = new Engine();
    let seed = 5127;
    const statuses = new Set();
    for (let i = 0; i < 120 * HZ; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const state = engine.push(mode === 'noise' ? seed / 2 ** 32 - 0.5 : 0);
      if (state.time >= 20) statuses.add(state.status);
    }
    expect(statuses).toEqual(new Set(['amber']));
  });

  it('flags a sustained 5 breath/min signal by 75 seconds', () => {
    const engine = new Engine();
    for (let i = 0; i <= 75 * HZ; i++) engine.push(Math.sin(2 * Math.PI * i / (12 * HZ)));
    expect(engine.state.status).toBe('red');
  });

  it('latched red is preserved during later motion', () => {
    const fixture = makeFixture();
    const engine = new Engine();
    for (let i = 0; i < 103 * HZ; i++) engine.push(fixture.samples[i]);
    expect(engine.state.status).toBe('red');
    for (let i = 0; i < 3 * HZ; i++) expect(engine.push(i % 2 ? 60 : -60).status).toBe('red');
  });

  it('runs six simulated hours without growing buffers or producing nonfinite output', () => {
    const engine = new Engine('mattress');
    const capacities = Object.values(engine).flatMap((value) => value?.data instanceof Float64Array ? [value.data.length] : []);
    let bad = false;
    for (let i = 0; i < 6 * 3600 * HZ; i++) {
      const wave = Math.sin(2 * Math.PI * i / (4 * HZ));
      const state = engine.push([wave / 5, wave * 0.9, 9.81 + wave / 10]);
      bad ||= !Number.isFinite(state.signal) || !Number.isFinite(state.quality) || state.rate !== null && !Number.isFinite(state.rate);
    }
    expect(bad).toBe(false);
    expect(Object.values(engine).flatMap((value) => value?.data instanceof Float64Array ? [value.data.length] : [])).toEqual(capacities);
    expect(Math.abs(engine.state.rate! - 15)).toBeLessThanOrEqual(1);
  }, 30_000);

  it.each([44100, 48000])('demodulates a carrier to exactly 20 Hz at sample rate %i', (rate) => {
    const demod = new Demodulator(rate, 19000);
    const frames: number[][] = [];
    for (let index = 0; index < rate; index++) {
      demod.push(Math.sin(2 * Math.PI * 19000 * index / rate + Math.PI / 4), (i, q) => frames.push([i, q]));
    }
    expect(frames).toHaveLength(20);
    expect(frames[0][0]).toBeCloseTo(Math.SQRT1_2 / 2, 2);
    expect(frames[0][1]).toBeCloseTo(Math.SQRT1_2 / 2, 2);
  });
});

describe('committed replays', () => {
  const fixtures = readdirSync('fixtures').filter((file) => file.endsWith('.csv'));
  it.each(fixtures)('matches the transition timeline of %s', (file) => {
    const result = replay(fromCsv(readFileSync('fixtures/' + file, 'utf8')));
    expect(result.report.timeline).toMatchSnapshot();
  });

  it('aligns marks with peaks one-to-one on the synthetic run', () => {
    const result = replay(makeFixture()).report;
    expect(result.holdsCaught).toBe(1);
    expect(result.rolloverReds).toBe(0);
    expect(result.precision).toBeGreaterThan(0.85);
    expect(result.recall).toBeGreaterThan(0.8);
  });
});
