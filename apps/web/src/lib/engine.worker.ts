import { Engine, type Mode } from '@nightshift/engine';

let engine: Engine;
let base: number | undefined;
let priorAt: number | undefined;
let prior: number[] | undefined;
let sourceAt = 0;
let ticks = 0;

self.onmessage = (message: MessageEvent<{ mode?: Mode; values?: number[]; at?: number }>) => {
  const { mode, values, at } = message.data;
  if (mode) {
    engine = new Engine(mode);
    base = priorAt = undefined;
    prior = undefined;
    ticks = 0;
    return;
  }
  if (!engine || !values || at === undefined || values.some((sample) => !Number.isFinite(sample))) return;
  if (base === undefined || priorAt === undefined || !prior || at - priorAt > 500) {
    if (base !== undefined) self.postMessage({ interrupted: true });
    base = at;
    sourceAt = at;
    priorAt = at;
    prior = values;
    ticks = 0;
    return;
  }
  if (at <= priorAt) return;
  while (sourceAt + 50 <= at) {
    sourceAt = base + ++ticks * 50;
    const weight = Math.max(0, Math.min(1, (sourceAt - priorAt) / (at - priorAt)));
    const sample = values.map((value, index) => prior![index] + (value - prior![index]) * weight);
    try {
      self.postMessage({ state: engine.push(sample), sourceAt });
    } catch {
      self.postMessage({ interrupted: true });
    }
  }
  priorAt = at;
  prior = values;
};
