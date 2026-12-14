import { HZ, type Ring } from './filters.ts';

export function autocorrelation(signal: Ring) {
  const size = signal.size;
  if (size < 15 * HZ || signal.deviation < 1e-9) return 0;
  const values = Float64Array.from({ length: size }, (_, i) => signal.at(i) - signal.mean);
  let previous = 1;
  let beforePrevious = 1;
  let best = 0;
  const maxLag = Math.min(13 * HZ, Math.floor(size * 0.65));
  for (let lag = 1; lag <= maxLag; lag++) {
    let product = 0;
    let left = 0;
    let right = 0;
    for (let index = lag; index < size; index++) {
      const a = values[index - lag];
      const b = values[index];
      product += a * b;
      left += a * a;
      right += b * b;
    }
    const score = left && right ? product / Math.sqrt(left * right) : 0;
    // A local maximum excludes the shoulder of lag zero on slow drift.
    if (lag > 1.5 * HZ && previous >= beforePrevious && previous > score) best = Math.max(best, previous);
    beforePrevious = previous;
    previous = score;
  }
  return Math.min(1, best);
}
