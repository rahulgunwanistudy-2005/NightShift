import { HZ } from './filters.ts';
import { Engine, type EngineState, type Settings, type Status } from './engine.ts';
import type { Fixture, Mark } from './fixture.ts';

export type Report = {
  precision: number | null; recall: number | null; rateMae: number | null;
  holdCount: number; holdsCaught: number; holdLatency: number | null;
  rolloverCount: number; rolloverReds: number; falseRedsPerHour: number; amberPercent: number;
  duration: number; timeline: { time: number; status: Status; reason: EngineState['reason'] }[];
};

export function analyze(states: EngineState[], marks: Mark[], duration: number): Report {
  const breaths = marks.filter((mark) => mark.kind === 'breath' && mark.time >= 20).map((mark) => mark.time).sort((a, b) => a - b);
  const peaks = states.flatMap(({ peakTime }) => peakTime !== null && peakTime >= 20 ? [peakTime] : []);
  const markTimes = (kind: Mark['kind']) => marks.filter((mark) => mark.kind === kind).map((mark) => mark.time);
  const holdTimes = markTimes('hold_start');
  const rollTimes = markTimes('rollover');
  let matched = 0;
  let observerIndex = 0;
  for (const peak of peaks) {
    while (observerIndex < breaths.length && breaths[observerIndex] < peak - 1.5) observerIndex++;
    if (observerIndex < breaths.length && breaths[observerIndex] <= peak + 1.5) {
      matched++;
      observerIndex++;
    }
  }
  const timeline: Report['timeline'] = [];
  let amberSamples = 0;
  for (const state of states) {
    if (state.status === 'amber') amberSamples++;
    if (timeline.at(-1)?.status !== state.status) timeline.push({ time: state.time, status: state.status, reason: state.reason });
  }
  const redTimes = timeline.filter((entry) => entry.status === 'red').map((entry) => entry.time);
  const redBelongsToHold = (red: number, hold: number) => red >= hold && red <= hold + 15;
  const latencies = holdTimes.flatMap((hold) => {
    const alarm = redTimes.find((red) => redBelongsToHold(red, hold));
    return alarm === undefined ? [] : [alarm - hold - 10];
  });
  const errors: number[] = [];
  if (breaths.length) {
    for (let end = 80; end <= duration; end += 60) {
      const truth = breaths.filter((time) => time >= end - 60 && time < end).length;
      const count = peaks.filter((time) => time >= end - 60 && time < end).length;
      errors.push(Math.abs(truth - count));
    }
  }
  const average = (values: number[]) => values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
  return {
    precision: breaths.length && peaks.length ? matched / peaks.length : null,
    recall: breaths.length ? matched / breaths.length : null,
    rateMae: average(errors),
    holdCount: holdTimes.length,
    holdsCaught: latencies.length,
    holdLatency: average(latencies),
    rolloverCount: rollTimes.length,
    rolloverReds: rollTimes.filter((roll) => redTimes.some((red) => red >= roll && red <= roll + 9)).length,
    falseRedsPerHour: duration ? redTimes.filter((red) => !holdTimes.some((hold) => redBelongsToHold(red, hold))).length * 3600 / duration : 0,
    amberPercent: states.length ? amberSamples * 100 / states.length : 0,
    duration, timeline,
  };
}

export function replay(fixture: Fixture, settings?: Partial<Settings>) {
  const engine = new Engine('scalar', settings);
  const states = fixture.samples.map((sample) => engine.push(sample));
  return { states, report: analyze(states, fixture.marks, fixture.samples.length / HZ) };
}

export function toCsv(fixture: Fixture) {
  const marks = new Map<number, Mark['kind'][]>();
  for (const { time, kind } of fixture.marks) {
    const bin = Math.round(time * HZ);
    marks.set(bin, [...(marks.get(bin) ?? []), kind]);
  }
  const states = replay(fixture).states;
  return ['time_s,sample,state,rate_bpm,quality,gap_s,peak,marks', ...fixture.samples.map((sample, index) => {
    const state = states[index];
    return [(index / HZ).toFixed(2), String(sample), state.status, state.rate ?? '', state.quality.toFixed(5), state.gap ?? '', state.peak ? 1 : 0, marks.get(index)?.join('|') ?? ''].join(',');
  })].join('\n') + '\n';
}

export function fromCsv(csv: string): Fixture {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const columns = header.split(',');
  const timeColumn = columns.indexOf('time_s');
  const sampleColumn = columns.indexOf('sample');
  const markColumn = columns.indexOf('marks');
  if (timeColumn < 0 || sampleColumn < 0 || !lines.length) throw new Error('CSV needs time_s and sample columns.');
  const output: Fixture = { samples: [], marks: [] };
  for (const [index, line] of lines.entries()) {
    const row = line.split(',');
    const time = Number(row[timeColumn]);
    const sample = Number(row[sampleColumn]);
    if (!row[sampleColumn]?.trim() || !row[timeColumn]?.trim() || !Number.isFinite(sample) || Math.abs(time - index / HZ) > 0.001 || !Number.isFinite(time)) {
      throw new Error('Expected a finite signal at 20 Hz on line ' + (index + 2) + '.');
    }
    output.samples.push(sample);
    for (const kind of row[markColumn]?.split('|') ?? []) {
      if (kind === 'breath' || kind === 'hold_start' || kind === 'rollover') output.marks.push({ time, kind });
    }
  }
  return output;
}
