export const HZ = 20;

export class Ring {
  readonly data: Float64Array;
  size = 0;
  next = 0;
  sum = 0;
  squares = 0;

  constructor(capacity: number) {
    this.data = new Float64Array(capacity);
  }

  push(value: number) {
    const removed = this.size === this.data.length ? this.data[this.next] : 0;
    this.sum += value - removed;
    this.squares += value * value - removed * removed;
    this.data[this.next] = value;
    this.next = (this.next + 1) % this.data.length;
    this.size = Math.min(this.size + 1, this.data.length);
  }

  at(index: number) {
    return this.data[(this.next + this.data.length - this.size + index) % this.data.length];
  }

  get mean() {
    return this.size ? this.sum / this.size : 0;
  }

  get deviation() {
    return this.size ? Math.sqrt(Math.max(0, this.squares / this.size - this.mean ** 2)) : 0;
  }
}

export function median(values: number[]) {
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle] + values[middle - 1]) / 2;
}
