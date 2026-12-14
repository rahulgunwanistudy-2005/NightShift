import { HZ, Ring } from './filters.ts';

export class Projection {
  private readonly axes: Ring[];
  private readonly products: Ring[][];
  private direction: number[];
  private samples = 0;

  private readonly dimensions: number;

  constructor(dimensions: number) {
    this.dimensions = dimensions;
    this.axes = Array.from({ length: dimensions }, () => new Ring(20 * HZ));
    this.products = this.axes.map(() => this.axes.map(() => new Ring(20 * HZ)));
    this.direction = this.axes.map(() => 1 / Math.sqrt(dimensions));
  }

  push(values: readonly number[]) {
    for (let row = 0; row < this.dimensions; row++) {
      this.axes[row].push(values[row]);
      for (let col = 0; col < this.dimensions; col++) {
        this.products[row][col].push(values[row] * values[col]);
      }
    }
    if (++this.samples % HZ === 0) this.updateDirection();
    return this.direction.reduce((sum, weight, index) => sum + (values[index] - this.axes[index].mean) * weight, 0);
  }

  private updateDirection() {
    const covariance = this.products.map((row, i) => row.map((ring, j) => ring.mean - this.axes[i].mean * this.axes[j].mean));
    const dominantAxis = covariance.reduce((best, row, index) => row[index] > covariance[best][best] ? index : best, 0);
    let vector: number[] = this.axes.map((_, index) => index === dominantAxis ? 1 : 0);
    for (let iteration = 0; iteration < 6; iteration++) {
      const next = covariance.map((row) => row.reduce((sum, value, i) => sum + value * vector[i], 0));
      const length = Math.hypot(...next);
      if (!(length > 1e-18)) return;
      vector = next.map((value) => value / length);
    }
    const dot = vector.reduce((sum, value, index) => sum + value * this.direction[index], 0);
    this.direction = vector.map((value) => dot < 0 ? -value : value);
  }
}
